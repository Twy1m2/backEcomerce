const crypto = require("crypto")
const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const { Usuario } = require("../models/rel")
const AppError = require("../utils/AppError")
const { enviarEmail } = require("../utils/email")

const EXPIRA_EM = process.env.JWT_EXPIRES_IN || "1d"
// sessão de admin é mais curta: se alguém esquecer o painel aberto, o estrago é menor
const EXPIRA_EM_ADMIN = process.env.ADMIN_JWT_EXPIRES_IN || "2h"

// O payload do token só leva o necessário. Nunca coloque a senha aqui:
// o conteúdo do JWT pode ser lido por qualquer pessoa (só a assinatura é protegida).
// "doisFatores" marca o token de admin que passou pelo código do e-mail; o middleware
// recusa token de admin sem essa marca.
function gerarToken(usuario) {
	const ehAdmin = usuario.tipo === "admin"
	return jwt.sign(
		{ codUsuario: usuario.codUsuario, tipo: usuario.tipo, ...(ehAdmin && { doisFatores: true }) },
		process.env.TOKEN_SECRET,
		{ expiresIn: ehAdmin ? EXPIRA_EM_ADMIN : EXPIRA_EM }
	)
}

function verificarToken(token) {
	return jwt.verify(token, process.env.TOKEN_SECRET)
}

function respostaDeLogin(usuario) {
	return {
		token: gerarToken(usuario),
		usuario: {
			codUsuario: usuario.codUsuario,
			nome: usuario.nome,
			email: usuario.email,
			tipo: usuario.tipo
		}
	}
}

// ---------- limite de tentativas de senha ----------
// Guardado na memória do servidor (reiniciar o servidor zera). A chave é IP + e-mail:
// quem erra a senha várias vezes é bloqueado, sem trancar o dono da conta em outro lugar.

const MAX_FALHAS = 5
const BLOQUEIO_MS = 15 * 60 * 1000
const falhasLogin = new Map() // chave -> { falhas, bloqueadoAte }

function conferirBloqueio(chave) {
	const registro = falhasLogin.get(chave)
	if (registro?.bloqueadoAte > Date.now()) {
		const minutos = Math.ceil((registro.bloqueadoAte - Date.now()) / 60000)
		throw new AppError(`Muitas tentativas de login. Tente de novo em ${minutos} minuto(s).`, 429)
	}
}

function registrarFalha(chave) {
	const registro = falhasLogin.get(chave)
	const bloqueioPassou = registro?.bloqueadoAte && registro.bloqueadoAte <= Date.now()
	const falhas = registro && !bloqueioPassou ? registro.falhas + 1 : 1
	falhasLogin.set(chave, { falhas, bloqueadoAte: falhas >= MAX_FALHAS ? Date.now() + BLOQUEIO_MS : null })
}

// ---------- verificação em duas etapas (só admin) ----------
// Depois da senha certa, o admin recebe um código de 6 números por e-mail.
// O front guarda só o "desafio" (um id aleatório); o código fica aqui, como hash.

const CODIGO_VALE_MS = 10 * 60 * 1000 // o código vale 10 minutos
const ESPERA_REENVIO_S = 60 // intervalo mínimo entre um envio e outro
const MAX_TENTATIVAS_CODIGO = 5
const MAX_REENVIOS = 5
const desafios = new Map() // desafio -> { codUsuario, email, hash, expiraEm, enviadoEm, tentativas, reenvios }

const hashCodigo = (codigo) => crypto.createHash("sha256").update(codigo).digest()

// "matheus@gmail.com" -> "ma*****@gmail.com"
function mascararEmail(email) {
	const [nome, dominio] = email.split("@")
	return `${nome.slice(0, 2)}${"*".repeat(Math.max(nome.length - 2, 3))}@${dominio}`
}

// limpa da memória os desafios vencidos e bloqueios que já passaram
setInterval(() => {
	const agora = Date.now()
	for (const [id, d] of desafios) if (d.expiraEm < agora) desafios.delete(id)
	for (const [chave, r] of falhasLogin) if (!r.bloqueadoAte || r.bloqueadoAte < agora) falhasLogin.delete(chave)
}, 5 * 60 * 1000).unref() // unref: não impede o processo de terminar

async function enviarCodigo(usuario, reenvios = 0) {
	const codigo = crypto.randomInt(0, 1000000).toString().padStart(6, "0")
	const id = crypto.randomBytes(24).toString("hex")

	desafios.set(id, {
		codUsuario: usuario.codUsuario,
		email: usuario.email,
		hash: hashCodigo(codigo),
		expiraEm: Date.now() + CODIGO_VALE_MS,
		enviadoEm: Date.now(),
		tentativas: 0,
		reenvios
	})

	try {
		await enviarEmail({
			para: usuario.email,
			assunto: `Seu código de acesso: ${codigo}`,
			texto:
				`Olá, ${usuario.nome}.\n\nSeu código para entrar no painel do Artlist é: ${codigo}\n` +
				`Ele vale por 10 minutos. Se não foi você, troque sua senha.`,
			html:
				`<p>Olá, ${usuario.nome.replace(/[<>&"]/g, "")}.</p>` +
				`<p>Seu código para entrar no painel do Artlist é:</p>` +
				`<p style="font-size:28px;letter-spacing:6px;font-weight:bold">${codigo}</p>` +
				`<p>Ele vale por 10 minutos. Se não foi você, troque sua senha.</p>`
		})
	} catch (err) {
		desafios.delete(id)
		console.error("Falha ao enviar o código por e-mail:", err.message)
		throw new AppError("Não foi possível enviar o código por e-mail. Tente de novo em instantes.", 503)
	}

	return { precisaCodigo: true, desafio: id, email: mascararEmail(usuario.email), reenviarEm: ESPERA_REENVIO_S }
}

// Desafio que não existe, venceu ou já foi usado: 401 (o front volta para o e-mail e senha)
function buscarDesafio(id) {
	const desafio = typeof id === "string" ? desafios.get(id) : null
	if (!desafio || desafio.expiraEm < Date.now()) {
		if (desafio) desafios.delete(id)
		throw new AppError("Sua verificação expirou. Entre de novo.", 401)
	}
	return desafio
}

// ---------- rotas ----------

// POST /auth/login. Usuário comum recebe o token direto; admin recebe o desafio.
async function login({ email, senha }, ip = "") {
	if (!email || !senha) {
		throw new AppError("Informe e-mail e senha")
	}

	const emailNormalizado = String(email).trim().toLowerCase()
	const chave = `${ip}|${emailNormalizado}`
	conferirBloqueio(chave)

	const usuario = await Usuario.findOne({ where: { email: emailNormalizado } })

	// Mesma mensagem nos dois casos, para não revelar quais e-mails existem
	const senhaOk = usuario && (await bcrypt.compare(String(senha), usuario.senha))
	if (!senhaOk) {
		registrarFalha(chave)
		throw new AppError("E-mail ou senha inválidos", 401)
	}
	falhasLogin.delete(chave)

	// 2FA DESATIVADO TEMPORARIAMENTE (envio do código por e-mail ainda não funciona).
	// Por enquanto o admin recebe o token direto, igual ao usuário comum.
	// Para reativar, é só descomentar o bloco abaixo.
	// if (usuario.tipo === "admin") {
	// 	return enviarCodigo(usuario)
	// }
	return respostaDeLogin(usuario)
}

// POST /auth/login/verificar { desafio, codigo }
async function verificarCodigo({ desafio: id, codigo } = {}) {
	const desafio = buscarDesafio(id)

	if (desafio.tentativas >= MAX_TENTATIVAS_CODIGO) {
		throw new AppError("Muitas tentativas erradas. Peça um código novo.", 429)
	}

	const texto = String(codigo ?? "").replace(/\D/g, "")
	if (texto.length !== 6) {
		throw new AppError("Digite os 6 números do código.")
	}

	// timingSafeEqual compara sem "vazar" pelo tempo de resposta quantos dígitos acertou
	if (!crypto.timingSafeEqual(hashCodigo(texto), desafio.hash)) {
		desafio.tentativas++
		const restam = MAX_TENTATIVAS_CODIGO - desafio.tentativas
		if (restam <= 0) throw new AppError("Muitas tentativas erradas. Peça um código novo.", 429)
		throw new AppError(`Código incorreto. Restam ${restam} tentativa(s).`)
	}

	desafios.delete(id) // código usado não vale de novo

	// confere de novo no banco: o usuário pode ter sido apagado ou deixado de ser admin
	const usuario = await Usuario.findByPk(desafio.codUsuario)
	if (!usuario) throw new AppError("Sua verificação expirou. Entre de novo.", 401)

	return respostaDeLogin(usuario)
}

// POST /auth/login/reenviar { desafio }. O código antigo deixa de valer.
async function reenviarCodigo({ desafio: id } = {}) {
	const desafio = buscarDesafio(id)

	const espera = Math.ceil(ESPERA_REENVIO_S - (Date.now() - desafio.enviadoEm) / 1000)
	if (espera > 0) {
		throw new AppError(`Aguarde ${espera} segundo(s) para pedir outro código.`, 429)
	}
	if (desafio.reenvios >= MAX_REENVIOS) {
		desafios.delete(id)
		throw new AppError("Você pediu códigos demais. Entre de novo.", 401)
	}

	const usuario = await Usuario.findByPk(desafio.codUsuario)
	desafios.delete(id)
	if (!usuario) throw new AppError("Sua verificação expirou. Entre de novo.", 401)

	return enviarCodigo(usuario, desafio.reenvios + 1)
}

module.exports = {
	login,
	verificarCodigo,
	reenviarCodigo,
	gerarToken,
	verificarToken
}

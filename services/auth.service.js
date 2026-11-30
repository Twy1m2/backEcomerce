const bcrypt = require("bcrypt")
const jwt = require("jsonwebtoken")
const { Usuario } = require("../models/rel")
const AppError = require("../utils/AppError")

const EXPIRA_EM = process.env.JWT_EXPIRES_IN || "1d"
// sessão de admin é mais curta: se alguém esquecer o painel aberto, o estrago é menor
const EXPIRA_EM_ADMIN = process.env.ADMIN_JWT_EXPIRES_IN || "2h"

// O payload do token só leva o necessário. Nunca coloque a senha aqui:
// o conteúdo do JWT pode ser lido por qualquer pessoa (só a assinatura é protegida).
function gerarToken(usuario) {
	return jwt.sign(
		{ codUsuario: usuario.codUsuario, tipo: usuario.tipo },
		process.env.TOKEN_SECRET,
		{ expiresIn: usuario.tipo === "admin" ? EXPIRA_EM_ADMIN : EXPIRA_EM }
	)
}

function verificarToken(token) {
	return jwt.verify(token, process.env.TOKEN_SECRET)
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

// limpa da memória os bloqueios que já passaram
setInterval(() => {
	const agora = Date.now()
	for (const [chave, r] of falhasLogin) if (!r.bloqueadoAte || r.bloqueadoAte < agora) falhasLogin.delete(chave)
}, 5 * 60 * 1000).unref() // unref: não impede o processo de terminar

// ---------- rotas ----------

// POST /auth/login -> { token, usuario }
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

module.exports = {
	login,
	gerarToken,
	verificarToken
}

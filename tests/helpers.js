// Funções usadas por todos os testes.
const jwt = require("jsonwebtoken")
const mysql = require("mysql2/promise")
const { DB_TESTE, BASE_URL, conferirBancoDeTeste } = require("./setup/config")

// ---------- chamadas à API ----------

// api("POST", "/usuarios", { ... }, token) -> { status, body }
async function api(metodo, url, body, token) {
	const resposta = await fetch(BASE_URL + url, {
		method: metodo,
		headers: { "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
		body: body ? JSON.stringify(body) : undefined
	})
	const texto = await resposta.text()
	let json = null
	try {
		json = texto ? JSON.parse(texto) : null
	} catch {
		json = texto
	}
	return { status: resposta.status, body: json }
}

// ---------- acesso direto ao banco de teste (para conferir o que foi gravado) ----------

let pool = null
function banco() {
	conferirBancoDeTeste()
	pool ??= mysql.createPool({
		host: process.env.DB_HOST,
		port: Number(process.env.DB_PORT),
		user: process.env.DB_USER,
		password: process.env.DB_PASSWORD,
		database: DB_TESTE,
		connectionLimit: 3
	})
	return pool
}

// SELECT devolve as linhas; INSERT/UPDATE devolvem o resultado (insertId, affectedRows)
async function sql(consulta, parametros = []) {
	const [resultado] = await banco().query(consulta, parametros)
	return resultado
}

const TABELAS = [
	"itens_pedido", "pedidos", "itens_carrinho", "carrinho", "favoritos",
	"imagens_produto", "produtos", "categorias", "cupons", "enderecos", "usuarios"
]

async function limparBanco() {
	await sql("SET FOREIGN_KEY_CHECKS = 0")
	for (const tabela of TABELAS) await sql(`TRUNCATE TABLE \`${tabela}\``)
	await sql("SET FOREIGN_KEY_CHECKS = 1")
}

async function fecharBanco() {
	if (pool) await pool.end()
	pool = null
}

// ---------- dados de teste ----------

// CPF válido gerado a partir de um número (cada usuário de teste precisa de um diferente)
function gerarCpf(semente) {
	const base = String(100000000 + semente * 7919).slice(-9).split("").map(Number)
	const digito = (numeros) => {
		const soma = numeros.reduce((s, n, i) => s + n * (numeros.length + 1 - i), 0)
		const resto = (soma * 10) % 11
		return resto === 10 ? 0 : resto
	}
	const d1 = digito(base)
	const d2 = digito([...base, d1])
	return [...base, d1, d2].join("")
}

let proximoCpf = 1

// Cadastra pela API e devolve { id, email, token }.
// admin: true promove no banco e gera um token de admin (o login do admin é testado em
// auth.test.js; aqui só precisamos de um admin para usar as rotas).
async function criarUsuario(nome, { admin = false, senha = "123456" } = {}) {
	const email = `${nome.toLowerCase().replace(/\W+/g, ".")}@artlist.test`
	const r = await api("POST", "/usuarios", { nome, email, senha, cpf: gerarCpf(proximoCpf++) })
	if (r.status !== 201) throw new Error(`Não cadastrou ${email}: ${JSON.stringify(r)}`)
	const id = r.body.codUsuario

	if (admin) {
		await sql("UPDATE usuarios SET tipo = 'admin' WHERE codUsuario = ?", [id])
		return { id, email, token: tokenAdmin(id) }
	}
	const login = await api("POST", "/auth/login", { email, senha })
	return { id, email, token: login.body.token }
}

function tokenAdmin(codUsuario) {
	return jwt.sign({ codUsuario, tipo: "admin" }, process.env.TOKEN_SECRET, { expiresIn: "2h" })
}

async function criarCategoria(tokenAdmin, nome) {
	const r = await api("POST", "/categorias", { nome, descricao: `Categoria ${nome}` }, tokenAdmin)
	return r.body.codCategoria
}

async function criarProduto(tokenAdmin, idCategoria, { nome, preco = 100, estoque = 10, ...resto }) {
	const r = await api("POST", "/produtos", {
		nome, descricao: `Descrição de ${nome}`, preco, estoque, idCategoria, imagem_principal: "https://img/x.jpg", ...resto
	}, tokenAdmin)
	if (r.status !== 201) throw new Error(`Não cadastrou o produto ${nome}: ${JSON.stringify(r)}`)
	return r.body.codProduto
}

const endereco = (extra = {}) => ({
	cep: "01310-100", logradouro: "Av. Paulista", numero: "1000", bairro: "Bela Vista", cidade: "São Paulo", estado: "SP", ...extra
})

// ---------- leituras rápidas no banco ----------

const estoque = async (idProduto) => (await sql("SELECT estoque FROM produtos WHERE codProduto = ?", [idProduto]))[0].estoque
const usosCupom = async (codigo) => (await sql("SELECT usos FROM cupons WHERE codigo = ?", [codigo]))[0].usos

const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

module.exports = {
	api, sql, limparBanco, fecharBanco,
	gerarCpf, criarUsuario, tokenAdmin, criarCategoria, criarProduto, endereco,
	estoque, usosCupom, esperar
}

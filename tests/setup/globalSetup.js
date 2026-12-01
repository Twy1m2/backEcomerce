// Roda UMA vez antes de todos os testes:
// 1. cria o banco de teste do zero  2. cria as tabelas (sync.js)  3. sobe a API (index.js)
const fs = require("fs")
const { spawn, spawnSync } = require("child_process")
const mysql = require("mysql2/promise")
const { DB_TESTE, PORTA, BASE_URL, RAIZ, LOG_SERVIDOR, conferirBancoDeTeste } = require("./config")

async function conectarSemBanco() {
	return mysql.createConnection({
		host: process.env.DB_HOST,
		port: Number(process.env.DB_PORT),
		user: process.env.DB_USER,
		password: process.env.DB_PASSWORD
	})
}

async function esperarServidor(servidor) {
	for (let i = 0; i < 75; i++) {
		if (servidor.exitCode !== null) break
		try {
			await fetch(`${BASE_URL}/`)
			return
		} catch {
			await new Promise((r) => setTimeout(r, 200))
		}
	}
	throw new Error(`A API de teste não subiu na porta ${PORTA}. Console dela:\n${fs.readFileSync(LOG_SERVIDOR, "utf8")}`)
}

module.exports = async function () {
	conferirBancoDeTeste()

	// a porta precisa estar livre (senão os testes falariam com outro servidor)
	const ocupada = await fetch(`${BASE_URL}/`).then(() => true, () => false)
	if (ocupada) throw new Error(`A porta ${PORTA} já está em uso. Feche o que está nela ou use TEST_PORT=outra.`)

	const conexao = await conectarSemBanco()
	await conexao.query(`DROP DATABASE IF EXISTS \`${DB_TESTE}\``)
	await conexao.query(`CREATE DATABASE \`${DB_TESTE}\``)
	await conexao.end()

	const ambiente = { ...process.env, DB_NAME: DB_TESTE, PORT: String(PORTA) }

	// mesmas tabelas do projeto, criadas pelo próprio sync.js
	spawnSync(process.execPath, ["sync.js"], { cwd: RAIZ, env: ambiente, stdio: "ignore" })
	const conferir = await conectarSemBanco()
	const [tabelas] = await conferir.query(`SHOW TABLES FROM \`${DB_TESTE}\``)
	await conferir.end()
	if (tabelas.length < 11) throw new Error(`O sync.js criou só ${tabelas.length} tabela(s) no banco de teste.`)

	// sobe a API de verdade; o console dela vai para o log
	fs.writeFileSync(LOG_SERVIDOR, "")
	const log = fs.openSync(LOG_SERVIDOR, "a")
	const servidor = spawn(process.execPath, ["index.js"], { cwd: RAIZ, env: ambiente, stdio: ["ignore", log, log] })
	globalThis.__SERVIDOR_TESTE__ = servidor
	await esperarServidor(servidor)
}

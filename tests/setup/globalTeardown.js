// Roda UMA vez depois de todos os testes: desliga a API de teste e apaga o banco de teste.
const mysql = require("mysql2/promise")
const { DB_TESTE, conferirBancoDeTeste } = require("./config")

module.exports = async function () {
	globalThis.__SERVIDOR_TESTE__?.kill()

	conferirBancoDeTeste()
	const conexao = await mysql.createConnection({
		host: process.env.DB_HOST,
		port: Number(process.env.DB_PORT),
		user: process.env.DB_USER,
		password: process.env.DB_PASSWORD
	})
	await conexao.query(`DROP DATABASE IF EXISTS \`${DB_TESTE}\``)
	await conexao.end()
}

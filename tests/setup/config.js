// Configuração dos testes. Pode trocar pelo ambiente: TEST_DB_NAME=outro_teste npm test
require("dotenv").config({ quiet: true })
const os = require("os")
const path = require("path")

const DB_TESTE = process.env.TEST_DB_NAME || "artlist_teste"
const PORTA = Number(process.env.TEST_PORT) || 3990

// Trava de segurança: os testes apagam e recriam o banco, então só rodam num banco
// cujo nome termina em _teste (ou _test) e que não seja o banco do .env.
function conferirBancoDeTeste() {
	if (!/_test(e)?$/.test(DB_TESTE)) {
		throw new Error(`Banco de teste "${DB_TESTE}" recusado: o nome precisa terminar em _teste.`)
	}
	if (DB_TESTE === process.env.DB_NAME) {
		throw new Error(`Banco de teste "${DB_TESTE}" é o mesmo do .env (DB_NAME). Use outro nome.`)
	}
}

module.exports = {
	DB_TESTE,
	PORTA,
	BASE_URL: `http://localhost:${PORTA}`,
	RAIZ: path.resolve(__dirname, "..", ".."),
	// o servidor de teste escreve o console aqui (aparece no erro se a API não subir)
	LOG_SERVIDOR: path.join(os.tmpdir(), `artlist-teste-servidor-${PORTA}.log`),
	conferirBancoDeTeste
}

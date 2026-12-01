// Testes de integração: a API roda de verdade (index.js) num banco MySQL só de teste.
// O banco é criado antes de tudo e apagado no final; o seu banco de desenvolvimento não é tocado.
module.exports = {
	testEnvironment: "node",
	roots: ["<rootDir>/tests"],
	globalSetup: "<rootDir>/tests/setup/globalSetup.js",
	globalTeardown: "<rootDir>/tests/setup/globalTeardown.js",
	setupFilesAfterEnv: ["<rootDir>/tests/setup/cadaArquivo.js"],
	// todos os arquivos usam o mesmo servidor e o mesmo banco: um de cada vez
	maxWorkers: 1,
	testTimeout: 20000
}

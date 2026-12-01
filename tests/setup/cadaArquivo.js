// Antes de cada arquivo de teste: banco vazio (cada arquivo começa do zero).
// Depois: fecha a conexão que os testes usam para conferir o banco.
const { limparBanco, fecharBanco } = require("../helpers")

beforeAll(limparBanco)
afterAll(fecharBanco)

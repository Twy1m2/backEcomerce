// Login (usuário comum e admin) e limite de tentativas de senha.
const jwt = require("jsonwebtoken")
const { api, sql, criarUsuario, criarCategoria } = require("./helpers")

const EMAIL_ADMIN = "admin.auth@artlist.test"

describe("API", () => {
	test("GET / responde", async () => {
		expect((await api("GET", "/")).status).toBe(200)
	})

	test("rota que não existe dá 404", async () => {
		expect((await api("GET", "/nao-existe")).status).toBe(404)
	})
})

describe("Login", () => {
	let admin, ana

	beforeAll(async () => {
		admin = await criarUsuario("Admin Auth")
		await sql("UPDATE usuarios SET tipo = 'admin' WHERE codUsuario = ?", [admin.id])
		ana = await criarUsuario("Ana Auth")
	})

	describe("usuário comum", () => {
		test("recebe o token direto, válido por 1 dia", async () => {
			const r = await api("POST", "/auth/login", { email: ana.email, senha: "123456" })
			expect(r.status).toBe(200)
			expect(r.body.usuario.tipo).toBe("user")
			const conteudo = jwt.decode(r.body.token)
			expect(conteudo.exp - conteudo.iat).toBe(86400)
		})

		test("não acessa as rotas de admin (403)", async () => {
			const { token } = (await api("POST", "/auth/login", { email: ana.email, senha: "123456" })).body
			expect((await api("GET", "/usuarios", null, token)).status).toBe(403)
		})
	})

	describe("admin", () => {
		let tokenAdmin

		beforeAll(async () => {
			tokenAdmin = (await api("POST", "/auth/login", { email: EMAIL_ADMIN, senha: "123456" })).body.token
		})

		test("recebe o token direto, com sessão de 2 h", async () => {
			const r = await api("POST", "/auth/login", { email: EMAIL_ADMIN, senha: "123456" })
			expect(r.status).toBe(200)
			expect(r.body.usuario.tipo).toBe("admin")
			const conteudo = jwt.decode(r.body.token)
			expect(conteudo.tipo).toBe("admin")
			expect(conteudo.exp - conteudo.iat).toBe(7200)
		})

		test("o token acessa as rotas de admin", async () => {
			expect((await api("GET", "/usuarios", null, tokenAdmin)).status).toBe(200)
		})

		test("nas rotas públicas, o admin vê produtos inativos e o visitante não", async () => {
			const cat = await criarCategoria(tokenAdmin, "Categoria Auth")
			await api("POST", "/produtos", {
				nome: "Produto Inativo", descricao: "d", preco: 10, estoque: 1, idCategoria: cat, imagem_principal: "x", ativo: false
			}, tokenAdmin)

			const comAdmin = await api("GET", "/produtos?inativos=true", null, tokenAdmin)
			expect(comAdmin.body.map((p) => p.nome)).toContain("Produto Inativo")
			const visitante = await api("GET", "/produtos?inativos=true")
			expect(visitante.body.map((p) => p.nome)).not.toContain("Produto Inativo")
		})

		test("senha errada dá 401", async () => {
			expect((await api("POST", "/auth/login", { email: EMAIL_ADMIN, senha: "errada" })).status).toBe(401)
		})
	})

	describe("dados inválidos", () => {
		test("sem e-mail ou senha dá 400", async () => {
			expect((await api("POST", "/auth/login", { email: ana.email })).status).toBe(400)
			expect((await api("POST", "/auth/login", {})).status).toBe(400)
		})

		test("e-mail que não existe dá 401, com a mesma mensagem da senha errada", async () => {
			const r = await api("POST", "/auth/login", { email: "ninguem@artlist.test", senha: "123456" })
			expect(r.status).toBe(401)
			expect(r.body.message).toBe("E-mail ou senha inválidos")
		})
	})

	describe("limite de senhas erradas", () => {
		let bloqueado

		beforeAll(async () => {
			bloqueado = await criarUsuario("Bloqueio Auth")
		})

		test("depois de 5 erros, até a senha certa dá 429 por um tempo", async () => {
			for (let i = 0; i < 5; i++) await api("POST", "/auth/login", { email: bloqueado.email, senha: "errada" })
			const r = await api("POST", "/auth/login", { email: bloqueado.email, senha: "123456" })
			expect(r.status).toBe(429)
			expect(r.body.message).toMatch(/Muitas tentativas/)
		})

		test("outra conta não é afetada", async () => {
			expect((await api("POST", "/auth/login", { email: ana.email, senha: "123456" })).status).toBe(200)
		})

		test("4 erros ainda deixam entrar, e acertar zera a contagem", async () => {
			for (let i = 0; i < 4; i++) await api("POST", "/auth/login", { email: ana.email, senha: "errada" })
			expect((await api("POST", "/auth/login", { email: ana.email, senha: "123456" })).status).toBe(200)
			expect((await api("POST", "/auth/login", { email: ana.email, senha: "errada" })).status).toBe(401)
		})
	})
})

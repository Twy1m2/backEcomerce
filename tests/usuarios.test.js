const jwt = require("jsonwebtoken")
const { api, sql, tokenAdmin } = require("./helpers")

describe("Usuários", () => {
	let ana // { id, token }
	let idHugo, tokenHugo

	describe("cadastro", () => {
		test("cadastra e não devolve a senha", async () => {
			const r = await api("POST", "/usuarios", { nome: "Ana", email: "Ana@Teste.com", senha: "123456", cpf: "529.982.247-25" })
			expect(r.status).toBe(201)
			expect(r.body).not.toHaveProperty("senha")
			expect(r.body.tipo).toBe("user")
			ana = { id: r.body.codUsuario }
		})

		test("no banco: senha em bcrypt, CPF só com dígitos e e-mail em minúsculas", async () => {
			const [linha] = await sql("SELECT senha, cpf, email FROM usuarios WHERE codUsuario = ?", [ana.id])
			expect(linha.senha).toMatch(/^\$2[aby]\$10\$/)
			expect(linha.cpf).toBe("52998224725")
			expect(linha.email).toBe("ana@teste.com")
		})

		test("e-mail repetido (outra caixa) dá 409", async () => {
			const r = await api("POST", "/usuarios", { nome: "X", email: "ANA@teste.com", senha: "123456", cpf: "111.444.777-35" })
			expect(r.status).toBe(409)
		})

		test("CPF repetido dá 409", async () => {
			const r = await api("POST", "/usuarios", { nome: "X", email: "x@teste.com", senha: "123456", cpf: "52998224725" })
			expect(r.status).toBe(409)
		})

		test("CPF inválido dá 400", async () => {
			const r = await api("POST", "/usuarios", { nome: "X", email: "x@teste.com", senha: "123456", cpf: "123.456.789-00" })
			expect(r.status).toBe(400)
		})

		test("senha com menos de 6 caracteres dá 400", async () => {
			const r = await api("POST", "/usuarios", { nome: "X", email: "x@teste.com", senha: "123", cpf: "111.444.777-35" })
			expect(r.status).toBe(400)
		})

		test("mandar tipo: admin no corpo não vira admin", async () => {
			const r = await api("POST", "/usuarios", { nome: "Hugo", email: "hugo@teste.com", senha: "123456", cpf: "111.444.777-35", tipo: "admin" })
			expect(r.status).toBe(201)
			expect(r.body.tipo).toBe("user")
			idHugo = r.body.codUsuario
		})
	})

	describe("login", () => {
		test("senha errada dá 401", async () => {
			const r = await api("POST", "/auth/login", { email: "ana@teste.com", senha: "errada" })
			expect(r.status).toBe(401)
		})

		test("e-mail que não existe dá a mesma mensagem (não revela quem tem conta)", async () => {
			const r = await api("POST", "/auth/login", { email: "naoexiste@teste.com", senha: "123456" })
			expect(r.status).toBe(401)
			expect(r.body.message).toBe("E-mail ou senha inválidos")
		})

		test("login certo devolve token (e-mail sem diferenciar maiúsculas)", async () => {
			const r = await api("POST", "/auth/login", { email: "ANA@teste.com", senha: "123456" })
			expect(r.status).toBe(200)
			expect(r.body.token).toEqual(expect.any(String))
			expect(r.body.usuario).not.toHaveProperty("senha")
			ana.token = r.body.token
			tokenHugo = (await api("POST", "/auth/login", { email: "hugo@teste.com", senha: "123456" })).body.token
		})
	})

	describe("meu perfil", () => {
		test("sem token dá 401", async () => {
			expect((await api("GET", "/usuarios/me")).status).toBe(401)
		})

		test("token inválido dá 401", async () => {
			expect((await api("GET", "/usuarios/me", null, "lixo")).status).toBe(401)
		})

		test("com token devolve os dados sem a senha", async () => {
			const r = await api("GET", "/usuarios/me", null, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.nome).toBe("Ana")
			expect(r.body).not.toHaveProperty("senha")
		})

		test("editar nome e senha; o tipo do corpo é ignorado", async () => {
			const r = await api("PUT", "/usuarios/me", { nome: "Ana Maria", senha: "nova123", tipo: "admin" }, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.nome).toBe("Ana Maria")
			expect(r.body.tipo).toBe("user")
		})

		test("entra com a senha nova", async () => {
			const r = await api("POST", "/auth/login", { email: "ana@teste.com", senha: "nova123" })
			expect(r.status).toBe(200)
		})
	})

	describe("rotas de admin", () => {
		let admin

		beforeAll(async () => {
			await sql("UPDATE usuarios SET tipo = 'admin' WHERE codUsuario = ?", [ana.id])
			admin = tokenAdmin(ana.id)
		})

		test("listar usuários como usuário comum dá 403", async () => {
			expect((await api("GET", "/usuarios", null, tokenHugo)).status).toBe(403)
		})

		test("admin lista todos, sem senha", async () => {
			const r = await api("GET", "/usuarios", null, admin)
			expect(r.status).toBe(200)
			expect(r.body).toHaveLength(2)
			r.body.forEach((u) => expect(u).not.toHaveProperty("senha"))
		})

		test("admin busca por id", async () => {
			const r = await api("GET", `/usuarios/${idHugo}`, null, admin)
			expect(r.status).toBe(200)
			expect(r.body.email).toBe("hugo@teste.com")
		})

		test("id que não existe dá 404", async () => {
			expect((await api("GET", "/usuarios/99999", null, admin)).status).toBe(404)
		})
	})

	describe("tokens", () => {
		test("token vencido dá 401 com mensagem de sessão expirada", async () => {
			const vencido = jwt.sign({ codUsuario: ana.id, tipo: "user" }, process.env.TOKEN_SECRET, { expiresIn: -10 })
			const r = await api("GET", "/usuarios/me", null, vencido)
			expect(r.status).toBe(401)
			expect(r.body.message).toMatch(/expirada/)
		})

		test("token assinado com outra chave dá 401", async () => {
			const forjado = jwt.sign({ codUsuario: ana.id, tipo: "admin" }, "outra-chave")
			expect((await api("GET", "/usuarios", null, forjado)).status).toBe(401)
		})
	})

	describe("excluir conta", () => {
		test("usuário não exclui outra pessoa (403)", async () => {
			expect((await api("DELETE", `/usuarios/${ana.id}`, null, tokenHugo)).status).toBe(403)
		})

		test("usuário exclui a própria conta (204)", async () => {
			expect((await api("DELETE", `/usuarios/${idHugo}`, null, tokenHugo)).status).toBe(204)
		})
	})
})

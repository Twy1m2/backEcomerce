const { api, criarUsuario, criarProduto } = require("./helpers")

describe("Categorias", () => {
	let admin, user
	let idLentes, idCameras, idAcessorios

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Categorias", { admin: true })).token
		user = (await criarUsuario("User Categorias")).token
	})

	test("lista vazia no começo", async () => {
		const r = await api("GET", "/categorias")
		expect(r.status).toBe(200)
		expect(r.body).toEqual([])
	})

	describe("cadastrar", () => {
		test("sem token dá 401", async () => {
			expect((await api("POST", "/categorias", { nome: "Lentes", descricao: "d" })).status).toBe(401)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("POST", "/categorias", { nome: "Lentes", descricao: "d" }, user)).status).toBe(403)
		})

		test("admin cadastra, e o nome perde os espaços das pontas", async () => {
			const r = await api("POST", "/categorias", { nome: "  Lentes  ", descricao: "Lentes para câmeras" }, admin)
			expect(r.status).toBe(201)
			expect(r.body.nome).toBe("Lentes")
			idLentes = r.body.codCategoria
			idCameras = (await api("POST", "/categorias", { nome: "Câmeras", descricao: "Câmeras digitais" }, admin)).body.codCategoria
			idAcessorios = (await api("POST", "/categorias", { nome: "Acessórios", descricao: "Tripés, bolsas..." }, admin)).body.codCategoria
			expect(idCameras && idAcessorios).toBeTruthy()
		})

		test("nome repetido, mesmo com outra caixa, dá 409", async () => {
			expect((await api("POST", "/categorias", { nome: "lentes", descricao: "x" }, admin)).status).toBe(409)
		})

		test("sem descrição dá 400", async () => {
			expect((await api("POST", "/categorias", { nome: "Sem descrição" }, admin)).status).toBe(400)
		})

		test("nome com mais de 100 caracteres dá 400", async () => {
			expect((await api("POST", "/categorias", { nome: "x".repeat(101), descricao: "d" }, admin)).status).toBe(400)
		})
	})

	describe("consultar", () => {
		test("lista pública em ordem alfabética", async () => {
			const r = await api("GET", "/categorias")
			expect(r.body.map((c) => c.nome)).toEqual(["Acessórios", "Câmeras", "Lentes"])
		})

		test("busca por id sem produtos", async () => {
			const r = await api("GET", `/categorias/${idCameras}`)
			expect(r.status).toBe(200)
			expect(r.body.nome).toBe("Câmeras")
			expect(r.body).not.toHaveProperty("produtos")
		})

		test("?produtos=true traz os produtos da categoria", async () => {
			await criarProduto(admin, idCameras, { nome: "Canon R50" })
			const r = await api("GET", `/categorias/${idCameras}?produtos=true`)
			expect(r.status).toBe(200)
			expect(r.body.produtos).toHaveLength(1)
		})

		test("id que não existe dá 404", async () => {
			expect((await api("GET", "/categorias/99999")).status).toBe(404)
		})
	})

	describe("editar", () => {
		test("só a descrição", async () => {
			const r = await api("PUT", `/categorias/${idLentes}`, { descricao: "Lentes intercambiáveis" }, admin)
			expect(r.status).toBe(200)
			expect(r.body.nome).toBe("Lentes")
			expect(r.body.descricao).toBe("Lentes intercambiáveis")
		})

		test("para o nome de outra categoria dá 409", async () => {
			expect((await api("PUT", `/categorias/${idLentes}`, { nome: "câmeras" }, admin)).status).toBe(409)
		})

		test("mudar só a caixa do próprio nome é permitido", async () => {
			const r = await api("PUT", `/categorias/${idLentes}`, { nome: "LENTES" }, admin)
			expect(r.status).toBe(200)
			expect(r.body.nome).toBe("LENTES")
		})

		test("nome vazio dá 400", async () => {
			expect((await api("PUT", `/categorias/${idLentes}`, { nome: "   " }, admin)).status).toBe(400)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("PUT", `/categorias/${idLentes}`, { nome: "X" }, user)).status).toBe(403)
		})
	})

	describe("excluir", () => {
		test("categoria com produtos não sai (409)", async () => {
			const r = await api("DELETE", `/categorias/${idCameras}`, null, admin)
			expect(r.status).toBe(409)
			expect(r.body.message).toMatch(/1 produto/)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("DELETE", `/categorias/${idAcessorios}`, null, user)).status).toBe(403)
		})

		test("sem produtos sai (204), e de novo dá 404", async () => {
			expect((await api("DELETE", `/categorias/${idAcessorios}`, null, admin)).status).toBe(204)
			expect((await api("DELETE", `/categorias/${idAcessorios}`, null, admin)).status).toBe(404)
		})

		test("a lista fica com as outras duas", async () => {
			expect((await api("GET", "/categorias")).body).toHaveLength(2)
		})
	})
})

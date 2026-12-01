const { api, sql, criarUsuario, criarCategoria, criarProduto } = require("./helpers")

describe("Favoritos", () => {
	let admin, ana, bia
	let p1, p2, p3

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Favoritos", { admin: true })).token
		ana = await criarUsuario("Ana Favoritos")
		bia = await criarUsuario("Bia Favoritos")
		const cat = await criarCategoria(admin, "Câmeras")
		p1 = await criarProduto(admin, cat, { nome: "Canon", preco: 4599.9 })
		p2 = await criarProduto(admin, cat, { nome: "Nikon", preco: 3999 })
		p3 = await criarProduto(admin, cat, { nome: "Fuji", preco: 5200 })
	})

	test("sem token dá 401 (listar e favoritar)", async () => {
		expect((await api("GET", "/favoritos")).status).toBe(401)
		expect((await api("POST", "/favoritos", { idProduto: p1 })).status).toBe(401)
	})

	test("lista começa vazia", async () => {
		const r = await api("GET", "/favoritos", null, ana.token)
		expect(r.status).toBe(200)
		expect(r.body).toEqual([])
	})

	describe("favoritar", () => {
		test("favorita dois produtos", async () => {
			const r = await api("POST", "/favoritos", { idProduto: p1 }, ana.token)
			expect(r.status).toBe(201)
			expect(r.body.idProduto).toBe(p1)
			expect((await api("POST", "/favoritos", { idProduto: p2 }, ana.token)).status).toBe(201)
		})

		test("repetido dá 409", async () => {
			expect((await api("POST", "/favoritos", { idProduto: p1 }, ana.token)).status).toBe(409)
		})

		test("3 cliques ao mesmo tempo viram 1 favorito (os outros dão 409)", async () => {
			const respostas = await Promise.all([1, 2, 3].map(() => api("POST", "/favoritos", { idProduto: p3 }, ana.token)))
			expect(respostas.map((r) => r.status).sort()).toEqual([201, 409, 409])
			const [{ n }] = await sql("SELECT COUNT(*) n FROM favoritos WHERE idUsuario = ? AND idProduto = ?", [ana.id, p3])
			expect(n).toBe(1)
		})

		test("produto que não existe dá 404", async () => {
			expect((await api("POST", "/favoritos", { idProduto: 99999 }, ana.token)).status).toBe(404)
		})

		test.each([["sem idProduto", {}], ["idProduto em texto", { idProduto: "abc" }]])("%s dá 400", async (_, corpo) => {
			expect((await api("POST", "/favoritos", corpo, ana.token)).status).toBe(400)
		})

		test("idUsuario no corpo é ignorado: vale o do token", async () => {
			expect((await api("POST", "/favoritos", { idProduto: p1, idUsuario: ana.id }, bia.token)).status).toBe(201)
		})
	})

	describe("listar e conferir", () => {
		test("traz o produto com categoria e preço como número, mais recente primeiro", async () => {
			const r = await api("GET", "/favoritos", null, ana.token)
			expect(r.body).toHaveLength(3)
			expect(r.body[0].idProduto).toBe(p3)
			r.body.forEach((f) => {
				expect(typeof f.produto.preco).toBe("number")
				expect(f.produto.categoria.nome).toBe("Câmeras")
			})
		})

		test("cada um vê só os seus", async () => {
			const r = await api("GET", "/favoritos", null, bia.token)
			expect(r.body.map((f) => f.idProduto)).toEqual([p1])
		})

		test("conferir se um produto está favoritado", async () => {
			expect((await api("GET", `/favoritos/${p2}`, null, ana.token)).body.favoritado).toBe(true)
			expect((await api("GET", `/favoritos/${p2}`, null, bia.token)).body.favoritado).toBe(false)
		})
	})

	describe("produto desativado", () => {
		test("some da lista e não pode ser favoritado", async () => {
			await sql("UPDATE produtos SET ativo = 0 WHERE codProduto = ?", [p2])
			const r = await api("GET", "/favoritos", null, ana.token)
			expect(r.body.map((f) => f.idProduto)).not.toContain(p2)
			expect((await api("POST", "/favoritos", { idProduto: p2 }, bia.token)).status).toBe(404)
		})

		test("reativado, volta para a lista", async () => {
			await sql("UPDATE produtos SET ativo = 1 WHERE codProduto = ?", [p2])
			expect((await api("GET", "/favoritos", null, ana.token)).body).toHaveLength(3)
		})
	})

	describe("desfavoritar", () => {
		test("tirar o da Bia não mexe no da Ana", async () => {
			expect((await api("DELETE", `/favoritos/${p1}`, null, bia.token)).status).toBe(204)
			const r = await api("GET", "/favoritos", null, ana.token)
			expect(r.body.map((f) => f.idProduto)).toContain(p1)
		})

		test("de novo dá 404", async () => {
			expect((await api("DELETE", `/favoritos/${p1}`, null, bia.token)).status).toBe(404)
		})

		test("id inválido dá 400", async () => {
			expect((await api("DELETE", "/favoritos/abc", null, ana.token)).status).toBe(400)
		})

		test("produto excluído some dos favoritos", async () => {
			expect((await api("DELETE", `/favoritos/${p1}`, null, ana.token)).status).toBe(204)
			await api("DELETE", `/produtos/${p3}`, null, admin)
			const r = await api("GET", "/favoritos", null, ana.token)
			expect(r.body.map((f) => f.idProduto)).toEqual([p2])
		})
	})
})

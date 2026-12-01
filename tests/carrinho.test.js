const { api, sql, criarUsuario, criarCategoria, criarProduto } = require("./helpers")

describe("Carrinho", () => {
	let admin, ana, bia
	let pCanon, pLente, pOff, pPouco
	let itemCanon, itemLente

	const item = (carrinho, idProduto) => carrinho.itens.find((i) => i.produto.codProduto === idProduto)

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Carrinho", { admin: true })).token
		ana = await criarUsuario("Ana Carrinho")
		bia = await criarUsuario("Bia Carrinho")
		const cat = await criarCategoria(admin, "Câmeras")
		pCanon = await criarProduto(admin, cat, { nome: "Canon", preco: 4599.9, estoque: 5 })
		pLente = await criarProduto(admin, cat, { nome: "Lente", preco: 899.5, estoque: 10 })
		pOff = await criarProduto(admin, cat, { nome: "Desativado", preco: 50, estoque: 10 })
		pPouco = await criarProduto(admin, cat, { nome: "Pouco estoque", preco: 100, estoque: 2 })
	})

	test("sem token dá 401", async () => {
		expect((await api("GET", "/carrinho")).status).toBe(401)
	})

	test("o primeiro acesso cria um carrinho vazio, e o segundo usa o mesmo", async () => {
		const r1 = await api("GET", "/carrinho", null, ana.token)
		expect(r1.status).toBe(200)
		expect(r1.body).toMatchObject({ itens: [], subtotal: 0 })
		const r2 = await api("GET", "/carrinho", null, ana.token)
		expect(r2.body.codCarrinho).toBe(r1.body.codCarrinho)
	})

	describe("adicionar", () => {
		test("sem quantidade, adiciona 1", async () => {
			const r = await api("POST", "/carrinho/itens", { idProduto: pCanon }, ana.token)
			expect(r.status).toBe(201)
			expect(r.body.itens).toHaveLength(1)
			expect(r.body.itens[0].quantidade).toBe(1)
		})

		test("o mesmo produto soma na mesma linha (1 + 2 = 3)", async () => {
			const r = await api("POST", "/carrinho/itens", { idProduto: pCanon, quantidade: 2 }, ana.token)
			expect(r.body.itens).toHaveLength(1)
			expect(r.body.itens[0].quantidade).toBe(3)
		})

		test("subtotal geral e de cada item (3 × 4599,90 + 2 × 899,50)", async () => {
			const r = await api("POST", "/carrinho/itens", { idProduto: pLente, quantidade: 2 }, ana.token)
			expect(r.body.subtotal).toBe(15598.7)
			expect(r.body.quantidadeItens).toBe(5)
			expect(item(r.body, pLente).subtotal).toBe(1799)
		})

		test("passar do estoque dá 409 dizendo quanto tem", async () => {
			const r = await api("POST", "/carrinho/itens", { idProduto: pCanon, quantidade: 3 }, ana.token)
			expect(r.status).toBe(409)
			expect(r.body.message).toMatch(/5 unidade/)
		})

		test("produto que não existe dá 404", async () => {
			expect((await api("POST", "/carrinho/itens", { idProduto: 99999 }, ana.token)).status).toBe(404)
		})

		test.each([["zero", 0], ["quebrada", 1.5]])("quantidade %s dá 400", async (_, quantidade) => {
			expect((await api("POST", "/carrinho/itens", { idProduto: pCanon, quantidade }, ana.token)).status).toBe(400)
		})

		test("produto desativado dá 404", async () => {
			await sql("UPDATE produtos SET ativo = 0 WHERE codProduto = ?", [pOff])
			expect((await api("POST", "/carrinho/itens", { idProduto: pOff }, ana.token)).status).toBe(404)
			await sql("UPDATE produtos SET ativo = 1 WHERE codProduto = ?", [pOff])
		})

		test("3 cliques ao mesmo tempo no primeiro acesso: 1 carrinho, 1 linha, quantidade 3", async () => {
			const respostas = await Promise.all([1, 2, 3].map(() => api("POST", "/carrinho/itens", { idProduto: pOff }, bia.token)))
			respostas.forEach((r) => expect(r.status).toBe(201))

			const carrinhos = await sql("SELECT codCarrinho FROM carrinho WHERE idUsuario = ?", [bia.id])
			expect(carrinhos).toHaveLength(1)
			const linhas = await sql("SELECT quantidade FROM itens_carrinho WHERE idCarrinho = ?", [carrinhos[0].codCarrinho])
			expect(linhas).toEqual([{ quantidade: 3 }])
		})
	})

	describe("alterar e remover", () => {
		beforeAll(async () => {
			const r = await api("GET", "/carrinho", null, ana.token)
			itemCanon = item(r.body, pCanon).codItemCarrinho
			itemLente = item(r.body, pLente).codItemCarrinho
		})

		test("alterar a quantidade", async () => {
			const r = await api("PUT", `/carrinho/itens/${itemCanon}`, { quantidade: 2 }, ana.token)
			expect(r.status).toBe(200)
			expect(item(r.body, pCanon).quantidade).toBe(2)
		})

		test("acima do estoque dá 409", async () => {
			expect((await api("PUT", `/carrinho/itens/${itemCanon}`, { quantidade: 6 }, ana.token)).status).toBe(409)
		})

		test("para zero dá 400 (para isso existe o remover)", async () => {
			expect((await api("PUT", `/carrinho/itens/${itemCanon}`, { quantidade: 0 }, ana.token)).status).toBe(400)
		})

		test("mexer no item de outra pessoa dá 404", async () => {
			expect((await api("PUT", `/carrinho/itens/${itemCanon}`, { quantidade: 1 }, bia.token)).status).toBe(404)
			expect((await api("DELETE", `/carrinho/itens/${itemCanon}`, null, bia.token)).status).toBe(404)
		})

		test("produto desativado fica no carrinho como indisponível e sai do subtotal", async () => {
			await sql("UPDATE produtos SET ativo = 0 WHERE codProduto = ?", [pLente])
			const r = await api("GET", "/carrinho", null, ana.token)
			expect(item(r.body, pLente).disponivel).toBe(false)
			expect(r.body.subtotal).toBe(9199.8)
			await sql("UPDATE produtos SET ativo = 1 WHERE codProduto = ?", [pLente])
		})

		test("remover um item devolve o carrinho atualizado", async () => {
			const r = await api("DELETE", `/carrinho/itens/${itemLente}`, null, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.itens).toHaveLength(1)
		})

		test("esvaziar o da Bia não mexe no da Ana", async () => {
			expect((await api("DELETE", "/carrinho", null, bia.token)).status).toBe(204)
			expect((await api("GET", "/carrinho", null, bia.token)).body.itens).toHaveLength(0)
			expect((await api("GET", "/carrinho", null, ana.token)).body.itens).toHaveLength(1)
		})
	})

	// carrinho de visitante (localStorage) enviado de uma vez quando a pessoa entra na conta
	describe("juntar carrinho de visitante (merge)", () => {
		let resposta

		beforeAll(async () => {
			await sql("UPDATE produtos SET ativo = 0 WHERE codProduto = ?", [pOff])
			resposta = await api("POST", "/carrinho/merge", {
				itens: [
					{ idProduto: pCanon, quantidade: 1 },
					{ idProduto: pCanon, quantidade: 1 },
					{ idProduto: pPouco, quantidade: 5 },
					{ idProduto: pOff, quantidade: 1 },
					{ idProduto: 99999, quantidade: 1 }
				]
			}, ana.token)
		})

		test("soma com o que já tinha (2 + 1 + 1 = 4)", () => {
			expect(resposta.status).toBe(200)
			expect(item(resposta.body, pCanon).quantidade).toBe(4)
		})

		test("limita ao estoque (pediu 5, tem 2)", () => {
			expect(item(resposta.body, pPouco).quantidade).toBe(2)
		})

		test("avisa o que ficou de fora: o excesso, o desativado e o que não existe", () => {
			expect(resposta.body.naoAdicionados).toHaveLength(3)
		})

		test.each([
			["lista vazia", { itens: [] }],
			["quantidade zero", { itens: [{ idProduto: 1, quantidade: 0 }] }]
		])("%s dá 400", async (_, corpo) => {
			expect((await api("POST", "/carrinho/merge", corpo, ana.token)).status).toBe(400)
		})

		test("sem login dá 401", async () => {
			expect((await api("POST", "/carrinho/merge", { itens: [{ idProduto: pCanon, quantidade: 1 }] })).status).toBe(401)
		})
	})
})

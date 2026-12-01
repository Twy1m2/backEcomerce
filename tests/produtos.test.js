const { api, sql, criarUsuario, criarCategoria } = require("./helpers")

describe("Produtos", () => {
	let admin, user, idUser
	let catCam, catLen
	let pCanon, pSony, pLente, pTripe

	const novo = (extra) => ({
		nome: "Canon R50", descricao: "Mirrorless APS-C", preco: 4599.9, estoque: 5,
		idCategoria: catCam, imagem_principal: "https://img/r50.jpg", ...extra
	})
	const nomes = (lista) => lista.map((p) => p.nome)

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Produtos", { admin: true })).token
		const u = await criarUsuario("User Produtos")
		user = u.token
		idUser = u.id
		catCam = await criarCategoria(admin, "Câmeras")
		catLen = await criarCategoria(admin, "Lentes")
	})

	describe("cadastrar", () => {
		test("sem token dá 401", async () => {
			expect((await api("POST", "/produtos", novo())).status).toBe(401)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("POST", "/produtos", novo(), user)).status).toBe(403)
		})

		test("admin cadastra; preço volta como número", async () => {
			const r = await api("POST", "/produtos", novo(), admin)
			expect(r.status).toBe(201)
			expect(r.body).toMatchObject({ preco: 4599.9, ativo: true, visualizacoes: 0 })
			pCanon = r.body.codProduto
		})

		test("aceita valores em texto, como vêm de um formulário", async () => {
			const r = await api("POST", "/produtos", novo({ nome: "Sony A7", preco: "12999.00", estoque: "3", promocao: "true" }), admin)
			expect(r.status).toBe(201)
			expect(r.body.preco).toBe(12999)
			expect(r.body.promocao).toBe(true)
			pSony = r.body.codProduto
			pLente = (await api("POST", "/produtos", novo({ nome: "Lente 50mm", preco: 899.5, idCategoria: catLen, promocao: true }), admin)).body.codProduto
			pTripe = (await api("POST", "/produtos", novo({ nome: "Tripé", preco: 150, idCategoria: catLen }), admin)).body.codProduto
		})

		test("faltando campos dá 400", async () => {
			const r = await api("POST", "/produtos", { nome: "X" }, admin)
			expect(r.status).toBe(400)
			expect(r.body.message).toMatch(/obrigatório/)
		})

		test.each([
			["preço zero", { preco: 0 }],
			["preço em texto", { preco: "abc" }],
			["estoque quebrado", { estoque: 1.5 }],
			["estoque negativo", { estoque: -1 }],
			["promoção inválida", { promocao: "talvez" }]
		])("%s dá 400", async (_, extra) => {
			expect((await api("POST", "/produtos", novo(extra), admin)).status).toBe(400)
		})

		test("categoria que não existe dá 404", async () => {
			expect((await api("POST", "/produtos", novo({ idCategoria: 99999 }), admin)).status).toBe(404)
		})
	})

	describe("listar e filtrar", () => {
		test("mais recentes primeiro, com a categoria", async () => {
			const r = await api("GET", "/produtos")
			expect(r.status).toBe(200)
			expect(r.body).toHaveLength(4)
			expect(r.body[0].codProduto).toBe(pTripe)
			expect(r.body[0].categoria.nome).toBe("Lentes")
		})

		test("por categoria", async () => {
			const r = await api("GET", `/produtos?categoria=${catLen}`)
			expect(r.body).toHaveLength(2)
			r.body.forEach((p) => expect(p.idCategoria).toBe(catLen))
		})

		test("busca no nome, sem diferenciar maiúsculas", async () => {
			const r = await api("GET", "/produtos?busca=sony")
			expect(r.body.map((p) => p.codProduto)).toEqual([pSony])
		})

		test("busca também na descrição", async () => {
			expect((await api("GET", "/produtos?busca=mirrorless")).body).toHaveLength(4)
		})

		test("faixa de preço", async () => {
			const r = await api("GET", "/produtos?precoMin=500&precoMax=5000")
			expect(r.body).toHaveLength(2)
			r.body.forEach((p) => {
				expect(p.preco).toBeGreaterThanOrEqual(500)
				expect(p.preco).toBeLessThanOrEqual(5000)
			})
		})

		test("só em promoção", async () => {
			const r = await api("GET", "/produtos?promocao=true")
			expect(r.body).toHaveLength(2)
			r.body.forEach((p) => expect(p.promocao).toBe(true))
		})

		test("só com estoque", async () => {
			await sql("UPDATE produtos SET estoque = 0 WHERE codProduto = ?", [pTripe])
			const r = await api("GET", "/produtos?emEstoque=true")
			expect(nomes(r.body)).not.toContain("Tripé")
			await sql("UPDATE produtos SET estoque = 5 WHERE codProduto = ?", [pTripe])
		})

		test("ordenar por preço crescente", async () => {
			const r = await api("GET", "/produtos?ordenar=preco_asc")
			expect(r.body.map((p) => p.preco)).toEqual([150, 899.5, 4599.9, 12999])
		})

		test("ordenar e filtrar juntos", async () => {
			const r = await api("GET", `/produtos?ordenar=preco_desc&categoria=${catCam}`)
			expect(nomes(r.body)).toEqual(["Sony A7", "Canon R50"])
		})

		test("limite", async () => {
			expect((await api("GET", "/produtos?limite=2")).body).toHaveLength(2)
		})

		test.each([
			["ordenação inválida", "ordenar=aleatorio"],
			["precoMin inválido", "precoMin=abc"],
			["limite fora de 1 a 50", "limite=51"]
		])("%s dá 400", async (_, query) => {
			expect((await api("GET", `/produtos?${query}`)).status).toBe(400)
		})
	})

	describe("detalhe e visualizações", () => {
		test("traz imagens e categoria, e conta 1 visualização", async () => {
			await sql("INSERT INTO imagens_produto (idProduto, url_imagem) VALUES (?, 'https://img/r50-2.jpg')", [pCanon])
			const r = await api("GET", `/produtos/${pCanon}`)
			expect(r.status).toBe(200)
			expect(r.body.imagens).toHaveLength(1)
			expect(r.body.categoria.nome).toBe("Câmeras")
			expect(r.body.visualizacoes).toBe(1)
		})

		test("3 acessos ao mesmo tempo contam 3 visualizações", async () => {
			await Promise.all([1, 2, 3].map(() => api("GET", `/produtos/${pSony}`)))
			const [{ visualizacoes }] = await sql("SELECT visualizacoes FROM produtos WHERE codProduto = ?", [pSony])
			expect(visualizacoes).toBe(3)
		})

		test("o admin abrindo não conta visualização", async () => {
			await api("GET", `/produtos/${pCanon}`)
			await api("GET", `/produtos/${pCanon}`)
			const r = await api("GET", `/produtos/${pCanon}`, null, admin)
			expect(r.body.visualizacoes).toBe(3)
		})

		test("produto que não existe dá 404", async () => {
			expect((await api("GET", "/produtos/99999")).status).toBe(404)
		})

		test("mais vistos, em ordem e com limite", async () => {
			await api("GET", `/produtos/${pLente}`)
			const r = await api("GET", "/produtos/mais-vistos?limite=3")
			expect(r.status).toBe(200)
			const vistas = r.body.map((p) => p.visualizacoes)
			expect(vistas).toHaveLength(3)
			expect([...vistas].sort((a, b) => b - a)).toEqual(vistas)
		})

		test("ordenar=mais_vistos na listagem", async () => {
			const r = await api("GET", "/produtos?ordenar=mais_vistos")
			expect(r.body[0].visualizacoes).toBe(3)
		})
	})

	describe("editar", () => {
		test("preço e promoção, sem mexer no resto", async () => {
			const r = await api("PUT", `/produtos/${pCanon}`, { preco: 3999.9, promocao: true }, admin)
			expect(r.status).toBe(200)
			expect(r.body).toMatchObject({ preco: 3999.9, promocao: true, nome: "Canon R50" })
		})

		test("sem campos dá 400", async () => {
			expect((await api("PUT", `/produtos/${pCanon}`, {}, admin)).status).toBe(400)
		})

		test("categoria que não existe dá 404", async () => {
			expect((await api("PUT", `/produtos/${pCanon}`, { idCategoria: 99999 }, admin)).status).toBe(404)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("PUT", `/produtos/${pCanon}`, { preco: 1 }, user)).status).toBe(403)
		})

		test("produto que não existe dá 404", async () => {
			expect((await api("PUT", "/produtos/99999", { preco: 1 }, admin)).status).toBe(404)
		})
	})

	describe("imagens extras", () => {
		let idImagem

		test("adicionar", async () => {
			const r = await api("POST", `/produtos/${pSony}/imagens`, { url_imagem: "https://img/a7-1.jpg" }, admin)
			expect(r.status).toBe(201)
			idImagem = r.body.codImagemProduto
			expect(idImagem).toEqual(expect.any(Number))
		})

		test("sem url dá 400", async () => {
			expect((await api("POST", `/produtos/${pSony}/imagens`, {}, admin)).status).toBe(400)
		})

		test("em produto que não existe dá 404", async () => {
			expect((await api("POST", "/produtos/99999/imagens", { url_imagem: "x" }, admin)).status).toBe(404)
		})

		test("como usuário comum dá 403", async () => {
			expect((await api("POST", `/produtos/${pSony}/imagens`, { url_imagem: "x" }, user)).status).toBe(403)
		})

		test("remover (204), e de novo dá 404", async () => {
			expect((await api("DELETE", `/produtos/imagens/${idImagem}`, null, admin)).status).toBe(204)
			expect((await api("DELETE", `/produtos/imagens/${idImagem}`, null, admin)).status).toBe(404)
		})
	})

	describe("excluir produto já vendido: só desativa", () => {
		beforeAll(async () => {
			const pedido = await sql("INSERT INTO pedidos (idUsuario, valor_total, createdAt, updatedAt) VALUES (?, 12999, NOW(), NOW())", [idUser])
			await sql(
				"INSERT INTO itens_pedido (idPedido, idProduto, quantidade, preco_unitario, createdAt, updatedAt) VALUES (?, ?, 1, 12999, NOW(), NOW())",
				[pedido.insertId, pSony]
			)
		})

		test("responde 200 dizendo que desativou", async () => {
			const r = await api("DELETE", `/produtos/${pSony}`, null, admin)
			expect(r.status).toBe(200)
			expect(r.body.message).toMatch(/desativado/)
		})

		test("no banco continua existindo, com ativo = 0", async () => {
			const [linha] = await sql("SELECT ativo FROM produtos WHERE codProduto = ?", [pSony])
			expect(linha.ativo).toBe(0)
		})

		test("some da loja para visitante e para usuário logado", async () => {
			expect(nomes((await api("GET", "/produtos")).body)).not.toContain("Sony A7")
			expect((await api("GET", `/produtos/${pSony}`)).status).toBe(404)
			expect((await api("GET", `/produtos/${pSony}`, null, user)).status).toBe(404)
			expect(nomes((await api("GET", "/produtos/mais-vistos")).body)).not.toContain("Sony A7")
		})

		test("?inativos=true só funciona para o admin", async () => {
			expect(nomes((await api("GET", "/produtos?inativos=true")).body)).not.toContain("Sony A7")
			expect(nomes((await api("GET", "/produtos?inativos=true", null, admin)).body)).toContain("Sony A7")
		})

		test("o admin ainda abre e reativa", async () => {
			const r = await api("GET", `/produtos/${pSony}`, null, admin)
			expect(r.status).toBe(200)
			expect(r.body.ativo).toBe(false)
			const reativado = await api("PUT", `/produtos/${pSony}`, { ativo: true }, admin)
			expect(reativado.body.ativo).toBe(true)
		})

		test("token inválido numa rota pública ainda lista", async () => {
			expect((await api("GET", "/produtos", null, "token-quebrado")).status).toBe(200)
		})
	})

	describe("excluir produto nunca vendido: apaga de verdade", () => {
		test("como usuário comum dá 403", async () => {
			expect((await api("DELETE", `/produtos/${pCanon}`, null, user)).status).toBe(403)
		})

		test("apaga junto imagem, item de carrinho e favorito", async () => {
			const carrinho = await sql("INSERT INTO carrinho (idUsuario, createdAt, updatedAt) VALUES (?, NOW(), NOW())", [idUser])
			await sql("INSERT INTO itens_carrinho (idCarrinho, idProduto, quantidade) VALUES (?, ?, 1)", [carrinho.insertId, pCanon])
			await sql("INSERT INTO favoritos (idUsuario, idProduto) VALUES (?, ?)", [idUser, pCanon])

			expect((await api("DELETE", `/produtos/${pCanon}`, null, admin)).status).toBe(204)

			for (const [tabela, coluna] of [["produtos", "codProduto"], ["imagens_produto", "idProduto"], ["itens_carrinho", "idProduto"], ["favoritos", "idProduto"]]) {
				const [{ n }] = await sql(`SELECT COUNT(*) n FROM ${tabela} WHERE ${coluna} = ?`, [pCanon])
				expect(n).toBe(0)
			}
		})

		test("de novo dá 404", async () => {
			expect((await api("DELETE", `/produtos/${pCanon}`, null, admin)).status).toBe(404)
		})

		test("categoria que ainda tem produtos não pode ser excluída", async () => {
			expect((await api("DELETE", `/categorias/${catLen}`, null, admin)).status).toBe(409)
		})
	})
})

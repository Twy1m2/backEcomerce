const { api, sql, criarUsuario, criarCategoria, criarProduto, endereco, estoque, usosCupom } = require("./helpers")

describe("Pedidos (checkout)", () => {
	let admin, ana, bia
	let pCanon, pLente, pUltima, pBarato
	let endAnaCasa, endAnaTrab, endBia
	let ped1, ped2, ped3

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Pedidos", { admin: true })).token
		ana = await criarUsuario("Ana Pedidos")
		bia = await criarUsuario("Bia Pedidos")
		const cat = await criarCategoria(admin, "Câmeras")
		pCanon = await criarProduto(admin, cat, { nome: "Canon", preco: 4599.9, estoque: 5 })
		pLente = await criarProduto(admin, cat, { nome: "Lente", preco: 899.5, estoque: 10 })
		pUltima = await criarProduto(admin, cat, { nome: "Última unidade", preco: 100, estoque: 1 })
		pBarato = await criarProduto(admin, cat, { nome: "Barato", preco: 50, estoque: 10 })

		const novoCupom = (codigo, desconto, usos, validade = "2099-12-31") =>
			api("POST", "/cupons", { codigo, desconto, validade, usos }, admin)
		await novoCupom("NATAL10", 10, 2)
		await novoCupom("VENCIDO", 10, 5, "2020-01-01")
		await novoCupom("ULTIMO", 50, 1)
		await novoCupom("TUDO", 100, 5)

		await api("POST", "/carrinho/itens", { idProduto: pCanon, quantidade: 2 }, ana.token) // 9199,80
	})

	describe("antes de comprar", () => {
		test("carrinho vazio dá 400", async () => {
			const r = await api("POST", "/pedidos", {}, bia.token)
			expect(r.status).toBe(400)
			expect(r.body.message).toMatch(/vazio/)
		})

		test("sem endereço cadastrado dá 400", async () => {
			const r = await api("POST", "/pedidos", {}, ana.token)
			expect(r.status).toBe(400)
			expect(r.body.message).toMatch(/endereço/)
		})

		test("endereço de outra pessoa dá 404, e idEndereco inválido dá 400", async () => {
			endAnaCasa = (await api("POST", "/enderecos", endereco({ apelido: "Casa" }), ana.token)).body.codEndereco
			endAnaTrab = (await api("POST", "/enderecos", endereco({ apelido: "Trabalho", logradouro: "Rua Augusta", numero: "50", complemento: "Sala 3" }), ana.token)).body.codEndereco
			endBia = (await api("POST", "/enderecos", endereco({ cidade: "Campinas" }), bia.token)).body.codEndereco

			expect((await api("POST", "/pedidos", { idEndereco: endBia }, ana.token)).status).toBe(404)
			expect((await api("POST", "/pedidos", { idEndereco: "abc" }, ana.token)).status).toBe(400)
		})

		test("cupom vencido dá 400 e nada muda (estoque e carrinho iguais)", async () => {
			expect((await api("POST", "/pedidos", { codigo_cupom: "VENCIDO" }, ana.token)).status).toBe(400)
			expect(await estoque(pCanon)).toBe(5)
			expect((await api("GET", "/carrinho", null, ana.token)).body.itens).toHaveLength(1)
		})
	})

	describe("compra com cupom", () => {
		beforeAll(async () => {
			const r = await api("POST", "/pedidos", { codigo_cupom: "natal10" }, ana.token)
			expect(r.status).toBe(201)
			ped1 = r.body
		})

		test("nasce PENDENTE, com data", () => {
			expect(ped1.status).toBe("PENDENTE")
			expect(ped1.createdAt).toBeTruthy()
		})

		test("valores: 9199,80 − 919,98 = 8279,82", () => {
			expect(ped1).toMatchObject({ subtotal: 9199.8, desconto: 919.98, valor_total: 8279.82, codigo_cupom: "NATAL10" })
		})

		test("itens com o preço do momento", () => {
			expect(ped1.itens).toHaveLength(1)
			expect(ped1.itens[0]).toMatchObject({ preco_unitario: 4599.9, quantidade: 2 })
			expect(ped1.itens[0].produto.nome).toBe("Canon")
		})

		test("baixa o estoque (5 → 3), gasta um uso do cupom (2 → 1) e esvazia o carrinho", async () => {
			expect(await estoque(pCanon)).toBe(3)
			expect(await usosCupom("NATAL10")).toBe(1)
			expect((await api("GET", "/carrinho", null, ana.token)).body.itens).toHaveLength(0)
		})

		test("sem idEndereco, usa o principal e guarda uma cópia (sem o id)", () => {
			expect(ped1.endereco_entrega).toMatchObject({ apelido: "Casa", cep: "01310100" })
			expect(ped1.endereco_entrega).not.toHaveProperty("codEndereco")
		})

		test("editar o endereço depois não muda o pedido", async () => {
			await api("PUT", `/enderecos/${endAnaCasa}`, { numero: "9999" }, ana.token)
			const r = await api("GET", `/pedidos/${ped1.codPedido}`, null, ana.token)
			expect(r.body.endereco_entrega.numero).toBe("1000")
		})

		test("mudar o preço do produto depois não muda o pedido", async () => {
			await api("PUT", `/produtos/${pCanon}`, { preco: 1 }, admin)
			const r = await api("GET", `/pedidos/${ped1.codPedido}`, null, ana.token)
			expect(r.body.itens[0].preco_unitario).toBe(4599.9)
			expect(r.body.valor_total).toBe(8279.82)
			await api("PUT", `/produtos/${pCanon}`, { preco: 4599.9 }, admin)
		})

		test("o admin vê o endereço na lista", async () => {
			const r = await api("GET", "/pedidos", null, admin)
			const pedido = r.body.find((p) => p.codPedido === ped1.codPedido)
			expect(pedido.endereco_entrega.logradouro).toBe("Av. Paulista")
		})
	})

	describe("outros casos de compra", () => {
		test("sem cupom", async () => {
			await api("POST", "/carrinho/itens", { idProduto: pLente, quantidade: 3 }, bia.token)
			const r = await api("POST", "/pedidos", {}, bia.token)
			expect(r.status).toBe(201)
			expect(r.body).toMatchObject({ desconto: 0, valor_total: 2698.5, codigo_cupom: null })
			ped2 = r.body
		})

		test("estoque acabou antes de finalizar: 409 e nada é gravado", async () => {
			await api("POST", "/carrinho/itens", { idProduto: pCanon, quantidade: 3 }, ana.token)
			await sql("UPDATE produtos SET estoque = 2 WHERE codProduto = ?", [pCanon])
			const r = await api("POST", "/pedidos", {}, ana.token)
			expect(r.status).toBe(409)
			expect(r.body.message).toMatch(/2 unidade/)
			expect(await estoque(pCanon)).toBe(2)
			expect((await api("GET", "/pedidos/me", null, ana.token)).body).toHaveLength(1)
			await sql("UPDATE produtos SET estoque = 3 WHERE codProduto = ?", [pCanon])
		})

		test("produto desativado no carrinho: 409", async () => {
			await sql("UPDATE produtos SET ativo = 0 WHERE codProduto = ?", [pCanon])
			const r = await api("POST", "/pedidos", {}, ana.token)
			expect(r.status).toBe(409)
			expect(r.body.message).toMatch(/disponível/)
			await sql("UPDATE produtos SET ativo = 1 WHERE codProduto = ?", [pCanon])
			await api("DELETE", "/carrinho", null, ana.token)
		})

		test("cupom de 100% e endereço escolhido", async () => {
			await api("POST", "/carrinho/itens", { idProduto: pLente, quantidade: 1 }, ana.token)
			const r = await api("POST", "/pedidos", { codigo_cupom: "TUDO", idEndereco: endAnaTrab }, ana.token)
			expect(r.status).toBe(201)
			expect(r.body).toMatchObject({ valor_total: 0, desconto: 899.5 })
			expect(r.body.endereco_entrega).toMatchObject({ logradouro: "Rua Augusta", complemento: "Sala 3" })
			ped3 = r.body
		})
	})

	describe("compras ao mesmo tempo", () => {
		test("duas pessoas e a última unidade: uma compra (201), a outra recebe 409", async () => {
			await api("POST", "/carrinho/itens", { idProduto: pUltima }, ana.token)
			await api("POST", "/carrinho/itens", { idProduto: pUltima }, bia.token)
			const respostas = await Promise.all([api("POST", "/pedidos", {}, ana.token), api("POST", "/pedidos", {}, bia.token)])
			expect(respostas.map((r) => r.status).sort()).toEqual([201, 409])
			expect(await estoque(pUltima)).toBe(0)
			await api("DELETE", "/carrinho", null, ana.token)
			await api("DELETE", "/carrinho", null, bia.token)
		})

		test("o último uso de um cupom: um usa (201), o outro recebe 400", async () => {
			await api("POST", "/carrinho/itens", { idProduto: pBarato }, ana.token)
			await api("POST", "/carrinho/itens", { idProduto: pBarato }, bia.token)
			const respostas = await Promise.all([
				api("POST", "/pedidos", { codigo_cupom: "ULTIMO" }, ana.token),
				api("POST", "/pedidos", { codigo_cupom: "ULTIMO" }, bia.token)
			])
			expect(respostas.map((r) => r.status).sort()).toEqual([201, 400])
			expect(await usosCupom("ULTIMO")).toBe(0)
			await api("DELETE", "/carrinho", null, ana.token)
			await api("DELETE", "/carrinho", null, bia.token)
		})
	})

	describe("consultas", () => {
		test("meus pedidos: só os da Ana, o mais recente primeiro", async () => {
			const r = await api("GET", "/pedidos/me", null, ana.token)
			expect(r.status).toBe(200)
			r.body.forEach((p) => expect(p.idUsuario).toBe(ana.id))
			expect(r.body[r.body.length - 1].codPedido).toBe(ped1.codPedido)
		})

		test("pedido de outra pessoa dá 404", async () => {
			expect((await api("GET", `/pedidos/${ped2.codPedido}`, null, ana.token)).status).toBe(404)
		})

		test("o admin abre qualquer pedido, com o cliente", async () => {
			const r = await api("GET", `/pedidos/${ped2.codPedido}`, null, admin)
			expect(r.status).toBe(200)
			expect(r.body.usuario.email).toBe(bia.email)
		})

		test("listar todos é só para o admin (403)", async () => {
			expect((await api("GET", "/pedidos", null, ana.token)).status).toBe(403)
		})

		test("o admin filtra por status", async () => {
			const r = await api("GET", "/pedidos?status=pendente", null, admin)
			expect(r.body.length).toBeGreaterThanOrEqual(3)
			r.body.forEach((p) => expect(p.status).toBe("PENDENTE"))
			expect((await api("GET", "/pedidos?status=xyz", null, admin)).status).toBe(400)
		})

		test("pedido que não existe dá 404", async () => {
			expect((await api("GET", "/pedidos/99999", null, admin)).status).toBe(404)
		})
	})

	describe("status do pedido", () => {
		const mudar = (pedido, status, token = admin) => api("PATCH", `/pedidos/${pedido.codPedido}/status`, { status }, token)

		test("usuário comum não muda status (403)", async () => {
			expect((await mudar(ped2, "PAGO", ana.token)).status).toBe(403)
		})

		test("não pula etapa (PENDENTE → ENTREGUE dá 409) e status inválido dá 400", async () => {
			expect((await mudar(ped2, "ENTREGUE")).status).toBe(409)
			expect((await mudar(ped2, "voando")).status).toBe(400)
		})

		test("PENDENTE → PAGO → ENVIADO → ENTREGUE", async () => {
			expect((await mudar(ped2, "pago")).body.status).toBe("PAGO")
			expect((await api("PATCH", `/pedidos/${ped2.codPedido}/cancelar`, null, bia.token)).status).toBe(409) // cliente só cancela PENDENTE
			expect((await mudar(ped2, "ENVIADO")).body.status).toBe("ENVIADO")
			expect((await mudar(ped2, "CANCELADO")).status).toBe(409) // depois de enviado, não cancela
			expect((await mudar(ped2, "ENTREGUE")).body.status).toBe("ENTREGUE")
			expect((await mudar(ped2, "PAGO")).status).toBe(409) // ENTREGUE é final
		})
	})

	describe("cancelar", () => {
		test("outra pessoa não cancela (404)", async () => {
			expect((await api("PATCH", `/pedidos/${ped1.codPedido}/cancelar`, null, bia.token)).status).toBe(404)
		})

		test("o cliente cancela o próprio pedido PENDENTE; volta o estoque e o uso do cupom", async () => {
			const estoqueAntes = await estoque(pCanon)
			const usosAntes = await usosCupom("NATAL10")
			const r = await api("PATCH", `/pedidos/${ped1.codPedido}/cancelar`, null, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.status).toBe("CANCELADO")
			expect(await estoque(pCanon)).toBe(estoqueAntes + 2)
			expect(await usosCupom("NATAL10")).toBe(usosAntes + 1)
		})

		test("cancelar de novo dá 409", async () => {
			expect((await api("PATCH", `/pedidos/${ped1.codPedido}/cancelar`, null, ana.token)).status).toBe(409)
		})

		test("o admin cancela um pedido PAGO e o estoque volta", async () => {
			const estoqueAntes = await estoque(pLente)
			await api("PATCH", `/pedidos/${ped3.codPedido}/status`, { status: "PAGO" }, admin)
			const r = await api("PATCH", `/pedidos/${ped3.codPedido}/status`, { status: "CANCELADO" }, admin)
			expect(r.body.status).toBe("CANCELADO")
			expect(await estoque(pLente)).toBe(estoqueAntes + 1)
		})

		test("cancelar um pedido cujo cupom foi apagado não quebra", async () => {
			const [vencedor] = await sql("SELECT codPedido, idUsuario FROM pedidos WHERE codigo_cupom = 'ULTIMO'")
			const [{ codCupom }] = await sql("SELECT codCupom FROM cupons WHERE codigo = 'ULTIMO'")
			await api("DELETE", `/cupons/${codCupom}`, null, admin)
			const dono = vencedor.idUsuario === ana.id ? ana : bia
			const r = await api("PATCH", `/pedidos/${vencedor.codPedido}/cancelar`, null, dono.token)
			expect(r.status).toBe(200)
			expect(r.body).toMatchObject({ status: "CANCELADO", codigo_cupom: "ULTIMO" })
		})
	})

	describe("histórico protegido", () => {
		test("produto que já foi vendido só é desativado", async () => {
			const r = await api("DELETE", `/produtos/${pLente}`, null, admin)
			expect(r.status).toBe(200)
			expect(r.body.message).toMatch(/desativado/)
		})

		test("o pedido antigo continua mostrando o produto", async () => {
			const r = await api("GET", `/pedidos/${ped2.codPedido}`, null, bia.token)
			expect(r.body.itens[0].produto.nome).toBe("Lente")
		})

		test("usuário com pedidos não pode apagar a conta (409)", async () => {
			expect((await api("DELETE", `/usuarios/${bia.id}`, null, bia.token)).status).toBe(409)
		})
	})
})

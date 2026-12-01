const { api, criarUsuario, criarCategoria, criarProduto, usosCupom } = require("./helpers")

describe("Cupons", () => {
	let admin, ana
	let idNatal

	const cupom = (extra) => ({ codigo: "TESTEX", desconto: 5, validade: "2099-01-01", usos: 1, ...extra })

	beforeAll(async () => {
		admin = (await criarUsuario("Admin Cupons", { admin: true })).token
		ana = (await criarUsuario("Ana Cupons")).token
		const cat = await criarCategoria(admin, "Câmeras")
		const canon = await criarProduto(admin, cat, { nome: "Canon", preco: 4599.9, estoque: 5 })
		await api("POST", "/carrinho/itens", { idProduto: canon, quantidade: 2 }, ana) // 9199,80
	})

	describe("cadastrar (admin)", () => {
		test("como usuário comum dá 403", async () => {
			expect((await api("POST", "/cupons", cupom(), ana)).status).toBe(403)
		})

		test("o código fica em maiúsculas e sem espaços nas pontas", async () => {
			const r = await api("POST", "/cupons", cupom({ codigo: " natal10 ", desconto: 10, validade: "2099-12-31", usos: 2 }), admin)
			expect(r.status).toBe(201)
			expect(r.body).toMatchObject({ codigo: "NATAL10", desconto: 10 })
			idNatal = r.body.codCupom
		})

		test("uma data sem hora vale até o fim daquele dia", async () => {
			const r = await api("GET", `/cupons/${idNatal}`, null, admin)
			expect(new Date(r.body.validade).getHours()).toBe(23)
		})

		test("código repetido, mesmo com outra caixa, dá 409", async () => {
			expect((await api("POST", "/cupons", cupom({ codigo: "Natal10" }), admin)).status).toBe(409)
		})

		test.each([
			["desconto 0%", { desconto: 0 }],
			["desconto 101%", { desconto: 101 }],
			["desconto em texto", { desconto: "abc" }],
			["validade inválida", { validade: "ontem" }],
			["usos negativo", { usos: -1 }],
			["código com espaço", { codigo: "a b" }]
		])("%s dá 400", async (_, extra) => {
			expect((await api("POST", "/cupons", cupom(extra), admin)).status).toBe(400)
		})

		test("faltando campos dá 400", async () => {
			expect((await api("POST", "/cupons", { codigo: "TESTEX" }, admin)).status).toBe(400)
		})
	})

	describe("listar e editar (admin)", () => {
		beforeAll(async () => {
			await api("POST", "/cupons", cupom({ codigo: "VENCIDO", desconto: 10, validade: "2020-01-01", usos: 5 }), admin)
			await api("POST", "/cupons", cupom({ codigo: "INATIVO", desconto: 10, usos: 5, ativo: false }), admin)
			await api("POST", "/cupons", cupom({ codigo: "ESGOTADO", desconto: 10, usos: 0 }), admin)
		})

		test("admin lista todos", async () => {
			const r = await api("GET", "/cupons", null, admin)
			expect(r.status).toBe(200)
			expect(r.body).toHaveLength(4)
		})

		test("usuário comum não lista (403)", async () => {
			expect((await api("GET", "/cupons", null, ana)).status).toBe(403)
		})

		test("editar o desconto", async () => {
			const r = await api("PUT", `/cupons/${idNatal}`, { desconto: 15 }, admin)
			expect(r.status).toBe(200)
			expect(r.body.desconto).toBe(15)
			await api("PUT", `/cupons/${idNatal}`, { desconto: 10 }, admin)
		})

		test("trocar para o código de outro cupom dá 409", async () => {
			expect((await api("PUT", `/cupons/${idNatal}`, { codigo: "vencido" }, admin)).status).toBe(409)
		})
	})

	describe("validar no carrinho (prévia)", () => {
		test("mostra subtotal, desconto e total (10% de 9199,80)", async () => {
			const r = await api("POST", "/cupons/validar", { codigo: "natal10" }, ana)
			expect(r.status).toBe(200)
			expect(r.body).toMatchObject({ subtotal: 9199.8, desconto: 919.98, total: 8279.82 })
		})

		test("validar NÃO gasta o cupom", async () => {
			expect(await usosCupom("NATAL10")).toBe(2)
		})

		test.each([
			["vencido", "VENCIDO", /expirou/],
			["inativo", "INATIVO", /ativo/],
			["esgotado", "ESGOTADO", /usado/]
		])("cupom %s dá 400", async (_, codigo, mensagem) => {
			const r = await api("POST", "/cupons/validar", { codigo }, ana)
			expect(r.status).toBe(400)
			expect(r.body.message).toMatch(mensagem)
		})

		test("cupom que não existe dá 404", async () => {
			expect((await api("POST", "/cupons/validar", { codigo: "NAOEXISTE" }, ana)).status).toBe(404)
		})

		test("sem login dá 401", async () => {
			expect((await api("POST", "/cupons/validar", { codigo: "NATAL10" })).status).toBe(401)
		})
	})

	test("excluir (admin)", async () => {
		expect((await api("DELETE", `/cupons/${idNatal}`, null, admin)).status).toBe(204)
		expect((await api("GET", `/cupons/${idNatal}`, null, admin)).status).toBe(404)
	})
})

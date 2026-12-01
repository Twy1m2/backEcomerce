const { api, sql, criarUsuario, endereco } = require("./helpers")

describe("Endereços", () => {
	let ana, bia
	let e1, e2

	beforeAll(async () => {
		ana = await criarUsuario("Ana Enderecos")
		bia = await criarUsuario("Bia Enderecos")
	})

	test("sem token dá 401", async () => {
		expect((await api("GET", "/enderecos")).status).toBe(401)
	})

	describe("cadastrar", () => {
		test("o primeiro vira principal; CEP fica só com dígitos e UF em maiúsculas", async () => {
			const r = await api("POST", "/enderecos", endereco({ apelido: "Casa", estado: "sp" }), ana.token)
			expect(r.status).toBe(201)
			expect(r.body).toMatchObject({ cep: "01310100", estado: "SP", principal: true })
			e1 = r.body.codEndereco
		})

		test("o segundo não é principal", async () => {
			const r = await api("POST", "/enderecos", endereco({ apelido: "Trabalho", numero: "S/N" }), ana.token)
			expect(r.status).toBe(201)
			expect(r.body.principal).toBe(false)
			e2 = r.body.codEndereco
		})

		test.each([
			["CEP inválido", { cep: "123" }],
			["estado inválido", { estado: "XX" }],
			["sem rua", { logradouro: "" }]
		])("%s dá 400", async (_, extra) => {
			expect((await api("POST", "/enderecos", endereco(extra), ana.token)).status).toBe(400)
		})

		test("3 cadastros ao mesmo tempo no primeiro endereço: exatamente 1 principal", async () => {
			await Promise.all([1, 2, 3].map(() => api("POST", "/enderecos", endereco(), bia.token)))
			const [{ n }] = await sql("SELECT COUNT(*) n FROM enderecos WHERE idUsuario = ? AND principal = 1", [bia.id])
			expect(n).toBe(1)
		})
	})

	describe("principal", () => {
		test("trocar o principal", async () => {
			const r = await api("PATCH", `/enderecos/${e2}/principal`, null, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.principal).toBe(true)
		})

		test("só um principal, e ele vem primeiro na lista", async () => {
			const r = await api("GET", "/enderecos", null, ana.token)
			expect(r.body.filter((e) => e.principal)).toHaveLength(1)
			expect(r.body[0].codEndereco).toBe(e2)
		})
	})

	describe("endereço de outra pessoa", () => {
		test("ver dá 404", async () => {
			expect((await api("GET", `/enderecos/${e1}`, null, bia.token)).status).toBe(404)
		})

		test("editar dá 404", async () => {
			expect((await api("PUT", `/enderecos/${e1}`, { numero: "2000" }, bia.token)).status).toBe(404)
		})
	})

	describe("editar e apagar", () => {
		test("editar só um campo", async () => {
			const r = await api("PUT", `/enderecos/${e1}`, { numero: "2000" }, ana.token)
			expect(r.status).toBe(200)
			expect(r.body.numero).toBe("2000")
			expect(r.body.logradouro).toBe("Av. Paulista")
		})

		test("apagar o principal promove o que sobrou", async () => {
			expect((await api("DELETE", `/enderecos/${e2}`, null, ana.token)).status).toBe(204)
			const r = await api("GET", "/enderecos", null, ana.token)
			expect(r.body).toHaveLength(1)
			expect(r.body[0].principal).toBe(true)
		})

		test("apagar o usuário (sem pedidos) leva os endereços junto", async () => {
			expect((await api("DELETE", `/usuarios/${bia.id}`, null, bia.token)).status).toBe(204)
			const [{ n }] = await sql("SELECT COUNT(*) n FROM enderecos WHERE idUsuario = ?", [bia.id])
			expect(n).toBe(0)
		})
	})
})

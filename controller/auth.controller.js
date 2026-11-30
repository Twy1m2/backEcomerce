const authService = require("../services/auth.service")
const tratarErro = require("../utils/tratarErro")

// usuário comum: { token, usuario }
// admin: { precisaCodigo: true, desafio, email, reenviarEm } (o código vai por e-mail)
async function login(req, res) {
	try {
		const resultado = await authService.login(req.body, req.ip)
		res.status(200).json(resultado)
	} catch (err) {
		tratarErro(res, err)
	}
}

// { desafio, codigo } -> { token, usuario }
async function verificarCodigo(req, res) {
	try {
		res.status(200).json(await authService.verificarCodigo(req.body))
	} catch (err) {
		tratarErro(res, err)
	}
}

// { desafio } -> { desafio (novo), email, reenviarEm }
async function reenviarCodigo(req, res) {
	try {
		res.status(200).json(await authService.reenviarCodigo(req.body))
	} catch (err) {
		tratarErro(res, err)
	}
}

module.exports = {
	login,
	verificarCodigo,
	reenviarCodigo
}

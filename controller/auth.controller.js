const authService = require("../services/auth.service")
const tratarErro = require("../utils/tratarErro")

// { email, senha } -> { token, usuario }
async function login(req, res) {
	try {
		const resultado = await authService.login(req.body, req.ip)
		res.status(200).json(resultado)
	} catch (err) {
		tratarErro(res, err)
	}
}

module.exports = {
	login
}

const express = require("express")
const authController = require("../controller/auth.controller")

const router = express.Router()

// público
router.post("/login", authController.login)
// 2ª etapa do login do admin (código enviado por e-mail)
router.post("/login/verificar", authController.verificarCodigo)
router.post("/login/reenviar", authController.reenviarCodigo)

module.exports = router

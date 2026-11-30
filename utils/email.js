const nodemailer = require("nodemailer")

// Envio de e-mail via SMTP (Gmail, Outlook, Mailtrap...). Configurado no .env:
// SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS e EMAIL_FROM.
//
// Sem SMTP_HOST (desenvolvimento), o e-mail NÃO é enviado: o conteúdo aparece no
// console do servidor, para dar para testar o login do admin sem configurar nada.
const configurado = Boolean(process.env.SMTP_HOST)

const transporte = configurado
	? nodemailer.createTransport({
			host: process.env.SMTP_HOST,
			port: Number(process.env.SMTP_PORT) || 587,
			secure: Number(process.env.SMTP_PORT) === 465, // 465 = SSL direto; 587 = STARTTLS
			auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined
		})
	: null

async function enviarEmail({ para, assunto, texto, html }) {
	if (!configurado) {
		console.log(`\n[e-mail não enviado: SMTP_HOST vazio no .env]\nPara: ${para}\nAssunto: ${assunto}\n${texto}\n`)
		return
	}

	await transporte.sendMail({
		from: process.env.EMAIL_FROM || process.env.SMTP_USER,
		to: para,
		subject: assunto,
		text: texto,
		html
	})
}

module.exports = { enviarEmail }

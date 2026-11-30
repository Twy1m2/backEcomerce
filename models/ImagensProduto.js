const { DataTypes } = require("sequelize")
const conn = require("../db/conn")

const ImagemProduto = conn.define(
	"imagemProduto",
	{
		codImagemProduto: {
			type: DataTypes.INTEGER,
			primaryKey: true,
			autoIncrement: true
		},
		idProduto: {
			type: DataTypes.INTEGER,
			allowNull: false,
			references: {
				model: "produtos",
				key: "codProduto"
			}
		},
		url_imagem: {
			type: DataTypes.STRING(255),
			allowNull: false
		}
	},
	{
		tableName: "imagens_produto",
		timestamps: false
	}
)

module.exports = ImagemProduto

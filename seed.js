// Popula o banco com categorias, produtos (com imagens extras) e cupons. Não cria usuários.
// Rodar depois do "npm run sync":  npm run seed
// Pode rodar mais de uma vez: o que já existe (mesmo nome / mesmo código) é pulado,
// exceto produtos com as fotos antigas do picsum, que recebem as fotos reais.

const conn = require("./db/conn")
const { Categoria, Produto, ImagemProduto, Cupom } = require("./models/rel")

// fotos reais dos produtos, do Wikimedia Commons (licenças livres, links estáveis).
// a 1ª de cada lista vira a imagem_principal; as demais viram imagens extras (galeria/hover)
const COMMONS = "https://upload.wikimedia.org/wikipedia/commons/thumb/"
const IMAGENS = {
	"Canon EOS R6 Mark II": [
		"5/5a/Canon_EOS_R6_Mark_II_9_jan_2023a.jpg/960px-Canon_EOS_R6_Mark_II_9_jan_2023a.jpg",
		"c/c8/Canon_EOS_R6_Mark_II_9_jan_2023b.jpg/960px-Canon_EOS_R6_Mark_II_9_jan_2023b.jpg",
		"c/c4/Canon_EOS_R6_Mark_II%2BRF_24-105mm_f4-7.1_IS_STM.jpg/960px-Canon_EOS_R6_Mark_II%2BRF_24-105mm_f4-7.1_IS_STM.jpg",
	],
	"Sony Alpha a7 IV": [
		"0/0a/Sony_Alpha_7_Mark_IV.jpg/960px-Sony_Alpha_7_Mark_IV.jpg",
		"8/8b/Sony_A7_IV_(ILCE-7M4)_-_by_Henry_S%C3%B6derlund_(51739988735).jpg/960px-Sony_A7_IV_(ILCE-7M4)_-_by_Henry_S%C3%B6derlund_(51739988735).jpg",
		"f/ff/Sony.alpha.7IV.G-Master.24-105mm.DSC00141.jpg/960px-Sony.alpha.7IV.G-Master.24-105mm.DSC00141.jpg",
	],
	"Fujifilm X-T5": [
		"3/31/Fujifilm_X-T5_4_nov_2022a.jpg/960px-Fujifilm_X-T5_4_nov_2022a.jpg",
		"c/c4/Fujifilm_X-T5_4_nov_2022g.jpg/960px-Fujifilm_X-T5_4_nov_2022g.jpg",
		"3/31/Fujifilm_X-T5_4_nov_2022d.jpg/960px-Fujifilm_X-T5_4_nov_2022d.jpg",
	],
	"Nikon Z50": [
		"8/86/Nikon_Z_50_0.jpg/960px-Nikon_Z_50_0.jpg",
		"2/21/Nikon_Z_50_2.jpg/960px-Nikon_Z_50_2.jpg",
		"5/59/Nikon_Z_50_Nikkor_Z_DX_16-50_VR.jpg/960px-Nikon_Z_50_Nikkor_Z_DX_16-50_VR.jpg",
	],
	"Canon RF 50mm f/1.8 STM": [
		"8/8d/Canon_RF_50mm_F1.8_STM_(1-1_cropped).jpg/960px-Canon_RF_50mm_F1.8_STM_(1-1_cropped).jpg",
		"8/80/Canon_RF_50mm_F1.8_STM.jpg/960px-Canon_RF_50mm_F1.8_STM.jpg",
		"2/26/Canon_R50_with_RF-50_mm_lens.jpg/960px-Canon_R50_with_RF-50_mm_lens.jpg",
	],
	"Sony FE 24-70mm f/2.8 GM II": [
		"e/ea/Sony_FE_24-70mm_F2.8_GM.jpg/960px-Sony_FE_24-70mm_F2.8_GM.jpg",
		"f/f3/Sony_FE_24-70mm_F2.8_GM_20230213_141605.jpg/960px-Sony_FE_24-70mm_F2.8_GM_20230213_141605.jpg",
		"d/df/Sony_CineAlta_BURANO_with_Sony_FE_24-70mm_F2.8_GM_II_20250726120012.jpg/960px-Sony_CineAlta_BURANO_with_Sony_FE_24-70mm_F2.8_GM_II_20250726120012.jpg",
	],
	"Sigma 35mm f/1.4 DG DN Art": [
		"e/e7/Sigma_35mm_F1.4_DG_DN_Art,_Sony_E_-_by_Henry_S%C3%B6derlund_(51193475283).jpg/960px-Sigma_35mm_F1.4_DG_DN_Art,_Sony_E_-_by_Henry_S%C3%B6derlund_(51193475283).jpg",
	],
	"Godox V1 Flash": [
		"7/77/Godox_V1Pro-S_flash_20250517102428.jpg/960px-Godox_V1Pro-S_flash_20250517102428.jpg",
		"8/8c/Canon_EOS_R6_Mark_II_with_EF24-105mm_f4L_IS_USM_and_Godox_V1_Flash_20250322161831.jpg/960px-Canon_EOS_R6_Mark_II_with_EF24-105mm_f4L_IS_USM_and_Godox_V1_Flash_20250322161831.jpg",
		"9/90/Godox_V100-O_flash_20250517102457.jpg/960px-Godox_V100-O_flash_20250517102457.jpg",
	],
	"Painel LED Aputure Amaran 200d": [
		"f/f0/Aputure_HR672C_LED_light_on_a_stand.jpg/960px-Aputure_HR672C_LED_light_on_a_stand.jpg",
		"7/7e/Aputure_Sidus_Four.jpg/960px-Aputure_Sidus_Four.jpg",
		"c/c7/Aputure_Sidus_One.jpg/960px-Aputure_Sidus_One.jpg",
	],
	"Tripé Manfrotto Befree Advanced": [
		"5/5b/Stativ_Manfrotto_Befree_(Julian_Fischer)_1.jpg/960px-Stativ_Manfrotto_Befree_(Julian_Fischer)_1.jpg",
		"1/11/Stativ_Manfrotto_Befree_(Julian_Fischer)_2.jpg/960px-Stativ_Manfrotto_Befree_(Julian_Fischer)_2.jpg",
		"d/d3/Stativ_Manfrotto_Befree_(Julian_Fischer)_3.jpg/960px-Stativ_Manfrotto_Befree_(Julian_Fischer)_3.jpg",
	],
	"Cartão SanDisk Extreme Pro 128GB": [
		"b/bc/SanDisk_Extreme_Pro_1_Terabyte_SD_Card.jpg/960px-SanDisk_Extreme_Pro_1_Terabyte_SD_Card.jpg",
		"e/ee/Sandisk_sdsdxp_512g_a46_512gb_extreme_pro_uhs_i_1082352.png/960px-Sandisk_sdsdxp_512g_a46_512gb_extreme_pro_uhs_i_1082352.png",
		"a/ae/SanDisk_Extreme_Pro_CompactFlash_(CF)_and_SD_Memory_Cards_for_camera_(17490514111).jpg/960px-SanDisk_Extreme_Pro_CompactFlash_(CF)_and_SD_Memory_Cards_for_camera_(17490514111).jpg",
	],
	"Mochila Peak Design Everyday 20L": [
		"0/00/Peak_Design_Everyday_Backpack_30_L.jpg/960px-Peak_Design_Everyday_Backpack_30_L.jpg",
		"d/d8/Peak_Design_Everyday_Backpack_30_L_2.jpg/960px-Peak_Design_Everyday_Backpack_30_L_2.jpg",
	],
	"Microfone Rode VideoMic NTG": [
		"1/1b/Rode_VideoMic_Pro.jpg/960px-Rode_VideoMic_Pro.jpg",
		"d/dd/Rode_Stereo_VideoMic_Pro.jpg/960px-Rode_Stereo_VideoMic_Pro.jpg",
		"d/d2/Canon_EOS_60D_with_RODE_video_mic.jpg/960px-Canon_EOS_60D_with_RODE_video_mic.jpg",
	],
	"Kit Rode Wireless GO II": [
		"b/b7/Rode_Wireless_Go_II_Set.jpg/960px-Rode_Wireless_Go_II_Set.jpg",
		"0/0b/Rode_Wireless_Go_II_microphones.jpg/960px-Rode_Wireless_Go_II_microphones.jpg",
		"7/7e/Rode_Wireless_Go_II_microphone.jpg/960px-Rode_Wireless_Go_II_microphone.jpg",
	]
}
const fotos = (nome) => (IMAGENS[nome] || []).map((caminho) => COMMONS + caminho)

// versões antigas do seed usavam fotos aleatórias do picsum: essas são trocadas pelas reais
const ehImagemAntiga = (url) => !url || url.includes("picsum.photos")

const CATEGORIAS = [
	{ nome: "Câmeras", descricao: "Câmeras mirrorless, DSLR e compactas" },
	{ nome: "Lentes", descricao: "Lentes fixas e zoom para diversas montagens" },
	{ nome: "Iluminação", descricao: "Flashes, painéis de LED e acessórios de luz" },
	{ nome: "Acessórios", descricao: "Tripés, bolsas, cartões de memória e baterias" },
	{ nome: "Áudio", descricao: "Microfones e gravadores para vídeo" }
]

// categoria = nome da categoria acima; imagens = extras (a principal vai em imagem_principal)
const PRODUTOS = [
	{ nome: "Canon EOS R6 Mark II", categoria: "Câmeras", preco: 15999.9, estoque: 5, promocao: false, visualizacoes: 120,
	  descricao: "Mirrorless full frame de 24,2 MP, vídeo 4K 60p, estabilização no corpo e foco automático com detecção de pessoas e animais." },
	{ nome: "Sony Alpha a7 IV", categoria: "Câmeras", preco: 16499.0, estoque: 4, promocao: true, visualizacoes: 98,
	  descricao: "Full frame de 33 MP, vídeo 4K 10 bits, tela articulada e excelente desempenho em pouca luz." },
	{ nome: "Fujifilm X-T5", categoria: "Câmeras", preco: 11299.0, estoque: 6, promocao: false, visualizacoes: 75,
	  descricao: "APS-C de 40 MP com controles analógicos, simulações de filme e corpo compacto resistente ao tempo." },
	{ nome: "Nikon Z50", categoria: "Câmeras", preco: 5999.0, estoque: 8, promocao: true, visualizacoes: 60,
	  descricao: "Mirrorless APS-C leve, ideal para quem está começando, com vídeo 4K e tela inclinável." },

	{ nome: "Canon RF 50mm f/1.8 STM", categoria: "Lentes", preco: 1499.0, estoque: 15, promocao: false, visualizacoes: 88,
	  descricao: "Lente fixa leve e luminosa, ótima para retratos e fundo desfocado." },
	{ nome: "Sony FE 24-70mm f/2.8 GM II", categoria: "Lentes", preco: 13999.0, estoque: 3, promocao: false, visualizacoes: 54,
	  descricao: "Zoom profissional versátil, nítida em toda a faixa e com foco rápido e silencioso." },
	{ nome: "Sigma 35mm f/1.4 DG DN Art", categoria: "Lentes", preco: 5299.0, estoque: 7, promocao: true, visualizacoes: 41,
	  descricao: "Grande-angular clássica com abertura f/1.4, excelente para fotografia de rua e eventos." },

	{ nome: "Godox V1 Flash", categoria: "Iluminação", preco: 1899.0, estoque: 10, promocao: false, visualizacoes: 33,
	  descricao: "Flash de cabeça redonda com bateria de lítio, TTL e HSS, compatível com várias marcas." },
	{ nome: "Painel LED Aputure Amaran 200d", categoria: "Iluminação", preco: 2799.0, estoque: 6, promocao: true, visualizacoes: 47,
	  descricao: "Luz contínua de 200 W, temperatura de 5600 K e controle pelo celular." },

	{ nome: "Tripé Manfrotto Befree Advanced", categoria: "Acessórios", preco: 1299.0, estoque: 12, promocao: false, visualizacoes: 29,
	  descricao: "Tripé de viagem em alumínio, compacto, com cabeça esférica e trava rápida." },
	{ nome: "Cartão SanDisk Extreme Pro 128GB", categoria: "Acessórios", preco: 289.9, estoque: 40, promocao: true, visualizacoes: 65,
	  descricao: "Cartão SDXC UHS-I com até 200 MB/s de leitura, ideal para fotos em sequência e vídeo 4K." },
	{ nome: "Mochila Peak Design Everyday 20L", categoria: "Acessórios", preco: 1899.0, estoque: 0, promocao: false, visualizacoes: 22,
	  descricao: "Mochila com divisórias ajustáveis, acesso lateral e espaço para notebook de até 15 polegadas." },

	{ nome: "Microfone Rode VideoMic NTG", categoria: "Áudio", preco: 1799.0, estoque: 9, promocao: false, visualizacoes: 38,
	  descricao: "Shotgun compacto para câmera, com saída automática e bateria recarregável." },
	{ nome: "Kit Rode Wireless GO II", categoria: "Áudio", preco: 2199.0, estoque: 5, promocao: true, visualizacoes: 52,
	  descricao: "Sistema de microfone sem fio com dois transmissores, gravação interna e alcance de até 200 m." }
]

const CUPONS = [
	{ codigo: "BEMVINDO10", desconto: 10, validade: "2027-12-31T23:59:59", usos: 100 },
	{ codigo: "BLACKFRIDAY25", desconto: 25, validade: "2026-11-30T23:59:59", usos: 50 },
	{ codigo: "FRETEFOTO5", desconto: 5, validade: "2027-06-30T23:59:59", usos: 200 },
	{ codigo: "EXPIRADO15", desconto: 15, validade: "2025-01-31T23:59:59", usos: 10 } // para testar cupom vencido
]

async function seed() {
	const contagem = { categorias: 0, produtos: 0, atualizados: 0, imagens: 0, cupons: 0 }

	await conn.transaction(async (transaction) => {
		const idPorCategoria = {}
		for (const dados of CATEGORIAS) {
			const [categoria, criada] = await Categoria.findOrCreate({
				where: { nome: dados.nome },
				defaults: dados,
				transaction
			})
			idPorCategoria[dados.nome] = categoria.codCategoria
			if (criada) contagem.categorias++
		}

		for (const { categoria, ...dados } of PRODUTOS) {
			const [principal, ...extras] = fotos(dados.nome)
			const [produto, criado] = await Produto.findOrCreate({
				where: { nome: dados.nome },
				defaults: { ...dados, idCategoria: idPorCategoria[categoria], imagem_principal: principal },
				transaction
			})
			if (criado) contagem.produtos++

			// produto que já existia: só mexe nas imagens se ainda forem as antigas do picsum
			if (!criado) {
				if (!ehImagemAntiga(produto.imagem_principal)) continue
				await produto.update({ imagem_principal: principal }, { transaction })
				await ImagemProduto.destroy({ where: { idProduto: produto.codProduto }, transaction })
				contagem.atualizados++
			}

			// imagens extras (aparecem no hover e na galeria da página do produto)
			await ImagemProduto.bulkCreate(
				extras.map((url) => ({ idProduto: produto.codProduto, url_imagem: url })),
				{ transaction }
			)
			contagem.imagens += extras.length
		}

		for (const dados of CUPONS) {
			const [, criado] = await Cupom.findOrCreate({
				where: { codigo: dados.codigo },
				defaults: { ...dados, validade: new Date(dados.validade) },
				transaction
			})
			if (criado) contagem.cupons++
		}
	})

	console.log("Seed concluído. Inseridos:", contagem)
}

seed()
	.catch((err) => {
		console.error("Erro ao rodar o seed:", err)
		process.exitCode = 1
	})
	.finally(() => conn.close())

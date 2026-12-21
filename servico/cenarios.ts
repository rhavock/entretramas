// A busca de cenários em bancos de imagens (RF02, RF03). Hoje fala com o Openverse, que reúne acervos de licença
// aberta; a chave, quando houver, fica aqui e nunca no navegador. O texto do manuscrito não passa por aqui: o que
// viaja é a palavra que o escritor digitou na busca, e mais nada.
import { Recusa, type Banco } from './portal'

const API = 'https://api.openverse.org/v1/images/'
/** uma busca repetida não gasta cota: a resposta já traduzida fica guardada por uma semana */
const VALIDADE = 7 * 24 * 60 * 60 * 1000
/** o Openverse não deixa passar de 20 por página a quem chega sem credencial */
const POR_PAGINA = 20

export interface Achado {
  id: string
  fornecedor: string
  titulo: string
  autor: string
  autorUrl: string
  licenca: string
  licencaUrl: string
  /** a página de onde a imagem veio, que a atribuição precisa apontar */
  origem: string
  url: string
  miniatura: string
  largura: number
  altura: number
  /** a frase de crédito como o próprio acervo a escreve; é ela que a tela mostra (RN07) */
  atribuicao: string
}

const texto = (v: unknown, n = 200) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)

/** Traduz um resultado do Openverse para o que a oficina entende, guardando tudo o que a licença exige. */
function traduzir(r: Record<string, unknown>): Achado | null {
  const url = texto(r.url, 500), id = texto(r.id, 80)
  if (!url || !id || !url.startsWith('https://')) return null
  const lic = texto(r.license, 40).toUpperCase(), ver = texto(r.license_version, 10)
  return {
    id, fornecedor: texto(r.source, 40) || texto(r.provider, 40),
    titulo: texto(r.title, 140) || 'Sem título',
    autor: texto(r.creator, 100), autorUrl: texto(r.creator_url, 400),
    licenca: lic ? `CC ${lic}${ver ? ' ' + ver : ''}`.replace('CC CC0', 'CC0') : '',
    licencaUrl: texto(r.license_url, 400),
    origem: texto(r.foreign_landing_url, 500),
    url, miniatura: texto(r.thumbnail, 500) || url,
    largura: Number(r.width) || 0, altura: Number(r.height) || 0,
    atribuicao: texto(r.attribution, 400),
  }
}

/** Quantos cenários próprios cabem por conta, e o tamanho de cada um. Generoso para escrever, apertado o bastante
    para o banco não virar depósito de fotos. */
const QUANTOS = 8
const TAMANHO = 600_000

export interface CenarioProprio { id: string; nome: string; dados: string; em: number }

/** Os cenários que o escritor enviou (RF04). Só o dono lê os seus: não há rota que mostre os de outra pessoa. */
async function proprios(db: Banco, dono: string) {
  const r = await db.prepare('SELECT id, nome, dados, em FROM cen_proprios WHERE dono = ? ORDER BY em DESC').bind(dono).all<CenarioProprio>()
  return r.results ?? []
}

/** O tamanho que as preferências do rádio podem ter. Sobra para doze misturas com nome e nada mais. */
const RADIO = 8_000

export async function cenarios(db: Banco, rota: string, corpo: Record<string, unknown>, chave: string | undefined, eu: string) {
  if (rota === 'meus') {
    const r = await db.prepare('SELECT dados FROM cen_radio WHERE dono = ?').bind(eu).first<{ dados: string }>()
    let radio: unknown = null
    try { radio = r ? JSON.parse(r.dados) : null } catch { radio = null }
    return { proprios: await proprios(db, eu), radio }
  }

  // o rádio chega inteiro e sai inteiro: é preferência, não acervo, e não vale a pena remendar campo a campo
  if (rota === 'radio') {
    const dados = JSON.stringify(corpo.radio ?? {})
    if (dados.length > RADIO) throw new Recusa(400, 'São misturas demais para guardar. Esqueça alguma antes.')
    await db.prepare('INSERT INTO cen_radio (dono, dados, em) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET dados = excluded.dados, em = excluded.em')
      .bind(eu, dados, Date.now()).run()
    return { guardado: true }
  }

  if (rota === 'guardar') {
    const dados = String(corpo.dados ?? '')
    // o tipo é conferido pelo que a imagem é, e não pelo nome do arquivo: o navegador já reduziu tudo a JPEG aqui
    if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(dados)) throw new Recusa(400, 'Isto não é uma imagem que saibamos guardar.')
    if (dados.length > TAMANHO) throw new Recusa(400, 'Esta imagem é grande demais. Tente uma menor.')
    const nome = texto(corpo.nome, 60) || 'Cenário meu'
    const id = texto(corpo.id, 40) || crypto.randomUUID()
    const tem = await proprios(db, eu)
    if (tem.length >= QUANTOS && !tem.some(c => c.id === id)) throw new Recusa(400, `Cabem ${QUANTOS} cenários seus. Esqueça um antes de enviar outro.`)
    await db.prepare('INSERT INTO cen_proprios (dono, id, nome, dados, em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(dono, id) DO UPDATE SET nome = excluded.nome, dados = excluded.dados, em = excluded.em')
      .bind(eu, id, nome, dados, Date.now()).run()
    return { id, proprios: await proprios(db, eu) }
  }

  if (rota === 'esquecer') {
    const id = texto(corpo.id, 40)
    if (!id) throw new Recusa(400, 'Qual cenário?')
    await db.prepare('DELETE FROM cen_proprios WHERE dono = ? AND id = ?').bind(eu, id).run()
    return { proprios: await proprios(db, eu) }
  }

  if (rota !== 'buscar') throw new Recusa(404, 'Não conhecemos este pedido.')
  const termo = texto(corpo.termo, 80)
  if (termo.length < 2) throw new Recusa(400, 'Escreva ao menos duas letras para buscar.')
  const pagina = Math.min(20, Math.max(1, Number(corpo.pagina) || 1))
  // paisagem é o que serve de cenário atrás da oficina; retrato entraria cortado e sem graça
  const orientacao = corpo.orientacao === 'qualquer' ? '' : 'wide'
  const agora = Date.now()
  const chaveCache = `ov|${termo.toLowerCase()}|${orientacao}|${pagina}`

  const guardado = await db.prepare('SELECT dados, em FROM cen_busca WHERE chave = ?').bind(chaveCache).first<{ dados: string; em: number }>()
  if (guardado && agora - guardado.em < VALIDADE) return { ...JSON.parse(guardado.dados), doCache: true }

  const q = new URLSearchParams({ q: termo, page: String(pagina), page_size: String(POR_PAGINA), license_type: 'commercial', mature: 'false' })
  if (orientacao) q.set('aspect_ratio', orientacao)

  let resp: Response
  try {
    resp = await fetch(`${API}?${q}`, {
      headers: { Accept: 'application/json', 'User-Agent': 'Entretramas/1.0 (oficina de escrita)', ...(chave ? { Authorization: `Bearer ${chave}` } : {}) },
      signal: AbortSignal.timeout(12_000),
    })
  } catch {
    // o banco de imagens cair não pode levar o editor junto (CA11, RN09)
    throw new Recusa(503, 'O banco de imagens não respondeu agora. A galeria desenhada continua inteira; tente a busca de novo em instantes.')
  }
  // 401 e 429 diziam a mesma frase, e com credencial errada o aviso culpava a cota. Sem credencial o Openverse dá
  // dez buscas novas por dia, contadas por endereço — e o serviço inteiro divide essas dez.
  if (resp.status === 401) throw new Recusa(429, 'O banco de imagens recusou a credencial do Entretramas. Isso é coisa nossa para arrumar, não sua: as palavras que você já procurou continuam guardadas e respondem na hora.')
  if (resp.status === 429) throw new Recusa(429, 'O banco de imagens já atendeu quantas buscas novas cabiam hoje. As palavras que você já procurou continuam guardadas aqui e respondem na hora; a cota volta amanhã.')
  if (!resp.ok) throw new Recusa(503, 'O banco de imagens recusou a busca agora. A galeria desenhada continua inteira.')

  const bruto = await resp.json().catch(() => null) as { results?: Record<string, unknown>[]; result_count?: number; page_count?: number } | null
  const achados = (bruto?.results ?? []).map(traduzir).filter((a): a is Achado => !!a)
  const saida = { achados, total: Number(bruto?.result_count) || achados.length, paginas: Number(bruto?.page_count) || 1, fonte: 'Openverse' }
  await db.prepare('INSERT INTO cen_busca (chave, dados, em) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET dados = excluded.dados, em = excluded.em')
    .bind(chaveCache, JSON.stringify(saida), agora).run()
  return saida
}

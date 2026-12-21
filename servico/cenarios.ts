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

export async function cenarios(db: Banco, rota: string, corpo: Record<string, unknown>, chave: string | undefined) {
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
  if (resp.status === 429 || resp.status === 401) throw new Recusa(429, 'O banco de imagens já atendeu quantas buscas novas cabiam hoje. As palavras que você já procurou continuam guardadas aqui e respondem na hora; a cota volta amanhã.')
  if (!resp.ok) throw new Recusa(503, 'O banco de imagens recusou a busca agora. A galeria desenhada continua inteira.')

  const bruto = await resp.json().catch(() => null) as { results?: Record<string, unknown>[]; result_count?: number; page_count?: number } | null
  const achados = (bruto?.results ?? []).map(traduzir).filter((a): a is Achado => !!a)
  const saida = { achados, total: Number(bruto?.result_count) || achados.length, paginas: Number(bruto?.page_count) || 1, fonte: 'Openverse' }
  await db.prepare('INSERT INTO cen_busca (chave, dados, em) VALUES (?, ?, ?) ON CONFLICT(chave) DO UPDATE SET dados = excluded.dados, em = excluded.em')
    .bind(chaveCache, JSON.stringify(saida), agora).run()
  return saida
}

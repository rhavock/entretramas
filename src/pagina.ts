// Página do livro: tamanho, margens, tipografia padrão e numeração.
import type { CSSProperties } from 'react'
import type { Livro, Pagina } from './types'

export const PX_MM = 96 / 25.4
export const PX_CM = 96 / 2.54
export const PX_PT = 96 / 72
/** faixa de mesa que separa uma página da outra na tela, em px */
export const VAO = 22
/** altura reservada ao título do capítulo no alto da sua primeira página, em px */
export const CABECA = 118

export const TAMANHOS: Record<string, { nome: string; w: number; h: number }> = {
  '14x21': { nome: '14 × 21 cm', w: 140, h: 210 },
  '16x23': { nome: '16 × 23 cm', w: 160, h: 230 },
  a5: { nome: 'A5 (14,8 × 21 cm)', w: 148, h: 210 },
  '6x9': { nome: '6 × 9 pol (KDP)', w: 152.4, h: 228.6 },
  a4: { nome: 'A4 (21 × 29,7 cm)', w: 210, h: 297 },
}

/** Fontes oferecidas. As três primeiras vão embutidas no PDF; as demais usam a fonte padrão equivalente. */
export const FONTES = ['Literata', 'EB Garamond', 'Cormorant Garamond', 'Times New Roman', 'Georgia', 'Arial', 'Courier New']
export const CORPOS = [8, 9, 10, 10.5, 11, 12, 13, 14, 16, 18, 20, 24, 28, 36, 48]

export const PAGINA_PADRAO: Pagina = {
  largura: 140, altura: 210, sup: 20, inf: 22, esq: 18, dir: 18,
  fonte: 'Literata', tamanho: 11, entre: 1.45, recuo: 0.6, antes: 0, depois: 0, capNova: true,
  num: { ativa: true, onde: 'rodape', alinha: 'centro', inicio: 1, ocultas: 1, contar: true },
}

export const paginaDe = (l: Livro): Pagina => ({ ...PAGINA_PADRAO, ...l.pagina, num: { ...PAGINA_PADRAO.num, ...l.pagina?.num } })

/** Pilha CSS de uma fonte pelo nome, com a família genérica certa de reserva. */
export const familia = (nome: string) => {
  const n = nome.replace(/["';{}<>]/g, '').trim()
  return `"${n}", ${/arial|helvet|calibri|verdana|tahoma|sans/i.test(n) ? 'sans-serif' : /courier|mono|consolas/i.test(n) ? 'monospace' : 'serif'}`
}
export const nomeFonte = (css: string | null | undefined) => (css ?? '').split(',')[0].replace(/["']/g, '').trim()

export interface Geo { W: number; H: number; sup: number; inf: number; esq: number; dir: number; util: number }
const px = (mm: number) => Math.round(mm * PX_MM * 100) / 100
export const geoDe = (pg: Pagina): Geo => {
  const g = { W: px(pg.largura), H: px(pg.altura), sup: px(pg.sup), inf: px(pg.inf), esq: px(pg.esq), dir: px(pg.dir) }
  return { ...g, util: g.H - g.sup - g.inf }
}

/** Número impresso na página física p (a primeira é 1); vazio quando ela não leva número. */
export function numeroDe(p: number, pg: Pagina): string {
  if (!pg.num.ativa || p <= pg.num.ocultas) return ''
  return String(pg.num.inicio + p - 1 - (pg.num.contar ? 0 : pg.num.ocultas))
}

/** Variáveis CSS que a folha (na tela e na medição) usa para se desenhar. */
export function estiloFolha(pg: Pagina): CSSProperties {
  const g = geoDe(pg)
  return {
    width: g.W, paddingTop: g.sup, paddingLeft: g.esq, paddingRight: g.dir,
    '--pg-fonte': familia(pg.fonte), '--pg-tam': pg.tamanho + 'pt', '--pg-entre': String(pg.entre),
    '--pg-recuo': pg.recuo + 'cm', '--pg-antes': pg.antes + 'pt', '--pg-depois': pg.depois + 'pt',
  } as CSSProperties
}

/** Tudo o que muda a paginação, em uma chave só. */
export const chavePagina = (pg: Pagina) => [pg.largura, pg.altura, pg.sup, pg.inf, pg.esq, pg.dir, pg.fonte, pg.tamanho, pg.entre, pg.recuo, pg.antes, pg.depois].join('|')

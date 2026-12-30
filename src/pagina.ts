// Página do livro: tamanho, margens, tipografia padrão e numeração.
import type { CSSProperties } from 'react'
import type { ArteDoAutor, Capitulo, IlusAbertura, Pagina, Livro } from './types'
import { arteDoAcervo } from './ilustracoes'
import { levaRotulo } from './secoes'

export const PX_MM = 96 / 25.4
export const PX_CM = 96 / 2.54
export const PX_PT = 96 / 72
/** faixa de mesa que separa uma página da outra na tela, em px */
export const VAO = 22

/** Sangria da gráfica, em milímetros: a borda que se imprime a mais e se apara depois do corte.
    Mora aqui, e não no gerador de PDF, porque a tela também precisa dela: é o quanto uma figura
    “página inteira com sangria” avança para fora do papel. */
export const SANGRIA_MM = 5
/** altura reservada ao título do capítulo no alto da sua primeira página, em px */
export const CABECA = 118

/** Ornamentos: desenhos vetoriais em uma caixa de 120 × 16, usados iguais na tela, no PDF e como separador de cena. */
export const ORNAMENTOS: Record<string, { nome: string; d: string }> = {
  folha: { nome: 'Folhas', d: 'M56 8C48 1 38 2 30 8C38 14 48 15 56 8Z M64 8C72 1 82 2 90 8C82 14 72 15 64 8Z M60 5L63 8L60 11L57 8Z' },
  losango: { nome: 'Losango com fios', d: 'M18 7.5H50V8.5H18Z M70 7.5H102V8.5H70Z M60 2L66 8L60 14L54 8Z' },
  tres: { nome: 'Três losangos', d: 'M60 3L65 8L60 13L55 8Z M40 5L43 8L40 11L37 8Z M80 5L83 8L80 11L77 8Z' },
  fio: { nome: 'Fio', d: 'M30 7.5H90V8.5H30Z' },
  duplo: { nome: 'Fio duplo', d: 'M30 5.5H90V6.5H30Z M30 9.5H90V10.5H30Z' },
  estrela: { nome: 'Estrela com fios', d: 'M18 7.5H48V8.5H18Z M72 7.5H102V8.5H72Z M60 1L61.82 6.09L67.23 6.25L62.95 9.56L64.47 14.75L60 11.7L55.53 14.75L57.05 9.56L52.77 6.25L58.18 6.09Z' },
  estrelas: { nome: 'Três estrelas', d: 'M40 3.9L41.11 6.97L44.37 7.08L41.79 9.08L42.7 12.22L40 10.39L37.3 12.22L38.21 9.08L35.63 7.08L38.89 6.97Z M60 1.9L61.59 6.31L66.28 6.46L62.57 9.34L63.88 13.84L60 11.21L56.12 13.84L57.43 9.34L53.72 6.46L58.41 6.31Z M80 3.9L81.11 6.97L84.37 7.08L81.79 9.08L82.7 12.22L80 10.39L77.3 12.22L78.21 9.08L75.63 7.08L78.89 6.97Z' },
  brilho: { nome: 'Brilho', d: 'M24 7.5H50V8.5H24Z M70 7.5H96V8.5H70Z M60 1L62 6L67 8L62 10L60 15L58 10L53 8L58 6Z' },
}
export const ORN_W = 120, ORN_H = 16
/** altura máxima do emblema importado pelo autor (a largura máxima é a dos demais, ORN_W) */
export const EMB_H = 48
/** A imagem do emblema do autor, quando é ela que está escolhida; senão, vazio. */
/** altura máxima do emblema do autor quando ele serve de separador de cena (menor que na abertura do capítulo) */
export const SEP_H = 32
/** A imagem do autor como separador de cena, quando é ela que está escolhida; senão, vazio. */
export const separadorProprio = (pg: Pagina) => (pg.abertura.separador === 'proprio' && pg.abertura.emblema ? pg.abertura.emblema : '')
export const emblemaProprio = (pg: Pagina) => (pg.abertura.ornamento === 'proprio' && pg.abertura.emblema ? pg.abertura.emblema : '')
const ornUrl = (id: string) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ORN_W} ${ORN_H}"><path d="${ORNAMENTOS[id].d}"/></svg>`)}")`

/** Altura reservada à abertura do capítulo, em px: muda com a posição do título e com a linha "Capítulo N". */
/** altura da linha que pode ir abaixo do título do capítulo (o autor do conto, um subtítulo) */
export const SUB_H = 26
/**
 * A entrelinha é guardada como múltiplo do corpo da letra (é o que a página usa). Na tela ela aparece como no Word,
 * em que o espaçamento "1,0" já vale 1,15 do corpo: assim o número escolhido aqui é o mesmo que o Word mostra no arquivo exportado.
 */
export const ENTRE_WORD = 1.15
export const entreNoWord = (v: number) => Math.round(v / ENTRE_WORD * 100) / 100
export const entreDoWord = (v: number) => Math.round(v * ENTRE_WORD * 10000) / 10000
type Aberto = Pick<Capitulo, 'titulo'> & Partial<Capitulo>
const tituloH = (pg: Pagina, cap?: Aberto) => (cap?.sub?.trim() ? SUB_H : 0) + CABECA + (emblemaProprio(pg) ? EMB_H - ORN_H : 0) + (pg.abertura.numero && (!cap || levaRotulo(cap)) ? 26 : 0)
const desceDe = (pg: Pagina) => (pg.abertura.altura === 'terco' ? Math.round(geoDe(pg).util * 0.2) : 0)
/** a ilustração ocupa o respiro do título que desce: só o que passa dele empurra o texto */
export const cabecaDe = (pg: Pagina, cap?: Aberto) => { const b = cap && caixaIlus(pg, cap); return tituloH(pg, cap) + Math.max(desceDe(pg), b ? b.h + b.espaco : 0) }
/** o branco acima de tudo o que abre o capítulo */
export const topoDe = (pg: Pagina, cap?: Aberto) => { const b = cap && caixaIlus(pg, cap); return Math.max(0, desceDe(pg) - (b ? b.h + b.espaco : 0)) }

// ---------- ilustração de abertura ----------
/** as imagens do autor dos livros já abertos, pela impressão digital: quem desenha a página recebe só a `Pagina` */
const doAutor = new Map<string, ArteDoAutor>()
export const conhecerArtes = (artes: ArteDoAutor[] | undefined) => { for (const a of artes ?? []) if (!doAutor.has(a.id)) doAutor.set(a.id, a) }
/** A impressão digital de uma imagem: a mesma imagem dá sempre o mesmo nome. */
export function impressaoDigital(s: string): string {
  let a = 0x811c9dc5, b = 0x41c6ce57, c = 0x9e3779b9
  for (let i = 0; i < s.length; i++) { const x = s.charCodeAt(i); a = Math.imul(a ^ x, 16777619); b = Math.imul(b ^ x, 1597334677); c = Math.imul(c ^ (x + i), 2654435761) }
  return [a, b, c, s.length].map(v => ((v ^ (v >>> 15)) >>> 0).toString(36)).join('')
}
export const arteDoAutor = (arte: string) => (arte.startsWith('m:') ? doAutor.get(arte.slice(2)) : undefined)
export const arteDaBiblioteca = (arte: string) => (arte.startsWith('b:') ? arteDoAcervo(arte.slice(2)) : undefined)
/** A ilustração que vale nesta abertura: a do capítulo, inclusive "sem ilustração", ganha da do livro. Página avulsa não tem abertura. */
export function ilusDe(pg: Pagina, cap: Partial<Capitulo>): IlusAbertura | null {
  const i = cap.avulsa ? null : cap.ilus === undefined ? pg.abertura.ilus : cap.ilus
  return i && (arteDaBiblioteca(i.arte) || arteDoAutor(i.arte)) ? i : null
}
/** O tamanho em que ela sai, em px: a largura pedida, ou menos, para que o título e o começo do texto fiquem na mesma página. */
export function caixaIlus(pg: Pagina, cap: Aberto): { w: number; h: number; espaco: number; alinha: IlusAbertura['alinha'] } | null {
  const i = ilusDe(pg, cap)
  if (!i) return null
  const g = geoDe(pg), col = Math.max(20, g.W - g.esq - g.dir), prop = i.prop > 0 ? i.prop : 0.5
  const livre = Math.max(40, g.util - tituloH(pg, cap) - 90), espaco = Math.round(Math.min(Math.max(0, i.espaco) * PX_MM, livre * 0.4))
  const w = Math.min(col * Math.min(100, Math.max(10, i.largura)) / 100, (livre - espaco) / prop)
  return { w: Math.floor(w * 100) / 100, h: Math.ceil(w * prop), espaco, alinha: i.alinha }
}
/** "CAPÍTULO 3" com as letras separadas por espaços finos: assim o espaçamento sai igual na tela e no PDF, que desenha palavra por palavra. */
export const rotuloCap = (n: number) => [...'CAPÍTULO'].join(' ') + '  ' + [...String(n || 1)].join(' ')
/** O rótulo sai nesta abertura? A página precisa pedir, e a parte precisa ser um capítulo que ainda não o traga escrito. */
export const comRotulo = (pg: Pagina, cap: Capitulo) => pg.abertura.numero && levaRotulo(cap)
export { numeroCap } from './secoes'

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
  // desligado: um livro que já existe não muda sozinho. Os livros novos e os importados nascem com ele ligado
  corpoAuto: false, corpoRecuo: 1, corpoEspaco: 0, corpoAlinha: 'justify', corpoSemPrimeiro: false,
  espelhadas: false, impar: false, viuvas: false, hifenizar: false, versos: false, estrofe: 0,
  cabecalho: { ativo: false, par: 'autor', impar: 'titulo' },
  abertura: { altura: 'alto', numero: false, capitular: 0, ornamento: 'folha', separador: 'asteriscos' },
  num: { ativa: true, onde: 'rodape', alinha: 'centro', inicio: 1, ocultas: 1, contar: true, romanos: false },
}

/** Completa uma página guardada (talvez de uma versão antiga do app) com os valores padrão do que lhe falta. */
export const completar = (p?: Partial<Pagina>): Pagina => ({ ...PAGINA_PADRAO, ...p, abertura: { ...PAGINA_PADRAO.abertura, ...p?.abertura }, num: { ...PAGINA_PADRAO.num, ...p?.num }, cabecalho: { ...PAGINA_PADRAO.cabecalho, ...p?.cabecalho } })
export const paginaDe = (l: Livro): Pagina => { conhecerArtes(l.artes); return completar(l.pagina) }

/** Livres e de mesmas larguras: entram na tela no lugar destas quando o aparelho não as tem (celular, Linux). São as mesmas do PDF. */
const DA_CASA: Record<string, string> = { arial: 'Arimo', 'times new roman': 'Tinos', georgia: 'Gelasio' }
/** Este aparelho tem a fonte? Compara a largura de um texto com ela e sem ela. */
export function temFonte(nome: string): boolean {
  const x = document.createElement('canvas').getContext('2d')
  if (!x) return true
  const larg = (f: string) => { x.font = `72px ${f}`; return x.measureText('mmmMWiil0Qg').width }
  return ['monospace', 'serif'].some(g => larg(`"${nome.replace(/["\\]/g, '')}", ${g}`) !== larg(g))
}
/** O nome da reserva, só quando é ela que vai aparecer. */
export const reservaDe = (nome: string) => { const r = DA_CASA[nome.toLowerCase()]; return r && !temFonte(nome) ? r : '' }
/** Pilha CSS de uma fonte pelo nome, com a família genérica certa de reserva. */
export const familia = (nome: string) => {
  const n = nome.replace(/["';{}<>]/g, '').trim()
  const casa = DA_CASA[n.toLowerCase()]
  return `"${n}", ${casa ? `"${casa}", ` : ''}${/arial|helvet|calibri|verdana|tahoma|sans/i.test(n) ? 'sans-serif' : /courier|mono|consolas/i.test(n) ? 'monospace' : 'serif'}`
}
export const nomeFonte = (css: string | null | undefined) => (css ?? '').split(',')[0].replace(/["']/g, '').trim()

export interface Geo { W: number; H: number; sup: number; inf: number; esq: number; dir: number; util: number }
const px = (mm: number) => Math.round(mm * PX_MM * 100) / 100
export const geoDe = (pg: Pagina): Geo => {
  const g = { W: px(pg.largura), H: px(pg.altura), sup: px(pg.sup), inf: px(pg.inf), esq: px(pg.esq), dir: px(pg.dir) }
  return { ...g, util: g.H - g.sup - g.inf }
}

const lidas = new Map<string, Set<number>>()
/** Lê uma lista de páginas como "5, 9-12" (a contagem é a do arquivo: a primeira folha é a 1). */
export function paginasDe(texto: string): Set<number> {
  let s = lidas.get(texto)
  if (s) return s
  s = new Set<number>()
  for (const parte of texto.split(/[,;\s]+/)) {
    const m = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(parte.trim())
    if (!m) continue
    const a = Number(m[1]), b = Number(m[2] ?? m[1])
    for (let p = Math.min(a, b); p <= Math.max(a, b) && s.size < 2000; p++) s.add(p)
  }
  lidas.set(texto, s)
  return s
}

/** Número impresso na página física p (a primeira é 1); vazio quando ela não leva número. */
export function numeroDe(p: number, pg: Pagina): string {
  if (!pg.num.ativa) return ''
  if (p <= pg.num.ocultas) return pg.num.romanos ? romano(p) : ''
  if (pg.num.semNumero && paginasDe(pg.num.semNumero).has(p)) return ''
  return String(pg.num.inicio + p - 1 - (pg.num.contar ? 0 : pg.num.ocultas))
}
/** Algarismos romanos minúsculos, como nas páginas iniciais dos livros. */
export function romano(n: number): string {
  let s = ''
  for (const [v, r] of [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']] as const) while (n >= v) { s += r; n -= v }
  return s
}
/** Lado em que o número (ou outro texto de margem) fica na página física p. */
export const ladoDe = (p: number, alinha: Pagina['num']['alinha']): 'esq' | 'centro' | 'dir' => (alinha === 'fora' ? (p % 2 ? 'dir' : 'esq') : alinha)
/** Margens esquerda e direita da página física p, em milímetros: nas espelhadas, as pares trocam de lado. */
export const margensDe = (p: number, pg: Pagina) => (pg.espelhadas && p % 2 === 0 ? { esq: pg.dir, dir: pg.esq } : { esq: pg.esq, dir: pg.dir })

/** Medidas da fonte, em em: subida e descida da caixa da linha e altura das maiúsculas. Só ficam guardadas depois de a fonte carregar. */
const medidasFonte = new Map<string, { a: number; d: number; c: number }>()
function medidasDe(fonte: string): { a: number; d: number; c: number } {
  const guardada = medidasFonte.get(fonte)
  if (guardada) return guardada
  const padrao = { a: 0.95, d: 0.25, c: 0.7 }
  try {
    const css = `400 100px ${familia(fonte)}`
    const x = document.createElement('canvas').getContext('2d')!
    x.font = css
    const m = x.measureText('H')
    const r = { a: m.fontBoundingBoxAscent / 100, d: m.fontBoundingBoxDescent / 100, c: m.actualBoundingBoxAscent / 100 }
    if (!(r.a > 0 && r.c > 0.4 && r.c < 1)) return padrao
    if (document.fonts.check(css)) medidasFonte.set(fonte, r)
    return r
  } catch { return padrao }
}
/** Tamanho e posição da capitular: a maiúscula vai do alto das maiúsculas da primeira linha à linha de base da última das n linhas. */
const capitularCss = (pg: Pagina): Record<string, string> => {
  const n = pg.abertura.capitular
  if (!n) return {}
  const { a, d, c } = medidasDe(pg.fonte), L = pg.entre
  const escala = ((n - 1) * L + c) / c
  // a caixa da letra fica um fio mais baixa que as n linhas, para nunca empurrar a linha seguinte
  const lh = (n * L - 0.04) / escala
  // quanto a letra, centrada na caixa, fica abaixo da linha de base da última linha (em em da própria capitular)
  const sobe = (a - d) / 2 - ((n - 1) * L + a - d) / (2 * escala) - 0.02 / escala
  // a letra que desce da linha (Q, J, Ç) reserva uma linha a mais, no mesmo lugar: a caixa cresce só para baixo
  return { '--cap-tam': escala.toFixed(3) + 'em', '--cap-lh': lh.toFixed(4), '--cap-sobe': (-sobe).toFixed(4) + 'em', '--cap-lh-desce': (((n + 1) * L - 0.04) / escala).toFixed(4), '--cap-sobe-desce': (-sobe - L / (2 * escala)).toFixed(4) + 'em' }
}
/**
 * A cauda da capitular chega à linha de baixo? Mede o desenho da letra na fonte dela. Devolve o respiro à direita, em em
 * da própria letra (a cauda do Q passa da largura dela em algumas fontes), ou nulo quando a letra cabe nas suas linhas.
 */
export function caudaCapitular(letra: string, pg: Pagina, fonte = '', negrito = false): number | null {
  const n = pg.abertura.capitular
  if (!n || !letra) return null
  const x = document.createElement('canvas').getContext('2d')
  if (!x) return null
  x.font = `${negrito ? 700 : 400} 100px ${fonte || familia(pg.fonte)}`
  const m = x.measureText(letra), { c } = medidasDe(pg.fonte), escala = ((n - 1) * pg.entre + c) / c
  // do pé da letra ao alto das maiúsculas da linha seguinte há a entrelinha menos a altura delas
  if (m.actualBoundingBoxDescent / 100 * escala <= pg.entre - c - 0.12) return null
  return Math.round(Math.max(0.07, (m.actualBoundingBoxRight - m.width) / 100 + 0.05) * 1000) / 1000
}
/** Letra que pode virar capitular: a primeira do texto, se for mesmo uma letra (um travessão de diálogo não vira). */
export const LETRA_CAPITULAR = /^\p{L}/u

/** tamanho do título do capítulo quando o autor não escolhe outro (26 px na tela) */
export const TITULO_PT = 19.5
/** tamanho do número de página quando o autor não escolhe outro */
export const NUM_PT = 9
/** a fonte escolhida para o título do capítulo, ou vazio quando vale a fonte de títulos do Entretramas */
export const fonteTitulo = (pg: Pagina) => (pg.tituloFonte === 'texto' ? pg.fonte : pg.tituloFonte || '')
/** Estilo do título de um capítulo com formatação própria (na tela, na medição e, por ela, no PDF). */
export function estiloTitulo(t?: { fonte?: string; tam?: number; b?: boolean; i?: boolean; alinha?: string }): Record<string, string> {
  if (!t) return {}
  return { ...(t.fonte ? { fontFamily: familia(t.fonte) } : {}), ...(t.tam ? { fontSize: t.tam + 'pt' } : {}), ...(t.b !== undefined ? { fontWeight: t.b ? '700' : '400' } : {}), ...(t.i !== undefined ? { fontStyle: t.i ? 'italic' : 'normal' } : {}), ...(t.alinha ? { textAlign: t.alinha } : {}) }
}
/** Variáveis CSS que a folha (na tela e na medição) usa para se desenhar. */
export function estiloFolha(pg: Pagina): CSSProperties {
  const g = geoDe(pg)
  return {
    width: g.W, paddingTop: g.sup, paddingLeft: g.esq, paddingRight: g.dir,
    // as margens viram variáveis para que uma imagem ajustada à página saiba de quanto precisa sair
    '--pg-esq': g.esq + 'px', '--pg-dir': g.dir + 'px', '--pg-sangria': px(SANGRIA_MM) + 'px', '--pg-alt': g.H + 'px', '--pg-sup': g.sup + 'px', '--pg-inf': g.inf + 'px',
    '--pg-fonte': familia(pg.fonte), '--pg-tam': pg.tamanho + 'pt', '--pg-entre': String(pg.entre),
    '--pg-recuo': pg.recuo + 'cm', '--pg-recuo1': pg.recuoTodos ? pg.recuo + 'cm' : '0cm', ...(fonteTitulo(pg) ? { '--pg-tit-fonte': familia(fonteTitulo(pg)) } : {}), ...(pg.tituloTamanho ? { '--pg-tit-tam': pg.tituloTamanho + 'pt' } : {}),
    ...(pg.tituloNegrito === false ? { '--pg-tit-peso': '400' } : {}), ...(pg.num.tamanho ? { '--pg-num-tam': pg.num.tamanho + 'pt' } : {}),
    // com o título ajustado pelo autor (trabalhos, editais), a linha abaixo dele acompanha o corpo do texto
    ...(fonteTitulo(pg) || pg.tituloTamanho ? { '--pg-sub-tam': Math.min(pg.tamanho, 14) + 'pt' } : {}),
    '--pg-tab': (pg.recuo > 0 ? pg.recuo : 1.27) + 'cm', '--pg-antes': pg.antes + 'pt', '--pg-depois': pg.depois + 'pt', ...(pg.versos && pg.estrofe ? { '--pg-estrofe': pg.estrofe + 'pt' } : {}), ...(pg.corpoAuto ? { '--corpo-recuo': pg.corpoRecuo + 'cm', '--corpo-depois': pg.corpoEspaco + 'pt', '--corpo-alinha': pg.corpoAlinha } : {}), '--pg-hifen': pg.hifenizar ? 'auto' : 'manual', ...capitularCss(pg),
    ...(separadorProprio(pg) ? { '--pg-sep-txt': "''", '--pg-sep-img': `url("${separadorProprio(pg)}")`, '--pg-sep-w': ORN_W + 'px', '--pg-sep-h': SEP_H + 'px' } : {}),
    ...(ORNAMENTOS[pg.abertura.separador] ? { '--pg-sep-txt': "''", '--pg-sep-img': ornUrl(pg.abertura.separador), '--pg-sep-w': ORN_W + 'px', '--pg-sep-h': ORN_H + 'px' } : {}),
  } as CSSProperties
}

/** Tudo o que muda a paginação, em uma chave só. */
export const chavePagina = (pg: Pagina) => [pg.largura, pg.altura, pg.sup, pg.inf, pg.esq, pg.dir, pg.fonte, pg.tamanho, pg.entre, pg.recuo, pg.antes, pg.depois, pg.abertura.altura, pg.abertura.numero, pg.abertura.ornamento, pg.abertura.separador, pg.viuvas, pg.impar, pg.hifenizar, pg.abertura.capitular, pg.recuoTodos, fonteTitulo(pg), pg.tituloTamanho, pg.versos, pg.versos ? pg.estrofe : 0, ...(pg.corpoAuto ? [pg.corpoRecuo, pg.corpoEspaco, pg.corpoAlinha, pg.corpoSemPrimeiro] : []), ...(pg.abertura.ilus ? [JSON.stringify(pg.abertura.ilus)] : [])].join('|')

// ---------- poesia ----------
/** Em um livro de poesia, os parágrafos que são verso. O justificado à mão fica de fora: é a prosa no meio dos poemas. A folha de estilo repete esta regra (.em-versos). */
const VERSO = 'p[data-verso], p:not([data-epigrafe], [data-nota-fim], [data-indice-linha], [data-pag], [data-alinha="justify"])'
export const ehVerso = (e: Element | undefined): e is HTMLElement => !!e && e.matches(VERSO) && !e.querySelector('img:not(.ProseMirror-separator)')
export const linhaVazia = (e: Element | undefined) => !!e && e.tagName === 'P' && !e.textContent?.trim() && !e.querySelector('img:not(.ProseMirror-separator)')
/** Os capítulos seguem a regra dos versos; as páginas avulsas (rosto, prefácio, sobre o autor) são prosa. */
export const comVersos = (pg: Pagina, cap: Pick<Capitulo, 'avulsa'>) => pg.versos && !cap.avulsa
/**
 * O HTML do capítulo com os versos marcados, para medir e exportar; o texto guardado não muda.
 * data-junto: o verso continua a estrofe do anterior, e os dois não devem se separar.
 */
export function emVersos(html: string, pg: Pagina, cap: Pick<Capitulo, 'avulsa'>): string {
  if (!comVersos(pg, cap)) return html
  const d = new DOMParser().parseFromString(html, 'text/html'), filhos = [...d.body.children]
  filhos.forEach((e, i) => {
    if (!ehVerso(e)) return
    e.setAttribute('data-verso', '1')
    if (pg.estrofe && e.querySelector('br') && !e.hasAttribute('data-depois')) { e.setAttribute('data-depois', String(pg.estrofe)); e.style.paddingBottom = pg.estrofe + 'pt' }
    if (!linhaVazia(e) && ehVerso(filhos[i - 1]) && !linhaVazia(filhos[i - 1])) e.setAttribute('data-junto', '1')
  })
  return d.body.innerHTML
}

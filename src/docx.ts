// Leitor de DOCX próprio: lê o XML do Word para preservar a diagramação do autor
// (capítulos, fontes, tamanhos, alinhamento, recuos, tabulações, espaçamentos, quebras, imagens e tabelas)
// e anota, em cada bloco, a sua posição no arquivo original, para a exportação poder devolvê-lo intacto.
import JSZip from 'jszip'
import type { ArteDoAutor, Capitulo, IlusAbertura, Livro, Pagina } from './types'
import { uid } from './store'
import { assinar, canonizar } from './formato'
import { arteDaBiblioteca, conhecerArtes, ilusDe, impressaoDigital, PAGINA_PADRAO, paginaDe } from './pagina'
import { contaComoCapitulo } from './secoes'

export const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const um = (el: Element | null | undefined, nome: string) => (el ? [...el.children].find(c => c.localName === nome) ?? null : null)
const attr = (el: Element | null | undefined, a = 'val') => el?.getAttributeNS(W, a) ?? el?.getAttribute('w:' + a) ?? null
const num = (el: Element | null | undefined, a = 'val') => { const v = Number(attr(el, a)); return Number.isFinite(v) ? v : 0 }
/** Propriedade liga/desliga do Word: presente sem valor = ligada; "0"/"false"/"none" = desligada. */
const ligado = (el: Element | null): boolean | undefined => (el ? !['0', 'false', 'none'].includes(attr(el) ?? '1') : undefined)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escAttr = (s: string) => esc(s).replace(/"/g, '&quot;')
const arred = (v: number, casas = 2) => Math.round(v * 10 ** casas) / 10 ** casas

/** O DOCX de origem, guardado junto ao livro, e o que é preciso para saber o que mudou desde a importação. */
/** Marca que o Entretramas põe no emblema do capítulo ao exportar, para reconhecê-lo ao reabrir o arquivo. */
export const MARCA_EMBLEMA = 'entretramas:emblema'
/** O desenho que separa as cenas, a caixa de texto e a linha “Capítulo N”: ao reabrir, voltam a ser o que eram. */
export const MARCA_SEPARADOR = 'entretramas:separador', MARCA_CAIXA = 'entretramas:caixa', MARCA_FUNDO = 'entretramas:fundo', MARCA_ROTULO = 'EntreRotulo'
/** A ilustração de abertura leva a marca e as medidas dela, para voltar ao lugar acima do título ao reabrir. */
const MARCA_ILUS = 'entretramas:ilustracao'
export const marcaIlus = (i: IlusAbertura) => [MARCA_ILUS, i.arte.startsWith('b:') ? i.arte : 'm:', i.largura, i.alinha, i.espaco].join('|')
const lerIlus = (i: { alt?: string; src: string; w: number; h: number }): IlusAbertura | null => {
  const [marca, arte, largura, alinha, espaco] = (i.alt ?? '').split('|')
  if (marca !== MARCA_ILUS || !arte) return null
  const daBib = arteDaBiblioteca(arte)
  if (!daBib && arte !== 'm:') return null
  return { arte: daBib ? arte : 'm:' + impressaoDigital(i.src), largura: Math.min(100, Math.max(10, Number(largura) || 60)), alinha: alinha === 'esq' || alinha === 'dir' ? alinha : 'centro', espaco: Math.min(40, Math.max(0, Number(espaco) || 0)), prop: daBib ? daBib.caixa[3] / daBib.caixa[2] : i.w && i.h ? Math.round(i.h / i.w * 10000) / 10000 : 0.5 }
}
/**
 * O emblema que o Entretramas desenha na abertura do capítulo, quando ele volta dentro de um .docx.
 * As exportações novas vêm com a marca no texto alternativo; as antigas (e as que passaram pelo Word ou
 * pelo Google Docs, que perdem a marca) são reconhecidas pelo nome do arquivo ou pelo formato: uma
 * figura sozinha, larga e baixa, bem onde a abertura desenha o ornamento.
 */
const ehEmblema = (i: { alt?: string; arquivo?: string; w: number; h: number }) =>
  i.alt === MARCA_EMBLEMA || /^entretramas\d*\.(png|jpe?g|gif|svg)$/i.test(i.arquivo ?? '') || (i.h > 0 && i.h <= 60 && i.w >= i.h * 2)

export interface Original {
  nome: string
  bytes: ArrayBuffer
  /** assinatura do livro logo após a importação: enquanto for a mesma, exporta-se o arquivo original */
  assinatura: string
  /** blocos do arquivo que viraram texto no editor: posição → assinatura do bloco */
  ativos: Record<number, string>
  /** parágrafos do arquivo que viraram título de capítulo: posição → título */
  titulos: Record<number, string>
  /** parágrafos do arquivo que viraram a abertura do capítulo (linha abaixo do título, emblema) */
  cabecas?: number[]
  /** estilos de título do arquivo, por nível */
  estilosTitulo: Record<number, string>
  /** tamanho e margens lidos do arquivo */
  pagina: Partial<Pagina>
}

/** Assinatura do que a exportação DOCX leva em conta. */
export function assinaturaLivro(l: Pick<Livro, 'capitulos' | 'pagina'>): string {
  const p = paginaDe(l as Livro)
  return assinar(JSON.stringify([l.capitulos.map(c => [c.titulo, c.html, !!c.avulsa, c.o ?? null, ...(c.sub?.trim() ? [c.sub.trim()] : []), ...(ilusDe(p, c) ? [ilusDe(p, c)] : [])]), p.largura, p.altura, p.sup, p.inf, p.esq, p.dir]))
}

interface Formato { b?: boolean; i?: boolean; u?: boolean; sz?: number; fonte?: string; /** cor do texto, em hexadecimal sem # */ cor?: string }
interface Estilo extends Formato {
  nivel?: number; titulo?: boolean; jc?: string; esq?: number; dir?: number; primeira?: number
  antes?: number; depois?: number; linha?: number; regra?: string
}

function formatoDe(rPr: Element | null): Formato {
  const f: Formato = {}
  const b = ligado(um(rPr, 'b')), i = ligado(um(rPr, 'i')), u = ligado(um(rPr, 'u'))
  if (b !== undefined) f.b = b
  if (i !== undefined) f.i = i
  if (u !== undefined) f.u = u
  if (um(rPr, 'sz')) f.sz = num(um(rPr, 'sz'))
  const fontes = um(rPr, 'rFonts')
  const nome = attr(fontes, 'ascii') ?? attr(fontes, 'hAnsi')
  if (nome) f.fonte = nome
  const cor = (attr(um(rPr, 'color')) ?? '').toUpperCase()
  if (/^[0-9A-F]{6}$/.test(cor)) f.cor = cor
  return f
}

function paragrafoDe(pPr: Element | null): Estilo {
  const e: Estilo = {}
  const jc = attr(um(pPr, 'jc'))
  if (jc) e.jc = jc
  const ind = um(pPr, 'ind')
  if (ind) {
    const esq = attr(ind, 'left') ?? attr(ind, 'start'), dir = attr(ind, 'right') ?? attr(ind, 'end')
    if (esq !== null) e.esq = Number(esq) || 0
    if (dir !== null) e.dir = Number(dir) || 0
    if (attr(ind, 'firstLine') !== null) e.primeira = num(ind, 'firstLine')
    else if (attr(ind, 'hanging') !== null) e.primeira = 0
  }
  const sp = um(pPr, 'spacing')
  if (sp) {
    if (attr(sp, 'before') !== null) e.antes = num(sp, 'before') / 20
    if (attr(sp, 'after') !== null) e.depois = num(sp, 'after') / 20
    if (attr(sp, 'line') !== null) { e.linha = num(sp, 'line'); e.regra = attr(sp, 'lineRule') ?? 'auto' }
  }
  const nivel = um(pPr, 'outlineLvl')
  if (nivel && num(nivel) < 9) e.nivel = num(nivel) + 1
  return e
}

function lerEstilos(xml: Document | null) {
  const bruto = new Map<string, { base: string | null; e: Estilo }>()
  let padrao: Estilo = {}, normal: string | null = null
  const titulos: Record<number, string> = {}
  /** estilos de caractere (Ênfase, Forte…): o trecho que os usa herda o itálico, o negrito e a cor deles */
  const letras = new Map<string, { base: string | null; f: Formato }>()
  if (xml) {
    const dd = um(xml.documentElement, 'docDefaults')
    padrao = { ...paragrafoDe(um(um(dd, 'pPrDefault'), 'pPr')), ...formatoDe(um(um(dd, 'rPrDefault'), 'rPr')) }
    for (const s of xml.getElementsByTagNameNS(W, 'style')) {
      const id = attr(s, 'styleId')
      if (id && attr(s, 'type') === 'character') letras.set(id, { base: attr(um(s, 'basedOn')), f: formatoDe(um(s, 'rPr')) })
      if (!id || attr(s, 'type') !== 'paragraph') continue
      if (['1', 'true', 'on'].includes(attr(s, 'default') ?? '')) normal = id
      const nome = (attr(um(s, 'name')) ?? '').toLowerCase()
      const e: Estilo = { ...paragrafoDe(um(s, 'pPr')), ...formatoDe(um(s, 'rPr')) }
      const m = nome.match(/^(?:heading|t[ií]tulo|cabe[cç]alho)\s*(\d)$/)
      if (m) { e.nivel = Number(m[1]); titulos[e.nivel] ??= id }
      if (/^(title|t[ií]tulo|subtitle|subt[ií]tulo)$/.test(nome)) e.titulo = true
      bruto.set(id, { base: attr(um(s, 'basedOn')), e })
    }
  }
  const pronto = new Map<string, Estilo>()
  const resolver = (id: string, fundo = 0): Estilo => {
    const ja = pronto.get(id)
    if (ja) return ja
    const s = bruto.get(id)
    if (!s) return {}
    const r = { ...(s.base && fundo < 12 ? resolver(s.base, fundo + 1) : {}), ...s.e }
    pronto.set(id, r)
    return r
  }
  const letra = (id: string | null, fundo = 0): Formato => { const s = id ? letras.get(id) : null; return s ? { ...(s.base && fundo < 12 ? letra(s.base, fundo + 1) : {}), ...s.f } : {} }
  return { estilo: (id: string | null): Estilo => ({ ...padrao, ...(id ?? normal ? resolver((id ?? normal)!) : {}) }), titulos, letra }
}

interface Trecho { t: string; b: boolean; i: boolean; u: boolean; sz: number; fonte: string; cor?: string; br?: boolean; /** nota de rodapé ou de fim: o texto dela e a referência no arquivo ("f3", "e2") */ nota?: string; ref?: string }
interface Bloco {
  o: number
  trechos: Trecho[]
  texto: string
  nivel?: number
  titulo?: boolean
  jc?: string
  esq: number
  dir: number
  primeira: number
  antes: number
  depois: number
  /** entrelinha como múltiplo do corpo; 0 = não informada */
  entre: number
  sz: number
  fonte: string
  quebraAntes: boolean
  quebraDepois: boolean
  /** o Word registrou que este parágrafo caiu no alto de uma página nova (sem quebra manual) */
  paginaAntes?: boolean
  imagens: { src: string; w: number; h: number; alt?: string; arquivo?: string }[]
  tabela?: string
  /** marcação já pronta de um elemento do Entretramas (a caixa de texto) */
  pronto?: string
  /** estilo do parágrafo no arquivo */
  estilo?: string
  /** só segura uma âncora ou separa duas tabelas: não é uma linha do autor */
  calco?: boolean
  /** a letra grande que abre o capítulo: pertence ao parágrafo seguinte */
  capitular?: boolean
}

interface Leitura { est: ReturnType<typeof lerEstilos>; midia: Map<string, string>; /** nome do arquivo de cada imagem dentro do .docx, pelo mesmo identificador */ arquivos: Map<string, string>; imagens: number; notas: Map<string, string> }

/** Texto de cada nota de rodapé (prefixo "f") ou de fim (prefixo "e") do arquivo, pela referência que o texto usa. */
export function lerNotas(xml: Document | null, prefixo: 'f' | 'e', em = new Map<string, string>()): Map<string, string> {
  for (const n of xml?.documentElement.children ?? []) {
    const id = attr(n, 'id')
    // as notas com "type" são os traços separadores do Word, não texto do autor
    if (id === null || attr(n, 'type')) continue
    // itálico e negrito da nota vêm como *asteriscos*, que é como o editor os guarda
    const corrida = (r: Element) => {
      const t = [...r.children].map(c => (c.localName === 't' ? c.textContent ?? '' : c.localName === 'tab' ? ' ' : '')).join('')
      const f = formatoDe(um(r, 'rPr')), k = f.b ? '**' : f.i ? '*' : '', m = /^(\s*)([\s\S]*?)(\s*)$/.exec(t)!
      return k && m[2] && !m[2].includes('*') ? m[1] + k + m[2] + k + m[3] : t
    }
    const texto = [...n.getElementsByTagNameNS(W, 'p')].map(p => [...p.getElementsByTagNameNS(W, 'r')].map(corrida).join('')).join(' ').replace(/\*\*\*\*/g, '').replace(/\s+/g, ' ').trim()
    if (texto) em.set(prefixo + id, texto)
  }
  return em
}

function lerParagrafo(p: Element, o: number, L: Leitura): Bloco {
  const pPr = um(p, 'pPr')
  const base = L.est.estilo(attr(um(pPr, 'pStyle')))
  const e: Estilo = { ...base, ...paragrafoDe(pPr) }
  const trechos: Trecho[] = []
  const imagens: Bloco['imagens'] = []
  let quebraAntes = !!ligado(um(pPr, 'pageBreakBefore')), quebraDepois = false, paginaAntes = false
  let temTexto = false

  const run = (r: Element) => {
    // a cor só vale quando está no trecho ou no estilo de caractere: a do estilo do parágrafo (títulos azuis do Word) fica de fora
    const rPr = um(r, 'rPr'), doTrecho = { ...L.est.letra(attr(um(rPr, 'rStyle'))), ...formatoDe(rPr) }
    const f = { ...base, ...doTrecho }
    const cor = doTrecho.cor && doTrecho.cor !== '000000' ? doTrecho.cor : ''
    const marca = { b: !!f.b && !e.nivel, i: !!f.i, u: !!f.u, sz: f.sz ?? 0, fonte: f.fonte ?? '', ...(cor ? { cor } : {}) }
    for (const c of r.children) {
      switch (c.localName) {
        case 't': {
          const t = c.textContent ?? ''
          if (!t) break
          trechos.push({ t, ...marca })
          if (t.trim()) temTexto = true
          break
        }
        case 'footnoteReference': case 'endnoteReference': {
          const ref = (c.localName === 'footnoteReference' ? 'f' : 'e') + (attr(c, 'id') ?? ''), nota = L.notas.get(ref)
          if (nota) trechos.push({ t: '', nota, ref, ...marca })
          break
        }
        case 'tab': trechos.push({ t: '\t', ...marca }); break
        case 'lastRenderedPageBreak': if (!temTexto) paginaAntes = true; break
        case 'noBreakHyphen': trechos.push({ t: '‑', ...marca }); break
        case 'br': case 'cr':
          if (attr(c, 'type') === 'page') { if (temTexto) quebraDepois = true; else quebraAntes = true }
          else if (temTexto) trechos.push({ t: '', br: true, ...marca })
          break
        case 'drawing': case 'pict': case 'object': {
          L.imagens++
          const blip = c.getElementsByTagName('a:blip')[0]
          const src = blip && L.midia.get(blip.getAttributeNS(R, 'embed') ?? blip.getAttribute('r:embed') ?? '')
          const ext = c.getElementsByTagName('wp:extent')[0]
          const dp = c.getElementsByTagName('wp:docPr')[0]
          const alt = (dp?.getAttribute('descr') || dp?.getAttribute('name') || '').trim()
          const id = blip ? blip.getAttributeNS(R, 'embed') ?? blip.getAttribute('r:embed') ?? '' : ''
          if (src && alt !== MARCA_FUNDO) imagens.push({ src, w: Math.round(Number(ext?.getAttribute('cx')) / 9525) || 0, h: Math.round(Number(ext?.getAttribute('cy')) / 9525) || 0, alt, arquivo: L.arquivos.get(id) })
          break
        }
      }
    }
  }
  const andar = (el: Element) => {
    for (const c of el.children) {
      if (c.localName === 'r') run(c)
      else if (['hyperlink', 'ins', 'smartTag', 'sdt', 'sdtContent', 'fldSimple', 'moveTo'].includes(c.localName)) andar(c)
    }
  }
  andar(p)
  if (um(pPr, 'sectPr')) quebraDepois = true

  // tira espaços e quebras de linha do fim; os do começo ficam (tabulação e espaços iniciais são do autor)
  while (trechos.length && trechos.at(-1)!.nota === undefined && (trechos.at(-1)!.br || !trechos.at(-1)!.t.trim())) trechos.pop()
  if (trechos.length) { const u = trechos.at(-1)!; u.t = u.t.replace(/[ \t]+$/, '') }
  const maior = (campo: 'sz' | 'fonte') => {
    const m = new Map<string | number, number>()
    for (const t of trechos) if (t.t.trim()) m.set(t[campo], (m.get(t[campo]) ?? 0) + t.t.length)
    return [...m.entries()].sort((x, y) => y[1] - x[1])[0]?.[0]
  }
  const sz = (maior('sz') as number) ?? e.sz ?? 0
  const corpo = (sz || 22) / 2
  const entre = !e.linha ? 0 : e.regra === 'auto' ? e.linha / 240 * 1.15 : e.linha / 20 / corpo
  return {
    o, trechos, texto: trechos.map(t => (t.br ? ' ' : t.t)).join('').trim(), nivel: e.nivel, titulo: e.titulo, jc: e.jc,
    esq: e.esq ?? 0, dir: e.dir ?? 0, primeira: e.primeira ?? 0, antes: e.antes ?? 0, depois: e.depois ?? 0, entre: arred(entre),
    sz, fonte: (maior('fonte') as string) ?? e.fonte ?? '', quebraAntes, quebraDepois, paginaAntes, imagens, estilo: attr(um(pPr, 'pStyle')) ?? undefined,
    calco: !trechos.length && !imagens.length && e.regra === 'exact' && (e.linha ?? 99) <= 20, capitular: attr(um(pPr, 'framePr'), 'dropCap') === 'drop',
  }
}

/** A caixa de texto do Entretramas viaja como tabela de uma célula, com a marca na legenda: ao voltar, é caixa de novo. */
function lerCaixa(tbl: Element, o: number, L: Leitura): string {
  const pr = um(tbl, 'tblPr'), tc = tbl.getElementsByTagNameNS(W, 'tc')[0], cor = (v: string | null) => (v && /^[0-9a-f]{6}$/i.test(v) ? '#' + v.toLowerCase() : '')
  const fundo = cor(attr(um(pr, 'shd'), 'fill')), b = um(um(pr, 'tblBorders'), 'top'), borda = b && !['nil', 'none'].includes(attr(b) ?? '') ? cor(attr(b, 'color')) : ''
  const recheio = Math.round(num(um(um(pr, 'tblCellMar'), 'top'), 'w') / 15), jc = attr(um(pr, 'jc'))
  const dentro = [...(tc?.children ?? [])].filter(c => c.localName === 'p').map(p => lerParagrafo(p, o, L)).filter(x => !x.calco).map(x => {
    const t = x.trechos.map(r => { const s = r.nota !== undefined ? `<sup data-nota="${escAttr(r.nota)}" data-ref="${escAttr(r.ref ?? '')}"></sup>` : r.br ? '<br>' : esc(r.t); return (r.b ? '<strong>' : '') + (r.i ? '<em>' : '') + (r.u ? '<u>' : '') + s + (r.u ? '</u>' : '') + (r.i ? '</em>' : '') + (r.b ? '</strong>' : '') }).join('')
    const al = x.jc === 'center' ? 'center' : x.jc === 'right' ? 'right' : x.jc === 'left' ? 'left' : ''
    return `<p${al ? ` data-alinha="${al}"` : ''}>${x.imagens.map(i => `<img src="${escAttr(i.src)}"${i.w ? ` width="${i.w}"` : ''}>`).join('')}${t}</p>`
  }).join('')
  const at = { fundo, borda, espessura: borda ? Math.max(1, Math.round(num(b, 'sz') / 6)) : '', recheio: recheio || '', alinhamento: jc === 'center' ? 'centro' : jc === 'right' ? 'direita' : '' }
  return `<div data-caixa=""${Object.entries(at).map(([k, v]) => (v ? ` data-${k}="${v}"` : '')).join('')}><div class="cx-dentro">${dentro || '<p></p>'}</div></div>`
}

function lerTabela(tbl: Element, o: number, L: Leitura): Bloco {
  const linhasT = [...tbl.children].filter(c => c.localName === 'tr').map(tr => {
    const celulas = [...tr.children].filter(c => c.localName === 'tc').map(tc => {
      const ps = [...tc.getElementsByTagNameNS(W, 'p')].map(p => lerParagrafo(p, o, L).trechos.map(t => (t.nota !== undefined ? `<sup data-nota="${escAttr(t.nota)}" data-ref="${escAttr(t.ref ?? '')}"></sup>` : t.br ? '<br>' : esc(t.t))).join(''))
      return `<td>${ps.filter(Boolean).join('<br>')}</td>`
    })
    return `<tr>${celulas.join('')}</tr>`
  })
  const vazio: Bloco = { o, trechos: [], texto: '', esq: 0, dir: 0, primeira: 0, antes: 0, depois: 0, entre: 0, sz: 0, fonte: '', quebraAntes: false, quebraDepois: false, imagens: [] }
  if (attr(um(um(tbl, 'tblPr'), 'tblCaption')) === MARCA_CAIXA) return { ...vazio, texto: 'caixa', pronto: lerCaixa(tbl, o, L), tabela: ' ' }
  return { ...vazio, texto: tbl.textContent?.trim() ? 'tabela' : '', tabela: `<table><tbody>${linhasT.join('')}</tbody></table>` }
}

type Item =
  | { tipo: 'p' | 'h2' | 'h3'; html: string; attrs: string }
  | { tipo: 'bruto'; html: string }
  | { tipo: 'hr'; pagina?: boolean; o?: number }
  | { tipo: 'vazio'; o: number }
const ehTexto = (it?: Item) => !!it && it.tipo !== 'hr' && it.tipo !== 'vazio'

/** Tira o que só servia para posicionar texto na página do Word: pilhas de linhas em branco, quebras nas pontas. */
function limpar(itens: Item[]): Item[] {
  const out: Item[] = []
  for (const it of itens) {
    const ant = out.at(-1)
    if (it.tipo === 'vazio' && !(ant && (ant.tipo === 'p' || ant.tipo === 'bruto'))) continue
    if (it.tipo === 'hr') { while (out.at(-1)?.tipo === 'vazio') out.pop(); if (!out.length || out.at(-1)!.tipo === 'hr') continue }
    if ((it.tipo === 'h2' || it.tipo === 'h3') && ant?.tipo === 'vazio') out.pop()
    out.push(it)
  }
  while (out.length && !ehTexto(out.at(-1))) out.pop()
  return out
}

const paraHtml = (itens: Item[]) => itens.map(it =>
  it.tipo === 'hr' ? (it.pagina ? `<hr data-quebra="pagina"${it.o != null ? ` data-o="${it.o}"` : ''}>` : '<hr>')
    : it.tipo === 'vazio' ? `<p data-o="${it.o}"></p>`
      : it.tipo === 'bruto' ? it.html
        : `<${it.tipo}${it.attrs}>${it.html}</${it.tipo}>`).join('')

const MIME: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', bmp: 'image/bmp' }

export async function importarDocx(arquivo: File | Blob, nomeArquivo = 'manuscrito.docx'): Promise<{ capitulos: Capitulo[]; imagens: number; pagina: Partial<Pagina>; original: Original; /** as imagens de abertura que voltaram com o arquivo */ artes?: ArteDoAutor[] }> {
  const bytes = await arquivo.arrayBuffer()
  let zip: JSZip
  try { zip = await JSZip.loadAsync(bytes) } catch { throw new Error('Este arquivo não é um DOCX válido.') }
  const ler = async (caminho: string) => { const f = zip.file(caminho); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null }
  const doc = await ler('word/document.xml')
  const corpo = doc && um(doc.documentElement, 'body')
  if (!corpo) throw new Error('Este arquivo não é um DOCX válido.')
  const est = lerEstilos(await ler('word/styles.xml'))

  // imagens do arquivo, pelo identificador que o texto usa para apontá-las
  const midia = new Map<string, string>()
  const arquivos = new Map<string, string>()
  const rels = await ler('word/_rels/document.xml.rels')
  for (const r of rels?.getElementsByTagName('Relationship') ?? []) {
    const alvo = r.getAttribute('Target') ?? '', tipo = MIME[alvo.split('.').pop()?.toLowerCase() ?? '']
    const f = tipo && !/^https?:/i.test(alvo) ? zip.file(alvo.startsWith('/') ? alvo.slice(1) : 'word/' + alvo) : null
    if (f) { midia.set(r.getAttribute('Id') ?? '', `data:${tipo};base64,${await f.async('base64')}`); arquivos.set(r.getAttribute('Id') ?? '', alvo.split('/').pop() ?? '') }
  }

  // página do Word: tamanho e margens
  const secao = [...doc.getElementsByTagNameNS(W, 'sectPr')].at(-1)
  const tw = (el: Element | null, a: string, padrao: number) => num(el, a) || padrao
  const pgSz = um(secao, 'pgSz'), pgMar = um(secao, 'pgMar')
  const wTw = tw(pgSz, 'w', 11906), hTw = tw(pgSz, 'h', 16838), mE = tw(pgMar, 'left', 1440), mD = tw(pgMar, 'right', 1440)
  const mm = (t: number) => arred(t / 1440 * 25.4, 1)
  const pagina: Partial<Pagina> = { largura: mm(wTw), altura: mm(hTw), sup: mm(tw(pgMar, 'top', 1440)), inf: mm(tw(pgMar, 'bottom', 1440)), esq: mm(mE), dir: mm(mD) }
  const larg = Math.max(2000, wTw - mE - mD)
  // numeração do Word: onde está o campo de número de página (cabeçalho ou rodapé) e como está alinhado; sem o campo, o livro entra sem numeração
  const achados: { onde: 'cabecalho' | 'rodape'; alinha: 'esq' | 'centro' | 'dir' }[] = []
  for (const r of rels?.getElementsByTagName('Relationship') ?? []) {
    const m = /\/(header|footer)$/.exec(r.getAttribute('Type') ?? '')
    const parte = m && (await ler('word/' + (r.getAttribute('Target') ?? '')).catch(() => null))
    if (!m || !parte) continue
    for (const p of parte.getElementsByTagNameNS(W, 'p')) {
      const campos = [...p.getElementsByTagNameNS(W, 'instrText')].map(i => i.textContent ?? '').concat([...p.getElementsByTagNameNS(W, 'fldSimple')].map(f => attr(f, 'instr') ?? ''))
      if (!campos.some(c => /(^|\s)PAGE(\s|$)/.test(c))) continue
      const jc = est.estilo(attr(um(um(p, 'pPr'), 'pStyle'))).jc, proprio = attr(um(um(p, 'pPr'), 'jc')) ?? jc ?? 'left'
      achados.push({ onde: m[1] === 'header' ? 'cabecalho' : 'rodape', alinha: proprio === 'center' ? 'centro' : proprio === 'right' || proprio === 'end' ? 'dir' : 'esq' })
    }
  }
  const numeracao = achados.find(a => a.onde === 'rodape') ?? achados[0]

  const L: Leitura = { est, midia, arquivos, imagens: 0, notas: lerNotas(await ler('word/endnotes.xml'), 'e', lerNotas(await ler('word/footnotes.xml'), 'f')) }
  const blocos: Bloco[] = []
  let letra: Bloco | null = null, quebrar = false
  ;[...corpo.children].forEach((c, o) => {
    if (c.localName === 'p') {
      const b = lerParagrafo(c, o, L)
      if (b.calco) { if (b.quebraAntes || b.quebraDepois) quebrar = true; return }
      if (quebrar) { b.quebraAntes = true; quebrar = false }
      if (b.capitular && b.trechos.length) { letra = b; return }
      // a letra volta a ser só a primeira do parágrafo, no tamanho dele
      if (letra) { const p = b.trechos.find(t => t.t.trim()) ?? letra.trechos[0]; b.trechos.unshift(...letra.trechos.map(t => ({ ...t, sz: p.sz, fonte: p.fonte }))); b.texto = letra.texto + b.texto; b.quebraAntes ||= letra.quebraAntes; letra = null }
      blocos.push(b)
    }
    else if (c.localName === 'tbl') blocos.push(lerTabela(c, o, L))
  })

  const comTexto = blocos.filter(b => b.texto && !b.nivel && !b.titulo && !b.tabela)
  if (!blocos.some(b => b.texto || b.imagens.length)) throw new Error('O arquivo não contém texto para importar.')
  // o que vale para a maior parte do texto vira o padrão do livro; só o que foge disso é marcado no parágrafo
  const comum = <T,>(valor: (b: Bloco) => T): T | undefined => {
    const m = new Map<T, number>()
    for (const b of comTexto) m.set(valor(b), (m.get(valor(b)) ?? 0) + b.texto.length)
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0]
  }
  const fonteCorpo = comum(b => b.fonte) || '', szCorpo = comum(b => b.sz) || 0
  const antesCorpo = comum(b => b.antes) ?? 0, depoisCorpo = comum(b => b.depois) ?? 0, entreCorpo = comum(b => b.entre) || 0
  if (fonteCorpo) pagina.fonte = fonteCorpo
  if (szCorpo) pagina.tamanho = szCorpo / 2
  pagina.entre = entreCorpo ? Math.min(3, Math.max(1, entreCorpo)) : 1.15
  pagina.antes = antesCorpo
  pagina.depois = depoisCorpo
  pagina.recuo = 0
  pagina.num = { ...PAGINA_PADRAO.num, ...(numeracao ? { ativa: true, onde: numeracao.onde, alinha: numeracao.alinha } : { ativa: false }) }

  const emLinha = (b: Bloco) => {
    let html = ''
    const chaveT = (t: Trecho) => [t.b, t.i, t.u, t.sz, t.fonte, t.cor ?? ''].join()
    for (let k = 0; k < b.trechos.length;) {
      const a = b.trechos[k]
      // a nota vira o marcador do editor e guarda de qual nota do arquivo veio
      if (a.nota !== undefined) { html += `<sup data-nota="${escAttr(a.nota)}" data-ref="${escAttr(a.ref ?? '')}"></sup>`; k++; continue }
      let dentro = ''
      for (; k < b.trechos.length && b.trechos[k].nota === undefined && chaveT(b.trechos[k]) === chaveT(a); k++) dentro += b.trechos[k].br ? '<br>' : esc(b.trechos[k].t)
      const estilo = (a.fonte && a.fonte !== fonteCorpo ? `font-family: ${a.fonte.replace(/[;"<>]/g, '')}; ` : '') + (a.sz && a.sz !== szCorpo ? `font-size: ${a.sz / 2}pt; ` : '') + (a.cor ? `color: rgb(${parseInt(a.cor.slice(0, 2), 16)}, ${parseInt(a.cor.slice(2, 4), 16)}, ${parseInt(a.cor.slice(4), 16)}); ` : '') /* no formato em que o editor grava a cor, para o texto não mudar ao abrir */
      if (estilo) dentro = `<span style="${escAttr(estilo.trim())}">${dentro}</span>`
      html += (a.b ? '<strong>' : '') + (a.i ? '<em>' : '') + (a.u ? '<u>' : '') + dentro + (a.u ? '</u>' : '') + (a.i ? '</em>' : '') + (a.b ? '</strong>' : '')
    }
    return html
  }

  const item = (b: Bloco): Item => {
    if (b.estilo === 'EntreSeparador') return { tipo: 'hr', o: b.o }
    if (b.pronto) return { tipo: 'bruto', html: b.pronto }
    if (b.tabela) return { tipo: 'bruto', html: `<div data-tabela data-o="${b.o}">${b.tabela}</div>` }
    if (!b.texto && b.imagens.length) {
      const im = b.imagens[0]
      return { tipo: 'bruto', html: `<img src="${escAttr(im.src)}" data-o="${b.o}"${im.w ? ` width="${im.w}"` : ''}${im.h ? ` height="${im.h}"` : ''}>` }
    }
    const tipo = b.nivel ? (b.nivel <= 2 ? 'h2' : 'h3') : b.titulo ? 'h2' : 'p'
    const alinha = b.jc === 'center' ? 'center' : b.jc === 'right' || b.jc === 'end' ? 'right' : b.jc === 'both' || b.jc === 'distribute' ? 'justify' : 'left'
    const pct = (v: number) => Math.min(40, Math.round((v / larg) * 100))
    let attrs = ` data-o="${b.o}" data-alinha="${alinha}"`
    if (pct(b.esq) >= 2) attrs += ` data-esq="${pct(b.esq)}"`
    if (pct(b.dir) >= 2) attrs += ` data-dir="${pct(b.dir)}"`
    if (tipo === 'p') attrs += ` data-recuo="${arred(Math.max(0, b.primeira) / 567)}"`
    if (b.antes !== antesCorpo || tipo !== 'p') attrs += ` data-antes="${b.antes}"`
    if (b.depois !== depoisCorpo || tipo !== 'p') attrs += ` data-depois="${b.depois}"`
    if (b.entre && b.entre !== entreCorpo) attrs += ` data-entre="${Math.min(3, Math.max(0.8, b.entre))}"`
    return { tipo, html: emLinha(b), attrs }
  }

  // Capítulos: cada Título 1 com texto abre um. Antes do primeiro, cada página do Word (capa, dedicatória…)
  // vira uma página avulsa. Sem Título 1 no arquivo, cada quebra de página abre um capítulo.
  const temH1 = blocos.some(b => b.nivel === 1 && b.texto)
  /** altura útil da página do arquivo e altura aproximada de um parágrafo, em pontos: servem para saber quando uma fileira de "Enter" já virou a página */
  const utilPt = (hTw - tw(pgMar, 'top', 1440) - tw(pgMar, 'bottom', 1440)) / 20
  const altura = (b: Bloco) => {
    if (b.imagens.length && !b.texto) return (b.imagens[0].h || 200) * 0.75
    const corpo = (b.sz || szCorpo || 22) / 2
    const porLinha = Math.max(10, (larg / 20) / (corpo * 0.5))
    const linhas = Math.max(1, Math.ceil(b.texto.length / porLinha)) + b.trechos.filter(t => t.br).length
    return linhas * corpo * (b.entre || entreCorpo || 1.15) + b.antes + b.depois
  }
  const AVULSAS = /^(sinopse|resumo|dedicat[óo]ria|ep[íi]grafe|sum[áa]rio|[íi]ndice|agradecimentos?|nota d[oa]s? autor[ae]?s?|sobre [oa] autora?)( |:|$)/i
  const SECOES = /^(sinopse|resumo|dedicat[óo]ria|ep[íi]grafe|pr[óo]logo|pref[áa]cio|sum[áa]rio|[íi]ndice|agradecimentos?|apresenta[çc][ãa]o|introdu[çc][ãa]o|nota d[oa]s? autor[ae]?s?|sobre [oa] autora?|cap[íi]tulo( |$))/i
  interface Parte { ilus?: IlusAbertura; titulo: string; sub?: string; itens: Item[]; avulsa: boolean; o?: number; /** letras de texto já postas nesta parte */ chars: number; /** o título foi dado pelo app ("Capítulo N") */ alt: number; auto?: boolean; /** a linha que virou título, caso a parte se revele a capa */ cabeca?: Item }
  const partes: Parte[] = []
  /** parágrafos do arquivo que viraram a abertura do capítulo, e por isso não entram no texto */
  const cabecas: number[] = []
  const artes: ArteDoAutor[] = []
  let ilusAcima: IlusAbertura | null = null
  let atual = null as Parte | null
  let antesDoH1 = temH1, vazios = 0
  const temConteudo = (p: Parte) => p.itens.some(ehTexto)
  for (let bi = 0; bi < blocos.length; bi++) {
    const b = blocos[bi]
    const cheio = !!b.texto || b.imagens.length > 0
    // “Capítulo N”, escrito pelo app acima do título: volta a ser gerado por ele
    if (b.estilo === MARCA_ROTULO) { cabecas.push(b.o); vazios = 0; continue }
    // a ilustração acima do título: espera o título que vem a seguir e volta a ser a abertura dele
    const daAbertura = !b.texto && b.imagens.length === 1 ? lerIlus(b.imagens[0]) : null
    if (daAbertura) {
      const im = b.imagens[0]
      if (daAbertura.arte.startsWith('m:') && !artes.some(a => 'm:' + a.id === daAbertura.arte)) artes.push({ id: daAbertura.arte.slice(2), nome: 'Imagem do arquivo', src: im.src, w: im.w, h: im.h })
      ilusAcima = daAbertura; cabecas.push(b.o); vazios = 0
      if (b.quebraAntes && blocos[bi + 1]) blocos[bi + 1].quebraAntes = true
      continue
    }
    if (!cheio && !b.quebraAntes && !b.quebraDepois) { vazios++; if (atual) { atual.itens.push({ tipo: 'vazio', o: b.o }); atual.alt += altura(b) } continue }
    // muitos "Enter" seguidos são o jeito comum de empurrar o texto para a página seguinte
    // ...menos na página de abertura: ali as linhas em branco só afastam o título do nome e dos contatos do autor, que ficam na mesma página
    // A página de abertura acaba quando as linhas em branco já a encheram (pela altura estimada), quando o Word registrou
    // página nova, ou quando o que vem a seguir é o título de outra seção (Sinopse, Dedicatória, Prólogo…).
    const naCapa = !!atual && atual === partes[0] && atual.chars < 300
    const fimDaCapa = naCapa && (!!b.paginaAntes || (vazios >= 5 && (atual!.alt >= utilPt * 0.8 || SECOES.test(b.texto))))
    const quebraAntes = b.quebraAntes || (naCapa ? fimDaCapa : vazios >= 5)
    vazios = 0
    if (temH1 && b.nivel === 1) { if (b.texto) { atual = { titulo: b.texto, itens: [], avulsa: false, o: b.o, chars: 0, alt: 0, ...(ilusAcima ? { ilus: ilusAcima } : {}) }; partes.push(atual); antesDoH1 = false; ilusAcima = null } continue }
    const porPagina = antesDoH1 || !temH1
    if (quebraAntes && atual && temConteudo(atual)) { if (porPagina) atual = null; else atual.itens.push({ tipo: 'hr', pagina: true, o: b.o }) }
    if (cheio) {
      if (!atual) {
        const curto = !!b.texto && b.texto.length < 80
        atual = { titulo: antesDoH1 ? (curto ? b.texto : 'Abertura') : `Capítulo ${partes.length + 1}`, itens: [], avulsa: antesDoH1, chars: 0, alt: 0, auto: !antesDoH1 }
        partes.push(atual)
        // sem Título 1: uma página que abre com "Sinopse", "Dedicatória", "Agradecimentos"… é uma página avulsa com esse nome, não um capítulo
        if (!temH1 && curto && AVULSAS.test(b.texto)) { atual.titulo = b.texto; atual.avulsa = true; atual.auto = false }
        // sem Título 1: uma primeira linha curta e destacada é o título do capítulo
        if (!temH1 && !atual.avulsa && curto && (b.nivel || b.titulo || b.jc === 'center' || b.trechos.every(t => t.b || !t.t.trim()))) { atual.titulo = b.texto; atual.o = b.o; atual.auto = false; atual.cabeca = item(b); atual.chars += b.texto.length; atual.alt += altura(b); continue }
      }
      // abertura escrita pelo próprio Entretramas numa exportação anterior: a linha abaixo do título e o
      // emblema voltam para o cabeçalho do capítulo, em vez de entrarem no texto como parágrafo e figura
      if (atual && !atual.avulsa && !temConteudo(atual)) {
        if (!b.texto && b.imagens.length === 1 && ehEmblema(b.imagens[0])) { cabecas.push(b.o); continue }
        // a linha de abertura vem centralizada, ou então em itálico logo antes do emblema — é assim que o
        // Entretramas a escreve, e é assim que ela volta do Word e do Google Docs, que nem sempre guardam o centro
        const prox = blocos[bi + 1]
        const antesDoEmblema = !!prox && !prox.texto && prox.imagens.length === 1 && ehEmblema(prox.imagens[0])
        const linhaDeAbertura = !atual.sub && b.texto.length > 0 && b.texto.length < 80 && (b.jc === 'center' || antesDoEmblema) && !b.nivel && !b.titulo && b.trechos.every(t => t.i || !t.t.trim())
        if (linhaDeAbertura) { atual.sub = b.texto; cabecas.push(b.o); atual.alt += altura(b); continue }
      }
      atual.itens.push(item(b))
      atual.chars += b.texto.length
      atual.alt += altura(b)
    }
    if (b.quebraDepois && atual) { if (porPagina) atual = null; else atual.itens.push({ tipo: 'hr', pagina: true, o: b.o }) }
  }
  // Sem Título 1: uma primeira página só com meia dúzia de linhas (título do livro, autor, contatos) é a capa, não um capítulo
  if (!temH1 && partes.length > 1 && partes[0].chars < 400) {
    const capa = partes[0]
    if (capa.cabeca) capa.itens.unshift(capa.cabeca)
    capa.avulsa = true; capa.titulo = 'Capa'; capa.auto = false; delete capa.o
  }
  if (!temH1) { let n = 0; for (const p of partes) if (contaComoCapitulo(p)) { n++; if (p.auto) p.titulo = `Capítulo ${n}` } }
  // a primeira página avulsa, quando só traz o título do livro, é a capa
  if (partes[0]?.avulsa && (partes[0].itens.filter(i => i.tipo !== 'vazio').length <= 3 || partes[0].chars < 400)) partes[0].titulo = 'Capa'

  const prontas = partes.map(p => ({ ...p, itens: limpar(p.itens) })).filter(p => !p.avulsa || p.itens.length)
  if (!prontas.length) throw new Error('O arquivo não contém texto para importar.')
  const htmls = canonizar(prontas.map(p => paraHtml(p.itens) || '<p></p>'))
  const capitulos: Capitulo[] = prontas.map((p, k) => ({ id: uid(), titulo: p.titulo, html: htmls[k], ...(p.sub ? { sub: p.sub } : {}), ...(p.avulsa ? { avulsa: true } : {}), ...(p.o != null ? { o: p.o } : {}), ...(p.ilus ? { ilus: p.ilus } : {}) }))
  conhecerArtes(artes)

  const ativos: Record<number, string> = {}, titulos: Record<number, string> = {}
  for (const c of capitulos) {
    if (c.o != null) titulos[c.o] = c.titulo
    for (const el of blocosDe(c.html)) { const o = origemDe(el); if (o != null && el.tagName !== 'HR') ativos[o] = assinar(el.outerHTML) }
  }
  const original: Original = { nome: nomeArquivo, bytes, assinatura: assinaturaLivro({ capitulos, pagina: pagina as Pagina }), ativos, titulos, ...(cabecas.length ? { cabecas } : {}), estilosTitulo: est.titulos, pagina }
  return { capitulos, imagens: L.imagens, pagina, original, ...(artes.length ? { artes } : {}) }
}

/** Blocos de primeiro nível do HTML de um capítulo. */
export const blocosDe = (html: string) => [...new DOMParser().parseFromString(html, 'text/html').body.children]
export const origemDe = (el: Element) => { const v = el.getAttribute('data-o'); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) }

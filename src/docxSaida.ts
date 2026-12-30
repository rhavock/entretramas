// Exportação DOCX de um livro importado: sem edições, devolve o arquivo original byte a byte;
// com edições, reescreve só os parágrafos alterados dentro da estrutura original
// (estilos, cabeçalhos, rodapés, seções, imagens e tabelas continuam como vieram).
import JSZip from 'jszip'
import type { Capitulo, Livro, Pagina } from './types'
import { tabsEmRecuo } from './busca'
import { carregarDocx } from './store'
import { assinar, corHex } from './formato'
import { arteDaBiblioteca, arteDoAutor, caixaIlus, EMB_H, ENTRE_WORD, ilusDe, ORNAMENTOS, ORN_H, ORN_W, emblemaProprio, nomeFonte, paginaDe } from './pagina'
import { svgDaArte } from './ilustracoes'
import { prontaPara } from './imagemArquivo'
import { partesNota } from './notas'
import { assinaturaLivro, blocosDe, importarDocx, lerNotas, MARCA_EMBLEMA, marcaIlus, origemDe, W, type Original } from './docx'

/**
 * O emblema que abre os capítulos, como PNG: na tela ele é um desenho vetorial, e o Word não o mostraria.
 * Devolve também o tamanho em que ele entra na página, o mesmo da tela.
 */
export async function emblemaDocx(pg: Pagina): Promise<{ b64: string; ext: 'png' | 'jpg'; w: number; h: number } | null> {
  const ler = (src: string) => new Promise<HTMLImageElement | null>(pronto => { const im = new Image(); im.onload = () => pronto(im); im.onerror = () => pronto(null); im.src = src })
  const proprio = emblemaProprio(pg)
  if (proprio) {
    const m = proprio.match(/^data:image\/(png|jpe?g);base64,(.+)$/i)
    const im = m && (await ler(proprio))
    if (!m || !im) return null
    const k = Math.min(ORN_W / im.width, EMB_H / im.height, 1)
    return { b64: m[2], ext: m[1].toLowerCase().startsWith('jp') ? 'jpg' : 'png', w: Math.round(im.width * k), h: Math.round(im.height * k) }
  }
  const orn = ORNAMENTOS[pg.abertura.ornamento]
  if (!orn) return null
  const esc = 4 // desenha grande e mostra pequeno, para sair nítido na impressão
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ORN_W} ${ORN_H}" width="${ORN_W * esc}" height="${ORN_H * esc}"><path d="${orn.d}" fill="#000000"/></svg>`
  const im = await ler('data:image/svg+xml,' + encodeURIComponent(svg))
  if (!im) return null
  const tela = document.createElement('canvas')
  tela.width = ORN_W * esc; tela.height = ORN_H * esc
  const ctx = tela.getContext('2d')
  if (!ctx) return null
  ctx.drawImage(im, 0, 0, tela.width, tela.height)
  return { b64: tela.toDataURL('image/png').split(',')[1], ext: 'png', w: ORN_W, h: ORN_H }
}

/** Tamanho em que cada imagem do texto entra no Word, em pixels de tela (96 por polegada), sem passar da área útil da página. */
export async function tamanhosImg(livro: Livro): Promise<Map<string, { w: number; h: number }>> {
  const pg = paginaDe(livro), px = (mm: number) => mm / 25.4 * 96
  const maxW = px(pg.largura - pg.esq - pg.dir), maxH = px(pg.altura - pg.sup - pg.inf) * 0.92
  const mapa = new Map<string, { w: number; h: number }>()
  for (const c of livro.capitulos) for (const im of new DOMParser().parseFromString(c.html, 'text/html').querySelectorAll('img')) {
    const src = im.getAttribute('src') ?? ''
    if (!src.startsWith('data:image/') || mapa.has(src)) continue
    const nat = await new Promise<{ w: number; h: number } | null>(ok => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok(null); i.src = src })
    if (!nat || !nat.w || !nat.h) continue
    const pedida = Number(im.getAttribute('width')) || nat.w, k = Math.min(1, maxW / pedida, maxH / (pedida * nat.h / nat.w))
    mapa.set(src, { w: Math.round(pedida * k), h: Math.round(pedida * k * nat.h / nat.w) })
  }
  return mapa
}

/** notas do arquivo de origem (referência → texto), lidas a cada exportação */
let notasDoArquivo = new Map<string, string>()
/** word/footnotes.xml aberto para receber as notas novas ou alteradas; null quando o arquivo não comporta */
let rod: { doc: Document; prox: number; mudou: boolean; pPr: Element | null; rPr: Element | null } | null = null

const ORDEM_P = ['pStyle', 'keepNext', 'keepLines', 'pageBreakBefore', 'framePr', 'widowControl', 'numPr', 'suppressLineNumbers', 'pBdr', 'shd', 'tabs', 'suppressAutoHyphens', 'kinsoku', 'wordWrap', 'overflowPunct', 'topLinePunct', 'autoSpaceDE', 'autoSpaceDN', 'bidi', 'adjustRightInd', 'snapToGrid', 'spacing', 'ind', 'contextualSpacing', 'mirrorIndents', 'suppressOverlap', 'jc', 'textDirection', 'textAlignment', 'textboxTightWrap', 'outlineLvl', 'divId', 'cnfStyle', 'rPr', 'sectPr', 'pPrChange']
const ORDEM_R = ['rStyle', 'rFonts', 'b', 'bCs', 'i', 'iCs', 'caps', 'smallCaps', 'strike', 'dstrike', 'outline', 'shadow', 'emboss', 'imprint', 'noProof', 'snapToGrid', 'vanish', 'webHidden', 'color', 'spacing', 'w', 'kern', 'position', 'sz', 'szCs', 'highlight', 'u', 'effect', 'bdr', 'shd', 'fitText', 'vertAlign', 'rtl', 'cs', 'em', 'lang', 'eastAsianLayout', 'specVanish', 'oMath']

const filho = (pai: Element, nome: string) => [...pai.children].find(c => c.localName === nome && c.namespaceURI === W) ?? null
/** Cria (ou reaproveita) o elemento `nome` dentro de `pai`, na posição que o formato do Word exige. */
function posto(pai: Element, nome: string, ordem: string[]): Element {
  const ja = filho(pai, nome)
  if (ja) return ja
  const el = pai.ownerDocument.createElementNS(W, 'w:' + nome)
  const i = ordem.indexOf(nome)
  const depois = [...pai.children].find(c => { const k = ordem.indexOf(c.localName); return k > i || k < 0 })
  pai.insertBefore(el, depois ?? null)
  return el
}
const tirar = (pai: Element, ...nomes: string[]) => nomes.forEach(n => filho(pai, n)?.remove())
const por = (el: Element, a: string, v: string | number) => el.setAttributeNS(W, 'w:' + a, String(v))
const dado = (el: Element, a: string) => { const v = el.getAttribute('data-' + a); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) }

interface Marca { b: boolean; i: boolean; u: boolean; fonte: string; tam: number; cor: string }

/** Escreve o texto de `origem` (um bloco do editor) como corridas do Word dentro do parágrafo `p`. */
function corridas(p: Element, origem: Node, base: Element | null, titulo: boolean) {
  const doc = p.ownerDocument
  const corrida = (m: Marca, encher: (r: Element) => void) => {
    const r = doc.createElementNS(W, 'w:r')
    const rPr = (base?.cloneNode(true) as Element | undefined) ?? doc.createElementNS(W, 'w:rPr')
    tirar(rPr, 'b', 'bCs', 'i', 'iCs', 'u')
    if (!titulo) {
      const liga = (nome: string, on: boolean) => { const e = posto(rPr, nome, ORDEM_R); if (!on) por(e, 'val', '0') }
      liga('b', m.b); liga('i', m.i)
    } else if (m.i) posto(rPr, 'i', ORDEM_R)
    if (m.u) por(posto(rPr, 'u', ORDEM_R), 'val', 'single')
    if (m.fonte) { tirar(rPr, 'rFonts'); const f = posto(rPr, 'rFonts', ORDEM_R); for (const a of ['ascii', 'hAnsi', 'cs']) por(f, a, m.fonte) }
    if (m.cor) por(posto(rPr, 'color', ORDEM_R), 'val', m.cor)
    if (m.tam) { por(posto(rPr, 'sz', ORDEM_R), 'val', Math.round(m.tam * 2)); por(posto(rPr, 'szCs', ORDEM_R), 'val', Math.round(m.tam * 2)) }
    if (rPr.children.length) r.append(rPr)
    encher(r)
    p.append(r)
  }
  const andar = (n: Node, m: Marca) => {
    if (n.nodeType === 3) {
      for (const parte of (n.textContent ?? '').split(/(\t)/)) {
        if (!parte) continue
        corrida(m, r => {
          if (parte === '\t') { r.append(doc.createElementNS(W, 'w:tab')); return }
          const t = doc.createElementNS(W, 'w:t')
          t.setAttribute('xml:space', 'preserve')
          t.textContent = parte
          r.append(t)
        })
      }
      return
    }
    if (n.nodeType !== 1) return
    const el = n as HTMLElement
    if (el.tagName === 'BR') { corrida(m, r => r.append(doc.createElementNS(W, 'w:br'))); return }
    if (el.tagName === 'SUP' && el.hasAttribute('data-nota')) {
      const texto = el.getAttribute('data-nota') ?? '', ref = el.getAttribute('data-ref') ?? ''
      // nota que já era do arquivo e não foi alterada: volta como a nota de rodapé (ou de fim) original
      if (ref && notasDoArquivo.get(ref) === texto) {
        const r = doc.createElementNS(W, 'w:r'), rPr = doc.createElementNS(W, 'w:rPr'), alto = doc.createElementNS(W, 'w:vertAlign'), n = doc.createElementNS(W, ref[0] === 'e' ? 'w:endnoteReference' : 'w:footnoteReference')
        por(alto, 'val', 'superscript'); por(n, 'id', ref.slice(1))
        rPr.append(alto); r.append(rPr, n); p.append(r)
      } else if (rod) {
        // nota nova ou alterada: entra no arquivo como mais uma nota de rodapé, no formato das que ele já tem
        const D = rod.doc, mk = (nome: string) => D.createElementNS(W, 'w:' + nome), id = rod.prox++
        rod.mudou = true
        const nota = mk('footnote'), np = mk('p'), r0 = mk('r'), rp0 = mk('rPr'), a0 = mk('vertAlign')
        por(nota, 'id', id); por(a0, 'val', 'superscript')
        if (rod.pPr) np.append(rod.pPr.cloneNode(true))
        rp0.append(a0); r0.append(rp0, mk('footnoteRef')); np.append(r0)
        for (const parte of [{ t: ' ' } as ReturnType<typeof partesNota>[number], ...partesNota(texto)]) {
          const r = mk('r'), rPr = (rod.rPr?.cloneNode(true) as Element | undefined) ?? mk('rPr')
          tirar(rPr, 'b', 'bCs', 'i', 'iCs')
          if (!rod.rPr) por(posto(rPr, 'sz', ORDEM_R), 'val', 20)
          if (parte.b) posto(rPr, 'b', ORDEM_R)
          if (parte.i) posto(rPr, 'i', ORDEM_R)
          if (rPr.children.length) r.append(rPr)
          const t = mk('t'); t.setAttribute('xml:space', 'preserve'); t.textContent = parte.t
          r.append(t); np.append(r)
        }
        nota.append(np); D.documentElement.append(nota)
        const r = doc.createElementNS(W, 'w:r'), rPr = doc.createElementNS(W, 'w:rPr'), alto = doc.createElementNS(W, 'w:vertAlign'), n = doc.createElementNS(W, 'w:footnoteReference')
        por(alto, 'val', 'superscript'); por(n, 'id', id)
        rPr.append(alto); r.append(rPr, n); p.append(r)
      } else andar(doc.createTextNode(` [Nota: ${texto}]`), m)
      return
    }
    const tam = el.style?.fontSize ? parseFloat(el.style.fontSize) * (el.style.fontSize.endsWith('px') ? 0.75 : 1) : 0
    const novo: Marca = {
      b: m.b || el.tagName === 'STRONG' || el.tagName === 'B', i: m.i || el.tagName === 'EM' || el.tagName === 'I', u: m.u || el.tagName === 'U',
      fonte: el.style?.fontFamily ? nomeFonte(el.style.fontFamily) : m.fonte, tam: tam || m.tam, cor: corHex(el.style?.color) || m.cor,
    }
    el.childNodes.forEach(f => andar(f, novo))
  }
  origem.childNodes.forEach(f => andar(f, { b: false, i: false, u: false, fonte: '', tam: 0, cor: '' }))
}

/** Aplica ao parágrafo do Word o que o autor definiu no Layout (só o que está definido). */
function layout(pPr: Element, el: Element) {
  const alinha = el.getAttribute('data-alinha')
  if (alinha) por(posto(pPr, 'jc', ORDEM_P), 'val', alinha === 'justify' ? 'both' : alinha)
  const recuo = dado(el, 'recuo')
  if (recuo !== null) { const ind = posto(pPr, 'ind', ORDEM_P); ind.removeAttributeNS(W, 'hanging'); por(ind, 'firstLine', Math.round(recuo * 567)) }
  const antes = dado(el, 'antes'), depois = dado(el, 'depois'), entre = dado(el, 'entre')
  if (antes !== null || depois !== null || entre !== null) {
    const sp = posto(pPr, 'spacing', ORDEM_P)
    if (antes !== null) por(sp, 'before', Math.round(antes * 20))
    if (depois !== null) por(sp, 'after', Math.round(depois * 20))
    if (entre !== null) { por(sp, 'line', Math.round(entre / ENTRE_WORD * 240)); por(sp, 'lineRule', 'auto') }
  }
}

/** Divide o corpo do documento nos seus elementos de primeiro nível, como texto, sem reescrever nada. */
function fatiar(xml: string) {
  const m = /<w:body(?:\s[^>]*)?>/.exec(xml)
  const fimCorpo = xml.lastIndexOf('</w:body>')
  if (!m || fimCorpo < 0) throw new Error('O DOCX original guardado não pôde ser lido.')
  const ini = m.index + m[0].length
  const dentro = xml.slice(ini, fimCorpo)
  const filhos: string[] = []
  const re = /<!--[\s\S]*?-->|<(\/)?[A-Za-z_][\w:.-]*(?:"[^"]*"|'[^']*'|[^>"'])*?(\/)?>/g
  let nivel = 0, comeco = 0
  for (let t; (t = re.exec(dentro));) {
    if (t[0].startsWith('<!--')) continue
    if (t[1]) { if (--nivel === 0) filhos.push(dentro.slice(comeco, re.lastIndex)) }
    else if (t[2]) { if (nivel === 0) filhos.push(t[0]) }
    else if (nivel++ === 0) comeco = t.index
  }
  return { abre: xml.slice(0, ini), filhos, fecha: xml.slice(fimCorpo), raiz: /<w:document[^>]*>/.exec(xml)?.[0] ?? `<w:document xmlns:w="${W}">` }
}

/** O DOCX do livro, a partir do original guardado. Devolve null quando o livro não veio de um DOCX. */
export async function docxSobreOriginal(livro: Livro): Promise<{ blob: Blob; intacto: boolean } | null> {
  const orig = await carregarDocx<Original>(livro.id)
  if (!orig) return null
  const tipo = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  if (assinaturaLivro(livro) === orig.assinatura) return { blob: new Blob([orig.bytes], { type: tipo }), intacto: true }
  // Ao abrir o livro, o Tab do começo dos parágrafos vira recuo. Isso não é edição do autor: refaz-se a mesma troca
  // sobre o arquivo original e, se o livro for igual ao resultado, ele continua intacto e sai byte a byte.
  const ativosTab: Record<number, string[]> = {}
  try {
    const puro = await importarDocx(new Blob([orig.bytes]), orig.nome), recuo = paginaDe(livro).recuo
    const trocar = (cs: typeof puro.capitulos, antiga: boolean) => cs.map(c => (c.html.includes('\t') ? { ...c, html: tabsEmRecuo(c.html, recuo, antiga) } : c))
    // a regra de agora e a de antes, que tirava um Tab a cada abertura do livro
    const jeitos = [trocar(puro.capitulos, false), trocar(puro.capitulos, true)]
    for (let i = 0; i < 3; i++) { const u = jeitos.at(-1)!, v = trocar(u, true); if (v.every((c, k) => c.html === u[k].html)) break; jeitos.push(v) }
    for (const caps of jeitos) if (assinaturaLivro({ capitulos: caps, pagina: puro.pagina as Pagina }) === assinaturaLivro(livro)) return { blob: new Blob([orig.bytes], { type: tipo }), intacto: true }
    // com edições de verdade: os parágrafos que só passaram por essa troca continuam valendo como não editados
    for (const caps of jeitos) for (const c of caps) for (const el of blocosDe(c.html)) { const o = origemDe(el); if (o != null && el.tagName !== 'HR') (ativosTab[o] ??= []).push(assinar(el.outerHTML)) }
  } catch { /* sem a comparação, vale a regra de sempre: o que mudou é reescrito */ }

  const zip = await JSZip.loadAsync(orig.bytes)
  const xmlDe = async (c: string) => { const f = zip.file(c); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null }
  notasDoArquivo = lerNotas(await xmlDe('word/endnotes.xml'), 'e', lerNotas(await xmlDe('word/footnotes.xml'), 'f'))
  // onde as notas novas ou alteradas vão morar: o footnotes.xml do arquivo, ou um novo, ligado ao documento
  const T_NOTAS = 'application/vnd.openxmlformats-officedocument.wordprocessingml.footnotes+xml', R_NOTAS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/footnotes'
  let fn = await xmlDe('word/footnotes.xml'), criarNotas = false
  const tipos = zip.file('[Content_Types].xml'), ligas = zip.file('word/_rels/document.xml.rels')
  if (!fn && tipos && ligas) {
    fn = new DOMParser().parseFromString(`<w:footnotes xmlns:w="${W}"><w:footnote w:type="separator" w:id="-1"><w:p><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:r><w:continuationSeparator/></w:r></w:p></w:footnote></w:footnotes>`, 'application/xml')
    criarNotas = true
  }
  rod = null
  if (fn && !fn.getElementsByTagName('parsererror').length) {
    const todas = [...fn.documentElement.children].filter(c => c.localName === 'footnote')
    const ids = todas.map(c => Number(c.getAttributeNS(W, 'id') ?? c.getAttribute('w:id'))).filter(Number.isFinite)
    const modelo = todas.find(c => !(c.getAttributeNS(W, 'type') ?? c.getAttribute('w:type')))
    const mp = modelo && [...modelo.children].find(c => c.localName === 'p')
    const mr = mp && [...mp.getElementsByTagNameNS(W, 'r')].find(r => [...r.children].some(c => c.localName === 't'))
    rod = { doc: fn, prox: Math.max(0, ...ids) + 1, mudou: false, pPr: (mp && filho(mp, 'pPr')) ?? null, rPr: (mr && filho(mr, 'rPr')) ?? null }
  }
  const arquivo = zip.file('word/document.xml')
  if (!arquivo) throw new Error('O DOCX original guardado não pôde ser lido.')
  const { abre, filhos, fecha, raiz } = fatiar(await arquivo.async('string'))
  const serie = new XMLSerializer()
  /** Abre um pedaço do documento como XML, com os mesmos prefixos do arquivo. */
  const abrir = (pedaco: string) => {
    const d = new DOMParser().parseFromString(raiz + pedaco + '</w:document>', 'application/xml')
    const el = d.documentElement.firstElementChild
    if (!el || d.getElementsByTagName('parsererror').length) throw new Error('Um parágrafo do DOCX original não pôde ser lido.')
    return el
  }
  const QUEBRA = '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'
  const ehP = (k: number) => /^<w:p[\s>]/.test(filhos[k] ?? '')

  /** Reescreve o parágrafo original k com o texto atual, mantendo o estilo e as propriedades dele. */
  const refazer = (k: number, origem: Element | string): string => {
    const p = abrir(filhos[k])
    const pPr = filho(p, 'pPr')
    const quebras = [...p.getElementsByTagNameNS(W, 'br')].filter(b => (b.getAttributeNS(W, 'type') ?? b.getAttribute('w:type')) === 'page')
    const primeiroTexto = p.getElementsByTagNameNS(W, 't')[0]
    const quebraNoInicio = quebras.some(b => !primeiroTexto || !!(b.compareDocumentPosition(primeiroTexto) & Node.DOCUMENT_POSITION_FOLLOWING))
    const quebraNoFim = quebras.length > 0 && !quebraNoInicio
    const base = (primeiroTexto?.parentElement && filho(primeiroTexto.parentElement, 'rPr')?.cloneNode(true) as Element | undefined) ?? null
    ;[...p.children].forEach(c => { if (c !== pPr) c.remove() })
    const quebra = () => { const r = p.ownerDocument.createElementNS(W, 'w:r'), b = p.ownerDocument.createElementNS(W, 'w:br'); por(b, 'type', 'page'); r.append(b); p.append(r) }
    if (quebraNoInicio) quebra()
    if (typeof origem === 'string') {
      const span = document.createElement('span')
      span.textContent = origem
      corridas(p, span, base, true)
    } else {
      layout(pPr ?? p.insertBefore(p.ownerDocument.createElementNS(W, 'w:pPr'), p.firstChild), origem)
      corridas(p, origem, base, /^H\d$/.test(origem.tagName))
    }
    if (quebraNoFim) quebra()
    return serie.serializeToString(p)
  }
  /** Parágrafo novo, escrito pelo autor aqui. */
  const novo = (origem: Element | string, opcoes: { estilo?: string; novaPagina?: boolean; centro?: boolean; italico?: boolean; espaco?: { antes?: number; depois?: number } } = {}): string => {
    const p = abrir('<w:p/>')
    const pPr = p.appendChild(p.ownerDocument.createElementNS(W, 'w:pPr'))
    if (opcoes.estilo) por(posto(pPr, 'pStyle', ORDEM_P), 'val', opcoes.estilo)
    if (opcoes.novaPagina) posto(pPr, 'pageBreakBefore', ORDEM_P)
    if (opcoes.espaco) { const sp = posto(pPr, 'spacing', ORDEM_P); if (opcoes.espaco.antes != null) por(sp, 'before', opcoes.espaco.antes); if (opcoes.espaco.depois != null) por(sp, 'after', opcoes.espaco.depois) }
    if (opcoes.centro) { por(posto(pPr, 'jc', ORDEM_P), 'val', 'center'); por(posto(pPr, 'ind', ORDEM_P), 'firstLine', 0) }
    if (typeof origem === 'string') { const s = document.createElement('span'); if (opcoes.italico) { const it = document.createElement('i'); it.textContent = origem; s.append(it) } else s.textContent = origem; corridas(p, s, null, true) }
    else { layout(pPr, origem); corridas(p, origem, null, /^H\d$/.test(origem.tagName)) }
    if (!pPr.children.length) pPr.remove()
    return serie.serializeToString(p)
  }

  // imagens inseridas aqui: entram no arquivo como figura do Word, com o arquivo da imagem, a ligação e o tipo declarados
  const tamanhos = await tamanhosImg(livro), figuras: { nome: string; dados: string; rid: string; ext: string }[] = []
  const figuraXml = (b64: string, ext: string, w: number, h: number, alt = ''): string | null => {
    if (!ligas || !tipos) return null
    let f = figuras.find(x => x.dados === b64)
    if (!f) { f = { nome: `entretramas${figuras.length + 1}.${ext}`, dados: b64, rid: `rIdFigEntretramas${figuras.length + 1}`, ext }; figuras.push(f) }
    const cx = Math.round(w * 9525), cy = Math.round(h * 9525), id = 90000 + saida.length
    return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:drawing><wp:inline xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:docPr id="${id}" name="Figura ${id}" descr="${alt}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${id}" name="${f.nome}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" r:embed="${f.rid}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`
  }
  /** Imagem posta no texto aqui. */
  const figura = (el: Element): string | null => {
    const src = el.getAttribute('src') ?? '', m = src.match(/^data:image\/(png|jpe?g|gif);base64,(.+)$/i), t = tamanhos.get(src)
    return m && t ? figuraXml(m[2], m[1].toLowerCase().replace('jpeg', 'jpg'), t.w, t.h, (el.getAttribute('alt') ?? '').replace(/[<>&"]/g, '')) : null
  }
  const emblema = await emblemaDocx(paginaDe(livro))
  /** A linha abaixo do título e o emblema, como aparecem na abertura do capítulo. O emblema vai marcado: ao reabrir o arquivo aqui, ele volta para a abertura em vez de virar uma figura do texto. */
  const cabeca = (c: { sub?: string }) => {
    if (c.sub?.trim()) saida.push(novo(c.sub.trim(), { centro: true, italico: true, espaco: { depois: 120 } }))
    if (emblema) { const x = figuraXml(emblema.b64, emblema.ext, emblema.w, emblema.h, MARCA_EMBLEMA); if (x) saida.push(x) }
  }

  /** o estilo de parágrafo pede página nova? Segue o "baseado em" até quem disser. */
  const estilosXml = await xmlDe('word/styles.xml'), porId = new Map([...(estilosXml?.getElementsByTagNameNS(W, 'style') ?? [])].map(e => [e.getAttributeNS(W, 'styleId') ?? e.getAttribute('w:styleId') ?? '', e]))
  const valorDe = (e: Element) => e.getAttributeNS(W, 'val') ?? e.getAttribute('w:val')
  const abrePagina = (pPr: Element | null): boolean => {
    for (let p = pPr, voltas = 0; voltas < 12; voltas++) {
      const q = p && filho(p, 'pageBreakBefore')
      if (q) return !['0', 'false', 'off'].includes(valorDe(q) ?? '1')
      const id = voltas ? p?.parentElement && filho(p.parentElement, 'basedOn') : p && filho(p, 'pStyle'), e = id && porId.get(valorDe(id) ?? '')
      if (!e) return false
      p = filho(e, 'pPr') ?? e.appendChild(e.ownerDocument.createElementNS(W, 'w:pPr'))
    }
    return false
  }
  /** O título com a ilustração acima: a quebra de página que era dele passa para a figura, e os dois ficam presos um ao outro. */
  const comIlus = async (c: Capitulo, titulo: string): Promise<string> => {
    const pg = paginaDe(livro), i = ilusDe(pg, c), cx = caixaIlus(pg, c)
    if (!i || !cx) return titulo
    const daBib = arteDaBiblioteca(i.arte), im = await prontaPara(daBib ? 'data:image/svg+xml,' + encodeURIComponent(svgDaArte(daBib, '#000000', 1200)) : arteDoAutor(i.arte)!.src, ['png', 'jpg', 'gif'])
    let b64 = ''
    if (im) for (let k = 0; k < im.bytes.length; k += 32768) b64 += String.fromCharCode(...im.bytes.subarray(k, k + 32768))
    const x = im && figuraXml(btoa(b64), im.ext, cx.w, cx.h, marcaIlus(i))
    if (!x) return titulo
    const p = abrir(titulo), pPr = filho(p, 'pPr') ?? p.insertBefore(p.ownerDocument.createElementNS(W, 'w:pPr'), p.firstChild)
    let nova = abrePagina(pPr)
    if (nova) por(posto(pPr, 'pageBreakBefore', ORDEM_P), 'val', '0')
    const texto = p.getElementsByTagNameNS(W, 't')[0]
    for (const br of [...p.getElementsByTagNameNS(W, 'br')]) if (valorAttr(br, 'type') === 'page' && (!texto || br.compareDocumentPosition(texto) & Node.DOCUMENT_POSITION_FOLLOWING)) { br.remove(); nova = true }
    const ppr = `<w:keepNext/>${nova ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="${Math.round(cx.espaco * 15)}" w:line="240" w:lineRule="auto"/><w:ind w:left="0" w:right="0" w:firstLine="0"/><w:jc w:val="${{ esq: 'left', centro: 'center', dir: 'right' }[cx.alinha]}"/>`
    return x.replace('<w:pPr><w:jc w:val="center"/></w:pPr>', `<w:pPr>${ppr}</w:pPr>`) + serie.serializeToString(p)
  }
  const valorAttr = (e: Element, a: string) => e.getAttributeNS(W, a) ?? e.getAttribute('w:' + a)

  const presentes = new Set<number>()
  const caps = livro.capitulos.map(c => ({ c, els: blocosDe(c.html) }))
  for (const { c, els } of caps) { if (c.o != null) presentes.add(c.o); for (const el of els) if (el.tagName !== 'HR') { const o = origemDe(el); if (o != null) presentes.add(o) } }

  const saida: string[] = []
  const usados = new Set<number>()
  let prox = 0
  /** o que o importador não transformou em texto (linhas vazias de espaçamento, quebras, seções) segue no lugar */
  const cabecas = new Set(orig.cabecas ?? [])
  const passivo = (k: number) => !(k in orig.ativos) && !(k in orig.titulos) && !cabecas.has(k)
  const livre = (k: number | null | undefined): k is number => k != null && k >= prox && k < filhos.length && !usados.has(k)
  const ate = (k: number) => { for (let j = prox; j < k; j++) if (passivo(j)) saida.push(filhos[j]); prox = k + 1; usados.add(k) }

  for (const { c, els } of caps) {
    if (c.o != null && ehP(c.o)) {
      const igual = orig.titulos[c.o] === c.titulo
      if (livre(c.o)) { ate(c.o); saida.push(await comIlus(c, igual ? filhos[c.o] : refazer(c.o, c.titulo))) }
      else saida.push(await comIlus(c, refazer(c.o, c.titulo)))
      if (!c.avulsa) cabeca(c)
    } else if (!els.some(el => origemDe(el) != null)) {
      // capítulo ou página criados aqui (os que vieram do arquivo já trazem as suas quebras e títulos)
      if (!c.avulsa) { saida.push(await comIlus(c, novo(c.titulo, { estilo: orig.estilosTitulo[1], novaPagina: true }))); cabeca(c) }
      else if (saida.length) saida.push(QUEBRA)
    }

    const bloco = (el: Element) => {
      const o = origemDe(el)
      if (el.tagName === 'HR') {
        if (!el.hasAttribute('data-quebra')) saida.push(novo('* * *', { centro: true }))
        // a quebra que veio do arquivo continua lá (no parágrafo dela); só as criadas aqui, ou as de um parágrafo apagado, são escritas
        else if (o == null || (!passivo(o) && !presentes.has(o))) saida.push(QUEBRA)
        return
      }
      if (/^(UL|OL|BLOCKQUOTE)$/.test(el.tagName)) { [...el.children].forEach(f => (f.tagName === 'LI' ? [...f.children].forEach(bloco) : bloco(f))); return }
      if (el.tagName === 'IMG' || el.hasAttribute('data-tabela')) {
        if (livre(o)) { ate(o); saida.push(filhos[o]) }
        // imagem ou tabela do arquivo que o autor mudou de lugar ou repetiu: volta como era, na posição nova
        else if (o != null && filhos[o] && !passivo(o)) { usados.add(o); saida.push(filhos[o]) }
        // imagem inserida aqui
        else if (el.tagName === 'IMG') { const f = figura(el); if (f) saida.push(f) }
        return
      }
      // A imagem passou a viver dentro de um parágrafo, porque o nó virou em linha. Sem este desvio ela não
      // chegaria ao Word por este caminho tampouco, e no lugar dela sairia o parágrafo vazio que a embrulha.
      // O marcador de origem continua na própria imagem, e não no embrulho, então tratá-la à parte preserva
      // o que o arquivo original já tinha.
      const figuras = [...el.children].filter(f => f.tagName === 'IMG')
      if (figuras.length && !(el.textContent ?? '').trim()) { figuras.forEach(bloco); return }
      const assin = assinar(el.outerHTML), igual = o != null && (orig.ativos[o] === assin || ativosTab[o]?.includes(assin))
      const refeito = () => (o != null && ehP(o) ? refazer(o, el) : novo(el, { estilo: el.tagName === 'H2' ? orig.estilosTitulo[2] : el.tagName === 'H3' ? orig.estilosTitulo[3] : undefined }))
      if (livre(o)) { ate(o); saida.push(igual ? filhos[o] : refeito()) }
      else saida.push(refeito())
      // a que estava no meio da frase sai logo depois dela: o DOCX não a põe na linha, mas não a perde
      figuras.forEach(bloco)
    }
    els.forEach(bloco)
  }
  for (let j = prox; j < filhos.length; j++) if (passivo(j)) saida.push(filhos[j])

  // tamanho e margens da página, quando o autor os mudou aqui
  const pg = paginaDe(livro), tw = (mm: number) => Math.round(mm / 25.4 * 1440)
  const mudou = (['largura', 'altura', 'sup', 'inf', 'esq', 'dir'] as const).some(k => orig.pagina[k] !== undefined && orig.pagina[k] !== pg[k])
  const ultimo = saida.length - 1
  if (mudou && ultimo >= 0 && /^<w:sectPr/.test(saida[ultimo])) {
    const troca = (tag: string, valores: Record<string, number>) => {
      saida[ultimo] = saida[ultimo].replace(new RegExp(`<w:${tag}\\b[^>]*>`), t => Object.entries(valores).reduce((s, [a, v]) => (new RegExp(`w:${a}="[^"]*"`).test(s) ? s.replace(new RegExp(`w:${a}="[^"]*"`), `w:${a}="${v}"`) : s.replace(/\/?>$/, f => ` w:${a}="${v}"${f}`)), t))
    }
    troca('pgSz', { w: tw(pg.largura), h: tw(pg.altura) })
    troca('pgMar', { top: tw(pg.sup), bottom: tw(pg.inf), left: tw(pg.esq), right: tw(pg.dir) })
  }

  if (rod?.mudou) {
    zip.file('word/footnotes.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n' + serie.serializeToString(rod.doc.documentElement))
    if (criarNotas) {
      zip.file('[Content_Types].xml', (await tipos!.async('string')).replace('</Types>', `<Override PartName="/word/footnotes.xml" ContentType="${T_NOTAS}"/></Types>`))
      zip.file('word/_rels/document.xml.rels', (await ligas!.async('string')).replace('</Relationships>', `<Relationship Id="rIdNotasEntretramas" Type="${R_NOTAS}" Target="footnotes.xml"/></Relationships>`))
    }
  }
  rod = null
  if (figuras.length) {
    for (const f of figuras) zip.file('word/media/' + f.nome, f.dados, { base64: true })
    const IMG = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/image'
    zip.file('word/_rels/document.xml.rels', (await zip.file('word/_rels/document.xml.rels')!.async('string')).replace('</Relationships>', figuras.map(f => `<Relationship Id="${f.rid}" Type="${IMG}" Target="media/${f.nome}"/>`).join('') + '</Relationships>'))
    let ct = await zip.file('[Content_Types].xml')!.async('string')
    for (const ext of new Set(figuras.map(f => f.ext))) if (!new RegExp(`Extension="${ext}"`, 'i').test(ct)) ct = ct.replace(/(<Types[^>]*>)/, `$1<Default Extension="${ext}" ContentType="image/${ext === 'jpg' ? 'jpeg' : ext}"/>`)
    zip.file('[Content_Types].xml', ct)
  }
  zip.file('word/document.xml', abre + saida.join('') + fecha)
  return { blob: await zip.generateAsync({ type: 'blob', mimeType: tipo, compression: 'DEFLATE' }), intacto: false }
}

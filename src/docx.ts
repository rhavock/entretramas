// Leitor de DOCX próprio: lê o XML do Word para preservar a diagramação do autor
// (capítulos, alinhamento, recuos, linhas em branco, quebras de página, negrito, itálico e sublinhado).
import JSZip from 'jszip'
import type { Capitulo } from './types'
import { uid } from './store'

const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
const um = (el: Element | null | undefined, nome: string) => (el ? [...el.children].find(c => c.localName === nome) ?? null : null)
const attr = (el: Element | null | undefined, a = 'val') => el?.getAttributeNS(W, a) ?? el?.getAttribute('w:' + a) ?? null
const num = (el: Element | null | undefined, a = 'val') => { const v = Number(attr(el, a)); return Number.isFinite(v) ? v : 0 }
/** Propriedade liga/desliga do Word: presente sem valor = ligada; "0"/"false"/"none" = desligada. */
const ligado = (el: Element | null): boolean | undefined => (el ? !['0', 'false', 'none'].includes(attr(el) ?? '1') : undefined)
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

interface Formato { b?: boolean; i?: boolean; u?: boolean; sz?: number }
interface Estilo extends Formato { nivel?: number; titulo?: boolean; jc?: string; esq?: number; dir?: number; primeira?: number }

function formatoDe(rPr: Element | null): Formato {
  const f: Formato = {}
  const b = ligado(um(rPr, 'b')), i = ligado(um(rPr, 'i')), u = ligado(um(rPr, 'u'))
  if (b !== undefined) f.b = b
  if (i !== undefined) f.i = i
  if (u !== undefined) f.u = u
  if (um(rPr, 'sz')) f.sz = num(um(rPr, 'sz'))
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
  const nivel = um(pPr, 'outlineLvl')
  if (nivel && num(nivel) < 9) e.nivel = num(nivel) + 1
  return e
}

function lerEstilos(xml: Document | null) {
  const bruto = new Map<string, { base: string | null; e: Estilo }>()
  let padrao: Formato = {}
  if (xml) {
    padrao = formatoDe(um(um(um(xml.documentElement, 'docDefaults'), 'rPrDefault'), 'rPr'))
    for (const s of xml.getElementsByTagNameNS(W, 'style')) {
      const id = attr(s, 'styleId')
      if (!id || attr(s, 'type') !== 'paragraph') continue
      const nome = (attr(um(s, 'name')) ?? '').toLowerCase()
      const e: Estilo = { ...paragrafoDe(um(s, 'pPr')), ...formatoDe(um(s, 'rPr')) }
      const m = nome.match(/^(?:heading|t[ií]tulo|cabe[cç]alho)\s*(\d)$/)
      if (m) e.nivel = Number(m[1])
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
  return { estilo: (id: string | null) => (id ? resolver(id) : {}), padrao }
}

interface Bloco {
  html: string
  texto: string
  nivel?: number
  titulo?: boolean
  jc?: string
  esq: number
  dir: number
  primeira?: number
  tabInicial: boolean
  sz: number
  quebraAntes: boolean
  quebraDepois: boolean
}

function lerParagrafo(p: Element, est: ReturnType<typeof lerEstilos>, cont: { imagens: number }): Bloco {
  const pPr = um(p, 'pPr')
  const base = est.estilo(attr(um(pPr, 'pStyle')))
  const proprio = paragrafoDe(pPr)
  const e: Estilo = { ...base, ...proprio }
  const trechos: { t: string; b: boolean; i: boolean; u: boolean; br?: boolean }[] = []
  let quebraAntes = !!ligado(um(pPr, 'pageBreakBefore')), quebraDepois = false, tabInicial = false
  let temTexto = false
  const tamanhos = new Map<number, number>()

  const run = (r: Element) => {
    const f = { ...est.padrao, b: base.b, i: base.i, u: base.u, ...(base.sz ? { sz: base.sz } : {}), ...formatoDe(um(r, 'rPr')) }
    const marca = { b: !!f.b && !e.nivel, i: !!f.i, u: !!f.u }
    for (const c of r.children) {
      switch (c.localName) {
        case 't': {
          const t = c.textContent ?? ''
          if (!t) break
          trechos.push({ t, ...marca })
          if (t.trim()) { temTexto = true; tamanhos.set(f.sz ?? 0, (tamanhos.get(f.sz ?? 0) ?? 0) + t.length) }
          break
        }
        case 'tab': if (temTexto) trechos.push({ t: ' ', ...marca }); else tabInicial = true; break
        case 'noBreakHyphen': trechos.push({ t: '‑', ...marca }); break
        case 'br': case 'cr':
          if (attr(c, 'type') === 'page') { if (temTexto) quebraDepois = true; else quebraAntes = true }
          else if (temTexto) trechos.push({ t: '', br: true, ...marca })
          break
        case 'drawing': case 'pict': case 'object': cont.imagens++; break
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

  // tira espaços das pontas e quebras de linha finais; junta trechos vizinhos de mesma formatação
  while (trechos.length && (trechos.at(-1)!.br || !trechos.at(-1)!.t.trim())) trechos.pop()
  if (trechos.length) { trechos[0].t = trechos[0].t.replace(/^[ \t]+/, ''); const u = trechos.at(-1)!; u.t = u.t.replace(/[ \t]+$/, '') }
  let html = ''
  const abre = (t: { b: boolean; i: boolean; u: boolean }) => (t.b ? '<strong>' : '') + (t.i ? '<em>' : '') + (t.u ? '<u>' : '')
  const fecha = (t: { b: boolean; i: boolean; u: boolean }) => (t.u ? '</u>' : '') + (t.i ? '</em>' : '') + (t.b ? '</strong>' : '')
  for (let k = 0; k < trechos.length;) {
    const a = trechos[k]
    let dentro = ''
    for (; k < trechos.length && trechos[k].b === a.b && trechos[k].i === a.i && trechos[k].u === a.u; k++) dentro += trechos[k].br ? '<br>' : esc(trechos[k].t)
    html += abre(a) + dentro + fecha(a)
  }
  const sz = [...tamanhos.entries()].sort((x, y) => y[1] - x[1])[0]?.[0] ?? 0
  return {
    html, texto: trechos.map(t => (t.br ? ' ' : t.t)).join('').trim(), nivel: e.nivel, titulo: e.titulo, jc: e.jc,
    esq: e.esq ?? 0, dir: e.dir ?? 0, primeira: e.primeira, tabInicial, sz, quebraAntes, quebraDepois,
  }
}

type Item = { tipo: 'p' | 'h2' | 'h3'; html: string; attrs: string } | { tipo: 'hr' } | { tipo: 'vazio' }

/** Tira o que só servia para posicionar texto na página do Word: pilhas de linhas em branco, quebras nas pontas. */
function limpar(itens: Item[]): Item[] {
  const out: Item[] = []
  for (const it of itens) {
    const ant = out.at(-1)
    if (it.tipo === 'vazio' && (!ant || ant.tipo !== 'p')) continue
    if (it.tipo === 'hr') { while (out.at(-1)?.tipo === 'vazio') out.pop(); if (!out.length || out.at(-1)!.tipo === 'hr') continue }
    if ((it.tipo === 'h2' || it.tipo === 'h3') && ant?.tipo === 'vazio') out.pop()
    out.push(it)
  }
  while (out.length && out.at(-1)!.tipo !== 'p' && !out.at(-1)!.tipo.startsWith('h')) out.pop()
  while (out.at(-1)?.tipo === 'hr') out.pop()
  return out
}

const paraHtml = (itens: Item[]) => itens.map(it => (it.tipo === 'hr' ? '<hr>' : it.tipo === 'vazio' ? '<p></p>' : `<${it.tipo}${it.attrs}>${it.html}</${it.tipo}>`)).join('')

export async function importarDocx(arquivo: Blob): Promise<{ capitulos: Capitulo[]; imagens: number }> {
  let zip: JSZip
  try { zip = await JSZip.loadAsync(await arquivo.arrayBuffer()) } catch { throw new Error('Este arquivo não é um DOCX válido.') }
  const ler = async (caminho: string) => { const f = zip.file(caminho); return f ? new DOMParser().parseFromString(await f.async('string'), 'application/xml') : null }
  const doc = await ler('word/document.xml')
  const corpo = doc && um(doc.documentElement, 'body')
  if (!corpo) throw new Error('Este arquivo não é um DOCX válido.')
  const est = lerEstilos(await ler('word/styles.xml'))

  // largura útil da página do Word, para converter recuos em proporção
  const secao = [...doc.getElementsByTagNameNS(W, 'sectPr')].at(-1)
  const larg = Math.max(2000, (num(um(secao, 'pgSz'), 'w') || 12240) - (num(um(secao, 'pgMar'), 'left') || 1440) - (num(um(secao, 'pgMar'), 'right') || 1440))

  const cont = { imagens: 0 }
  const blocos: Bloco[] = []
  const descer = (el: Element) => {
    for (const c of el.children) {
      if (c.localName === 'p') blocos.push(lerParagrafo(c, est, cont))
      else if (['tbl', 'tr', 'tc', 'sdt', 'sdtContent'].includes(c.localName)) descer(c)
    }
  }
  descer(corpo)

  const comTexto = blocos.filter(b => b.texto && !b.nivel && !b.titulo)
  if (!comTexto.length && !blocos.some(b => b.texto)) throw new Error('O arquivo não contém texto para importar.')
  // tamanho de letra do corpo do texto: o que cobre mais caracteres
  const porTam = new Map<number, number>()
  for (const b of comTexto) porTam.set(b.sz, (porTam.get(b.sz) ?? 0) + b.texto.length)
  const corpoSz = [...porTam.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 0
  // o autor recua a primeira linha (recuo ou tab)? então quem não tem recuo é de propósito
  const recuados = comTexto.filter(b => (b.primeira ?? 0) > 0 || b.tabInicial).length
  const usaRecuo = recuados > comTexto.length / 2

  const item = (b: Bloco): Item => {
    const grande = corpoSz > 0 && b.sz >= corpoSz * 1.4 && b.texto.length < 140
    const tipo = b.nivel ? (b.nivel <= 2 ? 'h2' : 'h3') : b.titulo || grande ? 'h2' : 'p'
    const alinha = b.jc === 'center' ? 'center' : b.jc === 'right' || b.jc === 'end' ? 'right' : ''
    const pct = (v: number) => Math.min(40, Math.round((v / larg) * 100))
    const esq = alinha ? 0 : pct(b.esq), dir = alinha ? 0 : pct(b.dir)
    let attrs = ''
    if (alinha) attrs += ` data-alinha="${alinha}"`
    if (esq >= 3) attrs += ` data-esq="${esq}"`
    if (dir >= 3) attrs += ` data-dir="${dir}"`
    if (tipo === 'p' && !alinha && usaRecuo && !((b.primeira ?? 0) > 0 || b.tabInicial)) attrs += ' data-recuo="0"'
    return { tipo, html: tipo === 'p' ? b.html : b.html.replace(/<\/?strong>/g, ''), attrs }
  }

  // capítulos: cada Título 1 com texto abre um; sem Título 1, cada quebra de página abre um
  const temH1 = blocos.some(b => b.nivel === 1 && b.texto)
  const caps: { titulo: string; itens: Item[]; abertura?: boolean }[] = []
  let atual: (typeof caps)[number] | null = null
  const abrir = (titulo: string, abertura = false) => { atual = { titulo, itens: [], abertura }; caps.push(atual) }
  for (const b of blocos) {
    if (temH1 && b.nivel === 1) { if (b.texto) abrir(b.texto); continue }
    if (!temH1 && b.quebraAntes && atual && (atual as { itens: Item[] }).itens.some(i => i.tipo === 'p' || i.tipo === 'h2')) atual = null
    if (!atual) {
      if (!b.texto) continue
      if (temH1) abrir('Abertura', true)
      else if (b.texto.length < 80 && (b.nivel || b.titulo || b.jc === 'center' || /^<strong>.*<\/strong>$/.test(b.html))) { abrir(b.texto); continue }
      else abrir(`Capítulo ${caps.length + 1}`)
    }
    const c = atual as unknown as { itens: Item[] }
    if (b.quebraAntes) c.itens.push({ tipo: 'hr' })
    c.itens.push(b.texto ? item(b) : { tipo: 'vazio' })
    if (b.quebraDepois) { if (temH1) c.itens.push({ tipo: 'hr' }); else atual = null }
  }

  const capitulos = caps
    .map(c => ({ ...c, itens: limpar(c.itens) }))
    // folha de rosto com só título e autor não vira capítulo: o livro já tem esses campos
    .filter(c => !(c.abertura && c.itens.filter(i => i.tipo !== 'vazio' && i.tipo !== 'hr').length <= 2 && c.itens.some(i => i.tipo === 'h2')) || caps.length === 1)
    .filter(c => !c.abertura || c.itens.length)
    .map(c => ({ id: uid(), titulo: c.titulo, html: paraHtml(c.itens) || '<p></p>' }))
  if (!capitulos.length) throw new Error('O arquivo não contém texto para importar.')
  return { capitulos, imagens: cont.imagens }
}

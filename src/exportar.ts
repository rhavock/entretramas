import { Document, HeadingLevel, Packer, PageBreak, Paragraph, TextRun, AlignmentType } from 'docx'
import JSZip from 'jszip'
import { PDFDocument, StandardFonts, rgb, type PDFFont } from 'pdf-lib'
import type { Livro } from './types'
import { apagarImagem, carregarImagem, salvarImagem, uid } from './store'

interface Trecho { t: string; b: boolean; i: boolean }
interface Bloco { tipo: 'p' | 'h' | 'hr' | 'pg' | 'vazio'; trechos: Trecho[]; alinha?: 'center' | 'right'; semRecuo?: boolean; esq?: number }

function blocos(html: string): Bloco[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: Bloco[] = []
  const coletar = (n: Node, b: boolean, i: boolean, acc: Trecho[]) => {
    if (n.nodeType === 3) { if (n.textContent) acc.push({ t: n.textContent, b, i }); return }
    const tag = (n as Element).tagName
    if (tag === 'BR') { if (acc.length) acc.push({ t: ' ', b, i }); return }
    n.childNodes.forEach(f => coletar(f, b || tag === 'STRONG' || tag === 'B', i || tag === 'EM' || tag === 'I', acc))
  }
  const visitar = (el: Element) => {
    if (/^(UL|OL|BLOCKQUOTE|DIV)$/.test(el.tagName)) { [...el.children].forEach(visitar); return }
    const trechos: Trecho[] = []
    coletar(el, false, false, trechos)
    if (el.tagName === 'HR') { out.push({ tipo: el.hasAttribute('data-quebra') ? 'pg' : 'hr', trechos: [] }); return }
    const a = el.getAttribute('data-alinha')
    if (trechos.some(t => t.t.trim())) out.push({ tipo: /^H\d$/.test(el.tagName) ? 'h' : 'p', trechos, alinha: a === 'center' || a === 'right' ? a : undefined, semRecuo: el.getAttribute('data-recuo') === '0', esq: Number(el.getAttribute('data-esq')) || 0 })
    else if (el.tagName === 'P' && out.length) out.push({ tipo: 'vazio', trechos: [] })
  }
  ;[...doc.body.children].forEach(visitar)
  return out
}

// ---------- DOCX ----------

export async function gerarDocx(livro: Livro): Promise<Blob> {
  // se o livro já abre com uma página avulsa (a capa do autor), não gera outra folha de rosto
  const filhos: Paragraph[] = livro.capitulos[0]?.avulsa ? [] : [
    new Paragraph({ text: livro.titulo, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: livro.autor, alignment: AlignmentType.CENTER }),
  ]
  for (const cap of livro.capitulos) {
    if (!cap.avulsa) filhos.push(new Paragraph({ text: cap.titulo, heading: HeadingLevel.HEADING_1, pageBreakBefore: true }))
    else if (filhos.length) filhos.push(new Paragraph({ children: [new PageBreak()] }))
    for (const b of blocos(cap.html))
      filhos.push(b.tipo === 'pg' ? new Paragraph({ children: [new PageBreak()] }) : b.tipo === 'hr'
        ? new Paragraph({ text: '* * *', alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 } })
        : new Paragraph({
          heading: b.tipo === 'h' ? HeadingLevel.HEADING_2 : undefined,
          alignment: b.alinha === 'center' ? AlignmentType.CENTER : b.alinha === 'right' ? AlignmentType.RIGHT : undefined,
          // recuo de primeira linha de livro (1,25 cm); 9000 = largura útil aproximada, para a margem proporcional
          indent: b.tipo === 'p' && !b.alinha ? { firstLine: b.semRecuo ? 0 : 709, left: b.esq ? Math.round(b.esq * 90) : undefined } : undefined,
          children: b.trechos.map(t => new TextRun({ text: t.t, bold: t.b, italics: t.i })),
        }))
  }
  return Packer.toBlob(new Document({ creator: livro.autor || 'EntreTramas', title: livro.titulo, sections: [{ children: filhos }] }))
}

// ---------- PDF de miolo ----------

export const FORMATOS: Record<string, { nome: string; w: number; h: number }> = {
  '14x21': { nome: '14 × 21 cm', w: 140, h: 210 },
  '16x23': { nome: '16 × 23 cm', w: 160, h: 230 },
  a5: { nome: 'A5 (14,8 × 21 cm)', w: 148, h: 210 },
  '6x9': { nome: '6 × 9 pol (KDP)', w: 152.4, h: 228.6 },
}
const MM = 72 / 25.4
export const SANGRIA_MM = 5

export async function gerarPdf(livro: Livro, formato: string, sangria: boolean): Promise<{ bytes: Uint8Array; paginas: number }> {
  const f = FORMATOS[formato]
  const off = sangria ? SANGRIA_MM * MM : 0
  const w = f.w * MM, h = f.h * MM, W = w + off * 2, H = h + off * 2
  const interna = 20 * MM, externa = 15 * MM, topo = 20 * MM, base = 22 * MM
  const larg = w - interna - externa
  const pdf = await PDFDocument.create()
  pdf.setTitle(livro.titulo)
  if (livro.autor) pdf.setAuthor(livro.autor)
  const fontes: Record<string, PDFFont> = {
    n: await pdf.embedFont(StandardFonts.TimesRoman), b: await pdf.embedFont(StandardFonts.TimesRomanBold),
    i: await pdf.embedFont(StandardFonts.TimesRomanItalic), bi: await pdf.embedFont(StandardFonts.TimesRomanBoldItalic),
  }
  const conjunto = new Set(fontes.n.getCharacterSet())
  const limpo = (s: string) => [...s.replace(/\s+/g, ' ')].map(c => (conjunto.has(c.codePointAt(0)!) ? c : '?')).join('')
  const tam = 11, entre = 15.2, recuo = 5 * MM
  const preto = rgb(0, 0, 0)

  let pagina = pdf.addPage([W, H])
  let n = 1
  let y = 0
  const xEsq = () => off + (n % 2 ? interna : externa)
  const yTopo = () => H - off - topo
  const nova = () => { pagina = pdf.addPage([W, H]); n++; y = yTopo() }
  const centro = (t: string, fonte: PDFFont, size: number, yy: number) => {
    const s = limpo(t)
    pagina.drawText(s, { x: xEsq() + (larg - fonte.widthOfTextAtSize(s, size)) / 2, y: yy, size, font: fonte, color: preto })
  }

  // folha de rosto
  const comRosto = !livro.capitulos[0]?.avulsa
  if (comRosto) centro(livro.titulo, fontes.b, 24, H - off - h * 0.35)
  if (comRosto && livro.autor) centro(livro.autor, fontes.n, 14, H - off - h * 0.35 - 34)

  const semNumero = new Set<number>([1])
  for (const cap of livro.capitulos) {
    if (comRosto || cap !== livro.capitulos[0]) nova()
    if (!cap.avulsa) centro(cap.titulo, fontes.b, 17, H - off - h * 0.25)
    y = H - off - h * 0.25 - (cap.avulsa ? 0 : 48)
    if (cap.avulsa) semNumero.add(n)
    for (const b of blocos(cap.html)) {
      if (b.tipo === 'vazio') { y -= entre; continue }
      if (b.tipo === 'pg') { nova(); continue }
      if (b.tipo === 'hr') { y -= entre; if (y < off + base) nova(); centro('* * *', fontes.n, tam, y); y -= entre * 2; continue }
      const titulo = b.tipo === 'h'
      const solto = titulo || !!b.alinha
      const rec = solto || b.semRecuo ? 0 : recuo
      const margem = solto ? 0 : larg * (b.esq ?? 0) / 100
      const pal = b.trechos.flatMap(t => limpo(t.t).split(' ').filter(Boolean).map(p => {
        const fonte = fontes[titulo ? 'b' : (t.b ? 'b' : '') + (t.i ? 'i' : '') || 'n']
        return { p, fonte, l: fonte.widthOfTextAtSize(p, tam) }
      }))
      if (titulo) y -= entre * 0.6
      const esp = fontes.n.widthOfTextAtSize(' ', tam)
      let i = 0, primeira = true
      while (i < pal.length) {
        const disp = larg - margem - (primeira ? rec : 0)
        let j = i, soma = 0
        while (j < pal.length && soma + pal[j].l + (j > i ? esp : 0) <= disp) { soma += pal[j].l + (j > i ? esp : 0); j++ }
        if (j === i) j = i + 1
        if (y < off + base) nova()
        const linha = pal.slice(i, j)
        const ultima = j >= pal.length
        const vao = !ultima && !solto && linha.length > 1 ? (disp - linha.reduce((s, p) => s + p.l, 0)) / (linha.length - 1) : esp
        const sobra = disp - linha.reduce((s, p) => s + p.l, 0) - esp * (linha.length - 1)
        let x = xEsq() + margem + (primeira ? rec : 0) + (solto ? (b.alinha === 'right' ? sobra : titulo || b.alinha === 'center' ? sobra / 2 : 0) : 0)
        for (const p of linha) { pagina.drawText(p.p, { x, y, size: tam, font: p.fonte, color: preto }); x += p.l + vao }
        y -= entre
        i = j
        primeira = false
      }
      if (titulo) y -= entre * 0.3
    }
  }

  pdf.getPages().forEach((p, idx) => {
    n = idx + 1
    if (!semNumero.has(n)) {
      const s = String(n)
      p.drawText(s, { x: xEsq() + (larg - fontes.n.widthOfTextAtSize(s, 9)) / 2, y: off + 10 * MM, size: 9, font: fontes.n, color: preto })
    }
    if (sangria) {
      const c = 3.5 * MM
      const marca = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: preto })
      for (const xx of [off, W - off]) { marca(xx, 0, xx, c); marca(xx, H, xx, H - c) }
      for (const yy of [off, H - off]) { marca(0, yy, c, yy); marca(W, yy, W - c, yy) }
    }
  })
  return { bytes: await pdf.save(), paginas: pdf.getPageCount() }
}

// ---------- EPUB ----------

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function gerarEpub(livro: Livro): Promise<Blob> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  const ser = new XMLSerializer()
  const pagina = (titulo: string, corpo: string) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR"><head><meta charset="utf-8"/><title>${xml(titulo)}</title><link rel="stylesheet" type="text/css" href="estilo.css"/></head><body>${corpo}</body></html>`
  livro.capitulos.forEach((c, i) => {
    const d = new DOMParser().parseFromString(c.html, 'text/html')
    const corpo = [...d.body.childNodes].map(nd => ser.serializeToString(nd)).join('')
    zip.file(`OEBPS/cap${i + 1}.xhtml`, pagina(c.titulo, (c.avulsa ? '' : `<h1>${xml(c.titulo)}</h1>`) + corpo))
  })
  zip.file('OEBPS/estilo.css', 'body{font-family:serif;line-height:1.5}h1{text-align:center;margin:3em 0 2em}h2,h3{text-align:center;margin:1.6em 0 .6em}p{margin:0;text-indent:1.5em;text-align:justify}p:empty{height:1.5em}p[data-recuo="0"],p[data-alinha]{text-indent:0}hr{border:0;margin:1.5em 0;text-align:center}hr:after{content:"* * *"}hr[data-quebra]{page-break-after:always;margin:0}hr[data-quebra]:after{content:""}')
  zip.file('OEBPS/nav.xhtml', pagina('Sumário', `<nav epub:type="toc"><h1>Sumário</h1><ol>${livro.capitulos.map((c, i) => `<li><a href="cap${i + 1}.xhtml">${xml(c.titulo)}</a></li>`).join('')}</ol></nav>`))
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:entretramas:${livro.id}</dc:identifier><dc:title>${xml(livro.titulo)}</dc:title><dc:creator>${xml(livro.autor || 'Autor')}</dc:creator><dc:language>pt-BR</dc:language><meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="css" href="estilo.css" media-type="text/css"/>${livro.capitulos.map((_, i) => `<item id="c${i + 1}" href="cap${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest>
<spine>${livro.capitulos.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine>
</package>`)
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' })
}

// ---------- Backup local ----------

export async function gerarBackup(livro: Livro): Promise<Blob> {
  const imagens: Record<string, string> = {}
  for (const i of livro.imagens) { const d = await carregarImagem(i.id); if (d) imagens[i.id] = d }
  return new Blob([JSON.stringify({ formato: 'entretramas.autor', versao: 1, livro, imagens })], { type: 'application/json' })
}

export async function lerBackup(arquivo: File): Promise<Livro> {
  let dados: any
  try { dados = JSON.parse(await arquivo.text()) } catch { throw new Error('O arquivo não é um backup válido.') }
  if (dados?.formato !== 'entretramas.autor' || !dados.livro?.capitulos) throw new Error('O arquivo não é um backup do EntreTramas.')
  const livro: Livro = { ...dados.livro, id: uid(), criadoEm: Date.now(), atualizadoEm: Date.now() }
  // novas chaves para as imagens, para não sobrescrever as do livro original
  const troca = new Map<string, string>()
  for (const img of livro.imagens) {
    const novo = uid()
    troca.set(img.id, novo)
    const d = dados.imagens?.[img.id]
    if (d) await salvarImagem(novo, d)
    img.id = novo
  }
  livro.imagens.forEach(i => { if (i.refId) i.refId = troca.get(i.refId) })
  livro.fichas.forEach(f => { if (f.retratoId) f.retratoId = troca.get(f.retratoId) })
  return livro
}

export { apagarImagem }

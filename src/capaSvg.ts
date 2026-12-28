// Tradutor de desenho: recebe os mesmos comandos que a capa manda para a tela (a parte do Canvas 2D que capa.ts usa)
// e monta um SVG em milímetros. Assim a capa vetorial sai do mesmo código que desenha a prévia, o PDF e o TIFF:
// textos continuam textos, formas continuam formas, e só a arte enviada pelo autor entra como imagem.

import { ladrilhoDe, tomDe, vizinhos } from './fundoCapa'
import type { TexturaCapa } from './types'

const n = (v: number) => String(Math.round(v * 1000) / 1000)
const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Um degradê, com as paradas de cor; só vira definição do arquivo quando alguma forma o usa. */
class Degrade {
  paradas = ''
  readonly tag: string
  readonly pontos: string
  constructor(tag: string, pontos: string) { this.tag = tag; this.pontos = pontos }
  addColorStop(t: number, cor: string) { this.paradas += `<stop offset="${n(t)}" stop-color="${xml(cor)}"/>` }
}
interface Estado {
  m: DOMMatrix; fillStyle: string | Degrade; strokeStyle: string; lineWidth: number; lineJoin: string; traco: number[]
  font: string; textAlign: string; textBaseline: string; letterSpacing: string; globalAlpha: number
  shadowColor: string; shadowBlur: number; shadowOffsetX: number; shadowOffsetY: number; recortes: string[]
}

export class DesenhoSvg {
  private e: Estado = { m: new DOMMatrix(), fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineJoin: 'miter', traco: [], font: '10px serif', textAlign: 'start', textBaseline: 'alphabetic', letterSpacing: '0px', globalAlpha: 1, shadowColor: 'transparent', shadowBlur: 0, shadowOffsetX: 0, shadowOffsetY: 0, recortes: [] }
  private pilha: Estado[] = []
  private caminho = ''
  private defs: string[] = []
  private corpo: string[] = []
  private regua = document.createElement('canvas').getContext('2d')!
  /** famílias, pesos e estilos que apareceram em algum texto */
  readonly fontes = new Set<string>()
  textos = 0; formas = 0; imagens = 0

  // ---- estado
  save() { this.pilha.push({ ...this.e, m: DOMMatrix.fromMatrix(this.e.m), traco: [...this.e.traco], recortes: [...this.e.recortes] }) }
  restore() { const a = this.pilha.pop(); if (a) this.e = a }
  translate(x: number, y: number) { this.e.m.translateSelf(x, y) }
  rotate(r: number) { this.e.m.rotateSelf(r * 180 / Math.PI) }
  scale(x: number, y: number) { this.e.m.scaleSelf(x, y) }
  getTransform() { return DOMMatrix.fromMatrix(this.e.m) }
  setLineDash(t: number[]) { this.e.traco = [...t] }
  createLinearGradient(x1: number, y1: number, x2: number, y2: number) { return new Degrade('linearGradient', `x1="${n(x1)}" y1="${n(y1)}" x2="${n(x2)}" y2="${n(y2)}"`) }
  createRadialGradient(_x: number, _y: number, _r: number, cx: number, cy: number, r: number) { return new Degrade('radialGradient', `cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}"`) }
  set fillStyle(v: string | Degrade) { this.e.fillStyle = v } get fillStyle() { return this.e.fillStyle }
  set strokeStyle(v: string) { this.e.strokeStyle = v } get strokeStyle() { return this.e.strokeStyle }
  set lineWidth(v: number) { this.e.lineWidth = v } get lineWidth() { return this.e.lineWidth }
  set lineJoin(v: string) { this.e.lineJoin = v } get lineJoin() { return this.e.lineJoin }
  set font(v: string) { this.e.font = v } get font() { return this.e.font }
  set textAlign(v: string) { this.e.textAlign = v } get textAlign() { return this.e.textAlign }
  set textBaseline(v: string) { this.e.textBaseline = v } get textBaseline() { return this.e.textBaseline }
  set letterSpacing(v: string) { this.e.letterSpacing = v } get letterSpacing() { return this.e.letterSpacing }
  set globalAlpha(v: number) { this.e.globalAlpha = v } get globalAlpha() { return this.e.globalAlpha }
  set shadowColor(v: string) { this.e.shadowColor = v } get shadowColor() { return this.e.shadowColor }
  set shadowBlur(v: number) { this.e.shadowBlur = v } get shadowBlur() { return this.e.shadowBlur }
  set shadowOffsetX(v: number) { this.e.shadowOffsetX = v } get shadowOffsetX() { return this.e.shadowOffsetX }
  set shadowOffsetY(v: number) { this.e.shadowOffsetY = v } get shadowOffsetY() { return this.e.shadowOffsetY }

  // ---- caminho (os pontos já entram na posição final, com a transformação do momento)
  private pt(x: number, y: number) { const p = this.e.m.transformPoint({ x, y }); return `${n(p.x)} ${n(p.y)}` }
  beginPath() { this.caminho = '' }
  moveTo(x: number, y: number) { this.caminho += `M${this.pt(x, y)}` }
  lineTo(x: number, y: number) { this.caminho += `L${this.pt(x, y)}` }
  rect(x: number, y: number, w: number, h: number) { this.caminho += `M${this.pt(x, y)}L${this.pt(x + w, y)}L${this.pt(x + w, y + h)}L${this.pt(x, y + h)}Z` }
  /** elipse inteira, em quatro curvas (a capa só desenha elipses e círculos completos) */
  ellipse(cx: number, cy: number, rx: number, ry: number) {
    const k = 0.5522847498, p = (x: number, y: number) => this.pt(cx + x, cy + y)
    this.caminho += `M${p(rx, 0)}C${p(rx, ry * k)} ${p(rx * k, ry)} ${p(0, ry)}C${p(-rx * k, ry)} ${p(-rx, ry * k)} ${p(-rx, 0)}C${p(-rx, -ry * k)} ${p(-rx * k, -ry)} ${p(0, -ry)}C${p(rx * k, -ry)} ${p(rx, -ry * k)} ${p(rx, 0)}Z`
  }
  arc(cx: number, cy: number, r: number) { this.ellipse(cx, cy, r, r) }
  clip() { const id = `r${this.defs.length + 1}`; this.defs.push(`<clipPath id="${id}"><path d="${this.caminho}"/></clipPath>`); this.e.recortes = [...this.e.recortes, id] }

  // ---- saída
  private emitir(el: string, sombra = true) {
    let s = el
    if (sombra && this.e.shadowColor !== 'transparent' && (this.e.shadowBlur || this.e.shadowOffsetX || this.e.shadowOffsetY)) {
      const id = `s${this.defs.length + 1}`
      this.defs.push(`<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="${n(this.e.shadowOffsetX)}" dy="${n(this.e.shadowOffsetY)}" stdDeviation="${n(this.e.shadowBlur / 2)}" flood-color="${xml(this.e.shadowColor)}"/></filter>`)
      s = `<g filter="url(#${id})">${s}</g>`
    }
    for (let i = this.e.recortes.length - 1; i >= 0; i--) s = `<g clip-path="url(#${this.e.recortes[i]})">${s}</g>`
    this.corpo.push(s)
  }
  private opaco() { return this.e.globalAlpha < 1 ? ` opacity="${n(this.e.globalAlpha)}"` : '' }
  private matriz() { const m = this.e.m; return m.isIdentity ? '' : ` transform="matrix(${n(m.a)} ${n(m.b)} ${n(m.c)} ${n(m.d)} ${n(m.e)} ${n(m.f)})"` }
  private contorno() { return ` fill="none" stroke="${xml(this.e.strokeStyle)}" stroke-width="${n(this.e.lineWidth * Math.hypot(this.e.m.a, this.e.m.b))}" stroke-linejoin="${this.e.lineJoin}"${this.e.traco.length ? ` stroke-dasharray="${this.e.traco.map(n).join(' ')}"` : ''}` }
  /** a cor de preenchimento de agora; o degradê acompanha a posição e o giro do momento, como na tela */
  private tinta(): string {
    const f = this.e.fillStyle
    if (typeof f === 'string') return xml(f)
    const id = `d${this.defs.length + 1}`
    this.defs.push(`<${f.tag} id="${id}" gradientUnits="userSpaceOnUse" ${f.pontos}${this.matriz().replace(' transform=', ' gradientTransform=')}>${f.paradas}</${f.tag}>`)
    return `url(#${id})`
  }
  /** textura: um ladrilho vetorial que se repete, e não uma imagem */
  ladrilho(x: TexturaCapa, padrao: string, lado: number, [ax, ay, w, h]: [number, number, number, number]) {
    const l = ladrilhoDe(x.id), id = `t${this.defs.length + 1}`, k = lado / l.lado
    const t = this.getTransform(), m = `matrix(${n(t.a * k)} ${n(t.b * k)} ${n(t.c * k)} ${n(t.d * k)} ${n(t.e)} ${n(t.f)})`
    const tracos = l.tracos.map(q => { const { cor, alfa } = tomDe(q, x, padrao), d = vizinhos(l).map(([i, j]) => `<path${i || j ? ` transform="translate(${i} ${j})"` : ''} d="${q.d}"/>`).join(''); return `<g opacity="${n(alfa)}" ${q.linha ? `fill="none" stroke="${xml(cor)}" stroke-width="${n(q.linha)}" stroke-linecap="round"` : `fill="${xml(cor)}"`}>${d}</g>` }).join('')
    this.defs.push(`<pattern id="${id}" patternUnits="userSpaceOnUse" width="${n(l.lado)}" height="${n(l.lado)}" patternTransform="${m}">${tracos}</pattern>`)
    this.caminho = ''; this.rect(ax, ay, w, h)
    this.emitir(`<path d="${this.caminho}" fill="url(#${id})"/>`, false)
  }
  fill() { this.formas++; this.emitir(`<path d="${this.caminho}" fill="${this.tinta()}"${this.opaco()}/>`) }
  stroke() { this.formas++; this.emitir(`<path d="${this.caminho}"${this.contorno()}${this.opaco()}/>`) }
  fillRect(x: number, y: number, w: number, h: number) { const c = this.caminho; this.caminho = ''; this.rect(x, y, w, h); this.fill(); this.caminho = c }
  strokeRect(x: number, y: number, w: number, h: number) { const c = this.caminho; this.caminho = ''; this.rect(x, y, w, h); this.stroke(); this.caminho = c }

  // ---- texto
  private medir() { this.regua.font = this.e.font; this.regua.letterSpacing = this.e.letterSpacing; this.regua.textBaseline = 'alphabetic'; this.regua.textAlign = 'left' }
  measureText(t: string) { this.medir(); return this.regua.measureText(t) }
  private texto(t: string, x: number, y: number, pintura: string) {
    this.medir()
    // a régua devolve a fonte já normalizada: "italic 600 6px Família, Georgia, serif"
    const f = /^(?:(italic|oblique)\s+)?(?:(\d+|bold|normal)\s+)?([\d.]+)px\s+(.+)$/.exec(this.regua.font)
    const estilo = f?.[1] ? 'italic' : 'normal', peso = f?.[2] === 'bold' ? '700' : f?.[2] && f[2] !== 'normal' ? f[2] : '400', tam = f ? parseFloat(f[3]) : 10, familia = f?.[4] ?? 'serif'
    this.fontes.add(`${familia.split(',')[0].replace(/["']/g, '').trim()}|${peso}|${estilo}`)
    // a linha de base é calculada aqui, porque os programas de desenho não entendem bem "dominant-baseline"
    // e é medida numa letra grande: nos tamanhos da capa (poucos milímetros) o navegador arredonda as medidas da fonte
    let dy = 0
    if (this.e.textBaseline !== 'alphabetic') {
      this.regua.font = `${estilo} ${peso} 200px ${familia}`
      const sobe = (base: CanvasTextBaseline) => { this.regua.textBaseline = base; return this.regua.measureText('H').actualBoundingBoxAscent }
      dy = (sobe('alphabetic') - sobe(this.e.textBaseline as CanvasTextBaseline)) / 200 * tam
    }
    const ancora = this.e.textAlign === 'center' ? 'middle' : this.e.textAlign === 'right' || this.e.textAlign === 'end' ? 'end' : 'start'
    const esp = parseFloat(this.e.letterSpacing) || 0
    // o espaçamento entre letras do canvas acrescenta um espaço depois da última letra; o SVG também, então a âncora bate
    this.textos++
    this.emitir(`<text x="${n(x)}" y="${n(y + dy)}"${this.matriz()} font-family="${xml(familia.replace(/"/g, "'"))}" font-size="${n(tam)}" font-weight="${peso}"${estilo === 'italic' ? ' font-style="italic"' : ''} text-anchor="${ancora}"${esp ? ` letter-spacing="${n(esp)}"` : ''}${pintura}${this.opaco()} xml:space="preserve">${xml(t)}</text>`)
  }
  fillText(t: string, x: number, y: number) { this.texto(t, x, y, ` fill="${this.tinta()}"`) }
  strokeText(t: string, x: number, y: number) { this.texto(t, x, y, ` fill="none" stroke="${xml(this.e.strokeStyle)}" stroke-width="${n(this.e.lineWidth)}" stroke-linejoin="${this.e.lineJoin}"`) }

  // ---- imagem: a arte do autor, com o recorte de origem
  drawImage(img: HTMLImageElement, sx: number, sy: number, sw: number, sh: number, x: number, y: number, w: number, h: number) {
    this.imagens++
    const t = this.matriz()
    this.emitir((t ? `<g${t}>` : '') + `<svg x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" viewBox="${n(sx)} ${n(sy)} ${n(sw)} ${n(sh)}" preserveAspectRatio="none"${this.opaco()}><image href="${xml(img.src)}" width="${img.naturalWidth}" height="${img.naturalHeight}"/></svg>` + (t ? '</g>' : ''), false)
  }

  /** O documento final, em milímetros. `estilo` leva as fontes embutidas. */
  documento(larg: number, alt: number, titulo: string, estilo = '') {
    return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${n(larg)}mm" height="${n(alt)}mm" viewBox="0 0 ${n(larg)} ${n(alt)}">\n<title>${xml(titulo)}</title>\n<defs>${estilo ? `<style>${estilo}</style>` : ''}${this.defs.join('')}</defs>\n${this.corpo.join('\n')}\n</svg>\n`
  }
}

/**
 * As fontes do Entretramas que a capa usou, como regras @font-face com o arquivo dentro: o SVG abre com a letra certa
 * em navegadores. Illustrator, Inkscape e afins ignoram fontes embutidas e precisam delas instaladas no computador.
 */
export async function fontesEmbutidas(usadas: Set<string>): Promise<string> {
  const quer = [...usadas].map(u => u.split('|'))
  const regras: string[] = []
  const carregadas = [...document.fonts].filter(f => f.status === 'loaded')
  const limpo = (s: string) => s.replace(/["']/g, '').trim().toLowerCase()
  for (const folha of [...document.styleSheets]) {
    let lista: CSSRule[] = []
    try { lista = [...folha.cssRules] } catch { continue }
    for (const r of lista) {
      if (!(r instanceof CSSFontFaceRule)) continue
      const st = r.style, fam = limpo(st.getPropertyValue('font-family')), estilo = st.getPropertyValue('font-style') || 'normal', peso = st.getPropertyValue('font-weight') || '400', faixa = st.getPropertyValue('unicode-range')
      const [de, ate] = peso.split(/\s+/).map(Number)
      const serve = quer.some(([f, p, e]) => { const base = limpo(f); return (fam === base || fam === base + ' variable') && e === estilo && (ate ? +p >= de && +p <= ate : +p === de) })
      if (!serve) continue
      // só os pedaços (latim, latim estendido…) que o navegador chegou a carregar, isto é, que têm letra usada
      if (!carregadas.some(f => limpo(f.family) === fam && f.style === estilo && f.weight === peso && f.unicodeRange.replace(/\s/g, '').toLowerCase() === faixa.replace(/\s/g, '').toLowerCase())) continue
      const url = /url\(["']?([^"')]+\.woff2?)["']?\)/.exec(st.getPropertyValue('src'))?.[1]
      if (!url) continue
      try {
        const bytes = new Uint8Array(await (await fetch(new URL(url, folha.href ?? location.href))).arrayBuffer())
        let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
        regras.push(`@font-face{font-family:'${fam.replace(/ variable$/, '').replace(/\b\w/g, c => c.toUpperCase())}';font-style:${estilo};font-weight:${peso};src:url(data:font/${url.endsWith('2') ? 'woff2' : 'woff'};base64,${btoa(bin)});${faixa ? `unicode-range:${faixa};` : ''}}`)
      } catch { /* sem a fonte embutida o texto continua lá, com a fonte do computador */ }
    }
  }
  return regras.join('')
}

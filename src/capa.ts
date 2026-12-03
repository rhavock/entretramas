// Capa do livro: um único desenho (em milímetros) serve à prévia na tela, à capa do e-book,
// à miniatura da estante e à capa aberta para gráfica (contracapa + lombada + capa, com sangria).
import { PDFDocument, rgb } from 'pdf-lib'
import type { Capa, Livro } from './types'
import { paginaDe } from './pagina'
import { carregarImagem } from './store'

/** Espessura por página (frente e verso contam duas). Valores de referência: a gráfica sempre confirma o dela. */
export const PAPEIS = [
  { id: 'polen80', nome: 'Pólen Soft 80 g (creme)', mm: 0.0575 },
  { id: 'polen90', nome: 'Pólen Bold 90 g (creme)', mm: 0.0675 },
  { id: 'offset75', nome: 'Offset 75 g (branco)', mm: 0.0475 },
  { id: 'offset90', nome: 'Offset 90 g (branco)', mm: 0.055 },
  { id: 'kdp-creme', nome: 'Amazon KDP · creme', mm: 0.0635 },
  { id: 'kdp-branco', nome: 'Amazon KDP · branco', mm: 0.0572 },
  { id: 'outro', nome: 'Outro (informar a espessura)', mm: 0.06 },
]
export const MODELOS = [{ id: 'classica', nome: 'Clássica' }, { id: 'faixa', nome: 'Faixa' }, { id: 'moderna', nome: 'Moderna' }] as const
export const FONTES_CAPA = ['Cormorant Garamond', 'EB Garamond', 'Literata', 'Georgia', 'Arial']
export const PALETAS: [string, string, string][] = [
  ['#16294a', '#fbf4e4', '#d9bf8a'], ['#1d1a18', '#f4efe4', '#b8402e'], ['#7a2e3b', '#fbf4e4', '#e5c27a'],
  ['#f4efe4', '#2a211c', '#7a2e3b'], ['#1c4b4f', '#f3ede0', '#e0a458'], ['#2f3b2f', '#f1ead8', '#c9a227'],
]
/** Para a lombada levar texto com segurança, ela precisa ter pelo menos isto. */
export const LOMBADA_MINIMA = 6
const CODIGO = { w: 50.8, h: 30.5, margem: 6.35 }

export const capaPadrao = (l: Livro): Capa => ({
  modelo: 'classica', fundo: l.cor || '#16294a', tinta: '#fbf4e4', destaque: '#d9bf8a', fonte: 'Cormorant Garamond',
  subtitulo: '', sinopse: '', sobre: '', editora: '', imagemEm: 'capa', escurecer: 45, papel: 'polen80', mmPorPagina: 0.0575, paginas: 0, barras: true,
})
export const capaDe = (l: Livro): Capa => ({ ...capaPadrao(l), ...l.capa })

/** Lombada = páginas × espessura do papel. A contagem sobe para o par seguinte, porque folha tem dois lados. */
export const lombadaMm = (paginas: number, mmPorPagina: number) => Math.round((paginas + (paginas % 2)) * mmPorPagina * 10) / 10

export interface Medidas { larg: number; alt: number; lombada: number; sangria: number }
export const medidasDe = (l: Livro, paginas: number, sangria: number): Medidas => {
  const pg = paginaDe(l), c = capaDe(l)
  return { larg: pg.largura, alt: pg.altura, lombada: lombadaMm(c.paginas || paginas, c.mmPorPagina), sangria }
}

// ---------- texto ----------

function quebrar(g: CanvasRenderingContext2D, texto: string, largura: number) {
  const linhas: string[] = []
  for (const par of texto.split('\n')) {
    let atual = ''
    for (const p of par.split(/\s+/).filter(Boolean)) {
      const tenta = atual ? atual + ' ' + p : p
      if (atual && g.measureText(tenta).width > largura) { linhas.push(atual); atual = p } else atual = tenta
    }
    linhas.push(atual)
  }
  return linhas
}
const fonteDe = (familia: string, tam: number, peso: number | string = 400, italico = false) => `${italico ? 'italic ' : ''}${peso} ${tam}px "${familia}", Georgia, serif`

/** Escreve um bloco e devolve o y do fim. Com `caber`, reduz o corpo até o texto ocupar no máximo aquelas linhas. */
function bloco(g: CanvasRenderingContext2D, texto: string, o: { x: number; y: number; larg: number; tam: number; familia: string; peso?: number | string; italico?: boolean; alinha?: CanvasTextAlign; entre?: number; caber?: number; cor: string; caixa?: boolean; espaco?: number; altMax?: number }) {
  if (!texto.trim()) return o.y
  const t = o.caixa ? texto.toUpperCase() : texto
  let tam = o.tam, linhas: string[] = []
  for (let i = 0; i < 40; i++) {
    g.font = fonteDe(o.familia, tam, o.peso, o.italico)
    g.letterSpacing = `${(o.espaco ?? 0) * tam}px`
    linhas = quebrar(g, t, o.larg)
    const largo = Math.max(...linhas.map(l => g.measureText(l).width))
    const alto = linhas.length * tam * (o.entre ?? 1.15)
    if ((!o.caber || linhas.length <= o.caber) && largo <= o.larg && (!o.altMax || alto <= o.altMax)) break
    tam *= 0.94
  }
  g.fillStyle = o.cor
  g.textAlign = o.alinha ?? 'left'
  g.textBaseline = 'alphabetic'
  const passo = tam * (o.entre ?? 1.15)
  const x = o.alinha === 'center' ? o.x + o.larg / 2 : o.alinha === 'right' ? o.x + o.larg : o.x
  linhas.forEach((l, i) => g.fillText(l, x, o.y + tam * 0.82 + i * passo))
  g.letterSpacing = '0px'
  return o.y + linhas.length * passo
}

function cobrir(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height)
  const sw = w / k, sh = h / k
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

// ---------- desenho ----------

interface Cena { livro: Livro; capa: Capa; m: Medidas; arte?: HTMLImageElement }

function frente(g: CanvasRenderingContext2D, { livro, capa: c, arte }: Cena, x: number, y: number, W: number, H: number) {
  const mg = W * 0.11, util = W - mg * 2
  const titulo = livro.titulo || 'Sem título', autor = livro.autor && livro.autor !== 'Autor(a)' ? livro.autor : ''
  const janela = arte && c.imagemEm === 'janela'
  if (c.modelo === 'classica') {
    g.strokeStyle = c.destaque
    g.lineWidth = 0.35
    g.strokeRect(x + 7, y + 7, W - 14, H - 14)
    g.lineWidth = 0.15
    g.strokeRect(x + 8.4, y + 8.4, W - 16.8, H - 16.8)
    let yy = bloco(g, titulo, { x: x + mg, y: y + H * (janela ? 0.13 : 0.24), larg: util, tam: W * 0.115, familia: c.fonte, peso: 600, alinha: 'center', caber: 4, cor: c.tinta, caixa: true, espaco: 0.04, entre: 1.12 })
    g.fillStyle = c.destaque
    g.fillRect(x + W / 2 - W * 0.09, yy + H * 0.022, W * 0.18, 0.3)
    g.save(); g.translate(x + W / 2, yy + H * 0.022 + 0.15); g.rotate(Math.PI / 4); g.fillRect(-0.9, -0.9, 1.8, 1.8); g.restore()
    yy = bloco(g, c.subtitulo, { x: x + mg, y: yy + H * 0.045, larg: util, tam: W * 0.045, familia: c.fonte, italico: true, alinha: 'center', caber: 3, cor: c.tinta })
    if (janela) { const s = W * 0.5, top = Math.max(yy + H * 0.04, y + H * 0.42); g.save(); g.beginPath(); g.rect(x + (W - s) / 2, top, s, Math.min(s * 1.15, y + H * 0.8 - top)); g.clip(); cobrir(g, arte, x + (W - s) / 2, top, s, Math.min(s * 1.15, y + H * 0.8 - top)); g.restore(); g.lineWidth = 0.3; g.strokeRect(x + (W - s) / 2, top, s, Math.min(s * 1.15, y + H * 0.8 - top)) }
    bloco(g, autor, { x: x + mg, y: y + H * 0.855, larg: util, tam: W * 0.048, familia: c.fonte, peso: 500, alinha: 'center', caber: 2, cor: c.tinta, caixa: true, espaco: 0.14 })
  } else if (c.modelo === 'faixa') {
    bloco(g, autor, { x: x + mg, y: y + H * 0.1, larg: util, tam: W * 0.05, familia: c.fonte, peso: 500, alinha: 'center', caber: 2, cor: c.tinta, caixa: true, espaco: 0.16 })
    const topo = y + H * (janela ? 0.2 : 0.3), alto = H * 0.3
    g.fillStyle = c.destaque
    g.fillRect(x, topo, W, alto)
    g.font = fonteDe(c.fonte, W * 0.105, 700)
    const linhas = Math.min(4, quebrar(g, titulo, util).length)
    const tam = Math.min(W * 0.105, (alto * 0.78) / (linhas * 1.12))
    bloco(g, titulo, { x: x + mg, y: topo + (alto - linhas * tam * 1.12) / 2, larg: util, tam, familia: c.fonte, peso: 700, alinha: 'center', caber: 4, cor: c.fundo, entre: 1.12, altMax: alto * 0.86 })
    const yy = bloco(g, c.subtitulo, { x: x + mg, y: topo + alto + H * 0.035, larg: util, tam: W * 0.045, familia: c.fonte, italico: true, alinha: 'center', caber: 3, cor: c.tinta })
    if (janela) { const s = W * 0.44, top = yy + H * 0.03, h = Math.min(s, y + H * 0.9 - top); g.save(); g.beginPath(); g.arc(x + W / 2, top + h / 2, h / 2, 0, 7); g.clip(); cobrir(g, arte, x + W / 2 - h / 2, top, h, h); g.restore() }
  } else {
    const xt = x + mg + 5
    const fim = bloco(g, titulo, { x: xt, y: y + H * 0.12, larg: W - mg - 5 - mg, tam: W * 0.14, familia: c.fonte, peso: 700, caber: 5, cor: c.tinta, entre: 1.02 })
    g.fillStyle = c.destaque
    g.fillRect(x + mg, y + H * 0.12, 1.6, fim - (y + H * 0.12))
    const yy = bloco(g, c.subtitulo, { x: xt, y: fim + H * 0.03, larg: W - mg * 2 - 5, tam: W * 0.045, familia: c.fonte, italico: true, caber: 3, cor: c.tinta })
    if (janela) { const top = yy + H * 0.04, h = y + H * 0.8 - top; if (h > 10) { g.save(); g.beginPath(); g.rect(x + mg, top, util, h); g.clip(); cobrir(g, arte, x + mg, top, util, h); g.restore() } }
    bloco(g, autor, { x: x + mg, y: y + H * 0.865, larg: util, tam: W * 0.055, familia: c.fonte, peso: 600, caber: 2, cor: c.destaque, caixa: true, espaco: 0.1 })
  }
  if (c.editora.trim() && c.modelo !== 'classica') bloco(g, c.editora, { x: x + mg, y: y + H * 0.94, larg: util, tam: W * 0.03, familia: c.fonte, alinha: c.modelo === 'faixa' ? 'center' : 'left', caber: 1, cor: c.tinta, caixa: true, espaco: 0.2 })
}

function verso(g: CanvasRenderingContext2D, { capa: c }: Cena, x: number, y: number, W: number, H: number) {
  const mg = W * 0.13, util = W - mg * 2
  const base = y + H - (c.barras ? CODIGO.margem + CODIGO.h + 6 : 16)
  let yy = y + H * 0.14
  if (c.sinopse.trim()) yy = bloco(g, c.sinopse.trim(), { x: x + mg, y: yy, larg: util, tam: 3.9, familia: c.fonte === 'Arial' ? 'Arial' : 'Literata', entre: 1.5, cor: c.tinta, altMax: (base - yy) * (c.sobre.trim() ? 0.68 : 1) })
  if (c.sobre.trim()) {
    yy += 7
    g.fillStyle = c.destaque
    g.fillRect(x + mg, yy, 14, 0.3)
    bloco(g, c.sobre.trim(), { x: x + mg, y: yy + 4, larg: util, tam: 3.3, familia: c.fonte === 'Arial' ? 'Arial' : 'Literata', italico: true, entre: 1.45, cor: c.tinta, altMax: base - yy - 4 })
  }
  if (c.barras) {
    // área branca reservada para o código de barras do ISBN (a gráfica ou o KDP imprimem por cima)
    g.fillStyle = '#ffffff'
    g.fillRect(x + W - CODIGO.margem - CODIGO.w, y + H - CODIGO.margem - CODIGO.h, CODIGO.w, CODIGO.h)
  }
  if (c.editora.trim()) bloco(g, c.editora, { x: x + mg, y: y + H - 16, larg: util - (c.barras ? CODIGO.w : 0), tam: 3, familia: c.fonte, caber: 1, cor: c.tinta, caixa: true, espaco: 0.2 })
}

function lombada(g: CanvasRenderingContext2D, { livro, capa: c }: Cena, x: number, y: number, L: number, H: number) {
  if (L < LOMBADA_MINIMA) return
  const tam = Math.min(L * 0.5, 6.5), folga = 12
  const autor = livro.autor && livro.autor !== 'Autor(a)' ? livro.autor : ''
  // título descendente (lê-se de cima para baixo com o livro deitado de capa para cima), como pede a norma brasileira
  g.save()
  g.translate(x + L / 2, y)
  g.rotate(Math.PI / 2)
  g.textBaseline = 'middle'
  g.fillStyle = c.tinta
  g.font = fonteDe(c.fonte, tam * 0.7, 500)
  g.letterSpacing = `${tam * 0.07}px`
  g.textAlign = 'left'
  const wAutor = autor ? g.measureText(autor.toUpperCase()).width : 0
  if (autor) g.fillText(autor.toUpperCase(), folga, 0)
  g.letterSpacing = '0px'
  let t = tam
  const livre = H - folga * 2 - (wAutor ? wAutor + 8 : 0) - (c.editora.trim() ? 26 : 0)
  for (let i = 0; i < 30; i++) { g.font = fonteDe(c.fonte, t, 600); if (g.measureText(livro.titulo).width <= livre) break; t *= 0.94 }
  g.textAlign = 'center'
  g.fillText(livro.titulo, folga + (wAutor ? wAutor + 8 : 0) + livre / 2, 0)
  if (c.editora.trim()) { g.font = fonteDe(c.fonte, tam * 0.5, 500); g.textAlign = 'right'; g.fillStyle = c.destaque; g.fillText(c.editora.toUpperCase(), H - folga, 0) }
  g.restore()
}

/** Pinta a capa em milímetros. `modo` frente = só a primeira capa, sem sangria; aberta = contracapa + lombada + capa. */
export function pintar(g: CanvasRenderingContext2D, cena: Cena, modo: 'frente' | 'aberta', guias = false) {
  const { capa: c, m, arte } = cena
  const s = modo === 'aberta' ? m.sangria : 0
  const W = m.larg, H = m.alt, L = modo === 'aberta' ? m.lombada : 0
  const total = modo === 'aberta' ? W * 2 + L + s * 2 : W
  const xf = modo === 'aberta' ? s + W + L : 0
  g.fillStyle = c.fundo
  g.fillRect(0, 0, total, H + s * 2)
  if (arte && c.imagemEm !== 'janela') {
    const [ax, aw] = c.imagemEm === 'aberta' && modo === 'aberta' ? [0, total] : [xf, total - xf]
    g.save(); g.beginPath(); g.rect(ax, 0, aw, H + s * 2); g.clip()
    cobrir(g, arte, ax, 0, aw, H + s * 2)
    g.fillStyle = `rgba(0,0,0,${c.escurecer / 100})`
    g.fillRect(ax, 0, aw, H + s * 2)
    g.restore()
  }
  frente(g, cena, xf, s, W, H)
  if (modo === 'aberta') {
    verso(g, cena, s, s, W, H)
    lombada(g, cena, s + W, s, L, H)
    if (guias) {
      g.save()
      g.lineWidth = 0.25
      g.setLineDash([1.5, 1.5])
      g.strokeStyle = '#e0457b' // corte
      g.strokeRect(s, s, W * 2 + L, H)
      g.strokeStyle = '#2f9bd6' // dobras da lombada
      for (const x of [s + W, s + W + L]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H + s * 2); g.stroke() }
      g.restore()
    }
  }
}

const carregar = (src: string) => new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não foi possível abrir a imagem da capa.')); i.src = src })

/** Desenha a capa em um canvas novo. `pxMm` é a resolução: 300 dpi ≈ 11,81 px por milímetro. */
export async function renderizar(livro: Livro, m: Medidas, modo: 'frente' | 'aberta', pxMm: number, guias = false): Promise<HTMLCanvasElement> {
  const capa = capaDe(livro)
  await Promise.all([400, 500, 600, 700].flatMap(p => [document.fonts.load(fonteDe(capa.fonte, 20, p)), document.fonts.load(fonteDe(capa.fonte, 20, p, true)), document.fonts.load(fonteDe('Literata', 20, p)), document.fonts.load(fonteDe('Literata', 20, p, true))])).catch(() => {})
  const dados = capa.imagemId ? await carregarImagem(capa.imagemId) : undefined
  const arte = dados ? await carregar(dados).catch(() => undefined) : undefined
  const s = modo === 'aberta' ? m.sangria : 0
  const cv = document.createElement('canvas')
  cv.width = Math.round((modo === 'aberta' ? m.larg * 2 + m.lombada + s * 2 : m.larg) * pxMm)
  cv.height = Math.round((m.alt + s * 2) * pxMm)
  const g = cv.getContext('2d')!
  g.scale(pxMm, pxMm)
  pintar(g, { livro, capa, m, arte }, modo, guias)
  return cv
}

const paraBlob = (cv: HTMLCanvasElement, q = 0.94) => new Promise<Blob>(ok => cv.toBlob(b => ok(b!), 'image/jpeg', q))

/** Capa do e-book e das lojas: só a frente, 1.600 px de largura. */
export const capaJpeg = async (livro: Livro) => paraBlob(await renderizar(livro, medidasDe(livro, 0, 0), 'frente', 1600 / paginaDe(livro).largura))
/** Miniatura para a estante. */
export const capaMiniatura = async (livro: Livro) => (await renderizar(livro, medidasDe(livro, 0, 0), 'frente', 420 / paginaDe(livro).largura)).toDataURL('image/jpeg', 0.85)

export const DESTINOS = {
  grafica: { nome: 'Gráfica (sangria de 5 mm e marcas de corte)', sangria: 5, marcas: true },
  kdp: { nome: 'Amazon KDP (sangria de 3,2 mm, sem marcas)', sangria: 3.175, marcas: false },
}

/** Capa aberta em PDF, a 300 dpi, no tamanho exato: 2 × largura + lombada + sangrias. */
export async function capaPdf(livro: Livro, paginas: number, destino: keyof typeof DESTINOS): Promise<{ blob: Blob; m: Medidas; largura: number; altura: number }> {
  const d = DESTINOS[destino], m = medidasDe(livro, paginas, d.sangria)
  const cv = await renderizar(livro, m, 'aberta', 300 / 25.4)
  const MM = 72 / 25.4, folga = d.marcas ? 8 : 0 // espaço em volta para as marcas de corte
  const larg = m.larg * 2 + m.lombada + m.sangria * 2, alt = m.alt + m.sangria * 2
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${livro.titulo} — capa`)
  const p = pdf.addPage([(larg + folga * 2) * MM, (alt + folga * 2) * MM])
  p.drawImage(await pdf.embedJpg(await (await paraBlob(cv, 0.95)).arrayBuffer()), { x: folga * MM, y: folga * MM, width: larg * MM, height: alt * MM })
  if (d.marcas) {
    const preto = rgb(0, 0, 0), c = 5 * MM, o = (folga + m.sangria) * MM, Wp = (larg + folga * 2) * MM, Hp = (alt + folga * 2) * MM
    const marca = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: preto })
    // cantos (corte) e as duas dobras da lombada
    for (const x of [o, Wp - o, o + m.larg * MM, o + (m.larg + m.lombada) * MM]) { marca(x, 0, x, c); marca(x, Hp, x, Hp - c) }
    for (const y of [o, Hp - o]) { marca(0, y, c, y); marca(Wp, y, Wp - c, y) }
  }
  return { blob: new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), m, largura: larg, altura: alt }
}

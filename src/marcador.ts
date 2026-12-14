// Marca-página do livro: frente e verso desenhados com as cores, a fonte e a arte da capa.
// Sai em PDF para gráfica (sangria e marcas de corte), em folha A4 para imprimir em casa e em imagens.
import JSZip from 'jszip'
import { PDFDocument, rgb } from 'pdf-lib'
import type { Livro, MarcaPagina } from './types'
import { bloco, capaDe, carregar, cobrir, fonteDe } from './capa'
import { carregarImagem } from './store'

export const TAMANHOS_MARCA: { larg: number; alt: number; nome: string }[] = [
  { larg: 50, alt: 180, nome: '5 × 18 cm (o mais comum)' },
  { larg: 50, alt: 200, nome: '5 × 20 cm' },
  { larg: 45, alt: 180, nome: '4,5 × 18 cm' },
  { larg: 60, alt: 200, nome: '6 × 20 cm' },
]
export const SANGRIA_MARCA = 3
export const marcaDe = (l: Livro): MarcaPagina => ({ larg: 50, alt: 180, frase: '', rodape: '', arte: true, ...l.marcaPagina })

interface Cena { livro: Livro; mp: MarcaPagina; arte?: HTMLImageElement }
async function cenaDe(livro: Livro): Promise<Cena> {
  const capa = capaDe(livro), mp = marcaDe(livro)
  await Promise.all([400, 600, 700].flatMap(p => [document.fonts.load(fonteDe(capa.fonte, 20, p)), document.fonts.load(fonteDe(capa.fonte, 20, p, true))])).catch(() => {})
  const dados = mp.arte && capa.imagemId ? await carregarImagem(capa.imagemId) : undefined
  return { livro, mp, arte: dados ? await carregar(dados).catch(() => undefined) : undefined }
}

/** Desenha uma face com a sangria `s` em volta; as medidas estão em milímetros. */
function pintar(g: CanvasRenderingContext2D, { livro, mp, arte }: Cena, face: 'frente' | 'verso', s: number) {
  const c = capaDe(livro), W = mp.larg, H = mp.alt, m = W * 0.12 // margem segura
  g.fillStyle = c.fundo
  g.fillRect(0, 0, W + s * 2, H + s * 2)
  g.save()
  g.translate(s, s)
  const fio = (y: number, larg = W * 0.3) => { g.strokeStyle = c.destaque; g.lineWidth = 0.3; g.beginPath(); g.moveTo(W / 2 - larg / 2, y); g.lineTo(W / 2 + larg / 2, y); g.stroke() }
  const losango = (y: number, r = 1.1) => { g.fillStyle = c.destaque; g.beginPath(); g.moveTo(W / 2, y - r); g.lineTo(W / 2 + r, y); g.lineTo(W / 2, y + r); g.lineTo(W / 2 - r, y); g.closePath(); g.fill() }
  if (face === 'frente') {
    let topo = H * 0.2
    if (arte) {
      // a arte ocupa a parte de cima, até a sangria, e se desfaz na cor da capa
      const altArte = H * 0.56
      g.save(); g.beginPath(); g.rect(-s, -s, W + s * 2, altArte + s); g.clip()
      cobrir(g, arte, -s, -s, W + s * 2, altArte + s)
      g.restore()
      const grad = g.createLinearGradient(0, altArte * 0.55, 0, altArte)
      grad.addColorStop(0, c.fundo + '00'); grad.addColorStop(1, c.fundo)
      g.fillStyle = grad; g.fillRect(-s, altArte * 0.55, W + s * 2, altArte * 0.45 + 0.3)
      topo = altArte + H * 0.02
    } else {
      // sem arte: moldura fina e um ornamento no alto
      g.strokeStyle = c.destaque; g.lineWidth = 0.3; g.strokeRect(m * 0.6, m * 0.6, W - m * 1.2, H - m * 1.2)
      fio(H * 0.13); losango(H * 0.13)
    }
    const fim = bloco(g, livro.titulo || 'Sem título', { x: m, y: topo, larg: W - m * 2, tam: W * 0.17, familia: c.fonte, peso: 600, alinha: 'center', entre: 1.08, caber: 5, altMax: H * 0.24, cor: c.tinta })
    fio(fim + H * 0.02); losango(fim + H * 0.02, 0.8)
    if (c.subtitulo?.trim()) bloco(g, c.subtitulo.trim(), { x: m, y: fim + H * 0.04, larg: W - m * 2, tam: W * 0.075, familia: c.fonte, italico: true, alinha: 'center', caber: 3, cor: c.tinta })
    bloco(g, livro.autor || '', { x: m, y: H - m * 1.15 - W * 0.085, larg: W - m * 2, tam: W * 0.085, familia: c.fonte, peso: 600, alinha: 'center', caixa: true, espaco: 0.1, caber: 1, cor: c.destaque })
  } else {
    g.strokeStyle = c.destaque; g.lineWidth = 0.3; g.strokeRect(m * 0.6, m * 0.6, W - m * 1.2, H - m * 1.2)
    const frase = mp.frase.trim()
    if (frase) {
      g.fillStyle = c.destaque; g.font = fonteDe(c.fonte, W * 0.42, 700); g.textAlign = 'center'; g.textBaseline = 'alphabetic'
      g.fillText('“', W / 2, H * 0.19)
      bloco(g, frase, { x: m, y: H * 0.2, larg: W - m * 2, tam: W * 0.092, familia: c.fonte, italico: true, alinha: 'center', entre: 1.3, altMax: H * 0.42, cor: c.tinta })
    } else { fio(H * 0.3); losango(H * 0.3) }
    const yT = H * 0.68
    fio(yT - H * 0.025, W * 0.2)
    const fimT = bloco(g, livro.titulo || '', { x: m, y: yT, larg: W - m * 2, tam: W * 0.1, familia: c.fonte, peso: 600, alinha: 'center', caixa: true, espaco: 0.08, caber: 4, altMax: H * 0.12, cor: c.tinta })
    bloco(g, livro.autor || '', { x: m, y: fimT + H * 0.012, larg: W - m * 2, tam: W * 0.075, familia: c.fonte, italico: true, alinha: 'center', caber: 2, cor: c.tinta })
    const pe = [mp.rodape.trim(), c.editora?.trim()].filter(Boolean).join('\n')
    if (pe) bloco(g, pe, { x: m, y: H - m - W * 0.07 * 1.3 * pe.split('\n').length, larg: W - m * 2, tam: W * 0.07, familia: c.fonte, alinha: 'center', entre: 1.3, caber: pe.split('\n').length, cor: c.destaque })
  }
  g.restore()
}

async function face(cena: Cena, qual: 'frente' | 'verso', pxMm: number, sangria: number) {
  const cv = document.createElement('canvas')
  cv.width = Math.round((cena.mp.larg + sangria * 2) * pxMm)
  cv.height = Math.round((cena.mp.alt + sangria * 2) * pxMm)
  const g = cv.getContext('2d')!
  g.scale(pxMm, pxMm)
  pintar(g, cena, qual, sangria)
  return cv
}
const blobDe = (cv: HTMLCanvasElement, tipo: 'image/jpeg' | 'image/png') => new Promise<Blob>(ok => cv.toBlob(b => ok(b!), tipo, 0.95))

/** Prévia das duas faces, sem sangria. */
export async function previaMarca(livro: Livro, pxMm = 4): Promise<{ frente: string; verso: string }> {
  const cena = await cenaDe(livro)
  return { frente: (await face(cena, 'frente', pxMm, 0)).toDataURL('image/jpeg', 0.9), verso: (await face(cena, 'verso', pxMm, 0)).toDataURL('image/jpeg', 0.9) }
}

const MM = 72 / 25.4, DPI = 300 / 25.4
/** PDF para gráfica: uma página por face, com sangria de 3 mm e marcas de corte. */
export async function marcaPdf(livro: Livro): Promise<Blob> {
  const cena = await cenaDe(livro), { larg, alt } = cena.mp, s = SANGRIA_MARCA, folga = 8
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${livro.titulo} — marca-página`)
  for (const qual of ['frente', 'verso'] as const) {
    const Wp = (larg + (s + folga) * 2) * MM, Hp = (alt + (s + folga) * 2) * MM, p = pdf.addPage([Wp, Hp])
    p.drawImage(await pdf.embedJpg(await (await blobDe(await face(cena, qual, DPI, s), 'image/jpeg')).arrayBuffer()), { x: folga * MM, y: folga * MM, width: (larg + s * 2) * MM, height: (alt + s * 2) * MM })
    const o = (folga + s) * MM, c = 5 * MM, linha = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: rgb(0, 0, 0) })
    for (const x of [o, Wp - o]) { linha(x, 0, x, c); linha(x, Hp, x, Hp - c) }
    for (const y of [o, Hp - o]) { linha(0, y, c, y); linha(Wp, y, Wp - c, y) }
  }
  return new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' })
}

/** Quantos marca-páginas cabem lado a lado em uma folha A4 deitada. */
export const porFolha = (mp: MarcaPagina) => Math.max(1, Math.floor((297 - 16 + 4) / (mp.larg + 4)))
/**
 * Folha A4 deitada para imprimir em casa: a página 1 traz as frentes e a 2 os versos, na ordem espelhada,
 * para a impressão frente e verso (virando pela borda comprida) casar. Riscos finos marcam onde cortar.
 */
export async function marcaFolhaA4(livro: Livro): Promise<{ blob: Blob; quantos: number }> {
  const cena = await cenaDe(livro), { larg, alt } = cena.mp, n = porFolha(cena.mp), vao = 4
  const A = { w: 297, h: 210 }, total = n * larg + (n - 1) * vao, x0 = (A.w - total) / 2, y0 = (A.h - alt) / 2
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${livro.titulo} — marca-páginas para imprimir`)
  for (const qual of ['frente', 'verso'] as const) {
    const p = pdf.addPage([A.w * MM, A.h * MM]), img = await pdf.embedJpg(await (await blobDe(await face(cena, qual, DPI, 0), 'image/jpeg')).arrayBuffer())
    const cinza = rgb(0.55, 0.55, 0.55), risco = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1 * MM, y: y1 * MM }, end: { x: x2 * MM, y: y2 * MM }, thickness: 0.3, color: cinza })
    for (let i = 0; i < n; i++) {
      const x = x0 + i * (larg + vao)
      p.drawImage(img, { x: x * MM, y: y0 * MM, width: larg * MM, height: alt * MM })
      for (const xx of [x, x + larg]) { risco(xx, y0 - 4, xx, y0 - 1); risco(xx, y0 + alt + 1, xx, y0 + alt + 4) }
    }
    for (const yy of [y0, y0 + alt]) { risco(x0 - 4, yy, x0 - 1, yy); risco(x0 + total + 1, yy, x0 + total + 4, yy) }
  }
  return { blob: new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), quantos: n }
}

/** Frente e verso em PNG de 300 dpi, sem sangria, para redes sociais ou para quem monta a arte em outro programa. */
export async function marcaImagens(livro: Livro): Promise<Blob> {
  const cena = await cenaDe(livro), zip = new JSZip()
  zip.file('marca-pagina_frente.png', await blobDe(await face(cena, 'frente', DPI, 0), 'image/png'))
  zip.file('marca-pagina_verso.png', await blobDe(await face(cena, 'verso', DPI, 0), 'image/png'))
  return zip.generateAsync({ type: 'blob' })
}

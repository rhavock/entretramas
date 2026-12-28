// Capa do livro: um único desenho (em milímetros) serve à prévia na tela, à capa do e-book,
// à miniatura da estante e à capa aberta para gráfica (contracapa + lombada + capa, com sangria).
import { PDFDocument, grayscale, rgb } from 'pdf-lib'
import type { Capa, Enquadre, Livro, TextoCapa } from './types'
import { contraste } from './coresPagina'
import { texturizar, tintaDoDegrade } from './fundoCapa'
import { medirLivro } from './medir'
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
/** Pontos de partida por gênero: cada um combina um desenho, cores e fonte, e tudo continua editável. */
export const GENEROS: { id: string; nome: string; modelo: Capa['modelo']; fundo: string; tinta: string; destaque: string; fonte: string }[] = [
  { id: 'terror', nome: 'Terror', modelo: 'moderna', fundo: '#120c0c', tinta: '#ece6dc', destaque: '#a3211c', fonte: 'EB Garamond' },
  { id: 'suspense', nome: 'Suspense', modelo: 'faixa', fundo: '#1d232b', tinta: '#f1ede4', destaque: '#d4a017', fonte: 'Arial' },
  { id: 'fantasia', nome: 'Fantasia', modelo: 'classica', fundo: '#1f2f4d', tinta: '#f7efd9', destaque: '#d6b25e', fonte: 'Cormorant Garamond' },
  { id: 'romance', nome: 'Romance', modelo: 'classica', fundo: '#7a2e3b', tinta: '#fdf3ea', destaque: '#f0c8b4', fonte: 'Cormorant Garamond' },
  { id: 'ficcao', nome: 'Ficção científica', modelo: 'moderna', fundo: '#0d1b2a', tinta: '#e6f1f5', destaque: '#3fd0c9', fonte: 'Arial' },
  { id: 'naoficcao', nome: 'Não ficção', modelo: 'faixa', fundo: '#f4efe4', tinta: '#1e1b18', destaque: '#1c4b4f', fonte: 'Georgia' },
]
export const FORMATOS: { id: Capa['formato']; nome: string }[] = [
  { id: 'brochura', nome: 'Capa comum (brochura)' }, { id: 'orelhas', nome: 'Capa comum com orelhas' },
  { id: 'dura', nome: 'Capa dura' }, { id: 'sobrecapa', nome: 'Sobrecapa (para capa dura)' },
]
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
  formato: 'brochura', orelhaMm: 80, orelhaFrente: '', orelhaTras: '', duraFolga: 3, duraLombada: 4, duraVirada: 15, seguranca: 5,
  artePronta: 'nao', creditoArte: '', licencaArte: '', creditoNaCapa: false, isbn: '', textos: [], unidade: 'mm',
})
export const capaDe = (l: Livro): Capa => ({ ...capaPadrao(l), ...l.capa })

/** Lombada = páginas × espessura do papel. A contagem sobe para o par seguinte, porque folha tem dois lados. */
export const lombadaMm = (paginas: number, mmPorPagina: number) => Math.round((paginas + (paginas % 2)) * mmPorPagina * 10) / 10

export interface Medidas { larg: number; alt: number; lombada: number; sangria: number; orelha: number }
const temOrelhas = (c: Capa) => c.formato === 'orelhas' || c.formato === 'sobrecapa'
const ehDura = (c: Capa) => c.formato === 'dura' || c.formato === 'sobrecapa'
/**
 * Medidas da capa impressa, conforme a encadernação. Na capa dura o cartão é maior que o miolo, a lombada ganha a espessura
 * dos cartões e a sangria vira a "virada" (o papel que dobra para dentro). São valores de referência: a gráfica confirma os dela.
 */
export const medidasDe = (l: Livro, paginas: number, sangria: number): Medidas => {
  const pg = paginaDe(l), c = capaDe(l), dura = ehDura(c)
  return {
    larg: pg.largura + (dura ? c.duraFolga : 0), alt: pg.altura + (dura ? c.duraFolga * 2 : 0),
    lombada: Math.round((lombadaMm(c.paginas || paginas, c.mmPorPagina) + (dura ? c.duraLombada : 0)) * 10) / 10,
    sangria: sangria > 0 && c.formato === 'dura' ? c.duraVirada : sangria, orelha: temOrelhas(c) ? c.orelhaMm : 0,
  }
}
/** Só a frente, no tamanho da página: capa do e-book, das lojas e da estante. */
export const medidasFrente = (l: Livro): Medidas => { const pg = paginaDe(l); return { larg: pg.largura, alt: pg.altura, lombada: 0, sangria: 0, orelha: 0 } }
/** Largura total da capa aberta, com orelhas e sangria. */
export const larguraAberta = (m: Medidas) => m.larg * 2 + m.lombada + m.orelha * 2 + m.sangria * 2

/** Mostra uma medida em mm na unidade escolhida pelo autor (px = pontos a 300 dpi). */
export function medida(mm: number, u: Capa['unidade'] = 'mm') {
  const n = (v: number, casas: number) => v.toLocaleString('pt-BR', { maximumFractionDigits: casas })
  return u === 'cm' ? `${n(mm / 10, 2)} cm` : u === 'pol' ? `${n(mm / 25.4, 3)} pol` : u === 'px' ? `${n(Math.round(mm / 25.4 * 300), 0)} px` : `${n(mm, 1)} mm`
}

/** ISBN-13 com dígito verificador certo? Aceita com ou sem hifens. */
export function isbnValido(isbn: string) {
  const d = isbn.replace(/[^0-9]/g, '')
  return d.length === 13 && [...d].reduce((s, c, i) => s + Number(c) * (i % 2 ? 3 : 1), 0) % 10 === 0
}

// ---------- texto ----------

export function quebrar(g: CanvasRenderingContext2D, texto: string, largura: number) {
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
export const fonteDe = (familia: string, tam: number, peso: number | string = 400, italico = false) => `${italico ? 'italic ' : ''}${peso} ${tam}px "${familia}", Georgia, serif`

/** Escreve um bloco e devolve o y do fim. Com `caber`, reduz o corpo até o texto ocupar no máximo aquelas linhas. */
export function bloco(g: CanvasRenderingContext2D, texto: string, o: { x: number; y: number; larg: number; tam: number; familia: string; peso?: number | string; italico?: boolean; alinha?: CanvasTextAlign; entre?: number; caber?: number; cor: string; caixa?: boolean; espaco?: number; altMax?: number; min?: number; aoEncolher?(): void }) {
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
  if (o.min && tam < o.min) o.aoEncolher?.()
  g.fillStyle = o.cor
  g.textAlign = o.alinha ?? 'left'
  g.textBaseline = 'alphabetic'
  const passo = tam * (o.entre ?? 1.15)
  const x = o.alinha === 'center' ? o.x + o.larg / 2 : o.alinha === 'right' ? o.x + o.larg : o.x
  linhas.forEach((l, i) => g.fillText(l, x, o.y + tam * 0.82 + i * passo))
  g.letterSpacing = '0px'
  return o.y + linhas.length * passo
}

export function cobrir(g: CanvasRenderingContext2D, img: HTMLImageElement, x: number, y: number, w: number, h: number) {
  const k = Math.max(w / img.width, h / img.height)
  const sw = w / k, sh = h / k
  g.drawImage(img, (img.width - sw) / 2, (img.height - sh) / 2, sw, sh, x, y, w, h)
}

// ---------- enquadramento da arte ----------

/** Que área uma imagem ocupa: a capa aberta inteira, ou uma das faces. */
export type Face = 'tudo' | 'frente' | 'contracapa' | 'lombada'
export interface Fora { esq: number; dir: number; v: number }
/**
 * Quanto a imagem avança para fora da sua área, na sangria, quando o modo é Preencher. É uma medida fixa da capa
 * (5 mm, ou a virada da capa dura), e não a sangria de cada destino: assim a prévia, a capa digital, a miniatura,
 * o 3D e todos os arquivos exportados mostram exatamente o mesmo enquadramento.
 */
export function foraDe(c: Capa, face: Face): Fora {
  const E = c.formato === 'dura' ? c.duraVirada : 5, O = c.formato === 'orelhas' || c.formato === 'sobrecapa'
  return face === 'tudo' ? { esq: E, dir: E, v: E } : face === 'frente' ? { esq: 0, dir: O ? 0 : E, v: E } : face === 'contracapa' ? { esq: O ? 0 : E, dir: 0, v: E } : { esq: 0, dir: 0, v: E }
}
/** A arte principal cobre a capa aberta inteira? */
export const arteInteira = (c: Capa) => c.artePronta === 'tudo' || (c.artePronta === 'nao' && c.imagemEm === 'aberta')
/**
 * Geometria de uma imagem de `iw` × `ih` pixels em uma área de `w` × `h` mm: milímetros por pixel em cada eixo,
 * deslocamento do centro (mm) e giro. `ex` e `ey` dizem quanto da imagem sobra para fora no modo Preencher.
 */
export function encaixe(e: Enquadre, iw: number, ih: number, w: number, h: number, fora: Fora) {
  const cabe = Math.min(w / iw, h / ih)
  if (e.modo === 'ajustar') return { kx: cabe, ky: cabe, dx: 0, dy: 0, giro: 0, ex: 0, ey: 0 }
  if (e.modo === 'preencher') {
    const bw = w + fora.esq + fora.dir, bh = h + fora.v * 2, k = Math.max(bw / iw, bh / ih), ex = iw * k - bw, ey = ih * k - bh
    const lim = (v: number | undefined) => Math.max(-100, Math.min(100, v ?? 0)) / 100
    return { kx: k, ky: k, dx: (fora.dir - fora.esq) / 2 + lim(e.x) * ex / 2, dy: lim(e.y) * ey / 2, giro: 0, ex, ey }
  }
  const kx = cabe * (e.escala ?? 1), ky = e.travar === false ? cabe * (e.escalaY ?? e.escala ?? 1) : kx
  return { kx, ky, dx: (e.x ?? 0) / 100 * w, dy: (e.y ?? 0) / 100 * h, giro: e.giro ?? 0, ex: 0, ey: 0 }
}
const larguraDe = (i: HTMLImageElement) => i.naturalWidth || i.width, alturaDe = (i: HTMLImageElement) => i.naturalHeight || i.height

/** Desenha a imagem na área `ref` (no corte) com o enquadramento escolhido; nada passa do `recorte`. Sai sempre do arquivo original. */
function arteEnquadrada(g: CanvasRenderingContext2D, arte: HTMLImageElement, ref: [number, number, number, number], recorte: [number, number, number, number], e: Enquadre, fora: Fora, veu: number) {
  const [x, y, w, h] = ref, iw = larguraDe(arte), ih = alturaDe(arte)
  if (!iw || !ih) return
  const q = encaixe(e, iw, ih, w, h, fora)
  g.save(); g.beginPath(); g.rect(...recorte); g.clip()
  if (e.cor) { g.fillStyle = e.cor; g.fillRect(...recorte) }
  g.save()
  g.translate(x + w / 2 + q.dx, y + h / 2 + q.dy)
  if (q.giro) g.rotate(q.giro * Math.PI / 180)
  g.drawImage(arte, 0, 0, iw, ih, -iw * q.kx / 2, -ih * q.ky / 2, iw * q.kx, ih * q.ky)
  g.restore()
  if (veu) { g.fillStyle = `rgba(0,0,0,${veu / 100})`; g.fillRect(...recorte) }
  g.restore()
}

// ---------- desenho ----------

/** Observação feita enquanto a capa é desenhada: vira alerta na validação. */
export interface Nota { onde: string; texto: string; correcao: string }
interface Cena { livro: Livro; capa: Capa; m: Medidas; arte?: HTMLImageElement; arteVerso?: HTMLImageElement; arteLombada?: HTMLImageElement; notas?: Nota[]; /** medidas da capa aberta, para recortar a frente de uma arte que cobre tudo */ aberta?: Medidas }

/** Trechos da lombada já ocupados pelo título, pelo autor e pela editora, em mm a partir do alto. */
type Ocupado = [de: number, ate: number][]
/** Textos livres do autor em uma face: centrados no ponto escolhido, uma linha por quebra. */
function livres(g: CanvasRenderingContext2D, { capa: c, notas }: Cena, face: TextoCapa['face'], x: number, y: number, W: number, H: number, sang = { esq: 0, dir: 0, v: 0 }, ocupado: Ocupado = []) {
  // as camadas são desenhadas na ordem da lista: a última fica por cima
  for (const t of c.textos) {
    if (t.face !== face || (!t.forma && !t.texto.trim())) continue
    const naLombada = face === 'lombada', nome = `“${t.texto.split('\n')[0].slice(0, 30)}”`
    if (naLombada && !t.forma && W < LOMBADA_MINIMA) {
      notas?.push({ onde: 'Lombada', texto: `O texto ${nome} não aparece: a lombada é fina demais para levar letras.`, correcao: `Ela precisa de pelo menos ${medida(LOMBADA_MINIMA, c.unidade)}. Com mais páginas ou um papel mais grosso, ele volta sozinho.` })
      continue
    }
    const px = x + W * t.x / 100, py = y + H * t.y / 100
    g.save()
    // nada passa da face: uma forma grande não invade a lombada. Nas bordas de fora, a forma segue até o fim da sangria,
    // para não sobrar um filete da cor do fundo se o corte da gráfica desviar
    const fora = t.forma ? sang : { esq: 0, dir: 0, v: 0 }
    g.beginPath(); g.rect(x - fora.esq, y - fora.v, W + fora.esq + fora.dir, H + fora.v * 2); g.clip()
    g.translate(px, py)
    // na lombada o texto desce, como o título: lê-se com o livro deitado de capa para cima
    const giro = (t.giro ?? 0) + (naLombada && !t.forma && !t.horizontal ? 90 : 0)
    if (giro) g.rotate(giro * Math.PI / 180)
    g.globalAlpha = Math.min(1, Math.max(0.05, (t.opacidade ?? 100) / 100))
    if (t.sombra) { const e = g.getTransform().a; g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = (t.forma ? 2.5 : t.tam * 0.18) * e; g.shadowOffsetY = (t.forma ? 1.2 : t.tam * 0.07) * e }
    g.fillStyle = t.cor
    const borda = t.contorno && (t.contornoMm ?? 0) > 0
    if (borda) { g.strokeStyle = t.contorno!; g.lineWidth = t.contornoMm! * (t.forma ? 1 : 2); g.lineJoin = 'round' }
    if (t.forma) {
      const w = W * (t.larg ?? 40) / 100, h = H * (t.alt ?? 10) / 100
      if (t.degrade) g.fillStyle = tintaDoDegrade(g, t.degrade, t.cor, [-w / 2, -h / 2, w, h])
      g.beginPath()
      if (t.forma === 'elipse') g.ellipse(0, 0, w / 2, h / 2, 0, 0, Math.PI * 2)
      else {
        // o retângulo reto que encosta em uma borda de fora é esticado até o fim da sangria
        const reto = !t.giro, e = 0.3
        const x1 = -w / 2 - (reto && px - w / 2 <= x + e ? sang.esq : 0), x2 = w / 2 + (reto && px + w / 2 >= x + W - e ? sang.dir : 0)
        const y1 = -h / 2 - (reto && py - h / 2 <= y + e ? sang.v : 0), y2 = h / 2 + (reto && py + h / 2 >= y + H - e ? sang.v : 0)
        g.rect(x1, y1, x2 - x1, y2 - y1)
      }
      g.fill()
      if (borda) { g.shadowColor = 'transparent'; g.stroke() }
      g.restore()
      continue
    }
    const linhas = t.texto.split('\n'), passo = t.tam * 1.2
    g.font = fonteDe(t.fonte || c.fonte, t.tam, t.negrito ? 700 : 400, t.italico)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    const cx = px, topo = py - (linhas.length - 1) * passo / 2, y0 = -(linhas.length - 1) * passo / 2
    // o contorno vai por baixo do preenchimento, para não comer a letra
    if (borda) { linhas.forEach((l, i) => g.strokeText(l, 0, y0 + i * passo)); g.shadowColor = 'transparent' }
    linhas.forEach((l, i) => g.fillText(l, 0, y0 + i * passo))
    const larg = Math.max(...linhas.map(l => g.measureText(l).width)), alto = linhas.length * passo
    g.restore()
    const s = c.seguranca
    if (naLombada && !t.giro) {
      // a letra não ocupa a entrelinha: o que conta é da primeira à última linha
      const grosso = (linhas.length - 1) * passo + t.tam * 0.8, [a, b] = t.horizontal ? [larg, grosso] : [grosso, larg], borda = 1
      const de = py - b / 2 - y, ate = py + b / 2 - y
      if (px - a / 2 < x + borda - 0.01 || px + a / 2 > x + W - borda + 0.01) notas?.push({ onde: 'Lombada', texto: `O texto ${nome} chega muito perto das dobras da lombada, que tem ${medida(W, c.unidade)}.`, correcao: 'Diminua a letra ou centralize-o: a dobra pode variar um pouco, e o texto passaria para a capa.' })
      if (de < s || ate > H - s) notas?.push({ onde: 'Lombada', texto: `O texto ${nome} passa da área segura.`, correcao: `Afaste-o do alto e do pé da lombada ou diminua a letra: ele precisa ficar a pelo menos ${medida(s, c.unidade)} do corte.` })
      else if (ocupado.some(([p, q]) => ate > p && de < q)) notas?.push({ onde: 'Lombada', texto: `O texto ${nome} fica por cima do título, do autor ou da editora.`, correcao: 'Mude a altura dele, ou desligue os textos automáticos da lombada para montá-la inteira à mão.' })
      continue
    }
    if (t.giro) continue // texto girado: a conferência da área segura fica por conta do autor, na prévia
    if (cx - larg / 2 < x + s || cx + larg / 2 > x + W - s || topo - passo / 2 < y + s || topo - passo / 2 + alto > y + H - s)
      notas?.push({ onde: face === 'frente' ? 'Capa' : 'Contracapa', texto: `O texto “${t.texto.split('\n')[0].slice(0, 30)}” passa da área segura.`, correcao: `Afaste-o das bordas ou diminua a letra: ele precisa ficar a pelo menos ${c.seguranca} mm do corte e das dobras.` })
  }
}

function frente(g: CanvasRenderingContext2D, { livro, capa: c, arte }: Cena, x: number, y: number, W: number, H: number) {
  const mg = W * 0.11, util = W - mg * 2
  const titulo = livro.titulo || 'Sem título', autor = livro.autor && livro.autor !== 'Autor(a)' ? livro.autor : ''
  const janela = arte && c.imagemEm === 'janela'
  if (c.modelo === 'branco' || (arte && c.artePronta !== 'nao')) return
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

function verso(g: CanvasRenderingContext2D, { capa: c, arte, notas }: Cena, x: number, y: number, W: number, H: number) {
  const mg = W * 0.13, util = W - mg * 2
  const pronta = !!arte && c.artePronta === 'tudo' // a arte já traz a contracapa: só a área do código de barras é acrescentada
  const pequeno = (campo: string) => () => notas?.push({ onde: 'Contracapa', texto: `${campo} ficou com letra muito pequena para caber.`, correcao: 'Encurte o texto ou divida-o com as orelhas, se o formato tiver.' })
  const base = y + H - (c.barras ? CODIGO.margem + CODIGO.h + 6 : 16)
  let yy = y + H * 0.14
  if (!pronta && c.sinopse.trim()) yy = bloco(g, c.sinopse.trim(), { min: 2.8, aoEncolher: pequeno('O texto da contracapa'), x: x + mg, y: yy, larg: util, tam: 3.9, familia: c.fonte === 'Arial' ? 'Arial' : 'Literata', entre: 1.5, cor: c.tinta, altMax: (base - yy) * (c.sobre.trim() ? 0.68 : 1) })
  if (!pronta && c.sobre.trim()) {
    yy += 7
    g.fillStyle = c.destaque
    g.fillRect(x + mg, yy, 14, 0.3)
    bloco(g, c.sobre.trim(), { min: 2.5, aoEncolher: pequeno('O texto sobre o autor'), x: x + mg, y: yy + 4, larg: util, tam: 3.3, familia: c.fonte === 'Arial' ? 'Arial' : 'Literata', italico: true, entre: 1.45, cor: c.tinta, altMax: base - yy - 4 })
  }
  if (c.barras) {
    // área branca reservada para o código de barras do ISBN (a gráfica ou o KDP imprimem por cima)
    g.fillStyle = '#ffffff'
    g.fillRect(x + W - CODIGO.margem - CODIGO.w, y + H - CODIGO.margem - CODIGO.h, CODIGO.w, CODIGO.h)
    if (c.isbn.trim()) { g.font = fonteDe('Arial', 2.6); g.fillStyle = '#1d1814'; g.textAlign = 'center'; g.textBaseline = 'top'; g.fillText('ISBN ' + c.isbn.trim(), x + W - CODIGO.margem - CODIGO.w / 2, y + H - CODIGO.margem - CODIGO.h + 1.6) }
  }
  if (pronta) return
  if (c.creditoNaCapa && c.creditoArte.trim()) bloco(g, 'Capa: ' + c.creditoArte.trim(), { x: x + mg, y: y + H - (c.editora.trim() ? 21 : 16), larg: util - (c.barras ? CODIGO.w : 0), tam: 2.6, familia: 'Literata', caber: 1, cor: c.tinta })
  if (c.editora.trim()) bloco(g, c.editora, { x: x + mg, y: y + H - 16, larg: util - (c.barras ? CODIGO.w : 0), tam: 3, familia: c.fonte, caber: 1, cor: c.tinta, caixa: true, espaco: 0.2 })
}

function orelha(g: CanvasRenderingContext2D, { capa: c, arte, notas }: Cena, texto: string, nome: string, x: number, y: number, O: number, H: number) {
  if (!texto.trim() || (arte && c.artePronta === 'tudo')) return
  const mg = Math.max(8, c.seguranca + 2)
  bloco(g, texto.trim(), { x: x + mg, y: y + H * 0.12, larg: O - mg * 2, tam: 3.4, familia: c.fonte === 'Arial' ? 'Arial' : 'Literata', entre: 1.5, cor: c.tinta, altMax: H * 0.78, min: 2.6,
    aoEncolher: () => notas?.push({ onde: nome, texto: `O texto da ${nome.toLowerCase()} ficou com letra muito pequena para caber.`, correcao: 'Encurte o texto ou aumente a largura das orelhas.' }) })
}

function lombada(g: CanvasRenderingContext2D, { livro, capa: c, arte }: Cena, x: number, y: number, L: number, H: number): Ocupado {
  if (L < LOMBADA_MINIMA || c.lombadaLivre || (arte && c.artePronta === 'tudo')) return []
  const ocupado: Ocupado = []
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
  if (autor) { g.fillText(autor.toUpperCase(), folga, 0); ocupado.push([folga, folga + wAutor]) }
  g.letterSpacing = '0px'
  let t = tam
  const livre = H - folga * 2 - (wAutor ? wAutor + 8 : 0) - (c.editora.trim() ? 26 : 0)
  for (let i = 0; i < 30; i++) { g.font = fonteDe(c.fonte, t, 600); if (g.measureText(livro.titulo).width <= livre) break; t *= 0.94 }
  g.textAlign = 'center'
  const meio = folga + (wAutor ? wAutor + 8 : 0) + livre / 2, wTitulo = g.measureText(livro.titulo).width
  g.fillText(livro.titulo, meio, 0)
  ocupado.push([meio - wTitulo / 2, meio + wTitulo / 2])
  if (c.editora.trim()) { g.font = fonteDe(c.fonte, tam * 0.5, 500); g.textAlign = 'right'; g.fillStyle = c.destaque; g.fillText(c.editora.toUpperCase(), H - folga, 0); ocupado.push([H - folga - g.measureText(c.editora.toUpperCase()).width, H - folga]) }
  g.restore()
  return ocupado
}

/** Desenha a arte cobrindo a área, sem deformar (o excesso é cortado por igual dos dois lados). */
function arteEm(g: CanvasRenderingContext2D, arte: HTMLImageElement, x: number, y: number, w: number, h: number, recorte: [number, number, number, number], veu: number) {
  g.save(); g.beginPath(); g.rect(...recorte); g.clip()
  cobrir(g, arte, x, y, w, h)
  if (veu) { g.fillStyle = `rgba(0,0,0,${veu / 100})`; g.fillRect(...recorte) }
  g.restore()
}

/**
 * Pinta a capa em milímetros. `modo` frente = só a primeira capa, sem sangria;
 * aberta = orelha de trás + contracapa + lombada + capa + orelha da frente, com sangria em volta.
 */
export function pintar(g: CanvasRenderingContext2D, cena: Cena, modo: 'frente' | 'aberta', guias = false) {
  const { capa: c, m, arte } = cena
  const aberta = modo === 'aberta'
  const s = aberta ? m.sangria : 0, O = aberta ? m.orelha : 0
  const W = m.larg, H = m.alt, L = aberta ? m.lombada : 0
  const total = aberta ? W * 2 + L + O * 2 + s * 2 : W, alto = H + s * 2
  const xv = s + O, xl = xv + W, xf = aberta ? xl + L : 0
  const pronta = arte ? c.artePronta : 'nao'
  g.fillStyle = c.fundo
  g.fillRect(0, 0, total, alto)
  // área de referência de uma arte que cobre a capa aberta, no corte; em "só a capa", é a capa aberta deslocada para a frente aparecer
  const a = cena.aberta ?? { ...m, sangria: 0 }
  const refTudo: [number, number, number, number] = aberta ? [s, s, total - s * 2, H] : [-(a.orelha + a.larg + a.lombada), 0, larguraAberta({ ...a, sangria: 0 }), a.alt]
  if (c.degrade) {
    // cada face com o seu, ou um só pela capa inteira; a sangria continua a cor da borda
    const faces: [number, number][] = c.degrade.aberta || !aberta ? [] : [...(O ? [[s, O] as [number, number]] : []), [xv, W], ...(L > 0 ? [[xl, L] as [number, number]] : []), [xf, W], ...(O ? [[xf + W, O] as [number, number]] : [])]
    if (!faces.length) { g.fillStyle = tintaDoDegrade(g, c.degrade, c.fundo, c.degrade.aberta ? refTudo : [0, 0, W, H]); g.fillRect(0, 0, total, alto) }
    // cada uma é pintada até o fim da folha e a seguinte cobre o que passou: assim não sobra um fio entre duas faces
    else faces.forEach(([x, w], i) => { const de = i ? x : 0; g.fillStyle = tintaDoDegrade(g, c.degrade!, c.fundo, [x, s, w, H]); g.fillRect(de, 0, total - de, alto) })
  }
  const textura = () => { if (c.textura) texturizar(g, c.textura, c.destaque, [0, 0, total, alto], [xf, s]) }
  const naArte = !!c.textura?.naArte && c.artePronta === 'nao'
  if (!naArte) textura()
  const eq = c.enquadre
  if (arte && pronta === 'tudo' && eq) arteEnquadrada(g, arte, refTudo, [0, 0, total, alto], eq, foraDe(c, 'tudo'), 0)
  else if (arte && pronta === 'tudo') {
    if (aberta) arteEm(g, arte, 0, 0, total, alto, [0, 0, total, alto], 0)
    else {
      // só a frente de uma arte que cobre a capa aberta: recorta o pedaço que corresponde à primeira capa
      arteEm(g, arte, -(a.sangria + a.orelha + a.larg + a.lombada), -a.sangria, larguraAberta(a), a.alt + a.sangria * 2, [0, 0, W, H], 0)
    }
  } else if (arte && c.imagemEm !== 'janela') {
    const tudo = pronta === 'nao' && c.imagemEm === 'aberta' && aberta
    // a arte da frente vai até a sangria da direita; com orelha, para na dobra
    const [ax, aw] = tudo ? [0, total] : [xf, O ? W : total - xf]
    const veu = pronta === 'nao' ? c.escurecer : 0
    if (!eq) arteEm(g, arte, ax, 0, aw, alto, [ax, 0, aw, alto], veu)
    else if (pronta === 'nao' && c.imagemEm === 'aberta') arteEnquadrada(g, arte, cena.aberta || aberta ? refTudo : [0, 0, W, H], [ax, 0, aw, alto], eq, foraDe(c, 'tudo'), veu)
    else arteEnquadrada(g, arte, [xf, s, W, H], [ax, 0, aw, alto], eq, foraDe(c, 'frente'), veu)
  }
  // imagens próprias da contracapa e da lombada, quando a arte principal não cobre a capa aberta
  if (aberta && !(arte && arteInteira(c))) {
    const v = c.arteVerso, lo = c.arteLombada
    if (v && cena.arteVerso) arteEnquadrada(g, cena.arteVerso, [xv, s, W, H], O ? [xv, 0, W, alto] : [0, 0, xv + W, alto], v.enquadre ?? { modo: 'preencher' }, foraDe(c, 'contracapa'), v.escurecer ?? 0)
    if (lo && cena.arteLombada && L > 0) arteEnquadrada(g, cena.arteLombada, [xl, s, L, H], [xl, 0, L, alto], lo.enquadre ?? { modo: 'preencher' }, foraDe(c, 'lombada'), lo.escurecer ?? 0)
  }
  if (naArte) textura()
  frente(g, cena, xf, s, W, H)
  livres(g, cena, 'frente', xf, s, W, H, { esq: 0, dir: O ? 0 : s, v: s })
  if (aberta) {
    verso(g, cena, xv, s, W, H)
    livres(g, cena, 'contracapa', xv, s, W, H, { esq: O ? 0 : s, dir: 0, v: s })
    const ocupado = lombada(g, cena, xl, s, L, H)
    if (L > 0) livres(g, cena, 'lombada', xl, s, L, H, { esq: 0, dir: 0, v: s }, ocupado)
    if (O) { orelha(g, cena, c.orelhaTras, 'Orelha de trás', s, s, O, H); orelha(g, cena, c.orelhaFrente, 'Orelha da frente', xf + W, s, O, H) }
    if (guias) {
      g.save()
      g.lineWidth = 0.25
      g.setLineDash([1.5, 1.5])
      g.strokeStyle = '#e0457b' // corte (na capa dura, a borda do cartão)
      g.strokeRect(s, s, total - s * 2, H)
      g.strokeStyle = '#2f9bd6' // dobras: lombada e orelhas
      for (const x of [xl, xl + L, ...(O ? [xv, xf + W] : [])]) { g.beginPath(); g.moveTo(x, 0); g.lineTo(x, alto); g.stroke() }
      g.strokeStyle = '#3aa655' // área segura de cada face
      g.setLineDash([0.8, 1.2])
      const k = c.seguranca
      for (const [x, w] of [[xv, W], [xf, W], ...(O ? [[s, O], [xf + W, O]] : [])]) g.strokeRect(x + k, s + k, w - k * 2, H - k * 2)
      g.restore()
    }
  } else if (guias) {
    // só a capa: a área segura da frente
    g.save(); g.lineWidth = 0.25; g.setLineDash([0.8, 1.2]); g.strokeStyle = '#3aa655'
    g.strokeRect(c.seguranca, c.seguranca, W - c.seguranca * 2, H - c.seguranca * 2)
    g.restore()
  }
}

export const carregar = (src: string) => new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Não foi possível abrir a imagem da capa.')); i.src = src })

/** Imagens já abertas, pela chave (que nunca é reaproveitada): arrastar a arte na prévia não reabre o arquivo a cada quadro. */
const abertas = new Map<string, Promise<HTMLImageElement | undefined>>()
function abrirArte(id?: string): Promise<HTMLImageElement | undefined> {
  if (!id) return Promise.resolve(undefined)
  let p = abertas.get(id)
  if (!p) {
    p = carregarImagem(id).then(d => (d ? carregar(d) : undefined)).catch(() => undefined)
    abertas.set(id, p)
    void p.then(i => { if (!i) abertas.delete(id) })
    if (abertas.size > 8) abertas.delete(abertas.keys().next().value!)
  }
  return p
}

/** Desenha a capa em um canvas novo. `pxMm` é a resolução: 300 dpi ≈ 11,81 px por milímetro. As observações do desenho entram em `notas`. */
/** Carrega as fontes e a arte e junta tudo o que o desenho precisa. */
async function cenaDe(livro: Livro, m: Medidas, modo: 'frente' | 'aberta', notas?: Nota[]): Promise<Cena> {
  const capa = capaDe(livro)
  await Promise.all(capa.textos.filter(t => t.fonte).flatMap(t => [document.fonts.load(fonteDe(t.fonte!, 20, t.negrito ? 700 : 400, t.italico))])).catch(() => {})
  await Promise.all([400, 500, 600, 700].flatMap(p => [document.fonts.load(fonteDe(capa.fonte, 20, p)), document.fonts.load(fonteDe(capa.fonte, 20, p, true)), document.fonts.load(fonteDe('Literata', 20, p)), document.fonts.load(fonteDe('Literata', 20, p, true))])).catch(() => {})
  const [arte, arteVerso, arteLombada] = await Promise.all([abrirArte(capa.imagemId), abrirArte(modo === 'aberta' ? capa.arteVerso?.imagemId : undefined), abrirArte(modo === 'aberta' ? capa.arteLombada?.imagemId : undefined)])
  // a frente de uma arte de capa aberta depende da lombada: precisa das páginas do miolo
  let aberta: Medidas | undefined
  if (((arte && (capa.artePronta === 'tudo' || (arteInteira(capa) && capa.enquadre))) || capa.degrade?.aberta) && modo === 'frente') aberta = medidasDe(livro, capa.paginas || (await medirLivro(livro).catch(() => null))?.total || 0, DESTINOS.grafica.sangria)
  return { livro, capa, m, arte, arteVerso, arteLombada, notas, aberta }
}

export async function renderizar(livro: Livro, m: Medidas, modo: 'frente' | 'aberta', pxMm: number, guias = false, notas?: Nota[]): Promise<HTMLCanvasElement> {
  const cena = await cenaDe(livro, m, modo, notas)
  const s = modo === 'aberta' ? m.sangria : 0
  const cv = document.createElement('canvas')
  cv.width = Math.round((modo === 'aberta' ? larguraAberta(m) : m.larg) * pxMm)
  cv.height = Math.round((m.alt + s * 2) * pxMm)
  const g = cv.getContext('2d')!
  g.imageSmoothingQuality = 'high'
  g.scale(pxMm, pxMm)
  pintar(g, cena, modo, guias)
  return cv
}

const paraBlob = (cv: HTMLCanvasElement, q = 0.94) => new Promise<Blob>(ok => cv.toBlob(b => ok(b!), 'image/jpeg', q))

/** Capa do e-book e das lojas: só a frente, 1.600 px de largura. */
export const capaJpeg = async (livro: Livro) => paraBlob(await renderizar(livro, medidasFrente(livro), 'frente', 1600 / paginaDe(livro).largura))
/** A frente em PNG (sem perda), 2.560 px no lado maior, como as lojas pedem. */
export const capaPng = async (livro: Livro) => { const pg = paginaDe(livro); const cv = await renderizar(livro, medidasFrente(livro), 'frente', 2560 / Math.max(pg.largura, pg.altura)); return new Promise<Blob>(ok => cv.toBlob(b => ok(b!), 'image/png')) }
/** Miniatura para a estante. */
export const capaMiniatura = async (livro: Livro) => (await renderizar(livro, medidasFrente(livro), 'frente', 420 / paginaDe(livro).largura)).toDataURL('image/jpeg', 0.85)

export const DESTINOS = {
  grafica: { nome: 'Gráfica (sangria de 5 mm e marcas de corte)', sangria: 5, marcas: true },
  kdp: { nome: 'Amazon KDP (sangria de 3,2 mm, sem marcas)', sangria: 3.175, marcas: false },
}

/** Capa aberta em PDF, a 300 dpi, no tamanho exato: 2 × largura + lombada + sangrias. */
export async function capaPdf(livro: Livro, paginas: number, destino: keyof typeof DESTINOS, pdfx = false): Promise<{ blob: Blob; m: Medidas; largura: number; altura: number }> {
  const d = DESTINOS[destino], m = medidasDe(livro, paginas, d.sangria)
  const cv = await renderizar(livro, m, 'aberta', 300 / 25.4)
  const MM = 72 / 25.4, folga = d.marcas ? 8 : 0 // espaço em volta para as marcas de corte
  const larg = larguraAberta(m), alt = m.alt + m.sangria * 2
  const pdf = await PDFDocument.create()
  pdf.setTitle(`${livro.titulo} — capa`)
  const p = pdf.addPage([(larg + folga * 2) * MM, (alt + folga * 2) * MM])
  p.drawImage(await pdf.embedJpg(await (await paraBlob(cv, 0.95)).arrayBuffer()), { x: folga * MM, y: folga * MM, width: larg * MM, height: alt * MM })
  if (d.marcas) {
    const preto = pdfx ? grayscale(0) : rgb(0, 0, 0), c = 5 * MM, o = (folga + m.sangria) * MM, Wp = (larg + folga * 2) * MM, Hp = (alt + folga * 2) * MM
    const marca = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: preto })
    // cantos (corte), as duas dobras da lombada e as das orelhas
    const dobras = [m.orelha + m.larg, m.orelha + m.larg + m.lombada, ...(m.orelha ? [m.orelha, m.orelha + m.larg * 2 + m.lombada] : [])]
    for (const x of [o, Wp - o, ...dobras.map(d => o + d * MM)]) { marca(x, 0, x, c); marca(x, Hp, x, Hp - c) }
    for (const y of [o, Hp - o]) { marca(0, y, c, y); marca(Wp, y, Wp - c, y) }
  }
  if (!pdfx) return { blob: new Blob([(await pdf.save()) as BlobPart], { type: 'application/pdf' }), m, largura: larg, altura: alt }
  // padrão PDF/X-4: condição de impressão em papel revestido, caixas de corte e de sangria, a arte lida como sRGB
  const { prepararPdfX } = await import('./pdfx')
  await prepararPdfX(pdf, [p], { titulo: `${livro.titulo} — capa`, autor: livro.autor, corte: (folga + m.sangria) * MM, sangria: folga * MM, condicao: 'revestido' })
  const bytes = await pdf.save({ useObjectStreams: false })
  if (bytes[5] === 0x31 && bytes[7] === 0x37) bytes[7] = 0x36 // o PDF/X-4 é PDF 1.6
  return { blob: new Blob([bytes as BlobPart], { type: 'application/pdf' }), m, largura: larg, altura: alt }
}

/**
 * Capa aberta em SVG vetorial, com a sangria e sem marcas: os textos saem como texto e as formas como formas,
 * editáveis em programas de desenho; a arte enviada pelo autor entra como imagem. Sai do mesmo desenho da prévia.
 */
export async function capaSvg(livro: Livro, paginas: number): Promise<{ blob: Blob; m: Medidas; largura: number; altura: number; textos: number; formas: number; imagens: number; fontes: string[] }> {
  const m = medidasDe(livro, paginas, DESTINOS.grafica.sangria)
  const cena = await cenaDe(livro, m, 'aberta')
  const { DesenhoSvg, fontesEmbutidas } = await import('./capaSvg')
  const d = new DesenhoSvg()
  pintar(d as unknown as CanvasRenderingContext2D, cena, 'aberta')
  const largura = larguraAberta(m), altura = m.alt + m.sangria * 2
  const svg = d.documento(largura, altura, `${livro.titulo} — capa`, await fontesEmbutidas(d.fontes))
  return { blob: new Blob([svg], { type: 'image/svg+xml' }), m, largura, altura, textos: d.textos, formas: d.formas, imagens: d.imagens, fontes: [...new Set([...d.fontes].map(f => f.split('|')[0]))] }
}

/**
 * Capa aberta em TIFF, a 300 dpi, com a sangria e sem marcas: o formato de imagem que gráficas e capistas pedem
 * quando não querem PDF. RGB de 8 bits, sem compressão (abre em qualquer programa), com a resolução gravada.
 */
export async function capaTiff(livro: Livro, paginas: number): Promise<{ blob: Blob; m: Medidas; largura: number; altura: number; px: [number, number] }> {
  const m = medidasDe(livro, paginas, DESTINOS.grafica.sangria)
  const cv = await renderizar(livro, m, 'aberta', 300 / 25.4)
  const w = cv.width, h = cv.height, rgba = cv.getContext('2d')!.getImageData(0, 0, w, h).data
  const CAB = 8, N = 12, ifd = CAB, extras = ifd + 2 + N * 12 + 4, dados = extras + 6 + 8 + 8
  const buf = new Uint8Array(dados + w * h * 3), v = new DataView(buf.buffer)
  v.setUint16(0, 0x4949); v.setUint16(2, 42, true); v.setUint32(4, ifd, true)
  v.setUint16(ifd, N, true)
  let o = ifd + 2
  const campo = (tag: number, tipo: 3 | 4 | 5, n: number, valor: number) => { v.setUint16(o, tag, true); v.setUint16(o + 2, tipo, true); v.setUint32(o + 4, n, true); if (tipo === 3 && n === 1) v.setUint16(o + 8, valor, true); else v.setUint32(o + 8, valor, true); o += 12 }
  campo(256, 4, 1, w); campo(257, 4, 1, h)
  campo(258, 3, 3, extras) // 8 bits por canal
  campo(259, 3, 1, 1) // sem compressão
  campo(262, 3, 1, 2) // RGB
  campo(273, 4, 1, dados)
  campo(277, 3, 1, 3)
  campo(278, 4, 1, h)
  campo(279, 4, 1, w * h * 3)
  campo(282, 5, 1, extras + 6); campo(283, 5, 1, extras + 14)
  campo(296, 3, 1, 2) // polegadas
  v.setUint32(o, 0, true)
  for (let i = 0; i < 3; i++) v.setUint16(extras + i * 2, 8, true)
  for (const p of [extras + 6, extras + 14]) { v.setUint32(p, 300, true); v.setUint32(p + 4, 1, true) }
  for (let i = 0, j = dados; i < rgba.length; i += 4) { buf[j++] = rgba[i]; buf[j++] = rgba[i + 1]; buf[j++] = rgba[i + 2] }
  return { blob: new Blob([buf as BlobPart], { type: 'image/tiff' }), m, largura: larguraAberta(m), altura: m.alt + m.sangria * 2, px: [w, h] }
}

/** Frente, contracapa, lombada e orelhas em arquivos PNG separados (300 dpi, sem sangria nem guias), dentro de um ZIP. */
export async function capaPartes(livro: Livro, paginas: number): Promise<Blob> {
  const { default: JSZip } = await import('jszip')
  const m = { ...medidasDe(livro, paginas, 0), sangria: 0 }, k = 300 / 25.4
  const cv = await renderizar(livro, m, 'aberta', k)
  const zip = new JSZip()
  const parte = async (nome: string, x: number, w: number) => {
    if (w <= 0) return
    const c = document.createElement('canvas')
    c.width = Math.round(w * k); c.height = cv.height
    c.getContext('2d')!.drawImage(cv, Math.round(x * k), 0, c.width, c.height, 0, 0, c.width, c.height)
    zip.file(nome + '.png', await new Promise<Blob>(ok => c.toBlob(b => ok(b!), 'image/png')))
  }
  await parte('orelha_de_tras', 0, m.orelha)
  await parte('contracapa', m.orelha, m.larg)
  await parte('lombada', m.orelha + m.larg, m.lombada)
  await parte('capa', m.orelha + m.larg + m.lombada, m.larg)
  await parte('orelha_da_frente', m.orelha + m.larg * 2 + m.lombada, m.orelha)
  return zip.generateAsync({ type: 'blob' })
}

// ---------- validação ----------

export type Destino = keyof typeof DESTINOS | 'digital'
export interface Achado extends Nota { nivel: 'erro' | 'alerta' }

/**
 * Confere a capa contra um destino. Erros impedem a exportação para aquele destino; alertas só avisam.
 * `arte` é o tamanho em pixels do arquivo enviado; `notas` vêm do desenho (textos encolhidos ou fora da área segura).
 */
export function validar(livro: Livro, paginas: number, destino: Destino, arte: { w: number; h: number } | null, notas: Nota[] = []): Achado[] {
  const c = capaDe(livro), r: Achado[] = []
  const erro = (onde: string, texto: string, correcao: string) => r.push({ nivel: 'erro', onde, texto, correcao })
  const alerta = (onde: string, texto: string, correcao: string) => r.push({ nivel: 'alerta', onde, texto, correcao })
  const impresso = destino !== 'digital'
  const m = impresso ? medidasDe(livro, paginas, DESTINOS[destino].sangria) : medidasFrente(livro)
  const u = (mm: number) => medida(mm, c.unidade)
  if (!livro.titulo.trim() && c.artePronta === 'nao') erro('Capa', 'O livro está sem título.', 'Escreva o título no topo da oficina.')

  if (impresso) {
    if (!(c.paginas || paginas)) erro('Lombada', 'Ainda não há número de páginas para calcular a lombada.', 'Espere a contagem do miolo terminar ou informe o número de páginas.')
    else if (m.lombada < LOMBADA_MINIMA && c.artePronta !== 'tudo') alerta('Lombada', `Com ${u(m.lombada)} a lombada fica sem texto: não há espaço seguro para o título.`, 'É o esperado em livros finos. Se a arte tiver texto na lombada, confirme com a gráfica.')
    if (destino === 'kdp') {
      const p = c.paginas || paginas
      if (p && p < 24) erro('Miolo', `A Amazon KDP imprime livros a partir de 24 páginas; este tem ${p}.`, 'Aumente o miolo ou use outro destino.')
      if (p > 828) erro('Miolo', `A Amazon KDP imprime brochuras de até 828 páginas; este tem ${p}.`, 'Divida o livro em volumes ou use outro destino.')
      if (c.formato === 'orelhas' || c.formato === 'sobrecapa') erro('Formato', 'A Amazon KDP não imprime capas com orelhas nem sobrecapas.', 'Mude o formato para capa comum, ou exporte para gráfica.')
      if (c.formato === 'dura') alerta('Formato', 'A capa dura do KDP tem medidas próprias (virada e lombada), diferentes das de uma gráfica comum.', 'Confira as medidas com a calculadora de capas do KDP antes de enviar e ajuste os valores da capa dura.')
    } else if (c.formato === 'dura' || c.formato === 'sobrecapa') alerta('Formato', 'As medidas da capa dura (sobra do cartão, lombada e virada) são valores de referência.', 'Peça o gabarito à gráfica e ajuste os três valores em “Formato e lombada”.')
    if (c.barras && c.isbn.trim() && !isbnValido(c.isbn)) alerta('Contracapa', 'O ISBN informado não confere (são 13 dígitos, e o último é um verificador).', 'Corrija o número como veio no registro do ISBN.')
    const of = livro.capaOficial?.impressa, v = livro.capaVersoes?.find(x => x.id === of)
    if (v && paginas && v.paginas !== (paginas + (paginas % 2)) && v.paginas !== paginas) alerta('Lombada', `A capa oficial foi aprovada com ${v.paginas} páginas (lombada de ${u(v.lombada)}); o miolo agora tem ${paginas}.`, 'Use “Rever com o miolo atual”, confira a prévia e aprove de novo.')
  }

  if (arte && c.imagemId) {
    // área que a arte cobre, em mm, e a escala com que ela é esticada para cobrir
    const [aw, ah, onde] = !impresso ? [m.larg, m.alt, 'Capa'] as const
      : c.artePronta === 'tudo' || (c.artePronta === 'nao' && c.imagemEm === 'aberta') ? [larguraAberta(m), m.alt + m.sangria * 2, 'Capa aberta'] as const
      : c.imagemEm === 'janela' && c.artePronta === 'nao' ? [m.larg * 0.6, m.larg * 0.6, 'Capa'] as const
      : [m.larg + (m.orelha ? 0 : m.sangria), m.alt + m.sangria * 2, 'Capa'] as const
    // com enquadramento, a escala é a que o autor escolheu, medida na área de corte
    const eq = c.imagemEm === 'janela' && c.artePronta === 'nao' ? undefined : c.enquadre
    const inteira = onde === 'Capa aberta'
    const [rw, rh] = inteira ? [larguraAberta({ ...m, sangria: 0 }), m.alt] : [m.larg, m.alt]
    const q = eq ? encaixe(eq, arte.w, arte.h, rw, rh, foraDe(c, inteira ? 'tudo' : 'frente')) : null
    const mmPorPx = q ? Math.max(q.kx, q.ky) : Math.max(aw / arte.w, ah / arte.h), dpi = Math.round(25.4 / mmPorPx)
    const ideal = `${Math.round(aw / 25.4 * 300).toLocaleString('pt-BR')} × ${Math.round(ah / 25.4 * 300).toLocaleString('pt-BR')} px`
    if (impresso && dpi < 150) erro(onde, `A arte fica com ${dpi} dpi neste tamanho: sai borrada na impressão.`, `Peça ao capista o arquivo em alta resolução (perto de ${ideal}, que dá 300 dpi).`)
    else if (impresso && dpi < 250) alerta(onde, `A arte fica com ${dpi} dpi neste tamanho; o ideal para impressão é 300.`, `Se puder, use um arquivo maior (perto de ${ideal}).`)
    else if (!impresso && arte.h < 1000) alerta('Capa', `A arte tem só ${arte.h} px de altura; nas lojas a capa pode ficar sem nitidez.`, 'Use uma imagem com pelo menos 1.600 px de largura.')
    if (q && eq) {
      const sl = (rw - arte.w * q.kx) / 2, sa = (rh - arte.h * q.ky) / 2
      if (eq.modo === 'preencher' && (q.ex > 2 || q.ey > 2)) alerta(onde, `No modo Preencher, a arte cobre a área toda e perde ${q.ex > 2 ? `${u(q.ex)} na largura` : ''}${q.ex > 2 && q.ey > 2 ? ' e ' : ''}${q.ey > 2 ? `${u(q.ey)} na altura` : ''}${impresso ? ', contando a sangria' : ''}.`, 'Arraste a arte na prévia para escolher o que fica, ou use Ajustar para ver a imagem inteira.')
      if (eq.modo === 'ajustar' && impresso) alerta(onde, sl > 1 || sa > 1 ? `No modo Ajustar, a arte aparece inteira e sobram faixas de ${u(Math.max(sl, sa))} ${sl > sa ? 'dos lados' : 'em cima e embaixo'}, na cor escolhida; a sangria também fica nessa cor.` : 'No modo Ajustar, a arte termina exatamente no corte: a sangria fica na cor de fundo.', 'Se a arte foi feita com sangria ou deve cobrir tudo, use Preencher. Se as faixas são intencionais, escolha a cor delas.')
    } else if (c.artePronta !== 'nao' && impresso) {
      const cl = arte.w * mmPorPx - aw, ca = arte.h * mmPorPx - ah
      if (cl > 2) alerta(onde, `A proporção da arte é diferente da área: ${u(cl / 2)} serão cortados de cada lado.`, `A arte deveria ter ${u(aw)} × ${u(ah)}, já com a sangria. Confira se nada importante fica na borda.`)
      if (ca > 2) alerta(onde, `A proporção da arte é diferente da área: ${u(ca / 2)} serão cortados em cima e embaixo.`, `A arte deveria ter ${u(aw)} × ${u(ah)}, já com a sangria. Confira se nada importante fica na borda.`)
    }
    if (c.artePronta === 'tudo' && impresso && c.barras) alerta('Contracapa', 'A área branca do código de barras será desenhada por cima da arte pronta.', 'Se a arte já reserva esse espaço, desmarque a opção do código de barras.')
  }
  // o texto pode ler bem numa ponta do degradê e sumir na outra
  if (c.degrade && c.artePronta === 'nao' && (!c.imagemId || c.imagemEm === 'janela') && Math.min(contraste(c.tinta, c.degrade.cor) ?? 21, contraste(c.tinta, c.fundo) ?? 21) < 3) alerta('Capa', 'A cor do texto se confunde com uma das cores do degradê.', 'Mude a cor do texto ou a cor final do degradê até o título ler bem de ponta a ponta.')
  if (c.artePronta !== 'nao' && !c.imagemId) erro('Arte', 'Você escolheu usar a arte de um capista, mas ainda não enviou o arquivo.', 'Envie a arte em “Arte”, ou volte para um modelo.')
  if (c.imagemId && c.artePronta !== 'nao' && !c.creditoArte.trim()) alerta('Arte', 'A arte está sem crédito.', 'Anote quem fez a capa e a licença de uso: você responde pelas permissões.')
  if (impresso) for (const n of notas) r.push({ nivel: 'alerta', ...n })
  return r
}

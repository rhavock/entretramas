// PDF do miolo, desenhado a partir da mesma medição que a tela usa: cada palavra vai para a página
// e a posição em que aparece na prévia, com as mesmas quebras, margens e numeração.
import { fonteGuardada } from './fontesLocais'
import { camadasDe } from './ilustracoes'
import { LineCapStyle, PDFDocument, concatTransformationMatrix, degrees, grayscale, popGraphicsState, pushGraphicsState, rgb, setCharacterSpacing, setLineJoin, type Color, type PDFFont, type PDFImage, type PDFPage } from 'pdf-lib'
import type { Livro } from './types'
import { arteDaBiblioteca, comVersos, fonteTitulo, geoDe, NUM_PT, margensDe, nomeFonte, numeroCap, ORNAMENTOS, ORN_H, ORN_W, paginaDe, SANGRIA_MM, SEP_H, separadorProprio } from './pagina'
import { corDaPagina, corDoPapel, lerCor, papelDe, type PapelTexto } from './coresPagina'
import { assentarSoltos, paginar } from './paginar'
import { cortar, focoDe, rotacaoDe } from './recorteImagem'
import { prontaPara } from './imagemArquivo'
import { folhasDoMapa } from './mapaPagina'
import { fontesNoTexto, margemDe, medirLivro, montar, naPagina } from './medir'
import { arranjoDe, giroDe } from './textoCurvo'
import { SEGURANCA_MM, type ArteVista } from './perfisImpressao'

import litN from '@fontsource/literata/files/literata-latin-400-normal.woff?url'
import litB from '@fontsource/literata/files/literata-latin-700-normal.woff?url'
import litI from '@fontsource/literata/files/literata-latin-400-italic.woff?url'
import litBI from '@fontsource/literata/files/literata-latin-700-italic.woff?url'
import ebN from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff?url'
import ebB from '@fontsource/eb-garamond/files/eb-garamond-latin-700-normal.woff?url'
import ebI from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff?url'
import ebBI from '@fontsource/eb-garamond/files/eb-garamond-latin-700-italic.woff?url'
import arN from '@fontsource/arimo/files/arimo-latin-400-normal.woff?url'
import arB from '@fontsource/arimo/files/arimo-latin-700-normal.woff?url'
import arI from '@fontsource/arimo/files/arimo-latin-400-italic.woff?url'
import arBI from '@fontsource/arimo/files/arimo-latin-700-italic.woff?url'
import tiN from '@fontsource/tinos/files/tinos-latin-400-normal.woff?url'
import tiB from '@fontsource/tinos/files/tinos-latin-700-normal.woff?url'
import tiI from '@fontsource/tinos/files/tinos-latin-400-italic.woff?url'
import tiBI from '@fontsource/tinos/files/tinos-latin-700-italic.woff?url'
import cuN from '@fontsource/cousine/files/cousine-latin-400-normal.woff?url'
import cuB from '@fontsource/cousine/files/cousine-latin-700-normal.woff?url'
import cuI from '@fontsource/cousine/files/cousine-latin-400-italic.woff?url'
import cuBI from '@fontsource/cousine/files/cousine-latin-700-italic.woff?url'
import geN from '@fontsource/gelasio/files/gelasio-latin-400-normal.woff?url'
import geB from '@fontsource/gelasio/files/gelasio-latin-700-normal.woff?url'
import geI from '@fontsource/gelasio/files/gelasio-latin-400-italic.woff?url'
import geBI from '@fontsource/gelasio/files/gelasio-latin-700-italic.woff?url'
import caN from '@fontsource/carlito/files/carlito-latin-400-normal.woff?url'
import caB from '@fontsource/carlito/files/carlito-latin-700-normal.woff?url'
import caI from '@fontsource/carlito/files/carlito-latin-400-italic.woff?url'
import caBI from '@fontsource/carlito/files/carlito-latin-700-italic.woff?url'
import cdN from '@fontsource/caladea/files/caladea-latin-400-normal.woff?url'
import cdB from '@fontsource/caladea/files/caladea-latin-700-normal.woff?url'
import cdI from '@fontsource/caladea/files/caladea-latin-400-italic.woff?url'
import cdBI from '@fontsource/caladea/files/caladea-latin-700-italic.woff?url'
import coN from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-normal.woff?url'
import coB from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff?url'
import coI from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-400-italic.woff?url'
import coBI from '@fontsource/cormorant-garamond/files/cormorant-garamond-latin-700-italic.woff?url'

type Variante = 'n' | 'b' | 'i' | 'bi'
export const EMBUTIDAS: Record<string, Record<Variante, string>> = {
  literata: { n: litN, b: litB, i: litI, bi: litBI },
  'eb garamond': { n: ebN, b: ebB, i: ebI, bi: ebBI },
  'cormorant garamond': { n: coN, b: coB, i: coI, bi: coBI },
  // equivalentes livres de fontes do Word e do Windows, com as mesmas medidas (não aparecem na lista de fontes do livro)
  carlito: { n: caN, b: caB, i: caI, bi: caBI },
  caladea: { n: cdN, b: cdB, i: cdI, bi: cdBI },
  arimo: { n: arN, b: arB, i: arI, bi: arBI },
  tinos: { n: tiN, b: tiB, i: tiI, bi: tiBI },
  cousine: { n: cuN, b: cuB, i: cuI, bi: cuBI },
  gelasio: { n: geN, b: geB, i: geI, bi: geBI },
}
/**
 * Fontes da Microsoft e da Apple que não podem ser distribuídas, mas têm substituta livre desenhada com as mesmas larguras
 * de letra: o texto sai igualzinho ao da tela, linha por linha. Sem isso o PDF guardaria só o nome de uma fonte padrão, e
 * cada leitor desenharia à sua maneira — no visualizador do Chrome, por exemplo, com o traço bem mais escuro.
 */
export const EQUIVALENTES: Record<string, string> = {
  calibri: 'carlito', cambria: 'caladea', georgia: 'gelasio',
  arial: 'arimo', helvetica: 'arimo', 'liberation sans': 'arimo',
  'times new roman': 'tinos', times: 'tinos', 'liberation serif': 'tinos',
  'courier new': 'cousine', courier: 'cousine', monospace: 'cousine',
}
/** Quando a fonte pedida não existe aqui nem tem equivalente: a do mesmo feitio que vai dentro do arquivo. */
export const FAMILIA_PADRAO: Record<'serif' | 'sans' | 'mono', string> = { serif: 'tinos', sans: 'arimo', mono: 'cousine' }

export { SANGRIA_MM }
const PT = 0.75 // pontos por px de tela
const MM = 72 / 25.4

/** Abre um arquivo WOFF (tabelas comprimidas) e devolve a fonte TrueType/OpenType que ele embrulha. */
export async function woffParaSfnt(bytes: ArrayBuffer): Promise<Uint8Array> {
  const v = new DataView(bytes)
  if (v.getUint32(0) !== 0x774f4646) return new Uint8Array(bytes)
  const n = v.getUint16(12)
  const tabelas: { tag: number; soma: number; dados: Uint8Array }[] = []
  for (let i = 0; i < n; i++) {
    const p = 44 + i * 20
    const off = v.getUint32(p + 4), comp = v.getUint32(p + 8), orig = v.getUint32(p + 12)
    let dados = new Uint8Array(bytes, off, comp)
    if (comp < orig) dados = new Uint8Array(await new Response(new Blob([dados]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer())
    tabelas.push({ tag: v.getUint32(p), soma: v.getUint32(p + 16), dados })
  }
  const total = 12 + n * 16 + tabelas.reduce((s, t) => s + ((t.dados.length + 3) & ~3), 0)
  const saida = new Uint8Array(total), o = new DataView(saida.buffer)
  const pot = 2 ** Math.floor(Math.log2(n))
  o.setUint32(0, v.getUint32(4)); o.setUint16(4, n); o.setUint16(6, pot * 16); o.setUint16(8, Math.log2(pot)); o.setUint16(10, n * 16 - pot * 16)
  let pos = 12 + n * 16
  tabelas.forEach((t, i) => {
    const p = 12 + i * 16
    o.setUint32(p, t.tag); o.setUint32(p + 4, t.soma); o.setUint32(p + 8, pos); o.setUint32(p + 12, t.dados.length)
    saida.set(t.dados, pos)
    pos += (t.dados.length + 3) & ~3
  })
  return saida
}

// As ligaduras (fi, fl, ff…) ficam desligadas: o PDF só guarda a largura das letras que têm código próprio, e a letra
// ligada saía com uma largura errada, abrindo um vão no meio da palavra ("fi m", "crucifi cado"). A folha na tela faz o mesmo.
const SEM_LIGADURAS = { liga: false, clig: false, dlig: false, hlig: false, calt: false, rlig: false }
interface Estilo { fam: string; px: number; b: boolean; i: boolean; u: boolean; s: boolean; css: string; cor: Color; /** espaço entre as letras, em px */ esp: number; /** título, subtítulo ou corpo: diz qual cor da página o trecho segue */ papel: PapelTexto }

/** Frase para a mensagem final quando alguma fonte escolhida não pôde ir dentro do PDF. */
export const avisoFontes = (fontes: string[], _grafica: boolean) => !fontes.length ? '' : `. Atenção: ${fontes.join(', ')} não ${fontes.length > 1 ? 'puderam ser lidas' : 'pôde ser lida'} deste computador e ${fontes.length > 1 ? 'saíram' : 'saiu'} numa fonte livre do mesmo feitio, embutida no arquivo. Para a fonte ir de verdade no PDF, use “Escolher os arquivos da fonte”, acima do botão de exportar; o DOCX leva sempre o nome exato da fonte`
/**
 * Gera o PDF do miolo. Com `grafica`, o arquivo é preparado no padrão PDF/X-4: texto preto só na tinta preta,
 * todas as fontes embutidas, caixas de corte e de sangria e a condição de impressão declarada (ver pdfx.ts).
 */
/** A figura tem cor de verdade, ou é só preto, branco e cinza? */
const comCor = new Map<string, Promise<boolean>>()
function temCor(src: string): Promise<boolean> {
  let p = comCor.get(src)
  if (!p) {
    if (comCor.size > 60) comCor.clear()
    comCor.set(src, p = new Promise(ok => {
      const i = new Image()
      i.onerror = () => ok(false)
      i.onload = () => {
        try {
          const c = document.createElement('canvas'); c.width = c.height = 64
          const g = c.getContext('2d', { willReadFrequently: true })!
          g.fillStyle = '#fff'; g.fillRect(0, 0, 64, 64); g.drawImage(i, 0, 0, 64, 64)
          const d = g.getImageData(0, 0, 64, 64).data
          let n = 0
          for (let k = 0; k < d.length; k += 4) if (Math.max(d[k], d[k + 1], d[k + 2]) - Math.min(d[k], d[k + 1], d[k + 2]) > 24) n++
          ok(n > 4)
        } catch { ok(false) }
      }
      i.src = src
    }))
  }
  return p
}

/**
 * `plataforma`: o arquivo de uma plataforma de impressão. A sangria sai sem marcas de corte, a arte que chega à borda é
 * levada até o fim dela, as caixas de corte vão em cada página e o texto preto sai só na tinta preta.
 */
export async function gerarPdf(livro: Livro, sangria: boolean, grafica = false, plataforma = false): Promise<{ bytes: Uint8Array; paginas: number; substituidas: string[]; /** letras que nenhuma das fontes do arquivo tem: saíram como “?” */ perdidas: string[]; /** figuras que não puderam ser desenhadas */ semFigura: number; /** só para as plataformas: o que a arte pede da impressão */ arte: ArteVista }> {
  const pg = paginaDe(livro), g = geoDe(pg)
  // Fontes que o Entretramas não traz embutidas (Times New Roman, Arial, Georgia…): quando o navegador deixa, são
  // lidas do próprio computador do autor e vão dentro do PDF. O pedido vem antes da medição, enquanto o clique ainda vale. Sem isso, saem na fonte padrão equivalente do PDF.
  const fora = [...new Set([pg.fonte, fonteTitulo(pg), ...livro.capitulos.map(c => c.tit?.fonte ?? ''), ...fontesNoTexto(livro)])].filter(f => f && !EMBUTIDAS[f.toLowerCase()] && !EQUIVALENTES[f.toLowerCase()])
  let locais: { family: string; style: string; blob(): Promise<Blob> }[] = []
  if (fora.length && 'queryLocalFonts' in window) {
    try { locais = await (window as unknown as { queryLocalFonts(): Promise<typeof locais> }).queryLocalFonts() } catch { /* o autor não deixou: segue com a fonte padrão */ }
  }
  const medida = await medirLivro(livro)
  if (!medida) throw new Error('medição interrompida')
  const off = sangria ? SANGRIA_MM * MM : 0
  const W = g.W * PT + off * 2, H = g.H * PT + off * 2
  const pdf = await PDFDocument.create()
  pdf.setTitle(livro.titulo)
  if (livro.autor) pdf.setAuthor(livro.autor)
  const cinza = grafica || plataforma
  const preto: Color = cinza ? grayscale(0) : rgb(0, 0, 0)
  // só o que o autor coloriu leva cor; o resto (texto, títulos) sai preto puro, como sempre saiu
  const corDe = (css: string): Color => { const h = lerCor(css); const m = h ? ['', String(h[0]), String(h[1]), String(h[2])] : /rgba?\((\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(css); if (!m) return preto; if (cinza && m[1] === m[2] && m[2] === m[3]) return grayscale(+m[1] / 255); return rgb(+m[1] / 255, +m[2] / 255, +m[3] / 255) }

  const local = async (fam: string, b: boolean, i: boolean): Promise<Uint8Array | null> => {
    // primeiro, o arquivo que o autor apontou e ficou guardado neste aparelho
    const guardada = await fonteGuardada(fam, b && i ? 'bi' : b ? 'b' : i ? 'i' : 'n').catch(() => null)
    if (guardada) return guardada
    const doNome = locais.filter(f => f.family.toLowerCase() === fam.toLowerCase())
    const quer = (s: string) => /bold|negrito/i.test(s) === b && /italic|oblique|itálico/i.test(s) === i
    const achada = doNome.find(f => quer(f.style))
    if (!achada) return null
    try {
      const bytes = new Uint8Array(await (await achada.blob()).arrayBuffer()), v = new DataView(bytes.buffer)
      const assin = v.getUint32(0)
      // só arquivos de uma fonte (TrueType ou OpenType); coleções ficam de fora
      if (assin !== 0x00010000 && assin !== 0x4f54544f && assin !== 0x74727565) return null
      // respeita a licença gravada na fonte: se ela proíbe embutir, não vai
      for (let t = 0, n = v.getUint16(4); t < n; t++) {
        const o = 12 + t * 16
        if (v.getUint32(o) === 0x4f532f32 && (v.getUint16(v.getUint32(o + 8) + 8) & 0x0002)) return null
      }
      return bytes
    } catch { return null }
  }

  // fontes, carregadas só quando alguma palavra as usa
  const fontes = new Map<string, Promise<{ f: PDFFont; tem: Set<number> }>>()
  let comFontkit = false
  /** fontes pedidas no texto que não vão embutidas: saem na fonte padrão equivalente */
  const substituidas = new Set<string>()
  /** deslocamento horizontal da coluna de texto na página física n (0 = a primeira): nas margens espelhadas, as pares trocam de lado */
  const desloc = (n: number) => (margensDe(n + 1, pg).esq - pg.esq) * MM
  const fonte = (fam: string, b: boolean, i: boolean) => {
    const v: Variante = b && i ? 'bi' : b ? 'b' : i ? 'i' : 'n'
    const nome = fam.toLowerCase()
    const generica = /arial|helvet|calibri|verdana|tahoma|segoe|aptos|sans/.test(nome) ? 'sans' : /courier|mono|consolas/.test(nome) ? 'mono' : 'serif'
    // Toda fonte vai dentro do arquivo: a do livro, a equivalente livre de mesma medida, ou a do mesmo feitio. Assim o PDF
    // se desenha igual em qualquer leitor e serve para gráfica.
    const equiv = EQUIVALENTES[nome] ?? ''
    const embutida = EMBUTIDAS[nome] ? nome : equiv || FAMILIA_PADRAO[generica]
    const chave = (EMBUTIDAS[nome] ? nome : 'pc:' + nome) + '|' + v
    let p = fontes.get(chave)
    if (!p) {
      p = (async () => {
        let f: PDFFont
        const doPc = EMBUTIDAS[nome] ? null : await local(fam, b, i)
        const url = doPc ? undefined : EMBUTIDAS[embutida]?.[v]
        if (doPc || url) {
          if (!comFontkit) { pdf.registerFontkit((await import('@pdf-lib/fontkit')).default as any); comFontkit = true }
          try { f = await pdf.embedFont(doPc ?? await woffParaSfnt(await (await fetch(url!)).arrayBuffer()), { features: SEM_LIGADURAS }) }
          catch (e) { if (!doPc) throw e; substituidas.add(fam); f = await pdf.embedFont(await woffParaSfnt(await (await fetch(EMBUTIDAS[embutida][v])).arrayBuffer()), { features: SEM_LIGADURAS }) }
          if (!doPc && !EMBUTIDAS[nome] && !equiv) substituidas.add(fam)
        } else { substituidas.add(fam); f = await pdf.embedFont(await woffParaSfnt(await (await fetch(EMBUTIDAS[embutida][v])).arrayBuffer()), { features: SEM_LIGADURAS }) }
        return { f, tem: new Set(f.getCharacterSet()) }
      })()
      fontes.set(chave, p)
    }
    return p
  }

  const paginas: PDFPage[] = []
  // A cor da página é pintada no nascimento dela, antes de qualquer conteúdo: pintar depois cobriria
  // o que já foi escrito. Quando um capítulo começa no meio da página de outro — o que só acontece
  // sem "capítulo em página nova" —, a página já existe e guarda a cor de quem a abriu: uma página,
  // uma cor.
  const pagina = (n: number, fundo?: string) => {
    while (paginas.length <= n) {
      const nova = pdf.addPage([W, H])
      paginas.push(nova)
      const c = fundo && paginas.length - 1 === n ? lerCor(fundo) : null
      if (c && Math.min(...c) < 250) {
        vista.borda.add(n + 1)
        if (Math.max(...c) - Math.min(...c) > 12) vista.cor.add(n + 1)
        if (c[0] * 0.299 + c[1] * 0.587 + c[2] * 0.114 < 90) vista.escuras.add(n + 1)
      }
      if (fundo && paginas.length - 1 === n) nova.drawRectangle({ x: 0, y: 0, width: W, height: H, color: corDe(fundo) })
    }
    return paginas[n]
  }
  let semFigura = 0
  // ----- o que a arte pede da impressão, anotado enquanto se desenha -----
  const vista = { borda: new Set<number>(), giradas: new Set<number>(), perto: new Set<number>(), cortado: new Set<number>(), cor: new Set<number>(), escuras: new Set<number>() }, baixas: ArteVista['baixas'] = []
  const Wc = W - off * 2, Hc = H - off * 2, SEG = SEGURANCA_MM * MM, TOQUE = 1.5
  /** uma cor de letra que não é cinza nem quase preta: um azul muito escuro sai preto no papel */
  const corCss = (c: Color) => plataforma && c.type === 'RGB' && Math.max(c.red, c.green, c.blue) - Math.min(c.red, c.green, c.blue) > 0.05 && c.red * 0.299 + c.green * 0.587 + c.blue * 0.114 > 0.16
  const nPag = (p: PDFPage) => paginas.indexOf(p) + 1
  const colorida = (css: string) => { const c = lerCor(css); return !!c && Math.max(...c) - Math.min(...c) > 12 }
  /** Anota onde a caixa está em relação ao corte e, com sangria de plataforma, leva até o fim dela o lado que chega à borda. */
  const naBorda = (d: { p: PDFPage; x: number; y: number }, w: number, h: number, girada = false) => {
    const l = d.x - off, b = d.y - off, r = l + w, t = b + h, n = nPag(d.p), S = SANGRIA_MM * MM
    const lados = [l <= TOQUE, b <= TOQUE, r >= Wc - TOQUE, t >= Hc - TOQUE], fim = { x: d.x, y: d.y, w, h, mudou: false }
    if (!plataforma || r <= 0 || l >= Wc || t <= 0 || b >= Hc) return fim
    if (lados.includes(true)) (girada ? vista.giradas : vista.borda).add(n)
    else if (l < SEG || b < SEG || r > Wc - SEG || t > Hc - SEG) vista.perto.add(n)
    if (!sangria || girada || !lados.includes(true)) return fim
    const nl = lados[0] ? Math.min(l, -S) : l, nb = lados[1] ? Math.min(b, -S) : b, nr = lados[2] ? Math.max(r, Wc + S) : r, nt = lados[3] ? Math.max(t, Hc + S) : t
    return { x: nl + off, y: nb + off, w: nr - nl, h: nt - nb, mudou: nl !== l || nb !== b || nr !== r || nt !== t }
  }
  const textoEm = (p: PDFPage, x: number, y: number, w: number, size: number) => {
    if (!plataforma) return
    const l = x - off, b = y - off - size * 0.2, r = l + w, t = y - off + size * 0.7, n = nPag(p)
    if (l < -1 || b < -1 || r > Wc + 1 || t > Hc + 1) vista.cortado.add(n)
    else if (l < SEG || b < SEG || r > Wc - SEG || t > Hc - SEG) vista.perto.add(n)
  }
  const perdidas = new Set<string>()
  const imagens = new Map<string, Promise<PDFImage | null>>()
  const imagem = (src: string) => {
    let p = imagens.get(src)
    if (!p) {
      p = (async () => {
        // o PDF só guarda PNG e JPEG: as outras (GIF, WebP, SVG) são convertidas antes, em vez de sumirem
        const im = await prontaPara(src, ['png', 'jpg'])
        try { if (im) return im.ext === 'png' ? await pdf.embedPng(im.bytes) : await pdf.embedJpg(im.bytes) } catch { /* conta como figura perdida */ }
        semFigura++
        return null
      })()
      imagens.set(src, p)
    }
    return p
  }

  for (let c = 0; c < livro.capitulos.length; c++) {
    const cap = livro.capitulos[c], med = medida.caps[c]
    if (cap.mapa) {
      for (const [k, f] of folhasDoMapa(cap.mapa, pg, livro, med.pagina).entries()) {
        const p = pagina(med.pagina - 1 + k, corDaPagina(livro.cores, cap.id, k)?.fundo), fig = await imagem(f.src), n = med.pagina + k
        if (!fig) continue
        p.drawImage(fig, { x: off + f.x * PT, y: H - off - (f.y + f.h) * PT, width: f.w * PT, height: f.h * PT })
        if (f.sangra) vista.borda.add(n)
        else if (Math.min(f.x, f.y, g.W - f.x - f.w, g.H - f.y - f.h) * PT < SEG - 0.1) vista.perto.add(n)
        if (plataforma && await temCor(f.src)) vista.cor.add(n)
      }
      continue
    }
    const { folha, raiz, desmontar } = montar({ ...cap, html: med.html ?? cap.html }, pg, numeroCap(livro, cap.id))
    try {
      const cortes = paginar(raiz, g.util, med.inicio, pg.viuvas, comVersos(pg, cap)), { tops } = cortes
      assentarSoltos(raiz, cortes, g)
      /** a cor própria da k-ésima página deste capítulo, quando o autor escolheu uma */
      const corPg = (k: number) => corDaPagina(livro.cores, cap.id, k)
      /** a tinta do texto nesta página: a escolhida pelo autor, ou o preto de sempre */
      const tinta = (k: number, papel: PapelTexto = 'texto') => { const t = corDoPapel(corPg(k), papel); return t ? corDe(t) : preto }
      const cx = folha.getBoundingClientRect().left, cy = raiz.getBoundingClientRect().top
      /** página do capítulo (0 = a primeira) em que está a altura y, medida a partir do topo do texto */
      /** enquanto se desenha um elemento girado ou curvado, tudo dele vai para a página em que está o seu meio */
      let presa: number | null = null
      /** dentro de uma peça girada as medidas são de antes do giro: não servem para saber se o texto está perto da borda */
      let torta = false
      const qual = (y: number) => { if (presa !== null) return presa; let k = 0; while (k + 1 < tops.length && tops[k + 1] <= y) k++; return k }
      /** converte um ponto da medição para a página e as coordenadas do PDF */
      const ponto = (x: number, y: number, k: number) => ({ p: pagina(med.pagina - 1 + k, corPg(k)?.fundo), x: off + desloc(med.pagina - 1 + k) + (x - cx) * PT, y: H - off - (g.sup + (y - cy - tops[k])) * PT })
      for (let k = 0; k < tops.length; k++) pagina(med.pagina - 1 + k, corPg(k)?.fundo)

      const estilos = new WeakMap<Element, Estilo>()
      const estiloDe = (el: Element): Estilo => {
        let e = estilos.get(el)
        if (!e) {
          const cs = getComputedStyle(el)
          e = { fam: nomeFonte(cs.fontFamily), px: parseFloat(cs.fontSize), esp: parseFloat(cs.letterSpacing) || 0, b: (parseInt(cs.fontWeight) || 400) >= 600, i: cs.fontStyle !== 'normal', u: !!el.closest('u, a[href]'), s: !!el.closest('s, del, strike'), cor: el.closest('span[style*="color"]') ? corDe(cs.color) : preto, papel: papelDe(el), css: `font-family:${cs.fontFamily};font-size:${cs.fontSize};font-weight:${cs.fontWeight};font-style:${cs.fontStyle}` }
          estilos.set(el, e)
        }
        return e
      }
      // distância do topo da caixa do texto até a linha de base, por estilo de letra
      const bases = new Map<string, number>()
      const faixa = document.createRange()
      const baseDe = (e: Estilo) => {
        let d = bases.get(e.css)
        if (d === undefined) {
          const s = document.createElement('span')
          s.style.cssText = e.css + ';position:absolute;visibility:hidden;white-space:nowrap;line-height:normal'
          s.textContent = 'x'
          const marca = document.createElement('i')
          marca.style.cssText = 'display:inline-block;width:0;height:0'
          s.append(marca)
          folha.append(s)
          faixa.selectNodeContents(s.firstChild!)
          d = marca.getBoundingClientRect().top - faixa.getBoundingClientRect().top
          s.remove()
          bases.set(e.css, d)
        }
        return d
      }

      const escrever = async (t: string, r: DOMRect, e: Estilo) => {
        const { f, tem } = await fonte(e.fam, e.b, e.i)
        const s = [...t.replace(/\u00ad/g, '')].map(ch => (tem.has(ch.codePointAt(0)!) ? ch : /[\s\p{C}]/u.test(ch) && ch.length === 1 ? ' ' : (perdidas.add(ch), '?'))).join('')
        const k = qual((r.top + r.bottom) / 2 - cy)
        const d = ponto(r.left, r.top + baseDe(e), k)
        const size = e.px * PT
        // Cada palavra vai no lugar e na largura que tem na tela. Quando a fonte do PDF nao e a mesma que o navegador
        // mediu (a do autor nao pode ir embutida, ou as letras tem largura um pouco diferente), a palavra sai apertada
        // ou folgada o tanto que falta para caber no espaco dela: sem isso, uma fonte mais larga empurra cada palavra
        // por cima da seguinte e o texto sai com palavras grudadas.
        const medida = r.width * PT
        if (!torta) textoEm(d.p, d.x, d.y, medida, size)
        if (plataforma && e.cor === preto ? colorida(corDoPapel(corPg(k), e.papel) ?? '') : corCss(e.cor)) vista.cor.add(nPag(d.p))
        // o espaço pedido entre as letras não é folga a preencher esticando: sai como espaço, e a letra fica como é (RN03)
        const esp = e.esp * PT, vaos = esp * [...s].length
        let larg = 0
        try { larg = f.widthOfTextAtSize(s, size) } catch { /* letra que a fonte nao sabe medir: fica como esta */ }
        const ajuste = larg > 0.1 && medida - vaos > 0.1 ? Math.min(2, Math.max(0.5, (medida - vaos) / larg)) : 1
        const encaixar = Math.abs(ajuste - 1) > 0.002
        if (esp) d.p.pushOperators(pushGraphicsState(), setCharacterSpacing(esp / ajuste))
        if (encaixar) d.p.pushOperators(pushGraphicsState(), concatTransformationMatrix(ajuste, 0, 0, 1, d.x * (1 - ajuste), 0))
        d.p.drawText(s, { x: d.x, y: d.y, size, font: f, color: e.cor === preto ? tinta(k, e.papel) : e.cor })
        if (encaixar) d.p.pushOperators(popGraphicsState())
        if (esp) d.p.pushOperators(popGraphicsState())
        if (e.u) d.p.drawLine({ start: { x: d.x, y: d.y - size * 0.12 }, end: { x: d.x + medida, y: d.y - size * 0.12 }, thickness: size * 0.05, color: e.cor === preto ? tinta(k, e.papel) : e.cor })
        if (e.s) d.p.drawLine({ start: { x: d.x, y: d.y + size * 0.24 }, end: { x: d.x + medida, y: d.y + size * 0.24 }, thickness: size * 0.05, color: e.cor === preto ? tinta(k, e.papel) : e.cor })
      }

      /**
       * Desenha a caixa e o traço de um elemento, quando ele tem. Só a caixa: o texto de dentro sai no
       * percurso do texto, como todo o resto — é por isso que uma caixa de texto não precisou ensinar
       * nada novo ao gerador de PDF.
       */
      const fundoDe = (el: HTMLElement) => {
        const r = el.getBoundingClientRect()
        if (!r.width || !r.height) return
        const cs = getComputedStyle(el)
        const temFundo = !!el.getAttribute('data-fundo')
        const temBorda = !!el.getAttribute('data-borda')
        if (!temFundo && !temBorda) return
        const d = ponto(r.left, r.bottom, qual((r.top + r.bottom) / 2 - cy)), a = naBorda(d, r.width * PT, r.height * PT, torta)
        if (plataforma && ((temFundo && colorida(cs.backgroundColor)) || (temBorda && colorida(cs.borderTopColor)))) vista.cor.add(nPag(d.p))
        d.p.drawRectangle({
          x: a.x, y: a.y, width: a.w, height: a.h,
          ...(temFundo ? { color: corDe(cs.backgroundColor) } : {}),
          ...(temBorda ? { borderColor: corDe(cs.borderTopColor), borderWidth: (parseFloat(cs.borderTopWidth) || 1) * PT } : {}),
        })
      }

      /**
       * O percurso do texto, com um filtro: a ordem das camadas (RF09) exige desenhar primeiro o que
       * está atrás, depois o texto do fluxo e por último o que a pessoa pôs à frente dele. Num PDF não
       * existe empilhamento — existe ordem de desenho, e o último a ser desenhado é o que se vê.
       */
      const percorrerTexto = async (aceitar: (pai: HTMLElement) => boolean, onde: HTMLElement = folha) => {
      const tw = document.createTreeWalker(onde, NodeFilter.SHOW_TEXT)
      for (let n: Node | null; (n = tw.nextNode());) {
        const pai = n.parentElement
        const txt = n.textContent ?? ''
        if (!pai || !txt.trim() || pai.closest('[data-sem-pdf]') || !aceitar(pai)) continue
        const e = estiloDe(pai)
        for (const m of txt.matchAll(/\S+/g)) {
          faixa.setStart(n, m.index)
          faixa.setEnd(n, m.index + m[0].length)
          const rs = [...faixa.getClientRects()].filter(r => r.width > 0)
          if (rs.length === 1) { await escrever(m[0], rs[0], e); continue }
          // palavra partida entre duas linhas: desenha cada pedaço na sua
          let pedaco = '', caixa: DOMRect | null = null, ini = m.index, mole = false
          for (let i = m.index; i <= m.index + m[0].length; i++) {
            // o hífen opcional não tem desenho próprio: só marca onde a palavra pode partir
            if (txt[i] === '­' && i < m.index + m[0].length) { mole = true; continue }
            let r: DOMRect | null = null
            // a letra que abre a linha nova também tem uma caixa vazia no fim da anterior: vale a última caixa com largura
            if (i < m.index + m[0].length) { faixa.setStart(n, i); faixa.setEnd(n, i + 1); r = [...faixa.getClientRects()].filter(q => q.width > 0).at(-1) ?? faixa.getBoundingClientRect() }
            if (!r || (caixa && Math.abs(r.top - caixa.top) > 2)) {
              if (pedaco && caixa) {
                // a palavra foi partida no fim da linha (hifenização automática ou hífen opcional): o hífen só existe no desenho da tela
                const partida = !!r && /\p{L}$/u.test(pedaco) && /\p{L}/u.test(txt[i] ?? '') && (mole || pg.hifenizar)
                faixa.setStart(n, ini); faixa.setEnd(n, i)
                const topo = caixa.top
                await escrever(pedaco + (partida ? '-' : ''), [...faixa.getClientRects()].filter(q => q.width > 0 && Math.abs(q.top - topo) < 2).sort((x, y) => y.width - x.width)[0] ?? caixa, e)
              }
              pedaco = ''; ini = i; caixa = null
            }
            mole = false
            if (r) { pedaco += txt[i]; caixa ??= r }
          }
        }
      }
      }

      /**
       * O texto curvado: cada letra no lugar e no ângulo em que a tela a mostra, porque a lista de posições é a mesma.
       * Sai como letra da fonte, e não como figura, e por isso continua nítido em qualquer ampliação (RF12).
       */
      const curvado = async (el: HTMLElement) => {
        const a = arranjoDe(el), svg = el.querySelector(':scope > svg.cx-curva')
        if (!a || !svg) return
        const r = svg.getBoundingClientRect(), k = qual((r.top + r.bottom) / 2 - cy)
        for (const g of a.glifos) {
          const e = estiloDe(g.de), { f, tem } = await fonte(e.fam, e.b, e.i), size = e.px * PT
          const s = [...g.t].map(ch => (tem.has(ch.codePointAt(0)!) ? ch : (perdidas.add(ch), '?'))).join('')
          const t = -g.ang * Math.PI / 180, cos = Math.cos(t), sen = Math.sin(t), d = ponto(r.left + g.x, r.top + g.y, k), cor = e.cor === preto ? tinta(k, e.papel) : e.cor
          let larg = g.so * PT
          try { larg = f.widthOfTextAtSize(s, size) } catch { /* sem medida, vale a da tela */ }
          // com outra fonte no lugar, a letra fica no meio do espaço da original, em vez de ser esticada
          const folga = (g.so * PT - larg) / 2
          if (g.t.trim() && !torta) textoEm(d.p, d.x, d.y, 0, 0)
          if (corCss(cor)) vista.cor.add(nPag(d.p))
          if (g.t.trim()) d.p.drawText(s, { x: d.x + folga * cos, y: d.y + folga * sen, size, font: f, color: cor, rotate: degrees(-g.ang) })
          for (const [liga, h] of [[g.u, -0.12], [g.s, 0.24]] as const) if (liga) {
            const de = { x: d.x - size * h * sen, y: d.y + size * h * cos }
            d.p.drawLine({ start: de, end: { x: de.x + g.larg * PT * cos, y: de.y + g.larg * PT * sen }, thickness: size * 0.05, color: cor })
          }
        }
      }

      // Uma peça à parte é o que a tela empilha sozinho: o que está fixado na página e o que gira ou se curva. Cada uma
      // é desenhada inteira — fundo, texto, figuras de dentro —, na ordem em que a tela as empilha. Num PDF o último a
      // ser desenhado é o que se vê, e desenhar primeiro todos os textos deixava uma foto cobrir a palavra posta sobre ela.
      const PECA = '[data-ancora=pagina], [data-caixa][data-giro], [data-caixa].curvada'
      const pecaDe = (el: Element) => el.closest<HTMLElement>(PECA)
      const camadaDe = (el: Element) => (el.getAttribute('data-ancora') === 'pagina' ? { atras: 0, frente: 3 }[el.getAttribute('data-camada') ?? ''] ?? 2 : 1) + (el.getAttribute('data-ancora') === 'pagina' ? Number(el.getAttribute('data-ordem')) || 0 : 0)
      const pecasDe = (dona: HTMLElement | null) => [...(dona ?? folha).querySelectorAll<HTMLElement>(PECA)].filter(el => (el.parentElement && pecaDe(el.parentElement)) === dona).map((el, i) => ({ el, i, z: camadaDe(el), atras: el.getAttribute('data-camada') === 'atras' })).sort((a, b) => a.z - b.z || a.i - b.i)
      const peca = async (el: HTMLElement) => {
        const giro = giroDe(el), r = el.getBoundingClientRect(), antes = presa, naPagina = el.dataset.naPagina
        if (naPagina !== undefined) presa = Number(naPagina)
        if (el.tagName === 'IMG') { try { await figura(el) } finally { presa = antes } return }
        let folhaDela: PDFPage | null = null
        if ((giro || arranjoDe(el)) && naPagina === undefined) presa = qual((r.top + r.bottom) / 2 - cy)
        if (giro) {
          torta = true
          // o texto foi medido reto; quem gira é o papel, em torno do meio do elemento, e no sentido contrário ao da tela
          const c = ponto((r.left + r.right) / 2, (r.top + r.bottom) / 2, presa!), t = -giro * Math.PI / 180, cos = Math.cos(t), sen = Math.sin(t)
          folhaDela = c.p
          c.p.pushOperators(pushGraphicsState(), concatTransformationMatrix(cos, sen, -sen, cos, c.x - c.x * cos + c.y * sen, c.y - c.x * sen - c.y * cos))
        }
        try { await conteudo(el) } finally { torta = false; folhaDela?.pushOperators(popGraphicsState()); presa = antes }
      }
      // medidos retos: com o giro posto, o retângulo de cada palavra viria como envelope
      for (const el of folha.querySelectorAll<HTMLElement>('[data-caixa][data-giro]')) el.style.transform = 'none'

      await conteudo(null)

      /** O que há dentro de uma peça ou, sem peça, na fila do texto: fundos, texto, listas, pausas, figuras e tabelas. */
      async function conteudo(dona: HTMLElement | null) {
      const raizDela = dona ?? raiz, dela = (el: Element) => pecaDe(el) === dona
      const aFrente = (el: HTMLElement) => !!el.closest('[data-camada=frente]') && !dona
      const pecas = pecasDe(dona)
      if (dona?.hasAttribute('data-caixa')) fundoDe(dona)
      for (const p of pecas) if (p.atras) await peca(p.el)
      for (const el of raizDela.querySelectorAll<HTMLElement>('[data-caixa]')) if (dela(el) && !aFrente(el)) fundoDe(el)
      for (const im of raizDela.querySelectorAll<HTMLElement>('img[data-camada=atras]')) if (dela(im)) await figura(im)
      if (dona && arranjoDe(dona)) { await curvado(dona); return }
      await percorrerTexto(el => dela(el) && !aFrente(el), dona ?? folha)

      // o ponto e o número das listas são desenho do navegador, e não texto: o percurso do texto não os encontra
      for (const li of raizDela.querySelectorAll<HTMLElement>('li')) {
        if (!dela(li)) continue
        faixa.selectNodeContents(li)
        const r = [...faixa.getClientRects()].find(q => q.width > 0 && q.height > 0), lista = li.parentElement
        if (!r || !lista) continue
        const e = estiloDe(li.querySelector('p') ?? li), { f, tem } = await fonte(e.fam, false, false), size = e.px * PT
        const s = lista.tagName === 'OL' ? `${(Number(lista.getAttribute('start')) || 1) + [...lista.children].indexOf(li)}.` : tem.has(0x2022) ? '•' : '-'
        const k = qual((r.top + r.bottom) / 2 - cy), d = ponto(li.getBoundingClientRect().left, r.top + baseDe(e), k)
        d.p.drawText(s, { x: d.x - f.widthOfTextAtSize(s, size) - size * 0.45, y: d.y, size, font: f, color: tinta(k) })
      }

      // sumário: o número da página de cada entrada, à direita, na última linha dela
      if (!dona) for (const el of raiz.querySelectorAll<HTMLElement>('p[data-pag]')) {
        const num = el.dataset.pag
        faixa.selectNodeContents(el)
        const rs = [...faixa.getClientRects()].filter(r => r.height > 0)
        if (!num || !rs.length) continue
        const ult = rs.reduce((a, b) => (b.top > a.top + 2 ? b : a))
        const e = estiloDe(el), { f } = await fonte(e.fam, e.b, e.i)
        const size = e.px * PT
        const d = ponto(el.getBoundingClientRect().right, ult.top + baseDe(e), qual((ult.top + ult.bottom) / 2 - cy))
        d.p.drawText(num, { x: d.x - f.widthOfTextAtSize(num, size), y: d.y, size, font: f, color: tinta(qual((ult.top + ult.bottom) / 2 - cy)) })
      }
      // separadores de cena, imagens e bordas de tabela
      // ornamento da abertura: o mesmo desenho da tela, em vetor
      const ornamento = (id: string, r: { left: number; top: number; width: number }, yMeio: number, papel: PapelTexto = 'texto') => {
        const d = ponto(r.left, r.top, qual(yMeio - cy))
        d.p.drawSvgPath(ORNAMENTOS[id].d, { x: d.x, y: d.y, scale: (r.width * PT) / ORN_W, color: tinta(qual(yMeio - cy), papel), borderWidth: 0 })
      }
      if (!dona) for (const o of folha.querySelectorAll<SVGElement>('.cabeca-cap svg[data-orn]')) { const r = o.getBoundingClientRect(); if (r.width) ornamento(o.dataset.orn!, r, (r.top + r.bottom) / 2, 'titulo') }
      // a ilustração acima do título: a da biblioteca em vetor, na tinta do título; a do autor como figura
      const il = dona ? null : folha.querySelector<HTMLElement>('.cabeca-cap .ilus'), arte = il?.querySelector<HTMLElement>('[data-ilus]')
      if (il && arte) {
        const r = il.getBoundingClientRect(), k = qual((r.top + r.bottom) / 2 - cy), daBib = arteDaBiblioteca(arte.dataset.ilus!)
        if (daBib) {
          const d = ponto(r.left, r.top, k), cor = tinta(k, 'titulo'), [x0, y0, larg] = daBib.caixa, scale = r.width * PT / larg
          d.p.pushOperators(pushGraphicsState(), setLineJoin(1))
          for (const q of camadasDe(daBib)) d.p.drawSvgPath(q.d, { x: d.x - x0 * scale, y: d.y + y0 * scale, scale, ...(q.t ? { borderColor: cor, borderWidth: q.t, borderLineCap: LineCapStyle.Round } : { color: cor, borderWidth: 0 }) })
          d.p.pushOperators(popGraphicsState())
          if (plataforma && corCss(cor)) vista.cor.add(nPag(d.p))
        } else {
          const src = (arte as HTMLImageElement).src, fig = await imagem(src), d = ponto(r.left, r.bottom, k)
          if (fig) d.p.drawImage(fig, { x: d.x, y: d.y, width: r.width * PT, height: r.height * PT })
          if (fig && plataforma) {
            const n = nPag(d.p), dpi = Math.round(fig.width / (r.width * PT / 72))
            if (dpi < 200) baixas.push({ pagina: n, dpi })
            if (await temCor(src)) vista.cor.add(n)
          }
        }
      }
      if (!dona) for (const im of folha.querySelectorAll<HTMLImageElement>('.cabeca-cap img[data-emblema]')) {
        try { await im.decode() } catch { /* desenha com o tamanho que tiver */ }
        const r = im.getBoundingClientRect(), fig = r.width ? await imagem(im.src) : null
        if (fig) { const d = ponto(r.left, r.bottom, qual((r.top + r.bottom) / 2 - cy)); d.p.drawImage(fig, { x: d.x, y: d.y, width: r.width * PT, height: r.height * PT }) }
      }
      for (const hr of raizDela.querySelectorAll('hr:not([data-quebra])')) {
        if (!dela(hr)) continue
        const r = hr.getBoundingClientRect()
        const fig = separadorProprio(pg) ? await imagem(separadorProprio(pg)) : null
        if (fig) { // a imagem do autor, encaixada na mesma caixa em que a tela a mostra
          const k = Math.min(ORN_W / fig.width, SEP_H / fig.height), w = fig.width * k, h = fig.height * k
          const d = ponto((r.left + r.right) / 2 - w / 2, (r.top + r.bottom) / 2 + h / 2, qual((r.top + r.bottom) / 2 - cy))
          d.p.drawImage(fig, { x: d.x, y: d.y, width: w * PT, height: h * PT })
          continue
        }
        if (ORNAMENTOS[pg.abertura.separador]) { ornamento(pg.abertura.separador, { left: (r.left + r.right) / 2 - ORN_W / 2, top: (r.top + r.bottom) / 2 - ORN_H / 2, width: ORN_W }, (r.top + r.bottom) / 2); continue }
        const { f } = await fonte(pg.fonte, false, false)
        const size = pg.tamanho, s = '* * *'
        const d = ponto((r.left + r.right) / 2, (r.top + r.bottom) / 2, qual((r.top + r.bottom) / 2 - cy))
        d.p.drawText(s, { x: d.x - f.widthOfTextAtSize(s, size) / 2, y: d.y - size * 0.3, size, font: f, color: tinta(qual((r.top + r.bottom) / 2 - cy)) })
      }
      for (const im of raizDela.querySelectorAll<HTMLElement>('img')) {
        // as que vão atrás já saíram antes do texto; as que vão à frente saem depois dele, mais abaixo
        if (im.getAttribute('data-camada') || !dela(im)) continue
        await figura(im)
      }
      // e, por último, o que a pessoa pôs à frente do texto: a caixa primeiro, o texto dela depois
      for (const el of raizDela.querySelectorAll<HTMLElement>('[data-caixa]')) if (dela(el) && aFrente(el)) fundoDe(el)
      for (const im of raizDela.querySelectorAll<HTMLElement>('img[data-camada=frente]')) if (dela(im)) await figura(im)
      if (!dona) await percorrerTexto(el => dela(el) && aFrente(el))
      for (const p of pecas) if (!p.atras) await peca(p.el)
      for (const td of raizDela.querySelectorAll('td, th')) {
        if (!dela(td)) continue
        const r = td.getBoundingClientRect()
        const d = ponto(r.left, r.bottom, qual((r.top + r.bottom) / 2 - cy))
        d.p.drawRectangle({ x: d.x, y: d.y, width: r.width * PT, height: r.height * PT, borderColor: preto, borderWidth: 0.4 })
      }
      }

      async function figura(im: HTMLElement) {
        const r = im.getBoundingClientRect()
        if (!r.width) return
        // O tamanho e a posição saem de graça, porque o que se desenha é o retângulo medido na tela.
        // Recorte e rotação não: o primeiro vira pixels cortados aqui, já que o pdf-lib não sabe
        // esconder parte de uma figura; a segunda vira um ângulo, com a origem corrigida à mão.
        const foco = focoDe(im)
        const fonteImg = im.getAttribute('src') ?? ''
        const d = ponto(r.left, r.bottom, qual((r.top + r.bottom) / 2 - cy))
        const giro = rotacaoDe(im), a = naBorda(d, r.width * PT, r.height * PT, !!giro || torta)
        // levada até o fim da sangria, a figura é ampliada um pouco e aparada, sem se deformar
        const corte = foco ?? (a.mudou ? { x: 50, y: 50 } : null)
        const img = await imagem(corte ? await cortar(fonteImg, corte.x, corte.y, a.w, a.h) : fonteImg)
        if (!img) return
        const w = a.w, h = a.h
        d.x = a.x; d.y = a.y
        if (plataforma) {
          const n = nPag(d.p), dpi = Math.round(img.width / (w / 72))
          if (dpi < 200) baixas.push({ pagina: n, dpi })
          if (await temCor(fonteImg)) vista.cor.add(n)
        }
        if (!giro) { d.p.drawImage(img, { x: d.x, y: d.y, width: w, height: h }); return }
        // O pdf-lib gira em torno do canto de baixo à esquerda e no sentido anti-horário; o CSS gira em
        // torno do centro e no horário. Então o ângulo troca de sinal e a origem anda até onde o canto
        // vai parar depois do giro — sem isso a figura sai girada e fora do lugar, que é pior que torta.
        const t = (-giro * Math.PI) / 180
        const cxp = d.x + w / 2, cyp = d.y + h / 2
        const ox = (-w / 2) * Math.cos(t) + (h / 2) * Math.sin(t)
        const oy = (-w / 2) * Math.sin(t) - (h / 2) * Math.cos(t)
        d.p.drawImage(img, { x: cxp + ox, y: cyp + oy, width: w, height: h, rotate: degrees(-giro) })
      }
    } finally { desmontar() }
    if (c % 3 === 2) await new Promise(r => setTimeout(r))
  }
  if (!paginas.length) pagina(0)

  const { f: fnum } = await fonte(pg.fonte, false, false)
  const fcab = pg.cabecalho.ativo ? (await fonte(pg.fonte, false, true)).f : fnum
  paginas.forEach((p, idx) => {
    const trecho = naPagina(medida, idx + 1).at(-1)
    const m = trecho ? margemDe(livro, pg, livro.capitulos[trecho.i], medida.caps[trecho.i].pagina, trecho.k) : null
    // o número e o cabeçalho são da página: numa página de fundo escuro eles acompanham a tinta dela,
    // senão sairiam pretos sobre preto e sumiriam
    const tintaPg = (() => { const t = trecho ? corDaPagina(livro.cores, livro.capitulos[trecho.i].id, trecho.k)?.texto : null; return t ? corDe(t) : preto })()
    const mg = margensDe(idx + 1, pg)
    const x0 = off + mg.esq * MM, x1 = W - off - mg.dir * MM
    const alto = H - off - (g.sup * PT) / 2, baixo = off + (g.inf * PT) / 2
    if (m?.numero) {
      const size = pg.num.tamanho ?? NUM_PT, larg = fnum.widthOfTextAtSize(m.numero, size)
      const x = m.lado === 'esq' ? x0 : m.lado === 'dir' ? x1 - larg : (x0 + x1 - larg) / 2
      p.drawText(m.numero, { x, y: (pg.num.onde === 'rodape' ? baixo : alto) - size * 0.35, size, font: fnum, color: tintaPg })
    }
    if (m?.cabeca) {
      const size = 8.5, tem = new Set(fcab.getCharacterSet())
      const t = [...m.cabeca].map(ch => (tem.has(ch.codePointAt(0)!) ? ch : '?')).join('')
      p.drawText(t, { x: (x0 + x1 - fcab.widthOfTextAtSize(t, size)) / 2, y: alto - size * 0.35, size, font: fcab, color: tintaPg })
    }
    if (plataforma) { p.setBleedBox(0, 0, W, H); p.setTrimBox(off, off, W - off * 2, H - off * 2) }
    else if (sangria) {
      const c = 3.5 * MM
      const marca = (x1: number, y1: number, x2: number, y2: number) => p.drawLine({ start: { x: x1, y: y1 }, end: { x: x2, y: y2 }, thickness: 0.4, color: preto })
      for (const xx of [off, W - off]) { marca(xx, 0, xx, c); marca(xx, H, xx, H - c) }
      for (const yy of [off, H - off]) { marca(0, yy, c, yy); marca(W, yy, W - c, yy) }
    }
  })
  if (grafica) {
    const { prepararPdfX } = await import('./pdfx')
    await prepararPdfX(pdf, paginas, { titulo: livro.titulo, autor: livro.autor, corte: off })
  }
  const bytes = await pdf.save(grafica ? { useObjectStreams: false } : undefined)
  // o PDF/X-4 é PDF 1.6; a biblioteca sempre escreve 1.7 no cabeçalho, e o arquivo não usa nada além do 1.6
  if (grafica && bytes[5] === 0x31 && bytes[7] === 0x37) bytes[7] = 0x36
  return { bytes, paginas: pdf.getPageCount(), substituidas: [...substituidas], perdidas: [...perdidas], semFigura, arte: { ...Object.fromEntries(Object.entries(vista).map(([k, v]) => [k, [...v].sort((a, b) => a - b)])) as Omit<ArteVista, 'baixas'>, baixas } }
}

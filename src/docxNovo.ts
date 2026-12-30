// O DOCX do livro escrito do zero, a partir da versão diagramada: a mesma medição que desenha a prévia e o PDF diz em
// que página cada bloco cai, de que tamanho é cada figura e onde fica o que está fixado.
//
// O XML é escrito à mão, e não por uma biblioteca, porque o que falta nas bibliotecas é justamente o que se perdia:
// capitular, cabeçalho par e ímpar, margem espelhada, moldura com fundo, figura atrás do texto, fonte embutida,
// sumário com número de página. Três escolhas moldam o resto.
//
// Cada capítulo que abre página nova é uma seção do Word. É a seção que tem cabeçalho próprio, começa em página ímpar
// e reinicia a numeração; e é pelo cabeçalho dela que passa a cor do capítulo, pintada atrás do texto em todas as
// páginas, sejam quantas forem depois que o Word repaginar.
//
// O que era de uma página só — a cor daquela página, uma figura fixada nela — é ancorado no primeiro parágrafo que
// abre a página. Se a paginação de quem abrir for outra, o elemento acompanha a passagem, que é o que o autor compôs.
//
// A entrelinha vai em pontos exatos. O "1,5" do Word multiplica uma medida que cada fonte traz por dentro, e a mesma
// página saía mais frouxa ou mais apertada conforme a letra escolhida.
import JSZip from 'jszip'
import type { Capitulo, Livro, Pagina, TextoCabecalho } from './types'
import { CHAVE_LIVRO, chaveDaPagina, chaveDoCapitulo, corDaPagina, corDoPapel, type CorPagina } from './coresPagina'
import { pedacos } from './faixasCor'
import { corHex, xmlSeguro } from './formato'
import { prontaPara, type ImagemPronta } from './imagemArquivo'
import { svgDaArte } from './ilustracoes'
import { descricaoDoMapa, folhasDoMapa } from './mapaPagina'
import { abreImpar, margemDe, lugaresDe, medirLivro, noSumario, type Lugar, type MedidaCap } from './medir'
import { agrupar, partesNota } from './notas'
import { comoNaPagina } from './corpo'
import { arteDaBiblioteca, arteDoAutor, caixaIlus, ilusDe, topoDe, cabecaDe, caudaCapitular, comRotulo, emblemaProprio, EMB_H, estiloFolha, familia, fonteTitulo, geoDe, ladoDe, LETRA_CAPITULAR, nomeFonte, NUM_PT, numeroCap, numeroDe, ORNAMENTOS, ORN_H, ORN_W, paginaDe, PX_CM, rotuloCap, SANGRIA_MM, SEP_H, separadorProprio, TITULO_PT } from './pagina'
import { areaVisivel, focoDe, rotacaoDe } from './recorteImagem'
import { assentarLetras } from './textoCurvo'
import { MARCA_CAIXA, MARCA_EMBLEMA, MARCA_FUNDO, MARCA_ROTULO, MARCA_SEPARADOR, marcaIlus } from './docx'
import { EMBUTIDAS, woffParaSfnt } from './pdf'

const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"'
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/'
const CT = 'application/vnd.openxmlformats-officedocument.wordprocessingml.'
const CAB = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const TIPO = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
const twPx = (px: number) => Math.round(px * 15) // 96 px por polegada, 1440 twips por polegada
const twMm = (mm: number) => Math.round(mm / 25.4 * 1440)
const emu = (px: number) => Math.round(px * 9525)
const n0 = (v: string | null) => (v === null || v === '' || isNaN(Number(v)) ? null : Number(v))
const dado = (el: Element, a: string) => n0(el.getAttribute('data-' + a))

/** como as letras de um trecho são desenhadas; o que não está dito segue o parágrafo */
interface Letra { b?: boolean; i?: boolean; u?: boolean; s?: boolean; fonte?: string; tam?: number; cor?: string; mono?: boolean; /** espaço entre as letras, em pontos */ esp?: number }
/** um parágrafo ainda aberto (a seção se escreve dentro dele), ou um pedaço já pronto */
type Peca = { p: string; r: string } | { x: string }
/** As cores que uma página pede às letras. `cor`, `corT` e `corS` só existem quando diferem do estilo do documento; as `real` são as do desenho. */
interface Tintas { cor?: string; corT?: string; corS?: string; real?: string }
interface Contexto extends Tintas { disp: number; dentro: boolean; tam: number; b?: boolean; i?: boolean; esp?: number }

export async function docxNovo(livro: Livro, rosto: boolean): Promise<Blob> {
  const pg = paginaDe(livro), g = geoDe(pg)
  const medida = await medirLivro(livro)
  if (!medida) throw new Error('A medição das páginas foi interrompida. Tente de novo.')
  const util = g.W - g.esq - g.dir
  // A cor do livro inteiro mora nos estilos do documento, e cada trecho só escreve a sua quando ela é outra. O que voltou
  // ao padrão dentro de um livro colorido precisa dizer preto, ou herdaria a cor do livro.
  const doLivro = livro.cores?.[CHAVE_LIVRO]
  const tintaLivro = corHex(doLivro?.texto) || undefined, titLivro = corHex(corDoPapel(doLivro, 'titulo')) || (tintaLivro && '000000'), subLivro = corHex(corDoPapel(doLivro, 'subtitulo')) || (tintaLivro && '000000')
  const pedir = (v: string | undefined, base: string | undefined) => (v === base ? undefined : v ?? '000000')
  const papelHex = (c: CorPagina | null, p: 'titulo' | 'subtitulo' | 'texto') => corHex(corDoPapel(c, p)) || undefined
  const tintas = (c: CorPagina | null): Tintas => ({ cor: pedir(papelHex(c, 'texto'), tintaLivro), corT: pedir(papelHex(c, 'titulo'), titLivro), corS: pedir(papelHex(c, 'subtitulo'), subLivro), real: papelHex(c, 'texto') })
  const L = (tam: number, entre = pg.entre) => Math.round(tam * entre * 20) // entrelinha em twips

  // ---------- o que se junta pelo caminho: figuras, ligações, notas, listas, cabeçalhos ----------
  const zip = new JSZip()
  const ligas: string[] = [], tipos = new Set<string>(), partesCt: string[] = []
  const ligar = (tipo: string, alvo: string, fora = false) => { const id = 'rId' + (ligas.length + 1); ligas.push(`<Relationship Id="${id}" Type="${REL}${tipo}" Target="${xmlSeguro(alvo)}"${fora ? ' TargetMode="External"' : ''}/>`); return id }
  ligar('styles', 'styles.xml'); ligar('settings', 'settings.xml'); ligar('fontTable', 'fontTable.xml'); ligar('numbering', 'numbering.xml'); ligar('footnotes', 'footnotes.xml')
  const midias = new Map<ImagemPronta, string>()
  const arquivoDe = (im: ImagemPronta) => {
    let nome = midias.get(im)
    if (!nome) { nome = `imagem${midias.size + 1}.${im.ext}`; midias.set(im, nome); zip.file('word/media/' + nome, im.bytes); tipos.add(im.ext) }
    return nome
  }
  const ridMidia = new Map<string, string>()
  const ridNoTexto = (im: ImagemPronta) => { const n = arquivoDe(im); let r = ridMidia.get(n); if (!r) { r = ligar('image', 'media/' + n); ridMidia.set(n, r) } return r }
  const notas: string[] = []
  const nums: string[] = []
  let idDesenho = 1, idMarca = 1
  const fontes = new Set<string>()
  const fonteDe = (f: string) => { const n = f.replace(/["';{}<>]/g, '').trim(); if (n) fontes.add(n); return n }

  // ---------- letras ----------
  const rPr = (m: Letra, tamBase?: number) => {
    const f = m.mono ? 'Courier New' : m.fonte, t = m.tam ?? tamBase
    if (f) fonteDe(f)
    return [
      f ? `<w:rFonts w:ascii="${xmlSeguro(f)}" w:hAnsi="${xmlSeguro(f)}" w:cs="${xmlSeguro(f)}"/>` : '',
      m.b !== undefined ? `<w:b${m.b ? '' : ' w:val="0"'}/><w:bCs${m.b ? '' : ' w:val="0"'}/>` : '', m.i !== undefined ? `<w:i${m.i ? '' : ' w:val="0"'}/><w:iCs${m.i ? '' : ' w:val="0"'}/>` : '',
      m.s ? '<w:strike/>' : '', m.cor ? `<w:color w:val="${m.cor}"/>` : '', m.esp ? `<w:spacing w:val="${Math.round(m.esp * 20)}"/>` : '', t ? `<w:sz w:val="${Math.round(t * 2)}"/><w:szCs w:val="${Math.round(t * 2)}"/>` : '', m.u ? '<w:u w:val="single"/>' : '',
    ].join('')
  }
  const comR = (dentro: string, props: string) => `<w:r>${props ? `<w:rPr>${props}</w:rPr>` : ''}${dentro}</w:r>`
  /** Texto corrido: tabulação, quebra de linha e hífen opcional são marcas do Word, não caracteres. */
  const texto = (t: string, props: string) => t.split(/(\t|\n|\u00ad)/).filter(Boolean).map(s => comR(s === '\t' ? '<w:tab/>' : s === '\n' ? '<w:br/>' : s === '\u00ad' ? '<w:softHyphen/>' : `<w:t xml:space="preserve">${xmlSeguro(s)}</w:t>`, props)).join('')
  /** Campo do Word com o valor de agora já escrito: aparece certo sem pedir atualização, e se atualiza quando o autor quiser. */
  const campo = (instr: string, valor: string, props = '') => comR('<w:fldChar w:fldCharType="begin"/>', props) + comR(`<w:instrText xml:space="preserve"> ${xmlSeguro(instr)} </w:instrText>`, props) + comR('<w:fldChar w:fldCharType="separate"/>', props) + comR(`<w:t xml:space="preserve">${xmlSeguro(valor)}</w:t>`, props) + comR('<w:fldChar w:fldCharType="end"/>', props)
  const marcar = (nome: string, dentro = '') => { const id = idMarca++; return `<w:bookmarkStart w:id="${id}" w:name="${nome}"/>${dentro}<w:bookmarkEnd w:id="${id}"/>` }

  // ---------- figuras ----------
  interface Pos { solta?: { x: number; y: number; atras: boolean; ordem: number }; contorno?: { lado: 'left' | 'right'; dist: number }; faixa?: { x: number } }
  const desenho = (rid: string, w: number, h: number, alt: string, o: { giro?: number; corte?: string; pos?: Pos } = {}) => {
    const id = idDesenho++, cx = Math.max(1, emu(w)), cy = Math.max(1, emu(h)), giro = ((o.giro ?? 0) % 360 + 360) % 360
    // girada, a figura precisa de folga em volta: sem ela o Word apara os cantos
    const rad = giro * Math.PI / 180, bw = Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad)), bh = Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad))
    const fx = Math.max(0, emu((bw - w) / 2)), fy = Math.max(0, emu((bh - h) / 2))
    const folga = `<wp:effectExtent l="${fx}" t="${fy}" r="${fx}" b="${fy}"/>`
    const corpo = `<wp:docPr id="${id}" name="Figura ${id}" descr="${xmlSeguro(alt)}"/><wp:cNvGraphicFramePr/><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="${id}" name="Figura ${id}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${rid}"/>${o.corte ?? ''}<a:stretch><a:fillRect/></a:stretch></pic:blipFill><pic:spPr><a:xfrm${giro ? ` rot="${Math.round(giro * 60000)}"` : ''}><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic>`
    const p = o.pos
    if (!p) return `<w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>${folga}${corpo}</wp:inline></w:drawing></w:r>`
    const d = p.contorno ? emu(p.contorno.dist) : 0
    const h1 = p.contorno ? `<wp:positionH relativeFrom="column"><wp:align>${p.contorno.lado}</wp:align></wp:positionH>` : `<wp:positionH relativeFrom="page"><wp:posOffset>${emu(p.solta?.x ?? p.faixa?.x ?? 0)}</wp:posOffset></wp:positionH>`
    const v1 = p.solta ? `<wp:positionV relativeFrom="page"><wp:posOffset>${emu(p.solta.y)}</wp:posOffset></wp:positionV>` : '<wp:positionV relativeFrom="paragraph"><wp:posOffset>0</wp:posOffset></wp:positionV>'
    const volta = p.solta ? '<wp:wrapNone/>' : p.contorno ? '<wp:wrapSquare wrapText="bothSides"/>' : '<wp:wrapTopAndBottom/>'
    const z = p.solta ? (p.solta.atras ? 1000 : 500000) + p.solta.ordem * 100 : 251658240
    return `<w:r><w:drawing><wp:anchor distT="0" distB="${d ? emu(9) : 0}" distL="${d}" distR="${d}" simplePos="0" relativeHeight="${Math.max(1, z)}" behindDoc="${p.solta?.atras ? 1 : 0}" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/>${h1}${v1}<wp:extent cx="${cx}" cy="${cy}"/>${folga}${volta}${corpo}</wp:anchor></w:drawing></w:r>`
  }
  /** O recorte vai como recorte do Word: o arquivo original segue inteiro lá dentro, e dá para reenquadrar. */
  const corteDe = (im: ImagemPronta, w: number, h: number, fx: number, fy: number) => {
    const a = areaVisivel(im.w, im.h, w, h, fx, fy)
    if (!a) return ''
    const mil = (v: number) => Math.max(0, Math.round(v * 100000))
    return `<a:srcRect l="${mil(a.x / im.w)}" t="${mil(a.y / im.h)}" r="${mil(1 - (a.x + a.w) / im.w)}" b="${mil(1 - (a.y + a.h) / im.h)}"/>`
  }
  const cores = new Map<string, Promise<ImagemPronta | null>>()
  /** Uma folha de cor: um quadrado de um tom só, esticado até o tamanho da página, atrás de tudo. */
  const folhaDeCor = (hex: string) => {
    let p = cores.get(hex)
    if (!p) { const c = document.createElement('canvas'); c.width = c.height = 8; const x = c.getContext('2d')!; x.fillStyle = hex; x.fillRect(0, 0, 8, 8); p = prontaPara(c.toDataURL('image/png'), ['png']); cores.set(hex, p) }
    return p
  }
  /** A ilustração acima do título, com o tamanho em que sai na página. */
  const ilustracao = async (cap: Capitulo, cor: string) => {
    const i = ilusDe(pg, cap), c = caixaIlus(pg, cap)
    if (!i || !c) return null
    const daBib = arteDaBiblioteca(i.arte), im = await prontaPara(daBib ? 'data:image/svg+xml,' + encodeURIComponent(svgDaArte(daBib, cor, 1200)) : arteDoAutor(i.arte)!.src, ['png', 'jpg', 'gif'])
    return im && { i, im, ...c }
  }
  const vetor = (id: string, cor: string) => prontaPara('data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ORN_W} ${ORN_H}" width="${ORN_W}" height="${ORN_H}"><path d="${ORNAMENTOS[id].d}" fill="${cor}"/></svg>`), ['png'])
  const emblema = async (cor: string) => {
    const proprio = emblemaProprio(pg)
    if (!proprio) return ORNAMENTOS[pg.abertura.ornamento] ? { im: await vetor(pg.abertura.ornamento, cor), w: ORN_W, h: ORN_H } : null
    const im = await prontaPara(proprio, ['png', 'jpg', 'gif'])
    if (!im) return null
    const k = Math.min(ORN_W / im.w, EMB_H / im.h, 1)
    return { im, w: im.w * k, h: im.h * k }
  }
  const separador = async (cor: string) => {
    const proprio = separadorProprio(pg)
    if (!proprio) return ORNAMENTOS[pg.abertura.separador] ? { im: await vetor(pg.abertura.separador, cor), w: ORN_W, h: ORN_H } : null
    const im = await prontaPara(proprio, ['png', 'jpg', 'gif'])
    if (!im) return null
    const k = Math.min(ORN_W / im.w, SEP_H / im.h)
    return { im, w: im.w * k, h: im.h * k }
  }

  // ---------- a medição de um capítulo ----------
  const lugares = async (cap: Capitulo, med: MedidaCap): Promise<Lugar | null> => {
    if (cap.peca === 'indice' || cap.mapa) return null // é refeito com marcas do Word, e não a partir do HTML
    return lugaresDe(livro, pg, cap, med, true)
  }

  /** marcas do índice remissivo: o termo, o nome da marca no Word e a página impressa de agora */
  const termos: { termo: string; onde: { marca: string; n: string } }[] = []
  const nomeIndice = (c: number, i: number) => `ix_${c + 1}_${i + 1}`
  const lug: (Lugar | null)[] = []
  for (const [c, cap] of livro.capitulos.entries()) {
    lug.push(await lugares(cap, medida.caps[c]))
    if (cap.peca === 'indice') continue
    ;[...new DOMParser().parseFromString(cap.html, 'text/html').querySelectorAll('span[data-indice]')].forEach((s, i) => termos.push({ termo: s.getAttribute('data-indice') ?? '', onde: { marca: nomeIndice(c, i), n: numeroDe(medida.caps[c].pagina + (lug[c]?.indice[i] ?? 0), pg) } }))
  }

  /** o fundo do capítulo; branco dito com todas as letras quando ele voltou ao padrão num livro colorido */
  const fundoCap = (cap: Capitulo) => { const c = livro.cores?.[chaveDoCapitulo(cap.id)]; return c ? c.fundo ?? (doLivro?.fundo && '#ffffff') : undefined }

  // ---------- os blocos de um capítulo ----------
  async function corpo(cap: Capitulo, c: number, doCap: Tintas): Promise<{ pecas: Peca[]; k0: string[]; antes0: string[] }> {
    const lg = lug[c], med = medida!.caps[c]
    if (cap.mapa) {
      // cada folha é uma imagem presa ao papel, atrás do número da página
      const pecas: Peca[] = []
      for (const [k, f] of folhasDoMapa(cap.mapa, pg, livro, med.pagina).entries()) {
        const im = await prontaPara(f.src, ['png'])
        if (im) pecas.push({ p: `${k ? '<w:pageBreakBefore/>' : ''}<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:ind w:firstLine="0"/>`, r: desenho(ridNoTexto(im), f.w, f.h, `${descricaoDoMapa(cap.mapa)}${k ? ' (continuação)' : ''}`, { pos: { solta: { x: f.x, y: f.y, atras: true, ordem: 1 } } }) })
      }
      return { pecas, k0: [], antes0: [] }
    }
    const doc = new DOMParser().parseFromString(comoNaPagina(med.html ?? cap.html, pg, cap), 'text/html')
    assentarLetras(doc.body)
    const todasCaixas = [...doc.body.querySelectorAll('[data-caixa]')]
    const todasImgs = [...doc.body.querySelectorAll('img')], todosSoltos = [...doc.body.querySelectorAll('[data-ancora=pagina]')], todasMarcas = [...doc.body.querySelectorAll('span[data-indice]')]
    const pecas: Peca[] = []
    /** âncoras à espera do primeiro parágrafo da página delas: correm no começo dele (r) ou logo antes (x) */
    let espera: string[] = []
    let quebrar = false // o próximo parágrafo abre página
    const porPagina = new Map<number, { r: string[]; x: string[] }>()
    const daPagina = (k: number) => { let v = porPagina.get(k); if (!v) { v = { r: [], x: [] }; porPagina.set(k, v) } return v }

    const figura = async (im: Element, cx: Contexto): Promise<{ r: string; bloco: boolean; w: number; h: number; faixa?: boolean; inteira?: boolean; contorno?: boolean; alinha: string } | null> => {
      const pronta = await prontaPara(im.getAttribute('src') ?? '', ['png', 'jpg', 'gif'])
      if (!pronta) return null
      const m = lg?.imgs[todasImgs.indexOf(im as HTMLImageElement)]
      const aj = im.getAttribute('data-ajuste'), foco = focoDe(im)
      let w = m?.w || Math.min(pronta.w, cx.disp), h = m?.h || w * pronta.h / pronta.w
      const inteira = aj === 'inteira' || aj === 'sangria', faixa = aj === 'pagina'
      const s = aj === 'sangria' ? SANGRIA_MM / 25.4 * 96 : 0
      if (inteira) { w = g.W + s * 2; h = g.H + s * 2 }
      const cobre = foco ?? (inteira ? { x: 50, y: 50 } : null)
      const o = { giro: rotacaoDe(im), corte: cobre ? corteDe(pronta, w, h, cobre.x, cobre.y) : '' }
      const alt = im.getAttribute('alt') ?? '', rid = ridNoTexto(pronta), al = im.getAttribute('data-alinhamento')
      const alinha = al === 'esquerda' ? 'left' : al === 'direita' ? 'right' : 'center'
      if (im.getAttribute('data-ancora') === 'pagina') {
        const p = lg?.soltos[todosSoltos.indexOf(im)]
        if (p) { daPagina(p.k).r.push(desenho(rid, p.w, p.h, alt, { ...o, pos: { solta: { x: p.x, y: p.y, atras: im.getAttribute('data-camada') === 'atras', ordem: dado(im, 'ordem') ?? 0 } } })); return { r: '', bloco: false, w: 0, h: 0, alinha } }
      }
      if (inteira) return { r: desenho(rid, w, h, alt, { ...o, pos: { solta: { x: -s, y: -s, atras: true, ordem: 1 } } }), bloco: true, w, h, inteira, alinha }
      if (faixa) return { r: desenho(rid, g.W, h, alt, { ...o, pos: { faixa: { x: 0 } } }), bloco: true, w, h, faixa, alinha }
      if (im.getAttribute('data-fluxo') === 'contorno') return { r: desenho(rid, w, h, alt, { ...o, pos: { contorno: { lado: al === 'direita' ? 'right' : 'left', dist: dado(im, 'afastamento') ?? 18 } } }), bloco: false, w, h, contorno: true, alinha }
      // o que não cabe na página é reduzido, com a proporção: o Word cortaria a figura no pé
      const k = Math.min(1, (g.util * 0.94) / h)
      return { r: desenho(rid, w * k, h * k, alt, o), bloco: im.getAttribute('data-fluxo') !== 'linha', w: w * k, h: h * k, alinha }
    }

    /** O conteúdo de um parágrafo como corridas do Word. `alto` diz se uma figura em linha pede entrelinha livre. */
    const corridas = async (el: Node, base: Letra, cx: Contexto, estado: { alto: boolean; maior: number; soImg?: boolean }): Promise<string> => {
      let out = ''
      for (const n of el.childNodes) {
        if (n.nodeType === 3) { if (n.textContent) { out += texto(n.textContent, rPr({ ...base, cor: base.cor ?? cx.cor }, cx.tam !== pg.tamanho ? cx.tam : undefined)); estado.maior = Math.max(estado.maior, base.tam ?? cx.tam) } continue }
        if (n.nodeType !== 1) continue
        const e = n as HTMLElement, tag = e.tagName
        if (tag === 'BR') { out += comR('<w:br/>', ''); continue }
        if (tag === 'IMG') {
          const f = await figura(e, cx)
          if (!f) continue
          if (!f.r || f.contorno || f.faixa || f.inteira) { out = f.r + out; continue }
          estado.alto = true
          out += f.bloco && out && !estado.soImg ? comR('<w:br/>', '') + f.r + comR('<w:br/>', '') : f.r
          continue
        }
        if (tag === 'SUP' && e.hasAttribute('data-nota')) {
          const id = notas.length + 1, tam = pg.tamanho * 0.85
          notas.push(`<w:footnote w:id="${id}"><w:p><w:pPr><w:pStyle w:val="FootnoteText"/></w:pPr><w:r><w:rPr><w:rStyle w:val="FootnoteReference"/></w:rPr><w:footnoteRef/></w:r>${texto(' ', '')}${partesNota(e.getAttribute('data-nota') ?? '').map(p => texto(p.t, rPr({ ...(p.b ? { b: true } : {}), ...(p.i ? { i: true } : {}) }, tam))).join('')}</w:p></w:footnote>`)
          out += `<w:r><w:rPr><w:rStyle w:val="FootnoteReference"/>${base.cor ?? cx.cor ? `<w:color w:val="${base.cor ?? cx.cor}"/>` : ''}</w:rPr><w:footnoteReference w:id="${id}"/></w:r>`
          continue
        }
        const st = e.style, ts = st?.fontSize ? parseFloat(st.fontSize) * (st.fontSize.endsWith('px') ? 0.75 : st.fontSize.endsWith('em') ? cx.tam : 1) : undefined
        const novo: Letra = { ...base }
        if (/^(STRONG|B|TH)$/.test(tag)) novo.b = true
        if (/^(EM|I)$/.test(tag)) novo.i = true
        if (tag === 'U') novo.u = true
        if (/^(S|DEL|STRIKE)$/.test(tag)) novo.s = true
        if (tag === 'CODE') novo.mono = true
        if (st?.fontFamily) novo.fonte = nomeFonte(st.fontFamily)
        if (ts) novo.tam = ts
        if (corHex(st?.color)) novo.cor = corHex(st.color)
        let dentro = await corridas(e, novo, cx, estado)
        if (e.hasAttribute('data-indice')) { const i = todasMarcas.indexOf(e); if (i >= 0) dentro = marcar(nomeIndice(c, i), dentro) }
        const href = tag === 'A' ? e.getAttribute('href') ?? '' : ''
        out += /^(https?:|mailto:)/i.test(href) && dentro ? `<w:hyperlink r:id="${ligar('hyperlink', href, true)}">${dentro}</w:hyperlink>` : dentro
      }
      return out
    }

    interface Par { estilo?: string; num?: { id: number; nivel: number }; keep?: boolean; jc?: string; esq?: number; dir?: number; primeira?: number; antes?: number; depois?: number; linha?: number; livre?: boolean; tabs?: string }
    const pPr = (o: Par) => [
      o.estilo ? `<w:pStyle w:val="${o.estilo}"/>` : '', o.keep ? '<w:keepNext/>' : '', quebrar ? '<w:pageBreakBefore/>' : '',
      o.num ? `<w:numPr><w:ilvl w:val="${o.num.nivel}"/><w:numId w:val="${o.num.id}"/></w:numPr>` : '', o.tabs ?? '',
      o.antes !== undefined || o.depois !== undefined || o.linha !== undefined || o.livre ? `<w:spacing${o.antes !== undefined ? ` w:before="${Math.max(0, Math.round(o.antes))}"` : ''}${o.depois !== undefined ? ` w:after="${Math.max(0, Math.round(o.depois))}"` : ''}${o.livre ? ' w:line="240" w:lineRule="auto"' : o.linha !== undefined ? ` w:line="${o.linha}" w:lineRule="exact"` : ''}/>` : '',
      o.esq !== undefined || o.dir !== undefined || o.primeira !== undefined ? `<w:ind${o.esq !== undefined ? ` w:left="${Math.round(o.esq)}"` : ''}${o.dir !== undefined ? ` w:right="${Math.round(o.dir)}"` : ''}${o.primeira !== undefined ? (o.primeira < 0 ? ` w:hanging="${Math.round(-o.primeira)}"` : ` w:firstLine="${Math.round(o.primeira)}"`) : ''}/>` : '',
      o.jc ? `<w:jc w:val="${o.jc === 'justify' ? 'both' : o.jc}"/>` : '',
    ].join('')
    const por = (destino: Peca[], p: string, r: string) => { destino.push({ p, r: espera.join('') + r }); espera = []; quebrar = false }
    const respiro = '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:ind w:firstLine="0"/></w:pPr></w:p>'
    const emXml = (ps: Peca[]) => ps.map(p => ('x' in p ? p.x : `<w:p>${p.p ? `<w:pPr>${p.p}</w:pPr>` : ''}${p.r}</w:p>`)).join('')

    const paragrafo = async (destino: Peca[], el: Element, cx: Contexto, i: { primeiro: boolean; aposTitulo: boolean; aposEpigrafe: boolean; lista?: { id: number; nivel: number; abre: boolean }; recuoFixo?: number; capitular?: boolean }) => {
      const tag = el.tagName, titulo = /^H\d$/.test(tag), ep = el.hasAttribute('data-epigrafe'), vs = el.hasAttribute('data-verso'), pag = el.getAttribute('data-pag'), linhaIndice = el.hasAttribute('data-indice-linha')
      const tam = titulo ? cx.tam * (tag === 'H3' ? 1.2 : tag === 'H1' ? 1.7 : /^H[456]$/.test(tag) ? 1.05 : 1.45) : ep ? cx.tam * 0.92 : cx.tam
      const c1: Contexto = { ...cx, tam, ...(titulo ? { cor: /^H[12]$/.test(tag) ? cx.corT : cx.corS } : {}) }
      const estado = { alto: false, maior: tam, soImg: !(el.textContent ?? '').trim() }
      const al = el.getAttribute('data-alinha')
      // só figura, sem texto: o parágrafo toma o alinhamento dela
      const figs = estado.soImg ? [...el.children].filter(f => f.tagName === 'IMG') : []
      if (figs.length) {
        for (const f of figs) {
          const x = await figura(f, cx)
          if (!x || !x.r) continue
          if (x.contorno) { espera.push(x.r); continue }
          if (x.inteira) { quebrar = destino.length > 0 || !cap.avulsa; por(destino, pPr({ antes: 0, depois: 0, linha: 20, primeira: 0 }), x.r); quebrar = true; continue }
          const af = (dado(f, 'afastamento') ?? 0) * 15
          por(destino, pPr({ jc: f.getAttribute('data-fluxo') === 'linha' ? al ?? 'both' : x.alinha, primeira: 0, antes: af || pg.antes * 20, depois: af || pg.depois * 20, livre: true }), x.r)
        }
        return
      }
      if (cap.peca === 'indice' && linhaIndice) return // o índice é refeito com marcas, mais abaixo
      const letra: Letra = { ...(titulo ? { b: true } : {}), ...(ep ? { i: true } : {}), ...(cx.b ? { b: true } : {}), ...(cx.i ? { i: true } : {}), ...(cx.esp ? { esp: cx.esp } : {}) }
      let r = await corridas(el, letra, c1, estado)
      const centro = al === 'center' || al === 'right', utilTw = twPx(cx.disp)
      const recuo = dado(el, 'recuo')
      const primeira = i.lista ? (i.lista.abre ? -360 : 0) : recuo !== null ? recuo * 567 : vs || titulo || centro || ep || pag !== null || cx.dentro ? 0 : i.primeiro || i.aposTitulo ? (pg.recuoTodos ? pg.recuo * 567 : 0) : i.aposEpigrafe ? 0 : pg.recuo * 567
      const esqBase = (i.lista ? 720 * (i.lista.nivel + 1) : 0) + (i.recuoFixo ?? 0), esq = dado(el, 'esq'), dir = dado(el, 'dir')
      const pend = vs && recuo === null && !centro && !el.querySelector('br') ? tam * 1.5 * 20 : linhaIndice ? tam * 1.4 * 20 : 0
      const entre = dado(el, 'entre') ?? (titulo ? 1.25 : pg.entre)
      const antes = dado(el, 'antes'), depois = dado(el, 'depois')
      const o: Par = {
        estilo: titulo ? (tag === 'H3' || /^H[456]$/.test(tag) ? 'Heading3' : 'Heading2') : undefined, num: i.lista?.abre ? { id: i.lista.id, nivel: i.lista.nivel } : undefined,
        jc: al ?? (titulo ? 'center' : ep ? 'right' : vs || linhaIndice || pag !== null ? 'left' : i.lista ? 'both' : undefined),
        esq: esqBase || esq || ep || pend ? esqBase + (esq !== null ? utilTw * esq / 100 : ep ? utilTw * 0.35 : 0) + pend : undefined,
        dir: dir || i.recuoFixo ? utilTw * (dir ?? 0) / 100 + (i.recuoFixo ?? 0) : undefined,
        primeira: pend ? -pend : primeira,
        antes: antes !== null && !(i.aposEpigrafe && el.hasAttribute('data-corpo')) ? antes * 20 : titulo ? tam * (tag === 'H3' ? 0.9 : 1.1) * 20 : i.aposEpigrafe && !ep ? tam * 1.6 * 20 : undefined,
        depois: depois !== null ? depois * 20 : titulo ? tam * (tag === 'H3' ? 0.4 : 0.5) * 20 : undefined,
        linha: titulo || ep || cx.tam !== pg.tamanho || dado(el, 'entre') !== null || estado.maior > tam ? L(Math.max(tam, estado.maior), entre) : undefined,
        livre: estado.alto,
        // a estrofe fica junta: cada verso segue com o próximo
        keep: el.nextElementSibling?.hasAttribute('data-junto') || undefined,
      }
      if (pag !== null) {
        // linha do sumário: leva ao capítulo, e o número é um campo que o Word sabe atualizar
        const k = livro.capitulos.filter(noSumario)[i.lista ? 0 : sumK++], alvo = k ? livro.capitulos.indexOf(k) + 1 : 0
        const props = rPr({ cor: cx.cor })
        if (alvo) r = `<w:hyperlink w:anchor="cap_${alvo}" w:history="1">${r}</w:hyperlink>${comR('<w:tab/>', props)}${pag ? campo(`PAGEREF cap_${alvo} \\h`, pag, props) : ''}`
        o.tabs = `<w:tabs><w:tab w:val="right" w:pos="${utilTw}"/></w:tabs>`; o.antes = o.depois = tam * 0.28 * 20
      }
      if (i.capitular) {
        const letraCap = await capitular(el, c1)
        if (letraCap) {
          const n = pg.abertura.capitular, lin = L(tam), esc = parseFloat(String((estiloFolha(pg) as Record<string, string>)['--cap-tam'] ?? '3em'))
          // a cauda do Q ganha uma linha a mais na moldura, e a letra continua apoiada na mesma linha
          const linhas = caudaCapitular(letraCap.l, pg, letraCap.m.fonte && familia(letraCap.m.fonte), letraCap.m.b) === null ? n : n + 1
          const props = [rPr({ ...letraCap.m, tam: undefined, cor: letraCap.m.cor ?? cx.cor }).replace(/<w:u [^>]*>/, ''), `<w:position w:val="${Math.round(lin / 20 * (0.8 * linhas - n + 0.2) * 2)}"/>`, `<w:sz w:val="${Math.round(tam * esc * 2)}"/>`].join('')
          por(destino, `<w:pStyle w:val="EntreCapitular"/><w:keepNext/>${quebrar ? '<w:pageBreakBefore/>' : ''}<w:framePr w:dropCap="drop" w:lines="${linhas}" w:wrap="around" w:vAnchor="text" w:hAnchor="text"/><w:spacing w:before="0" w:after="0" w:line="${lin * linhas}" w:lineRule="exact"/><w:ind w:firstLine="0"/>`, comR(`<w:t>${xmlSeguro(letraCap.l)}</w:t>`, props))
          letraCap.no.data = letraCap.no.data.slice(letraCap.l.length)
          r = await corridas(el, letra, c1, estado)
          o.primeira = 0
        }
      }
      por(destino, pPr(o), r)
    }
    let sumK = 0
    /** A primeira letra do capítulo, pela mesma regra da tela: a primeira do primeiro parágrafo comum, se for letra. */
    const capitular = async (p: Element, cx: Contexto) => {
      if (p.hasAttribute('data-verso') || /^(center|right)$/.test(p.getAttribute('data-alinha') ?? '')) return null
      let n: Node | null = p.firstChild
      const m: Letra = cx.i ? { i: true } : {}
      while (n && n.nodeType === 1 && /^(STRONG|B|EM|I|U|SPAN)$/.test((n as Element).tagName)) { const e = n as HTMLElement; if (/^(STRONG|B)$/.test(e.tagName)) m.b = true; if (corHex(e.style?.color)) m.cor = corHex(e.style.color); if (e.style?.fontFamily) m.fonte = nomeFonte(e.style.fontFamily); n = n.firstChild }
      if (!n || n.nodeType !== 3 || !LETRA_CAPITULAR.test(n.textContent ?? '')) return null
      const t = n as Text
      return { l: t.data.slice(0, t.data.codePointAt(0)! > 0xffff ? 2 : 1), m, no: t }
    }

    const blocos = async (destino: Peca[], filhos: Element[], cx: Contexto, extra: { recuoFixo?: number; topo?: boolean } = {}) => {
      let ant: Element | null = null, k = 0
      let podeCapitular = !!extra.topo && !cap.avulsa && pg.abertura.capitular > 0
      for (const [i, el] of filhos.entries()) {
        let c1 = cx
        if (extra.topo && lg) {
          // virou a página: o que era dela entra aqui, antes do primeiro bloco que ela tem
          const kb = lg.blocos[i] ?? k
          for (; k < kb; k++) abrirPagina(k + 1)
          c1 = { ...cx, ...tintas(corDaPagina(livro.cores, cap.id, kb)) }
        }
        const tag = el.tagName
        if (tag === 'HR') {
          if (el.hasAttribute('data-quebra')) quebrar = destino.length > 0 || !cap.avulsa
          else {
            const s = await separador('#' + (c1.real ?? '000000'))
            por(destino, pPr({ estilo: 'EntreSeparador' }), s?.im ? desenho(ridNoTexto(s.im), s.w, s.h, MARCA_SEPARADOR) : texto('* * *', rPr({ cor: c1.cor })))
          }
        } else if (tag === 'DIV' && el.hasAttribute('data-caixa')) await caixa(destino, el as HTMLElement, c1)
        else if (el.hasAttribute('data-tabela') || tag === 'TABLE') await tabela(destino, el, c1)
        else if (tag === 'UL' || tag === 'OL') await lista(destino, el, c1, 0)
        else if (tag === 'BLOCKQUOTE') await blocos(destino, [...el.children], { ...c1, dentro: true }, { recuoFixo: (extra.recuoFixo ?? 0) + 600 })
        else if (tag === 'PRE') { const estado = { alto: false, maior: c1.tam }; por(destino, pPr({ jc: 'left', primeira: 0 }), await corridas(el, { mono: true }, c1, estado)) }
        else if (tag === 'IMG') { const p = document.createElement('p'); el.replaceWith(p); p.append(el); await paragrafo(destino, p, c1, { primeiro: false, aposTitulo: false, aposEpigrafe: false }) }
        else if (/^(P|H\d)$/.test(tag)) {
          const ep = tag === 'P' && el.hasAttribute('data-epigrafe')
          await paragrafo(destino, el, c1, { primeiro: !ant, aposTitulo: !!ant && /^(H2|H3|HR)$/.test(ant.tagName), aposEpigrafe: !!ant?.hasAttribute('data-epigrafe') && !ep, recuoFixo: extra.recuoFixo, capitular: podeCapitular && tag === 'P' && !ep })
          if (!ep) podeCapitular = false
          ant = el
          continue
        } else if (el.children.length) await blocos(destino, [...el.children], c1, extra)
        else if ((el.textContent ?? '').trim()) { const p = document.createElement('p'); p.textContent = el.textContent; await paragrafo(destino, p, c1, { primeiro: false, aposTitulo: false, aposEpigrafe: false }) }
        podeCapitular = false
        ant = el
      }
      if (extra.topo && lg) for (; k + 1 < lg.paginas; k++) abrirPagina(k + 1)
    }
    /** O que está preso à página k entra na espera, para correr no primeiro parágrafo dela. */
    const prontasAntes: string[] = []
    function abrirPagina(k: number) {
      // a mesma marca que o Word grava para lembrar onde a página virou: quem lê o arquivo sem repaginar a usa
      if (!quebrar) espera.push('<w:r><w:lastRenderedPageBreak/></w:r>')
      const v = porPagina.get(k)
      if (!v) return
      espera.push(...v.r)
      if (v.x.length) { if (pecas.length) pecas.push({ x: respiro }); pecas.push(...v.x.map(x => ({ x: x + respiro }))) }
      porPagina.delete(k)
    }

    const lista = async (destino: Peca[], el: Element, cx: Contexto, nivel: number, id = 0) => {
      const ord = el.tagName === 'OL'
      // cada lista numerada recomeça a própria conta
      if (ord) { nums.push(`<w:num w:numId="${nums.length + 2}"><w:abstractNumId w:val="2"/>${Array.from({ length: 9 }, (_, n) => `<w:lvlOverride w:ilvl="${n}"><w:startOverride w:val="${n === nivel ? Number(el.getAttribute('start')) || 1 : 1}"/></w:lvlOverride>`).join('')}</w:num>`); id = nums.length + 1 } else id = 1
      for (const li of el.children) {
        let abre = true
        for (const f of li.children.length ? [...li.children] : [li]) {
          if (f.tagName === 'UL' || f.tagName === 'OL') await lista(destino, f, cx, Math.min(8, nivel + 1), id)
          else if (/^(P|H\d|LI)$/.test(f.tagName)) { await paragrafo(destino, f, cx, { primeiro: true, aposTitulo: false, aposEpigrafe: false, lista: { id, nivel, abre } }); abre = false }
          else await blocos(destino, [f], cx, { recuoFixo: 720 * (nivel + 1) })
        }
      }
    }

    const tabela = async (destino: Peca[], el: Element, cx: Contexto) => {
      const trs = [...el.querySelectorAll('tr')].map(tr => [...tr.children].filter(x => /^(TD|TH)$/.test(x.tagName))).filter(t => t.length)
      if (!trs.length) return
      const col = Math.max(...trs.map(t => t.length)), larg = Math.floor(twPx(cx.disp) / col), tam = cx.tam * 0.92
      const linhas: string[] = []
      for (const t of trs) {
        const cels: string[] = []
        for (let j = 0; j < col; j++) {
          const estado = { alto: false, maior: tam }
          const r = t[j] ? await corridas(t[j], t[j].tagName === 'TH' ? { b: true } : {}, { ...cx, tam }, estado) : ''
          cels.push(`<w:tc><w:tcPr><w:tcW w:w="${larg}" w:type="dxa"/></w:tcPr><w:p><w:pPr>${estado.alto ? '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/>' : `<w:spacing w:before="0" w:after="0" w:line="${L(tam)}" w:lineRule="exact"/>`}<w:ind w:firstLine="0"/><w:jc w:val="left"/></w:pPr>${r}</w:p></w:tc>`)
        }
        linhas.push(`<w:tr>${cels.join('')}</w:tr>`)
      }
      const b = (n: string) => `<w:${n} w:val="single" w:sz="4" w:space="0" w:color="8A8076"/>`
      if (quebrar || espera.length) por(destino, pPr({ antes: 0, depois: 0, linha: 20, primeira: 0 }), '')
      destino.push({ x: `<w:tbl><w:tblPr><w:tblW w:w="${larg * col}" w:type="dxa"/><w:jc w:val="center"/><w:tblBorders>${['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(b).join('')}</w:tblBorders><w:tblLayout w:type="fixed"/><w:tblCellMar><w:left w:w="90" w:type="dxa"/><w:right w:w="90" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${`<w:gridCol w:w="${larg}"/>`.repeat(col)}</w:tblGrid>${linhas.join('')}</w:tbl>` }, { x: respiro })
    }

    /** A caixa de texto é uma tabela de uma célula: é o que Word, Google Docs e LibreOffice mostram com fundo, traço e o texto dentro — e editável. */
    async function caixa(destino: Peca[], el: HTMLElement, cx: Contexto) {
      const solto = el.getAttribute('data-ancora') === 'pagina' ? lg?.soltos[todosSoltos.indexOf(el)] : undefined
      // o Word não tem parágrafo em curva nem tabela girada: o elemento vai como figura, no tamanho e no lugar exatos, com o texto na descrição
      const ef = lg?.efeitos[todasCaixas.indexOf(el)], fig = ef?.figura ? await prontaPara(ef.figura, ['png']) : null
      if (ef && fig) {
        const rid = ridNoTexto(fig), al = el.getAttribute('data-alinhamento'), jc = al === 'centro' ? 'center' : al === 'direita' ? 'right' : 'left'
        if (solto && destino === pecas) { daPagina(solto.k).r.push(desenho(rid, solto.w, solto.h, ef.texto, { giro: ef.giro, pos: { solta: { x: solto.x, y: solto.y, atras: el.getAttribute('data-camada') === 'atras', ordem: dado(el, 'ordem') ?? 0 } } })); return }
        const af = (dado(el, 'afastamento') ?? 0) * 15
        por(destino, pPr({ jc, primeira: 0, antes: af, depois: af, livre: true }), desenho(rid, ef.w, ef.h, ef.texto, { giro: ef.giro }))
        return
      }
      const larg = solto?.w ?? cx.disp * Math.min(100, dado(el, 'largura') ?? 100) / 100
      const recheio = dado(el, 'recheio') ?? 0, esp = dado(el, 'espessura') ?? 1, fundo = corHex(el.getAttribute('data-fundo')), borda = corHex(el.getAttribute('data-borda'))
      const dentro: Peca[] = [], guardado = { espera, quebrar }
      espera = []; quebrar = false
      await blocos(dentro, [...(el.querySelector(':scope > .cx-dentro') ?? el).children], { ...cx, disp: Math.max(20, larg - recheio * 2), dentro: true, esp: dado(el, 'espaco') ?? undefined })
      espera = guardado.espera; quebrar = guardado.quebrar
      if (!dentro.length || !('p' in dentro.at(-1)!)) dentro.push({ p: '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>', r: '' })
      const alt = dado(el, 'altura'), al = el.getAttribute('data-alinhamento')
      const lado = (n: string) => (borda ? `<w:${n} w:val="single" w:sz="${Math.max(2, Math.min(96, Math.round(esp * 6)))}" w:space="0" w:color="${borda}"/>` : `<w:${n} w:val="nil"/>`)
      const mar = (n: string) => `<w:${n} w:w="${twPx(recheio)}" w:type="dxa"/>`
      const flutua = solto ? `<w:tblpPr w:leftFromText="0" w:rightFromText="0" w:topFromText="0" w:bottomFromText="0" w:vertAnchor="page" w:horzAnchor="page" w:tblpX="${Math.max(1, twPx(solto.x))}" w:tblpY="${Math.max(1, twPx(solto.y))}"/><w:tblOverlap w:val="never"/>` : ''
      const x = `<w:tbl><w:tblPr>${flutua}<w:tblW w:w="${twPx(larg)}" w:type="dxa"/>${solto ? '' : `<w:jc w:val="${al === 'centro' ? 'center' : al === 'direita' ? 'right' : 'left'}"/>`}<w:tblBorders>${['top', 'left', 'bottom', 'right'].map(lado).join('')}</w:tblBorders>${fundo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fundo}"/>` : ''}<w:tblLayout w:type="fixed"/><w:tblCellMar>${['top', 'left', 'bottom', 'right'].map(mar).join('')}</w:tblCellMar><w:tblCaption w:val="${MARCA_CAIXA}"/></w:tblPr><w:tblGrid><w:gridCol w:w="${twPx(larg)}"/></w:tblGrid><w:tr>${alt !== null ? `<w:trPr><w:trHeight w:val="${twPx(alt)}" w:hRule="atLeast"/></w:trPr>` : ''}<w:tc><w:tcPr><w:tcW w:w="${twPx(larg)}" w:type="dxa"/>${fundo ? `<w:shd w:val="clear" w:color="auto" w:fill="${fundo}"/>` : ''}</w:tcPr>${emXml(dentro)}</w:tc></w:tr></w:tbl>`
      if (solto && destino === pecas) { daPagina(solto.k).x.push(x); return }
      const af = (dado(el, 'afastamento') ?? 0) * 15
      if (quebrar || espera.length || af) por(destino, pPr({ antes: af, depois: 0, linha: 20, primeira: 0 }), '')
      destino.push({ x }, { x: af ? respiro.replace('w:after="0"', `w:after="${Math.round(af)}"`) : respiro })
    }

    // o que é de página inteira é preparado antes: uma figura fixada na página 1 pode estar escrita no fim do capítulo
    for (const el of todosSoltos) {
      if (el.tagName === 'IMG') { await figura(el, { disp: util, dentro: false, tam: pg.tamanho }); const p = el.parentElement; el.remove(); if (p?.tagName === 'P' && !p.childNodes.length) p.setAttribute('data-vazio-solto', '') }
      else { await caixa(pecas, el as HTMLElement, { disp: util, dentro: false, tam: pg.tamanho, ...doCap }); el.setAttribute('data-ja', '') }
    }
    if (lg) for (let k = 0; k < lg.paginas; k++) {
      const propria = livro.cores?.[chaveDaPagina(cap.id, k)]
      const embaixo = livro.cores?.[chaveDoCapitulo(cap.id)] ?? doLivro
      const cor = propria ? propria.fundo ?? (embaixo?.fundo && '#ffffff') : (!pg.capNova && !cap.avulsa && (k > 0 || !med.inicio || med.inicio <= cabecaDe(pg, cap)) ? fundoCap(cap) : undefined)
      const im = cor ? await folhaDeCor(cor) : null
      if (im) daPagina(k).r.unshift(desenho(ridNoTexto(im), g.W, g.H, MARCA_FUNDO, { pos: { solta: { x: 0, y: 0, atras: true, ordem: -9 } } }))
    }
    const p0 = porPagina.get(0)
    porPagina.delete(0)
    // os elementos já postos na página ficam só como marcador de lugar, para a conta dos blocos continuar batendo com a medição
    const filhos = [...doc.body.children]
    const restam = filhos.map((e, i) => ({ e, i })).filter(({ e }) => !e.hasAttribute('data-ja') && !e.hasAttribute('data-vazio-solto'))
    if (lg) lg.blocos = restam.map(({ i }) => lg.blocos[i] ?? 0)
    await blocos(pecas, restam.map(x => x.e), { disp: util, dentro: false, tam: pg.tamanho, ...doCap }, { topo: true })
    if (cap.peca === 'indice') {
      const props = rPr({ cor: doCap.cor })
      for (const t of agrupar(termos)) {
        const vistos = new Set<string>()
        const ns = t.onde.filter(o => o.n && !vistos.has(o.n) && vistos.add(o.n))
        por(pecas, pPr({ jc: 'left', esq: pg.tamanho * 28, primeira: -pg.tamanho * 28, antes: 0, depois: 0 }), texto(t.termo, props) + ns.map(o => texto(', ', props) + campo(`PAGEREF ${o.marca} \\h`, o.n, props)).join(''))
      }
    }
    if (espera.length) por(pecas, pPr({ antes: 0, depois: 0, linha: 20, primeira: 0 }), '')
    return { pecas, k0: p0?.r ?? [], antes0: [...prontasAntes, ...(p0?.x ?? [])] }
  }

  // ---------- cabeçalhos e rodapés ----------
  const margens = new Map<string, string>()
  const parteMargem = async (tipo: 'header' | 'footer', o: { cabeca?: { t: string; campo?: boolean }; lado?: 'esq' | 'centro' | 'dir'; cor?: string; fundo?: string }) => {
    const im = tipo === 'header' && o.fundo ? await folhaDeCor(o.fundo) : null
    const cor = corHex(o.cor), utilTw = twPx(util)
    const fundo = im ? desenho('rId1', g.W, g.H, '', { pos: { solta: { x: 0, y: 0, atras: true, ordem: -10 } } }).replace(/ id="\d+" name="Figura \d+"/g, ' id="1" name="Fundo"') : ''
    const num = o.lado ? campo('PAGE', '1', rPr({ fonte: pg.fonte, tam: pg.num.tamanho ?? NUM_PT, cor })) : ''
    const pc = rPr({ fonte: pg.fonte, tam: 8.5, i: true, cor }), cab = o.cabeca?.t ? (o.cabeca.campo ? campo('STYLEREF "Heading 1"', o.cabeca.t, pc) : texto(o.cabeca.t, pc)) : ''
    const tab = '<w:r><w:tab/></w:r>'
    // um só na linha é alinhado de verdade; os dois juntos dividem a linha por tabulações
    const dois = !!num && !!cab && o.lado !== 'centro'
    const jc = dois ? 'left' : o.lado === 'dir' && !cab ? 'right' : o.lado === 'esq' && !cab ? 'left' : 'center'
    const linha = dois ? (o.lado === 'esq' ? num + tab + cab : tab + cab + tab + num) : cab && num ? cab + comR('<w:br/>', '') + num : cab + num
    const x = `<w:p><w:pPr>${dois ? `<w:tabs><w:tab w:val="center" w:pos="${Math.round(utilTw / 2)}"/><w:tab w:val="right" w:pos="${utilTw}"/></w:tabs>` : ''}<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="${jc}"/></w:pPr>${fundo}${linha}</w:p>`
    const chave = tipo + x + (im ? arquivoDe(im) : '')
    let rid = margens.get(chave)
    if (!rid) {
      const n = margens.size + 1, nome = `${tipo}${n}.xml`, raiz = tipo === 'header' ? 'hdr' : 'ftr'
      zip.file('word/' + nome, `${CAB}<w:${raiz} ${NS}>${x}</w:${raiz}>`)
      if (im) zip.file(`word/_rels/${nome}.rels`, `${CAB}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${REL}image" Target="media/${arquivoDe(im)}"/></Relationships>`)
      partesCt.push(`<Override PartName="/word/${nome}" ContentType="${CT}${tipo}+xml"/>`)
      rid = ligar(tipo, nome); margens.set(chave, rid)
    }
    return rid
  }
  const parImpar = (pg.cabecalho.ativo && pg.cabecalho.par !== pg.cabecalho.impar) || (pg.num.ativa && pg.num.alinha === 'fora')
  let contando = false // a numeração já começou: as seções seguintes só continuam
  let formato = ''
  const secao = async (c: number, primeiraDoLivro: boolean, corrida: boolean) => {
    const cap = livro.capitulos[c], med = medida.caps[c], p0 = med.pagina
    const cor = livro.cores?.[chaveDoCapitulo(cap.id)] && !corrida ? corDaPagina({ [chaveDoCapitulo(cap.id)]: livro.cores[chaveDoCapitulo(cap.id)] }, cap.id, 0) : livro.cores?.[CHAVE_LIVRO]
    const fundo = corrida ? undefined : fundoCap(cap)
    /** o que a página p do capítulo traz nas margens; procura uma página comum, sem as exceções marcadas à mão */
    const tipica = (par: boolean) => { for (let k = Math.max(1, pg.num.ocultas + 1 - p0), n = 0; n < 40; k++, n++) if (((p0 + k) % 2 === 0) === par) { const m = margemDe(livro, pg, cap, p0, k); if (m.numero || m.cabeca || n > 20) return m } return margemDe(livro, pg, cap, p0, 1) }
    const abre = margemDe(livro, pg, cap, p0, 0)
    const dizer = (m: { numero: string; lado: 'esq' | 'centro' | 'dir'; cabeca: string }, qual: TextoCabecalho) => ({ cabeca: m.cabeca ? { t: m.cabeca, campo: corrida && qual === 'capitulo' } : undefined, num: m.numero ? m.lado : undefined })
    const refs: string[] = []
    const usar = async (quando: 'default' | 'even' | 'first', d: ReturnType<typeof dizer>) => {
      const comum = { cor: cor?.texto ?? (tintaLivro && '#000000') }
      const h = pg.num.onde === 'cabecalho' ? d.num : undefined, f = pg.num.onde === 'rodape' ? d.num : undefined
      refs.push(`<w:headerReference w:type="${quando}" r:id="${await parteMargem('header', { ...comum, cabeca: d.cabeca, lado: h, fundo })}"/>`, `<w:footerReference w:type="${quando}" r:id="${await parteMargem('footer', { ...comum, lado: f })}"/>`)
    }
    const impar = tipica(false), par = tipica(true)
    await usar('default', dizer(impar, pg.cabecalho.impar))
    if (parImpar) await usar('even', dizer(par, pg.cabecalho.par))
    await usar('first', dizer(abre, ''))
    // o número da primeira página, tirado da mesma conta da tela
    let inicio = ''
    for (let k = 0; k < 60 && !inicio; k++) { const s = numeroDe(p0 + k, pg); if (!s) { if (k >= med.paginas) break; continue }
      const rom = !/^\d+$/.test(s), fmt = rom ? 'lowerRoman' : 'decimal', v = (rom ? p0 + k : Number(s)) - k
      inicio = contando && formato === fmt ? '' : ` w:start="${Math.max(0, v)}"`
      if (inicio || contando) { inicio = `<w:pgNumType w:fmt="${fmt}"${inicio}/>`; contando = true; formato = fmt }
    }
    const tipo = primeiraDoLivro ? '' : `<w:type w:val="${cap.mapa?.modelo === 'dupla' ? 'evenPage' : pg.impar && abreImpar(cap) ? 'oddPage' : 'nextPage'}"/>`
    return `<w:sectPr>${refs.join('')}${tipo}<w:pgSz w:w="${twMm(pg.largura)}" w:h="${twMm(pg.altura)}"/><w:pgMar w:top="${twMm(pg.sup)}" w:right="${twMm(pg.dir)}" w:bottom="${twMm(pg.inf)}" w:left="${twMm(pg.esq)}" w:header="${Math.max(100, Math.round(twMm(pg.sup) / 2 - 90))}" w:footer="${Math.max(100, Math.round(twMm(pg.inf) / 2 - 90))}" w:gutter="0"/>${inicio}<w:titlePg/></w:sectPr>`
  }

  // ---------- o livro inteiro ----------
  const tudo: string[] = []
  const fechar = (ps: Peca[], sect: string) => {
    if (!ps.length || !('p' in ps.at(-1)!)) ps.push({ p: '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:ind w:firstLine="0"/>', r: '' })
    const u = ps.at(-1) as { p: string; r: string }
    u.p += sect
  }
  const escrever = (ps: Peca[]) => { for (const p of ps) tudo.push('x' in p ? p.x : `<w:p>${p.p ? `<w:pPr>${p.p}</w:pPr>` : ''}${p.r}</w:p>`) }
  const pgTam = `<w:pgSz w:w="${twMm(pg.largura)}" w:h="${twMm(pg.altura)}"/><w:pgMar w:top="${twMm(pg.sup)}" w:right="${twMm(pg.dir)}" w:bottom="${twMm(pg.inf)}" w:left="${twMm(pg.esq)}" w:header="400" w:footer="400" w:gutter="0"/>`
  let aberta: Peca[] = [], sect = ''
  const comRosto = rosto && !livro.capitulos[0]?.avulsa
  if (comRosto) { aberta = [{ p: '<w:pStyle w:val="Title"/>', r: texto(livro.titulo, '') }, { p: '<w:ind w:firstLine="0"/><w:jc w:val="center"/>', r: texto(livro.autor, '') }]; sect = `<w:sectPr>${pgTam}</w:sectPr>` }
  for (const [c, cap] of livro.capitulos.entries()) {
    const antAvulsa = !!livro.capitulos[c - 1]?.avulsa
    const nova = c === 0 || pg.capNova || !!cap.avulsa || antAvulsa
    const corrida = !pg.capNova && !cap.avulsa
    if (nova) {
      if (sect) { fechar(aberta, sect); escrever(aberta); aberta = [] }
      sect = await secao(c, c === 0 && !comRosto, corrida)
    }
    const { pecas, k0, antes0 } = await corpo(cap, c, tintas(corDaPagina(livro.cores, cap.id, -1)))
    const corTopo = corDaPagina(livro.cores, cap.id, 0), tTopo = papelHex(corTopo, 'titulo'), sTopo = papelHex(corTopo, 'subtitulo')
    /** uma linha da abertura, com os trechos que o autor coloriu à mão */
    const linha = (t: string, cores: Capitulo['coresTit'], m: Letra, tam?: number, aparar = false) => pedacos(t, cores, aparar).map(p => texto(p.t, rPr({ ...m, cor: corHex(p.cor) || m.cor }, tam))).join('')
    const topo: Peca[] = antes0.map(x => ({ x }))
    const marca = marcar(`cap_${c + 1}`), ancoras = k0.join('')
    if (!cap.avulsa) {
      const t = cap.tit ?? {}, ft = t.fonte || fonteTitulo(pg) || 'Cormorant Garamond', tam = t.tam ?? pg.tituloTamanho ?? TITULO_PT
      const il = await ilustracao(cap, '#' + (tTopo ?? '000000'))
      // a ilustração vem antes, com o respiro da página; o título fica preso a ela
      if (il) topo.push({ p: `<w:keepNext/><w:spacing w:before="${twPx(topoDe(pg, cap))}" w:after="${twPx(il.espaco)}" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="${{ esq: 'left', centro: 'center', dir: 'right' }[il.alinha]}"/>`, r: desenho(ridNoTexto(il.im), il.w, il.h, marcaIlus(il.i)) })
      const desce = il ? 0 : topoDe(pg, cap), jc = t.alinha ?? 'center'
      const fsub = fonteTitulo(pg) || 'Cormorant Garamond', tsub = fonteTitulo(pg) || pg.tituloTamanho ? Math.min(pg.tamanho, 14) : 11.25
      const emb = await emblema('#' + (tTopo ?? '000000')), sub = cap.sub?.trim()
      const sobra = 40 - (emb ? 0 : -22) // px entre o fim da abertura e o texto
      const rotulo = comRotulo(pg, cap)
      if (rotulo) topo.push({ p: `<w:pStyle w:val="${MARCA_ROTULO}"/><w:spacing w:before="${twPx(desce + 10)}" w:after="0"/>`, r: ancoras + marca + texto(rotuloCap(numeroCap(livro, cap.id)), rPr({ fonte: fsub, cor: pedir(tTopo, tintaLivro) })) })
      const espaco = rotulo ? twPx(18) : twPx(desce + 18)
      topo.push({ p: `<w:pStyle w:val="Heading1"/><w:spacing w:before="${espaco}" w:after="${twPx(sub || emb ? 8 : sobra)}"/><w:jc w:val="${jc}"/>`, r: (rotulo ? '' : ancoras + marca) + linha(cap.titulo, cap.coresTit, { ...(t.fonte ? { fonte: ft } : {}), ...(t.b !== undefined ? { b: t.b } : {}), ...(t.i ? { i: true } : {}), cor: pedir(tTopo, titLivro) }, t.tam ? tam : undefined) })
      if (sub) topo.push({ p: `<w:spacing w:before="0" w:after="${twPx(emb ? 4 : sobra)}" w:line="${twPx(24)}" w:lineRule="atLeast"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`, r: linha(cap.sub!, cap.coresSub, { i: true, fonte: fsub, tam: tsub, cor: pedir(sTopo, tintaLivro) }, undefined, true) })
      if (emb?.im) topo.push({ p: `<w:spacing w:before="0" w:after="${twPx(sobra)}" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`, r: desenho(ridNoTexto(emb.im), emb.w, emb.h, MARCA_EMBLEMA) })
    } else {
      const u = pecas.find((x): x is { p: string; r: string } => 'p' in x)
      if (u && !antes0.length) u.r = ancoras + marca + u.r
      else topo.push({ p: '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/><w:ind w:firstLine="0"/>', r: ancoras + marca })
    }
    aberta.push(...topo, ...pecas)
  }
  // a última seção fecha no corpo do documento, e não dentro de um parágrafo; depois de tabela o Word exige um parágrafo
  if (!aberta.length || !('p' in aberta.at(-1)!)) aberta.push({ p: '<w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/>', r: '' })
  escrever(aberta)

  // ---------- as outras partes do arquivo ----------
  const corLivro = livro.cores?.[CHAVE_LIVRO]
  zip.file('word/document.xml', `${CAB}<w:document ${NS}>${corLivro?.fundo ? `<w:background w:color="${corHex(corLivro.fundo)}"/>` : ''}<w:body>${tudo.join('')}${sect || `<w:sectPr>${pgTam}</w:sectPr>`}</w:body></w:document>`)
  zip.file('word/footnotes.xml', `${CAB}<w:footnotes ${NS}><w:footnote w:type="separator" w:id="-1"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr><w:r><w:separator/></w:r></w:p></w:footnote><w:footnote w:type="continuationSeparator" w:id="0"><w:p><w:pPr><w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/></w:pPr><w:r><w:continuationSeparator/></w:r></w:p></w:footnote>${notas.join('')}</w:footnotes>`)
  const nivel = (n: number, fmt: string, t: string) => `<w:lvl w:ilvl="${n}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:lvlText w:val="${t}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${720 * (n + 1)}" w:hanging="360"/></w:pPr></w:lvl>`
  zip.file('word/numbering.xml', `${CAB}<w:numbering ${NS}><w:abstractNum w:abstractNumId="1"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, n) => nivel(n, 'bullet', ['•', '◦', '▪'][n % 3])).join('')}</w:abstractNum><w:abstractNum w:abstractNumId="2"><w:multiLevelType w:val="hybridMultilevel"/>${Array.from({ length: 9 }, (_, n) => nivel(n, 'decimal', `%${n + 1}.`)).join('')}</w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="1"/></w:num>${nums.join('')}</w:numbering>`)
  const ftit = fonteDe(fonteTitulo(pg) || 'Cormorant Garamond'), fbase = fonteDe(pg.fonte), tamTit = pg.tituloTamanho ?? TITULO_PT
  const rf = (f: string) => `<w:rFonts w:ascii="${xmlSeguro(f)}" w:hAnsi="${xmlSeguro(f)}" w:eastAsia="${xmlSeguro(f)}" w:cs="${xmlSeguro(f)}"/>`
  const sz = (t: number) => `<w:sz w:val="${Math.round(t * 2)}"/><w:szCs w:val="${Math.round(t * 2)}"/>`
  const estilo = (id: string, nome: string, p: string, r: string, extra = '') => `<w:style w:type="paragraph"${extra ? '' : ' w:customStyle="1"'} w:styleId="${id}"><w:name w:val="${nome}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/>${extra}<w:pPr>${p}</w:pPr><w:rPr>${r}</w:rPr></w:style>`
  const q = '<w:uiPriority w:val="9"/><w:qFormat/>', corEstilo = (v?: string) => (v ? `<w:color w:val="${v}"/>` : ''), corTexto = corEstilo(tintaLivro)
  zip.file('word/styles.xml', `${CAB}<w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${rf(fbase)}${corTexto}${sz(pg.tamanho)}<w:lang w:val="pt-BR" w:eastAsia="pt-BR" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr>${pg.viuvas ? '' : '<w:widowControl w:val="0"/>'}<w:spacing w:before="${Math.round(pg.antes * 20)}" w:after="${Math.round(pg.depois * 20)}" w:line="${L(pg.tamanho)}" w:lineRule="exact"/><w:jc w:val="both"/></w:pPr></w:pPrDefault></w:docDefaults>`
    + `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style><w:style w:type="character" w:default="1" w:styleId="DefaultParagraphFont"><w:name w:val="Default Paragraph Font"/><w:uiPriority w:val="1"/><w:semiHidden/></w:style>`
    + estilo('Title', 'Title', '<w:spacing w:before="1200" w:after="240" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', `${rf(ftit)}<w:b/><w:bCs/>${corEstilo(titLivro)}${sz(28)}`, q)
    + estilo('Heading1', 'heading 1', `<w:keepNext/><w:suppressAutoHyphens/><w:spacing w:before="0" w:after="${twPx(40)}" w:line="288" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="0"/>`, `${rf(ftit)}${pg.tituloNegrito === false ? '' : '<w:b/><w:bCs/>'}${corEstilo(titLivro)}${sz(tamTit)}`, q)
    + estilo('Heading2', 'heading 2', `<w:keepNext/><w:suppressAutoHyphens/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="1"/>`, `<w:b/><w:bCs/>${corEstilo(titLivro)}${sz(pg.tamanho * 1.45)}`, q)
    + estilo('Heading3', 'heading 3', `<w:keepNext/><w:suppressAutoHyphens/><w:ind w:firstLine="0"/><w:jc w:val="center"/><w:outlineLvl w:val="2"/>`, `<w:b/><w:bCs/>${corEstilo(subLivro)}${sz(pg.tamanho * 1.2)}`, q)
    + estilo(MARCA_ROTULO, 'Entretramas Rótulo do capítulo', '<w:keepNext/><w:spacing w:before="0" w:after="0" w:line="320" w:lineRule="exact"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>', sz(9))
    + estilo('EntreSeparador', 'Entretramas Separador de cena', `<w:spacing w:before="${Math.round(pg.tamanho * 18)}" w:after="${Math.round(pg.tamanho * 18)}" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/><w:jc w:val="center"/>`, '')
    + estilo('EntreCapitular', 'Entretramas Capitular', '<w:keepNext/><w:ind w:firstLine="0"/><w:jc w:val="left"/>', '')
    + estilo('FootnoteText', 'footnote text', '<w:spacing w:before="0" w:after="0" w:line="240" w:lineRule="auto"/><w:ind w:firstLine="0"/>', sz(pg.tamanho * 0.85), '<w:uiPriority w:val="99"/>')
    + '<w:style w:type="character" w:styleId="FootnoteReference"><w:name w:val="footnote reference"/><w:basedOn w:val="DefaultParagraphFont"/><w:uiPriority w:val="99"/><w:rPr><w:vertAlign w:val="superscript"/></w:rPr></w:style></w:styles>')
  zip.file('word/settings.xml', `${CAB}<w:settings ${NS}>${corLivro?.fundo ? '<w:displayBackgroundShape/>' : ''}<w:embedTrueTypeFonts/><w:saveSubsetFonts/>${pg.espelhadas ? '<w:mirrorMargins/>' : ''}<w:defaultTabStop w:val="${Math.round((pg.recuo > 0 ? pg.recuo : 1.27) * 567)}"/>${pg.hifenizar ? '<w:autoHyphenation/>' : ''}${parImpar ? '<w:evenAndOddHeaders/>' : ''}<w:footnotePr><w:footnote w:id="-1"/><w:footnote w:id="0"/></w:footnotePr><w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat><w:themeFontLang w:val="pt-BR"/></w:settings>`)

  // as fontes livres que o Entretramas traz vão dentro do arquivo: quem abrir vê a letra que o autor escolheu
  const relFontes: string[] = [], linhasFonte: string[] = []
  for (const f of fontes) {
    const emb = EMBUTIDAS[f.toLowerCase()]
    let dentro = ''
    if (emb) for (const [v, tag] of [['n', 'Regular'], ['b', 'Bold'], ['i', 'Italic'], ['bi', 'BoldItalic']] as const) {
      try {
        const sfnt = new Uint8Array(await woffParaSfnt(await (await fetch(emb[v])).arrayBuffer()))
        const guid = crypto.randomUUID().toUpperCase(), chave = guid.replace(/-/g, '').match(/../g)!.map(h => parseInt(h, 16)).reverse()
        for (let i = 0; i < 32; i++) sfnt[i] ^= chave[i % 16]
        const n = relFontes.length + 1
        zip.file(`word/fonts/font${n}.odttf`, sfnt)
        relFontes.push(`<Relationship Id="rId${n}" Type="${REL}font" Target="fonts/font${n}.odttf"/>`)
        dentro += `<w:embed${tag} r:id="rId${n}" w:fontKey="{${guid}}"/>`
      } catch { /* sem a fonte, o arquivo leva só o nome dela */ }
    }
    linhasFonte.push(`<w:font w:name="${xmlSeguro(f)}">${dentro}</w:font>`)
  }
  zip.file('word/fontTable.xml', `${CAB}<w:fonts ${NS}>${linhasFonte.join('')}</w:fonts>`)
  const REIS = 'http://schemas.openxmlformats.org/package/2006/relationships'
  if (relFontes.length) zip.file('word/_rels/fontTable.xml.rels', `${CAB}<Relationships xmlns="${REIS}">${relFontes.join('')}</Relationships>`)
  zip.file('word/_rels/document.xml.rels', `${CAB}<Relationships xmlns="${REIS}">${ligas.join('')}</Relationships>`)
  zip.file('_rels/.rels', `${CAB}<Relationships xmlns="${REIS}"><Relationship Id="rId1" Type="${REL}officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}extended-properties" Target="docProps/app.xml"/></Relationships>`)
  const agora = new Date().toISOString().replace(/\.\d+Z$/, 'Z')
  zip.file('docProps/core.xml', `${CAB}<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${xmlSeguro(livro.titulo)}</dc:title>${livro.genero ? `<dc:subject>${xmlSeguro(livro.genero)}</dc:subject>` : ''}<dc:creator>${xmlSeguro(livro.autor)}</dc:creator>${livro.capa?.sinopse?.trim() ? `<dc:description>${xmlSeguro(livro.capa.sinopse.trim())}</dc:description>` : ''}<dc:language>pt-BR</dc:language><dcterms:created xsi:type="dcterms:W3CDTF">${agora}</dcterms:created><dcterms:modified xsi:type="dcterms:W3CDTF">${agora}</dcterms:modified></cp:coreProperties>`)
  zip.file('docProps/app.xml', `${CAB}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Entretramas</Application></Properties>`)
  const MIMES: Record<string, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif' }
  zip.file('[Content_Types].xml', `${CAB}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>${[...tipos].map(e => `<Default Extension="${e}" ContentType="${MIMES[e]}"/>`).join('')}${relFontes.length ? '<Default Extension="odttf" ContentType="application/vnd.openxmlformats-officedocument.obfuscatedFont"/>' : ''}<Override PartName="/word/document.xml" ContentType="${CT}document.main+xml"/>${['styles', 'settings', 'fontTable', 'numbering', 'footnotes'].map(p => `<Override PartName="/word/${p}.xml" ContentType="${CT}${p}+xml"/>`).join('')}<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>${partesCt.join('')}</Types>`)
  return zip.generateAsync({ type: 'blob', mimeType: TIPO, compression: 'DEFLATE' })
}

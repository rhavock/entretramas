// Cópia estática do capítulo, fora da tela, com a mesma folha e os mesmos estilos do editor.
// Serve para contar as páginas do livro inteiro e para gerar o PDF exatamente como a prévia.
import { agrupar, comNotas } from './notas'
import type { Capitulo, Livro, Pagina, Peca } from './types'
import { svgDaArte } from './ilustracoes'
import { corDaPagina, corDoPapel, variaveisCor } from './coresPagina'
import { COM_COR } from './coresManuais'
import { pedacos } from './faixasCor'
import { perfilDe, SEGURANCA_MM } from './perfisImpressao'
import { comoNaPagina } from './corpo'
import { arteDaBiblioteca, arteDoAutor, cabecaDe, caixaIlus, ilusDe, topoDe, caudaCapitular, chavePagina, fonteTitulo, reservaDe, comRotulo, comVersos, estiloFolha, geoDe, ladoDe, margensDe, numeroCap, numeroDe, emblemaProprio, LETRA_CAPITULAR, ORNAMENTOS, ORN_H, ORN_W, paginaDe, PX_MM, rotuloCap, estiloTitulo } from './pagina'
import { assentarSoltos, paginar, type Margem } from './paginar'
import { descricaoDoMapa, folhasDoMapa, letraDoMapa, paginasDoMapa } from './mapaPagina'
import { arranjoDe, assentarLetras, comoFigura, curvarTudo, desenharCurva, giroDe, reto, svgDe } from './textoCurvo'

// ---------- peças prontas do livro ----------
export const PECAS: Record<Peca, { nome: string; antes: boolean }> = {
  rosto: { nome: 'Folha de rosto', antes: true },
  creditos: { nome: 'Créditos', antes: true },
  dedicatoria: { nome: 'Dedicatória', antes: true },
  epigrafe: { nome: 'Epígrafe', antes: true },
  sumario: { nome: 'Sumário', antes: true },
  prefacio: { nome: 'Prefácio', antes: true },
  agradecimentos: { nome: 'Agradecimentos', antes: false },
  glossario: { nome: 'Glossário', antes: false },
  bibliografia: { nome: 'Bibliografia', antes: false },
  autor: { nome: 'Sobre o autor', antes: false },
  indice: { nome: 'Índice remissivo', antes: false },
  mapa: { nome: 'Mapa cartográfico', antes: false },
}
const ORDEM = Object.keys(PECAS) as Peca[]
/** peças de abertura que não levam número nem cabeçalho */
const MUDAS: Peca[] = ['rosto', 'creditos', 'dedicatoria', 'epigrafe']
const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** Texto inicial de uma peça, já com o título e o autor do livro. O autor edita à vontade (menos o sumário, que é automático). */
export function textoPeca(l: Livro, peca: Peca): string {
  const centro = (t: string, extra = '') => `<p data-alinha="center" style="text-align:center">${extra ? `<span style="${extra}">${xml(t)}</span>` : xml(t)}</p>`
  const dir = (t: string) => `<p data-alinha="right" style="text-align:right"><em>${xml(t)}</em></p>`
  const vazios = (n: number) => '<p></p>'.repeat(n)
  switch (peca) {
    case 'rosto': return vazios(4) + centro(l.autor || 'Nome do autor', 'font-size: 13pt') + vazios(2) + centro(l.titulo, 'font-size: 28pt') + vazios(1)
    case 'creditos': return vazios(10) + [`© ${new Date().getFullYear()} ${l.autor || 'Nome do autor'}`, 'Todos os direitos reservados. Nenhuma parte desta obra pode ser reproduzida sem autorização do autor.', l.capa?.creditoArte ? `Capa: ${l.capa.creditoArte}` : 'Capa: ', 'Revisão: ', 'Diagramação: feita pelo autor no Entretramas', l.capa?.isbn ? `ISBN ${l.capa.isbn}` : 'ISBN: ', '1ª edição'].map(t => `<p data-alinha="left" data-recuo="0" style="text-align:left;text-indent:0cm"><span style="font-size: 9pt">${xml(t)}</span></p>`).join('')
    case 'dedicatoria': return vazios(6) + dir('Para …')
    case 'epigrafe': return vazios(6) + dir('“Escreva aqui a citação que abre o livro.”') + `<p data-alinha="right" style="text-align:right">${xml('— Autor da citação')}</p>`
    case 'sumario': return '<h2>Sumário</h2>'
    case 'indice': return '<h2>Índice remissivo</h2>'
    default: return `<h2>${xml(PECAS[peca].nome)}</h2><p></p>`
  }
}
/** Onde uma peça nova entra na lista de capítulos: as de abertura antes do primeiro capítulo, na ordem usual; as demais no fim. */
export function lugarDaPeca(l: Livro, peca: Peca): number {
  const ordem = ORDEM.indexOf(peca)
  if (!PECAS[peca].antes) {
    let i = l.capitulos.length
    while (i > 0 && l.capitulos[i - 1].peca && !PECAS[l.capitulos[i - 1].peca!].antes && ORDEM.indexOf(l.capitulos[i - 1].peca!) > ordem) i--
    return i
  }
  let i = 0
  const primeiro = l.capitulos.findIndex(c => !c.avulsa)
  const limite = primeiro < 0 ? l.capitulos.length : primeiro
  while (i < limite && !(l.capitulos[i].peca && ORDEM.indexOf(l.capitulos[i].peca!) > ordem)) i++
  return i
}
/** Entra no sumário: os capítulos e as peças que têm título próprio. */
export const noSumario = (c: Capitulo) => !c.avulsa || (!!c.peca && !MUDAS.includes(c.peca) && c.peca !== 'sumario' && c.peca !== 'mapa')
export const tituloNoSumario = (c: Capitulo) => (c.peca ? PECAS[c.peca].nome : c.titulo || 'Sem título')
/** Peças sem texto do autor: as que o livro escreve sozinho e a página de mapa. */
export const automatica = (c: Capitulo) => c.peca === 'sumario' || c.peca === 'indice' || c.peca === 'mapa'
/** Índice remissivo: cada termo marcado no texto, em ordem alfabética, com as páginas impressas em que aparece. */
export function htmlIndice(entradas: { termo: string; pagina: number }[], pg: Pagina): string {
  const linhas = agrupar(entradas.map(e => ({ termo: e.termo, onde: e.pagina }))).map(t => { const ps = [...new Set(t.onde.sort((a, b) => a - b).map(p => numeroDe(p, pg)).filter(Boolean))]; return `<p data-indice-linha="1">${xml(t.termo)}${ps.length ? ', ' + ps.join(', ') : ''}</p>` })
  return '<h2>Índice remissivo</h2>' + (linhas.join('') || '<p data-indice-linha="1"><em>Nenhum termo marcado ainda. Selecione uma palavra no texto e use o botão “Índice”.</em></p>')
}
/** Sumário do livro, com a página impressa de cada entrada (vazia enquanto o livro não foi medido). Com `comId`, cada linha diz de que capítulo é (a sala de leitores beta tira as que a pessoa não pode ver). */
export function htmlSumario(l: Livro, pg: Pagina, caps?: MedidaCap[], comId = false): string {
  return '<h2>Sumário</h2>' + l.capitulos.map((c, i) => (noSumario(c) ? `<p data-pag="${caps?.[i] ? numeroDe(caps[i].pagina, pg) : ''}"${comId ? ` data-cap="${xml(c.id)}"` : ''}>${xml(tituloNoSumario(c))}</p>` : '')).join('')
}

/** Número e cabeçalho corrente da k-ésima página de um capítulo que começa na página física `primeira`. */
export function margemDe(l: Livro, pg: Pagina, cap: Capitulo, primeira: number, k: number): Margem {
  const p = primeira + k
  if (cap.mapa ? !cap.mapa.numero : cap.peca && MUDAS.includes(cap.peca)) return { numero: '', lado: 'centro', cabeca: '' }
  let cabeca = ''
  if (pg.cabecalho.ativo && !cap.avulsa && k > 0 && p > pg.num.ocultas) {
    const t = p % 2 ? pg.cabecalho.impar : pg.cabecalho.par
    cabeca = t === 'titulo' ? l.titulo : t === 'autor' ? l.autor : t === 'capitulo' ? cap.titulo : ''
  }
  return { numero: numeroDe(p, pg), lado: ladoDe(p, pg.num.alinha), cabeca }
}

/** Parágrafos vazios precisam de uma linha para ocupar altura, como no editor. */
const comLinha = (html: string) => html.replace(/<(p|h[1-6])((?:\s[^>]*)?)><\/\1>/g, '<$1$2><br></$1>')

/** HTML do capítulo como nós inertes: sem scripts nem atributos que executem algo. */
function sanear(html: string): DocumentFragment {
  const d = new DOMParser().parseFromString(comLinha(html), 'text/html')
  d.querySelectorAll('script, iframe, object, embed, link, style, meta').forEach(e => e.remove())
  d.querySelectorAll('*').forEach(e => {
    for (const a of [...e.attributes]) if (/^on/i.test(a.name) || (/^(href|src)$/i.test(a.name) && !/^(data:image\/|https?:|#)/i.test(a.value.trim()))) e.removeAttribute(a.name)
  })
  const f = document.createDocumentFragment()
  f.append(...[...d.body.childNodes].map(n => document.importNode(n, true)))
  return f
}

/** Abertura do capítulo: "Capítulo N" (opcional), título e ornamento. A mesma na medição e no PDF; a tela desenha igual. */
export function ornamentoSvg(id: string) {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  svg.setAttribute('viewBox', `0 0 ${ORN_W} ${ORN_H}`)
  svg.setAttribute('width', String(ORN_W))
  svg.setAttribute('height', String(ORN_H))
  svg.dataset.orn = id
  const p = document.createElementNS(NS, 'path')
  p.setAttribute('d', ORNAMENTOS[id].d)
  p.setAttribute('fill', 'currentColor')
  svg.append(p)
  return svg
}

/** Marca a capitular na cópia estática do capítulo, pela mesma regra que o editor usa para desenhá-la. */
function porCapitular(raiz: HTMLElement, pg: Pagina) {
  const p = [...raiz.children].find(e => !(e.tagName === 'P' && e.hasAttribute('data-epigrafe')))
  if (!p || p.tagName !== 'P' || p.hasAttribute('data-verso') || /^(center|right)$/.test(p.getAttribute('data-alinha') ?? '')) return
  let n: Node | null = p.firstChild
  while (n && n.nodeType === 1 && /^(STRONG|B|EM|I|U|SPAN)$/.test((n as Element).tagName)) n = n.firstChild
  if (!n || n.nodeType !== 3 || !LETRA_CAPITULAR.test(n.textContent ?? '')) return
  const t = n as Text
  const resto = t.splitText(t.data.codePointAt(0)! > 0xffff ? 2 : 1)
  const s = document.createElement('span')
  s.className = 'capitular'
  t.replaceWith(s)
  s.append(t)
  const cs = getComputedStyle(s), lado = caudaCapitular(t.data, pg, cs.fontFamily, Number(cs.fontWeight) >= 600)
  if (lado !== null) { s.classList.add('desce'); s.style.paddingRight = lado + 'em' }
  void resto
}

/** Escreve o título, ou a linha abaixo dele, com os trechos que o autor coloriu à mão. */
function porLinha(el: HTMLElement, texto: string, cores: Capitulo['coresTit'], aparar = false) {
  if (!cores?.length) { el.textContent = aparar ? texto.trim() : texto; return }
  for (const p of pedacos(texto, cores, aparar)) { if (!p.cor) { el.append(p.t); continue } const s = document.createElement('span'); s.style.color = p.cor; s.textContent = p.t; el.append(s) }
}

/** A ilustração de abertura, no tamanho e no lado em que sai: o desenho da biblioteca com a cor do título, ou a imagem do autor. */
export function desenharIlus(pg: Pagina, cap: Capitulo): HTMLElement | null {
  const i = ilusDe(pg, cap), c = caixaIlus(pg, cap)
  if (!i || !c) return null
  const d = document.createElement('div'), daBib = arteDaBiblioteca(i.arte)
  d.className = 'ilus ' + c.alinha
  d.style.cssText = `width:${c.w}px;height:${c.h}px;margin-bottom:${c.espaco}px`
  if (daBib) d.innerHTML = svgDaArte(daBib)
  else { const im = document.createElement('img'); im.src = arteDoAutor(i.arte)!.src; im.alt = ''; d.append(im) }
  const e = d.firstElementChild as HTMLElement
  e.dataset.ilus = i.arte; e.setAttribute('aria-hidden', 'true')
  return d
}

/** Dá a um elemento o tamanho, as margens e as letras da folha do livro. */
export function vestirFolha(folha: HTMLElement, pg: Pagina, versos = false) {
  folha.className = 'folha paginada' + (versos ? ' em-versos' : '')
  for (const [k, v] of Object.entries(estiloFolha(pg))) {
    if (k.startsWith('--')) folha.style.setProperty(k, String(v))
    else (folha.style as any)[k] = typeof v === 'number' ? v + 'px' : v
  }
}

export function montar(cap: Capitulo, pg: Pagina, numero = 0) {
  const host = document.createElement('div')
  host.className = 'medicao'
  const folha = document.createElement('div')
  vestirFolha(folha, pg)
  if (!cap.avulsa) {
    const cabeca = document.createElement('div')
    cabeca.className = 'cabeca-cap'
    cabeca.style.height = cabecaDe(pg, cap) + 'px'
    cabeca.style.paddingTop = topoDe(pg, cap) + 'px'
    const il = desenharIlus(pg, cap)
    if (il) cabeca.append(il)
    if (comRotulo(pg, cap)) { const r = document.createElement('div'); r.className = 'rotulo-cap'; r.textContent = rotuloCap(numero); cabeca.append(r) }
    const t = document.createElement('div')
    t.className = 'titulo-cap'
    porLinha(t, cap.titulo, cap.coresTit)
    Object.assign(t.style, estiloTitulo(cap.tit))
    const o = document.createElement('div')
    o.className = 'ornamento'
    if (emblemaProprio(pg)) { o.className = 'ornamento proprio'; const im = document.createElement('img'); im.src = emblemaProprio(pg); im.alt = ''; im.dataset.emblema = '1'; o.append(im) }
    else if (ORNAMENTOS[pg.abertura.ornamento]) o.append(ornamentoSvg(pg.abertura.ornamento))
    if (cap.sub?.trim()) { const s = document.createElement('div'); s.className = 'sub-cap'; porLinha(s, cap.sub, cap.coresSub, true); cabeca.append(t, s, o) } else cabeca.append(t, o)
    folha.append(cabeca)
  }
  const texto = document.createElement('div')
  texto.className = 'texto'
  const raiz = document.createElement('div')
  raiz.className = 'ProseMirror'
  raiz.append(sanear(comNotas(comoNaPagina(cap.html, pg, cap))))
  if (pg.abertura.capitular && !cap.avulsa) porCapitular(raiz, pg)
  assentarLetras(raiz)
  texto.append(raiz)
  folha.append(texto)
  host.append(folha)
  document.body.append(host)
  curvarTudo(raiz)
  return { folha, raiz, desmontar: () => host.remove() }
}

/** Fontes pedidas dentro do texto do livro (vêm do Word, no DOCX importado), fora a do corpo. */
export function fontesNoTexto(livro: Livro) {
  const usadas = new Set<string>()
  for (const c of livro.capitulos) for (const m of c.html.matchAll(/font-family:\s*(?:&quot;|["'])?([^;"'&,]+)/g)) usadas.add(m[1].trim())
  return [...usadas]
}

/** Garante que as fontes do livro já carregaram antes de medir. */
export async function fontesProntas(livro: Livro) {
  const pg = paginaDe(livro), nomes = [pg.fonte, fonteTitulo(pg), 'Cormorant Garamond', ...fontesNoTexto(livro)].filter(Boolean)
  const usadas = new Set([...nomes, ...nomes.map(reservaDe).filter(Boolean)])
  const pedidos = [...usadas].flatMap(f => ['400', '700', 'italic 400', 'italic 700', '600'].map(v => document.fonts.load(`${v} 16px "${f}"`).catch(() => [])))
  await Promise.all(pedidos)
  if (livro.capitulos.some(c => c.mapa)) await letraDoMapa()
  await document.fonts.ready
}

/**
 * As palavras que não cabem na largura da página e quebram no meio, nos títulos e nas páginas avulsas (capa, rosto,
 * dedicatória): é onde a letra é grande, e onde trocar a fonte do livro estraga sem o autor perceber.
 */
export async function palavrasPartidas(livro: Livro): Promise<{ onde: string; palavra: string }[]> {
  const pg = paginaDe(livro), r: { onde: string; palavra: string }[] = [], faixa = document.createRange()
  await fontesProntas(livro)
  for (const c of livro.capitulos) {
    const html = c.avulsa ? c.html : (c.html.match(/<h[1-3]\b[^]*?<\/h[1-3]>/g) ?? []).join('')
    const { folha, desmontar } = montar({ ...c, html }, pg, 1), tw = document.createTreeWalker(folha, NodeFilter.SHOW_TEXT)
    for (let n: Node | null; (n = tw.nextNode());) for (const w of n.textContent!.matchAll(/[\p{L}\p{N}]{2,}/gu)) {
      faixa.setStart(n, w.index); faixa.setEnd(n, w.index + w[0].length)
      const q = [...faixa.getClientRects()].filter(x => x.width > 0.5)
      if (q.length > 1 && q.at(-1)!.top - q[0].top > q[0].height / 2) r.push({ onde: c.titulo.replace(/\s+/g, ' ').trim(), palavra: w[0] })
    }
    desmontar()
  }
  return r
}

export interface MedidaCap {
  /** página do livro em que o capítulo começa (a primeira é 1) */
  pagina: number
  /** quantas páginas ele toca */
  paginas: number
  /** altura já ocupada no alto da sua primeira página */
  inicio: number
  /** há uma página em branco antes dele, para que abra em página ímpar (ou par, no mapa de página dupla) */
  branca: boolean
  /** texto usado na medição quando não é o que está guardado (o sumário automático) */
  html?: string
  /** o número do capítulo, quando quem desenha não tem o livro inteiro para contar (a sala de leitores beta) */
  numero?: number
}
export interface Medida { caps: MedidaCap[]; total: number }
/** Abre em página ímpar quando a opção está ligada: os capítulos e as peças, menos os créditos (que ficam no verso do rosto). */
export const abreImpar = (c: Capitulo) => !c.avulsa || (!!c.peca && c.peca !== 'creditos' && c.peca !== 'mapa')

const memo = new Map<string, { paginas: number; restoFinal: number; marcas: { termo: string; k: number }[] }>()

/** Percorre o livro e diz onde cada capítulo começa e quantas páginas o livro tem. */
export async function medirLivro(livro: Livro, vivo: () => boolean = () => true, /** mede tudo de novo, sem confiar no que já foi medido nesta visita */ doZero = false): Promise<Medida | null> {
  const pg = paginaDe(livro), util = geoDe(pg).util, base = chavePagina(pg)
  await fontesProntas(livro)
  const caps: MedidaCap[] = []
  let prox = 1, usado = 0, antAvulsa = true
  // termos do índice achados até aqui, com a página física de cada um
  const termos: { termo: string; pagina: number }[] = []
  for (const cap of livro.capitulos) {
    if (!vivo()) return null
    if (cap.mapa) {
      // as metades do mapa de página dupla só se encontram se a primeira cair do lado esquerdo do livro aberto
      const branca = cap.mapa.modelo === 'dupla' && prox % 2 === 1, pagina = branca ? prox + 1 : prox, paginas = paginasDoMapa(cap.mapa)
      caps.push({ pagina, paginas, inicio: 0, branca })
      prox = pagina + paginas; usado = util; antAvulsa = true
      continue
    }
    const fluir = !pg.capNova && !cap.avulsa && !antAvulsa && usado > 0 && util - usado >= cabecaDe(pg, cap) + 90
    const inicio = (fluir ? usado : 0) + (cap.avulsa ? 0 : cabecaDe(pg, cap))
    // o sumário é medido com as suas linhas de agora; os números não mudam a altura
    // o índice sai com as páginas dos termos marcados antes dele (o que vem depois ainda não tem página)
    const html = cap.peca === 'sumario' ? htmlSumario(livro, pg) : cap.peca === 'indice' ? htmlIndice(termos, pg) : cap.html
    const chave = [base, inicio, cap.avulsa ? 1 : 0, html].join('\u0001')
    let m = doZero ? undefined : memo.get(chave)
    if (!m) {
      const { raiz, desmontar } = montar({ ...cap, html }, pg)
      try {
        const r = paginar(raiz, util, inicio, pg.viuvas, comVersos(pg, cap)), topo = raiz.getBoundingClientRect().top
        // em que página do capítulo (0 = a primeira) cai cada trecho marcado para o índice
        const marcas = cap.peca === 'indice' ? [] : [...raiz.querySelectorAll<HTMLElement>('span[data-indice]')].map(s => { const y = s.getBoundingClientRect().top - topo + 2; let k = 0; while (k + 1 < r.tops.length && r.tops[k + 1] <= y) k++; return { termo: s.dataset.indice ?? '', k } })
        m = { paginas: r.paginas, restoFinal: r.restoFinal, marcas }
      } finally { desmontar() }
      if (memo.size > 400) memo.clear()
      memo.set(chave, m)
      await new Promise(r => setTimeout(r))
    }
    let pagina = fluir ? prox - 1 : prox
    const branca = pg.impar && !fluir && pagina > 1 && pagina % 2 === 0 && abreImpar(cap)
    if (branca) pagina++
    caps.push({ pagina, paginas: m.paginas, inicio, branca, html: cap.peca === 'indice' ? html : undefined })
    for (const x of m.marcas) termos.push({ termo: x.termo, pagina: pagina + x.k })
    prox = pagina + m.paginas
    usado = util - m.restoFinal
    antAvulsa = !!cap.avulsa
  }
  livro.capitulos.forEach((c, i) => { if (c.peca === 'sumario') caps[i].html = htmlSumario(livro, pg, caps) })
  return { caps, total: prox - 1 }
}

/** Capítulo e página dentro dele (0 = a primeira) de cada trecho do livro que cai na página física p; vazio em uma página em branco. */
export function naPagina(medida: Medida, p: number): { i: number; k: number }[] {
  const r: { i: number; k: number }[] = []
  medida.caps.forEach((c, i) => { if (p >= c.pagina && p < c.pagina + c.paginas) r.push({ i, k: p - c.pagina }) })
  return r
}

/** Desenha a página física p como ela sai impressa: o trecho de cada capítulo que cai nela, as margens daquele lado, número e cabeçalho. */
export function desenharPagina(livro: Livro, medida: Medida, p: number, guias: boolean): HTMLElement {
  const pg = paginaDe(livro), g = geoDe(pg), mg = margensDe(p, pg)
  const folhaP = document.createElement('div')
  folhaP.className = 'pagina-previa' + (p % 2 ? ' impar' : ' par')
  folhaP.style.cssText = `width:${g.W}px;height:${g.H}px`
  const desloc = (mg.esq - pg.esq) * PX_MM
  let margem: Margem | null = null
  for (const { i, k } of naPagina(medida, p)) {
    const cap = livro.capitulos[i], med = medida.caps[i]
    if (cap.mapa) {
      const f = folhasDoMapa(cap.mapa, pg, livro, med.pagina)[k], im = document.createElement('img'), cor = corDaPagina(livro.cores, cap.id, k)
      im.className = 'previa-mapa'; im.src = f.src; im.alt = k ? '' : descricaoDoMapa(cap.mapa); im.draggable = false
      im.style.cssText = `left:${f.x}px;top:${f.y}px;width:${f.w}px;height:${f.h}px`
      if (cor?.fundo) folhaP.style.backgroundColor = cor.fundo
      if (cor?.texto) folhaP.style.color = cor.texto
      folhaP.append(im)
      margem = margemDe(livro, pg, cap, med.pagina, k)
      continue
    }
    const { folha, raiz, desmontar } = montar({ ...cap, html: med.html ?? cap.html }, pg, med.numero ?? numeroCap(livro, cap.id))
    try {
      const cortes = paginar(raiz, g.util, med.inicio, pg.viuvas, comVersos(pg, cap)), { tops } = cortes
      assentarSoltos(raiz, cortes, g)
      const r0 = raiz.getBoundingClientRect().top - folha.getBoundingClientRect().top
      // o título dentro de um texto curvado tem a cor que a página lhe dá: a curva é redesenhada já com ela
      const sua = corDaPagina(livro.cores, cap.id, k)
      if (sua && raiz.querySelector('.curvada')) { for (const [v, x] of Object.entries(variaveisCor(sua))) folha.style.setProperty(v, x); curvarTudo(raiz) }
      const cabeca = cap.avulsa ? 0 : cabecaDe(pg, cap)
      const de = k === 0 ? -cabeca : tops[k], ate = k + 1 < tops.length ? tops[k + 1] : tops[k] + g.util
      const janela = document.createElement('div')
      janela.className = 'previa-janela'
      janela.dataset.capitulo = cap.id
      janela.style.cssText = `top:${g.sup + de - tops[k]}px;height:${ate - de}px;width:${g.W}px`
      folha.style.top = -(r0 + de) + 'px'
      folha.style.left = desloc + 'px'
      // o que está fixado noutra página não aparece nesta; e o que passa da mancha de texto (uma arte que vai até a borda) vai
      // em camada própria, do tamanho da folha, porque a janela do texto termina onde o texto termina
      const daqui: HTMLElement[] = []
      for (const e of raiz.querySelectorAll<HTMLElement>('[data-na-pagina]')) {
        if (Number(e.dataset.naPagina) !== k) { e.style.visibility = 'hidden'; continue }
        const r = e.getBoundingClientRect(), y0 = raiz.getBoundingClientRect().top
        if (r.top - y0 < de - 1 || r.bottom - y0 > ate + 1) { e.dataset.foraDaMancha = e.dataset.camada === 'atras' ? 'atras' : 'frente'; daqui.push(e) }
      }
      const camada = (qual: string) => {
        if (!daqui.some(e => e.dataset.foraDaMancha === qual)) return
        const inteira = janela.cloneNode() as HTMLElement, copia = folha.cloneNode(true) as HTMLElement
        delete inteira.dataset.capitulo; inteira.classList.add('previa-soltos'); inteira.dataset.qual = qual; inteira.setAttribute('aria-hidden', 'true')
        inteira.style.top = '0'; inteira.style.height = g.H + 'px'
        copia.dataset.copia = String(i)
        copia.style.top = -(r0 + tops[k]) + g.sup + 'px'
        inteira.append(copia)
        folhaP.append(inteira)
      }
      janela.append(folha)
      camada('atras')
      folhaP.append(janela)
      camada('frente')
      for (const e of daqui) e.style.visibility = 'hidden'
    } finally { desmontar() }
    margem = margemDe(livro, pg, cap, med.pagina, k)
    // a cor escolhida para a página: o papel e a tinta, como na folha do Manuscrito e no PDF
    const cor = corDaPagina(livro.cores, cap.id, k)
    if (cor?.fundo && !folhaP.style.backgroundColor) folhaP.style.backgroundColor = cor.fundo
    for (const f of folhaP.querySelectorAll<HTMLElement>('.folha')) if (f === folha || f.dataset.copia === String(i)) for (const [v, x] of Object.entries(variaveisCor(cor))) f.style.setProperty(v, x)
    if (cor?.texto) { folhaP.style.color = cor.texto; for (const v of ['--texto', '--tinta', '--suave']) folhaP.style.setProperty(v, cor.texto) }
  }
  const texto = (t: string, cls: string, alto: boolean) => {
    const d = document.createElement('div')
    d.className = 'previa-margem ' + cls
    d.style.cssText = `left:${mg.esq * PX_MM}px;right:${mg.dir * PX_MM}px;${alto ? `top:0;height:${g.sup}px` : `bottom:0;height:${g.inf}px`}`
    const s = document.createElement('span'); s.textContent = t; d.append(s)
    folhaP.append(d)
  }
  if (margem?.cabeca) texto(margem.cabeca, 'centro corrente', true)
  if (margem?.numero) texto(margem.numero, margem.lado, pg.num.onde === 'cabecalho')
  if (guias) {
    const a = document.createElement('div')
    a.className = 'previa-guia'
    a.style.cssText = `left:${mg.esq * PX_MM}px;top:${g.sup}px;width:${(pg.largura - pg.esq - pg.dir) * PX_MM}px;height:${g.util}px`
    folhaP.append(a)
    if (perfilDe(livro)) { // com um perfil de impressão, também o que o corte pode pegar
      const s = document.createElement('div')
      s.className = 'previa-seguranca'; s.style.inset = SEGURANCA_MM * PX_MM + 'px'
      folhaP.append(s)
    }
  }
  return folhaP
}

/** O que a medição sabe de um capítulo e o HTML não diz: em que página dele cai cada bloco, o tamanho de cada figura e onde fica o que está fixado na folha. */
export interface Lugar { blocos: number[]; imgs: { w: number; h: number }[]; soltos: { k: number; x: number; y: number; w: number; h: number }[]; indice: number[]; /** as caixas de texto com curva ou giro, na ordem do texto; nulo para as outras */ efeitos: ({ svg: string | null; /** o giro já está dentro do svg */ noDesenho: boolean; w: number; h: number; giro: number; texto: string; figura: string | null } | null)[]; /** a página de cada trecho com cor aplicada à mão, na ordem do texto */ cores: number[]; paginas: number }
export async function lugaresDe(livro: Livro, pg: Pagina, cap: Capitulo, med: MedidaCap, comFiguras = false): Promise<Lugar> {
  const g = geoDe(pg), { folha, raiz, desmontar } = montar({ ...cap, html: med.html ?? cap.html }, pg, numeroCap(livro, cap.id))
  try {
    await Promise.all([...raiz.querySelectorAll('img')].map(im => im.decode().catch(() => {})))
    const cortes = paginar(raiz, g.util, med.inicio, pg.viuvas, comVersos(pg, cap)), { tops } = cortes
    assentarSoltos(raiz, cortes, g)
    const cy = raiz.getBoundingClientRect().top, cx = folha.getBoundingClientRect().left
    const qual = (y: number) => { let k = 0; while (k + 1 < tops.length && tops[k + 1] <= y + 1) k++; return k }
    return {
      paginas: tops.length,
      blocos: ([...raiz.children] as HTMLElement[]).map(e => qual(reto(e).top - cy)),
      imgs: [...raiz.querySelectorAll('img')].map(im => ({ w: im.offsetWidth, h: im.offsetHeight })),
      soltos: [...raiz.querySelectorAll<HTMLElement>('[data-ancora=pagina]')].map(e => {
        const r = e.getBoundingClientRect(), mx = (r.left + r.right) / 2, my = (r.top + r.bottom) / 2, k = Number(e.dataset.naPagina ?? qual(my - cy)), w = e.offsetWidth, h = e.offsetHeight
        return { k, w, h, x: mx - w / 2 - cx, y: g.sup + (my - h / 2 - cy - tops[k]) }
      }),
      efeitos: [...raiz.querySelectorAll<HTMLElement>('[data-caixa]')].map(e => {
        const giro = giroDe(e)
        if (!arranjoDe(e) && !giro) return null
        // a tinta da página em que o elemento está: é com ela que a figura e o desenho têm de sair
        const r = e.getBoundingClientRect(), cor = corDaPagina(livro.cores, cap.id, Number(e.dataset.naPagina ?? qual((r.top + r.bottom) / 2 - cy)))
        for (const [v, x] of Object.entries(variaveisCor(cor))) e.style.setProperty(v, x)
        e.style.color = corDoPapel(cor, 'texto') ?? '#000000'
        const a = desenharCurva(e)
        // com fundo ou traço, quem gira é a caixa; sem eles, o desenho já sai girado
        const noDesenho = !!a && !!giro && !e.hasAttribute('data-fundo') && !e.hasAttribute('data-borda')
        return { svg: a && svgDe(a, noDesenho ? giro : 0), noDesenho, w: e.offsetWidth, h: e.offsetHeight, giro, texto: a?.texto ?? (e.textContent ?? '').trim(), figura: comFiguras ? comoFigura(e) : null }
      }),
      cores: [...raiz.querySelectorAll(COM_COR)].map(s => qual((s.getClientRects()[0] ?? s.getBoundingClientRect()).top - cy + 2)),
      indice: [...raiz.querySelectorAll('span[data-indice]')].map(s => qual(s.getBoundingClientRect().top - cy + 2)),
    }
  } finally { desmontar() }
}

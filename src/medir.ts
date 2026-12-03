// Cópia estática do capítulo, fora da tela, com a mesma folha e os mesmos estilos do editor.
// Serve para contar as páginas do livro inteiro e para gerar o PDF exatamente como a prévia.
import type { Capitulo, Livro, Pagina } from './types'
import { cabecaDe, chavePagina, estiloFolha, geoDe, ORNAMENTOS, ORN_H, ORN_W, paginaDe, rotuloCap } from './pagina'
import { paginar } from './paginar'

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

export function montar(cap: Capitulo, pg: Pagina, numero = 0) {
  const host = document.createElement('div')
  host.className = 'medicao'
  const folha = document.createElement('div')
  folha.className = 'folha paginada'
  for (const [k, v] of Object.entries(estiloFolha(pg))) {
    if (k.startsWith('--')) folha.style.setProperty(k, String(v))
    else (folha.style as any)[k] = typeof v === 'number' ? v + 'px' : v
  }
  if (!cap.avulsa) {
    const cabeca = document.createElement('div')
    cabeca.className = 'cabeca-cap'
    cabeca.style.height = cabecaDe(pg) + 'px'
    cabeca.style.paddingTop = cabecaDe(pg) - cabecaDe({ ...pg, abertura: { ...pg.abertura, altura: 'alto' } }) + 'px'
    if (pg.abertura.numero) { const r = document.createElement('div'); r.className = 'rotulo-cap'; r.textContent = rotuloCap(numero); cabeca.append(r) }
    const t = document.createElement('div')
    t.className = 'titulo-cap'
    t.textContent = cap.titulo
    const o = document.createElement('div')
    o.className = 'ornamento'
    if (ORNAMENTOS[pg.abertura.ornamento]) o.append(ornamentoSvg(pg.abertura.ornamento))
    cabeca.append(t, o)
    folha.append(cabeca)
  }
  const texto = document.createElement('div')
  texto.className = 'texto'
  const raiz = document.createElement('div')
  raiz.className = 'ProseMirror'
  raiz.append(sanear(cap.html))
  texto.append(raiz)
  folha.append(texto)
  host.append(folha)
  document.body.append(host)
  return { folha, raiz, desmontar: () => host.remove() }
}

/** Garante que as fontes do livro já carregaram antes de medir. */
export async function fontesProntas(livro: Livro) {
  const usadas = new Set([paginaDe(livro).fonte, 'Cormorant Garamond'])
  for (const c of livro.capitulos) for (const m of c.html.matchAll(/font-family:\s*(?:&quot;|["'])?([^;"'&,]+)/g)) usadas.add(m[1].trim())
  const pedidos = [...usadas].flatMap(f => ['400', '700', 'italic 400', 'italic 700', '600'].map(v => document.fonts.load(`${v} 16px "${f}"`).catch(() => [])))
  await Promise.all(pedidos)
  await document.fonts.ready
}

export interface MedidaCap {
  /** página do livro em que o capítulo começa (a primeira é 1) */
  pagina: number
  /** quantas páginas ele toca */
  paginas: number
  /** altura já ocupada no alto da sua primeira página */
  inicio: number
}

const memo = new Map<string, { paginas: number; restoFinal: number }>()

/** Percorre o livro e diz onde cada capítulo começa e quantas páginas o livro tem. */
export async function medirLivro(livro: Livro, vivo: () => boolean = () => true): Promise<{ caps: MedidaCap[]; total: number } | null> {
  const pg = paginaDe(livro), util = geoDe(pg).util, base = chavePagina(pg)
  await fontesProntas(livro)
  const caps: MedidaCap[] = []
  let prox = 1, usado = 0, antAvulsa = true
  for (const cap of livro.capitulos) {
    if (!vivo()) return null
    const fluir = !pg.capNova && !cap.avulsa && !antAvulsa && usado > 0 && util - usado >= cabecaDe(pg) + 90
    const inicio = (fluir ? usado : 0) + (cap.avulsa ? 0 : cabecaDe(pg))
    const chave = [base, inicio, cap.html].join('\u0001')
    let m = memo.get(chave)
    if (!m) {
      const { raiz, desmontar } = montar(cap, pg)
      try { const r = paginar(raiz, util, inicio); m = { paginas: r.paginas, restoFinal: r.restoFinal } } finally { desmontar() }
      if (memo.size > 400) memo.clear()
      memo.set(chave, m)
      await new Promise(r => setTimeout(r))
    }
    const pagina = fluir ? prox - 1 : prox
    caps.push({ pagina, paginas: m.paginas, inicio })
    prox = pagina + m.paginas
    usado = util - m.restoFinal
    antAvulsa = !!cap.avulsa
  }
  return { caps, total: prox - 1 }
}

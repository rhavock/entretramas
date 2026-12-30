// Paginação visual: mede o texto já diagramado e decide onde cada página termina.
// Nada é inserido no conteúdo: as páginas são derivadas do texto e da configuração a cada mudança.
import { Extension } from '@tiptap/core'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet, type EditorView } from '@tiptap/pm/view'
import { ehVerso, linhaVazia, VAO, type Geo } from './pagina'
import type { Node } from '@tiptap/pm/model'
import { corDoPapel, type CorPagina } from './coresPagina'
import { reto } from './textoCurvo'

export interface Quebra {
  el: HTMLElement
  /** antes do bloco, depois dele (quebra manual) ou no começo de uma linha do parágrafo */
  tipo: 'antes' | 'depois' | 'linha'
  /** topo, na tela, da linha que abre a página nova (só para 'linha') */
  vivo: number
  /** espaço que sobrou em branco no pé da página que termina */
  resto: number
}
export interface Resultado {
  quebras: Quebra[]
  /** onde cada página começa, em px a partir do topo do texto */
  tops: number[]
  paginas: number
  /** espaço em branco no pé da última página */
  restoFinal: number
}

const FORA = '.pg-quebra, .ProseMirror-gapcursor, .ProseMirror-separator, .ProseMirror-trailingBreak'

/**
 * Distribui os blocos de `raiz` em páginas de altura útil `util`.
 * `inicio` é o quanto da primeira página já está ocupado (título do capítulo, fim do capítulo anterior).
 * Com `versos`, a estrofe que cabe em uma página vai inteira para ela, e a linha vazia entre estrofes não abre página.
 * Funciona tanto no editor (descontando as faixas de quebra já desenhadas) quanto em uma cópia estática.
 */
export function paginar(raiz: HTMLElement, util: number, inicio = 0, viuvas = false, versos = false): Resultado {
  const caixa = raiz.getBoundingClientRect()
  const escala = raiz.offsetWidth ? caixa.width / raiz.offsetWidth : 1
  const faixas = [...raiz.querySelectorAll<HTMLElement>('.pg-quebra')].map(w => { const r = w.getBoundingClientRect(); return { top: r.top, h: r.height } }).sort((a, b) => a.top - b.top)
  /** posição "natural": como se nenhuma faixa de quebra estivesse desenhada */
  const nat = (y: number) => { let s = 0; for (const f of faixas) { if (f.top < y - 0.5) s += f.h; else break } return (y - s - caixa.top) / escala }

  let T = -inicio
  const quebras: Quebra[] = [], tops = [T]
  const fim = () => T + util + 0.5
  const quebrar = (el: HTMLElement, tipo: Quebra['tipo'], y: number, vivo = 0) => { quebras.push({ el, tipo, vivo, resto: Math.max(0, T + util - y) }); T = y; tops.push(y) }

  const linhas = (b: HTMLElement) => {
    const cs = getComputedStyle(b)
    const lh = parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.2
    const rs: { t: number; b: number }[] = []
    const tw = document.createTreeWalker(b, NodeFilter.SHOW_TEXT)
    const faixa = document.createRange()
    for (let n; (n = tw.nextNode());) {
      if (n.parentElement?.closest('.pg-quebra')) continue
      faixa.selectNodeContents(n)
      for (const r of faixa.getClientRects()) if (r.height > 0) rs.push({ t: r.top, b: r.bottom })
    }
    rs.sort((x, y) => x.t - y.t)
    const grupos: { t: number; b: number }[] = []
    for (const r of rs) {
      const g = grupos.at(-1)
      if (g && r.t < g.b - Math.min(r.b - r.t, g.b - g.t) / 2) g.b = Math.max(g.b, r.b)
      else grupos.push({ ...r })
    }
    return grupos.map(g => { const c = nat((g.t + g.b) / 2), h = Math.max(lh, (g.b - g.t) / escala); return { top: c - h / 2, bottom: c + h / 2, vivo: g.t } })
  }

  const filhos = ([...raiz.children] as HTMLElement[]).filter(e => !e.matches(FORA) && e.getAttribute('data-ancora') !== 'pagina') // o que está fixado na folha não ocupa a fila
  let ultimo = 0
  filhos.forEach((b, i) => {
    const r = reto(b, escala)
    const top = nat(r.top), bottom = nat(r.bottom)
    ultimo = bottom
    if (b.matches('hr[data-quebra]')) { quebrar(b, 'depois', bottom); return }
    if (bottom <= fim()) {
      // um título não fica sozinho no pé da página: vai junto com o parágrafo que o segue
      const prox = filhos[i + 1]
      if (/^H\d$/.test(b.tagName) && top > T + 0.5 && prox && !prox.matches('hr')) {
        const l = linhas(prox)[0]
        if ((l ? l.bottom : nat(prox.getBoundingClientRect().bottom)) > fim()) quebrar(b, 'antes', top)
      }
      return
    }
    if (versos && ehVerso(b)) {
      if (linhaVazia(b)) {
        // o branco entre estrofes morre no pé da página; no fim do capítulo, não abre uma página só para ele
        if (filhos.slice(i + 1).some(e => !linhaVazia(e))) quebrar(b, 'depois', bottom)
        return
      }
      const daEstrofe = (e: HTMLElement | undefined) => ehVerso(e) && !linhaVazia(e)
      let a = i, z = i
      while (daEstrofe(filhos[a - 1])) a--
      while (daEstrofe(filhos[z + 1])) z++
      const topo = (k: number) => nat(filhos[k].getBoundingClientRect().top), pe = nat(filhos[z].getBoundingClientRect().bottom)
      // o subtítulo logo acima acompanha a estrofe
      const comTitulo = /^H\d$/.test(filhos[a - 1]?.tagName ?? '') ? a - 1 : a
      const de = [comTitulo, a].find(k => topo(k) > T + 0.5 && pe - topo(k) <= util)
      // estrofe maior que a página: parte-se, mas sem deixar um verso sozinho de nenhum dos lados
      const corte = de ?? (viuvas && z > a ? (i === a + 1 ? a : i === z ? i - 1 : i) : i)
      if (topo(corte) > T + 0.5) { quebrar(filhos[corte], 'antes', topo(corte)); if (bottom <= fim()) return }
    }
    // o texto curvado e o girado são uma peça só: não têm linhas por onde a página possa partir
    const ls = b.matches('.curvada, [data-caixa][data-giro]') ? [] : linhas(b)
    if (ls.length < 2) { if (top > T + 0.5) quebrar(b, 'antes', top); return }
    for (let k = 0; k < ls.length; k++) {
      const l = ls[k]
      if (l.bottom <= fim()) continue
      if (k === 0) { if (top > T + 0.5) quebrar(b, 'antes', top); continue }
      // sem linha sozinha: a última não vai só para a página seguinte (viúva) e a primeira não fica só no pé desta (órfã)
      let q = k
      if (viuvas) {
        if (q === ls.length - 1) q--
        if (q <= 1) q = 0
      }
      if (q === 0 && top > T + 0.5) { quebrar(b, 'antes', top); k--; continue }
      if (q === 0 || ls[q].top <= T + 0.5) q = k
      if (ls[q].top > T + 0.5) quebrar(b, 'linha', ls[q].top, ls[q].vivo)
    }
  })
  return { quebras, tops, paginas: tops.length, restoFinal: Math.max(0, T + util - ultimo) }
}

/**
 * Põe, numa cópia estática, cada elemento fixado na folha onde o editor o mostra. A altura guardada foi medida no editor,
 * que desenha entre as páginas o pé, o vão e o alto; na cópia o texto é contínuo, e sem o desconto tudo o que estivesse da
 * segunda página em diante sairia mais abaixo do que o autor pôs. A página de cada um fica escrita em `data-na-pagina`.
 */
export function assentarSoltos(raiz: HTMLElement, r: Resultado, g: Geo) {
  const soltos = [...raiz.querySelectorAll<HTMLElement>('[data-ancora=pagina]')].filter(e => !e.parentElement?.closest('[data-caixa]')) // dentro de uma caixa, o lugar é relativo a ela
  if (!soltos.length) return
  // no editor: onde começa o texto de cada página, e quanto há de faixas acima dele
  const faixas = [0]
  for (const q of r.quebras) faixas.push(faixas.at(-1)! + q.resto + g.inf + VAO + g.sup)
  for (const e of soltos) {
    const y = Number(e.getAttribute('data-y')) || 0, meio = y + e.offsetHeight / 2
    let k = 0
    while (k + 1 < r.tops.length && r.tops[k + 1] + faixas[k + 1] - g.sup - VAO / 2 <= meio) k++
    e.style.top = y - faixas[k] + 'px'
    e.dataset.naPagina = String(k)
  }
}

// ---------- no editor: as quebras viram faixas desenhadas entre as páginas ----------

export interface Contexto {
  geo: Geo
  /** altura já ocupada no alto da primeira página */
  inicio: number
  viuvas: boolean
  /** o capítulo é de poesia: as quebras respeitam as estrofes */
  versos?: boolean
  /** recuo automático ligado neste capítulo */
  corpo?: { semPrimeiro: boolean } | null
  /** linhas da capitular deste capítulo (0 = sem) */
  capitular?: number
  /** a letra desce até a linha de baixo? o respiro à direita dela, ou nulo */
  cauda?(letra: string, fonte: string, negrito: boolean): number | null
  /** o que vai nas margens da k-ésima página deste capítulo (0 = a primeira) */
  margem(k: number): Margem
  /** a cor própria da k-ésima página deste capítulo, ou nulo quando ela segue o papel do tema */
  cor?(k: number): CorPagina | null
  onde: 'cabecalho' | 'rodape'
  aoPaginar(paginas: number): void
  /** texto corrido, sem folha: nenhuma quebra é desenhada (a contagem oficial vem de medir.ts, e não daqui) */
  corrido?: boolean
}

/** Número e cabeçalho corrente de uma página. */
export interface Margem { numero: string; lado: 'esq' | 'centro' | 'dir'; cabeca: string }
const SEM: Margem = { numero: '', lado: 'centro', cabeca: '' }

// A faixa desenha o pé de uma página, o vão entre as folhas e o alto da seguinte — por isso carrega
// duas cores: a de quem termina, que pinta o resto e o pé, e a de quem começa, que pinta o alto.
interface Faixa { pos: number; linha: boolean; final: boolean; resto: number; esq: number; pe: Margem; topo: Margem; corPe: CorPagina | null; corTopo: CorPagina | null }

const chave = new PluginKey<DecorationSet>('paginacao')

function desenhar(f: Faixa, c: Contexto): HTMLElement {
  const g = c.geo
  const el = document.createElement(f.linha ? 'span' : 'div')
  el.className = 'pg-quebra' + (f.linha ? ' na-linha' : '') + (f.final ? ' final' : '')
  el.contentEditable = 'false'
  el.style.width = g.W + 'px'
  el.style.marginLeft = -f.esq + 'px'
  const parte = (classe: string, altura: number, m: Margem = SEM, num = false, corrente = false, cor: CorPagina | null = null) => {
    const d = document.createElement('span')
    d.className = classe
    d.style.height = altura + 'px'
    // o pé e o alto são parte da página, não do vão: quando ela tem cor própria, eles a acompanham,
    // senão o número e o cabeçalho ficariam numa tira branca em cima de uma página preta
    if (cor?.fundo) d.style.background = cor.fundo
    if (cor?.texto) d.style.color = cor.texto
    const texto = (cls: string, t: string) => { const n = document.createElement('span'); n.className = cls; n.style.padding = `0 ${g.dir}px 0 ${g.esq}px`; n.textContent = t; d.append(n) }
    if (corrente && m.cabeca) texto('pg-num pg-corrente', m.cabeca)
    if (num && m.numero) texto('pg-num ' + m.lado, m.numero)
    el.append(d)
    return d
  }
  parte('pg-resto', f.resto, SEM, false, false, f.corPe)
  parte('pg-pe', g.inf, f.pe, c.onde === 'rodape', false, f.corPe)
  if (!f.final) {
    parte('pg-vao', VAO)
    parte('pg-cabeca', g.sup, f.topo, c.onde === 'cabecalho', true, f.corTopo)
  }
  return el
}

/** a medida do navegador treme na quinta casa: sem arredondar, a mesma página pareceria outra a cada volta */
const arred = (v: number) => Math.round(v * 100) / 100

function calcular(view: EditorView, c: Contexto): { faixas: Faixa[]; paginas: number } {
  const raiz = view.dom as HTMLElement
  const res = paginar(raiz, c.geo.util, c.inicio, c.viuvas, c.versos)
  const nos = new Map<Element, { pos: number; tam: number }>()
  view.state.doc.forEach((no, pos) => { const d = view.nodeDOM(pos); if (d) nos.set(d as Element, { pos, tam: no.nodeSize }) })
  const esqRaiz = raiz.getBoundingClientRect().left
  const escala = raiz.offsetWidth ? raiz.getBoundingClientRect().width / raiz.offsetWidth : 1
  const faixas: Faixa[] = []
  res.quebras.forEach((q, i) => {
    const no = nos.get(q.el)
    if (!no) return
    let pos = q.tipo === 'depois' ? no.pos + no.tam : no.pos
    let esq = c.geo.esq
    if (q.tipo === 'linha') {
      // primeira posição do parágrafo que já está na linha que abre a página nova
      let a = no.pos + 1, b = no.pos + no.tam - 1
      while (a < b) {
        const m = (a + b) >> 1
        let naLinha = false
        try { naLinha = view.coordsAtPos(m, 1).top >= q.vivo - 1.5 } catch { naLinha = false }
        if (naLinha) b = m; else a = m + 1
      }
      pos = a
      esq += (q.el.getBoundingClientRect().left - esqRaiz) / escala
    }
    faixas.push({ pos, linha: q.tipo === 'linha', final: false, resto: arred(q.resto), esq, pe: c.margem(i), topo: c.margem(i + 1), corPe: c.cor?.(i) ?? null, corTopo: c.cor?.(i + 1) ?? null })
  })
  faixas.push({ pos: view.state.doc.content.size, linha: false, final: true, resto: arred(res.restoFinal), esq: c.geo.esq, pe: c.margem(res.paginas - 1), topo: SEM, corPe: c.cor?.(res.paginas - 1) ?? null, corTopo: null })
  return { faixas, paginas: res.paginas }
}

/**
 * A cor de cada papel (título, subtítulo, corpo) no trecho de uma página. O que tem cor aplicada à mão fica de fora:
 * a decoração é desenhada por dentro das marcas do texto, e cobriria a cor que o autor escolheu ali (US04, RF05).
 */
function pintar(doc: Node, de: number, ate: number, c: CorPagina): Decoration[] {
  const r: Decoration[] = []
  let a = -1, b = -1, cor = ''
  const fechar = () => { if (cor && b > a) r.push(Decoration.inline(a, b, { style: `color:${cor}` })); a = b = -1; cor = '' }
  doc.nodesBetween(de, ate, (no, pos) => {
    // a pausa de cena e o marcador de lista não são letra: a cor vai no próprio elemento
    if ((no.type.name === 'horizontalRule' || no.type.name === 'listItem') && pos >= de && c.texto) r.push(Decoration.node(pos, pos + no.nodeSize, { style: `color:${c.texto}` }))
    // o número de uma linha do sumário é desenhado pela folha de estilo, a partir do parágrafo
    if (no.attrs.pag != null && c.texto) r.push(Decoration.node(pos, pos + no.nodeSize, { style: `color:${c.texto}` }))
    if (!no.isTextblock) return true
    const nivel = no.type.name === 'heading' ? Number(no.attrs.level) : 0
    const sua = corDoPapel(c, !nivel ? 'texto' : nivel < 3 ? 'titulo' : 'subtitulo') ?? ''
    no.forEach((f, desloc) => {
      const ini = Math.max(de, pos + 1 + desloc), fim = Math.min(ate, pos + 1 + desloc + f.nodeSize)
      if (fim <= ini) return
      if (!sua || f.marks.some(m => m.attrs.color)) return fechar()
      if (cor !== sua) { fechar(); a = ini; cor = sua }
      b = fim
    })
    return false
  })
  fechar()
  return r
}

/** Extensão do editor que mantém as faixas de quebra de página em dia com o texto e com a configuração. */
export function Paginacao(ctx: { current: Contexto | null }) {
  return Extension.create({
    name: 'paginacao',
    addProseMirrorPlugins() {
      let ultima = '', pedido = 0, voltas = 0, postas = 0
      const refazer = (view: EditorView) => {
        cancelAnimationFrame(pedido)
        pedido = requestAnimationFrame(() => {
          const c = ctx.current
          if (!c || view.isDestroyed) return
          if (c.corrido) {
            c.aoPaginar(1)
            if (ultima === 'corrido') return
            ultima = 'corrido'; voltas = 0
            view.dispatch(view.state.tr.setMeta(chave, DecorationSet.empty).setMeta('addToHistory', false))
            return
          }
          const { faixas, paginas } = calcular(view, c)
          const nova = JSON.stringify(faixas) + '|' + [c.geo.W, c.geo.sup, c.geo.inf, c.onde].join()
          c.aoPaginar(paginas)
          // Mudar a formatação de um parágrafo (recuo, alinhamento, espaço) troca o nó, e o editor joga fora as faixas
          // encostadas nele. Se a conta dá o mesmo de antes, elas precisam voltar assim mesmo: sem elas, a página
          // termina na última linha do texto, sem o branco e sem o pé.
          const noLugar = chave.getState(view.state)?.find() ?? []
          const inteiras = noLugar.length === postas && faixas.every(f => noLugar.some(d => d.from === f.pos))
          if (nova === ultima && inteiras) { voltas = 0; return }
          if (++voltas > 6) return // a medição não estabilizou; fica com o último desenho em vez de girar em falso
          ultima = nova
          const decos: Decoration[] = faixas.map(f => Decoration.widget(f.pos, () => desenhar(f, c), { side: -1, ignoreSelection: true, key: JSON.stringify(f) + c.onde + c.geo.W }))
          // A cor do texto de uma página vai por decoração, e não por estilo escrito no DOM: o editor
          // refaz o DOM a cada tecla, e um estilo posto à mão some na primeira letra que se digita.
          // A decoração é dele, então ele a leva consigo. O trecho de cada página vai de uma faixa à
          // seguinte, que são as mesmas posições por onde a página quebra — então texto e fundo nunca
          // discordam sobre onde a página começa.
          let de = 0
          faixas.forEach((f, k) => {
            const cor = c.cor?.(k)
            if (cor && f.pos > de) decos.push(...pintar(view.state.doc, de, f.pos, cor))
            de = f.pos
          })
          const desenho = DecorationSet.create(view.state.doc, decos)
          postas = desenho.find().length
          view.dispatch(view.state.tr.setMeta(chave, desenho).setMeta('addToHistory', false))
        })
      }
      return [new Plugin<DecorationSet>({
        key: chave,
        state: {
          init: () => DecorationSet.empty,
          apply: (tr, set) => (tr.getMeta(chave) as DecorationSet | undefined) ?? set.map(tr.mapping, tr.doc),
        },
        props: { decorations: state => chave.getState(state) },
        view(view) {
          const obs = new ResizeObserver(() => refazer(view))
          obs.observe(view.dom)
          document.fonts?.ready.then(() => refazer(view))
          refazer(view)
          return {
            update: (v, antes) => { if (!v.state.doc.eq(antes.doc)) voltas = 0; refazer(v) },
            destroy: () => { obs.disconnect(); cancelAnimationFrame(pedido) },
          }
        },
      })]
    },
  })
}

/** Pede ao editor que refaça a paginação (a configuração da página mudou). */
export const repaginar = (view: EditorView) => view.dispatch(view.state.tr.setMeta('repaginar', true).setMeta('addToHistory', false))

/** Onde começa, no texto, a página em que está a posição `pos` (0 = a primeira página do capítulo). */
export function inicioDaPagina(state: import('@tiptap/pm/state').EditorState, pos: number): number {
  const fim = state.doc.content.size
  let inicio = 0
  for (const d of chave.getState(state)?.find(0, pos) ?? []) if (d.from <= pos && d.from < fim && d.from > inicio) inicio = d.from
  return inicio
}

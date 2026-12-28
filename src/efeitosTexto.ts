// O que se faz com um elemento de texto inteiro: criá-lo a partir de um parágrafo, devolvê-lo ao texto, duplicá-lo,
// mudar a letra dele toda. Cada gesto é uma transação só, para caber num Ctrl+Z (RN04).
import type { Editor } from '@tiptap/core'
import { Fragment, type Mark, type Node as PMNode } from '@tiptap/pm/model'
import { NodeSelection, TextSelection, type EditorState } from '@tiptap/pm/state'
import { elementosDo } from './elementos'
import { arranjoDe } from './textoCurvo'

type At = Record<string, any>
/** O que um texto recebe ao ganhar um efeito: um arco que já se vê, para a pessoa partir dele. */
export const EFEITO_INICIAL: At = { curva: 40 }

/** A caixa em que se está agora: a selecionada, ou aquela em que o cursor escreve. */
export function caixaAtual(state: EditorState): { pos: number; no: PMNode } | null {
  const s = state.selection
  if (s instanceof NodeSelection && s.node.type.name === 'caixaTexto') return { pos: s.from, no: s.node }
  for (let d = s.$from.depth; d > 0; d--) if (s.$from.node(d).type.name === 'caixaTexto') return { pos: s.$from.before(d), no: s.$from.node(d) }
  return null
}

/** Os parágrafos e títulos que a seleção toca, quando todos podem virar um elemento. Listas e tabelas ficam onde estão. */
export function blocosDaSelecao(state: EditorState): { de: number; ate: number; nos: PMNode[] } | null {
  const { $from, $to } = state.selection
  if (caixaAtual(state) || $from.depth < 1 || $to.depth < 1) return null
  const a = $from.index(0), b = $to.index(0), nos: PMNode[] = []
  for (let i = a; i <= b; i++) nos.push(state.doc.child(i))
  if (!nos.every(n => n.type.name === 'paragraph' || n.type.name === 'heading') || !nos.some(n => n.textContent.trim())) return null
  return { de: $from.before(1), ate: $to.after(1), nos }
}

// O formato de antes é guardado sem o texto: só o tipo de cada parágrafo e as marcas de cada trecho, pelo tamanho. Uma
// frase apagada depois não fica escondida dentro do manuscrito, e a volta usa sempre o texto de agora (RN05).
interface Bloco { t: string; a: At; m: [number, unknown[]][] }
function formatoDe(nos: PMNode[]): string {
  const v: Bloco[] = nos.map(n => {
    const m: Bloco['m'] = []
    n.forEach(f => m.push([f.nodeSize, f.marks.map(x => x.toJSON())]))
    return { t: n.type.name, a: Object.fromEntries(Object.entries(n.attrs).filter(([, x]) => x != null)), m }
  })
  return JSON.stringify(v).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

/** Transforma os parágrafos da seleção num elemento de texto, com o mesmo conteúdo e o mesmo formato. */
export function aplicarEfeito(editor: Editor, at: At = EFEITO_INICIAL): boolean {
  const alvo = blocosDaSelecao(editor.state)
  if (!alvo) return false
  const tr = editor.view.state.tr
  tr.replaceWith(alvo.de, alvo.ate, editor.schema.nodes.caixaTexto.create({ ...at, origem: formatoDe(alvo.nos) }, alvo.nos))
  tr.setSelection(NodeSelection.create(tr.doc, alvo.de))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
  return true
}

/** Põe um texto novo depois do parágrafo do cursor, já curvado e pronto para ser escrito por cima. */
export function criarTexto(editor: Editor, at: At = EFEITO_INICIAL) {
  const { $from } = editor.state.selection, { schema } = editor
  const pos = $from.depth === 0 ? $from.pos : $from.after(1)
  const p = schema.nodes.paragraph.create({ alinha: 'center' }, schema.text('Escreva aqui o seu texto', [schema.marks.textStyle.create({ fontSize: '18pt' })]))
  const tr = editor.view.state.tr.insert(pos, schema.nodes.caixaTexto.create(at, p))
  // o texto de exemplo entra marcado: a primeira tecla o substitui
  tr.setSelection(TextSelection.create(tr.doc, pos + 2, pos + 2 + p.content.size))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}

/** Muda atributos do elemento sem largar dele: a seleção continua como estava. */
export function mudarCaixa(editor: Editor, m: At) {
  const c = caixaAtual(editor.state)
  if (!c) return
  const noNo = editor.state.selection instanceof NodeSelection, tr = editor.view.state.tr.setNodeMarkup(c.pos, undefined, { ...c.no.attrs, ...m })
  if (noNo) tr.setSelection(NodeSelection.create(tr.doc, c.pos))
  editor.view.dispatch(tr)
}

/** Muda a letra do elemento inteiro: fonte, tamanho e cor (nulo volta ao padrão), negrito e itálico. */
export function mudarLetra(editor: Editor, m: { fontFamily?: string | null; fontSize?: string | null; color?: string | null; bold?: boolean; italic?: boolean }) {
  const c = caixaAtual(editor.state)
  if (!c) return
  const { textStyle, bold, italic } = editor.schema.marks, tr = editor.view.state.tr, de = c.pos + 1, ate = c.pos + c.no.nodeSize - 1
  const { bold: b, italic: i, ...estilo } = m
  if (b !== undefined) { if (b) tr.addMark(de, ate, bold.create()); else tr.removeMark(de, ate, bold) }
  if (i !== undefined) { if (i) tr.addMark(de, ate, italic.create()); else tr.removeMark(de, ate, italic) }
  if (Object.keys(estilo).length) c.no.descendants((n, p) => {
    if (!n.isText) return
    const x = c.pos + 1 + p, tem = n.marks.find(k => k.type === textStyle)?.attrs ?? {}
    const novo = { ...tem, ...estilo }
    tr.removeMark(x, x + n.nodeSize, textStyle)
    if (Object.values(novo).some(v => v != null)) tr.addMark(x, x + n.nodeSize, textStyle.create(novo))
  })
  if (tr.docChanged) editor.view.dispatch(tr)
}

/** A letra do elemento, lida do primeiro trecho escrito. */
export function letraDe(no: PMNode): { fontFamily?: string; fontSize?: string; color?: string; bold: boolean; italic: boolean; alinha: string | null } {
  let t: PMNode | null = null, alinha: string | null = null
  no.descendants(n => { if (n.isTextblock && !t) alinha = n.attrs.alinha ?? null; if (n.isText && !t) t = n; return !t })
  const marcas = (t as PMNode | null)?.marks ?? []
  return { ...(marcas.find(m => m.type.name === 'textStyle')?.attrs ?? {}), bold: marcas.some(m => m.type.name === 'bold'), italic: marcas.some(m => m.type.name === 'italic'), alinha }
}

/** O alinhamento de todos os parágrafos do elemento, que numa curva é o lugar do texto ao longo dela. */
export function alinharCaixa(editor: Editor, alinha: string | null) {
  const c = caixaAtual(editor.state)
  if (!c) return
  const tr = editor.view.state.tr
  c.no.descendants((n, p) => { if (n.isTextblock) tr.setNodeMarkup(c.pos + 1 + p, undefined, { ...n.attrs, alinha }) })
  if (editor.state.selection instanceof NodeSelection) tr.setSelection(NodeSelection.create(tr.doc, c.pos))
  editor.view.dispatch(tr)
}

/** Põe o cursor no texto do elemento, depois da última letra. */
export function escreverNaCaixa(editor: Editor) {
  const c = caixaAtual(editor.state)
  if (!c) return
  editor.view.dispatch(editor.view.state.tr.setSelection(TextSelection.near(editor.view.state.doc.resolve(c.pos + c.no.nodeSize - 1), -1)))
  editor.view.focus()
}

/** Uma cópia com tudo igual, logo depois do original e independente dele (RN13). A que está fixada na página nasce um pouco ao lado, para se ver que são duas. */
export function duplicarCaixa(editor: Editor) {
  const c = caixaAtual(editor.state)
  if (!c) return
  const at = { ...c.no.attrs, grupo: null, ...(c.no.attrs.ancora === 'pagina' ? { x: (c.no.attrs.x ?? 0) + 3, y: (c.no.attrs.y ?? 0) + 24 } : {}) }
  const onde = c.pos + c.no.nodeSize, tr = editor.view.state.tr.insert(onde, c.no.type.create(at, c.no.content))
  tr.setSelection(NodeSelection.create(tr.doc, onde))
  editor.view.dispatch(tr.scrollIntoView())
  editor.view.focus()
}

/** Dá a um parágrafo o formato guardado, trecho por trecho. */
function comFormato(no: PMNode, b: Bloco): PMNode {
  const s = no.type.schema, partes: PMNode[] = []
  let p = 0
  for (const [n, ms] of b.m) {
    const marcas = ms.map(m => s.markFromJSON(m) as Mark)
    no.content.cut(p, p + n).forEach(f => { partes.push(f.mark(marcas)) })
    p += n
  }
  return s.nodes[b.t].create(b.a, Fragment.fromArray(partes))
}

/**
 * Desfaz o elemento e devolve o texto dele à fila, com o formato que tinha antes. Se o texto mudou desde então, não há
 * como saber que trecho era o quê: fica o texto de agora, com a fonte, o tamanho, a cor e o alinhamento do original.
 */
export function restaurarTexto(editor: Editor): boolean {
  const c = caixaAtual(editor.state)
  if (!c?.no.attrs.origem) return false
  let antes: Bloco[]
  try { antes = JSON.parse(c.no.attrs.origem) } catch { return false }
  const nos: PMNode[] = [], s = editor.schema
  c.no.forEach((n, _d, i) => {
    const b = antes[i] ?? antes[0]
    if (!b || !n.isTextblock || !s.nodes[b.t]) { nos.push(n); return }
    if (antes[i] && b.m.reduce((t, x) => t + x[0], 0) === n.content.size) { nos.push(comFormato(n, b)); return }
    const estilo = b.m[0]?.[1].map(m => s.markFromJSON(m) as Mark).find(m => m.type.name === 'textStyle')
    const partes: PMNode[] = []
    n.forEach(f => { const m = f.marks.filter(x => x.type.name !== 'textStyle'); partes.push(f.mark(estilo ? estilo.addToSet(m) : m)) })
    nos.push(s.nodes[b.t].create(b.a, Fragment.fromArray(partes)))
  })
  const tr = editor.view.state.tr.replaceWith(c.pos, c.pos + c.no.nodeSize, nos)
  tr.setSelection(TextSelection.near(tr.doc.resolve(c.pos + 1)))
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

/** Diminui a letra o bastante para o texto caber na curva que tem. */
export function caberNaCurva(editor: Editor, padraoPt: number) {
  const c = caixaAtual(editor.state), dom = c && (editor.view.nodeDOM(c.pos) as HTMLElement | null), a = dom && arranjoDe(dom)
  if (!c || !a || a.uso <= 1) return
  const { textStyle } = editor.schema.marks, tr = editor.view.state.tr
  // o espaço entre letras não encolhe com a letra, e tira a parte dele do que sobra para elas
  const letras = a.glifos.reduce((s, g) => s + g.larg, 0), espaco = (c.no.attrs.espaco ?? 0) / 0.75 * a.glifos.length, k = Math.max(0.2, Math.min(0.97, ((letras + espaco) / a.uso - espaco) / letras * 0.98))
  c.no.descendants((n, p) => {
    if (!n.isText) return
    const x = c.pos + 1 + p, tem = n.marks.find(m => m.type === textStyle)?.attrs ?? {}
    const pt = Math.max(4, Math.floor((parseFloat(tem.fontSize) || padraoPt) * k * 2) / 2)
    tr.addMark(x, x + n.nodeSize, textStyle.create({ ...tem, fontSize: pt + 'pt' }))
  })
  editor.view.dispatch(tr)
}

/** Um passo para cima ou para baixo entre os elementos da mesma camada, ou até a ponta. Devolve se havia para onde ir. */
export function moverCamada(editor: Editor, pos: number, para: 'frente' | 'tras' | 'avancar' | 'recuar', testar = false): boolean {
  const todos = elementosDo(editor.state.doc), eu = todos.find(e => e.pos === pos)
  if (!eu) return false
  // empate de ordem se resolve pela posição no documento, que é como a tela empilha
  const fila = todos.filter(e => (e.attrs.camada ?? null) === (eu.attrs.camada ?? null)).sort((a, b) => (a.attrs.ordem ?? 0) - (b.attrs.ordem ?? 0) || a.pos - b.pos)
  const i = fila.indexOf(eu), j = para === 'frente' ? fila.length - 1 : para === 'tras' ? 0 : para === 'avancar' ? i + 1 : i - 1
  if (j < 0 || j >= fila.length || j === i) return false
  if (testar) return true
  fila.splice(i, 1); fila.splice(j, 0, eu)
  const tr = editor.view.state.tr
  // ordens seguidas a partir de zero; só é reescrito quem muda de lugar
  fila.forEach((e, n) => { if ((e.attrs.ordem ?? 0) !== n) { const no = tr.doc.nodeAt(e.pos); if (no) tr.setNodeMarkup(e.pos, undefined, { ...no.attrs, ordem: n }) } })
  tr.setSelection(NodeSelection.create(tr.doc, pos))
  editor.view.dispatch(tr)
  editor.view.focus()
  return true
}

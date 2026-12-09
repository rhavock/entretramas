// Localizar e substituir no manuscrito: a mesma procura serve ao editor aberto (com realce) e aos capítulos
// que ainda não estão desenhados na tela (lidos do texto guardado, pelo mesmo esquema do editor).
import { Editor, Extension } from '@tiptap/core'
import type { Node as NoPM } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { extensoes, LEITURA } from './formato'

export interface Procura { termo: string; caixa: boolean; inteira: boolean }
export interface Achado { from: number; to: number }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Expressão da procura; null quando não há o que procurar. */
export function regexDe(p: Procura | null): RegExp | null {
  if (!p || !p.termo) return null
  const corpo = esc(p.termo)
  return new RegExp(p.inteira ? `(?<![\\p{L}\\p{N}_])${corpo}(?![\\p{L}\\p{N}_])` : corpo, p.caixa ? 'gu' : 'giu')
}

/** Ocorrências no documento, na ordem do texto. Uma ocorrência não atravessa parágrafos, imagens nem quebras de linha. */
export function achar(doc: NoPM, re: RegExp): Achado[] {
  const out: Achado[] = []
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true
    let s = ''
    no.forEach(f => { s += f.isText ? f.text ?? '' : '￼'.repeat(f.nodeSize) })
    for (const m of s.matchAll(re)) if (m[0].length) out.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length })
    return false
  })
  return out
}

interface Estado { re: RegExp | null; atual: number; decos: DecorationSet }
export const chaveBusca = new PluginKey<Estado>('busca')
/** Realça as ocorrências no editor; a procura e a ocorrência atual chegam por `tr.setMeta(chaveBusca, { re, atual })`. */
export const Busca = Extension.create({
  name: 'busca',
  addProseMirrorPlugins() {
    return [new Plugin<Estado>({
      key: chaveBusca,
      state: {
        init: () => ({ re: null, atual: -1, decos: DecorationSet.empty }),
        apply(tr, v, _antes, novo) {
          const m = tr.getMeta(chaveBusca) as { re: RegExp | null; atual: number } | undefined
          if (!m && !tr.docChanged) return v
          const re = m ? m.re : v.re, atual = m ? m.atual : v.atual
          if (!re) return { re, atual: -1, decos: DecorationSet.empty }
          return { re, atual, decos: DecorationSet.create(novo.doc, achar(novo.doc, re).map((a, i) => Decoration.inline(a.from, a.to, { class: 'busca-achado' + (i === atual ? ' atual' : '') }))) }
        },
      },
      props: { decorations(state) { return chaveBusca.getState(state)?.decos } },
    })]
  },
})

// ---------- capítulos fora da tela: lidos do HTML guardado ----------
let leitor: Editor | undefined
const ler = () => (leitor ??= new Editor({ extensions: extensoes(), content: '', parseOptions: LEITURA }))
const memo = new Map<string, { html: string; doc: NoPM }>()
/** O texto guardado de um capítulo como documento do editor (guardado em memória enquanto o texto não muda). */
export function docDe(id: string, html: string): NoPM {
  const m = memo.get(id)
  if (m && m.html === html) return m.doc
  const ed = ler()
  ed.commands.setContent(html, { emitUpdate: false, parseOptions: LEITURA })
  const doc = ed.state.doc
  memo.set(id, { html, doc })
  return doc
}

/** Troca todas as ocorrências dentro de um editor, em uma transação só (um único desfazer). Devolve quantas trocou. */
export function trocarTudo(ed: Editor, re: RegExp, por: string): number {
  const ms = achar(ed.state.doc, re)
  if (!ms.length) return 0
  let tr = ed.state.tr
  for (const a of [...ms].reverse()) tr = por ? tr.insertText(por, a.from, a.to) : tr.delete(a.from, a.to)
  ed.view.dispatch(tr)
  return ms.length
}
/** O mesmo, sobre o HTML guardado de um capítulo que não está aberto. */
export function trocarNoHtml(html: string, re: RegExp, por: string): { html: string; n: number } {
  const ed = ler()
  ed.commands.setContent(html, { emitUpdate: false, parseOptions: LEITURA })
  const n = trocarTudo(ed, re, por)
  return { html: n ? ed.getHTML() : html, n }
}

/**
 * Tab no começo de um parágrafo vira o recuo de primeira linha (o caractere de tabulação estica nas linhas justificadas e
 * desalinha o parágrafo). Onde o parágrafo já abre recuado sozinho, o Tab só sai; nos demais entra o recuo da página.
 * Devolve o mesmo HTML quando não há o que trocar.
 */
export function tabsEmRecuo(html: string, recuoPg: number): string {
  if (!html.includes('\t')) return html
  const ed = ler()
  ed.commands.setContent(html, { emitUpdate: false, parseOptions: LEITURA })
  let tr = ed.state.tr, mudou = false, anterior = ''
  ed.state.doc.forEach((no, pos, i) => {
    const antes = anterior
    anterior = no.type.name
    if (no.type.name !== 'paragraph' || !no.firstChild?.isText || !no.firstChild.text!.startsWith('\t')) return
    const p = tr.mapping.map(pos)
    const sozinho = recuoPg > 0 && i > 0 && antes === 'paragraph' && no.attrs.alinha !== 'center' && no.attrs.alinha !== 'right'
    if (!sozinho && no.attrs.recuo == null) tr = tr.setNodeMarkup(p, undefined, { ...no.attrs, recuo: recuoPg > 0 ? recuoPg : 1.27 })
    tr = tr.delete(p + 1, p + 2)
    mudou = true
  })
  if (!mudou) return html
  ed.view.dispatch(tr)
  return ed.getHTML()
}

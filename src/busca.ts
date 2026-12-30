// Localizar e substituir no manuscrito: a mesma procura serve ao editor aberto (com realce) e aos capítulos
// que ainda não estão desenhados na tela (lidos do texto guardado, pelo mesmo esquema do editor).
import { Editor, Extension } from '@tiptap/core'
import type { Node as NoPM } from '@tiptap/pm/model'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { extensoes, LEITURA } from './formato'

export interface Procura { termo: string; caixa: boolean; inteira: boolean; /** diferenciar acentos */ acento?: boolean }
export interface Achado { from: number; to: number }

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** As letras que têm forma acentuada em português e nas línguas vizinhas. */
const FORMAS: Record<string, string> = { a: 'aáàâãäå', e: 'eéèêë', i: 'iíìîï', o: 'oóòôõö', u: 'uúùûü', c: 'cç', n: 'nñ', y: 'yýÿ' }
/**
 * O termo como expressão. Sem diferenciar acentos, a letra digitada sem acento vale por todas as formas dela, e a
 * digitada com acento continua exigindo o seu: "sotao" acha "sótão", mas "avó" não acha "avô". A troca é feita na
 * expressão, e não no texto, para as posições continuarem sendo as do manuscrito. A marca solta (U+0300 a U+036F) é o
 * acento separado da letra, que chega em textos colados de outros sistemas.
 */
function corpoDe(termo: string, acento: boolean): string {
  let r = ''
  for (const c of termo.normalize('NFC')) {
    const formas = acento ? undefined : FORMAS[c.toLowerCase()]
    const solta = c.normalize('NFD')
    if (formas) r += `[${c === c.toLowerCase() ? formas : formas.toUpperCase()}][\\u0300-\\u036f]*`
    else if (solta !== c) r += `(?:${esc(c)}|${esc(solta)})`
    else if (!acento && /['‘’]/.test(c)) r += "['‘’]"
    else if (!acento && /["“”]/.test(c)) r += '["“”]'
    // sem isto, "avo" com os acentos contando acharia o começo de um "avó" de acento solto
    else r += esc(c) + (acento && /\p{L}/u.test(c) ? '(?![\\u0300-\\u036f])' : '')
  }
  return r
}
/** Expressão da procura; null quando não há o que procurar. */
export function regexDe(p: Procura | null): RegExp | null {
  if (!p || !p.termo) return null
  const corpo = corpoDe(p.termo, !!p.acento)
  return new RegExp(p.inteira ? `(?<![\\p{L}\\p{N}_])${corpo}(?![\\p{L}\\p{N}_])` : corpo, p.caixa ? 'gu' : 'giu')
}

/** Uma ocorrência com o texto em volta, para a lista de trechos. */
export interface Trecho { antes: string; meio: string; depois: string }
const VOLTA = 48
/** O achado com o que há em volta, cortado entre palavras. */
export function trechoDe(s: string, de: number, ate: number): Trecho {
  let a = Math.max(0, de - VOLTA), b = Math.min(s.length, ate + VOLTA * 1.5)
  if (a > 0) { const e = s.indexOf(' ', a); a = e >= 0 && e < de ? e + 1 : a }
  if (b < s.length) { const e = s.lastIndexOf(' ', b); b = e > ate ? e : b }
  const limpo = (x: string) => x.replaceAll('￼', ' ')
  return { antes: (a > 0 ? '…' : '') + limpo(s.slice(a, de)), meio: limpo(s.slice(de, ate)), depois: limpo(s.slice(ate, b)) + (b < s.length ? '…' : '') }
}

/** Ocorrências num texto corrido, como o título de um capítulo. */
export const acharEm = (s: string, re: RegExp): { de: number; ate: number }[] => [...s.matchAll(re)].filter(m => m[0].length).map(m => ({ de: m.index, ate: m.index + m[0].length }))

function percorrer(doc: NoPM, re: RegExp, cada: (pos: number, s: string, de: number, ate: number) => void) {
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return true
    let s = ''
    no.forEach(f => { s += f.isText ? f.text ?? '' : '￼'.repeat(f.nodeSize) })
    for (const m of acharEm(s, re)) cada(pos + 1, s, m.de, m.ate)
    return false
  })
}
/** Ocorrências no documento, na ordem do texto. Uma ocorrência não atravessa parágrafos, imagens nem quebras de linha. */
export function achar(doc: NoPM, re: RegExp): Achado[] {
  const out: Achado[] = []
  percorrer(doc, re, (p, _s, de, ate) => out.push({ from: p + de, to: p + ate }))
  return out
}
/** As mesmas ocorrências, na mesma ordem, com o texto em volta. */
export function trechosDe(doc: NoPM, re: RegExp): Trecho[] {
  const out: Trecho[] = []
  percorrer(doc, re, (_p, s, de, ate) => out.push(trechoDe(s, de, ate)))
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
 * Dois Tabs ou mais são posição escolhida à mão (um número no meio da linha, uma assinatura): ficam como estão.
 * Devolve o mesmo HTML quando não há o que trocar, e por isso abrir o livro outra vez nunca muda mais nada.
 * `antiga` é a regra de antes, que tirava um Tab por abertura: só serve para reconhecer os livros que passaram por ela.
 */
export function tabsEmRecuo(html: string, recuoPg: number, antiga = false): string {
  if (!html.includes('\t')) return html
  const ed = ler()
  ed.commands.setContent(html, { emitUpdate: false, parseOptions: LEITURA })
  let tr = ed.state.tr, mudou = false, anterior = ''
  ed.state.doc.forEach((no, pos, i) => {
    const antes = anterior
    anterior = no.type.name
    if (no.type.name !== 'paragraph' || !no.firstChild?.isText || !no.firstChild.text!.startsWith('\t')) return
    if (!antiga && /^\t\s*\t/.test(no.textContent)) return
    const p = tr.mapping.map(pos)
    const sozinho = recuoPg > 0 && i > 0 && antes === 'paragraph' && no.attrs.alinha !== 'center' && no.attrs.alinha !== 'right'
    // o recuo zero que o Word escreve não vale como recuo: sem o Tab, o parágrafo perderia a abertura que tinha
    if (no.attrs.recuo == null ? !sozinho : !antiga && no.attrs.recuo === 0) tr = tr.setNodeMarkup(p, undefined, { ...no.attrs, recuo: recuoPg > 0 ? recuoPg : 1.27 })
    tr = tr.delete(p + 1, p + 2)
    mudou = true
  })
  if (!mudou) return html
  ed.view.dispatch(tr)
  return ed.getHTML()
}

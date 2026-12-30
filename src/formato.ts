// O que o editor sabe formatar: caracteres (fonte, corpo, negrito, itálico, sublinhado),
// parágrafos (alinhamento, recuos, espaçamentos), tabulação, imagens e tabelas preservadas do Word.
import { Editor, Extension, Node, type Extensions } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Color, FontFamily, FontSize, TextStyle } from '@tiptap/extension-text-style'
import { ImagemDiagramada } from './imagemDiagramada'
import { CaixaTexto } from './caixaTexto'
import { Plugin } from '@tiptap/pm/state'
import type { Node as NoPM } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { LETRA_CAPITULAR } from './pagina'
import { Indice, Nota } from './notas'

type At = Record<string, any>
const numero = (nome: string, css?: (v: number) => string) => ({
  default: null as number | null,
  parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-' + nome); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) },
  renderHTML: (at: At) => (at[nome] == null ? {} : { ['data-' + nome]: at[nome], ...(css ? { style: css(at[nome]) } : {}) }),
})

export const ALINHAMENTOS = ['left', 'center', 'right', 'justify'] as const
/** Atributos de parágrafo que o painel de Layout e o pincel copiam e aplicam. */
export const ATRIBUTOS_PARAGRAFO = ['alinha', 'esq', 'dir', 'recuo', 'antes', 'depois', 'entre'] as const

const Diagramacao = Extension.create({
  name: 'diagramacao',
  addGlobalAttributes() {
    return [
      {
        types: ['paragraph', 'heading'],
        attributes: {
          alinha: {
            default: null as string | null,
            parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-alinha') || el.style.textAlign; return (ALINHAMENTOS as readonly string[]).includes(v) ? v : null },
            renderHTML: (at: At) => (at.alinha ? { 'data-alinha': at.alinha, style: 'text-align:' + at.alinha } : {}),
          },
          esq: numero('esq', v => `margin-left:${v}%`),
          dir: numero('dir', v => `margin-right:${v}%`),
          recuo: numero('recuo', v => `text-indent:${v}cm`),
          antes: numero('antes', v => `padding-top:${v}pt`),
          depois: numero('depois', v => `padding-bottom:${v}pt`),
          entre: numero('entre', v => `line-height:${v}`),
        },
      },
      // epígrafe de capítulo: citação à direita, em itálico, antes do texto
      { types: ['paragraph'], attributes: { epigrafe: {
        default: null as string | null,
        parseHTML: (el: HTMLElement) => (el.hasAttribute('data-epigrafe') ? '1' : null),
        renderHTML: (at: At) => (at.epigrafe ? { 'data-epigrafe': '1' } : {}),
      } } },
      // verso de poema: à esquerda, sem recuo, com os espaços do autor; o verso longo dobra recolhido
      { types: ['paragraph'], attributes: { verso: {
        default: null as string | null,
        parseHTML: (el: HTMLElement) => (el.hasAttribute('data-verso') ? '1' : null),
        renderHTML: (at: At) => (at.verso ? { 'data-verso': '1' } : {}),
      } } },
      // linha do sumário automático: o número da página fica no atributo e é desenhado à direita
      { types: ['paragraph'], attributes: { pag: {
        default: null as string | null,
        parseHTML: (el: HTMLElement) => el.getAttribute('data-pag'),
        renderHTML: (at: At) => (at.pag == null ? {} : { 'data-pag': at.pag }),
      } } },
      // posição do bloco no DOCX de origem, para exportar sobre a estrutura original
      { types: ['paragraph', 'heading', 'horizontalRule', 'image', 'tabela'], attributes: { o: numero('o') } },
      {
        types: ['horizontalRule'],
        attributes: { quebra: {
          default: null as string | null,
          parseHTML: (el: HTMLElement) => el.getAttribute('data-quebra'),
          renderHTML: (at: At) => (at.quebra ? { 'data-quebra': at.quebra } : {}),
        } },
      },
    ]
  },
})

/** Tab insere uma tabulação no texto, em vez de levar o foco para outro controle. */
const Tabulacao = Extension.create({
  name: 'tabulacao',
  priority: 200,
  addKeyboardShortcuts() {
    return {
      Tab: () => {
        if (this.editor.isActive('listItem')) return false
        const { state, view } = this.editor
        const { $from, empty } = state.selection
        // no começo do parágrafo, Tab é o recuo de primeira linha: o mesmo dos demais parágrafos, nunca somado a ele.
        // (Um caractere de tabulação ali ficaria de outra largura, e ainda estica nas linhas justificadas.)
        if (empty && $from.parentOffset === 0 && $from.depth > 0 && $from.parent.type.name === 'paragraph') {
          const dom = view.nodeDOM($from.before()) as HTMLElement | null
          if (dom instanceof HTMLElement) {
            // com o recuo automático, o parágrafo já abre recuado: o Tab não teria o que mudar
            if (dom.classList.contains('corpo')) return true
            const cs = getComputedStyle(dom)
            if (parseFloat(cs.textIndent) > 0) return true
            const recuo = parseFloat(cs.getPropertyValue('--pg-recuo')) || 1.27
            view.dispatch(state.tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, recuo }))
            return true
          }
        }
        view.dispatch(state.tr.insertText('\t').scrollIntoView())
        return true
      },
      'Shift-Tab': () => {
        if (this.editor.isActive('listItem')) return false
        const { state, view } = this.editor
        const { from, empty, $from } = state.selection
        if (empty && from > 0 && state.doc.textBetween(from - 1, from) === '\t') view.dispatch(state.tr.delete(from - 1, from))
        else if (empty && $from.parentOffset === 0 && $from.depth > 0 && $from.parent.attrs.recuo != null && !(view.nodeDOM($from.before()) as HTMLElement | null)?.classList?.contains('corpo')) view.dispatch(state.tr.setNodeMarkup($from.before(), undefined, { ...$from.parent.attrs, recuo: null }))
        return true
      },
    }
  },
})

const PERMITIDAS = new Set(['TABLE', 'TBODY', 'TR', 'TD', 'TH', 'BR', 'STRONG', 'EM', 'U'])
const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Refaz o HTML de uma tabela só com as marcas permitidas e sem atributos. */
function limparTabela(no: globalThis.Node): string {
  if (no.nodeType === 3) return esc(no.textContent ?? '')
  if (no.nodeType !== 1) return ''
  const el = no as Element
  // nota de rodapé que estava dentro da tabela no Word
  if (el.tagName === 'SUP' && el.hasAttribute('data-nota')) { const q = (a: string) => esc(el.getAttribute(a) ?? '').replace(/"/g, '&quot;'); return `<sup data-nota="${q('data-nota')}"${el.hasAttribute('data-ref') ? ` data-ref="${q('data-ref')}"` : ''}></sup>` }
  const dentro = [...el.childNodes].map(limparTabela).join('')
  if (!PERMITIDAS.has(el.tagName)) return dentro
  const tag = el.tagName.toLowerCase()
  return tag === 'br' ? '<br>' : `<${tag}>${dentro}</${tag}>`
}

/** Tabela vinda do Word: aparece no texto, mas não é editada aqui; na exportação DOCX volta como era. */
const Tabela = Node.create({
  name: 'tabela',
  group: 'block',
  atom: true,
  selectable: true,
  addAttributes() {
    return { html: { default: '', parseHTML: (el: HTMLElement) => [...el.childNodes].map(limparTabela).join(''), renderHTML: () => ({}) } }
  },
  parseHTML() { return [{ tag: 'div[data-tabela]' }] },
  renderHTML({ node, HTMLAttributes }) {
    const d = document.createElement('div')
    d.setAttribute('data-tabela', '')
    for (const [k, v] of Object.entries(HTMLAttributes)) if (v != null) d.setAttribute(k, String(v))
    d.innerHTML = node.attrs.html
    return d
  },
})

/** Marca o parágrafo que só carrega figura: ele não reserva a altura de uma linha de letras (.so-figura, na folha de estilo). */
const soFiguras = (doc: NoPM) => {
  const ds: Decoration[] = []
  doc.descendants((no, pos) => {
    if (!no.isTextblock) return
    let figura = false, outra = false
    no.forEach(f => { if (f.type.name === 'image') figura = true; else if (f.isText ? f.text!.trim() : f.type.name === 'nota') outra = true })
    if (figura && !outra) ds.push(Decoration.node(pos, pos + no.nodeSize, { class: 'so-figura' }))
    return false
  })
  return DecorationSet.create(doc, ds)
}
const SoFigura = Extension.create({
  name: 'soFigura',
  addProseMirrorPlugins() {
    return [new Plugin<DecorationSet>({
      state: { init: (_c, s) => soFiguras(s.doc), apply: (tr, antes) => (tr.docChanged ? soFiguras(tr.doc) : antes) },
      props: { decorations(s) { return this.getState(s) } },
    })]
  },
})

export function extensoes(): Extensions {
  // sem parágrafo vazio automático no fim: o texto fica exatamente como o autor (ou o arquivo importado) o deixou
  return [StarterKit.configure({ trailingNode: false }), TextStyle, FontFamily, FontSize, Color, ImagemDiagramada.configure({ inline: true, allowBase64: true }), CaixaTexto, Tabela, Nota, Indice, Diagramacao, Tabulacao, SoFigura]
}

/** Cor escrita no estilo de um elemento ("rgb(178, 58, 46)" ou "#b23a2e") como RRGGBB; vazio se não houver. */
export function corHex(cor: string | null | undefined): string {
  if (!cor) return ''
  const h = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(cor.trim())
  if (h) return (h[1].length === 3 ? [...h[1]].map(c => c + c).join('') : h[1]).toUpperCase()
  const m = /rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/.exec(cor)
  return m ? [m[1], m[2], m[3]].map(n => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase() : ''
}

/** Opções de leitura do HTML: espaços e tabulações do autor são conteúdo, não se descartam. */
export const LEITURA = { preserveWhitespace: 'full' as const }

/** Passa o HTML pelo mesmo esquema do editor, para que o texto importado já nasça na forma que o editor grava. */
export function canonizar(htmls: string[]): string[] {
  const ed = new Editor({ extensions: extensoes(), content: '', parseOptions: LEITURA })
  try {
    return htmls.map(h => { ed.commands.setContent(h, { emitUpdate: false, parseOptions: LEITURA }); return ed.getHTML() })
  } finally { ed.destroy() }
}

/** Assinatura curta de um texto (para saber se algo mudou desde a importação). */
export function assinar(s: string): string {
  let a = 5381, b = 52711
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33) ^ c; b = (b * 33) ^ c }
  return (a >>> 0).toString(36) + (b >>> 0).toString(36) + s.length.toString(36)
}

/**
 * Capitular: a primeira letra do capítulo, grande, ocupando as primeiras linhas. É só desenho (uma decoração): o texto não muda.
 * Vale para o primeiro parágrafo de texto do capítulo, depois das epígrafes, quando ele começa por uma letra.
 */
export function Capitular(ativa: () => boolean, cauda: (letra: string, fonte: string, negrito: boolean) => number | null = () => null) {
  return Extension.create({
    name: 'capitular',
    addProseMirrorPlugins() {
      return [new Plugin({
        props: {
          decorations(state) {
            if (!ativa()) return null
            let alvo = -1, fim = false
            state.doc.forEach((no, pos) => {
              if (fim) return
              if (no.type.name === 'paragraph' && no.attrs.epigrafe) return
              fim = true
              if (no.type.name === 'paragraph' && !no.attrs.verso && no.attrs.alinha !== 'center' && no.attrs.alinha !== 'right' && no.firstChild?.isText && LETRA_CAPITULAR.test(no.firstChild.text ?? '')) alvo = pos + 1
            })
            if (alvo < 0) return null
            const inicio = state.doc.nodeAt(alvo)!, letra = String.fromCodePoint(inicio.text!.codePointAt(0)!)
            const lado = cauda(letra, inicio.marks.find(m => m.type.name === 'textStyle')?.attrs.fontFamily ?? '', inicio.marks.some(m => m.type.name === 'bold'))
            return DecorationSet.create(state.doc, [Decoration.inline(alvo, alvo + letra.length, { class: lado === null ? 'capitular' : 'capitular desce', ...(lado === null ? {} : { style: `padding-right: ${lado}em` }) })])
          },
        },
      })]
    },
  })
}

/** texto para o XML: sem os caracteres de controle que ele proíbe e que às vezes vêm colados de outros programas */
export const xmlSeguro = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

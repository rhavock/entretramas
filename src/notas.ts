// Notas do autor: um marcador numerado no texto e a lista no fim do capítulo.
// O texto da nota mora no próprio marcador; o número não é gravado: sai da ordem em que as notas aparecem.
import { Extension, Mark, Node } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import type { Node as NoPM } from '@tiptap/pm/model'
import { Decoration, DecorationSet } from '@tiptap/pm/view'

export const Nota = Node.create({
  name: 'nota',
  group: 'inline',
  inline: true,
  atom: true,
  selectable: true,
  addAttributes() {
    return {
      texto: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-nota') ?? '', renderHTML: (at: Record<string, any>) => ({ 'data-nota': at.texto }) },
      // nota que veio de um DOCX: a referência dela no arquivo de origem
      ref: { default: null as string | null, parseHTML: (el: HTMLElement) => el.getAttribute('data-ref'), renderHTML: (at: Record<string, any>) => (at.ref ? { 'data-ref': at.ref } : {}) },
    }
  },
  parseHTML() { return [{ tag: 'sup[data-nota]' }] },
  renderHTML({ HTMLAttributes }) { return ['sup', HTMLAttributes] },
})

/** As notas do capítulo, na ordem do texto, com a posição de cada marcador. */
export function notasDe(doc: NoPM): { pos: number; texto: string; tabela?: boolean }[] {
  const out: { pos: number; texto: string; tabela?: boolean }[] = []
  doc.descendants((no, pos) => {
    if (no.type.name === 'nota') out.push({ pos, texto: String(no.attrs.texto ?? '') })
    // tabela vinda do Word: as notas dela contam na numeração, mas não são editadas aqui
    else if (no.type.name === 'tabela' && String(no.attrs.html).includes('data-nota'))
      for (const s of new DOMParser().parseFromString(String(no.attrs.html), 'text/html').querySelectorAll('sup[data-nota]')) out.push({ pos, texto: s.getAttribute('data-nota') ?? '', tabela: true })
  })
  return out
}

/** Dentro da nota, *um asterisco* de cada lado dá itálico e **dois** dão negrito. */
export function partesNota(texto: string): { t: string; i?: boolean; b?: boolean }[] {
  const out: { t: string; i?: boolean; b?: boolean }[] = []
  const re = /\*\*([^*\s](?:[^*]*[^*\s])?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*/g
  let ult = 0
  for (let m: RegExpExecArray | null; (m = re.exec(texto));) {
    if (m.index > ult) out.push({ t: texto.slice(ult, m.index) })
    out.push(m[1] !== undefined ? { t: m[1], b: true } : { t: m[2], i: true })
    ult = re.lastIndex
  }
  if (ult < texto.length) out.push({ t: texto.slice(ult) })
  return out
}
export const htmlNota = (texto: string) => partesNota(texto).map(p => (p.b ? `<strong>${esc(p.t)}</strong>` : p.i ? `<em>${esc(p.t)}</em>` : esc(p.t))).join('')

/** No editor, a lista de notas aparece depois do texto, como vai sair no livro. É só desenho: clicar em uma nota abre a edição. */
export const ListaNotas = Extension.create({
  name: 'listaNotas',
  addProseMirrorPlugins() {
    return [new Plugin({
      props: {
        decorations(state) {
          const ns = notasDe(state.doc)
          if (!ns.length) return null
          const desenhar = () => {
            const d = document.createElement('div')
            d.className = 'notas-fim'
            d.contentEditable = 'false'
            const t = document.createElement('p')
            t.setAttribute('data-nota-fim', 't')
            t.textContent = 'Notas'
            d.append(t)
            ns.forEach((n, i) => { const p = document.createElement('p'); p.setAttribute('data-nota-fim', '1'); p.dataset.i = String(i); p.title = 'Clique para editar a nota'; p.innerHTML = `${i + 1}. ${htmlNota(n.texto)}`; d.append(p) })
            return d
          }
          // side -2: fica antes da faixa que fecha a última página
          return DecorationSet.create(state.doc, [Decoration.widget(state.doc.content.size, desenhar, { side: -2, ignoreSelection: true, key: 'notas:' + JSON.stringify(ns.map(n => n.texto)) })])
        },
      },
    })]
  },
})

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

/**
 * HTML do capítulo pronto para sair: cada marcador ganha o seu número e a lista de notas entra no fim.
 * Com `links` (e-book), o número leva à nota e a nota volta ao texto.
 */
export function comNotas(html: string, links = false): string {
  if (!html.includes('data-nota')) return html
  const d = new DOMParser().parseFromString(html, 'text/html')
  const ms = [...d.querySelectorAll('sup[data-nota]')]
  if (!ms.length) return html
  const fim = ['<p data-nota-fim="t">Notas</p>']
  ms.forEach((s, i) => {
    const n = i + 1, t = s.getAttribute('data-nota') ?? ''
    s.removeAttribute('data-nota')
    s.setAttribute('data-nota-n', String(n))
    if (links) s.innerHTML = `<a id="r${n}" href="#n${n}">${n}</a>`; else s.textContent = String(n)
    fim.push(links ? `<p data-nota-fim="1" id="n${n}"><a href="#r${n}">${n}.</a> ${htmlNota(t)}</p>` : `<p data-nota-fim="1">${n}. ${htmlNota(t)}</p>`)
  })
  return d.body.innerHTML + fim.join('')
}

/** Entrada do índice remissivo: marca um trecho do texto com o termo sob o qual ele aparece no índice. Não muda o texto. */
export const Indice = Mark.create({
  name: 'indice',
  inclusive: false,
  addAttributes() {
    return { termo: { default: '', parseHTML: (el: HTMLElement) => el.getAttribute('data-indice') ?? '', renderHTML: (at: Record<string, any>) => ({ 'data-indice': at.termo }) } }
  },
  parseHTML() { return [{ tag: 'span[data-indice]' }] },
  renderHTML({ HTMLAttributes }) { return ['span', HTMLAttributes, 0] },
})

/** Junta as entradas por termo (sem diferenciar maiúsculas e acentos) e as põe em ordem alfabética. */
export function agrupar<T>(entradas: { termo: string; onde: T }[]): { termo: string; onde: T[] }[] {
  const cmp = new Intl.Collator('pt-BR', { sensitivity: 'base' })
  const out: { termo: string; onde: T[] }[] = []
  for (const e of entradas) {
    const t = e.termo.trim().replace(/\s+/g, ' ')
    if (!t) continue
    const ja = out.find(o => cmp.compare(o.termo, t) === 0)
    if (ja) { if (!ja.onde.includes(e.onde)) ja.onde.push(e.onde) } else out.push({ termo: t, onde: [e.onde] })
  }
  return out.sort((a, b) => cmp.compare(a.termo, b.termo))
}

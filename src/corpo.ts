// Recuo automático: todo parágrafo de corpo de texto abre com o mesmo recuo, seja como for que ele esteja escrito.
//
// Nada aqui muda o manuscrito. O recuo, o alinhamento e o espaço que cada parágrafo traz (do Tab, da barra ou do Word)
// continuam gravados nele; só deixam de valer enquanto o recuo automático está ligado. Na tela, o parágrafo ganha uma
// classe (`Corpo`); para medir e exportar, uma cópia do HTML sai já com as medidas do livro (`comoNaPagina`).
import { Extension } from '@tiptap/core'
import type { Node as NoPM } from '@tiptap/pm/model'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { emVersos } from './pagina'
import type { Capitulo, Pagina } from './types'

export const RECUO_MAX = 1.5
export const ESPACOS_CORPO = [0, 3, 6, 12]

/** O recuo automático vale para os capítulos; poemas e páginas avulsas (rosto, dedicatória) têm arranjo próprio. */
export const comCorpo = (pg: Pagina, cap: Pick<Capitulo, 'avulsa'>) => pg.corpoAuto && !pg.versos && !cap.avulsa

/** "* * *", "---", "—", "✦": uma linha só de sinais separa cenas, não é texto. */
const SO_SINAIS = /^[\s*✦✧•·~#=_—–\-◆◇●○❦❧§⁂]{1,40}$/u
const BRANCOS = /^[\t \u00a0\u1680\u2000-\u200a\u202f\u205f\u3000]+/

const ehTexto = (texto: string, alinha: string | null | undefined, arranjo: boolean) =>
  !arranjo && alinha !== 'center' && alinha !== 'right' && !!texto.trim() && !SO_SINAIS.test(texto)

const ehCorpo = (e: Element) => e.tagName === 'P' && ehTexto(e.textContent ?? '', e.getAttribute('data-alinha'), e.matches('[data-verso], [data-epigrafe], [data-nota-fim], [data-pag], [data-indice-linha]'))
const ehCorpoPM = (n: NoPM) => n.type.name === 'paragraph' && ehTexto(n.textContent, n.attrs.alinha, !!n.attrs.verso || !!n.attrs.epigrafe || n.attrs.pag != null)

/** Tira os espaços e tabulações com que o parágrafo começa: eram o recuo feito à mão e se somariam ao do livro. */
function semBrancos(p: Element) {
  const nos = p.ownerDocument.createTreeWalker(p, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  for (let n: Node | null; (n = nos.nextNode());) {
    // uma quebra de linha, uma nota ou uma figura no começo: o que vem depois já não é o começo da linha
    if (n.nodeType === 1) { if (/^(BR|IMG|SUP)$/.test((n as Element).tagName)) return; continue }
    const t = n as Text
    t.data = t.data.replace(BRANCOS, '')
    if (t.data) return
  }
}

/** O capítulo como a página o mostra, para medir e exportar: versos e recuo automático. O texto guardado não muda. */
export function comoNaPagina(html: string, pg: Pagina, cap: Pick<Capitulo, 'avulsa'>): string {
  if (!comCorpo(pg, cap)) return emVersos(html, pg, cap)
  const d = new DOMParser().parseFromString(html, 'text/html')
  let primeiro = true
  for (const p of d.body.children as HTMLCollectionOf<HTMLElement>) {
    if (!ehCorpo(p)) continue
    const abre = primeiro && pg.corpoSemPrimeiro
    primeiro = false
    semBrancos(p)
    p.setAttribute('data-corpo', abre ? 'abre' : '1')
    const por = (a: string, css: string, v: number | string, un = '') => { p.setAttribute('data-' + a, String(v)); p.style.setProperty(css, v + un) }
    por('recuo', 'text-indent', abre ? 0 : pg.corpoRecuo, 'cm'); por('alinha', 'text-align', pg.corpoAlinha)
    por('antes', 'padding-top', 0, 'pt'); por('depois', 'padding-bottom', pg.corpoEspaco, 'pt')
  }
  return d.body.innerHTML
}

/** No editor, a mesma regra, só como desenho: uma classe no parágrafo e os brancos do começo escondidos. */
export function Corpo(ativo: () => { semPrimeiro: boolean } | null | undefined) {
  let doc: NoPM | null = null, sem = false, feito = DecorationSet.empty
  return Extension.create({
    name: 'corpo',
    addProseMirrorPlugins() {
      return [new Plugin({
        props: {
          decorations(state) {
            const a = ativo()
            if (!a) return null
            if (state.doc === doc && a.semPrimeiro === sem) return feito
            const ds: Decoration[] = []
            let primeiro = true
            state.doc.forEach((no, pos) => {
              if (!ehCorpoPM(no)) return
              ds.push(Decoration.node(pos, pos + no.nodeSize, { class: primeiro && a.semPrimeiro ? 'corpo abre' : 'corpo' }))
              primeiro = false
              let n = 0
              for (let i = 0; i < no.childCount; i++) {
                const f = no.child(i), b = f.isText ? BRANCOS.exec(f.text!)?.[0].length ?? 0 : 0
                n += b
                if (!f.isText || b < f.text!.length) break
              }
              if (n) ds.push(Decoration.inline(pos + 1, pos + 1 + n, { class: 'recuo-digitado' }))
            })
            doc = state.doc; sem = a.semPrimeiro; feito = DecorationSet.create(state.doc, ds)
            return feito
          },
        },
      })]
    },
  })
}

// A imagem deixa de ser um bloco de tamanho fixo e passa a ter diagramação: largura, altura,
// alinhamento e ajuste à página. Três decisões moldam o resto deste arquivo.
//
// A largura é guardada em porcentagem da coluna de texto, não em pixels. Quem escreve troca o formato
// da página (A5 para A4, margens de 2 para 3 cm) depois de diagramar, e uma imagem de 380px que cabia
// em A5 estoura a coluna da página menor. Em porcentagem ela acompanha a coluna, sempre.
//
// Todo atributo nasce nulo, e nulo rende exatamente o HTML de antes. É o que mantém intactos os
// manuscritos que já existem: enquanto ninguém mexer numa imagem, ela não sabe que este arquivo existe.
//
// O PDF não precisa saber de nada disto. O gerador mede o retângulo que cada imagem ocupa na tela e
// desenha a figura ali — então basta a tela estar certa para a exportação sair fiel.
import Image from '@tiptap/extension-image'
import { NodeSelection } from '@tiptap/pm/state'

type At = Record<string, any>

/** Atributo de texto simples, gravado como data-*, que some do HTML quando está vazio. */
const texto = (nome: string, valores: readonly string[]) => ({
  default: null as string | null,
  parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-' + nome); return v && valores.includes(v) ? v : null },
  renderHTML: (at: At) => (at[nome] == null ? {} : { ['data-' + nome]: at[nome] }),
})

export const ALINHAMENTOS_IMG = ['esquerda', 'centro', 'direita'] as const
export const AJUSTES_IMG = ['coluna', 'pagina'] as const

/** Quanto a imagem pode encolher ou crescer: abaixo de 5% ela some do alcance do dedo e do mouse. */
const LIMITE = { min: 5, max: 100 }
const limitar = (v: number) => Math.max(LIMITE.min, Math.min(LIMITE.max, Math.round(v)))

export const ImagemDiagramada = Image.extend({
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      // porcentagem da coluna; a altura fica automática, e é isso que preserva a proporção sem esforço
      largura: {
        default: null as number | null,
        parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-largura'); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) },
        renderHTML: (at: At) => (at.largura == null ? {} : { 'data-largura': at.largura }),
      },
      // só existe quando a pessoa solta a proporção de propósito, puxando uma alça de cima ou de baixo
      altura: {
        default: null as number | null,
        parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-altura'); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) },
        renderHTML: (at: At) => (at.altura == null ? {} : { 'data-altura': at.altura }),
      },
      alinhamento: texto('alinhamento', ALINHAMENTOS_IMG),
      ajuste: texto('ajuste', AJUSTES_IMG),
    }
  },

  // O HTML guardado não passa pelo NodeView — quem o lê é o salvamento, a pré-visualização, o PDF e o
  // Word. Por isso a geometria sai daqui também, e sai duas vezes: em data-*, que o DOCX consulta, e no
  // style, que o navegador desenha e o PDF mede. Um renderHTML só, porque dois atributos devolvendo
  // cada um o seu style se atropelariam na hora de juntar.
  renderHTML({ HTMLAttributes, node }) {
    const estilo: string[] = []
    if (node.attrs.largura != null) estilo.push(`width:${node.attrs.largura}%`)
    if (node.attrs.altura != null) estilo.push(`height:${node.attrs.altura}px`)
    const at: At = { ...HTMLAttributes }
    if (estilo.length) at.style = [at.style, estilo.join(';')].filter(Boolean).join(';')
    return ['img', at]
  },

  // O NodeView existe por um motivo só: as alças. O resto — largura, alinhamento — é CSS lendo data-*,
  // e por isso continua valendo na exportação, na pré-visualização e em qualquer lugar que não seja o editor.
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const caixa = document.createElement('figure')
      caixa.className = 'img-caixa'
      // Entre o embrulho e a imagem vai uma moldura, e ela existe por causa das alças. O <figure> ocupa a
      // coluna inteira, porque é ele quem alinha; se as alças pendessem dele, abraçariam a coluna e não a
      // figura — oito pontos soltos no vazio, longe das bordas que prometem mover. A moldura tem a largura
      // da imagem, e é nela que as alças se penduram. É também nela que a largura em porcentagem mora: se
      // ficasse na imagem dentro de uma moldura que a imagem dimensiona, a conta seria circular.
      const moldura = document.createElement('span')
      moldura.className = 'img-moldura'
      const img = document.createElement('img')
      moldura.appendChild(img)
      caixa.appendChild(moldura)

      const pintar = (n: typeof node) => {
        img.src = n.attrs.src ?? ''
        img.alt = n.attrs.alt ?? ''
        if (n.attrs.title) img.title = n.attrs.title; else img.removeAttribute('title')
        for (const [a, v] of [['largura', n.attrs.largura], ['altura', n.attrs.altura], ['alinhamento', n.attrs.alinhamento], ['ajuste', n.attrs.ajuste]] as const) {
          if (v == null) caixa.removeAttribute('data-' + a); else caixa.setAttribute('data-' + a, String(v))
        }
        // a largura vai no style além do data-*: é ela que o navegador usa para desenhar, e que o PDF mede
        moldura.style.width = n.attrs.largura == null ? '' : n.attrs.largura + '%'
        img.style.height = n.attrs.altura == null ? '' : n.attrs.altura + 'px'
      }
      pintar(node)

      // As oito alças: quatro cantos e quatro meios de aresta. Cantos e laterais mexem na largura, com a
      // altura automática atrás — proporção preservada sem conta nenhuma. Cima e baixo mexem na altura, e
      // é só aí que a proporção se solta, porque a pessoa pediu.
      const alcas = document.createElement('span')
      alcas.className = 'img-alcas'
      alcas.setAttribute('aria-hidden', 'true')
      for (const onde of ['no', 'n', 'ne', 'o', 'e', 'so', 's', 'se']) {
        const a = document.createElement('span')
        a.className = 'img-alca img-alca-' + onde
        a.dataset.onde = onde
        alcas.appendChild(a)
      }
      moldura.appendChild(alcas)

      let arrastando = false
      alcas.addEventListener('pointerdown', ev => {
        const alvo = (ev.target as HTMLElement).closest<HTMLElement>('.img-alca')
        if (!alvo || typeof getPos !== 'function') return
        ev.preventDefault()
        ev.stopPropagation()
        const onde = alvo.dataset.onde ?? 'e'
        // A folha é desenhada com zoom, então clientWidth (pixels de CSS) e clientX (pixels de tela)
        // não falam a mesma língua: medir a coluna por clientWidth fazia a imagem crescer mais depressa
        // que o ponteiro e dar um pulo ao soltar, quando a conta era refeita pelo retângulo real.
        // Aqui tudo é retângulo, nos dois momentos, e o que se vê arrastando é o que fica.
        const coluna = caixa.getBoundingClientRect().width || 1
        const x0 = ev.clientX, y0 = ev.clientY
        const larguraInicial = (moldura.getBoundingClientRect().width / coluna) * 100
        const alturaInicial = img.getBoundingClientRect().height
        // o sinal diz se puxar para a direita aumenta ou diminui: nas alças da esquerda é ao contrário
        const sinalX = onde.includes('o') ? -1 : 1
        const sinalY = onde.startsWith('n') ? -1 : 1
        const vertical = onde === 'n' || onde === 's'
        arrastando = true
        caixa.classList.add('medindo')
        alvo.setPointerCapture(ev.pointerId)

        const mover = (e: PointerEvent) => {
          if (vertical) {
            img.style.height = Math.max(24, alturaInicial + (e.clientY - y0) * sinalY) + 'px'
          } else {
            moldura.style.width = limitar(larguraInicial + ((e.clientX - x0) * sinalX / coluna) * 100) + '%'
          }
        }
        const soltar = () => {
          alvo.removeEventListener('pointermove', mover)
          alvo.removeEventListener('pointerup', soltar)
          alvo.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          arrastando = false
          const pos = getPos()
          if (typeof pos !== 'number') return
          // uma transação só, no fim: arrastar não pode encher o desfazer de mil passos intermediários
          const attrs = vertical
            ? { ...node.attrs, altura: Math.round(img.getBoundingClientRect().height) }
            : { ...node.attrs, largura: limitar((moldura.getBoundingClientRect().width / (caixa.getBoundingClientRect().width || 1)) * 100), altura: null }
          // a seleção tem de apontar para o documento que esta transação produz, não para o de antes
          // dela: montá-la com state.doc rende "Selection passed to setSelection must point at the
          // current document", a largura fica só no style e se perde no próximo carregamento
          const tr = editor.view.state.tr.setNodeMarkup(pos, undefined, attrs)
          tr.setSelection(NodeSelection.create(tr.doc, pos))
          editor.view.dispatch(tr)
        }
        alvo.addEventListener('pointermove', mover)
        alvo.addEventListener('pointerup', soltar)
        alvo.addEventListener('pointercancel', soltar)
      })

      return {
        dom: caixa,
        update: n => {
          if (n.type.name !== node.type.name) return false
          if (arrastando) return true
          node = n
          pintar(n)
          return true
        },
        selectNode: () => caixa.classList.add('selecionada'),
        deselectNode: () => caixa.classList.remove('selecionada'),
        // o ProseMirror não deve reler o DOM que as alças mexem: quem manda são os atributos
        ignoreMutation: () => true,
      }
    }
  },
})

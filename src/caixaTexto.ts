// A caixa de texto: um pedaço de texto que não corre com o resto, e que pode ser posto em qualquer
// lugar da página. É o que separa diagramar de escrever.
//
// Quatro decisões moldam este arquivo.
//
// A caixa guarda texto de verdade, e não uma string: por dentro é `block+`, com parágrafos, negrito,
// fonte, cor — tudo o que o editor já sabe fazer. Por isso o PDF não precisou aprender nada. Ele
// desenha percorrendo os nós de texto da folha e medindo o retângulo de cada palavra; uma palavra
// dentro de uma caixa posta no canto da página tem retângulo no canto da página, e é lá que ela sai.
// Fosse a caixa um atributo com texto dentro, o PDF teria de quebrar linha sozinho — e quebraria
// diferente da tela, que é o único jeito de uma diagramação mentir.
//
// A caixa não gira. Girar texto seria fácil de desenhar na tela e impossível de levar ao PDF pelo
// mesmo caminho: os retângulos das palavras giradas chegam como caixas envolventes, e o texto sairia
// reto, no lugar errado. Entre oferecer e cumprir pela metade, não se oferece. A imagem gira, porque
// nela o gerador refaz o giro na hora de desenhar.
//
// Mover é pela pega, e não pelo corpo: o corpo é onde se escreve, e um clique no texto tem de pôr o
// cursor onde se clicou. Arrastar o texto para mover a caixa roubaria o gesto mais básico que ela tem.
//
// Todo atributo nasce nulo, e a caixa nasce na largura da coluna, no fluxo, como um parágrafo largo.
// Quem não a arrastar nunca saberá que ela podia sair do lugar.
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { ANCORAS, CAMADAS, atribLivre, atribNumero, atribTexto, emTextoDeEstilo, estiloComum, imantar, irmaosDoGrupo, pontosDeIma } from './elementos'

type At = Record<string, any>

export const ALINHAMENTOS_CX = ['esquerda', 'centro', 'direita'] as const

declare module '@tiptap/core' {
  interface Commands<ReturnType> {
    caixaTexto: {
      /** Põe uma caixa de texto no cursor, com os atributos dados. */
      inserirCaixa: (at?: At, texto?: string) => ReturnType
    }
  }
}

/** O estilo próprio da caixa: o que a imagem não tem porque uma figura não tem fundo nem recheio. */
export function estiloDaCaixa(at: At): Record<string, string> {
  const e: Record<string, string> = { ...estiloComum(at) }
  if (at.largura != null) e.width = at.largura + '%'
  if (at.altura != null) e.minHeight = at.altura + 'px'
  if (at.fundo) e.background = at.fundo
  if (at.borda) { e.borderStyle = 'solid'; e.borderWidth = (at.espessura ?? 1) + 'px'; e.borderColor = at.borda }
  if (at.recheio != null) e.padding = at.recheio + 'px'
  // Margem e alinhamento saem os dois daqui, em propriedades separadas, e não de regras de CSS: uma
  // margem escrita no style ganha de qualquer folha de estilo, e as duas brigariam pelo mesmo lado da
  // caixa. Escritas juntas, cada uma fica com o lado que é seu.
  if (at.afastamento != null) { e.marginTop = at.afastamento + 'px'; e.marginBottom = at.afastamento + 'px' }
  if (at.ancora !== 'pagina') {
    if (at.alinhamento === 'centro') { e.marginLeft = 'auto'; e.marginRight = 'auto' }
    else if (at.alinhamento === 'direita') { e.marginLeft = 'auto'; e.marginRight = '0' }
    else if (at.alinhamento === 'esquerda') { e.marginLeft = '0'; e.marginRight = 'auto' }
  }
  return e
}

export const CaixaTexto = Node.create({
  name: 'caixaTexto',
  group: 'block',
  content: 'block+',
  // definindo: o conteúdo da caixa é dela, e colar por cima não deve dissolvê-la no texto em volta
  defining: true,
  isolating: true,
  // o arrasto é pela pega, com as coordenadas que a pessoa vê; o arrasto do ProseMirror mudaria a
  // posição no documento, que é outra coisa — e tornaria impossível selecionar texto por dentro
  draggable: false,
  selectable: true,

  addAttributes() {
    return {
      // porcentagem da caixa que a posiciona; sem valor, a caixa ocupa a coluna como um parágrafo
      largura: atribNumero('largura'),
      // altura mínima: a caixa cresce com o texto, nunca o esconde. Uma caixa que corta texto é uma
      // caixa que mente sobre o que o livro tem dentro.
      altura: atribNumero('altura'),
      alinhamento: atribTexto('alinhamento', ALINHAMENTOS_CX),
      camada: atribTexto('camada', CAMADAS),
      ancora: atribTexto('ancora', ANCORAS),
      x: atribNumero('x'),
      y: atribNumero('y'),
      ordem: atribNumero('ordem'),
      afastamento: atribNumero('afastamento'),
      recheio: atribNumero('recheio'),
      fundo: atribLivre('fundo'),
      borda: atribLivre('borda'),
      espessura: atribNumero('espessura'),
      grupo: atribLivre('grupo'),
    }
  },

  parseHTML() {
    return [{ tag: 'div[data-caixa]' }]
  },

  // O HTML guardado não passa pelo NodeView — quem o lê é o salvamento, a pré-visualização, o PDF e o
  // Word. Por isso a geometria sai daqui também, e sai duas vezes: em data-*, que a exportação consulta,
  // e no style, que o navegador desenha e o PDF mede.
  renderHTML({ HTMLAttributes, node }) {
    const estilo = emTextoDeEstilo(estiloDaCaixa(node.attrs))
    return ['div', mergeAttributes(HTMLAttributes, { 'data-caixa': '', class: 'cx-caixa', ...(estilo ? { style: estilo } : {}) }), ['div', { class: 'cx-dentro' }, 0]]
  },

  addCommands() {
    return {
      // A caixa entra DEPOIS do bloco onde está o cursor, e não no ponto exato dele. Inserir um bloco no
      // meio de um parágrafo faz o ProseMirror partir o parágrafo e acomodar as duas metades dentro da
      // caixa — o texto não se perde, mas passa para dentro de uma caixa que ninguém pediu. Pôr uma
      // caixa nunca deve mexer no parágrafo que estava sendo escrito (RN03).
      inserirCaixa: (at = {}, texto = '') => ({ editor, commands }) => {
        const { $from } = editor.state.selection
        const onde = $from.depth === 0 ? $from.pos : $from.after(1)
        return commands.insertContentAt(onde, { type: this.name, attrs: at, content: [{ type: 'paragraph', ...(texto ? { content: [{ type: 'text', text: texto }] } : {}) }] })
      },
    }
  },

  // Esc solta a caixa e devolve o cursor ao texto, logo depois dela — o mesmo acordo da imagem.
  addKeyboardShortcuts() {
    return {
      Escape: () => {
        const { state, view } = this.editor
        const sel = state.selection
        if (!(sel instanceof NodeSelection) || sel.node.type.name !== this.name) return false
        view.dispatch(state.tr.setSelection(TextSelection.create(state.doc, sel.to)))
        return true
      },
    }
  },

  addNodeView() {
    return ({ node, editor, getPos }) => {
      const caixa = document.createElement('div')
      caixa.className = 'cx-caixa'
      caixa.setAttribute('data-caixa', '')
      const dentro = document.createElement('div')
      dentro.className = 'cx-dentro'
      caixa.appendChild(dentro)

      // A pega é a borda de cima: onde se agarra para mover, e o único lugar da caixa em que um clique
      // não quer dizer "escreva aqui". Fica fora do fluxo do texto e sem conteúdo, para o PDF não a ver.
      const pega = document.createElement('span')
      pega.className = 'cx-pega'
      pega.setAttribute('aria-hidden', 'true')
      pega.setAttribute('data-sem-pdf', '')
      pega.title = 'Arraste para mover a caixa'
      caixa.appendChild(pega)

      const alcas = document.createElement('span')
      alcas.className = 'cx-alcas'
      alcas.setAttribute('aria-hidden', 'true')
      alcas.setAttribute('data-sem-pdf', '')
      for (const onde of ['no', 'n', 'ne', 'o', 'e', 'so', 's', 'se']) {
        const a = document.createElement('span')
        a.className = 'cx-alca cx-alca-' + onde
        a.dataset.onde = onde
        alcas.appendChild(a)
      }
      caixa.appendChild(alcas)

      const guia = document.createElement('i')
      guia.className = 'img-guia'
      guia.setAttribute('aria-hidden', 'true')
      guia.setAttribute('data-sem-pdf', '')
      caixa.appendChild(guia)
      const mostrarGuia = (onde: number | null) => {
        if (onde == null) { guia.style.display = 'none'; return }
        guia.style.display = 'block'
        guia.style.left = onde + '%'
      }
      mostrarGuia(null)

      const atrib = (nome: string, v: unknown) => { if (v == null || v === '') caixa.removeAttribute('data-' + nome); else caixa.setAttribute('data-' + nome, String(v)) }

      const pintar = (n: typeof node) => {
        for (const a of ['largura', 'altura', 'alinhamento', 'camada', 'ancora', 'x', 'y', 'ordem', 'afastamento', 'recheio', 'fundo', 'borda', 'espessura', 'grupo'] as const) atrib(a, n.attrs[a])
        const e = estiloDaCaixa(n.attrs)
        caixa.style.cssText = ''
        for (const [k, v] of Object.entries(e)) (caixa.style as unknown as Record<string, string>)[k] = v
      }
      pintar(node)

      /** Grava os atributos numa transação só e mantém a caixa selecionada. */
      const gravar = (mudanca: At, tambem: { pos: number; attrs: At }[] = []) => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return
        // a seleção tem de apontar para o documento que esta transação produz, e não para o de antes
        const tr = editor.view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...mudanca })
        for (const o of tambem) tr.setNodeMarkup(o.pos, undefined, o.attrs)
        tr.setSelection(NodeSelection.create(tr.doc, pos))
        editor.view.dispatch(tr)
        // O gesto acontece nas alças, que não são o editor: depois dele o foco fica no corpo da página, e
        // o Esc — que existe justamente para soltar a seleção — não teria onde pousar. Devolver o foco ao
        // editor é o que faz o teclado continuar valendo sobre o elemento que acabou de ser mexido.
        editor.view.focus()
      }

      /** O imã está ligado? A pessoa pode desligá-lo (RN07), e a folha carrega o recado. */
      const comIma = () => !caixa.closest('.folha')?.hasAttribute('data-sem-ima')

      let arrastando = false

      // ----- mover pela pega -----
      pega.addEventListener('pointerdown', ev => {
        if (typeof getPos !== 'function') return
        ev.preventDefault()
        ev.stopPropagation()
        // Agarrar a caixa é escolhê-la: sem isto as alças só apareceriam por caminhos indiretos, já que
        // um clique no corpo da caixa põe o cursor no texto — que é o que um clique no texto deve fazer.
        const aqui = getPos()
        if (typeof aqui === 'number') { editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.view.state.doc, aqui))); editor.view.focus() }
        const folha = caixa.closest<HTMLElement>('.folha')
        // a folha é desenhada com zoom: um pixel de tela não é um pixel de folha, e a conta sabe disso
        const escala = folha ? (folha.getBoundingClientRect().width / (folha.clientWidth || 1)) || 1 : 1
        const refer = (caixa.offsetParent as HTMLElement | null) ?? folha
        const larguraRef = refer ? refer.clientWidth || 1 : 1
        const solta = node.attrs.ancora === 'pagina'
        const x0 = ev.clientX, y0 = ev.clientY
        const r0 = caixa.getBoundingClientRect()
        const base = refer?.getBoundingClientRect()
        // Uma caixa que ainda corre com o texto não tem x nem y: o lugar dela é onde o fluxo a pôs. Então
        // a primeira coisa que o arrasto faz é perguntar à tela onde ela está, e sair dali — sem isso,
        // soltá-la começaria por um salto até o alto da folha, que ninguém pediu.
        const px0 = solta ? (node.attrs.x ?? 0) : base ? ((r0.left - base.left) / escala / larguraRef) * 100 : 0
        const py0 = solta ? (node.attrs.y ?? 0) : base ? (r0.top - base.top) / escala : 0
        const larg = node.attrs.largura ?? (r0.width / escala / larguraRef) * 100
        const pontos = pontosDeIma(caixa, larg)
        // quem anda junto: o grupo inteiro, com as posições de agora e o deslocamento aplicado no fim
        const irmaos = irmaosDoGrupo(editor.state.doc, node.attrs.grupo, getPos() as number)
        const domIrmaos = irmaos.map(i => (editor.view.nodeDOM(i.pos) as HTMLElement | null) ?? null)
        arrastando = true
        caixa.classList.add('medindo')
        pega.setPointerCapture(ev.pointerId)
        let fx = px0, fy = py0

        const mover = (e: PointerEvent) => {
          const bruta = px0 + ((e.clientX - x0) / escala / larguraRef) * 100
          const { v, imantou } = imantar(bruta, pontos, 1.5, comIma())
          fx = v
          fy = py0 + (e.clientY - y0) / escala
          if (!solta) { // ainda no fluxo: mover é soltá-la, e a conta acima já diz onde ela cai
            caixa.style.position = 'absolute'
          }
          caixa.style.left = fx + '%'
          caixa.style.top = fy + 'px'
          mostrarGuia(imantou ? fx : null)
          // o grupo acompanha pelo mesmo deslocamento, sem imã próprio: quem manda é a peça arrastada
          domIrmaos.forEach((el, i) => { if (el) { el.style.left = ((irmaos[i].attrs.x ?? 0) + (fx - px0)) + '%'; el.style.top = ((irmaos[i].attrs.y ?? 0) + (fy - py0)) + 'px' } })
        }
        const soltar = () => {
          pega.removeEventListener('pointermove', mover)
          pega.removeEventListener('pointerup', soltar)
          pega.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          mostrarGuia(null)
          arrastando = false
          const dx = Math.round(fx * 10) / 10 - px0, dy = Math.round(fy) - py0
          gravar(
            { ancora: 'pagina', x: Math.round(fx * 10) / 10, y: Math.round(fy), largura: node.attrs.largura ?? Math.round(larg) },
            irmaos.map(i => ({ pos: i.pos, attrs: { ...i.attrs, x: Math.round(((i.attrs.x ?? 0) + dx) * 10) / 10, y: Math.round((i.attrs.y ?? 0) + dy) } })),
          )
        }
        pega.addEventListener('pointermove', mover)
        pega.addEventListener('pointerup', soltar)
        pega.addEventListener('pointercancel', soltar)
      })

      // ----- redimensionar pelas alças -----
      alcas.addEventListener('pointerdown', ev => {
        const alvo = (ev.target as HTMLElement).closest<HTMLElement>('.cx-alca')
        if (!alvo || typeof getPos !== 'function') return
        ev.preventDefault()
        ev.stopPropagation()
        const onde = alvo.dataset.onde ?? 'e'
        const folha = caixa.closest<HTMLElement>('.folha')
        const escala = folha ? (folha.getBoundingClientRect().width / (folha.clientWidth || 1)) || 1 : 1
        const refer = (caixa.offsetParent as HTMLElement | null) ?? folha
        const larguraRef = refer ? refer.clientWidth || 1 : 1
        const r0 = caixa.getBoundingClientRect()
        const x0 = ev.clientX, y0 = ev.clientY
        const larguraInicial = (r0.width / escala / larguraRef) * 100
        const alturaInicial = r0.height / escala
        const sinalX = onde.includes('o') ? -1 : 1
        const sinalY = onde.startsWith('n') ? -1 : 1
        const mexeX = onde !== 'n' && onde !== 's'
        const mexeY = onde !== 'o' && onde !== 'e'
        arrastando = true
        caixa.classList.add('medindo')
        alvo.setPointerCapture(ev.pointerId)

        const mover = (e: PointerEvent) => {
          if (mexeX) {
            const bruta = Math.max(5, Math.min(130, larguraInicial + ((e.clientX - x0) * sinalX / escala / larguraRef) * 100))
            const { v, imantou } = imantar(bruta, [25, 33, 50, 66, 75, 100], 2, comIma())
            caixa.style.width = v + '%'
            mostrarGuia(imantou ? (onde.includes('o') ? 0 : v) : null)
          }
          if (mexeY) caixa.style.minHeight = Math.max(24, alturaInicial + ((e.clientY - y0) / escala) * sinalY) + 'px'
        }
        const soltar = () => {
          alvo.removeEventListener('pointermove', mover)
          alvo.removeEventListener('pointerup', soltar)
          alvo.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          mostrarGuia(null)
          arrastando = false
          const r = caixa.getBoundingClientRect()
          // uma transação só, no fim: arrastar não pode encher o desfazer de mil passos intermediários
          gravar({
            ...(mexeX ? { largura: Math.round((r.width / escala / larguraRef) * 100) } : {}),
            ...(mexeY ? { altura: Math.round(r.height / escala) } : {}),
          })
        }
        alvo.addEventListener('pointermove', mover)
        alvo.addEventListener('pointerup', soltar)
        alvo.addEventListener('pointercancel', soltar)
      })

      return {
        dom: caixa,
        contentDOM: dentro,
        update: n => {
          if (n.type.name !== node.type.name) return false
          if (arrastando) return true
          node = n
          pintar(n)
          return true
        },
        selectNode: () => caixa.classList.add('selecionada'),
        deselectNode: () => { caixa.classList.remove('selecionada'); mostrarGuia(null) },
        // o que o ProseMirror precisa reler é só o texto; a pega, as alças e os estilos são nossos
        ignoreMutation: m => !dentro.contains(m.target),
      }
    }
  },
})

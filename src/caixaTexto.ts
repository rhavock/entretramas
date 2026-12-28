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
// A caixa gira e o texto dela se curva (US03), e nenhum dos dois mexe no texto. O giro é um estilo da
// caixa: quem mede para exportar o desfaz, mede as palavras retas e gira a página na hora de desenhar. A
// curva é um desenho posto por cima (textoCurvo.ts), e o texto reto continua embaixo, sendo o que se edita.
//
// Mover é pela pega, e não pelo corpo: o corpo é onde se escreve, e um clique no texto tem de pôr o
// cursor onde se clicou. Arrastar o texto para mover a caixa roubaria o gesto mais básico que ela tem.
//
// Todo atributo nasce nulo, e a caixa nasce na largura da coluna, no fluxo, como um parágrafo largo.
// Quem não a arrastar nunca saberá que ela podia sair do lugar.
import { Node, mergeAttributes } from '@tiptap/core'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { desenharCurva, giroDe, LETRAS } from './textoCurvo'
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
  if (at.espaco) e.letterSpacing = at.espaco + 'pt'
  if (at.letras) e.textTransform = at.letras === 'maiusculas' ? 'uppercase' : 'lowercase'
  if (at.giro) e.transform = `rotate(${at.giro}deg)`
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
      // os efeitos de texto: a abertura do arco em porcentagem (negativa desce), o espaço entre letras em
      // pontos, o giro em graus e a caixa das letras, que muda o que se vê e não o que está escrito
      curva: atribNumero('curva'),
      espaco: atribNumero('espaco'),
      giro: atribNumero('giro'),
      letras: atribTexto('letras', LETRAS),
      // o formato que o parágrafo tinha antes de virar elemento, para poder voltar a ele (efeitosTexto.ts)
      origem: atribLivre('origem'),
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

      // a alça de girar fica acima da caixa, presa a ela por um fio, como em todo programa de desenho
      const girar = document.createElement('span')
      girar.className = 'cx-giro'
      girar.setAttribute('aria-hidden', 'true')
      girar.setAttribute('data-sem-pdf', '')
      girar.title = 'Arraste para girar (com Shift, de 15 em 15 graus)'
      caixa.appendChild(girar)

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
        for (const a of ['largura', 'altura', 'alinhamento', 'camada', 'ancora', 'x', 'y', 'ordem', 'afastamento', 'recheio', 'fundo', 'borda', 'espessura', 'grupo', 'curva', 'espaco', 'giro', 'letras'] as const) atrib(a, n.attrs[a])
        const e = estiloDaCaixa(n.attrs)
        caixa.style.cssText = ''
        for (const [k, v] of Object.entries(e)) (caixa.style as unknown as Record<string, string>)[k] = v
        if (n.attrs.giro) caixa.style.setProperty('--giro', n.attrs.giro + 'deg')
      }
      pintar(node)

      // ----- a curva -----
      // O desenho depende do texto, da fonte, da largura e da cor da página, e cada um muda por um caminho
      // diferente. Em vez de avisar a caixa de todos eles, ela observa o que está dentro de si.
      let pedido = 0
      const curvar = () => {
        if (!caixa.isConnected) return
        const a = desenharCurva(caixa)
        // a tira em que se escreve é clara; com letra clara, ela escurece
        const m = a && /(\d+)\D+(\d+)\D+(\d+)/.exec(a.glifos[0]?.cor ?? getComputedStyle(caixa).color)
        caixa.classList.toggle('letra-clara', !!m && Number(m[1]) * 0.3 + Number(m[2]) * 0.59 + Number(m[3]) * 0.11 > 150)
      }
      const depois = () => { cancelAnimationFrame(pedido); pedido = requestAnimationFrame(curvar) }
      const olho = new MutationObserver(curvar)
      olho.observe(dentro, { childList: true, subtree: true, characterData: true, attributes: true })
      const medidor = new ResizeObserver(curvar)
      medidor.observe(caixa)
      document.fonts?.addEventListener('loadingdone', depois)

      /** O cursor está no texto desta caixa? Curvada, é só então que o texto reto aparece, numa tira embaixo dela. */
      const escrevendo = () => {
        const pos = typeof getPos === 'function' ? getPos() : undefined
        const s = editor.state.selection
        caixa.classList.toggle('editando', typeof pos === 'number' && s instanceof TextSelection && s.from > pos && s.to < pos + node.nodeSize && editor.isEditable)
      }
      editor.on('selectionUpdate', escrevendo)
      /** Põe o cursor no fim do texto. */
      const escrever = () => {
        const pos = typeof getPos === 'function' ? getPos() : undefined
        if (typeof pos !== 'number' || !editor.isEditable) return
        const { state } = editor.view
        editor.view.dispatch(state.tr.setSelection(TextSelection.near(state.doc.resolve(pos + node.nodeSize - 1), -1)))
        editor.view.focus()
      }
      caixa.addEventListener('dblclick', ev => { /* a captura do arrasto faz o clique chegar à caixa, e não ao desenho */ if (((ev.target as Element) === caixa && caixa.classList.contains('curvada')) || (ev.target as Element).closest?.('.cx-curva')) { ev.preventDefault(); escrever() } })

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

      /** Pega o ponteiro para si até soltar. A captura pode falhar com um ponteiro que já se foi; o gesto segue sem ela. */
      const capturar = (el: Element, id: number) => { try { el.setPointerCapture(id) } catch { /* segue sem captura */ } }

      // ----- mover pela pega, ou pelo próprio desenho quando o texto está curvado -----
      // Curvado, não há texto debaixo do ponteiro onde pôr o cursor: agarrar as letras só pode querer dizer mover.
      const agarrar = (ev: PointerEvent) => {
        const pega = ev.currentTarget as HTMLElement
        const noDesenho = !!(ev.target as Element).closest('.cx-curva')
        if (typeof getPos !== 'function' || !editor.isEditable || ev.button > 0) return
        if (pega === caixa && !noDesenho) return
        // com o dedo, o primeiro toque escolhe e deixa a tela rolar; só o elemento já escolhido se arrasta
        const soEscolher = noDesenho && (!!caixa.closest('.corrida') || (ev.pointerType === 'touch' && !caixa.classList.contains('selecionada')))
        if (!soEscolher) ev.preventDefault()
        ev.stopPropagation()
        // Agarrar a caixa é escolhê-la: sem isto as alças só apareceriam por caminhos indiretos, já que
        // um clique no corpo da caixa põe o cursor no texto — que é o que um clique no texto deve fazer.
        const aqui = getPos()
        if (typeof aqui === 'number') { editor.view.dispatch(editor.view.state.tr.setSelection(NodeSelection.create(editor.view.state.doc, aqui))); editor.view.focus() }
        if (soEscolher) return
        const folha = caixa.closest<HTMLElement>('.folha')
        // a folha é desenhada com zoom: um pixel de tela não é um pixel de folha, e a conta sabe disso
        const escala = folha ? (folha.getBoundingClientRect().width / (folha.clientWidth || 1)) || 1 : 1
        const refer = (caixa.offsetParent as HTMLElement | null) ?? folha
        const larguraRef = refer ? refer.clientWidth || 1 : 1
        const solta = node.attrs.ancora === 'pagina'
        const x0 = ev.clientX, y0 = ev.clientY
        // girada, o retângulo da tela é o envelope: o lugar da caixa é o dela sem o giro, que tem o mesmo centro
        const env = caixa.getBoundingClientRect(), largReal = node.attrs.giro ? caixa.offsetWidth * escala : env.width, altReal = node.attrs.giro ? caixa.offsetHeight * escala : env.height
        const r0 = { left: (env.left + env.right - largReal) / 2, top: (env.top + env.bottom - altReal) / 2, width: largReal }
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
        capturar(pega, ev.pointerId)
        let fx = px0, fy = py0, andou = false

        const mover = (e: PointerEvent) => {
          // a mão que clica treme: menos de três pixels é um clique, e um clique não muda nada de lugar
          if (!andou && Math.hypot(e.clientX - x0, e.clientY - y0) < 3) return
          andou = true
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
          if (!andou) return
          const dx = Math.round(fx * 10) / 10 - px0, dy = Math.round(fy) - py0
          gravar(
            { ancora: 'pagina', x: Math.round(fx * 10) / 10, y: Math.round(fy), largura: node.attrs.largura ?? Math.round(larg) },
            irmaos.map(i => ({ pos: i.pos, attrs: { ...i.attrs, x: Math.round(((i.attrs.x ?? 0) + dx) * 10) / 10, y: Math.round((i.attrs.y ?? 0) + dy) } })),
          )
        }
        pega.addEventListener('pointermove', mover)
        pega.addEventListener('pointerup', soltar)
        pega.addEventListener('pointercancel', soltar)
      }
      pega.addEventListener('pointerdown', agarrar)
      caixa.addEventListener('pointerdown', agarrar)

      // ----- girar -----
      girar.addEventListener('pointerdown', ev => {
        if (!editor.isEditable || ev.button > 0) return
        ev.preventDefault()
        ev.stopPropagation()
        const r = caixa.getBoundingClientRect(), mx = (r.left + r.right) / 2, my = (r.top + r.bottom) / 2
        let graus = giroDe(caixa)
        arrastando = true
        caixa.classList.add('medindo')
        capturar(girar, ev.pointerId)
        const mover = (e: PointerEvent) => {
          const cru = Math.atan2(e.clientX - mx, my - e.clientY) * 180 / Math.PI
          graus = e.shiftKey ? Math.round(cru / 15) * 15 : Math.round(imantar(cru, [-180, -135, -90, -45, 0, 45, 90, 135, 180], 3, comIma()).v)
          if (graus === -180) graus = 180
          caixa.style.transform = `rotate(${graus}deg)`
          caixa.style.setProperty('--giro', graus + 'deg')
          girar.dataset.graus = graus + '°'
        }
        const soltar = () => {
          girar.removeEventListener('pointermove', mover)
          girar.removeEventListener('pointerup', soltar)
          girar.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          delete girar.dataset.graus
          arrastando = false
          if (graus !== (node.attrs.giro ?? 0)) gravar({ giro: graus || null })
        }
        girar.addEventListener('pointermove', mover)
        girar.addEventListener('pointerup', soltar)
        girar.addEventListener('pointercancel', soltar)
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
        const x0 = ev.clientX, y0 = ev.clientY
        // girada, o retângulo da tela é o envelope, e puxar "para a direita" é puxar na direção da caixa
        const giro = giroDe(caixa) * Math.PI / 180
        const medidas = () => { if (giro) return { w: caixa.offsetWidth, h: caixa.offsetHeight }; const r = caixa.getBoundingClientRect(); return { w: r.width / escala, h: r.height / escala } }
        const larguraInicial = (medidas().w / larguraRef) * 100
        const alturaInicial = medidas().h
        const puxou = (e: PointerEvent) => { const dx = e.clientX - x0, dy = e.clientY - y0; return { x: dx * Math.cos(giro) + dy * Math.sin(giro), y: dy * Math.cos(giro) - dx * Math.sin(giro) } }
        const sinalX = onde.includes('o') ? -1 : 1
        const sinalY = onde.startsWith('n') ? -1 : 1
        const mexeX = onde !== 'n' && onde !== 's'
        const mexeY = onde !== 'o' && onde !== 'e'
        arrastando = true
        caixa.classList.add('medindo')
        capturar(alvo, ev.pointerId)

        const mover = (e: PointerEvent) => {
          if (mexeX) {
            const bruta = Math.max(5, Math.min(130, larguraInicial + (puxou(e).x * sinalX / escala / larguraRef) * 100))
            const { v, imantou } = imantar(bruta, [25, 33, 50, 66, 75, 100], 2, comIma())
            caixa.style.width = v + '%'
            mostrarGuia(imantou ? (onde.includes('o') ? 0 : v) : null)
          }
          if (mexeY) caixa.style.minHeight = Math.max(24, alturaInicial + (puxou(e).y / escala) * sinalY) + 'px'
          curvar()
        }
        const soltar = () => {
          alvo.removeEventListener('pointermove', mover)
          alvo.removeEventListener('pointerup', soltar)
          alvo.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          mostrarGuia(null)
          arrastando = false
          const r = medidas()
          // uma transação só, no fim: arrastar não pode encher o desfazer de mil passos intermediários
          gravar({
            ...(mexeX ? { largura: Math.round((r.w / larguraRef) * 100) } : {}),
            ...(mexeY ? { altura: Math.round(r.h) } : {}),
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
          curvar()
          return true
        },
        destroy: () => {
          olho.disconnect()
          medidor.disconnect()
          cancelAnimationFrame(pedido)
          document.fonts?.removeEventListener('loadingdone', depois)
          editor.off('selectionUpdate', escrevendo)
        },
        selectNode: () => { caixa.classList.add('selecionada'); caixa.classList.remove('editando') },
        deselectNode: () => { caixa.classList.remove('selecionada'); mostrarGuia(null) },
        // o que o ProseMirror precisa reler é só o texto; a pega, as alças e os estilos são nossos
        ignoreMutation: m => !dentro.contains(m.target),
      }
    }
  },
})

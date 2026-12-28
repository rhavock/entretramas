// A imagem deixa de ser um bloco de tamanho fixo e passa a ter diagramação: largura, altura,
// alinhamento, ajuste à página, recorte, rotação, camada e ancoragem. Quatro decisões moldam o resto
// deste arquivo.
//
// A largura é guardada em porcentagem da coluna de texto, não em pixels. Quem escreve troca o formato
// da página (A5 para A4, margens de 2 para 3 cm) depois de diagramar, e uma imagem de 380px que cabia
// em A5 estoura a coluna da página menor. Em porcentagem ela acompanha a coluna, sempre.
//
// Todo atributo nasce nulo, e nulo rende exatamente o HTML de antes. É o que mantém intactos os
// manuscritos que já existem: enquanto ninguém mexer numa imagem, ela não sabe que este arquivo existe.
//
// O recorte é só CSS: object-fit cobrindo a moldura e object-position escolhendo que parte dela aparece.
// Isso dispensa embrulho, não toca num byte do arquivo original — o recorte é não destrutivo por
// construção, e não por disciplina — e deixa o HTML guardado sendo um <img> simples como sempre foi.
//
// O PDF mede o retângulo que cada imagem ocupa na tela e desenha a figura ali, de modo que o tamanho e a
// posição saem de graça. Recorte e rotação ele não adivinha: esses o gerador refaz, cortando os pixels e
// girando a figura na hora de desenhar.
//
// O contorno do texto é float, e não cálculo. Quem decide onde cada palavra cai ao redor de uma figura é o
// navegador, que já faz isso há trinta anos e faz melhor do que qualquer conta que se escrevesse aqui. O
// PDF desenha cada palavra no retângulo em que a mediu, então o texto contornado chega ao papel pelo mesmo
// caminho por onde chega o texto comum: sem uma linha de código a mais no gerador.
import Image from '@tiptap/extension-image'
import { NodeSelection, TextSelection } from '@tiptap/pm/state'
import { CAMADAS, ANCORAS, atribLivre, atribNumero as numero, atribTexto as texto, estiloComum, imantar, irmaosDoGrupo, pontosDeIma } from './elementos'

type At = Record<string, any>

export const ALINHAMENTOS_IMG = ['esquerda', 'centro', 'direita'] as const
export const AJUSTES_IMG = ['coluna', 'pagina', 'inteira', 'sangria'] as const
/** Como a imagem convive com o texto ao redor. Nulo é o de sempre: o texto fica acima e abaixo dela. */
export const FLUXOS_IMG = ['contorno', 'linha'] as const
export const CAMADAS_IMG = CAMADAS
export const ANCORAS_IMG = ANCORAS

/** Quanto a imagem pode encolher ou crescer: abaixo de 5% ela some do alcance do dedo e do mouse. */
const LIMITE = { min: 5, max: 100 }
const limitar = (v: number) => Math.max(LIMITE.min, Math.min(LIMITE.max, Math.round(v)))
const entre = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** O foco do recorte: que ponto da figura fica à mostra na moldura. "50,50" é o meio, e é o padrão. */
export const lerFoco = (v: string | null | undefined) => {
  const [x, y] = String(v ?? '').split(',').map(Number)
  return { x: isNaN(x) ? 50 : entre(x, 0, 100), y: isNaN(y) ? 50 : entre(y, 0, 100) }
}

/**
 * O estilo que a geometria de uma imagem pede, em pares prontos para um style.
 * Vive fora do NodeView porque três lugares precisam do mesmo cálculo: o HTML guardado (que o PDF mede),
 * o desenho no editor, e a exportação quando refaz o recorte.
 */
export function estiloDaImagem(at: At): Record<string, string> {
  const e: Record<string, string> = {}
  if (at.largura != null) e.width = at.largura + '%'
  if (at.altura != null) e.height = at.altura + 'px'
  // recorte: a figura cobre a moldura inteira sem distorcer, e o foco diz que parte dela fica à mostra
  if (at.recorte != null) { const f = lerFoco(at.recorte); e.objectFit = 'cover'; e.objectPosition = `${f.x}% ${f.y}%` }
  if (at.rotacao) e.transform = `rotate(${at.rotacao}deg)`
  // fora do editor não há NodeView para pôr a imagem no lugar: o lugar tem de viajar no próprio style,
  // ou a figura fixada na página chega à pré-visualização e ao PDF sem saber onde era para estar.
  // O mesmo vale para a ordem de empilhamento, que só existe como número escrito.
  Object.assign(e, estiloComum(at))
  return e
}

/** O mesmo, escrito como texto de atributo style — é assim que entra no HTML que fica guardado. */
const estiloEmTexto = (at: At) => {
  const e = estiloDaImagem(at)
  const traco = (k: string) => k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())
  return Object.entries(e).map(([k, v]) => `${traco(k)}:${v}`).join(';')
}

export const ImagemDiagramada = Image.extend({
  draggable: true,

  addAttributes() {
    return {
      ...this.parent?.(),
      // porcentagem da coluna; a altura fica automática, e é isso que preserva a proporção sem esforço
      largura: numero('largura'),
      // só existe quando a pessoa solta a proporção de propósito, ou quando recorta: aí a moldura tem
      // uma forma escolhida, e é dentro dela que a figura se acomoda
      altura: numero('altura'),
      alinhamento: texto('alinhamento', ALINHAMENTOS_IMG),
      ajuste: texto('ajuste', AJUSTES_IMG),
      // 'contorno': a figura flutua e o texto corre ao redor dela. O lado vem do alinhamento, porque é a
      // mesma pergunta — de que lado da coluna ela fica — e duas perguntas para uma resposta confundem.
      // 'linha': a figura é uma palavra entre palavras, na mesma linha de base delas.
      fluxo: texto('fluxo', FLUXOS_IMG),
      // "x,y": o ponto da figura que fica à mostra na moldura. Nulo é não haver recorte nenhum.
      recorte: {
        default: null as string | null,
        parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-recorte'); return v && /^[\d.]+,[\d.]+$/.test(v) ? v : null },
        renderHTML: (at: At) => (at.recorte == null ? {} : { 'data-recorte': at.recorte }),
      },
      rotacao: numero('rotacao'),
      camada: texto('camada', CAMADAS_IMG),
      ancora: texto('ancora', ANCORAS_IMG),
      // onde a imagem fica quando está fixada na página: x em porcentagem da largura da folha, y em
      // pixels desde o alto dela. O y é em pixels de propósito: a folha de um capítulo é uma coluna
      // comprida com as páginas desenhadas dentro, e é o pixel que diz em qual delas a imagem caiu.
      x: numero('x'),
      y: numero('y'),
      // distância entre a imagem e o texto, em pixels
      afastamento: numero('afastamento'),
      // quem fica por cima de quem, entre elementos soltos na mesma página
      ordem: numero('ordem'),
      // o apelido do grupo a que a imagem pertence; elementos do mesmo apelido andam juntos
      grupo: atribLivre('grupo'),
    }
  },

  // Esc solta a imagem e devolve o cursor ao texto, logo depois dela. Sem isto, quem seleciona uma figura
  // com o teclado fica preso nela: a barra contextual não some e a tecla de escape, que em toda parte
  // significa "deixa pra lá", não significa nada aqui.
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

  // O HTML guardado não passa pelo NodeView — quem o lê é o salvamento, a pré-visualização, o PDF e o
  // Word. Por isso a geometria sai daqui também, e sai duas vezes: em data-*, que o DOCX consulta, e no
  // style, que o navegador desenha e o PDF mede. Um renderHTML só, porque dois atributos devolvendo
  // cada um o seu style se atropelariam na hora de juntar.
  renderHTML({ HTMLAttributes, node }) {
    const at: At = { ...HTMLAttributes }
    const estilo = estiloEmTexto(node.attrs)
    if (estilo) at.style = [at.style, estilo].filter(Boolean).join(';')
    return ['img', at]
  },

  // O NodeView existe por dois motivos: as alças e o arrasto por dentro. O resto — largura, alinhamento,
  // camada — é CSS lendo data-*, e por isso continua valendo na exportação, na pré-visualização e em
  // qualquer lugar que não seja o editor.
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

      const atrib = (el: HTMLElement, nome: string, v: unknown) => { if (v == null || v === '') el.removeAttribute('data-' + nome); else el.setAttribute('data-' + nome, String(v)) }

      const pintar = (n: typeof node) => {
        img.src = n.attrs.src ?? ''
        img.alt = n.attrs.alt ?? ''
        if (n.attrs.title) img.title = n.attrs.title; else img.removeAttribute('title')
        for (const a of ['largura', 'altura', 'alinhamento', 'ajuste', 'fluxo', 'recorte', 'rotacao', 'camada', 'ancora', 'afastamento', 'x', 'y', 'ordem', 'grupo'] as const) atrib(caixa, a, n.attrs[a])
        // a largura vai no style além do data-*: é ela que o navegador usa para desenhar, e que o PDF mede.
        // Flutuando, quem precisa tê-la é o <figure>: uma moldura em porcentagem dentro de um pai que
        // encolhe para caber nela é uma conta circular, e o navegador resolve conta circular com zero.
        const flutua = n.attrs.fluxo === 'contorno'
        caixa.style.width = flutua && n.attrs.largura != null ? n.attrs.largura + '%' : ''
        moldura.style.width = n.attrs.largura == null ? '' : flutua ? '100%' : n.attrs.largura + '%'
        moldura.style.height = n.attrs.altura == null ? '' : n.attrs.altura + 'px'
        // a moldura é que tem a forma; a figura se acomoda dentro dela, cobrindo-a quando há recorte
        img.style.height = n.attrs.altura == null ? '' : '100%'
        const e = estiloDaImagem(n.attrs)
        img.style.objectFit = e.objectFit ?? ''
        img.style.objectPosition = e.objectPosition ?? ''
        img.style.transform = e.transform ?? ''
        if (n.attrs.afastamento != null) caixa.style.margin = n.attrs.afastamento + 'px'; else caixa.style.margin = ''
        // fixada na página, a imagem sai do fluxo e passa a ser posicionada dentro da folha
        if (n.attrs.ancora === 'pagina') {
          caixa.style.left = (n.attrs.x ?? 0) + '%'
          caixa.style.top = (n.attrs.y ?? 0) + 'px'
        } else { caixa.style.left = ''; caixa.style.top = '' }
        caixa.style.zIndex = e.zIndex ?? ''
      }
      pintar(node)

      /**
       * A largura da coluna de texto, que é a régua da porcentagem. Flutuando, o <figure> encolhe para
       * caber na figura: medi-lo daria a largura da própria imagem, e a porcentagem passaria a ser de si
       * mesma — puxar a alça para fora faria a imagem encolher, que é o avesso do gesto.
       */
      const larguraDaColuna = () => {
        // flutuando ou em linha, o <figure> encolhe para caber na figura e deixa de servir de régua
        const alvo = node.attrs.fluxo ? caixa.parentElement : caixa
        return (alvo ?? caixa).getBoundingClientRect().width || 1
      }

      /** O imã está ligado? A pessoa pode desligá-lo (RN07), e a folha carrega o recado. */
      const comIma = () => !caixa.closest('.folha')?.hasAttribute('data-sem-ima')

      /** Grava os atributos numa transação só e mantém a imagem selecionada. */
      const gravar = (mudanca: At, tambem: { pos: number; attrs: At }[] = []) => {
        if (typeof getPos !== 'function') return
        const pos = getPos()
        if (typeof pos !== 'number') return
        // a seleção tem de apontar para o documento que esta transação produz, não para o de antes
        // dela: montá-la com state.doc rende "Selection passed to setSelection must point at the
        // current document", e a mudança fica só no style, perdendo-se no próximo carregamento
        const tr = editor.view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, ...mudanca })
        for (const o of tambem) tr.setNodeMarkup(o.pos, undefined, o.attrs)
        tr.setSelection(NodeSelection.create(tr.doc, pos))
        editor.view.dispatch(tr)
        // O gesto acontece nas alças, que não são o editor: depois dele o foco fica no corpo da página, e
        // o Esc — que existe justamente para soltar a seleção — não teria onde pousar. Devolver o foco ao
        // editor é o que faz o teclado continuar valendo sobre o elemento que acabou de ser mexido.
        editor.view.focus()
      }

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

      // As linhas-guia aparecem só enquanto se arrasta, e só quando a borda encosta num lugar que
      // significa alguma coisa: uma fração redonda da coluna, a margem, o meio da página. Aparecem para
      // dizer onde se encostou — não para listar onde se poderia encostar, que seria enfeite.
      const guia = document.createElement('i')
      guia.className = 'img-guia'
      guia.setAttribute('aria-hidden', 'true')
      caixa.appendChild(guia)
      const mostrarGuia = (onde: number | null) => {
        if (onde == null) { guia.style.display = 'none'; return }
        guia.style.display = 'block'
        guia.style.left = onde + '%'
      }
      mostrarGuia(null)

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
        const coluna = larguraDaColuna()
        const x0 = ev.clientX, y0 = ev.clientY
        const larguraInicial = (moldura.getBoundingClientRect().width / coluna) * 100
        // A largura é porcentagem, e porcentagem não tem unidade: o zoom se cancela sozinho na conta.
        // A altura é pixel, e aí o zoom conta — ler a altura na tela e escrevê-la como pixel de CSS
        // fazia a moldura crescer quando o gesto pedia que encolhesse.
        const folhaAlca = caixa.closest<HTMLElement>('.folha')
        const escalaAlca = folhaAlca ? (folhaAlca.getBoundingClientRect().width / (folhaAlca.clientWidth || 1)) || 1 : 1
        const alturaInicial = moldura.getBoundingClientRect().height / escalaAlca
        // o sinal diz se puxar para a direita aumenta ou diminui: nas alças da esquerda é ao contrário
        const sinalX = onde.includes('o') ? -1 : 1
        const sinalY = onde.startsWith('n') ? -1 : 1
        const vertical = onde === 'n' || onde === 's'
        arrastando = true
        caixa.classList.add('medindo')
        alvo.setPointerCapture(ev.pointerId)

        const mover = (e: PointerEvent) => {
          if (vertical) {
            moldura.style.height = Math.max(24, alturaInicial + ((e.clientY - y0) / escalaAlca) * sinalY) + 'px'
            return
          }
          // frações redondas da coluna: as larguras que um projeto gráfico costuma querer
          const bruta = limitar(larguraInicial + ((e.clientX - x0) * sinalX / coluna) * 100)
          const { v, imantou } = imantar(bruta, [25, 33, 50, 66, 75, 100], 2, comIma())
          moldura.style.width = v + '%'
          mostrarGuia(imantou ? (onde.includes('o') ? 0 : v) : null)
        }
        const soltar = () => {
          alvo.removeEventListener('pointermove', mover)
          alvo.removeEventListener('pointerup', soltar)
          alvo.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          mostrarGuia(null)
          arrastando = false
          const r = moldura.getBoundingClientRect()
          // uma transação só, no fim: arrastar não pode encher o desfazer de mil passos intermediários
          gravar(vertical
            ? { altura: Math.round(r.height / escalaAlca) }
            : { largura: limitar((r.width / larguraDaColuna()) * 100), ...(node.attrs.recorte == null ? { altura: null } : {}) })
        }
        alvo.addEventListener('pointermove', mover)
        alvo.addEventListener('pointerup', soltar)
        alvo.addEventListener('pointercancel', soltar)
      })

      // Arrastar a figura por dentro tem dois sentidos possíveis, e um gesto só não pode ter dois: numa
      // imagem recortada, correr a figura por trás da moldura parada; numa fixada na página, levar a
      // imagem inteira para outro lugar. Quando as duas coisas valem, ganha o movimento — é o gesto que
      // a pessoa espera de algo que está solto na página —, e o foco do recorte passa a se acertar pelos
      // controles do painel, que dizem por extenso o que estão fazendo.
      let foco = ''
      img.addEventListener('pointerdown', ev => {
        const solta = node.attrs.ancora === 'pagina'
        const recortando = node.attrs.recorte != null && !solta
        if ((!recortando && !solta) || !caixa.classList.contains('selecionada')) return
        ev.preventDefault()
        ev.stopPropagation()
        const r = moldura.getBoundingClientRect()
        const folha = caixa.closest<HTMLElement>('.folha')
        const x0 = ev.clientX, y0 = ev.clientY
        const f0 = lerFoco(node.attrs.recorte)
        const px0 = node.attrs.x ?? 0, py0 = node.attrs.y ?? 0
        // a folha é desenhada com zoom: um pixel de tela não é um pixel de folha, e a conta precisa saber disso
        const escala = folha ? (folha.getBoundingClientRect().width / (folha.clientWidth || 1)) || 1 : 1
        // quem anda junto: o grupo inteiro, pelo mesmo deslocamento, gravado na mesma transação
        const irmaos = recortando ? [] : irmaosDoGrupo(editor.state.doc, node.attrs.grupo, (typeof getPos === 'function' ? getPos() : -1) as number)
        const domIrmaos = irmaos.map(i => (editor.view.nodeDOM(i.pos) as HTMLElement | null) ?? null)
        let fx = px0, fy = py0
        arrastando = true
        caixa.classList.add('medindo')
        img.setPointerCapture(ev.pointerId)

        const mover = (e: PointerEvent) => {
          if (recortando) {
            // mover o foco de 0 a 100 equivale a correr a figura inteira por dentro da moldura; a conta
            // é pelo tanto que sobra de fora, e é o que faz o arrasto acompanhar o dedo em vez de disparar
            const prop = img.naturalWidth && img.naturalHeight ? img.naturalWidth / img.naturalHeight : 1
            const sobraX = Math.max(1, r.height * prop - r.width)
            const sobraY = Math.max(1, r.width / prop - r.height)
            const fx = entre(f0.x - ((e.clientX - x0) / escala / sobraX) * 100, 0, 100)
            const fy = entre(f0.y - ((e.clientY - y0) / escala / sobraY) * 100, 0, 100)
            img.style.objectPosition = `${fx}% ${fy}%`
            foco = `${Math.round(fx)},${Math.round(fy)}`
            return
          }
          // a porcentagem vale sobre a caixa que de fato posiciona a imagem — o offsetParent —, e não
          // sobre a folha: são elementos diferentes, e medir por um e desenhar no outro faz o arrasto
          // andar mais ou menos que o dedo
          const refer = (caixa.offsetParent as HTMLElement | null) ?? folha
          const larguraRef = refer ? refer.clientWidth || 1 : 1
          const bruta = px0 + ((e.clientX - x0) / escala / larguraRef) * 100
          // as margens e o meio da página, e as bordas de todo outro elemento solto: os lugares onde uma
          // imagem solta quer parar. Sem os outros elementos, duas figuras ficam quase alinhadas — que
          // em papel impresso é pior do que desalinhadas de propósito.
          const larg = node.attrs.largura ?? (moldura.getBoundingClientRect().width / escala / larguraRef) * 100
          const { v, imantou } = imantar(bruta, pontosDeIma(caixa, larg), 1.5, comIma())
          fx = v
          fy = py0 + (e.clientY - y0) / escala
          caixa.style.left = fx + '%'
          caixa.style.top = fy + 'px'
          mostrarGuia(imantou ? fx : null)
          domIrmaos.forEach((el, i) => { if (el) { el.style.left = ((irmaos[i].attrs.x ?? 0) + (fx - px0)) + '%'; el.style.top = ((irmaos[i].attrs.y ?? 0) + (fy - py0)) + 'px' } })
        }
        const soltar = () => {
          img.removeEventListener('pointermove', mover)
          img.removeEventListener('pointerup', soltar)
          img.removeEventListener('pointercancel', soltar)
          caixa.classList.remove('medindo')
          mostrarGuia(null)
          arrastando = false
          if (recortando) { gravar({ recorte: foco || node.attrs.recorte }); return }
          const nx = Math.round(fx * 10) / 10, ny = Math.round(fy)
          gravar({ x: nx, y: ny }, irmaos.map(i => ({ pos: i.pos, attrs: { ...i.attrs, x: Math.round(((i.attrs.x ?? 0) + (nx - px0)) * 10) / 10, y: Math.round((i.attrs.y ?? 0) + (ny - py0)) } })))
        }
        img.addEventListener('pointermove', mover)
        img.addEventListener('pointerup', soltar)
        img.addEventListener('pointercancel', soltar)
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
        deselectNode: () => { caixa.classList.remove('selecionada'); mostrarGuia(null) },
        // o ProseMirror não deve reler o DOM que as alças mexem: quem manda são os atributos
        ignoreMutation: () => true,
      }
    }
  },
})

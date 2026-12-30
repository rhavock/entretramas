import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, useEditor, type Editor as TEditor } from '@tiptap/react'
import Revisor from './Revisor'
import Historico from './TelaHistorico'
import { Extension, getHTMLFromFragment } from '@tiptap/core'
import { NodeSelection, Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Capitulo, Ficha, Livro, Lugar, Pagina, PaginaMapa, Peca, TipoSecao } from './types'
import { achar as acharMarca, guardarLugarAqui, guardarVista, lerVista, lugarDe, marcar } from './posicao'
import { carregarImagem, descargas, palavras, palavrasLivro, uid, useApp } from './store'
import { inconsistencias, nomesDe, regexNomes, revisar, TRACOS } from './analise'
import { ATRIBUTOS_PARAGRAFO, Capitular, extensoes, LEITURA } from './formato'
import { ListaNotas, notasDe } from './notas'
import CorPaginaPainel from './CorPagina'
import CampoTitulo, { COR_DO_TRECHO } from './CampoTitulo'
import { pintarFaixa } from './faixasCor'
import { useHistoricoCores } from './historicoCores'
import Lexico from './lexico/Lexico'
import Repeticoes from './lexico/Repeticoes'
import { CHAVE_LIVRO, chaveDoCapitulo, corDaPagina, corDoPapel, variaveisCor, type CorPagina } from './coresPagina'

/** um mapa de cores vazio, sempre o mesmo objeto: trocá-lo faria a folha se repintar à toa */
const VAZIO: Record<string, CorPagina> = {}
import { caudaCapitular, comVersos, comRotulo, estiloTitulo, fonteTitulo, TITULO_PT, cabecaDe, topoDe, entreDoWord, entreNoWord, SUB_H, chavePagina, CORPOS, emblemaProprio, estiloFolha, familia, FONTES, geoDe, nomeFonte, numeroCap, numeroDe, paginaDe, PX_CM, rotuloCap, TAMANHOS, VAO } from './pagina'
import { inicioDaPagina, Paginacao, repaginar, type Contexto } from './paginar'
import { mudarTipo, religarMetade, religarTudo, renumerar, tituloNovo, transicao, type Passo } from './capitulos'
import { publicarTrechoDoEditor } from './Portal'
import { desenharIlus, automatica, lugarDaPeca, margemDe, medirLivro, PECAS, textoPeca, type Medida, type MedidaCap } from './medir'
import { assinar, corHex } from './formato'
import PropriedadesImagem from './PropriedadesImagem'
import PropriedadesCaixa from './PropriedadesCaixa'
import PainelEfeitos from './PainelEfeitos'
import { aplicarEfeito, blocosDaSelecao, caixaAtual, criarTexto, moverCamada } from './efeitosTexto'
import { cobrindoTexto, descricaoDe, elementosDo, novoGrupo, sobreposicoes, type Elemento } from './elementos'
import { MODELOS } from './modelosPagina'
import { achar, acharEm, Busca, chaveBusca, docDe, regexDe, tabsEmRecuo, trechoDe, trechosDe, trocarNoHtml, trocarTudo, type Trecho } from './busca'
import { avisar, CELULAR, confirmar, Modal, Retrato, useImagem, useTela } from './ui'
import IlustracaoAbertura from './IlustracaoAbertura'
import MapaCartografico, { FolhaMapa } from './PaginaDeMapa'
import { ConfigPagina, desenhoEmblema, EscolhaEmblema, numOuNulo } from './CamposPagina'
import Diagramar from './Diagramar'
import { comCorpo, Corpo } from './corpo'
import { lugarDaSecao, SECOES, tipoDaSecao } from './secoes'

const DO_LIVRO = 'O recuo automático está ligado: o recuo, o espaço e o alinhamento valem para o livro todo. Mude ou desligue em Página.'

interface Nomes { re: RegExp; mapa: Map<string, { id: string; tipo: Ficha['tipo'] }> }

/** Nomes e apelidos de todas as fichas (personagens, lugares e objetos); personagens têm prioridade em nomes repetidos. */
function indiceNomes(fichas: Ficha[]): Nomes | null {
  const mapa: Nomes['mapa'] = new Map()
  for (const tipo of ['objeto', 'lugar', 'personagem'] as const)
    for (const f of fichas) if (f.tipo === tipo) for (const n of nomesDe(f)) mapa.set(n.toLowerCase(), { id: f.id, tipo })
  return mapa.size ? { re: regexNomes([...mapa.keys()], 'giu'), mapa } : null
}

/** Transforma em link (só visualmente, sem alterar o texto) cada nome que tem ficha, e avisa quando o autor clica em um. */
function refPersonagens(nomes: { current: Nomes | null }, aoClicar: (fichaId: string, r: DOMRect) => void) {
  return Extension.create({
    name: 'refPersonagens',
    addProseMirrorPlugins() {
      return [new Plugin({
        props: {
          decorations(state) {
            const n = nomes.current
            if (!n) return null
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return
              n.re.lastIndex = 0
              for (let m; (m = n.re.exec(node.text));) {
                const f = n.mapa.get(m[0].toLowerCase())!
                decos.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: 'ref-ficha ref-' + f.tipo, 'data-ficha': f.id, title: 'Ver a ficha' }))
              }
            })
            return DecorationSet.create(state.doc, decos)
          },
          handleClick(_v, _p, ev) {
            const el = (ev.target as HTMLElement).closest?.('.ref-ficha') as HTMLElement | null
            if (el?.dataset.ficha) aoClicar(el.dataset.ficha, el.getBoundingClientRect())
            return false
          },
        },
      })]
    },
  })
}

/** Formatação copiada pelo pincel: a dos caracteres e a do parágrafo. */
interface Copiado { b: boolean; i: boolean; u: boolean; fontFamily: string | null; fontSize: string | null; color: string | null; par: Record<string, unknown> }


/** Imagem para o miolo: reduzida a no máximo 1.800 px (cerca de 300 dpi na largura de uma página), em JPEG ou PNG. */
async function imagemDoTexto(f: File): Promise<string> {
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url })
    const k = Math.min(1, 1800 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return f.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9)
  } finally { URL.revokeObjectURL(url) }
}

function Editor({ cap, editavel, nomes, pg, ctx, chaveCtx, barra, aoMudar, aoClicarNome, aoCriar, aoSair, aoDividir, aoPousar, tituloSugerido, painelImg, aoPainelImg, aoImagem, livroId, aoEscrever, aoVoltarCor }: {
  livroId: string
  cap: Capitulo; editavel: boolean; nomes: Nomes | null; pg: Pagina; ctx: { current: Contexto | null }; chaveCtx: string; barra: HTMLElement | null
  /** onde o cursor pousou neste capítulo, para a retomada saber o lugar (RF05) */
  aoPousar?(pos: number): void
  aoMudar(html: string): void; aoClicarNome(id: string, r: DOMRect): void; aoCriar?(e: TEditor | null): void
  /** o painel de propriedades da imagem está aberto, e como abri-lo ou fechá-lo */
  painelImg?: boolean; aoPainelImg?(): void
  /** uma imagem entrou ou saiu da seleção neste capítulo: o painel lateral vive disto */
  aoImagem?(e: TEditor | null): void
  /** o cursor chegou à borda do capítulo e a seta pede para continuar: -1 para o anterior, 1 para o seguinte */
  aoSair?(d: 1 | -1): boolean
  /** o autor pediu um capítulo novo a partir de um ponto do texto: o que fica neste e o que vai para o novo */
  aoDividir?(antes: string, depois: string, titulo: string): void
  tituloSugerido?: string
  /** o autor mexeu no texto: o próximo Ctrl+Z é dele, e não da última cor aplicada */
  aoEscrever?(): void
  /** desfaz ou refaz a última cor, quando foi ela a última mudança; devolve se fez */
  aoVoltarCor?(refazer: boolean): boolean
}) {
  const refNomes = useRef(nomes)
  refNomes.current = nomes
  const refClique = useRef(aoClicarNome)
  refClique.current = aoClicarNome
  const refSair = useRef(aoSair)
  refSair.current = aoSair
  const refEscrever = useRef(aoEscrever)
  refEscrever.current = aoEscrever
  const refMudar = useRef(aoMudar)
  refMudar.current = aoMudar
  const pendente = useRef<{ t: ReturnType<typeof setTimeout>; html: string } | null>(null)
  const descarregar = () => { if (pendente.current) { clearTimeout(pendente.current.t); refMudar.current(pendente.current.html); pendente.current = null } }
  const [pincel, setPincel] = useState<Copiado | null>(null)
  const [parAberto, setParAberto] = useState(false)
  const refPar = useRef<HTMLSpanElement>(null)
  const [capAberto, setCapAberto] = useState(false)
  const refCap = useRef<HTMLSpanElement>(null)
  const [efAberto, setEfAberto] = useState(false)
  const refEf = useRef<HTMLSpanElement>(null)
  /** divisão pedida, à espera do título: o texto que fica e o que vai para o capítulo novo */
  const [divisao, setDivisao] = useState<{ antes: string; depois: string; titulo: string; nota: string; base: string } | null>(null)
  useEffect(() => {
    if (!parAberto && !capAberto && !efAberto) return
    const fora = (e: MouseEvent) => { if (!refPar.current?.contains(e.target as Node)) setParAberto(false); if (!refCap.current?.contains(e.target as Node)) setCapAberto(false); if (!refEf.current?.contains(e.target as Node)) setEfAberto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') { setParAberto(false); setCapAberto(false) } }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [parAberto, capAberto, efAberto])
  const refImagem = useRef<HTMLInputElement>(null)
  /** imagens da galeria do livro, para inserir no texto */
  const [galeria, setGaleria] = useState<{ id: string; nome: string }[] | null>(null)
  /** a janela da Biblioteca Lexical está aberta: a barra de formatação sai da frente */
  const [consulta, setConsulta] = useState(false)
  // barra flutuante da seleção: some enquanto o mouse arrasta e acompanha a rolagem
  const [arrasto, setArrasto] = useState(false)
  const [, setRolagem] = useState(0)

  // nota em edição: `pos` é o marcador existente; sem ele, a nota é nova e entra onde está o cursor
  const [nota, setNota] = useState<{ pos?: number; texto: string } | null>(null)
  // entrada do índice remissivo em edição: `nova` quando o trecho selecionado ainda não está marcado
  const [indice, setIndice] = useState<{ termo: string; nova: boolean } | null>(null)
  /** o relógio que espera o cursor descansar antes de anotar onde ele está */
  const pousada = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (pousada.current) clearTimeout(pousada.current) }, [])
  const editor = useEditor({
    extensions: [...extensoes(), Busca, Corpo(() => ctx.current?.corpo), Capitular(() => !!ctx.current?.capitular, (l, f, b) => ctx.current?.cauda?.(l, f, b) ?? null), ListaNotas, Paginacao(ctx), refPersonagens(refNomes, (id, r) => refClique.current(id, r))],
    content: cap.html,
    parseOptions: LEITURA,
    editable: editavel,
    shouldRerenderOnTransaction: true,
    editorProps: {
      handleDOMEvents: {
        // clicar no número da nota, ou na nota da lista do fim do capítulo, abre a edição
        click(view, ev) {
          const alvo = ev.target as Element | null
          const item = alvo?.closest?.('.notas-fim p[data-i]'), marca = alvo?.closest?.('sup[data-nota]')
          const i = item ? Number((item as HTMLElement).dataset.i) : marca ? [...view.dom.querySelectorAll('sup[data-nota]')].indexOf(marca) : -1
          const n = notasDe(view.state.doc)[i]
          if (!n || n.tabela) return false
          setNota({ pos: n.pos, texto: n.texto })
          return true
        },
      },
      // o livro é contínuo: no fim de um capítulo, a seta para baixo leva o cursor ao começo do seguinte (e vice-versa)
      handleKeyDown(view, ev) {
        if (ev.shiftKey || ev.ctrlKey || ev.metaKey || ev.altKey || !view.state.selection.empty) return false
        const pos = view.state.selection.head, fim = view.state.doc.content.size
        if ((ev.key === 'ArrowDown' || ev.key === 'ArrowRight') && pos >= fim - 1) return refSair.current?.(1) ?? false
        if ((ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') && pos <= 1) return refSair.current?.(-1) ?? false
        return false
      },
    },
    onUpdate({ editor }) {
      refEscrever.current?.()
      if (pendente.current) clearTimeout(pendente.current.t)
      pendente.current = { html: editor.getHTML(), t: setTimeout(descarregar, 350) }
    },
    // o lugar do cursor só é anotado quando ele descansa: anotar a cada tecla encheria o livro de gravações
    onSelectionUpdate({ editor }) {
      if (pousada.current) clearTimeout(pousada.current)
      const pos = editor.state.selection.head
      pousada.current = setTimeout(() => aoPousar?.(pos), 700)
    },
    onBlur({ editor }) { descarregar(); aoPousar?.(editor.state.selection.head) },
  })
  useEffect(() => { descargas.add(descarregar); return () => { descargas.delete(descarregar); descarregar() } }, [])
  useEffect(() => { aoCriar?.(editor); return () => aoCriar?.(null) }, [editor])
  useEffect(() => { editor?.setEditable(editavel) }, [editor, editavel])
  useEffect(() => {
    if (!editor || editor.isDestroyed) return
    const dom = editor.view.dom, desce = () => setArrasto(true), sobe = () => setArrasto(false), rola = () => { if (!editor.isDestroyed && !editor.state.selection.empty) setRolagem(n => n + 1) }
    dom.addEventListener('mousedown', desce); document.addEventListener('mouseup', sobe); document.addEventListener('scroll', rola, true); window.addEventListener('resize', rola)
    return () => { dom.removeEventListener('mousedown', desce); document.removeEventListener('mouseup', sobe); document.removeEventListener('scroll', rola, true); window.removeEventListener('resize', rola) }
  }, [editor])
  // os links são recalculados a cada transação; quando as fichas ou a opção mudam, força uma
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('links', true)) }, [editor, nomes])
  // a página, a numeração ou a posição do capítulo no livro mudaram: refaz as quebras
  useEffect(() => { if (editor && !editor.isDestroyed) repaginar(editor.view) }, [editor, chaveCtx])

  // ----- capítulo novo a partir de um ponto do texto -----
  function prepararDivisao(tipo: 'cursor' | 'pagina') {
    if (!editor) return
    setCapAberto(false)
    descarregar()
    const { state } = editor
    let pos = state.selection.from, nota = ''
    if (tipo === 'pagina') {
      pos = inicioDaPagina(state, state.selection.head)
      const $p = state.doc.resolve(pos)
      // a página começa no meio de um parágrafo: ele vai inteiro para o capítulo novo, sem ser partido
      if ($p.depth > 0 && $p.parentOffset > 0 && $p.parentOffset < $p.parent.content.size) { pos = $p.before(1); nota = 'Esta página começa no meio de um parágrafo. Para não parti-lo, o capítulo novo começa no início desse parágrafo.' }
    }
    // na borda de um bloco, o corte fica entre os blocos: não sobra parágrafo vazio de nenhum lado
    for (let $p = state.doc.resolve(pos); $p.depth > 0; $p = state.doc.resolve(pos)) {
      if ($p.parentOffset === 0) pos = $p.before(); else if ($p.parentOffset === $p.parent.content.size) pos = $p.after(); else break
    }
    if (pos <= 0) return void avisar(tipo === 'pagina' ? 'Esta página já é o começo do capítulo. Para abrir um capítulo antes dele, use “Inserir capítulo acima” no menu ··· da lista de capítulos.' : 'O cursor está no começo do capítulo: não há texto antes dele para ficar no capítulo atual. Para abrir um capítulo antes deste, use “Inserir capítulo acima” no menu ··· da lista de capítulos.')
    if (tipo === 'cursor' && state.doc.resolve(pos).depth > 0) nota = 'O cursor está no meio de um parágrafo: ele será separado em dois nesse ponto. As palavras não mudam.'
    const fim = pos >= state.doc.content.size
    setDivisao({
      antes: getHTMLFromFragment(state.doc.cut(0, pos).content, editor.schema),
      depois: fim ? '<p></p>' : getHTMLFromFragment(state.doc.cut(pos).content, editor.schema),
      titulo: tituloSugerido ?? 'Novo capítulo', nota: fim ? 'O cursor está no fim do capítulo: o capítulo novo começa vazio, logo depois deste.' : nota, base: editor.getHTML(),
    })
  }
  function confirmarDivisao() {
    if (!divisao || !editor) return
    setDivisao(null)
    if (editor.getHTML() !== divisao.base) return void avisar('O texto mudou enquanto a janela estava aberta. Nada foi dividido: posicione o cursor e peça de novo.')
    descarregar()
    aoDividir?.(divisao.antes, divisao.depois, divisao.titulo.trim() || 'Novo capítulo')
  }

  // ----- pincel de formatação -----
  function copiarFormato() {
    if (!editor) return
    if (pincel) { setPincel(null); return }
    const { state, view } = editor
    const { $from, from, to, empty } = state.selection
    const marcas = empty ? (state.storedMarks ?? $from.marks()) : state.doc.resolve(Math.min(from + 1, to)).marks()
    const ts = marcas.find(m => m.type.name === 'textStyle')?.attrs ?? {}
    const tem = (n: string) => marcas.some(m => m.type.name === n)
    const no = $from.parent
    const par: Record<string, unknown> = {}
    if (no.isTextblock) for (const a of ATRIBUTOS_PARAGRAFO) par[a] = no.attrs[a] ?? null
    // tabulação ou espaços no começo do parágrafo contam como recuo: copia-se o efeito, não os caracteres
    const auto = $from.depth > 0 && (view.nodeDOM($from.before()) as HTMLElement | null)?.classList?.contains('corpo')
    const brancos = auto ? 0 : /^[ \t]+/.exec(no.textContent)?.[0].length ?? 0
    if (brancos && no.isTextblock && $from.depth > 0) {
      try {
        const dom = view.nodeDOM($from.before()) as HTMLElement
        const caixa = dom.getBoundingClientRect()
        const escala = dom.offsetWidth ? caixa.width / dom.offsetWidth : 1
        const x = view.coordsAtPos($from.start() + brancos).left
        if (x > caixa.left) par.recuo = Math.round(((x - caixa.left) / escala / PX_CM) * 100) / 100
      } catch { /* sem medida, fica o recuo declarado */ }
    }
    setPincel({ b: tem('bold'), i: tem('italic'), u: tem('underline'), fontFamily: ts.fontFamily ?? null, fontSize: ts.fontSize ?? null, color: ts.color ?? null, par })
  }
  useEffect(() => {
    if (!editor || !pincel) return
    const dom = editor.view.dom
    const aplicar = () => setTimeout(() => {
      if (editor.isDestroyed) return
      const ch = editor.chain().focus()
      if (!editor.state.selection.empty) {
        ch.unsetBold().unsetItalic().unsetUnderline().unsetMark('textStyle')
        if (pincel.b) ch.setBold()
        if (pincel.i) ch.setItalic()
        if (pincel.u) ch.setUnderline()
        if (pincel.fontFamily || pincel.fontSize || pincel.color) ch.setMark('textStyle', { fontFamily: pincel.fontFamily, fontSize: pincel.fontSize, color: pincel.color })
      }
      ch.updateAttributes('paragraph', pincel.par).updateAttributes('heading', pincel.par).run()
      setPincel(null)
    })
    const sair = (e: KeyboardEvent) => { if (e.key === 'Escape') setPincel(null) }
    dom.addEventListener('mouseup', aplicar)
    window.addEventListener('keydown', sair)
    dom.classList.add('com-pincel')
    return () => { dom.removeEventListener('mouseup', aplicar); window.removeEventListener('keydown', sair); dom.classList.remove('com-pincel') }
  }, [editor, pincel])

  // O painel lateral precisa saber qual editor tem uma imagem selecionada, e um manuscrito tem um editor
  // por capítulo. Quem avisa é o capítulo que recebe a barra — o ativo —, porque só nele a seleção conta.
  const temImagem = !!editor && (editor.isActive('image') || editor.isActive('caixaTexto'))
  useEffect(() => { if (barra) aoImagem?.(editor ?? null) }, [temImagem, editor, barra])

  // ----- barra de formatação -----
  let ferramentas = null
  if (editavel && editor && barra) {
    const ts = editor.getAttributes('textStyle')
    const fonte = nomeFonte(ts.fontFamily), corpo = ts.fontSize ? String(parseFloat(ts.fontSize)) : ''
    const titulo = editor.isActive('heading')
    const par = editor.getAttributes(titulo ? 'heading' : 'paragraph')
    /** com o recuo automático, o recuo, o espaço e o alinhamento do corpo são os do livro */
    const noDom = titulo || !editor.view.dom.isConnected ? null : editor.view.domAtPos(editor.state.selection.from).node
    const doLivro = !!(noDom instanceof Element ? noDom : noDom?.parentElement)?.closest('p.corpo')
    const alinha = doLivro ? pg.corpoAlinha : par.alinha ?? (titulo ? 'center' : 'justify')
    /** Layout: vale para os parágrafos tocados pela seleção (ou o parágrafo do cursor). */
    const layout = (attrs: Record<string, unknown>, focar = true) => { const ch = editor.chain(); if (focar) ch.focus(); ch.updateAttributes('paragraph', attrs).updateAttributes('heading', attrs).run() }
    const campo = (a: 'recuo' | 'antes' | 'depois', rotulo: string, padrao: number, passo: number, dica: string) => (
      <label title={doLivro ? DO_LIVRO : dica}>{rotulo}
        <input type="number" min={0} step={passo} disabled={doLivro} value={doLivro ? '' : par[a] ?? ''} placeholder={String(padrao).replace('.', ',')} onChange={e => layout({ [a]: numOuNulo(e.target.value) }, false)} />
      </label>
    )
    const fontes = fonte && !FONTES.includes(fonte) ? [...FONTES, fonte] : FONTES
    ferramentas = createPortal(
      <>
        <button onClick={() => { if (!aoVoltarCor?.(false)) editor.chain().focus().undo().run() }} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
        <button onClick={() => { if (!aoVoltarCor?.(true)) editor.chain().focus().redo().run() }} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button>
        <span className="sep" />
        <select aria-label="Fonte" title="Fonte do texto selecionado" value={fonte} onChange={e => (e.target.value ? editor.chain().focus().setFontFamily(familia(e.target.value)).run() : editor.chain().focus().unsetFontFamily().run())}>
          <option value="">Fonte padrão ({pg.fonte})</option>
          {fontes.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <select aria-label="Tamanho da fonte" title="Tamanho do texto selecionado, em pontos" value={corpo} onChange={e => (e.target.value ? editor.chain().focus().setFontSize(e.target.value + 'pt').run() : editor.chain().focus().unsetFontSize().run())}>
          <option value="">{String(pg.tamanho).replace('.', ',')}</option>
          {(corpo && !CORPOS.includes(Number(corpo)) ? [...CORPOS, Number(corpo)].sort((a, b) => a - b) : CORPOS).map(c => <option key={c} value={c}>{String(c).replace('.', ',')}</option>)}
        </select>
        <button className={editor.isActive('bold') ? 'ativo' : ''} aria-pressed={editor.isActive('bold')} aria-label="Negrito" onClick={() => editor.chain().focus().toggleBold().run()} title="Negrito (Ctrl+B)"><b>N</b></button>
        <button className={editor.isActive('italic') ? 'ativo' : ''} aria-pressed={editor.isActive('italic')} aria-label="Itálico" onClick={() => editor.chain().focus().toggleItalic().run()} title="Itálico (Ctrl+I)"><i>I</i></button>
        <button className={editor.isActive('underline') ? 'ativo' : ''} aria-pressed={editor.isActive('underline')} aria-label="Sublinhado" onClick={() => editor.chain().focus().toggleUnderline().run()} title="Sublinhado (Ctrl+U)"><u>S</u></button>
        <button aria-label="Travessão" onMouseDown={e => e.preventDefault() /* o cursor fica no texto, para continuar digitando depois do travessão */} title="Travessão: no começo do parágrafo abre uma fala (— ); no meio do texto entra depois de um espaço" onClick={() => { const { $from } = editor.state.selection, antes = $from.parent.textBetween(0, $from.parentOffset, undefined, ' '); editor.chain().focus().insertContent({ type: 'text', text: !antes.trim() ? '— ' : /\s$/.test(antes) ? '—' : ' —' }).run() }}>—</button>
        <CorTexto atual={ts.color ?? ''} aoEscolher={c => (c ? editor.chain().focus().setColor(c).run() : editor.chain().focus().unsetColor().run())} />
        <span className="sep" />
        <select aria-label="Estilo do parágrafo" title="Estilo do parágrafo" value={editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : editor.isActive('paragraph', { epigrafe: '1' }) ? 'ep' : editor.isActive('paragraph', { verso: '1' }) ? 'vs' : 'p'}
          onChange={e => { const v = e.target.value; if (v === 'p' || v === 'ep' || v === 'vs') editor.chain().focus().setParagraph().updateAttributes('paragraph', { epigrafe: v === 'ep' ? '1' : null, verso: v === 'vs' ? '1' : null }).run(); else editor.chain().focus().setHeading({ level: v === 'h2' ? 2 : 3 }).run() }}>
          <option value="p">Texto</option><option value="h2">Título</option><option value="h3">Subtítulo</option><option value="ep" title="Citação à direita, em itálico; no começo do capítulo fica entre o título e o texto">Epígrafe</option><option value="vs" title="Poema: cada verso em uma linha (Enter), à esquerda e sem recuo; uma linha vazia separa as estrofes. Os espaços que você digitar são mantidos.">Verso</option>
        </select>
        <span className="sep" />
        {([['left', 'Esq.', 'Alinhar à esquerda'], ['center', 'Centro', 'Centralizar'], ['right', 'Dir.', 'Alinhar à direita'], ['justify', 'Just.', 'Justificar']] as const).map(([v, r, t]) => (
          <button key={v} className={alinha === v ? 'ativo' : ''} aria-pressed={alinha === v} aria-label={t} disabled={doLivro && (v === 'left' || v === 'justify')} onClick={() => layout({ alinha: v })} title={doLivro && (v === 'left' || v === 'justify') ? DO_LIVRO : t}>{r}</button>
        ))}
        <span className="sep" />
        <span className="popover" ref={refPar}>
          <button className={parAberto ? 'ativo' : ''} aria-expanded={parAberto} onClick={() => setParAberto(!parAberto)} title="Recuo, entrelinha e espaço antes e depois do parágrafo">Parágrafo ▾</button>
          {parAberto && (
            <div>
              {campo('recuo', 'Recuo', doLivro ? pg.corpoRecuo : pg.recuo, 0.25, 'Recuo da primeira linha, em centímetros')}
              <label title="Espaçamento entre linhas, com o mesmo número que o Word mostra no arquivo exportado">Entrelinha
          <select value={par.entre ?? ''} onChange={e => layout({ entre: numOuNulo(e.target.value) })}>
            <option value="">{String(entreNoWord(pg.entre)).replace('.', ',')}</option>
            {[1, 1.15, 1.5, 1.7, 2].map(v => <option key={v} value={entreDoWord(v)}>{String(v).replace('.', ',')}</option>)}
            {par.entre != null && ![1, 1.15, 1.5, 1.7, 2].map(entreDoWord).includes(par.entre) && <option value={par.entre}>{String(entreNoWord(par.entre)).replace('.', ',')}</option>}
          </select>
              </label>
              {campo('antes', 'Antes', doLivro ? 0 : pg.antes, 1, 'Espaço antes do parágrafo, em pontos')}
              {campo('depois', 'Depois', doLivro ? pg.corpoEspaco : pg.depois, 1, 'Espaço depois do parágrafo, em pontos')}
            </div>
          )}
        </span>
        <span className="sep" />
        <button onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Divisor de cena">* * *</button>
        <button onClick={() => editor.chain().focus().insertContent('<hr data-quebra="pagina">').run()} title="Quebra de página manual">Quebra</button>
        {aoDividir && (
          <span className="popover" ref={refCap}>
            <button data-novo="dividir" className={capAberto ? 'ativo' : ''} aria-expanded={capAberto} aria-haspopup="menu" onMouseDown={e => e.preventDefault()} onClick={() => setCapAberto(!capAberto)} title="Começar um capítulo novo a partir de um ponto deste texto">Novo capítulo aqui ▾</button>
            {capAberto && (
              <div className="menu-dividir" role="menu" onMouseDown={e => e.preventDefault()}>
                <button role="menuitem" onClick={() => prepararDivisao('cursor')} title="O texto depois do cursor, até o fim deste capítulo, passa para um capítulo novo">Dividir o capítulo no cursor</button>
                <button role="menuitem" onClick={() => prepararDivisao('pagina')} title="A página em que está o cursor, e o que vem depois dela neste capítulo, passam para um capítulo novo">Transformar esta página em capítulo</button>
              </div>
            )}
          </span>
        )}
        <button onClick={() => refImagem.current?.click()} title="Inserir uma imagem (JPEG ou PNG) na posição do cursor">Imagem</button>
        {/* A barra da imagem só existe enquanto houver uma imagem selecionada: é contextual de verdade,
            e some sozinha quando o cursor volta ao texto. O tamanho se puxa pelas alças; aqui ficam as
            decisões que alça nenhuma expressa — onde a imagem se alinha e até onde ela se estende. */}
        {editor.isActive('image') && (
          <span className="img-controles" role="group" aria-label="Diagramação da imagem">
            <span className="sep" aria-hidden="true" />
            {([['esquerda', 'Alinhar à esquerda', '⇤'], ['centro', 'Centralizar', '↔'], ['direita', 'Alinhar à direita', '⇥']] as const).map(([v, t, i]) => (
              <button key={v} className={editor.getAttributes('image').alinhamento === v ? 'ativo' : ''} title={t} aria-label={t}
                onClick={() => editor.chain().focus().updateAttributes('image', { alinhamento: editor.getAttributes('image').alinhamento === v ? null : v }).run()}>{i}</button>
            ))}
            <span className="sep" aria-hidden="true" />
            {([['coluna', 'Ocupar a largura do texto'], ['pagina', 'Ocupar a largura da página, passando as margens']] as const).map(([v, t]) => (
              <button key={v} className={editor.getAttributes('image').ajuste === v ? 'ativo' : ''} title={t} aria-label={t}
                onClick={() => editor.chain().focus().updateAttributes('image', { ajuste: editor.getAttributes('image').ajuste === v ? null : v, largura: null, altura: null }).run()}>{v === 'coluna' ? 'Texto' : 'Página'}</button>
            ))}
            <button title="Devolver a imagem ao tamanho e à posição de origem" aria-label="Restaurar a imagem"
              onClick={() => editor.chain().focus().updateAttributes('image', { largura: null, altura: null, alinhamento: null, ajuste: null, recorte: null, rotacao: null, camada: null, ancora: null, x: null, y: null, afastamento: null }).run()}>Original</button>
            {/* O que cabe numa barra é o gesto rápido; a medida exata, o recorte, a camada e a ancoragem
                pedem espaço e nome por extenso, e é isso que o painel dá. */}
            <button className={painelImg ? 'ativo' : ''} aria-pressed={!!painelImg}
              title="Abrir as propriedades da imagem: medidas em centímetros, recorte, rotação, camada e ancoragem"
              onClick={() => aoPainelImg?.()}>Propriedades</button>
            <span className="sep" aria-hidden="true" />
          </span>
        )}
        <button onClick={() => { const l = useApp.getState().livros.find(x => x.capitulos.some(c => c.id === cap.id)); setGaleria((l?.imagens ?? []).map(i => ({ id: i.id, nome: [l!.fichas.find(f => f.id === i.fichaId)?.nome, i.fase].filter(Boolean).join(' · ') || 'Imagem' }))) }} title="Inserir no texto uma imagem da galeria do livro (retratos, lugares e objetos do Universo)">Da galeria</button>
        <button onClick={() => editor.chain().focus().inserirCaixa({}, '').run()} title="Caixa de texto: um pedaço de texto que se move e se redimensiona à parte do resto. Em Elementos ficam as medidas, o fundo, a camada e os modelos de página ilustrada.">Caixa</button>
        {/* Dentro de um elemento de texto, o botão abre os efeitos dele; fora, pergunta se é para usar o parágrafo ou criar um texto. */}
        <span className="popover" ref={refEf}>
          <button data-novo="efeitos-texto" className={efAberto || (painelImg && !!caixaAtual(editor.state)) ? 'ativo' : ''} aria-expanded={efAberto} aria-haspopup="menu" onMouseDown={e => e.preventDefault()}
            onClick={() => { if (caixaAtual(editor.state)) { if (!painelImg) aoPainelImg?.() } else setEfAberto(!efAberto) }}
            title="Texto em arco, espaço entre letras e rotação, para títulos, folhas de rosto e aberturas">Efeitos de texto</button>
          {efAberto && (
            <div className="menu-dividir" role="menu" onMouseDown={e => e.preventDefault()}>
              <button role="menuitem" disabled={!blocosDaSelecao(editor.state)} title={blocosDaSelecao(editor.state) ? 'O parágrafo inteiro vira um elemento de texto. O que está escrito e o formato não mudam, e dá para voltar atrás' : 'Ponha o cursor num parágrafo ou título com texto. Listas e tabelas não recebem efeito'}
                onClick={() => { setEfAberto(false); if (aplicarEfeito(editor) && !painelImg) aoPainelImg?.() }}>Aplicar ao parágrafo do cursor</button>
              <button role="menuitem" title="Um texto novo, já em arco, depois deste parágrafo" onClick={() => { setEfAberto(false); criarTexto(editor); if (!painelImg) aoPainelImg?.() }}>Criar um texto novo na página</button>
            </div>
          )}
        </span>
        <button className={editor.isActive('indice') ? 'ativo' : ''} onClick={abrirIndice} title="Índice remissivo: marca o trecho selecionado como uma entrada. As páginas saem na peça “Índice remissivo” (em + Página pronta).">Índice</button>
        <button onClick={() => setNota({ texto: '' })} title="Nota do autor: um número no texto, com a nota no fim do capítulo (no Word, vira nota de rodapé)">Nota</button>
        <input ref={refImagem} type="file" accept="image/png,image/jpeg" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { editor.chain().focus().setImage({ src: await imagemDoTexto(f), alt: f.name.replace(/\.[^.]+$/, '') }).run() } catch { void avisar('Não foi possível abrir esta imagem.') } }} />
        <button className={pincel ? 'ativo' : ''} aria-pressed={!!pincel} onClick={copiarFormato} title="Pincel: copia a formatação do trecho onde está o cursor. Depois, selecione o trecho que deve recebê-la (Esc cancela).">Pincel</button>
        {pincel && <em className="aviso-pincel">Formatação copiada: selecione o trecho de destino.</em>}
      </>, barra)
  }

  function abrirIndice() {
    if (!editor) return
    if (editor.isActive('indice')) return setIndice({ termo: String(editor.getAttributes('indice').termo ?? ''), nova: false })
    const { from, to, empty } = editor.state.selection
    if (empty) return void avisar('Selecione no texto a palavra ou o trecho que deve entrar no índice e clique em “Índice” de novo.')
    setIndice({ termo: editor.state.doc.textBetween(from, to, ' ').trim().slice(0, 80), nova: true })
  }
  function gravarIndice(remover = false) {
    if (!indice || !editor) return
    const termo = indice.termo.trim().replace(/\s+/g, ' ')
    const ch = editor.chain().focus()
    if (!indice.nova) ch.extendMarkRange('indice')
    if (remover || !termo) ch.unsetMark('indice').run(); else ch.setMark('indice', { termo }).run()
    setIndice(null)
  }
  function gravarNota(excluir = false) {
    if (!nota || !editor) return
    const texto = nota.texto.trim().replace(/\s*\n\s*/g, ' '), tipo = editor.schema.nodes.nota
    const { state, view } = editor
    if (nota.pos !== undefined) {
      if (state.doc.nodeAt(nota.pos)?.type !== tipo) return setNota(null)
      view.dispatch(excluir || !texto ? state.tr.delete(nota.pos, nota.pos + 1) : state.tr.setNodeMarkup(nota.pos, undefined, { ...state.doc.nodeAt(nota.pos)!.attrs, texto }))
    } else if (texto) editor.chain().focus().insertContentAt(state.selection.to, { type: 'nota', attrs: { texto } }).run()
    setNota(null)
  }
  // ----- barra flutuante: aparece sobre o trecho selecionado, com a formatação mais usada -----
  let bolha = null
  // com uma caixa inteira selecionada, a formatação está no painel ao lado, e a barra só cobriria a alça de girar
  const caixaSelecionada = editor && !editor.isDestroyed && editor.state.selection instanceof NodeSelection && editor.state.selection.node.type.name === 'caixaTexto'
  if (!caixaSelecionada && editavel && editor && !editor.isDestroyed && barra && !arrasto && !pincel && !nota && !indice && !consulta && editor.isFocused && !editor.state.selection.empty) {
    const { from, to } = editor.state.selection
    type Canto = { left: number; right: number; top: number; bottom: number }
    const canto = (pos: number, lado: 1 | -1): Canto | null => { try { return editor.view.coordsAtPos(pos, lado) } catch { return null } }
    const a = canto(from, 1), b = canto(to, -1)
    if (a && b && editor.state.doc.textBetween(from, to, ' ').trim()) {
      const ts = editor.getAttributes('textStyle'), titulo = editor.isActive('heading')
      const alinha = editor.getAttributes(titulo ? 'heading' : 'paragraph').alinha ?? (titulo ? 'center' : 'justify')
      const corpo = ts.fontSize ? parseFloat(ts.fontSize) : pg.tamanho
      const menor = [...CORPOS].reverse().find(c => c < corpo), maior = CORPOS.find(c => c > corpo)
      const caixa = editor.view.dom.getBoundingClientRect()
      const meio = a.top === b.top ? (a.left + b.right) / 2 : (caixa.left + caixa.right) / 2
      const x = window.innerWidth < 640 ? window.innerWidth / 2 : Math.max(200, Math.min(window.innerWidth - 200, meio)), emCima = a.top > 120
      const layout = (attrs: Record<string, unknown>) => editor.chain().focus().updateAttributes('paragraph', attrs).updateAttributes('heading', attrs).run()
      const estilo = (v: 'p' | 'h2' | 'h3') => (v === 'p' ? editor.chain().focus().setParagraph().updateAttributes('paragraph', { epigrafe: null, verso: null }).run() : editor.chain().focus().setHeading({ level: v === 'h2' ? 2 : 3 }).run())
      bolha = createPortal(
        <div className="bolha-formato" role="toolbar" aria-label="Formatação do trecho selecionado" style={{ left: x, top: emCima ? a.top - 8 : b.bottom + 8, transform: emCima ? 'translate(-50%, -100%)' : 'translate(-50%, 0)' }} onMouseDown={e => e.preventDefault() /* o trecho continua selecionado */}>
          <button className={editor.isActive('bold') ? 'ativo' : ''} aria-pressed={editor.isActive('bold')} aria-label="Negrito" title="Negrito (Ctrl+B)" onClick={() => editor.chain().focus().toggleBold().run()}><b>N</b></button>
          <button className={editor.isActive('italic') ? 'ativo' : ''} aria-pressed={editor.isActive('italic')} aria-label="Itálico" title="Itálico (Ctrl+I)" onClick={() => editor.chain().focus().toggleItalic().run()}><i>I</i></button>
          <button className={editor.isActive('underline') ? 'ativo' : ''} aria-pressed={editor.isActive('underline')} aria-label="Sublinhado" title="Sublinhado (Ctrl+U)" onClick={() => editor.chain().focus().toggleUnderline().run()}><u>S</u></button>
          <span className="sep" />
          <button disabled={menor == null} aria-label="Diminuir a letra" title="Diminuir a letra" onClick={() => editor.chain().focus().setFontSize(menor + 'pt').run()}>A−</button>
          <span className="corpo" title="Tamanho da letra, em pontos">{String(corpo).replace('.', ',')}</span>
          <button disabled={maior == null} aria-label="Aumentar a letra" title="Aumentar a letra" onClick={() => editor.chain().focus().setFontSize(maior + 'pt').run()}>A+</button>
          <span className="sep" />
          {([['left', 'Esq.', 'Alinhar à esquerda'], ['center', 'Centro', 'Centralizar'], ['right', 'Dir.', 'Alinhar à direita'], ['justify', 'Just.', 'Justificar']] as const).map(([v, r, t]) => (
            <button key={v} className={alinha === v ? 'ativo' : ''} aria-pressed={alinha === v} aria-label={t} title={t} onClick={() => layout({ alinha: v })}>{r}</button>
          ))}
          <span className="sep" />
          <button className={!titulo ? 'ativo' : ''} aria-pressed={!titulo} title="Texto comum" onClick={() => estilo('p')}>Texto</button>
          <button className={editor.isActive('heading', { level: 2 }) ? 'ativo' : ''} aria-pressed={editor.isActive('heading', { level: 2 })} title="Título dentro do capítulo" onClick={() => estilo('h2')}>Título</button>
          <button className={editor.isActive('heading', { level: 3 }) ? 'ativo' : ''} aria-pressed={editor.isActive('heading', { level: 3 })} title="Subtítulo" onClick={() => estilo('h3')}>Subtítulo</button>
          <span className="sep" />
          <button title="Tira negrito, itálico, sublinhado, fonte, tamanho e cor do trecho" onClick={() => editor.chain().focus().unsetAllMarks().run()}>Limpar</button>
          <span className="sep" />
          <button title="Publicar este trecho em Meu Perfil. Vai só o que está selecionado: o manuscrito continua privado" onClick={() => {
            // a terceira porta de publicação (US do perfil literário, 6.5): o recorte parte daqui já pronto para o formulário do Portal
            const l = useApp.getState().livros.find(x => x.capitulos.some(c => c.id === cap.id))
            const sel = editor.state.doc.textBetween(from, to, '\n\n', ' ').replace(/\n{3,}/g, '\n\n').trim()
            publicarTrechoDoEditor({ titulo: cap.titulo || 'Sem título', texto: sel, livro: l?.titulo ?? '', capitulo: cap.titulo ?? '' })
          }}>Publicar trecho</button>
        </div>, document.body)
    }
  }
  const lexico = editavel && editor && !editor.isDestroyed && barra ? <Lexico editor={editor} livroId={livroId} aoAbrir={setConsulta} livre={!arrasto && !pincel && !nota && !indice && !divisao && !galeria} /> : null
  const daGaleria = galeria && editor ? (
    <Modal titulo="Inserir imagem da galeria" onClose={() => setGaleria(null)} largo>
      {!galeria.length ? <p className="dica">A galeria deste livro ainda não tem imagens. Elas são criadas ou importadas nas fichas, na aba Universo.</p> : (
        <div className="galeria-texto">
          {galeria.map(g => <button key={g.id} title={`Inserir “${g.nome}” na posição do cursor`} onClick={async () => { const src = await carregarImagem(g.id).catch(() => undefined); if (!src) { void avisar('Não foi possível abrir esta imagem.'); return } editor.chain().focus().setImage({ src, alt: g.nome }).run(); setGaleria(null) }}><MiniGaleria id={g.id} /><span>{g.nome}</span></button>)}
        </div>
      )}
      <p className="dica">A imagem entra no texto como uma cópia: mudar ou excluir a da galeria depois não altera o manuscrito.</p>
    </Modal>
  ) : null
  return <>{ferramentas}{bolha}{lexico}{daGaleria}<EditorContent editor={editor} className="texto" />
    {divisao && (
      <Modal titulo="Novo capítulo a partir daqui" onClose={() => setDivisao(null)}>
        <label>Título do novo capítulo<input autoFocus value={divisao.titulo} maxLength={160} onFocus={e => e.target.select()} onChange={e => setDivisao({ ...divisao, titulo: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') confirmarDivisao() }} /></label>
        <p className="dica">Ficam {palavras(divisao.antes).toLocaleString('pt-BR')} palavras em “{cap.titulo || 'Sem título'}” e {palavras(divisao.depois).toLocaleString('pt-BR')} vão para o capítulo novo, que entra logo depois dele. O texto e a formatação não mudam, e dá para desfazer na lista de capítulos.</p>
        {divisao.nota && <div className="aviso">{divisao.nota}</div>}
        <div className="rodape"><button onClick={() => setDivisao(null)}>Cancelar</button><button className="primario" onClick={confirmarDivisao}>Criar capítulo</button></div>
      </Modal>
    )}
    {indice && (
      <Modal titulo={indice.nova ? 'Nova entrada do índice' : 'Entrada do índice'} onClose={() => setIndice(null)}>
        <label>Termo no índice<input autoFocus value={indice.termo} onChange={e => setIndice({ ...indice, termo: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') gravarIndice() }} /></label>
        <p className="dica">É como o termo aparece no índice; o texto do livro não muda. Marque o mesmo termo em vários lugares para reunir as páginas (“Marina” e “marina” contam como um só). Para o índice sair no livro, acrescente a peça “Índice remissivo” em + Página pronta.</p>
        <div className="rodape">{!indice.nova && <button className="link perigo" onClick={() => gravarIndice(true)}>Tirar do índice</button>}<button onClick={() => setIndice(null)}>Cancelar</button><button className="primario" disabled={!indice.termo.trim()} onClick={() => gravarIndice()}>Salvar</button></div>
      </Modal>
    )}
    {nota && (
      <Modal titulo={nota.pos === undefined ? 'Nova nota' : 'Editar a nota'} onClose={() => setNota(null)}>
        <label>Texto da nota<textarea autoFocus rows={4} value={nota.texto} readOnly={!editavel} onChange={e => setNota({ ...nota, texto: e.target.value })} /></label>
        <p className="dica">O número entra no texto, onde está o cursor, e a nota sai no fim do capítulo, numerada na ordem em que aparece. No Word, vira nota de rodapé. Para destacar um trecho da nota, escreva *assim* (itálico) ou **assim** (negrito).</p>
        <div className="rodape">{nota.pos !== undefined && editavel && <button className="link perigo" onClick={() => gravarNota(true)}>Excluir a nota</button>}<button onClick={() => setNota(null)}>Cancelar</button>{editavel && <button className="primario" disabled={!nota.texto.trim()} onClick={() => gravarNota()}>Salvar</button>}</div>
      </Modal>
    )}
  </>
}

/** O que a folha troca quando vira texto corrido. As medidas do livro ficam guardadas: isto é só o que se vê aqui. */
const CORRIDA = { width: 'auto', paddingTop: 0, paddingLeft: 18, paddingRight: 18, '--pg-esq': '18px', '--pg-dir': '18px', '--pg-tam': '18px', '--pg-entre': '1.6' } as CSSProperties

/** Um capítulo na sequência do livro: a sua tira de páginas, com a abertura (título) e o editor. */
/**
 * Assinatura das cores que podem tocar um capítulo: as dele, as das suas páginas e a do livro.
 * Serve para a folha só se repintar quando alguma delas muda, e não a cada cor de outro capítulo.
 */
function coresDoCap(c: Record<string, CorPagina>, capId: string): string {
  if (!c) return ''
  const meus = Object.keys(c).filter(k => k === CHAVE_LIVRO || k === chaveDoCapitulo(capId) || k.startsWith(`p:${capId}:`)).sort()
  return meus.map(k => `${k}=${c[k].fundo ?? ''}/${(['titulo', 'subtitulo', 'texto'] as const).map(p => corDoPapel(c[k], p) ?? '').join('/')}`).join('|')
}

function FolhaCap({ livro, cap, med, pg, zoom, editavel, nomes, barra, rev, reserva, aoEditor, aoPaginar, aoNome, aoFoco, aoSair, aoEmblema, aoIlus, aoDividir, aoPousar, painelImg, aoPainelImg, aoImagem, cores, livre, semIma, marcar, aoConflito, aoCor, aoEscrever, aoVoltarCor, re, atualCab, corrido }: {
  /** texto corrido, para tela estreita: sem folha, sem margens de livro e com letra de leitura */
  corrido?: boolean
  /** a busca aberta, e qual das ocorrências do título e da linha abaixo dele é a atual (-1: nenhuma) */
  re: RegExp | null; atualCab: number
  livro: Livro; cap: Capitulo; med: MedidaCap | undefined; pg: Pagina; zoom: number; editavel: boolean; nomes: Nomes | null
  /** onde desenhar a barra de formatação; só o capítulo ativo recebe */
  barra: HTMLElement | null; rev: number
  /** altura que a folha em branco deste capítulo ocupava: a folha a mantém enquanto as páginas são desenhadas, para o resto do livro não sair do lugar */
  reserva: number
  aoEditor(id: string, e: TEditor | null): void; aoPaginar(id: string): void; aoNome(fichaId: string): void; aoFoco(id: string): void; aoSair(id: string, d: 1 | -1): boolean; aoEmblema(): void; aoIlus(id: string): void; aoDividir(id: string, antes: string, depois: string, titulo: string): void
  /** onde o cursor pousou, para a retomada voltar ao ponto (RF05) */
  aoPousar(id: string, pos: number): void
  painelImg?: boolean; aoPainelImg?(): void; aoImagem?(e: TEditor | null): void
  /** as cores que valem agora: as guardadas do livro ou, enquanto o painel está aberto, a pré-visualização */
  cores: Record<string, CorPagina>
  /** modo de diagramação livre: a coluna do texto fica à vista e o imã pode ser desligado (RN07) */
  livre?: boolean; semIma?: boolean
  /** o painel de elementos está aberto: só então a folha sinaliza grupos e sobreposições */
  marcar?: boolean
  /** quantos elementos deste capítulo estão em conflito agora: o contorno tracejado é discreto demais para
   *  quem está escrevendo em outro capítulo, e é lá que o estrago costuma nascer (RF08) */
  aoConflito?(capitulo: string, quantos: number): void
  /** pinta um trecho do título ou da linha abaixo dele (nulo devolve à cor padrão) */
  aoCor(id: string, campo: 'coresTit' | 'coresSub', de: number, ate: number, cor: string | null): void
  aoEscrever(): void; aoVoltarCor(refazer: boolean): boolean
}) {
  const editarLivro = useApp(s => s.editarLivro)
  const geo = geoDe(pg)
  const [solta, setSolta] = useState(false) // o autor entrou no capítulo: a folha passa a ter só a altura do texto
  const primeira = med?.pagina ?? 1
  const [subAberta, setSubAberta] = useState(false)
  const [fmtTit, setFmtTit] = useState<false | 'titulo' | 'sub'>(false)
  /** muda a formatação do título deste capítulo; sem nenhum valor, volta a seguir a página */
  const formatarTitulo = (p: NonNullable<Capitulo['tit']> | null) => editarLivro(livro.id, l => {
    const c = l.capitulos.find(c => c.id === cap.id)!
    const t = p ? { ...c.tit, ...p } : {}
    for (const k of Object.keys(t) as (keyof typeof t)[]) if (t[k] === undefined || t[k] === '') delete t[k]
    if (Object.keys(t).length) c.tit = t; else delete c.tit
  })
  const tit = cap.tit ?? {}, negritoTit = tit.b ?? pg.tituloNegrito !== false, alinhaTit = tit.alinha ?? 'center'
  const comSub = subAberta || !!cap.sub?.trim()
  const noTitulo = re ? acharEm(cap.titulo, re).length : 0
  const inicio = med?.inicio ?? (cap.avulsa ? 0 : cabecaDe(pg, cap))
  const ctx = useRef<Contexto | null>(null)
  const refPintar = useRef(() => {})
  ctx.current = {
    corrido, geo, inicio, onde: pg.num.onde, viuvas: pg.viuvas, versos: comVersos(pg, cap), corpo: comCorpo(pg, cap) ? { semPrimeiro: pg.corpoSemPrimeiro } : null, capitular: cap.avulsa || pg.versos ? 0 : pg.abertura.capitular, cauda: (l, f, b) => caudaCapitular(l, pg, f, b),
    margem: k => margemDe(livro, pg, cap, primeira, k),
    cor: k => corDaPagina(cores, cap.id, k),
    // as faixas acabaram de mudar de lugar, ou de nascer (o sumário se escreve depois da folha): a cor vai atrás delas
    aoPaginar: () => requestAnimationFrame(() => { refPintar.current(); aoPaginar(cap.id) }),
  }
  const chaveCtx = [chavePagina(pg), inicio, primeira, JSON.stringify(pg.num), JSON.stringify(pg.cabecalho), pg.cabecalho.ativo ? [livro.titulo, livro.autor, cap.titulo].join('\u0001') : '', zoom, corrido ? 'corrido' : '', coresDoCap(cores, cap.id)].join('|')
  // A folha é uma tira contínua: entre uma faixa de quebra e a seguinte não existe elemento algum que
  // seja "a página", só os parágrafos correndo. Então a cor de cada página é pintada numa camada atrás
  // do texto, medida a partir das faixas — que já sabem onde cada página termina. Nada entra no texto,
  // nada muda de tamanho e nenhuma página nova nasce por causa de uma cor (RN03, RF04).
  const folhaRef = useRef<HTMLDivElement | null>(null)
  const coresCap = coresDoCap(cores, cap.id)
  const cor0 = corDaPagina(cores, cap.id, 0)
  refPintar.current = () => {
    const folha = folhaRef.current, camada = folha?.querySelector<HTMLElement>(':scope > .pg-cores')
    if (!folha || !camada) return
    camada.textContent = ''
    if (!coresCap) return
    const caixa = folha.getBoundingClientRect()
    const escala = folha.offsetWidth ? caixa.width / folha.offsetWidth : 1
    const faixas = [...folha.querySelectorAll<HTMLElement>('.pg-quebra')]
    const emCss = (y: number) => (y - caixa.top) / escala
    for (let k = 0; k < faixas.length; k++) {
      const cor = corDaPagina(cores, cap.id, k)
      const topo = k === 0 ? 0 : emCss(faixas[k - 1].getBoundingClientRect().bottom)
      const base = emCss(faixas[k].getBoundingClientRect().top)
      if (cor?.fundo && base > topo) {
        const faixa = document.createElement('div')
        faixa.className = 'pg-cor'
        faixa.style.top = topo + 'px'
        faixa.style.height = base - topo + 1 + 'px' // 1 px por baixo do pé, que é opaco: sem ele, o arredondamento deixa um fio claro
        faixa.style.background = cor.fundo
        camada.append(faixa)
      }
    }
  }
  useLayoutEffect(() => refPintar.current(), [coresCap, cores, cap.id, rev, zoom, chaveCtx, med?.paginas])
  // Dois elementos soltos que se atropelam é coisa que a RF08 manda avisar — e avisar é tudo o que se
  // deve fazer: pode ser exatamente o que a pessoa quis. Só com o painel aberto, porque fora dele a
  // folha tem de parecer o livro, e livro não tem contorno tracejado.
  useLayoutEffect(() => {
    const folha = folhaRef.current
    if (!folha || corrido) return // sem folha, nada está fixado em lugar nenhum
    for (const el of folha.querySelectorAll('.sobreposto')) el.classList.remove('sobreposto')
    // A conta corre sempre, mesmo com o painel fechado: é dela que sai o aviso, e sem elemento solto na
    // folha as duas funções voltam na primeira linha, de modo que o capítulo comum não paga nada por isto.
    const soltos = [...folha.querySelectorAll<HTMLElement>('[data-ancora=pagina]')]
    const emConflito = new Set([...sobreposicoes(folha), ...cobrindoTexto(folha)])
    aoConflito?.(cap.id, emConflito.size)
    if (!marcar) return
    for (const i of emConflito) soltos[i]?.classList.add('sobreposto')
  }, [marcar, rev, zoom, chaveCtx, med?.paginas, cap.html, aoConflito])
  const m0 = margemDe(livro, pg, cap, primeira, 0)
  const numTopo = pg.num.onde === 'cabecalho' ? m0.numero : ''
  // o sumário é automático: o texto vem da medição do livro e não se edita à mão
  const sumario = automatica(cap)
  const texto = sumario ? med?.html ?? cap.html : cap.html
  const desenhoIlus = useMemo(() => desenharIlus(pg, cap)?.outerHTML, [chavePagina(pg), cap.ilus, cap.avulsa, cap.sub, cap.titulo, cap.secao, livro.artes])
  return (
    <div ref={folhaRef} className={'folha paginada' + (corrido ? ' corrida' : '') + (comVersos(pg, cap) ? ' em-versos' : '')} data-livre={livre ? '' : undefined} data-sem-ima={semIma ? '' : undefined} data-marcar={marcar ? '' : undefined}
      style={{ ...estiloFolha(pg), ...(corrido ? { ...CORRIDA, ...(cor0?.fundo ? { background: cor0.fundo } : {}), ...(cor0?.texto ? { '--corrida-cor': cor0.texto } : {}) } : { zoom }), minHeight: solta ? undefined : reserva }} onFocusCapture={() => { setSolta(true); aoFoco(cap.id) }}>
      <div className="pg-cores" aria-hidden="true" />
      <div className="pg-topo" style={{ height: geo.sup }}>{numTopo && !corrido && <span className={'pg-num ' + m0.lado} style={{ color: cor0?.texto, padding: `0 ${geo.dir}px 0 ${geo.esq}px` }}>{numTopo}</span>}</div>
      {!cap.avulsa && (
        <div className={'cabeca-cap' + (fmtTit ? ' formatando' : '')} onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFmtTit(false) }} style={{ ...variaveisCor(cor0), height: cabecaDe(pg, cap) + (comSub && !cap.sub?.trim() ? SUB_H : 0), paddingTop: topoDe(pg, cap) }}>
          {!desenhoIlus ? editavel && <button className="mais-sub mais-ilus" onClick={() => aoIlus(cap.id)} title="Pôr uma ilustração acima do título">+ ilustração</button>
            : editavel ? <button className="trocar-ilus" onClick={() => aoIlus(cap.id)} title="Trocar, ajustar ou tirar a ilustração de abertura" aria-label="Trocar, ajustar ou tirar a ilustração de abertura" dangerouslySetInnerHTML={{ __html: desenhoIlus }} />
            : <div dangerouslySetInnerHTML={{ __html: desenhoIlus }} />}
          {comRotulo(pg, cap) && <div className="rotulo-cap" aria-label={`Capítulo ${numeroCap(livro, cap.id)}`}>{rotuloCap(numeroCap(livro, cap.id))}</div>}
          {fmtTit && editavel && (
            <div className="barra-titulo" role="toolbar" aria-label={fmtTit === 'sub' ? 'Cor da linha abaixo do título' : 'Formatação do título do capítulo'} onMouseDown={e => { if ((e.target as HTMLElement).tagName !== 'SELECT') e.preventDefault() }}>
              <CorTexto atual="" aoEscolher={() => {}} />
              {fmtTit === 'titulo' && <>
              <select aria-label="Fonte do título" title="Fonte do título deste capítulo" value={tit.fonte ?? ''} onChange={e => formatarTitulo({ fonte: e.target.value || undefined })}>
                <option value="">Fonte padrão ({fonteTitulo(pg) || 'Cormorant Garamond'})</option>
                {FONTES.map(f => <option key={f} value={f}>{f}</option>)}
              </select>
              <select aria-label="Tamanho do título" title="Tamanho do título deste capítulo, em pontos" value={tit.tam ?? ''} onChange={e => formatarTitulo({ tam: e.target.value ? Number(e.target.value) : undefined })}>
                <option value="">{String(pg.tituloTamanho ?? TITULO_PT).replace('.', ',')}</option>
                {CORPOS.filter(c => c >= 8 && c <= 24).map(c => <option key={c} value={c}>{String(c).replace('.', ',')}</option>)}
              </select>
              <button className={negritoTit ? 'ativo' : ''} aria-pressed={negritoTit} aria-label="Negrito" title="Negrito" onClick={() => formatarTitulo({ b: !negritoTit })}><b>N</b></button>
              <button className={tit.i ? 'ativo' : ''} aria-pressed={!!tit.i} aria-label="Itálico" title="Itálico" onClick={() => formatarTitulo({ i: tit.i ? undefined : true })}><i>I</i></button>
              {(['left', 'center', 'right'] as const).map(a => <button key={a} className={alinhaTit === a ? 'ativo' : ''} aria-pressed={alinhaTit === a} title={a === 'left' ? 'Alinhar à esquerda' : a === 'center' ? 'Centralizar' : 'Alinhar à direita'} onClick={() => formatarTitulo({ alinha: a === 'center' ? undefined : a })}>{a === 'left' ? 'Esq.' : a === 'center' ? 'Centro' : 'Dir.'}</button>)}
              <button title="Usa esta formatação no título de todos os capítulos do livro" onClick={() => editarLivro(livro.id, l => { for (const c of l.capitulos) if (!c.avulsa) { if (cap.tit) c.tit = { ...cap.tit }; else delete c.tit } })}>Aplicar a todos</button>
              {cap.tit && <button title="Volta ao título padrão da página" onClick={() => formatarTitulo(null)}>Limpar</button>}
              </>}
            </div>
          )}
          <CampoTitulo classe="titulo-cap" re={re} atual={atualCab < noTitulo ? atualCab : -1} valor={cap.titulo} cores={cap.coresTit} estilo={estiloTitulo(cap.tit)} aoCor={(de, ate, cor) => aoCor(cap.id, 'coresTit', de, ate, cor)}
            disabled={!editavel} aria-label="Título do capítulo" onFocus={() => setFmtTit('titulo')} onInput={aoEscrever} onChange={e => editarLivro(livro.id, l => { l.capitulos.find(c => c.id === cap.id)!.titulo = e.target.value })} />
          {comSub
            ? <CampoTitulo classe="sub-cap" re={re} atual={atualCab < noTitulo ? -1 : atualCab - noTitulo} valor={cap.sub ?? ''} cores={cap.coresSub} aoCor={(de, ate, cor) => aoCor(cap.id, 'coresSub', de, ate, cor)}
                onFocus={() => setFmtTit('sub')} onInput={aoEscrever} disabled={!editavel} autoFocus={subAberta && !cap.sub} placeholder="Autor do conto ou subtítulo" aria-label="Linha abaixo do título do capítulo"
                onChange={e => editarLivro(livro.id, l => { const c = l.capitulos.find(c => c.id === cap.id)!; if (e.target.value) c.sub = e.target.value; else delete c.sub })}
                onBlur={() => setSubAberta(false)} />
            : editavel && <button className="mais-sub" onClick={() => setSubAberta(true)} title="Escrever uma linha abaixo do título: o autor do conto ou um subtítulo">+ subtítulo</button>}
          <div className={'ornamento' + (emblemaProprio(pg) ? ' proprio' : '')}>
            {editavel
              ? <button className={'trocar-emblema' + (desenhoEmblema(pg) ? '' : ' vazio')} onClick={aoEmblema} title="Trocar ou tirar o emblema dos capítulos" aria-label="Trocar ou tirar o emblema dos capítulos">{desenhoEmblema(pg) ?? '+ emblema'}</button>
              : desenhoEmblema(pg)}
          </div>
        </div>
      )}
      <Editor livroId={livro.id} key={cap.id + ':' + rev + (sumario ? assinar(texto) : '')} cap={sumario ? { ...cap, html: texto } : cap} editavel={editavel && !sumario} nomes={sumario ? null : nomes} pg={pg} ctx={ctx} chaveCtx={chaveCtx} barra={barra}
        painelImg={painelImg} aoPainelImg={aoPainelImg} aoImagem={aoImagem} aoEscrever={aoEscrever} aoVoltarCor={aoVoltarCor}
        aoCriar={e => aoEditor(cap.id, e)}
        aoMudar={html => { if (!sumario && html !== useApp.getState().livros.find(l => l.id === livro.id)?.capitulos.find(x => x.id === cap.id)?.html /* o editor às vezes devolve o mesmo texto: abrir para ler não é editar */) editarLivro(livro.id, l => { const c = l.capitulos.find(x => x.id === cap.id); if (c) c.html = html }) }}
        aoClicarNome={id => aoNome(id)} aoSair={d => aoSair(cap.id, d)}
        aoPousar={sumario ? undefined : pos => aoPousar(cap.id, pos)}
        aoDividir={sumario ? undefined : (a, d, t) => aoDividir(cap.id, a, d, t)} tituloSugerido={(livro.numeracaoCaps ?? 'auto') === 'auto' ? `Capítulo ${numeroCap(livro, cap.id) + 1}` : 'Novo capítulo'} />
    </div>
  )
}

/** a última medição do livro aberto: ao voltar de outra aba, as folhas já nascem do tamanho certo e nada se mexe na tela */
let ultimaMedida: { caps: Capitulo[]; pg: string; medida: Medida } | null = null

export default function Manuscrito({ livro, editavel, foco, setFoco, abrirFicha, capInicial, trechoInicial }: { livro: Livro; editavel: boolean; foco: boolean; setFoco(v: boolean): void; abrirFicha(id: string): void; capInicial?: string; trechoInicial?: string }) {
  const editarLivro = useApp(s => s.editarLivro)
  const links = useApp(s => s.config.links)
  const setConfig = useApp(s => s.setConfig)
  /**
   * Onde o autor estava da última vez (US da posição): o manuscrito já nasce ali, sem passar pela capa. Quem chega
   * com um capítulo apontado — a evidência de um vínculo, por exemplo — pediu outro destino, e o pedido manda mais.
   */
  const [lugarInicial] = useState<Lugar | null>(() => (capInicial && livro.capitulos.some(c => c.id === capInicial) ? null : lugarDe(livro)))
  const [vistaInicial] = useState(() => lerVista(livro.id))
  /** capítulo ativo: o que tem o cursor (enquanto está à vista) ou, sem isso, o que está na tela */
  const [capId, setCapId] = useState<string | undefined>(lugarInicial?.cap ?? livro.capitulos[0]?.id)
  // o editor que tem uma imagem selecionada agora, e o tamanho de origem dela: o painel precisa dos dois,
  // o segundo para saber se a resolução dá para imprimir no tamanho que a pessoa escolheu
  const [imgEditor, setImgEditor] = useState<TEditor | null>(null)
  // o editor é sempre o mesmo objeto, então trocá-lo não redesenha nada: quem avisa que a seleção mudou
  // é este contador, que anda a cada aviso do capítulo ativo
  const [imgVez, setImgVez] = useState(0)
  /** relê o elemento sem remontar o painel: remontar soltaria a faixa que a pessoa está arrastando */
  const [, setImgSinal] = useState(0)
  const [imgNatural, setImgNatural] = useState<{ w: number; h: number } | null>(null)
  const refTroca = useRef<HTMLInputElement>(null)
  const imgSrc = imgEditor?.isActive('image') ? String(imgEditor.getAttributes('image').src ?? '') : ''
  useEffect(() => {
    if (!imgSrc) return setImgNatural(null)
    const i = new Image()
    let vivo = true
    i.onload = () => { if (vivo) setImgNatural({ w: i.naturalWidth, h: i.naturalHeight }) }
    i.src = imgSrc
    return () => { vivo = false }
  }, [imgSrc])
  const [painel, setPainel] = useState<'fichas' | 'revisao' | 'elementos' | 'cor' | null>(() => {
    const p = vistaInicial.painel
    return p === null || p === 'fichas' || p === 'revisao' || p === 'elementos' || p === 'cor' ? p : window.innerWidth > 1000 ? 'fichas' : null
  })
  /** capítulo → quantos elementos dele estão em conflito. Precisa ser estável: a folha o tem como dependência. */
  const [conflitos, setConflitos] = useState<Record<string, number>>({})
  const anotarConflito = useCallback((capitulo: string, quantos: number) => setConflitos(c => {
    if ((c[capitulo] ?? 0) === quantos) return c
    if (!quantos) { const { [capitulo]: _fora, ...resto } = c; return resto }
    return { ...c, [capitulo]: quantos }
  }), [])
  // Enquanto o painel de cores está aberto, a folha desenha este mapa no lugar do guardado: é assim
  // que a pré-visualização acontece no próprio livro, e não numa miniatura (RF08).
  const [previaCores, setPreviaCores] = useState<Record<string, CorPagina> | null>(null)
  const coresEmVigor = previaCores ?? livro.cores ?? VAZIO
  // a página em que o cursor está, contada dentro do capítulo: é o que a cor de página usa como chave,
  // e é medida contra as faixas de quebra, que são quem sabe onde cada página termina
  const [paginaCursor, setPaginaCursor] = useState(0)
  // Todo elemento diagramável do capítulo, na ordem do documento. É a lista do painel — e é também o
  // caminho de volta para o que não se pode mais clicar: o que está atrás do texto, o que ficou debaixo
  // de outro, o que foi parar fora da página visível.
  const elementosCap = useMemo<Elemento[]>(
    () => (painel === 'elementos' ? elementosDo(imgEditor?.state.doc) : []),
    [imgEditor, imgVez, painel],
  )
  /** os elementos marcados na lista, pela posição que têm agora: é com eles que se agrupa */
  const [marcados, setMarcados] = useState<number[]>([])
  useEffect(() => { setMarcados([]) }, [painel, capId])
  const diagramacao = livro.diagramacao ?? {}
  /** liga ou desliga uma chave do modo de diagramação, guardando-a no livro */
  const mudarDiagramacao = (m: { livre?: boolean; semIma?: boolean }) => editarLivro(livro.id, l => {
    const d = { ...l.diagramacao, ...m }
    for (const k of ['livre', 'semIma'] as const) if (!d[k]) delete d[k]
    if (Object.keys(d).length) l.diagramacao = d; else delete l.diagramacao
  })
  /** o tipo do elemento selecionado agora, ou nada quando a seleção está no texto */
  const selecionado: 'image' | 'caixaTexto' | null = imgEditor?.isActive('image') ? 'image' : imgEditor?.isActive('caixaTexto') ? 'caixaTexto' : null
  /**
   * Escreve o mesmo atributo em vários elementos numa transação só — agrupar não pode custar um passo de
   * desfazer por peça. Com `manter`, a seleção volta a apontar para aquele elemento: trocar os atributos
   * de um nó o substitui, e a seleção do nó antigo se perde no caminho. Sem isto, o segundo clique em
   * “Enviar para trás” não achava mais o elemento que o primeiro acabara de mexer.
   */
  const emVarios = (posicoes: number[], attrs: Record<string, unknown>, manter?: number) => {
    if (!imgEditor || !posicoes.length) return
    const tr = imgEditor.view.state.tr
    for (const pos of posicoes) { const n = tr.doc.nodeAt(pos); if (n) tr.setNodeMarkup(pos, undefined, { ...n.attrs, ...attrs }) }
    if (manter != null && tr.doc.nodeAt(manter)) tr.setSelection(NodeSelection.create(tr.doc, manter))
    imgEditor.view.dispatch(tr)
    if (manter != null) imgEditor.view.focus()
    setImgVez(v => v + 1)
  }
  /** Onde está, no documento, o elemento selecionado (ou a caixa em que se escreve). */
  const alvoCamada = () => (imgEditor ? caixaAtual(imgEditor.state)?.pos ?? imgEditor.state.selection.from : -1)
  const refModelo = useRef<HTMLInputElement>(null)
  const modeloVez = useRef<(typeof MODELOS)[number] | null>(null)
  /**
   * Põe um modelo no manuscrito. As peças entram no fluxo, e só depois as que o modelo manda soltar são
   * fixadas: y é pixel desde o alto da folha, e a folha só sabe onde a figura caiu depois de desenhá-la.
   * Escrever um y no modelo seria adivinhar — e adivinharia errado em todo livro de outro formato.
   */
  const aplicarModelo = async (m: (typeof MODELOS)[number], src: string) => {
    if (!imgEditor) return
    const g = novoGrupo()
    // depois do bloco onde está o cursor, e não no ponto exato dele: um modelo nunca deve partir ao meio
    // o parágrafo que a pessoa estava escrevendo (RN03)
    const { $from } = imgEditor.state.selection
    const onde = $from.depth === 0 ? $from.pos : $from.after(1)
    imgEditor.chain().focus().insertContentAt(onde, m.conteudo(src, g)).run()
    setImgVez(v => v + 1)
    const arranjo = m.sobreposto
    if (!arranjo) return
    // duas voltas de quadro: a primeira desenha as peças, a segunda já tem a figura com altura medida
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const meus = elementosDo(imgEditor.state.doc).filter(e => e.attrs.grupo === g)
      const fig = meus.find(e => e.tipo === 'image'), cx = meus.find(e => e.tipo === 'caixaTexto')
      if (!fig || !cx) return
      const dom = imgEditor.view.nodeDOM(fig.pos) as HTMLElement | null
      const folha = dom?.closest<HTMLElement>('.folha')
      if (!dom || !folha) return
      const escala = folha.offsetWidth ? folha.getBoundingClientRect().width / folha.offsetWidth : 1
      const r = dom.getBoundingClientRect(), f = folha.getBoundingClientRect()
      const topo = (r.top - f.top) / escala, alta = r.height / escala
      const tr = imgEditor.view.state.tr
      const nf = tr.doc.nodeAt(fig.pos), nc = tr.doc.nodeAt(cx.pos)
      if (nf) tr.setNodeMarkup(fig.pos, undefined, { ...nf.attrs, ancora: 'pagina', x: 0, y: Math.round(topo) })
      if (nc) tr.setNodeMarkup(cx.pos, undefined, { ...nc.attrs, ancora: 'pagina', x: arranjo.x, y: Math.round(topo + alta * arranjo.fracao) })
      imgEditor.view.dispatch(tr)
      setImgVez(v => v + 1)
    }))
  }
  const [aberta, setAberta] = useState<string | null>(null)
  const [fichaAberta, setFichaAberta] = useState<string | null>(null)
  // a folha tem tamanho real: em tela estreita começa menor, para caber
  const [zoomFolha, setZoom] = useState(() => { if (vistaInicial.zoom) return vistaInicial.zoom; const w = window.innerWidth; return w < 480 ? 0.6 : w < 760 ? 0.75 : w < 1100 ? 1 : 1.25 })
  // Em tela estreita o livro abre como texto corrido: a folha inteira, encolhida para caber, dava letra de 7px.
  // As cores e os elementos são da página, e com um desses painéis aberto a folha volta sozinha.
  const estreita = useTela('(max-width: 1000px)'), celular = useTela(CELULAR)
  const [texto, setTexto] = useState(vistaInicial.texto ?? window.innerWidth <= 720)
  const corrido = texto && estreita && painel !== 'cor' && painel !== 'elementos'
  const zoom = corrido ? 1 : zoomFolha
  /** no celular: a lista de capítulos vira gaveta, e o que não é escrever fica atrás do ⋯ */
  const [gaveta, setGaveta] = useState(false)
  const [maisStatus, setMaisStatus] = useState(false)
  const [config, setConfigAberta] = useState(false)
  const [historico, setHistorico] = useState(false)
  const [emblema, setEmblema] = useState(false)
  const [ilus, setIlus] = useState<string | null>(null)
  /** a janela da página de mapa: o id da que se edita, ou 'nova' */
  const [mapaAberto, setMapaAberto] = useState<string | null>(null)
  const externo = useApp(s => s.externo), trocas = useApp(s => s.trocas)
  const [rev, setRev] = useState(0) // muda quando o texto é trocado por fora do editor (restauração), para ele reabrir
  const [barra, setBarra] = useState<HTMLElement | null>(null)
  const [medida, setMedida] = useState<Medida | null>(() => (ultimaMedida?.caps === livro.capitulos && ultimaMedida.pg === chavePagina(paginaDe(livro)) ? ultimaMedida.medida : null))
  const [diagramar, setDiagramar] = useState(false)
  /** página que está à vista: capítulo (índice) e página dentro dele (0 = a primeira) */
  const [naTela, setNaTela] = useState({ i: 0, k: 0 })
  const [campoPagina, setCampoPagina] = useState<string | null>(null)
  /** capítulos com o editor montado: os que estão perto da tela. Os demais ficam como folhas em branco do tamanho certo, para o livro inteiro rolar sem pesar. */
  const [montados, setMontados] = useState<Set<string>>(() => new Set(lugarInicial ? [lugarInicial.cap] : livro.capitulos.slice(0, 2).map(c => c.id)))
  const editores = useRef(new Map<string, TEditor>())
  const [nEd, redesenhar] = useState(0)
  const cap = livro.capitulos.find(c => c.id === capId) ?? livro.capitulos[0]
  const nomes = useMemo(() => (links ? indiceNomes(livro.fichas) : null), [livro.fichas, links])
  const total = palavrasLivro(livro)
  const pg = paginaDe(livro), geo = geoDe(pg), chavePg = chavePagina(pg)

  // páginas do livro inteiro: recalculadas sempre que o texto ou o layout mudam
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => { medirLivro(livro, () => vivo).then(r => { if (vivo && r) { ultimaMedida = { caps: livro.capitulos, pg: chavePg, medida: r }; setMedida(r) } }).catch(() => {}) }, 500)
    return () => { vivo = false; clearTimeout(t) }
  }, [livro.capitulos, chavePg, pg.capNova, pg.num.ocultas, pg.num.inicio, pg.num.contar, pg.num.romanos, pg.num.ativa, pg.num.semNumero])

  // o sumário automático fica guardado no livro como foi medido, para as exportações que leem o texto direto
  useEffect(() => {
    if (!medida || !editavel || medida.caps.length !== livro.capitulos.length) return
    if (livro.capitulos.some((c, i) => automatica(c) && medida.caps[i].html && medida.caps[i].html !== c.html))
      editarLivro(livro.id, l => l.capitulos.forEach((c, i) => { if (automatica(c) && medida.caps[i]?.html) c.html = medida.caps[i].html! }))
  }, [medida])

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') setFoco(false) }
    window.addEventListener('keydown', fechar)
    return () => window.removeEventListener('keydown', fechar)
  }, [setFoco])

  const mesa = useRef<HTMLDivElement>(null)
  const topo = useRef<HTMLDivElement>(null)
  const alturas = useRef(new Map<string, number>()) // altura real de cada capítulo já desenhado, para a folha em branco que o substitui
  const focado = useRef<string | null>(null)
  const destino = useRef<{ id: string; k: number; ate: number; lugar?: Lugar } | null>(lugarInicial && { id: lugarInicial.cap, k: 0, ate: Date.now() + 6000, lugar: lugarInicial })
  const posta = useRef(0) // onde o último salto deixou a rolagem
  const refs = useRef({ livro, medida, zoom, geo, corrido })
  refs.current = { livro, medida, zoom, geo, corrido }

  // ----- o livro em sequência: o que está à vista, que capítulos montar, ir para uma página -----
  /** Quem rola: a mesa, ou a tela toda em janelas estreitas. */
  const rolador = () => { const m = mesa.current; return m && m.scrollHeight <= m.clientHeight + 1 ? m.parentElement : m }
  const bloco = (id: string) => mesa.current?.querySelector<HTMLElement>(`[data-cap="${id}"]`) ?? null
  const cabecasDe = (b: HTMLElement) => [...b.querySelectorAll<HTMLElement>('.pg-quebra:not(.final) .pg-cabeca')]
  const janela = () => {
    const s = rolador()
    if (!s) return null
    const r = s.getBoundingClientRect()
    const fixa = topo.current && getComputedStyle(topo.current).position === 'sticky' ? topo.current.offsetHeight : 0
    const alto = Math.max(r.top, 0) + fixa, baixo = Math.min(r.bottom, window.innerHeight)
    return { s, alto, baixo, meio: alto + (baixo - alto) * 0.35 }
  }
  const olhar = () => {
    const j = janela(), m = mesa.current
    if (!j || !m) return
    const { livro, medida, zoom, geo, corrido } = refs.current
    const folga = window.innerHeight * 1.5
    const perto = new Set<string>()
    let visto = 0, vistoEl: HTMLElement | null = null, focoVisivel = false
    m.querySelectorAll<HTMLElement>('[data-cap]').forEach((b, i) => {
      const r = b.getBoundingClientRect(), id = b.dataset.cap!
      if (r.bottom > j.alto - folga && r.top < j.baixo + folga) perto.add(id)
      if (r.top <= j.meio) { visto = i; vistoEl = b }
      if (id === focado.current && r.bottom > j.alto + 40 && r.top < j.baixo - 40) focoVisivel = true
    })
    if (!focoVisivel) focado.current = null
    if (destino.current) { if (Date.now() > destino.current.ate) destino.current = null; else perto.add(destino.current.id) }
    setMontados(a => (a.size === perto.size && [...perto].every(x => a.has(x)) ? a : perto))
    const ativo = focado.current ?? livro.capitulos[visto]?.id
    if (ativo) setCapId(a => (a === ativo ? a : ativo))
    // página à vista dentro do capítulo: pelas quebras desenhadas, ou pela altura quando ele ainda é uma folha em branco
    let k = 0
    const el = vistoEl as HTMLElement | null
    if (el) {
      const cs = cabecasDe(el)
      const folha = el.querySelector<HTMLElement>('.folha')
      if (corrido) {
        // sem folha não há quebra desenhada: a página sai de quanto do capítulo já passou
        const r = el.getBoundingClientRect(), n = medida?.caps[visto]?.paginas ?? 1
        k = Math.max(0, Math.min(n - 1, Math.floor((j.meio - r.top) / Math.max(1, r.height) * n)))
      } else if (cs.length || el.querySelector('.ProseMirror')) k = cs.filter(c => c.getBoundingClientRect().top <= j.meio).length
      else if (folha) k = Math.max(0, Math.min((medida?.caps[visto]?.paginas ?? 1) - 1, Math.floor((j.meio - folha.getBoundingClientRect().top) / zoom / (geo.H + VAO))))
    }
    setNaTela(a => (a.i === visto && a.k === k ? a : { i: visto, k }))
  }
  const refOlhar = useRef(olhar)
  refOlhar.current = olhar
  const pedido = useRef(0)
  const aoRolar = () => {
    // a rolagem saiu de onde o salto a deixou: foi o autor; não puxa a tela de volta
    const s = rolador()
    // (na volta ao lugar, só o gesto do autor solta: as folhas ainda estão tomando o tamanho delas e a rolagem se mexe sozinha)
    if (destino.current && !destino.current.lugar && s && Math.abs(s.scrollTop - posta.current) > 3) destino.current = null
    fotografarLogo()
    cancelAnimationFrame(pedido.current); pedido.current = requestAnimationFrame(() => refOlhar.current())
  }
  useEffect(() => {
    window.addEventListener('resize', aoRolar)
    return () => { window.removeEventListener('resize', aoRolar); cancelAnimationFrame(pedido.current) }
  }, [])
  // a lista de capítulos, o zoom ou a página mudaram: confere de novo o que está à vista
  useLayoutEffect(() => { alturas.current.clear() }, [zoom, corrido, chavePg, pg.capNova])
  useEffect(() => { aoRolar() }, [livro.capitulos.length, zoom, corrido, chavePg, foco, medida])

  /** Leva a página k (0 = a primeira) do capítulo para o alto da tela. */
  const rolarPara = (id: string, k: number) => {
    const j = janela(), b = bloco(id)
    if (!j || !b) return
    const folha = b.querySelector<HTMLElement>('.folha') ?? b
    let y = (k <= 0 && b.querySelector('.rotulo-avulsa') ? b : folha).getBoundingClientRect().top
    if (k > 0 && corrido) y += folha.getBoundingClientRect().height * k / (medida?.caps[livro.capitulos.findIndex(c => c.id === id)]?.paginas ?? k + 1)
    else if (k > 0) { const c = cabecasDe(b)[k - 1]; y = c ? c.getBoundingClientRect().top : y + k * (geo.H + VAO) * zoom }
    j.s.scrollTop += y - j.alto - 10
    posta.current = j.s.scrollTop
  }
  /** Devolve a passagem ao ponto da tela em que ela estava. Só vale com o capítulo desenhado; antes disso, vai pela estimativa. */
  const rolarParaLugar = (l: Lugar) => {
    const j = janela(), e = editores.current.get(l.cap)
    if (!j) return
    if (!e || e.isDestroyed || !e.view.dom.isConnected) return rolarPara(l.cap, 0)
    let y: number, folga: number
    if (!l.m && l.pos <= 1) { y = (bloco(l.cap) ?? e.view.dom).getBoundingClientRect().top; folga = (l.folga ?? 10) * zoom }
    else {
      const pos = l.m ? acharMarca(e.state.doc, l.m) : Math.min(Math.max(1, l.pos), Math.max(1, e.state.doc.content.size - 1))
      try { y = e.view.coordsAtPos(pos).top } catch { return }
      folga = l.folga != null ? l.folga * zoom : j.meio - j.alto // a anotação antiga só sabia do cursor: ele volta à altura dos olhos
    }
    // o que se via na tela maior pode não caber na menor: a passagem nunca nasce fora da vista
    folga = Math.min(folga, (j.baixo - j.alto) * 0.6)
    j.s.scrollTop += y - j.alto - folga
    posta.current = j.s.scrollTop
  }
  const acertar = () => {
    const d = destino.current
    if (!d || Date.now() > d.ate) return
    if (d.lugar) rolarParaLugar(d.lugar); else rolarPara(d.id, d.k)
  }

  // ----- a memória do lugar: fotografa o que está à vista enquanto o autor lê e escreve, e na saída -----
  const cursorDe = useRef<Lugar['cursor']>(lugarInicial?.cursor)
  /** O lugar de agora, ou nada enquanto a volta ao lugar anterior ainda está em curso: fotografar no meio do caminho gravaria a capa. */
  const fotografar = (): Lugar | null => {
    if (destino.current?.lugar && Date.now() <= destino.current.ate) return null
    const j = janela(), m = mesa.current
    if (!j || !m) return null
    const { livro, zoom } = refs.current
    const linha = j.alto + 12
    for (const b of m.querySelectorAll<HTMLElement>('[data-cap]')) {
      const r = b.getBoundingClientRect()
      if (r.bottom <= linha) continue
      const id = b.dataset.cap!, e = editores.current.get(id)
      if (!e || e.isDestroyed) return null
      const base = { cap: id, n: livro.capitulos.findIndex(c => c.id === id), em: Date.now(), ...(cursorDe.current ? { cursor: cursorDe.current } : {}) }
      const abertura: Lugar = { ...base, pos: 1, folga: Math.round((r.top - j.alto) / zoom) }
      if (r.top > linha || e.view.dom.getBoundingClientRect().top > linha) return abertura
      let pos = -1
      e.state.doc.forEach((n, off) => {
        if (pos >= 0 || !n.textContent) return
        const el = e.view.nodeDOM(off) as HTMLElement | null, q = el?.getBoundingClientRect?.()
        if (!q || q.bottom <= linha + 4) return
        const dentro = e.view.posAtCoords({ left: q.left + 6, top: Math.max(q.top + 4, linha + 6) })?.pos
        pos = dentro != null && dentro > off && dentro < off + n.nodeSize ? dentro : off + 1
      })
      if (pos < 0) return abertura
      const marca = marcar(e.state.doc, pos)
      if (!marca) return abertura
      try { return { ...base, pos, m: marca, folga: Math.round((e.view.coordsAtPos(pos).top - j.alto) / zoom) } } catch { return abertura }
    }
    return null
  }
  const relogioFoto = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const noLivro = useRef(lugarInicial?.em ?? 0)
  /** Guarda o lugar: sempre no navegador, e no livro — que viaja para os outros aparelhos — só de vez em quando, quando a leitura descansa ou na saída. */
  const relogioLivro = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const guardarLugar = (saindo = false) => {
    const f = fotografar()
    if (!f) return
    guardarLugarAqui(livro.id, f)
    // sem este relógio, quem para de rolar logo depois de uma gravação deixaria os outros aparelhos no lugar anterior
    clearTimeout(relogioLivro.current)
    if (!saindo) relogioLivro.current = setTimeout(() => refGuardar.current(true), 8000)
    if (saindo || Date.now() - noLivro.current > 30_000) { noLivro.current = Date.now(); useApp.getState().anotarLugar(livro.id, f) }
  }
  const refGuardar = useRef(guardarLugar)
  refGuardar.current = guardarLugar
  const fotografarLogo = () => { clearTimeout(relogioFoto.current); relogioFoto.current = setTimeout(() => refGuardar.current(), 500) }
  // antes de a tela sair (outra aba, outra janela, recarga): o último lugar vai para os dois lados
  useLayoutEffect(() => {
    const sair = () => refGuardar.current(true)
    const some = () => { if (document.visibilityState === 'hidden') sair() }
    window.addEventListener('pagehide', sair)
    document.addEventListener('visibilitychange', some)
    return () => { window.removeEventListener('pagehide', sair); document.removeEventListener('visibilitychange', some); clearTimeout(relogioFoto.current); clearTimeout(relogioLivro.current); sair() }
  }, [])
  useEffect(() => { guardarVista(livro.id, { zoom: zoomFolha, texto, painel, foco }) }, [zoomFolha, texto, painel, foco])
  useEffect(() => { if (vistaInicial.foco) setFoco(true) }, [])
  // a volta: antes de cada pintura, enquanto as folhas tomam o tamanho delas, a passagem é mantida no lugar
  useLayoutEffect(() => { if (destino.current?.lugar) { acertar(); aoRolar() } }, [medida, montados, nEd, zoom, corrido, foco, painel])

  /** Vai a um ponto do livro. O capítulo de destino pode ainda não estar desenhado: rola pela estimativa e acerta quando ele paginar. */
  const ir = (id: string, k = 0) => {
    focado.current = null
    destino.current = { id, k, ate: Date.now() + 4000 }
    rolarPara(id, k)
    olhar()
  }
  /** O autor assumiu a rolagem: desiste de acertar a posição de um salto que ainda estava em curso. */
  const soltar = () => { destino.current = null }
  const irPara = (p: number) => {
    if (!medida) return
    const alvo = Math.min(Math.max(1, Math.round(p)), medida.total)
    let i = 0
    medida.caps.forEach((c, k) => { if (c.pagina <= alvo) i = k })
    if (livro.capitulos[i]) ir(livro.capitulos[i].id, alvo - medida.caps[i].pagina)
  }
  /** Um capítulo acabou de ser criado ou restaurado: espera ele entrar na tela e vai até ele. */
  const irDepois = (id: string) => { setCapId(id); setTimeout(() => ir(id), 30) }
  // chegou de outra aba apontando um capítulo (a evidência de um vínculo do Painel, por exemplo)
  useEffect(() => { if (capInicial && livro.capitulos.some(c => c.id === capInicial)) irDepois(capInicial) }, [capInicial])

  /** O cursor pousou: o ponto dele entra na próxima fotografia do lugar. */
  function anotarOnde(cap: string, pos: number) {
    const e = editores.current.get(cap)
    if (!e || e.isDestroyed) return
    if (e.isFocused) cursorSolto.current = true // o autor pôs o cursor em outro ponto antes de o antigo voltar: vale o dele
    if (!cursorSolto.current) return
    const m = marcar(e.state.doc, pos)
    if (m) cursorDe.current = { cap, m }
    fotografarLogo()
  }
  /**
   * O cursor volta ao ponto em que estava, sem puxar a tela: quem manda na rolagem é a passagem que se lia. Ele só
   * volta aceso se estiver à vista, e nunca no celular, onde acender o cursor abriria o teclado sozinho.
   */
  const cursorSolto = useRef(!lugarInicial?.cursor && !(lugarInicial && !lugarInicial.m && lugarInicial.pos > 1))
  useEffect(() => {
    if (cursorSolto.current || !lugarInicial) return
    const c = lugarInicial.cursor, id = c?.cap ?? lugarInicial.cap
    const e = editores.current.get(id)
    if (!e || e.isDestroyed) return
    cursorSolto.current = true
    const pos = c ? acharMarca(e.state.doc, c.m) : Math.min(Math.max(1, lugarInicial.pos), Math.max(1, e.state.doc.content.size - 1))
    setTimeout(() => {
      if (e.isDestroyed || e.isFocused || !e.state.selection.empty) return
      e.commands.setTextSelection(pos)
      const j = janela()
      if (!j || !editavel || matchMedia('(pointer: coarse)').matches) return
      if (document.activeElement && document.activeElement !== document.body) return
      let y: number
      try { y = e.view.coordsAtPos(pos).top } catch { return }
      if (y > j.alto && y < j.baixo) e.commands.focus(undefined, { scrollIntoView: false })
    }, 150)
  }, [nEd])

  const aoPaginar = (id: string) => {
    const f = bloco(id)?.querySelector<HTMLElement>('.folha.paginada')
    // até onde o texto vai, e não a altura da folha: ela inclui o lugar reservado, e a reserva de um layout antigo nunca encolheria
    const t = f?.querySelector<HTMLElement>(':scope > .texto')
    if (f && t) alturas.current.set(id, (t.getBoundingClientRect().bottom - f.getBoundingClientRect().top) / zoom)
    const d = destino.current
    if (d && (d.lugar || d.id === id)) acertar()
    olhar()
  }
  // Qual página do capítulo o cursor ocupa. A paginação é desenhada, não armazenada: a resposta está
  // nas faixas de quebra, que são quem sabe onde cada página termina. Conta-se quantas ficaram acima
  // do cursor. Só roda com o painel de cores aberto — fora dele ninguém precisa da resposta.
  useEffect(() => {
    if (painel !== 'cor' || !cap) return
    const medir = () => {
      const e = editores.current.get(cap.id)
      if (!e || e.isDestroyed) return
      let topo: number
      try { topo = e.view.coordsAtPos(e.state.selection.from).top } catch { return }
      const faixas = [...(e.view.dom.closest('.folha')?.querySelectorAll<HTMLElement>('.pg-quebra') ?? [])]
      let k = 0
      for (const f of faixas) { const r = f.getBoundingClientRect(); if (r.bottom <= topo + 1) k++; else break }
      setPaginaCursor(k)
    }
    medir()
    const t = setInterval(medir, 400)
    return () => clearInterval(t)
  }, [painel, cap?.id, rev])

  const histCores = useHistoricoCores(livro.id, () => setRev(r => r + 1))
  /** A cor de um trecho do título é do capítulo, e não do texto dele: o título continua igual no sumário. */
  const corNoTitulo = (id: string, campo: 'coresTit' | 'coresSub', de: number, ate: number, cor: string | null) => histCores.fazer(l => {
    const c = l.capitulos.find(x => x.id === id)
    if (!c) return
    const fs = pintarFaixa(c[campo], de, ate, cor)
    if (fs.length) c[campo] = fs; else delete c[campo]
  }, [id, campo, de, ate].join())
  const aoEditor = (id: string, e: TEditor | null) => {
    if (e) editores.current.set(id, e); else editores.current.delete(id)
    redesenhar(n => n + 1)
  }
  const aoSair = (id: string, d: 1 | -1) => {
    const viz = livro.capitulos[livro.capitulos.findIndex(c => c.id === id) + d]
    const e = viz && editores.current.get(viz.id)
    if (!e || e.isDestroyed) return false
    e.commands.focus(d > 0 ? 'start' : 'end')
    return true
  }
  // livros de antes: o Tab no começo do parágrafo vira o recuo normal, uma vez, ao abrir
  useEffect(() => {
    if (!editavel) return
    const novos = new Map<string, string>()
    for (const c of livro.capitulos) { if (automatica(c) || !c.html.includes('	')) continue; const h = tabsEmRecuo(c.html, pg.recuo); if (h !== c.html) novos.set(c.id, h) }
    if (!novos.size) return
    editarLivro(livro.id, l => l.capitulos.forEach(c => { const h = novos.get(c.id); if (h != null) c.html = h }))
    setRev(r => r + 1)
  }, [livro.id, editavel])

  // veio do Painel com o trecho que sustenta um vínculo: abre o Localizar já nele (a procura não atravessa parágrafos: vale a primeira linha, até 90 letras)
  useEffect(() => {
    const t = (trechoInicial ?? '').split('\n')[0].trim().slice(0, 90)
    if (!capInicial || t.length < 4) return
    const id = setTimeout(() => setBusca(b => ({ termo: t, por: b?.por ?? '', caixa: false, inteira: false, trocar: false })), 400)
    return () => clearTimeout(id)
  }, [capInicial, trechoInicial])

  // ----- localizar e substituir, no livro inteiro -----
  const [busca, setBusca] = useState<{ termo: string; por: string; caixa: boolean; inteira: boolean; trocar: boolean; /** diferenciar acentos; sem escolha do autor, só ao substituir */ acento?: boolean } | null>(null)
  const [listaB, setListaB] = useState(() => window.innerWidth >= 1500) // a lista de trechos; em tela estreita ela tomaria o lugar da folha
  const [termoB, setTermoB] = useState('') // o termo, com um respiro depois da digitação
  const [atual, setAtual] = useState<{ id: string; i: number } | null>(null)
  const [verB, setVerB] = useState(0)
  const campoBusca = useRef<HTMLInputElement>(null)
  useEffect(() => { const t = setTimeout(() => setTermoB(busca?.termo ?? ''), 200); return () => clearTimeout(t) }, [busca?.termo])
  // Ao procurar, "sotao" acha "sótão". Ao substituir, isso trocaria "está" por quem pediu "esta": ali o acento conta,
  // a não ser que o autor diga o contrário.
  const acentoB = busca?.acento ?? !!busca?.trocar
  const re = useMemo(() => regexDe(busca && termoB ? { termo: termoB, caixa: busca.caixa, inteira: busca.inteira, acento: acentoB } : null), [termoB, busca?.caixa, busca?.inteira, acentoB, !busca])
  const docBusca = (c: Capitulo) => { const e = editores.current.get(c.id); return e && !e.isDestroyed ? e.state.doc : docDe(c.id, c.html) }
  /**
   * As ocorrências de cada capítulo (o sumário é automático e fica de fora): primeiro as do título e da linha abaixo
   * dele, depois as do texto. O número de uma ocorrência conta as três, nessa ordem, que é a da página.
   */
  const contagem = useMemo(() => (re ? livro.capitulos.filter(c => !automatica(c)).map(c => {
    // o nome da página avulsa só aparece na lista ao lado: não é texto do livro
    const cab = c.avulsa ? [] : (['titulo', 'sub'] as const).flatMap(campo => acharEm(c[campo] ?? '', re).map(a => ({ ...a, campo, trecho: trechoDe(c[campo] ?? '', a.de, a.ate) })))
    const textos = trechosDe(docBusca(c), re)
    return { id: c.id, titulo: c.titulo, cab, textos, n: cab.length + textos.length }
  }).filter(x => x.n) : []), [re, livro.capitulos, nEd, verB])
  const cabDe = (id: string) => contagem.find(x => x.id === id)?.cab ?? []
  const totalB = contagem.reduce((s, x) => s + x.n, 0)
  const ordemB = atual ? (() => { let s = 0; for (const x of contagem) { if (x.id === atual.id) return atual.i < x.n ? s + atual.i + 1 : 0; s += x.n } return 0 })() : 0
  // o realce acompanha a procura em todos os capítulos desenhados
  useEffect(() => {
    editores.current.forEach((e, id) => { if (!e.isDestroyed) e.view.dispatch(e.state.tr.setMeta(chaveBusca, { re, atual: atual?.id === id ? atual.i - cabDe(id).length : -1 })) })
  }, [re, atual, nEd])
  const refRe = useRef(re)
  refRe.current = re
  const refCab = useRef(cabDe)
  refCab.current = cabDe
  const campoDe = (id: string, campo: 'titulo' | 'sub') => bloco(id)?.querySelector<HTMLInputElement>(campo === 'titulo' ? 'input.titulo-cap' : 'input.sub-cap') ?? null
  const pedidoB = useRef(0)
  /** Traz a ocorrência para a tela; o capítulo pode ainda não estar desenhado. */
  const mostrar = (id: string, i: number, vez = 0, pedidoN = ++pedidoB.current) => {
    if (pedidoN !== pedidoB.current) return
    const e = editores.current.get(id), r = refRe.current
    if (!r) return
    if (!e || e.isDestroyed) { if (vez === 0) ir(id); if (vez < 40) setTimeout(() => mostrar(id, i, vez + 1, pedidoN), 100); return }
    const cab = refCab.current(id), j = janela()
    const a = i < cab.length ? null : achar(e.state.doc, r)[i - cab.length]
    const c = i < cab.length ? campoDe(id, cab[i].campo)?.getBoundingClientRect() : a && e.view.coordsAtPos(a.from)
    if (!c || !j) return
    destino.current = null
    if (c.top < j.alto + 30 || c.bottom > j.baixo - 30) { j.s.scrollTop += c.top - j.meio; posta.current = j.s.scrollTop }
    // o capítulo recém-desenhado ainda pagina: confere de novo o lugar
    if (vez < 100) setTimeout(() => mostrar(id, i, vez < 100 ? 100 : 101, pedidoN), 350); else if (vez === 100) setTimeout(() => mostrar(id, i, 101, pedidoN), 800)
  }
  const irAchado = (id: string, i: number) => { setAtual({ id, i }); mostrar(id, i) }
  const passo = (d: 1 | -1) => {
    if (!totalB) return
    const lista = contagem.flatMap(x => Array.from({ length: x.n }, (_, i) => ({ id: x.id, i })))
    let k = ordemB ? ordemB - 1 + d : -1
    if (!ordemB) { // sem ocorrência atual: começa pelo capítulo que está à vista
      const de = livro.capitulos.findIndex(c => c.id === capId)
      k = lista.findIndex(x => livro.capitulos.findIndex(c => c.id === x.id) >= de)
      if (k < 0) k = 0
      if (d < 0) k = k - 1
    }
    const p = lista[(k + lista.length) % lista.length]
    irAchado(p.id, p.i)
  }
  // a procura mudou: a primeira ocorrência a partir do que está na tela
  useEffect(() => { pedidoB.current++; setAtual(null); if (re && totalB) passo(1) }, [re])
  const abrirBusca = (trocar: boolean) => {
    const sel = (() => { for (const e of editores.current.values()) if (!e.isDestroyed && e.isFocused && !e.state.selection.empty) { const t = e.state.doc.textBetween(e.state.selection.from, e.state.selection.to, ' '); if (t.length <= 80) return t } return '' })()
    setBusca(b => ({ termo: sel || b?.termo || '', por: b?.por ?? '', caixa: b?.caixa ?? false, inteira: b?.inteira ?? false, acento: b?.acento, trocar: editavel && (trocar || !!b?.trocar) }))
    setTimeout(() => { campoBusca.current?.focus(); campoBusca.current?.select() }, 30)
  }
  const fecharBusca = () => {
    const cab = atual ? cabDe(atual.id) : [], h = atual && cab[atual.i]
    const e = atual && editores.current.get(atual.id), a = e && re && !h && !e.isDestroyed ? achar(e.state.doc, re)[atual!.i - cab.length] : null
    const campo = h && campoDe(atual!.id, h.campo)
    pedidoB.current++; setBusca(null); setAtual(null)
    if (e && a) e.chain().setTextSelection(a).focus(undefined, { scrollIntoView: false }).run()
    if (h && campo && !campo.disabled) { campo.focus({ preventScroll: true }); campo.setSelectionRange(h.de, h.ate) }
  }
  const refBusca = useRef({ abrirBusca, aberta: !!busca, capId: cap?.id })
  refBusca.current = { abrirBusca, aberta: !!busca, capId: cap?.id }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return
      const k = e.key.toLowerCase()
      if (k === 'f' || k === 'h') { e.preventDefault(); refBusca.current.abrirBusca(k === 'h') }
      // Ctrl+A fora de um campo: seleciona o texto do capítulo aberto, e não a tela inteira do app
      if (k === 'a') {
        const alvo = e.target as HTMLElement | null
        if (alvo?.closest?.('input, textarea, select, .ProseMirror, [contenteditable="true"]')) return
        const ed = refBusca.current.capId ? editores.current.get(refBusca.current.capId) : undefined
        e.preventDefault()
        if (ed && !ed.isDestroyed) ed.chain().focus(undefined, { scrollIntoView: false }).selectAll().run()
      }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  const porNaLinha = (c: Capitulo, campo: 'titulo' | 'sub', v: string) => { if (campo === 'titulo') c.titulo = v; else if (v) c.sub = v; else delete c.sub }
  /** Troca a ocorrência atual e passa à seguinte. */
  const trocarUma = () => {
    if (!re || !busca || !editavel) return
    if (!atual || !ordemB) return passo(1)
    const e = editores.current.get(atual.id)
    if (!e || e.isDestroyed) return mostrar(atual.id, atual.i)
    const id = atual.id, cab = cabDe(id), h = cab[atual.i], por = busca.por
    /** A seguinte: a primeira depois do texto que entrou (que pode conter o próprio termo); sem outra, o capítulo que vem. */
    const seguir = (k: number, sobrou: boolean) => {
      if (k >= 0) return irAchado(id, k)
      const ordem = livro.capitulos.map(c => c.id), resto = contagem.filter(x => x.id !== id)
      const prox = resto.find(x => ordem.indexOf(x.id) > ordem.indexOf(id)) ?? resto[0] ?? (sobrou ? { id } : null)
      if (prox) irAchado(prox.id, 0); else setAtual(null)
    }
    if (h) {
      estrutura(`substituir no ${h.campo === 'titulo' ? 'título' : 'subtítulo'}`, l => { const c = l.capitulos.find(x => x.id === id); if (c) porNaLinha(c, h.campo, (c[h.campo] ?? '').slice(0, h.de) + por + (c[h.campo] ?? '').slice(h.ate)) })
      const c = capsAgora().find(x => x.id === id)
      const depois = c ? (['titulo', 'sub'] as const).flatMap(campo => acharEm(c[campo] ?? '', re).map(a => ({ campo, de: a.de }))) : []
      const k = depois.findIndex(x => (x.campo === h.campo ? x.de >= h.de + por.length : h.campo === 'titulo'))
      const noTexto = achar(e.state.doc, re).length
      return seguir(k >= 0 ? k : noTexto ? depois.length : -1, !!depois.length)
    }
    const a = achar(e.state.doc, re)[atual.i - cab.length]
    if (!a) return passo(1)
    e.view.dispatch(busca.por ? e.state.tr.insertText(busca.por, a.from, a.to) : e.state.tr.delete(a.from, a.to))
    const html = e.getHTML()
    editarLivro(livro.id, l => { const c = l.capitulos.find(x => x.id === id); if (c) c.html = html })
    setVerB(v => v + 1)
    const depois = achar(e.state.doc, re), k = depois.findIndex(x => x.from >= a.from + por.length)
    seguir(k >= 0 ? cab.length + k : -1, cab.length + depois.length > 0)
  }
  const trocarTodas = async () => {
    if (!re || !busca || !editavel || !totalB) return
    const n = totalB, caps = contagem.length, noCab = contagem.reduce((x, c) => x + c.cab.length, 0)
    if (!(await confirmar(`Substituir ${n === 1 ? 'a ocorrência' : 'as ' + n.toLocaleString('pt-BR') + ' ocorrências'} de “${termoB}” por “${busca.por}” ${caps === 1 ? 'neste capítulo' : 'em ' + caps + ' capítulos do livro'}${noCab ? `, contando ${noCab === 1 ? 'uma em título ou subtítulo' : noCab + ' em títulos e subtítulos'}` : ''}? A versão anterior do texto de cada capítulo fica guardada no Histórico.`, 'Substituir tudo', false))) return
    const novos = new Map<string, string>(), antes = capsAgora()
    let feitas = 0
    for (const c of livro.capitulos) {
      if (automatica(c) || !contagem.some(x => x.id === c.id)) continue
      const e = editores.current.get(c.id)
      if (e && !e.isDestroyed) { const k = trocarTudo(e, re, busca.por); if (k) { feitas += k; novos.set(c.id, e.getHTML()) } }
      else { const r = trocarNoHtml(c.html, re, busca.por); if (r.n) { feitas += r.n; novos.set(c.id, r.html) } }
    }
    estrutura('substituir tudo', l => l.capitulos.forEach(c => {
      const h = novos.get(c.id)
      if (h != null) c.html = h
      if (c.avulsa || automatica(c)) return
      for (const campo of ['titulo', 'sub'] as const) {
        const v = c[campo] ?? '', k = acharEm(v, re).length
        if (k) { feitas += k; porNaLinha(c, campo, v.replace(re, () => busca.por)) }
      }
    }), undefined, antes)
    setVerB(v => v + 1); setAtual(null)
    avisar(`${feitas.toLocaleString('pt-BR')} ${feitas === 1 ? 'substituição feita' : 'substituições feitas'}. Para voltar atrás em todas, use ↶ ao lado de “Capítulos”.`)
  }

  /** Altura da folha em branco que guarda o lugar de um capítulo ainda não desenhado. */
  const alturaDe = (c: Capitulo, i: number) => {
    const m = medida?.caps[i]
    const n = m?.paginas ?? 1
    // corrido: umas 7 palavras por linha de 29px, mais o título; é só o lugar guardado, a altura certa vem ao desenhar
    if (corrido) return alturas.current.get(c.id) ?? 170 + palavras(c.html) / 7 * 29
    const encaixe = m && !c.avulsa ? Math.max(0, m.inicio - cabecaDe(pg, c)) : 0 // o capítulo começou no meio de uma página
    return alturas.current.get(c.id) ?? n * geo.H + (n - 1) * VAO - encaixe
  }

  // ----- organização dos capítulos: criar em qualquer posição, mover, duplicar, dividir, excluir, e desfazer tudo isso -----
  const [pilha, setPilha] = useState<{ feitos: Passo[]; refeitos: Passo[] }>({ feitos: [], refeitos: [] })
  const capsAgora = () => useApp.getState().livros.find(l => l.id === livro.id)?.capitulos ?? []
  /** Faz uma mudança na lista de capítulos e a guarda para poder ser desfeita. */
  const estrutura = (rotulo: string, fn: (l: Livro) => void, divisao?: Passo['divisao'], /** quando parte da mudança já entrou pelo editor */ antes = capsAgora()) => {
    editarLivro(livro.id, l => { fn(l); renumerar(l) })
    setPilha(p => ({ feitos: [...p.feitos.slice(-29), { rotulo, antes, depois: capsAgora(), divisao }], refeitos: [] }))
  }
  const voltar = (refazer: boolean) => {
    const p = (refazer ? pilha.refeitos : pilha.feitos).at(-1)
    if (!p) return
    const atual = capsAgora()
    const novo = refazer ? transicao(atual, p.antes, p.depois) : transicao(atual, p.depois, p.antes, p.divisao)
    if (!novo) {
      setPilha(s => (refazer ? { ...s, refeitos: s.refeitos.slice(0, -1) } : { ...s, feitos: s.feitos.slice(0, -1) }))
      return void avisar(`Não foi possível ${refazer ? 'refazer' : 'desfazer'} “${p.rotulo}”: o texto desses capítulos mudou depois. Nada foi alterado.`)
    }
    const mudouTexto = novo.some(c => atual.find(x => x.id === c.id)?.html !== c.html)
    editarLivro(livro.id, l => {
      l.capitulos = structuredClone(novo)
      if (!p.divisao) return
      if (refazer) religarMetade(l, p.divisao.de, p.divisao.novo)
      else if (!novo.some(c => c.id === p.divisao!.novo)) religarTudo(l, p.divisao.novo, p.divisao.de)
    })
    const feito = capsAgora()
    setPilha(s => (refazer ? { feitos: [...s.feitos, { ...p, antes: atual, depois: feito }], refeitos: s.refeitos.slice(0, -1) } : { feitos: s.feitos.slice(0, -1), refeitos: [...s.refeitos, { ...p, antes: feito, depois: atual }] }))
    if (mudouTexto) setRev(r => r + 1)
  }
  const novaPeca = (peca: Peca | 'avulsa') => {
    const id = uid()
    estrutura('acrescentar página', l => {
      if (peca === 'avulsa') l.capitulos.push({ id, titulo: 'Página avulsa', html: '<p></p>', avulsa: true })
      else l.capitulos.splice(lugarDaPeca(l, peca), 0, { id, titulo: PECAS[peca].nome, html: textoPeca(l, peca), avulsa: true, peca })
    })
    irDepois(id)
  }
  /** Onde a página de mapa nova entra: depois da parte em que o autor está. */
  const lugarDoMapa = cap ? livro.capitulos.indexOf(cap) + 1 : livro.capitulos.length
  /** O nome na lista acompanha o do mapa, enquanto o autor não der outro. */
  const trocarMapa = (l: Livro, id: string, mp: PaginaMapa) => {
    const c = l.capitulos.find(x => x.id === id)
    if (!c?.mapa) return
    if (c.titulo === (c.mapa.mapa.nome.trim() || PECAS.mapa.nome)) c.titulo = mp.mapa.nome.trim() || PECAS.mapa.nome
    c.mapa = mp
  }
  const porMapa = (mp: PaginaMapa) => {
    const id = mapaAberto
    setMapaAberto(null)
    if (id && id !== 'nova') return estrutura('personalizar a página de mapa', l => trocarMapa(l, id, mp))
    const novo = uid()
    estrutura('acrescentar página de mapa', l => { l.capitulos.splice(lugarDoMapa, 0, { id: novo, titulo: mp.mapa.nome.trim() || PECAS.mapa.nome, html: '', avulsa: true, peca: 'mapa', mapa: mp }) })
    irDepois(novo)
  }
  /** Uma parte do texto que não é capítulo: prólogo, interlúdio, epílogo. Nasce com o nome dela e sem número (US05). */
  const novaSecao = (tipo: TipoSecao) => {
    const id = uid()
    estrutura('acrescentar ' + SECOES[tipo].toLowerCase(), l => l.capitulos.splice(lugarDaSecao(l, tipo, l.capitulos.findIndex(c => c.id === cap?.id)), 0, { id, titulo: SECOES[tipo], html: '<p></p>', secao: tipo }))
    irDepois(id)
  }
  /** Tira o capítulo da posição `de` e o põe na posição `para` (já contando sem ele). */
  const mover = (de: number, para: number) => { if (de !== para && para >= 0 && para < livro.capitulos.length) estrutura('mover capítulo', l => { const [c] = l.capitulos.splice(de, 1); l.capitulos.splice(para, 0, c) }) }
  /** Cria um capítulo vazio na posição `i` (0 = antes de todos; sem posição, no fim). */
  const inserir = (i = livro.capitulos.length) => {
    const id = uid()
    estrutura('criar capítulo', l => { l.capitulos.splice(i, 0, { id, titulo: tituloNovo(l), html: '<p></p>' }) })
    irDepois(id)
  }
  const duplicar = (i: number) => {
    const id = uid()
    estrutura('duplicar capítulo', l => {
      const { o: _o, em: _em, ...copia } = structuredClone(l.capitulos[i])
      const numerado = (l.numeracaoCaps ?? 'auto') === 'auto' && /^cap[ií]tulo\s+\d+$/i.test(copia.titulo.trim())
      l.capitulos.splice(i + 1, 0, { ...copia, id, titulo: numerado ? copia.titulo : `${copia.titulo || 'Sem título'} (cópia)` })
    })
    irDepois(id)
  }
  const excluir = async (c: Capitulo) => {
    if (await confirmar(c.mapa ? `Excluir a página “${c.titulo}”? O mapa original continua na aba Mapas, e dá para desfazer na lista de capítulos.` : `Excluir “${c.titulo}” e todo o seu texto? Dá para desfazer logo em seguida, na lista de capítulos; depois disso, ele continua guardado no Histórico deste navegador.`))
      estrutura('excluir capítulo', l => { l.capitulos = l.capitulos.filter(x => x.id !== c.id) })
  }
  /** O capítulo `capId` fica com `antes`; `depois` vira um capítulo novo, logo em seguida. */
  const dividir = (capId: string, antes: string, depois: string, titulo: string) => {
    const id = uid()
    estrutura('dividir capítulo', l => {
      const i = l.capitulos.findIndex(c => c.id === capId)
      if (i < 0) return
      const o = l.capitulos[i]
      o.html = antes
      l.capitulos.splice(i + 1, 0, { id, titulo, html: depois, ...(o.tit ? { tit: { ...o.tit } } : {}) })
      religarMetade(l, capId, id)
    }, { de: capId, novo: id })
    setRev(r => r + 1)
    irDepois(id)
  }
  const [arrasto, setArrasto] = useState<{ de: number; sobre: number; depois: boolean } | null>(null)
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [renomear, setRenomear] = useState<string | null>(null)
  const refMenu = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const fora = (e: MouseEvent) => { if (!refMenu.current?.contains(e.target as Node)) setMenu(null) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [menu])
  const iMenu = menu ? livro.capitulos.findIndex(c => c.id === menu.id) : -1
  /**
   * O aviso em palavras. Conta elementos, não capítulos, porque é o elemento que está no lugar errado; mas
   * nomeia o capítulo, que é para onde a pessoa precisa ir. Dois nomes bastam: a lista inteira viraria um
   * parágrafo na barra, e quem tem conflito em cinco capítulos vai ao painel de qualquer jeito.
   */
  const aviso = useMemo(() => {
    const quais = livro.capitulos.filter(c => conflitos[c.id])
    const quantos = quais.reduce((n, c) => n + conflitos[c.id], 0)
    if (!quantos) return { quantos: 0, texto: '' }
    const nomes = quais.slice(0, 2).map(c => `“${c.titulo || 'Sem título'}”`).join(' e ')
    const resto = quais.length - 2
    const onde = quais.length === 1 ? `em ${nomes}` : `em ${nomes}${resto > 0 ? ` e em mais ${resto} ${resto === 1 ? 'capítulo' : 'capítulos'}` : ''}`
    return { quantos, texto: quantos === 1
      ? `Um elemento fixado na página está sobre o texto ou sobre outro elemento, ${onde}.`
      : `${quantos} elementos fixados na página estão sobre o texto ou sobre outro elemento, ${onde}.` }
  }, [conflitos, livro.capitulos])

  const alertas = useMemo(() => (painel === 'revisao' && cap ? [...revisar(cap.html), ...inconsistencias(livro).filter(a => a.capituloId === cap.id)] : []), [painel, cap?.html, livro.fichas])
  const ficha = livro.fichas.find(f => f.id === fichaAberta)
  const paginaAtual = Math.min((medida?.caps[naTela.i]?.pagina ?? 1) + naTela.k, medida?.total ?? Infinity)

  return (
    <div className="manuscrito" onScroll={aoRolar}>
      {!foco && (
        <aside className={'capitulos' + (gaveta ? ' aberta' : '')} aria-label="Capítulos">
          <h2>Capítulos
            {editavel && (
              <span className="desfazer-org">
                <button disabled={!pilha.feitos.length} onClick={() => voltar(false)} aria-label="Desfazer a última mudança na organização dos capítulos" title={pilha.feitos.length ? `Desfazer: ${pilha.feitos.at(-1)!.rotulo}` : 'Nada para desfazer na organização dos capítulos'}>↶</button>
                <button disabled={!pilha.refeitos.length} onClick={() => voltar(true)} aria-label="Refazer a mudança desfeita na organização dos capítulos" title={pilha.refeitos.length ? `Refazer: ${pilha.refeitos.at(-1)!.rotulo}` : 'Nada para refazer'}>↷</button>
              </span>
            )}
          </h2>
          <ol>
            {livro.capitulos.map((c, i) => (
              <li key={c.id} className={(c.id === cap?.id ? 'ativo' : '') + (arrasto?.de === i ? ' arrastando' : '') + (arrasto && arrasto.sobre === i && arrasto.de !== i ? (arrasto.depois ? ' solta-depois' : ' solta-antes') : '')}
                draggable={editavel && renomear !== c.id}
                onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', c.titulo); setMenu(null); setArrasto({ de: i, sobre: -1, depois: false }) }}
                onDragOver={e => { if (!arrasto) return; e.preventDefault(); e.dataTransfer.dropEffect = 'move'; const r = e.currentTarget.getBoundingClientRect(), depois = e.clientY > r.top + r.height / 2; if (arrasto.sobre !== i || arrasto.depois !== depois) setArrasto({ ...arrasto, sobre: i, depois }) }}
                onDrop={e => { e.preventDefault(); if (arrasto) { const alvo = i + (arrasto.depois ? 1 : 0); mover(arrasto.de, arrasto.de < alvo ? alvo - 1 : alvo) } setArrasto(null) }}
                onDragEnd={() => setArrasto(null)}
                onContextMenu={e => { if (!editavel) return; e.preventDefault(); setMenu({ id: c.id, x: e.clientX, y: e.clientY }) }}>
                {editavel && <span className="pega" aria-hidden="true" title="Arraste para mudar a ordem">⠿</span>}
                {renomear === c.id
                  ? <input className="renomear-cap" autoFocus defaultValue={c.titulo} maxLength={160} aria-label="Novo nome do capítulo" onFocus={e => e.target.select()}
                      onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); if (e.key === 'Escape') { (e.target as HTMLInputElement).value = c.titulo; (e.target as HTMLInputElement).blur() } }}
                      onBlur={e => { const t = e.target.value.trim(); setRenomear(null); if (t && t !== c.titulo) editarLivro(livro.id, l => { const x = l.capitulos.find(y => y.id === c.id); if (x) x.titulo = t }) }} />
                  : <button className="nome" aria-current={c.id === cap?.id ? 'true' : undefined} onClick={() => { setGaveta(false); ir(c.id) }} onDoubleClick={() => editavel && setRenomear(c.id)} title="Ir para este capítulo (dois cliques para renomear)">{c.titulo || 'Sem título'}<small>{c.mapa ? 'mapa' : (automatica(c) ? 'automático · ' : c.avulsa ? 'página avulsa · ' : tipoDaSecao(c) !== 'capitulo' ? 'sem número · ' : '') + palavras(c.html).toLocaleString('pt-BR') + ' palavras'}{medida?.caps[i] ? ` · pág. ${medida.caps[i].pagina}` : ''}</small></button>}
                {editavel && <button className={'mais' + (menu?.id === c.id ? ' ativo' : '')} aria-haspopup="menu" aria-expanded={menu?.id === c.id} aria-label={`Opções de “${c.titulo || 'Sem título'}”`} title="Inserir acima ou abaixo, renomear, duplicar, mover, excluir" onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu?.id === c.id ? null : { id: c.id, x: r.left, y: r.bottom + 4 }) }}>···</button>}
              </li>
            ))}
          </ol>
          {editavel && <button onClick={() => inserir()}>+ Novo capítulo</button>}
          {editavel && (
            <select className="nova-peca" value="" aria-label="Acrescentar uma página pronta" title="Folha de rosto, sumário automático, dedicatória e outras páginas que não são capítulos" onChange={e => { const v = e.target.value; if (v === 'mapa') setMapaAberto('nova'); else if (v.startsWith('secao:')) novaSecao(v.slice(6) as TipoSecao); else if (v) novaPeca(v as Peca | 'avulsa') }}>
              <option value="">+ Página pronta…</option>
              <option value="avulsa">Página avulsa em branco</option>
              <option value="mapa">Mapa cartográfico…</option>
              <optgroup label="Partes do texto, sem número">{(['prologo', 'introducao', 'interludio', 'epilogo', 'posfacio'] as const).map(t => <option key={t} value={'secao:' + t}>{SECOES[t]}</option>)}</optgroup>
              <optgroup label="Antes do texto">{(Object.keys(PECAS) as Peca[]).filter(p => PECAS[p].antes).map(p => <option key={p} value={p} disabled={p === 'sumario' && livro.capitulos.some(c => c.peca === 'sumario')}>{PECAS[p].nome}{p === 'sumario' ? ' (automático)' : ''}</option>)}</optgroup>
              <optgroup label="Depois do texto">{(Object.keys(PECAS) as Peca[]).filter(p => !PECAS[p].antes && p !== 'mapa').map(p => <option key={p} value={p} disabled={p === 'indice' && livro.capitulos.some(c => c.peca === 'indice')}>{PECAS[p].nome}{p === 'indice' ? ' (automático)' : ''}</option>)}</optgroup>
            </select>
          )}
          {editavel && (
            <label className="numeracao" title="Automática: os títulos no padrão “Capítulo 1, Capítulo 2…” ganham o número da posição sempre que você cria, move, divide ou exclui capítulos. Títulos com nome próprio nunca são alterados. Manual: nenhum título é mexido.">Numeração dos títulos
              <select value={livro.numeracaoCaps ?? 'auto'} onChange={e => editarLivro(livro.id, l => { l.numeracaoCaps = e.target.value as 'auto' | 'manual'; renumerar(l) })}><option value="auto">Automática</option><option value="manual">Manual</option></select>
            </label>
          )}
        </aside>
      )}
      {menu && iMenu >= 0 && createPortal(
        <div className="menu-cap" role="menu" ref={refMenu} aria-label={`Opções de “${livro.capitulos[iMenu].titulo || 'Sem título'}”`} style={{ left: Math.max(8, Math.min(menu.x, window.innerWidth - 260)), top: Math.max(8, Math.min(menu.y, window.innerHeight - 460)) }}>
          <strong>{livro.capitulos[iMenu].titulo || 'Sem título'}</strong>
          <button role="menuitem" onClick={() => { setMenu(null); inserir(iMenu) }}><i aria-hidden="true">↑</i> Inserir capítulo acima</button>
          <button role="menuitem" onClick={() => { setMenu(null); inserir(iMenu + 1) }}><i aria-hidden="true">↓</i> Inserir capítulo abaixo</button>
          <hr />
          <button role="menuitem" onClick={() => { setRenomear(menu.id); setMenu(null) }}><i aria-hidden="true">✎</i> Renomear</button>
          <button role="menuitem" disabled={automatica(livro.capitulos[iMenu]) && !livro.capitulos[iMenu].mapa} onClick={() => { setMenu(null); duplicar(iMenu) }}><i aria-hidden="true">+</i> Duplicar</button>
          <button role="menuitem" disabled={iMenu === 0} onClick={() => { setMenu(null); mover(iMenu, iMenu - 1) }}><i aria-hidden="true">⇡</i> Mover para cima</button>
          <button role="menuitem" disabled={iMenu === livro.capitulos.length - 1} onClick={() => { setMenu(null); mover(iMenu, iMenu + 1) }}><i aria-hidden="true">⇣</i> Mover para baixo</button>
          <hr />
          {!livro.capitulos[iMenu].avulsa && <>
            <label className="tipo-secao" title="Só os capítulos entram na contagem e recebem o rótulo “Capítulo N”.">Tipo
              <select value={tipoDaSecao(livro.capitulos[iMenu])} onChange={e => { const id = menu.id, tipo = e.target.value as TipoSecao; setMenu(null); estrutura('mudar o tipo da seção', l => { const c = l.capitulos.find(x => x.id === id); if (c) mudarTipo(c, tipo) }) }}>
                {(Object.keys(SECOES) as TipoSecao[]).map(t => <option key={t} value={t}>{SECOES[t]}</option>)}
              </select>
            </label>
            <button role="menuitem" onClick={() => { setIlus(menu.id); setMenu(null) }}><i aria-hidden="true">❦</i> Ilustração de abertura…</button>
            <hr />
          </>}
          <button role="menuitem" className="perigo" disabled={livro.capitulos.length === 1} onClick={() => { const c = livro.capitulos[iMenu]; setMenu(null); void excluir(c) }}><i aria-hidden="true">×</i> Excluir</button>
        </div>, document.body)}

      {gaveta && celular && !foco && <div className="fundo-gaveta" onClick={() => setGaveta(false)} />}
      <div className={'mesa' + (corrido ? ' corrida' : '')} ref={mesa} onScroll={aoRolar} onWheel={soltar} onTouchStart={soltar} onKeyDown={soltar} onMouseDown={soltar}>
        <div className="barra-topo" ref={topo}>
          <div className="linha-celular">
            {!foco && <button className="abre-gaveta" aria-expanded={gaveta} title="Lista de capítulos" onClick={() => setGaveta(true)}><span aria-hidden="true">☰</span> <strong>{cap?.titulo || 'Sem título'}</strong></button>}
            {foco && <button onClick={() => setFoco(false)}>Sair do Foco</button>}
            <span className="pag-celular" title="Página em que este trecho sai no livro">pág. {medida ? paginaAtual : '…'}</span>
            <button className={'icone' + (maisStatus ? ' ativo' : '')} aria-expanded={maisStatus} aria-label="Mais ferramentas do manuscrito" title="Mais ferramentas do manuscrito" onClick={() => setMaisStatus(!maisStatus)}>⋯</button>
          </div>
          <div className={'status' + (maisStatus ? ' aberto' : '')} onClick={e => { if (celular && (e.target as HTMLElement).closest('.direita button')) setMaisStatus(false) }}>
            <span>{palavras(cap?.html ?? '').toLocaleString('pt-BR')} palavras no capítulo · {total.toLocaleString('pt-BR')} no livro</span>
            <span className="paginas">
              <button disabled={!medida || paginaAtual <= 1} onClick={() => irPara(paginaAtual - 1)} title="Página anterior" aria-label="Página anterior">‹</button>
              Página
              <input aria-label="Ir para a página" title="Digite o número e tecle Enter" inputMode="numeric" value={campoPagina ?? String(paginaAtual)} disabled={!medida}
                onFocus={e => e.target.select()} onChange={e => setCampoPagina(e.target.value.replace(/\D/g, ''))}
                onBlur={() => setCampoPagina(null)} onKeyDown={e => { if (e.key === 'Enter') { if (campoPagina) irPara(Number(campoPagina)); setCampoPagina(null); (e.target as HTMLInputElement).blur() } }} />
              de {medida ? medida.total : '…'}
              <button disabled={!medida || paginaAtual >= medida.total} onClick={() => irPara(paginaAtual + 1)} title="Próxima página" aria-label="Próxima página">›</button>
            </span>
            <span>
              <select value={corrido ? 'texto' : zoomFolha} aria-label="Modo de ver e zoom da página" title="Modo de ver e zoom da página" onChange={e => {
                // quem troca o modo de ver continua na mesma passagem
                const aqui = fotografar(), v = e.target.value
                if (aqui) destino.current = { id: aqui.cap, k: 0, ate: Date.now() + 2500, lugar: aqui }
                if (v === 'texto') { setTexto(true); if (painel === 'cor' || painel === 'elementos') setPainel(null) } else { setTexto(false); setZoom(Number(v)) }
              }}>
                {estreita && <option value="texto">Texto corrido</option>}
                {[0.5, 0.6, 0.75, 1, 1.25, 1.5, 2].map(z => <option key={z} value={z}>{estreita ? 'Página a ' : ''}{z * 100}%</option>)}
              </select>
            </span>
            <span className="direita">
              {editavel && <button className="primario diagramar" onClick={() => setDiagramar(true)} title="Escolher o destino e o modelo do livro, ver a prévia página a página, guardar versões, conferir e exportar">Diagramar livro</button>}
              {editavel && <button onClick={() => setConfigAberta(true)} title="Tamanho da página, margens, texto padrão e numeração">Página</button>}
              <button className={links ? 'ativo' : ''} aria-pressed={links} onClick={() => setConfig({ links: !links })} title="Mostrar como links os nomes de personagens, lugares e objetos que já têm ficha">Links do universo</button>
              {!foco && <button className={painel === 'fichas' ? 'ativo' : ''} aria-pressed={painel === 'fichas'} onClick={() => setPainel(painel === 'fichas' ? null : 'fichas')}>Fichas</button>}
              {!foco && <button className={painel === 'revisao' ? 'ativo' : ''} aria-pressed={painel === 'revisao'} onClick={() => setPainel(painel === 'revisao' ? null : 'revisao')}>Revisão</button>}
              {/* O painel da imagem precisa de porta própria: a da barra contextual só existe com uma
                  imagem selecionada, e uma imagem posta atrás do texto não recebe mais clique. */}
              {!foco && <button className={painel === 'elementos' ? 'ativo' : ''} aria-pressed={painel === 'elementos'} onClick={() => setPainel(painel === 'elementos' ? null : 'elementos')} title="Elementos da página: imagens e caixas de texto, com as medidas, as camadas, o agrupamento e os modelos de página ilustrada">Elementos</button>}
              {!foco && <button className={painel === 'cor' ? 'ativo' : ''} aria-pressed={painel === 'cor'} onClick={() => setPainel(painel === 'cor' ? null : 'cor')} title="Cores da página: o fundo, os títulos, os subtítulos e o corpo do texto desta página, deste capítulo ou do livro">Cores da página</button>}
              <button className={busca ? 'ativo' : ''} aria-pressed={!!busca} onClick={() => (busca ? fecharBusca() : abrirBusca(false))} title="Localizar e substituir no livro inteiro (Ctrl+F · Ctrl+H)">Localizar</button>
              {!foco && <button onClick={() => setHistorico(true)} title="Versões anteriores deste capítulo e capítulos excluídos">Histórico</button>}
              <button className={foco ? 'ativo' : ''} aria-pressed={foco} onClick={() => setFoco(!foco)} title="Esc para sair">{foco ? 'Sair do Foco' : 'Modo Foco'}</button>
            </span>
          </div>
          {/* O aviso da RF08. Não bloqueia nem corrige nada: diz o que há e abre a porta para o lugar onde se
              resolve. Nomeia o capítulo porque o conflito quase nunca está naquele em que se está escrevendo —
              o elemento fixado continua onde foi posto, e é o texto que cresce por baixo dele. */}
          {!!aviso.quantos && (
            <div className="aviso conflito" role="status">
              <span>{aviso.texto}</span>
              {painel !== 'elementos' && <button onClick={() => setPainel('elementos')}>Ver em Elementos</button>}
            </div>
          )}
          {busca && (
            <div className="barra-busca" role="search" aria-label="Localizar e substituir" onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); fecharBusca() } }}>
              <div className="linha">
                <input ref={campoBusca} type="search" placeholder="Localizar no livro" aria-label="Localizar" value={busca.termo} onChange={e => setBusca({ ...busca, termo: e.target.value })}
                  onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); passo(e.shiftKey ? -1 : 1) } }} />
                <span className="conta" aria-live="polite">{!busca.termo ? '' : !re || busca.termo !== termoB ? '…' : totalB ? `${ordemB || '–'} de ${totalB.toLocaleString('pt-BR')}` : 'Nada encontrado'}</span>
                <button disabled={!totalB} onClick={() => passo(-1)} title="Anterior (Shift+Enter)" aria-label="Ocorrência anterior">‹</button>
                <button disabled={!totalB} onClick={() => passo(1)} title="Próxima (Enter)" aria-label="Próxima ocorrência">›</button>
                <label className="check" title="Diferenciar maiúsculas de minúsculas"><input type="checkbox" checked={busca.caixa} onChange={e => setBusca({ ...busca, caixa: e.target.checked })} />Aa</label>
                <label className="check" title="Só a palavra inteira"><input type="checkbox" checked={busca.inteira} onChange={e => setBusca({ ...busca, inteira: e.target.checked })} />Palavra inteira</label>
                <label className="check" title="Marcado, “esta” não acha “está”. Ao substituir, já vem marcado, para não trocar uma palavra pela outra."><input type="checkbox" checked={acentoB} onChange={e => setBusca({ ...busca, acento: e.target.checked })} />Diferenciar acentos</label>
                {!foco && <button className={listaB && !painel ? 'ativo' : ''} aria-pressed={listaB && !painel} onClick={() => { setListaB(!listaB || !!painel); setPainel(null) }} title="Mostrar todos os trechos encontrados, por capítulo">Trechos</button>}
                {editavel && <button className={busca.trocar ? 'ativo' : ''} aria-pressed={busca.trocar} onClick={() => setBusca({ ...busca, trocar: !busca.trocar })} title="Mostrar a substituição (Ctrl+H)">Substituir…</button>}
                <button className="fechar" onClick={fecharBusca} title="Fechar (Esc)" aria-label="Fechar a busca">×</button>
              </div>
              {busca.trocar && editavel && (
                <div className="linha">
                  <input placeholder="Substituir por" aria-label="Substituir por" value={busca.por} onChange={e => setBusca({ ...busca, por: e.target.value })} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); trocarUma() } }} />
                  <button disabled={!totalB} onClick={trocarUma} title="Troca a ocorrência destacada e passa à seguinte (Enter)">Substituir</button>
                  <button disabled={!totalB} onClick={trocarTodas} title="Troca todas as ocorrências do livro de uma vez">Substituir tudo</button>
                </div>
              )}
            </div>
          )}
          <div className={'barra-formato' + (busca && listaB && !painel && !foco ? ' com-trechos' : '')} ref={setBarra} />
        </div>
        {/* O livro inteiro, um capítulo depois do outro: é só rolar. */}
        {livro.capitulos.map((c, i) => (
          <section key={c.id} data-cap={c.id} className="bloco-cap" aria-label={c.titulo || 'Sem título'}>
            {c.avulsa && (
              <input className="rotulo-avulsa" title="Página avulsa: este nome aparece só na lista ao lado, não no livro" value={c.titulo} disabled={!editavel} aria-label="Nome da página avulsa"
                onChange={e => editarLivro(livro.id, l => { l.capitulos.find(x => x.id === c.id)!.titulo = e.target.value })} />
            )}
            {!corrido && medida?.caps[i]?.branca && <div className="pagina-branca" aria-label={c.mapa ? 'Página em branco, para o mapa começar à esquerda' : 'Página em branco, para o capítulo abrir em página ímpar'} style={{ width: geo.W, height: geo.H, zoom }}><span>página em branco</span></div>}
            {c.mapa
              ? <FolhaMapa livro={livro} cap={c} pagina={medida?.caps[i]?.pagina ?? 1} zoom={zoom} vao={VAO} corrido={corrido} editavel={editavel} aoEditar={() => setMapaAberto(c.id)} aoAtualizar={mp => estrutura('atualizar o mapa da página', l => trocarMapa(l, c.id, mp))} aoFoco={() => { focado.current = c.id; setCapId(c.id) }} />
              : montados.has(c.id)
              ? <FolhaCap livro={livro} cap={c} med={medida?.caps[i]} pg={pg} zoom={zoom} corrido={corrido} editavel={editavel} nomes={nomes} rev={rev + externo + (trocas[c.id] ?? 0)}
                  barra={c.id === cap?.id ? barra : null} reserva={alturaDe(c, i)} aoEditor={aoEditor}
                  painelImg={painel === 'elementos'} aoPainelImg={() => setPainel(painel === 'elementos' ? null : 'elementos')} aoImagem={e => { setImgEditor(e); setImgVez(v => v + 1) }}
                  livre={diagramacao.livre} semIma={diagramacao.semIma} marcar={painel === 'elementos'} aoConflito={anotarConflito} aoPaginar={aoPaginar} aoNome={setFichaAberta} aoFoco={id => { focado.current = id; setCapId(id) }} aoSair={aoSair} aoIlus={setIlus} aoEmblema={() => setEmblema(true)} aoDividir={dividir} aoPousar={anotarOnde} cores={coresEmVigor}
                  aoCor={corNoTitulo} aoEscrever={histCores.escreveu} aoVoltarCor={histCores.voltarSeRecente}
                  re={automatica(c) ? null : re} atualCab={atual?.id === c.id && atual.i < cabDe(c.id).length ? atual.i : -1} />
              : <div className={'folha em-branco' + (corrido ? ' corrida' : '')} aria-hidden="true" style={{ ...estiloFolha(pg), ...(corrido ? CORRIDA : { zoom }), paddingTop: 0, height: alturaDe(c, i) }}><span>{c.titulo}</span></div>}
          </section>
        ))}
      </div>

      {historico && <Historico livro={livro} cap={cap} editavel={editavel} aoMudar={id => { setRev(r => r + 1); irDepois(id) }} onClose={() => setHistorico(false)} />}
      {!foco && busca && listaB && !painel && (
        <aside className="lateral direita busca-trechos" aria-label="Trechos encontrados">
          <button className="icone fechar-lateral" aria-label="Fechar a lista" onClick={() => setListaB(false)}>×</button>
          <h2>Trechos encontrados</h2>
          <TrechosDaBusca grupos={contagem} atual={atual} procurando={!!re} aoIr={(id, i) => { if (window.innerWidth <= 1000) setListaB(false); irAchado(id, i) }} />
        </aside>
      )}
      {!foco && painel === 'fichas' && (
        <aside className="lateral">
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
          <h2>Fichas para consulta</h2>
          {!livro.fichas.length && <p className="dica">Crie fichas na aba Universo. Com “Links do universo” ligado, os nomes que têm ficha viram links no texto: clique em um para ler a ficha.</p>}
          <FichasConsulta fichas={livro.fichas} aberta={aberta} setAberta={setAberta} abrirFicha={abrirFicha} />
        </aside>
      )}
      {!foco && painel === 'cor' && (
        <aside className="lateral direita">
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
          <CorPaginaPainel livro={livro} cores={livro.cores ?? VAZIO} capId={cap?.id} pagina={paginaCursor} medida={medida ?? undefined}
            aoPrevia={setPreviaCores} historico={histCores} />
        </aside>
      )}
      {!foco && painel === 'elementos' && (
        <aside className="lateral">
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
          <h2>Elementos da página</h2>

          <div className="prop-grupo">
            <h3>Modo de diagramação</h3>
            <label className="check" title="Mostra na folha a coluna do texto — as margens que a gráfica também conhece. Só na tela: nada disto sai no PDF.">
              <input type="checkbox" checked={!!diagramacao.livre} onChange={e => mudarDiagramacao({ livre: e.target.checked })} />
              Diagramação livre: mostrar a coluna do texto
            </label>
            <label className="check" title="Com o imã ligado, as peças encostam nas margens, no meio da página e nas bordas das outras peças. Desligue-o quando o lugar que você quer é justamente o que o imã corrige.">
              <input type="checkbox" checked={!diagramacao.semIma} onChange={e => mudarDiagramacao({ semIma: !e.target.checked })} />
              Alinhamento automático ao arrastar
            </label>
          </div>

          {selecionado && imgEditor ? (
            <>
              <div className="prop-grupo">
                <h3>Ordem e grupo</h3>
                <div className="prop-botoes">
                  {([['frente', 'Trazer para frente', 'Põe este elemento por cima de todos os outros'], ['avancar', 'Avançar uma', 'Sobe uma camada: passa por cima do elemento seguinte'], ['recuar', 'Recuar uma', 'Desce uma camada: passa por baixo do elemento anterior'], ['tras', 'Enviar para trás', 'Põe este elemento por baixo de todos os outros']] as const).map(([v, nome, t]) => (
                    <button key={v} title={t} disabled={!moverCamada(imgEditor, alvoCamada(), v, true)} onClick={() => { moverCamada(imgEditor, alvoCamada(), v); setImgVez(n => n + 1) }}>{nome}</button>
                  ))}
                </div>
                {imgEditor.getAttributes(selecionado).grupo
                  ? <p className="dica">Este elemento está num grupo: arrastá-lo leva o grupo inteiro junto. Para soltá-lo, marque-o na lista abaixo e use “Desagrupar”.</p>
                  : <p className="dica">Marque dois ou mais elementos na lista abaixo para agrupá-los: depois disso eles andam juntos.</p>}
              </div>
              {/* Substituir troca só o arquivo (RF04): os atributos não são tocados, e por isso a figura nova
                  nasce com o tamanho, o recorte, a rotação e o lugar que a antiga tinha. A descrição é mantida
                  quando existe — foi escrita pela pessoa, e só ela sabe se ainda serve ao que está na figura. */}
              <input ref={refTroca} type="file" accept="image/png,image/jpeg" hidden onChange={async e => {
                const f = e.target.files?.[0]
                e.target.value = ''
                if (!f || !imgEditor) return
                try {
                  const alt = String(imgEditor.getAttributes('image').alt ?? '').trim()
                  imgEditor.chain().focus().updateAttributes('image', { src: await imagemDoTexto(f), alt: alt || f.name.replace(/\.[^.]+$/, '') }).run()
                  // o tamanho natural é o que diz se a resolução dá para imprimir: enquanto o novo arquivo
                  // não carrega, nenhum número é melhor que o número do arquivo antigo
                  setImgNatural(null)
                } catch { void avisar('Não foi possível abrir esta imagem.') }
              }} />
              {selecionado === 'image'
                ? <PropriedadesImagem key={'i' + imgVez} at={imgEditor.getAttributes('image')} pg={pg} natural={imgNatural}
                    mudar={m => imgEditor.chain().focus().updateAttributes('image', m).run()}
                    substituir={() => refTroca.current?.click()}
                    excluir={() => { imgEditor.chain().focus().deleteSelection().run(); setImgVez(v => v + 1) }} />
                : <PropriedadesCaixa key={'c' + imgVez} at={imgEditor.getAttributes('caixaTexto')} pg={pg}
                    efeitos={editavel ? <PainelEfeitos editor={imgEditor} pg={pg} aoMudar={() => setImgSinal(v => v + 1)} /> : null}
                    mudar={m => imgEditor.chain().focus().updateAttributes('caixaTexto', m).run()}
                    excluir={() => { imgEditor.chain().focus().deleteSelection().run(); setImgVez(v => v + 1) }} />}
            </>
          ) : (
            <>
              <p className="dica">Clique numa imagem ou numa caixa de texto do manuscrito para acertar as propriedades dela aqui.</p>
              <div className="prop-grupo">
                <h3>Inserir</h3>
                <div className="prop-botoes">
                  <button disabled={!imgEditor || !editavel} onClick={() => { imgEditor?.chain().focus().inserirCaixa({}, '').run(); setImgVez(v => v + 1) }}
                    title="Põe no cursor uma caixa de texto: um pedaço de texto que você pode mover e redimensionar à parte do resto">Caixa de texto</button>
                </div>
              </div>
              {/* Um modelo não é um tema: é uma página já montada, que entra como conteúdo de verdade.
                  Depois de posta, nenhuma peça dela é especial — move-se, redimensiona-se e apaga-se
                  como qualquer outra. Um modelo que continuasse sendo modelo seria uma gaiola. */}
              <div className="prop-grupo">
                <h3>Modelos de página ilustrada</h3>
                {MODELOS.map(m => (
                  <button key={m.id} className="modelo-pg" disabled={!imgEditor || !editavel} title={m.resumo}
                    onClick={() => { if (m.imagem) { modeloVez.current = m; refModelo.current?.click() } else void aplicarModelo(m, '') }}>
                    <strong>{m.nome}</strong>
                    <small>{m.resumo}</small>
                  </button>
                ))}
                <input ref={refModelo} type="file" accept="image/png,image/jpeg" hidden
                  onChange={async e => {
                    const f = e.target.files?.[0], m = modeloVez.current
                    e.target.value = ''
                    modeloVez.current = null
                    if (!f || !m) return
                    try { await aplicarModelo(m, await imagemDoTexto(f)) } catch { void avisar('Não foi possível abrir esta imagem.') }
                  }} />
              </div>
            </>
          )}

          {/* Um elemento posto atrás do texto não recebe mais clique — é essa a ideia, para não disputar
              o cursor com o parágrafo. Mas então não haveria como voltar a ele: esta lista é o caminho
              de volta, e serve também para achar o que ficou longe ou debaixo de outro. */}
          {!!elementosCap.length && (
            <div className="prop-grupo">
              <h3>Neste capítulo</h3>
              <ul className="prop-elementos">
                {elementosCap.map(e => (
                  <li key={e.pos}>
                    <input type="checkbox" aria-label={`Marcar ${e.rotulo}`} checked={marcados.includes(e.pos)}
                      onChange={ev => setMarcados(m => (ev.target.checked ? [...m, e.pos] : m.filter(x => x !== e.pos)))} />
                    <button onClick={() => { imgEditor?.chain().focus().setNodeSelection(e.pos).run(); setImgVez(v => v + 1) }}>
                      {e.tipo === 'image' ? '▣' : '¶'} {e.rotulo}
                      {descricaoDe(e) && <small> · {descricaoDe(e)}</small>}
                    </button>
                  </li>
                ))}
              </ul>
              <div className="prop-botoes">
                <button disabled={marcados.length < 2} title="Os elementos marcados passam a andar juntos: arrastar um leva os outros"
                  onClick={() => { emVarios(marcados, { grupo: novoGrupo() }); setMarcados([]) }}>Agrupar os marcados</button>
                <button disabled={!marcados.length} title="Solta os elementos marcados do grupo em que estão"
                  onClick={() => { emVarios(marcados, { grupo: null }); setMarcados([]) }}>Desagrupar</button>
              </div>
            </div>
          )}
        </aside>
      )}
      {!foco && painel === 'revisao' && (
        <aside className="lateral">
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
          <h2>Revisão deste capítulo</h2>
          <p className="dica">Verificação local por regras. Aponta, mas não altera o seu texto.{cap && <> Capítulo: <strong>{cap.titulo || 'Sem título'}</strong>.</>}</p>
          {!alertas.length && <p>Nenhum apontamento.</p>}
          {alertas.map((a, i) => <div key={i} className="alerta"><strong>{a.tipo}</strong>{a.texto && <span> — {a.texto}</span>}<q>{a.trecho}</q></div>)}
          {cap && <Repeticoes key={'rep' + cap.id} livro={livro} capId={cap.id} aoIr={() => { if (matchMedia('(max-width: 1000px)').matches) setPainel(null) }} editor={editores.current.get(cap.id) ?? null} />}
          {cap && <Revisor key={cap.id} livro={livro} cap={cap} editor={editores.current.get(cap.id) ?? null} editavel={editavel} />}
        </aside>
      )}

      {/* A ficha abre em uma janela no centro da tela, com rolagem própria: nunca fica fora da área visível, e o manuscrito não sai do lugar. */}
      {ficha && (
        <Modal titulo={ficha.nome} onClose={() => setFichaAberta(null)}>
          <div className="ficha-janela">
            <Retrato id={ficha.retratoId} nome={ficha.nome} tam={96} />
            <div>
              <small className="tipo">{ficha.tipo}</small>
              <Resumo f={ficha} />
            </div>
          </div>
          <div className="rodape"><button className="link" onClick={() => abrirFicha(ficha.id)} title="Sai do manuscrito e abre a ficha na aba Universo, para editar">Editar no Universo →</button><button className="primario" onClick={() => setFichaAberta(null)}>Fechar</button></div>
        </Modal>
      )}
      {ilus && <IlustracaoAbertura livro={livro} capInicial={ilus} onClose={() => setIlus(null)} />}
      {mapaAberto && <MapaCartografico key={mapaAberto} livro={livro} cap={livro.capitulos.find(c => c.id === mapaAberto)} pagina={medida?.caps[mapaAberto === 'nova' ? -1 : livro.capitulos.findIndex(c => c.id === mapaAberto)]?.pagina ?? (medida?.caps[lugarDoMapa - 1] ? medida.caps[lugarDoMapa - 1].pagina + medida.caps[lugarDoMapa - 1].paginas : 1)} onClose={() => setMapaAberto(null)} aoConfirmar={porMapa} />}
      {emblema && (
        <Modal titulo="Emblema dos capítulos" onClose={() => setEmblema(false)}>
          <p className="dica">O emblema aparece sob o título de todos os capítulos, na tela e no PDF. Escolha um desenho, importe o seu ou fique sem nenhum.</p>
          <EscolhaEmblema ab={pg.abertura} aoMudar={ab => editarLivro(livro.id, l => { l.pagina = { ...paginaDe(l), abertura: ab } })} />
          <div className="rodape"><button className="primario" onClick={() => setEmblema(false)}>Pronto</button></div>
        </Modal>
      )}
      {config && <ConfigPagina livro={livro} onClose={() => setConfigAberta(false)} />}
      {diagramar && <Diagramar livro={livro} onClose={() => setDiagramar(false)} />}
    </div>
  )
}

const CORES_TEXTO: [string, string][] = [['Vermelho', '#b23a2e'], ['Vinho', '#7a2e3b'], ['Laranja', '#c2661c'], ['Ouro', '#a8873f'], ['Verde', '#2f6b4f'], ['Azul', '#2f5f9e'], ['Marinho', '#16294a'], ['Roxo', '#6b4fa0'], ['Cinza', '#6b645a']]
/** Cor do texto selecionado: cores prontas, uma cor à escolha e a volta à cor padrão. */
function MiniGaleria({ id }: { id: string }) { const src = useImagem(id); return src ? <img src={src} alt="" /> : <span className="img-vazia" /> }

function CorTexto({ atual, aoEscolher }: { atual: string; aoEscolher(cor: string | null): void }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])
  // A ferramenta é uma só para todo texto da página (US04, RF01). O título do capítulo e a linha abaixo dele são campos
  // fora do editor: quando o cursor está em um deles ao abrir, é o trecho selecionado ali que recebe a cor.
  const campo = useRef<HTMLInputElement | null>(null)
  const abrir = () => {
    const el = document.activeElement
    campo.current = el instanceof HTMLInputElement && el.matches('.cabeca-cap input.titulo-cap, .cabeca-cap input.sub-cap') ? el : null
    setAberto(a => !a)
  }
  const pintar = (c: string | null) => { if (campo.current?.isConnected) campo.current.dispatchEvent(new CustomEvent(COR_DO_TRECHO, { detail: c })); else aoEscolher(c) }
  const escolher = (c: string | null) => { pintar(c); setAberto(false) }
  const vale = aberto && campo.current ? campo.current.dataset.cor ?? '' : atual
  const hex = corHex(vale) ? '#' + corHex(vale).toLowerCase() : ''
  return (
    <span className="cor-texto" ref={caixa}>
      <button aria-label="Cor do texto" aria-haspopup="true" aria-expanded={aberto} title="Cor do trecho selecionado: texto, título ou subtítulo" onMouseDown={e => e.preventDefault()} onClick={abrir}><span style={{ borderBottomColor: atual || 'currentColor' }}>A</span></button>
      {aberto && (
        <span className="cor-texto-menu" role="group" aria-label="Cores do texto" onMouseDown={e => { if ((e.target as HTMLElement).tagName !== 'INPUT') e.preventDefault() }}>
          <button className="padrao" onClick={() => escolher(null)}>Cor padrão</button>
          {CORES_TEXTO.map(([n, c]) => <button key={c} className={'amostra' + (hex === c ? ' ativo' : '')} style={{ background: c }} title={n} aria-label={n} aria-pressed={hex === c} onClick={() => escolher(c)} />)}
          <label title="Escolher outra cor">Outra<input type="color" value={hex || '#b23a2e'} onChange={e => pintar(e.target.value)} /></label>
        </span>
      )}
    </span>
  )
}

const GRUPOS_FICHA: [Ficha['tipo'], string][] = [['personagem', 'Personagens'], ['lugar', 'Lugares'], ['objeto', 'Objetos']]
/** Quantos trechos a lista desenha por vez: um "que" num romance passa de dez mil. */
const TRECHOS_POR_VEZ = 200
/** Os trechos que a busca achou, por capítulo; clicar leva até ele. */
function TrechosDaBusca({ grupos, atual, procurando, aoIr }: { grupos: { id: string; titulo: string; n: number; cab: { campo: 'titulo' | 'sub'; trecho: Trecho }[]; textos: Trecho[] }[]; atual: { id: string; i: number } | null; procurando: boolean; aoIr(id: string, i: number): void }) {
  const [teto, setTeto] = useState(TRECHOS_POR_VEZ)
  const lista = useRef<HTMLDivElement>(null)
  // quem anda pelas setas da barra vê a lista acompanhar, sem que ela mexa na folha
  useEffect(() => {
    const e = lista.current?.querySelector<HTMLElement>('[aria-current]'), p = lista.current?.parentElement
    if (!e || !p) return
    const a = e.getBoundingClientRect(), b = p.getBoundingClientRect()
    if (a.top < b.top || a.bottom > b.bottom) p.scrollTop += a.top - b.top - b.height / 3
  }, [atual])
  if (!grupos.length) return <p className="dica">{procurando ? 'Nada encontrado.' : 'Escreva na barra de busca o que procurar.'}</p>
  const total = grupos.reduce((s, g) => s + g.n, 0)
  let vagas = teto
  return (
    <div ref={lista}>
      {grupos.map(g => {
        if (vagas <= 0) return null
        const itens = [...g.cab.map(c => ({ ...c.trecho, onde: c.campo === 'titulo' ? 'Título' : 'Subtítulo' })), ...g.textos.map(x => ({ ...x, onde: '' }))].slice(0, vagas)
        vagas -= itens.length
        return (
          <section key={g.id}>
            <h3>{g.titulo || 'Sem título'} <small>{g.n.toLocaleString('pt-BR')}</small></h3>
            <ul>{itens.map((x, i) => (
              <li key={i}><button aria-current={atual?.id === g.id && atual.i === i ? 'true' : undefined} onClick={() => aoIr(g.id, i)}>
                {x.onde && <em>{x.onde}</em>}{x.antes}<mark>{x.meio}</mark>{x.depois}
              </button></li>))}</ul>
          </section>
        )
      })}
      {total > teto && <button onClick={() => setTeto(n => n + TRECHOS_POR_VEZ)}>Mostrar mais ({(total - teto).toLocaleString('pt-BR')})</button>}
    </div>
  )
}

/** A lista de fichas do painel lateral: busca, grupos por tipo e a ficha aberta destacada com borda. */
function FichasConsulta({ fichas, aberta, setAberta, abrirFicha }: { fichas: Ficha[]; aberta: string | null; setAberta(id: string | null): void; abrirFicha(id: string): void }) {
  const [busca, setBusca] = useState('')
  const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const achadas = fichas.filter(f => !busca.trim() || sem(f.nome).includes(sem(busca.trim())))
  return (
    <>
      {fichas.length > 6 && <input className="busca-fichas" type="search" value={busca} placeholder="Buscar ficha pelo nome" aria-label="Buscar ficha pelo nome" onChange={e => setBusca(e.target.value)} />}
      {fichas.length > 0 && !achadas.length && <p className="dica">Nenhuma ficha com esse nome.</p>}
      {GRUPOS_FICHA.map(([tipo, rotulo]) => {
        const lista = achadas.filter(f => f.tipo === tipo)
        if (!lista.length) return null
        return (
          <section key={tipo} className="grupo-fichas">
            <h5>{rotulo}<small>{lista.length}</small></h5>
            {lista.map(f => (
              <div key={f.id} className={'ficha-mini' + (aberta === f.id ? ' aberta' : '')}>
                <button aria-expanded={aberta === f.id} onClick={() => setAberta(aberta === f.id ? null : f.id)}><Retrato id={f.retratoId} nome={f.nome} tam={34} /><span className="nome">{f.nome}</span><i aria-hidden="true">›</i></button>
                {aberta === f.id && <Resumo f={f} />}
                {aberta === f.id && <button className="link ver-ficha" onClick={() => abrirFicha(f.id)} title="Sai do manuscrito e abre a ficha na aba Universo, com todos os detalhes, imagens e vínculos">Abrir ficha completa →</button>}
              </div>
            ))}
          </section>
        )
      })}
    </>
  )
}

export function Resumo({ f }: { f: Ficha }) {
  const tr = TRACOS.filter(t => f.tracos[t.chave]?.valor)
  return (
    <div className="resumo">
      {f.descricao && <p>{f.descricao}</p>}
      {tr.map(t => <p key={t.chave}><em>{t.rotulo}:</em> {f.tracos[t.chave].valor}</p>)}
      {f.campos.filter(c => c.valor).map((c, i) => <p key={i}><em>{c.rotulo}:</em> {c.valor}</p>)}
      {!f.descricao && !tr.length && !f.campos.length && <p className="dica">Ficha ainda sem detalhes.</p>}
    </div>
  )
}

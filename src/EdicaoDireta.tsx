// Editar o texto na própria página diagramada (Diagramar livro, modo "Editar texto").
//
// O texto é um só: a página à vista em que o cursor está recebe um editor igual ao do Manuscrito, com o capítulo inteiro e as
// mesmas quebras (paginar.ts), visto por uma janela do tamanho da mancha daquela página. As outras páginas continuam sendo o
// desenho da prévia; um clique nelas leva o editor para lá. O que se digita vai para o capítulo do livro, nunca para uma cópia.
import { createDocument, Editor } from '@tiptap/core'
import { Selection, TextSelection } from '@tiptap/pm/state'
import { forwardRef, useEffect, useImperativeHandle, useLayoutEffect, useReducer, useRef, useState, type PointerEvent as Toque } from 'react'
import { createPortal, flushSync } from 'react-dom'
import CampoTitulo from './CampoTitulo'
import { corDaPagina, variaveisCor } from './coresPagina'
import { comCorpo, Corpo } from './corpo'
import { Capitular, extensoes, LEITURA } from './formato'
import { guardarVersao } from './historico'
import { automatica, naPagina, vestirFolha, type Medida } from './medir'
import Lexico from './lexico/Lexico'
import { ListaNotas, notasDe } from './notas'
import { cabecaDe, caudaCapitular, chavePagina, comVersos, estiloFolha, estiloTitulo, geoDe, margensDe, PX_MM } from './pagina'
import { inicioDaPagina, Paginacao, repaginar, type Contexto } from './paginar'
import { descarregarEditores, descargas, useApp } from './store'
import { Modal } from './ui'
import type { Capitulo, Livro, Pagina } from './types'
import { aoConflito } from './unir'

/** o espaço entre as duas páginas da dupla, como na folha de estilo (.diag-folhas) */
export const VAO_DUPLA = 2
const PAUSA = 350
const SEM = { numero: '', lado: 'centro', cabeca: '' } as const

interface Viva { id: string; ed: Editor; folha: HTMLElement; ctx: { current: Contexto | null }; /** o texto do capítulo como este editor e o livro o viram iguais pela última vez */ ultimo: string; espera?: ReturnType<typeof setTimeout>; em: number }
interface Onde { cap: string; k: number }
interface Conflito { cap: string; titulo: string; outra: string; ficou: 'esta' | 'outra' }
/** a formatação que vale onde o cursor está, para os botões da barra */
export interface FormatoAqui { negrito: boolean; italico: boolean }
/** a nota aberta: `pos` é o marcador que já está no texto; sem ele, a nota é nova e entra onde está o cursor */
interface NotaAberta { cap: string; pos?: number; era: string; texto: string }
export interface MaoDaEdicao { desfazer(): void; refazer(): void; negrito(): void; italico(): void; /** abre uma nota nova onde está o cursor */ nota(): void; /** refaz os vínculos com o desenho da prévia, que acabou de mudar */ marcar(): void }

const capAgora = (livro: string, cap: string) => useApp.getState().livros.find(l => l.id === livro)?.capitulos.find(c => c.id === cap)
/** o próximo quadro de tela; numa aba escondida ele não vem, e a espera não pode ficar presa */
const quadro = () => new Promise<void>(ok => { const t = setTimeout(ok, 120); requestAnimationFrame(() => { clearTimeout(t); ok() }) })
const faixas = (ed: Editor) => [...ed.view.dom.querySelectorAll<HTMLElement>('.pg-quebra:not(.final)')]

/** Troca o texto do editor pelo que está no livro, mexendo só no trecho que mudou: o cursor e o desfazer ficam. */
export function acertarTexto(ed: Editor, html: string) {
  const novo = createDocument(html, ed.schema, LEITURA), doc = ed.state.doc
  const ini = doc.content.findDiffStart(novo.content)
  if (ini === null) return
  let { a, b } = doc.content.findDiffEnd(novo.content)!
  const sobra = ini - Math.min(a, b)
  if (sobra > 0) { a += sobra; b += sobra }
  let tr = ed.state.tr
  try { tr.replace(ini, a, novo.slice(ini, b)); if (!tr.doc.eq(novo)) throw 0 } catch { tr = ed.state.tr.replaceWith(0, doc.content.size, novo.content) }
  ed.view.dispatch(tr.setMeta('addToHistory', false).setMeta('preventUpdate', true))
}

/** Em que página do capítulo (0 = a primeira) o cursor aparece. */
function paginaDoCursor(ed: Editor): number {
  const s = getSelection(), dentro = s?.isCollapsed && s.focusNode && ed.view.dom.contains(s.focusNode) && s.rangeCount
  const r = (dentro ? s.getRangeAt(0).getClientRects()[0] : undefined) ?? ed.view.coordsAtPos(ed.state.selection.head, 1), y = (r.top + r.bottom) / 2
  return faixas(ed).filter(f => f.getBoundingClientRect().top < y).length
}

const NADA = () => {}
/** A Biblioteca Lexical sobre a página: acompanha a seleção do editor e só aparece com a palavra à vista na mesa. */
function Palavras({ editor, livroId, livre, mesa }: { editor: Editor; livroId: string; livre: boolean; mesa(): Element | null | undefined }) {
  const [, rever] = useReducer((n: number) => n + 1, 0), arrastando = useRef(false)
  useEffect(() => {
    // enquanto o mouse ainda escolhe o trecho, a barra espera
    const desce = (e: PointerEvent) => { if ((e.target as Element).closest?.('.ed-camada')) { arrastando.current = true; rever() } }
    const sobe = () => { if (arrastando.current) { arrastando.current = false; rever() } }
    editor.on('transaction', rever); editor.on('focus', rever); editor.on('blur', rever)
    window.addEventListener('pointerdown', desce, true); window.addEventListener('pointerup', sobe, true); window.addEventListener('pointercancel', sobe, true)
    document.addEventListener('scroll', rever, true); window.addEventListener('resize', rever)
    return () => {
      editor.off('transaction', rever); editor.off('focus', rever); editor.off('blur', rever)
      window.removeEventListener('pointerdown', desce, true); window.removeEventListener('pointerup', sobe, true); window.removeEventListener('pointercancel', sobe, true)
      document.removeEventListener('scroll', rever, true); window.removeEventListener('resize', rever)
    }
  }, [editor])
  if (editor.isDestroyed) return null
  let aVista = true
  if (livre && !editor.state.selection.empty) try {
    const m = mesa()?.getBoundingClientRect(), r = editor.view.coordsAtPos(editor.state.selection.from, 1)
    aVista = !m || (r.bottom > m.top && r.top < m.bottom && r.right > m.left && r.left < m.right)
  } catch { aVista = false }
  return <Lexico editor={editor} livroId={livroId} sozinha livre={livre && aVista && !arrastando.current} aoAbrir={NADA} />
}

const EdicaoDireta = forwardRef<MaoDaEdicao, {
  livro: Livro; pg: Pagina; medida: Medida; /** as páginas à vista, da esquerda para a direita */ vista: (number | null)[]; /** a página em que a pessoa estava ao entrar na edição */ inicial: number; escala: number
  /** onde aparecem os avisos, fora do zoom da página */ avisos: HTMLElement | null
  /** onde a prévia desenhou as páginas */ folhas: () => HTMLElement | null
  /** o cursor foi para esta página: a prévia vai atrás */ aoMostrar(p: number): void
  aoAvisar(t: string): void; /** há letras digitadas à espera da pausa */ aoEsperar(v: boolean): void
  aoFormato(f: FormatoAqui): void
}>(function EdicaoDireta({ livro, pg, medida, vista, inicial, escala, avisos, folhas, aoMostrar, aoAvisar, aoEsperar, aoFormato }, ref) {
  const editarLivro = useApp(s => s.editarLivro)
  const g = geoDe(pg)
  const vivas = useRef(new Map<string, Viva>()), mexidos = useRef(new Set<string>()), pedido = useRef(0)
  const janela = useRef<HTMLDivElement>(null)
  const [onde, setOnde] = useState<Onde | null>(null)
  /** um editor novo está de pé: a Biblioteca Lexical passa a acompanhá-lo */
  const [, nasceu] = useReducer((n: number) => n + 1, 0)
  const [nota, setNota] = useState<NotaAberta | null>(null)
  /** o que foi copiado ou cortado daqui: colado de volta, mantém a formatação e as notas */
  const copiado = useRef<string | null>(null)
  const [conflito, setConflito] = useState<Conflito | null>(null)
  const [titulos, setTitulos] = useState<{ cap: string; campo: 'titulo' | 'sub'; i: number; x: number; y: number; w: number }[]>([])
  /** a prévia acompanha o cursor até a pessoa folhear por conta própria */
  const seguir = useRef(false)
  const refOnde = useRef(onde); refOnde.current = onde

  const indice = (id: string) => livro.capitulos.findIndex(c => c.id === id)
  const paginaDe = (o: Onde | null) => { const m = o && medida.caps[indice(o.cap)]; return m ? m.pagina + o.k : 0 }
  const contexto = (cap: Capitulo): Contexto => ({
    geo: g, inicio: medida.caps[indice(cap.id)]?.inicio ?? (cap.avulsa ? 0 : cabecaDe(pg, cap)), viuvas: pg.viuvas, versos: comVersos(pg, cap), onde: pg.num.onde,
    corpo: comCorpo(pg, cap) ? { semPrimeiro: pg.corpoSemPrimeiro } : null, capitular: cap.avulsa || pg.versos ? 0 : pg.abertura.capitular, cauda: (l, f, b) => caudaCapitular(l, pg, f, b),
    margem: () => SEM, cor: k => corDaPagina(livro.cores, cap.id, k), aoPaginar: () => {},
  })

  /** Põe a página certa do capítulo dentro da janela. */
  const assentar = () => {
    const o = refOnde.current, v = o && vivas.current.get(o.cap)
    if (!v || !v.folha.isConnected) return
    const cx = v.folha.getBoundingClientRect(), esc = cx.width / v.folha.offsetWidth || 1, f = faixas(v.ed)[o.k - 1]
    v.folha.style.top = -(o.k && f ? (f.getBoundingClientRect().bottom - cx.top) / esc : g.sup) + 'px'
  }
  const refAssentar = useRef(assentar); refAssentar.current = assentar
  /** com a página maior que a tela, a mesa rola até o cursor */
  const mostrarCursor = (v: Viva) => {
    const mesa = janela.current?.closest('.diag-mesa'), j = janela.current?.getBoundingClientRect()
    if (!mesa || !j || j.left < -9000 || !v.ed.view.hasFocus()) return
    const r = v.ed.view.coordsAtPos(v.ed.state.selection.head), m = mesa.getBoundingClientRect()
    if (r.top < m.top + 20) mesa.scrollTop += r.top - m.top - 60; else if (r.bottom > m.bottom - 20) mesa.scrollTop += r.bottom - m.bottom + 60
    if (r.left < m.left + 10) mesa.scrollLeft += r.left - m.left - 40; else if (r.left > m.right - 20) mesa.scrollLeft += r.left - m.right + 60
  }
  const refMostrar = useRef(mostrarCursor); refMostrar.current = mostrarCursor

  // ---------- gravar no livro ----------
  const entregar = (v: Viva) => {
    if (v.espera === undefined) return
    clearTimeout(v.espera); v.espera = undefined
    if (![...vivas.current.values()].some(x => x.espera !== undefined)) aoEsperar(false)
    const html = v.ed.getHTML(), c = capAgora(livro.id, v.id)
    if (!c) return
    if (c.html !== v.ultimo && c.html !== html) { // o capítulo mudou por fora enquanto se digitava: fica o que está na tela, e a outra versão não se perde
      void guardarVersao(livro.id, c, { forcar: true })
      setConflito({ cap: v.id, titulo: c.titulo, outra: c.html, ficou: 'esta' })
    }
    v.ultimo = html
    if (c.html === html) return
    mexidos.current.add(v.id)
    editarLivro(livro.id, l => { const x = l.capitulos.find(x => x.id === v.id); if (x) x.html = html })
  }
  const refEntregar = useRef(entregar); refEntregar.current = entregar

  /** o Manuscrito, atrás desta janela, relê os capítulos mexidos: com o texto antigo, ele o gravaria de volta */
  const avisarManuscrito = () => {
    const ids = [...mexidos.current]
    mexidos.current.clear()
    if (ids.length) useApp.setState(s => { const t = { ...s.trocas }; for (const id of ids) t[id] = (t[id] ?? 0) + 1; return { trocas: t } })
  }
  useEffect(() => {
    descarregarEditores() // o que ainda esperava no Manuscrito entra antes
    const todas = () => vivas.current.forEach(v => refEntregar.current(v)), mapa = vivas.current
    descargas.add(todas)
    const soube = (id: string, cap: Capitulo, outra: Capitulo, ficou: 'esta' | 'outra') => { if (id === livro.id && mexidos.current.has(cap.id)) setConflito({ cap: cap.id, titulo: cap.titulo, outra: outra.html, ficou }) }
    aoConflito.add(soube)
    return () => { todas(); descargas.delete(todas); aoConflito.delete(soube); mapa.forEach(v => v.ed.destroy()); mapa.clear(); avisarManuscrito() }
  }, [])

  // o capítulo mudou sem ser por este editor: outra aba, outro aparelho, ou um ajuste de layout que mexe nos parágrafos
  useEffect(() => {
    for (const v of vivas.current.values()) {
      const c = capAgora(livro.id, v.id)
      if (!c) { clearTimeout(v.espera); v.ed.destroy(); v.folha.remove(); vivas.current.delete(v.id); if (refOnde.current?.cap === v.id) setOnde(null); continue }
      if (c.html === v.ultimo || v.espera !== undefined) continue // com letras à espera, a entrega é que resolve
      acertarTexto(v.ed, c.html); v.ultimo = c.html
    }
  }, [livro.capitulos])

  // ---------- notas ----------
  const abrirNota = (v: Viva, i: number) => {
    const n = notasDe(v.ed.state.doc)[i]
    if (!n) return false
    if (n.tabela) aoAvisar('Esta nota está dentro de uma tabela que veio do Word e não se edita aqui.')
    else setNota({ cap: v.id, pos: n.pos, era: n.texto, texto: n.texto })
    return true
  }
  const refAbrirNota = useRef(abrirNota); refAbrirNota.current = abrirNota
  const gravarNota = (excluir = false) => {
    const v = nota && vivas.current.get(nota.cap)
    setNota(null)
    if (!nota || !v || v.ed.isDestroyed) return
    const { state, view } = v.ed, texto = nota.texto.trim().replace(/\s*\n\s*/g, ' ')
    if (nota.pos === undefined) { if (texto) v.ed.chain().focus().insertContentAt(state.selection.to, { type: 'nota', attrs: { texto } }).run(); return }
    const no = nota.pos < state.doc.content.size ? state.doc.nodeAt(nota.pos) : null
    if (no?.type.name !== 'nota' || no.attrs.texto !== nota.era) return aoAvisar('O capítulo mudou em outra aba enquanto a nota estava aberta. Abra a nota de novo para mudá-la.')
    view.dispatch(excluir || !texto ? state.tr.delete(nota.pos, nota.pos + 1) : state.tr.setNodeMarkup(nota.pos, undefined, { ...no.attrs, texto }))
  }

  // ---------- o editor de um capítulo ----------
  const criar = (cap: Capitulo): Viva => {
    const folha = document.createElement('div'), texto = document.createElement('div'), ctx: Viva['ctx'] = { current: contexto(cap) }
    texto.className = 'texto'; folha.append(texto)
    let colando = false
    const v = { id: cap.id, folha, ctx, ultimo: cap.html, em: 0 } as unknown as Viva
    janela.current!.replaceChildren(folha)
    vestirFolha(folha, pg, comVersos(pg, cap))
    v.ed = new Editor({
      element: texto, content: cap.html, parseOptions: LEITURA,
      extensions: [...extensoes(), Corpo(() => ctx.current?.corpo), Capitular(() => !!ctx.current?.capitular, (l, f, b) => ctx.current?.cauda?.(l, f, b) ?? null), ListaNotas, Paginacao(ctx)],
      editorProps: {
        attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': `Texto de ${cap.titulo || 'capítulo sem título'}`, lang: 'pt-BR' },
        // cola só o texto: a formatação de fora não entra no livro por aqui
        handlePaste(view, ev) {
          if (colando) return false
          const t = ev.clipboardData?.getData('text/plain') ?? ''
          if (t.replace(/\r/g, '') === copiado.current && ev.clipboardData?.getData('text/html').includes('data-pm-slice')) return false
          if (t) { colando = true; try { view.pasteText(t, ev) } finally { colando = false } }
          return true
        },
        clipboardTextSerializer: fatia => (copiado.current = fatia.content.textBetween(0, fatia.content.size, '\n\n', no => (no.type.name === 'hardBreak' ? '\n' : ''))),
        handleDOMEvents: {
          // clicar no número da nota, ou na nota da lista do fim do capítulo, abre a nota
          click(view, ev) {
            const alvo = ev.target as Element | null, item = alvo?.closest?.<HTMLElement>('.notas-fim p[data-i]'), marca = alvo?.closest?.('sup[data-nota]')
            const i = item ? Number(item.dataset.i) : marca ? [...view.dom.querySelectorAll('sup[data-nota]')].indexOf(marca) : -1
            return refAbrirNota.current(v, i)
          },
        },
        handleDrop: (_v, _e, _s, movendo) => !movendo,
        handleKeyDown(view, ev) {
          if (ev.ctrlKey || ev.metaKey || ev.altKey) return false
          const o = refOnde.current
          if (o && (ev.key === 'PageDown' || ev.key === 'PageUp')) { refIr.current(o, ev.key === 'PageDown' ? 1 : -1); return true }
          if (ev.shiftKey || !view.state.selection.empty) return false
          const pos = view.state.selection.head
          if ((ev.key === 'ArrowDown' || ev.key === 'ArrowRight') && pos >= view.state.doc.content.size - 1) return refVizinho.current(v.id, 1)
          if ((ev.key === 'ArrowUp' || ev.key === 'ArrowLeft') && pos <= 1) return refVizinho.current(v.id, -1)
          return false
        },
      },
      onUpdate: () => { v.em = Date.now(); clearTimeout(v.espera); v.espera = setTimeout(() => refEntregar.current(v), PAUSA); aoEsperar(true) },
      onBlur: () => refEntregar.current(v),
      onTransaction: ({ transaction }) => {
        const o = refOnde.current
        if (o?.cap !== v.id || !v.folha.isConnected) return
        aoFormato({ negrito: v.ed.isActive('bold'), italico: v.ed.isActive('italic') })
        if (v.ed.view.hasFocus()) {
          const k = paginaDoCursor(v.ed)
          if (k !== o.k) { refOnde.current = { cap: v.id, k }; seguir.current = true; setOnde(refOnde.current) }
        }
        refAssentar.current()
        if (transaction.docChanged) setTimeout(() => { if (!v.ed.isDestroyed) refMostrar.current(v) }, 30)
      },
    })
    vivas.current.set(cap.id, v)
    nasceu()
    return v
  }
  /** Leva o editor para uma página: com `ponto`, o cursor cai onde se clicou; sem ele, no começo ou no fim do texto da página. */
  const ativar = async (o: Onde, ponto: { x: number; y: number } | 'ini' | 'fim', estender = false): Promise<Viva | null> => {
    const vez = ++pedido.current, cap = capAgora(livro.id, o.cap)
    if (!cap || !janela.current) return null
    const era = refOnde.current && vivas.current.get(refOnde.current.cap)
    if (era && era.id !== o.cap) { entregar(era); if (!era.em) { era.ed.destroy(); era.folha.remove(); vivas.current.delete(era.id) } } // o que foi mexido fica, para o desfazer
    refOnde.current = o; seguir.current = true
    flushSync(() => setOnde(o))
    let v = vivas.current.get(o.cap)
    if (!v || !v.folha.isConnected) {
      if (v) { janela.current.replaceChildren(v.folha); v.ctx.current = contexto(cap); vestirFolha(v.folha, pg, comVersos(pg, cap)); repaginar(v.ed.view) } else v = criar(cap)
      await quadro(); await quadro(); await quadro()
      if (vez !== pedido.current || v.ed.isDestroyed) return null
    }
    assentar()
    const view = v.ed.view, doc = view.state.doc
    let sel: Selection
    if (typeof ponto === 'object') {
      const j = janela.current.getBoundingClientRect(), x = Math.min(Math.max(ponto.x, j.left + (g.esq + 2) * escala), j.right - (g.dir + 2) * escala), y = Math.min(Math.max(ponto.y, j.top + 4), j.bottom - 4)
      const p = view.posAtCoords({ left: x, top: y })?.pos ?? doc.content.size, $p = doc.resolve(Math.min(p, doc.content.size))
      sel = estender ? TextSelection.between(view.state.selection.$anchor, $p) : Selection.near($p)
    } else if (ponto === 'fim') sel = Selection.atEnd(doc)
    else sel = o.k ? Selection.near(doc.resolve(inicioDe(v.ed, o.k)), 1) : Selection.atStart(doc)
    view.focus()
    view.dispatch(view.state.tr.setSelection(sel))
    if (typeof ponto !== 'object') mostrarCursor(v)
    return v
  }
  /** a posição do texto em que a página k começa */
  const inicioDe = (ed: Editor, k: number) => { const f = faixas(ed)[k - 1]; if (!f) return 0; const p = ed.view.posAtDOM(f, 0); return Math.max(p, inicioDaPagina(ed.state, p)) }
  const editavel = (i: number) => !!livro.capitulos[i] && !automatica(livro.capitulos[i])
  const vizinho = (id: string, d: 1 | -1) => {
    let i = indice(id) + d
    while (livro.capitulos[i] && !editavel(i)) i += d
    if (!livro.capitulos[i]) return false
    void ativar({ cap: livro.capitulos[i].id, k: d > 0 ? 0 : medida.caps[i].paginas - 1 }, d > 0 ? 'ini' : 'fim')
    return true
  }
  const refVizinho = useRef(vizinho); refVizinho.current = vizinho
  const irPagina = (o: Onde, d: 1 | -1) => {
    const v = vivas.current.get(o.cap), k = o.k + d
    if (v && k >= 0 && k <= faixas(v.ed).length) void ativar({ cap: o.cap, k }, 'ini'); else vizinho(o.cap, d)
  }
  const refIr = useRef(irPagina); refIr.current = irPagina

  /** o trecho de capítulo que está nesta altura da página */
  const trechos = (p: number) => naPagina(medida, p).map(({ i, k }) => ({ i, k, topo: k ? g.sup : g.sup + medida.caps[i].inicio }))
  const abrirPagina = async (p: number, ponto?: { x: number; y: number; dy: number }, estender = false): Promise<Viva | null | void> => {
    const ts = trechos(p)
    const t = ponto ? ts.filter(t => t.topo - (t.k || livro.capitulos[t.i].avulsa ? 0 : cabecaDe(pg, livro.capitulos[t.i])) <= ponto.dy).at(-1) ?? ts[0] : ts.find(t => editavel(t.i))
    if (!t) return
    if (!editavel(t.i)) return aoAvisar('O sumário e o índice são escritos pelo livro: mude os títulos ou os termos marcados, e eles se atualizam.')
    return ativar({ cap: livro.capitulos[t.i].id, k: t.k }, ponto ?? 'ini', estender && refOnde.current?.cap === livro.capitulos[t.i].id)
  }
  const tocar = (e: Toque<HTMLElement>, p: number) => {
    if (e.button || (e.target as Element).closest('input')) return
    const cx = e.currentTarget.getBoundingClientRect()
    // o que está desenhado neste ponto é uma nota? O número dela, e o capítulo de que ela é
    const alvo = e.shiftKey ? undefined : document.elementsFromPoint(e.clientX, e.clientY).map(x => x.closest<HTMLElement>('.previa-janela sup[data-nota-n], .previa-janela p[data-nota-fim="1"]')).find(Boolean)
    const num = alvo ? parseInt(alvo.dataset.notaN ?? alvo.textContent ?? '') : 0, dela = alvo?.closest<HTMLElement>('.previa-janela')?.dataset.capitulo
    const pronto = abrirPagina(p, { x: e.clientX, y: e.clientY, dy: (e.clientY - cx.top) / escala }, e.shiftKey)
    const toque = e.pointerType === 'touch'
    // a seleção que começa numa página ainda só desenhada continua com o mesmo arrasto
    const x0 = e.clientX, y0 = e.clientY
    const move = (m: PointerEvent) => {
      const o = refOnde.current, v = o && vivas.current.get(o.cap), j = janela.current?.getBoundingClientRect()
      if (toque || !v?.ed.view.hasFocus() || !j || Math.hypot(m.clientX - x0, m.clientY - y0) < 4 || m.clientX < j.left || m.clientX > j.right || m.clientY < j.top || m.clientY > j.bottom) return
      const q = v.ed.view.posAtCoords({ left: m.clientX, top: m.clientY }), st = v.ed.state
      if (q && q.pos !== st.selection.head) v.ed.view.dispatch(st.tr.setSelection(TextSelection.between(st.selection.$anchor, st.doc.resolve(q.pos))))
    }
    const solta = (f: PointerEvent) => {
      window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', solta); window.removeEventListener('pointercancel', solta)
      // a nota abre depois de soltar: antes, o fim do clique cairia já na janela dela
      if (num && f.type === 'pointerup' && Math.hypot(f.clientX - x0, f.clientY - y0) < 4) void pronto.then(v => { if (v && v.id === dela) setTimeout(() => refAbrirNota.current(v, num - 1)) })
    }
    window.addEventListener('pointermove', move); window.addEventListener('pointerup', solta); window.addEventListener('pointercancel', solta)
  }

  // ---------- junto com a prévia ----------
  const aqui = paginaDe(onde), naVista = vista.indexOf(aqui || -1)
  const marcar = () => {
    const pai = folhas()
    if (!pai) return
    const caixas: typeof titulos = []
    vista.forEach((p, i) => {
      const el = pai.children[i] as HTMLElement | undefined
      if (!el || p === null) return
      const js = [...el.querySelectorAll<HTMLElement>('.previa-janela:not(.previa-soltos)')], ativa = onde && p === aqui, minha = js.some(j => j.dataset.capitulo === onde?.cap)
      // sob o editor, o desenho do mesmo texto some; se a página ainda é a de antes da repaginação, some tudo
      for (const j of js) { j.classList.toggle('ed-sob', !!ativa && j.dataset.capitulo === onde.cap); j.classList.toggle('ed-velha', !!ativa && !minha) }
      const r0 = el.getBoundingClientRect()
      for (const j of js) for (const [campo, sel] of [['titulo', '.titulo-cap'], ['sub', '.sub-cap']] as const) {
        const t = j.querySelector<HTMLElement>(sel), r = t?.getBoundingClientRect()
        if (!t || !r || r.bottom <= j.getBoundingClientRect().top + 2 || (ativa && !minha)) continue
        t.style.visibility = 'hidden'
        caixas.push({ cap: j.dataset.capitulo!, campo, i, x: (r.left - r0.left) / escala, y: (r.top - r0.top) / escala, w: r.width / escala })
      }
    })
    const red = (v: typeof titulos) => JSON.stringify(v.map(c => ({ ...c, x: Math.round(c.x * 10), y: Math.round(c.y * 10), w: Math.round(c.w * 10) })))
    if (red(caixas) !== red(titulos)) setTitulos(caixas)
  }
  useLayoutEffect(() => { marcar(); assentar() })
  // a página, a posição do capítulo ou as cores mudaram: o editor refaz as quebras
  const capVivo = onde ? livro.capitulos[indice(onde.cap)] : undefined
  const chave = capVivo ? [chavePagina(pg), JSON.stringify(pg), medida.caps[indice(capVivo.id)]?.inicio, escala, JSON.stringify(livro.cores ?? {})].join('|') : ''
  useLayoutEffect(() => {
    const v = capVivo && vivas.current.get(capVivo.id)
    if (!v) return
    v.ctx.current = contexto(capVivo); vestirFolha(v.folha, pg, comVersos(pg, capVivo)); repaginar(v.ed.view)
  }, [chave])
  useEffect(() => { if (aqui && seguir.current) aoMostrar(aqui) }, [aqui, medida])
  // a página à vista mudou atrás do cursor: ele tem de estar na tela
  useEffect(() => { const v = onde && vivas.current.get(onde.cap); if (v && seguir.current && naVista >= 0) mostrarCursor(v) }, [aqui, naVista])
  useEffect(() => { if (onde && naVista < 0 && !janela.current?.contains(document.activeElement)) seguir.current = false }, [naVista])
  useEffect(() => { const t = setTimeout(() => { const p = [inicial, ...vista].find(p => p !== null && trechos(p).some(t => editavel(t.i))); if (p) abrirPagina(p) }); return () => clearTimeout(t) }, [])

  const passo = async (qual: 'undo' | 'redo') => {
    const pode = (v?: Viva) => !!v && !v.ed.isDestroyed && v.ed.can()[qual]()
    let v = refOnde.current ? vivas.current.get(refOnde.current.cap) : undefined
    if (!pode(v)) v = [...vivas.current.values()].filter(pode).sort((a, b) => b.em - a.em)[0]
    if (!v) return
    if (v.id !== refOnde.current?.cap || !v.folha.isConnected) await ativar({ cap: v.id, k: 0 }, 'ini')
    v.ed.chain().focus()[qual]().run()
  }
  /** o editor em que os botões da barra agem, se o cursor dele está à vista */
  const noCursor = () => {
    const v = onde ? vivas.current.get(onde.cap) : undefined
    if (v && !v.ed.isDestroyed && naVista >= 0 && !document.activeElement?.closest('.ed-tit')) return v
    aoAvisar('Clique antes no texto do capítulo, no lugar que você quer mudar.')
  }
  useImperativeHandle(ref, () => ({
    negrito: () => { noCursor()?.ed.chain().focus().toggleBold().run() }, italico: () => { noCursor()?.ed.chain().focus().toggleItalic().run() },
    nota: () => { const v = noCursor(); if (v) setNota({ cap: v.id, era: '', texto: '' }) }, desfazer: () => void passo('undo'), refazer: () => void passo('redo'), marcar,
  }))

  const usarOutra = () => {
    if (!conflito) return
    const c = capAgora(livro.id, conflito.cap)
    vivas.current.forEach(entregar)
    if (c) { void guardarVersao(livro.id, c, { forcar: true }); mexidos.current.add(c.id); editarLivro(livro.id, l => { const x = l.capitulos.find(x => x.id === conflito.cap); if (x) x.html = conflito.outra }) }
    setConflito(null)
  }

  // a janela do editor: da altura em que o texto do capítulo começa nesta página até o pé, ou até o capítulo seguinte
  const ts = onde && aqui ? trechos(aqui) : [], n = ts.findIndex(t => livro.capitulos[t.i].id === onde?.cap), prox = n >= 0 ? ts[n + 1] : undefined
  const topo = onde && !onde.k && capVivo ? g.sup + (medida.caps[indice(onde.cap)]?.inicio ?? 0) : g.sup
  const pe = prox ? prox.topo - (livro.capitulos[prox.i].avulsa ? 0 : cabecaDe(pg, livro.capitulos[prox.i])) : g.sup + g.util
  const desloc = aqui ? (margensDe(aqui, pg).esq - pg.esq) * PX_MM : 0
  const vivo = onde ? vivas.current.get(onde.cap) : undefined
  const nada = (p: number) => !trechos(p).some(t => editavel(t.i))
  return (
    <>
      <div className="ed-camada">
        {vista.map((p, i) => p !== null && (
          <div key={i} className={'ed-folha' + (p === aqui ? ' ativa' : '') + (nada(p) && p !== aqui ? ' automatica' : '')} style={{ left: i * (g.W + VAO_DUPLA), width: g.W, height: g.H }} onMouseDown={e => { if (!(e.target as Element).closest('input')) e.preventDefault() }} onPointerDown={e => tocar(e, p)}>
            {p !== aqui && !nada(p) && <button className="ed-entrar" onClick={e => { if (!e.detail) abrirPagina(p) }}>Editar o texto da página {p}</button>}
          </div>
        ))}
        {titulos.map(t => {
          const c = livro.capitulos[indice(t.cap)]
          if (!c || (t.campo === 'sub' && !c.sub)) return null
          const grava = (valor: string) => { editarLivro(livro.id, l => { const x = l.capitulos.find(x => x.id === t.cap); if (!x) return; if (t.campo === 'titulo') x.titulo = valor; else if (valor) x.sub = valor; else delete x.sub }) }
          return (
            <div key={t.cap + t.campo} className="folha paginada ed-tit" style={{ ...estiloFolha(pg), ...variaveisCor(corDaPagina(livro.cores, t.cap, 0)), paddingTop: 0, paddingLeft: 0, paddingRight: 0, left: t.i * (g.W + VAO_DUPLA) + t.x, top: t.y, width: t.w }}>
              <div className="cabeca-cap">
                <CampoTitulo classe={t.campo === 'titulo' ? 'titulo-cap' : 'sub-cap'} valor={/* o campo mostraria os espaços repetidos que a página impressa junta */ (t.campo === 'titulo' ? c.coresTit?.length ? c.titulo : c.titulo.replace(/\s{2,}/g, ' ') : c.sub) ?? ''} cores={t.campo === 'titulo' ? c.coresTit : c.coresSub} estilo={t.campo === 'titulo' ? estiloTitulo(c.tit) : undefined} aoCor={() => {}}
                  aria-label={t.campo === 'titulo' ? 'Título do capítulo' : 'Linha abaixo do título do capítulo'} onChange={e => grava(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); void ativar({ cap: t.cap, k: 0 }, 'ini') } }} />
              </div>
            </div>
          )
        })}
        <div ref={janela} className="ed-janela" onPointerDownCapture={e => e.stopPropagation()} style={naVista < 0 ? { left: -99999, top: 0, width: g.W, height: g.util } : { left: naVista * (g.W + VAO_DUPLA), top: topo, width: g.W, height: Math.max(0, pe - topo), '--ed-desloc': desloc + 'px' } as React.CSSProperties} />
      </div>
      {vivo && !vivo.ed.isDestroyed && <Palavras key={vivo.id} editor={vivo.ed} livroId={livro.id} livre={naVista >= 0 && !nota} mesa={() => janela.current?.closest('.diag-mesa')} />}
      {nota && (
        <Modal titulo={nota.pos === undefined ? 'Nova nota' : 'Editar a nota'} onClose={() => setNota(null)}>
          <label>Texto da nota<textarea autoFocus rows={4} value={nota.texto} onChange={e => setNota({ ...nota, texto: e.target.value })} /></label>
          <p className="dica">O número entra no texto, onde está o cursor, e a nota sai no fim do capítulo, numerada na ordem em que aparece. No Word, vira nota de rodapé. Para destacar um trecho da nota, escreva *assim* (itálico) ou **assim** (negrito).</p>
          <div className="rodape">{nota.pos !== undefined && <button className="link perigo" onClick={() => gravarNota(true)}>Excluir a nota</button>}<button onClick={() => setNota(null)}>Cancelar</button><button className="primario" disabled={!nota.texto.trim()} onClick={() => gravarNota()}>Salvar</button></div>
        </Modal>
      )}
      {conflito && avisos && createPortal(
        <div className="ed-conflito aviso" role="alert">
          <span><strong>“{conflito.titulo || 'Sem título'}” também foi mudado em outra aba ou aparelho.</strong> {conflito.ficou === 'esta' ? 'Ficou o texto que você escreveu aqui.' : 'Ficou o texto de lá, que é mais recente.'} O outro está guardado no Histórico do capítulo.</span>
          <button onClick={usarOutra}>{conflito.ficou === 'esta' ? 'Usar o de lá' : 'Usar o meu'}</button><button onClick={() => setConflito(null)}>Manter assim</button>
        </div>, avisos)}
    </>
  )
})
export default EdicaoDireta

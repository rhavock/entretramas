// O lado do navegador dos testes de exportação: gera os arquivos com o mesmo código do site e diz onde a prévia mostra
// cada letra. Quem compara é o outro lado (exportacao.test.ts).
import '@fontsource/literata/400.css'
import '@fontsource/literata/400-italic.css'
import '@fontsource/literata/700.css'
import '@fontsource/eb-garamond/400.css'
import '@fontsource/eb-garamond/700.css'
import '../src/estilo.css'
import { Editor } from '@tiptap/core'
import { foraDaPagina, recuoComum, soltarMedidas, soltarNoLivro, voltarSoltos } from '../src/diagramacao'
import { NodeSelection } from '@tiptap/pm/state'
import { preparar } from '../src/fidelidade'
import { Capitular, extensoes } from '../src/formato'
import { tabsEmRecuo } from '../src/busca'
import { desenharPagina, medirLivro, fontesProntas, montar, palavrasPartidas } from '../src/medir'
import { caudaCapitular, completar, estiloFolha, geoDe, paginaDe } from '../src/pagina'
import { comoNaPagina, Corpo } from '../src/corpo'
import { gerarDocx, modoDocx } from '../src/exportar'
import { importarDocx } from '../src/docx'
import { paginaDoModelo } from '../src/diagramacao'
import { useApp } from '../src/store'
import { Paginacao, type Contexto } from '../src/paginar'
import type { Livro } from '../src/types'
import { provasBeta } from './naPaginaBeta'
import { ajustadoDepois, comEstilo, ESTILOS, meusEstilos, semEstilo, sugeridos, visualDe, type OpcoesEstilo } from '../src/estilos'
import { provasEdicao } from './naPaginaEdicao'
import { provasIlus } from './naPaginaIlus'
import { provasMapa } from './naPaginaMapa'
import { provasCapa } from './naPaginaCapa'
import { provasAbas } from './naPaginaAbas'
import { aplicarEfeito, caixaAtual, criarTexto, duplicarCaixa, moverCamada, mudarCaixa, mudarLetra, restaurarTexto } from '../src/efeitosTexto'

const base64 = async (b: Blob) => { const v = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
/** O livro como fica guardado: o texto passa antes pelo editor, que é quem escreve o estilo de cada elemento. */
const livroDe = (html: string, mais: Partial<Livro> = {}): Livro => ({
  id: 'prova', titulo: 'Prova', autor: 'Autor', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [],
  capitulos: [{ id: 'c1', titulo: 'Um', html: provas.ida(html), avulsa: true }], ...mais,
})
const PT = 0.75

/** Um editor de verdade, com as mesmas extensões do site, dentro de uma folha. */
function editorCom(html: string) {
  const folha = document.createElement('div')
  folha.className = 'folha'; folha.style.cssText = 'position:relative;width:560px;padding:40px'
  const texto = document.createElement('div')
  texto.className = 'texto'; folha.append(texto); document.body.append(folha)
  const editor = new Editor({ element: texto, extensions: extensoes(), content: html })
  return { editor, fim: () => { editor.destroy(); folha.remove() } }
}
const quadro = () => new Promise(r => setTimeout(r, 60))
const noTexto = (e: Editor, t: string) => { let p = 1; e.state.doc.descendants((n, pos) => { if (n.isText && n.text!.includes(t)) p = pos + 1 + n.text!.indexOf(t) }); e.commands.setTextSelection(p) }

const provas = {
  ...provasCapa, ...provasAbas, ...provasBeta, ...provasIlus, ...provasMapa, ...provasEdicao,
  /** O arquivo pronto, com o veredito da conferência que o autor vê antes de baixar. */
  async exportar(formato: 'pdf' | 'docx' | 'epub', html: string, mais?: Partial<Livro>, grafica = false) {
    const r = await preparar(formato, livroDe(html, mais), { capa: true, sangria: grafica, grafica, modo: 'novo' })
    return { arquivo: await base64(r.blob), erros: r.erros, avisos: r.avisos, paginas: r.paginas ?? 0, itens: r.itens ?? null, nome: r.nome, resumo: r.resumo }
  },
  /** Aplicar e desfazer um estilo com um perfil de impressão em uso: a folha é a do perfil, antes e depois. */
  comPerfil(html: string, mais: Partial<Livro>, estilo: string) {
    const l = livroDe(html, mais), com = comEstilo(l, ESTILOS.find(e => e.id === estilo)!, { tamanho: false, ajustes: false }), sem = semEstilo({ ...com, pagina: { ...paginaDe(com), esq: 23 } })
    return { com: paginaDe(com), sem: paginaDe(sem), era: paginaDe(l) }
  },

  /** Onde a prévia mostra cada letra curvada e cada palavra reta, em pontos, a partir do canto de cima da página. */
  async previa(html: string, mais?: Partial<Livro>) {
    const livro = livroDe(html, mais), m = (await medirLivro(livro))!, folhas = []
    for (let p = 1; p <= m.total; p++) {
      const el = desenharPagina(livro, m, p, false)
      el.style.position = 'absolute'; el.style.left = '0'; el.style.top = '0'
      document.body.append(el)
      const o = el.getBoundingClientRect(), dentro = (y: number) => y >= o.top && y <= o.bottom
      const letras = [...el.querySelectorAll<SVGTextElement>('.cx-curva text')].filter(t => getComputedStyle(t).visibility !== 'hidden').map(t => { const c = t.getScreenCTM()!; return { t: t.textContent!, x: (c.e - o.left) * PT, y: (c.f - o.top) * PT, ang: Math.atan2(c.b, c.a) * 180 / Math.PI, dentro: dentro(c.f) } }).filter(l => l.dentro)
      const palavras: { t: string; cx: number; cy: number; giro: number; meia: number }[] = []
      const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), faixa = document.createRange()
      for (let n: Node | null; (n = tw.nextNode());) {
        const pai = n.parentElement!, cx = pai.closest<HTMLElement>('[data-caixa]')
        if (pai.closest('svg, .curvada, .previa-margem') || getComputedStyle(pai).visibility === 'hidden') continue
        for (const w of n.textContent!.matchAll(/\S+/g)) {
          faixa.setStart(n, w.index); faixa.setEnd(n, w.index + w[0].length)
          const r = faixa.getBoundingClientRect()
          if (!dentro((r.top + r.bottom) / 2)) continue
          const giro = cx?.style.transform ?? ''
          if (cx) cx.style.transform = 'none'
          const larg = faixa.getBoundingClientRect().width
          if (cx) cx.style.transform = giro
          palavras.push({ t: w[0], cx: ((r.left + r.right) / 2 - o.left) * PT, cy: ((r.top + r.bottom) / 2 - o.top) * PT, giro: Number(cx?.dataset.giro) || 0, meia: larg / 2 * PT })
        }
      }
      folhas.push({ letras, palavras, W: o.width * PT, H: o.height * PT })
      el.remove()
    }
    return folhas
  },

  /**
   * Onde o editor mostra cada elemento fixado na folha, com as páginas desenhadas uma abaixo da outra: a página e a
   * distância ao alto do texto dela, em pontos. É o que o autor vê enquanto arrasta, e é o que os arquivos têm de repetir.
   */
  async noEditor(html: string) {
    const pg = paginaDe(livroDe('')), g = geoDe(pg), folha = document.createElement('div'), texto = document.createElement('div')
    folha.className = 'folha paginada'
    for (const [k, v] of Object.entries(estiloFolha(pg))) if (k.startsWith('--')) folha.style.setProperty(k, String(v)); else (folha.style as any)[k] = typeof v === 'number' ? v + 'px' : v
    texto.className = 'texto'; folha.append(texto); document.body.append(folha)
    const margem = () => ({ numero: '', lado: 'centro' as const, cabeca: '' }), ctx = { current: { geo: g, inicio: 0, viuvas: pg.viuvas, margem, onde: 'rodape', aoPaginar() {} } as Contexto }
    const editor = new Editor({ element: texto, extensions: [...extensoes(), Paginacao(ctx)], content: html })
    for (let i = 0; i < 12; i++) await quadro()
    const topos = [texto.getBoundingClientRect().top, ...[...texto.querySelectorAll('.pg-quebra:not(.final)')].map(f => f.getBoundingClientRect().bottom)]
    const r = [...texto.querySelectorAll<HTMLElement>('[data-ancora=pagina]')].map(e => { const y = e.getBoundingClientRect().top; let k = 0; while (k + 1 < topos.length && topos[k + 1] - g.sup <= y) k++; return { k, y: (y - topos[k]) * PT } })
    editor.destroy(); folha.remove()
    return { paginas: topos.length, soltos: r, sup: g.sup * PT, passo: g.H + 24 }
  },

  /** As folhas do editor depois de cada mudança de formatação: quantas quebras há e a altura da tira de páginas. */
  async folhasAoFormatar(paragrafos: number) {
    const pg = paginaDe(livroDe('')), g = geoDe(pg), folha = document.createElement('div'), texto = document.createElement('div')
    folha.className = 'folha paginada'
    for (const [k, v] of Object.entries(estiloFolha(pg))) if (k.startsWith('--')) folha.style.setProperty(k, String(v)); else (folha.style as any)[k] = typeof v === 'number' ? v + 'px' : v
    texto.className = 'texto'; folha.append(texto); document.body.append(folha)
    const margem = () => ({ numero: '', lado: 'centro' as const, cabeca: '' }), ctx = { current: { geo: g, inicio: 0, viuvas: pg.viuvas, margem, onde: 'rodape', aoPaginar() {} } as Contexto }
    const editor = new Editor({ element: texto, extensions: [...extensoes(), Paginacao(ctx)], content: '<p>Uma linha curta.</p>'.repeat(paragrafos) })
    const ver = async () => { for (let i = 0; i < 6; i++) await quadro(); return { quebras: texto.querySelectorAll('.pg-quebra').length, finais: texto.querySelectorAll('.pg-quebra.final').length, altura: Math.round(folha.offsetHeight) } }
    const r = [await ver()]
    editor.commands.selectAll()
    // nada disto muda a altura do texto: a conta das páginas dá sempre o mesmo resultado
    for (const at of [{ alinha: 'left' }, { alinha: 'right' }, { recuo: 1 }, { recuo: null, alinha: null }]) { editor.commands.updateAttributes('paragraph', at); r.push(await ver()) }
    editor.destroy(); folha.remove()
    return { r, folha: Math.round(g.H) }
  },

  /** Diagramar tira dos parágrafos as medidas do Word; o que o autor arrumou à parte fica; desfazer devolve tudo. */
  soltar(html: string, tudo: boolean) {
    const l = livroDe(html), original = (l.capitulos[0].avulsa = undefined, l.capitulos[0].html), fora = foraDaPagina(l), comum = recuoComum(l)
    const s = soltarNoLivro(l, h => soltarMedidas(h, tudo ? true : comum === null ? [] : [comum], true))
    const solto = l.capitulos[0].html, foraDepois = foraDaPagina(l)
    voltarSoltos(l, s)
    return { fora, comum, solto, foraDepois, voltou: l.capitulos[0].html === original }
  },

  /** Cada parágrafo como sai na medição (a da prévia e do PDF): recuo da primeira linha e das outras, em centímetros, alinhamento e espaço. */
  recuos(html: string, pagina: Partial<Livro['pagina']> = {}) {
    const pg = completar(pagina), { raiz, desmontar } = montar({ id: 'c', titulo: 'Um', html: provas.ida(html) }, pg, 1), base = raiz.getBoundingClientRect().left
    const r = [...raiz.children].map(e => {
      const cs = getComputedStyle(e), f = document.createRange(); f.selectNodeContents(e)
      const linhas = new Map<number, number>()
      for (const q of f.getClientRects()) if (q.width > 0.5) { const y = Math.round(q.top / 4); linhas.set(y, Math.min(linhas.get(y) ?? 1e9, q.left)) }
      const xs = [...linhas].sort((a, b) => a[0] - b[0]).map(l => Math.round((l[1] - base) / 96 * 2.54 * 100) / 100)
      return { tag: e.tagName, t: e.textContent!, recuo: xs[0] ?? 0, demais: [...new Set(xs.slice(1))], alinha: cs.textAlign, antes: parseFloat(cs.paddingTop) * PT, depois: parseFloat(cs.paddingBottom) * PT }
    })
    desmontar(); return r
  },
  /** O mesmo no editor, ligando e desligando sem recarregar; e o que ele grava, que não pode mudar. */
  async recuoNoEditor(html: string, semPrimeiro = false) {
    const folha = document.createElement('div'), texto = document.createElement('div')
    folha.className = 'folha paginada'; folha.style.width = '500px'; texto.className = 'texto'; folha.append(texto); document.body.append(folha)
    const pg = (auto: boolean) => { for (const [k, v] of Object.entries(estiloFolha(completar({ corpoAuto: auto })))) if (k.startsWith('--')) folha.style.setProperty(k, String(v)) }
    let ligado = false
    const editor = new Editor({ element: texto, extensions: [...extensoes(), Corpo(() => (ligado ? { semPrimeiro } : null))], content: html, parseOptions: { preserveWhitespace: 'full' } })
    const ver = () => [...editor.view.dom.children].map(e => { const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT); let x = 0; for (let n; (n = w.nextNode());) { const f = document.createRange(), m = /\S/.exec((n as Text).data); if (!m) continue; f.setStart(n, m.index); f.setEnd(n, m.index + 1); x = f.getBoundingClientRect().left - e.getBoundingClientRect().left; break } return Math.round(x / 96 * 2.54 * 100) / 100 })
    const por = async (v: boolean) => { ligado = v; pg(v); editor.view.dispatch(editor.state.tr.setMeta('x', 1)); await quadro(); return ver() }
    const antes = editor.getHTML(), r = { antes: await por(false), ligado: await por(true), depois: await por(false), igual: false }
    r.igual = editor.getHTML() === antes
    editor.destroy(); folha.remove(); return r
  },
  naPagina: (html: string, pagina: Partial<Livro['pagina']>, avulsa = false) => comoNaPagina(html, completar(pagina), { avulsa }),
  modelo: (pagina: Partial<Livro['pagina']>, m: 'romance' | 'naoficcao' | 'poesia' | 'edital') => paginaDoModelo({ ...livroDe(''), pagina: completar(pagina) }, m),
  tabs: (html: string, recuo: number) => { const uma = tabsEmRecuo(html, recuo); return { ida: html, uma, duas: tabsEmRecuo(uma, recuo), antiga: tabsEmRecuo(html, recuo, true) } },
  /** A capitular na prévia (a do PDF) e no editor: onde a letra está, e quanto cada linha do texto se afasta da margem, em pontos. */
  async capitular(letra: string, pagina: Partial<Livro['pagina']>) {
    const pg = completar(pagina), html = `<p>${letra}${'uando aqueles olhos se voltaram para mim eu soube que era o fim '.repeat(8)}</p>`
    await fontesProntas({ ...livroDe(''), pagina: pg })
    const ver = (raiz: HTMLElement) => {
      const cap = raiz.querySelector<HTMLElement>('.capitular')!, o = raiz.getBoundingClientRect(), f = document.createRange()
      f.selectNodeContents(cap); const q = f.getBoundingClientRect(), xs = new Map<number, number>()
      f.selectNodeContents(raiz.querySelector('p')!); f.setStartAfter(cap)
      for (const r of f.getClientRects()) if (r.width > 1) { const y = Math.round((r.top - o.top) / 4); xs.set(y, Math.min(xs.get(y) ?? 1e9, r.left - o.left)) }
      return { desce: cap.classList.contains('desce'), y: (q.top - o.top) * PT, direita: (q.right - o.left) * PT, linhas: [...xs].sort((a, b) => a[0] - b[0]).map(l => l[1] * PT) }
    }
    const m = montar({ id: 'c', titulo: 'Um', html }, pg, 1), previa = ver(m.raiz); m.desmontar()
    const folha = document.createElement('div'), texto = document.createElement('div')
    folha.className = 'folha paginada'; folha.style.width = '500px'; for (const [k, v] of Object.entries(estiloFolha(pg))) if (k.startsWith('--')) folha.style.setProperty(k, String(v))
    texto.className = 'texto'; folha.append(texto); document.body.append(folha)
    const editor = new Editor({ element: texto, extensions: [...extensoes(), Capitular(() => true, (l, f, b) => caudaCapitular(l, pg, f, b))], content: html })
    await quadro(); const noEditor = ver(editor.view.dom); editor.destroy(); folha.remove()
    return { previa, editor: noEditor }
  },

  // ---------- estilos editoriais ----------
  partidas: (l: Partial<Livro>) => palavrasPartidas(livroDe('', l)),
  catalogo: () => ESTILOS.map(e => ({ ...e, pagina: completar(e.pagina as never) })),
  sugestao: (g: string) => sugeridos(g),
  /** O livro com o estilo, o que foi escrito depois e o que sobra ao desfazer. */
  estilo(livro: Partial<Livro>, id: string, o: OpcoesEstilo, escreverDepois = '') {
    const l = livroDe('', livro), antes = JSON.stringify(l)
    l.capitulos = l.capitulos.map(c => ({ ...c, html: provas.ida(c.html) }))
    const era = structuredClone(l), com = comEstilo(l, ESTILOS.find(e => e.id === id)!, o), intacto = JSON.stringify(l) === JSON.stringify(era)
    const escrito = structuredClone(com)
    if (escreverDepois) escrito.capitulos[0].html += escreverDepois
    return { antes, era, com, intacto, voltou: semEstilo(escrito), ajustado: ajustadoDepois(com), mexido: ajustadoDepois({ ...com, pagina: { ...com.pagina!, corpoRecuo: 1.3 } }) }
  },
  async paginasCom(livro: Partial<Livro>, id: string, tamanho: boolean) { const l = comEstilo(livroDe('', livro), ESTILOS.find(e => e.id === id)!, { tamanho, ajustes: true }); return (await medirLivro(l))!.total },
  /** O visual de um livro cheio de coisas do autor, guardado e aplicado a outro. */
  meuEstilo(livro: Partial<Livro>, outro: Partial<Livro>) {
    const l = livroDe('', livro), e = { id: 'm1', versao: 1, nome: 'Sombra de Abaddon', criadoEm: 1, pagina: visualDe(paginaDe(l)) }
    l.estilos = [e]
    const st = useApp.getState(), a = st.criarLivro({ titulo: 'dono' }), b = st.criarLivro({ titulo: 'fica' })
    st.editarLivro(a, x => { x.estilos = [e] }); st.excluirLivro(a)
    const depois = meusEstilos(useApp.getState().livros).map(x => x.nome)
    st.excluirLivro(b)
    return { e, achados: meusEstilos([l, livroDe('')]).map(x => x.nome), no: comEstilo(livroDe('', outro), e, { tamanho: false, ajustes: true }), depois }
  },

  /** Um manuscrito que sai em Word, volta importado e é exportado de novo. */
  async importado(html: string) {
    const docx = await gerarDocx(livroDe('', { capitulos: [{ id: 'c1', titulo: 'Um', html: provas.ida(html) }] }), false), { capitulos, pagina } = await importarDocx(docx.blob, 'x.docx')
    const { criarLivro, inserirLivro } = useApp.getState(), pega = (id: string) => useApp.getState().livros.find(l => l.id === id)!
    const novo = pega(criarLivro({})), imp = pega(criarLivro({ capitulos, pagina: completar(pagina) }))
    inserirLivro(livroDe('', { id: 'antigo', pagina: completar({ recuo: 0.8 }) }))
    return { novo: novo.pagina!, imp: imp.pagina!, antigo: useApp.getState().livros.find(l => l.titulo === 'Prova')!.pagina!, html: imp.capitulos.map(c => c.html), naPagina: imp.capitulos.map(c => comoNaPagina(c.html, imp.pagina!, c)), modo: await modoDocx(imp) }
  },

  /** O que o manuscrito guarda, depois de passar pelo editor. */
  ida(html: string): string { const { editor, fim } = editorCom(html); const r = editor.getHTML(); fim(); return r },

  /** A vida de um elemento: aplicar, mudar, duplicar, desfazer, restaurar. Devolve o que havia em cada ponto. */
  async vida() {
    const original = '<p>Antes.</p><p data-alinha="center" style="text-align: center;">Era <strong>uma</strong> <span style="font-size: 20pt;">vez</span></p><p>Depois.</p>'
    const { editor, fim } = editorCom(original)
    const v: Record<string, any> = { original: editor.getHTML() }
    noTexto(editor, 'uma')
    v.aplicou = aplicarEfeito(editor)
    await quadro()
    const dom = () => editor.view.nodeDOM(caixaAtual(editor.state)!.pos) as HTMLElement
    v.aplicado = editor.getHTML(); v.texto = editor.getText({ blockSeparator: '|' }); v.desenhadas = dom().querySelectorAll('.cx-curva text').length
    mudarCaixa(editor, { curva: -60, espaco: 2, giro: 15 })
    v.mudado = { ...caixaAtual(editor.state)!.no.attrs, origem: undefined }; v.giroNaTela = dom().style.transform
    editor.commands.undo(); await quadro()
    v.desfeito = editor.state.doc.child(1).type.name + ':' + editor.getText({ blockSeparator: '|' })
    editor.commands.redo(); editor.commands.setNodeSelection(9)
    duplicarCaixa(editor)
    mudarCaixa(editor, { curva: 90 })
    v.curvas = [...editor.view.dom.querySelectorAll<HTMLElement>('[data-caixa]')].map(e => e.dataset.curva)
    editor.commands.deleteSelection()
    editor.commands.setNodeSelection(9)
    mudarLetra(editor, { fontSize: '30pt', color: '#7a1f24' })
    v.letra = editor.getHTML()
    v.restaurou = restaurarTexto(editor); v.restaurado = editor.getHTML()
    fim()
    return v
  },

  /** Volta ao texto original depois de o conteúdo ter mudado: o texto de agora é que vale. */
  async restaurarMudado() {
    const { editor, fim } = editorCom('<p data-alinha="right" style="text-align: right;"><span style="font-size: 20pt;">Título antigo</span></p>')
    noTexto(editor, 'antigo'); aplicarEfeito(editor)
    const c = caixaAtual(editor.state)!
    editor.view.dispatch(editor.state.tr.insertText('Título novo e maior', c.pos + 2, c.pos + c.no.nodeSize - 2))
    editor.commands.setNodeSelection(0); mudarLetra(editor, { fontSize: '40pt' })
    restaurarTexto(editor)
    const r = editor.getHTML(); fim(); return r
  },

  /** A curva redesenhada quando se escreve, quando a caixa estreita e quando o texto não cabe. */
  async aoVivo() {
    const { editor, fim } = editorCom('<p>Base.</p>')
    criarTexto(editor); await quadro()
    const dom = editor.view.dom.querySelector<HTMLElement>('[data-caixa]')!, lidas = () => [...dom.querySelectorAll('.cx-curva text')].map(t => t.textContent).join('')
    const v: Record<string, any> = { novo: lidas(), escrevendo: dom.classList.contains('editando') }
    editor.commands.insertContent('Olá, mundo'); await quadro()
    v.escrito = lidas(); v.cabe = !dom.classList.contains('excede')
    editor.commands.insertContent(' comprido demais para caber numa curva deste tamanho, com muitas palavras a mais'); await quadro()
    v.passou = dom.classList.contains('excede')
    editor.commands.setNodeSelection(caixaAtual(editor.state)!.pos); mudarCaixa(editor, { curva: null }); await quadro()
    v.reto = !dom.querySelector('.cx-curva') && !dom.classList.contains('curvada'); v.textoFica = dom.textContent!.includes('comprido demais')
    fim()
    return v
  },

  camadas() {
    const { editor, fim } = editorCom(['A', 'B', 'C'].map(t => `<div data-caixa="" data-ancora="pagina" data-x="0" data-y="0"><div class="cx-dentro"><p>${t}</p></div></div>`).join('') + '<p>x</p>')
    const ordem = () => { const v: [string, number, number][] = []; editor.state.doc.forEach((n, p) => { if (n.type.name === 'caixaTexto') v.push([n.textContent, n.attrs.ordem ?? 0, p]) }); return v.sort((a, b) => a[1] - b[1] || a[2] - b[2]).map(x => x[0]).join('') }
    const r = [ordem()]
    for (const g of ['avancar', 'frente', 'recuar', 'tras'] as const) { moverCamada(editor, 0, g); r.push(ordem()) }
    r.push(String(moverCamada(editor, 0, 'recuar', true)), String(editor.state.selection instanceof NodeSelection))
    fim(); return r
  },
  tamanhoDaFolha() { const p = paginaDe(livroDe('')); return { largura: p.largura, altura: p.altura } },
}
export type Provas = typeof provas
;(window as unknown as { provas: Provas }).provas = provas

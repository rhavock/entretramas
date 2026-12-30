// O lado do navegador dos testes da edição direta: a janela Diagramar de verdade, com o teclado e o mouse do navegador.
import { createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { flushSync } from 'react-dom'
import { get, setMany } from 'idb-keyval'
import JSZip from 'jszip'
import Diagramar from '../src/Diagramar'
import { preparar } from '../src/fidelidade'
import { canonizar } from '../src/formato'
import { medirLivro } from '../src/medir'
import { completar } from '../src/pagina'
import { salvarJa, useApp } from '../src/store'
import type { Capitulo, Livro, Pagina } from '../src/types'

const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
async function ate<T>(f: () => T | null | undefined | false, o: string, t = 8000): Promise<T> { for (const fim = Date.now() + t; ;) { const v = f(); if (v) return v; if (Date.now() > fim) throw new Error('não aconteceu: ' + o); await espera(25) } }
const FRASE = 'a chuva desceu a ladeira a noite inteira, e ninguém na casa quis abrir a janela para ver o que batia no portão do quintal.'
const paragrafos = (n: number, nome: string) => Array.from({ length: n }, (_, i) => `<p>${nome} ${i + 1}: ${FRASE} — Obrigada — disse ela.</p>`).join('')
const botao = (t: string) => [...document.querySelectorAll<HTMLButtonElement>('.diagramar-tela button')].find(b => b.textContent!.trim() === t || b.getAttribute('aria-label') === t)!
let n = 0, sobra: (() => void) | null = null

async function abrir(caps: Partial<Capitulo>[], pagina: Partial<Pagina> = {}, mais: Partial<Livro> = {}) {
  sobra?.() // uma prova que parou no meio não atrapalha a seguinte
  if (!useApp.getState().pronto) await useApp.getState().iniciar()
  const id = 'edicao' + ++n + Date.now(), html = canonizar(caps.map(c => c.html ?? '<p></p>'))
  useApp.getState().inserirLivro({
    id, titulo: 'Prova', autor: 'Autor', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [],
    pagina: completar({ largura: 140, altura: 210, corpoAuto: true, ...pagina }), ...mais, capitulos: caps.map((c, i) => ({ id: 'c' + i, titulo: 'Título ' + (i + 1), ...c, html: html[i] })),
  } as Livro)
  await salvarJa()
  const div = document.createElement('div'); document.body.append(div)
  const raiz = createRoot(div)
  let aberta = true
  const Casca = () => { const l = useApp(s => s.livros.find(l => l.id === id)!); return createElement(Diagramar, { livro: l, onClose: () => { aberta = false } }) }
  flushSync(() => raiz.render(createElement(Casca)))
  await ate(() => document.querySelector('.pagina-previa .texto'), 'a prévia')
  const v = {
    id, livro: () => useApp.getState().livros.find(l => l.id === id)!, html: (i = 0) => v.livro().capitulos[i].html, aberta: () => aberta,
    editor: () => document.querySelector<HTMLElement>('.ed-janela .ProseMirror')!, pagina: () => Number(document.querySelector<HTMLInputElement>('.diag-barra input')!.value), estado: () => document.querySelector('.diag-estado')?.textContent ?? '',
    async editar() { botao('Editar texto').click(); await ate(() => document.activeElement?.closest('.ed-janela'), 'o cursor no texto'); await espera(80) },
    async irPara(p: number) { const i = document.querySelector<HTMLInputElement>('.diag-barra input')!; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(i, String(p)); i.dispatchEvent(new Event('input', { bubbles: true })); await espera(300) },
    /** o ponto da tela em que está um trecho, na página desenhada ou no editor, se ele estiver à vista */
    lugar(t: string, depois = 0) {
      for (const j of document.querySelectorAll<HTMLElement>('.diag-folhas .previa-janela:not(.ed-sob, .ed-velha), .ed-janela')) {
        const q = j.getBoundingClientRect(), tw = document.createTreeWalker(j, NodeFilter.SHOW_TEXT)
        for (let x: Node | null; (x = tw.nextNode());) { const k = x.textContent!.indexOf(t); if (k < 0) continue; const r = document.createRange(); r.setStart(x, k + depois); r.setEnd(x, k + depois + 1); const c = r.getClientRects()[0]; if (c && c.top >= q.top - 2 && c.bottom <= q.bottom + 2) return { x: c.left + 0.5, y: (c.top + c.bottom) / 2, w: c.width, h: c.height, alto: c.top } }
      }
      return null
    },
    /** um clique na página ainda só desenhada: o cursor vai para antes daquela letra */
    async clicar(t: string, depois = 0) {
      let l = v.lugar(t, depois); if (!l) throw new Error('fora da vista: ' + t)
      const m = document.querySelector('.diag-mesa')!, q = m.getBoundingClientRect()
      if (l.y > q.bottom - 30 || l.y < q.top + 30) { m.scrollTop += l.y - (q.top + q.bottom) / 2; await espera(30); l = v.lugar(t, depois)! }
      const el = document.elementFromPoint(l.x, l.y)!
      if (el.closest('.ed-janela')) { const p = (v.editor() as any).editor.view.posAtCoords({ left: l.x, top: l.y }).pos; (v.editor() as any).editor.chain().focus().setTextSelection(p).run() }
      else { el.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: l.x, clientY: l.y, button: 0, pointerType: 'mouse' })); window.dispatchEvent(new PointerEvent('pointerup')) }
      await espera(250)
    },
    escrever(t: string) { document.execCommand('insertText', false, t) },
    tecla(key: string, mais = {}) { document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...mais })) },
    async pausa() { await espera(60); await ate(() => !/Salvando/.test(v.estado()), 'salvar'); await espera(350) },
    cursorAVista() { const s = getSelection()!, j = document.querySelector('.ed-janela')!.getBoundingClientRect(), r = s.getRangeAt(0).getClientRects()[0] ?? (v.editor() as any).editor.view.coordsAtPos((v.editor() as any).editor.state.selection.head); return j.left > -1000 && r.top >= j.top - 3 && r.bottom <= j.bottom + 3 },
    fim() { sobra = null; flushSync(() => raiz.unmount()); div.remove() },
  }
  sobra = v.fim
  return v
}
const texto = (h: string) => h.replace(/<[^>]+>/g, '')

export const provasEdicao = {
  /** entrar, clicar, escrever, concluir */
  async edBasico() {
    const v = await abrir([{ html: paragrafos(30, 'Um') }, { html: '<p>Fim.</p>' }]), antes = v.html(), r: Record<string, unknown> = {}
    r.comeca = !document.querySelector('.ed-camada')
    await v.editar(); r.semMudar = v.html() === antes
    await v.clicar('ninguém', 0); v.escrever('quase '); await espera(60)
    r.naPagina = !!v.lugar('quase ninguém'); r.salvando = v.estado()
    await v.pausa(); r.estado = v.estado(); r.gravou = v.html().split('quase ninguém').length - 1; r.so = v.html().replace('quase ', '') === antes
    r.guardado = (await get('entretramas:estado')).livros.find((l: Livro) => l.id === v.id).capitulos[0].html === v.html()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await espera(400)
    r.saiu = !document.querySelector('.ed-camada') && v.aberta(); r.previa = !!v.lugar('quase ninguém')
    const trocas = useApp.getState().trocas.c0; r.manuscritoRele = trocas > 0
    v.fim(); return r
  },
  /** o texto do editor cai em cima do desenhado, em toda página, com margem espelhada e em qualquer zoom */
  async edEncaixe() {
    const out: string[] = []
    for (const [dupla, zoom, pg] of [[true, 0, { esq: 25, dir: 15 }], [false, 1.25, { esq: 25, dir: 15 }], [false, 0.5, { capNova: false }]] as const) {
      const v = await abrir([{ html: paragrafos(24, 'Um').replace('disse ela.</p>', 'disse ela.<sup data-nota="No fim."></sup></p>').replace('noite', 'noite<sup data-nota="Uma nota que ocupa mais de uma linha no fim do capítulo, para ver se a lista cai no mesmo lugar."></sup>') }, { html: paragrafos(20, 'Dois') }], pg as Partial<Pagina>)
      botao(dupla ? 'Página dupla' : 'Uma página').click()
      const z = document.querySelector<HTMLSelectElement>('[aria-label="Zoom da prévia"]')!; Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(z, String(zoom)); z.dispatchEvent(new Event('change', { bubbles: true })); await espera(200)
      for (const p of [1, 2, 3, 4, 5]) {
        await v.irPara(p)
        const alvo = ['Um', 'Dois'].flatMap(q => Array.from({ length: 24 }, (_, i) => `${q} ${i + 1}: a chuva`)).filter(t => v.lugar(t)).at(-1)
        if (!alvo) { out.push(`${p}: nada à vista`); continue }
        const rel = () => { const l = v.lugar(alvo), q = document.querySelector('.diag-folhas')!.getBoundingClientRect(); const k = q.height / 793.7; return l && { x: (l.x - q.left) / k, alto: (l.alto - q.top) / k } }, d = rel()!
        if (!document.querySelector('.ed-camada')) { await v.editar() }
        if (v.pagina() !== p) await v.irPara(p)
        await v.clicar(alvo, 0)
        const e = rel(), st = (v.editor() as any).editor.state, dep = st.doc.textBetween(st.selection.head, Math.min(st.doc.content.size, st.selection.head + alvo.length))
        if (!e || Math.abs(e.x - d.x) > 1.2 || Math.abs(e.alto - d.alto) > 1.2) out.push(`${dupla} ${zoom} p${p} ${alvo}: ${JSON.stringify([d, e])}`)
        if (dep !== alvo) out.push(`${dupla} ${zoom} p${p}: cursor em "${dep}"`)
        botao('Concluir edição').click(); await espera(300)
      }
      v.fim()
    }
    return out
  },
  /** o parágrafo atravessa a página: continua um só, e o cursor vai junto quando o texto empurra */
  async edPaginas() {
    const v = await abrir([{ html: paragrafos(40, 'Um') + '<hr><h2>Parte</h2>' + paragrafos(3, 'Resto') }]), r: Record<string, unknown> = {}, conta = (h: string) => (h.match(/<(p|h2|hr)\b/g) ?? []).length, antes = v.html(), blocos = conta(antes)
    botao('Uma página').click()
    // sem margem de manobra: escreve no último parágrafo da página 2, que continua na 3
    await v.irPara(2); await v.editar()
    const ed = () => (v.editor() as any).editor, faixa = () => document.querySelectorAll<HTMLElement>('.ed-janela .pg-quebra:not(.final)')
    r.partido = [...faixa()].some(f => f.classList.contains('na-linha'))
    const nl = [...faixa()].findIndex(f => f.classList.contains('na-linha')), pos = ed().view.posAtDOM(faixa()[nl], 0)
    ed().chain().focus().setTextSelection(pos + 3).run(); await espera(200)
    r.continuacao = v.pagina() === nl + 2; v.escrever('ZZZ'); await v.pausa()
    r.umSo = conta(v.html()) === blocos; r.so = v.html().replace('ZZZ', '') === antes; r.vista1 = v.cursorAVista()
    // agora empurra o cursor para a página seguinte
    ed().chain().focus().setTextSelection(pos - 6).run(); await espera(200); r.volta = v.pagina() === nl + 1
    for (let i = 0; i < 14; i++) { v.escrever('palavras a mais '); await espera(20) }
    await v.pausa(); await espera(300)
    r.seguiu = v.pagina() === nl + 2; r.vista2 = v.cursorAVista(); r.foco = !!document.activeElement?.closest('.ed-janela')
    r.nada = texto(v.html()).replace('ZZZ', '').replaceAll('palavras a mais ', '') === texto(antes)
    // desfaz tudo: volta letra por letra
    for (let i = 0; i < 20; i++) ed().commands.undo()
    await v.pausa(); r.desfez = v.html() === antes
    for (let i = 0; i < 20; i++) ed().commands.redo()
    await v.pausa(); r.refez = texto(v.html()).includes('ZZZ') && texto(v.html()).split('palavras a mais ').length === 15
    // a prévia e a medida oficial dizem o mesmo
    r.total = Number(/de (\d+)/.exec(document.querySelector('.diag-barra')!.textContent!)![1]) === (await medirLivro(v.livro(), undefined, true))!.total
    v.fim(); return r
  },
  /** do fim ao começo do livro com o cursor parado no fim: a página nova nasce com ele */
  async edPaginaNova() {
    const v = await abrir([{ html: '<p>Começo.</p>' }]), r: Record<string, unknown> = {}
    await v.editar(); (v.editor() as any).editor.commands.focus('end')
    for (let i = 0; i < 12; i++) { v.escrever(FRASE + ' ' + FRASE + ' ' + FRASE); (v.editor() as any).editor.commands.splitBlock(); await espera(40) }
    await v.pausa(); await espera(300)
    r.paginas = v.pagina() > 1; r.vista = v.cursorAVista(); r.paragrafos = (v.html().match(/<p\b/g) ?? []).length; r.capitulos = v.livro().capitulos.length
    v.fim(); return r
  },
  /** colar traz só o texto; título e linha abaixo dele se corrigem na página; o sumário não */
  async edColarETitulo() {
    const v = await abrir([{ peca: 'sumario', avulsa: true, html: '<h2>Sumário</h2>' }, { html: '<p>Texto <strong>forte</strong> aqui.</p>', titulo: 'Titlo errado', sub: 'Autor' }]), r: Record<string, unknown> = {}
    await v.irPara(2); await v.editar()
    const dt = new DataTransfer(); dt.setData('text/html', '<p style="color:red"><u>colado</u></p><script>1</script>'); dt.setData('text/plain', 'colado\ne mais')
    await v.clicar('Texto ', 0); v.editor().dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); await v.pausa()
    r.html = v.html(1)
    const t = document.querySelector<HTMLInputElement>('.ed-tit input.titulo-cap')!, d = document.querySelector('.pagina-previa .titulo-cap')!.getBoundingClientRect(), e = t.getBoundingClientRect()
    r.encaixa = Math.abs(d.left - e.left) < 1 && Math.abs(d.top - e.top) < 1 && Math.abs(d.width - e.width) < 1
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(t, 'Título certo'); t.dispatchEvent(new Event('input', { bubbles: true })); await espera(500)
    r.titulo = v.livro().capitulos[1].titulo; await v.irPara(1); r.sumario = !!v.lugar('Título certo')
    const era = v.html(0); await v.clicar('Título certo'); r.recusa = document.querySelector('.diag-previa > .aviso')?.textContent; r.intacto = v.html(0) === era
    v.fim(); return r
  },
  /** outra aba muda o mesmo capítulo, e depois outro */
  async edConflito() {
    const v = await abrir([{ html: '<p>Primeiro texto.</p>' }, { html: '<p>Segundo texto.</p>' }]), r: Record<string, unknown> = {}
    /** o que a outra aba faz: lê o registro, muda e grava com uma marca nova */
    const outra = async (i: number, html: string, em: number) => { const s = structuredClone(await get('entretramas:estado')), l = s.livros.find((l: Livro) => l.id === v.id); l.capitulos[i].html = html; l.capitulos[i].em = em; l.atualizadoEm = em; await setMany([['entretramas:estado', s], ['entretramas:vez', 'outra' + Math.random()]]) }
    await v.editar(); await v.clicar('texto', 0)
    await outra(1, '<p>Segundo da outra aba.</p>', Date.now()); v.escrever('meu '); await v.pausa()
    r.semConflito = [v.html(0), v.html(1), !!document.querySelector('.ed-conflito')]
    await v.clicar('texto', 0)
    await outra(0, '<p>Escrito na outra aba.</p>', Date.now() + 60000); v.escrever('novo '); await v.pausa(); await espera(200)
    r.aviso = document.querySelector('.ed-conflito')?.textContent; r.ficou = v.html(0); r.naTela = texto(v.editor().innerHTML)
    ;[...document.querySelectorAll<HTMLButtonElement>('.ed-conflito button')].find(b => b.textContent === 'Usar o meu')!.click(); await v.pausa()
    r.meu = v.html(0); r.naTela2 = texto(v.editor().innerHTML); r.sumiu = !document.querySelector('.ed-conflito')
    v.fim(); return r
  },
  /** não deu para gravar: avisa, guarda o que foi escrito e tenta de novo */
  async edFalha() {
    const v = await abrir([{ html: '<p>Texto que fica.</p>' }]), r: Record<string, unknown> = {}
    await v.editar(); await v.clicar('que', 0)
    const era = IDBObjectStore.prototype.put
    IDBObjectStore.prototype.put = function () { throw new Error('disco cheio') }
    try { v.escrever('sempre '); await ate(() => /Falha ao salvar/.test(v.estado()), 'o aviso de falha'); r.fica = [v.html(), texto(v.editor().innerHTML)] } finally { IDBObjectStore.prototype.put = era }
    botao('Tentar de novo').click(); await ate(() => /salvas no manuscrito/.test(v.estado()), 'a nova tentativa')
    r.guardado = (await get('entretramas:estado')).livros.find((l: Livro) => l.id === v.id).capitulos[0].html
    v.fim(); return r
  },
  /** negrito, itálico e notas pela barra, e o que eles viram no livro e nos arquivos */
  async edFormato() {
    const v = await abrir([{ html: '<p>Um trecho simples aqui.</p>' + paragrafos(20, 'Um') }, { html: '<p>Outro.</p>' }]), r: Record<string, unknown> = {}, h = () => v.html().split('</p>')[0]
    const ed = () => (v.editor() as any).editor, sel = (t: string) => { let p = 0; ed().state.doc.descendants((no: any, q: number) => { if (!p && no.isText && no.text.includes(t)) p = q + no.text.indexOf(t) }); ed().chain().focus().setTextSelection({ from: p, to: p + t.length }).run() }
    const janela = () => document.querySelector<HTMLTextAreaElement>('.modal textarea'), area = (t: string) => { const a = janela()!; Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(a, t); a.dispatchEvent(new Event('input', { bubbles: true })) }
    const naJanela = async (t: string) => { await espera(30); [...janela()!.closest('.modal')!.querySelectorAll('button')].find(b => b.textContent === t)!.click(); await espera(250) }
    await v.editar(); sel('trecho'); botao('Negrito').click(); await espera(50); r.aceso = botao('Negrito').getAttribute('aria-pressed') + '/' + botao('Itálico').getAttribute('aria-pressed')
    sel('simples'); await espera(30); r.apagado = botao('Negrito').getAttribute('aria-pressed'); botao('Itálico').click(); await v.pausa(); r.marcas = h()
    // nota nova, no fim da seleção; o cursor volta ao texto
    ed().commands.setTextSelection(ed().state.selection.to); botao('Nota').click(); await ate(janela, 'a janela da nota'); area('Primeira *nota*'); await naJanela('Salvar'); await v.pausa()
    r.nota = h(); r.volta = !!document.activeElement?.closest('.ed-janela'); r.lista = document.querySelector('.ed-janela .notas-fim')?.textContent
    // cortar e colar aqui dentro mantém o negrito e a nota
    const sup = () => document.querySelector<HTMLElement>('.ed-janela sup[data-nota]')!, dt = new DataTransfer(), era = h()
    ed().commands.setTextSelection({ from: 1, to: ed().state.doc.firstChild.nodeSize - 1 })
    v.editor().dispatchEvent(new ClipboardEvent('cut', { clipboardData: dt, bubbles: true, cancelable: true })); r.cortou = !v.editor().querySelector('sup[data-nota]')
    v.editor().dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); await v.pausa(); r.colou = h() === era || [era, h()]
    // Esc fecha só a nota; clicar no número a abre
    sup().click(); await ate(janela, 'a nota pelo número'); r.abriu = janela()!.value
    janela()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await espera(150); r.esc = !janela() && !!document.querySelector('.ed-camada')
    // pelo desenho da página, com o editor em outro capítulo
    await v.irPara(1)
    botao('Concluir edição').click(); await espera(300); await v.irPara(99); await v.editar(); await v.irPara(1)
    const d = await ate(() => document.querySelector('.diag-folhas .previa-janela:not(.ed-sob, .ed-velha) sup[data-nota-n]'), 'a nota desenhada'), q = d.getBoundingClientRect(), x = q.left + q.width / 2, y = q.top + q.height / 2
    r.outro = texto(v.editor().textContent!).startsWith('Outro')
    document.elementFromPoint(x, y)!.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, clientX: x, clientY: y, button: 0, pointerType: 'mouse' })); window.dispatchEvent(new PointerEvent('pointerup', { clientX: x, clientY: y }))
    await ate(janela, 'a nota pelo desenho'); r.desenho = janela()!.value; area('Mudada'); await naJanela('Salvar'); await v.pausa(); r.mudada = h()
    r.total = Number(/de (\d+)/.exec(document.querySelector('.diag-barra')!.textContent!)![1]) === (await medirLivro(v.livro(), undefined, true))!.total
    const l = v.livro(), op = { capa: false, sangria: false, grafica: false, modo: 'novo' as const }, z = await JSZip.loadAsync((await preparar('docx', l, op)).blob)
    r.docx = (await z.file('word/footnotes.xml')!.async('string')).includes('Mudada')
    r.epub = /<strong>trecho<\/strong>[^]*<em>simples<\/em>[^]*Mudada/.test(await (await JSZip.loadAsync((await preparar('epub', l, op)).blob)).file('OEBPS/cap1.xhtml')!.async('string'))
    r.pdf = (await preparar('pdf', l, op)).erros
    sup().click(); await ate(janela, 'a nota outra vez'); await naJanela('Excluir a nota'); await v.pausa(); r.excluida = h(); botao('Desfazer no texto').click(); await v.pausa(); r.desfeita = h().includes('Mudada')
    v.fim(); return r
  },
  /** a Biblioteca Lexical sobre a página: abre na palavra, troca só ela, desfaz, e o Esc e o Tab são dela enquanto está aberta */
  async edLexico() {
    const v = await abrir([{ html: '<p>Um <strong><em>medo</em></strong> antigo, e o medo voltou.</p>' + paragrafos(20, 'Um') }, { html: '<p>Outro medo aqui.</p>' }]), r: Record<string, unknown> = {}, h = () => v.html().split('</p>')[0]
    const ed = () => (v.editor() as any).editor, q = <T extends Element>(s: string) => document.querySelector<T>(s), barra = () => q('.lex-barra'), janela = () => q('.lex-janela')
    const sel = async (t: string, vez = 0) => { const ps: number[] = []; ed().state.doc.descendants((no: any, p: number) => { if (no.isText) for (let k = no.text.indexOf(t); k >= 0; k = no.text.indexOf(t, k + 1)) ps.push(p + k) }); ed().chain().focus().setTextSelection(ps[vez]).run(); await espera(40); ed().chain().focus().setTextSelection({ from: ps[vez], to: ps[vez] + t.length }).run(); await espera(60) }
    const aba = (t: string) => [...document.querySelectorAll<HTMLButtonElement>('.lex-barra button')].find(b => b.textContent === t)!.click()
    const troca = (t: string) => ate(() => [...document.querySelectorAll<HTMLButtonElement>('.lex-lista .troca')].find(b => b.querySelector('strong')!.textContent === t), 'a opção ' + t, 15000)
    await v.editar(); r.semSelecao = !barra(); const antes = h()
    await sel('medo'); r.barra = !!barra()
    const b = barra()!.getBoundingClientRect(), p = v.lugar('medo')!; r.perto = b.top >= p.alto + p.h - 2 && b.top - p.alto < 60
    // Esc na barra fecha só a barra
    v.tecla('Escape'); await espera(60); r.escBarra = !barra() && !!q('.ed-camada') && v.aberta()
    // Shift+F7 abre pela tecla; o Tab fica nela, e Esc fecha só ela
    v.tecla('F7', { shiftKey: true }); await ate(janela, 'a janela'); await espera(80)
    r.focoDentro = !!document.activeElement?.closest('.lex-janela'); v.tecla('Tab'); r.tab = !!document.activeElement?.closest('.lex-janela')
    v.tecla('Escape'); await espera(80); r.escJanela = !janela() && !!q('.ed-camada') && v.aberta() && !!document.activeElement?.closest('.ed-janela'); r.intacto = v.html().startsWith(antes)
    // troca só aquela ocorrência, com a formatação dela, e grava no manuscrito
    await sel('medo'); aba('Sinônimos'); (await troca('pavor')).click(); await v.pausa(); r.trocou = h(); r.foco = !!document.activeElement?.closest('.ed-janela')
    ;[...document.querySelectorAll<HTMLButtonElement>('.lex-feita button')][0].click(); await v.pausa(); r.desfez = h() === antes
    // o gênero muda: pergunta antes de mexer no que está em volta
    await sel('medo', 1); aba('Sinônimos'); (await troca('apreensão')).click(); await ate(() => q('.lex-acerto'), 'a pergunta da concordância'); r.pergunta = h() === antes
    ;[...document.querySelectorAll<HTMLButtonElement>('.lex-acerto button')].find(x => x.textContent === 'Trocar e ajustar')!.click(); await v.pausa(); r.ajustou = h()
    botao('Desfazer no texto').click(); await v.pausa(); r.desfezTudo = h() === antes
    // com a página fora da vista, a barra não fica solta na tela; e acompanha o editor no outro capítulo
    await sel('medo'); await v.irPara(99); r.foraDaVista = !barra()
    await v.clicar('Outro'); await sel('medo'); r.outroCap = !!barra(); aba('Antônimos'); await troca('coragem'); r.antonimo = true
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })); await espera(80)
    v.tecla('Escape'); await espera(300); r.saiu = !q('.ed-camada') && !barra() && !janela() && v.aberta()
    v.fim(); return r
  },
  /** nota ou figura na ponta do parágrafo não pode apagar o texto dele; o parágrafo só de figura continua sem altura de linha */
  async edPontas() {
    const f = '<img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="20" height="20">', n = '<sup data-nota="x"></sup>'
    const v = await abrir([{ html: ['texto' + n, n + 'texto', '<strong>texto' + n + '</strong>', 'texto ' + f, f + ' texto', 'texto', f].map(h => `<p>${h}</p>`).join('') }])
    await v.editar(); const r = [...v.editor().children].filter(e => e.tagName === 'P').map(p => parseFloat(getComputedStyle(p).fontSize) > 5)
    // só a figura; escrever ao lado dela devolve a letra ao parágrafo
    ;(v.editor() as any).editor.commands.focus('end'); v.escrever('a'); await espera(50); r.push(parseFloat(getComputedStyle([...v.editor().children].filter(e => e.tagName === 'P').at(-1)!).fontSize) > 5)
    v.fim(); return r
  },
  /** exporta o que acabou de ser digitado, sem esperar a pausa; no modo leitura não há edição; mexer no layout não muda o texto */
  async edSaidas() {
    const v = await abrir([{ html: paragrafos(6, 'Um') }]), r: Record<string, unknown> = {}
    await v.editar(); await v.clicar('chuva', 0); v.escrever('XPTO '); await espera(20); await salvarJa()
    const l = v.livro(), op = { capa: true, sangria: false, grafica: false, modo: 'novo' as const }
    r.docx = (await (await JSZip.loadAsync((await preparar('docx', l, op)).blob)).file('word/document.xml')!.async('string')).includes('XPTO')
    r.epub = (await (await JSZip.loadAsync((await preparar('epub', l, op)).blob)).file('OEBPS/cap1.xhtml')!.async('string')).includes('XPTO')
    r.pdf = (await preparar('pdf', l, op)).erros
    const antes = v.html()
    useApp.getState().editarLivro(v.id, x => { x.pagina = { ...x.pagina!, tamanho: 15, esq: 30, corpoRecuo: 1 } }); await espera(500)
    r.layout = v.html() === antes; r.cursorFica = !!document.activeElement?.closest('.ed-janela'); v.escrever('!'); await v.pausa(); r.aindaEscreve = v.html() !== antes && v.cursorAVista()
    useApp.getState().editarLivro(v.id, x => { x.somenteLeitura = true }); await espera(300)
    r.semBotao = !botao('Editar texto'); r.semEditor = !document.querySelector('.ed-camada')
    v.fim(); return r
  },
}


// O lado do navegador dos testes da sala: a obra congelada pelo autor é reaberta como o leitor a recebe.
import { conferirCapitulos, conferirDesenho, textoDoBloco, trechoDe } from '../src/betaRegras'
import { desenharPagina, medirLivro } from '../src/medir'
import { congelarObra, fonteCongelada, limparHtml, ObraAberta } from '../src/obraBeta'
import Paginas, { selecaoNasPaginas, type MaoDasPaginas } from '../src/PaginasBeta'
import { createElement, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { mapear } from '../src/textoDoDom'
import type { Livro } from '../src/types'

const inteiro = (l: Partial<Livro>): Livro => ({ id: 'b', titulo: '', autor: '', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [], capitulos: [], ...l })
/** passa pelo mesmo que a rede e o serviço fazem: vira texto, volta e é conferida */
const reabrir = async (l: Livro, ids: string[] | null = null) => {
  const o = await congelarObra(l, ids), capitulos = conferirCapitulos(JSON.parse(JSON.stringify(o.capitulos))), desenho = conferirDesenho(JSON.parse(JSON.stringify(o.desenho)))!
  return { o, aberta: (await ObraAberta.abrir(fonteCongelada({ ...o, capitulos, desenho })))! }
}
/** o lugar de cada letra visível, figura e margem de uma página */
function lugares(el: HTMLElement) {
  document.body.append(el); el.style.position = 'absolute'; el.style.left = '0'; el.style.top = '0'
  const o = el.getBoundingClientRect(), out: string[] = [], r = document.createRange(), tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT)
  for (let n: Node | null; (n = tw.nextNode());) {
    const j = n.parentElement!.closest('.previa-janela')?.getBoundingClientRect() ?? o, cs = getComputedStyle(n.parentElement!)
    for (let i = 0; i < n.textContent!.length; i++) { r.setStart(n, i); r.setEnd(n, i + 1); const c = r.getClientRects()[0]; if (c && c.width && (c.top + c.bottom) / 2 > j.top && (c.top + c.bottom) / 2 < j.bottom) out.push(`${n.textContent![i]} ${(c.left - o.left).toFixed(1)} ${(c.top - o.top).toFixed(1)} ${cs.color} ${cs.fontFamily.split(',')[0]} ${cs.fontSize}`) }
  }
  for (const im of el.querySelectorAll('img, svg')) { const c = im.getBoundingClientRect(); out.push(`figura ${c.left - o.left | 0} ${c.top - o.top | 0} ${c.width | 0} ${c.height | 0}`) }
  out.push('papel ' + getComputedStyle(el).backgroundColor + ' ' + o.width + ' ' + o.height)
  el.remove()
  return out
}
const quadro = (ms = 60) => new Promise(r => setTimeout(r, ms))
const ate = async (f: () => unknown) => { for (let i = 0; i < 100; i++) { if (f()) return; await quadro() } throw new Error('não chegou') }

export const provasBeta = {
  async fidelidadeBeta(l: Partial<Livro>) {
    const livro = inteiro(l), { o, aberta } = await reabrir(livro), m = (await medirLivro(livro, () => true, true))!, lido = await aberta.com(aberta.medidas.map(x => x.id))
    const diferentes: string[] = []
    let iguais = 0, blocos = true
    if (aberta.paginas.length !== m.total) diferentes.push(`páginas: autor ${m.total}, leitor ${aberta.paginas.length}`)
    for (let p = 1; p <= m.total; p++) {
      const a = lugares(desenharPagina(livro, m, p, false)), el = desenharPagina(lido, aberta.medida, p, false)
      for (const j of el.querySelectorAll<HTMLElement>('.previa-janela[data-capitulo]')) blocos &&= JSON.stringify(mapear(j.querySelector('.ProseMirror')!).map(v => v.bloco)) === JSON.stringify(o.capitulos.find(c => c.id === j.dataset.capitulo)!.blocos)
      const b = lugares(el)
      a.forEach((x, i) => { if (x === b[i]) iguais++; else if (diferentes.length < 8) diferentes.push(`p. ${p}: “${x}” × “${b[i]}”`) })
      if (a.length !== b.length) diferentes.push(`p. ${p}: ${a.length} × ${b.length} posições`)
    }
    return { paginas: m.total, iguais, diferentes, blocos }
  },
  async selecaoBeta(l: Partial<Livro>) {
    const { o, aberta } = await reabrir(inteiro(l)), blocos = o.capitulos.find(c => c.id === 'c1')!.blocos, casa = document.createElement('div')
    casa.style.cssText = 'position:fixed;inset:0;height:900px;width:1000px'; document.body.append(casa)
    localStorage.setItem('entretramas:beta:zoom', '0.8')
    const mao = createRef<MaoDasPaginas>(), raiz = createRoot(casa), mostrar = (marcas: any[]) => raiz.render(createElement(Paginas, { obra: aberta, marcas, rotulo: 'x', mao, aoTocar: () => {} }))
    mostrar([])
    const janela = (p: number) => casa.querySelector<HTMLElement>(`.pg-fila[data-p="${p}"] .previa-janela[data-capitulo=c1]`), i = aberta.medidas.find(x => x.id === 'c1')!.pagina
    // só as páginas perto da tela existem: vai-se até o capítulo, como faz quem lê
    await ate(() => mao.current); await mao.current!.ir('c1'); await ate(() => janela(i) && janela(i + 1)); await quadro()
    const s = getSelection()!, texto = (p: number, t: string) => { const tw = document.createTreeWalker(janela(p)!, NodeFilter.SHOW_TEXT), out: Text[] = []; for (let n; (n = tw.nextNode());) if (n.textContent!.includes(t)) out.push(n as Text); return out }
    const ler = () => { const e = selecaoNasPaginas(casa); if (!e || e === 'misto') throw new Error('sem seleção'); return { ...e.trecho, texto: trechoDe(blocos, e.trecho.bloco, e.trecho.ini, e.trecho.blocoFim, e.trecho.fim) } }
    // a mesma frase existe em todos os parágrafos: vale a do quinto
    const pagDo5 = (await aberta.ondeEsta('c1', 4, textoDoBloco(blocos[4]).length - 5))!.pagina, no = texto(pagDo5, 'Era noite.')[4], k = no.data.lastIndexOf('Era noite.')
    s.setBaseAndExtent(no, k, no, k + 10)
    const repetida = ler()
    // do meio da primeira página ao começo da segunda: cada uma tem a sua cópia do capítulo
    const p1 = i, ini = texto(p1, 'chama')[0], fimNo = [...texto(p1 + 1, 'ninguém')].find(n => { const r = n.parentElement!.getBoundingClientRect(), j = janela(p1 + 1)!.getBoundingClientRect(); return r.top > j.top && r.bottom < j.bottom })!
    s.setBaseAndExtent(ini, 2, fimNo, 4)
    const entre: any = ler()
    mostrar([{ id: 'm', cap: 'c1', ...entre }]); await quadro(120)
    // o risco cobre exatamente as letras escolhidas: a primeira e a última caem nas pontas dele
    const riscos = [...casa.querySelectorAll<HTMLElement>('.pg-riscos i')].map(r => r.getBoundingClientRect()), r = document.createRange()
    r.setStart(ini, 2); r.setEnd(ini, 3); const a = r.getClientRects()[0]; r.setStart(fimNo, 3); r.setEnd(fimNo, 4); const z = r.getClientRects()[0]
    entre.igualAoRiscado = Math.abs(Math.min(...riscos.filter(x => Math.abs(x.top - a.top) < 3).map(x => x.left)) - a.left) < 1.5 && Math.abs(Math.max(...riscos.filter(x => Math.abs(x.top - z.top) < 3).map(x => x.right)) - z.right) < 1.5
    // escolher tudo o que há na cópia da página devolve só o que se vê nela
    s.selectAllChildren(janela(p1)!.querySelector('.ProseMirror')!)
    const so = ler(), escondido = so.blocoFim < blocos.length - 1
    const alvo = { bloco: 12, ini: 40 }, esperado = (await aberta.ondeEsta('c1', alvo.bloco, alvo.ini))!.pagina
    let onde = 0
    for (let p = i; p < i + aberta.medidas.find(x => x.id === 'c1')!.paginas; p++) {
      const el = desenharPagina(await aberta.com(['c1']), aberta.medida, p, false); document.body.append(el)
      const j = el.querySelector<HTMLElement>('.previa-janela[data-capitulo=c1]')
      if (j) { const v = mapear(j.querySelector('.ProseMirror')!)[alvo.bloco], f = v.fios.find(f => alvo.ini >= f.ini && alvo.ini < f.ini + f.n)!; r.setStart(f.no, f.de + alvo.ini - f.ini); r.setEnd(f.no, f.de + alvo.ini - f.ini + 1); const c = r.getClientRects()[0], q = j.getBoundingClientRect(), y = (c.top + c.bottom) / 2; if (y > q.top && y < q.bottom) onde = p }
      el.remove()
    }
    raiz.unmount(); casa.remove(); localStorage.removeItem('entretramas:beta:zoom')
    return { repetida, entre, escondido, onde, esperada: esperado }
  },
  async limpezaBeta() {
    ;(window as any).pego = false
    const html = limparHtml('<p onclick="pego=true" style="background:url(https://x.y/z)">a <strong>fica</strong></p><img src="https://x.y/p.png" onerror="pego=true"><img src=x onerror="window.pego=true"><script>pego=true</script><iframe src="https://x"></iframe><a href="javascript:pego=true">b</a><svg><script>pego=true</script></svg><math><mtext><style><img src=x onerror=pego=true></style></mtext></math><div style="position:fixed;top:0">c</div><style>p{background:url(https://x)}</style>', () => 'https://fora/x.png')
    const d = document.createElement('div'); d.innerHTML = html; document.body.append(d); await quadro(150); d.remove()
    const o = new ObraAberta(fonteCongelada({ capitulos: [], desenho: {} as any, medidas: [], imagens: {}, avisos: [] }), { pagina: { fonte: 'x"; background: url(https://a)', largura: '10px;background:url(x)', abertura: { ornamento: 'proprio', emblema: 'https://fora/e.png' } }, cores: {}, titulo: '', autor: '', total: 1, trocadas: [] }, [])
    return { html, chamou: (window as any).pego, pagina: { fonte: o.pagina.fonte, largura: o.pagina.largura, emblema: o.pagina.abertura.emblema } }
  },
}

// O lado do navegador dos testes da capa: desenha com o mesmo código do site e devolve cores e diferenças.
import { capaDe, capaPadrao, capaSvg, larguraAberta, medidasDe, medidasFrente, renderizar, validar, type Nota } from '../src/capa'
import { paginaDe } from '../src/pagina'
import type { Capa, Livro } from '../src/types'

const PAGINAS = 300, PX = 4
const livroDe = (capa: Partial<Capa>): Livro => {
  const l: Livro = { id: 'capa', titulo: 'O Farol', autor: 'Ana Luz', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [], capitulos: [{ id: 'c1', titulo: 'Um', html: '<p>x</p>' }] }
  return { ...l, capa: { ...capaPadrao(l), paginas: PAGINAS, ...capa } }
}
const dados = (c: HTMLCanvasElement) => c.getContext('2d')!.getImageData(0, 0, c.width, c.height)
/** diferença entre dois desenhos (0 a 255): a média, a do pior quadrado de 4 mm e, para tramas mais finas que o ponto, a do tom médio de cada quadrado */
function diferenca(a: ImageData, b: ImageData) {
  const L = PX * 4, blocos = new Map<string, [number, number, number]>()
  let soma = 0
  for (let y = 0; y < a.height; y++) for (let x = 0; x < a.width; x++) {
    const i = (y * a.width + x) * 4, t = (a.data[i] + a.data[i + 1] + a.data[i + 2] - b.data[i] - b.data[i + 1] - b.data[i + 2]) / 3, d = (Math.abs(a.data[i] - b.data[i]) + Math.abs(a.data[i + 1] - b.data[i + 1]) + Math.abs(a.data[i + 2] - b.data[i + 2])) / 3
    soma += d
    const k = `${Math.floor(x / L)},${Math.floor(y / L)}`, q = blocos.get(k) ?? [0, 0, 0]
    q[0] += d; q[1]++; q[2] += t; blocos.set(k, q)
  }
  const v = [...blocos.values()].filter(q => q[1] >= L * L / 2)
  return { media: soma / (a.width * a.height), pior: Math.max(...v.map(q => q[0] / q[1])), tom: Math.max(...v.map(q => Math.abs(q[2] / q[1]))) }
}

export const provasCapa = {
  medidasCapa(capa: Partial<Capa>) { const l = livroDe(capa), m = medidasDe(l, PAGINAS, 5), p = paginaDe(l); return { ...m, largura: p.largura, altura: p.altura, total: larguraAberta(m) } },
  /** a cor média num quadrado de 3 mm em volta de cada ponto, em mm */
  async coresCapa(capa: Partial<Capa>, modo: 'frente' | 'aberta', pontos: [number, number][]) {
    const l = livroDe(capa), cv = await renderizar(l, modo === 'aberta' ? medidasDe(l, PAGINAS, 5) : medidasFrente(l), modo, PX), g = cv.getContext('2d')!
    return pontos.map(([x, y]) => { const d = g.getImageData(Math.round((x - 1.5) * PX), Math.round((y - 1.5) * PX), PX * 3, PX * 3).data, s = [0, 0, 0]; for (let i = 0; i < d.length; i++) if (i % 4 < 3) s[i % 4] += d[i]; return s.map(v => v / (d.length / 4)) })
  },
  /** a frente sozinha contra a mesma frente recortada da capa aberta */
  async frenteContraAberta(capa: Partial<Capa>) {
    const l = livroDe(capa), m = medidasDe(l, PAGINAS, 5), so = await renderizar(l, medidasFrente(l), 'frente', PX), aberta = await renderizar(l, m, 'aberta', PX)
    const corte = document.createElement('canvas'); corte.width = so.width; corte.height = so.height
    corte.getContext('2d')!.drawImage(aberta, -(m.sangria + m.orelha + m.larg + m.lombada) * PX, -m.sangria * PX)
    return diferenca(dados(so), dados(corte))
  },
  /** o SVG exportado contra a prévia */
  async svgContraPrevia(capa: Partial<Capa>) {
    const l = livroDe(capa), cv = await renderizar(l, medidasDe(l, PAGINAS, 5), 'aberta', PX), r = await capaSvg(l, PAGINAS), texto = await r.blob.text()
    const url = URL.createObjectURL(new Blob([texto], { type: 'image/svg+xml' })), i = new Image()
    await new Promise((ok, erro) => { i.onload = ok; i.onerror = () => erro(new Error('SVG inválido')); i.src = url })
    const o = document.createElement('canvas'); o.width = cv.width; o.height = cv.height
    // dentro de uma imagem, a fonte embutida só vale depois de um primeiro desenho
    o.getContext('2d')!.drawImage(i, 0, 0, o.width, o.height)
    if (r.textos) { await new Promise(ok => setTimeout(ok, 400)); o.getContext('2d')!.drawImage(i, 0, 0, o.width, o.height) }
    URL.revokeObjectURL(url)
    return { ...diferenca(dados(cv), dados(o)), imagens: r.imagens, degrades: (texto.match(/<(linear|radial)Gradient/g) ?? []).length, texturas: (texto.match(/<pattern/g) ?? []).length }
  },
  /** o que muda na capa aberta quando se troca `a` por `b`: o retângulo mexido, em mm, ou nada */
  async ondeMuda(a: Partial<Capa>, b: Partial<Capa>) {
    const [x, y] = [dados(await renderizar(livroDe(a), medidasDe(livroDe(a), PAGINAS, 5), 'aberta', PX)), dados(await renderizar(livroDe(b), medidasDe(livroDe(b), PAGINAS, 5), 'aberta', PX))]
    let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1
    for (let i = 0; i < x.data.length; i += 4) if (Math.abs(x.data[i] - y.data[i]) + Math.abs(x.data[i + 1] - y.data[i + 1]) + Math.abs(x.data[i + 2] - y.data[i + 2]) > 24) { const p = i / 4, q = p % x.width, r = Math.floor(p / x.width); x0 = Math.min(x0, q); x1 = Math.max(x1, q + 1); y0 = Math.min(y0, r); y1 = Math.max(y1, r + 1) }
    return x1 < 0 ? null : { x0: x0 / PX, y0: y0 / PX, x1: x1 / PX, y1: y1 / PX }
  },
  async conferenciaCapa(capa: Partial<Capa>) {
    const l = livroDe(capa), notas: Nota[] = []
    await renderizar(l, medidasDe(l, PAGINAS, 5), 'aberta', 1, false, notas)
    return validar(l, PAGINAS, 'grafica', null, notas).map(a => `${a.onde}: ${a.texto}`)
  },
  padraoCapa() { return capaDe(livroDe({})) },
}

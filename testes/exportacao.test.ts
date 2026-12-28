// O texto com efeito, do manuscrito ao arquivo: o que a prévia mostra é o que cada formato tem de levar.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import JSZip from 'jszip'
import { abrirPagina, type Pagina } from './navegador.ts'
import { lerPdf, type Traco } from './pdfLido.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)

const caixa = (at: string, dentro: string) => `<div data-caixa="" ${at}><div class="cx-dentro">${dentro}</div></div>`
const p = (t: string, est = 'font-size: 20pt') => `<p data-alinha="center" style="text-align:center"><span style="${est}">${t}</span></p>`
const antes = '<p>Um parágrafo que vem antes, com texto bastante para ocupar mais de uma linha da página do livro e mostrar que nada saiu do lugar.</p>', depois = '<p>Outro que vem depois.</p>'
const PIXEL = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
type LetraPdf = Extract<Traco, { tipo: 'letra' }>
const soLetras = (t: Traco[]) => t.filter((x): x is LetraPdf => x.tipo === 'letra')
const perto = (a: number, b: number, tol: number, o: string) => assert.ok(Math.abs(a - b) <= tol, `${o}: ${a.toFixed(2)} devia ser ${b.toFixed(2)}`)

/** Cada letra curvada da prévia tem de estar no PDF, com a mesma letra, no mesmo ponto e no mesmo ângulo. */
async function confere(html: string, mais?: object, grafica = false) {
  const [previa, pdf] = [await chamar('previa', html, mais as never), await chamar('exportar', 'pdf', html, mais as never, grafica)]
  assert.deepEqual(pdf.erros, [])
  const folhas = await lerPdf(pdf.arquivo)
  assert.equal(folhas.length, previa.length)
  let n = 0
  previa.forEach((f, i) => {
    // com sangria a folha do PDF é maior dos quatro lados, por igual
    const off = (folhas[i].W - f.W) / 2, daPagina = soLetras(folhas[i].tracos)
    for (const l of f.letras) {
      const x = l.x + off, y = folhas[i].H - off - l.y
      const d = daPagina.filter(t => t.t === l.t).sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0]
      assert.ok(d, `falta a letra ${l.t}`)
      perto(d.x, x, 0.4, `x de ${l.t}`); perto(d.y, y, 0.4, `y de ${l.t}`)
      perto(((-d.ang - l.ang + 540) % 360) - 180, 0, 0.2, `ângulo de ${l.t}`)
      // a letra não é esticada nem apertada (RN03)
      perto(d.ex, 1, 1e-3, 'largura'); perto(d.ey, 1, 1e-3, 'altura')
      n++
    }
  })
  return { n, folhas, previa }
}

for (const [nome, at] of [
  ['arco superior', 'data-curva="60"'], ['arco inferior', 'data-curva="-60"'], ['arco máximo', 'data-curva="100"'], ['com espaço entre letras', 'data-curva="40" data-espaco="3"'],
  ['girado', 'data-curva="50" data-giro="30"'], ['fixado na página e girado', 'data-curva="-35" data-giro="-90" data-ancora="pagina" data-x="20" data-y="200" data-largura="50"'],
] as const) test(`PDF: ${nome} sai onde a prévia mostra, em letra e não em figura`, async () => {
  const { n, folhas } = await confere(antes + caixa(at, p('O GRITO DE EULÁLIA')) + depois)
  assert.equal(n, 'OGRITODEEULÁLIA'.length)
  assert.ok(!folhas.some(f => f.tracos.some(t => t.tipo === 'figura')), 'nenhuma figura no lugar das letras')
})

test('PDF: duas linhas, dois tamanhos, cores e sublinhado na mesma curva', async () => {
  const { n, folhas } = await confere(caixa('data-curva="45"', p('Mestres do Gótico') + p('<u>Botânico</u> <span style="color: #7a1f24">1891</span>', 'font-size: 14pt; font-family: &quot;EB Garamond&quot;, serif')))
  assert.equal(n, 'MestresdoGóticoBotânico1891'.length)
  const l = soLetras(folhas[0].tracos)
  assert.deepEqual([...new Set(l.map(x => Math.round(x.px * 100) / 100))].sort(), [14, 20])
  assert.match(l.find(x => x.t === '1')!.cor, /^0\.47\d* 0\.12\d* 0\.14\d*$/)
})
test('PDF para a gráfica, com sangria, no mesmo lugar', async () => { assert.equal((await confere(antes + caixa('data-curva="60"', p('Folha de rosto')), {}, true)).n, 12) })
test('PDF: em página colorida, a letra sai na tinta da página', async () => {
  const { folhas } = await confere(caixa('data-curva="50"', p('Noite')), { cores: { 'l': { fundo: '#191919', texto: '#ffffff' } } })
  assert.ok(soLetras(folhas[0].tracos).filter(x => 'Noite'.includes(x.t)).every(x => x.cor === '1 1 1'))
})
test('PDF: livro de outro tamanho', async () => { assert.equal((await confere(caixa('data-curva="70"', p('Formato pequeno')), { pagina: { largura: 110, altura: 180 } })).n, 14) })

test('PDF: a caixa reta e girada leva as palavras giradas em torno do meio dela', async () => {
  const html = antes + caixa('data-giro="25" data-largura="60" data-fundo="#f4ece0"', p('Palavras retas numa caixa girada', 'font-size: 14pt'))
  const [previa, pdf] = [await chamar('previa', html), await chamar('exportar', 'pdf', html)]
  const [f] = await lerPdf(pdf.arquivo), giradas = previa[0].palavras.filter(w => w.giro)
  assert.equal(giradas.length, 5)
  for (const w of giradas) {
    const d = soLetras(f.tracos).find(t => t.t === w.t)!
    assert.ok(d, w.t); perto(d.ang, -25, 0.01, 'ângulo')
    // do começo da palavra ao meio dela: meia largura ao longo da linha, e um tanto fixo acima da linha de base
    const t = -25 * Math.PI / 180, dx = w.cx - d.x, dy = f.H - w.cy - d.y
    perto(dx * Math.cos(t) + dy * Math.sin(t), w.meia, 0.4, 'ao longo da linha'); const alto = dy * Math.cos(t) - dx * Math.sin(t); assert.ok(alto > 1 && alto < 8, `altura ${alto}`)
  }
})
test('PDF: o espaço entre letras do texto reto não estica as letras', async () => {
  const [f] = await lerPdf((await chamar('exportar', 'pdf', caixa('data-espaco="4"', p('Espaçado')))).arquivo), d = soLetras(f.tracos).find(t => t.t === 'Espaçado')!
  perto(d.ex, 1, 0.01, 'largura'); assert.match(f.bruto, /\b(3\.9\d*|4(\.0\d*)?) Tc/)
})
test('PDF: o texto posto sobre uma foto fica por cima dela, e atrás quando se manda para trás', async () => {
  const foto = `<p><img src="${PIXEL}" data-ancora="pagina" data-x="0" data-y="80" data-largura="60"></p>`, texto = (ordem: number) => caixa(`data-curva="40" data-ancora="pagina" data-x="0" data-y="90" data-largura="60" data-ordem="${ordem}"`, p('Sobre'))
  for (const [ordem, cobre] of [[1, true], [-1, false]] as const) {
    const [f] = await lerPdf((await chamar('exportar', 'pdf', foto + texto(ordem))).arquivo)
    const fig = f.tracos.findIndex(t => t.tipo === 'figura'), letra = f.tracos.findIndex(t => t.tipo === 'letra' && t.t === 'S')
    assert.ok(fig >= 0 && letra >= 0); assert.equal(letra > fig, cobre)
  }
})
test('PDF: maiúsculas pedidas no elemento saem maiúsculas, sem mudar o que está escrito', async () => {
  const html = caixa('data-letras="maiusculas" data-curva="30"', p('Capítulo'))
  assert.equal((await confere(html)).n, 8)
  assert.equal(soLetras((await lerPdf((await chamar('exportar', 'pdf', html)).arquivo))[0].tracos).map(x => x.t).join(''), 'CAPÍTULO')
  assert.match(await chamar('ida', html), />Capítulo</)
})
test('PDF: na segunda página, o elemento da fila vai inteiro para ela', async () => {
  const { n, previa } = await confere('<p>Linha de texto.</p>'.repeat(24) + caixa('data-curva="60"', p('Vai para a outra página')) + depois)
  assert.equal(n, 'Vaiparaaoutrapágina'.length)
  assert.ok(previa.some(f => f.letras.length === n), 'as letras não se dividem entre duas páginas')
})

test('o que está fixado numa página sai nela, no ponto em que o editor mostra, na prévia, no PDF e no Word', async () => {
  const solto = (y: number, t: string) => caixa(`data-ancora="pagina" data-x="0" data-y="${y}" data-largura="60"`, p(t, 'font-size: 14pt'))
  // um no meio de cada página, e um na margem de baixo da segunda
  const corpo = '<p>Linha de texto.</p>'.repeat(70), html = solto(150, 'Primeiro') + solto(1100, 'Segundo') + solto(1500, 'Rodapé') + solto(1900, 'Terceiro') + corpo
  const ed = await chamar('noEditor', html), previa = await chamar('previa', html), pdf = await chamar('exportar', 'pdf', html), folhas = await lerPdf(pdf.arquivo)
  assert.deepEqual(pdf.erros, []); assert.equal(previa.length, ed.paginas); assert.equal(folhas.length, ed.paginas)
  assert.equal((await chamar('previa', corpo)).length, ed.paginas, 'o que está fixado não empurra o texto')
  assert.deepEqual(ed.soltos.map(s => s.k), [0, 1, 1, 2])
  for (const [i, t] of ['Primeiro', 'Segundo', 'Rodapé', 'Terceiro'].entries()) {
    const { k, y } = ed.soltos[i], onde = previa.map((f, n) => [n, f.palavras.find(w => w.t === t)] as const).filter(x => x[1])
    assert.deepEqual(onde.map(x => x[0]), [k], `${t} aparece só na sua página`)
    const w = onde[0][1]!, base = soLetras(folhas[k].tracos).find(x => x.t === t)!
    assert.ok(base, `${t} no PDF, página ${k + 1}`)
    // o meio da palavra fica pouco abaixo do alto da caixa; a linha de base, um pouco mais
    perto(w.cy - ed.sup - y, previa[0].palavras.find(x => x.t === 'Primeiro')!.cy - ed.sup - ed.soltos[0].y, 1.5, `altura de ${t} na prévia`)
    perto(folhas[k].H - base.y - w.cy, folhas[0].H - soLetras(folhas[0].tracos).find(x => x.t === 'Primeiro')!.y - previa[0].palavras.find(x => x.t === 'Primeiro')!.cy, 0.5, `altura de ${t} no PDF`)
  }
  assert.deepEqual((await chamar('exportar', 'docx', html)).erros, [])
})

test('Word: vai como figura no tamanho certo, com o texto na descrição, e o resto segue texto', async () => {
  const r = await chamar('exportar', 'docx', antes + caixa('data-curva="60" data-giro="20" data-largura="50"', p('Glicínia Gigante')) + caixa('data-espaco="2"', p('Só espaçado')) + depois)
  assert.deepEqual(r.erros, [])
  const zip = await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64')), doc = await zip.file('word/document.xml')!.async('string')
  assert.match(doc, /descr="Glicínia Gigante"/); assert.match(doc, /<a:xfrm rot="1200000"/)
  assert.ok(!/<w:t[^>]*>[^<]*Glicínia/.test(doc)); assert.match(doc, /<w:spacing w:val="40"\/>.*?Só espaçado/s)
  const png = Object.keys(zip.files).filter(f => /media\/.*\.png$/.test(f)); assert.equal(png.length, 1)
  const b = await zip.file(png[0])!.async('nodebuffer'), ext = /<wp:extent cx="(\d+)" cy="(\d+)"/.exec(doc)!
  perto(b.readUInt32BE(16) / (Number(ext[1]) / 914400), 600, 6, 'pontos por polegada'); perto(b.readUInt32BE(20) / b.readUInt32BE(16), Number(ext[2]) / Number(ext[1]), 0.01, 'proporção')
})
test('Word: fixado na página, fica no mesmo ponto', async () => {
  const r = await chamar('exportar', 'docx', antes + caixa('data-curva="-40" data-ancora="pagina" data-x="10" data-y="150" data-largura="40"', p('Solto')))
  assert.deepEqual(r.erros, [])
  const doc = await (await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64'))).file('word/document.xml')!.async('string')
  assert.match(doc, /<wp:anchor[^>]*behindDoc="0"/); assert.match(doc, /relativeFrom="page"><wp:posOffset>\d{5,}<.*descr="Solto"/s)
})

test('EPUB: o arco vai como desenho vetorial com as letras, e o texto continua legível para quem ouve', async () => {
  const r = await chamar('exportar', 'epub', antes + caixa('data-curva="60" data-giro="20" data-origem="x"', p('Glicínia Gigante')) + caixa('data-espaco="6" data-giro="10"', p('Reto')) + depois)
  assert.deepEqual(r.erros, [])
  const zip = await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64')), cap = await zip.file('OEBPS/cap1.xhtml')!.async('string')
  assert.match(cap, /<svg[^>]*role="img"[^>]*aria-label="Glicínia Gigante"/)
  assert.equal([...cap.matchAll(/<text /g)].length, 15); assert.match(cap, /<g transform="[^"]*rotate\(20\)/)
  assert.match(cap, /letter-spacing: ?0\.\d+em/); assert.match(cap, /rotate\(10deg\)/); assert.ok(!cap.includes('data-origem'))
  assert.match(await zip.file('OEBPS/content.opf')!.async('string'), /href="cap1\.xhtml"[^>]*properties="svg"/)
})

test('fechar e reabrir a obra devolve todas as propriedades', async () => {
  const at = 'data-largura="60" data-ancora="pagina" data-x="12.5" data-y="300" data-ordem="2" data-camada="frente" data-curva="-45" data-espaco="1.5" data-giro="-15" data-letras="maiusculas"'
  const uma = await chamar('ida', caixa(at, p('Guardado'))), duas = await chamar('ida', uma)
  assert.equal(uma, duas)
  for (const a of at.split(' ')) assert.ok(uma.includes(a), `${a} se perdeu`)
})
test('um manuscrito sem efeitos não ganha nada de novo', async () => {
  const html = await chamar('ida', antes + caixa('data-largura="50"', '<p>Caixa antiga</p>') + depois)
  assert.ok(!/curva|giro|espaco|letras|origem|transform|letter-spacing/.test(html), html)
})
test('aplicar, mudar, desfazer, duplicar e restaurar: o conteúdo nunca muda e os vizinhos não são tocados', async () => {
  const v = await chamar('vida')
  assert.equal(v.aplicou, true); assert.equal(v.texto.replace(/\|+/g, '|'), 'Antes.|Era uma vez|Depois.'); assert.equal(v.desenhadas, 'Eraumavez'.length)
  assert.match(v.aplicado, /^<p>Antes\.<\/p><div data-curva="40"/); assert.match(v.aplicado, /<\/div><p>Depois\.<\/p>$/)
  assert.equal(v.mudado.curva, -60); assert.equal(v.mudado.espaco, 2); assert.equal(v.mudado.giro, 15); assert.equal(v.giroNaTela, 'rotate(15deg)')
  assert.match(v.desfeito, /Era uma vez/)
  assert.deepEqual(v.curvas, ['-60', '90'], 'a cópia muda sem mexer no original')
  assert.match(v.letra, /30pt/)
  assert.equal(v.restaurou, true); assert.equal(v.restaurado, v.original, 'volta ao formato de antes, trecho por trecho')
})
test('restaurar depois de reescrever fica com o texto de agora e o formato de antes', async () => {
  const h = await chamar('restaurarMudado')
  assert.match(h, /Título novo e maior/); assert.match(h, /20pt/); assert.ok(!/40pt|data-caixa/.test(h)); assert.match(h, /data-alinha="right"/)
})
test('a curva acompanha a escrita, avisa quando não cabe e, retirada, deixa o texto', async () => {
  assert.deepEqual(await chamar('aoVivo'), { novo: 'Escrevaaquioseutexto', escrevendo: true, escrito: 'Olá,mundo', cabe: true, passou: true, reto: true, textoFica: true })
})
test('avançar, trazer para frente, recuar e enviar para trás', async () => {
  assert.deepEqual(await chamar('camadas'), ['ABC', 'BAC', 'BCA', 'BAC', 'ABC', 'false', 'true'])
})

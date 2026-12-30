// Página cartográfica no manuscrito (RF15): o mapa do autor como página do livro, igual na prévia, no PDF, no Word, no EPUB e na sala beta.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'
import { lerPdf } from './pdfLido.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)
const LUGARES = 'Mapa: As Três Coroas. Lugares: Reino do Norte, Mar Calado, Alta Guarda, Bosque &amp; &lt;Névoa&gt; #a1b2c3.'

test('cabe em toda página, modelo, margem e perfil, nítido, e as metades da página dupla se encontram (RN04, CA19, CA21)', async () => { assert.deepEqual(await chamar('mapaCabe'), []) })
test('no livro: a dupla começa à esquerda, há mais de um mapa, e nada disso é capítulo (RN05, RN09, CA18)', async () => {
  const v = await chamar('mapaNoLivro')
  for (const i of [1, 4]) { assert.equal(v.caps[i][0] as number % 2, 0, 'começa em página par'); assert.equal(v.caps[i][1], 2) }
  assert.deepEqual(v.caps, [[1, 1, false], [2, 2, false], [5, 2, true], [7, 1, false], [8, 2, false], [11, 2, true]]); assert.equal(v.total, 12)
  assert.doesNotMatch(v.sumario, /Mapa|Outro/); assert.match(v.sumario, /Título 3.*Título 6/)
  assert.deepEqual(v.numeros, [1, 2], 'os capítulos continuam 1 e 2'); assert.deepEqual([v.semNumero, v.comNumero], ['', '7']); assert.deepEqual(v.figuras, [1, 1])
})
test('o que é só do autor não sai em arquivo nenhum, nem na sala (RN07)', async () => {
  const v = await chamar('mapaSegredos')
  assert.deepEqual([v.guardado, v.svg, v.sala, v.arquivos, v.escondidoNaSala, v.rotulo], [false, false, false, false, false, false])
  assert.equal(v.fonte, true, 'a letra vai dentro da imagem'); assert.deepEqual(v.legenda, [true, true, false, false, true], 'a legenda só traz o que está à vista')
})
test('vínculo: avisa quando muda o que se publica, e a página não depende do original (RN02, RN03, RN06, CA20)', async () => {
  assert.deepEqual(await chamar('mapaVinculo'), { igual: false, ficha: false, privado: false, rosa: false, moveu: true, nome: true, revelou: true, depois: false, semOriginal: [false, true], deOutroLivro: 'As Três Coroas' })
})
test('salvar, sincronizar, desfazer e abrir na sala devolvem a mesma página (CA23)', async () => {
  assert.deepEqual(await chamar('mapaGuarda'), { backup: true, junto: ['pb', true], desfaz: 'sepia', sala: true, semVinculo: '' })
})
test('página de mapa com conteúdo hostil é refeita campo a campo', async () => {
  assert.deepEqual(await chamar('mapaHostil'), { nulos: [null, null, null], escala: 5, cor: 'cor', ocultas: [], tipos: ['marco', 'marco'], limpo: true })
})
test('colorida, preto e branco e sépia, medidas nos pontos da imagem', async () => {
  const v = await chamar('mapaCores')
  assert.deepEqual([v.out['pb pena'], v.out['pb colorido']], [0, 0]); assert.ok(v.out['cor colorido'] > 60); assert.ok(v.out['sepia colorido'] > 20 && v.out['sepia colorido'] < 45)
  assert.equal(v.cerquilha, true, 'um # no nome do lugar não é cor'); assert.equal(v.vis, 0)
})
for (const [modelo, sangria] of [['simples', false], ['dupla', false], ['inteira', true], ['inteira', false]] as const) test(`PDF, página ${modelo}${sangria ? ' com sangria' : ''}: a imagem sai onde a prévia mostra (CA22)`, async () => {
  const v = await chamar('mapaPdf', modelo, sangria), ps = await lerPdf(v.pdf), off = sangria ? 5 * 72 / 25.4 : 0
  assert.deepEqual(v.erros, []); assert.equal(v.paginas, v.total); assert.equal(v.onde.length, modelo === 'dupla' ? 2 : 1)
  v.onde.forEach((o, k) => {
    const pg = ps[v.pagina - 1 + k], fs = pg.tracos.filter(t => t.tipo === 'figura')
    assert.equal(fs.length, 1); assert.ok(Math.abs(fs[0].x - off - o.x * .75) < .5, 'x'); assert.ok(Math.abs(fs[0].y - (pg.H - off - (o.y + o.h) * .75)) < .5, 'y')
    if (sangria) assert.ok(Math.abs(fs[0].x) < .5 && Math.abs(fs[0].y) < .5 && Math.abs(o.w * .75 - pg.W) < .5, 'cobre a sangria toda')
  })
})
for (const id of ['uiclap', 'clube'] as const) for (const modelo of ['simples', 'dupla', 'inteira'] as const) test(`${id}, página ${modelo}: passa na conferência da plataforma e nasce em preto e branco (CA21)`, async () => {
  const v = await chamar('mapaPlataforma', id, modelo)
  assert.deepEqual(Object.entries(v.itens).filter(([k, e]) => e !== 'ok' && k !== 'acabamento'), []); assert.equal(v.cor, 'pb')
})
for (const modelo of ['simples', 'dupla', 'inteira'] as const) {
  test(`Word, página ${modelo}: imagem presa à folha, no lugar da prévia (CA22)`, async () => {
    const v = await chamar('mapaWord', modelo)
    assert.deepEqual([v.erros, v.modo, v.par, v.alt], [[], 'novo', modelo === 'dupla', LUGARES]); assert.equal(v.onde.length, v.devia.length)
    v.onde.forEach((o, i) => { for (const k of ['x', 'y', 'w', 'h'] as const) assert.ok(Math.abs(o[k] - v.devia[i][k]) < .5, `${k}: ${o[k]} e ${v.devia[i][k]}`) })
  })
  test(`EPUB, página ${modelo}: uma imagem só, em pé, descrita e fora do sumário (RN08, CA22)`, async () => {
    const v = await chamar('mapaEpub', modelo)
    assert.deepEqual([v.erros, v.imagens, v.alt, v.noSumario], [[], 1, LUGARES, false]); assert.ok(v.w > v.h && v.w >= 2000)
  })
}

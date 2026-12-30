// Ilustração de abertura: a biblioteca, as regras de quem vale onde, e a mesma abertura na prévia, no PDF, no Word, no EPUB e na sala beta.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'
import { lerPdf } from './pdfLido.ts'
import { ARTES, buscarArtes, camadasDe, CATEGORIAS } from '../src/ilustracoes.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)

test('a biblioteca: 120 artes, 15 por tema, nomes únicos e desenho inteiro (RN01)', () => {
  assert.equal(ARTES.length, 120); assert.equal(new Set(ARTES.map(a => a.id)).size, 120); assert.equal(new Set(ARTES.map(a => a.nome)).size, 120)
  for (const c of Object.keys(CATEGORIAS)) assert.equal(ARTES.filter(a => a.cat === c).length, 15, c)
  for (const a of ARTES) { assert.ok(a.caixa.length === 4 && a.caixa[2] > 60 && a.caixa[3] > 40, a.id); for (const c of camadasDe(a)) assert.doesNotMatch(c.d, /NaN|undefined|Infinity|e-/, a.id) }
})
test('busca por nome, tema e palavra-chave, sem ligar para acento', () => {
  assert.ok(buscarArtes('caveira').some(a => a.id === 'terror-caveira')); assert.equal(buscarArtes('historico').length >= 15, true); assert.ok(buscarArtes('ROSA', 'romance').length); assert.equal(buscarArtes('xyzw').length, 0); assert.equal(buscarArtes('', 'terror').length, 15)
})
test('cabe em qualquer página: dentro das margens, sem deformar nem cobrir, com o texto começando na mesma folha (RN04, CA03)', async () => { assert.deepEqual(await chamar('ilusCabe'), []) })
test('quem vale: o capítulo ganha do livro, "sem ilustração" também; sem nenhuma, a abertura mede o de sempre (RN03, CA08)', async () => {
  const v = await chamar('ilusRegras')
  assert.deepEqual(v.sem, [118, 118]); assert.equal(v.comTerco, 118 + Math.round((210 - 42) * 96 / 25.4 * 0.2)); assert.equal(v.maior, true)
  assert.deepEqual(v.artes, ['b:terror-caveira', null, 'b:romance-rosa', null]); assert.deepEqual([v.semImagem, v.inventada], [0, 0], 'a que não existe mais não reserva espaço')
})
test('trocar ou desfazer um estilo não mexe na ilustração', async () => { assert.deepEqual(await chamar('ilusEstilo'), { fica: 'b:terror-caveira', volta: 'b:romance-rosa', marca: true }) })
for (const [w, h] of [[105, 148], [140, 210], [210, 297]]) test(`PDF ${w} × ${h}: a imagem e o desenho saem onde a prévia mostra (CA07)`, async () => {
  const perto = (a: number, b: number, o: string) => assert.ok(Math.abs(a - b) < 1, `${o}: ${a} e ${b}`)
  const im = await chamar('ilusPdf', w, h, true), pg = (await lerPdf(im.pdf))[0]
  assert.deepEqual(im.erros, []); assert.equal(im.paginasPdf, im.total)
  const f = pg.tracos.find(t => t.tipo === 'figura')!
  perto(f.x, im.ilus!.x * .75, 'x'); perto(f.y, pg.H - (im.ilus!.y + im.ilus!.h) * .75, 'y')
  // o desenho: a escala e o canto estão na matriz de cada camada
  const ds = await chamar('ilusPdf', w, h, false), p1 = (await lerPdf(ds.pdf))[0], esc = ds.ilus!.w * .75 / ds.caixa![2]
  assert.deepEqual(ds.erros, [])
  const cms = [...p1.bruto.matchAll(/1 0 0 1 ([-\d.]+) ([-\d.]+) cm\s+(?:[-\d.e]+ [-\d.e]+ [-\d.e]+ [-\d.e]+ 0 0 cm\s+)?([\d.]+) 0 0 -([\d.]+) 0 0 cm/g)].map(m => m.slice(1).map(Number)).filter(m => Math.abs(m[2] - esc) < 1e-3)
  assert.ok(cms.length > 0, 'o desenho saiu em vetor'); perto(cms[0][0] + ds.caixa![0] * esc, ds.ilus!.x * .75, 'x do desenho'); perto(cms[0][1] - ds.caixa![1] * esc, p1.H - ds.ilus!.y * .75, 'y do desenho')
})
test('Word: a figura fica acima do título e volta ao lugar dela quando o arquivo é reaberto (CA07)', async () => {
  const v = await chamar('ilusWord')
  assert.deepEqual(v.erros, []); assert.deepEqual(v.titulos, ['Título 1', 'Título 2', 'Título 3', 'Prólogo'])
  assert.deepEqual(v.ilus.map(i => i && [i.arte.slice(0, 2), i.largura, i.alinha, i.espaco]), [['b:', 60, 'centro', 4], null, ['m:', 45, 'dir', 7], ['b:', 60, 'centro', 4]])
  assert.deepEqual(v.figuras, [0, 0, 0, 0], 'nada dela cai no texto de um capítulo'); assert.deepEqual(v.textos, [true, true, true, true]); assert.equal(v.artes!.length, 1)
  for (const m of ['entretramas:ilustracao|b:romance-rosa', 'entretramas:ilustracao|m:']) { const i = v.xml.indexOf(m), t = v.xml.indexOf('Heading1', i); assert.ok(i > 0 && t > i); assert.ok(!v.xml.slice(i, t).includes('w:sectPr'), 'na mesma página do título') }
})
for (const q of ['propria', 'estilo', 'br'] as const) test(`por cima do arquivo do Word (quebra ${q}): a figura leva a quebra de página e o título não abre outra`, async () => {
  const v = await chamar('ilusSobreOriginal', q)
  assert.equal(v.semMexer, true); assert.equal(v.intacto, false)
  const ps = v.xml.match(/<w:p[ >][^]*?<\/w:p>/g)!, i = ps.findIndex(p => p.includes('entretramas:ilustracao'))
  assert.ok(ps[i - 1].includes('Era uma vez')); assert.ok(ps[i + 1].includes('Segundo')); assert.match(ps[i], /<w:keepNext\/><w:pageBreakBefore\/>/)
  assert.doesNotMatch(ps[i + 1], /<w:pageBreakBefore\/>|w:type="page"/); if (q !== 'br') assert.match(ps[i + 1], /pageBreakBefore w:val="0"/)
  assert.deepEqual(v.volta, [['Primeiro', null, 0], ['Segundo', 'b:terror-caveira', 0]])
})
test('EPUB: a figura vai no arquivo, antes do título, com largura que acompanha a tela (CA07)', async () => {
  const v = await chamar('ilusEpub')
  assert.deepEqual(v.erros, [])
  assert.match(v.caps[0], /<div class="ilus" style="text-align:center[^]*?width:60%[^]*?<h1/); assert.doesNotMatch(v.caps[1], /class="ilus"/); assert.match(v.caps[2], /<div class="ilus" style="text-align:right[^]*?width:45%[^]*?<h1/)
  for (const c of [v.caps[0], v.caps[2]]) { const s = /class="ilus"[^]*?src="([^"]+)"/.exec(c)![1]; assert.ok(v.arquivos.includes('OEBPS/' + s), s) }
})
test('sala beta: a mesma abertura, e nada da ilustração de um capítulo que não foi enviado (CA08)', async () => { assert.deepEqual(await chamar('ilusBeta'), { iguais: [true, true, true], vaza: false, imagens: 0 }) })
test('imagem do autor: PNG, JPG e WebP pelo conteúdo; o resto é recusado com o motivo (RN02, CA02)', async () => {
  const v = await chamar('ilusEnvio') as Record<string, any>
  assert.deepEqual([v.png[0], v.png[2], v.png[3]], [300, 'image/png;', 'flor']); assert.equal(v.jpg[2], 'image/jpeg'); assert.equal(v.webp[0], 300); assert.deepEqual(v.grande.slice(0, 2), [2000, 500]); assert.equal(v.denovo[4], v.png[4], 'a mesma imagem é uma só')
  assert.match(v.disfarcado, /não é uma imagem PNG, JPG ou WebP/); assert.match(v.defeito, /defeito/); assert.match(v.pesado, /11,0 MB, e o limite é de 10 MB/)
})
test('aplicar no livro mantém as exceções, ou as troca quando se pede; dois aparelhos não perdem a imagem um do outro (CA04, CA06)', async () => {
  const v = await chamar('ilusAplicar'), a = 'b:terror-caveira', b = 'b:romance-rosa'
  assert.deepEqual(v.out, [[b, a, null, 'segue', 'segue'], [b, a, null, a, 'segue'], [null, 'segue', 'segue', 'segue', 'segue']])
  assert.deepEqual(v.junto, [null, 'm:prova30x20', 'm:prova20x30']); assert.deepEqual(v.artes, ['prova20x30', 'prova30x20'])
})

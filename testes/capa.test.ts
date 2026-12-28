// A capa: degradê, textura, texto na lombada e o desfazer.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { HistoricoCapa } from '../src/historicoCapa.ts'
import type { Capa, TextoCapa } from '../src/types.ts'
import { abrirPagina, type Pagina } from './navegador.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)

const base: Partial<Capa> = { modelo: 'branco', fundo: '#204060', tinta: '#ffffff', destaque: '#e0b040', lombadaLivre: true, barras: false, fonte: 'Literata' }
const A = [32, 64, 96], B = [200, 40, 40]
const cor = (v: number[], alvo: number[], tol: number, o: string) => v.forEach((x, i) => assert.ok(Math.abs(x - alvo[i]) <= tol, `${o}: ${v.map(Math.round)} devia ser ${alvo}`))
const txt = (p: Partial<TextoCapa> = {}): TextoCapa => ({ id: 't', texto: 'LIVRO 2', face: 'lombada', x: 50, y: 50, tam: 5, cor: '#ffffff', negrito: false, italico: false, ...p })

test('degradê reto: cada face sai de uma cor e chega à outra', async () => {
  const capa: Partial<Capa> = { ...base, degrade: { tipo: 'reto', cor: '#c82828' } }, m = await chamar('medidasCapa', capa)
  const xs = [m.sangria + m.larg / 2, m.sangria + m.larg + m.lombada / 2, m.sangria + m.larg * 1.5 + m.lombada]
  const v = await chamar('coresCapa', capa, 'aberta', xs.flatMap(x => [[x, m.sangria + 2], [x, m.sangria + m.alt / 2], [x, m.sangria + m.alt - 2]] as [number, number][]))
  for (let i = 0; i < 9; i += 3) { cor(v[i], A, 6, 'alto'); cor(v[i + 1], A.map((a, k) => (a + B[k]) / 2), 4, 'meio'); cor(v[i + 2], B, 6, 'pé') }
})
test('degradê pela capa aberta: contínuo da contracapa à frente, e a frente sozinha é a mesma', async () => {
  const capa: Partial<Capa> = { ...base, degrade: { tipo: 'reto', cor: '#c82828', giro: 90, aberta: true } }, m = await chamar('medidasCapa', capa)
  const v = await chamar('coresCapa', capa, 'aberta', Array.from({ length: 10 }, (_, i) => [2 + (m.total - 4) * i / 9, 60] as [number, number]))
  cor(v[0], A, 6, 'contracapa'); cor(v[9], B, 6, 'frente')
  for (let i = 1; i < 10; i++) assert.ok(v[i][0] > v[i - 1][0], 'o vermelho cresce sempre')
  const d = await chamar('frenteContraAberta', capa)
  assert.ok(d.pior < 4, `pior quadrado ${d.pior}`)
})
test('degradê redondo: a cor de saída fica no meio', async () => {
  const capa: Partial<Capa> = { ...base, degrade: { tipo: 'redondo', cor: '#c82828' } }, m = await chamar('medidasCapa', capa)
  const [meio, canto] = await chamar('coresCapa', capa, 'frente', [[m.largura / 2, m.altura / 2], [2, 2]])
  cor(meio, A, 6, 'meio'); cor(canto, B, 8, 'canto')
})
for (const id of ['papel', 'linho', 'granulado', 'gasta', 'listras', 'pontos', 'losangos', 'leques'] as const) test(`textura ${id}: igual na frente, na capa aberta e no SVG, que continua vetorial`, async () => {
  const capa: Partial<Capa> = { ...base, textura: { id, forca: 70 }, degrade: { tipo: 'reto', cor: '#c82828', giro: 30 } }
  assert.ok(await chamar('ondeMuda', { ...capa, textura: undefined }, { ...capa, textura: { id, forca: 100 } }), 'a textura aparece')
  const f = await chamar('frenteContraAberta', capa), s = await chamar('svgContraPrevia', capa)
  assert.ok(f.media < 6 && f.tom < 2, `frente: ${JSON.stringify(f)}`)
  assert.ok(s.media < 6 && s.tom < 3, `svg: ${JSON.stringify(s)}`)
  assert.equal(s.imagens, 0); assert.equal(s.texturas, 1); assert.ok(s.degrades >= 3)
})
test('SVG: degradê, forma girada com degradê e texto na lombada batem com a prévia', async () => {
  const s = await chamar('svgContraPrevia', { ...base, degrade: { tipo: 'redondo', cor: '#c82828', aberta: true }, textos: [txt(), txt({ id: 'f', texto: '', face: 'frente', forma: 'retangulo', larg: 60, alt: 20, giro: 25, cor: '#ffffff', degrade: { tipo: 'reto', cor: '#000000', giro: 90 } })] })
  assert.ok(s.media < 1.5 && s.pior < 14, JSON.stringify(s))
  assert.equal(s.degrades, 2)
})
test('texto na lombada: desce pelo comprimento dela, sem sair, e pode ficar de lado a lado', async () => {
  const m = await chamar('medidasCapa', base), xl = m.sangria + m.larg
  const d = (await chamar('ondeMuda', base, { ...base, textos: [txt()] }))!, h = (await chamar('ondeMuda', base, { ...base, textos: [txt({ texto: '2', horizontal: true })] }))!
  assert.ok(d.x0 >= xl && d.x1 <= xl + m.lombada, `${JSON.stringify(d)} em ${xl}–${xl + m.lombada}`)
  assert.ok(d.y1 - d.y0 > (d.x1 - d.x0) * 3, 'deitado')
  assert.ok(Math.abs((d.y0 + d.y1) / 2 - m.sangria - m.alt / 2) < 1, 'no ponto pedido')
  assert.ok(h.x0 >= xl && h.x1 <= xl + m.lombada && h.y1 - h.y0 > h.x1 - h.x0, 'o 2 fica em pé')
})
test('texto na lombada: a conferência avisa do que não cabe, do que encosta no título e da lombada fina', async () => {
  const lombada = async (c: Partial<Capa>) => (await chamar('conferenciaCapa', { ...base, ...c })).filter(x => x.startsWith('Lombada'))
  assert.deepEqual(await lombada({ textos: [txt()] }), [])
  assert.match((await lombada({ textos: [txt({ tam: 30 })] })).join(), /dobras/)
  assert.match((await lombada({ textos: [txt({ y: 1 })] })).join(), /área segura/)
  assert.match((await lombada({ lombadaLivre: undefined, textos: [txt()] })).join(), /por cima do título/)
  assert.match((await lombada({ paginas: 40, textos: [txt()] })).join(), /fina demais/)
  assert.equal(await chamar('ondeMuda', { ...base, paginas: 40 }, { ...base, paginas: 40, textos: [txt()] }), null)
})
test('a conferência avisa quando o texto some numa das pontas do degradê', async () => {
  const some = async (cor: string) => (await chamar('conferenciaCapa', { ...base, degrade: { tipo: 'reto', cor } })).some(x => /degradê/.test(x))
  assert.equal(await some('#f4f4f4'), true); assert.equal(await some('#000000'), false)
})

// ---------- desfazer ----------
const historico = () => {
  let atual: Capa | undefined, t = 0
  const h = new HistoricoCapa(() => atual, c => { atual = c }, () => t)
  return { h, passar: (ms: number) => { t += ms }, por: (p: object, g: string) => h.mudar({ ...(atual ?? {}), ...p } as Capa, g), ver: () => atual as unknown as Record<string, unknown> | undefined, forcar: (c: object) => { atual = c as Capa } }
}
test('desfazer volta campo a campo até a capa que nunca foi montada, e refazer traz tudo', () => {
  const x = historico()
  x.por({ fundo: 'a' }, '1'); x.por({ textos: ['t'] }, '2'); x.por({ imagemId: 'arte' }, '3'); x.por({ imagemId: undefined }, '4')
  x.h.voltar(false); assert.equal(x.ver()!.imagemId, 'arte')
  x.h.voltar(false); x.h.voltar(false); assert.deepEqual(x.ver(), { fundo: 'a' })
  x.h.voltar(false); assert.equal(x.ver(), undefined); assert.equal(x.h.podeDesfazer, false); assert.equal(x.h.voltar(false), false)
  while (x.h.voltar(true)); assert.deepEqual(x.ver(), { fundo: 'a', textos: ['t'], imagemId: undefined })
})
test('deslizar um controle é um passo só; uma pausa ou outro controle abre outro', () => {
  const x = historico()
  for (let i = 0; i < 9; i++) { x.por({ v: i }, 'v'); x.passar(100) }
  x.passar(2000); x.por({ v: 50 }, 'v'); x.por({ w: 1 }, 'w')
  x.h.voltar(false); assert.deepEqual(x.ver(), { v: 50 }); x.h.voltar(false); assert.deepEqual(x.ver(), { v: 8 }); x.h.voltar(false); assert.equal(x.ver(), undefined)
})
test('arrastar é um passo, mesmo com a mão parada no meio', () => {
  const x = historico()
  x.por({ x: 0 }, 'ini'); x.por({ x: 1 }, 'gesto 1'); x.passar(5000); x.por({ x: 2 }, 'gesto 1'); x.por({ x: 3 }, 'gesto 2')
  x.h.voltar(false); assert.equal(x.ver()!.x, 2); x.h.voltar(false); assert.equal(x.ver()!.x, 0)
})
test('mudar depois de desfazer apaga o refazer, e a capa trocada por fora zera a história', () => {
  const x = historico()
  x.por({ v: 1 }, 'a'); x.por({ v: 2 }, 'b'); x.h.voltar(false); x.por({ v: 3 }, 'c')
  assert.equal(x.h.podeRefazer, false); assert.equal(x.h.podeDesfazer, true)
  x.forcar({ v: 99 }); assert.equal(x.h.podeDesfazer, false); assert.equal(x.h.voltar(false), false); assert.equal(x.ver()!.v, 99)
})

// A conta do arco, sozinha.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { comporArco, type LinhaArco } from '../src/arco.ts'

const linha = (n: number, larg = 10, alinha: LinhaArco['alinha'] = 'centro'): LinhaArco => ({ letras: Array.from({ length: n }, () => ({ t: 'x', larg, asc: 12, desc: 4 })), alinha, passo: 24 })
/** o meio da linha de base de cada letra */
const meios = (c: ReturnType<typeof comporArco>, larg = 10) => c.postas.map(p => { const g = p.ang * Math.PI / 180; return { x: p.x + larg / 2 * Math.cos(g), y: p.y + larg / 2 * Math.sin(g) } })
const perto = (a: number, b: number, tol: number, o = '') => assert.ok(Math.abs(a - b) <= tol, `${o} ${a} devia ser ${b} (±${tol})`)

test('o arco superior sobe no meio e o inferior desce', () => {
  const s = meios(comporArco([linha(21)], 400, 60)), i = meios(comporArco([linha(21)], 400, -60))
  assert.ok(s[10].y < s[0].y - 5 && s[10].y < s[20].y - 5)
  assert.ok(i[10].y > i[0].y + 5 && i[10].y > i[20].y + 5)
})
test('a letra inclina para fora no arco superior e para dentro no inferior, e a do meio fica em pé', () => {
  const s = comporArco([linha(21)], 400, 60).postas, i = comporArco([linha(21)], 400, -60).postas
  assert.ok(s[0].ang < 0 && s[20].ang > 0); assert.ok(i[0].ang > 0 && i[20].ang < 0)
  perto(s[10].ang, 0, 1e-9); perto(i[10].ang, 0, 1e-9)
})
test('o texto centrado é simétrico', () => {
  const m = meios(comporArco([linha(20)], 300, 80))
  for (let k = 0; k < 10; k++) { perto(m[k].x + m[19 - k].x, 300, 1e-6); perto(m[k].y, m[19 - k].y, 1e-6) }
})
test('todas as letras ficam à mesma distância do centro do arco', () => {
  const m = meios(comporArco([linha(20)], 300, 100))
  // três pontos dão o círculo; os outros têm de cair nele
  const [a, b, c] = [m[0], m[9], m[19]], d = 2 * (a.x * (b.y - c.y) + b.x * (c.y - a.y) + c.x * (a.y - b.y)), q = (p: { x: number; y: number }) => p.x ** 2 + p.y ** 2
  const ux = (q(a) * (b.y - c.y) + q(b) * (c.y - a.y) + q(c) * (a.y - b.y)) / d, uy = (q(a) * (c.x - b.x) + q(b) * (a.x - c.x) + q(c) * (b.x - a.x)) / d, r = Math.hypot(a.x - ux, a.y - uy)
  for (const p of m) perto(Math.hypot(p.x - ux, p.y - uy), r, 1e-6)
})
test('perto de zero, a curva é uma reta', () => {
  const p = comporArco([linha(20)], 400, 0).postas
  for (const x of p) { perto(x.ang, 0, 0.1); perto(x.y, p[0].y, 0.1) }
  p.slice(1).forEach((x, i) => perto(x.x - p[i].x, 10, 0.01))
})
test('mais intensidade, mais altura; a largura não passa da caixa enquanto o texto cabe', () => {
  let antes = 0
  for (const c of [10, 30, 50, 70, 100]) {
    const r = comporArco([linha(20)], 400, c)
    assert.ok(r.altura > antes); antes = r.altura
    assert.ok(r.uso < 1)
    for (const s of [1, -1]) for (const p of comporArco([linha(20)], 400, c * s).postas) assert.ok(p.x > -0.01 && p.x < 400.01)
  }
})
test('o espaço afasta as letras por igual ao longo da curva', () => {
  const passo = (e: number) => { const p = comporArco([linha(10)], 400, 50, e).postas; return p.slice(1).map((x, i) => x.ang - p[i].ang) }
  const a = passo(0), b = passo(5)
  for (const x of a) perto(x, a[0], 1e-6)
  for (const x of b) perto(x, a[0] * 1.5, 1e-6)
})
test('o texto que não cabe é acusado, e nenhuma letra some', () => {
  const r = comporArco([linha(60)], 300, 50)
  assert.ok(r.uso > 1); assert.equal(r.postas.length, 60)
  assert.ok(comporArco([linha(60)], 900, 50).uso < 1, 'alargar resolve')
})
test('o alinhamento escolhe o trecho da curva', () => {
  const x = (a: LinhaArco['alinha']) => comporArco([linha(5, 10, a)], 400, 50).postas[0].x
  assert.ok(x('inicio') < x('centro') && x('centro') < x('fim'))
})
test('duas linhas correm paralelas, a segunda sempre abaixo', () => {
  for (const c of [50, -50]) {
    const r = comporArco([linha(9), linha(9)], 400, c), m = meios(r)
    perto(m[13].y - m[4].y, 24, 1e-6)
  }
})
test('sem letras não há desenho', () => assert.deepEqual(comporArco([], 400, 50), { postas: [], largura: 400, altura: 0, uso: 0 }))

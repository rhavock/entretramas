// Diagramar um livro vindo do Word: os parágrafos seguem a página e as folhas do manuscrito ficam inteiras.
import { after, before, test } from 'node:test'
import assert from 'node:assert/strict'
import { abrirPagina, type Pagina } from './navegador.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120_000 })
after(() => pagina?.fechar())

test('mudar a formatação de todos os parágrafos não come o fim da página nem as quebras', async () => {
  const { r, folha } = await pagina.chamar('folhasAoFormatar', 45)
  assert.equal(r[0].quebras, 2); assert.ok(r[0].altura >= folha * 2, 'duas folhas inteiras')
  for (const x of r) assert.deepEqual(x, r[0])
})

const doWord = (mais = '') => `<p data-alinha="left" data-recuo="0"${mais}>Texto.</p>`
test('diagramar solta as medidas que vieram do Word e guarda as que são escolha do autor', async () => {
  const v = await pagina.chamar('soltar', doWord(' data-antes="12" data-depois="12"').repeat(3) + doWord().repeat(4) + '<p data-recuo="2">Afastado.</p><p data-alinha="center" data-antes="24">* * *</p><p data-epigrafe="1" data-depois="9">Epígrafe.</p>', false)
  assert.equal(v.comum, 0); assert.equal(v.fora, 8)
  assert.ok(!/data-recuo="0"|data-antes="12"|data-depois="12"|padding-top: ?12pt|text-indent: ?0/.test(v.solto), v.solto)
  assert.match(v.solto, /data-recuo="2"/); assert.match(v.solto, /data-antes="24"/); assert.match(v.solto, /data-depois="9"/)
  assert.equal(v.foraDepois, 1, 'sobra só o recuo escolhido'); assert.equal(v.voltou, true)
})
test('no edital, e em “todos seguirem a página”, nenhum parágrafo do corpo fica de fora', async () => {
  const v = await pagina.chamar('soltar', doWord().repeat(2) + '<p data-recuo="2" data-entre="2">Afastado.</p>', true)
  assert.equal(v.foraDepois, 0); assert.ok(!/line-height|text-indent/.test(v.solto), v.solto)
})

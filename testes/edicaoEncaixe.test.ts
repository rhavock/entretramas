// Edição direta: o editor fica exatamente sobre a página desenhada. À parte de edicao.test.ts para os dois rodarem ao mesmo tempo.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
test('o editor cai em cima do desenho da página, na dupla, na simples e em outros zooms (CA09)', async () => { assert.deepEqual(await pagina.chamar('edEncaixe'), []) })
test('nota ou figura na ponta do parágrafo não apaga o texto dele da tela', async () => { assert.deepEqual(await pagina.chamar('edPontas'), [true, true, true, true, true, true, false, true]) })

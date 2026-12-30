// Edição direta: o editor fica exatamente sobre a página desenhada. À parte de edicao.test.ts para os dois rodarem ao mesmo tempo.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
test('o editor cai em cima do desenho da página, na dupla, na simples e em outros zooms (CA09)', async () => { assert.deepEqual(await pagina.chamar('edEncaixe'), []) })
test('nota ou figura na ponta do parágrafo não apaga o texto dele da tela', async () => { assert.deepEqual(await pagina.chamar('edPontas'), [true, true, true, true, true, true, false, true]) })
test('Biblioteca Lexical na página: troca só a palavra escolhida, desfaz, e Esc e Tab ficam nela', async () => {
  const v = await pagina.chamar<Record<string, any>>('edLexico')
  assert.equal(v.trocou, '<p>Um <strong><em>pavor</em></strong> antigo, e o medo voltou.'); assert.equal(v.ajustou, '<p>Um <strong><em>medo</em></strong> antigo, e a apreensão voltou.')
  for (const n of ['semSelecao', 'barra', 'perto', 'escBarra', 'focoDentro', 'tab', 'escJanela', 'intacto', 'foco', 'desfez', 'pergunta', 'desfezTudo', 'foraDaVista', 'outroCap', 'antonimo', 'saiu']) assert.equal(v[n], true, n + ': ' + JSON.stringify(v))
})

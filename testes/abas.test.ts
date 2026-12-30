// O salvamento com o site aberto em mais de uma aba, e na volta da nuvem: nenhum texto novo dá lugar ao antigo.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'

let pagina: Pagina
before(async () => { process.env.VITE_STRELLA_URL = 'http://nuvem.teste'; pagina = await abrirPagina() }, { timeout: 120_000 })
after(() => pagina?.fechar())
const ambos = ['novo de a', 'novo de b']

test('o que se escreve em uma aba chega à outra, e só o capítulo que mudou é reaberto', async () => {
  const v = await pagina.chamar<any>('abasJuntas', false)
  assert.deepEqual([v.a, v.b, v.guardado, v.recarregada], [ambos, ambos, ambos, ambos]); assert.deepEqual(v.trocas, { c1: 1 }); assert.ok(v.parou, 'as abas não ficam gravando em círculo')
})
test('a aba parada, que não soube da mudança, não grava o texto antigo por cima', async () => {
  const v = await pagina.chamar<any>('abasJuntas', true)
  assert.deepEqual([v.a, v.b, v.guardado, v.recarregada], [ambos, ambos, ambos, ambos])
})
test('o que estava sendo digitado sobrevive à chegada do texto da outra aba', async () => {
  const v = await pagina.chamar<any>('abasDigitando')
  assert.deepEqual(v.guardado, ['novo de a', 'digitando em b']); assert.deepEqual(v.trocas, { c1: 1 })
})
test('o mesmo capítulo mudado nas duas: fica o mais recente e o outro vai para o histórico', async () => {
  assert.deepEqual(await pagina.chamar('abasMesmoCapitulo'), { a: 'texto de b', b: 'texto de b', noHistorico: true })
})
test('livro criado, excluído ou restaurado em uma aba fica assim nas duas', async () => {
  assert.deepEqual(await pagina.chamar('abasEstante'), [['livro1,livro2', 'livro1,livro2', '', ''], ['livro2', 'livro2', 'livro1', 'livro1'], ['livro2,livro1', 'livro2,livro1', '', '']])
})
test('duas abas sincronizando ao mesmo tempo nunca trazem o texto antigo de volta', async () => {
  assert.deepEqual(await pagina.chamar('abasNuvem'), { voltou: 0, a: 'versão 11', b: 'versão 11', guardado: 'versão 11' })
})
test('o que desce da nuvem está gravado no aparelho assim que a rodada termina', async () => {
  assert.deepEqual(await pagina.chamar('nuvemGravada'), { antes: 'c1 antigo', depois: 'do outro aparelho', guardado: 'do outro aparelho' })
})

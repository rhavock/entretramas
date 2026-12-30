// Edição direta na diagramação: a janela Diagramar aberta num navegador de verdade, com os critérios de aceite da história.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { abrirPagina, type Pagina } from './navegador.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K) => pagina.chamar<Record<string, any>>(nome)
const verdadeiros = (v: Record<string, unknown>, ...nomes: string[]) => { for (const n of nomes) assert.equal(v[n], true, n + ': ' + JSON.stringify(v)) }

test('entrar, clicar, escrever e concluir: muda na página e no manuscrito, uma vez só (CA01, CA02)', async () => {
  const v = await chamar('edBasico')
  verdadeiros(v, 'comeca', 'semMudar', 'naPagina', 'so', 'guardado', 'saiu', 'previa', 'manuscritoRele')
  assert.equal(v.gravou, 1); assert.match(v.salvando, /Salvando/); assert.match(v.estado, /salvas no manuscrito/)
})
test('parágrafo entre duas páginas continua um só, o cursor vai com o texto, e desfazer e refazer voltam letra por letra (CA03, CA04, CA06)', async () => {
  verdadeiros(await chamar('edPaginas'), 'partido', 'continuacao', 'umSo', 'so', 'vista1', 'volta', 'seguiu', 'vista2', 'foco', 'nada', 'desfez', 'refez', 'total')
})
test('a página que nasce enquanto se escreve aparece com o cursor nela, e nenhum capítulo é criado (RN06)', async () => { assert.deepEqual(await chamar('edPaginaNova'), { paginas: true, vista: true, paragrafos: 13, capitulos: 1 }) })
test('colar traz só o texto; o título se corrige na página; o sumário é do livro', async () => {
  const v = await chamar('edColarETitulo')
  assert.equal(v.html, '<p>colado</p><p>e maisTexto <strong>forte</strong> aqui.</p>'); assert.equal(v.titulo, 'Título certo')
  verdadeiros(v, 'encaixa', 'sumario', 'intacto'); assert.match(v.recusa, /escritos pelo livro/)
})
test('outra aba mudou o mesmo capítulo: avisa, e as duas versões estão ao alcance (CA07)', async () => {
  const v = await chamar('edConflito')
  assert.deepEqual(v.semConflito, ['<p>Primeiro meu texto.</p>', '<p>Segundo da outra aba.</p>', false])
  assert.match(v.aviso, /também foi mudado em outra aba/); assert.equal(v.ficou, '<p>Escrito na outra aba.</p>'); assert.equal(v.naTela, 'Escrito na outra aba.')
  assert.equal(v.meu, '<p>Primeiro meu novo texto.</p>'); assert.equal(v.naTela2, 'Primeiro meu novo texto.'); assert.equal(v.sumiu, true)
})
test('não deu para gravar: avisa, guarda o escrito e a nova tentativa grava (CA05)', async () => {
  const v = await chamar('edFalha')
  assert.deepEqual(v.fica, ['<p>Texto sempre que fica.</p>', 'Texto sempre que fica.']); assert.equal(v.guardado, '<p>Texto sempre que fica.</p>')
})
test('exporta o texto recém-escrito; mexer no layout não muda o texto; no modo leitura não há edição (CA08, CA09)', async () => {
  const v = await chamar('edSaidas'); assert.deepEqual(v.pdf, [])
  verdadeiros(v, 'docx', 'epub', 'layout', 'cursorFica', 'aindaEscreve', 'semBotao', 'semEditor')
})
test('negrito, itálico e notas pela barra: no manuscrito, no Word e no EPUB, e cortar e colar não os perde', async () => {
  const v = await chamar('edFormato'), nota = '<sup data-nota="Primeira *nota*"></sup>'
  assert.equal(v.aceso, 'true/false'); assert.equal(v.apagado, 'false')
  assert.equal(v.marcas, '<p>Um <strong>trecho</strong> <em>simples</em> aqui.')
  assert.equal(v.nota.replace('<em></em>', ''), v.marcas.replace('</em>', '</em>' + nota)); assert.equal(v.lista, 'Notas1. Primeira nota')
  assert.equal(v.abriu, 'Primeira *nota*'); assert.equal(v.desenho, 'Primeira *nota*'); assert.ok(v.mudada.includes('data-nota="Mudada"')); assert.equal(v.excluida, v.marcas); assert.deepEqual(v.pdf, [])
  verdadeiros(v, 'volta', 'cortou', 'colou', 'esc', 'outro', 'total', 'docx', 'epub', 'desfeita')
})

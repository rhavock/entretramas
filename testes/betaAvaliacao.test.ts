// A avaliação da leitura beta: notas, questionários e o mapa de calor, pelo serviço de verdade.
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { avaliavel, conferirPerguntas, conferirRespostas, nivelDe, pecaDaFolha, resumoDe, type Bloco, type Pergunta } from '../src/betaRegras.ts'
import { MODELOS_DE_QUESTIONARIO, novaPergunta } from '../src/modelosBeta.ts'
import { subirServico, type Resposta, type Servico } from './servico.ts'

const p = (t: string): Bloco => ({ t: 'p', x: [[t]] })
const cap = (n: number) => ({ id: 'c' + n, titulo: `Capítulo ${n}`, sub: '', blocos: [p(`Texto do capítulo ${n}.`), p('Francky observou a chama da vela.')] })
let sv: Servico, autor = '', bia = '', caio = ''
const P = (rota: string, corpo?: object, sessao?: string) => sv.pedir(rota, corpo, sessao)
const ok = (r: Resposta) => { assert.equal(r.s, 200, JSON.stringify(r).slice(0, 300)); return r }
const nao = (r: Resposta, s: number, frase?: RegExp) => { assert.equal(r.s, s, JSON.stringify(r).slice(0, 300)); if (frase) assert.match(r.erro ?? '', frase) }
const sala = async () => ok(await P('beta/criar', { livro: 'livro1', titulo: 'O Grito', autor: 'Ana', nome: 'Terror', capitulos: [1, 2, 3].map(cap) }, autor)).sala.id as string
const leitor = async (id: string, email: string, mais: object = {}) => {
  const r = ok(await P('beta/convidar', { id, modo: 'email', nome: email.split('@')[0], email, ...mais }, autor)), l = r.leitores.find((x: any) => x.id === r.convite)
  return { id: l.id as string, quem: { codigo: l.codigo as string, chave: ok(await P('leitura/aceitar', { codigo: l.codigo, nome: l.nome, email, termo: true })).chave as string } }
}
const PERGUNTAS: Pergunta[] = [
  { id: 'nota', tipo: 'estrelas', texto: 'Avaliação geral?' }, { id: 'ritmo', tipo: 'escolha', texto: 'O ritmo?', opcoes: ['Muito lento', 'Adequado', 'Muito acelerado'] },
  { id: 'prende', tipo: 'escala', texto: 'Prendeu?' }, { id: 'sim', tipo: 'simnao', texto: 'Entendeu o final?' }, { id: 'muda', tipo: 'aberta', texto: 'O que mudaria? SEGREDO', opcional: true },
]
const RESPOSTAS = { nota: 4, ritmo: [1], prende: 0, sim: false, muda: 'Nada.' }
const leu = async (quem: object, ...caps: string[]) => { for (const c of caps) ok(await P('leitura/progresso', { ...quem, cap: c, bloco: 1, fracao: 1 })) }
const abrir = async (quem: object) => ok(await P('leitura/abrir', quem))
const ver = async (id: string) => ok(await P('beta/sala', { id }, autor))

before(async () => { sv = await subirServico(); [autor, bia, caio] = [await sv.conta('ana'), await sv.conta('bia'), await sv.conta('caio')] }, { timeout: 120_000 })

test('regras: perguntas e respostas são conferidas, e zero e “não” são respostas', () => {
  assert.throws(() => conferirPerguntas([]), /pelo menos uma/)
  assert.throws(() => conferirPerguntas([{ id: 'a', tipo: 'aberta', texto: ' ' }]), /sem texto/)
  assert.throws(() => conferirPerguntas([{ id: 'a', tipo: 'escolha', texto: 'X?', opcoes: ['só uma', ' '] }]), /opções/)
  assert.throws(() => conferirPerguntas([{ id: 'a', tipo: 'escolha', texto: 'X?', opcoes: ['Sim', 'sim'] }]), /repetidas/)
  assert.throws(() => conferirPerguntas([{ id: 'a', tipo: 'toString', texto: 'X?' }]), /defeito/)
  assert.deepEqual(conferirRespostas(PERGUNTAS, { ...RESPOSTAS, intrusa: 1 }), RESPOSTAS)
  for (const [k, v] of [['nota', 0], ['nota', 6], ['nota', 3.5], ['ritmo', [3]], ['ritmo', [0, 1]], ['ritmo', ['0']], ['prende', 11], ['sim', 'sim'], ['muda', 3]] as const)
    assert.throws(() => conferirRespostas(PERGUNTAS, { ...RESPOSTAS, [k]: v }), /não é válida/, k + JSON.stringify(v))
  assert.throws(() => conferirRespostas(PERGUNTAS, { ...RESPOSTAS, sim: undefined }), /Falta responder/)
  const r = resumoDe(PERGUNTAS[2], [{ prende: 0 }, { prende: 9 }, {}])
  assert.deepEqual([r.n, r.media, r.linhas[0].n], [2, 4.5, 1])
})

test('regras: os modelos prontos são válidos e cobrem os cinco gêneros da história', () => {
  for (const g of ['terror', 'suspense', 'fantasia', 'romance', 'ficcao', 'final']) assert.ok(MODELOS_DE_QUESTIONARIO.some(m => m.id === g), g)
  for (const m of MODELOS_DE_QUESTIONARIO) assert.equal(conferirPerguntas(m.perguntas.map(novaPergunta)).length, m.perguntas.length)
})

test('regras: o mapa não chama de “muitos” o que é um comentário só, e as páginas de apoio ficam fora', () => {
  assert.deepEqual([nivelDe(0, 9), nivelDe(1, 1), nivelDe(2, 2), nivelDe(3, 9), nivelDe(4, 9), nivelDe(9, 9)], ['nenhum', 'poucos', 'moderados', 'poucos', 'moderados', 'muitos'])
  assert.deepEqual(['rosto', 'sumario', 'prefacio', '', undefined].map(peca => avaliavel({ peca })), [false, false, true, true, true])
  assert.equal(pecaDaFolha({ peca: '', avulsa: true }), 'avulsa')
})

test('o questionário só entrega as perguntas a quem terminou, e uma pessoa responde uma vez, podendo mudar', async () => {
  const id = await sala(), { quem, id: l } = await leitor(id, 'rafa@fora.com')
  const q = ok(await P('beta/questionario', { id, titulo: 'Final da obra', cap: '', perguntas: PERGUNTAS }, autor)).questionarios[0]
  const antes = await abrir(quem)
  assert.deepEqual([antes.questionarios[0].liberado, antes.questionarios[0].quantas, antes.questionarios[0].perguntas], [false, 5, []])
  assert.ok(!/SEGREDO|Final da obra/.test(JSON.stringify(antes)), 'as perguntas não chegam antes da hora')
  nao(await P('leitura/responder-questionario', { ...quem, questionario: q.id, respostas: RESPOSTAS }), 409, /terminar a leitura/)
  await leu(quem, 'c1', 'c2', 'c3')
  assert.equal((await abrir(quem)).questionarios[0].perguntas.length, 5)
  nao(await P('leitura/responder-questionario', { ...quem, questionario: q.id, respostas: { nota: 5 } }), 400, /Falta responder/)
  ok(await P('leitura/responder-questionario', { ...quem, questionario: q.id, respostas: RESPOSTAS }))
  ok(await P('leitura/responder-questionario', { ...quem, questionario: q.id, respostas: { ...RESPOSTAS, nota: 5 } }))
  const d = await ver(id)
  assert.equal(d.respostas.length, 1)
  assert.deepEqual([d.respostas[0].leitor, d.respostas[0].respostas.nota, d.leitores[0].respondidos], [l, 5, 1])
  const avisos = ok(await P('comunidade/avisos', {}, autor)).avisos.filter((a: any) => a.post === id && a.tipo === 'beta-avaliou')
  assert.deepEqual(avisos.map((a: any) => a.destino), [`#/beta/${id}/avaliacoes`])
})

test('com resposta recebida as perguntas não mudam mais; o título muda; fechado, ninguém responde', async () => {
  const id = await sala(), a = await leitor(id, 'a@fora.com'), b = await leitor(id, 'b@fora.com')
  const base = { id, titulo: 'Sobre o 1', cap: 'c1', perguntas: PERGUNTAS }
  const q = ok(await P('beta/questionario', base, autor)).questionarios[0].id
  ok(await P('beta/questionario', { ...base, questionario: q, perguntas: PERGUNTAS.slice(0, 4) }, autor))
  await leu(a.quem, 'c1'); await leu(b.quem, 'c1')
  ok(await P('leitura/responder-questionario', { ...a.quem, questionario: q, respostas: RESPOSTAS }))
  nao(await P('beta/questionario', { ...base, questionario: q }, autor), 409, /não mudam mais/)
  assert.equal(ok(await P('beta/questionario', { ...base, questionario: q, titulo: 'Outro nome', perguntas: PERGUNTAS.slice(0, 4) }, autor)).questionarios[0].titulo, 'Outro nome')
  ok(await P('beta/questionario-abrir', { id, questionario: q, aberto: false }, autor))
  nao(await P('leitura/responder-questionario', { ...b.quem, questionario: q, respostas: RESPOSTAS }), 409, /fechou/)
  assert.deepEqual([(await abrir(a.quem)).questionarios.length, (await abrir(b.quem)).questionarios.length], [1, 0])
  nao(await P('beta/questionario-excluir', { id, questionario: q }, autor), 400, /confirmação/)
  assert.deepEqual([ok(await P('beta/questionario-excluir', { id, questionario: q, confirmo: true }, autor)).questionarios.length, (await ver(id)).respostas.length], [0, 0])
})

test('capítulo não liberado: nem o questionário nem a nota dele; sem a permissão, nada de avaliar', async () => {
  const id = await sala(), so = await leitor(id, 'so@fora.com', { caps: ['c1'] }), mudo = await leitor(id, 'mudo@fora.com', { avaliar: false })
  const q = ok(await P('beta/questionario', { id, titulo: 'Sobre o 2', cap: 'c2', perguntas: PERGUNTAS }, autor)).questionarios[0].id
  assert.equal((await abrir(so.quem)).questionarios.length, 0)
  nao(await P('leitura/responder-questionario', { ...so.quem, questionario: q, respostas: RESPOSTAS }), 409)
  nao(await P('leitura/avaliar', { ...so.quem, cap: 'c2', nota: 5 }), 403)
  ok(await P('leitura/avaliar', { ...so.quem, cap: 'c1', nota: 5 }))
  const m = await abrir(mudo.quem)
  assert.deepEqual([m.leitor.avaliar, m.questionarios.length], [false, 0])
  nao(await P('leitura/avaliar', { ...mudo.quem, cap: 'c1', nota: 5 }), 403, /não abriu/)
  await leu(mudo.quem, 'c2')
  nao(await P('leitura/responder-questionario', { ...mudo.quem, questionario: q, respostas: RESPOSTAS }), 403)
  nao(await P('beta/questionario', { id, titulo: 'X', cap: 'c1', perguntas: PERGUNTAS }, bia), 404)
  nao(await P('beta/questionario', { id, titulo: 'X', cap: 'nada', perguntas: PERGUNTAS }, autor), 400, /capítulo/)
})

test('notas: uma por capítulo e versão, mudam, saem, e só o autor as vê; a revogação não as apaga', async () => {
  const id = await sala(), a = await leitor(id, 'n1@fora.com', { outros: true }), b = await leitor(id, 'n2@fora.com', { outros: true })
  for (const nota of [2, 4]) ok(await P('leitura/avaliar', { ...a.quem, cap: 'c1', nota }))
  ok(await P('leitura/avaliar', { ...a.quem, cap: '', nota: 3 })); ok(await P('leitura/avaliar', { ...b.quem, cap: 'c1', nota: 1 }))
  for (const nota of [6, -1, 2.5, 'x']) nao(await P('leitura/avaliar', { ...a.quem, cap: 'c1', nota }), 400)
  assert.deepEqual((await abrir(b.quem)).notas.map((n: any) => n.nota), [1])
  assert.equal(ok(await P('leitura/avaliar', { ...b.quem, cap: 'c1', nota: 0 })).notas.length, 0)
  ok(await P('beta/versao', { id, capitulos: [1, 2].map(cap) }, autor))
  ok(await P('leitura/avaliar', { ...a.quem, cap: 'c1', nota: 5 })); ok(await P('leitura/avaliar', { ...a.quem, cap: '', nota: 5 }))
  ok(await P('beta/revogar', { id, leitor: a.id }, autor))
  const d = await ver(id)
  assert.deepEqual(d.notas.map((n: any) => [n.versao, n.cap, n.nota]).sort(), [[1, '', 3], [1, 'c1', 4], [2, '', 5], [2, 'c1', 5]])
  assert.equal(d.leitores.find((l: any) => l.id === a.id).nota, 5, 'a avaliação geral é a da versão mais nova')
})

test('quem tem conta recebe o questionário no sino; a tela aberta também fica sabendo quando ele é liberado', async () => {
  const id = await sala(), pessoas = ok(await P('comunidade/pessoas', { termo: 'bia' }, autor)).pessoas
  const r = ok(await P('beta/convidar', { id, modo: 'membro', pid: pessoas[0].pid }, autor)), codigo = r.leitores[0].codigo
  ok(await P('leitura/aceitar', { codigo, conta: true, termo: true }, bia))
  ok(await P('beta/questionario', { id, titulo: 'Sobre o 1', cap: 'c1', perguntas: PERGUNTAS }, autor))
  assert.equal(ok(await P('comunidade/avisos', {}, bia)).avisos.find((a: any) => a.tipo === 'beta-questionario')?.destino, '#/leitura/' + codigo)
  const rev = ok(await P('leitura/abrir', { codigo }, bia)).rev
  ok(await P('leitura/progresso', { codigo, cap: 'c1', bloco: 0, fracao: .4 }, bia))
  assert.equal(ok(await P('leitura/novidades', { codigo, rev, espera: 0 }, bia)).igual, true)
  ok(await P('leitura/progresso', { codigo, cap: 'c1', bloco: 1, fracao: 1 }, bia))
  assert.equal(ok(await P('leitura/novidades', { codigo, rev, espera: 0 }, bia)).questionarios[0].liberado, true)
})

test('cenário 7, cópia dos dados e exclusão: a avaliação acompanha a pessoa e sai com a sala', async () => {
  const id = await sala(), { quem } = await leitor(id, 'caio@fora.com')
  const q = ok(await P('beta/questionario', { id, titulo: 'Final', cap: '', perguntas: PERGUNTAS }, autor)).questionarios[0].id
  await leu(quem, 'c1', 'c2', 'c3')
  ok(await P('leitura/responder-questionario', { ...quem, questionario: q, respostas: RESPOSTAS })); ok(await P('leitura/avaliar', { ...quem, cap: '', nota: 4 }))
  ok(await P('leitura/aceitar', { ...quem, conta: true, termo: true }, caio))
  const depois = ok(await P('leitura/abrir', { codigo: quem.codigo }, caio))
  assert.deepEqual([depois.questionarios[0].minha.nota, depois.notas[0].nota], [4, 4])
  ok(await P('beta/excluir', { id, confirmo: true }, autor))
  for (const t of ['beta_notas', 'beta_questionarios', 'beta_respostas']) assert.equal(sv.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE sala = ?`).get(id)!.n, 0, t)
})

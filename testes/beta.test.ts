// A sala de leitores beta, pelo serviço de verdade: os sete critérios de aceite da história e as portas que não podem abrir.
import assert from 'node:assert/strict'
import { before, test } from 'node:test'
import { autorizados, conferirCapitulos, progressoDe, situacaoDe, trechoDe, type Bloco } from '../src/betaRegras.ts'
import { subirServico, type Resposta, type Servico } from './servico.ts'

const p = (t: string): Bloco => ({ t: 'p', x: [[t]] })
const cap = (n: number, texto = `Texto do capítulo ${n}, com SEGREDO${n} dentro.`) => ({ id: 'c' + n, titulo: `Capítulo ${n}`, sub: '', blocos: [p(texto), p('Francky observou a chama da vela.')] })
const seis = [1, 2, 3, 4, 5, 6].map(n => cap(n))
const DIA = 86_400_000

let sv: Servico, autor = '', bia = '', caio = ''
const P = (rota: string, corpo?: object, sessao?: string) => sv.pedir(rota, corpo, sessao)
const ok = (r: Resposta) => { assert.equal(r.s, 200, JSON.stringify(r).slice(0, 300)); return r }
const nao = (r: Resposta, s: number, frase?: RegExp) => { assert.equal(r.s, s, JSON.stringify(r).slice(0, 300)); if (frase) assert.match(r.erro ?? '', frase) }
const sala = async (mais: object = {}) => ok(await P('beta/criar', { livro: 'livro1', titulo: 'O Grito', autor: 'Ana', nome: 'Leitores de terror', capitulos: seis, ...mais }, autor))
const convidar = async (id: string, corpo: object) => { const r = ok(await P('beta/convidar', { id, ...corpo }, autor)); return r.leitores.find((l: any) => l.id === r.convite) }
const entrar = async (codigo: string, email: string, nome = 'Rafael') => ({ codigo, chave: ok(await P('leitura/aceitar', { codigo, nome, email, termo: true })).chave as string })

before(async () => { sv = await subirServico(); [autor, bia, caio] = [await sv.conta('ana'), await sv.conta('bia'), await sv.conta('caio')] }, { timeout: 120_000 })

test('cenário 1: a pessoa de fora valida o e-mail, aceita o termo e lê sem criar conta', async () => {
  const s = await sala(), l = await convidar(s.sala.id, { modo: 'email', nome: 'Rafael', email: 'Rafael@Fora.com' }), codigo = l.codigo
  assert.equal(l.situacao, 'pendente')
  const convite = ok(await P('leitura/abrir', { codigo }))
  assert.equal(convite.estado, 'convite')
  assert.ok(!/SEGREDO|fora\.com/i.test(JSON.stringify(convite)), 'o convite não entrega texto nem o e-mail')
  nao(await P('leitura/capitulo', { codigo, cap: 'c1' }), 401)
  nao(await P('leitura/aceitar', { codigo, nome: 'Rafael', email: 'rafael@fora.com' }), 400, /termo/)
  nao(await P('leitura/aceitar', { codigo, nome: 'X', email: 'outro@fora.com', termo: true }), 403, /e-mail/)
  const contas = sv.db.prepare('SELECT COUNT(*) AS n FROM contas').get()!.n
  const eu = await entrar(codigo, 'rafael@fora.com')
  assert.equal(sv.db.prepare('SELECT COUNT(*) AS n FROM contas').get()!.n, contas)
  const aberta = ok(await P('leitura/abrir', eu))
  assert.equal(aberta.capitulos.length, 6)
  assert.match(JSON.stringify(ok(await P('leitura/capitulo', { ...eu, cap: 'c1' }))), /SEGREDO1/)
  // a chave de um convite não abre outro, e no banco ela não aparece
  const outro = await convidar(s.sala.id, { modo: 'link', nome: 'Fernanda' })
  nao(await P('leitura/capitulo', { codigo: outro.codigo, chave: eu.chave, cap: 'c1' }), 401)
  assert.ok(!JSON.stringify(sv.db.prepare('SELECT * FROM beta_chaves').all()).includes(eu.chave))
  assert.equal(ok(await P('beta/sala', { id: s.sala.id }, autor)).leitores[0].situacao, 'aguardando')
})
test('cenário 2: capítulo não autorizado é recusado, também pelo endereço direto', async () => {
  const s = await sala(), l = await convidar(s.sala.id, { modo: 'email', nome: 'R', email: 'r@fora.com', caps: ['c1', 'c2', 'c3', 'c4', 'c5'] }), eu = await entrar(l.codigo, 'r@fora.com')
  const a = ok(await P('leitura/abrir', eu))
  assert.deepEqual(a.capitulos.map((c: any) => c.id), ['c1', 'c2', 'c3', 'c4', 'c5'])
  ok(await P('leitura/capitulo', { ...eu, cap: 'c5' }))
  nao(await P('leitura/capitulo', { ...eu, cap: 'c6' }), 403)
  nao(await P('leitura/progresso', { ...eu, cap: 'c6', bloco: 0, fracao: 1 }), 403)
  nao(await P('leitura/comentar', { ...eu, cap: 'c6', bloco: 0, ini: 0, blocoFim: 0, fim: 9, categoria: 'duvida', texto: 'x' }), 403)
  // tirar um capítulo vale no pedido seguinte
  ok(await P('beta/leitor', { id: s.sala.id, leitor: l.id, caps: ['c1'] }, autor))
  nao(await P('leitura/capitulo', { ...eu, cap: 'c5' }), 403)
})
test('cenário 3: o comentário guarda o trecho, a versão e o leitor; o autor responde e marca', async () => {
  const s = await sala(), id = s.sala.id, l = await convidar(id, { modo: 'link', nome: 'Mariana' }), eu = await entrar(l.codigo, 'm@fora.com', 'Mariana')
  const c = { ...eu, cap: 'c3', versao: 1, bloco: 1, ini: 0, blocoFim: 1, fim: 7, categoria: 'duvida', texto: 'Ouviu ou sentiu?' }
  nao(await P('leitura/comentar', { ...c, trecho: 'mentira do navegador' }), 409, /não confere/)
  const r = ok(await P('leitura/comentar', { ...c, trecho: 'Francky' }))
  assert.equal(r.comentarios[0].trecho, 'Francky')
  nao(await P('leitura/comentar', { ...c, fim: 0 }), 400); nao(await P('leitura/comentar', { ...c, bloco: 9, blocoFim: 9 }), 400); nao(await P('leitura/comentar', { ...c, categoria: 'constructor' }), 400)
  let d = ok(await P('beta/sala', { id }, autor))
  assert.deepEqual([d.comentarios[0].trecho, d.comentarios[0].versao, d.comentarios[0].leitor, d.comentarios[0].estado], ['Francky', 1, l.id, 'pendente'])
  const comentario = d.comentarios[0].id
  ok(await P('beta/responder', { id, comentario, texto: 'Vou deixar mais claro.' }, autor)); d = ok(await P('beta/marcar', { id, comentario, estado: 'resolvido' }, autor))
  assert.equal(d.comentarios[0].estado, 'resolvido')
  assert.equal(ok(await P('leitura/abrir', eu)).comentarios[0].resposta, 'Vou deixar mais claro.')
  nao(await P('leitura/apagar-comentario', { ...eu, comentario }), 409)
  // sem permissão, não comenta; a geral e a de parágrafo são independentes
  ok(await P('beta/leitor', { id, leitor: l.id, comentar: false }, autor))
  nao(await P('leitura/comentar', c), 403)
  ok(await P('leitura/comentar', { ...eu, categoria: 'geral', texto: 'Gostei da obra.' }))
  ok(await P('beta/editar', { id, nome: 'Sala', comentarios: false }, autor))
  nao(await P('leitura/comentar', { ...eu, categoria: 'geral', texto: 'E mais.' }), 403)
})
test('cenário 4: a leitura volta ao ponto em que parou, e o progresso é só do autorizado', async () => {
  const s = await sala(), l = await convidar(s.sala.id, { modo: 'link', nome: 'J', caps: ['c1', 'c2'] }), eu = await entrar(l.codigo, 'j@fora.com')
  ok(await P('leitura/progresso', { ...eu, cap: 'c1', bloco: 1, fracao: 1 }))
  const r = ok(await P('leitura/progresso', { ...eu, cap: 'c2', bloco: 1, fracao: .5 }))
  assert.deepEqual([r.pct, r.concluidos, r.total], [75, 1, 2])
  const a = ok(await P('leitura/abrir', eu))
  assert.deepEqual(a.posicao, { cap: 'c2', bloco: 1 })
  ok(await P('leitura/progresso', { ...eu, cap: 'c1', bloco: 0, fracao: .1 })) // reler não desfaz
  assert.equal(ok(await P('beta/sala', { id: s.sala.id }, autor)).leitores[0].pct, 75)
  ok(await P('leitura/progresso', { ...eu, cap: 'c2', bloco: 1, fracao: 1 }))
  assert.equal(ok(await P('beta/sala', { id: s.sala.id }, autor)).leitores[0].situacao, 'concluida')
  assert.ok(ok(await P('comunidade/avisos', {}, autor)).avisos.some((x: any) => x.tipo === 'beta-concluiu' && x.destino === '#/beta/' + s.sala.id))
})
test('cenário 5: revogar bloqueia na hora, guarda os comentários, e só um link novo reabre', async () => {
  const s = await sala(), id = s.sala.id, l = await convidar(id, { modo: 'email', email: 'c@fora.com', nome: 'Carlos' }), eu = await entrar(l.codigo, 'c@fora.com')
  ok(await P('leitura/comentar', { ...eu, categoria: 'geral', texto: 'Fica guardado.' }))
  ok(await P('beta/revogar', { id, leitor: l.id }, autor))
  for (const rota of ['abrir', 'capitulo', 'progresso', 'comentar']) nao(await P('leitura/' + rota, { ...eu, cap: 'c1' }), 403)
  nao(await P('leitura/aceitar', { codigo: l.codigo, nome: 'C', email: 'c@fora.com', termo: true }), 403)
  let d = ok(await P('beta/sala', { id }, autor))
  assert.deepEqual([d.leitores[0].situacao, d.comentarios.length], ['revogado', 1])
  d = ok(await P('beta/reautorizar', { id, leitor: l.id }, autor))
  assert.notEqual(d.leitores[0].codigo, l.codigo)
  nao(await P('leitura/abrir', eu), 404)
  nao(await P('leitura/capitulo', { codigo: d.leitores[0].codigo, chave: eu.chave, cap: 'c1' }), 401) // a chave antiga também morreu
  const volta = await entrar(d.leitores[0].codigo, 'c@fora.com')
  assert.equal(ok(await P('leitura/abrir', volta)).comentarios.length, 1)
})
test('prazo e sala encerrada fecham a leitura; reabrir devolve', async () => {
  const s = await sala(), id = s.sala.id, l = await convidar(id, { modo: 'link', nome: 'F' }), eu = await entrar(l.codigo, 'f@fora.com')
  ok(await P('beta/leitor', { id, leitor: l.id, prazo: Date.now() - 1000 }, autor))
  nao(await P('leitura/capitulo', { ...eu, cap: 'c1' }), 403, /prazo/)
  nao(await P('beta/reautorizar', { id, leitor: l.id, prazo: Date.now() - 1 }, autor), 400)
  ok(await P('beta/leitor', { id, leitor: l.id, prazo: Date.now() + DIA }, autor)); ok(await P('leitura/capitulo', { ...eu, cap: 'c1' }))
  ok(await P('beta/encerrar', { id }, autor)); nao(await P('leitura/abrir', eu), 403, /encerrou/)
  assert.equal(ok(await P('beta/sala', { id }, autor)).leitores.length, 1)
  ok(await P('beta/reabrir', { id }, autor)); ok(await P('leitura/abrir', eu))
})
test('cenário 6: a versão lida não muda sozinha, e o comentário fica na versão dele', async () => {
  const s = await sala(), id = s.sala.id, l = await convidar(id, { modo: 'link', nome: 'V' }), eu = await entrar(l.codigo, 'v@fora.com')
  const c = { ...eu, cap: 'c1', bloco: 1, ini: 0, blocoFim: 1, fim: 7, categoria: 'ritmo', texto: 'Na primeira.' }
  ok(await P('leitura/comentar', { ...c, versao: 1 }))
  const nova = ok(await P('beta/versao', { id, nota: 'Final reescrito', capitulos: [cap(1, 'Reescrito por inteiro.'), cap(2)] }, autor))
  assert.deepEqual([nova.sala.versao, nova.versoes.length, nova.comentarios[0].versao, nova.comentarios[0].trecho], [2, 2, 1, 'Francky'])
  const a = ok(await P('leitura/abrir', eu))
  assert.deepEqual([a.versao, a.nota, a.capitulos.length], [2, 'Final reescrito', 2])
  assert.match(JSON.stringify(ok(await P('leitura/capitulo', { ...eu, cap: 'c1' }))), /Reescrito/)
  assert.match(JSON.stringify(ok(await P('beta/capitulo', { id, versao: 1, cap: 'c1' }, autor))), /SEGREDO1/)
  // quem estava com a primeira aberta comenta a primeira
  const r = ok(await P('leitura/comentar', { ...c, versao: 1 })); assert.equal(r.comentarios.at(-1).versao, 1)
})
test('cenário 7: o convidado que cria conta leva o histórico; quem não prova quem é, não', async () => {
  const s = await sala(), id = s.sala.id, l = await convidar(id, { modo: 'email', email: 'bia@teste.local', nome: 'Bia' }), eu = await entrar(l.codigo, 'bia@teste.local')
  ok(await P('leitura/comentar', { ...eu, categoria: 'geral', texto: 'Antes da conta.' })); ok(await P('leitura/progresso', { ...eu, cap: 'c1', bloco: 1, fracao: 1 }))
  nao(await P('leitura/aceitar', { codigo: l.codigo, conta: true, termo: true }, caio), 403)
  nao(await P('leitura/capitulo', { codigo: l.codigo, cap: 'c1' }, bia), 401)
  ok(await P('leitura/aceitar', { codigo: l.codigo, conta: true, termo: true }, bia))
  const a = ok(await P('leitura/abrir', { codigo: l.codigo }, bia))
  assert.deepEqual([a.estado, a.comentarios.length, a.concluidos, a.leitor.membro], ['sala', 1, 1, true])
  assert.ok(ok(await P('beta/salas', {}, bia)).recebidas.some((x: any) => x.codigo === l.codigo))
  nao(await P('leitura/capitulo', { codigo: l.codigo, cap: 'c1' }, caio), 401)
})
test('convite de membro: avisa no sino, abre com a conta dele e com a de mais ninguém', async () => {
  const s = await sala(), id = s.sala.id, pid = ok(await P('comunidade/pessoas', { termo: 'caio' }, autor)).pessoas[0].pid
  const l = await convidar(id, { modo: 'membro', pid })
  nao(await P('beta/convidar', { id, modo: 'membro', pid }, autor), 409)
  const av = ok(await P('comunidade/avisos', {}, caio)).avisos.find((x: any) => x.tipo === 'beta-convite')
  assert.deepEqual([av.destino, av.trecho], ['#/leitura/' + l.codigo, 'O Grito'])
  nao(await P('leitura/aceitar', { codigo: l.codigo, nome: 'X', email: 'x@fora.com', termo: true }), 403); nao(await P('leitura/aceitar', { codigo: l.codigo, conta: true, termo: true }, bia), 403)
  ok(await P('leitura/aceitar', { codigo: l.codigo, conta: true, termo: true }, caio)); ok(await P('leitura/capitulo', { codigo: l.codigo, cap: 'c1' }, caio))
})
test('a sala é só de quem a criou, e os comentários dos outros começam escondidos', async () => {
  const s = await sala(), id = s.sala.id
  for (const rota of ['sala', 'editar', 'encerrar', 'excluir', 'versao', 'convidar', 'leitor', 'revogar', 'marcar', 'capitulo']) nao(await P('beta/' + rota, { id, nome: 'x', confirmo: true, modo: 'link' }, bia), 404)
  nao(await P('beta/salas'), 401)
  const a = await convidar(id, { modo: 'link', nome: 'Um' }), b = await convidar(id, { modo: 'link', nome: 'Dois', caps: ['c1'] })
  const um = await entrar(a.codigo, 'um@fora.com', 'Um'), dois = await entrar(b.codigo, 'dois@fora.com', 'Dois')
  for (const c of ['c1', 'c2']) ok(await P('leitura/comentar', { ...um, cap: c, bloco: 0, ini: 0, blocoFim: 0, fim: 5, categoria: 'favorito', texto: 'De um em ' + c }))
  assert.equal(ok(await P('leitura/abrir', dois)).comentarios.length, 0)
  ok(await P('beta/leitor', { id, leitor: b.id, caps: ['c1'], outros: true }, autor))
  const v = ok(await P('leitura/abrir', dois)).comentarios
  assert.deepEqual(v.map((x: any) => [x.texto, x.de, x.meu]), [['De um em c1', 'Um', false]]) // do capítulo que ele não lê, nada
  assert.ok(!JSON.stringify(v).includes('um@fora.com'))
})
test('link sem e-mail é de quem chega primeiro, e o e-mail errado trava depois de muitas tentativas', async () => {
  const s = await sala(), l = await convidar(s.sala.id, { modo: 'link', nome: 'Alguém' })
  await entrar(l.codigo, 'primeira@fora.com')
  for (let i = 0; i < 8; i++) nao(await P('leitura/aceitar', { codigo: l.codigo, nome: 'Z', email: `t${i}@fora.com`, termo: true }), 403)
  nao(await P('leitura/aceitar', { codigo: l.codigo, nome: 'Z', email: 'primeira@fora.com', termo: true }), 429)
  nao(await P('beta/convidar', { id: s.sala.id, modo: 'link' }, autor), 400)
})
test('excluir pede confirmação e não deixa nada; a obra grande entra em lotes', async () => {
  const grande = Array.from({ length: 80 }, (_, i) => cap(i + 1, 'palavra '.repeat(6000)))
  const s = await sala({ capitulos: grande }), id = s.sala.id
  assert.equal(s.capitulos.length, 80)
  const l = await convidar(id, { modo: 'link', nome: 'G' }), eu = await entrar(l.codigo, 'g@fora.com')
  assert.equal(ok(await P('leitura/capitulo', { ...eu, cap: 'c80' })).blocos.length, 2)
  nao(await P('beta/criar', { livro: 'x', nome: 'y', capitulos: [cap(1, 'palavra '.repeat(200_000))] }, autor), 413)
  nao(await P('beta/excluir', { id }, autor), 400); ok(await P('beta/excluir', { id, confirmo: true }, autor))
  for (const t of ['beta_versoes', 'beta_capitulos', 'beta_leitores', 'beta_comentarios', 'beta_acessos']) assert.equal(sv.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE sala = ?`).get(id)!.n, 0, t)
  nao(await P('leitura/abrir', eu), 404)
})
test('a cópia dos dados traz as salas, e excluir a conta leva tudo', async () => {
  const d = ok(await P('privacidade/exportar', {}, autor)).dados.leitoresBeta
  assert.ok(d.salas.length > 3 && d.leitores.length > 3 && d.comentariosRecebidos.length > 1)
  const senha = crypto.randomUUID(), dora = await sv.conta('dora', senha), n = (sql: string, ...v: string[]) => sv.db.prepare('SELECT COUNT(*) AS n FROM ' + sql).get(...v)!.n
  const dela = ok(await P('beta/criar', { livro: 'l', titulo: 'T', nome: 'N', capitulos: [cap(1)] }, dora)).sala.id
  // ela também lê e comenta na sala de outra pessoa
  const s = await sala(), l = await convidar(s.sala.id, { modo: 'link', nome: 'Dora' }), outro = await convidar(s.sala.id, { modo: 'link', nome: 'Fica' })
  ok(await P('leitura/aceitar', { codigo: l.codigo, conta: true, termo: true }, dora)); ok(await P('leitura/comentar', { codigo: l.codigo, categoria: 'geral', texto: 'oi' }, dora))
  ok(await P('conta/excluir', { senha }, dora))
  assert.equal(n('beta_salas WHERE id = ?', dela), 0); assert.equal(n('beta_capitulos WHERE sala = ?', dela), 0)
  assert.equal(n('beta_leitores WHERE id = ?', l.id), 0); assert.equal(n('beta_comentarios WHERE leitor = ?', l.id), 0)
  assert.equal(n('beta_leitores WHERE id = ?', outro.id), 1)
})
test('regras: progresso, situação, permissões e o que se aceita como texto', () => {
  const caps = [{ id: 'a', palavras: 999 }, { id: 'b', palavras: 1 }]
  assert.deepEqual(progressoDe(caps, { a: 1 }), { pct: 99, concluidos: 1, total: 2 }) // quase tudo não é tudo
  assert.equal(progressoDe([], {}).pct, 0)
  assert.deepEqual(autorizados(caps, '["x"]'), []); assert.deepEqual(autorizados(caps, 'quebrado'), []); assert.equal(autorizados(caps, '').length, 2)
  const l = { aceitoEm: 1, revogadoEm: 0, prazo: 0 }
  assert.equal(situacaoDe(l, 0, 0, 9), 'aguardando'); assert.equal(situacaoDe(l, 0, 3, 9), 'lendo'); assert.equal(situacaoDe(l, 5, 100, 9), 'expirado'); assert.equal(situacaoDe({ ...l, prazo: 20 }, 5, 3, 9), 'lendo'); assert.equal(situacaoDe({ ...l, revogadoEm: 2 }, 5, 3, 9), 'revogado')
  assert.throws(() => conferirCapitulos([{ id: 'a"]', titulo: '', blocos: [] }])); assert.throws(() => conferirCapitulos([{ id: 'a', titulo: '', blocos: [{ t: 'p', x: [[' ']] }] }]), /texto/)
  const [c] = conferirCapitulos([{ id: 'a', titulo: ' T ', blocos: [{ t: 'script', x: [['oi', 7], [3], 'x'] }] }]); assert.deepEqual(c.blocos, [{ t: 'p', x: [['oi', 3]] }])
  assert.equal(trechoDe([p('um dois'), p('três quatro')], 0, 3, 1, 4), 'dois\ntrês')
})

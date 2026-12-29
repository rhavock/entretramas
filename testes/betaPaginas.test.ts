// A sala de leitores beta com as páginas do autor: âncoras conferidas, notícias na hora e a mesma página dos dois lados.
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { after, before, test } from 'node:test'
import type { Bloco } from '../src/betaRegras.ts'
import { abrirPagina, type Pagina } from './navegador.ts'
import { subirServico, type Resposta, type Servico } from './servico.ts'

const p = (t: string): Bloco => ({ t: 'p', x: [[t]] })
const IMG = 'data:image/png;base64,' + 'A'.repeat(1_200_000), idImg = createHash('sha256').update(IMG).digest('hex')
const folha = (n: number, mais: object = {}) => ({ html: `<p>Era noite.</p><p>Era noite.</p><p>SEGREDO${n}</p>`, titulo: 'Cap ' + n, sub: '', avulsa: false, peca: '', secao: '', imgs: [], numero: n, pagina: n * 2 - 1, paginas: 2, inicio: 80, branca: false, ...mais })
const cap = (n: number, mais: object = {}) => ({ id: 'c' + n, titulo: 'Capítulo ' + n, sub: '', blocos: [p('Era noite.'), p('Era noite.'), p('SEGREDO' + n)], folha: folha(n, mais) })
const sumario = { id: 'sum', titulo: 'Sumário', sub: '', blocos: [{ t: 'h', x: [['Sumário']] }, p('Cap 1'), p('Título SECRETO')], folha: { ...folha(0), peca: 'sumario', avulsa: true, html: '<h2>Sumário</h2><p data-pag="1" data-cap="c1">Cap 1</p><p data-pag="3" data-cap="c2">Título SECRETO</p>' } }
const desenho = { pagina: { largura: 140, fonte: 'Literata' }, cores: { l: { fundo: '#ffffff' }, 'c:c1': { fundo: '#eeeeee' }, 'p:c2:0': { fundo: '#dddddd' } }, titulo: 'Obra', autor: 'Ana', total: 4, trocadas: [] }
let sv: Servico, autor = '', bia = '', pag: Pagina
const P = (rota: string, corpo?: object, sessao?: string) => sv.pedir(rota, corpo, sessao)
const ok = (r: Resposta) => { assert.equal(r.s, 200, JSON.stringify(r).slice(0, 300)); return r }
const nao = (r: Resposta, s: number, frase?: RegExp) => { assert.equal(r.s, s, JSON.stringify(r).slice(0, 300)); if (frase) assert.match(r.erro ?? '', frase) }
const sala = async (mais: object = {}) => ok(await P('beta/criar', { livro: 'l1', titulo: 'Obra', nome: 'Sala', capitulos: [cap(1), cap(2)], desenho, ...mais }, autor))
const leitor = async (id: string, corpo: object = {}, email = 'r@fora.com') => { const r = ok(await P('beta/convidar', { id, modo: 'link', nome: 'R', ...corpo }, autor)), l = r.leitores.find((x: any) => x.id === r.convite); return { l, eu: { codigo: l.codigo, chave: ok(await P('leitura/aceitar', { codigo: l.codigo, nome: 'R', email, termo: true })).chave as string } } }

before(async () => { [sv, pag] = await Promise.all([subirServico(), abrirPagina()]); [autor, bia] = [await sv.conta('ana'), await sv.conta('bia')] }, { timeout: 120_000 })
after(() => pag?.fechar())

test('âncora: vale a ocorrência escolhida, os limites são conferidos e repetir o envio não duplica', async () => {
  const s = await sala(), { eu } = await leitor(s.sala.id), envio = crypto.randomUUID()
  const c = { ...eu, cap: 'c1', versao: 1, bloco: 1, ini: 4, blocoFim: 2, fim: 7, trecho: 'noite.\nSEGREDO', categoria: 'duvida', texto: 'Qual?', envio }
  const r = ok(await P('leitura/comentar', c))
  assert.deepEqual([r.comentarios[0].bloco, r.comentarios[0].ini, r.comentarios[0].blocoFim, r.comentarios[0].fim, r.comentarios[0].alvo], [1, 4, 2, 7, 'trecho'])
  // a resposta se perdeu e a pessoa insistiu, com o texto já mudado
  const de = ok(await P('leitura/comentar', { ...c, texto: 'Qual delas?' }))
  assert.equal(de.comentarios.length, 1); assert.equal(de.comentarios[0].texto, 'Qual delas?')
  const outro = { ...c, envio: undefined }
  nao(await P('leitura/comentar', { ...outro, fim: 99 }), 400); nao(await P('leitura/comentar', { ...outro, blocoFim: 3 }), 400)
  nao(await P('leitura/comentar', { ...outro, ini: -1 }), 400); nao(await P('leitura/comentar', { ...outro, trecho: 'noite.' }), 409); nao(await P('leitura/comentar', { ...outro, texto: ' ' }), 400)
  assert.equal(ok(await P('leitura/comentar', { ...outro, bloco: 1, ini: 0, blocoFim: 1, fim: 10, trecho: 'Era noite.' })).comentarios[1].alvo, 'paragrafo')
  assert.equal(ok(await P('leitura/comentar', { ...eu, cap: '', bloco: -1, categoria: 'geral', texto: 'Gostei' })).comentarios[2].alvo, 'geral')
  // de outra pessoa, o número do envio não abre nada
  const { eu: ela } = await leitor(s.sala.id, {}, 'o@fora.com')
  nao(await P('leitura/comentar', { ...c, ...ela }), 409)
})
test('quem escreveu muda ou apaga enquanto o autor não tratou, e o histórico guarda os passos', async () => {
  const s = await sala(), id = s.sala.id, { eu } = await leitor(id), C = async (rota: string, x: object = {}) => P('leitura/' + rota, { ...eu, ...x })
  const comentario = ok(await C('comentar', { cap: 'c1', bloco: 0, ini: 0, blocoFim: 0, fim: 3, categoria: 'duvida', texto: 'um' })).novo
  assert.equal(ok(await C('editar-comentario', { comentario, texto: 'dois', categoria: 'ritmo' })).comentarios[0].texto, 'dois')
  nao(await C('editar-comentario', { comentario, texto: '', categoria: 'ritmo' }), 400)
  ok(await P('beta/responder', { id, comentario, texto: 'Certo' }, autor)); ok(await P('beta/marcar', { id, comentario, estado: 'resolvido' }, autor)); ok(await P('beta/marcar', { id, comentario, estado: 'pendente' }, autor))
  nao(await C('editar-comentario', { comentario, texto: 'três', categoria: 'ritmo' }), 409)
  assert.deepEqual(ok(await P('beta/historico', { id, comentario }, autor)).passos.map((x: any) => [x.tipo, x.valor]), [['editou', 'um'], ['resposta', 'Certo'], ['estado', 'resolvido'], ['estado', 'pendente']])
  nao(await P('beta/historico', { id, comentario }, bia), 404)
  // o sino leva ao comentário, e não só à sala
  assert.ok(ok(await P('comunidade/avisos', {}, autor)).avisos.some((x: any) => x.destino === `#/beta/${id}/${comentario}`))
})
test('ao vivo: a novidade chega em menos de dois segundos, com os totais do serviço, e a revogação corta a espera', async () => {
  const s = await sala(), id = s.sala.id, { l, eu } = await leitor(id), rev = ok(await P('beta/sala', { id }, autor)).rev
  assert.equal(ok(await P('beta/novidades', { id, rev, espera: 50 }, autor)).igual, true)
  const espera = P('beta/novidades', { id, rev }, autor)
  await new Promise(r => setTimeout(r, 150))
  const t0 = Date.now()
  ok(await P('leitura/comentar', { ...eu, cap: 'c1', bloco: 0, ini: 0, blocoFim: 0, fim: 3, categoria: 'duvida', texto: 'oi' }))
  const n = ok(await espera)
  assert.ok(Date.now() - t0 < 2000, `demorou ${Date.now() - t0} ms`)
  assert.deepEqual([n.comentarios.length, n.totais.comentarios, n.totais.pendentes], [1, 1, 1]); assert.ok(n.rev > rev)
  // o leitor recebe a resposta; e quem ficou para trás recebe tudo de uma vez ao voltar
  const minha = ok(await P('leitura/abrir', eu)).rev, dele = P('leitura/novidades', { ...eu, rev: minha })
  ok(await P('beta/responder', { id, comentario: n.comentarios[0].id, texto: 'Olá' }, autor))
  assert.equal(ok(await dele).comentarios[0].resposta, 'Olá')
  assert.equal(ok(await P('leitura/novidades', { ...eu, rev: 0 })).comentarios.length, 1)
  const aberto = P('leitura/novidades', { ...eu, rev: ok(await P('leitura/abrir', eu)).rev })
  ok(await P('beta/revogar', { id, leitor: l.id }, autor))
  const fim = await aberto
  // a chave do aparelho morre com o acesso; ao tentar reabrir, a pessoa fica sabendo
  assert.ok(fim.s === 401 || fim.s === 403, String(fim.s)); assert.ok(!JSON.stringify(fim).includes('Olá'))
  nao(await P('leitura/abrir', eu), 403)
  nao(await P('beta/novidades', { id, rev: 0 }, bia), 404)
}, { timeout: 20_000 })
test('a página do autor chega congelada, e só com o que a pessoa pode ler', async () => {
  const s = await sala({ capitulos: [sumario, cap(1, { imgs: [idImg] }), cap(2)] }), id = s.sala.id
  assert.equal(s.versoes[0].diagramada, true)
  assert.deepEqual(ok(await P('beta/imagens', { id, ids: [idImg] }, autor)).faltam, [idImg])
  nao(await P('beta/imagens', { id, imagens: { [idImg]: 'data:image/png;base64,AAAA' } }, autor), 400); nao(await P('beta/imagens', { id, imagens: { [idImg]: IMG } }, bia), 404)
  assert.deepEqual(ok(await P('beta/imagens', { id, ids: [idImg], imagens: { [idImg]: IMG } }, autor)).faltam, [])
  const { l, eu } = await leitor(id, { caps: ['sum', 'c1'] }), L = (rota: string, x: object = {}) => P('leitura/' + rota, { ...eu, ...x })
  const d = ok(await L('desenho'))
  assert.deepEqual(d.medidas.map((m: any) => [m.id, m.pagina, m.numero]), [['sum', 1, 0], ['c1', 1, 1]]); assert.deepEqual(Object.keys(d.desenho.cores), ['l', 'c:c1'])
  const sm = ok(await L('capitulo', { cap: 'sum' }))
  assert.ok(!JSON.stringify(sm).includes('SECRETO')); assert.equal(sm.blocos.length, 2)
  nao(await L('comentar', { cap: 'sum', bloco: 1, ini: 0, blocoFim: 1, fim: 3, categoria: 'duvida', texto: 'x' }), 400)
  assert.equal(ok(await L('capitulo', { cap: 'c1' })).folha.imgs[0], idImg)
  assert.equal(ok(await L('imagem', { cap: 'c1', img: idImg })).dados, IMG)
  nao(await L('imagem', { cap: 'sum', img: idImg }), 404); nao(await L('imagem', { cap: 'c2', img: idImg }), 403); nao(await L('capitulo', { cap: 'c2' }), 403)
  // a versão nova não puxa quem está lendo, mas o capítulo que o autor tirou da obra não continua aberto pela versão velha
  nao(await P('beta/versao', { id, capitulos: [cap(1, { imgs: ['f'.repeat(64)] })], desenho }, autor), 409, /imagens/)
  ok(await P('beta/leitor', { id, leitor: l.id }, autor)); ok(await L('capitulo', { cap: 'c2' }))
  ok(await P('beta/versao', { id, capitulos: [cap(1)], desenho }, autor))
  assert.equal(ok(await L('capitulo', { cap: 'c1', versao: 1 })).versao, 1); nao(await L('capitulo', { cap: 'c2', versao: 1 }), 409)
  ok(await P('beta/excluir', { id, confirmo: true }, autor))
  for (const t of ['beta_folhas', 'beta_desenhos', 'beta_imagens', 'beta_pulsos', 'beta_historico']) assert.equal(sv.db.prepare(`SELECT COUNT(*) AS n FROM ${t} WHERE sala = ?`).get(id)!.n, 0, t)
})
test('a sala antiga ganha as páginas sem perder comentários, e só se o texto for o mesmo', async () => {
  const velhos = [cap(1), cap(2)].map(({ folha: _, ...c }) => c), s = await sala({ capitulos: velhos, desenho: undefined }), id = s.sala.id, { eu } = await leitor(id)
  assert.equal(s.versoes[0].diagramada, false); assert.equal(ok(await P('leitura/desenho', eu)).desenho, null)
  ok(await P('leitura/comentar', { ...eu, cap: 'c1', bloco: 1, ini: 0, blocoFim: 1, fim: 3, categoria: 'duvida', texto: 'x' }))
  const mudado = { ...cap(1), blocos: [p('Era dia.'), p('Era noite.'), p('SEGREDO1')] }
  nao(await P('beta/diagramar', { id, capitulos: [mudado, cap(2)], desenho }, autor), 409, /mudou/)
  const d = ok(await P('beta/diagramar', { id, capitulos: [cap(1), cap(2)], desenho }, autor))
  assert.deepEqual([d.sala.versao, d.versoes[0].diagramada, d.comentarios.length], [1, true, 1])
  nao(await P('beta/diagramar', { id, capitulos: [cap(1), cap(2)], desenho }, autor), 409)
})

// ---------- no navegador: a página de verdade ----------
const longo = (n: number) => Array.from({ length: n }, (_, i) => `<p>Parágrafo ${i + 1}: <strong>a chama</strong> da vela tremia e <em>ninguém</em> dizia nada, porque dizer seria admitir que a noite tinha vencido outra vez. Era noite.</p>`).join('')
const FIGURA = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="200" height="120"><rect width="200" height="120" fill="#a33"/></svg>')
const livro = {
  titulo: 'A Vela', autor: 'Ana', cores: { 'p:c1:1': { fundo: '#f4e8d0', texto: '#3a2010' } },
  pagina: { fonte: 'Georgia', espelhadas: true, esq: 24, dir: 14, capNova: false, impar: false, viuvas: true, cabecalho: { ativo: true, par: 'autor', impar: 'capitulo' }, abertura: { altura: 'terco', numero: true, capitular: 3, ornamento: 'folha', separador: 'asteriscos' }, num: { ativa: true, onde: 'rodape', alinha: 'fora', inicio: 1, ocultas: 1, contar: true, romanos: false } },
  capitulos: [
    { id: 'rosto', titulo: 'Folha de rosto', avulsa: true, peca: 'rosto', html: '<p></p><p data-alinha="center" style="text-align:center"><span style="font-size: 28pt">A Vela</span></p>' },
    { id: 'sum', titulo: 'Sumário', avulsa: true, peca: 'sumario', html: '<h2>Sumário</h2>' },
    { id: 'c1', titulo: 'O começo', sub: 'primeira parte', html: longo(9) + `<p><img src="${FIGURA}" width="200" height="120"></p><p>***</p>` + longo(12) + '<p>Fim<sup data-nota="uma *nota* do autor"></sup> do capítulo.</p>' },
    { id: 'c2', titulo: 'O meio', html: longo(7) + '<ul><li><p>um</p></li><li><p>dois</p></li></ul><blockquote><p>Citação</p></blockquote>' },
  ],
}
test('fidelidade: cada letra, figura e número de página cai no mesmo lugar da prévia do autor', async () => {
  const r = await pag.chamar<{ paginas: number; iguais: number; diferentes: string[]; blocos: boolean; clip: boolean }>('fidelidadeBeta', livro)
  assert.ok(r.paginas >= 6, 'páginas: ' + r.paginas); assert.deepEqual(r.diferentes, []); assert.ok(r.iguais > 3500, 'posições conferidas: ' + r.iguais); assert.ok(r.blocos, 'o texto mapeado na página do leitor é o que foi publicado')
}, { timeout: 60_000 })
test('a seleção e o destaque: letra certa na ocorrência repetida, de uma página para outra e com qualquer zoom', async () => {
  const r = await pag.chamar<{ repetida: any; entre: any; escondido: any; texto: string; onde: number; esperada: number }>('selecaoBeta', livro)
  assert.deepEqual(r.repetida, { bloco: 4, ini: r.repetida.ini, blocoFim: 4, fim: r.repetida.ini + 'Era noite.'.length, texto: 'Era noite.' })
  assert.ok(r.entre.blocoFim >= r.entre.bloco && r.entre.texto.length > 20); assert.equal(r.entre.igualAoRiscado, true, JSON.stringify(r.entre))
  assert.equal(r.escondido, true, 'o que está atrás da janela não entra na seleção')
  assert.equal(r.onde, r.esperada)
}, { timeout: 60_000 })
test('o texto de outra pessoa não executa nem busca nada fora', async () => {
  const r = await pag.chamar<{ html: string; chamou: boolean; pagina: any }>('limpezaBeta')
  assert.equal(r.chamou, false); assert.ok(!/script|onerror|onclick|https?:|javascript|iframe|url\(|<svg|<style|fixed/i.test(r.html), r.html); assert.match(r.html, /<strong>fica<\/strong>/)
  assert.deepEqual([r.pagina.fonte, r.pagina.emblema, typeof r.pagina.largura], ['Literata', undefined, 'number'])
}, { timeout: 30_000 })

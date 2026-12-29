// Sala de leitores beta: o autor compartilha uma cópia parada no tempo da obra com pessoas de confiança e recebe o que
// elas acharam. Há duas portas. `beta` é a do autor (e a lista de convites de quem tem conta); `leitura` é a de quem lê,
// que pode não ter conta nenhuma. Quem decide o que cada um lê é sempre este arquivo, a cada pedido: revogar, vencer o
// prazo ou encerrar a sala vale no pedido seguinte, e capítulo não autorizado não sai daqui nem pelo endereço direto.
import { limparCodigo, sortear } from './admin'
import { estaAVista } from './moderacao'
import { Recusa, type Banco } from './portal'
import { aparelhoDe, registrar } from './privacidade'
import {
  autorizados, avaliavel, conferirAncora, conferirCapitulos, conferirDesenho, conferirPerguntas, conferirRespostas, ehCategoria, ehEstado, ehImagem, escritaSozinha, lerLidos, LIDO, MAX_CAPITULO, MAX_COMENTARIO, MAX_IMAGENS, MAX_LEITORES,
  MAX_QUESTIONARIOS, MAX_SALAS, MAX_VERSAO, palavrasDosBlocos, pecaDaFolha, prazoDe, progressoDe, situacaoDe, sumarioPara, TERMO_PADRAO, textoDoBloco, type Bloco, type CapituloBeta, type FolhaBeta, type MedidaBeta, type Pergunta, type Respostas,
} from '../src/betaRegras'

const MAX_ERROS = 8, ESPERA = 15 * 60_000, MAX_APARELHOS = 6, COMENTARIOS_POR_LEITOR = 1000, MAX_VERSOES = 30
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
const texto = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const inteiro = (v: unknown, max = Number.MAX_SAFE_INTEGER) => { const n = Math.floor(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0 }
const emailDe = (v: unknown) => { const e = String(v ?? '').trim().toLowerCase(); return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : '' }
const hex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const novoCodigo = () => sortear(20)

interface Sala { id: string; dono: string; livro: string; titulo: string; autor: string; nome: string; mensagem: string; termo: string; prazo: number; comentarios: number; versao: number; encerradaEm: number; criadaEm: number }
interface Leitor { id: string; sala: string; codigo: string; nome: string; email: string; dono: string; mensagem: string; caps: string; comentar: number; geral: number; outros: number; prazo: number; criadoEm: number; aceitoEm: number; ultimoEm: number; revogadoEm: number; cap: string; bloco: number; lidos: string; avaliar: number }
interface Cap { id: string; titulo: string; sub: string; palavras: number; peca: string }
interface Questionario { id: string; cap: string; capTitulo: string; titulo: string; perguntas: string; aberto: number; criadoEm: number }
interface Respondida { questionario: string; leitor: string; versao: number; respostas: string; em: number }
interface Nota { leitor: string; versao: number; cap: string; capTitulo: string; nota: number; em: number }
interface Comentario { id: string; versao: number; leitor: string; cap: string; capTitulo: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string; categoria: string; texto: string; estado: string; resposta: string; respostaEm: number; criadoEm: number; alvo: string }
/** Os comentários de antes da coluna `alvo` só sabem dizer se têm âncora. */
const alvoDe = (c: Comentario) => c.alvo || (c.bloco >= 0 ? 'trecho' : 'geral')

// ---------- o pulso: como as telas abertas ficam sabendo do que mudou ----------
/** Vai no mesmo lote da mudança: ou as duas coisas valem, ou nenhuma. */
const pulsar = (db: Banco, sala: string) => db.prepare('INSERT INTO beta_pulsos (sala, rev) VALUES (?, 1) ON CONFLICT(sala) DO UPDATE SET rev = rev + 1').bind(sala)
const revDe = async (db: Banco, sala: string) => (await db.prepare('SELECT rev FROM beta_pulsos WHERE sala = ?').bind(sala).first<{ rev: number }>())?.rev ?? 0
const PASSO = 1000, ESPERA_PULSO = 24_000
/** Segura o pedido até a sala mudar ou a espera acabar. Uma leitura de uma linha por segundo; o conteúdo só é montado, e a permissão conferida de novo, quando há o que contar. */
async function esperarPulso(db: Banco, sala: string, rev: number, espera: unknown) {
  const ate = Date.now() + (espera === undefined ? ESPERA_PULSO : Math.min(ESPERA_PULSO, inteiro(espera)))
  for (;;) {
    const agora = await revDe(db, sala)
    if (agora !== rev) return true
    const falta = ate - Date.now()
    if (falta <= 0) return false
    await new Promise(r => setTimeout(r, Math.min(PASSO, falta)))
  }
}
const anotar = (db: Banco, sala: string, comentario: string, tipo: 'editou' | 'estado' | 'resposta', valor: string, em: number) =>
  db.prepare('INSERT INTO beta_historico (sala, comentario, tipo, valor, em) VALUES (?, ?, ?, ?, ?)').bind(sala, comentario, tipo, valor, em)

const capsDe = async (db: Banco, sala: string, versao: number) =>
  (await db.prepare('SELECT id, titulo, sub, palavras, peca FROM beta_capitulos WHERE sala = ? AND versao = ? ORDER BY ordem').bind(sala, versao).all<Cap>()).results

/** O aviso no sino de quem tem conta. O mais novo toma o lugar do anterior da mesma pessoa e do mesmo tipo: dez comentários seguidos são um aviso. */
const avisar = (db: Banco, para: string, tipo: 'convite' | 'versao' | 'respondeu' | 'aceitou' | 'concluiu' | 'comentou' | 'questionario' | 'avaliou', de: string, sala: string, leitor: string, agora: number) => !para ? [] : [
  db.prepare('DELETE FROM com_avisos WHERE dono = ? AND tipo = ? AND post = ? AND comentario = ?').bind(para, 'beta-' + tipo, sala, leitor),
  db.prepare('INSERT INTO com_avisos (id, dono, tipo, de, post, comentario, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), para, 'beta-' + tipo, de, sala, leitor, agora),
]
const acesso = (db: Banco, l: { sala: string; id: string }, tipo: string, agente: string | null, agora: number) =>
  db.prepare('INSERT INTO beta_acessos (sala, leitor, tipo, aparelho, em) VALUES (?, ?, ?, ?, ?)').bind(l.sala, l.id, tipo, agente === null ? '' : aparelhoDe(agente), agora)

const TABELAS_DA_SALA = ['beta_versoes', 'beta_capitulos', 'beta_leitores', 'beta_comentarios', 'beta_acessos', 'beta_desenhos', 'beta_folhas', 'beta_imagens', 'beta_pulsos', 'beta_historico', 'beta_notas', 'beta_questionarios', 'beta_respostas']
const apagarSalas = (db: Banco, quais: string, arg: string) => [
  db.prepare(`DELETE FROM beta_chaves WHERE leitor IN (SELECT id FROM beta_leitores WHERE sala IN (SELECT id FROM beta_salas WHERE ${quais}))`).bind(arg),
  db.prepare(`DELETE FROM com_avisos WHERE tipo LIKE 'beta-%' AND post IN (SELECT id FROM beta_salas WHERE ${quais})`).bind(arg),
  ...TABELAS_DA_SALA.map(t => db.prepare(`DELETE FROM ${t} WHERE sala IN (SELECT id FROM beta_salas WHERE ${quais})`).bind(arg)),
  db.prepare(`DELETE FROM beta_salas WHERE ${quais}`).bind(arg),
]
/** Tudo o que a conta tem aqui sai com ela: as salas que abriu e a participação (com os comentários) nas dos outros. */
export const apagarBeta = (db: Banco, dono: string) => [
  ...apagarSalas(db, 'dono = ?', dono),
  db.prepare('DELETE FROM beta_historico WHERE comentario IN (SELECT id FROM beta_comentarios WHERE leitor IN (SELECT id FROM beta_leitores WHERE dono = ?))').bind(dono),
  ...['beta_chaves', 'beta_comentarios', 'beta_acessos', 'beta_notas', 'beta_respostas'].map(t => db.prepare(`DELETE FROM ${t} WHERE leitor IN (SELECT id FROM beta_leitores WHERE dono = ?)`).bind(dono)),
  db.prepare("DELETE FROM com_avisos WHERE tipo LIKE 'beta-%' AND comentario IN (SELECT id FROM beta_leitores WHERE dono = ?)").bind(dono),
  db.prepare('DELETE FROM beta_leitores WHERE dono = ?').bind(dono),
]

/** Guarda uma versão de leitura. Os capítulos vão em lotes, porque o banco limita os pedidos e o tamanho de cada um. */
function guardarVersao(db: Banco, sala: string, n: number, nota: string, caps: CapituloBeta[], agora: number) {
  const linhas = caps.map((c, ordem) => JSON.stringify({ id: c.id, ordem, titulo: c.titulo, sub: c.sub, palavras: palavrasDosBlocos(c.blocos), blocos: JSON.stringify(c.blocos), peca: pecaDaFolha(c.folha) }))
  const peso = (s: string) => new TextEncoder().encode(s).length
  const lotes: string[][] = []
  let noLote = Infinity, total = 0
  linhas.forEach((l, i) => {
    const p = peso(l)
    if (p > MAX_CAPITULO) throw new Recusa(413, `“${caps[i].titulo}” é grande demais para a sala. Divida o capítulo e tente de novo.`)
    if ((total += p) > MAX_VERSAO) throw new Recusa(413, 'A obra passa do tamanho que uma sala comporta. Escolha menos capítulos.')
    if (noLote + p > MAX_CAPITULO) { lotes.push([]); noLote = 0 }
    lotes[lotes.length - 1].push(l); noLote += p
  })
  return [
    db.prepare('INSERT INTO beta_versoes (sala, n, nota, criadaEm) VALUES (?, ?, ?, ?)').bind(sala, n, nota, agora),
    ...lotes.map(l => db.prepare(`INSERT INTO beta_capitulos (sala, versao, id, ordem, titulo, sub, palavras, blocos, peca)
      SELECT ?, ?, value ->> 'id', value ->> 'ordem', value ->> 'titulo', value ->> 'sub', value ->> 'palavras', value ->> 'blocos', value ->> 'peca' FROM json_each(?)`).bind(sala, n, '[' + l.join(',') + ']')),
  ]
}

const lerCapitulos = (v: unknown) => { try { return conferirCapitulos(v) } catch (e) { throw new Recusa(400, (e as Error).message) } }
/** A diagramação da versão. Só existe inteira: uma sala não mistura capítulos diagramados e capítulos sem página. */
function guardarDesenho(db: Banco, sala: string, n: number, caps: CapituloBeta[], v: unknown) {
  const d = conferirDesenho(v)
  if (!d) return []
  if (caps.some(c => !c.folha)) throw new Recusa(400, 'A diagramação chegou incompleta. Recarregue a página e tente de novo.')
  const peso = (s: string) => new TextEncoder().encode(s).length, dados = JSON.stringify(d)
  if (peso(dados) > MAX_CAPITULO) throw new Recusa(413, 'O emblema da abertura dos capítulos é grande demais para a sala. Troque por uma imagem menor na diagramação.')
  let total = 0
  return [
    db.prepare('INSERT INTO beta_desenhos (sala, versao, dados) VALUES (?, ?, ?)').bind(sala, n, dados),
    ...caps.map(c => {
      const f = JSON.stringify(c.folha), p = peso(f)
      if (p > MAX_CAPITULO) throw new Recusa(413, `“${c.titulo}” é grande demais para a sala. Divida o capítulo e tente de novo.`)
      if ((total += p) > MAX_VERSAO) throw new Recusa(413, 'A obra passa do tamanho que uma sala comporta. Escolha menos capítulos.')
      return db.prepare('INSERT INTO beta_folhas (sala, versao, id, dados) VALUES (?, ?, ?, ?)').bind(sala, n, c.id, f)
    }),
  ]
}
const imagensDa = async (db: Banco, sala: string) => new Set((await db.prepare('SELECT DISTINCT id FROM beta_imagens WHERE sala = ?').bind(sala).all<{ id: string }>()).results.map(x => x.id))
/** As figuras vão antes da versão que as usa, em pedidos próprios, para um pedido só não carregar a obra inteira. A que já está na sala não é gravada de novo. */
async function guardarImagens(db: Banco, sala: string, v: unknown) {
  const vieram = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>, ja = await imagensDa(db, sala)
  let total = (await db.prepare('SELECT COALESCE(SUM(LENGTH(dados)), 0) AS n FROM beta_imagens WHERE sala = ?').bind(sala).first<{ n: number }>())?.n ?? 0
  for (const [id, d] of Object.entries(vieram)) {
    if (ja.has(id)) continue
    if (typeof d !== 'string' || !/^data:image\/(png|jpeg|gif|webp|avif|svg\+xml)[;,]/.test(d) || await sha(d) !== id) throw new Recusa(400, 'Uma imagem da obra chegou com defeito. Recarregue a página e tente de novo.')
    if ((total += d.length) > MAX_IMAGENS) throw new Recusa(413, 'As imagens da obra passam do que uma sala comporta. Reduza as maiores ou escolha menos capítulos.')
    const partes: string[] = []
    for (let i = 0; i < d.length; i += 1_000_000) partes.push(d.slice(i, i + 1_000_000))
    for (let i = 0; i < partes.length; i += 4) await db.batch(partes.slice(i, i + 4).map((p, k) => db.prepare('INSERT OR REPLACE INTO beta_imagens (sala, id, parte, dados) VALUES (?, ?, ?, ?)').bind(sala, id, i + k, p)))
  }
}
/** Uma versão não entra em leitura com figura faltando: o leitor veria um buraco na página do autor. */
async function conferirImagens(db: Banco, sala: string, caps: CapituloBeta[]) {
  const ja = await imagensDa(db, sala)
  if (caps.some(c => c.folha?.imgs.some(i => !ja.has(i)))) throw new Recusa(409, 'As imagens da obra não chegaram inteiras. Tente enviar de novo.')
}
/** As figuras que nenhuma versão usa: sobras de um envio que não terminou. */
const limparImagens = (db: Banco, sala: string) => db.prepare('DELETE FROM beta_imagens WHERE sala = ? AND id NOT IN (SELECT j.value FROM beta_folhas f, json_each(f.dados, \'$.imgs\') j WHERE f.sala = ?)').bind(sala, sala)
const imagemDe = async (db: Banco, sala: string, id: string) => {
  const r = (await db.prepare('SELECT dados FROM beta_imagens WHERE sala = ? AND id = ? ORDER BY parte').bind(sala, id).all<{ dados: string }>()).results
  if (!r.length) throw new Recusa(404, 'Esta imagem não está mais na sala.')
  return { dados: r.map(x => x.dados).join('') }
}
const folhaDe = async (db: Banco, sala: string, versao: number, id: string) => {
  const f = await db.prepare('SELECT dados FROM beta_folhas WHERE sala = ? AND versao = ? AND id = ?').bind(sala, versao, id).first<{ dados: string }>()
  return f ? JSON.parse(f.dados) as FolhaBeta : null
}
/** A página do livro e o lugar de cada parte nela; sem capítulos que a pessoa não pode ler. */
async function desenhoDe(db: Banco, sala: string, versao: number, pode: (id: string) => boolean) {
  const [d, ms] = await Promise.all([
    db.prepare('SELECT dados FROM beta_desenhos WHERE sala = ? AND versao = ?').bind(sala, versao).first<{ dados: string }>(),
    db.prepare("SELECT f.id, f.dados ->> 'numero' AS numero, f.dados ->> 'pagina' AS pagina, f.dados ->> 'paginas' AS paginas, f.dados ->> 'inicio' AS inicio, f.dados ->> 'branca' AS branca FROM beta_folhas f JOIN beta_capitulos c ON c.sala = f.sala AND c.versao = f.versao AND c.id = f.id WHERE f.sala = ? AND f.versao = ? ORDER BY c.ordem").bind(sala, versao).all<MedidaBeta>(),
  ])
  if (!d) return { desenho: null, medidas: [] }
  const desenho = JSON.parse(d.dados) as { cores: Record<string, unknown> }
  // as chaves de cor levam o id do capítulo: as dos que a pessoa não lê ficam aqui
  desenho.cores = Object.fromEntries(Object.entries(desenho.cores).filter(([k]) => k === 'l' || pode(k.startsWith('p:') ? k.slice(2, k.lastIndexOf(':')) : k.slice(2))))
  return { desenho, medidas: ms.results.filter(m => pode(m.id)).map(m => ({ ...m, branca: !!m.branca })) }
}

const permissoesDe = (c: Record<string, unknown>, caps: Cap[]) => {
  let lista = ''
  if (c.caps !== undefined && c.caps !== '' && c.caps !== null) {
    const ids = Array.isArray(c.caps) ? caps.filter(x => (c.caps as unknown[]).includes(x.id)).map(x => x.id) : []
    if (!ids.length) throw new Recusa(400, 'Escolha pelo menos um capítulo para este leitor.')
    lista = JSON.stringify(ids)
  }
  return { caps: lista, comentar: c.comentar === false ? 0 : 1, geral: c.geral === false ? 0 : 1, outros: c.outros === true ? 1 : 0, avaliar: c.avaliar === false ? 0 : 1, prazo: inteiro(c.prazo) }
}

// ---------- a porta do autor ----------
export async function beta(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()
  const minha = async () => {
    const s = await db.prepare('SELECT * FROM beta_salas WHERE id = ? AND dono = ?').bind(cortar(corpo.id, 60), eu).first<Sala>()
    if (!s) throw new Recusa(404, 'Esta sala não existe mais ou não é sua.')
    return s
  }
  const leitorDa = async (s: Sala) => {
    const l = await db.prepare('SELECT * FROM beta_leitores WHERE id = ? AND sala = ?').bind(cortar(corpo.leitor, 60), s.id).first<Leitor>()
    if (!l) throw new Recusa(404, 'Este leitor não está mais na sala.')
    return l
  }

  const abrir = async (idSala: string) => {
    // o pulso é lido antes do conteúdo: se algo mudar no meio, a tela recebe um número antigo e pergunta de novo
    const rev = await revDe(db, idSala)
    const s = await db.prepare('SELECT * FROM beta_salas WHERE id = ? AND dono = ?').bind(idSala, eu).first<Sala>()
    if (!s) throw new Recusa(404, 'Esta sala não existe mais ou não é sua.')
    const [caps, versoes, leitores, comentarios, acessos, totais, questionarios, respostas, notas] = await Promise.all([
      capsDe(db, s.id, s.versao),
      db.prepare('SELECT n, nota, criadaEm, EXISTS (SELECT 1 FROM beta_desenhos d WHERE d.sala = v.sala AND d.versao = v.n) AS diagramada FROM beta_versoes v WHERE sala = ? ORDER BY n DESC').bind(s.id).all<{ n: number; nota: string; criadaEm: number; diagramada: number }>(),
      db.prepare('SELECT * FROM beta_leitores WHERE sala = ? ORDER BY criadoEm, id').bind(s.id).all<Leitor>(),
      db.prepare('SELECT * FROM beta_comentarios WHERE sala = ? ORDER BY criadoEm DESC, id LIMIT 3000').bind(s.id).all<Comentario>(),
      db.prepare('SELECT leitor, tipo, aparelho, em FROM beta_acessos WHERE sala = ? ORDER BY em DESC LIMIT 100').bind(s.id).all<{ leitor: string; tipo: string; aparelho: string; em: number }>(),
      db.prepare("SELECT COUNT(*) AS n, COALESCE(SUM(estado = 'pendente'), 0) AS abertos FROM beta_comentarios WHERE sala = ?").bind(s.id).first<{ n: number; abertos: number }>(),
      db.prepare('SELECT * FROM beta_questionarios WHERE sala = ? ORDER BY criadoEm, id').bind(s.id).all<Questionario>(),
      db.prepare('SELECT questionario, leitor, versao, respostas, em FROM beta_respostas WHERE sala = ? ORDER BY criadoEm').bind(s.id).all<Respondida>(),
      db.prepare('SELECT leitor, versao, cap, capTitulo, nota, em FROM beta_notas WHERE sala = ? ORDER BY em').bind(s.id).all<Nota>(),
    ])
    return {
      questionarios: questionarios.results.map(({ id, cap, capTitulo, titulo, perguntas, aberto, criadoEm }) => ({ id, cap, capTitulo, titulo, perguntas: JSON.parse(perguntas) as Pergunta[], aberto: !!aberto, criadoEm })),
      respostas: respostas.results.map(r => ({ ...r, respostas: JSON.parse(r.respostas) as Respostas })), notas: notas.results,
      rev, totais: { comentarios: totais?.n ?? 0, pendentes: totais?.abertos ?? 0 },
      sala: { id: s.id, livro: s.livro, titulo: s.titulo, autor: s.autor, nome: s.nome, mensagem: s.mensagem, termo: s.termo, prazo: s.prazo, comentarios: !!s.comentarios, versao: s.versao, encerradaEm: s.encerradaEm, criadaEm: s.criadaEm },
      capitulos: caps, versoes: versoes.results.map(v => ({ ...v, diagramada: !!v.diagramada })), acessos: acessos.results,
      leitores: leitores.results.map(l => {
        const lidos = lerLidos(l.lidos), p = progressoDe(autorizados(caps, l.caps), lidos)
        return {
          id: l.id, codigo: l.codigo, nome: l.nome, email: l.email, membro: !!l.dono, caps: l.caps ? JSON.parse(l.caps) as string[] : null,
          comentar: !!l.comentar, geral: !!l.geral, outros: !!l.outros, avaliar: !!l.avaliar, prazo: l.prazo, criadoEm: l.criadoEm, aceitoEm: l.aceitoEm, ultimoEm: l.ultimoEm,
          cap: caps.find(c => c.id === l.cap)?.titulo ?? '', ...p, situacao: situacaoDe(l, s.prazo, p.pct, agora),
          comentarios: comentarios.results.filter(c => c.leitor === l.id).length, respondidos: respostas.results.filter(r => r.leitor === l.id).length,
          // a nota da obra na versão mais nova que a pessoa avaliou
          nota: notas.results.filter(n => n.leitor === l.id && !n.cap).sort((a, b) => b.versao - a.versao)[0]?.nota ?? 0,
          lidos: caps.filter(c => (Number(lidos[c.id]) || 0) >= LIDO).map(c => c.id),
        }
      }),
      comentarios: comentarios.results.map(({ ...c }) => ({ id: c.id, versao: c.versao, leitor: c.leitor, cap: c.cap, capTitulo: c.capTitulo, bloco: c.bloco, ini: c.ini, blocoFim: c.blocoFim, fim: c.fim, trecho: c.trecho, categoria: c.categoria, texto: c.texto, estado: c.estado, resposta: c.resposta, respostaEm: c.respostaEm, criadoEm: c.criadoEm, alvo: alvoDe(c) })),
    }
  }

  if (rota === 'salas') {
    const [salas, caps, leitores, falas, recebidas] = await Promise.all([
      db.prepare('SELECT * FROM beta_salas WHERE dono = ? ORDER BY criadaEm DESC').bind(eu).all<Sala>(),
      db.prepare('SELECT c.sala, c.id, c.palavras FROM beta_capitulos c JOIN beta_salas s ON s.id = c.sala AND s.versao = c.versao WHERE s.dono = ? ORDER BY c.ordem').bind(eu).all<{ sala: string; id: string; palavras: number }>(),
      db.prepare('SELECT l.sala, l.caps, l.lidos, l.aceitoEm, l.revogadoEm, l.prazo FROM beta_leitores l JOIN beta_salas s ON s.id = l.sala WHERE s.dono = ?').bind(eu).all<Leitor>(),
      db.prepare("SELECT c.sala, COUNT(*) AS n, SUM(c.estado = 'pendente') AS abertos FROM beta_comentarios c JOIN beta_salas s ON s.id = c.sala WHERE s.dono = ? GROUP BY c.sala").bind(eu).all<{ sala: string; n: number; abertos: number }>(),
      db.prepare(`SELECT l.codigo, l.aceitoEm, l.prazo, s.prazo AS prazoSala, s.nome, s.titulo, s.autor FROM beta_leitores l JOIN beta_salas s ON s.id = l.sala
        WHERE l.dono = ? AND l.revogadoEm = 0 AND s.encerradaEm = 0 ORDER BY l.criadoEm DESC LIMIT 100`).bind(eu).all<{ codigo: string; aceitoEm: number; prazo: number; prazoSala: number; nome: string; titulo: string; autor: string }>(),
    ])
    return {
      salas: salas.results.map(s => {
        const meusCaps = caps.results.filter(c => c.sala === s.id), f = falas.results.find(x => x.sala === s.id)
        const gente = leitores.results.filter(l => l.sala === s.id && !l.revogadoEm).map(l => ({ l, p: progressoDe(autorizados(meusCaps, l.caps), lerLidos(l.lidos)).pct }))
        const aceitos = gente.filter(g => g.l.aceitoEm)
        return {
          id: s.id, livro: s.livro, titulo: s.titulo, nome: s.nome, versao: s.versao, prazo: s.prazo, encerradaEm: s.encerradaEm, criadaEm: s.criadaEm, capitulos: meusCaps.length,
          convidados: gente.length, aceitos: aceitos.length, concluidas: aceitos.filter(g => g.p >= 100).length,
          progresso: aceitos.length ? Math.round(aceitos.reduce((n, g) => n + g.p, 0) / aceitos.length) : 0, comentarios: f?.n ?? 0, pendentes: f?.abertos ?? 0,
        }
      }),
      recebidas: recebidas.results.map(r => ({ codigo: r.codigo, aceito: !!r.aceitoEm, prazo: prazoDe(r.prazo, r.prazoSala), nome: r.nome, titulo: r.titulo, autor: r.autor })).filter(r => !r.prazo || r.prazo > agora),
    }
  }

  if (rota === 'criar') {
    const nome = cortar(corpo.nome, 120), livro = cortar(corpo.livro, 60)
    if (!nome) throw new Recusa(400, 'Dê um nome à sala.')
    if (!livro) throw new Recusa(400, 'Escolha o manuscrito da sala.')
    const n = await db.prepare('SELECT COUNT(*) AS n FROM beta_salas WHERE dono = ?').bind(eu).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_SALAS) throw new Recusa(409, `Você já tem ${MAX_SALAS} salas. Exclua uma que não usa mais para abrir outra.`)
    const id = crypto.randomUUID(), titulo = cortar(corpo.titulo, 200) || 'Livro sem título', caps = lerCapitulos(corpo.capitulos)
    // as figuras sobem logo depois, uma parte por pedido; até lá ninguém foi convidado, e se elas falharem o site desfaz a sala
    await db.batch([
      db.prepare('INSERT INTO beta_salas (id, dono, livro, titulo, autor, nome, mensagem, termo, prazo, comentarios, versao, criadaEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
        .bind(id, eu, livro, titulo, cortar(corpo.autor, 120), nome, texto(corpo.mensagem, 1000), texto(corpo.termo, 2000) || TERMO_PADRAO, inteiro(corpo.prazo), corpo.comentarios === false ? 0 : 1, agora),
      ...guardarVersao(db, id, 1, '', caps, agora), ...guardarDesenho(db, id, 1, caps, corpo.desenho), pulsar(db, id),
    ])
    await registrar(db, eu, 'publicacao', { alvo: titulo, detalhe: 'Sala de leitores beta criada' })
    return abrir(id)
  }
  if (rota === 'sala') return abrir((await minha()).id)
  // a tela do autor fica com este pedido aberto: ele volta quando a sala muda, já com o estado confirmado
  if (rota === 'novidades') {
    const s = await minha(), rev = inteiro(corpo.rev)
    return await esperarPulso(db, s.id, rev, corpo.espera) ? abrir(s.id) : { igual: true, rev }
  }
  // sem `imagens`, só diz quais ainda faltam: a versão nova quase sempre repete as figuras da anterior
  if (rota === 'imagens') {
    const s = await minha()
    if (corpo.imagens) await guardarImagens(db, s.id, corpo.imagens)
    const ja = await imagensDa(db, s.id)
    return { faltam: (Array.isArray(corpo.ids) ? corpo.ids : []).filter(ehImagem).filter(i => !ja.has(i)) }
  }
  if (rota === 'editar') {
    const s = await minha(), nome = cortar(corpo.nome, 120)
    if (!nome) throw new Recusa(400, 'Dê um nome à sala.')
    await db.batch([db.prepare('UPDATE beta_salas SET nome = ?, mensagem = ?, termo = ?, prazo = ?, comentarios = ? WHERE id = ?')
      .bind(nome, texto(corpo.mensagem, 1000), texto(corpo.termo, 2000) || TERMO_PADRAO, inteiro(corpo.prazo), corpo.comentarios === false ? 0 : 1, s.id), pulsar(db, s.id)])
    return abrir(s.id)
  }
  if (rota === 'encerrar' || rota === 'reabrir') {
    const s = await minha()
    await db.batch([db.prepare('UPDATE beta_salas SET encerradaEm = ? WHERE id = ?').bind(rota === 'encerrar' ? agora : 0, s.id), pulsar(db, s.id)])
    return abrir(s.id)
  }
  if (rota === 'excluir') {
    const s = await minha()
    if (corpo.confirmo !== true) throw new Recusa(400, 'Excluir a sala precisa de confirmação.') // RN09
    await db.batch(apagarSalas(db, 'id = ?', s.id))
    await registrar(db, eu, 'publicacao', { alvo: s.titulo, detalhe: 'Sala de leitores beta excluída' })
    return { ok: true }
  }
  // uma versão nova só existe quando o autor a manda; a anterior fica, com os comentários dela (RF10, RN10)
  if (rota === 'versao') {
    const s = await minha()
    if (s.versao >= MAX_VERSOES) throw new Recusa(409, `Esta sala já chegou a ${MAX_VERSOES} versões. Abra outra sala para continuar.`)
    const n = s.versao + 1, gente = (await db.prepare('SELECT * FROM beta_leitores WHERE sala = ? AND aceitoEm > 0 AND revogadoEm = 0').bind(s.id).all<Leitor>()).results
    const caps = lerCapitulos(corpo.capitulos), partes = [...guardarVersao(db, s.id, n, texto(corpo.nota, 500), caps, agora), ...guardarDesenho(db, s.id, n, caps, corpo.desenho)]
    await conferirImagens(db, s.id, caps)
    await db.batch([
      ...partes, limparImagens(db, s.id), pulsar(db, s.id),
      db.prepare('UPDATE beta_salas SET versao = ? WHERE id = ?').bind(n, s.id),
    ])
    const avisos = s.encerradaEm ? [] : gente.flatMap(l => avisar(db, l.dono, 'versao', eu, s.id, l.id, agora))
    for (let i = 0; i < avisos.length; i += 40) await db.batch(avisos.slice(i, i + 40)).catch(() => {})
    return abrir(s.id)
  }

  // a sala de antes da diagramação ganha as páginas sem mudar de versão, e só se o texto for letra por letra o mesmo:
  // é ele que sustenta os comentários e o progresso que já existem
  if (rota === 'diagramar') {
    const s = await minha(), caps = lerCapitulos(corpo.capitulos)
    const velhos = (await db.prepare('SELECT id, titulo, blocos FROM beta_capitulos WHERE sala = ? AND versao = ? ORDER BY ordem').bind(s.id, s.versao).all<{ id: string; titulo: string; blocos: string }>()).results
    if (await db.prepare('SELECT 1 AS x FROM beta_desenhos WHERE sala = ? AND versao = ?').bind(s.id, s.versao).first()) throw new Recusa(409, 'Esta versão já está com a diagramação.')
    const igual = (a: Bloco[], b: Bloco[]) => a.length === b.length && a.every((x, i) => x.t === b[i].t && textoDoBloco(x) === textoDoBloco(b[i]))
    const mudou = velhos.find((v, i) => caps[i]?.id !== v.id || !igual(JSON.parse(v.blocos) as Bloco[], caps[i].blocos))
    if (mudou || velhos.length !== caps.length) throw new Recusa(409, `O manuscrito mudou desde a versão ${s.versao}${mudou ? ` (em “${mudou.titulo}”)` : ''}. Para não tirar os comentários do lugar, envie uma versão nova: os convites e os comentários continuam.`)
    const partes = guardarDesenho(db, s.id, s.versao, caps, corpo.desenho)
    if (!partes.length) throw new Recusa(400, 'A diagramação não chegou. Recarregue a página e tente de novo.')
    await conferirImagens(db, s.id, caps)
    await db.batch([...partes, ...caps.map(c => db.prepare('UPDATE beta_capitulos SET peca = ? WHERE sala = ? AND versao = ? AND id = ?').bind(pecaDaFolha(c.folha), s.id, s.versao, c.id)), limparImagens(db, s.id), pulsar(db, s.id)])
    return abrir(s.id)
  }

  if (rota === 'convidar') {
    const s = await minha(), perm = permissoesDe(corpo, await capsDe(db, s.id, s.versao))
    if (s.encerradaEm) throw new Recusa(409, 'A sala está encerrada. Reabra para convidar mais gente.')
    const n = await db.prepare('SELECT COUNT(*) AS n FROM beta_leitores WHERE sala = ?').bind(s.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_LEITORES) throw new Recusa(409, `Uma sala recebe até ${MAX_LEITORES} leitores.`)
    let dono = '', nome = cortar(corpo.nome, 80), email = ''
    if (corpo.modo === 'membro') {
      const p = await db.prepare('SELECT p.dono, c.nome, f.pseudonimo FROM com_pessoas p JOIN contas c ON c.dono = p.dono LEFT JOIN perfis f ON f.dono = p.dono WHERE p.pid = ?').bind(cortar(corpo.pid, 60)).first<{ dono: string; nome: string; pseudonimo: string | null }>()
      if (!p || !(await estaAVista(db, eu, p.dono))) throw new Recusa(404, 'Não encontrei essa pessoa.')
      if (p.dono === eu) throw new Recusa(400, 'A sala já é sua: você não precisa de convite.')
      if (await db.prepare('SELECT 1 AS x FROM beta_leitores WHERE sala = ? AND dono = ?').bind(s.id, p.dono).first()) throw new Recusa(409, 'Esta pessoa já está na sala.')
      dono = p.dono; nome = p.pseudonimo || p.nome
    } else {
      email = emailDe(corpo.email)
      if (corpo.modo === 'email' && !email) throw new Recusa(400, 'Informe um e-mail válido.')
      if (!nome && !email) throw new Recusa(400, 'Escreva para quem é este link: cada convite é de uma pessoa só.') // RN04
      if (email && await db.prepare('SELECT 1 AS x FROM beta_leitores WHERE sala = ? AND email = ?').bind(s.id, email).first()) throw new Recusa(409, 'Já existe um convite para este e-mail nesta sala.')
    }
    const l = crypto.randomUUID()
    await db.batch([
      db.prepare('INSERT INTO beta_leitores (id, sala, codigo, nome, email, dono, mensagem, caps, comentar, geral, outros, avaliar, prazo, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(l, s.id, novoCodigo(), nome, email, dono, texto(corpo.mensagem, 1000), perm.caps, perm.comentar, perm.geral, perm.outros, perm.avaliar, perm.prazo, agora),
      pulsar(db, s.id),
      ...avisar(db, dono, 'convite', eu, s.id, l, agora),
    ])
    return { ...(await abrir(s.id)), convite: l }
  }
  if (rota === 'leitor') {
    const s = await minha(), l = await leitorDa(s), p = permissoesDe(corpo, await capsDe(db, s.id, s.versao))
    await db.batch([db.prepare('UPDATE beta_leitores SET caps = ?, comentar = ?, geral = ?, outros = ?, avaliar = ?, prazo = ? WHERE id = ?').bind(p.caps, p.comentar, p.geral, p.outros, p.avaliar, p.prazo, l.id), pulsar(db, s.id)])
    return abrir(s.id)
  }
  // revogar fecha a porta e mantém o que a pessoa escreveu (RN07); as chaves dos aparelhos dela deixam de existir
  if (rota === 'revogar') {
    const s = await minha(), l = await leitorDa(s)
    if (!l.revogadoEm) await db.batch([
      db.prepare('UPDATE beta_leitores SET revogadoEm = ? WHERE id = ?').bind(agora, l.id), db.prepare('DELETE FROM beta_chaves WHERE leitor = ?').bind(l.id),
      db.prepare("DELETE FROM com_avisos WHERE tipo IN ('beta-convite', 'beta-versao', 'beta-respondeu', 'beta-questionario') AND comentario = ?").bind(l.id), acesso(db, l, 'revogado', null, agora), pulsar(db, s.id),
    ])
    return abrir(s.id)
  }
  // o convite revogado ou vencido só volta por decisão do autor, e com outro endereço: o antigo nunca mais abre (RN12)
  if (rota === 'reautorizar') {
    const s = await minha(), l = await leitorDa(s), prazo = inteiro(corpo.prazo)
    if (prazoDe(prazo, s.prazo) && prazoDe(prazo, s.prazo) < agora) throw new Recusa(400, 'O prazo da sala já passou. Escolha uma data nova para este leitor ou mude o prazo da sala.')
    await db.batch([
      db.prepare('UPDATE beta_leitores SET revogadoEm = 0, codigo = ?, prazo = ? WHERE id = ?').bind(novoCodigo(), prazo, l.id), db.prepare('DELETE FROM beta_chaves WHERE leitor = ?').bind(l.id),
      acesso(db, l, 'reautorizado', null, agora), pulsar(db, s.id), ...avisar(db, l.dono, 'convite', eu, s.id, l.id, agora),
    ])
    return { ...(await abrir(s.id)), convite: l.id }
  }

  if (rota === 'marcar' || rota === 'responder') {
    const s = await minha(), c = await db.prepare('SELECT * FROM beta_comentarios WHERE id = ? AND sala = ?').bind(cortar(corpo.comentario, 60), s.id).first<Comentario>()
    if (!c) throw new Recusa(404, 'Este comentário não está mais aqui.')
    if (rota === 'marcar') {
      if (!ehEstado(corpo.estado)) throw new Recusa(400, 'Esta marcação não existe.')
      if (corpo.estado !== c.estado) await db.batch([db.prepare('UPDATE beta_comentarios SET estado = ? WHERE id = ?').bind(corpo.estado, c.id), anotar(db, s.id, c.id, 'estado', corpo.estado, agora), pulsar(db, s.id)])
    } else {
      const r = texto(corpo.texto, MAX_COMENTARIO), l = await db.prepare('SELECT dono, revogadoEm FROM beta_leitores WHERE id = ?').bind(c.leitor).first<{ dono: string; revogadoEm: number }>()
      await db.batch([
        db.prepare('UPDATE beta_comentarios SET resposta = ?, respostaEm = ? WHERE id = ?').bind(r, r ? agora : 0, c.id),
        ...(r !== c.resposta ? [anotar(db, s.id, c.id, 'resposta', r, agora)] : []), pulsar(db, s.id),
        ...(r && l && !l.revogadoEm && !s.encerradaEm ? avisar(db, l.dono, 'respondeu', eu, s.id, c.leitor, agora) : []),
      ])
    }
    return abrir(s.id)
  }
  if (rota === 'historico') {
    const s = await minha()
    return { passos: (await db.prepare('SELECT tipo, valor, em FROM beta_historico WHERE sala = ? AND comentario = ? ORDER BY em, rowid LIMIT 200').bind(s.id, cortar(corpo.comentario, 60)).all<{ tipo: string; valor: string; em: number }>()).results }
  }
  // ----- questionários: o autor monta, abre, fecha e apaga -----
  if (rota === 'questionario') {
    const s = await minha(), cap = cortar(corpo.cap, 60), titulo = cortar(corpo.titulo, 120), caps = await capsDe(db, s.id, s.versao), c = caps.find(x => x.id === cap)
    if (!titulo) throw new Recusa(400, 'Dê um título ao questionário.')
    let perguntas: string
    try { perguntas = JSON.stringify(conferirPerguntas(corpo.perguntas)) } catch (e) { throw new Recusa(400, (e as Error).message) }
    const q = corpo.questionario ? await db.prepare('SELECT * FROM beta_questionarios WHERE id = ? AND sala = ?').bind(cortar(corpo.questionario, 60), s.id).first<Questionario>() : null
    if (corpo.questionario && !q) throw new Recusa(404, 'Este questionário não existe mais.')
    if (cap && q?.cap !== cap && (!c || !avaliavel(c))) throw new Recusa(400, 'Escolha um capítulo da versão em leitura.')
    if (q) {
      // quem respondeu, respondeu àquelas perguntas: elas só mudam enquanto não há resposta nenhuma. O título pode mudar sempre.
      const mexeu = perguntas !== q.perguntas || cap !== q.cap
      const r = await db.prepare(`UPDATE beta_questionarios SET titulo = ?, cap = ?, capTitulo = ?, perguntas = ? WHERE id = ?${mexeu ? ' AND NOT EXISTS (SELECT 1 FROM beta_respostas WHERE questionario = beta_questionarios.id)' : ''} RETURNING id`).bind(titulo, cap, c?.titulo ?? (cap ? q.capTitulo : ''), perguntas, q.id).first()
      if (!r) throw new Recusa(409, 'Este questionário já tem respostas, e por isso as perguntas não mudam mais. Duplique-o para fazer outras perguntas.')
      await db.batch([pulsar(db, s.id)])
      return abrir(s.id)
    }
    const n = await db.prepare('SELECT COUNT(*) AS n FROM beta_questionarios WHERE sala = ?').bind(s.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= MAX_QUESTIONARIOS) throw new Recusa(409, `Uma sala tem até ${MAX_QUESTIONARIOS} questionários. Apague um que não usa mais.`)
    const id = crypto.randomUUID(), gente = s.encerradaEm ? [] : (await db.prepare("SELECT * FROM beta_leitores WHERE sala = ? AND aceitoEm > 0 AND revogadoEm = 0 AND avaliar = 1 AND dono <> ''").bind(s.id).all<Leitor>()).results
    await db.batch([db.prepare('INSERT INTO beta_questionarios (id, sala, cap, capTitulo, titulo, perguntas, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id, s.id, cap, c?.titulo ?? '', titulo, perguntas, agora), pulsar(db, s.id)])
    const avisos = gente.filter(l => !cap || autorizados([{ id: cap }], l.caps).length).flatMap(l => avisar(db, l.dono, 'questionario', eu, s.id, l.id, agora))
    for (let i = 0; i < avisos.length; i += 40) await db.batch(avisos.slice(i, i + 40)).catch(() => {})
    return abrir(s.id)
  }
  if (rota === 'questionario-abrir' || rota === 'questionario-excluir') {
    const s = await minha(), id = cortar(corpo.questionario, 60)
    if (!await db.prepare('SELECT 1 AS x FROM beta_questionarios WHERE id = ? AND sala = ?').bind(id, s.id).first()) throw new Recusa(404, 'Este questionário não existe mais.')
    if (rota === 'questionario-abrir') await db.batch([db.prepare('UPDATE beta_questionarios SET aberto = ? WHERE id = ?').bind(corpo.aberto === false ? 0 : 1, id), pulsar(db, s.id)])
    else {
      if (corpo.confirmo !== true) throw new Recusa(400, 'Apagar o questionário precisa de confirmação.')
      await db.batch([db.prepare('DELETE FROM beta_respostas WHERE questionario = ?').bind(id), db.prepare('DELETE FROM beta_questionarios WHERE id = ?').bind(id), pulsar(db, s.id)])
    }
    return abrir(s.id)
  }
  if (rota === 'desenho') { const s = await minha(); return desenhoDe(db, s.id, inteiro(corpo.versao), () => true) }
  if (rota === 'imagem') { const s = await minha(); return imagemDe(db, s.id, cortar(corpo.img, 64)) }
  // o autor relê o capítulo como estava na versão comentada
  if (rota === 'capitulo') {
    const s = await minha(), versao = inteiro(corpo.versao), id = cortar(corpo.cap, 60), c = await db.prepare('SELECT titulo, sub, blocos FROM beta_capitulos WHERE sala = ? AND versao = ? AND id = ?').bind(s.id, versao, id).first<{ titulo: string; sub: string; blocos: string }>()
    if (!c) throw new Recusa(404, 'Este capítulo não está nesta versão.')
    return { id, versao, titulo: c.titulo, sub: c.sub, blocos: JSON.parse(c.blocos) as Bloco[], folha: await folhaDe(db, s.id, versao, id) }
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

// ---------- a porta de quem lê ----------
export interface Visitante { dono: string; email: string }

export async function leitura(db: Banco, rota: string, conta: Visitante | null, corpo: Record<string, unknown>, agente: string | null): Promise<object> {
  const agora = Date.now(), codigo = limparCodigo(corpo.codigo)
  const l = codigo ? await db.prepare('SELECT * FROM beta_leitores WHERE codigo = ?').bind(codigo).first<Leitor>() : null
  const s = l && await db.prepare('SELECT * FROM beta_salas WHERE id = ?').bind(l.sala).first<Sala>()
  if (!l || !s) throw new Recusa(404, 'Este convite não vale mais. Peça um novo link a quem convidou você.')
  // a ordem importa: quem perdeu o acesso não fica sabendo nem o nome da sala
  if (l.revogadoEm) throw new Recusa(403, 'O acesso a esta leitura foi encerrado pelo autor.')
  if (s.encerradaEm) throw new Recusa(403, 'O autor encerrou esta sala de leitura. Obrigado por ter participado.')
  const prazo = prazoDe(l.prazo, s.prazo)
  if (prazo && agora > prazo) throw new Recusa(403, 'O prazo desta leitura terminou. Se ainda quiser ler, peça ao autor que renove o seu acesso.')

  const chave = typeof corpo.chave === 'string' && /^[0-9a-f]{64}$/.test(corpo.chave) ? await sha(corpo.chave) : ''
  const pelaChave = !!chave && !!(await db.prepare('SELECT 1 AS x FROM beta_chaves WHERE hash = ? AND leitor = ?').bind(chave, l.id).first())
  const pelaConta = !!conta && l.dono === conta.dono
  const identificado = l.aceitoEm > 0 && (pelaChave || pelaConta)

  if (rota === 'abrir' && !identificado) return {
    estado: 'convite' as const, nome: s.nome, titulo: s.titulo, autor: s.autor, mensagem: l.mensagem || s.mensagem, termo: s.termo, prazo,
    voltando: l.aceitoEm > 0, soConta: !!l.dono, comConta: !!conta && s.dono !== conta.dono && (l.dono ? pelaConta : !l.email || l.email === conta.email), minha: conta?.dono === s.dono,
  }

  if (rota === 'aceitar') {
    if (conta?.dono === s.dono) throw new Recusa(400, 'Esta sala é sua. Este link é de quem você convidou.')
    if (corpo.termo !== true) throw new Recusa(400, 'Para ler, é preciso concordar com o termo de confidencialidade.')
    const chegou = (nome: string) => l.aceitoEm ? [] : [acesso(db, l, 'aceitou', agente, agora), ...avisar(db, s.dono, 'aceitou', conta?.dono ?? nome, s.id, l.id, agora)]
    // com a conta: o convite feito a ela, ou o do e-mail dela, ou o de quem já lia neste aparelho e agora se cadastrou (Cenário 7)
    if (corpo.conta === true) {
      if (!conta) throw new Recusa(401, 'Entre na sua conta para continuar com ela.')
      if (l.dono ? !pelaConta : !(pelaChave || !l.email || l.email === conta.email)) throw new Recusa(403, 'Este convite é de outra pessoa ou de outro e-mail.')
      if (!l.dono && await db.prepare('SELECT 1 AS x FROM beta_leitores WHERE sala = ? AND dono = ?').bind(s.id, conta.dono).first()) throw new Recusa(409, 'A sua conta já está nesta sala por outro convite.')
      const p = await db.prepare('SELECT c.nome, f.pseudonimo FROM contas c LEFT JOIN perfis f ON f.dono = c.dono WHERE c.dono = ?').bind(conta.dono).first<{ nome: string; pseudonimo: string | null }>()
      const nome = p?.pseudonimo || p?.nome || l.nome
      const r = await db.prepare('UPDATE beta_leitores SET dono = ?, nome = ?, aceitoEm = CASE WHEN aceitoEm = 0 THEN ? ELSE aceitoEm END, ultimoEm = ? WHERE id = ? AND (dono = \'\' OR dono = ?) RETURNING id').bind(conta.dono, nome, agora, agora, l.id, conta.dono).first()
      if (!r) throw new Recusa(409, 'Este convite acabou de ser usado por outra pessoa.')
      await db.batch([...chegou(nome), pulsar(db, s.id)])
      return { ok: true }
    }
    if (l.dono) throw new Recusa(403, 'Este convite está ligado a uma conta do Entretramas. Entre nela para ler.')
    // sem conta: o nome e o e-mail do convite. Errar muitas vezes trava o convite por um tempo.
    const freio = 'beta:' + l.id, t = await db.prepare('SELECT n, ate FROM tentativas WHERE chave = ?').bind(freio).first<{ n: number; ate: number }>()
    if (t && t.n >= MAX_ERROS && t.ate > agora) throw new Recusa(429, 'Muitas tentativas com este convite. Aguarde alguns minutos e tente de novo.')
    const nome = cortar(corpo.nome, 80) || (l.aceitoEm ? l.nome : ''), email = emailDe(corpo.email)
    if (!nome) throw new Recusa(400, 'Informe o seu nome.')
    if (!email) throw new Recusa(400, 'Informe um e-mail válido.')
    if (l.email && l.email !== email) {
      await db.prepare('INSERT INTO tentativas (chave, n, ate) VALUES (?, 1, ?) ON CONFLICT(chave) DO UPDATE SET n = CASE WHEN ate > ? THEN n + 1 ELSE 1 END, ate = ?').bind(freio, agora + ESPERA, agora, agora + ESPERA).run()
      throw new Recusa(403, 'Este e-mail não é o do convite. Use o mesmo endereço que o autor convidou ou que você informou da primeira vez.')
    }
    if (!l.email && await db.prepare('SELECT 1 AS x FROM beta_leitores WHERE sala = ? AND email = ?').bind(s.id, email).first()) throw new Recusa(409, 'Este e-mail já participa desta sala por outro convite.')
    // num link sem e-mail, o primeiro que chega fica com ele: dois ao mesmo tempo não podem virar a mesma pessoa
    const r = await db.prepare("UPDATE beta_leitores SET nome = ?, email = ?, aceitoEm = CASE WHEN aceitoEm = 0 THEN ? ELSE aceitoEm END, ultimoEm = ? WHERE id = ? AND dono = '' AND revogadoEm = 0 AND (email = '' OR email = ?) RETURNING id").bind(nome, email, agora, agora, l.id, email).first()
    if (!r) throw new Recusa(409, 'Este convite acabou de ser usado por outra pessoa.')
    const nova = hex(crypto.getRandomValues(new Uint8Array(32)))
    await db.batch([
      db.prepare('DELETE FROM tentativas WHERE chave = ?').bind(freio),
      db.prepare('INSERT INTO beta_chaves (hash, leitor, em) VALUES (?, ?, ?)').bind(await sha(nova), l.id, agora),
      db.prepare('DELETE FROM beta_chaves WHERE leitor = ? AND hash NOT IN (SELECT hash FROM beta_chaves WHERE leitor = ? ORDER BY em DESC, rowid DESC LIMIT ?)').bind(l.id, l.id, MAX_APARELHOS),
      ...chegou(nome), pulsar(db, s.id),
    ])
    return { ok: true, chave: nova }
  }

  if (!identificado) throw new Recusa(401, 'Identifique-se para continuar a leitura.')
  // o pedido que espera a sala mudar. Ao acordar, tudo é conferido de novo desde o convite: quem foi revogado no meio recebe a recusa, e não o conteúdo
  if (rota === 'novidades') {
    const rev = inteiro(corpo.rev)
    return await esperarPulso(db, s.id, rev, corpo.espera) ? leitura(db, 'estado', conta, corpo, agente) : { igual: true, rev }
  }
  const rev = await revDe(db, s.id)
  const todos = await capsDe(db, s.id, s.versao), caps = autorizados(todos, l.caps)
  /** O capítulo na versão pedida, se este leitor puder lê-lo. É a única saída do texto (RN05). */
  const podeLer = (id: string) => autorizados([{ id }], l.caps).length > 0 && caps.some(c => c.id === id)
  const autorizado = async (id: string, versao: number) => {
    // a versão anterior não reabre o que o autor tirou da obra: só o que continua nela
    if (versao < s.versao && autorizados([{ id }], l.caps).length && !podeLer(id)) throw new Recusa(409, 'Este capítulo saiu da versão atual da obra. Passe para ela para continuar.')
    if (!autorizados([{ id }], l.caps).length) throw new Recusa(403, 'Este capítulo não está liberado para você.')
    const c = await db.prepare('SELECT id, titulo, sub, palavras, peca, blocos FROM beta_capitulos WHERE sala = ? AND versao = ? AND id = ?').bind(s.id, versao, id).first<Cap & { blocos: string }>()
    if (!c) throw new Recusa(404, 'Este capítulo não está nesta versão da leitura.')
    const folha = await folhaDe(db, s.id, versao, id), blocos = JSON.parse(c.blocos) as Bloco[]
    if (!folha || folha.peca !== 'sumario') return { ...c, blocos, folha }
    // o sumário fala da obra inteira: quem lê só uma parte recebe só as linhas dela
    const so = sumarioPara({ html: folha.html, blocos }, podeLer)
    return { ...c, blocos: so.blocos, folha: { ...folha, html: so.html } }
  }
  /** Quem está no meio da leitura continua na versão que abriu, até escolher passar para a nova. */
  const versaoPedida = () => Math.min(s.versao, Math.max(1, inteiro(corpo.versao) || s.versao))
  const publico = (c: Comentario, nome: string) => ({ id: c.id, versao: c.versao, cap: c.cap, capTitulo: c.capTitulo, bloco: c.bloco, ini: c.ini, blocoFim: c.blocoFim, fim: c.fim, trecho: c.trecho, categoria: c.categoria, texto: c.texto, estado: c.estado, resposta: c.resposta, respostaEm: c.respostaEm, criadoEm: c.criadoEm, alvo: alvoDe(c), meu: c.leitor === l.id, de: c.leitor === l.id ? '' : nome })
  /** Os meus comentários e, se o autor deixou, os dos outros — só dos capítulos que eu também posso ler (RN08). */
  const comentarios = async () => {
    const r = await db.prepare(`SELECT c.*, x.nome AS nomeLeitor FROM beta_comentarios c JOIN beta_leitores x ON x.id = c.leitor WHERE c.sala = ? AND (c.leitor = ?${l.outros ? " OR (c.versao = ? AND c.estado <> 'descartado')" : ''}) ORDER BY c.criadoEm LIMIT 3000`)
      .bind(...(l.outros ? [s.id, l.id, s.versao] : [s.id, l.id])).all<Comentario & { nomeLeitor: string }>()
    return r.results.filter(c => c.leitor === l.id || !c.cap || caps.some(x => x.id === c.cap)).map(c => publico(c, c.nomeLeitor))
  }

  /** As perguntas só saem daqui quando a pessoa terminou o que elas perguntam: antes disso, poderiam contar o que ainda não foi lido. */
  const terminou = (cap: string, lidos = lerLidos(l.lidos)) => (cap ? (Number(lidos[cap]) || 0) >= LIDO : progressoDe(caps, lidos).pct >= 100)
  const avaliacoes = async () => {
    if (!l.avaliar) return { questionarios: [], notas: [] }
    const [qs, rs, ns] = await Promise.all([
      db.prepare('SELECT * FROM beta_questionarios WHERE sala = ? ORDER BY criadoEm, id').bind(s.id).all<Questionario>(),
      db.prepare('SELECT questionario, versao, respostas, em FROM beta_respostas WHERE leitor = ?').bind(l.id).all<Respondida>(),
      db.prepare('SELECT versao, cap, capTitulo, nota, em FROM beta_notas WHERE leitor = ?').bind(l.id).all<Nota>(),
    ])
    return {
      questionarios: qs.results.filter(q => !q.cap || podeLer(q.cap)).flatMap(q => {
        const r = rs.results.find(x => x.questionario === q.id), liberado = !!r || terminou(q.cap)
        if (!q.aberto && !r) return []
        const perguntas = JSON.parse(q.perguntas) as Pergunta[]
        return [{ id: q.id, cap: q.cap, titulo: liberado ? q.titulo : '', quantas: perguntas.length, aberto: !!q.aberto, liberado, perguntas: liberado ? perguntas : [], minha: r ? JSON.parse(r.respostas) as Respostas : null, em: r?.em ?? 0 }]
      }),
      notas: ns.results.filter(n => !n.cap || podeLer(n.cap)),
    }
  }

  /** Depois de uma mudança: o pulso é lido antes da lista, para a tela saber de qual estado ela é. */
  const falas = async () => { const rev = await revDe(db, s.id); return { rev, comentarios: await comentarios() } }

  if (rota === 'abrir' || rota === 'estado') {
    if (rota === 'abrir') {
      if (agora - l.ultimoEm > 30 * 60_000) await acesso(db, l, 'abriu', agente, agora).run()
      await db.prepare('UPDATE beta_leitores SET ultimoEm = ? WHERE id = ?').bind(agora, l.id).run()
    }
    const lidos = lerLidos(l.lidos), v = await db.prepare('SELECT nota, criadaEm FROM beta_versoes WHERE sala = ? AND n = ?').bind(s.id, s.versao).first<{ nota: string; criadaEm: number }>()
    return {
      estado: 'sala' as const, rev, nome: s.nome, titulo: s.titulo, autor: s.autor, mensagem: l.mensagem || s.mensagem, versao: s.versao, nota: v?.nota ?? '', versaoEm: v?.criadaEm ?? 0, prazo,
      leitor: { nome: l.nome, marca: l.email || l.nome, membro: !!l.dono, comentar: !!(s.comentarios && l.comentar), geral: !!(s.comentarios && l.geral), avaliar: !!l.avaliar },
      podeVincular: !!conta && !l.dono && conta.dono !== s.dono, capitulos: caps.map(c => ({ ...c, lido: Math.min(1, Number(lidos[c.id]) || 0) })), ...progressoDe(caps, lidos),
      posicao: caps.some(c => c.id === l.cap) ? { cap: l.cap, bloco: l.bloco } : null, comentarios: await comentarios(), ...await avaliacoes(),
    }
  }
  if (rota === 'capitulo') {
    const versao = versaoPedida(), c = await autorizado(cortar(corpo.cap, 60), versao)
    return { id: c.id, versao, titulo: c.titulo, sub: c.sub, blocos: c.blocos, folha: c.folha }
  }
  if (rota === 'desenho') return desenhoDe(db, s.id, versaoPedida(), podeLer)
  // a figura só sai por um capítulo que a mostra e que esta pessoa pode ler
  if (rota === 'imagem') {
    const c = await autorizado(cortar(corpo.cap, 60), versaoPedida())
    if (!ehImagem(corpo.img) || !c.folha?.imgs.includes(corpo.img)) throw new Recusa(404, 'Esta imagem não está neste capítulo.')
    return imagemDe(db, s.id, corpo.img)
  }
  if (rota === 'progresso') {
    const c = caps.find(x => x.id === cortar(corpo.cap, 60))
    if (!c) {
      // o capítulo existia na versão que a pessoa ainda está lendo e saiu da nova: não há o que somar, e não é motivo para fechar a leitura
      if (versaoPedida() < s.versao && autorizados([{ id: cortar(corpo.cap, 60) }], l.caps).length) return progressoDe(caps, lerLidos(l.lidos))
      throw new Recusa(403, 'Este capítulo não está liberado para você.')
    }
    const lidos = lerLidos(l.lidos), antes = progressoDe(caps, lidos).pct
    const f = Math.min(1, Math.max(0, Number(corpo.fracao) || 0))
    const novo = Math.round(f * 1000) / 1000
    // só o campo deste capítulo muda, e só para mais: dois aparelhos ao mesmo tempo não apagam o avanço um do outro
    const caminho = `$."${c.id}"`
    const r = await db.prepare(`UPDATE beta_leitores SET cap = ?, bloco = ?, ultimoEm = ?, lidos = json_set(lidos, ?, max(COALESCE(json_extract(lidos, ?), 0), ?)) WHERE id = ? RETURNING lidos`)
      .bind(c.id, inteiro(corpo.bloco, 100_000), agora, caminho, caminho, novo, l.id).first<{ lidos: string }>()
    const depois = lerLidos(r?.lidos ?? '{}'), p = progressoDe(caps, depois)
    // terminar um capítulo pode liberar um questionário, e o autor acompanha: as telas abertas ficam sabendo
    if (!terminou(c.id, lidos) && terminou(c.id, depois) && !(p.pct >= 100 && antes < 100)) await db.batch([pulsar(db, s.id)])
    if (p.pct >= 100 && antes < 100) await db.batch([acesso(db, l, 'concluiu', agente, agora), pulsar(db, s.id), ...avisar(db, s.dono, 'concluiu', l.dono || l.nome, s.id, l.id, agora)])
    return p
  }
  if (rota === 'avaliar') {
    const cap = cortar(corpo.cap, 60), nota = Number(corpo.nota), versao = versaoPedida()
    if (!l.avaliar) throw new Recusa(403, 'O autor não abriu as avaliações para você.')
    if (!Number.isInteger(nota) || nota < 0 || nota > 5) throw new Recusa(400, 'A nota vai de uma a cinco estrelas.')
    let capTitulo = ''
    if (cap) {
      if (!podeLer(cap)) throw new Recusa(403, 'Este capítulo não está liberado para você.')
      const c = await db.prepare('SELECT titulo, peca FROM beta_capitulos WHERE sala = ? AND versao = ? AND id = ?').bind(s.id, versao, cap).first<{ titulo: string; peca: string }>()
      if (!c || !avaliavel(c)) throw new Recusa(400, 'Esta parte da obra não recebe nota.')
      capTitulo = c.titulo
    }
    // zero tira a nota
    await db.batch([
      nota ? db.prepare('INSERT INTO beta_notas (sala, leitor, versao, cap, capTitulo, nota, em) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(sala, leitor, versao, cap) DO UPDATE SET nota = excluded.nota, em = excluded.em').bind(s.id, l.id, versao, cap, capTitulo, nota, agora)
        : db.prepare('DELETE FROM beta_notas WHERE sala = ? AND leitor = ? AND versao = ? AND cap = ?').bind(s.id, l.id, versao, cap),
      pulsar(db, s.id),
    ])
    const rev = await revDe(db, s.id)
    return { rev, ...await avaliacoes() }
  }
  if (rota === 'responder-questionario') {
    if (!l.avaliar) throw new Recusa(403, 'O autor não abriu os questionários para você.')
    const q = await db.prepare('SELECT * FROM beta_questionarios WHERE id = ? AND sala = ?').bind(cortar(corpo.questionario, 60), s.id).first<Questionario>()
    if (!q || (q.cap && !podeLer(q.cap))) throw new Recusa(409, 'Este questionário não está mais na sala.')
    if (!q.aberto) throw new Recusa(409, 'O autor fechou este questionário.')
    const ja = !!await db.prepare('SELECT 1 AS x FROM beta_respostas WHERE questionario = ? AND leitor = ?').bind(q.id, l.id).first()
    if (!ja && !terminou(q.cap)) throw new Recusa(409, q.cap ? 'Este questionário abre quando você terminar o capítulo.' : 'Este questionário abre quando você terminar a leitura.')
    let r: Respostas
    try { r = conferirRespostas(JSON.parse(q.perguntas) as Pergunta[], corpo.respostas) } catch (e) { throw new Recusa(400, (e as Error).message) }
    await db.batch([
      // a condição evita que uma resposta entre num questionário que o autor mudou ou apagou neste instante
      db.prepare('INSERT INTO beta_respostas (questionario, leitor, sala, versao, respostas, criadoEm, em) SELECT id, ?, sala, ?, ?, ?, ? FROM beta_questionarios WHERE id = ? AND aberto = 1 AND perguntas = ? ON CONFLICT(questionario, leitor) DO UPDATE SET respostas = excluded.respostas, versao = excluded.versao, em = excluded.em')
        .bind(l.id, versaoPedida(), JSON.stringify(r), agora, agora, q.id, q.perguntas),
      pulsar(db, s.id), ...(ja ? [] : avisar(db, s.dono, 'avaliou', l.dono || l.nome, s.id, l.id, agora)),
    ])
    const gravou = await db.prepare('SELECT em FROM beta_respostas WHERE questionario = ? AND leitor = ?').bind(q.id, l.id).first<{ em: number }>()
    if (gravou?.em !== agora) throw new Recusa(409, 'O autor mudou este questionário agora há pouco. Confira as perguntas e envie de novo.')
    const rev = await revDe(db, s.id)
    return { rev, ...await avaliacoes() }
  }
  if (rota === 'comentar') {
    const t = texto(corpo.texto, MAX_COMENTARIO), cap = cortar(corpo.cap, 60), geral = !(Number(corpo.bloco) >= 0) || !cap
    if (!t && !(corpo.categoria === 'favorito' && !geral)) throw new Recusa(400, 'O comentário está vazio.')
    if (!s.comentarios || !(geral ? l.geral : l.comentar)) throw new Recusa(403, geral ? 'O autor não abriu os comentários gerais para você.' : 'O autor não abriu os comentários nos parágrafos para você.')
    if (!ehCategoria(corpo.categoria)) throw new Recusa(400, 'Escolha o tipo do comentário.')
    // o comentário pertence à versão que estava na tela, mesmo que o autor tenha acabado de mandar outra (RN10)
    const versao = versaoPedida()
    const c = cap ? await autorizado(cap, versao) : null
    // o navegador dá um número ao envio: o mesmo pedido repetido (rede que caiu, toque duplo) é o mesmo comentário
    const id = typeof corpo.envio === 'string' && /^[0-9a-f-]{36}$/.test(corpo.envio) ? corpo.envio : crypto.randomUUID()
    const ja = await db.prepare('SELECT leitor FROM beta_comentarios WHERE id = ?').bind(id).first<{ leitor: string }>()
    if (ja) {
      if (ja.leitor !== l.id) throw new Recusa(409, 'Não foi possível enviar. Tente de novo.')
      // a resposta se perdeu no caminho e a pessoa mudou o texto antes de insistir: vale o que ela mandou por último
      await db.batch([db.prepare("UPDATE beta_comentarios SET texto = ?, categoria = ? WHERE id = ? AND resposta = '' AND estado = 'pendente'").bind(t, corpo.categoria, id), pulsar(db, s.id)])
      return { ...(await falas()), novo: id }
    }
    const n = await db.prepare('SELECT COUNT(*) AS n FROM beta_comentarios WHERE leitor = ?').bind(l.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= COMENTARIOS_POR_LEITOR) throw new Recusa(409, 'Você chegou ao limite de comentários desta sala.')
    let a = { bloco: -1, ini: 0, blocoFim: -1, fim: 0, trecho: '', alvo: 'geral' as string }
    if (c && !geral) {
      if (escritaSozinha(c.folha?.peca)) throw new Recusa(400, 'Esta página é escrita pelo próprio Entretramas. Para falar dela, use “Comentar o capítulo”.')
      // o trecho sai do texto guardado, não do que o navegador disse; se os dois não batem, a âncora está errada e nada é gravado
      const certa = conferirAncora(c.blocos, { bloco: corpo.bloco, ini: corpo.ini, blocoFim: corpo.blocoFim, fim: corpo.fim })
      if (!certa) throw new Recusa(400, 'O trecho escolhido não está neste capítulo. Selecione de novo.')
      if (corpo.trecho !== undefined && corpo.trecho !== certa.trecho) throw new Recusa(409, 'O trecho marcado não confere com o texto desta versão. Recarregue a página e selecione de novo.')
      a = certa
    }
    await db.batch([
      db.prepare('INSERT INTO beta_comentarios (id, sala, versao, leitor, cap, capTitulo, bloco, ini, blocoFim, fim, trecho, categoria, texto, criadoEm, alvo) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, s.id, versao, l.id, c?.id ?? '', c?.titulo ?? '', a.bloco, a.ini, a.blocoFim, a.fim, a.trecho, corpo.categoria, t, agora, a.alvo),
      pulsar(db, s.id),
      ...avisar(db, s.dono, 'comentou', l.dono || l.nome, s.id, l.id, agora),
    ])
    return { ...(await falas()), novo: id }
  }
  // enquanto o autor não tratou o comentário, quem escreveu pode acertá-lo; o que estava antes fica no histórico
  if (rota === 'editar-comentario') {
    const c = await db.prepare('SELECT * FROM beta_comentarios WHERE id = ? AND leitor = ?').bind(cortar(corpo.comentario, 60), l.id).first<Comentario>()
    if (!c) throw new Recusa(404, 'Este comentário não está mais aqui.')
    const t = texto(corpo.texto, MAX_COMENTARIO)
    if (!s.comentarios || !(c.bloco < 0 ? l.geral : l.comentar)) throw new Recusa(403, 'O autor fechou os comentários para você.')
    if (!ehCategoria(corpo.categoria)) throw new Recusa(400, 'Escolha o tipo do comentário.')
    if (!t && !(corpo.categoria === 'favorito' && c.bloco >= 0)) throw new Recusa(400, 'O comentário está vazio.')
    const r = await db.prepare("UPDATE beta_comentarios SET texto = ?, categoria = ? WHERE id = ? AND resposta = '' AND estado = 'pendente' RETURNING id").bind(t, corpo.categoria, c.id).first()
    if (!r) throw new Recusa(409, 'O autor já tratou este comentário, e por isso ele não muda mais.')
    await db.batch([...(t !== c.texto ? [anotar(db, s.id, c.id, 'editou', c.texto, agora)] : []), pulsar(db, s.id)])
    return falas()
  }
  if (rota === 'apagar-comentario') {
    const r = await db.prepare("DELETE FROM beta_comentarios WHERE id = ? AND leitor = ? AND resposta = '' AND estado = 'pendente' RETURNING id").bind(cortar(corpo.comentario, 60), l.id).first()
    if (!r) throw new Recusa(409, 'O autor já tratou este comentário, e por isso ele fica no histórico da sala.')
    await db.batch([db.prepare('DELETE FROM beta_historico WHERE comentario = ?').bind(cortar(corpo.comentario, 60)), pulsar(db, s.id)])
    return falas()
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

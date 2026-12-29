// Sala de leitores beta: o autor compartilha uma cópia parada no tempo da obra com pessoas de confiança e recebe o que
// elas acharam. Há duas portas. `beta` é a do autor (e a lista de convites de quem tem conta); `leitura` é a de quem lê,
// que pode não ter conta nenhuma. Quem decide o que cada um lê é sempre este arquivo, a cada pedido: revogar, vencer o
// prazo ou encerrar a sala vale no pedido seguinte, e capítulo não autorizado não sai daqui nem pelo endereço direto.
import { limparCodigo, sortear } from './admin'
import { estaAVista } from './moderacao'
import { Recusa, type Banco } from './portal'
import { aparelhoDe, registrar } from './privacidade'
import {
  autorizados, conferirCapitulos, ehCategoria, ehEstado, lerLidos, MAX_CAPITULO, MAX_COMENTARIO, MAX_LEITORES, MAX_SALAS, MAX_VERSAO,
  palavrasDosBlocos, prazoDe, progressoDe, situacaoDe, TERMO_PADRAO, textoDoBloco, trechoDe, type Bloco,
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
interface Leitor { id: string; sala: string; codigo: string; nome: string; email: string; dono: string; mensagem: string; caps: string; comentar: number; geral: number; outros: number; prazo: number; criadoEm: number; aceitoEm: number; ultimoEm: number; revogadoEm: number; cap: string; bloco: number; lidos: string }
interface Cap { id: string; titulo: string; sub: string; palavras: number }
interface Comentario { id: string; versao: number; leitor: string; cap: string; capTitulo: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string; categoria: string; texto: string; estado: string; resposta: string; respostaEm: number; criadoEm: number }

const capsDe = async (db: Banco, sala: string, versao: number) =>
  (await db.prepare('SELECT id, titulo, sub, palavras FROM beta_capitulos WHERE sala = ? AND versao = ? ORDER BY ordem').bind(sala, versao).all<Cap>()).results

/** O aviso no sino de quem tem conta. O mais novo toma o lugar do anterior da mesma pessoa e do mesmo tipo: dez comentários seguidos são um aviso. */
const avisar = (db: Banco, para: string, tipo: 'convite' | 'versao' | 'respondeu' | 'aceitou' | 'concluiu' | 'comentou', de: string, sala: string, leitor: string, agora: number) => !para ? [] : [
  db.prepare('DELETE FROM com_avisos WHERE dono = ? AND tipo = ? AND post = ? AND comentario = ?').bind(para, 'beta-' + tipo, sala, leitor),
  db.prepare('INSERT INTO com_avisos (id, dono, tipo, de, post, comentario, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(crypto.randomUUID(), para, 'beta-' + tipo, de, sala, leitor, agora),
]
const acesso = (db: Banco, l: { sala: string; id: string }, tipo: string, agente: string | null, agora: number) =>
  db.prepare('INSERT INTO beta_acessos (sala, leitor, tipo, aparelho, em) VALUES (?, ?, ?, ?, ?)').bind(l.sala, l.id, tipo, agente === null ? '' : aparelhoDe(agente), agora)

const TABELAS_DA_SALA = ['beta_versoes', 'beta_capitulos', 'beta_leitores', 'beta_comentarios', 'beta_acessos']
const apagarSalas = (db: Banco, quais: string, arg: string) => [
  db.prepare(`DELETE FROM beta_chaves WHERE leitor IN (SELECT id FROM beta_leitores WHERE sala IN (SELECT id FROM beta_salas WHERE ${quais}))`).bind(arg),
  db.prepare(`DELETE FROM com_avisos WHERE tipo LIKE 'beta-%' AND post IN (SELECT id FROM beta_salas WHERE ${quais})`).bind(arg),
  ...TABELAS_DA_SALA.map(t => db.prepare(`DELETE FROM ${t} WHERE sala IN (SELECT id FROM beta_salas WHERE ${quais})`).bind(arg)),
  db.prepare(`DELETE FROM beta_salas WHERE ${quais}`).bind(arg),
]
/** Tudo o que a conta tem aqui sai com ela: as salas que abriu e a participação (com os comentários) nas dos outros. */
export const apagarBeta = (db: Banco, dono: string) => [
  ...apagarSalas(db, 'dono = ?', dono),
  ...['beta_chaves', 'beta_comentarios', 'beta_acessos'].map(t => db.prepare(`DELETE FROM ${t} WHERE leitor IN (SELECT id FROM beta_leitores WHERE dono = ?)`).bind(dono)),
  db.prepare("DELETE FROM com_avisos WHERE tipo LIKE 'beta-%' AND comentario IN (SELECT id FROM beta_leitores WHERE dono = ?)").bind(dono),
  db.prepare('DELETE FROM beta_leitores WHERE dono = ?').bind(dono),
]

/** Guarda uma versão de leitura. Os capítulos vão em lotes, porque o banco limita os pedidos e o tamanho de cada um. */
function guardarVersao(db: Banco, sala: string, n: number, nota: string, corpo: unknown, agora: number) {
  let caps
  try { caps = conferirCapitulos(corpo) } catch (e) { throw new Recusa(400, (e as Error).message) }
  const linhas = caps.map((c, ordem) => JSON.stringify({ id: c.id, ordem, titulo: c.titulo, sub: c.sub, palavras: palavrasDosBlocos(c.blocos), blocos: JSON.stringify(c.blocos) }))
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
    ...lotes.map(l => db.prepare(`INSERT INTO beta_capitulos (sala, versao, id, ordem, titulo, sub, palavras, blocos)
      SELECT ?, ?, value ->> 'id', value ->> 'ordem', value ->> 'titulo', value ->> 'sub', value ->> 'palavras', value ->> 'blocos' FROM json_each(?)`).bind(sala, n, '[' + l.join(',') + ']')),
  ]
}

const permissoesDe = (c: Record<string, unknown>, caps: Cap[]) => {
  let lista = ''
  if (c.caps !== undefined && c.caps !== '' && c.caps !== null) {
    const ids = Array.isArray(c.caps) ? caps.filter(x => (c.caps as unknown[]).includes(x.id)).map(x => x.id) : []
    if (!ids.length) throw new Recusa(400, 'Escolha pelo menos um capítulo para este leitor.')
    lista = JSON.stringify(ids)
  }
  return { caps: lista, comentar: c.comentar === false ? 0 : 1, geral: c.geral === false ? 0 : 1, outros: c.outros === true ? 1 : 0, prazo: inteiro(c.prazo) }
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
    const s = (await db.prepare('SELECT * FROM beta_salas WHERE id = ? AND dono = ?').bind(idSala, eu).first<Sala>())!
    const [caps, versoes, leitores, comentarios, acessos] = await Promise.all([
      capsDe(db, s.id, s.versao),
      db.prepare('SELECT n, nota, criadaEm FROM beta_versoes WHERE sala = ? ORDER BY n DESC').bind(s.id).all<{ n: number; nota: string; criadaEm: number }>(),
      db.prepare('SELECT * FROM beta_leitores WHERE sala = ? ORDER BY criadoEm, id').bind(s.id).all<Leitor>(),
      db.prepare('SELECT * FROM beta_comentarios WHERE sala = ? ORDER BY criadoEm DESC, id LIMIT 3000').bind(s.id).all<Comentario>(),
      db.prepare('SELECT leitor, tipo, aparelho, em FROM beta_acessos WHERE sala = ? ORDER BY em DESC LIMIT 100').bind(s.id).all<{ leitor: string; tipo: string; aparelho: string; em: number }>(),
    ])
    return {
      sala: { id: s.id, livro: s.livro, titulo: s.titulo, autor: s.autor, nome: s.nome, mensagem: s.mensagem, termo: s.termo, prazo: s.prazo, comentarios: !!s.comentarios, versao: s.versao, encerradaEm: s.encerradaEm, criadaEm: s.criadaEm },
      capitulos: caps, versoes: versoes.results, acessos: acessos.results,
      leitores: leitores.results.map(l => {
        const p = progressoDe(autorizados(caps, l.caps), lerLidos(l.lidos))
        return {
          id: l.id, codigo: l.codigo, nome: l.nome, email: l.email, membro: !!l.dono, caps: l.caps ? JSON.parse(l.caps) as string[] : null,
          comentar: !!l.comentar, geral: !!l.geral, outros: !!l.outros, prazo: l.prazo, criadoEm: l.criadoEm, aceitoEm: l.aceitoEm, ultimoEm: l.ultimoEm,
          cap: caps.find(c => c.id === l.cap)?.titulo ?? '', ...p, situacao: situacaoDe(l, s.prazo, p.pct, agora),
          comentarios: comentarios.results.filter(c => c.leitor === l.id).length,
        }
      }),
      comentarios: comentarios.results.map(({ ...c }) => ({ id: c.id, versao: c.versao, leitor: c.leitor, cap: c.cap, capTitulo: c.capTitulo, bloco: c.bloco, ini: c.ini, blocoFim: c.blocoFim, fim: c.fim, trecho: c.trecho, categoria: c.categoria, texto: c.texto, estado: c.estado, resposta: c.resposta, respostaEm: c.respostaEm, criadoEm: c.criadoEm })),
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
    const id = crypto.randomUUID(), titulo = cortar(corpo.titulo, 200) || 'Livro sem título'
    await db.batch([
      db.prepare('INSERT INTO beta_salas (id, dono, livro, titulo, autor, nome, mensagem, termo, prazo, comentarios, versao, criadaEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)')
        .bind(id, eu, livro, titulo, cortar(corpo.autor, 120), nome, texto(corpo.mensagem, 1000), texto(corpo.termo, 2000) || TERMO_PADRAO, inteiro(corpo.prazo), corpo.comentarios === false ? 0 : 1, agora),
      ...guardarVersao(db, id, 1, '', corpo.capitulos, agora),
    ])
    await registrar(db, eu, 'publicacao', { alvo: titulo, detalhe: 'Sala de leitores beta criada' })
    return abrir(id)
  }
  if (rota === 'sala') return abrir((await minha()).id)
  if (rota === 'editar') {
    const s = await minha(), nome = cortar(corpo.nome, 120)
    if (!nome) throw new Recusa(400, 'Dê um nome à sala.')
    await db.prepare('UPDATE beta_salas SET nome = ?, mensagem = ?, termo = ?, prazo = ?, comentarios = ? WHERE id = ?')
      .bind(nome, texto(corpo.mensagem, 1000), texto(corpo.termo, 2000) || TERMO_PADRAO, inteiro(corpo.prazo), corpo.comentarios === false ? 0 : 1, s.id).run()
    return abrir(s.id)
  }
  if (rota === 'encerrar' || rota === 'reabrir') {
    const s = await minha()
    await db.prepare('UPDATE beta_salas SET encerradaEm = ? WHERE id = ?').bind(rota === 'encerrar' ? agora : 0, s.id).run()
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
    await db.batch([
      ...guardarVersao(db, s.id, n, texto(corpo.nota, 500), corpo.capitulos, agora),
      db.prepare('UPDATE beta_salas SET versao = ? WHERE id = ?').bind(n, s.id),
    ])
    const avisos = s.encerradaEm ? [] : gente.flatMap(l => avisar(db, l.dono, 'versao', eu, s.id, l.id, agora))
    for (let i = 0; i < avisos.length; i += 40) await db.batch(avisos.slice(i, i + 40)).catch(() => {})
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
      db.prepare('INSERT INTO beta_leitores (id, sala, codigo, nome, email, dono, mensagem, caps, comentar, geral, outros, prazo, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(l, s.id, novoCodigo(), nome, email, dono, texto(corpo.mensagem, 1000), perm.caps, perm.comentar, perm.geral, perm.outros, perm.prazo, agora),
      ...avisar(db, dono, 'convite', eu, s.id, l, agora),
    ])
    return { ...(await abrir(s.id)), convite: l }
  }
  if (rota === 'leitor') {
    const s = await minha(), l = await leitorDa(s), p = permissoesDe(corpo, await capsDe(db, s.id, s.versao))
    await db.prepare('UPDATE beta_leitores SET caps = ?, comentar = ?, geral = ?, outros = ?, prazo = ? WHERE id = ?').bind(p.caps, p.comentar, p.geral, p.outros, p.prazo, l.id).run()
    return abrir(s.id)
  }
  // revogar fecha a porta e mantém o que a pessoa escreveu (RN07); as chaves dos aparelhos dela deixam de existir
  if (rota === 'revogar') {
    const s = await minha(), l = await leitorDa(s)
    if (!l.revogadoEm) await db.batch([
      db.prepare('UPDATE beta_leitores SET revogadoEm = ? WHERE id = ?').bind(agora, l.id), db.prepare('DELETE FROM beta_chaves WHERE leitor = ?').bind(l.id),
      db.prepare("DELETE FROM com_avisos WHERE tipo IN ('beta-convite', 'beta-versao', 'beta-respondeu') AND comentario = ?").bind(l.id), acesso(db, l, 'revogado', null, agora),
    ])
    return abrir(s.id)
  }
  // o convite revogado ou vencido só volta por decisão do autor, e com outro endereço: o antigo nunca mais abre (RN12)
  if (rota === 'reautorizar') {
    const s = await minha(), l = await leitorDa(s), prazo = inteiro(corpo.prazo)
    if (prazoDe(prazo, s.prazo) && prazoDe(prazo, s.prazo) < agora) throw new Recusa(400, 'O prazo da sala já passou. Escolha uma data nova para este leitor ou mude o prazo da sala.')
    await db.batch([
      db.prepare('UPDATE beta_leitores SET revogadoEm = 0, codigo = ?, prazo = ? WHERE id = ?').bind(novoCodigo(), prazo, l.id), db.prepare('DELETE FROM beta_chaves WHERE leitor = ?').bind(l.id),
      acesso(db, l, 'reautorizado', null, agora), ...avisar(db, l.dono, 'convite', eu, s.id, l.id, agora),
    ])
    return { ...(await abrir(s.id)), convite: l.id }
  }

  if (rota === 'marcar' || rota === 'responder') {
    const s = await minha(), c = await db.prepare('SELECT * FROM beta_comentarios WHERE id = ? AND sala = ?').bind(cortar(corpo.comentario, 60), s.id).first<Comentario>()
    if (!c) throw new Recusa(404, 'Este comentário não está mais aqui.')
    if (rota === 'marcar') {
      if (!ehEstado(corpo.estado)) throw new Recusa(400, 'Esta marcação não existe.')
      await db.prepare('UPDATE beta_comentarios SET estado = ? WHERE id = ?').bind(corpo.estado, c.id).run()
    } else {
      const r = texto(corpo.texto, MAX_COMENTARIO), l = await db.prepare('SELECT dono, revogadoEm FROM beta_leitores WHERE id = ?').bind(c.leitor).first<{ dono: string; revogadoEm: number }>()
      await db.batch([
        db.prepare('UPDATE beta_comentarios SET resposta = ?, respostaEm = ? WHERE id = ?').bind(r, r ? agora : 0, c.id),
        ...(r && l && !l.revogadoEm && !s.encerradaEm ? avisar(db, l.dono, 'respondeu', eu, s.id, c.leitor, agora) : []),
      ])
    }
    return abrir(s.id)
  }
  // o autor relê o capítulo como estava na versão comentada
  if (rota === 'capitulo') {
    const s = await minha(), c = await db.prepare('SELECT titulo, sub, blocos FROM beta_capitulos WHERE sala = ? AND versao = ? AND id = ?').bind(s.id, inteiro(corpo.versao), cortar(corpo.cap, 60)).first<{ titulo: string; sub: string; blocos: string }>()
    if (!c) throw new Recusa(404, 'Este capítulo não está nesta versão.')
    return { titulo: c.titulo, sub: c.sub, blocos: JSON.parse(c.blocos) as Bloco[] }
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

// ---------- a porta de quem lê ----------
export interface Visitante { dono: string; email: string }

export async function leitura(db: Banco, rota: string, conta: Visitante | null, corpo: Record<string, unknown>, agente: string | null) {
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
      const extra = chegou(nome)
      if (extra.length) await db.batch(extra)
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
      ...chegou(nome),
    ])
    return { ok: true, chave: nova }
  }

  if (!identificado) throw new Recusa(401, 'Identifique-se para continuar a leitura.')
  const todos = await capsDe(db, s.id, s.versao), caps = autorizados(todos, l.caps)
  /** O capítulo na versão pedida, se este leitor puder lê-lo. É a única saída do texto (RN05). */
  const autorizado = async (id: string, versao: number) => {
    if (!autorizados([{ id }], l.caps).length) throw new Recusa(403, 'Este capítulo não está liberado para você.')
    const c = await db.prepare('SELECT id, titulo, sub, palavras, blocos FROM beta_capitulos WHERE sala = ? AND versao = ? AND id = ?').bind(s.id, versao, id).first<Cap & { blocos: string }>()
    if (!c) throw new Recusa(404, 'Este capítulo não está nesta versão da leitura.')
    return { ...c, blocos: JSON.parse(c.blocos) as Bloco[] }
  }
  const publico = (c: Comentario, nome: string) => ({ id: c.id, versao: c.versao, cap: c.cap, capTitulo: c.capTitulo, bloco: c.bloco, ini: c.ini, blocoFim: c.blocoFim, fim: c.fim, trecho: c.trecho, categoria: c.categoria, texto: c.texto, estado: c.estado, resposta: c.resposta, respostaEm: c.respostaEm, criadoEm: c.criadoEm, meu: c.leitor === l.id, de: c.leitor === l.id ? '' : nome })
  /** Os meus comentários e, se o autor deixou, os dos outros — só dos capítulos que eu também posso ler (RN08). */
  const comentarios = async () => {
    const r = await db.prepare(`SELECT c.*, x.nome AS nomeLeitor FROM beta_comentarios c JOIN beta_leitores x ON x.id = c.leitor WHERE c.sala = ? AND (c.leitor = ?${l.outros ? " OR (c.versao = ? AND c.estado <> 'descartado')" : ''}) ORDER BY c.criadoEm LIMIT 3000`)
      .bind(...(l.outros ? [s.id, l.id, s.versao] : [s.id, l.id])).all<Comentario & { nomeLeitor: string }>()
    return r.results.filter(c => c.leitor === l.id || !c.cap || caps.some(x => x.id === c.cap)).map(c => publico(c, c.nomeLeitor))
  }

  if (rota === 'abrir') {
    if (agora - l.ultimoEm > 30 * 60_000) await acesso(db, l, 'abriu', agente, agora).run()
    await db.prepare('UPDATE beta_leitores SET ultimoEm = ? WHERE id = ?').bind(agora, l.id).run()
    const lidos = lerLidos(l.lidos), v = await db.prepare('SELECT nota, criadaEm FROM beta_versoes WHERE sala = ? AND n = ?').bind(s.id, s.versao).first<{ nota: string; criadaEm: number }>()
    return {
      estado: 'sala' as const, nome: s.nome, titulo: s.titulo, autor: s.autor, mensagem: l.mensagem || s.mensagem, versao: s.versao, nota: v?.nota ?? '', versaoEm: v?.criadaEm ?? 0, prazo,
      leitor: { nome: l.nome, marca: l.email || l.nome, membro: !!l.dono, comentar: !!(s.comentarios && l.comentar), geral: !!(s.comentarios && l.geral) },
      podeVincular: !!conta && !l.dono && conta.dono !== s.dono, capitulos: caps.map(c => ({ ...c, lido: Math.min(1, Number(lidos[c.id]) || 0) })), ...progressoDe(caps, lidos),
      posicao: caps.some(c => c.id === l.cap) ? { cap: l.cap, bloco: l.bloco } : null, comentarios: await comentarios(),
    }
  }
  if (rota === 'capitulo') {
    const c = await autorizado(cortar(corpo.cap, 60), s.versao)
    return { id: c.id, versao: s.versao, titulo: c.titulo, sub: c.sub, blocos: c.blocos }
  }
  if (rota === 'progresso') {
    const c = caps.find(x => x.id === cortar(corpo.cap, 60))
    if (!c) throw new Recusa(403, 'Este capítulo não está liberado para você.')
    const lidos = lerLidos(l.lidos), antes = progressoDe(caps, lidos).pct
    const f = Math.min(1, Math.max(0, Number(corpo.fracao) || 0))
    const novo = Math.round(f * 1000) / 1000
    // só o campo deste capítulo muda, e só para mais: dois aparelhos ao mesmo tempo não apagam o avanço um do outro
    const caminho = `$."${c.id}"`
    const r = await db.prepare(`UPDATE beta_leitores SET cap = ?, bloco = ?, ultimoEm = ?, lidos = json_set(lidos, ?, max(COALESCE(json_extract(lidos, ?), 0), ?)) WHERE id = ? RETURNING lidos`)
      .bind(c.id, inteiro(corpo.bloco, 100_000), agora, caminho, caminho, novo, l.id).first<{ lidos: string }>()
    const p = progressoDe(caps, lerLidos(r?.lidos ?? '{}'))
    if (p.pct >= 100 && antes < 100) await db.batch([acesso(db, l, 'concluiu', agente, agora), ...avisar(db, s.dono, 'concluiu', l.dono || l.nome, s.id, l.id, agora)])
    return p
  }
  if (rota === 'comentar') {
    const t = texto(corpo.texto, MAX_COMENTARIO), cap = cortar(corpo.cap, 60), geral = !(Number(corpo.bloco) >= 0) || !cap
    if (!t && !(corpo.categoria === 'favorito' && !geral)) throw new Recusa(400, 'O comentário está vazio.')
    if (!s.comentarios || !(geral ? l.geral : l.comentar)) throw new Recusa(403, geral ? 'O autor não abriu os comentários gerais para você.' : 'O autor não abriu os comentários nos parágrafos para você.')
    if (!ehCategoria(corpo.categoria)) throw new Recusa(400, 'Escolha o tipo do comentário.')
    // o comentário pertence à versão que estava na tela, mesmo que o autor tenha acabado de mandar outra (RN10)
    const versao = Math.min(s.versao, Math.max(1, inteiro(corpo.versao) || s.versao))
    const c = cap ? await autorizado(cap, versao) : null
    const n = await db.prepare('SELECT COUNT(*) AS n FROM beta_comentarios WHERE leitor = ?').bind(l.id).first<{ n: number }>()
    if ((n?.n ?? 0) >= COMENTARIOS_POR_LEITOR) throw new Recusa(409, 'Você chegou ao limite de comentários desta sala.')
    let bloco = -1, ini = 0, blocoFim = -1, fim = 0, trecho = ''
    if (c && !geral) {
      bloco = inteiro(corpo.bloco); blocoFim = inteiro(corpo.blocoFim)
      if (bloco >= c.blocos.length || blocoFim >= c.blocos.length || blocoFim < bloco) throw new Recusa(400, 'O trecho escolhido não está mais neste capítulo. Selecione de novo.')
      ini = inteiro(corpo.ini, textoDoBloco(c.blocos[bloco]).length); fim = inteiro(corpo.fim, textoDoBloco(c.blocos[blocoFim]).length)
      trecho = trechoDe(c.blocos, bloco, ini, blocoFim, fim) // o trecho sai do texto guardado, não do que o navegador disse
      if (!trecho || (bloco === blocoFim && fim <= ini)) throw new Recusa(400, 'Selecione um trecho com texto para comentar.')
    }
    const id = crypto.randomUUID()
    await db.batch([
      db.prepare('INSERT INTO beta_comentarios (id, sala, versao, leitor, cap, capTitulo, bloco, ini, blocoFim, fim, trecho, categoria, texto, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id, s.id, versao, l.id, c?.id ?? '', c?.titulo ?? '', bloco, ini, blocoFim, fim, trecho, corpo.categoria, t, agora),
      ...avisar(db, s.dono, 'comentou', l.dono || l.nome, s.id, l.id, agora),
    ])
    return { comentarios: await comentarios(), novo: id }
  }
  if (rota === 'apagar-comentario') {
    const r = await db.prepare("DELETE FROM beta_comentarios WHERE id = ? AND leitor = ? AND resposta = '' AND estado = 'pendente' RETURNING id").bind(cortar(corpo.comentario, 60), l.id).first()
    if (!r) throw new Recusa(409, 'O autor já tratou este comentário, e por isso ele fica no histórico da sala.')
    return { comentarios: await comentarios() }
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

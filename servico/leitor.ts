// Gamificação de leitores: os pontos que ler, avaliar e resenhar rendem, as conquistas de leitura, a meta do ano,
// o ranking de leitores e o ranking de livros do catálogo. Os pontos somam ao mesmo PenScore da escrita; as penas,
// essas continuam sendo só da produção literária validada pela Strella.
import { Recusa, type Banco } from './portal'
import { anotarConquistas } from './feed'
import { CONQUISTAS_LEITOR, conquistasDeLeitura, META_MAXIMA, MINIMO_MELHORES, PONTOS, type AcaoLeitura } from '../src/leituraRegras'

const NO_RANKING = 20
const NO_RANKING_LIVROS = 20
const hoje = (t = Date.now()) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10) // o dia vira à meia-noite de Brasília
const anoDe = (t = Date.now()) => hoje(t).slice(0, 4)
type Periodo = 'mes' | 'ano' | 'historico'
const chavePeriodo = (p: Periodo, t = Date.now()) => (p === 'mes' ? hoje(t).slice(0, 7) : p === 'ano' ? anoDe(t) : 'tudo')
const limpar = (v: unknown, n: number) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, n)

/**
 * Credita um gesto de leitura. O mesmo alvo paga uma vez só; quando paga, os pontos entram também nos períodos do
 * ranking de leitores. Nunca falha o pedido que a chamou: pontuar é um efeito, não o assunto do pedido.
 */
export async function pontuar(db: Banco, dono: string, acao: AcaoLeitura, alvo: string, agora = Date.now()) {
  const pontos = PONTOS[acao]
  if (!pontos || !alvo) return 0
  const novo = await db.prepare('INSERT OR IGNORE INTO cat_pontos (dono, acao, alvo, pontos, em) VALUES (?, ?, ?, ?, ?) RETURNING pontos')
    .bind(dono, acao, alvo, pontos, agora).first<{ pontos: number }>().catch(() => null)
  if (!novo) return 0
  await somarPeriodos(db, dono, pontos, agora)
  return pontos
}
/** Os pontos entram no mês, no ano e no total; a hora só muda quando o número sobe (é ela que desempata o ranking). */
const somarPeriodos = (db: Banco, dono: string, pontos: number, agora: number) => db.batch((['mes', 'ano', 'historico'] as const).map(p =>
  db.prepare('INSERT INTO cat_leitor_periodos (dono, periodo, pontos, atingiuEm) VALUES (?, ?, ?, ?) ON CONFLICT(dono, periodo) DO UPDATE SET pontos = pontos + excluded.pontos, atingiuEm = excluded.atingiuEm')
    .bind(dono, chavePeriodo(p, agora), pontos, agora))).catch(() => {})

/** Os pontos de leitura de uma conta: é o que o PenScore soma à escrita. */
export const pontosDe = async (db: Banco, dono: string) =>
  (await db.prepare('SELECT SUM(pontos) AS n FROM cat_pontos WHERE dono = ?').bind(dono).first<{ n: number | null }>().catch(() => null))?.n ?? 0

/** Quando a leitura terminou: a data que a pessoa disse, ou a de quando o livro foi para a prateleira. */
const QUANDO_LEU = 'COALESCE((SELECT d.em FROM cat_lidos d WHERE d.dono = e.dono AND d.livro = e.livro), e.em)'

/**
 * O que a conta já fez como leitora, para medir as conquistas e a meta. Os livros lidos vêm da prateleira,
 * e não dos pontos: quem marcou "já li" antes de a gamificação existir conta do mesmo jeito.
 */
async function leituras(db: Banco, dono: string) {
  const ano = anoDe()
  const [lidos, generos, resenhas, curtidas, meta, noAno] = await Promise.all([
    db.prepare("SELECT COUNT(*) AS n FROM cat_estante e WHERE e.dono = ? AND e.estado = 'li'").bind(dono).first<{ n: number }>(),
    db.prepare("SELECT COUNT(DISTINCT TRIM(LOWER(l.genero))) AS n FROM cat_estante e JOIN cat_livros l ON l.id = e.livro WHERE e.dono = ? AND e.estado = 'li' AND TRIM(l.genero) != ''").bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_resenhas WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_curtidas c JOIN cat_resenhas r ON r.id = c.resenha WHERE r.dono = ? AND c.dono <> r.dono').bind(dono).first<{ n: number }>(),
    db.prepare('SELECT alvo FROM cat_metas WHERE dono = ? AND ano = ?').bind(dono, ano).first<{ alvo: number }>(),
    // livros lidos neste ano, pela data da leitura
    db.prepare(`SELECT COUNT(*) AS n FROM cat_estante e WHERE e.dono = ? AND e.estado = 'li' AND ${QUANDO_LEU} >= ? AND ${QUANDO_LEU} < ?`)
      .bind(dono, Date.parse(ano + '-01-01T00:00:00-03:00'), Date.parse((Number(ano) + 1) + '-01-01T00:00:00-03:00')).first<{ n: number }>(),
  ])
  const alvo = meta?.alvo ?? 0, noAnoN = noAno?.n ?? 0
  return {
    lidos: lidos?.n ?? 0, resenhas: resenhas?.n ?? 0, generos: generos?.n ?? 0, curtidas: curtidas?.n ?? 0,
    metaFeita: alvo > 0 && noAnoN >= alvo,
    meta: { ano, alvo, feitos: noAnoN },
  }
}

/** Confere as conquistas de leitura que a conta merece e grava as que faltam, com os pontos de cada uma. */
async function conceder(db: Banco, dono: string, l: Awaited<ReturnType<typeof leituras>>) {
  const tem = new Set((await db.prepare("SELECT id FROM penas_conquistas WHERE dono = ? AND id LIKE 'leitor-%'").bind(dono).all<{ id: string }>()).results.map(c => c.id))
  const novas = conquistasDeLeitura(l).filter(id => !tem.has(id))
  if (!novas.length) return novas
  const agora = Date.now()
  await db.batch(novas.map(id => db.prepare('INSERT OR IGNORE INTO penas_conquistas (dono, id, em) VALUES (?, ?, ?)').bind(dono, id, agora)))
  await anotarConquistas(db, dono, novas)
  // a conquista também vale pontos; como qualquer alvo, paga uma vez só
  for (const id of novas) {
    const c = CONQUISTAS_LEITOR.find(x => x.id === id)
    if (!c) continue
    const paga = await db.prepare('INSERT OR IGNORE INTO cat_pontos (dono, acao, alvo, pontos, em) VALUES (?, ?, ?, ?, ?) RETURNING pontos').bind(dono, 'conquista', id, c.pontos, agora).first().catch(() => null)
    if (paga) await somarPeriodos(db, dono, c.pontos, agora)
  }
  return novas
}

/** O ranking de leitores de um período: só quem escolheu participar aparece. Empate: fica à frente quem chegou primeiro. */
async function ranking(db: Banco, dono: string, periodo: Periodo) {
  const chave = chavePeriodo(periodo)
  const [eu, lista, meu, total] = await Promise.all([
    db.prepare('SELECT nome FROM cat_ranking WHERE dono = ?').bind(dono).first<{ nome: string }>(),
    db.prepare(`SELECT p.dono AS dono, r.nome AS nome, p.pontos AS pontos FROM cat_leitor_periodos p JOIN cat_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.pontos > 0 AND p.dono NOT IN (SELECT dono FROM mod_suspensos) ORDER BY p.pontos DESC, p.atingiuEm ASC, p.dono LIMIT ${NO_RANKING}`).bind(chave).all<{ dono: string; nome: string; pontos: number }>(),
    db.prepare('SELECT pontos, atingiuEm FROM cat_leitor_periodos WHERE dono = ? AND periodo = ?').bind(dono, chave).first<{ pontos: number; atingiuEm: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_leitor_periodos p JOIN cat_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.pontos > 0 AND p.dono NOT IN (SELECT dono FROM mod_suspensos)').bind(chave).first<{ n: number }>(),
  ])
  let posicao = 0
  if (eu && meu && meu.pontos > 0) {
    const frente = await db.prepare('SELECT COUNT(*) AS n FROM cat_leitor_periodos p JOIN cat_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.dono <> ? AND p.dono NOT IN (SELECT dono FROM mod_suspensos) AND (p.pontos > ? OR (p.pontos = ? AND (p.atingiuEm < ? OR (p.atingiuEm = ? AND p.dono < ?))))')
      .bind(chave, dono, meu.pontos, meu.pontos, meu.atingiuEm, meu.atingiuEm, dono).first<{ n: number }>()
    posicao = (frente?.n ?? 0) + 1
  }
  return {
    periodo, participo: !!eu, nome: eu?.nome ?? '', participantes: total?.n ?? 0, posicao, meusPontos: meu?.pontos ?? 0,
    lista: lista.results.map((x, i) => ({ pos: i + 1, nome: x.nome, pontos: x.pontos, eu: x.dono === dono })),
  }
}

/** O ranking de livros do catálogo: uma linha por obra, para as edições não competirem entre si. */
async function rankingLivros(db: Banco, ordem: string) {
  const por = {
    lidos: 'lidos DESC, quantas DESC', avaliados: 'quantas DESC, media DESC',
    melhores: 'media DESC, quantas DESC', resenhados: 'resenhas DESC, quantas DESC',
  }[ordem] ?? 'lidos DESC, quantas DESC'
  const minimo = ordem === 'melhores' ? `HAVING quantas >= ${MINIMO_MELHORES}` : ''
  const r = await db.prepare(`SELECT l.id, l.titulo, l.autores, l.capa, l.genero, l.ano,
      (SELECT COUNT(*) FROM cat_estante e WHERE e.obra = l.obra AND e.estado = 'li') AS lidos,
      (SELECT COUNT(*) FROM cat_notas n WHERE n.obra = l.obra) AS quantas,
      (SELECT AVG(n.nota) FROM cat_notas n WHERE n.obra = l.obra) AS media,
      (SELECT COUNT(*) FROM cat_resenhas s WHERE s.obra = l.obra) AS resenhas
    FROM cat_livros l WHERE l.estado = 'publicado' GROUP BY l.obra ${minimo}
    ORDER BY ${por}, l.titulo COLLATE NOCASE LIMIT ${NO_RANKING_LIVROS}`).all<{ id: string; titulo: string; autores: string; capa: string; genero: string; ano: number; lidos: number; quantas: number; media: number | null; resenhas: number }>()
  return {
    ordem, livros: r.results
      .filter(l => l.lidos || l.quantas || l.resenhas)
      .map((l, i) => ({ pos: i + 1, id: l.id, titulo: l.titulo, autores: l.autores, capa: l.capa, genero: l.genero, ano: l.ano, lidos: l.lidos, quantas: l.quantas, media: l.media ? Math.round(l.media * 10) / 10 : 0, resenhas: l.resenhas })),
  }
}

/**
 * Acerta os pontos do que a conta já tinha feito antes de a gamificação existir: cada leitura, nota e resenha
 * paga uma vez só, e com a data de quando aconteceu — assim o ranking do mês não enche de coisa antiga.
 */
async function acertarAtrasados(db: Banco, dono: string) {
  const [lidos, notas, resenhas] = await Promise.all([
    db.prepare(`SELECT e.livro AS alvo, ${QUANDO_LEU} AS em FROM cat_estante e WHERE e.dono = ? AND e.estado = 'li'
      AND NOT EXISTS (SELECT 1 FROM cat_pontos p WHERE p.dono = e.dono AND p.acao = 'lido' AND p.alvo = e.livro) LIMIT 200`).bind(dono).all<{ alvo: string; em: number }>(),
    db.prepare(`SELECT n.obra AS alvo, n.em AS em FROM cat_notas n WHERE n.dono = ?
      AND NOT EXISTS (SELECT 1 FROM cat_pontos p WHERE p.dono = n.dono AND p.acao = 'nota' AND p.alvo = n.obra) LIMIT 200`).bind(dono).all<{ alvo: string; em: number }>(),
    db.prepare(`SELECT r.obra AS alvo, r.criadoEm AS em FROM cat_resenhas r WHERE r.dono = ?
      AND NOT EXISTS (SELECT 1 FROM cat_pontos p WHERE p.dono = r.dono AND p.acao = 'resenha' AND p.alvo = r.obra) LIMIT 200`).bind(dono).all<{ alvo: string; em: number }>(),
  ]).catch(() => [null, null, null] as const)
  for (const [acao, lista] of [['lido', lidos], ['nota', notas], ['resenha', resenhas]] as const)
    for (const x of lista?.results ?? []) await pontuar(db, dono, acao, x.alvo, x.em || Date.now())
}

/** O painel do leitor: pontos, números, conquistas de leitura e a meta do ano. */
async function painel(db: Banco, dono: string) {
  await acertarAtrasados(db, dono)
  const l = await leituras(db, dono)
  const novas = await conceder(db, dono, l)
  const [pontos, feitas, ultimos] = await Promise.all([
    pontosDe(db, dono),
    db.prepare("SELECT id, em FROM penas_conquistas WHERE dono = ? AND id LIKE 'leitor-%' ORDER BY em DESC, id").bind(dono).all<{ id: string; em: number }>(),
    db.prepare("SELECT acao, alvo, pontos, em FROM cat_pontos WHERE dono = ? AND acao <> 'conquista' ORDER BY em DESC LIMIT 12").bind(dono).all<{ acao: string; alvo: string; pontos: number; em: number }>(),
  ])
  return { pontos, novas, conquistas: feitas.results, recentes: ultimos.results, ...l }
}

/** Trata um pedido do leitor. `eu` é a conta de quem pede (já conferida). */
export async function leitor(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  if (rota === 'leitor') return painel(db, eu)

  if (rota === 'meta') {
    const alvo = Math.min(META_MAXIMA, Math.max(0, Math.round(Number(corpo.alvo) || 0)))
    const ano = anoDe()
    await db.prepare(alvo
      ? 'INSERT INTO cat_metas (dono, ano, alvo, em) VALUES (?, ?, ?, ?) ON CONFLICT(dono, ano) DO UPDATE SET alvo = excluded.alvo, em = excluded.em'
      : 'DELETE FROM cat_metas WHERE dono = ? AND ano = ?')
      .bind(...(alvo ? [eu, ano, alvo, Date.now()] : [eu, ano])).run()
    return painel(db, eu)
  }

  if (rota === 'ranking-leitores' || rota === 'participar-leitores' || rota === 'sair-leitores') {
    if (rota === 'participar-leitores') {
      const nome = limpar(corpo.nome, 40)
      if (nome.length < 2) throw new Recusa(400, 'Escolha o nome que vai aparecer no ranking (pelo menos 2 letras).')
      await db.prepare('INSERT INTO cat_ranking (dono, nome, desde) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET nome = excluded.nome').bind(eu, nome, Date.now()).run()
    }
    if (rota === 'sair-leitores') await db.prepare('DELETE FROM cat_ranking WHERE dono = ?').bind(eu).run()
    const periodo: Periodo = corpo.periodo === 'ano' || corpo.periodo === 'historico' ? corpo.periodo : 'mes'
    return { ranking: await ranking(db, eu, periodo) }
  }

  if (rota === 'ranking-livros') return rankingLivros(db, String(corpo.ordem ?? 'lidos'))

  throw new Recusa(404, 'Pedido desconhecido.')
}

/** As instruções que apagam a gamificação de leitura de uma conta (na exclusão da conta). */
export const apagarLeitor = (db: Banco, dono: string) => ['cat_pontos', 'cat_metas', 'cat_ranking', 'cat_leitor_periodos'].map(t => db.prepare(`DELETE FROM ${t} WHERE dono = ?`).bind(dono))

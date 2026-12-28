// Penas (gamificação): páginas validadas, conquistas e PenScore de cada conta, guardados no banco do serviço.
// O site manda o texto dos capítulos; aqui ele passa pelas regras automáticas (repetição, enchimento, conteúdo já contado)
// e, o que sobrar, pela Strella, que só confere se o trecho tem estrutura de texto literário. Nenhum texto fica guardado:
// do manuscrito, o banco só recebe uma impressão digital de cada parágrafo, para não contar o mesmo conteúdo duas vezes.
import { Recusa, type Banco } from './portal'
import { permiteIA, registrar } from './privacidade'
import { julgar } from './gemini'
import { anotarConquistas } from './feed'
import { ESPECIAIS, paginasDe, PALAVRAS_PAGINA, penasAte, RECOMPENSAS } from '../src/penasRegras'
import { pontosDe } from './leitor'

const MAX_PEDIDO = 70_000 // caracteres de texto por pedido de validação
const MAX_CAPS = 80
/** validações com a Strella por dia, por conta */
export const VALIDACOES_POR_DIA = 60
const idDe = (v: unknown) => String(v ?? '').replace(/[^\w-]/g, '').slice(0, 40)
const hoje = (t = Date.now()) => new Date(t - 3 * 3_600_000).toISOString().slice(0, 10) // o dia vira à meia-noite de Brasília

const normal = (p: string) => p.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
function cyrb(s: string, semente: number) {
  let a = 0xdeadbeef ^ semente, b = 0x41c6ce57 ^ semente
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0')
}
const digital = (s: string) => cyrb(s, 1) + cyrb(s, 7919)

/** O que as regras automáticas dizem de um parágrafo: o motivo da recusa, ou '' quando ele pode seguir para a Strella. */
export function recusaLocal(bruto: string, palavras: string[]): string {
  const semEspaco = bruto.replace(/\s+/g, '')
  const letras = (semEspaco.match(/\p{L}/gu) ?? []).length
  if (semEspaco.length >= 12 && letras / semEspaco.length < 0.6) return 'Caracteres usados só para preencher a página.'
  if (/([a-z0-9])\1{5,}/.test(palavras.join(' '))) return 'Caracteres repetidos só para preencher a página.'
  const n = palavras.length
  if (n >= 6) {
    const longas = palavras.filter(p => p.length >= 4)
    if (longas.length >= 4 && longas.filter(p => !/[aeiouy]/.test(p) || p.length > 30).length / longas.length >= 0.4) return 'Palavras aleatórias, sem contexto.'
  }
  if (n >= 12) {
    const vezes = new Map<string, number>()
    for (const p of palavras) vezes.set(p, (vezes.get(p) ?? 0) + 1)
    if (n >= 20 && vezes.size / n < 0.3) return 'Repetição excessiva de palavras.'
    for (const [p, v] of vezes) if (p.length >= 4 && v / n > 0.3) return 'Repetição excessiva de palavras.'
  }
  return ''
}

interface Resumo { palavras: number; analises: number }
export type Periodo = 'mes' | 'ano' | 'historico'
const chavePeriodo = (p: Periodo, t = Date.now()) => p === 'mes' ? hoje(t).slice(0, 7) : p === 'ano' ? hoje(t).slice(0, 4) : 'tudo'
const NO_RANKING = 20

/** O ranking de um período: só quem escolheu participar aparece. Empate de páginas: fica à frente quem chegou primeiro. */
async function ranking(db: Banco, dono: string, periodo: Periodo) {
  const chave = chavePeriodo(periodo)
  const [eu, lista, meu, total] = await Promise.all([
    db.prepare('SELECT nome FROM penas_ranking WHERE dono = ?').bind(dono).first<{ nome: string }>(),
    db.prepare(`SELECT p.dono AS dono, r.nome AS nome, p.palavras AS palavras FROM penas_periodos p JOIN penas_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.palavras >= ${PALAVRAS_PAGINA} ORDER BY p.palavras / ${PALAVRAS_PAGINA} DESC, p.atingiuEm ASC, p.dono LIMIT ${NO_RANKING}`).bind(chave).all<{ dono: string; nome: string; palavras: number }>(),
    db.prepare('SELECT palavras, atingiuEm FROM penas_periodos WHERE dono = ? AND periodo = ?').bind(dono, chave).first<{ palavras: number; atingiuEm: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM penas_periodos p JOIN penas_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.palavras >= ${PALAVRAS_PAGINA}`).bind(chave).first<{ n: number }>(),
  ])
  let posicao = 0
  if (eu && meu && meu.palavras >= PALAVRAS_PAGINA) {
    const pg = paginasDe(meu.palavras)
    const frente = await db.prepare(`SELECT COUNT(*) AS n FROM penas_periodos p JOIN penas_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.dono <> ? AND (p.palavras / ${PALAVRAS_PAGINA} > ? OR (p.palavras / ${PALAVRAS_PAGINA} = ? AND (p.atingiuEm < ? OR (p.atingiuEm = ? AND p.dono < ?))))`).bind(chave, dono, pg, pg, meu.atingiuEm, meu.atingiuEm, dono).first<{ n: number }>()
    posicao = (frente?.n ?? 0) + 1
  }
  return {
    periodo, participo: !!eu, nome: eu?.nome ?? '', participantes: total?.n ?? 0, posicao, minhasPaginas: paginasDe(meu?.palavras ?? 0),
    lista: lista.results.map((l, i) => ({ pos: i + 1, nome: l.nome, paginas: paginasDe(l.palavras), eu: l.dono === dono })),
  }
}
/**
 * Fecha os meses que já terminaram: grava o pódio de cada um (os três primeiros entre quem participa do ranking) e a
 * recompensa de cada lugar. Roda uma vez por mês, no primeiro pedido depois da virada; mês sem participante fica só marcado.
 */
async function fecharMeses(db: Banco) {
  const abertos = await db.prepare('SELECT DISTINCT periodo FROM penas_periodos WHERE length(periodo) = 7 AND periodo < ? AND periodo NOT IN (SELECT mes FROM penas_podios) ORDER BY periodo LIMIT 6').bind(chavePeriodo('mes')).all<{ periodo: string }>()
  for (const { periodo: mes } of abertos.results) {
    const top = await db.prepare(`SELECT p.dono AS dono, p.palavras AS palavras FROM penas_periodos p JOIN penas_ranking r ON r.dono = p.dono WHERE p.periodo = ? AND p.palavras >= ${PALAVRAS_PAGINA} ORDER BY p.palavras / ${PALAVRAS_PAGINA} DESC, p.atingiuEm ASC, p.dono LIMIT 3`).bind(mes).all<{ dono: string; palavras: number }>()
    await db.batch([
      db.prepare("INSERT OR IGNORE INTO penas_podios (mes, lugar, dono, paginas) VALUES (?, 0, '', 0)").bind(mes),
      ...top.results.flatMap((t, i) => {
        const r = RECOMPENSAS.find(x => x.lugar === i + 1)
        return [
          db.prepare('INSERT OR IGNORE INTO penas_podios (mes, lugar, dono, paginas) VALUES (?, ?, ?, ?)').bind(mes, i + 1, t.dono, paginasDe(t.palavras)),
          ...(r ? [db.prepare('INSERT OR IGNORE INTO penas_recompensas (dono, mes, lugar, desconto, creditos, resgatadaEm) VALUES (?, ?, ?, ?, ?, 0)').bind(t.dono, mes, i + 1, r.desconto, r.creditos)] : []),
        ]
      }),
    ])
  }
}
/** Terminou algum mês já fechado em primeiro lugar, entre os participantes? */
const foiTopo = async (db: Banco, dono: string) => !!(await db.prepare('SELECT 1 AS x FROM penas_podios WHERE dono = ? AND lugar = 1 LIMIT 1').bind(dono).first())

const emPartes = <T,>(v: T[], n: number) => Array.from({ length: Math.ceil(v.length / n) }, (_, i) => v.slice(i * n, i * n + n))

async function estado(db: Banco, dono: string) {
  const [r, conquistas, livros, dias, recompensas] = await Promise.all([
    db.prepare('SELECT palavras, analises FROM penas_resumo WHERE dono = ?').bind(dono).first<Resumo>(),
    db.prepare('SELECT id, em FROM penas_conquistas WHERE dono = ? ORDER BY em DESC, id').bind(dono).all<{ id: string; em: number }>(),
    db.prepare('SELECT c.livro AS livro, SUM(c.palavras) AS palavras, MAX(l.finalizadoEm) AS finalizadoEm FROM penas_caps c LEFT JOIN penas_livros l ON l.dono = c.dono AND l.livro = c.livro WHERE c.dono = ? GROUP BY c.livro').bind(dono).all<{ livro: string; palavras: number; finalizadoEm: number | null }>(),
    db.prepare('SELECT dia FROM penas_dias WHERE dono = ? ORDER BY dia DESC LIMIT 400').bind(dono).all<{ dia: string }>(),
    db.prepare('SELECT r.mes AS mes, r.lugar AS lugar, r.desconto AS desconto, r.creditos AS creditos, r.resgatadaEm AS resgatadaEm, p.paginas AS paginas FROM penas_recompensas r LEFT JOIN penas_podios p ON p.mes = r.mes AND p.lugar = r.lugar WHERE r.dono = ? ORDER BY r.mes DESC LIMIT 36').bind(dono).all<{ mes: string; lugar: number; desconto: number; creditos: number; resgatadaEm: number; paginas: number | null }>(),
  ])
  const feitos = new Set(dias.results.map(d => d.dia))
  // sequência de dias: conta a partir de hoje (ou de ontem, se hoje ainda não houve página nova)
  let t = Date.now(), seguidos = 0
  if (!feitos.has(hoje(t))) t -= 86_400_000
  while (feitos.has(hoje(t))) { seguidos++; t -= 86_400_000 }
  const palavras = r?.palavras ?? 0
  // o PenScore da conta soma a escrita validada e os pontos ganhos como leitora no catálogo
  const pontosLeitura = await pontosDe(db, dono)
  return { palavras, paginas: paginasDe(palavras), pontosLeitura, analises: r?.analises ?? 0, seguidos, conquistas: conquistas.results, recompensas: recompensas.results, livros: livros.results.map(l => ({ livro: l.livro, palavras: l.palavras, finalizadoEm: l.finalizadoEm ?? 0 })) }
}

/** Confere quais conquistas a conta já merece e grava as que faltam. Devolve as novas. */
async function conceder(db: Banco, dono: string) {
  const e = await estado(db, dono)
  const finalizados = e.livros.filter(l => l.finalizadoEm).length
  const merece = [
    ...penasAte(e.paginas),
    ...(e.paginas >= 1 ? ['primeiro-traco'] : []),
    ...(e.paginas >= 1000 ? ['mestre'] : []),
    ...(e.seguidos >= 7 ? ['incansavel'] : []),
    ...(e.analises >= 1 ? ['entre-estrelas'] : []),
    ...(finalizados >= 1 ? ['ultima-palavra'] : []),
    ...(finalizados >= 3 ? ['alem'] : []),
  ].filter(id => id.includes(':') || ESPECIAIS.some(x => x.id === id))
  const tem = new Set(e.conquistas.map(c => c.id))
  if (!tem.has('topo') && (await foiTopo(db, dono))) merece.push('topo')
  const novas = merece.filter(id => !tem.has(id))
  if (!novas.length) return { estado: e, novas }
  const agora = Date.now()
  await db.batch(novas.map(id => db.prepare('INSERT OR IGNORE INTO penas_conquistas (dono, id, em) VALUES (?, ?, ?)').bind(dono, id, agora)))
  await anotarConquistas(db, dono, novas)
  return { estado: await estado(db, dono), novas }
}

/** Registra que a conta fez uma análise com a Strella (montar universo, revisão ou validação). */
export async function marcarAnalise(db: Banco, dono: string) {
  await db.prepare('INSERT INTO penas_resumo (dono, palavras, analises, atualizadoEm) VALUES (?, 0, 1, ?) ON CONFLICT(dono) DO UPDATE SET analises = analises + 1').bind(dono, Date.now()).run()
}

/**
 * Trata um pedido das penas. `eu` é a conta de quem pede (já conferida) e `chave`, a do modelo.
 * `contar` registra um pedido de IA no limite diário da conta, quando ela tem um.
 */
export async function penas(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>, chave: string | undefined, contar: () => Promise<void>) {
  if (rota === 'ver') { await fecharMeses(db); return conceder(db, eu) }

  if (rota === 'resgatar') {
    const mes = String(corpo.mes ?? '')
    const r = await db.prepare('UPDATE penas_recompensas SET resgatadaEm = ? WHERE dono = ? AND mes = ? AND resgatadaEm = 0 RETURNING mes, lugar, desconto, creditos').bind(Date.now(), eu, mes).first<{ mes: string; lugar: number; desconto: number; creditos: number }>()
    if (!r) throw new Recusa(409, 'Esta recompensa não existe ou já foi resgatada.')
    return { ...(await conceder(db, eu)), resgatada: r }
  }

  if (rota === 'ranking' || rota === 'participar' || rota === 'sair') {
    if (rota === 'participar') {
      const nome = String(corpo.nome ?? '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40)
      if (nome.length < 2) throw new Recusa(400, 'Escolha o nome que vai aparecer no ranking (pelo menos 2 letras).')
      await db.prepare('INSERT INTO penas_ranking (dono, nome, desde) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET nome = excluded.nome').bind(eu, nome, Date.now()).run()
    }
    if (rota === 'sair') await db.prepare('DELETE FROM penas_ranking WHERE dono = ?').bind(eu).run()
    await fecharMeses(db)
    const periodo = corpo.periodo === 'ano' || corpo.periodo === 'historico' ? corpo.periodo : 'mes'
    return { ranking: await ranking(db, eu, periodo) }
  }

  if (rota === 'finalizar') {
    const livro = idDe(corpo.livro)
    const l = await db.prepare('SELECT SUM(palavras) AS p FROM penas_caps WHERE dono = ? AND livro = ?').bind(eu, livro).first<{ p: number | null }>()
    if (!livro || (l?.p ?? 0) < PALAVRAS_PAGINA) throw new Recusa(400, 'Valide pelo menos uma página deste manuscrito antes de marcá-lo como finalizado.')
    await db.prepare('INSERT OR IGNORE INTO penas_livros (dono, livro, finalizadoEm) VALUES (?, ?, ?)').bind(eu, livro, Date.now()).run()
    return conceder(db, eu)
  }

  if (rota === 'validar') {
    const livro = idDe(corpo.livro)
    const caps = (Array.isArray(corpo.capitulos) ? corpo.capitulos : []).slice(0, MAX_CAPS).map(c => ({ id: idDe((c as { id?: unknown })?.id), texto: String((c as { texto?: unknown })?.texto ?? ''), total: Math.max(0, Math.floor(Number((c as { palavras?: unknown })?.palavras) || 0)) })).filter(c => c.id && c.texto.trim())
    if (!livro || !caps.length) throw new Recusa(400, 'Este manuscrito ainda não tem texto para validar.')
    // o autor pode ter desligado a validação de páginas neste manuscrito, na Central de Privacidade
    await permiteIA(db, eu, livro, 'penas')
    await registrar(db, eu, 'analise', { alvo: livro, detalhe: `Validação de páginas: ${caps.length} ${caps.length === 1 ? 'capítulo enviado' : 'capítulos enviados'}`, juntarMs: 60_000 })
    if (caps.reduce((s, c) => s + c.texto.length, 0) > MAX_PEDIDO) throw new Recusa(413, 'Texto demais para uma validação só.')

    // 1. regras automáticas, parágrafo a parágrafo
    interface Par { cap: string; bruto: string; palavras: number; hash: string; motivo: string }
    const pars: Par[] = [], vistos = new Set<string>(), totalCap = new Map<string, number>()
    for (const c of caps) {
      let antes = ''
      for (const bruto of c.texto.split(/\n+/)) {
        const n = normal(bruto), palavras = n ? n.split(' ').filter(p => /[a-z]/.test(p)) : []
        if (!palavras.length) continue
        totalCap.set(c.id, (totalCap.get(c.id) ?? 0) + palavras.length)
        // fala curta ("— Sim.") se repete num livro sem ser cópia: a impressão digital dela leva junto o parágrafo anterior
        const hash = digital(palavras.length < 6 ? antes + '\u0001' + n : n)
        antes = n
        if (vistos.has(hash)) continue
        vistos.add(hash)
        pars.push({ cap: c.id, bruto: bruto.trim(), palavras: palavras.length, hash, motivo: recusaLocal(bruto, palavras) })
      }
      totalCap.set(c.id, Math.max(totalCap.get(c.id) ?? 0, c.total))
    }
    // 2. o que já foi contado nesta conta não conta de novo
    const ja = new Set<string>()
    for (const parte of emPartes(pars.map(p => p.hash), 80)) {
      const r = await db.prepare(`SELECT hash FROM penas_trechos WHERE dono = ? AND hash IN (${parte.map(() => '?').join(',')})`).bind(eu, ...parte).all<{ hash: string }>()
      for (const l of r.results) ja.add(l.hash)
    }
    const novos = pars.filter(p => !ja.has(p.hash))
    const candidatos = novos.filter(p => !p.motivo)
    // 3. a Strella confere se o que sobrou tem estrutura de texto literário (não avalia qualidade)
    if (candidatos.length) {
      if (!chave) throw new Recusa(503, 'A Strella ainda não foi configurada neste servidor.')
      const dia = 'penas:' + hoje()
      const u = await db.prepare('INSERT INTO uso (dono, dia, n) VALUES (?, ?, 1) ON CONFLICT(dono, dia) DO UPDATE SET n = n + 1 RETURNING n').bind(eu, dia).first<{ n: number }>()
      if ((u?.n ?? 0) > VALIDACOES_POR_DIA) throw new Recusa(429, `Você chegou ao limite de ${VALIDACOES_POR_DIA} validações por dia. Amanhã ele se renova.`)
      await contar()
      const recusados = await julgar(chave, candidatos.map(p => p.bruto))
      for (const r of recusados) if (candidatos[r.n - 1]) candidatos[r.n - 1].motivo = r.motivo || 'O trecho não tem estrutura de texto literário.'
      await marcarAnalise(db, eu)
    }
    // 4. credita: cada capítulo rende, no máximo, o tamanho que ele tem (reescrever um parágrafo não gera página nova)
    const aceitos = novos.filter(p => !p.motivo)
    const creditado = new Map<string, number>()
    for (const parte of emPartes([...totalCap.keys()], 80)) {
      const r = await db.prepare(`SELECT cap, palavras FROM penas_caps WHERE dono = ? AND livro = ? AND cap IN (${parte.map(() => '?').join(',')})`).bind(eu, livro, ...parte).all<{ cap: string; palavras: number }>()
      for (const l of r.results) creditado.set(l.cap, l.palavras)
    }
    let contadas = 0
    const porCap: [string, number][] = []
    for (const [cap, total] of totalCap) {
      const soma = aceitos.filter(p => p.cap === cap).reduce((s, p) => s + p.palavras, 0)
      const vale = Math.max(0, Math.min(soma, total - (creditado.get(cap) ?? 0)))
      if (vale) { porCap.push([cap, vale]); contadas += vale }
    }
    const agora = Date.now()
    const gravar = [
      ...emPartes(aceitos, 40).map(parte => db.prepare(`INSERT OR IGNORE INTO penas_trechos (dono, hash) VALUES ${parte.map(() => '(?, ?)').join(', ')}`).bind(...parte.flatMap(p => [eu, p.hash]))),
      ...porCap.map(([cap, vale]) => db.prepare('INSERT INTO penas_caps (dono, livro, cap, palavras) VALUES (?, ?, ?, ?) ON CONFLICT(dono, livro, cap) DO UPDATE SET palavras = palavras + excluded.palavras').bind(eu, livro, cap, vale)),
      ...(contadas ? [
        db.prepare('INSERT INTO penas_resumo (dono, palavras, analises, atualizadoEm) VALUES (?, ?, 0, ?) ON CONFLICT(dono) DO UPDATE SET palavras = palavras + excluded.palavras, atualizadoEm = excluded.atualizadoEm').bind(eu, contadas, agora),
        db.prepare('INSERT OR IGNORE INTO penas_dias (dono, dia) VALUES (?, ?)').bind(eu, hoje(agora)),
        // ranking: o mês, o ano e o total; a hora só muda quando o número de páginas sobe (é ela que desempata)
        ...(['mes', 'ano', 'historico'] as const).map(p => db.prepare(`INSERT INTO penas_periodos (dono, periodo, palavras, atingiuEm) VALUES (?, ?, ?, ?) ON CONFLICT(dono, periodo) DO UPDATE SET atingiuEm = CASE WHEN (palavras + excluded.palavras) / ${PALAVRAS_PAGINA} > palavras / ${PALAVRAS_PAGINA} THEN excluded.atingiuEm ELSE atingiuEm END, palavras = palavras + excluded.palavras`).bind(eu, chavePeriodo(p, agora), contadas, agora)),
      ] : []),
    ]
    if (gravar.length) await db.batch(gravar)
    const recusas = novos.filter(p => p.motivo)
    return {
      ...(await conceder(db, eu)),
      contadas,
      repetidas: pars.filter(p => ja.has(p.hash)).reduce((s, p) => s + p.palavras, 0),
      recusadas: recusas.reduce((s, p) => s + p.palavras, 0),
      recusas: recusas.slice(0, 30).map(p => ({ cap: p.cap, trecho: p.bruto.slice(0, 90), motivo: p.motivo })),
    }
  }
  throw new Recusa(404, 'Rota desconhecida.')
}

/** As instruções que apagam as penas de uma conta (na exclusão da conta). */
export const apagarPenas = (db: Banco, dono: string) => ['penas_resumo', 'penas_trechos', 'penas_caps', 'penas_livros', 'penas_dias', 'penas_conquistas', 'penas_periodos', 'penas_ranking', 'penas_recompensas'].map(t => db.prepare(`DELETE FROM ${t} WHERE dono = ?`).bind(dono))

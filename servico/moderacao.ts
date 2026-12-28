// Denúncia e moderação da área social fora do Catálogo: trechos do Portal, comentários deles e perfis literários.
// Duas ideias sustentam este arquivo. A primeira é que moderar não é reescrever: ocultar tira o conteúdo de todos os
// pontos de exibição, mas o texto e a autoria continuam no banco, intactos (nota 1 da seção 9 da US). A segunda é que
// ser administrador da área social não abre a biblioteca privada de ninguém (nota 3): aqui não há consulta a
// manuscrito, capítulo, ficha, mapa nem rascunho, e nem poderia haver — nada disso passa por estas rotas.
import { Recusa, type Banco } from './portal'
import { registrar } from './privacidade'
import { haMuro } from './social'
import { fraseCorrida, type TipoFeed } from '../src/feedRegras'

const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()

/** O que se pode denunciar aqui. O Catálogo cuida das resenhas dele, com fila própria. */
export const TIPOS = ['trecho', 'comentario', 'perfil', 'feed', 'feed-comentario'] as const
export type Tipo = (typeof TIPOS)[number]

/** Os conteúdos ocultados, por tipo: o chamador filtra as próprias listas com estes conjuntos. */
export async function ocultos(db: Banco, tipo: Tipo) {
  const r = await db.prepare('SELECT alvo FROM mod_ocultos WHERE tipo = ?').bind(tipo).all<{ alvo: string }>()
  return new Set(r.results.map(x => x.alvo))
}

/** As contas suspensas: a área social delas fica fechada enquanto durar a medida. */
export async function suspensos(db: Banco) {
  const r = await db.prepare('SELECT dono FROM mod_suspensos').all<{ dono: string }>()
  return new Set(r.results.map(x => x.dono))
}

/** Esta conta está suspensa? Serve às rotas que precisam recusar a publicação antes de gravar. */
export const estaSuspenso = async (db: Banco, dono: string) =>
  !!(await db.prepare('SELECT 1 AS x FROM mod_suspensos WHERE dono = ?').bind(dono).first())

/** Quem está suspenso não publica, não comenta e não reage em lugar nenhum da área social. */
export async function exigirVoz(db: Banco, eu: string) {
  if (await estaSuspenso(db, eu)) throw new Recusa(403, 'Seu perfil está suspenso da área social. Sua biblioteca continua inteira e só sua.')
}

/** Reagir ao que outra pessoa escreveu: precisa de voz, e de não haver bloqueio entre as duas (RN14, CA13). */
export async function exigirLaco(db: Banco, eu: string, outro: string) {
  await exigirVoz(db, eu)
  if (await haMuro(db, eu, outro)) throw new Recusa(403, 'Não dá para interagir com esta pessoa: há um bloqueio entre vocês.')
}

/**
 * A condição, em SQL, de que o que `coluna` escreveu está à vista de `eu`: nem perfil suspenso, nem bloqueio entre os
 * dois. Quem modera vê tudo, porque precisa enxergar o que vai julgar.
 */
export const aVista = (coluna: string, eu: string, adm = false): { sql: string; args: string[] } => adm ? { sql: '1 = 1', args: [] } : {
  sql: `(${coluna} NOT IN (SELECT dono FROM mod_suspensos) AND ${coluna} NOT IN (SELECT bloqueado FROM com_bloqueios WHERE dono = ?) AND ${coluna} NOT IN (SELECT dono FROM com_bloqueios WHERE bloqueado = ?))`,
  args: [eu, eu],
}
/** A mesma pergunta, para uma pessoa só. */
export async function estaAVista(db: Banco, eu: string, outro: string, adm = false) {
  return adm || (!(await estaSuspenso(db, outro)) && !(await haMuro(db, eu, outro)))
}

/** Este conteúdo está oculto? Serve à porta de cada publicação, para o endereço direto também ser recusado (8.2). */
export const estaOculto = async (db: Banco, tipo: Tipo, alvo: string) =>
  !!(await db.prepare('SELECT 1 AS x FROM mod_ocultos WHERE tipo = ? AND alvo = ?').bind(tipo, alvo).first())

/** Denunciar: qualquer pessoa com conta pode, inclusive sobre o próprio conteúdo (tabela da seção 9). */
export async function denunciar(db: Banco, eu: string, corpo: Record<string, unknown>) {
  const tipo = cortar(corpo.tipo, 20) as Tipo
  if (!(TIPOS as readonly string[]).includes(tipo)) throw new Recusa(400, 'Não dá para denunciar este tipo de conteúdo.')
  const alvo = cortar(corpo.alvo, 80)
  if (!alvo) throw new Recusa(400, 'Nada a denunciar.')
  const motivo = cortar(corpo.motivo, 600)
  if (!motivo) throw new Recusa(400, 'Diga em uma linha o que há de errado: é o que a moderação lê primeiro.')
  const ja = await db.prepare('SELECT 1 AS x FROM mod_denuncias WHERE tipo = ? AND alvo = ? AND dono = ? AND decididoEm = 0').bind(tipo, alvo, eu).first()
  if (ja) throw new Recusa(409, 'Você já denunciou isto e a moderação ainda está olhando.')
  await db.prepare('INSERT INTO mod_denuncias (id, tipo, alvo, dono, motivo, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), tipo, alvo, eu, motivo, Date.now()).run()
  return { ok: true, aviso: 'Denúncia recebida. A moderação olha os relatos em ordem de chegada; você não é avisado do desfecho, para preservar quem foi denunciado.' }
}

/** De quem é o conteúdo denunciado: o histórico da medida pertence a quem publicou. */
async function donoDo(db: Banco, tipo: Tipo, alvo: string) {
  const t = tipo === 'trecho' ? 'SELECT dono FROM trechos WHERE id = ?' : tipo === 'comentario' ? 'SELECT dono FROM comentarios WHERE id = ?' : tipo === 'feed' ? 'SELECT dono FROM feed_eventos WHERE id = ?' : tipo === 'feed-comentario' ? 'SELECT dono FROM feed_comentarios WHERE id = ?' : 'SELECT dono FROM com_pessoas WHERE pid = ?'
  return (await db.prepare(t).bind(alvo).first<{ dono: string }>())?.dono ?? ''
}

/** A fila da moderação, com o conteúdo denunciado à vista — nunca mais do que o que já estava publicado. */
export async function fila(db: Banco) {
  const [abertas, decididas, ocultados, suspensas] = await Promise.all([
    db.prepare(`SELECT d.id, d.tipo, d.alvo, d.motivo, d.criadoEm,
        (SELECT COUNT(*) FROM mod_denuncias o WHERE o.tipo = d.tipo AND o.alvo = d.alvo AND o.decididoEm = 0) AS quantas,
        (SELECT 1 FROM mod_ocultos x WHERE x.tipo = d.tipo AND x.alvo = d.alvo) AS oculto,
        (SELECT t.titulo FROM trechos t WHERE t.id = d.alvo) AS titulo,
        (SELECT t.texto FROM trechos t WHERE t.id = d.alvo) AS trecho,
        (SELECT t.dono FROM trechos t WHERE t.id = d.alvo) AS donoTrecho,
        COALESCE((SELECT c.texto FROM comentarios c WHERE c.id = d.alvo), (SELECT c.texto FROM feed_comentarios c WHERE d.tipo = 'feed-comentario' AND c.id = d.alvo)) AS comentario,
        COALESCE((SELECT c.dono FROM comentarios c WHERE c.id = d.alvo), (SELECT c.dono FROM feed_comentarios c WHERE d.tipo = 'feed-comentario' AND c.id = d.alvo)) AS donoComentario,
        (SELECT p.dono FROM com_pessoas p WHERE p.pid = d.alvo) AS donoPerfil,
        (SELECT n.usuario FROM perfil_nomes n WHERE n.dono = (SELECT p.dono FROM com_pessoas p WHERE p.pid = d.alvo) AND n.atual = 1) AS usuario,
        f.dono AS donoFeed, f.tipo AS feedTipo, f.detalhe AS feedDetalhe, f.titulo AS feedTitulo, f.imagem AS imagem,
        COALESCE((SELECT t.texto FROM trechos t WHERE f.tipo = 'trecho' AND t.id = f.chave), (SELECT r.texto FROM cat_resenhas r WHERE f.tipo = 'resenha' AND r.id = f.chave), '') AS feedTexto
      FROM mod_denuncias d LEFT JOIN feed_eventos f ON d.tipo = 'feed' AND f.id = d.alvo AND f.apagado = 0 WHERE d.decididoEm = 0 ORDER BY d.criadoEm`).all<Record<string, unknown>>(),
    db.prepare('SELECT COUNT(*) AS n FROM mod_denuncias WHERE decididoEm > 0').first<{ n: number }>(),
    db.prepare('SELECT tipo, alvo, motivo, em FROM mod_ocultos ORDER BY em DESC LIMIT 100').all<Record<string, unknown>>(),
    db.prepare(`SELECT s.dono, s.motivo, s.em, (SELECT c.nome FROM contas c WHERE c.dono = s.dono) AS nome,
        (SELECT p.pid FROM com_pessoas p WHERE p.dono = s.dono) AS pid FROM mod_suspensos s ORDER BY s.em DESC`).all<Record<string, unknown>>(),
  ])
  // uma denúncia por alvo na fila: várias pessoas podem relatar a mesma coisa, e a moderação decide uma vez só
  const vistos = new Set<string>()
  const denuncias = abertas.results.filter(d => { const k = `${d.tipo}:${d.alvo}`; if (vistos.has(k)) return false; vistos.add(k); return true })
    .map(d => ({
      id: d.id, tipo: d.tipo, alvo: d.alvo, motivo: d.motivo, criadoEm: d.criadoEm, quantas: d.quantas, oculto: !!d.oculto,
      titulo: d.titulo ?? '', imagem: d.imagem ?? '', usuario: d.usuario ?? '',
      texto: d.feedTipo ? [fraseCorrida(d.feedTipo as TipoFeed, String(d.feedDetalhe), String(d.feedTitulo)), String(d.feedTexto)].filter(Boolean).join('\n\n') : String(d.trecho ?? d.comentario ?? ''),
      dono: d.donoTrecho ?? d.donoComentario ?? d.donoFeed ?? d.donoPerfil ?? '',
    }))
  return { denuncias, decididas: decididas?.n ?? 0, ocultos: ocultados.results, suspensos: suspensas.results }
}

/** As medidas da moderação. Nenhuma delas muda o texto ou a autoria do que foi publicado. */
export async function moderar(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()
  const tipo = cortar(corpo.tipo, 20) as Tipo
  const alvo = cortar(corpo.alvo, 80)
  const motivo = cortar(corpo.motivo, 600)
  const fechar = (decisao: string) => db.prepare('UPDATE mod_denuncias SET decididoEm = ?, decisao = ?, porQuem = ? WHERE tipo = ? AND alvo = ? AND decididoEm = 0').bind(agora, decisao, eu, tipo, alvo).run()

  if (rota === 'ocultar') {
    if (!(TIPOS as readonly string[]).includes(tipo) || !alvo) throw new Recusa(400, 'Conteúdo desconhecido.')
    if (tipo === 'perfil') throw new Recusa(400, 'Um perfil não se oculta: suspenda-o, que é a medida prevista.')
    await db.prepare('INSERT INTO mod_ocultos (tipo, alvo, motivo, porQuem, em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(tipo, alvo) DO UPDATE SET motivo = excluded.motivo, porQuem = excluded.porQuem, em = excluded.em').bind(tipo, alvo, motivo, eu, agora).run()
    await fechar('ocultado')
    // o registro vai para o histórico de quem publicou: é a pessoa que precisa saber que a medida existe
    const dono = await donoDo(db, tipo, alvo)
    if (dono) await registrar(db, dono, 'moderacao', { alvo, detalhe: motivo ? `Publicação ocultada pela moderação: ${motivo}` : 'Publicação ocultada pela moderação' })
    return { ok: true }
  }
  if (rota === 'mostrar') {
    await db.prepare('DELETE FROM mod_ocultos WHERE tipo = ? AND alvo = ?').bind(tipo, alvo).run()
    const dono = await donoDo(db, tipo, alvo)
    if (dono) await registrar(db, dono, 'moderacao', { alvo, detalhe: 'Publicação devolvida à vista' })
    return { ok: true }
  }
  if (rota === 'suspender') {
    const dono = cortar(corpo.dono, 80)
    if (!dono) throw new Recusa(400, 'Perfil desconhecido.')
    await db.prepare('INSERT INTO mod_suspensos (dono, motivo, porQuem, em) VALUES (?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET motivo = excluded.motivo, porQuem = excluded.porQuem, em = excluded.em').bind(dono, motivo, eu, agora).run()
    if (alvo) await fechar('suspenso')
    await registrar(db, dono, 'moderacao', { detalhe: motivo ? `Perfil suspenso da área social: ${motivo}` : 'Perfil suspenso da área social' })
    return { ok: true }
  }
  if (rota === 'liberar') {
    const dono = cortar(corpo.dono, 80)
    await db.prepare('DELETE FROM mod_suspensos WHERE dono = ?').bind(dono).run()
    await registrar(db, dono, 'moderacao', { detalhe: 'Suspensão retirada: o perfil voltou à área social' })
    return { ok: true }
  }
  if (rota === 'arquivar') {
    await fechar('sem medida')
    return { ok: true }
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

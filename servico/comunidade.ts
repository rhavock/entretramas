// Comunidade Entretramas: o mural onde quem tem conta publica opiniões, dúvidas e experiências, curte e comenta.
// Tudo fica no banco D1. A busca e a paginação são feitas aqui, no serviço: o navegador recebe só a página pedida.
// Cada pessoa aparece pelo nome de autor(a) que escolheu (o mesmo do Portal); o e-mail e o convite nunca saem daqui.
// Curtir, comentar e publicar não rendem penas.
import { escaparLike, sem } from './busca'
import { Recusa, type Banco } from './portal'
import { fraseCorrida, type TipoFeed } from '../src/feedRegras'
import { aVista, estaAVista, exigirLaco, exigirVoz } from './moderacao'

export const POR_PAGINA = 20
const MAX_TEXTO = 5000, MAX_COMENTARIO = 1000, MAX_IMAGEM = 700_000 // caracteres da imagem já reduzida pelo navegador
const MAX_MARCADOS = 10 // pessoas marcadas por texto
const MAX_FOTO = 60_000 // foto de perfil: 160 px de lado
const POR_DIA = 40, COMENTARIOS_POR_DIA = 300
const NA_FILA = 60, ADIANTE = 90 * 86_400_000 // publicações marcadas para sair depois, e o quanto se pode marcar à frente
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()
/** sem acentos e em minúsculas: é assim que o texto é guardado para a busca e que o termo é comparado */
export { sem }
const SEM_NOME = 'Autor(a) convidado(a)'

interface Post { id: string; dono: string; texto: string; imagem: number; criadoEm: number; editadoEm: number; curtidas: number; comentarios: number; curti: number }

export async function nomes(db: Banco) {
  const r = await db.prepare('SELECT dono, pseudonimo, bio FROM perfis').all<{ dono: string; pseudonimo: string; bio: string }>()
  return new Map(r.results.map(p => [p.dono, p]))
}

/** As fotos de perfil de um grupo de pessoas, sem repetição: cada item da resposta aponta para a posição da foto na lista (-1 = sem foto). */
export async function fotosDe(db: Banco, donos: string[]) {
  const unicos = [...new Set(donos)].slice(0, 90)
  const r = unicos.length ? await db.prepare(`SELECT dono, dados FROM com_fotos WHERE dono IN (${unicos.map(() => '?').join(',')})`).bind(...unicos).all<{ dono: string; dados: string }>() : { results: [] }
  const onde = new Map(r.results.map((f, i) => [f.dono, i]))
  return { fotos: r.results.map(f => f.dados), fotoDe: (dono: string) => onde.get(dono) ?? -1 }
}

/** O código público de uma pessoa na Comunidade: é ele que vai ao navegador nas marcações e no perfil, nunca a conta. */
export async function pidDe(db: Banco, dono: string) {
  const ler = () => db.prepare('SELECT pid FROM com_pessoas WHERE dono = ?').bind(dono).first<{ pid: string }>()
  const r = await ler()
  if (r) return r.pid
  await db.prepare('INSERT OR IGNORE INTO com_pessoas (dono, pid) VALUES (?, ?)').bind(dono, id()).run()
  return (await ler())!.pid
}
const donoDoPid = async (db: Banco, pid: string) => (pid ? await db.prepare('SELECT dono FROM com_pessoas WHERE pid = ?').bind(pid).first<{ dono: string }>() : null)?.dono ?? ''

/** Um aviso para alguém (nunca para a própria pessoa). O mesmo aviso não se repete: curtir, tirar e curtir de novo avisa uma vez só. */
export const aviso = (db: Banco, para: string, tipo: 'curtiu' | 'comentou' | 'respondeu' | 'curtiu-c' | 'marcou' | 'feed-curtiu' | 'feed-comentou' | 'feed-respondeu', de: string, post: string, comentario: string, agora: number) =>
  para && para !== de ? [db.prepare('INSERT OR IGNORE INTO com_avisos (id, dono, tipo, de, post, comentario, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id(), para, tipo, de, post, comentario, agora)] : []

type Perfis = Awaited<ReturnType<typeof nomes>>
/** Guarda as pessoas marcadas num texto (publicação ou comentário) e avisa cada uma. Só vale quem foi escolhido na lista e cujo "@Nome" está no texto. */
async function marcar(db: Banco, perfis: Perfis, eu: string, post: string, comentario: string, texto: string, pids: unknown, agora: number, jaAvisados: string[] = []) {
  const lista = Array.isArray(pids) ? [...new Set(pids.map(p => cortar(p, 60)).filter(Boolean))].slice(0, MAX_MARCADOS) : []
  const achados = lista.length ? (await db.prepare(`SELECT dono, pid FROM com_pessoas WHERE pid IN (${lista.map(() => '?').join(',')})`).bind(...lista).all<{ dono: string; pid: string }>()).results : []
  const st = [db.prepare('DELETE FROM com_marcados WHERE post = ? AND comentario = ?').bind(post, comentario)]
  // quem ainda não escolheu nome de autor(a) é marcado pelo nome da conta
  const semNome = achados.filter(a => !perfis.get(a.dono)?.pseudonimo).map(a => a.dono)
  const contas = semNome.length ? (await db.prepare(`SELECT dono, nome FROM contas WHERE dono IN (${semNome.map(() => '?').join(',')})`).bind(...semNome).all<{ dono: string; nome: string }>()).results : []
  for (const a of achados) {
    if (!(await estaAVista(db, eu, a.dono))) continue // com bloqueio entre as duas, a marcação não vira aviso (RN14)
    const nome = perfis.get(a.dono)?.pseudonimo || contas.find(c => c.dono === a.dono)?.nome.trim()
    if (!nome || !texto.includes('@' + nome)) continue
    st.push(db.prepare('INSERT OR IGNORE INTO com_marcados (post, comentario, dono, nome) VALUES (?, ?, ?, ?)').bind(post, comentario, a.dono, nome), ...(jaAvisados.includes(a.dono) ? [] : aviso(db, a.dono, 'marcou', eu, post, comentario, agora)))
  }
  await db.batch(st)
}
/** Os comentários à vista: os de quem está suspenso ou bloqueado somem, e as respostas a eles vão junto. */
const falasAVista = (eu: string, adm: boolean) => {
  const fala = aVista('m.dono', eu, adm), mae = aVista('q.dono', eu, adm)
  return { sql: `(${fala.sql} AND NOT EXISTS (SELECT 1 FROM com_comentarios q WHERE q.id = m.pai AND NOT ${mae.sql}))`, args: [...fala.args, ...mae.args] }
}
/** Um aviso do Feed vale enquanto a publicação e o comentário dele estiverem de pé e à vista. */
const feedDePe = (a: string) => `(${a}.tipo NOT LIKE 'feed-%' OR (EXISTS (SELECT 1 FROM feed_eventos fe WHERE fe.id = ${a}.post AND fe.apagado = 0 AND fe.id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'feed'))
  AND (${a}.comentario = '' OR EXISTS (SELECT 1 FROM feed_comentarios fc WHERE fc.id = ${a}.comentario AND fc.id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'feed-comentario')))))`
/** Quantos avisos novos há, sem contar os de quem não está mais à vista. */
async function avisosNovos(db: Banco, eu: string, adm: boolean, agora: number) {
  const v = aVista('de', eu, adm)
  return (await db.prepare(`SELECT COUNT(*) AS n FROM com_avisos WHERE dono = ? AND lidoEm = 0 AND criadoEm <= ? AND ${v.sql} AND ${feedDePe('com_avisos')}`).bind(eu, agora, ...v.args).first<{ n: number }>())?.n ?? 0
}
/** As marcações de um grupo de textos: para cada um, os nomes marcados e o código público de cada pessoa. */
async function marcadosDe(db: Banco, onde: string, args: unknown[]) {
  const r = await db.prepare(`SELECT m.post, m.comentario, m.nome, s.pid FROM com_marcados m JOIN com_pessoas s ON s.dono = m.dono WHERE ${onde}`).bind(...args).all<{ post: string; comentario: string; nome: string; pid: string }>()
  const mapa = new Map<string, { nome: string; pid: string }[]>()
  for (const m of r.results) { const k = m.comentario || m.post; mapa.set(k, [...(mapa.get(k) ?? []), { nome: m.nome, pid: m.pid }]) }
  return (chave: string) => mapa.get(chave) ?? []
}

async function ler(db: Banco, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  const perfis = await nomes(db), agora = Date.now()
  const nome = (dono: string) => perfis.get(dono)?.pseudonimo || SEM_NOME
  const termo = sem(cortar(corpo.busca, 80)), autorDe = cortar(corpo.pessoa, 60), umPost = cortar(corpo.post, 60)
  let onde = '1 = 1', args: unknown[] = [], filtro: { autor: string } | undefined
  if (umPost) { onde = 'p.id = ?'; args = [umPost] } // uma publicação só: é para onde um aviso leva
  else if (autorDe) {
    const dono = await donoDoPid(db, autorDe)
    onde = 'p.dono = ?'; args = [dono || '\u0001ninguem']
    if (dono) filtro = { autor: nome(dono) }
  } else if (termo) {
    // no conteúdo (hashtags inclusive) ou no nome de quem publicou
    const donos = [...perfis.values()].filter(p => p.pseudonimo && sem(p.pseudonimo).includes(termo)).map(p => p.dono).slice(0, 60)
    onde = `(p.busca LIKE ? ESCAPE '\\'${donos.length ? ` OR p.dono IN (${donos.map(() => '?').join(',')})` : ''})`
    args = ['%' + escaparLike(termo) + '%', ...donos]
  }
  // a publicação marcada para sair depois só aparece para quem a escreveu: a fila é dela, e de mais ninguém
  onde = `(${onde}) AND (p.criadoEm <= ? OR p.dono = ?)`
  args = [...args, agora, eu]
  const visto = aVista('p.dono', eu, adm), falas = falasAVista(eu, adm)
  onde += ` AND ${visto.sql}`
  args.push(...visto.args)
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM com_posts p WHERE ${onde}`).bind(...args).first<{ n: number }>())?.n ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const pagina = Math.min(paginas, Math.max(1, Math.floor(Number(corpo.pagina)) || 1))
  if (termo && !autorDe && !umPost && pagina === 1) await db.prepare('INSERT INTO com_buscas (dia, n) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1').bind(new Date().toISOString().slice(0, 10)).run().catch(() => {})
  const posts = await db.prepare(`SELECT p.id, p.dono, p.texto, p.imagem, p.criadoEm, p.editadoEm,
      (SELECT COUNT(*) FROM com_curtidas c WHERE c.post = p.id) AS curtidas,
      (SELECT COUNT(*) FROM com_comentarios m WHERE m.post = p.id AND ${falas.sql}) AS comentarios,
      (SELECT COUNT(*) FROM com_curtidas c WHERE c.post = p.id AND c.dono = ?) AS curti
    FROM com_posts p WHERE ${onde} ORDER BY p.criadoEm DESC, p.id LIMIT ${POR_PAGINA} OFFSET ?`).bind(...falas.args, eu, ...args, (pagina - 1) * POR_PAGINA).all<Post>()
  const denuncias = adm ? (await db.prepare('SELECT COUNT(*) AS n FROM com_denuncias').first<{ n: number }>())?.n ?? 0 : 0
  const { fotos, fotoDe } = await fotosDe(db, [eu, ...posts.results.map(p => p.dono)])
  const marcados = posts.results.length ? await marcadosDe(db, `m.comentario = '' AND m.post IN (${posts.results.map(() => '?').join(',')})`, posts.results.map(p => p.id)) : () => []
  const avisos = await avisosNovos(db, eu, adm, agora)
  return {
    eu: { nome: perfis.get(eu)?.pseudonimo ?? '', bio: perfis.get(eu)?.bio ?? '', foto: fotoDe(eu), admin: adm, denuncias, avisos },
    total, pagina, paginas, porPagina: POR_PAGINA, filtro, fotos,
    posts: posts.results.map(p => ({ id: p.id, texto: p.texto, autor: nome(p.dono), sobre: perfis.get(p.dono)?.bio ?? '', meu: p.dono === eu, foto: fotoDe(p.dono), imagem: !!p.imagem, criadoEm: p.criadoEm, editadoEm: p.editadoEm, curtidas: p.curtidas, comentarios: p.comentarios, curti: !!p.curti, marcados: marcados(p.id) })),
  }
}

async function comentariosDe(db: Banco, eu: string, adm: boolean, post: string) {
  const perfis = await nomes(db), falas = falasAVista(eu, adm)
  const r = await db.prepare(`SELECT m.id, m.pai, m.dono, m.texto, m.criadoEm, m.editadoEm,
      (SELECT COUNT(*) FROM com_curtidas_c c WHERE c.comentario = m.id) AS curtidas,
      (SELECT COUNT(*) FROM com_curtidas_c c WHERE c.comentario = m.id AND c.dono = ?) AS curti
    FROM com_comentarios m WHERE m.post = ? AND ${falas.sql} ORDER BY m.criadoEm, m.id LIMIT 500`).bind(eu, post, ...falas.args).all<{ id: string; pai: string; dono: string; texto: string; criadoEm: number; editadoEm: number; curtidas: number; curti: number }>()
  const { fotos, fotoDe } = await fotosDe(db, r.results.map(c => c.dono))
  const marcados = await marcadosDe(db, "m.post = ? AND m.comentario != ''", [post])
  return { fotos, comentarios: r.results.map(c => ({ id: c.id, pai: c.pai, foto: fotoDe(c.dono), autor: perfis.get(c.dono)?.pseudonimo || SEM_NOME, meu: c.dono === eu, texto: c.texto, criadoEm: c.criadoEm, editadoEm: c.editadoEm, curtidas: c.curtidas, curti: !!c.curti, marcados: marcados(c.id) })) }
}

const apagarPost = (db: Banco, post: string) => db.batch([
  db.prepare('DELETE FROM com_imagens WHERE post = ?').bind(post), db.prepare('DELETE FROM com_curtidas WHERE post = ?').bind(post),
  db.prepare('DELETE FROM com_curtidas_c WHERE post = ?').bind(post),
  db.prepare('DELETE FROM com_avisos WHERE post = ?').bind(post), db.prepare('DELETE FROM com_marcados WHERE post = ?').bind(post),
  db.prepare('DELETE FROM com_comentarios WHERE post = ?').bind(post), db.prepare('DELETE FROM com_denuncias WHERE post = ?').bind(post),
  db.prepare('DELETE FROM com_posts WHERE id = ?').bind(post),
])

function imagemValida(v: unknown, max = MAX_IMAGEM): string {
  if (v == null || v === '') return ''
  const d = String(v)
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d)) throw new Recusa(400, 'A imagem precisa ser JPG, PNG ou WebP.')
  if (d.length > max) throw new Recusa(413, 'A imagem ficou grande demais para a Comunidade. Tente uma menor.')
  return d
}

/**
 * A hora marcada para uma publicação sair, ou zero, que quer dizer agora. Precisa estar à frente e não tão longe:
 * marcar para trás faria a publicação nascer já vencida, e marcar para daqui a anos é esquecer, não agendar.
 */
function horaMarcada(v: unknown, agora: number): number {
  if (v == null || v === '' || v === 0) return 0
  const q = Math.floor(Number(v))
  if (!Number.isFinite(q) || q <= 0) throw new Recusa(400, 'A hora marcada para esta publicação não faz sentido.')
  if (q <= agora + 60_000) throw new Recusa(400, 'A hora marcada já passou. Escolha um momento pelo menos um minuto à frente.')
  if (q > agora + ADIANTE) throw new Recusa(400, 'A hora marcada está longe demais: dá para marcar até noventa dias à frente.')
  return q
}

/** Trata um pedido da Comunidade. `eu` é a conta de quem pede (já conferida) e `adm` diz se ela administra o serviço. */
export async function comunidade(db: Banco, rota: string, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  const agora = Date.now(), ontem = agora - 86_400_000
  const postDe = async (alvo: string) => {
    const p = await db.prepare('SELECT id, dono, criadoEm FROM com_posts WHERE id = ?').bind(alvo).first<{ id: string; dono: string; criadoEm: number }>()
    if (!p) throw new Recusa(404, 'Esta publicação não existe mais.')
    return p
  }
  /** A publicação de quem está suspenso, ou com bloqueio no meio, não abre nem pelo endereço direto. */
  const postAVista = async (alvo: string) => {
    const p = await postDe(alvo)
    if (!(await estaAVista(db, eu, p.dono, adm))) throw new Recusa(404, 'Esta publicação não está disponível.')
    return p
  }

  if (rota === 'ler') return ler(db, eu, adm, corpo)

  if (rota === 'meu-perfil') {
    const p = await db.prepare('SELECT pseudonimo, bio FROM perfis WHERE dono = ?').bind(eu).first<{ pseudonimo: string; bio: string }>()
    const f = await db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(eu).first<{ dados: string }>()
    return { pseudonimo: p?.pseudonimo ?? '', bio: p?.bio ?? '', foto: f?.dados ?? '' }
  }

  if (rota === 'perfil') {
    await db.prepare('INSERT INTO perfis (dono, pseudonimo, bio) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET pseudonimo = excluded.pseudonimo, bio = excluded.bio').bind(eu, cortar(corpo.pseudonimo, 60), cortar(corpo.bio, 160)).run()
    // a foto só muda quando vem no pedido: vazia tira a foto, e o navegador já a envia pequena e quadrada
    if (typeof corpo.foto === 'string') {
      const foto = imagemValida(corpo.foto, MAX_FOTO)
      await (foto ? db.prepare('INSERT INTO com_fotos (dono, dados, em) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET dados = excluded.dados, em = excluded.em').bind(eu, foto, agora) : db.prepare('DELETE FROM com_fotos WHERE dono = ?').bind(eu)).run()
    }
    return { ok: true }
  }

  if (rota === 'publicar') {
    await exigirVoz(db, eu)
    const texto = cortar(corpo.texto, MAX_TEXTO), imagem = imagemValida(corpo.imagem)
    if (!texto && !imagem) throw new Recusa(400, 'A publicação está vazia: escreva algo ou escolha uma imagem.')
    const quando = horaMarcada(corpo.quando, agora)
    const hoje = await db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE dono = ? AND criadoEm > ? AND criadoEm <= ?').bind(eu, ontem, agora).first<{ n: number }>()
    if (!quando && (hoje?.n ?? 0) >= POR_DIA) throw new Recusa(429, `Você já fez ${POR_DIA} publicações nas últimas 24 horas. Volte a publicar amanhã.`)
    if (quando) {
      const fila = await db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE dono = ? AND criadoEm > ?').bind(eu, agora).first<{ n: number }>()
      if ((fila?.n ?? 0) >= NA_FILA) throw new Recusa(429, `A sua fila já tem ${NA_FILA} publicações marcadas. Deixe algumas saírem antes de marcar outra.`)
    }
    const novo = id()
    await db.batch([
      db.prepare('INSERT INTO com_posts (id, dono, texto, busca, imagem, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(novo, eu, texto, sem(texto), imagem ? 1 : 0, quando || agora),
      ...(imagem ? [db.prepare('INSERT INTO com_imagens (post, dados) VALUES (?, ?)').bind(novo, imagem)] : []),
    ])
    // o aviso da marcação nasce com a hora da publicação: quem foi marcado é avisado quando o texto sai, não antes
    await marcar(db, await nomes(db), eu, novo, '', texto, corpo.marcados, quando || agora)
    return { ok: true, id: novo, quando }
  }

  if (rota === 'editar') {
    const p = await postDe(cortar(corpo.id, 60))
    if (p.dono !== eu) throw new Recusa(403, 'Só quem publicou pode editar a publicação.')
    await exigirVoz(db, eu)
    const texto = cortar(corpo.texto, MAX_TEXTO), tirar = corpo.tirarImagem === true
    const naFila = p.criadoEm > agora, remarcada = naFila ? horaMarcada(corpo.quando, agora) : 0
    const tem = !tirar && !!(await db.prepare('SELECT 1 AS x FROM com_imagens WHERE post = ?').bind(p.id).first())
    if (!texto && !tem) throw new Recusa(400, 'A publicação não pode ficar vazia.')
    await db.batch([
      db.prepare(`UPDATE com_posts SET texto = ?, busca = ?, imagem = ?, editadoEm = ?${remarcada ? ', criadoEm = ?' : ''} WHERE id = ?`).bind(texto, sem(texto), tem ? 1 : 0, naFila ? 0 : agora, ...(remarcada ? [remarcada] : []), p.id),
      ...(tirar ? [db.prepare('DELETE FROM com_imagens WHERE post = ?').bind(p.id)] : []),
    ])
    await marcar(db, await nomes(db), eu, p.id, '', texto, corpo.marcados, agora)
    return { ok: true }
  }

  if (rota === 'excluir') {
    const p = await postDe(cortar(corpo.id, 60))
    if (p.dono !== eu && !adm) throw new Recusa(403, 'Só quem publicou pode excluir a publicação.')
    await apagarPost(db, p.id)
    return { ok: true }
  }

  if (rota === 'imagem') {
    const r = await db.prepare('SELECT dados FROM com_imagens WHERE post = ?').bind((await postAVista(cortar(corpo.post, 60))).id).first<{ dados: string }>()
    if (!r) throw new Recusa(404, 'Esta imagem não existe mais.')
    return { dados: r.dados }
  }

  if (rota === 'curtir') {
    const p = await postAVista(cortar(corpo.post, 60))
    await exigirLaco(db, eu, p.dono)
    // a chave (publicação, pessoa) garante uma curtida só por pessoa, mesmo com cliques repetidos
    const ja = await db.prepare('SELECT 1 AS x FROM com_curtidas WHERE post = ? AND dono = ?').bind(p.id, eu).first()
    await db.prepare(ja ? 'DELETE FROM com_curtidas WHERE post = ? AND dono = ?' : 'INSERT OR IGNORE INTO com_curtidas (post, dono, em) VALUES (?, ?, ?)').bind(...(ja ? [p.id, eu] : [p.id, eu, agora])).run()
    if (!ja) await db.batch([...aviso(db, p.dono, 'curtiu', eu, p.id, '', agora), db.prepare('SELECT 1')])
    const n = await db.prepare('SELECT COUNT(*) AS n FROM com_curtidas WHERE post = ?').bind(p.id).first<{ n: number }>()
    return { curtidas: n?.n ?? 0, curti: !ja }
  }

  if (rota === 'curtir-comentario') {
    const c = await db.prepare('SELECT id, post, dono FROM com_comentarios WHERE id = ?').bind(cortar(corpo.id, 60)).first<{ id: string; post: string; dono: string }>()
    if (!c) throw new Recusa(404, 'Este comentário não existe mais.')
    await postAVista(c.post)
    await exigirLaco(db, eu, c.dono)
    // como nas publicações: a chave (comentário, pessoa) garante uma curtida só por pessoa
    const ja = await db.prepare('SELECT 1 AS x FROM com_curtidas_c WHERE comentario = ? AND dono = ?').bind(c.id, eu).first()
    await (ja ? db.prepare('DELETE FROM com_curtidas_c WHERE comentario = ? AND dono = ?').bind(c.id, eu) : db.prepare('INSERT OR IGNORE INTO com_curtidas_c (comentario, post, dono, em) VALUES (?, ?, ?, ?)').bind(c.id, c.post, eu, agora)).run()
    if (!ja) await db.batch([...aviso(db, c.dono, 'curtiu-c', eu, c.post, c.id, agora), db.prepare('SELECT 1')])
    return comentariosDe(db, eu, adm, c.post)
  }

  if (rota === 'comentarios') return comentariosDe(db, eu, adm, (await postAVista(cortar(corpo.post, 60))).id)

  if (rota === 'comentar') {
    const p = await postAVista(cortar(corpo.post, 60)), texto = cortar(corpo.texto, MAX_COMENTARIO)
    await exigirLaco(db, eu, p.dono)
    if (!texto) throw new Recusa(400, 'O comentário está vazio.')
    const hoje = await db.prepare('SELECT COUNT(*) AS n FROM com_comentarios WHERE dono = ? AND criadoEm > ?').bind(eu, ontem).first<{ n: number }>()
    if ((hoje?.n ?? 0) >= COMENTARIOS_POR_DIA) throw new Recusa(429, 'Você comentou muitas vezes nas últimas 24 horas. Volte amanhã.')
    // resposta: fica sempre presa a um comentário de primeiro nível da mesma publicação
    let pai = cortar(corpo.pai, 60), respondido = ''
    if (pai) {
      const c = await db.prepare('SELECT id, pai, dono FROM com_comentarios WHERE id = ? AND post = ?').bind(pai, p.id).first<{ id: string; pai: string; dono: string }>()
      if (!c) throw new Recusa(404, 'O comentário que você ia responder não existe mais.')
      await exigirLaco(db, eu, c.dono)
      pai = c.pai || c.id; respondido = c.dono
    }
    const novo = id()
    await db.batch([
      db.prepare('INSERT INTO com_comentarios (id, post, pai, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(novo, p.id, pai, eu, texto, agora),
      // quem publicou é avisado do comentário; quem foi respondido, da resposta (uma pessoa não recebe os dois)
      ...aviso(db, respondido, 'respondeu', eu, p.id, novo, agora),
      ...(p.dono !== respondido ? aviso(db, p.dono, 'comentou', eu, p.id, novo, agora) : []),
    ])
    await marcar(db, await nomes(db), eu, p.id, novo, texto, corpo.marcados, agora, [p.dono, respondido]) // quem já recebe o aviso do comentário não recebe outro pela marcação
    return comentariosDe(db, eu, adm, p.id)
  }

  if (rota === 'editar-comentario' || rota === 'excluir-comentario') {
    const c = await db.prepare('SELECT id, post, dono FROM com_comentarios WHERE id = ?').bind(cortar(corpo.id, 60)).first<{ id: string; post: string; dono: string }>()
    if (!c) throw new Recusa(404, 'Este comentário não existe mais.')
    if (rota === 'editar-comentario') {
      if (c.dono !== eu) throw new Recusa(403, 'Só quem escreveu pode editar o comentário.')
      await exigirVoz(db, eu)
      const texto = cortar(corpo.texto, MAX_COMENTARIO)
      if (!texto) throw new Recusa(400, 'O comentário não pode ficar vazio.')
      await db.prepare('UPDATE com_comentarios SET texto = ?, editadoEm = ? WHERE id = ?').bind(texto, agora, c.id).run()
      await marcar(db, await nomes(db), eu, c.post, c.id, texto, corpo.marcados, agora)
    } else {
      if (c.dono !== eu && !adm) throw new Recusa(403, 'Só quem escreveu pode excluir o comentário.')
      await db.batch([
        db.prepare('DELETE FROM com_denuncias WHERE comentario = ? OR comentario IN (SELECT id FROM com_comentarios WHERE pai = ?)').bind(c.id, c.id),
        db.prepare('DELETE FROM com_curtidas_c WHERE comentario = ? OR comentario IN (SELECT id FROM com_comentarios WHERE pai = ?)').bind(c.id, c.id),
        ...['com_avisos', 'com_marcados'].map(t => db.prepare(`DELETE FROM ${t} WHERE comentario = ? OR comentario IN (SELECT id FROM com_comentarios WHERE pai = ?)`).bind(c.id, c.id)),
        db.prepare('DELETE FROM com_comentarios WHERE id = ? OR pai = ?').bind(c.id, c.id),
      ])
    }
    return comentariosDe(db, eu, adm, c.post)
  }

  if (rota === 'denunciar') {
    const p = await postAVista(cortar(corpo.post, 60)), comentario = cortar(corpo.comentario, 60)
    if (comentario && !(await db.prepare('SELECT 1 AS x FROM com_comentarios WHERE id = ? AND post = ?').bind(comentario, p.id).first())) throw new Recusa(404, 'Este comentário não existe mais.')
    // uma denúncia por pessoa para cada conteúdo
    if (!(await db.prepare('SELECT 1 AS x FROM com_denuncias WHERE post = ? AND comentario = ? AND dono = ?').bind(p.id, comentario, eu).first()))
      await db.prepare('INSERT INTO com_denuncias (id, post, comentario, dono, motivo, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), p.id, comentario, eu, cortar(corpo.motivo, 400), agora).run()
    return { ok: true }
  }

  if (rota === 'autor') {
    // pela publicação (clique no nome) ou pelo código público (clique numa marcação)
    const pid = cortar(corpo.pid, 60)
    const p = { dono: pid ? await donoDoPid(db, pid) : (await postDe(cortar(corpo.post, 60))).dono }, perfis = await nomes(db)
    if (!p.dono || !(await estaAVista(db, eu, p.dono, adm))) throw new Recusa(404, 'Este perfil não está disponível.')
    const n = await db.prepare('SELECT COUNT(*) AS n, MIN(criadoEm) AS desde FROM com_posts WHERE dono = ?').bind(p.dono).first<{ n: number; desde: number | null }>()
    const foto = await db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(p.dono).first<{ dados: string }>()
    return { nome: perfis.get(p.dono)?.pseudonimo || SEM_NOME, sobre: perfis.get(p.dono)?.bio ?? '', foto: foto?.dados ?? '', publicacoes: n?.n ?? 0, desde: n?.desde ?? 0, eu: p.dono === eu, pid: await pidDe(db, p.dono) }
  }

  // quem pode ser marcado: as pessoas com nome de autor(a) que combinam com o que foi digitado depois do @
  if (rota === 'pessoas') {
    const termo = sem(cortar(corpo.termo, 40)), perfis = await nomes(db)
    // o nome de autor(a) de quem escolheu um; para os demais, o nome da conta
    const v = aVista('dono', eu, adm)
    const contas = (await db.prepare(`SELECT dono, nome FROM contas WHERE ${v.sql}`).bind(...v.args).all<{ dono: string; nome: string }>()).results
    const todos = contas.map(c => ({ dono: c.dono, pseudonimo: perfis.get(c.dono)?.pseudonimo || c.nome.trim() }))
    const achados = todos.filter(p => p.pseudonimo && p.dono !== eu && sem(p.pseudonimo).includes(termo))
      .sort((a, b) => Number(sem(b.pseudonimo).startsWith(termo)) - Number(sem(a.pseudonimo).startsWith(termo)) || a.pseudonimo.localeCompare(b.pseudonimo)).slice(0, 6)
    const { fotos, fotoDe } = await fotosDe(db, achados.map(p => p.dono))
    const pessoas = []
    for (const p of achados) pessoas.push({ pid: await pidDe(db, p.dono), nome: p.pseudonimo, foto: fotoDe(p.dono) })
    return { pessoas, fotos }
  }

  // os avisos de quem pede: curtidas, comentários, respostas e marcações. `lidos` marca tudo como visto depois de listar.
  if (rota === 'avisos-n') return { n: await avisosNovos(db, eu, adm, agora) }
  if (rota === 'avisos') {
    const perfis = await nomes(db), v = aVista('a.de', eu, adm)
    const r = await db.prepare(`SELECT a.id, a.tipo, a.de, a.post, a.comentario, a.criadoEm, a.lidoEm, p.texto AS textoPost, COALESCE(m.texto, f.texto) AS textoComentario,
        e.tipo AS feedTipo, e.detalhe AS feedDetalhe, bs.titulo AS betaTitulo, bs.dono AS betaDono, bl.nome AS betaNome, bl.codigo AS betaCodigo,
        CASE WHEN a.tipo = 'beta-comentou' THEN (SELECT id FROM beta_comentarios WHERE leitor = a.comentario ORDER BY criadoEm DESC LIMIT 1) END AS betaFala,
        COALESCE(CASE e.tipo WHEN 'trecho' THEN (SELECT titulo FROM trechos WHERE id = e.chave)
          WHEN 'resenha' THEN (SELECT titulo FROM cat_livros WHERE id = e.detalhe) WHEN 'leu' THEN (SELECT titulo FROM cat_livros WHERE id = e.chave)
          WHEN 'obra' THEN (SELECT titulo FROM cat_livros WHERE id = e.chave) END, e.titulo) AS feedTitulo
      FROM com_avisos a LEFT JOIN feed_eventos e ON a.tipo LIKE 'feed-%' AND e.id = a.post LEFT JOIN feed_comentarios f ON a.tipo LIKE 'feed-%' AND f.id = a.comentario
      LEFT JOIN beta_salas bs ON a.tipo LIKE 'beta-%' AND bs.id = a.post LEFT JOIN beta_leitores bl ON a.tipo LIKE 'beta-%' AND bl.id = a.comentario
      LEFT JOIN com_posts p ON p.id = a.post LEFT JOIN com_comentarios m ON m.id = a.comentario WHERE a.dono = ? AND a.criadoEm <= ? AND (a.post = '' OR p.id IS NOT NULL OR a.tipo LIKE 'feed-%' OR bs.id IS NOT NULL) AND ${v.sql} AND ${feedDePe('a')} ORDER BY a.criadoEm DESC LIMIT 50`).bind(eu, agora, ...v.args)
      .all<{ id: string; tipo: string; de: string; post: string; comentario: string; criadoEm: number; lidoEm: number; textoPost: string; textoComentario: string | null; feedTipo: TipoFeed | null; feedDetalhe: string; feedTitulo: string; betaTitulo: string | null; betaDono: string | null; betaNome: string | null; betaCodigo: string | null; betaFala: string | null }>()
    const { fotos, fotoDe } = await fotosDe(db, r.results.map(a => a.de))
    await db.batch([
      ...(corpo.lidos === true ? [db.prepare('UPDATE com_avisos SET lidoEm = ? WHERE dono = ? AND lidoEm = 0 AND criadoEm <= ?').bind(agora, eu, agora)] : []),
      db.prepare('DELETE FROM com_avisos WHERE dono = ? AND criadoEm < ?').bind(eu, agora - 90 * 86_400_000), // avisos antigos saem sozinhos
    ])
    const pids = new Map((await db.prepare('SELECT dono, pid FROM com_pessoas').all<{ dono: string; pid: string }>()).results.map(x => [x.dono, x.pid]))
    return { fotos, avisos: r.results.map(a => ({ id: a.id, tipo: a.tipo, de: (a.betaDono === eu ? a.betaNome : perfis.get(a.de)?.pseudonimo) || SEM_NOME, foto: fotoDe(a.de), pid: pids.get(a.de) ?? '', post: a.post, comentario: a.comentario, ...(a.betaDono ? { destino: a.betaDono === eu ? '#/beta/' + a.post + (a.tipo === 'beta-avaliou' ? '/avaliacoes' : a.betaFala ? '/' + a.betaFala : '') : '#/leitura/' + (a.betaCodigo ?? '') } : {}), trecho: (a.betaTitulo ?? (a.tipo === 'feed-curtiu' && a.feedTipo ? fraseCorrida(a.feedTipo, a.feedDetalhe, a.feedTitulo).replace(/[“”]/g, '') : a.tipo === 'curtiu' ? a.textoPost : a.textoComentario ?? a.textoPost) ?? '').slice(0, 140), criadoEm: a.criadoEm, novo: !a.lidoEm })) }
  }

  // ----- moderação: só para quem administra o serviço -----
  if (rota === 'tirar-foto') {
    if (!adm) throw new Recusa(403, 'Esta área é só da administração.')
    await db.prepare('DELETE FROM com_fotos WHERE dono = ?').bind(await donoDoPid(db, cortar(corpo.pid, 60))).run()
    return { ok: true }
  }
  if (rota === 'moderacao' || rota === 'arquivar') {
    if (!adm) throw new Recusa(403, 'Esta área é só da administração.')
    if (rota === 'arquivar') await db.prepare('DELETE FROM com_denuncias WHERE id = ?').bind(cortar(corpo.id, 60)).run()
    const perfis = await nomes(db), semana = agora - 7 * 86_400_000
    const nome = (dono: string) => perfis.get(dono)?.pseudonimo || SEM_NOME
    const [den, publicacoes, postsSemana, ativos, interacoes, buscas] = await Promise.all([
      db.prepare(`SELECT d.id, d.post, d.comentario, d.dono, d.motivo, d.criadoEm, p.texto AS textoPost, p.dono AS donoPost, p.imagem AS imagem, m.texto AS textoComentario, m.dono AS donoComentario
        FROM com_denuncias d LEFT JOIN com_posts p ON p.id = d.post LEFT JOIN com_comentarios m ON m.id = d.comentario ORDER BY d.criadoEm DESC LIMIT 100`).all<{ id: string; post: string; comentario: string; dono: string; motivo: string; criadoEm: number; textoPost: string | null; donoPost: string | null; imagem: number | null; textoComentario: string | null; donoComentario: string | null }>(),
      db.prepare('SELECT COUNT(*) AS n FROM com_posts').first<{ n: number }>(),
      db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE criadoEm > ?').bind(semana).first<{ n: number }>(),
      db.prepare('SELECT COUNT(*) AS n FROM (SELECT dono FROM com_posts WHERE criadoEm > ? UNION SELECT dono FROM com_comentarios WHERE criadoEm > ? UNION SELECT dono FROM com_curtidas WHERE em > ? UNION SELECT dono FROM com_curtidas_c WHERE em > ?)').bind(semana, semana, semana, semana).first<{ n: number }>(),
      db.prepare('SELECT (SELECT COUNT(*) FROM com_curtidas) + (SELECT COUNT(*) FROM com_curtidas_c) + (SELECT COUNT(*) FROM com_comentarios) AS n').first<{ n: number }>(),
      db.prepare('SELECT COALESCE(SUM(n), 0) AS n FROM com_buscas WHERE dia >= ?').bind(new Date(semana).toISOString().slice(0, 10)).first<{ n: number }>(),
    ])
    const total = publicacoes?.n ?? 0
    return {
      denuncias: den.results.map(d => ({ id: d.id, post: d.post, comentario: d.comentario, motivo: d.motivo, criadoEm: d.criadoEm, por: nome(d.dono), texto: d.comentario ? d.textoComentario ?? '' : d.textoPost ?? '', autor: nome((d.comentario ? d.donoComentario : d.donoPost) ?? ''), imagem: !d.comentario && !!d.imagem })),
      numeros: { publicacoes: total, publicacoesSemana: postsSemana?.n ?? 0, ativosSemana: ativos?.n ?? 0, interacoesPorPublicacao: total ? Math.round(((interacoes?.n ?? 0) / total) * 10) / 10 : 0, buscasSemana: buscas?.n ?? 0 },
    }
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

/** Tudo o que uma conta deixou na Comunidade, para a exclusão da conta. */
export const apagarComunidade = (db: Banco, dono: string) => [
  ...['com_avisos', 'com_marcados'].map(t => db.prepare(`DELETE FROM ${t} WHERE dono = ? OR comentario IN (SELECT id FROM com_comentarios WHERE dono = ? OR pai IN (SELECT id FROM com_comentarios WHERE dono = ?))`).bind(dono, dono, dono)),
  db.prepare('DELETE FROM com_avisos WHERE de = ?').bind(dono),
  db.prepare('DELETE FROM com_pessoas WHERE dono = ?').bind(dono),
  ...['com_imagens', 'com_curtidas', 'com_curtidas_c', 'com_avisos', 'com_marcados', 'com_comentarios', 'com_denuncias'].map(t => db.prepare(`DELETE FROM ${t} WHERE post IN (SELECT id FROM com_posts WHERE dono = ?)`).bind(dono)),
  db.prepare('DELETE FROM com_posts WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_denuncias WHERE comentario IN (SELECT id FROM com_comentarios WHERE dono = ? OR pai IN (SELECT id FROM com_comentarios WHERE dono = ?))').bind(dono, dono),
  db.prepare('DELETE FROM com_curtidas_c WHERE dono = ? OR comentario IN (SELECT id FROM com_comentarios WHERE dono = ? OR pai IN (SELECT id FROM com_comentarios WHERE dono = ?))').bind(dono, dono, dono),
  db.prepare('DELETE FROM com_comentarios WHERE pai IN (SELECT id FROM com_comentarios WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM com_comentarios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_curtidas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_denuncias WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_fotos WHERE dono = ?').bind(dono),
]

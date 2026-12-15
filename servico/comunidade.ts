// Comunidade Entretramas: o mural onde quem tem conta publica opiniões, dúvidas e experiências, curte e comenta.
// Tudo fica no banco D1. A busca e a paginação são feitas aqui, no serviço: o navegador recebe só a página pedida.
// Cada pessoa aparece pelo nome de autor(a) que escolheu (o mesmo do Portal); o e-mail e o convite nunca saem daqui.
// Curtir, comentar e publicar não rendem penas.
import { Recusa, type Banco } from './portal'

export const POR_PAGINA = 20
const MAX_TEXTO = 5000, MAX_COMENTARIO = 1000, MAX_IMAGEM = 700_000 // caracteres da imagem já reduzida pelo navegador
const MAX_FOTO = 60_000 // foto de perfil: 160 px de lado
const POR_DIA = 40, COMENTARIOS_POR_DIA = 300
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()
/** sem acentos e em minúsculas: é assim que o texto é guardado para a busca e que o termo é comparado */
export const sem = (t: string) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const escaparLike = (t: string) => t.replace(/[\\%_]/g, c => '\\' + c)
const SEM_NOME = 'Autor(a) convidado(a)'

interface Post { id: string; dono: string; texto: string; imagem: number; criadoEm: number; editadoEm: number; curtidas: number; comentarios: number; curti: number }

async function nomes(db: Banco) {
  const r = await db.prepare('SELECT dono, pseudonimo, bio FROM perfis').all<{ dono: string; pseudonimo: string; bio: string }>()
  return new Map(r.results.map(p => [p.dono, p]))
}

/** As fotos de perfil de um grupo de pessoas, sem repetição: cada item da resposta aponta para a posição da foto na lista (-1 = sem foto). */
async function fotosDe(db: Banco, donos: string[]) {
  const unicos = [...new Set(donos)].slice(0, 90)
  const r = unicos.length ? await db.prepare(`SELECT dono, dados FROM com_fotos WHERE dono IN (${unicos.map(() => '?').join(',')})`).bind(...unicos).all<{ dono: string; dados: string }>() : { results: [] }
  const onde = new Map(r.results.map((f, i) => [f.dono, i]))
  return { fotos: r.results.map(f => f.dados), fotoDe: (dono: string) => onde.get(dono) ?? -1 }
}

async function ler(db: Banco, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  const perfis = await nomes(db)
  const nome = (dono: string) => perfis.get(dono)?.pseudonimo || SEM_NOME
  const termo = sem(cortar(corpo.busca, 80)), autorDe = cortar(corpo.autorDe, 60)
  let onde = '1 = 1', args: unknown[] = [], filtro: { autor: string } | undefined
  if (autorDe) {
    const p = await db.prepare('SELECT dono FROM com_posts WHERE id = ?').bind(autorDe).first<{ dono: string }>()
    onde = 'p.dono = ?'; args = [p?.dono ?? '\u0001ninguem']
    if (p) filtro = { autor: nome(p.dono) }
  } else if (termo) {
    // no conteúdo (hashtags inclusive) ou no nome de quem publicou
    const donos = [...perfis.values()].filter(p => p.pseudonimo && sem(p.pseudonimo).includes(termo)).map(p => p.dono).slice(0, 60)
    onde = `(p.busca LIKE ? ESCAPE '\\'${donos.length ? ` OR p.dono IN (${donos.map(() => '?').join(',')})` : ''})`
    args = ['%' + escaparLike(termo) + '%', ...donos]
  }
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM com_posts p WHERE ${onde}`).bind(...args).first<{ n: number }>())?.n ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const pagina = Math.min(paginas, Math.max(1, Math.floor(Number(corpo.pagina)) || 1))
  if (termo && !autorDe && pagina === 1) await db.prepare('INSERT INTO com_buscas (dia, n) VALUES (?, 1) ON CONFLICT(dia) DO UPDATE SET n = n + 1').bind(new Date().toISOString().slice(0, 10)).run().catch(() => {})
  const posts = await db.prepare(`SELECT p.id, p.dono, p.texto, p.imagem, p.criadoEm, p.editadoEm,
      (SELECT COUNT(*) FROM com_curtidas c WHERE c.post = p.id) AS curtidas,
      (SELECT COUNT(*) FROM com_comentarios m WHERE m.post = p.id) AS comentarios,
      (SELECT COUNT(*) FROM com_curtidas c WHERE c.post = p.id AND c.dono = ?) AS curti
    FROM com_posts p WHERE ${onde} ORDER BY p.criadoEm DESC, p.id LIMIT ${POR_PAGINA} OFFSET ?`).bind(eu, ...args, (pagina - 1) * POR_PAGINA).all<Post>()
  const denuncias = adm ? (await db.prepare('SELECT COUNT(*) AS n FROM com_denuncias').first<{ n: number }>())?.n ?? 0 : 0
  const { fotos, fotoDe } = await fotosDe(db, [eu, ...posts.results.map(p => p.dono)])
  return {
    eu: { nome: perfis.get(eu)?.pseudonimo ?? '', bio: perfis.get(eu)?.bio ?? '', foto: fotoDe(eu), admin: adm, denuncias },
    total, pagina, paginas, porPagina: POR_PAGINA, filtro, fotos,
    posts: posts.results.map(p => ({ id: p.id, texto: p.texto, autor: nome(p.dono), sobre: perfis.get(p.dono)?.bio ?? '', meu: p.dono === eu, foto: fotoDe(p.dono), imagem: !!p.imagem, criadoEm: p.criadoEm, editadoEm: p.editadoEm, curtidas: p.curtidas, comentarios: p.comentarios, curti: !!p.curti })),
  }
}

async function comentariosDe(db: Banco, eu: string, post: string) {
  const perfis = await nomes(db)
  const r = await db.prepare(`SELECT m.id, m.pai, m.dono, m.texto, m.criadoEm, m.editadoEm,
      (SELECT COUNT(*) FROM com_curtidas_c c WHERE c.comentario = m.id) AS curtidas,
      (SELECT COUNT(*) FROM com_curtidas_c c WHERE c.comentario = m.id AND c.dono = ?) AS curti
    FROM com_comentarios m WHERE m.post = ? ORDER BY m.criadoEm, m.id LIMIT 500`).bind(eu, post).all<{ id: string; pai: string; dono: string; texto: string; criadoEm: number; editadoEm: number; curtidas: number; curti: number }>()
  const { fotos, fotoDe } = await fotosDe(db, r.results.map(c => c.dono))
  return { fotos, comentarios: r.results.map(c => ({ id: c.id, pai: c.pai, foto: fotoDe(c.dono), autor: perfis.get(c.dono)?.pseudonimo || SEM_NOME, meu: c.dono === eu, texto: c.texto, criadoEm: c.criadoEm, editadoEm: c.editadoEm, curtidas: c.curtidas, curti: !!c.curti })) }
}

const apagarPost = (db: Banco, post: string) => db.batch([
  db.prepare('DELETE FROM com_imagens WHERE post = ?').bind(post), db.prepare('DELETE FROM com_curtidas WHERE post = ?').bind(post),
  db.prepare('DELETE FROM com_curtidas_c WHERE post = ?').bind(post),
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

/** Trata um pedido da Comunidade. `eu` é a conta de quem pede (já conferida) e `adm` diz se ela administra o serviço. */
export async function comunidade(db: Banco, rota: string, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  const agora = Date.now(), ontem = agora - 86_400_000
  const postDe = async (alvo: string) => {
    const p = await db.prepare('SELECT id, dono FROM com_posts WHERE id = ?').bind(alvo).first<{ id: string; dono: string }>()
    if (!p) throw new Recusa(404, 'Esta publicação não existe mais.')
    return p
  }

  if (rota === 'ler') return ler(db, eu, adm, corpo)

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
    const texto = cortar(corpo.texto, MAX_TEXTO), imagem = imagemValida(corpo.imagem)
    if (!texto && !imagem) throw new Recusa(400, 'A publicação está vazia: escreva algo ou escolha uma imagem.')
    const hoje = await db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE dono = ? AND criadoEm > ?').bind(eu, ontem).first<{ n: number }>()
    if ((hoje?.n ?? 0) >= POR_DIA) throw new Recusa(429, `Você já fez ${POR_DIA} publicações nas últimas 24 horas. Volte a publicar amanhã.`)
    const novo = id()
    await db.batch([
      db.prepare('INSERT INTO com_posts (id, dono, texto, busca, imagem, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(novo, eu, texto, sem(texto), imagem ? 1 : 0, agora),
      ...(imagem ? [db.prepare('INSERT INTO com_imagens (post, dados) VALUES (?, ?)').bind(novo, imagem)] : []),
    ])
    return { ok: true, id: novo }
  }

  if (rota === 'editar') {
    const p = await postDe(cortar(corpo.id, 60))
    if (p.dono !== eu) throw new Recusa(403, 'Só quem publicou pode editar a publicação.')
    const texto = cortar(corpo.texto, MAX_TEXTO), tirar = corpo.tirarImagem === true
    const tem = !tirar && !!(await db.prepare('SELECT 1 AS x FROM com_imagens WHERE post = ?').bind(p.id).first())
    if (!texto && !tem) throw new Recusa(400, 'A publicação não pode ficar vazia.')
    await db.batch([
      db.prepare('UPDATE com_posts SET texto = ?, busca = ?, imagem = ?, editadoEm = ? WHERE id = ?').bind(texto, sem(texto), tem ? 1 : 0, agora, p.id),
      ...(tirar ? [db.prepare('DELETE FROM com_imagens WHERE post = ?').bind(p.id)] : []),
    ])
    return { ok: true }
  }

  if (rota === 'excluir') {
    const p = await postDe(cortar(corpo.id, 60))
    if (p.dono !== eu && !adm) throw new Recusa(403, 'Só quem publicou pode excluir a publicação.')
    await apagarPost(db, p.id)
    return { ok: true }
  }

  if (rota === 'imagem') {
    const r = await db.prepare('SELECT dados FROM com_imagens WHERE post = ?').bind(cortar(corpo.post, 60)).first<{ dados: string }>()
    if (!r) throw new Recusa(404, 'Esta imagem não existe mais.')
    return { dados: r.dados }
  }

  if (rota === 'curtir') {
    const p = await postDe(cortar(corpo.post, 60))
    // a chave (publicação, pessoa) garante uma curtida só por pessoa, mesmo com cliques repetidos
    const ja = await db.prepare('SELECT 1 AS x FROM com_curtidas WHERE post = ? AND dono = ?').bind(p.id, eu).first()
    await db.prepare(ja ? 'DELETE FROM com_curtidas WHERE post = ? AND dono = ?' : 'INSERT OR IGNORE INTO com_curtidas (post, dono, em) VALUES (?, ?, ?)').bind(...(ja ? [p.id, eu] : [p.id, eu, agora])).run()
    const n = await db.prepare('SELECT COUNT(*) AS n FROM com_curtidas WHERE post = ?').bind(p.id).first<{ n: number }>()
    return { curtidas: n?.n ?? 0, curti: !ja }
  }

  if (rota === 'curtir-comentario') {
    const c = await db.prepare('SELECT id, post FROM com_comentarios WHERE id = ?').bind(cortar(corpo.id, 60)).first<{ id: string; post: string }>()
    if (!c) throw new Recusa(404, 'Este comentário não existe mais.')
    // como nas publicações: a chave (comentário, pessoa) garante uma curtida só por pessoa
    const ja = await db.prepare('SELECT 1 AS x FROM com_curtidas_c WHERE comentario = ? AND dono = ?').bind(c.id, eu).first()
    await (ja ? db.prepare('DELETE FROM com_curtidas_c WHERE comentario = ? AND dono = ?').bind(c.id, eu) : db.prepare('INSERT OR IGNORE INTO com_curtidas_c (comentario, post, dono, em) VALUES (?, ?, ?, ?)').bind(c.id, c.post, eu, agora)).run()
    return comentariosDe(db, eu, c.post)
  }

  if (rota === 'comentarios') return comentariosDe(db, eu, (await postDe(cortar(corpo.post, 60))).id)

  if (rota === 'comentar') {
    const p = await postDe(cortar(corpo.post, 60)), texto = cortar(corpo.texto, MAX_COMENTARIO)
    if (!texto) throw new Recusa(400, 'O comentário está vazio.')
    const hoje = await db.prepare('SELECT COUNT(*) AS n FROM com_comentarios WHERE dono = ? AND criadoEm > ?').bind(eu, ontem).first<{ n: number }>()
    if ((hoje?.n ?? 0) >= COMENTARIOS_POR_DIA) throw new Recusa(429, 'Você comentou muitas vezes nas últimas 24 horas. Volte amanhã.')
    // resposta: fica sempre presa a um comentário de primeiro nível da mesma publicação
    let pai = cortar(corpo.pai, 60)
    if (pai) {
      const c = await db.prepare('SELECT id, pai FROM com_comentarios WHERE id = ? AND post = ?').bind(pai, p.id).first<{ id: string; pai: string }>()
      if (!c) throw new Recusa(404, 'O comentário que você ia responder não existe mais.')
      pai = c.pai || c.id
    }
    await db.prepare('INSERT INTO com_comentarios (id, post, pai, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), p.id, pai, eu, texto, agora).run()
    return comentariosDe(db, eu, p.id)
  }

  if (rota === 'editar-comentario' || rota === 'excluir-comentario') {
    const c = await db.prepare('SELECT id, post, dono FROM com_comentarios WHERE id = ?').bind(cortar(corpo.id, 60)).first<{ id: string; post: string; dono: string }>()
    if (!c) throw new Recusa(404, 'Este comentário não existe mais.')
    if (rota === 'editar-comentario') {
      if (c.dono !== eu) throw new Recusa(403, 'Só quem escreveu pode editar o comentário.')
      const texto = cortar(corpo.texto, MAX_COMENTARIO)
      if (!texto) throw new Recusa(400, 'O comentário não pode ficar vazio.')
      await db.prepare('UPDATE com_comentarios SET texto = ?, editadoEm = ? WHERE id = ?').bind(texto, agora, c.id).run()
    } else {
      if (c.dono !== eu && !adm) throw new Recusa(403, 'Só quem escreveu pode excluir o comentário.')
      await db.batch([
        db.prepare('DELETE FROM com_denuncias WHERE comentario = ? OR comentario IN (SELECT id FROM com_comentarios WHERE pai = ?)').bind(c.id, c.id),
        db.prepare('DELETE FROM com_curtidas_c WHERE comentario = ? OR comentario IN (SELECT id FROM com_comentarios WHERE pai = ?)').bind(c.id, c.id),
        db.prepare('DELETE FROM com_comentarios WHERE id = ? OR pai = ?').bind(c.id, c.id),
      ])
    }
    return comentariosDe(db, eu, c.post)
  }

  if (rota === 'denunciar') {
    const p = await postDe(cortar(corpo.post, 60)), comentario = cortar(corpo.comentario, 60)
    if (comentario && !(await db.prepare('SELECT 1 AS x FROM com_comentarios WHERE id = ? AND post = ?').bind(comentario, p.id).first())) throw new Recusa(404, 'Este comentário não existe mais.')
    // uma denúncia por pessoa para cada conteúdo
    if (!(await db.prepare('SELECT 1 AS x FROM com_denuncias WHERE post = ? AND comentario = ? AND dono = ?').bind(p.id, comentario, eu).first()))
      await db.prepare('INSERT INTO com_denuncias (id, post, comentario, dono, motivo, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), p.id, comentario, eu, cortar(corpo.motivo, 400), agora).run()
    return { ok: true }
  }

  if (rota === 'autor') {
    const p = await postDe(cortar(corpo.post, 60)), perfis = await nomes(db)
    const n = await db.prepare('SELECT COUNT(*) AS n, MIN(criadoEm) AS desde FROM com_posts WHERE dono = ?').bind(p.dono).first<{ n: number; desde: number | null }>()
    const foto = await db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(p.dono).first<{ dados: string }>()
    return { nome: perfis.get(p.dono)?.pseudonimo || SEM_NOME, sobre: perfis.get(p.dono)?.bio ?? '', foto: foto?.dados ?? '', publicacoes: n?.n ?? 0, desde: n?.desde ?? 0, eu: p.dono === eu }
  }

  // ----- moderação: só para quem administra o serviço -----
  if (rota === 'tirar-foto') {
    if (!adm) throw new Recusa(403, 'Esta área é só da administração.')
    await db.prepare('DELETE FROM com_fotos WHERE dono = ?').bind((await postDe(cortar(corpo.post, 60))).dono).run()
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
  ...['com_imagens', 'com_curtidas', 'com_curtidas_c', 'com_comentarios', 'com_denuncias'].map(t => db.prepare(`DELETE FROM ${t} WHERE post IN (SELECT id FROM com_posts WHERE dono = ?)`).bind(dono)),
  db.prepare('DELETE FROM com_posts WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_denuncias WHERE comentario IN (SELECT id FROM com_comentarios WHERE dono = ? OR pai IN (SELECT id FROM com_comentarios WHERE dono = ?))').bind(dono, dono),
  db.prepare('DELETE FROM com_curtidas_c WHERE dono = ? OR comentario IN (SELECT id FROM com_comentarios WHERE dono = ? OR pai IN (SELECT id FROM com_comentarios WHERE dono = ?))').bind(dono, dono, dono),
  db.prepare('DELETE FROM com_comentarios WHERE pai IN (SELECT id FROM com_comentarios WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM com_comentarios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_curtidas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_denuncias WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_fotos WHERE dono = ?').bind(dono),
]

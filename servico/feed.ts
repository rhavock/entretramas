// Feed: as grandes ações de cada pessoa no Entretramas, como publicações de uma rede social.
// Nada entra aqui sem que a pessoa tenha ligado o Feed dela: sem essa escolha, a ação nem chega a ser gravada. Quem liga
// decide quem vê, que tipos de ação entram e se o título e a capa dos manuscritos podem aparecer. O texto do manuscrito
// nunca vem para cá. O que já é público em outro lugar (trecho, resenha, leitura, obra do catálogo) não é copiado: a
// publicação aponta para ele e é lida na hora, de modo que editar, esconder ou apagar lá vale aqui no mesmo instante.
import { aviso, fotosDe, nomes, pidDe } from './comunidade'
import { aVista, denunciar, exigirLaco, estaSuspenso } from './moderacao'
import { Recusa, type Banco } from './portal'
import { detalheValido, DO_SITE, GRUPO_DE, GRUPOS_FEED, type GrupoFeed, type TipoDoSite, type TipoFeed } from '../src/feedRegras'

const POR_PAGINA = 15, POR_DIA = 40, LEITURAS_POR_DIA = 5, MAX_IMAGEM = 200_000, TRECHO = 280
const MAX_COMENTARIO = 1000, COMENTARIOS_POR_DIA = 300, POR_PUBLICACAO = 300
const SEM_NOME = 'Autor(a) convidado(a)'
const ID = /^[a-z0-9]{6,40}$/
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
const resumo = (t: string) => { const c = t.trim(); return c.length <= TRECHO ? c : c.slice(0, TRECHO).replace(/\s+\S*$/, '') + '…' }

interface Ajustes { ligado: boolean; publico: 'todos' | 'seguidores'; titulos: boolean; grupos: GrupoFeed[] }
const TODOS_OS_GRUPOS = GRUPOS_FEED.map(g => g.id)
const gruposDe = (v: unknown): GrupoFeed[] => Array.isArray(v) ? TODOS_OS_GRUPOS.filter(g => v.includes(g)) : TODOS_OS_GRUPOS

/** Sem linha gravada, o Feed está desligado: é o que vale para quem nunca respondeu ao convite. */
async function ajustesDe(db: Banco, dono: string): Promise<Ajustes & { respondeu: boolean }> {
  const a = await db.prepare('SELECT ligado, publico, titulos, grupos FROM feed_ajustes WHERE dono = ?').bind(dono).first<{ ligado: number; publico: string; titulos: number; grupos: string }>()
  if (!a) return { ligado: false, publico: 'todos', titulos: false, grupos: TODOS_OS_GRUPOS, respondeu: false }
  return { ligado: !!a.ligado, publico: a.publico === 'seguidores' ? 'seguidores' : 'todos', titulos: !!a.titulos, grupos: gruposDe(a.grupos.split(',')), respondeu: true }
}

/**
 * Leva uma ação ao Feed de quem a fez, se a pessoa quis. A mesma ação no mesmo alvo entra uma vez só, e a que ela apagou
 * não volta: a linha fica como marca. Nunca derruba o pedido que a chamou: publicar aqui é um efeito, não o assunto dele.
 */
export async function anotarFeed(db: Banco, dono: string, tipo: TipoFeed, chave: string, d: { detalhe?: string; titulo?: string; imagem?: string } = {}) {
  try {
    if (!dono) return
    const a = await ajustesDe(db, dono), grupo = GRUPO_DE[tipo]
    if (!a.ligado || (grupo && !a.grupos.includes(grupo)) || await estaSuspenso(db, dono)) return
    const agora = Date.now()
    const n = await db.prepare("SELECT COUNT(*) AS total, SUM(tipo = 'leu') AS lidos FROM feed_eventos WHERE dono = ? AND em > ?").bind(dono, agora - 86_400_000).first<{ total: number; lidos: number | null }>()
    // pôr a estante em dia de uma vez não pode ocupar o Feed inteiro dos outros
    if ((n?.total ?? 0) >= POR_DIA || (tipo === 'leu' && (n?.lidos ?? 0) >= LEITURAS_POR_DIA)) return
    await db.prepare('INSERT OR IGNORE INTO feed_eventos (id, dono, tipo, chave, detalhe, titulo, imagem, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), dono, tipo, chave, d.detalhe ?? '', a.titulos ? d.titulo ?? '' : '', a.titulos ? d.imagem ?? '' : '', agora).run()
  } catch { /* o Feed fora do ar não atrapalha a ação */ }
}
/** Conquistas chegam às vezes em lote (a mesma validação rende várias penas): das penas, conta a maior; das outras, todas. */
export async function anotarConquistas(db: Banco, dono: string, novas: string[]) {
  const pena = novas.filter(id => id.includes(':')).at(-1)
  for (const id of [...(pena ? [pena] : []), ...novas.filter(id => !id.includes(':'))]) await anotarFeed(db, dono, 'conquista', id, { detalhe: id })
}

const JUNTAS = `FROM feed_eventos e JOIN feed_ajustes a ON a.dono = e.dono
  LEFT JOIN trechos t ON e.tipo = 'trecho' AND t.id = e.chave
  LEFT JOIN cat_resenhas r ON e.tipo = 'resenha' AND r.id = e.chave
  LEFT JOIN cat_livros l ON l.id = CASE e.tipo WHEN 'leu' THEN e.chave WHEN 'obra' THEN e.chave WHEN 'resenha' THEN e.detalhe ELSE '' END AND l.estado = 'publicado'
  LEFT JOIN cat_estante s ON e.tipo = 'leu' AND s.dono = e.dono AND s.livro = e.chave AND s.estado = 'li'`

/** O que `eu` pode ver. Uma regra só, para a lista, a imagem, a curtida e a denúncia não se desmentirem. */
function visiveis(eu: string, adm: boolean, meus = false) {
  const v = aVista('e.dono', eu, adm)
  const publico = meus ? { sql: 'e.dono = ?', args: [eu] } : { sql: "a.ligado = 1 AND (e.dono = ? OR a.publico = 'todos' OR e.dono IN (SELECT segue FROM com_seguidores WHERE quem = ?))", args: [eu, eu] }
  return {
    sql: `e.apagado = 0 AND ${publico.sql} AND ${v.sql}
      AND e.id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'feed')
      AND CASE e.tipo
        WHEN 'trecho' THEN t.id IS NOT NULL AND t.id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'trecho')
          AND (t.visibilidade = 'todos' OR t.dono = ? OR t.dono IN (SELECT segue FROM com_seguidores WHERE quem = ?))
        WHEN 'resenha' THEN r.id IS NOT NULL AND l.id IS NOT NULL
        WHEN 'obra' THEN l.id IS NOT NULL
        WHEN 'leu' THEN l.id IS NOT NULL AND s.livro IS NOT NULL AND NOT EXISTS (SELECT 1 FROM feed_eventos x JOIN cat_resenhas y ON y.id = x.chave WHERE x.dono = e.dono AND x.tipo = 'resenha' AND x.detalhe = e.chave AND x.apagado = 0)
        WHEN 'conquista' THEN e.chave NOT IN (SELECT id FROM perfil_ocultas WHERE dono = e.dono)
        ELSE 1 END`,
    args: [...publico.args, ...v.args, eu, eu],
  }
}

/** Os comentários à vista de `eu`: sem os ocultados e os de quem está suspenso ou bloqueado; as respostas a eles vão junto. */
function falas(eu: string, adm: boolean) {
  const v = aVista('m.dono', eu, adm), mae = aVista('q.dono', eu, adm), oculto = "IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'feed-comentario')"
  return {
    sql: `(${v.sql} AND m.id NOT ${oculto} AND NOT EXISTS (SELECT 1 FROM feed_comentarios q WHERE q.id = m.pai AND (q.id ${oculto} OR NOT ${mae.sql})))`,
    args: [...v.args, ...mae.args],
  }
}
/** Curtidas, comentários e avisos de um conjunto de publicações: saem com elas. `quais` é a condição sobre feed_eventos. */
const apagarConversa = (db: Banco, quais: string, args: string[]) => [
  db.prepare(`DELETE FROM feed_curtidas WHERE evento IN (SELECT id FROM feed_eventos WHERE ${quais})`).bind(...args),
  db.prepare(`DELETE FROM feed_comentarios WHERE evento IN (SELECT id FROM feed_eventos WHERE ${quais})`).bind(...args),
  db.prepare(`DELETE FROM com_avisos WHERE tipo LIKE 'feed-%' AND post IN (SELECT id FROM feed_eventos WHERE ${quais})`).bind(...args),
]

interface Linha {
  id: string; dono: string; tipo: TipoFeed; detalhe: string; titulo: string; imagem: number; em: number; curtidas: number; curti: number; comentarios: number; pid: string | null
  tTitulo: string | null; tTexto: string | null; tSpoiler: number | null; tImagem: number | null; rTexto: string | null; rSpoiler: number | null
  lId: string | null; lTitulo: string | null; lAutores: string | null; lCapa: string | null; nota: number | null; lidoEm: number | null
}

async function ler(db: Banco, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  // uma publicação só: é para onde um aviso leva, e a própria pessoa a abre mesmo com o Feed dela desligado
  const post = cortar(corpo.post, 60), minha = !!post && !!(await db.prepare('SELECT 1 AS x FROM feed_eventos WHERE id = ? AND dono = ?').bind(post, eu).first())
  const quem = corpo.quem === 'sigo' || corpo.quem === 'eu' ? corpo.quem : 'todos'
  const v = visiveis(eu, adm, quem === 'eu' || minha), f = falas(eu, adm)
  let onde = v.sql
  const args: unknown[] = [...v.args]
  if (post) { onde += ' AND e.id = ?'; args.push(post) }
  else if (quem === 'sigo') { onde += ' AND e.dono IN (SELECT segue FROM com_seguidores WHERE quem = ?)'; args.push(eu) }
  // a página seguinte parte da última publicação lida, e não de um número: o que chega nesse meio-tempo não repete nada
  const em = Math.floor(Number(corpo.antes)) || 0
  if (em > 0) { onde += ' AND (e.em < ? OR (e.em = ? AND e.id < ?))'; args.push(em, em, cortar(corpo.id, 60)) }
  const [perfis, linhas, ajustes] = await Promise.all([
    nomes(db),
    db.prepare(`SELECT e.id, e.dono, e.tipo, e.detalhe, e.titulo, e.imagem != '' AS imagem, e.em,
        (SELECT COUNT(*) FROM feed_curtidas c WHERE c.evento = e.id) AS curtidas,
        (SELECT COUNT(*) FROM feed_curtidas c WHERE c.evento = e.id AND c.dono = ?) AS curti,
        (SELECT COUNT(*) FROM feed_comentarios m WHERE m.evento = e.id AND ${f.sql}) AS comentarios,
        (SELECT pid FROM com_pessoas p WHERE p.dono = e.dono) AS pid,
        t.titulo AS tTitulo, substr(t.texto, 1, 400) AS tTexto, t.spoiler AS tSpoiler, t.imagem != '' AS tImagem,
        substr(r.texto, 1, 400) AS rTexto, r.spoiler AS rSpoiler,
        l.id AS lId, l.titulo AS lTitulo, l.autores AS lAutores, l.capa AS lCapa,
        (SELECT nota FROM cat_notas n WHERE n.obra = l.obra AND n.dono = e.dono) AS nota,
        (SELECT em FROM cat_lidos d WHERE e.tipo = 'leu' AND d.dono = e.dono AND d.livro = e.chave) AS lidoEm
      ${JUNTAS} WHERE ${onde} ORDER BY e.em DESC, e.id DESC LIMIT ${POR_PAGINA + 1}`).bind(eu, ...f.args, ...args).all<Linha>(),
    ajustesDe(db, eu),
  ])
  const pagina = linhas.results.slice(0, POR_PAGINA)
  const { fotos, fotoDe } = await fotosDe(db, pagina.map(l => l.dono))
  return {
    ajustes, fotos, mais: linhas.results.length > POR_PAGINA,
    itens: pagina.map(l => {
      const spoiler = !!(l.tSpoiler || l.rSpoiler)
      return {
        id: l.id, tipo: l.tipo, em: l.em, meu: l.dono === eu, autor: perfis.get(l.dono)?.pseudonimo || SEM_NOME, pid: l.pid ?? '', foto: fotoDe(l.dono),
        // o ano da leitura só é dito quando não é este: "leu em 2019"
        detalhe: l.tipo === 'leu' ? (l.lidoEm && new Date(l.lidoEm).getUTCFullYear() !== new Date(l.em).getUTCFullYear() ? String(new Date(l.lidoEm).getUTCFullYear()) : '') : l.tipo === 'resenha' ? '' : l.detalhe,
        titulo: l.tTitulo ?? l.lTitulo ?? l.titulo, spoiler,
        texto: spoiler ? '' : resumo(l.tTexto ?? l.rTexto ?? ''), imagem: !!l.imagem || (!!l.tImagem && !spoiler),
        livro: l.lId ? { id: l.lId, autores: l.lAutores ?? '', capa: l.lCapa ?? '' } : null,
        nota: l.tipo === 'leu' || l.tipo === 'resenha' ? l.nota ?? 0 : 0, curtidas: l.curtidas, curti: !!l.curti, comentarios: l.comentarios,
      }
    }),
  }
}

/** Trata um pedido do Feed. `eu` é a conta de quem pede (já conferida) e `adm` diz se ela administra o serviço. */
export async function feed(db: Banco, rota: string, eu: string, adm: boolean, corpo: Record<string, unknown>) {
  const agora = Date.now()
  /** A publicação, desde que `eu` possa vê-la: o que não aparece na lista também não abre pelo identificador. */
  const aberta = async () => {
    const alvo = cortar(corpo.id, 60)
    for (const meus of [false, true]) {
      const v = visiveis(eu, adm, meus)
      const e = await db.prepare(`SELECT e.id, e.dono, CASE WHEN e.imagem != '' THEN e.imagem WHEN COALESCE(t.spoiler, 0) = 0 THEN COALESCE(t.imagem, '') ELSE '' END AS imagem ${JUNTAS} WHERE e.id = ? AND ${v.sql}`).bind(alvo, ...v.args).first<{ id: string; dono: string; imagem: string }>()
      if (e) return e
    }
    throw new Recusa(404, 'Esta publicação não está mais no Feed.')
  }

  const comentarios = async (evento: string, donoDoEvento: string) => {
    const f = falas(eu, adm)
    const [perfis, r] = await Promise.all([nomes(db), db.prepare(`SELECT m.id, m.pai, m.dono, m.texto, m.criadoEm, (SELECT pid FROM com_pessoas p WHERE p.dono = m.dono) AS pid
      FROM feed_comentarios m WHERE m.evento = ? AND ${f.sql} ORDER BY m.criadoEm, m.id LIMIT 500`).bind(evento, ...f.args).all<{ id: string; pai: string; dono: string; texto: string; criadoEm: number; pid: string | null }>()])
    const { fotos, fotoDe } = await fotosDe(db, r.results.map(c => c.dono))
    return {
      fotos, comentarios: r.results.map(c => ({
        id: c.id, pai: c.pai, autor: perfis.get(c.dono)?.pseudonimo || SEM_NOME, pid: c.pid ?? '', foto: fotoDe(c.dono), texto: c.texto, criadoEm: c.criadoEm,
        meu: c.dono === eu, podeTirar: c.dono === eu || donoDoEvento === eu || adm,
      })),
    }
  }

  if (rota === 'ler') return ler(db, eu, adm, corpo)
  if (rota === 'ajustes') return { ajustes: await ajustesDe(db, eu) }

  // ligar, desligar e escolher: é daqui que sai o consentimento, e só a própria conta mexe nele
  if (rota === 'ajustar') {
    const ligado = corpo.ligado === true, titulos = corpo.titulos === true, publico = corpo.publico === 'seguidores' ? 'seguidores' : 'todos'
    const grupos = gruposDe(corpo.grupos)
    await db.batch([
      db.prepare('INSERT INTO feed_ajustes (dono, ligado, publico, titulos, grupos, em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET ligado = excluded.ligado, publico = excluded.publico, titulos = excluded.titulos, grupos = excluded.grupos, em = excluded.em')
        .bind(eu, ligado ? 1 : 0, publico, titulos ? 1 : 0, grupos.join(','), agora),
      // quem deixa de mostrar título e capa deixa também para trás: eles saem do que já foi publicado
      ...(titulos ? [] : [db.prepare("UPDATE feed_eventos SET titulo = '', imagem = '' WHERE dono = ?").bind(eu)]),
    ])
    if (ligado) {
      await pidDe(db, eu) // o nome na publicação leva ao perfil, e é por este código que ele abre
      const c = await db.prepare('SELECT criadoEm FROM contas WHERE dono = ?').bind(eu).first<{ criadoEm: number }>()
      await anotarFeed(db, eu, 'chegada', '', { detalhe: String(c?.criadoEm ?? agora) })
    }
    return { ajustes: await ajustesDe(db, eu) }
  }

  // o que acontece no navegador (o serviço não lê os livros): o site conta, e aqui só passa o que é conhecido
  if (rota === 'registrar') {
    const tipo = String(corpo.tipo ?? '') as TipoDoSite, livro = String(corpo.livro ?? '')
    let detalhe = cortar(corpo.detalhe, 20)
    if (!(DO_SITE as readonly string[]).includes(tipo) || !ID.test(livro) || !detalheValido(tipo, detalhe)) throw new Recusa(400, 'Esta ação não entra no Feed.')
    const imagem = String(corpo.imagem ?? '')
    if (imagem && (imagem.length > MAX_IMAGEM || !/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(imagem))) throw new Recusa(400, 'A capa não pôde ir para o Feed.')
    if (tipo === 'finalizou' && !(await db.prepare('SELECT 1 AS x FROM penas_livros WHERE dono = ? AND livro = ?').bind(eu, livro).first())) throw new Recusa(409, 'Este manuscrito ainda não foi marcado como finalizado.')
    if (tipo === 'manuscrito' && !(await db.prepare('SELECT 1 AS x FROM sinc_livros WHERE dono = ? AND id <> ? LIMIT 1').bind(eu, livro).first())) detalhe = 'primeiro'
    await anotarFeed(db, eu, tipo, tipo === 'diagramou' || tipo === 'exportou' ? `${livro}:${detalhe}` : livro, { detalhe, titulo: cortar(corpo.titulo, 160), imagem })
    return { ok: true }
  }

  if (rota === 'imagem') return { dados: (await aberta()).imagem }

  if (rota === 'curtir') {
    const e = await aberta()
    await exigirLaco(db, eu, e.dono)
    const ja = await db.prepare('SELECT 1 AS x FROM feed_curtidas WHERE evento = ? AND dono = ?').bind(e.id, eu).first()
    await db.prepare(ja ? 'DELETE FROM feed_curtidas WHERE evento = ? AND dono = ?' : 'INSERT OR IGNORE INTO feed_curtidas (evento, dono, em) VALUES (?, ?, ?)').bind(...(ja ? [e.id, eu] : [e.id, eu, agora])).run()
    const avisos = ja ? [] : aviso(db, e.dono, 'feed-curtiu', eu, e.id, '', agora)
    if (avisos.length) await db.batch(avisos).catch(() => {})
    const n = await db.prepare('SELECT COUNT(*) AS n FROM feed_curtidas WHERE evento = ?').bind(e.id).first<{ n: number }>()
    return { curti: !ja, curtidas: n?.n ?? 0 }
  }

  if (rota === 'comentarios') { const e = await aberta(); return comentarios(e.id, e.dono) }
  if (rota === 'comentar') {
    const e = await aberta(), t = String(corpo.texto ?? '').replace(/\u0000/g, '').trim().slice(0, MAX_COMENTARIO), alvo = cortar(corpo.pai, 60)
    if (!t) throw new Recusa(400, 'O comentário está vazio.')
    await exigirLaco(db, eu, e.dono)
    // só se responde ao que se pode ler; a resposta de uma resposta fica no mesmo fio
    const f = falas(eu, adm)
    const pai = alvo ? await db.prepare(`SELECT m.id, m.pai, m.dono FROM feed_comentarios m WHERE m.id = ? AND m.evento = ? AND ${f.sql}`).bind(alvo, e.id, ...f.args).first<{ id: string; pai: string; dono: string }>() : null
    if (alvo && !pai) throw new Recusa(404, 'O comentário que você ia responder não está mais aqui.')
    const [hoje, aqui] = await Promise.all([
      db.prepare('SELECT COUNT(*) AS n FROM feed_comentarios WHERE dono = ? AND criadoEm > ?').bind(eu, agora - 86_400_000).first<{ n: number }>(),
      db.prepare('SELECT COUNT(*) AS n FROM feed_comentarios WHERE evento = ?').bind(e.id).first<{ n: number }>(),
    ])
    if ((hoje?.n ?? 0) >= COMENTARIOS_POR_DIA) throw new Recusa(429, 'Você chegou ao limite de comentários de hoje. Volte amanhã.')
    if ((aqui?.n ?? 0) >= POR_PUBLICACAO) throw new Recusa(409, 'Esta publicação já chegou ao limite de comentários.')
    await pidDe(db, eu)
    const novo = crypto.randomUUID()
    await db.prepare('INSERT INTO feed_comentarios (id, evento, pai, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(novo, e.id, pai ? pai.pai || pai.id : '', eu, t, agora).run()
    // quem foi respondido recebe o aviso da resposta; o dono da publicação, o do comentário, e nunca os dois pela mesma fala
    const avisos = [...(pai ? aviso(db, pai.dono, 'feed-respondeu', eu, e.id, novo, agora) : []), ...(pai?.dono === e.dono ? [] : aviso(db, e.dono, 'feed-comentou', eu, e.id, novo, agora))]
    if (avisos.length) await db.batch(avisos).catch(() => {})
    return comentarios(e.id, e.dono)
  }
  if (rota === 'apagar-comentario') {
    const e = await aberta(), alvo = cortar(corpo.comentario, 60)
    const c = await db.prepare('SELECT dono FROM feed_comentarios WHERE id = ? AND evento = ?').bind(alvo, e.id).first<{ dono: string }>()
    if (c && c.dono !== eu && e.dono !== eu && !adm) throw new Recusa(403, 'Só quem comentou, ou o dono da publicação, pode apagar o comentário.')
    if (c) await db.batch([
      db.prepare("DELETE FROM com_avisos WHERE tipo LIKE 'feed-%' AND comentario IN (SELECT id FROM feed_comentarios WHERE id = ? OR pai = ?)").bind(alvo, alvo),
      db.prepare('DELETE FROM feed_comentarios WHERE id = ? OR pai = ?').bind(alvo, alvo),
    ])
    return comentarios(e.id, e.dono)
  }

  // apagar deixa só a marca, vazia: repetir a mesma ação depois não traz de volta o que a pessoa tirou
  if (rota === 'apagar') {
    const tudo = corpo.tudo === true, alvo = cortar(corpo.id, 60)
    const quais = tudo ? 'dono = ?' : 'dono = ? AND id = ?', args = tudo ? [eu] : [eu, alvo]
    await db.batch([
      ...apagarConversa(db, quais, args),
      db.prepare(`UPDATE feed_eventos SET apagado = 1, titulo = '', imagem = '' WHERE ${quais}`).bind(...args),
    ])
    return { ok: true }
  }

  if (rota === 'denunciar') {
    const e = await aberta(), alvo = cortar(corpo.comentario, 60)
    if (alvo) {
      const c = (await comentarios(e.id, e.dono)).comentarios.find(x => x.id === alvo)
      if (!c) throw new Recusa(404, 'Este comentário não está mais aqui.')
      if (c.meu) throw new Recusa(400, 'Este comentário é seu: você mesmo pode apagá-lo.')
      return denunciar(db, eu, { tipo: 'feed-comentario', alvo, motivo: corpo.motivo })
    }
    if (e.dono === eu) throw new Recusa(400, 'Esta publicação é sua: você mesmo pode apagá-la.')
    return denunciar(db, eu, { tipo: 'feed', alvo: e.id, motivo: corpo.motivo })
  }
  throw new Recusa(404, 'Pedido desconhecido.')
}

/** Tudo o que a conta tem no Feed sai junto com ela. */
export const apagarFeed = (db: Banco, dono: string) => [
  ...apagarConversa(db, 'dono = ?', [dono]),
  db.prepare('DELETE FROM feed_curtidas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM feed_comentarios WHERE pai IN (SELECT id FROM feed_comentarios WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM feed_comentarios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM feed_eventos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM feed_ajustes WHERE dono = ?').bind(dono),
]

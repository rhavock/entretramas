// Perfil literário: a página individual de cada pessoa, que junta num lugar só o que ela já tornou público nos
// outros módulos — estante e resenhas do Catálogo, trechos do Portal, publicações da Comunidade, penas das
// Conquistas. Nada aqui lê manuscrito, capítulo, ficha, mapa ou rascunho: a biblioteca privada não passa por esta
// porta (RN12, item 8.2 da US). O que o visitante recebe é só o que já está à vista nos próprios módulos.
import { Recusa, type Banco } from './portal'
import { escaparLike, palavrasDe, sem, semAcentoSql } from './busca'
import { denunciar, estaSuspenso, ocultos, suspensos } from './moderacao'
import { haMuro, muros, queSigo } from './social'
import { pontosDe } from './leitor'
import { paginasDe, penasAte } from '../src/penasRegras'

/** Eu sigo esta pessoa? */
const sigo = async (db: Banco, eu: string, alvo: string) => !!(await db.prepare('SELECT 1 AS x FROM com_seguidores WHERE quem = ? AND segue = ?').bind(eu, alvo).first())

type SugestaoLivro = { id: string; titulo: string; autores: string; capa: string }
type SugestaoPessoa = { pid: string; usuario: string; nome: string; foto: string }

const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()

/** Apelidos que a plataforma guarda para si: nenhum perfil pode tomá-los. */
const RESERVADOS = ['admin', 'administrador', 'entretramas', 'estrela', 'strella', 'portal', 'catalogo', 'comunidade', 'feed', 'conquistas', 'biblioteca', 'perfil', 'conta', 'contas', 'ajuda', 'suporte', 'privacidade', 'termos', 'sobre', 'novo', 'eu', 'api', 'www']

/** O @usuario aceito: letras sem acento, números, ponto e traço-baixo, de 3 a 24, começando por letra. */
function limparUsuario(v: unknown) {
  const u = sem(cortar(v, 40)).replace(/[^a-z0-9._]/g, '')
  if (!u) return ''
  if (u.length < 3) throw new Recusa(400, 'O @usuario precisa de pelo menos 3 caracteres.')
  if (u.length > 24) throw new Recusa(400, 'O @usuario passa de 24 caracteres.')
  if (!/^[a-z]/.test(u)) throw new Recusa(400, 'O @usuario começa por uma letra.')
  if (/[._]{2,}/.test(u) || /[._]$/.test(u)) throw new Recusa(400, 'O @usuario não termina em ponto nem repete ponto ou traço-baixo.')
  if (RESERVADOS.includes(u)) throw new Recusa(409, 'Este @usuario é reservado pela plataforma. Escolha outro.')
  return u
}

/** O código permanente da pessoa (o mesmo da Comunidade): é ele que identifica o perfil, aconteça o que acontecer com o apelido. */
async function pidDe(db: Banco, dono: string) {
  const ler = () => db.prepare('SELECT pid FROM com_pessoas WHERE dono = ?').bind(dono).first<{ pid: string }>()
  const r = await ler()
  if (r) return r.pid
  await db.prepare('INSERT OR IGNORE INTO com_pessoas (dono, pid) VALUES (?, ?)').bind(dono, id()).run()
  return (await ler())!.pid
}

/** De quem é este endereço: vale o @usuario de agora, um que já valeu (os links antigos continuam de pé) ou o código permanente. */
async function donoDe(db: Banco, quem: string): Promise<string> {
  const alvo = cortar(quem, 60).replace(/^@/, '')
  if (!alvo) return ''
  const porNome = await db.prepare('SELECT dono FROM perfil_nomes WHERE usuario = ?').bind(sem(alvo)).first<{ dono: string }>()
  if (porNome) return porNome.dono
  const porPid = await db.prepare('SELECT dono FROM com_pessoas WHERE pid = ?').bind(alvo).first<{ dono: string }>()
  return porPid?.dono ?? ''
}

const usuarioDe = async (db: Banco, dono: string) =>
  (await db.prepare('SELECT usuario FROM perfil_nomes WHERE dono = ? AND atual = 1').bind(dono).first<{ usuario: string }>())?.usuario ?? ''

/** O nome que aparece: o de autor(a) escolhido no perfil e, sem ele, o nome da conta. O e-mail nunca sai daqui. */
async function nomeDe(db: Banco, dono: string) {
  const p = await db.prepare('SELECT pseudonimo, bio FROM perfis WHERE dono = ?').bind(dono).first<{ pseudonimo: string; bio: string }>()
  if (p?.pseudonimo) return { nome: p.pseudonimo, bio: p.bio ?? '' }
  const c = await db.prepare('SELECT nome FROM contas WHERE dono = ?').bind(dono).first<{ nome: string }>()
  return { nome: (c?.nome ?? '').trim() || 'Pessoa do Entretramas', bio: p?.bio ?? '' }
}

/** A linha de uma pessoa nas listas e na busca: só o que já é público no perfil dela, nunca e-mail nem cadastro (8.2). */
async function cartaoDe(db: Banco, dono: string) {
  const [{ nome, bio }, usuario, pid, foto, dados] = await Promise.all([
    nomeDe(db, dono),
    db.prepare('SELECT usuario FROM perfil_nomes WHERE dono = ? AND atual = 1').bind(dono).first<{ usuario: string }>(),
    pidDe(db, dono),
    db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(dono).first<{ dados: string }>(),
    db.prepare('SELECT tipo FROM perfil_dados WHERE dono = ?').bind(dono).first<{ tipo: string }>(),
  ])
  return { pid, usuario: usuario?.usuario ?? '', nome, bio: cortar(bio, 120), foto: foto?.dados ?? '', papel: dados?.tipo ?? 'ambos' }
}

/**
 * Quem tem um nome assim: pelo @usuario, pelo nome que aparece ou por assinar uma obra do Catálogo, com ou sem
 * acento e com as palavras em qualquer ordem. É uma consulta só, porque as sugestões passam por aqui a cada pausa
 * na digitação.
 *
 * Só conta o nome que está à vista. Quem escreve com pseudônimo não pode ser achado pelo nome da conta: a lista
 * mostraria o pseudônimo a quem digitou o nome verdadeiro, e estaria contando de quem ele é.
 */
async function acharGente(db: Banco, digitado: string, teto: number) {
  const termo = digitado.trim().replace(/^@/, '')
  const palavras = palavrasDe(termo)
  if (!palavras.length) return []
  const todas = (alvo: string) => palavras.map(() => `${alvo} LIKE ? ESCAPE '\\'`).join(' AND ')
  const args = palavras.map(p => '%' + escaparLike(p) + '%')
  const comeca = escaparLike(termo) + '%'
  return (await db.prepare(`WITH gente AS (
      SELECT d.dono AS dono, COALESCE(NULLIF(p.pseudonimo, ''), c.nome, '') AS nome, COALESCE(n.usuario, '') AS usuario,
        ${semAcentoSql("COALESCE(NULLIF(p.pseudonimo, ''), c.nome, '')")} AS limpo
      FROM (SELECT dono FROM contas UNION SELECT dono FROM perfis UNION SELECT dono FROM perfil_nomes) d
      LEFT JOIN contas c ON c.dono = d.dono LEFT JOIN perfis p ON p.dono = d.dono
      LEFT JOIN perfil_nomes n ON n.dono = d.dono AND n.atual = 1),
    assinam AS (
      SELECT a.dono AS dono, ${semAcentoSql('l.autores')} AS limpo
      FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro WHERE a.estado = 'aceita')
    SELECT g.dono AS dono, g.nome AS nome, g.usuario AS usuario, COALESCE(f.dados, '') AS foto, COALESCE(x.pid, '') AS pid
    FROM gente g LEFT JOIN com_fotos f ON f.dono = g.dono LEFT JOIN com_pessoas x ON x.dono = g.dono
    WHERE (${todas("(g.limpo || ' ' || g.usuario)")}) OR g.dono IN (SELECT dono FROM assinam WHERE ${todas('limpo')})
    ORDER BY (CASE WHEN g.usuario LIKE ? ESCAPE '\\' OR g.limpo LIKE ? ESCAPE '\\' THEN 0 ELSE 1 END), g.limpo LIMIT ?`)
    .bind(...args, ...args, comeca, comeca, teto).all<{ dono: string; nome: string; usuario: string; foto: string; pid: string }>()).results
}

/**
 * O que o dono escondeu da vitrine (6.6). Guardamos o que ele tirou, não o que deixou: assim toda conquista nova já
 * nasce à vista, sem precisar que ele volte aqui para liberar cada uma. O identificador reservado `resumo` esconde o
 * bloco de páginas e PenScore, que é o único que conta volume de manuscrito.
 */
const escondidas = async (db: Banco, dono: string) =>
  new Set((await db.prepare('SELECT id FROM perfil_ocultas WHERE dono = ?').bind(dono).all<{ id: string }>()).results.map(o => o.id))

/** A obra em destaque (6.1), resolvida no que ela é hoje: um livro do Catálogo ou uma obra em desenvolvimento. */
async function destaqueDe(db: Banco, dono: string, meu: boolean) {
  const d = await db.prepare('SELECT tipo, alvo FROM perfil_destaque WHERE dono = ?').bind(dono).first<{ tipo: string; alvo: string }>()
  if (!d) return null
  if (d.tipo === 'livro') {
    // só segue valendo enquanto a autoria continuar aceita: um destaque não é atalho para se dizer autor de nada
    const l = await db.prepare(`SELECT l.id AS id, l.obra AS obra, l.titulo AS titulo, l.genero AS genero, l.capa AS capa, l.ano AS ano, l.sinopse AS sinopse
      FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro
      WHERE a.dono = ? AND a.livro = ? AND a.estado = 'aceita' AND l.estado = 'publicado'`).bind(dono, d.alvo)
      .first<{ id: string; obra: string; titulo: string; genero: string; capa: string; ano: number; sinopse: string | null }>()
    return l ? { tipo: 'livro', id: l.id, obra: l.obra, titulo: l.titulo, genero: l.genero, capa: l.capa, ano: l.ano, sinopse: (l.sinopse ?? '').slice(0, 400), provisorio: false, situacao: '' } : null
  }
  const j = await db.prepare(`SELECT id, titulo, genero, capa, sinopse, situacao, provisorio, visivel FROM perfil_projetos WHERE dono = ? AND id = ?`).bind(dono, d.alvo)
    .first<{ id: string; titulo: string; genero: string; capa: string; sinopse: string; situacao: string; provisorio: number; visivel: number }>()
  if (!j || (!meu && !j.visivel)) return null
  return { tipo: 'projeto', id: j.id, obra: '', titulo: j.titulo, genero: j.genero, capa: j.capa, ano: 0, sinopse: j.sinopse.slice(0, 400), provisorio: !!j.provisorio, situacao: j.situacao }
}

/** Os números do perfil, todos vindos do que já é público nos outros módulos (RN09, RN10: um registro só, nunca uma cópia). */
async function numerosDe(db: Banco, dono: string, meu: boolean, leitor = false) {
  const [estante, favoritos, resenhas, trechos, obras, penas, posts] = await Promise.all([
    db.prepare('SELECT estado, COUNT(*) AS n FROM cat_estante WHERE dono = ? GROUP BY estado').bind(dono).all<{ estado: string; n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_favoritos WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_resenhas WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare(`SELECT COUNT(*) AS n FROM trechos WHERE dono = ?${meu ? '' : leitor ? " AND visibilidade IN ('todos', 'seguidores')" : " AND visibilidade = 'todos'"} AND id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'trecho')`).bind(dono).first<{ n: number }>(),
    db.prepare(`SELECT (SELECT COUNT(*) FROM cat_autorias WHERE dono = ? AND estado = 'aceita') + (SELECT COUNT(*) FROM perfil_projetos WHERE dono = ?${meu ? '' : ' AND visivel = 1'}) AS n`).bind(dono, dono).first<{ n: number }>(),
    db.prepare('SELECT id FROM penas_conquistas WHERE dono = ?').bind(dono).all<{ id: string }>(),
    db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE dono = ?').bind(dono).first<{ n: number }>(),
  ])
  // as penas não ficam guardadas: saem da conta das páginas, como na aba de Conquistas, para os dois números baterem
  const r = await db.prepare('SELECT palavras FROM penas_resumo WHERE dono = ?').bind(dono).first<{ palavras: number }>()
  const escondeu = meu ? new Set<string>() : await escondidas(db, dono)
  const todas = new Set([...penasAte(paginasDe(r?.palavras ?? 0)), ...penas.results.map(c => c.id)])
  const por = (e: string) => estante.results.find(x => x.estado === e)?.n ?? 0
  return { li: por('li'), lendo: por('lendo'), quero: por('quero'), favoritos: favoritos?.n ?? 0, resenhas: resenhas?.n ?? 0, trechos: trechos?.n ?? 0, obras: obras?.n ?? 0, conquistas: [...todas].filter(id => !escondeu.has(id)).length, publicacoes: posts?.n ?? 0 }
}

/** O resumo da visão geral: as últimas resenhas, os últimos trechos e as obras com autoria já validada (RN06, RN07). */
async function resumoDe(db: Banco, dono: string, meu: boolean, leitor = false) {
  const [resenhas, trechos, obras] = await Promise.all([
    db.prepare(`SELECT r.id AS id, r.obra AS obra, r.texto AS texto, r.spoiler AS spoiler, r.criadoEm AS criadoEm, o.titulo AS titulo, o.autores AS autores,
        (SELECT l.id FROM cat_livros l WHERE l.obra = r.obra AND l.estado = 'publicado' ORDER BY l.ano DESC LIMIT 1) AS livro
      FROM cat_resenhas r JOIN cat_obras o ON o.id = r.obra WHERE r.dono = ? ORDER BY r.criadoEm DESC LIMIT 3`)
      .bind(dono).all<{ id: string; obra: string; texto: string; spoiler: number; criadoEm: number; titulo: string; autores: string; livro: string | null }>(),
    db.prepare(`SELECT id, titulo, texto, livro, criadoEm FROM trechos WHERE dono = ?${meu ? '' : leitor ? " AND visibilidade IN ('todos', 'seguidores')" : " AND visibilidade = 'todos'"} AND id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'trecho') ORDER BY fixado DESC, criadoEm DESC LIMIT 3`).bind(dono).all<{ id: string; titulo: string; texto: string; livro: string; criadoEm: number }>(),
    db.prepare("SELECT l.id AS id, l.titulo AS titulo, l.genero AS genero, l.capa AS capa, l.obra AS obra, l.ano AS ano FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro WHERE a.dono = ? AND a.estado = 'aceita' AND l.estado = 'publicado' ORDER BY l.ano DESC, l.titulo LIMIT 6")
      .bind(dono).all<{ id: string; titulo: string; genero: string; capa: string; obra: string; ano: number }>(),
  ])
  // a nota que a pessoa deu a cada obra resenhada, para a resenha aparecer com as estrelas que ela escolheu
  const obrasResenhadas = resenhas.results.map(r => r.obra)
  const notas = obrasResenhadas.length
    ? (await db.prepare(`SELECT obra, nota FROM cat_notas WHERE dono = ? AND obra IN (${obrasResenhadas.map(() => '?').join(',')})`).bind(dono, ...obrasResenhadas).all<{ obra: string; nota: number }>()).results
    : []
  return {
    resenhas: resenhas.results.map(r => ({ id: r.id, obra: r.obra, livro: r.livro ?? '', titulo: r.titulo, autores: r.autores, texto: r.texto.slice(0, 400), spoiler: !!r.spoiler, nota: notas.find(n => n.obra === r.obra)?.nota ?? 0, em: r.criadoEm })),
    trechos: trechos.results.map(t => ({ id: t.id, titulo: t.titulo, livro: t.livro, texto: t.texto.slice(0, 300), em: t.criadoEm })),
    obras: obras.results.map(o => ({ id: o.id, obra: o.obra, titulo: o.titulo, genero: o.genero, capa: o.capa, ano: o.ano })),
  }
}

/** Trata um pedido do perfil literário. `eu` é a conta de quem pede, já conferida pelo serviço. */
interface LivroNaEstante { id: string; obra: string; titulo: string; autores: string; capa: string; genero: string; ano: number; prateleira: string; em: number; lidoEm: number | null }

export async function perfil(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()

  if (rota === 'ver') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    // seguidor desta pessoa? é o que decide se os trechos "só para seguidores" entram nos números e no resumo
    const euLeitor = dono !== eu && await sigo(db, eu, dono)
    const [{ nome, bio }, usuario, pid, numeros, resumo, dados, foto] = await Promise.all([
      nomeDe(db, dono),
      usuarioDe(db, dono),
      pidDe(db, dono),
      numerosDe(db, dono, dono === eu, euLeitor),
      resumoDe(db, dono, dono === eu, euLeitor),
      db.prepare('SELECT tipo, leio, escrevo, links FROM perfil_dados WHERE dono = ?').bind(dono).first<{ tipo: string; leio: string; escrevo: string; links: string }>(),
      db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(dono).first<{ dados: string }>(),
    ])
    // a personalização do alto da página (RF01, 6.1): a imagem de capa e a obra que o dono pôs em destaque
    const [capa, destaque] = await Promise.all([
      db.prepare('SELECT dados FROM perfil_capas WHERE dono = ?').bind(dono).first<{ dados: string }>(),
      destaqueDe(db, dono, dono === eu),
    ])
    const desde = await db.prepare('SELECT criadoEm FROM contas WHERE dono = ?').bind(dono).first<{ criadoEm: number }>()
    // o laço social: quantos acompanham, quantos ela acompanha, e de que lado do muro estamos
    const [laco, euSigo, bloqueei, bloqueou] = await Promise.all([
      db.prepare('SELECT (SELECT COUNT(*) FROM com_seguidores WHERE segue = ?) AS seguidores, (SELECT COUNT(*) FROM com_seguidores WHERE quem = ?) AS seguindo').bind(dono, dono).first<{ seguidores: number; seguindo: number }>(),
      dono === eu ? Promise.resolve(false) : db.prepare('SELECT 1 AS x FROM com_seguidores WHERE quem = ? AND segue = ?').bind(eu, dono).first().then(r => !!r),
      dono === eu ? Promise.resolve(false) : db.prepare('SELECT 1 AS x FROM com_bloqueios WHERE dono = ? AND bloqueado = ?').bind(eu, dono).first().then(r => !!r),
      dono === eu ? Promise.resolve(false) : db.prepare('SELECT 1 AS x FROM com_bloqueios WHERE dono = ? AND bloqueado = ?').bind(dono, eu).first().then(r => !!r),
    ])
    const social = { seguidores: laco?.seguidores ?? 0, seguindo: laco?.seguindo ?? 0, sigo: euSigo, bloqueei, bloqueou }
    // do outro lado de um muro a página fecha, sem dizer de que lado ele foi levantado
    if ((bloqueei || bloqueou) && dono !== eu) return {
      pid, usuario, nome, bio: '', foto: '', eu: false, desde: 0, tipo: 'ambos', leio: '', escrevo: '', links: '',
      capa: '', destaque: null, murado: true, ...social, numeros: { li: 0, lendo: 0, quero: 0, favoritos: 0, resenhas: 0, trechos: 0, obras: 0, conquistas: 0, publicacoes: 0 },
      resenhas: [], trechos: [], obras: [],
    }
    // suspenso: a área social fecha para os visitantes, mas o dono continua vendo a própria página e a sua biblioteca
    const suspenso = await db.prepare('SELECT motivo, em FROM mod_suspensos WHERE dono = ?').bind(dono).first<{ motivo: string; em: number }>()
    if (suspenso && dono !== eu) return {
      pid, usuario, nome, bio: '', foto: '', eu: false, desde: 0, tipo: 'ambos', leio: '', escrevo: '', links: '',
      capa: '', destaque: null, suspenso: true, ...social, numeros: { li: 0, lendo: 0, quero: 0, favoritos: 0, resenhas: 0, trechos: 0, obras: 0, conquistas: 0, publicacoes: 0 },
      resenhas: [], trechos: [], obras: [],
    }
    return {
      suspenso: !!suspenso, suspensoMotivo: suspenso?.motivo ?? '', ...social,
      pid, usuario, nome, bio, foto: foto?.dados ?? '', eu: dono === eu, desde: desde?.criadoEm ?? 0,
      tipo: dados?.tipo ?? 'ambos', leio: dados?.leio ?? '', escrevo: dados?.escrevo ?? '', links: dados?.links ?? '',
      capa: capa?.dados ?? '', destaque,
      numeros, ...resumo,
    }
  }

  // A estante de alguém (6.2): o que o Catálogo já guarda, sem cadastro repetido nenhum. Favorito anda ao lado do
  // status de leitura, não no lugar dele, então um livro pode vir marcado como lido e favorito ao mesmo tempo.
  if (rota === 'estante') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    if (dono !== eu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { livros: [], eu: false, suspenso: true }
    const [naEstante, favoritos, notas] = await Promise.all([
      db.prepare(`SELECT e.estado AS prateleira, e.em AS em, (SELECT d.em FROM cat_lidos d WHERE d.dono = e.dono AND d.livro = e.livro) AS lidoEm,
          l.id AS id, l.obra AS obra, l.titulo AS titulo, l.autores AS autores, l.capa AS capa, l.genero AS genero, l.ano AS ano
        FROM cat_estante e JOIN cat_livros l ON l.id = e.livro WHERE e.dono = ? AND l.estado = 'publicado' ORDER BY e.em DESC LIMIT 500`)
        .bind(dono).all<LivroNaEstante>(),
      db.prepare(`SELECT '' AS prateleira, v.em AS em, 0 AS lidoEm,
          l.id AS id, l.obra AS obra, l.titulo AS titulo, l.autores AS autores, l.capa AS capa, l.genero AS genero, l.ano AS ano
        FROM cat_favoritos v JOIN cat_livros l ON l.id = v.livro WHERE v.dono = ? AND l.estado = 'publicado' ORDER BY v.em DESC LIMIT 500`)
        .bind(dono).all<LivroNaEstante>(),
      db.prepare('SELECT obra, nota FROM cat_notas WHERE dono = ?').bind(dono).all<{ obra: string; nota: number }>(),
    ])
    const marcados = new Set(favoritos.results.map(l => l.id))
    const soltos = favoritos.results.filter(l => !naEstante.results.some(e => e.id === l.id))
    const nota = new Map(notas.results.map(x => [x.obra, x.nota]))
    const livros = [...naEstante.results, ...soltos].map(l => ({
      id: l.id, obra: l.obra, titulo: l.titulo, autores: l.autores, capa: l.capa, genero: l.genero, ano: l.ano,
      prateleira: l.prateleira, em: l.em, lidoEm: l.lidoEm ?? 0, nota: nota.get(l.obra) ?? 0, favorito: marcados.has(l.id),
    }))
    return { livros, eu: dono === eu }
  }

  // Todas as resenhas de alguém (6.4). Registro único: é a mesma linha que o Catálogo mostra, com as mesmas
  // interações, de modo que editar a resenha lá aparece aqui na hora, sem cópia nenhuma.
  if (rota === 'resenhas') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    if (dono !== eu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { eu: false, resenhas: [], avaliacoes: [], suspenso: true }
    const r = await db.prepare(`SELECT r.id AS id, r.obra AS obra, r.texto AS texto, r.spoiler AS spoiler, r.criadoEm AS criadoEm, r.editadoEm AS editadoEm,
        o.titulo AS titulo, o.autores AS autores,
        (SELECT n.nota FROM cat_notas n WHERE n.obra = r.obra AND n.dono = r.dono) AS nota,
        (SELECT COUNT(*) FROM cat_curtidas c WHERE c.resenha = r.id) AS curtidas,
        (SELECT COUNT(*) FROM cat_comentarios m WHERE m.resenha = r.id) AS comentarios,
        (SELECT l.id FROM cat_livros l WHERE l.obra = r.obra AND l.estado = 'publicado' ORDER BY l.ano DESC LIMIT 1) AS livro,
        (SELECT CASE l.capa WHEN 'propria' THEN 'propria:' || l.id ELSE l.capa END FROM cat_livros l WHERE l.obra = r.obra AND l.estado = 'publicado' AND l.capa != '' ORDER BY l.ano DESC LIMIT 1) AS capa
      FROM cat_resenhas r JOIN cat_obras o ON o.id = r.obra WHERE r.dono = ? ORDER BY r.criadoEm DESC LIMIT 200`)
      .bind(dono).all<{ id: string; obra: string; texto: string; spoiler: number; criadoEm: number; editadoEm: number; titulo: string; autores: string; nota: number | null; curtidas: number; comentarios: number; livro: string | null; capa: string | null }>()
    // as notas sem resenha escrita também são avaliações da pessoa, e a aba as mostra ao lado das resenhas
    const so = await db.prepare(`SELECT n.obra AS obra, n.nota AS nota, n.em AS em, o.titulo AS titulo, o.autores AS autores,
        (SELECT l.id FROM cat_livros l WHERE l.obra = n.obra AND l.estado = 'publicado' ORDER BY l.ano DESC LIMIT 1) AS livro,
        (SELECT CASE l.capa WHEN 'propria' THEN 'propria:' || l.id ELSE l.capa END FROM cat_livros l WHERE l.obra = n.obra AND l.estado = 'publicado' AND l.capa != '' ORDER BY l.ano DESC LIMIT 1) AS capa
      FROM cat_notas n JOIN cat_obras o ON o.id = n.obra
      WHERE n.dono = ? AND n.obra NOT IN (SELECT obra FROM cat_resenhas WHERE dono = ?) ORDER BY n.em DESC LIMIT 200`)
      .bind(dono, dono).all<{ obra: string; nota: number; em: number; titulo: string; autores: string; livro: string | null; capa: string | null }>()
    return {
      eu: dono === eu,
      resenhas: r.results.map(x => ({
        id: x.id, obra: x.obra, livro: x.livro ?? '', capa: x.capa ?? '', titulo: x.titulo, autores: x.autores,
        texto: x.texto, spoiler: !!x.spoiler, nota: x.nota ?? 0, criadoEm: x.criadoEm, editadoEm: x.editadoEm,
        curtidas: x.curtidas, comentarios: x.comentarios,
      })),
      avaliacoes: so.results.map(x => ({ obra: x.obra, livro: x.livro ?? '', capa: x.capa ?? '', titulo: x.titulo, autores: x.autores, nota: x.nota, em: x.em })),
    }
  }

  // Os trechos de alguém (6.5). É o mesmo registro do Portal do Escritor, com os mesmos brilhos e comentários:
  // nenhuma cópia, de modo que o trecho acessado por aqui ou por lá é um só. O fixado vem na frente.
  if (rota === 'trechos') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    const meu = dono === eu
    const leitor = !meu && await sigo(db, eu, dono)
    if (!meu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { eu: false, trechos: [], suspenso: true }
    const escondidos = await ocultos(db, 'trecho')
    const r = await db.prepare(`SELECT t.id AS id, t.titulo AS titulo, t.texto AS texto, t.livro AS livro, t.capitulo AS capitulo, t.imagem AS imagem,
        t.visibilidade AS visibilidade, t.comentar AS comentar, t.spoiler AS spoiler, t.fixado AS fixado, t.palavras AS palavras,
        t.criadoEm AS criadoEm, t.editadoEm AS editadoEm,
        (SELECT COUNT(*) FROM brilhos b WHERE b.trecho = t.id) AS brilhos,
        (SELECT COUNT(*) FROM comentarios c WHERE c.trecho = t.id) AS comentarios,
        (SELECT COUNT(*) FROM brilhos b WHERE b.trecho = t.id AND b.dono = ?) AS brilhei,
        (SELECT COUNT(*) FROM trechos_salvos g WHERE g.trecho = t.id AND g.dono = ?) AS guardei
      FROM trechos t WHERE t.dono = ?${meu ? '' : leitor ? " AND t.visibilidade IN ('todos', 'seguidores')" : " AND t.visibilidade = 'todos'"} ORDER BY t.fixado DESC, t.criadoEm DESC LIMIT 200`)
      .bind(eu, eu, dono).all<{ id: string; titulo: string; texto: string; livro: string; capitulo: string; imagem: string; visibilidade: string; comentar: number; spoiler: number; fixado: number; palavras: number; criadoEm: number; editadoEm: number; brilhos: number; comentarios: number; brilhei: number; guardei: number }>()
    return {
      eu: meu,
      trechos: r.results.filter(t => !escondidos.has(t.id)).map(t => ({
        id: t.id, titulo: t.titulo, texto: t.texto, livro: t.livro, capitulo: t.capitulo, imagem: t.imagem,
        visibilidade: t.visibilidade, comentar: !!t.comentar, spoiler: !!t.spoiler, fixado: !!t.fixado,
        palavras: t.palavras || t.texto.split(/\s+/).filter(Boolean).length,
        criadoEm: t.criadoEm, editadoEm: t.editadoEm, brilhos: t.brilhos, comentarios: t.comentarios,
        brilhei: !!t.brilhei, guardei: !!t.guardei,
      })),
    }
  }

  // Seguir e deixar de seguir. O laço é de mão única (RF04) e não abre nada da biblioteca privada (RN12): o que ele
  // muda é só o que um trecho "só para seguidores" mostra, e a chegada do perfil ao filtro Seguindo do Portal.
  if (rota === 'seguir') {
    const alvo = await donoDe(db, cortar(corpo.quem, 60))
    if (!alvo) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    if (alvo === eu) throw new Recusa(400, 'Você já se acompanha de perto.')
    if (await haMuro(db, eu, alvo)) throw new Recusa(403, 'Não é possível seguir este perfil.')
    const seguir = corpo.seguir !== false
    if (seguir) {
      if (await estaSuspenso(db, alvo)) throw new Recusa(403, 'Este perfil está suspenso da área social.')
      await db.prepare('INSERT INTO com_seguidores (quem, segue, em) VALUES (?, ?, ?) ON CONFLICT(quem, segue) DO NOTHING').bind(eu, alvo, agora).run()
      // o aviso de um seguidor novo: um por pessoa, que é o que a chave de com_avisos já garante
      await db.prepare("INSERT INTO com_avisos (id, dono, tipo, de, post, criadoEm) VALUES (?, ?, 'seguidor', ?, '', ?) ON CONFLICT DO NOTHING").bind(id(), alvo, eu, agora).run()
    } else {
      await db.prepare('DELETE FROM com_seguidores WHERE quem = ? AND segue = ?').bind(eu, alvo).run()
    }
    return { ok: true, sigo: seguir }
  }

  // Bloquear: o muro vale dos dois lados, e desfaz os laços que existiam (RN14, CA13).
  if (rota === 'bloquear') {
    const alvo = await donoDe(db, cortar(corpo.quem, 60))
    if (!alvo) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    if (alvo === eu) throw new Recusa(400, 'Não dá para se bloquear.')
    if (corpo.bloquear !== false) {
      await db.batch([
        db.prepare('INSERT INTO com_bloqueios (dono, bloqueado, em) VALUES (?, ?, ?) ON CONFLICT(dono, bloqueado) DO NOTHING').bind(eu, alvo, agora),
        db.prepare('DELETE FROM com_seguidores WHERE (quem = ? AND segue = ?) OR (quem = ? AND segue = ?)').bind(eu, alvo, alvo, eu),
      ])
      return { ok: true, bloqueei: true }
    }
    await db.prepare('DELETE FROM com_bloqueios WHERE dono = ? AND bloqueado = ?').bind(eu, alvo).run()
    return { ok: true, bloqueei: false }
  }

  // As duas listas do perfil: quem segue esta pessoa e quem ela segue. Cada linha leva ao perfil de lá (RF02).
  if (rota === 'seguidores') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    if (dono !== eu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { gente: [] }
    const deQuem = corpo.qual === 'seguindo'
    const linhas = await db.prepare(deQuem
      ? 'SELECT segue AS lado, em FROM com_seguidores WHERE quem = ? ORDER BY em DESC LIMIT 300'
      : 'SELECT quem AS lado, em FROM com_seguidores WHERE segue = ? ORDER BY em DESC LIMIT 300')
      .bind(dono).all<{ lado: string; em: number }>()
    const calados = await suspensos(db)
    const meus = await muros(db, eu)
    const comigo = await queSigo(db, eu)
    const gente = []
    for (const l of linhas.results) {
      if (calados.has(l.lado) || meus.has(l.lado)) continue
      gente.push({ ...(await cartaoDe(db, l.lado)), em: l.em, sigo: comigo.has(l.lado), eu: l.lado === eu })
    }
    return { gente }
  }

  // Busca de pessoas (RF06): nome, pseudônimo, @usuario e quem assina obra no Catálogo, com ou sem acento.
  /**
   * As sugestões que aparecem enquanto se digita (RF04). Moram aqui, e não no Catálogo, por dois motivos: quem
   * decide se uma pessoa pode ser vista é este módulo, com as suas listas de suspensos e de muros, e uma sugestão
   * que misturasse obra e gente em duas chamadas custaria duas viagens por tecla.
   *
   * O que esta rota NÃO faz é a razão de ela existir: nada de IA. A US é explícita — "não invocar IA generativa a
   * cada caractere" —, e o sentido entra depois, na busca inteira, quando a pessoa aperta Enter. Aqui é só texto:
   * um LIKE por obra, um por pessoa, teto baixo, e nenhuma consulta por linha devolvida. A busca de pessoas que já
   * existia faz um cartão por achado; a cada tecla isso seria caro demais, então esta devolve o mínimo de que a
   * lista precisa para se desenhar.
   *
   * A ordem premia quem começa com o que foi digitado (RN05): quem procura "opala" espera O Homem do Opala Preto
   * antes de um livro que só cite a palavra na sinopse.
   */
  /**
   * Fase 3 da Busca: o que oferecer a quem abre o campo sem nada em mente. A US pede "sugestões personalizadas e
   * descoberta de autores conforme interesses públicos ou autorizados", e a palavra que manda é *públicos*.
   *
   * Os sinais que esta rota lê são todos atos públicos da própria pessoa no Catálogo e no perfil dela: os gêneros
   * que ela declarou que lê, e os gêneros do que ela guardou na estante, favoritou ou notou bem. Nenhum manuscrito,
   * nenhum capítulo, nenhuma ficha — RN03 e RN04 não são um detalhe desta rota, são o seu desenho.
   *
   * O campo `porque` existe para a tela não mentir. Quem ainda não tem estante nem gênero declarado não recebe
   * recomendação nenhuma: recebe o que o catálogo inteiro tem de mais querido, e a tela diz isso com essas
   * palavras. Chamar de "para você" o que foi escolhido sem saber nada sobre você é a maneira mais barata de uma
   * recomendação perder a confiança de quem a lê.
   *
   * Nada aqui inventa obra nem autor (RN07): tudo sai de linha que existe, publicada e aprovada.
   */
  if (rota === 'descobrir') {
    // 1. Os gêneros que a pessoa declarou ler, que são texto livre separado por vírgula no perfil público dela.
    const dados = await db.prepare('SELECT leio FROM perfil_dados WHERE dono = ?').bind(eu).first<{ leio: string }>()
    const declarados = (dados?.leio ?? '').split(/[,;/]/).map(g => sem(g).trim()).filter(g => g.length > 2).slice(0, 4)
    // 2. Os gêneros do que ela já guardou, favoritou ou gostou — o interesse que ela mostrou em vez de dizer.
    const praticados = await db.prepare(`SELECT lower(l.genero) AS genero, COUNT(*) AS n FROM cat_livros l
      WHERE l.genero != '' AND (l.obra IN (SELECT obra FROM cat_estante WHERE dono = ?)
        OR l.obra IN (SELECT obra FROM cat_favoritos WHERE dono = ?)
        OR l.obra IN (SELECT obra FROM cat_notas WHERE dono = ? AND nota >= 4))
      GROUP BY lower(l.genero) ORDER BY n DESC LIMIT 4`).bind(eu, eu, eu).all<{ genero: string; n: number }>()
    const interesses = [...new Set([...praticados.results.map(g => g.genero), ...declarados])].slice(0, 6)
    const porque: 'interesses' | 'catalogo' = interesses.length ? 'interesses' : 'catalogo'
    const casa = interesses.length ? '(' + interesses.map(() => "lower(l.genero) LIKE ?").join(' OR ') + ')' : '1 = 1'
    const comoGenero = interesses.map(g => '%' + g + '%')

    // o que ela já tem na estante não é descoberta nenhuma
    const livros = await db.prepare(`SELECT l.id AS id, l.titulo AS titulo, l.autores AS autores, l.capa AS capa
      FROM cat_livros l WHERE l.estado = 'publicado' AND ${casa}
        AND l.obra NOT IN (SELECT obra FROM cat_estante WHERE dono = ?)
      GROUP BY l.obra
      ORDER BY (SELECT COUNT(*) FROM cat_notas n WHERE n.obra = l.obra) DESC,
        (SELECT COUNT(*) FROM cat_estante e WHERE e.obra = l.obra) DESC, l.criadoEm DESC LIMIT 4`)
      .bind(...comoGenero, eu).all<SugestaoLivro>()

    // Autores de obras do mesmo feitio, que ela ainda não segue. O endereço é exigido pelo mesmo motivo das
    // sugestões: quem não tem @usuario nem pid não tem página, e o convite abriria o perfil de quem clicou.
    const autores = await db.prepare(`SELECT c.dono AS dono, c.nome AS nome,
        COALESCE(n.usuario, '') AS usuario, COALESCE(p.pseudonimo, '') AS pseudonimo, COALESCE(f.dados, '') AS foto, COALESCE(x.pid, '') AS pid
      FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro
      JOIN contas c ON c.dono = a.dono
      LEFT JOIN perfis p ON p.dono = c.dono
      LEFT JOIN perfil_nomes n ON n.dono = c.dono AND n.atual = 1
      LEFT JOIN com_fotos f ON f.dono = c.dono
      LEFT JOIN com_pessoas x ON x.dono = c.dono
      WHERE a.estado = 'aceita' AND l.estado = 'publicado' AND ${casa}
        AND c.dono != ? AND c.dono NOT IN (SELECT segue FROM com_seguidores WHERE quem = ?)
      GROUP BY c.dono ORDER BY COUNT(*) DESC LIMIT 8`)
      .bind(...comoGenero, eu, eu).all<{ dono: string; nome: string; usuario: string; pseudonimo: string; foto: string; pid: string }>()
    const calados = await suspensos(db), meus = await muros(db, eu)
    const gente = autores.results
      .filter(a => (a.usuario || a.pid) && !calados.has(a.dono) && !meus.has(a.dono))
      .map(a => ({ pid: a.pid, usuario: a.usuario, nome: a.pseudonimo || a.nome.trim() || 'Pessoa do Entretramas', foto: a.foto }))
      .slice(0, 3)
    return { livros: livros.results, gente, porque }
  }

  if (rota === 'sugerir') {
    const termo = sem(cortar(corpo.termo, 60))
    const so = corpo.filtro === 'livros' || corpo.filtro === 'autores' ? corpo.filtro : 'todos'
    // o mesmo limiar que a tela usa, repetido aqui porque o serviço não confia no que o navegador manda
    if (termo.length < 3) return { livros: [], gente: [] }
    // as palavras valem em qualquer ordem: "king iluminado" é O Iluminado, de Stephen King, como já era no Enter
    const palavras = palavrasDe(termo), isbn = termo.toUpperCase().replace(/[^0-9X]/g, '')
    const livros = so === 'autores' ? { results: [] as SugestaoLivro[] } :
      await db.prepare(`SELECT id, titulo, autores, capa FROM cat_livros
        WHERE estado = 'publicado' AND ((${palavras.map(() => "busca LIKE ? ESCAPE '\\'").join(' AND ')})${isbn.length >= 10 ? ' OR isbn = ? OR asin = ?' : ''})
        GROUP BY obra ORDER BY (CASE instr(busca, ?) WHEN 1 THEN 0 WHEN 0 THEN 2 ELSE 1 END), titulo LIMIT 6`)
        .bind(...palavras.map(p => '%' + escaparLike(p) + '%'), ...(isbn.length >= 10 ? [isbn, isbn] : []), termo).all<SugestaoLivro>()
    let gente: SugestaoPessoa[] = []
    if (so !== 'livros') {
      const achados = await acharGente(db, termo, 20)
      const calados = await suspensos(db), meus = await muros(db, eu)
      gente = achados
        // Quem não tem @usuario nem pid não tem página para onde a sugestão levar: o pid nasce na primeira vez
        // que a pessoa aparece em algum lugar do Entretramas, e quem nunca apareceu ainda não tem endereço.
        // Sugeri-la seria oferecer um link que abre o perfil de quem clicou. A busca inteira ainda a encontra,
        // porque lá cada achado vira um cartão e o cartão cria o pid que falta — o que é caro demais por tecla.
        .filter(a => (a.usuario || a.pid) && !calados.has(a.dono) && !meus.has(a.dono))
        .map(a => ({ pid: a.pid, usuario: a.usuario, nome: a.nome.trim() || 'Pessoa do Entretramas', foto: a.foto }))
        .slice(0, 6)
    }
    return { livros: livros.results, gente }
  }

  if (rota === 'buscar') {
    const termo = sem(cortar(corpo.termo, 60))
    if (termo.length < 2) return { gente: [] }
    const achados = await acharGente(db, termo, 60)
    const calados = await suspensos(db)
    const meus = await muros(db, eu)
    const comigo = await queSigo(db, eu)
    const gente = []
    for (const a of achados) {
      if (calados.has(a.dono) || meus.has(a.dono)) continue
      const c = await cartaoDe(db, a.dono)
      gente.push({ ...c, sigo: comigo.has(a.dono), eu: a.dono === eu })
      if (gente.length >= 24) break
    }
    return { gente }
  }

  // A aba das obras autorais (6.3), em dois grupos. As publicadas vêm do Catálogo e só aparecem com a autoria já
  // validada: cadastrar um livro lá não torna ninguém autor dele (RN07). As em desenvolvimento são divulgação
  // voluntária — o autor escreve o que quer mostrar, e nada vem do manuscrito.
  if (rota === 'obras') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    const meu = dono === eu
    const leitor = !meu && await sigo(db, eu, dono)
    if (!meu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { eu: false, publicadas: [], projetos: [], pedidos: [], suspenso: true }
    const [publicadas, projetos, pedidos] = await Promise.all([
      db.prepare(`SELECT l.id AS id, l.obra AS obra, l.titulo AS titulo, l.subtitulo AS subtitulo, l.sinopse AS sinopse, l.genero AS genero,
          l.capa AS capa, l.ano AS ano, l.editora AS editora, l.compra AS compra, l.criadoEm AS criadoEm,
          (SELECT ROUND(AVG(n.nota), 1) FROM cat_notas n WHERE n.obra = l.obra) AS media,
          (SELECT COUNT(*) FROM cat_notas n WHERE n.obra = l.obra) AS avaliacoes,
          (SELECT COUNT(*) FROM cat_resenhas r WHERE r.obra = l.obra) AS resenhas
        FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro
        WHERE a.dono = ? AND a.estado = 'aceita' AND l.estado = 'publicado' ORDER BY l.ano DESC, l.titulo`)
        .bind(dono).all<{ id: string; obra: string; titulo: string; subtitulo: string; sinopse: string; genero: string; capa: string; ano: number; editora: string; compra: string; criadoEm: number; media: number | null; avaliacoes: number; resenhas: number }>(),
      db.prepare(`SELECT id, titulo, provisorio, capa, sinopse, genero, situacao, visivel, criadoEm, editadoEm,
          (SELECT COUNT(*) FROM trechos t WHERE t.dono = ? AND t.livro = perfil_projetos.titulo AND t.id NOT IN (SELECT alvo FROM mod_ocultos WHERE tipo = 'trecho')${meu ? '' : leitor ? " AND t.visibilidade IN ('todos', 'seguidores')" : " AND t.visibilidade = 'todos'"}) AS trechos
        FROM perfil_projetos WHERE dono = ?${meu ? '' : ' AND visivel = 1'} ORDER BY criadoEm DESC`)
        .bind(dono, dono).all<{ id: string; titulo: string; provisorio: number; capa: string; sinopse: string; genero: string; situacao: string; visivel: number; criadoEm: number; editadoEm: number; trechos: number }>(),
      // só o dono vê os próprios pedidos de autoria esperando a moderação: é informação da conta, não do perfil
      meu ? db.prepare(`SELECT a.estado AS estado, a.criadoEm AS criadoEm, l.titulo AS titulo, l.id AS livro FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro
        WHERE a.dono = ? AND a.estado != 'aceita' ORDER BY a.criadoEm DESC`).bind(dono).all<{ estado: string; criadoEm: number; titulo: string; livro: string }>()
        : Promise.resolve({ results: [] as { estado: string; criadoEm: number; titulo: string; livro: string }[] }),
    ])
    return {
      eu: meu,
      publicadas: publicadas.results.map(l => ({
        id: l.id, obra: l.obra, titulo: l.titulo, subtitulo: l.subtitulo, sinopse: l.sinopse, genero: l.genero,
        capa: l.capa, ano: l.ano, editora: l.editora, em: l.criadoEm,
        compra: l.compra ? l.compra.split('\n').map(x => x.trim()).filter(Boolean) : [],
        media: l.media ?? 0, avaliacoes: l.avaliacoes, resenhas: l.resenhas,
      })),
      projetos: projetos.results.map(p => ({ ...p, provisorio: !!p.provisorio, visivel: !!p.visivel })),
      pedidos: pedidos.results,
    }
  }

  // Uma obra em desenvolvimento, criada ou corrigida pelo próprio autor. Nada disso toca no Catálogo nem no
  // manuscrito: é uma apresentação escrita à mão, que existe só enquanto o autor quiser mostrá-la.
  if (rota === 'projeto') {
    if (await estaSuspenso(db, eu)) throw new Recusa(403, 'Seu perfil está suspenso da área social. Sua biblioteca continua inteira e só sua.')
    const titulo = cortar(corpo.titulo, 160)
    if (!titulo) throw new Recusa(400, 'A obra precisa de um título, mesmo provisório.')
    const capa = cortar(corpo.capa, 700_000)
    if (capa && !/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(capa)) throw new Recusa(400, 'A capa precisa ser PNG, JPEG ou WebP.')
    const situacao = ['desenvolvimento', 'preparacao', 'pausada', 'concluida'].includes(String(corpo.situacao)) ? String(corpo.situacao) : 'desenvolvimento'
    const campos = [titulo, corpo.provisorio === true ? 1 : 0, capa, cortar(corpo.sinopse, 1200), cortar(corpo.genero, 60), situacao, corpo.visivel === false ? 0 : 1]
    const alvo = cortar(corpo.id, 60)
    if (alvo) {
      const dele = await db.prepare('SELECT dono FROM perfil_projetos WHERE id = ?').bind(alvo).first<{ dono: string }>()
      if (!dele) throw new Recusa(404, 'Esta obra não está mais no seu perfil.')
      if (dele.dono !== eu) throw new Recusa(403, 'Só o autor muda as próprias obras.')
      await db.prepare('UPDATE perfil_projetos SET titulo = ?, provisorio = ?, capa = ?, sinopse = ?, genero = ?, situacao = ?, visivel = ?, editadoEm = ? WHERE id = ? AND dono = ?')
        .bind(...campos, agora, alvo, eu).run()
    } else {
      const quantas = await db.prepare('SELECT COUNT(*) AS n FROM perfil_projetos WHERE dono = ?').bind(eu).first<{ n: number }>()
      if ((quantas?.n ?? 0) >= 30) throw new Recusa(409, 'São 30 obras em desenvolvimento no perfil, que já é bastante. Retire alguma para pôr outra.')
      await db.prepare('INSERT INTO perfil_projetos (id, dono, titulo, provisorio, capa, sinopse, genero, situacao, visivel, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(id(), eu, ...campos, agora).run()
    }
    return { ok: true }
  }

  if (rota === 'projeto-retirar') {
    await db.prepare('DELETE FROM perfil_projetos WHERE id = ? AND dono = ?').bind(cortar(corpo.id, 60), eu).run()
    return { ok: true }
  }

  // Denunciar um perfil: qualquer pessoa com conta pode (tabela da seção 9); quem decide é a moderação, no painel.
  // A vitrine de conquistas (6.6). O serviço só diz quais foram ganhas e quando; quem sabe o nome e o que cada uma
  // significa é o site, que já tem essas regras para a tela de Conquistas. Nenhum número de manuscrito sai daqui sem
  // o dono ter deixado: as páginas e o PenScore andam juntos sob o identificador reservado `resumo`.
  if (rota === 'conquistas') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    const meu = dono === eu
    if (!meu && (await haMuro(db, eu, dono) || await estaSuspenso(db, dono))) return { conquistas: [], paginas: 0, pontos: 0, resumoAberto: false, ocultas: [], meu: false }
    const [r, ganhas, ocultas, pontos] = await Promise.all([
      db.prepare('SELECT palavras FROM penas_resumo WHERE dono = ?').bind(dono).first<{ palavras: number }>(),
      db.prepare('SELECT id, em FROM penas_conquistas WHERE dono = ? ORDER BY em DESC, id').bind(dono).all<{ id: string; em: number }>(),
      escondidas(db, dono),
      pontosDe(db, dono),
    ])
    const paginas = paginasDe(r?.palavras ?? 0)
    const resumoAberto = !ocultas.has('resumo')
    // a pena entra pela conta das páginas e também fica gravada quando é concedida: juntamos as duas fontes por
    // identificador, ficando com a data gravada quando existe, para a mesma pena nunca aparecer duas vezes (RN16)
    const por = new Map<string, { id: string; em: number }>(penasAte(paginas).map(id => [id, { id, em: 0 }]))
    for (const c of ganhas.results) por.set(c.id, c)
    const lista = [...por.values()]
    return {
      meu, paginas: meu || resumoAberto ? paginas : 0, pontos: meu || resumoAberto ? pontos : 0, resumoAberto,
      conquistas: meu ? lista : lista.filter(c => !ocultas.has(c.id)),
      ocultas: meu ? [...ocultas] : [],
    }
  }

  // O dono escolhe o que a vitrine mostra. Chega a lista inteira do que ele quer esconder e ela substitui a anterior.
  if (rota === 'vitrine') {
    const ocultar = (Array.isArray(corpo.ocultar) ? corpo.ocultar : []).map(v => cortar(v, 40)).filter(Boolean).slice(0, 200)
    await db.batch([
      db.prepare('DELETE FROM perfil_ocultas WHERE dono = ?').bind(eu),
      ...ocultar.map(id => db.prepare('INSERT OR IGNORE INTO perfil_ocultas (dono, id) VALUES (?, ?)').bind(eu, id)),
    ])
    return { ocultas: ocultar }
  }

  // A imagem de capa do perfil (RF01): guardada como a foto, no mesmo formato e com o mesmo teto. Vazio tira a capa.
  if (rota === 'capa') {
    const dados = String(corpo.dados ?? '')
    if (!dados) { await db.prepare('DELETE FROM perfil_capas WHERE dono = ?').bind(eu).run(); return { capa: '' } }
    if (!dados.startsWith('data:image/')) throw new Recusa(400, 'A capa precisa ser uma imagem.')
    if (dados.length > 700_000) throw new Recusa(400, 'Esta imagem é grande demais. Tente uma menor.')
    await db.prepare('INSERT INTO perfil_capas (dono, dados, em) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET dados = excluded.dados, em = excluded.em').bind(eu, dados, agora).run()
    return { capa: dados }
  }

  // A obra em destaque (6.1). Guardamos só a referência; o que ela mostra é lido na hora, do Catálogo ou das obras
  // em desenvolvimento, para o destaque nunca ficar contando uma versão velha do que já mudou de lugar.
  if (rota === 'destaque') {
    const tipo = cortar(corpo.tipo, 10)
    const alvo = cortar(corpo.alvo, 60)
    if (!tipo || !alvo) { await db.prepare('DELETE FROM perfil_destaque WHERE dono = ?').bind(eu).run(); return { destaque: null } }
    if (tipo !== 'livro' && tipo !== 'projeto') throw new Recusa(400, 'Só dá para destacar uma obra sua.')
    const existe = tipo === 'livro'
      ? await db.prepare("SELECT 1 AS x FROM cat_autorias WHERE dono = ? AND livro = ? AND estado = 'aceita'").bind(eu, alvo).first()
      : await db.prepare('SELECT 1 AS x FROM perfil_projetos WHERE dono = ? AND id = ?').bind(eu, alvo).first()
    if (!existe) throw new Recusa(403, 'Só dá para destacar uma obra sua.')
    await db.prepare('INSERT INTO perfil_destaque (dono, tipo, alvo, em) VALUES (?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET tipo = excluded.tipo, alvo = excluded.alvo, em = excluded.em').bind(eu, tipo, alvo, agora).run()
    return { destaque: await destaqueDe(db, eu, true) }
  }

  if (rota === 'denunciar') return denunciar(db, eu, { ...corpo, tipo: 'perfil' })

  if (rota === 'salvar') {
    // só o dono muda o próprio perfil (CA12): a conta de quem pede é a única que o serviço aceita como dona
    if (await estaSuspenso(db, eu)) throw new Recusa(403, 'Seu perfil está suspenso da área social. Sua biblioteca continua inteira e só sua.')
    const usuario = limparUsuario(corpo.usuario)
    const tipo = ['leitor', 'escritor', 'ambos'].includes(String(corpo.tipo)) ? String(corpo.tipo) : 'ambos'
    const atual = await usuarioDe(db, eu)
    if (usuario && usuario !== atual) {
      const dono = await db.prepare('SELECT dono FROM perfil_nomes WHERE usuario = ?').bind(usuario).first<{ dono: string }>()
      // um apelido que já foi de outra pessoa continua sendo dela: é o que mantém os links antigos apontando para o lugar certo
      if (dono && dono.dono !== eu) throw new Recusa(409, 'Este @usuario já é de outra pessoa. Escolha outro.')
      await db.batch([
        db.prepare('UPDATE perfil_nomes SET atual = 0 WHERE dono = ?').bind(eu),
        db.prepare('INSERT INTO perfil_nomes (usuario, dono, atual, em) VALUES (?, ?, 1, ?) ON CONFLICT(usuario) DO UPDATE SET atual = 1, em = excluded.em').bind(usuario, eu, agora),
      ])
    }
    await db.prepare('INSERT INTO perfil_dados (dono, tipo, leio, escrevo, links, em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET tipo = excluded.tipo, leio = excluded.leio, escrevo = excluded.escrevo, links = excluded.links, em = excluded.em')
      .bind(eu, tipo, cortar(corpo.leio, 200), cortar(corpo.escrevo, 200), cortar(corpo.links, 400), agora).run()
    return perfil(db, 'ver', eu, {})
  }

  if (rota === 'quem') {
    // o endereço do perfil de uma pessoa a partir do código dela: é o que transforma um nome numa porta
    const pid = cortar(corpo.pid, 60)
    const dono = await donoDe(db, pid)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil.')
    return { pid, usuario: await usuarioDe(db, dono) }
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

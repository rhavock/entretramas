// Perfil literário: a página individual de cada pessoa, que junta num lugar só o que ela já tornou público nos
// outros módulos — estante e resenhas do Catálogo, trechos do Portal, publicações da Comunidade, penas das
// Conquistas. Nada aqui lê manuscrito, capítulo, ficha, mapa ou rascunho: a biblioteca privada não passa por esta
// porta (RN12, item 8.2 da US). O que o visitante recebe é só o que já está à vista nos próprios módulos.
import { Recusa, type Banco } from './portal'

const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()
/** Sem acentos e em minúsculas: é assim que o @usuario é guardado e comparado. */
const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** Apelidos que a plataforma guarda para si: nenhum perfil pode tomá-los. */
const RESERVADOS = ['admin', 'administrador', 'entretramas', 'estrela', 'strella', 'portal', 'catalogo', 'comunidade', 'conquistas', 'biblioteca', 'perfil', 'conta', 'contas', 'ajuda', 'suporte', 'privacidade', 'termos', 'sobre', 'novo', 'eu', 'api', 'www']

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

/** Os números do perfil, todos vindos do que já é público nos outros módulos (RN09, RN10: um registro só, nunca uma cópia). */
async function numerosDe(db: Banco, dono: string) {
  const [estante, resenhas, trechos, obras, penas, posts] = await Promise.all([
    db.prepare('SELECT estado, COUNT(*) AS n FROM cat_estante WHERE dono = ? GROUP BY estado').bind(dono).all<{ estado: string; n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_resenhas WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM trechos WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare("SELECT COUNT(*) AS n FROM cat_autorias WHERE dono = ? AND estado = 'aceito'").bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM penas_conquistas WHERE dono = ?').bind(dono).first<{ n: number }>(),
    db.prepare('SELECT COUNT(*) AS n FROM com_posts WHERE dono = ?').bind(dono).first<{ n: number }>(),
  ])
  const por = (e: string) => estante.results.find(x => x.estado === e)?.n ?? 0
  return { li: por('li'), lendo: por('lendo'), quero: por('quero'), favoritos: por('favorito'), resenhas: resenhas?.n ?? 0, trechos: trechos?.n ?? 0, obras: obras?.n ?? 0, conquistas: penas?.n ?? 0, publicacoes: posts?.n ?? 0 }
}

/** O resumo da visão geral: as últimas resenhas, os últimos trechos e as obras com autoria já validada (RN06, RN07). */
async function resumoDe(db: Banco, dono: string) {
  const [resenhas, trechos, obras] = await Promise.all([
    db.prepare('SELECT r.id AS id, r.obra AS obra, r.texto AS texto, r.spoiler AS spoiler, r.criadoEm AS criadoEm, o.titulo AS titulo, o.autores AS autores FROM cat_resenhas r JOIN cat_obras o ON o.id = r.obra WHERE r.dono = ? ORDER BY r.criadoEm DESC LIMIT 3')
      .bind(dono).all<{ id: string; obra: string; texto: string; spoiler: number; criadoEm: number; titulo: string; autores: string }>(),
    db.prepare('SELECT id, titulo, texto, livro, criadoEm FROM trechos WHERE dono = ? ORDER BY criadoEm DESC LIMIT 3').bind(dono).all<{ id: string; titulo: string; texto: string; livro: string; criadoEm: number }>(),
    db.prepare("SELECT l.id AS id, l.titulo AS titulo, l.genero AS genero, l.capa AS capa, l.obra AS obra, l.ano AS ano FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro WHERE a.dono = ? AND a.estado = 'aceito' AND l.estado = 'publicado' ORDER BY l.ano DESC, l.titulo LIMIT 6")
      .bind(dono).all<{ id: string; titulo: string; genero: string; capa: string; obra: string; ano: number }>(),
  ])
  // a nota que a pessoa deu a cada obra resenhada, para a resenha aparecer com as estrelas que ela escolheu
  const obrasResenhadas = resenhas.results.map(r => r.obra)
  const notas = obrasResenhadas.length
    ? (await db.prepare(`SELECT obra, nota FROM cat_notas WHERE dono = ? AND obra IN (${obrasResenhadas.map(() => '?').join(',')})`).bind(dono, ...obrasResenhadas).all<{ obra: string; nota: number }>()).results
    : []
  return {
    resenhas: resenhas.results.map(r => ({ id: r.id, obra: r.obra, titulo: r.titulo, autores: r.autores, texto: r.texto.slice(0, 400), spoiler: !!r.spoiler, nota: notas.find(n => n.obra === r.obra)?.nota ?? 0, em: r.criadoEm })),
    trechos: trechos.results.map(t => ({ id: t.id, titulo: t.titulo, livro: t.livro, texto: t.texto.slice(0, 300), em: t.criadoEm })),
    obras: obras.results.map(o => ({ id: o.id, obra: o.obra, titulo: o.titulo, genero: o.genero, capa: o.capa, ano: o.ano })),
  }
}

/** Trata um pedido do perfil literário. `eu` é a conta de quem pede, já conferida pelo serviço. */
export async function perfil(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()

  if (rota === 'ver') {
    const dono = await donoDe(db, cortar(corpo.quem, 60)) || (corpo.quem ? '' : eu)
    if (!dono) throw new Recusa(404, 'Não encontramos este perfil. O endereço pode ter mudado.')
    const [{ nome, bio }, usuario, pid, numeros, resumo, dados, foto] = await Promise.all([
      nomeDe(db, dono),
      usuarioDe(db, dono),
      pidDe(db, dono),
      numerosDe(db, dono),
      resumoDe(db, dono),
      db.prepare('SELECT tipo, leio, escrevo, links FROM perfil_dados WHERE dono = ?').bind(dono).first<{ tipo: string; leio: string; escrevo: string; links: string }>(),
      db.prepare('SELECT dados FROM com_fotos WHERE dono = ?').bind(dono).first<{ dados: string }>(),
    ])
    const desde = await db.prepare('SELECT criadoEm FROM contas WHERE dono = ?').bind(dono).first<{ criadoEm: number }>()
    return {
      pid, usuario, nome, bio, foto: foto?.dados ?? '', eu: dono === eu, desde: desde?.criadoEm ?? 0,
      tipo: dados?.tipo ?? 'ambos', leio: dados?.leio ?? '', escrevo: dados?.escrevo ?? '', links: dados?.links ?? '',
      numeros, ...resumo,
    }
  }

  if (rota === 'salvar') {
    // só o dono muda o próprio perfil (CA12): a conta de quem pede é a única que o serviço aceita como dona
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

// Central de Privacidade: o que o autor controla sobre as próprias obras no serviço — as permissões da Estrela manuscrito
// a manuscrito, o histórico de segurança (uma corrente de selos, em que mexer num registro quebra os seguintes), os
// certificados de integridade, os aparelhos em que a conta entrou, o acesso administrativo excepcional e os pedidos de
// exportação e exclusão. O serviço nunca guarda aqui trecho algum de manuscrito: só o hash da versão certificada.
import { Recusa, type Banco } from './portal'

/** dias entre o pedido de exclusão definitiva e o momento em que ele passa a valer */
export const EXCLUSAO_DIAS = 7
/** registros do histórico por página */
const POR_PAGINA = 40
/** fins da Estrela que o autor liga e desliga em cada manuscrito */
export const FINS_IA = ['universo', 'revisao', 'imagem', 'penas', 'lexico'] as const
export type FimIA = (typeof FINS_IA)[number]

const hex = (b: ArrayBuffer) => Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const texto = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const ID = /^[a-z0-9]{6,40}$/

/** O que o histórico de segurança registra. O nome do tipo é o que a tela traduz para o autor. */
export type Evento =
  | 'conta-criada' | 'acesso' | 'acesso-negado' | 'senha-trocada' | 'senha-provisoria' | 'aparelho-encerrado'
  | 'manuscrito-novo' | 'manuscrito-atualizado' | 'manuscrito-apagado' | 'exportacao'
  | 'analise' | 'permissao' | 'derivados-apagados' | 'certificado'
  | 'publicacao' | 'catalogo' | 'acesso-admin' | 'dados-exportados'
  | 'exclusao-pedida' | 'exclusao-cancelada' | 'moderacao'

/**
 * Põe um registro no histórico de segurança da conta. O selo de cada registro entra no cálculo do seguinte: trocar ou
 * apagar um deles deixa a corrente quebrada e a tela mostra isso. Nunca atrapalha o pedido do autor: falha em silêncio.
 */
export async function registrar(db: Banco, dono: string, tipo: Evento, dados: { alvo?: string; detalhe?: string; /** não repete o mesmo registro antes deste tempo (salvamento automático não vira enxurrada) */ juntarMs?: number } = {}) {
  try {
    const agora = Date.now(), alvo = texto(dados.alvo, 80), detalhe = texto(dados.detalhe, 200)
    if (dados.juntarMs) {
      const ja = await db.prepare('SELECT em FROM priv_auditoria WHERE dono = ? AND tipo = ? AND alvo = ? ORDER BY em DESC LIMIT 1').bind(dono, tipo, alvo).first<{ em: number }>()
      if (ja && agora - ja.em < dados.juntarMs) return
    }
    // o índice único (dono, anterior) recusa o segundo que tentar o mesmo elo: quem perder lê o selo novo e tenta de novo,
    // senão dois pedidos ao mesmo tempo bifurcariam a corrente e o histórico acusaria uma adulteração que não houve
    for (let tentativa = 0; tentativa < 4; tentativa++) {
      const ult = await db.prepare('SELECT selo FROM priv_auditoria WHERE dono = ? ORDER BY em DESC, rowid DESC LIMIT 1').bind(dono).first<{ selo: string }>()
      const anterior = ult?.selo || 'raiz'
      const id = crypto.randomUUID()
      const posto = await db.prepare('INSERT OR IGNORE INTO priv_auditoria (id, dono, em, tipo, alvo, detalhe, anterior, selo) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id')
        .bind(id, dono, agora, tipo, alvo, detalhe, anterior, await sha([anterior, id, agora, tipo, alvo, detalhe].join('|'))).first<{ id: string }>()
      if (posto) return
    }
  } catch { /* o histórico é um registro, não um porteiro: se falhar, o pedido do autor segue */ }
}

interface Obra { livro: string; bloqueada: number; fins: string; atualizadoEm: number }
const finsDe = (s: string): Partial<Record<FimIA, boolean>> => { try { const o = JSON.parse(s) as Record<string, unknown>; return Object.fromEntries(FINS_IA.filter(f => o[f] === false).map(f => [f, false])) } catch { return {} } }

/**
 * Porteiro das permissões por manuscrito (RNF04): recusa o envio à Estrela quando o autor desligou a Estrela naquele
 * manuscrito ou desligou aquele tipo de análise. Sem linha gravada, vale o padrão: autorizado.
 *
 * Quando o pedido nem diz de que manuscrito é, a resposta depende da conta: quem nunca desligou nada segue (é pedido de
 * aba antiga, e não há tranca para furar); quem desligou alguma coisa é recusado, senão bastaria omitir o manuscrito
 * para passar por cima da própria tranca — e a recusa não seria do serviço, como a Central promete ao autor.
 */
export async function permiteIA(db: Banco, dono: string, livro: unknown, fim: FimIA) {
  const id = typeof livro === 'string' && ID.test(livro) ? livro : ''
  if (!id) {
    const tranca = await db.prepare("SELECT 1 AS x FROM priv_obras WHERE dono = ? AND (bloqueada = 1 OR fins <> '{}') LIMIT 1").bind(dono).first().catch(() => null)
    if (tranca) throw new Recusa(400, 'Este pedido chegou sem dizer de que manuscrito é, e a sua conta tem permissões guardadas por obra. Recarregue a página (Ctrl+F5) e tente de novo.')
    return
  }
  const o = await db.prepare('SELECT bloqueada, fins FROM priv_obras WHERE dono = ? AND livro = ?').bind(dono, id).first<{ bloqueada: number; fins: string }>().catch(() => null)
  if (!o) return
  if (o.bloqueada) throw new Recusa(403, 'A Estrela está desligada neste manuscrito. Para voltar a usá-la aqui, mude as permissões na Central de Privacidade.')
  if (finsDe(o.fins)[fim] === false) throw new Recusa(403, 'Este tipo de análise está desligado neste manuscrito. Mude as permissões na Central de Privacidade para liberá-lo.')
}

/** Nome curto do aparelho, tirado do que o navegador se diz ser. Nada de endereço IP: só o bastante para o autor reconhecer. */
export function aparelhoDe(agente: string | null) {
  const a = agente ?? ''
  const sistema = /Windows/.test(a) ? 'Windows' : /Android/.test(a) ? 'Android' : /iPhone|iPad|iOS/.test(a) ? 'iPhone ou iPad' : /Mac OS X|Macintosh/.test(a) ? 'Mac' : /Linux/.test(a) ? 'Linux' : 'aparelho desconhecido'
  const navegador = /Edg\//.test(a) ? 'Edge' : /OPR\//.test(a) ? 'Opera' : /Firefox\//.test(a) ? 'Firefox' : /Chrome\//.test(a) ? 'Chrome' : /Safari\//.test(a) ? 'Safari' : 'navegador desconhecido'
  return `${navegador} no ${sistema}`
}

/** Anota o aparelho de uma sessão recém-aberta (ou dá notícia dela, quando a conta volta a abrir o app). */
export async function marcarAparelho(db: Banco, hashSessao: string, dono: string, conta: string, agente: string | null) {
  try {
    const agora = Date.now()
    await db.prepare('INSERT INTO priv_aparelhos (hash, dono, conta, apelido, agente, criadoEm, vistoEm) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(hash) DO UPDATE SET vistoEm = excluded.vistoEm')
      .bind(hashSessao, dono, conta, '', aparelhoDe(agente), agora, agora).run()
  } catch { /* o app funciona mesmo sem a lista de aparelhos */ }
}

/** A chave com que o serviço assina os certificados. Sorteada na primeira emissão e guardada no banco do serviço. */
async function chaveDoSelo(db: Banco) {
  const l = await db.prepare('SELECT chave FROM priv_chaves WHERE id = ?').bind('certificados').first<{ chave: string }>()
  if (l) return l.chave
  const nova = hex(crypto.getRandomValues(new Uint8Array(32)).buffer as ArrayBuffer)
  await db.prepare('INSERT INTO priv_chaves (id, chave, criadoEm) VALUES (?, ?, ?) ON CONFLICT(id) DO NOTHING').bind('certificados', nova, Date.now()).run()
  return (await db.prepare('SELECT chave FROM priv_chaves WHERE id = ?').bind('certificados').first<{ chave: string }>())?.chave ?? nova
}
/** Assinatura do emissor sobre os dados do certificado: HMAC-SHA256 com a chave do serviço (não é assinatura de chave pública). */
async function assinar(db: Banco, partes: (string | number)[]) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(await chaveDoSelo(db)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  return hex(await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(partes.join('|'))))
}

export const codigoDe = (num: number) => 'ET-' + String(num).padStart(6, '0')
interface Certificado { num: number; chave: string; livro: string; titulo: string; autor: string; versao: string; hash: string; palavras: number; capitulos: number; obraEm: number; selo: string; criadoEm: number }
const certificadoPublico = (c: Certificado) => ({ codigo: codigoDe(c.num), chave: c.chave, livro: c.livro, titulo: c.titulo, autor: c.autor, versao: c.versao, hash: c.hash, palavras: c.palavras, capitulos: c.capitulos, obraEm: c.obraEm, selo: c.selo, criadoEm: c.criadoEm })

/**
 * Verificação pública de um certificado: atende sem sessão, pela chave impressa no documento, e devolve só o que o próprio
 * certificado já mostra — título, autor, versão, hash e datas. Nunca o conteúdo da obra (RN12).
 */
export async function verificarCertificado(db: Banco, chave: unknown) {
  const k = texto(chave, 80).replace(/\s+/g, '').toLowerCase()
  const c = /^[0-9a-f]{24}$/.test(k) ? await db.prepare('SELECT num, chave, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, criadoEm FROM priv_certificados WHERE chave = ?').bind(k).first<Certificado>() : null
  if (!c) throw new Recusa(404, 'Nenhum certificado foi encontrado com este código. Confira se copiou o código inteiro, como está no documento.')
  const esperado = await assinar(db, [c.chave, c.livro, c.titulo, c.autor, c.versao, c.hash, c.criadoEm])
  const { livro: _l, chave: _c, ...visivel } = certificadoPublico(c)
  return { certificado: visivel, autentico: esperado === c.selo }
}

/** Tudo o que a conta guarda no serviço sai do ar quando ela é excluída. */
export const apagarPrivacidade = (db: Banco, dono: string, conta: string) => [
  db.prepare('DELETE FROM priv_obras WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM priv_auditoria WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM priv_certificados WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM priv_aparelhos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM priv_acessos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM priv_exclusoes WHERE dono = ? OR conta = ?').bind(dono, conta),
]

/** O pedido de exclusão que já venceu, se houver: a conta é apagada no primeiro contato dela com o serviço depois do prazo. */
export const exclusaoVencida = (db: Banco, dono: string) =>
  db.prepare("SELECT efetivaEm FROM priv_exclusoes WHERE dono = ? AND estado = 'pendente' AND efetivaEm <= ?").bind(dono, Date.now()).first<{ efetivaEm: number }>().catch(() => null)

interface Contexto { conta: string; hashSessao: string; agente: string | null }

/** Trata um pedido da Central de Privacidade. `eu` é o dono (conta ou convite) de quem pede, já conferido. */
export async function privacidade(db: Banco, rota: string, eu: string, _adm: boolean, corpo: Record<string, unknown>, ctx: Contexto) {
  const agora = Date.now()
  const livroDe = () => { const id = texto(corpo.livro, 40); if (!ID.test(id)) throw new Recusa(400, 'Manuscrito não reconhecido.'); return id }

  const obras = async () => (await db.prepare('SELECT livro, bloqueada, fins, atualizadoEm FROM priv_obras WHERE dono = ?').bind(eu).all<Obra>()).results.map(o => ({ livro: o.livro, bloqueada: !!o.bloqueada, fins: finsDe(o.fins), atualizadoEm: o.atualizadoEm }))
  const certificados = async (livro = '') => (await (livro
    ? db.prepare('SELECT num, chave, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, criadoEm FROM priv_certificados WHERE dono = ? AND livro = ? ORDER BY criadoEm DESC').bind(eu, livro)
    : db.prepare('SELECT num, chave, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, criadoEm FROM priv_certificados WHERE dono = ? ORDER BY criadoEm DESC LIMIT 200').bind(eu)).all<Certificado>()).results.map(certificadoPublico)
  const aparelhos = async () => (await db.prepare('SELECT a.hash AS hash, a.agente AS agente, a.criadoEm AS criadoEm, a.vistoEm AS vistoEm, s.expira AS expira FROM priv_aparelhos a JOIN sessoes s ON s.hash = a.hash WHERE a.dono = ? AND s.expira > ? ORDER BY a.vistoEm DESC').bind(eu, agora).all<{ hash: string; agente: string; criadoEm: number; vistoEm: number; expira: number }>()).results.map(a => ({ id: a.hash.slice(0, 16), agente: a.agente, criadoEm: a.criadoEm, vistoEm: a.vistoEm, expira: a.expira, atual: a.hash === ctx.hashSessao }))
  // o prazo vencido revoga o acesso administrativo sozinho (RF06)
  const acessos = async () => {
    await db.prepare("UPDATE priv_acessos SET estado = 'revogado', revogadoEm = ? WHERE dono = ? AND estado = 'autorizado' AND expiraEm > 0 AND expiraEm <= ?").bind(agora, eu, agora).run().catch(() => {})
    return (await db.prepare('SELECT id, livro, titulo, admin, justificativa, horas, estado, criadoEm, decididoEm, expiraEm, revogadoEm FROM priv_acessos WHERE dono = ? ORDER BY criadoEm DESC LIMIT 50').bind(eu).all()).results
  }
  const exclusao = async () => (await db.prepare('SELECT pedidoEm, efetivaEm, estado, fechadoEm FROM priv_exclusoes WHERE dono = ?').bind(eu).first<{ pedidoEm: number; efetivaEm: number; estado: string; fechadoEm: number }>()) ?? null
  /** Lê uma página do histórico e confere a corrente de selos dos registros lidos. */
  const historico = async (pagina = 0) => {
    const p = Math.max(0, Math.min(200, Math.floor(Number(pagina) || 0)))
    const [linhas, conta] = await Promise.all([
      db.prepare('SELECT id, em, tipo, alvo, detalhe, anterior, selo FROM priv_auditoria WHERE dono = ? ORDER BY em DESC, rowid DESC LIMIT ? OFFSET ?').bind(eu, POR_PAGINA + 1, p * POR_PAGINA).all<{ id: string; em: number; tipo: string; alvo: string; detalhe: string; anterior: string; selo: string }>(),
      db.prepare('SELECT COUNT(*) AS n FROM priv_auditoria WHERE dono = ?').bind(eu).first<{ n: number }>(),
    ])
    const lidas = linhas.results.slice(0, POR_PAGINA)
    let intacto = true
    for (const l of lidas) if ((await sha([l.anterior, l.id, l.em, l.tipo, l.alvo, l.detalhe].join('|'))) !== l.selo) intacto = false
    for (let i = 0; i + 1 < lidas.length; i++) if (lidas[i].anterior !== lidas[i + 1].selo) intacto = false
    return { registros: lidas.map(l => ({ id: l.id, em: l.em, tipo: l.tipo, alvo: l.alvo, detalhe: l.detalhe })), pagina: p, mais: linhas.results.length > POR_PAGINA, total: conta?.n ?? 0, intacto }
  }

  if (rota === 'estado') return { obras: await obras(), certificados: await certificados(), aparelhos: await aparelhos(), acessos: await acessos(), exclusao: await exclusao(), historico: await historico(0) }
  if (rota === 'historico') return { historico: await historico(Number(corpo.pagina) || 0) }
  if (rota === 'aparelhos') return { aparelhos: await aparelhos() }
  if (rota === 'certificados') return { certificados: await certificados(texto(corpo.livro, 40)) }

  // permissões da Estrela de um manuscrito
  if (rota === 'obra') {
    const livro = livroDe()
    const bloqueada = corpo.bloqueada === true
    const pedido = (corpo.fins ?? {}) as Record<string, unknown>
    const fins = Object.fromEntries(FINS_IA.filter(f => pedido[f] === false).map(f => [f, false]))
    await db.prepare('INSERT INTO priv_obras (dono, livro, bloqueada, fins, atualizadoEm) VALUES (?, ?, ?, ?, ?) ON CONFLICT(dono, livro) DO UPDATE SET bloqueada = excluded.bloqueada, fins = excluded.fins, atualizadoEm = excluded.atualizadoEm')
      .bind(eu, livro, bloqueada ? 1 : 0, JSON.stringify(fins), agora).run()
    const desligados = Object.keys(fins)
    await registrar(db, eu, 'permissao', { alvo: texto(corpo.titulo, 80) || livro, detalhe: bloqueada ? 'Estrela desligada neste manuscrito' : desligados.length ? 'Análises desligadas: ' + desligados.join(', ') : 'Todas as análises autorizadas' })
    return { obras: await obras() }
  }

  // o que a Estrela deixou: as datas de autorização saem, e elas são da conta inteira; o texto nunca foi guardado
  if (rota === 'derivados') {
    await db.prepare("UPDATE uso_ia SET autorizou = '{}', atualizadoEm = ? WHERE dono = ?").bind(agora, eu).run()
    await registrar(db, eu, 'derivados-apagados', { alvo: texto(corpo.titulo, 80), detalhe: 'Datas de autorização de envio apagadas, em toda a conta' })
    return { ok: true }
  }

  // emissão de um certificado: o hash da versão vem calculado pelo navegador; o texto não sobe
  if (rota === 'certificar') {
    const livro = livroDe()
    const titulo = texto(corpo.titulo, 160) || 'Manuscrito sem título'
    const autor = texto(corpo.autor, 120)
    const hash = texto(corpo.hash, 64).toLowerCase()
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new Recusa(400, 'A impressão digital da versão chegou mal formada. Recarregue a página e tente de novo.')
    const palavras = Math.max(0, Math.min(99_999_999, Math.floor(Number(corpo.palavras) || 0)))
    const capitulos = Math.max(0, Math.min(99_999, Math.floor(Number(corpo.capitulos) || 0)))
    const obraEm = Math.max(0, Math.min(agora, Math.floor(Number(corpo.obraEm) || 0)))
    const quantos = (await db.prepare('SELECT COUNT(*) AS n FROM priv_certificados WHERE dono = ? AND livro = ?').bind(eu, livro).first<{ n: number }>())?.n ?? 0
    if (quantos >= 50) throw new Recusa(409, 'Este manuscrito já tem 50 certificados. Fale com a administração se precisar de outro.')
    const igual = await db.prepare('SELECT num FROM priv_certificados WHERE dono = ? AND livro = ? AND hash = ?').bind(eu, livro, hash).first<{ num: number }>()
    if (igual) throw new Recusa(409, `Esta versão já foi certificada: o certificado ${codigoDe(igual.num)} vale para ela. Um certificado novo só faz sentido depois de o manuscrito mudar.`)
    const chave = hex(crypto.getRandomValues(new Uint8Array(12)).buffer as ArrayBuffer)
    const versao = `${quantos + 1}.0`
    const selo = await assinar(db, [chave, livro, titulo, autor, versao, hash, agora])
    await db.prepare('INSERT INTO priv_certificados (chave, dono, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(chave, eu, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, agora).run()
    const c = await db.prepare('SELECT num, chave, livro, titulo, autor, versao, hash, palavras, capitulos, obraEm, selo, criadoEm FROM priv_certificados WHERE chave = ?').bind(chave).first<Certificado>()
    if (!c) throw new Recusa(500, 'O certificado não pôde ser registrado agora. Tente de novo em instantes.')
    await registrar(db, eu, 'certificado', { alvo: titulo, detalhe: `${codigoDe(c.num)} · versão ${versao}` })
    return { certificado: certificadoPublico(c), certificados: await certificados(livro) }
  }

  // o site conta ao serviço o que aconteceu do lado dele (uma exportação, um manuscrito novo)
  if (rota === 'registrar') {
    const tipo = texto(corpo.tipo, 40)
    if (tipo !== 'exportacao' && tipo !== 'manuscrito-novo') throw new Recusa(400, 'Este tipo de registro não vem do site.')
    await registrar(db, eu, tipo, { alvo: texto(corpo.alvo, 80), detalhe: texto(corpo.detalhe, 200), juntarMs: tipo === 'manuscrito-novo' ? 60_000 : 0 })
    return { ok: true }
  }

  // encerrar sessões de longe: uma delas, ou todas menos esta
  if (rota === 'encerrar') {
    const alvo = texto(corpo.id, 32)
    if (corpo.outros === true) {
      await db.batch([
        db.prepare('DELETE FROM sessoes WHERE conta = ? AND hash <> ?').bind(ctx.conta, ctx.hashSessao),
        db.prepare('DELETE FROM priv_aparelhos WHERE dono = ? AND hash <> ?').bind(eu, ctx.hashSessao),
      ])
      await registrar(db, eu, 'aparelho-encerrado', { detalhe: 'Todos os outros aparelhos foram desconectados' })
      return { aparelhos: await aparelhos() }
    }
    const a = /^[0-9a-f]{16}$/.test(alvo) ? await db.prepare('SELECT hash, agente FROM priv_aparelhos WHERE dono = ? AND hash LIKE ?').bind(eu, alvo + '%').first<{ hash: string; agente: string }>() : null
    if (!a) throw new Recusa(404, 'Este aparelho não está mais conectado.')
    if (a.hash === ctx.hashSessao) throw new Recusa(400, 'Este é o aparelho em que você está. Para sair dele, use "Sair" em Minha conta.')
    await db.batch([db.prepare('DELETE FROM sessoes WHERE hash = ?').bind(a.hash), db.prepare('DELETE FROM priv_aparelhos WHERE hash = ?').bind(a.hash)])
    await registrar(db, eu, 'aparelho-encerrado', { alvo: a.agente, detalhe: 'Sessão encerrada pelo autor' })
    return { aparelhos: await aparelhos() }
  }

  // o dono da obra decide o pedido de acesso administrativo
  if (rota === 'acesso') {
    const id = texto(corpo.id, 60)
    const p = await db.prepare("SELECT id, titulo, admin, horas FROM priv_acessos WHERE dono = ? AND id = ? AND estado = 'pendente'").bind(eu, id).first<{ id: string; titulo: string; admin: string; horas: number }>()
    if (!p) throw new Recusa(404, 'Este pedido não está mais aberto.')
    const autorizar = corpo.autorizar === true
    await db.prepare('UPDATE priv_acessos SET estado = ?, decididoEm = ?, expiraEm = ? WHERE id = ?').bind(autorizar ? 'autorizado' : 'negado', agora, autorizar ? agora + p.horas * 3_600_000 : 0, id).run()
    await registrar(db, eu, 'acesso-admin', { alvo: p.titulo, detalhe: `${autorizar ? 'Autorizado' : 'Negado'} para ${p.admin}${autorizar ? `, por ${p.horas} h` : ''}` })
    return { acessos: await acessos() }
  }
  if (rota === 'revogar-acesso') {
    const id = texto(corpo.id, 60)
    const feito = await db.prepare("UPDATE priv_acessos SET estado = 'revogado', revogadoEm = ? WHERE dono = ? AND id = ? AND estado = 'autorizado' RETURNING titulo").bind(agora, eu, id).first<{ titulo: string }>()
    if (!feito) throw new Recusa(404, 'Este acesso já não está valendo.')
    await registrar(db, eu, 'acesso-admin', { alvo: feito.titulo, detalhe: 'Autorização revogada pelo autor' })
    return { acessos: await acessos() }
  }

  // leva os seus dados: tudo o que o serviço guarda desta conta, em um arquivo só (os livros vão no backup da estante)
  if (rota === 'exportar') {
    // a área da Central fica fora do limitador por IP; esta rota lê a conta inteira, então guarda o próprio compasso
    const ultima = await db.prepare("SELECT em FROM priv_auditoria WHERE dono = ? AND tipo = 'dados-exportados' ORDER BY em DESC LIMIT 1").bind(eu).first<{ em: number }>().catch(() => null)
    if (ultima && agora - ultima.em < 60_000) throw new Recusa(429, 'A cópia dos seus dados acabou de ser gerada. Espere um minuto para pedir outra.')
    const uma = async <T>(sql: string, ...v: unknown[]) => (await db.prepare(sql).bind(...v).all<T>().catch(() => ({ results: [] as T[] }))).results
    const dados = {
      geradoEm: agora,
      conta: await db.prepare('SELECT email, nome, criadoEm FROM contas WHERE id = ?').bind(ctx.conta).first().catch(() => null),
      termos: await uma('SELECT versao, em FROM aceites WHERE conta = ?', ctx.conta),
      perfil: await db.prepare('SELECT pseudonimo, bio FROM perfis WHERE dono = ?').bind(eu).first().catch(() => null),
      portal: await uma('SELECT id, titulo, texto, livro, capitulo, criadoEm FROM trechos WHERE dono = ?', eu),
      comunidade: { publicacoes: await uma('SELECT id, texto, criadoEm, editadoEm FROM com_posts WHERE dono = ?', eu), comentarios: await uma('SELECT id, post, texto, criadoEm FROM com_comentarios WHERE dono = ?', eu) },
      catalogo: { estante: await uma('SELECT livro, obra, estado, em FROM cat_estante WHERE dono = ?', eu), correcoesPedidas: await uma('SELECT livro, campos, nota, estado, motivo, criadoEm FROM cat_correcoes WHERE dono = ?', eu), avisos: await uma('SELECT livro, tipo, texto, em, lidoEm FROM cat_avisos WHERE dono = ?', eu), notas: await uma('SELECT obra, nota, em FROM cat_notas WHERE dono = ?', eu), resenhas: await uma('SELECT id, obra, texto, criadoEm FROM cat_resenhas WHERE dono = ?', eu) },
      penas: await db.prepare('SELECT palavras, analises, atualizadoEm FROM penas_resumo WHERE dono = ?').bind(eu).first().catch(() => null),
      conquistas: await uma('SELECT id, em FROM penas_conquistas WHERE dono = ?', eu),
      feed: { ajustes: await db.prepare('SELECT ligado, publico, titulos, grupos, em FROM feed_ajustes WHERE dono = ?').bind(eu).first().catch(() => null), publicacoes: await uma('SELECT tipo, detalhe, titulo, em FROM feed_eventos WHERE dono = ? AND apagado = 0 ORDER BY em DESC', eu), curtidas: await uma('SELECT evento, em FROM feed_curtidas WHERE dono = ?', eu), comentarios: await uma('SELECT evento, texto, criadoEm FROM feed_comentarios WHERE dono = ?', eu) },
      leitoresBeta: {
        salas: await uma('SELECT id, titulo, nome, mensagem, termo, prazo, versao, encerradaEm, criadaEm FROM beta_salas WHERE dono = ?', eu),
        leitores: await uma('SELECT l.sala, l.nome, l.email, l.criadoEm, l.aceitoEm, l.ultimoEm, l.revogadoEm FROM beta_leitores l JOIN beta_salas s ON s.id = l.sala WHERE s.dono = ?', eu),
        comentariosRecebidos: await uma('SELECT c.sala, c.versao, c.capTitulo, c.trecho, c.categoria, c.texto, c.estado, c.resposta, c.criadoEm FROM beta_comentarios c JOIN beta_salas s ON s.id = c.sala WHERE s.dono = ?', eu),
        leiturasMinhas: await uma('SELECT s.titulo, s.nome, l.criadoEm, l.aceitoEm, l.ultimoEm, l.lidos FROM beta_leitores l JOIN beta_salas s ON s.id = l.sala WHERE l.dono = ?', eu),
        comentariosFeitos: await uma('SELECT c.versao, c.capTitulo, c.trecho, c.categoria, c.texto, c.resposta, c.criadoEm FROM beta_comentarios c JOIN beta_leitores l ON l.id = c.leitor WHERE l.dono = ?', eu),
        questionarios: await uma('SELECT q.sala, q.capTitulo, q.titulo, q.perguntas, q.aberto, q.criadoEm FROM beta_questionarios q JOIN beta_salas s ON s.id = q.sala WHERE s.dono = ?', eu),
        respostasRecebidas: await uma('SELECT q.titulo, l.nome, r.versao, r.respostas, r.em FROM beta_respostas r JOIN beta_questionarios q ON q.id = r.questionario JOIN beta_leitores l ON l.id = r.leitor JOIN beta_salas s ON s.id = r.sala WHERE s.dono = ?', eu),
        notasRecebidas: await uma('SELECT n.sala, l.nome, n.versao, n.capTitulo, n.nota, n.em FROM beta_notas n JOIN beta_leitores l ON l.id = n.leitor JOIN beta_salas s ON s.id = n.sala WHERE s.dono = ?', eu),
        respostasFeitas: await uma('SELECT q.titulo, q.perguntas, r.respostas, r.em FROM beta_respostas r JOIN beta_questionarios q ON q.id = r.questionario JOIN beta_leitores l ON l.id = r.leitor WHERE l.dono = ?', eu),
        notasFeitas: await uma('SELECT n.versao, n.capTitulo, n.nota, n.em FROM beta_notas n JOIN beta_leitores l ON l.id = n.leitor WHERE l.dono = ?', eu),
        historicoDosComentarios: await uma('SELECT h.sala, h.comentario, h.tipo, h.valor, h.em FROM beta_historico h JOIN beta_salas s ON s.id = h.sala WHERE s.dono = ? ORDER BY h.em', eu),
      },
      certificados: await certificados(),
      permissoesDaEstrela: await obras(),
      aparelhos: await aparelhos(),
      acessosAdministrativos: await acessos(),
      historico: await uma('SELECT em, tipo, alvo, detalhe, selo FROM priv_auditoria WHERE dono = ? ORDER BY em DESC LIMIT 2000', eu),
      naNuvem: { livros: await uma('SELECT id, rev, partes, apagado, atualizadoEm FROM sinc_livros WHERE dono = ?', eu) },
    }
    await registrar(db, eu, 'dados-exportados', { detalhe: 'Cópia dos dados da conta baixada pelo autor' })
    return { dados }
  }

  // exclusão definitiva: o pedido fica aberto por alguns dias e pode ser cancelado nesse prazo
  if (rota === 'excluir-pedir') {
    const ja = await exclusao()
    if (ja?.estado === 'pendente') return { exclusao: ja }
    const efetivaEm = agora + EXCLUSAO_DIAS * 86_400_000
    await db.prepare("INSERT INTO priv_exclusoes (dono, conta, pedidoEm, efetivaEm, estado, fechadoEm) VALUES (?, ?, ?, ?, 'pendente', 0) ON CONFLICT(dono) DO UPDATE SET conta = excluded.conta, pedidoEm = excluded.pedidoEm, efetivaEm = excluded.efetivaEm, estado = 'pendente', fechadoEm = 0")
      .bind(eu, ctx.conta, agora, efetivaEm).run()
    await registrar(db, eu, 'exclusao-pedida', { detalhe: `A conta será apagada a partir de ${new Date(efetivaEm).toISOString().slice(0, 10)}` })
    return { exclusao: await exclusao() }
  }
  if (rota === 'excluir-cancelar') {
    const feito = await db.prepare("UPDATE priv_exclusoes SET estado = 'cancelada', fechadoEm = ? WHERE dono = ? AND estado = 'pendente' RETURNING dono").bind(agora, eu).first()
    if (!feito) throw new Recusa(404, 'Não há pedido de exclusão aberto nesta conta.')
    await registrar(db, eu, 'exclusao-cancelada', { detalhe: 'O autor desistiu de excluir a conta' })
    return { exclusao: await exclusao() }
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

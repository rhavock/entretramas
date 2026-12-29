// Contas dos autores: cadastro com e-mail e senha, sessões e exclusão. A senha nunca é guardada: fica só o resultado
// de PBKDF2-SHA256 com sal próprio de cada conta. A sessão é um código sorteado; no banco fica só o SHA-256 dele.
// Cada conta tem um "dono": é a chave do que ela guarda no Portal e na nuvem. Quem se cadastra com um convite ainda
// livre herda o rótulo do convite como dono (e, com ele, o que já tinha publicado ou guardado).
import { apagarSinc } from './sinc'
import { apagarPenas } from './penas'
import { apagarFeed } from './feed'
import { apagarBeta } from './beta'
import { apagarCatalogo } from './catalogo'
import { apagarComunidade } from './comunidade'
import { Recusa, type Banco } from './portal'
import { aparelhoDe, apagarPrivacidade, exclusaoVencida, marcarAparelho, registrar } from './privacidade'
import { ehAdmin, limparCodigo, sortear } from './admin'

/** o máximo que a plataforma do serviço aceita para PBKDF2 */
const VOLTAS = 100_000
const SESSAO_DIAS = 90
const SENHA_MIN = 8
/** depois de tantas senhas erradas para o mesmo e-mail, a entrada fica suspensa por um tempo */
const MAX_ERROS = 8
const ESPERA = 15 * 60_000
/** convites que cada conta pode dar a outras pessoas */
export const CONVITES_POR_CONTA = 5
/** marca dos convites dados por uma pessoa, para separá-los dos que saem do painel de administração */
const MARCA_PESSOAL = 'Convite pessoal'

/** pedidos de IA por dia para contas sem convite */
export const IA_POR_DIA = 40

const hex = (b: ArrayBuffer | Uint8Array) => Array.from(b instanceof Uint8Array ? b : new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
const deHex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], x => parseInt(x, 16))
const sha = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))
const sorteio = (n: number) => hex(crypto.getRandomValues(new Uint8Array(n)))

async function derivar(senha: string, sal: string, voltas: number) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveBits'])
  return hex(await crypto.subtle.deriveBits({ name: 'PBKDF2', salt: deHex(sal), iterations: voltas, hash: 'SHA-256' }, base, 256))
}
/** compara sem parar no primeiro caractere diferente */
const iguais = (a: string, b: string) => { let d = a.length ^ b.length; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0); return d === 0 }

/** versão em vigor dos Termos e condições: a mesma data que o site mostra. Ao mudar os termos, muda aqui e no site. */
export const TERMOS_VERSAO = '2026-12-15b'

interface Conta { id: string; email: string; nome: string; dono: string; sal: string; hash: string; voltas: number; criadoEm: number }
export interface Quem { conta: string; dono: string; email: string; convidado: boolean }

const emailDe = (v: unknown) => { const e = String(v ?? '').trim().toLowerCase(); return e.length <= 200 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : '' }
const senhaDe = (v: unknown) => { const s = typeof v === 'string' ? v : ''; if (s.length < SENHA_MIN) throw new Recusa(400, `A senha precisa de pelo menos ${SENHA_MIN} caracteres.`); if (s.length > 200) throw new Recusa(400, 'A senha é longa demais.'); return s }
const convidado = (dono: string) => !dono.startsWith('conta:')
const publicoDe = (c: Conta, admin: boolean, aceite: boolean) => ({ aceite, email: c.email, nome: c.nome, convidado: convidado(c.dono), rotulo: convidado(c.dono) ? c.dono : '', criadoEm: c.criadoEm, ...(admin ? { admin: true } : {}) })

async function abrirSessao(db: Banco, conta: string, dono: string, agente: string | null) {
  const sessao = sorteio(32), agora = Date.now(), h = await sha(sessao)
  await db.batch([
    db.prepare('DELETE FROM sessoes WHERE expira < ?').bind(agora),
    db.prepare('INSERT INTO sessoes (hash, conta, criadoEm, expira) VALUES (?, ?, ?, ?)').bind(h, conta, agora, agora + SESSAO_DIAS * 86_400_000),
  ])
  // o aparelho entra na lista da Central de Privacidade, para o autor reconhecê-lo e poder encerrá-lo de longe
  await marcarAparelho(db, h, dono, conta, agente)
  return sessao
}

/** Tira do serviço tudo o que uma conta guardou. Serve à exclusão imediata e à que vem do pedido com prazo. */
export const apagarConta = (db: Banco, conta: string, dono: string) => [
  db.prepare('DELETE FROM comentarios WHERE trecho IN (SELECT id FROM trechos WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM brilhos WHERE trecho IN (SELECT id FROM trechos WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM trechos_salvos WHERE trecho IN (SELECT id FROM trechos WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM trechos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM trechos_salvos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM perfil_projetos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM perfil_ocultas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM perfil_capas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cen_proprios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cen_radio WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM prefs_conta WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM perfil_destaque WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM com_seguidores WHERE quem = ? OR segue = ?').bind(dono, dono),
  db.prepare('DELETE FROM com_bloqueios WHERE dono = ? OR bloqueado = ?').bind(dono, dono),
  db.prepare('DELETE FROM comentarios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM brilhos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM perfis WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM nuvem_partes WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM nuvem_copias WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM uso WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM uso_ia WHERE dono = ?').bind(dono),
  ...apagarSinc(db, dono),
  ...apagarPenas(db, dono),
  ...apagarFeed(db, dono),
  ...apagarBeta(db, dono),
  ...apagarComunidade(db, dono),
  ...apagarCatalogo(db, dono),
  ...apagarPrivacidade(db, dono, conta),
  db.prepare('DELETE FROM sessoes WHERE conta = ?').bind(conta),
  db.prepare('DELETE FROM aceites WHERE conta = ?').bind(conta),
  db.prepare('DELETE FROM contas WHERE id = ?').bind(conta),
]

/**
 * Pedido de exclusão com prazo já vencido: a conta é apagada aqui, no primeiro contato dela com o serviço depois da data.
 * O Worker não tem relógio próprio, então é este encontro que cumpre o prazo.
 */
async function cumprirExclusao(db: Banco, conta: string, dono: string) {
  if (!(await exclusaoVencida(db, dono))) return
  await db.batch(apagarConta(db, conta, dono))
  throw new Recusa(410, 'Esta conta foi apagada, conforme o pedido de exclusão definitiva que você fez. Os livros guardados neste navegador continuam aqui.')
}

/** De quem é esta sessão? Devolve null quando ela não existe ou venceu. */
export async function quemE(db: Banco, sessao: string | null): Promise<Quem | null> {
  if (!sessao || !/^[0-9a-f]{64}$/.test(sessao)) return null
  const l = await db.prepare('SELECT c.id AS id, c.dono AS dono, c.email AS email FROM sessoes s JOIN contas c ON c.id = s.conta WHERE s.hash = ? AND s.expira > ?').bind(await sha(sessao), Date.now()).first<{ id: string; dono: string; email: string }>()
  return l ? { conta: l.id, dono: l.dono, email: l.email, convidado: convidado(l.dono) } : null
}

/** Conta um pedido de IA no dia de uma conta sem convite; recusa quando passa do limite. */
/**
 * Põe uma senha nova na conta e encerra todas as sessões dela. Usada pela própria pessoa (rota "senha")
 * e pelo painel de administração, quando alguém perde a senha e precisa de uma provisória para entrar.
 */
export async function trocarSenha(db: Banco, conta: string, nova: string) {
  const sal = sorteio(16)
  await db.batch([
    db.prepare('UPDATE contas SET sal = ?, hash = ?, voltas = ? WHERE id = ?').bind(sal, await derivar(nova, sal, VOLTAS), VOLTAS, conta),
    db.prepare('DELETE FROM sessoes WHERE conta = ?').bind(conta),
  ])
}

/** Senha provisória fácil de ditar: três blocos de quatro, sem letras que se confundem. */
export function senhaProvisoria() {
  const letras = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
  const bloco = () => Array.from(crypto.getRandomValues(new Uint8Array(4)), b => letras[b % letras.length]).join('')
  return `${bloco()}-${bloco()}-${bloco()}`
}

/** consultas de palavra por dia: bem mais leves que uma análise, têm conta própria para não gastar os pedidos dela */
export const PALAVRAS_POR_DIA = 150
export async function contarPalavra(db: Banco, dono: string) {
  const dia = new Date().toISOString().slice(0, 10) + ':palavra'
  const l = await db.prepare('INSERT INTO uso (dono, dia, n) VALUES (?, ?, 1) ON CONFLICT(dono, dia) DO UPDATE SET n = n + 1 RETURNING n').bind(dono, dia).first<{ n: number }>()
  if ((l?.n ?? 0) > PALAVRAS_POR_DIA) throw new Recusa(429, `Você chegou ao limite de ${PALAVRAS_POR_DIA} consultas à Strella por dia. Os sinônimos da biblioteca continuam disponíveis.`)
}
export async function contarIA(db: Banco, dono: string) {
  const dia = new Date().toISOString().slice(0, 10)
  const l = await db.prepare('INSERT INTO uso (dono, dia, n) VALUES (?, ?, 1) ON CONFLICT(dono, dia) DO UPDATE SET n = n + 1 RETURNING n').bind(dono, dia).first<{ n: number }>()
  if ((l?.n ?? 0) > IA_POR_DIA) throw new Recusa(429, `Você chegou ao limite de ${IA_POR_DIA} pedidos à Strella por dia. Amanhã ele se renova.`)
}

/**
 * Trata um pedido de conta. `sessao` é o código enviado pelo navegador (se houver); `rotuloDe` confere um convite e
 * devolve o rótulo dele.
 */
export async function conta(db: Banco, rota: string, sessao: string | null, corpo: Record<string, unknown>, rotuloDe: (codigo: unknown) => string | undefined, admins?: string, agente: string | null = null) {
  // a conta vai sempre com a informação de se já aceitou a versão em vigor dos termos
  const publico = async (c: Conta) => publicoDe(c, ehAdmin(admins, c.email), !!(await db.prepare('SELECT 1 AS x FROM aceites WHERE conta = ? AND versao = ?').bind(c.id, TERMOS_VERSAO).first()))
  const aceitar = (id: string, quando: number) => db.prepare('INSERT OR IGNORE INTO aceites (conta, versao, em) VALUES (?, ?, ?)').bind(id, TERMOS_VERSAO, quando)
  const conferirTermos = () => { if (corpo.termos !== TERMOS_VERSAO) throw new Recusa(400, typeof corpo.termos === 'string' && corpo.termos ? 'Os Termos e condições foram atualizados. Recarregue a página para ler a versão em vigor.' : 'Para continuar, é preciso concordar com os Termos e condições. Se a caixa não aparece, recarregue a página.') }
  const agora = Date.now()

  if (rota === 'criar') {
    const email = emailDe(corpo.email), nome = String(corpo.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!email) throw new Recusa(400, 'Informe um e-mail válido.')
    if (!nome) throw new Recusa(400, 'Informe o seu nome.')
    const senha = senhaDe(corpo.senha)
    conferirTermos()
    if (await db.prepare('SELECT 1 AS x FROM contas WHERE email = ?').bind(email).first()) throw new Recusa(409, 'Já existe uma conta com este e-mail. Use "Entrar".')
    const id = crypto.randomUUID()
    // o cadastro é só por convite, e cada convite vale para uma conta: ela herda o rótulo dele como dono
    const codigo = limparCodigo(corpo.convite)
    if (!codigo) throw new Recusa(401, 'O cadastro é só por convite. Informe o código que você recebeu.')
    let dono: string
    const antigo = rotuloDe(codigo)
    if (antigo !== undefined) {
      if (await db.prepare('SELECT 1 AS x FROM contas WHERE dono = ?').bind(antigo).first()) throw new Recusa(409, 'Este convite já foi usado por outra conta. Se a conta é sua, use "Entrar".')
      dono = antigo
    } else {
      const c = await db.prepare('UPDATE convites SET usadoEm = ?, conta = ? WHERE codigo = ? AND usadoEm = 0 AND revogadoEm = 0 RETURNING rotulo').bind(agora, id, codigo).first<{ rotulo: string }>()
      if (!c) throw new Recusa(401, 'Este código de convite não vale: não foi reconhecido, já foi usado ou foi cancelado. Confira se digitou como recebeu.')
      dono = c.rotulo
    }
    const sal = sorteio(16)
    await db.prepare('INSERT INTO contas (id, email, nome, dono, sal, hash, voltas, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(id, email, nome, dono, sal, await derivar(senha, sal, VOLTAS), VOLTAS, agora).run()
    await aceitar(id, agora).run()
    await registrar(db, dono, 'conta-criada', { alvo: email, detalhe: 'Conta criada com convite' })
    return { sessao: await abrirSessao(db, id, dono, agente), conta: await publico({ id, email, nome, dono, sal: '', hash: '', voltas: VOLTAS, criadoEm: agora }) }
  }

  if (rota === 'entrar') {
    const email = emailDe(corpo.email), senha = typeof corpo.senha === 'string' ? corpo.senha.slice(0, 200) : ''
    const recusa = new Recusa(401, 'E-mail ou senha incorretos.')
    if (!email || !senha) throw recusa
    const t = await db.prepare('SELECT n, ate FROM tentativas WHERE chave = ?').bind(email).first<{ n: number; ate: number }>()
    if (t && t.n >= MAX_ERROS && t.ate > agora) throw new Recusa(429, 'Muitas tentativas com este e-mail. Aguarde alguns minutos e tente de novo.')
    const c = await db.prepare('SELECT id, email, nome, dono, sal, hash, voltas, criadoEm FROM contas WHERE email = ?').bind(email).first<Conta>()
    // sem conta, o cálculo é feito do mesmo jeito, para a resposta levar o mesmo tempo
    const certo = iguais(await derivar(senha, c?.sal ?? '00000000000000000000000000000000', c?.voltas ?? VOLTAS), c?.hash ?? '')
    if (!c || !certo) {
      await db.prepare('INSERT INTO tentativas (chave, n, ate) VALUES (?, 1, ?) ON CONFLICT(chave) DO UPDATE SET n = CASE WHEN ate > ? THEN n + 1 ELSE 1 END, ate = ?').bind(email, agora + ESPERA, agora, agora + ESPERA).run()
      // a tentativa fica no histórico de quem existe: é assim que o autor fica sabendo que tentaram entrar
      if (c) await registrar(db, c.dono, 'acesso-negado', { alvo: aparelhoDe(agente), detalhe: 'Senha incorreta' })
      throw recusa
    }
    await db.prepare('DELETE FROM tentativas WHERE chave = ?').bind(email).run()
    await cumprirExclusao(db, c.id, c.dono)
    await registrar(db, c.dono, 'acesso', { alvo: aparelhoDe(agente), detalhe: 'Entrada com e-mail e senha' })
    return { sessao: await abrirSessao(db, c.id, c.dono, agente), conta: await publico(c) }
  }

  // daqui em diante, só com sessão válida
  const eu = await quemE(db, sessao)
  if (!eu) throw new Recusa(401, 'Sua sessão terminou. Entre de novo com e-mail e senha.')
  const minha = async () => (await db.prepare('SELECT id, email, nome, dono, sal, hash, voltas, criadoEm FROM contas WHERE id = ?').bind(eu.conta).first<Conta>())!
  const confere = async (c: Conta, senha: unknown) => { if (typeof senha !== 'string' || !iguais(await derivar(senha.slice(0, 200), c.sal, c.voltas), c.hash)) throw new Recusa(403, 'A senha atual não confere.') }

  if (rota === 'eu') {
    await cumprirExclusao(db, eu.conta, eu.dono)
    // a volta ao app renova a data em que este aparelho foi visto
    if (sessao) await marcarAparelho(db, await sha(sessao), eu.dono, eu.conta, agente)
    return { conta: await publico(await minha()) }
  }

  // aceite dos Termos e condições por quem já tinha conta (ou quando sai uma versão nova)
  if (rota === 'aceitar') { conferirTermos(); await aceitar(eu.conta, agora).run(); return { conta: await publico(await minha()) } }

  // Os convites que esta conta tem para dar. Cada pessoa pode chamar outras cinco para a oficina;
  // o código sai daqui e quem convida entrega como quiser (o serviço não manda nada por e-mail).
  if (rota === 'convites' || rota === 'convidar') {
    const meus = () => db
      .prepare(`SELECT c.codigo, c.criadoEm, c.usadoEm, a.nome AS quem FROM convites c LEFT JOIN contas a ON a.id = c.conta
                WHERE c.criadoPor = ? AND c.revogadoEm = 0 AND c.nota LIKE '${MARCA_PESSOAL}%' ORDER BY c.criadoEm`)
      .bind(eu.email).all<{ codigo: string; criadoEm: number; usadoEm: number; quem: string | null }>()
    if (rota === 'convidar') {
      const antes = await meus()
      if (antes.results.length >= CONVITES_POR_CONTA) throw new Recusa(409, `Você já criou os seus ${CONVITES_POR_CONTA} convites.`)
      const c = await minha()
      await db.prepare('INSERT INTO convites (codigo, rotulo, nota, criadoPor, criadoEm) VALUES (?, ?, ?, ?, ?)')
        .bind(sortear(12), 'Convite ' + sortear(6), `${MARCA_PESSOAL} de ${c.nome}`, eu.email, agora).run()
    }
    return { convites: (await meus()).results, limite: CONVITES_POR_CONTA }
  }

  if (rota === 'sair') { await db.prepare('DELETE FROM sessoes WHERE hash = ?').bind(await sha(sessao!)).run(); return { ok: true } }

  if (rota === 'nome') {
    const nome = String(corpo.nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 80)
    if (!nome) throw new Recusa(400, 'Informe o seu nome.')
    await db.prepare('UPDATE contas SET nome = ? WHERE id = ?').bind(nome, eu.conta).run()
    return { conta: await publico(await minha()) }
  }

  if (rota === 'senha') {
    const c = await minha()
    await confere(c, corpo.atual)
    const nova = senhaDe(corpo.nova), sal = sorteio(16)
    // a senha nova encerra as sessões dos outros aparelhos
    await db.batch([
      db.prepare('UPDATE contas SET sal = ?, hash = ?, voltas = ? WHERE id = ?').bind(sal, await derivar(nova, sal, VOLTAS), VOLTAS, c.id),
      db.prepare('DELETE FROM sessoes WHERE conta = ? AND hash <> ?').bind(c.id, await sha(sessao!)),
      db.prepare('DELETE FROM priv_aparelhos WHERE dono = ? AND hash <> ?').bind(c.dono, await sha(sessao!)),
    ])
    await registrar(db, c.dono, 'senha-trocada', { alvo: aparelhoDe(agente), detalhe: 'Os outros aparelhos foram desconectados' })
    return { ok: true }
  }

  if (rota === 'excluir') {
    const c = await minha()
    await confere(c, corpo.senha)
    // sai tudo o que a conta guardou no serviço: Portal, cópia na nuvem, sessões e a própria conta
    await db.batch(apagarConta(db, c.id, c.dono))
    return { ok: true }
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

// Convites e painel de administração. O cadastro só acontece com um convite: cada código vale para uma conta.
// Os códigos criados no painel ficam no banco; os do começo do teste fechado continuam no segredo CONVITES do serviço.
// Só as contas cujo e-mail está no segredo ADMINS abrem o painel.
import { Recusa, type Banco } from './portal'
import { senhaProvisoria, trocarSenha } from './conta'
import { registrar } from './privacidade'
import { fila, moderar } from './moderacao'

const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789' // sem 0/O, 1/I/L: códigos fáceis de ditar
export const sortear = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => LETRAS[b % LETRAS.length]).join('')
export const limparCodigo = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 60)
export const ehAdmin = (admins: string | undefined, email: string) => !!email && (admins ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean).includes(email.toLowerCase())

/** Um código ainda pode virar conta? Serve à tela de cadastro, antes de a pessoa preencher o resto. */
export async function conviteLivre(db: Banco, legado: (c: unknown) => string | undefined, codigo: unknown) {
  const c = limparCodigo(codigo)
  if (!c) return false
  const rotulo = legado(c)
  if (rotulo !== undefined) return !(await db.prepare('SELECT 1 AS x FROM contas WHERE dono = ?').bind(rotulo).first())
  return !!(await db.prepare('SELECT 1 AS x FROM convites WHERE codigo = ? AND usadoEm = 0 AND revogadoEm = 0').bind(c).first())
}

/** Trata um pedido do painel. `eu` é o e-mail de quem pede, já conferido como administrador. */
export async function admin(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>, legado: Record<string, string>, termos = '') {
  const agora = Date.now()
  const ver = async () => {
    const [convites, contas] = await Promise.all([
      db.prepare('SELECT c.codigo, c.rotulo, c.nota, c.criadoPor, c.criadoEm, c.revogadoEm, c.usadoEm, a.nome AS nome, a.email AS email FROM convites c LEFT JOIN contas a ON a.id = c.conta ORDER BY c.criadoEm DESC, c.codigo').all<Record<string, unknown>>(),
      db.prepare(`SELECT c.nome, c.email, c.dono, c.criadoEm,
        (SELECT MAX(s.criadoEm) FROM sessoes s WHERE s.conta = c.id) AS entrada,
        (SELECT COUNT(*) FROM sinc_livros l WHERE l.dono = c.dono AND l.apagado = 0) AS livros,
        (SELECT MAX(l.atualizadoEm) FROM sinc_livros l WHERE l.dono = c.dono) AS nuvem,
        (SELECT p.palavras FROM penas_resumo p WHERE p.dono = c.dono) AS palavras,
        (SELECT f.pseudonimo FROM perfis f WHERE f.dono = c.dono) AS autor,
        (SELECT COUNT(*) FROM com_posts o WHERE o.dono = c.dono) AS publicacoes,
        (SELECT COUNT(*) FROM com_comentarios m WHERE m.dono = c.dono) AS comentarios,
        (SELECT COUNT(*) FROM trechos t WHERE t.dono = c.dono) AS trechos,
        (SELECT MAX(a.em) FROM aceites a WHERE a.conta = c.id AND a.versao = ?) AS aceite,
        (SELECT u.desligada FROM uso_ia u WHERE u.dono = c.dono) AS strellaDesligada
        FROM contas c ORDER BY c.criadoEm DESC`).bind(termos).all<{ autor: string | null; publicacoes: number; comentarios: number; trechos: number; aceite: number | null; strellaDesligada: number | null; nome: string; email: string; dono: string; criadoEm: number; entrada: number | null; livros: number; nuvem: number | null; palavras: number | null }>(),
    ])
    const porDono = new Map(contas.results.map(c => [c.dono, c]))
    return {
      convites: convites.results,
      // convites antigos: o código não sai do serviço; aparece só o rótulo e quem o usou
      antigos: Object.values(legado).map(rotulo => { const c = porDono.get(rotulo); return { rotulo, nome: c?.nome ?? null, email: c?.email ?? null, usadoEm: c?.criadoEm ?? 0 } }),
      contas: contas.results.map(c => ({ ...c, voce: c.email === eu, origem: c.dono.startsWith('conta:') ? 'sem convite (cadastro antigo)' : c.dono })),
    }
  }

  if (rota === 'ver') return { ...(await ver()), moderacao: await fila(db) }

  // Moderação da área social. O administrador oculta conteúdo e suspende perfis; o texto e a autoria não mudam, e
  // nada aqui alcança manuscrito, capítulo, ficha, mapa ou rascunho de ninguém (notas 1 e 3 da seção 9 da US).
  if (['ocultar', 'mostrar', 'suspender', 'liberar', 'arquivar'].includes(rota)) {
    await moderar(db, rota, eu, corpo)
    return { ...(await ver()), moderacao: await fila(db) }
  }

  if (rota === 'criar') {
    const nota = String(corpo.nota ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
    const quantos = Math.min(20, Math.max(1, Number.isInteger(corpo.quantos) ? (corpo.quantos as number) : 1))
    const total = await db.prepare('SELECT COUNT(*) AS n FROM convites').first<{ n: number }>()
    if ((total?.n ?? 0) + quantos > 5000) throw new Recusa(413, 'Há convites demais guardados. Fale com quem cuida do serviço.')
    await db.batch(Array.from({ length: quantos }, (_, i) =>
      db.prepare('INSERT INTO convites (codigo, rotulo, nota, criadoPor, criadoEm) VALUES (?, ?, ?, ?, ?)').bind(sortear(12), 'Convite ' + sortear(6), quantos > 1 && nota ? `${nota} (${i + 1})` : nota, eu, agora)))
    return ver()
  }

  if (rota === 'revogar' || rota === 'reativar') {
    const codigo = limparCodigo(corpo.codigo)
    const feito = await db.prepare('UPDATE convites SET revogadoEm = ? WHERE codigo = ? AND usadoEm = 0 RETURNING codigo').bind(rota === 'revogar' ? agora : 0, codigo).first()
    if (!feito) throw new Recusa(409, 'Este convite já virou conta (ou não existe): não dá para cancelá-lo.')
    return ver()
  }

  // Alguém perdeu a senha: o painel põe uma provisória, que aparece uma vez só para o administrador entregar à pessoa.
  // Todas as sessões daquela conta caem; o texto dos livros não é tocado.
  if (rota === 'senha') {
    const email = String(corpo.email ?? '').trim().toLowerCase()
    const c = await db.prepare('SELECT id, dono, nome, email FROM contas WHERE email = ?').bind(email).first<{ id: string; dono: string; nome: string; email: string }>()
    if (!c) throw new Recusa(404, 'Não há conta com esse e-mail.')
    const senha = senhaProvisoria()
    await trocarSenha(db, c.id, senha)
    // a pessoa vê no histórico dela que a troca não partiu dela, e de quem partiu
    await registrar(db, c.dono, 'senha-provisoria', { alvo: eu, detalhe: 'Senha provisória; todos os aparelhos foram desconectados' })
    return { senha, nome: c.nome, email: c.email }
  }

  if (rota === 'nota') {
    const nota = String(corpo.nota ?? '').replace(/\s+/g, ' ').trim().slice(0, 120)
    await db.prepare('UPDATE convites SET nota = ? WHERE codigo = ?').bind(nota, limparCodigo(corpo.codigo)).run()
    return ver()
  }

  // RF06: nem administração nem colaboradores têm acesso solto às obras. Quando um atendimento técnico precisa olhar um
  // manuscrito, o pedido fica registrado com justificativa e prazo, e só o dono da obra pode autorizá-lo.
  if (rota === 'acesso-pedir') {
    const email = String(corpo.email ?? '').trim().toLowerCase()
    const justificativa = String(corpo.justificativa ?? '').replace(/\s+/g, ' ').trim().slice(0, 300)
    const horas = Math.max(1, Math.min(72, Math.floor(Number(corpo.horas) || 24)))
    if (justificativa.length < 15) throw new Recusa(400, 'Escreva a justificativa do atendimento, com pelo menos 15 caracteres.')
    const c = await db.prepare('SELECT dono, nome FROM contas WHERE email = ?').bind(email).first<{ dono: string; nome: string }>()
    if (!c) throw new Recusa(404, 'Não há conta com este e-mail.')
    const abertos = await db.prepare("SELECT COUNT(*) AS n FROM priv_acessos WHERE dono = ? AND estado = 'pendente'").bind(c.dono).first<{ n: number }>()
    if ((abertos?.n ?? 0) >= 3) throw new Recusa(409, 'Já há três pedidos de acesso esperando a resposta desta pessoa.')
    await db.prepare('INSERT INTO priv_acessos (id, dono, livro, titulo, admin, justificativa, horas, estado, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(crypto.randomUUID(), c.dono, String(corpo.livro ?? '').trim().slice(0, 40), String(corpo.titulo ?? '').trim().slice(0, 120) || 'Obras da conta', eu, justificativa, horas, 'pendente', agora).run()
    await registrar(db, c.dono, 'acesso-admin', { alvo: eu, detalhe: `Pedido de acesso técnico por ${horas} h, à espera da sua resposta` })
    return { pedido: true, nome: c.nome }
  }
  if (rota === 'acessos') {
    const l = await db.prepare('SELECT p.id, p.titulo, p.admin, p.justificativa, p.horas, p.estado, p.criadoEm, p.decididoEm, p.expiraEm, p.revogadoEm, c.email AS email, c.nome AS nome FROM priv_acessos p LEFT JOIN contas c ON c.dono = p.dono ORDER BY p.criadoEm DESC LIMIT 100').all()
    return { acessos: l.results }
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

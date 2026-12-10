// Conta do autor no serviço: criar, entrar, sair, trocar a senha e excluir. A senha só passa por aqui a caminho do
// serviço; neste navegador fica guardado apenas o código da sessão, que não entra em backups nem na cópia da nuvem.
import { STRELLA } from './extracao'
import { desligarSincAqui, esquecerSinc } from './sinc'
import { abrirEstanteDe, fecharEstante, soltarEstante, useApp } from './store'
import type { Assinatura } from './types'

export const SENHA_MIN = 8
interface ContaServico { email: string; nome: string; convidado: boolean; rotulo: string; criadoEm: number }

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  const sessao = useApp.getState().sub.conta?.sessao
  let resp: Response
  try { resp = await fetch(`${STRELLA}/conta/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...(sessao ? { 'X-Sessao': sessao } : {}) }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o serviço de contas. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw Object.assign(new Error(j?.erro || 'O serviço de contas não respondeu agora. Tente de novo em instantes.'), { status: resp.status })
  return j as T
}

/** Guarda a conta neste navegador. Para quem não veio por convite, o teste gratuito conta da criação da conta, em qualquer aparelho. */
const guardar = async (sessao: string, c: ContaServico) => {
  // a estante da conta abre antes de a tela mudar, para não aparecerem livros que não são dela
  await abrirEstanteDe(c.email)
  useApp.getState().setSub((s: Assinatura) => ({ ...s, ...(c.convidado ? {} : { testeInicio: c.criadoEm }), conta: { sessao, email: c.email, nome: c.nome, convidado: c.convidado } }))
}
/** Tira a conta deste navegador. Os livros dela vão antes para a gaveta da conta (ou ficam soltos, se a conta deixou de existir). */
const esquecer = async (contaExcluida = false) => {
  // a chave da sincronização não fica num aparelho de onde a conta saiu
  const email = useApp.getState().sub.conta?.email
  if (email) await (contaExcluida ? esquecerSinc(email) : desligarSincAqui(email)).catch(() => {})
  await (contaExcluida ? soltarEstante() : fecharEstante())
  useApp.getState().setSub(s => { const { conta: _c, convite: _v, ...resto } = s; return resto })
}

export async function criarConta(d: { nome: string; email: string; senha: string; convite?: string }) {
  const r = await pedir<{ sessao: string; conta: ContaServico }>('criar', d)
  await guardar(r.sessao, r.conta)
}
export async function entrarNaConta(email: string, senha: string) {
  const r = await pedir<{ sessao: string; conta: ContaServico }>('entrar', { email, senha })
  await guardar(r.sessao, r.conta)
}
/** Ao abrir o app: confere se a sessão ainda vale. Sem internet, nada muda; sessão encerrada volta à tela de entrada. */
export async function conferirSessao() {
  const atual = useApp.getState().sub.conta
  if (!atual || !STRELLA) return
  try { await guardar(atual.sessao, (await pedir<{ conta: ContaServico }>('eu')).conta) }
  catch (e) { if ((e as { status?: number }).status === 401) await esquecer() }
}
/** Sai da conta neste navegador. Os livros guardados aqui não são tocados. */
export async function sairDaConta() {
  try { await pedir('sair') } catch { /* sem internet: a sessão vence sozinha no serviço */ }
  await esquecer()
}
export const trocarSenha = (atual: string, nova: string) => pedir('senha', { atual, nova })
export async function excluirConta(senha: string) {
  await pedir('excluir', { senha })
  await esquecer(true)
}

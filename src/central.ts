// Central de Privacidade, lado do site: conversa com a área /privacidade do serviço, calcula a impressão digital
// de uma versão do manuscrito (que nunca sai daqui inteiro — só o hash sobe) e guarda o que a tela mostra.
import { create } from 'zustand'
import { identidade, STRELLA } from './extracao'
import { textoDe } from './analise'
import { useApp } from './store'
import type { Livro } from './types'

/** fins da Estrela que o autor liga e desliga em cada manuscrito; o serviço usa os mesmos nomes */
export const FINS = ['universo', 'revisao', 'lexico', 'imagem', 'penas'] as const
export type Fim = (typeof FINS)[number]
export const NOME_DO_FIM: Record<Fim, { titulo: string; texto: string }> = {
  universo: { titulo: 'Montar o universo', texto: 'Fichas de personagens, lugares e objetos tiradas do manuscrito' },
  revisao: { titulo: 'Revisão de texto', texto: 'A Strella aponta trechos e propõe correções' },
  lexico: { titulo: 'Consulta de palavras', texto: 'Alternativas para uma palavra, a partir da frase em que ela está' },
  imagem: { titulo: 'Retratos e imagens', texto: 'Ilustrações de personagens, lugares, objetos e capa' },
  penas: { titulo: 'Validação de páginas', texto: 'Penas, conquistas e ranking de escritores' },
}

export interface PermissaoObra { livro: string; bloqueada: boolean; fins: Partial<Record<Fim, boolean>>; atualizadoEm: number }
export interface Certificado { codigo: string; chave: string; livro: string; titulo: string; autor: string; versao: string; hash: string; palavras: number; capitulos: number; obraEm: number; selo: string; criadoEm: number }
export interface Aparelho { id: string; agente: string; criadoEm: number; vistoEm: number; expira: number; atual: boolean }
export interface AcessoAdmin { id: string; livro: string; titulo: string; admin: string; justificativa: string; horas: number; estado: 'pendente' | 'autorizado' | 'negado' | 'revogado'; criadoEm: number; decididoEm: number; expiraEm: number; revogadoEm: number }
export interface Registro { id: string; em: number; tipo: string; alvo: string; detalhe: string }
export interface Historico { registros: Registro[]; pagina: number; mais: boolean; total: number; intacto: boolean }
export interface PedidoExclusao { pedidoEm: number; efetivaEm: number; estado: 'pendente' | 'cancelada'; fechadoEm: number }
export interface EstadoCentral { obras: PermissaoObra[]; certificados: Certificado[]; aparelhos: Aparelho[]; acessos: AcessoAdmin[]; exclusao: PedidoExclusao | null; historico: Historico }

/** A Central existe para quem entrou na conta, no site ligado ao serviço. */
export const centralLigada = () => !!STRELLA && !!useApp.getState().sub.conta

export async function pedirCentral<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  if (!centralLigada()) throw new Error('Entre na sua conta para abrir a Central de Privacidade.')
  let resp: Response
  try { resp = await fetch(`${STRELLA}/privacidade/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'A Central de Privacidade não respondeu agora. Tente de novo em instantes.')
  return j as T
}

/** Estado de partida: uma resposta parcial que chegue antes do estado inteiro não deixa a tela sem as listas que ela percorre. */
const VAZIO: EstadoCentral = { obras: [], certificados: [], aparelhos: [], acessos: [], exclusao: null, historico: { registros: [], pagina: 0, mais: false, total: 0, intacto: true } }

/** O que o serviço respondeu por último: a tela toda lê daqui. */
export const useCentral = create<{ estado: EstadoCentral | null; posto(e: Partial<EstadoCentral>): void }>(set => ({
  estado: null,
  posto: e => set(s => ({ estado: { ...VAZIO, ...s.estado, ...e } })),
}))

export async function carregarCentral() {
  const e = await pedirCentral<EstadoCentral>('estado')
  useCentral.setState({ estado: e })
  return e
}

/** As permissões de um manuscrito; sem linha gravada, tudo autorizado — é o padrão de quem nunca mexeu. */
export const permissaoDe = (obras: PermissaoObra[] | undefined, livro: string): PermissaoObra =>
  obras?.find(o => o.livro === livro) ?? { livro, bloqueada: false, fins: {}, atualizadoEm: 0 }
export const permiteFim = (p: PermissaoObra, fim: Fim) => !p.bloqueada && p.fins[fim] !== false

export async function gravarPermissao(livro: Livro, bloqueada: boolean, fins: Partial<Record<Fim, boolean>>) {
  const r = await pedirCentral<{ obras: PermissaoObra[] }>('obra', { livro: livro.id, titulo: livro.titulo, bloqueada, fins })
  useCentral.getState().posto({ obras: r.obras })
  return r.obras
}

// ---------- Impressão digital de uma versão do manuscrito ----------
/**
 * Texto canônico da versão: título, autor e cada capítulo em ordem, só com o texto corrido. É daqui que sai o hash
 * SHA-256 do certificado. Como a conta do hash é sempre a mesma, a mesma versão dá sempre a mesma impressão digital.
 */
export function textoCanonico(l: Livro) {
  const partes = ['Entretramas/certificado/1', l.titulo.trim(), l.autor.trim(), String(l.capitulos.length)]
  for (const c of l.capitulos) partes.push('---', c.titulo.trim(), textoDe(c.html).replace(/\s+/g, ' ').trim())
  return partes.join('\n')
}
export async function hashDaVersao(l: Livro) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(textoCanonico(l)))
  return Array.from(new Uint8Array(b), x => x.toString(16).padStart(2, '0')).join('')
}
const contarPalavras = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0)

/** Emite um certificado para a versão que está aberta agora. O texto não sobe: vai só a impressão digital dela. */
export async function emitirCertificado(l: Livro) {
  const hash = await hashDaVersao(l)
  const palavras = l.capitulos.reduce((s, c) => s + contarPalavras(textoDe(c.html)), 0)
  const r = await pedirCentral<{ certificado: Certificado; certificados: Certificado[] }>('certificar', { livro: l.id, titulo: l.titulo, autor: l.autor, hash, palavras, capitulos: l.capitulos.length, obraEm: l.criadoEm })
  const atual = useCentral.getState().estado
  if (atual) useCentral.getState().posto({ certificados: [r.certificado, ...atual.certificados.filter(c => c.codigo !== r.certificado.codigo)] })
  return r.certificado
}

/** Endereço que o QR Code do certificado carrega: abre a tela de verificação pública deste site. */
export const enderecoDeVerificacao = (chave: string) => `${location.origin}${location.pathname}#/verificar/${chave}`

export interface Verificacao { certificado: Omit<Certificado, 'chave' | 'livro'>; autentico: boolean }
/** Verificação pública: atende sem conta, porque é feita por quem recebeu o certificado. */
export async function verificarCertificado(chave: string): Promise<Verificacao> {
  if (!STRELLA) throw new Error('A verificação de certificados só funciona no site publicado do Entretramas.')
  let resp: Response
  try { resp = await fetch(`${STRELLA}/verificar`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ chave }) }) }
  catch { throw new Error('Não foi possível falar com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'A verificação não respondeu agora. Tente de novo em instantes.')
  return j as Verificacao
}

/** Conta ao serviço algo que aconteceu deste lado (uma exportação, um manuscrito novo), para entrar no histórico. */
export const registrarEvento = (tipo: 'exportacao' | 'manuscrito-novo', alvo: string, detalhe = '') =>
  centralLigada() ? pedirCentral('registrar', { tipo, alvo, detalhe }).catch(() => {}) : Promise.resolve()

export const encerrarAparelho = async (id: string) => useCentral.getState().posto(await pedirCentral<{ aparelhos: Aparelho[] }>('encerrar', { id }))
export const encerrarOutros = async () => useCentral.getState().posto(await pedirCentral<{ aparelhos: Aparelho[] }>('encerrar', { outros: true }))
export const responderAcesso = async (id: string, autorizar: boolean) => useCentral.getState().posto(await pedirCentral<{ acessos: AcessoAdmin[] }>('acesso', { id, autorizar }))
export const revogarAcesso = async (id: string) => useCentral.getState().posto(await pedirCentral<{ acessos: AcessoAdmin[] }>('revogar-acesso', { id }))
export const pedirExclusao = async () => useCentral.getState().posto(await pedirCentral<{ exclusao: PedidoExclusao | null }>('excluir-pedir'))
export const cancelarExclusao = async () => useCentral.getState().posto(await pedirCentral<{ exclusao: PedidoExclusao | null }>('excluir-cancelar'))
export const verHistorico = (pagina: number) => pedirCentral<{ historico: Historico }>('historico', { pagina }).then(r => r.historico)
export const baixarMeusDados = () => pedirCentral<{ dados: unknown }>('exportar').then(r => r.dados)
export const apagarDerivados = (l: Livro) => pedirCentral<{ ok: boolean }>('derivados', { livro: l.id, titulo: l.titulo })

/** dias entre o pedido de exclusão definitiva e o dia em que ele passa a valer; igual ao do serviço */
export const EXCLUSAO_DIAS = 7

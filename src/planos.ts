import type { Assinatura, Ciclo, Livro, PlanoId } from './types'

export const DIA = 86_400_000
export const TESTE_DIAS = 7
export const TESTE_IMAGENS = 3

export const PLANOS: Record<PlanoId, { nome: string; mensal: number; anual: number; livros: number; imagens: number }> = {
  essencial: { nome: 'Essencial', mensal: 29.9, anual: 299, livros: 4, imagens: 10 },
  premium: { nome: 'Premium', mensal: 59.9, anual: 599, livros: Infinity, imagens: 50 },
}

export const COMPARATIVO: [string, string, string][] = [
  ['Livros', 'Até 4', 'Ilimitados'],
  ['Capítulos, fichas, cartões e cenas', 'Ilimitados', 'Ilimitados'],
  ['Editor, salvamento, importação e exportação Word', 'Sim', 'Sim'],
  ['Painel narrativo e linha do tempo', 'Sim', 'Sim'],
  ['Diagramação física, Kindle, capa, PDF e EPUB', 'Sim', 'Sim'],
  ['Backup local', 'Sim', 'Sim'],
  ['Cópia da estante na nuvem, cifrada com a sua senha', 'Não', 'Sim'],
  ['Sincronização dos livros entre os seus aparelhos', 'Não', 'Sim'],
  ['Revisão e inconsistências com IA', 'Básica', 'Avançada'],
  ['Geração de imagens', '10/mês', '50/mês'],
  ['Mapas, skins e recursos complementares', 'Seleção básica', 'Todos'],
  ['Histórico avançado e suporte prioritário', 'Não', 'Sim'],
]

export const brl = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export const data = (t: number) => new Date(t).toLocaleDateString('pt-BR')

export function novaAssinatura(agora = Date.now()): Assinatura {
  return { testeInicio: agora, testeImagens: 0, plano: null, ciclo: 'mensal', inicio: 0, canceladoFim: null, usoMes: { chave: 0, usados: 0 }, editaveis: null }
}

export type Acesso =
  | { tipo: 'convidado'; nome: string }
  | { tipo: 'teste'; dias: number; fim: number }
  | { tipo: 'plano'; plano: PlanoId; ciclo: Ciclo; renovacao: number; cancelado: boolean }
  | { tipo: 'expirado' }

const duracao = (c: Ciclo) => (c === 'anual' ? 365 : 30) * DIA

export function acesso(a: Assinatura, agora = Date.now()): Acesso {
  if (a.conta?.convidado) return { tipo: 'convidado', nome: a.conta.nome }
  if (a.convite) return { tipo: 'convidado', nome: a.convite.nome }
  if (a.plano && (a.canceladoFim === null || agora < a.canceladoFim)) {
    const d = duracao(a.ciclo)
    const renovacao = a.canceladoFim ?? a.inicio + (Math.floor((agora - a.inicio) / d) + 1) * d
    return { tipo: 'plano', plano: a.plano, ciclo: a.ciclo, renovacao, cancelado: a.canceladoFim !== null }
  }
  const fim = a.testeInicio + TESTE_DIAS * DIA
  // Quem já contratou um plano não volta ao teste gratuito depois que o plano termina.
  if (!a.plano && agora < fim) return { tipo: 'teste', dias: Math.ceil((fim - agora) / DIA), fim }
  return { tipo: 'expirado' }
}

/** Créditos de imagem: 3 no teste; cota do plano renovada a cada 30 dias, inclusive no anual. */
/** Teste gratuito e Premium têm todos os recursos complementares; o Essencial, a seleção básica. */
export const completo = (a: Assinatura, agora = Date.now()) => { const ac = acesso(a, agora); return ac.tipo === 'teste' || ac.tipo === 'convidado' || (ac.tipo === 'plano' && ac.plano === 'premium') }

/** A cota do período mais os créditos ganhos como recompensa, que só são gastos quando a cota acaba. */
export function creditos(a: Assinatura, agora = Date.now()) {
  const c = cota(a, agora), bonus = acesso(a, agora).tipo === 'expirado' ? 0 : a.bonusImagens ?? 0
  return { ...c, limite: c.limite + bonus, saldo: c.saldo + bonus, bonus }
}
function cota(a: Assinatura, agora = Date.now()) {
  const ac = acesso(a, agora)
  if (ac.tipo === 'teste') return { limite: TESTE_IMAGENS, usados: a.testeImagens, saldo: Math.max(0, TESTE_IMAGENS - a.testeImagens), renova: null as number | null }
  if (ac.tipo === 'convidado') {
    // convidado do teste fechado: a cota do Premium, renovada a cada 30 dias desde a primeira abertura
    const chave = Math.floor((agora - a.testeInicio) / (30 * DIA)), usados = a.usoMes.chave === chave ? a.usoMes.usados : 0, limite = PLANOS.premium.imagens
    return { limite, usados, saldo: Math.max(0, limite - usados), renova: a.testeInicio + (chave + 1) * 30 * DIA as number | null }
  }
  if (ac.tipo === 'plano') {
    const chave = Math.floor((agora - a.inicio) / (30 * DIA))
    const usados = a.usoMes.chave === chave ? a.usoMes.usados : 0
    const limite = PLANOS[ac.plano].imagens
    return { limite, usados, saldo: Math.max(0, limite - usados), renova: a.inicio + (chave + 1) * 30 * DIA }
  }
  return { limite: 0, usados: 0, saldo: 0, renova: null }
}

export function consumirCredito(a: Assinatura, agora = Date.now()): Assinatura {
  const ac = acesso(a, agora)
  if (ac.tipo !== 'expirado' && cota(a, agora).saldo <= 0 && (a.bonusImagens ?? 0) > 0) return { ...a, bonusImagens: a.bonusImagens! - 1 }
  if (ac.tipo === 'teste') return { ...a, testeImagens: a.testeImagens + 1 }
  if (ac.tipo === 'convidado') { const chave = Math.floor((agora - a.testeInicio) / (30 * DIA)); return { ...a, usoMes: { chave, usados: (a.usoMes.chave === chave ? a.usoMes.usados : 0) + 1 } } }
  if (ac.tipo === 'plano') {
    const chave = Math.floor((agora - a.inicio) / (30 * DIA))
    const usados = a.usoMes.chave === chave ? a.usoMes.usados : 0
    return { ...a, usoMes: { chave, usados: usados + 1 } }
  }
  return a
}

export function limiteLivros(a: Assinatura, agora = Date.now()) {
  const ac = acesso(a, agora)
  if (ac.tipo === 'expirado') return 0
  return ac.tipo === 'plano' ? PLANOS[ac.plano].livros : Infinity
}

/** Livros nunca são apagados: fora do limite ou sem acesso, ficam em modo leitura. */
export function podeEditar(a: Assinatura, livros: Livro[], id: string, agora = Date.now()) {
  const lim = limiteLivros(a, agora)
  if (lim === 0) return false
  if (livros.length <= lim) return true
  const ids = a.editaveis?.filter(e => livros.some(l => l.id === e)) ?? []
  const editaveis = ids.length ? ids.slice(0, lim) : [...livros].sort((x, y) => x.criadoEm - y.criadoEm).slice(0, lim).map(l => l.id)
  return editaveis.includes(id)
}

export function podeCriarLivro(a: Assinatura, livros: Livro[], agora = Date.now()) {
  return livros.length < limiteLivros(a, agora)
}

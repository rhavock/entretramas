// Acesso ao Entretramas. Não há planos: quem entrou com convite usa tudo. O que continua contado são os créditos de
// imagem, que se renovam a cada 30 dias, mais os ganhos como recompensa.
import type { Assinatura, Livro } from './types'

export const DIA = 86_400_000
/** imagens geradas pela Strella a cada 30 dias */
export const IMAGENS_MES = 50

export const data = (t: number) => new Date(t).toLocaleDateString('pt-BR')

export function novaAssinatura(agora = Date.now()): Assinatura {
  return { testeInicio: agora, testeImagens: 0, plano: null, ciclo: 'mensal', inicio: 0, canceladoFim: null, usoMes: { chave: 0, usados: 0 }, editaveis: null }
}

/** Todos os recursos complementares (skins, histórico avançado) valem para todos. */
export const completo = (_a: Assinatura) => true

const periodo = (a: Assinatura, agora: number) => Math.floor((agora - a.testeInicio) / (30 * DIA))
/** A cota do período mais os créditos ganhos como recompensa, que só são gastos quando a cota acaba. */
export function creditos(a: Assinatura, agora = Date.now()) {
  if (a.conta && a.creditosConta) return { ...a.creditosConta }
  const chave = periodo(a, agora), usados = a.usoMes.chave === chave ? a.usoMes.usados : 0, bonus = a.bonusImagens ?? 0
  return { limite: IMAGENS_MES + bonus, usados, saldo: Math.max(0, IMAGENS_MES - usados) + bonus, bonus, renova: a.testeInicio + (chave + 1) * 30 * DIA }
}

export function consumirCredito(a: Assinatura, agora = Date.now()): Assinatura {
  const chave = periodo(a, agora), usados = a.usoMes.chave === chave ? a.usoMes.usados : 0
  if (usados >= IMAGENS_MES && (a.bonusImagens ?? 0) > 0) return { ...a, bonusImagens: a.bonusImagens! - 1 }
  return { ...a, usoMes: { chave, usados: usados + 1 } }
}

/** Livros nunca são apagados nem travados: todos são editáveis. */
export const podeEditar = (_a: Assinatura, _livros: Livro[], _id: string) => true
export const podeCriarLivro = (_a: Assinatura, _livros: Livro[]) => true

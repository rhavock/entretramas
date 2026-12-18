// Regras das penas (gamificação). Vale no site e no serviço, para os dois contarem igual.
import { CONQUISTAS_LEITOR } from './leituraRegras'

/** Uma página equivale a 250 palavras válidas, seja qual for a diagramação. */
export const PALAVRAS_PAGINA = 250
export type TipoPena = 'bronze' | 'prata' | 'ouro' | 'diamante'
export const PENAS: { tipo: TipoPena; nome: string; paginas: number; pontos: number; cor: string }[] = [
  { tipo: 'bronze', nome: 'Pena de Bronze', paginas: 10, pontos: 100, cor: '#b87333' },
  { tipo: 'prata', nome: 'Pena de Prata', paginas: 40, pontos: 400, cor: '#9aa4b2' },
  { tipo: 'ouro', nome: 'Pena de Ouro', paginas: 100, pontos: 1000, cor: '#d9a520' },
  { tipo: 'diamante', nome: 'Pena de Diamante', paginas: 300, pontos: 3000, cor: '#59b6d6' },
]
export const ESPECIAIS: { id: string; nome: string; como: string }[] = [
  { id: 'primeiro-traco', nome: 'O Primeiro Traço', como: 'Escrever e validar a primeira página.' },
  { id: 'ultima-palavra', nome: 'A Última Palavra', como: 'Finalizar o primeiro manuscrito.' },
  { id: 'incansavel', nome: 'Escritor Incansável', como: 'Validar pelo menos uma página nova em cada um de sete dias seguidos.' },
  { id: 'alem', nome: 'Além de Uma História', como: 'Finalizar três manuscritos diferentes.' },
  { id: 'mestre', nome: 'Mestre da Pena', como: 'Alcançar 1.000 páginas validadas: um marco de carreira.' },
  { id: 'entre-estrelas', nome: 'Entre Estrelas', como: 'Realizar a primeira análise com a Strella.' },
  { id: 'topo', nome: 'No Topo da Escrita', como: 'Terminar um mês em primeiro lugar no ranking mensal.' },
]

export const paginasDe = (palavras: number) => Math.floor(palavras / PALAVRAS_PAGINA)
/**
 * Penas recorrentes: cada tipo é ganho de novo a cada intervalo de páginas (bronze a cada 10, prata a cada 40...),
 * para sempre. As quatro contagens andam em paralelo, sem reinício: quantidade = páginas ÷ intervalo.
 */
export function contagem(paginas: number): Record<TipoPena, number> {
  return Object.fromEntries(PENAS.map(p => [p.tipo, Math.floor(paginas / p.paginas)])) as Record<TipoPena, number>
}
/** Identificadores das penas que um total de páginas rende: "ouro:2" é a segunda pena de Ouro (200 páginas). */
export function penasAte(paginas: number): string[] {
  const c = contagem(paginas)
  return PENAS.flatMap(p => Array.from({ length: c[p.tipo] }, (_, i) => `${p.tipo}:${i + 1}`))
}
export function penScore(paginas: number) {
  const c = contagem(paginas)
  return PENAS.reduce((s, p) => s + c[p.tipo] * p.pontos, 0)
}
/** O PenScore que a conta mostra: a escrita validada mais os pontos ganhos como leitora no catálogo. */
export const penScoreTotal = (paginas: number, pontosLeitura = 0) => penScore(paginas) + pontosLeitura
/** Onde a conta está rumo à próxima pena de um tipo: quantas já tem, páginas feitas no intervalo e quantas faltam. */
export function progresso(paginas: number, p: { paginas: number }) {
  const feitas = paginas % p.paginas
  return { n: Math.floor(paginas / p.paginas), feitas, faltam: p.paginas - feitas }
}
/** A próxima pena a chegar (a de marco mais próximo; no empate, a de maior valor). */
export function proxima(paginas: number) {
  const pena = PENAS.reduce((m, p) => (progresso(paginas, p).faltam <= progresso(paginas, m).faltam ? p : m))
  return { pena, ...progresso(paginas, pena) }
}
/** Progresso das conquistas especiais que dá para medir; as outras são só feitas ou não. */
export function progressoEspecial(id: string, e: { paginas: number; seguidos: number; finalizados: number }): { feito: number; de: number } | null {
  if (id === 'incansavel') return { feito: Math.min(7, e.seguidos), de: 7 }
  if (id === 'alem') return { feito: Math.min(3, e.finalizados), de: 3 }
  if (id === 'mestre') return { feito: Math.min(1000, e.paginas), de: 1000 }
  return null
}
/** Nome de uma conquista a partir do identificador guardado. */
export function nomeConquista(id: string): { nome: string; detalhe: string; pontos: number; tipo?: TipoPena } {
  const [tipo, n] = id.split(':')
  const p = PENAS.find(p => p.tipo === tipo)
  if (p) { const k = Number(n) || 1; return { nome: k > 1 ? `${k}ª ${p.nome}` : p.nome, detalhe: `Você alcançou ${(k * p.paginas).toLocaleString('pt-BR')} páginas validadas!`, pontos: p.pontos, tipo: p.tipo } }
  const l = CONQUISTAS_LEITOR.find(x => x.id === id)
  if (l) return { nome: l.nome, detalhe: l.como, pontos: l.pontos }
  const e = ESPECIAIS.find(e => e.id === id)
  return { nome: e?.nome ?? id, detalhe: e?.como ?? '', pontos: 0 }
}

/** Recompensas do pódio mensal: créditos de imagem (o campo de desconto ficou do tempo dos planos e não é mais usado). */
export const RECOMPENSAS: { lugar: number; desconto: number; creditos: number }[] = [
  { lugar: 1, desconto: 50, creditos: 5 },
  { lugar: 2, desconto: 30, creditos: 3 },
  { lugar: 3, desconto: 15, creditos: 2 },
]
/** "2026-11" → "novembro de 2026" */
export const nomeMes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }

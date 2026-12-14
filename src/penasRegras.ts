// Regras das penas (gamificação). Arquivo sem dependências: vale no site e no serviço, para os dois contarem igual.

/** Uma página equivale a 250 palavras válidas, seja qual for a diagramação. */
export const PALAVRAS_PAGINA = 250
export type TipoPena = 'bronze' | 'prata' | 'ouro' | 'diamante'
export const PENAS: { tipo: TipoPena; nome: string; paginas: number; pontos: number; cor: string }[] = [
  { tipo: 'bronze', nome: 'Pena de Bronze', paginas: 10, pontos: 100, cor: '#b87333' },
  { tipo: 'prata', nome: 'Pena de Prata', paginas: 40, pontos: 400, cor: '#9aa4b2' },
  { tipo: 'ouro', nome: 'Pena de Ouro', paginas: 100, pontos: 1000, cor: '#d9a520' },
  { tipo: 'diamante', nome: 'Pena de Diamante', paginas: 300, pontos: 3000, cor: '#59b6d6' },
]
/** A cada ciclo de 300 páginas (o da pena de Diamante), as quatro penas podem ser conquistadas de novo. */
export const CICLO = 300

export const ESPECIAIS: { id: string; nome: string; como: string }[] = [
  { id: 'primeiro-traco', nome: 'O Primeiro Traço', como: 'Escrever e validar a primeira página.' },
  { id: 'ultima-palavra', nome: 'A Última Palavra', como: 'Finalizar o primeiro manuscrito.' },
  { id: 'incansavel', nome: 'Escritor Incansável', como: 'Validar páginas novas em sete dias seguidos.' },
  { id: 'alem', nome: 'Além de Uma História', como: 'Finalizar três manuscritos.' },
  { id: 'mestre', nome: 'Mestre da Pena', como: 'Alcançar mil páginas validadas.' },
  { id: 'entre-estrelas', nome: 'Entre Estrelas', como: 'Realizar a primeira análise com a Strella.' },
  { id: 'topo', nome: 'No Topo da Escrita', como: 'Terminar um mês em primeiro lugar no ranking mensal.' },
]

export const paginasDe = (palavras: number) => Math.floor(palavras / PALAVRAS_PAGINA)
/** Quantas penas de cada tipo um total de páginas rende. */
export function contagem(paginas: number): Record<TipoPena, number> {
  const ciclos = Math.floor(paginas / CICLO), resto = paginas % CICLO
  return Object.fromEntries(PENAS.map(p => [p.tipo, ciclos + (p.paginas < CICLO && resto >= p.paginas ? 1 : 0)])) as Record<TipoPena, number>
}
/** Identificadores das penas que um total de páginas rende: "ouro:2" é a segunda pena de Ouro. */
export function penasAte(paginas: number): string[] {
  const c = contagem(paginas)
  return PENAS.flatMap(p => Array.from({ length: c[p.tipo] }, (_, i) => `${p.tipo}:${i + 1}`))
}
export function penScore(paginas: number) {
  const c = contagem(paginas)
  return PENAS.reduce((s, p) => s + c[p.tipo] * p.pontos, 0)
}
/** A próxima pena a conquistar e quantas páginas faltam para ela. */
export function proxima(paginas: number) {
  const resto = paginas % CICLO, c = contagem(paginas)
  const p = PENAS.find(p => p.paginas > resto)!
  return { pena: p, feitas: resto, faltam: p.paginas - resto, inedita: c[p.tipo] === 0 }
}
/** Nome de uma conquista a partir do identificador guardado. */
export function nomeConquista(id: string): { nome: string; detalhe: string; pontos: number; tipo?: TipoPena } {
  const [tipo, n] = id.split(':')
  const p = PENAS.find(p => p.tipo === tipo)
  if (p) { const k = Number(n) || 1; return { nome: p.nome, detalhe: `Você alcançou ${((k - 1) * CICLO + p.paginas).toLocaleString('pt-BR')} páginas validadas!`, pontos: p.pontos, tipo: p.tipo } }
  const e = ESPECIAIS.find(e => e.id === id)
  return { nome: e?.nome ?? id, detalhe: e?.como ?? '', pontos: 0 }
}

/** Recompensas do pódio mensal: desconto na próxima mensalidade e créditos de imagem. Valores sugeridos, ajustáveis aqui. */
export const RECOMPENSAS: { lugar: number; desconto: number; creditos: number }[] = [
  { lugar: 1, desconto: 50, creditos: 5 },
  { lugar: 2, desconto: 30, creditos: 3 },
  { lugar: 3, desconto: 15, creditos: 2 },
]
/** "2026-11" → "novembro de 2026" */
export const nomeMes = (mes: string) => { const [a, m] = mes.split('-').map(Number); return new Date(a, m - 1, 1).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' }) }

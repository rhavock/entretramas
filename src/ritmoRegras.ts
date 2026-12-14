// Ritmo de escrita: o que foi escrito a cada dia, somando todos os livros, a meta do dia e a sequência de dias.
// Vem do diário que cada livro já guarda (palavras no começo e no fim de cada dia em que foi editado).
/** só o que o ritmo usa de um livro: o diário (palavras no começo e no fim de cada dia em que foi editado) */
interface Livro { diario?: Record<string, [number, number]> }
const diaDe = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }

export const META_DIA_PADRAO = 500
const DIA = 86_400_000
export const meioDia = (dia: string) => new Date(dia + 'T12:00:00').getTime()

/** Palavras escritas num dia em um livro (pode ser negativo: cortes). */
export const escritasNoLivro = (l: Livro, dia: string) => { const d = l.diario?.[dia]; return d ? d[1] - d[0] : 0 }
/** Palavras escritas num dia, em todos os livros. Um livro que encolheu não desconta o que foi escrito em outro. */
export const escritasNoDia = (livros: Livro[], dia: string) => livros.reduce((s, l) => s + Math.max(0, escritasNoLivro(l, dia)), 0)
/** Os últimos `n` dias, do mais antigo para hoje. */
export const ultimosDias = (n: number, hoje = diaDe()) => Array.from({ length: n }, (_, i) => diaDe(meioDia(hoje) - (n - 1 - i) * DIA))

export interface Ritmo { hoje: number; meta: number; bateu: boolean; sequencia: number; sequenciaMeta: number; recorde: number; semana: number; dias: { dia: string; palavras: number }[]; melhorDia: number }
/** O retrato do ritmo: hoje, a sequência de dias escrevendo, a de dias com a meta batida e os últimos 30 dias. */
export function ritmoDe(livros: Livro[], meta: number, hoje = diaDe()): Ritmo {
  const de = (dia: string) => escritasNoDia(livros, dia)
  // a sequência conta até hoje; se hoje ainda não houve escrita, vale a que vinha até ontem
  const seguidos = (serve: (v: number) => boolean) => { let n = 0; for (let t = meioDia(hoje), i = 0; i < 3650; t -= DIA, i++) { if (serve(de(diaDe(t)))) n++; else if (i > 0) break } return n }
  const dias = ultimosDias(30, hoje).map(dia => ({ dia, palavras: de(dia) }))
  // o maior número de dias seguidos já registrado nos diários
  const todos = [...new Set(livros.flatMap(l => Object.keys(l.diario ?? {})))].filter(d => de(d) > 0).sort()
  let recorde = 0, corrida = 0, anterior = 0
  for (const d of todos) { const t = meioDia(d); corrida = anterior && Math.round((t - anterior) / DIA) === 1 ? corrida + 1 : 1; anterior = t; recorde = Math.max(recorde, corrida) }
  const h = de(hoje)
  return { hoje: h, meta, bateu: h >= meta, sequencia: seguidos(v => v > 0), sequenciaMeta: seguidos(v => v >= meta), recorde, semana: dias.slice(-7).reduce((s, d) => s + d.palavras, 0), dias, melhorDia: Math.max(0, ...dias.map(d => d.palavras)) }
}

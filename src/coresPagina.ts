// Cores próprias das páginas do manuscrito: o fundo e a cor do texto que o autor escolheu para cada
// página, capítulo ou para o livro inteiro.
//
// Quatro decisões moram aqui, e cada uma resolve um problema que o resto do código não resolveria:
//
// 1. A cor não se prende ao número da página. A paginação é derivada do texto: acrescentar três
//    páginas a um capítulo empurra todas as seguintes, e uma cor presa ao "número 11" iria parar na
//    página errada. Por isso a chave de uma página é o capítulo mais a posição dentro dele. Mexer em
//    capítulos anteriores não a desloca, que é exatamente o que a história pede. Mexer no meio do
//    próprio capítulo ainda desloca, e isso é honesto: ali a página realmente é outra.
// 2. Capítulo e livro têm chaves próprias, e não viram uma lista de páginas. Assim um capítulo que
//    cresce leva sua cor junto, sem que ninguém precise reaplicá-la.
// 3. A cor mais específica ganha: página, depois capítulo, depois livro. É a ordem que a pessoa espera
//    e dispensa apagar a cor de baixo para pôr a de cima.
// 4. Página sem cor escolhida não recebe cor nenhuma — nem branco. Sem escolha, a folha segue o papel
//    do tema na tela e sai branca no papel, que é o comportamento de sempre; é o que separa o modo
//    escuro da interface da cor real do manuscrito (RN08).
import type { Livro } from './types'

export interface CorPagina {
  /** cor do fundo, em #rrggbb */
  fundo?: string
  /** cor do texto, em #rrggbb; sem valor, o texto segue o preto de sempre */
  texto?: string
}

export type Abrangencia = 'pagina' | 'capitulo' | 'intervalo' | 'livro'

/** A chave de uma página: o capítulo e a posição dentro dele, que é o que sobrevive à repaginação. */
export const chaveDaPagina = (capId: string, k: number) => `p:${capId}:${k}`
/** A chave de um capítulo inteiro. */
export const chaveDoCapitulo = (capId: string) => `c:${capId}`
/** A chave do livro inteiro. */
export const CHAVE_LIVRO = 'l'

/**
 * A cor que vale para a k-ésima página de um capítulo, da mais específica para a mais geral.
 * Devolve nulo quando o autor não escolheu nada: aí a folha segue o papel do tema, como sempre.
 */
export function corDaPagina(cores: Record<string, CorPagina> | undefined, capId: string, k: number): CorPagina | null {
  if (!cores) return null
  for (const ch of [chaveDaPagina(capId, k), chaveDoCapitulo(capId), CHAVE_LIVRO]) {
    const c = cores[ch]
    if (c && (c.fundo || c.texto)) return c
  }
  return null
}

/** Se o livro tem alguma cor escolhida — serve para não fazer trabalho à toa em manuscritos que não usam o recurso. */
export const temCores = (l: Pick<Livro, 'cores'>) => !!l.cores && Object.keys(l.cores).length > 0

// ---- Cor, em números ----

/** Lê #rgb, #rrggbb ou rgb(...) e devolve os três canais em 0–255; nulo quando não entende. */
export function lerCor(v: string | undefined | null): [number, number, number] | null {
  if (!v) return null
  const t = v.trim()
  const curto = /^#([\da-f])([\da-f])([\da-f])$/i.exec(t)
  if (curto) return [parseInt(curto[1] + curto[1], 16), parseInt(curto[2] + curto[2], 16), parseInt(curto[3] + curto[3], 16)]
  const longo = /^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(t)
  if (longo) return [parseInt(longo[1], 16), parseInt(longo[2], 16), parseInt(longo[3], 16)]
  const rgb = /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)/i.exec(t)
  if (rgb) return [Math.round(+rgb[1]), Math.round(+rgb[2]), Math.round(+rgb[3])]
  return null
}

export const emHex = (rgb: [number, number, number]) => '#' + rgb.map(n => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0')).join('')

/** Luminância relativa, na definição da WCAG: é dela que sai a razão de contraste. */
function luz([r, g, b]: [number, number, number]) {
  const c = [r, g, b].map(v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4 })
  return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
}

/** Razão de contraste entre duas cores, de 1 (iguais) a 21 (preto contra branco). */
export function contraste(a: string | undefined, b: string | undefined): number | null {
  const x = lerCor(a), y = lerCor(b)
  if (!x || !y) return null
  const lx = luz(x), ly = luz(y)
  return (Math.max(lx, ly) + 0.05) / (Math.min(lx, ly) + 0.05)
}

/**
 * A cor de texto que combina com um fundo: clara sobre fundo escuro, escura sobre fundo claro.
 * É só uma sugestão — quem decide é o autor, e o sistema nunca troca a cor do texto sozinho (RF05).
 * O claro não é branco puro e o escuro não é preto puro: em página impressa, o par cru cansa a vista,
 * e um bege muito claro ou um marrom muito escuro leem melhor sem perder contraste.
 */
export function textoSugerido(fundo: string): string {
  const c = lerCor(fundo)
  if (!c) return '#1d1814'
  const claro = '#f4ece0', escuro = '#1d1814'
  const cl = contraste(fundo, claro) ?? 0, ce = contraste(fundo, escuro) ?? 0
  return cl >= ce ? claro : escuro
}

/** A tinta com que o manuscrito sai quando ninguém escolheu outra: é contra ela que o contraste se mede. */
export const TINTA_PADRAO = '#1d1814'

/** O mínimo que a WCAG pede para texto corrido. Abaixo disso o painel avisa, sem impedir nada (RN06). */
export const CONTRASTE_MINIMO = 4.5

/** Paleta de partida: papéis, tintas e os tons escuros que as aberturas de capítulo costumam pedir. */
export const PALETA_FUNDO = [
  { v: '#ffffff', nome: 'Branco' },
  { v: '#f4ece0', nome: 'Papel' },
  { v: '#e8dcc8', nome: 'Bege' },
  { v: '#191919', nome: 'Preto' },
  { v: '#2a211c', nome: 'Sépia escuro' },
  { v: '#7a1f24', nome: 'Vermelho-escuro' },
  { v: '#1b3148', nome: 'Azul-escuro' },
  { v: '#1f3a2e', nome: 'Verde-escuro' },
  { v: '#c9a86a', nome: 'Dourado' },
  { v: '#d8dce8', nome: 'Cinza-azulado' },
]

export const PALETA_TEXTO = [
  { v: '#1d1814', nome: 'Preto' },
  { v: '#ffffff', nome: 'Branco' },
  { v: '#f4ece0', nome: 'Bege claro' },
  { v: '#5a4632', nome: 'Marrom-escuro' },
  { v: '#c9a86a', nome: 'Dourado' },
  { v: '#7a1f24', nome: 'Vermelho-escuro' },
]

/** As últimas cores que o autor usou neste aparelho, para a mão não ter de reencontrá-las. */
const RECENTES = 'entretramas:cores-recentes'
export function recentes(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENTES) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 8) : [] } catch { return [] }
}
export function guardarRecente(cor: string) {
  try { localStorage.setItem(RECENTES, JSON.stringify([cor, ...recentes().filter(c => c !== cor)].slice(0, 8))) } catch { /* sem localStorage, a lista só não dura */ }
}

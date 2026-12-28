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
  /** cor do corpo do texto, em #rrggbb; sem valor, o texto segue o preto de sempre */
  texto?: string
  /** cor dos títulos (o do capítulo, o número e o ornamento dele, e os títulos dentro do texto). Sem valor,
   *  acompanha o corpo, como nos livros de antes da US04; vazia ('') quer dizer a tinta de sempre */
  titulo?: string
  /** cor dos subtítulos (a linha abaixo do título e os subtítulos dentro do texto); mesma regra dos títulos */
  subtitulo?: string
}

/** O que o painel deixa colorir, cada um por si (US04, RF02). */
export type PapelCor = 'fundo' | 'titulo' | 'subtitulo' | 'texto'
/** O papel de um texto na página: é ele que diz qual das três cores o trecho recebe. */
export type PapelTexto = Exclude<PapelCor, 'fundo'>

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
  // um registro vazio também vale: é a página que voltou ao padrão dentro de um capítulo colorido
  return cores?.[chaveDaPagina(capId, k)] ?? cores?.[chaveDoCapitulo(capId)] ?? cores?.[CHAVE_LIVRO] ?? null
}

/** A cor de um papel do texto numa página; nada quando ele sai na tinta de sempre. */
export const corDoPapel = (c: CorPagina | null | undefined, papel: PapelTexto): string | undefined =>
  (papel === 'texto' ? c?.texto : c?.[papel] ?? c?.texto) || undefined

/** O papel de um elemento do texto: título, subtítulo ou corpo. A classificação não muda por causa da cor. */
export function papelDe(el: Element): PapelTexto {
  const t = el.closest('.titulo-cap, .rotulo-cap, .ornamento, .sub-cap, h1, h2, h3, h4, h5, h6')
  return !t ? 'texto' : t.matches('.sub-cap, h3, h4, h5, h6') ? 'subtitulo' : 'titulo'
}

/** O que mudou em cada papel; nulo devolve o papel à cor padrão do documento (RF08). */
export type MudancaCor = Partial<Record<PapelCor, string | null>>

/**
 * Muda só os papéis pedidos e deixa os outros como estavam (RN06): quem só pintou o corpo não vê o título mudar
 * junto, ainda que até ali ele acompanhasse o corpo.
 */
export function mudarCor(c: CorPagina | null | undefined, m: MudancaCor): CorPagina {
  const v = (p: PapelCor) => (m[p] !== undefined ? m[p] || undefined : p === 'fundo' ? c?.fundo : corDoPapel(c, p))
  const fundo = v('fundo'), texto = v('texto'), titulo = v('titulo'), subtitulo = v('subtitulo')
  return {
    ...(fundo ? { fundo } : {}), ...(texto ? { texto } : {}),
    ...(titulo !== texto ? { titulo: titulo ?? '' } : {}), ...(subtitulo !== texto ? { subtitulo: subtitulo ?? '' } : {}),
  }
}
const mesmaCor = (a: CorPagina | null | undefined, b: CorPagina | null | undefined) => a?.fundo === b?.fundo && (['titulo', 'subtitulo', 'texto'] as const).every(p => corDoPapel(a, p) === corDoPapel(b, p))

/**
 * Aplica a mudança às chaves pedidas. As de dentro delas (as páginas de um capítulo, os capítulos do livro) recebem a
 * mesma mudança por cima da cor que já tinham, e o que ficou igual ao que herdaria sai do mapa, para um capítulo que
 * cresce continuar levando a cor junto.
 */
export function aplicarCor(cores: Record<string, CorPagina>, chaves: string[], m: MudancaCor): Record<string, CorPagina> {
  const novo = { ...cores }
  const capDe = (ch: string) => (ch.startsWith('p:') ? ch.slice(2, ch.lastIndexOf(':')) : ch.slice(2))
  const herda = (mapa: Record<string, CorPagina>, ch: string) => (ch === CHAVE_LIVRO ? null : (ch.startsWith('p:') ? mapa[chaveDoCapitulo(capDe(ch))] : undefined) ?? mapa[CHAVE_LIVRO] ?? null)
  const alvo = new Set(chaves)
  for (const ch of Object.keys(cores)) if (alvo.has(CHAVE_LIVRO) || (ch.startsWith('p:') && alvo.has(chaveDoCapitulo(capDe(ch))))) alvo.add(ch)
  for (const ch of alvo) novo[ch] = mudarCor(cores[ch] ?? herda(cores, ch), m)
  for (const pre of ['p:', 'c:', CHAVE_LIVRO]) for (const ch of alvo) if (ch.startsWith(pre) && novo[ch] && mesmaCor(novo[ch], herda(novo, ch))) delete novo[ch]
  return novo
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

/** O papel branco: é contra ele que se lê uma página sem fundo escolhido, na tela clara e na impressão. */
export const PAPEL = '#ffffff'

/** A cor mais próxima da escolhida que se lê bem sobre o fundo: clareia ou escurece só o que falta (RF06). */
export function corLegivel(cor: string, fundo: string): string {
  const c = lerCor(cor)
  if (!c) return textoSugerido(fundo)
  let melhor: string | null = null, passos = Infinity
  for (const alvo of [0, 255]) for (let i = 1; i <= 50 && i < passos; i++) {
    const v = emHex(c.map(n => n + (alvo - n) * i / 50) as [number, number, number])
    if ((contraste(v, fundo) ?? 0) >= CONTRASTE_MINIMO) { melhor = v; passos = i; break }
  }
  return melhor ?? textoSugerido(fundo)
}

/** As cores de título e subtítulo de uma página, para a folha se desenhar; nada quando ela não tem cor escolhida. */
export const variaveisCor = (c: CorPagina | null): Record<string, string> =>
  (c && Object.keys(c).length ? { '--cor-tit': corDoPapel(c, 'titulo') ?? TINTA_PADRAO, '--cor-sub': corDoPapel(c, 'subtitulo') ?? TINTA_PADRAO } : {})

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
  { v: '#191919', nome: 'Preto suave' },
  { v: '#eae4d9', nome: 'Bege' },
  { v: '#d2b67b', nome: 'Dourado' },
  { v: '#7a1f24', nome: 'Vermelho-escuro' },
  { v: '#1b3148', nome: 'Azul-escuro' },
  { v: '#1f3a2e', nome: 'Verde-escuro' },
  { v: '#5a4632', nome: 'Marrom-escuro' },
]

/** As últimas cores que o autor usou neste aparelho, para a mão não ter de reencontrá-las. */
const RECENTES = 'entretramas:cores-recentes'
export function recentes(): string[] {
  try { const v = JSON.parse(localStorage.getItem(RECENTES) || '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, 8) : [] } catch { return [] }
}
export function guardarRecente(cor: string) {
  try { localStorage.setItem(RECENTES, JSON.stringify([cor, ...recentes().filter(c => c !== cor)].slice(0, 8))) } catch { /* sem localStorage, a lista só não dura */ }
}

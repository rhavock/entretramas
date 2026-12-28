// A base da Biblioteca Lexical no navegador. Fica em arquivos pequenos (public/lexico), um por faixa do alfabeto: a consulta
// baixa só o da palavra, do próprio site. Nenhum trecho do manuscrito sai daqui, e nada disto depende da Estrela.
import { FAIXAS, VERSAO } from './faixas'
import { analisar, CASAS, chaveDe, conjugar, flexionar, nominal, type Classe, type Excecoes, type Flexivel, type Leitura } from './morfologia'
import { ESCALAS, type Escala } from './escalas'
import type { Vocabulario } from '../types'

export type Sentido = [texto: string, marcas?: string, exemplo?: string, fonte?: string]
export interface Verbete extends Flexivel { r?: string; d?: Sentido[]; o?: string; s?: string[]; a?: string[] }
interface Arquivo { v: Record<string, Verbete[]>; f: Record<string, string | string[]> }
export interface Opcao { lema: string; /** já na flexão da palavra selecionada */ forma: string; nuance?: string; grau?: number; g?: string; informal?: boolean; /** vezes em que esta forma já aparece na obra */ usos?: number; prefere?: boolean; evita?: boolean; raro?: boolean }
export interface Achado { lema: string; c: Classe; t: string; verbete: Verbete; /** a parte presa à palavra: “-se”, “-lhe” */ cauda: string }

export class SemBase extends Error { constructor() { super('Não consegui abrir a biblioteca agora. Verifique a internet e tente de novo.') } }
const guardados = new Map<string, Promise<unknown>>()
function baixar<T>(nome: string): Promise<T> {
  let p = guardados.get(nome) as Promise<T> | undefined
  if (!p) {
    p = fetch(`${import.meta.env.BASE_URL}lexico/${nome}.json?v=${VERSAO}`).then(r => { if (!r.ok) throw new SemBase(); return r.json() as Promise<T> }).catch(() => { guardados.delete(nome); throw new SemBase() })
    guardados.set(nome, p)
  }
  return p
}
function arquivoDe(palavra: string) {
  const c = chaveDe(palavra)
  let a = 0, b = FAIXAS.length - 1
  while (a < b) { const m = (a + b + 1) >> 1; if (FAIXAS[m] <= c) a = m; else b = m - 1 }
  return baixar<Arquivo>(String(a))
}
type Tabela = Record<string, Partial<Record<Classe, Excecoes | 1>>>
/** Adianta o que a primeira consulta vai precisar, enquanto a barra ainda está sendo lida. */
export const aquecer = (palavra: string) => { void arquivoDe(palavra).catch(() => {}); void baixar<Tabela>('excecoes').catch(() => {}) }

const proprio = <T>(o: Record<string, T>, k: string): T | undefined => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined)
async function leituras(forma: string): Promise<{ l: Leitura; v: Verbete }[]> {
  const arq = await arquivoDe(forma)
  const f = proprio(arq.f, forma), irregulares = f === undefined ? [] : typeof f === 'string' ? [f] : f
  const fontes: Arquivo[] = [arq, ...(await Promise.all(irregulares.map(arquivoDe)))]
  const ler = (w: string) => { for (const a of fontes) { const v = proprio(a.v, w); if (v) return v } return undefined }
  return analisar(forma, ler, irregulares).flatMap(l => { const v = ler(l.lema)?.find(v => v.c === l.c); return v ? [{ l, v }] : [] })
}

const ARTIGO = /^(o|a|os|as|um|uma|uns|umas|do|da|dos|das|no|na|nos|nas|ao|à|aos|às|pelo|pela|pelos|pelas|meu|minha|meus|minhas|seu|sua|seus|suas|teu|tua|nosso|nossa|este|esta|esse|essa|aquele|aquela|aqueles|aquelas|neste|nesta|nesse|nessa|naquele|naquela|num|numa|cada|algum|alguma|nenhum|nenhuma|de|em|com|sem|por|muito|muita|tanto|tanta|todo|toda)$/
const PEDE_VERBO = /^(eu|ele|ela|eles|elas|nós|vós|tu|você|vocês|não|nunca|quem|se|me|te|lhe|lhes|vai|vão|ia|iam|foi|quis|pode|podia|deve|devia|começou|para)$/
/** Entre as leituras possíveis, a que o vizinho da esquerda indica vem primeiro; sem pista, a de verbete mais rico. */
function ordenar(l: { l: Leitura; v: Verbete }[], forma: string, antes: string) {
  const p = antes.toLowerCase()
  const nota = ({ l: x, v }: { l: Leitura; v: Verbete }) =>
    (v.d?.length ?? 0) * 0.3 + Math.min(4, (v.s?.length ?? 0) * 0.5) + (x.lema === forma ? 0.6 : 0) + (ESCALAS.some(e => e.c === x.c && e.graus.some(g => g.p === x.lema)) ? 2 : 0)
    + (ARTIGO.test(p) ? (x.c === 'n' ? 5 : x.c === 'v' ? -4 : 0) : PEDE_VERBO.test(p) ? (x.c === 'v' ? 5 : 0) : p && x.c === 'a' ? 1.5 : 0)
  return [...l].sort((a, b) => nota(b) - nota(a))
}

/** “assustou-se” é “assustou” com um pronome preso; “amá-lo” é “amar”. */
function semPronome(s: string): { base: string; cauda: string }[] {
  const lo = /^(.+[áêíiô])-(l[oa]s?)$/.exec(s)
  if (lo) return [{ base: lo[1].slice(0, -1) + ({ á: 'ar', ê: 'er', í: 'ir', i: 'ir', ô: 'or' } as Record<string, string>)[lo[1].at(-1)!].replace('or', 'ôr'), cauda: '-' + lo[2] }]
  const m = /^(.+)-(me|te|se|lhe|lhes|nos|vos|o|a|os|as)$/.exec(s)
  return m ? [{ base: m[1], cauda: '-' + m[2] }] : []
}

export async function procurar(texto: string, antes = ''): Promise<Achado[]> {
  const forma = texto.toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ').trim()
  const direto = ordenar(await leituras(forma), forma, antes)
  if (direto.length) return direto.map(x => ({ ...x.l, verbete: x.v, cauda: '' }))
  for (const { base, cauda } of semPronome(forma)) {
    const l = (await leituras(base)).filter(x => x.l.c === 'v')
    if (l.length) return ordenar(l, base, antes).map(x => ({ ...x.l, verbete: x.v, cauda }))
  }
  return []
}

/** A escala de intensidade em que a palavra está, se estiver em alguma. */
export const escalaDe = (a: Pick<Achado, 'lema' | 'c'>): Escala | undefined => ESCALAS.find(e => e.c === a.c && e.graus.some(g => g.p === a.lema))

/** Devolve à palavra nova a caixa da antiga: CASA → LAR, Casa → Lar. */
export function comCaixa(modelo: string, novo: string) {
  if (modelo.length > 1 && modelo === modelo.toUpperCase() && modelo !== modelo.toLowerCase()) return novo.toUpperCase()
  return modelo[0] !== modelo[0].toLowerCase() ? novo[0].toUpperCase() + novo.slice(1) : novo
}
function prender(forma: string, cauda: string): string | null {
  if (!cauda) return forma
  if (!/^-l/.test(cauda)) return forma + cauda
  const m = /^(.*)([aei])r$/.exec(forma)
  return m ? m[1] + ({ a: 'á', e: 'ê', i: 'i' } as Record<string, string>)[m[2]] + cauda : null
}

/** Põe um lema na flexão da palavra selecionada: “gelado” no lugar de “frias” sai “geladas”. null quando não dá com segurança. */
function naForma(a: Achado, lema: string, g: string | undefined, x: Excecoes | 1 | undefined): string | null {
  const e: Flexivel = { c: a.c, g, ...(x === 1 ? { q: 1 as const } : x ? { x } : {}) }
  let t = a.t
  if (a.c === 'n') {
    const n = a.t[1] ?? 's', variou = a.t[0] === 'f' && a.verbete.g !== 'f' // “menina” lida como o feminino de “menino”
    if (variou && g !== 'f' && g !== '2' && !(x && x !== 1 && x.f)) return null
    t = (g === 'f' || variou ? 'f' : g === '2' ? a.t[0] : 'm') + n
  }
  const f = flexionar(lema, e, t)
  return f && prender(f, a.cauda)
}

const REGISTRO: Record<string, string> = { l: 'Tom literário', r: 'Pouco usado', c: 'Coloquial', g: 'Gíria' }
export interface Listas { escala: Opcao[]; sinonimos: Opcao[]; antonimos: Opcao[]; /** a palavra selecionada, no lugar dela na escala */ grau?: number }
export async function opcoes(a: Achado, original: string): Promise<Listas> {
  const exc = await baixar<Tabela>('excecoes')
  const e = escalaDe(a), ja = new Set([original.toLowerCase(), a.lema])
  const montar = (lema: string, g: string | undefined, mais: Partial<Opcao>): Opcao[] => {
    const forma = naForma(a, lema, g, proprio(exc, lema)?.[a.c])
    if (!forma || ja.has(forma)) return []
    ja.add(forma)
    return [{ lema, forma, g, ...mais }]
  }
  const daBase = (l: string[] | undefined) => (l ?? []).flatMap(s => { const [w, g, r] = s.split('~'); return montar(w, g || undefined, { nuance: r ? REGISTRO[r] : undefined, informal: r === 'c' || r === 'g', raro: r === 'r' }) })
  const escala = (e?.graus ?? []).filter(x => x.p !== a.lema).flatMap(x => montar(x.p, x.g, { nuance: x.nuance, grau: x.n })).sort((x, y) => x.grau! - y.grau!)
  const sinonimos = daBase(a.verbete.s)
  const antonimos = [...(e?.opostos ?? []).flatMap(s => { const [w, g] = s.split('~'); return montar(w, g, {}) }), ...daBase(a.verbete.a)]
  return { escala, sinonimos, antonimos, grau: e?.graus.find(x => x.p === a.lema)?.n }
}

const NOMES: Record<Classe, string> = { n: 'substantivo', a: 'adjetivo', v: 'verbo', d: 'advérbio', l: 'locução', o: 'palavra gramatical' }
const TEMPOS: Record<string, string> = { pi: 'presente', ii: 'pretérito imperfeito', pp: 'pretérito perfeito', mq: 'mais-que-perfeito', fi: 'futuro do presente', cd: 'futuro do pretérito', ps: 'presente do subjuntivo', is: 'imperfeito do subjuntivo', fs: 'futuro do subjuntivo', ip: 'infinitivo pessoal', im: 'imperativo' }
export function descrever(a: Achado): string {
  const nome = a.verbete.r ?? NOMES[a.c]
  if (a.c === 'n') return nome + (a.verbete.g === 'm' ? ' masculino' : a.verbete.g === 'f' ? ' feminino' : a.verbete.g === '2' ? ' de dois gêneros' : '')
  if (a.c === 'v' && a.t !== 'inf') return `${nome} · ${a.t === 'ger' ? 'gerúndio' : a.t.startsWith('par') ? 'particípio' : TEMPOS[a.t.slice(0, 2)]} de “${a.lema}”`
  return nome
}

// ---------- Concordância: só avisa, quem decide é o autor ----------
const PARES = 'o a|os as|um uma|uns umas|no na|nos nas|do da|dos das|ao à|aos às|pelo pela|pelos pelas|num numa|nuns numas|dum duma|este esta|estes estas|esse essa|esses essas|aquele aquela|aqueles aquelas|neste nesta|nestes nestas|nesse nessa|nesses nessas|naquele naquela|naqueles naquelas|deste desta|destes destas|desse dessa|desses dessas|daquele daquela|daqueles daquelas|àquele àquela|àqueles àquelas|meu minha|meus minhas|teu tua|teus tuas|seu sua|seus suas|nosso nossa|nossos nossas|vosso vossa|vossos vossas|todo toda|todos todas|outro outra|outros outras|muito muita|muitos muitas|pouco pouca|poucos poucas|tanto tanta|tantos tantas|mesmo mesma|mesmos mesmas|próprio própria|próprios próprias|nenhum nenhuma|algum alguma|alguns algumas|certo certa|certos certas|cujo cuja|cujos cujas|dois duas|ambos ambas'.split('|').map(p => p.split(' '))
export const generoDe = (a: Achado) => (a.verbete.g === 'm' || a.verbete.g === 'f' ? (a.t[0] === 'f' ? 'f' : 'm') : '')
export interface Ajuste { de: string; para: string; /** posição no texto do parágrafo */ i: number }
/** O que muda em volta quando o gênero muda: “o antigo medo” com “apreensão” pede “a antiga”. */
export async function vizinhos(paragrafo: string, ini: number, fim: number, para: 'm' | 'f'): Promise<Ajuste[]> {
  const k = para === 'f' ? 0 : 1, out: Ajuste[] = []
  const troca = async (w: string): Promise<string | null> => {
    const m = w.toLowerCase(), par = PARES.find(p => p[k] === m)
    if (par) return comCaixa(w, par[1 - k])
    const l = (await leituras(m).catch(() => [])).filter(x => x.l.c === 'a' || x.l.t.startsWith('par.') || x.l.t === 'par')
    const x = l.find(x => x.l.c === 'a') ?? l[0]
    if (!x) return null
    const gn = x.l.c === 'a' ? x.l.t : x.l.t === 'par' ? 'ms' : x.l.t.slice(4)
    if (gn[0] !== (para === 'f' ? 'm' : 'f')) return null
    const alvo = para + gn[1], f = x.l.c === 'a' ? nominal(x.l.lema, x.v, alvo) : flexionar(x.l.lema, x.v, 'par.' + alvo)
    return f && f !== m ? comCaixa(w, f) : null
  }
  let e = ini
  for (let n = 0; n < 4; n++) {
    const m = /([A-Za-zÀ-ÿ]+)\s+$/.exec(paragrafo.slice(0, e))
    if (!m) break
    const novo = await troca(m[1])
    if (!novo) break
    out.unshift({ de: m[1], para: novo, i: e - m[0].length })
    e -= m[0].length
  }
  let d = fim
  for (let n = 0; n < 2; n++) {
    const m = /^\s+([A-Za-zÀ-ÿ]+)/.exec(paragrafo.slice(d))
    if (!m || PARES.some(p => p.includes(m[1].toLowerCase()))) break
    const novo = await troca(m[1])
    if (!novo) break
    out.push({ de: m[1], para: novo, i: d + m[0].length - m[1].length })
    d += m[0].length
  }
  return out
}
/** O gênero de uma palavra solta, para conferir a concordância do que a Estrela sugeriu. */
export async function generoDaForma(forma: string): Promise<string> {
  const x = (await leituras(forma.toLowerCase()).catch(() => [])).find(x => x.l.c === 'n')
  return x && (x.v.g === 'm' || x.v.g === 'f') ? x.v.g : ''
}

// ---------- O jeito do autor: vocabulário escolhido por ele, palavras que a obra já usa e o gênero dela ----------
/** Obra passada em outro tempo ou outro mundo: a palavra antiga ou rara, que noutro livro destoaria, ali é tom. */
export const generoDeEpoca = (genero: string) => /hist[óo]ric|[ée]poca|fantasia|g[óo]tic|medieval|m[íi]tic|mitolog|[ée]pic|poesia|poema|cordel|regional/i.test(genero)
/** Quantas vezes cada forma aparece na obra. Conta feita aqui, no aparelho. */
export function usosNaObra(textos: string[]): Map<string, number> {
  const m = new Map<string, number>()
  for (const t of textos) for (const p of t.toLowerCase().match(/[a-zà-ÿ]+(?:-[a-zà-ÿ]+)*/g) ?? []) m.set(p, (m.get(p) ?? 0) + 1)
  return m
}
/** Reordena sem inventar: primeiro o que o autor prefere, depois o que a obra já usa; o raro só sobe em obra de época. */
export function aoJeito(l: Opcao[], v: Vocabulario | undefined, usos: Map<string, number>, epoca: boolean): Opcao[] {
  const x = l.map((o, i) => {
    const u = usos.get(o.forma) ?? 0, prefere = !!v?.prefere?.includes(o.lema)
    return { o: { ...o, usos: u, prefere, evita: !!v?.evita?.includes(o.lema) }, n: i - (prefere ? 100 : 0) - (u ? 2.5 : 0) + (o.raro ? (epoca ? -3 : 6) : 0) }
  })
  return x.sort((a, b) => a.n - b.n).map(y => y.o)
}

// ---------- Repetição: conta, não julga ----------
const COMUNS = new Set('ser estar ter haver ir vir fazer dizer poder dever querer ficar dar ver saber coisa vez dia ano homem mulher grande bom outro mesmo próprio todo muito pouco tudo nada algo alguém ninguém cada hora tempo parte lado casa então ainda agora depois antes sempre nunca aqui ali lá já mais menos bem mal também apenas quase talvez assim enquanto quando onde como porque'.split(' '))
export interface Repetida { lema: string; c: Classe; total: number; /** o maior ajuntamento: quantas em cerca de uma página */ juntas: number; /** muitas abrem frase ou parágrafo: costuma ser recurso, e não descuido */ anafora: boolean; formas: string[]; onde: number[] }
/** As palavras de conteúdo que mais voltam no texto, somadas em todas as flexões. Tudo no aparelho. */
export async function repetidas(texto: string, ignorar: Set<string>): Promise<Repetida[]> {
  const pos = new Map<string, number[]>(), baixo = texto.toLowerCase()
  for (const m of baixo.matchAll(/[a-zà-ÿ]+(?:-[a-zà-ÿ]+)*/g)) {
    const p = m[0].replace(/-(me|te|se|lhe|lhes|nos|vos|o|a|os|as)$/, '')
    if (p.length < 4 || COMUNS.has(p) || ignorar.has(p)) continue
    pos.set(p, [...(pos.get(p) ?? []), m.index])
  }
  // só as famílias que somam o bastante são procuradas na base: o resto nem baixa arquivo
  const familias = new Map<string, number>(), fam = (p: string) => chaveDe(p)
  for (const [p, l] of pos) familias.set(fam(p), (familias.get(fam(p)) ?? 0) + l.length)
  const palavras = Math.max(1, baixo.split(/\s+/).length), minimo = Math.max(5, Math.round(palavras / 900))
  const alvo = [...pos].filter(([p]) => familias.get(fam(p))! >= minimo)
  const soma = new Map<string, Repetida>()
  await Promise.all(alvo.map(async ([p, l]) => {
    const x = ordenar((await leituras(p)).filter(x => x.l.c === 'n' || x.l.c === 'a' || x.l.c === 'v' || x.l.c === 'd'), p, '')[0]
    if (!x || COMUNS.has(x.l.lema) || (await leituras(p)).some(y => y.l.c === 'o' && y.l.lema === p)) return
    const k = x.l.lema + '|' + x.l.c, r = soma.get(k) ?? { lema: x.l.lema, c: x.l.c, total: 0, juntas: 0, anafora: false, formas: [], onde: [] }
    r.total += l.length; r.formas.push(p); r.onde.push(...l); soma.set(k, r)
  }))
  const out = [...soma.values()].filter(r => r.total >= minimo && !ignorar.has(r.lema))
  for (const r of out) {
    r.onde.sort((a, b) => a - b)
    for (let i = 0, j = 0; j < r.onde.length; j++) { while (r.onde[j] - r.onde[i] > 1800) i++; r.juntas = Math.max(r.juntas, j - i + 1) }
    r.anafora = r.onde.filter(i => /(^|[.!?…\n—–])["“«\s]*$/.test(texto.slice(Math.max(0, i - 4), i))).length >= Math.max(3, r.total * 0.6)
  }
  return out.sort((a, b) => b.juntas - a.juntas || b.total - a.total || a.lema.localeCompare(b.lema)).slice(0, 20)
}

export function repeticoes(texto: string, a: Achado, aqui: number): { total: number; perto: number } {
  const formas = new Set<string>([a.lema]), v = a.verbete
  if (a.c === 'v') for (const c of CASAS) { const f = v.q ? null : conjugar(a.lema, c, v.x); if (f) formas.add(f) }
  else if (a.c === 'n' || a.c === 'a') for (const t of ['ms', 'fs', 'mp', 'fp']) { const f = nominal(a.lema, v, t); if (f) formas.add(f) }
  let total = 0, perto = 0
  for (const m of texto.toLowerCase().matchAll(/[a-zà-ÿ]+(?:-[a-zà-ÿ]+)*/g)) if (formas.has(m[0]) || formas.has(m[0].replace(/-(me|te|se|lhe|lhes|nos|vos|o|a|os|as)$/, ''))) { total++; if (Math.abs(m.index - aqui) < 1200) perto++ }
  return { total, perto }
}

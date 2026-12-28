// Flexão do português: o que faz “frias” encontrar “frio” na base e “geladas” sair de “gelado”.
// O mesmo código roda em dois lugares: ao montar a base (scripts/montar-lexico.ts), onde diz o que é regular e não precisa
// ser guardado, e no navegador, onde refaz as formas. Por isso não importa nada: a base guarda só as exceções à regra.

/** n substantivo · a adjetivo · v verbo · d advérbio · l locução · o outras */
export type Classe = 'n' | 'a' | 'v' | 'd' | 'l' | 'o'
/** Exceções à regra: nos nomes, f (feminino), p (plural), fp (feminino plural); nos verbos, a casa da conjugação. */
export type Excecoes = Record<string, string>
export interface Flexivel { c: Classe; /** gênero do nome: m, f ou 2 (serve aos dois) */ g?: string; x?: Excecoes; /** verbo cuja conjugação a base não garante */ q?: 1 }
/** Que forma é esta: nos nomes, ms, fs, mp, fp; nos verbos, a casa (pi1, ii3, ger…), com o gênero e o número no particípio (par.fp). */
export type Traco = string

const PESSOAS = [1, 2, 3, 4, 5, 6]
export const CASAS: string[] = ['inf', 'ger', 'par', ...['pi', 'ii', 'pp', 'mq', 'fi', 'cd', 'ps', 'is', 'fs', 'ip'].flatMap(t => PESSOAS.map(p => t + p)), 'im2', 'im5']
const TERM: Record<string, Record<string, string[]>> = {
  ar: { pi: ['o', 'as', 'a', 'amos', 'ais', 'am'], ii: ['ava', 'avas', 'ava', 'ávamos', 'áveis', 'avam'], pp: ['ei', 'aste', 'ou', 'amos', 'astes', 'aram'], mq: ['ara', 'aras', 'ara', 'áramos', 'áreis', 'aram'], ps: ['e', 'es', 'e', 'emos', 'eis', 'em'], is: ['asse', 'asses', 'asse', 'ássemos', 'ásseis', 'assem'] },
  er: { pi: ['o', 'es', 'e', 'emos', 'eis', 'em'], ii: ['ia', 'ias', 'ia', 'íamos', 'íeis', 'iam'], pp: ['i', 'este', 'eu', 'emos', 'estes', 'eram'], mq: ['era', 'eras', 'era', 'êramos', 'êreis', 'eram'], ps: ['a', 'as', 'a', 'amos', 'ais', 'am'], is: ['esse', 'esses', 'esse', 'êssemos', 'êsseis', 'essem'] },
  ir: { pi: ['o', 'es', 'e', 'imos', 'is', 'em'], ii: ['ia', 'ias', 'ia', 'íamos', 'íeis', 'iam'], pp: ['i', 'iste', 'iu', 'imos', 'istes', 'iram'], mq: ['ira', 'iras', 'ira', 'íramos', 'íreis', 'iram'], ps: ['a', 'as', 'a', 'amos', 'ais', 'am'], is: ['isse', 'isses', 'isse', 'íssemos', 'ísseis', 'issem'] },
}
const FI = ['ei', 'ás', 'á', 'emos', 'eis', 'ão'], CD = ['ia', 'ias', 'ia', 'íamos', 'íeis', 'iam'], FS = ['', 'es', '', 'mos', 'des', 'em']

/** O radical antes daquela terminação, com a troca de letra que mantém o som (ficar → fiquei, chegar → cheguei, conhecer → conheço). */
function radical(inf: string, fim: string, casa: string) {
  let r = inf.slice(0, -2)
  const conj = inf.slice(-2), frontal = /^[eéêií]/.test(fim)
  if (conj === 'ar') {
    if (frontal) r = r.replace(/qu$/, 'qu').replace(/c$/, 'qu').replace(/g$/, 'gu').replace(/ç$/, 'c')
    if (/e$/.test(r) && /^(pi|ps)[1236]$|^im2$/.test(casa)) r += 'i' // passear → passeio, passeie
  } else if (!frontal) {
    r = /gu$/.test(r) ? r.slice(0, -1) : /c$/.test(r) ? r.slice(0, -1) + 'ç' : /g$/.test(r) ? r.slice(0, -1) + 'j' : r
  }
  return r
}

/** Uma casa da conjugação. null quando a palavra não é um infinitivo que a regra conheça. */
export function conjugar(inf: string, casa: string, x?: Excecoes): string | null {
  if (x?.[casa]) return x[casa]
  if (casa === 'inf') return inf
  const conj = inf.slice(-2), T = TERM[conj], t = casa.slice(0, 2), p = Number(casa[2]) - 1
  if (!T) return null
  if (casa === 'ger') return inf.slice(0, -1) + 'ndo'
  if (casa === 'par') return inf.slice(0, -2) + (conj === 'ar' ? 'ado' : 'ido')
  if (t === 'fi') return inf + FI[p]
  if (t === 'cd') return inf + CD[p]
  if (t === 'fs' || t === 'ip') return inf + FS[p]
  if (casa === 'im2') return x?.pi3 ?? conjugar(inf, 'pi3')
  if (casa === 'im5') return inf.slice(0, -2) + (conj === 'ar' ? 'ai' : conj === 'er' ? 'ei' : 'i')
  const fim = T[t]?.[p]
  return fim === undefined ? null : radical(inf, fim, casa) + fim
}

const IGUAIS = /^(maior|menor|melhor|pior|superior|inferior|anterior|posterior|exterior|interior|ulterior|júnior|sênior|incolor|multicor|bicolor|tricolor|cortês|descortês|pedrês|montês|só|simples|reles)$/
export function feminino(m: string): string {
  if (IGUAIS.test(m)) return m
  if (/o$/.test(m)) return m.slice(0, -1) + 'a'
  if (/ão$/.test(m)) return m.slice(0, -1)
  if (/[dst]or$/.test(m) || /ol$/.test(m)) return m + 'a'
  if (/ês$/.test(m)) return m.slice(0, -2) + 'esa'
  if (/eu$/.test(m)) return m.slice(0, -1) + 'ia'
  if (/[rn]u$/.test(m)) return m + 'a'
  return m
}
export function plural(s: string): string {
  if (/ão$/.test(s)) return s.slice(0, -2) + 'ões'
  if (/[aou]l$/.test(s)) return s.slice(0, -2) + (/ol$/.test(s) && !/[áéíóúâêô]/.test(s) ? 'ó' : s.at(-2)) + 'is'
  if (/el$/.test(s)) return s.slice(0, -2) + (/[áéíóúâêô]/.test(s) ? 'eis' : 'éis')
  if (/il$/.test(s)) return /[áéíóúâêô]/.test(s) ? s.slice(0, -2) + 'eis' : s.slice(0, -1) + 's'
  if (/m$/.test(s)) return s.slice(0, -1) + 'ns'
  if (/[rzn]$/.test(s)) return s + 'es'
  if (/ês$/.test(s)) return s.slice(0, -2) + 'eses'
  if (/[áéíóú]s$/.test(s)) return s.slice(0, -2) + ({ á: 'a', é: 'e', í: 'i', ó: 'o', ú: 'u' } as Record<string, string>)[s.at(-2)!] + 'ses'
  if (/[sx]$/.test(s)) return s
  return s + 's'
}
/** ms, fs, mp ou fp de um nome. Substantivo de um gênero só não vira o outro: devolve null. */
export function nominal(lema: string, e: Flexivel, t: Traco): string | null {
  const f = t[0] === 'f', p = t[1] === 'p'
  if (e.c === 'n' && ((e.g === 'm' && f && !e.x?.f) || (e.g === 'f' && !f))) return null
  const sing = f && e.g !== 'f' && e.g !== '2' ? e.x?.f ?? feminino(lema) : lema
  if (!p) return sing
  if (f && sing !== lema) return e.x?.fp ?? plural(sing)
  return e.x?.p ?? plural(sing)
}
const TRACOS = ['ms', 'fs', 'mp', 'fp']

/** A palavra na forma pedida, ou null quando ela não chega lá com segurança. */
export function flexionar(lema: string, e: Flexivel, t: Traco): string | null {
  if (e.c === 'v') {
    const [casa, gn] = t.split('.')
    if (e.q && casa !== 'inf') return null
    // “arrepender-se” e locuções: só no infinitivo
    if (!/^[a-zà-ú]+$/.test(lema)) return casa === 'inf' ? lema : null
    const f = conjugar(lema, casa, e.x)
    return f && gn ? nominal(f, { c: 'a' }, gn) : f
  }
  if (e.c === 'n' || e.c === 'a') {
    if (/[\s-]/.test(lema)) return t === (e.g === 'f' ? 'fs' : 'ms') || (e.c === 'a' && t === 'ms') ? lema : null
    return nominal(lema, e, t)
  }
  return lema
}

const tirar = (s: string, fim: string, por = '') => (s.endsWith(fim) && s.length > fim.length ? [s.slice(0, -fim.length) + por] : [])
function singulares(f: string): string[] {
  return [f, ...tirar(f, 's'), ...tirar(f, 'es'), ...tirar(f, 'eses', 'ês'), ...tirar(f, 'ões', 'ão'), ...tirar(f, 'ães', 'ão'), ...tirar(f, 'ãos', 'ão'), ...tirar(f, 'ns', 'm'), ...tirar(f, 'is', 'l'), ...tirar(f, 'éis', 'el'), ...tirar(f, 'eis', 'el'), ...tirar(f, 'eis', 'il'), ...tirar(f, 'óis', 'ol'), ...tirar(f, 'is', 'il'),
    ...tirar(f, 'ases', 'ás'), ...tirar(f, 'uses', 'us')]
}
const masculinos = (s: string) => [s, ...tirar(s, 'a', 'o'), ...tirar(s, 'a'), ...tirar(s, 'esa', 'ês'), ...tirar(s, 'ona', 'ão'), ...tirar(s, 'ã', 'ão'), ...tirar(s, 'eia', 'eu')]
function infinitivos(f: string): string[] {
  const out = new Set<string>()
  for (let k = 0; k <= Math.min(7, f.length - 1); k++) {
    const r = f.slice(0, f.length - k)
    const rs = [r, ...tirar(r, 'qu', 'c'), ...tirar(r, 'gu', 'g'), ...tirar(r, 'c', 'ç'), ...tirar(r, 'ç', 'c'), ...tirar(r, 'j', 'g'), ...tirar(r, 'g', 'gu'), ...tirar(r, 'ei', 'e')]
    for (const x of rs) for (const t of ['ar', 'er', 'ir']) out.add(x + t)
  }
  return [...out]
}
export interface Leitura { lema: string; c: Classe; t: Traco }
/** De que palavras esta forma pode ser flexão. `ler` devolve os verbetes de um lema; `irregulares` são os lemas que a regra não alcança. */
export function analisar(forma: string, ler: (lema: string) => Flexivel[] | undefined, irregulares: string[] = []): Leitura[] {
  const out: Leitura[] = [], ja = new Set<string>()
  const por = (lema: string, c: Classe, t: Traco) => { const k = lema + '|' + c; if (!ja.has(k)) { ja.add(k); out.push({ lema, c, t }) } }
  for (const e of ler(forma) ?? []) if (e.c !== 'n' && e.c !== 'a' && e.c !== 'v') por(forma, e.c, '')
  const nomes = new Set([...singulares(forma).flatMap(masculinos), ...irregulares])
  for (const lema of nomes) for (const e of ler(lema) ?? []) {
    if (e.c !== 'n' && e.c !== 'a') continue
    const t = (e.g === 'f' ? ['fs', 'fp', 'ms', 'mp'] : TRACOS).find(t => nominal(lema, e, t) === forma)
    if (t) por(lema, e.c, t)
    else if (forma === lema.replace(/ão$/, 'ona')) por(lema, e.c, 'fs') // chorão → chorona: a regra diz “chorã”
  }
  for (const lema of new Set([...infinitivos(forma), ...irregulares])) for (const e of ler(lema) ?? []) {
    if (e.c !== 'v') continue
    // a primeira casa que serve: indicativo antes de subjuntivo, terceira pessoa (a da narração) antes da primeira
    const casa = ORDEM.find(c => conjugar(lema, c, e.x) === forma)
    if (casa) { por(lema, 'v', casa); continue }
    const par = conjugar(lema, 'par', e.x), gn = par && TRACOS.slice(1).find(t => nominal(par, { c: 'a' }, t) === forma)
    if (gn) por(lema, 'v', 'par.' + gn)
  }
  return out
}
const ORDEM = [...CASAS].sort((a, b) => peso(a) - peso(b))
function peso(c: string) { const i = CASAS.indexOf(c); return i + (c.endsWith('1') && !c.startsWith('pi') ? 2.5 : 0) }

/** Sem acento e em minúsculas: a chave que decide em que arquivo da base a palavra mora. */
export const chaveDe = (s: string) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z]/g, '').slice(0, 3)

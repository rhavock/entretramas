// Monta a base da Biblioteca Lexical (public/lexico) a partir de duas fontes de licença aberta:
//   · Wikcionário em português, extraído por kaikki.org (CC BY-SA 4.0): definições, classe, exemplos, origem, sinônimos, antônimos, flexões
//   · OpenWordnet-PT (CC BY 4.0): sinônimos por conjunto de sentido
// Uso: node scripts/montar-lexico.ts <raw-wiktextract-data.jsonl.gz> <own-pt-AAAA.MM.DD.xml>
// Só roda quando a base é atualizada; o resultado fica no repositório.
import { createReadStream, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createGunzip } from 'node:zlib'
import { createInterface } from 'node:readline'
import { analisar, CASAS, chaveDe, conjugar, feminino, plural, type Classe, type Excecoes, type Flexivel } from '../src/lexico/morfologia.ts'

type Sentido = [texto: string, marcas?: string, exemplo?: string, fonte?: string]
interface Verbete extends Flexivel { r?: string; d?: Sentido[]; o?: string; s?: string[]; a?: string[] }
interface Bruto { word: string; lang_code?: string; pos: string; pos_title: string; tags?: string[]; senses: { glosses?: string[]; tags?: string[]; raw_tags?: string[]; form_of?: { word: string }[]; examples?: { text?: string; ref?: string }[] }[]; synonyms?: { word: string }[]; antonyms?: { word: string }[]; forms?: { form: string; tags?: string[] }[]; etymology_texts?: string[] }

const [arqW, arqO] = process.argv.slice(2)
const CLASSE: Record<string, Classe> = { noun: 'n', adj: 'a', verb: 'v', adv: 'd', phrase: 'l', intj: 'o', pron: 'o', num: 'o', prep: 'o', conj: 'o', article: 'o', contraction: 'o', proverb: 'l' }
const MARCA: [RegExp, string][] = [[/^(gíria|vulgar|chulo|internet)$/i, 'gíria'], [/^(vulgar)$/i, 'vulgar'], [/^(pejorative|pejorativo)$/i, 'pejorativo'], [/^(popular|informal|colloquial|coloquial|familiar)$/i, 'coloquial'], [/^(archaic|obsolete|arcaísmo|antiquado|dated)$/i, 'antigo'], [/^(figuratively|sentido figurado|figurado)$/i, 'figurado'], [/^(poetic|poético|literary|literário)$/i, 'literário'], [/^(rare|uncommon|raro)$/i, 'raro'],
  [/^(regionalismo|northeast-brazil|southern-brazil|north-brazil|trás-os-montes|minho|galicia|alentejo|beira|algarve|açores|barroso|florianópolis|bahia|ceará|pernambuco|minas gerais|rio grande do sul|angola|moçambique|cabo verde)$/i, 'regional'], [/^portugal$/i, 'Portugal']]
const FORA = /topon|toponímia|topônimo|antropon|município|capital|constelação|astrônimo/i
const limpo = (s: string) => s.replace(/⁽[^⁾]*⁾/g, '').replace(/\s+/g, ' ').trim()
const corta = (s: string, n: number) => (s.length <= n ? s : s.slice(0, s.lastIndexOf(' ', n - 1)) + '…')

const V = new Map<string, Verbete[]>()
const formas = new Map<string, Set<string>>() // forma → lemas, como o Wikcionário declara
const sinW = new Map<string, Set<string>>(), antW = new Map<string, Set<string>>()
const flex = new Map<string, Record<string, Set<string>>>()
const k = (w: string, c: string) => w + '|' + c
const poe = <T>(m: Map<string, Set<T>>, a: string, b: T) => { const s = m.get(a) ?? new Set<T>(); s.add(b); m.set(a, s) }

/** As etiquetas do Wikcionário viram as casas da conjugação. */
function casaDe(tags: string[]): string | null {
  const t = new Set(tags)
  if (t.has('gerund')) return 'ger'
  if (t.has('participle')) return 'par'
  const p = (t.has('plural') ? 3 : 0) + (t.has('first-person') ? 1 : t.has('second-person') ? 2 : t.has('third-person') ? 3 : 0)
  if (!t.has('singular') && !t.has('plural')) return null
  if (t.has('negative')) return null
  if (t.has('affirmative')) return p === 2 || p === 5 ? 'im' + p : null
  if (t.has('personal')) return 'ip' + p
  if (t.has('subjunctive')) return (t.has('present') ? 'ps' : t.has('past') ? 'is' : 'fs') + p
  if (t.has('future')) return (t.has('present') ? 'fi' : 'cd') + p
  if (t.has('pluperfect')) return 'mq' + p
  if (t.has('past')) return (t.has('continuative') ? 'ii' : 'pp') + p
  return t.has('present') ? 'pi' + p : null
}

for await (const linha of createInterface({ input: createReadStream(arqW).pipe(createGunzip()), crlfDelay: Infinity })) {
  const d = JSON.parse(linha) as Bruto
  if (d.lang_code !== 'pt' || !(d.pos in CLASSE)) continue
  const w = d.word.replace(/’/g, "'").trim()
  if (w !== w.toLowerCase() || !/^[a-zà-ÿ][a-zà-ÿ' -]*$/.test(w) || w.length > 60) continue
  const c = CLASSE[d.pos]
  for (const s of d.senses) for (const f of s.form_of ?? []) {
    const lema = f.word.toLowerCase().trim(), g = (s.glosses?.[0] ?? '').toLowerCase()
    if (lema === w) continue
    if (c === 'v' || c === 'n' || c === 'a') poe(formas, w, lema)
    if (c === 'n' || c === 'a') {
      const casa = /^feminino (?:e |do )?plural|^plural (?:do )?feminino|^feminino,? plural/.test(g) ? 'fp' : /^plural|^masculino plural/.test(g) ? 'p' : /^feminino/.test(g) ? 'f' : ''
      if (casa) { const r = flex.get(k(lema, c)) ?? {}; (r[casa] ??= new Set()).add(w); flex.set(k(lema, c), r) }
    }
  }
  if (/^Forma /i.test(d.pos_title) || d.senses.every(s => s.form_of?.length)) continue
  const sentidos: Sentido[] = []
  for (const s of d.senses) {
    const g = limpo((s.glosses ?? []).join(' '))
    const tags = [...(s.tags ?? []), ...(s.raw_tags ?? [])]
    if (!g || s.form_of?.length || tags.some(t => FORA.test(t))) continue
    if (sentidos.length >= 8) break
    const marcas = [...new Set(tags.flatMap(t => MARCA.filter(([r]) => r.test(t)).slice(0, 1).map(m => m[1])))].slice(0, 2).join(', ')
    const e = sentidos.length < 5 ? s.examples?.find(e => e.text && e.text.length > 12 && e.text.length <= 220) : undefined
    const fonte = e?.ref ? corta(limpo(e.ref).replace(/^[\s,.;]+/, '').replace(/( ,)+/g, ','), 110) : ''
    const x: Sentido = [corta(g, 320)]
    if (marcas || e) x.push(marcas)
    if (e) x.push(limpo(e.text!))
    if (e && fonte.length > 3) x.push(fonte)
    sentidos.push(x)
  }
  if (!sentidos.length) continue
  const lista = V.get(w) ?? []
  const T = new Set(d.tags)
  const g = c === 'n' || c === 'a' ? (T.has('common') || T.has('dual') || (T.has('masculine') && T.has('feminine')) ? '2' : T.has('feminine') ? 'f' : T.has('masculine') ? 'm' : undefined) : undefined
  const v: Verbete = lista.find(e => e.c === c) ?? { c }
  if (!lista.includes(v)) lista.push(v)
  v.d = [...(v.d ?? []), ...sentidos].slice(0, 10)
  if (c === 'l' || c === 'o') v.r ??= d.pos_title.toLowerCase()
  // o gênero “2” do adjetivo diz que ele serve aos dois; do adjetivo em -o, é a página que declara a tabela inteira
  if (g && !(c === 'a' && (g !== '2' || /(o|ês|[dst]or|ão)$/.test(w)))) v.g ??= g
  const o = limpo([...new Set(d.etymology_texts ?? [])][0] ?? '')
  if (o.length > 8 && !v.o) v.o = corta(o, 260)
  for (const s of d.synonyms ?? []) poe(sinW, k(w, c), s.word.toLowerCase().trim())
  for (const s of d.antonyms ?? []) poe(antW, k(w, c), s.word.toLowerCase().trim())
  if (c === 'v' && d.forms && /^[a-zà-ú]+$/.test(w)) {
    const tab: Record<string, Set<string>> = {}
    for (const f of d.forms) { const casa = casaDe(f.tags ?? []); if (casa && /^[a-zà-ú]+$/.test(f.form)) (tab[casa] ??= new Set()).add(f.form) }
    if (Object.keys(tab).length > 30) {
      const x: Excecoes = {}
      for (const casa of CASAS) { const t = tab[casa]; if (t && !t.has(conjugar(w, casa, x) ?? '')) x[casa] = [...t][0] }
      if (tab.fs2 && !tab.fs2.has(w + 'es')) { const r = [...tab.fs2][0].slice(0, -2); x.fs1 = x.fs3 = r }
      // página com a tabela de outro verbo: as formas nem começam como ele
      const alheias = Object.values(x).filter(f => f[0] !== w[0]).length
      if (alheias < 8 || /^(ir|ser|haver|ver|vir)$/.test(w)) { if (Object.keys(x).length) v.x = x; (v as { ok?: 1 }).ok = 1 }
    }
  }
  V.set(w, lista)
}
// “mulheres” com página própria, mas que é só o plural de “mulher”: vale a palavra de origem
for (const [w, l] of V) { const f = [...(formas.get(w) ?? [])].filter(x => V.has(x)); if (!f.length) continue; const fica = l.filter(v => !(/^plural d/.test(v.d?.[0]?.[0] ?? '') || v.c === 'n' && f.some(x => plural(x) === w && x !== w || flex.get(k(x, 'n'))?.p?.has(w)))); if (fica.length) V.set(w, fica); else V.delete(w) }
console.log('verbetes', V.size, 'formas declaradas', formas.size)

// ---- nomes sem gênero declarado: a terminação diz, quando diz com segurança; senão fica sem, e a concordância não opina ----
let semGenero = 0
for (const [w, l] of V) for (const v of l) if (v.c === 'n') {
  if (w === 'mudez') v.g = 'f'
  if (v.g || /\s/.test(w)) continue
  v.g = /([çsx]ão|dade|tude|ície|agem|[êâ]ncia|ez|eza|ura|ia|[^m]a|ã)$/.test(w) ? 'f' : /(o|or|l|ume|ém|im|om|um|me|u)$/.test(w) && !/ão$/.test(w) ? 'm' : undefined
  if (!v.g) semGenero++
}
console.log('substantivos sem gênero', semGenero)
// quanto cada palavra é usada nas definições e nos exemplos do próprio Wikcionário: as que ninguém usa vão para o fim da lista
const uso = new Map<string, number>()
for (const l of V.values()) for (const v of l) for (const d of v.d ?? []) for (const t of (d[0] + ' ' + (d[2] ?? '')).toLowerCase().match(/[a-zà-ÿ]+/g) ?? []) uso.set(t, (uso.get(t) ?? 0) + 1)
const comum = (w: string) => 0.45 + Math.min(1, Math.log10(1 + (/\s|-/.test(w) ? 6 : uso.get(w) ?? 0)) / 1.6)

// ---- nomes: o que a regra de plural e feminino não acerta ----
for (const [chave, r] of flex) {
  const [w, c] = chave.split('|'), v = V.get(w)?.find(e => e.c === c)
  if (!v) continue
  const x: Excecoes = {}
  const bom = (s: Set<string>) => [...s].find(z => z.slice(0, 2) === w.slice(0, 2))
  if (r.f && (c === 'n' || v.g !== '2')) { const regra = feminino(w); if (c === 'n' ? v.g === 'm' && bom(r.f) : !r.f.has(regra) && bom(r.f)) x.f = r.f.has(regra) ? regra : bom(r.f)! }
  if (r.p && !r.p.has(plural(w)) && bom(r.p)) x.p = bom(r.p)!
  if (r.fp) { const f = x.f ?? (c === 'a' ? feminino(w) : ''); if (f && f !== w && !r.fp.has(plural(f)) && bom(r.fp)) x.fp = bom(r.fp)! }
  if (Object.keys(x).length) v.x = x
}
// verbo sem tabela de conjugação: só se confia na regra quando ele é da primeira conjugação ou termina em -ecer
let semTabela = 0
for (const [w, l] of V) for (const v of l) if (v.c === 'v') { const u = v as { ok?: 1 }; if (!u.ok && !(/^[a-zà-ú]+ar$/.test(w) && !/(d|st)ar$/.test(w.length < 6 ? w : '')) && !/ecer$/.test(w)) { v.q = 1; semTabela++ } delete u.ok }
console.log('verbos sem conjugação garantida', semTabela)

// ---- OpenWordnet-PT ----
const xml = readFileSync(arqO, 'utf8')
const desfaz = (s: string) => s.replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
const grupos = new Map<string, string[]>(), donoDe = new Map<string, string>(), opostos: [string, string][] = [], perto: [string, string][] = []
for (const m of xml.matchAll(/<LexicalEntry [\s\S]*?<\/LexicalEntry>/g)) {
  const w = desfaz(/writtenForm="([^"]*)"/.exec(m[0])![1]).toLowerCase().replace(/_/g, ' ')
  for (const s of m[0].matchAll(/<Sense id="([^"]+)" synset="([^"]+)"/g)) { grupos.set(s[2], [...(grupos.get(s[2]) ?? []), w]); donoDe.set(s[1], s[2]) }
  for (const s of m[0].matchAll(/<Sense id="([^"]+)"[^>]*>([\s\S]*?)<\/Sense>/g)) for (const r of s[2].matchAll(/relType="antonym" target="([^"]+)"|target="([^"]+)" relType="antonym"/g)) opostos.push([s[1], r[1] ?? r[2]])
}
for (const m of xml.matchAll(/<Synset id="([^"]+)"[^>]*>([\s\S]*?)<\/Synset>/g)) for (const r of m[2].matchAll(/<SynsetRelation ([^>]*)\/>/g)) if (/relType="similar"/.test(r[1])) perto.push([m[1], /target="([^"]+)"/.exec(r[1])![1]])
const CL: Record<string, Classe> = { n: 'n', a: 'a', s: 'a', v: 'v', r: 'd' }
const classeDe = (id: string) => CL[id.slice(-1)]

// ---- sinônimos e antônimos: quantas fontes concordam decide a ordem ----
const tem = (w: string, c: string) => V.get(w)?.some(e => e.c === c)
const pts = new Map<string, Map<string, number>>(), pta = new Map<string, Map<string, number>>()
const soma = (m: typeof pts, a: string, c: string, b: string, n: number) => { if (a === b || !tem(a, c) || !tem(b, c)) return; const r = m.get(k(a, c)) ?? new Map<string, number>(); r.set(b, (r.get(b) ?? 0) + n); m.set(k(a, c), r) }
const gramatical = /^(ato|ação|estado|qualidade|pessoa|coisa|parte|tipo|espécie|gênero|planta|animal|ave|peixe|objeto|lugar|forma|modo|conjunto|efeito|substância|cidade|homem|mulher|relativo|que|ser|estar|ter|fazer|haver|dar|pôr)$/
for (const [w, l] of V) for (const v of l) {
  for (const s of sinW.get(k(w, v.c)) ?? []) { soma(pts, w, v.c, s, 3); soma(pts, s, v.c, w, 1.6) }
  for (const s of antW.get(k(w, v.c)) ?? []) { soma(pta, w, v.c, s, 3); soma(pta, s, v.c, w, 2.5) }
  // “tímido; medroso; receoso”: a definição por sinônimos, que é como metade dos verbetes define
  for (const [i, [g, marcas]] of (v.d ?? []).entries()) {
    if (g.length > 90 || /gíria|vulgar|regional/.test(marcas ?? '')) continue
    const p = g.toLowerCase().replace(/\.$/, '').replace(/\([^)]*\)/g, '').split(/\s*[,;/]\s*|\s+ou\s+/).map(s => s.trim()).filter(Boolean)
    if (p.length > 6) continue
    // na lista, um item que explica (“sensação de insegurança…”) não invalida os que são sinônimos de fato
    const bons = p.filter(s => tem(s, v.c) && !gramatical.test(s))
    if (p.length - bons.length > 1 || (p.length === 1 && !bons.length)) continue
    // o primeiro sentido é o da palavra; um sentido lateral explicado (“duna, monte de areia…”) pesa pouco
    const n = i === 0 ? 2.2 : p.length === bons.length ? 1.5 : 0.7
    for (const s of bons) { soma(pts, w, v.c, s, n); soma(pts, s, v.c, w, n * 0.4) }
  }
}
for (const [id, ws] of grupos) { const c = classeDe(id); if (c && ws.length > 1 && ws.length <= 14) for (const a of ws) for (const b of ws) soma(pts, a, c, b, 0.8 + 1.2 / ws.length) }
for (const [a, b] of perto) { const c = classeDe(a); if (c) for (const x of grupos.get(a) ?? []) for (const y of grupos.get(b) ?? []) soma(pts, x, c, y, 0.35) }
for (const [a, b] of opostos) { const sa = donoDe.get(a), sb = donoDe.get(b); if (!sa || !sb) continue; const c = classeDe(sa); if (c) for (const x of grupos.get(sa) ?? []) for (const y of grupos.get(sb) ?? []) soma(pta, x, c, y, 1.2) }

const RUIM = /gíria|vulgar|coloquial|regional|pejorativo/, GASTO = /antigo|raro/
const compor = (w: string, c: Classe, m: Map<string, number> | undefined, n: number) => m && [...m].filter(([, p]) => p >= ([...m.values()].filter(q => q >= 1.35).length >= 3 ? 1.35 : 0.85)).sort((a, b) => b[1] * comum(b[0]) - a[1] * comum(a[0]) || a[0].localeCompare(b[0], 'pt')).slice(0, n).map(([s]) => {
  const e = V.get(s)!.find(e => e.c === c)!, m1 = e.d?.[0]?.[1] ?? ''
  const reg = RUIM.test(m1) ? /gíria|vulgar/.test(m1) ? 'g' : 'c' : GASTO.test(m1) ? 'r' : /literário/.test(m1) ? 'l' : ''
  // palavra~gênero~registro~? : o que a lista precisa para flexionar e avisar sem abrir outro arquivo
  return [s, c === 'n' || e.g === '2' ? e.g ?? '' : '', reg].join('~').replace(/~+$/, '')
})
for (const [w, l] of V) for (const v of l) {
  const s = compor(w, v.c, pts.get(k(w, v.c)), 18)
  if (s?.length) v.s = s
  const jaSin = new Set(s?.slice(0, 6).map(x => x.split('~')[0]))
  const a = compor(w, v.c, pta.get(k(w, v.c)), 12)?.filter(x => !jaSin.has(x.split('~')[0]))
  if (a?.length) v.a = a
}
// verbete que só existe para ser estrangeirismo ou raridade continua: “palavra não encontrada” é pior que uma definição

// ---- formas que a regra não desfaz sozinha ----
const irregular: [string, string[]][] = []
const lerV = (w: string) => V.get(w)
const cobertas = new Map<string, Set<string>>()
for (const [f, ls] of formas) cobertas.set(f, new Set([...ls].filter(l => V.has(l))))
for (const [w, l] of V) for (const v of l) if (v.x) for (const f of Object.values(v.x)) poe(cobertas, f, w)
let regra = 0
for (const [f, ls] of cobertas) {
  const achados = new Set(analisar(f, w => (chaveDe(w) === chaveDe(f) ? lerV(w) : undefined)).map(x => x.lema))
  const falta = [...ls].filter(l => !achados.has(l) && analisar(f, lerV, [l]).some(x => x.lema === l))
  if (falta.length) irregular.push([f, falta]); else regra++
}
console.log('formas pela regra', regra, 'guardadas', irregular.length)

// ---- arquivos: faixas do alfabeto de tamanho parecido, sem separar palavras de mesmas três letras ----
const por = new Map<string, { v: Record<string, Verbete[]>; f: Record<string, string | string[]> }>()
const gav = (w: string) => { const c = chaveDe(w); let g = por.get(c); if (!g) por.set(c, (g = { v: {}, f: {} })); return g }
for (const w of [...V.keys()].sort()) gav(w).v[w] = V.get(w)!
for (const [f, l] of irregular) gav(f).f[f] = l.length === 1 ? l[0] : l
const DIR = new URL('../public/lexico/', import.meta.url)
rmSync(DIR, { recursive: true, force: true }); mkdirSync(DIR, { recursive: true })
const faixas: string[] = []
let atual: { v: object; f: object } | null = null, tam = 0, total = 0, inicio = ''
const fecha = () => { if (!atual) return; const s = JSON.stringify(atual); total += s.length; writeFileSync(new URL(faixas.length + '.json', DIR), s); faixas.push(inicio) }
for (const c of [...por.keys()].sort()) {
  const g = por.get(c)!, t = JSON.stringify(g).length
  if (!atual || tam + t > 130_000) { fecha(); atual = { v: {}, f: {} }; tam = 0; inicio = c }
  Object.assign(atual.v, g.v); Object.assign(atual.f, g.f); tam += t
}
fecha()
// as exceções de conjugação e de plural das palavras que aparecem como sinônimo, num arquivo só: sem elas a lista mostraria “fazeu”
const usadas = new Set([...V.values()].flat().flatMap(v => [...(v.s ?? []), ...(v.a ?? [])].map(s => s.split('~')[0])))
const exc: Record<string, Record<string, Excecoes | 1>> = {}
for (const w of usadas) for (const v of V.get(w) ?? []) if (v.x || v.q) (exc[w] ??= {})[v.c] = v.q ? 1 : v.x!
writeFileSync(new URL('excecoes.json', DIR), JSON.stringify(exc))
const versao = process.env.LEXICO_VERSAO ?? new Date().toISOString().slice(0, 10)
writeFileSync(new URL('../src/lexico/faixas.ts', import.meta.url), `// Gerado por scripts/montar-lexico.ts: a primeira chave de cada arquivo de public/lexico.\nexport const VERSAO = '${versao}'\nexport const FAIXAS = '${faixas.join(' ')}'.split(' ')\n`)
writeFileSync(new URL('LICENCA.txt', DIR), `Biblioteca Lexical do Entretramas · base montada em ${versao}

Definições, classes, exemplos, origens, flexões e parte dos sinônimos e antônimos:
Wikcionário em português (https://pt.wiktionary.org), de autoria dos seus colaboradores, extraído por kaikki.org/wiktextract.
Licença Creative Commons Atribuição-CompartilhaIgual (CC BY-SA, https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br) e GFDL.

Parte dos sinônimos e antônimos:
OpenWordnet-PT (https://github.com/own-pt/openWordnet-PT), de Alexandre Rademaker, Valeria de Paiva e colaboradores.
Licença Creative Commons Atribuição 4.0 (CC BY 4.0). Construída a partir da Princeton WordNet 3.0 (https://wordnet.princeton.edu/license-and-commercial-use).

Mudanças: os verbetes foram selecionados, resumidos e reorganizados; as listas de sinônimos combinam as duas fontes.
Os arquivos .json desta pasta são distribuídos sob a mesma licença CC BY-SA 4.0. Isso não alcança o código do Entretramas nem as obras escritas nele.
`)
console.log('arquivos', faixas.length, 'MB', (total / 1e6).toFixed(1), 'sinônimos', [...V.values()].flat().filter(v => v.s).length, 'antônimos', [...V.values()].flat().filter(v => v.a).length, 'exceções', Object.keys(exc).length)
for (const w of (process.env.VER ?? 'medo,frio,caminhar,assustado,casa,olhar,bonito,triste,falar,escuro,gelado,grande,rapidamente,amor,correr').split(',')) for (const v of V.get(w) ?? []) console.log(w, v.c, v.g ?? '', 'S', v.s?.join(' '), 'A', v.a?.join(' '), JSON.stringify(v.x ?? '').slice(0, 120))
for (const f of ['frias', 'caminhava', 'assustados', 'geladas', 'fui', 'fez', 'disse', 'corações', 'mãos', 'chorona', 'fiquei', 'passeio', 'amáveis', 'puseram', 'cansadas', 'lençóis', 'havia', 'mulheres', 'pães', 'conheço', 'via', 'cega']) { const e = irregular.find(x => x[0] === f); console.log(f, analisar(f, w => (chaveDe(w) === chaveDe(f) || e?.[1].includes(w) ? lerV(w) : undefined), e?.[1]).map(x => `${x.lema}/${x.c}/${x.t}`).join(' ')) }

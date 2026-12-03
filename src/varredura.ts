// Varredura do manuscrito sem IA: lê o texto no próprio navegador e levanta, por regras da língua,
// os nomes próprios (personagens, lugares, objetos), as características físicas ditas no texto,
// as relações declaradas e uma cena por capítulo. Só registra o que consegue apontar no texto.
import type { Livro } from './types'
import { FINAIS, regexNomes, textoDe } from './analise'
import type { Extracao } from './esquema'

const TITULOS = new Set(['dona', 'seu', 'sr', 'sra', 'senhor', 'senhora', 'dr', 'dra', 'doutor', 'doutora', 'tio', 'tia', 'vó', 'vô', 'vovó', 'vovô', 'professor', 'professora', 'padre', 'pastor', 'irmã', 'irmão', 'sargento', 'cabo', 'tenente', 'capitão', 'major', 'coronel', 'general', 'delegado', 'delegada', 'soldado', 'mestre', 'comandante', 'detetive', 'investigador', 'investigadora', 'rei', 'rainha', 'príncipe', 'princesa', 'lorde', 'lady', 'sir', 'madame'])
const LOCAIS = new Set(['rua', 'avenida', 'av', 'praça', 'bairro', 'vila', 'morro', 'jardim', 'parque', 'bar', 'hospital', 'escola', 'colégio', 'faculdade', 'universidade', 'igreja', 'delegacia', 'estrada', 'rodovia', 'ponte', 'rio', 'lago', 'lagoa', 'serra', 'monte', 'cidade', 'estado', 'hotel', 'restaurante', 'cemitério', 'mercado', 'shopping', 'favela', 'fazenda', 'sítio', 'praia', 'ilha', 'largo', 'travessa', 'beco', 'vale', 'floresta', 'reino', 'castelo', 'porto', 'estação', 'aeroporto', 'batalhão', 'quartel', 'capela', 'catedral', 'biblioteca', 'museu', 'teatro', 'clube', 'padaria', 'lanchonete', 'locadora', 'condomínio', 'edifício', 'santa', 'santo', 'são'])
// palavras que aparecem com maiúscula sem serem nome de alguém ou de algum lugar da história
const COMUNS = new Set(['deus', 'jesus', 'cristo', 'nossa', 'senhor', 'senhora', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo', 'natal', 'páscoa', 'carnaval', 'capítulo', 'prólogo', 'epílogo', 'parte', 'fim', 'ok', 'tv', 'internet', 'ele', 'ela', 'eles', 'elas', 'eu', 'você', 'vocês', 'nós', 'tu', 'alguém', 'ninguém', 'quem', 'aquilo', 'isso', 'isto', 'tudo', 'nada', 'todos', 'todas', 'não', 'sim', 'mas', 'que', 'como', 'quando', 'onde', 'então', 'talvez', 'agora', 'depois', 'antes', 'ainda', 'assim', 'aqui', 'ali', 'lá', 'hoje', 'ontem', 'amanhã', 'meu', 'minha', 'seu', 'sua', 'esse', 'essa', 'este', 'esta', 'aquele', 'aquela', 'um', 'uma', 'o', 'a', 'os', 'as', 'no', 'na', 'em', 'de', 'do', 'da', 'se', 'já', 'só', 'por', 'para', 'com', 'sem', 'foi', 'era', 'há', 'mãe', 'pai', 'filho', 'filha', 'obrigado', 'obrigada', 'desculpa', 'desculpe', 'olha', 'vamos', 'calma', 'claro', 'certo', 'bom', 'boa', 'meus', 'nosso', 'ah', 'oh', 'ei', 'ué', 'né', 'tá', 'pois', 'porque', 'porém', 'enquanto', 'apesar', 'além', 'cada', 'outro', 'outra', 'algo', 'qual', 'será', 'eram', 'estava', 'tinha', 'havia', 'nem', 'ou', 'e', 'é'])
const FALA = new Set(['disse', 'perguntou', 'respondeu', 'falou', 'gritou', 'murmurou', 'sussurrou', 'indagou', 'retrucou', 'pensou', 'sorriu', 'riu', 'olhou', 'sentiu', 'sabia', 'viu', 'ouviu', 'pegou', 'abriu', 'entrou', 'saiu', 'correu', 'ficou', 'estava', 'era', 'tinha', 'foi', 'fez', 'queria', 'parou', 'levantou', 'virou', 'suspirou', 'assentiu', 'continuou', 'começou', 'voltou', 'chegou', 'percebeu', 'decidiu', 'explicou', 'comentou', 'completou', 'insistiu', 'concordou', 'exclamou', 'avisou', 'chamou', 'pediu', 'mandou', 'devolveu', 'brincou', 'balançou', 'ergueu', 'engoliu', 'hesitou', 'acenou', 'encarou', 'observou', 'franziu', 'respirou', 'permaneceu', 'aproximou', 'diminuiu', 'ligou', 'apertou', 'seguiu', 'deixou', 'tentou', 'conseguiu', 'precisava', 'podia', 'não', 'se', 'também', 'já', 'nunca', 'sempre', 'ainda'])
const EM = new Set(['em', 'no', 'na', 'nos', 'nas', 'até', 'pelo', 'pela', 'rumo', 'sobre'])
const ARTIGO = new Set(['o', 'a', 'um', 'uma', 'aquele', 'aquela', 'esse', 'essa', 'seu', 'sua', 'meu', 'minha', 'velho', 'velha'])
const PARENTESCO = 'irmã|irmão|mãe|pai|filho|filha|esposa|marido|mulher|namorada|namorado|noiva|noivo|tio|tia|avó|avô|primo|prima|sobrinho|sobrinha|amigo|amiga|chefe|parceiro|parceira|sócio|sócia|vizinho|vizinha|colega|padrasto|madrasta|cunhado|cunhada|sogro|sogra|neto|neta'

// características físicas: só valem com um descritor reconhecível (cor, forma), para não gravar "olhos por um instante"
const COR = 'loir[oa]s?|lour[oa]s?|castanh[oa]s?|pret[oa]s?|negr[oa]s?|ruiv[oa]s?|grisalh[oa]s?|branc[oa]s?|escur[oa]s?|clar[oa]s?|dourad[oa]s?|acinzentad[oa]s?'
const E = (d: string) => `(?:${d})(?:-\\p{L}+)?(?:\\s+e\\s+(?:${d}))?`
const TRACOS_FISICOS: [string, RegExp][] = [
  ['idade', /(?:tinha|com|de|aos|completou|fez|fazia)\s+(?:apenas\s+|só\s+)?(\d{1,3}\s+anos)/iu],
  ['cabelo', new RegExp(`\\b(?:cabelos?|cabeleira)\\s+(?:\\p{L}+\\s+)?${E(COR + '|curt[oa]s?|long[oa]s?|comprid[oa]s?|cachead[oa]s?|cresp[oa]s?|lis[oa]s?|ondulad[oa]s?|enrolad[oa]s?|raspad[oa]s?|ralos?')}`, 'iu')],
  ['olhos', new RegExp(`\\bolhos\\s+(?:\\p{L}+\\s+)?${E('azuis|azul|verdes?|castanhos|pretos|negros|escuros|claros|cinzentos|cinzas?|puxados|amendoados|cor\\s+de\\s+mel|âmbar')}`, 'iu')],
  ['pele', new RegExp(`\\b(?:pele|tez)\\s+(?:\\p{L}+\\s+)?${E('clara|morena|negra|escura|pálida|bronzeada|parda|branca|sardenta|alva')}`, 'iu')],
  ['porte', /^[,\s]*(?:era|é|sempre\s+foi)\s+(?:muito\s+|bem\s+|mais\s+|um\s+(?:homem|rapaz|garoto|menino|senhor)\s+|uma\s+(?:mulher|moça|garota|menina|senhora)\s+)?((?:alt[oa]|baix[oa]|magr[oa]|esgui[oa]|robust[oa]|corpulent[oa]|franzin[oa]|musculos[oa]|gord[oa]|fort[e])(?:\s+e\s+\p{L}+)?)/iu],
  ['marcas', /((?:cicatriz(?:es)?|sardas|tatuage(?:m|ns)|barba|bigode)(?:\s+\p{L}+){1,3})/iu],
]

// quando a frase descreve outra pessoa ("os olhos da amiga", "o rapaz de cabelo enrolado"), a característica não é de quem foi citado
const OUTREM = /(?<!\p{L})(?:mo[çc][oa]|amig[oa]|rapaz|homem|mulher|garot[oa]|menin[oa]|senhora?|velh[oa]|m[ãa]e|pai|irm[ãa]o?|filh[oa]|del[ea]s?|outr[oa]|estranh[oa]|desconhecid[oa]|policial|motorista|sujeito|cara|jovem|crian[çc]a)(?!\p{L})/iu

const NOME = /\p{Lu}[\p{L}'’-]*(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'’-]+){0,3}/gu
const min = (s: string) => s.toLowerCase()
const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map(f => f.trim()).filter(Boolean)
const cortar = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s)

interface Cand { nome: string; n: number; pessoa: number; lugar: number; objeto: number; caps: Set<number>; primeira: { cap: number; frase: string }; titulos: Map<string, number> }

export function varrer(livro: Livro): Extracao {
  const caps = livro.capitulos.map((c, i) => ({ i, c, texto: textoDe(c.html) }))
  const cands = new Map<string, Cand>()
  const minusculas = new Map<string, number>()
  for (const { texto } of caps) for (const m of texto.matchAll(/(?<!\p{L})\p{Ll}[\p{L}]+/gu)) minusculas.set(m[0], (minusculas.get(m[0]) ?? 0) + 1)
  const sem = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const inicios: { seq: string[]; depois: string; cap: number; frase: string }[] = []

  const anotar = (tokens: string[], antes: string[], depois: string, cap: number, frase: string, peso = 1) => {
    let lugar = 0, pessoa = 0, objeto = 0, titulo = ''
    while (tokens.length > 1 && TITULOS.has(min(tokens[0]).replace(/\.$/, ''))) { titulo = tokens[0]; tokens = tokens.slice(1); pessoa += 3 }
    while (tokens.length && COMUNS.has(min(tokens.at(-1)!))) tokens = tokens.slice(0, -1)
    if (!tokens.length || tokens.every(t => t.length > 1 && t === t.toUpperCase())) return
    const nome = tokens.join(' ')
    if (nome.length < 3 || (tokens.length === 1 && (COMUNS.has(min(nome)) || TITULOS.has(min(nome))))) return
    if (LOCAIS.has(min(tokens[0])) && tokens.length > 1) lugar += 5
    const a1 = min(antes.at(-1) ?? ''), a2 = min(antes.at(-2) ?? '')
    if (!titulo) {
      if (a1 === 'em') lugar += 3
      else if (EM.has(a1)) lugar += 2
      else if ((a1 === 'o' || a1 === 'a') && (a2 === 'para' || a2 === 'até')) lugar += 1
      else if (ARTIGO.has(a1)) objeto += 2
      if (FALA.has(a1)) pessoa += 2
    }
    const d = min(depois)
    if (FALA.has(d)) pessoa += 2
    else if (d.length > 3 && /(ou|eu|iu|ava|ia)$/.test(d)) pessoa += 1
    let c = cands.get(nome)
    if (!c) { c = { nome, n: 0, pessoa: 0, lugar: 0, objeto: 0, caps: new Set(), primeira: { cap, frase }, titulos: new Map() }; cands.set(nome, c) }
    c.n += peso; c.pessoa += pessoa; c.lugar += lugar; c.objeto += objeto
    c.caps.add(cap)
    if (titulo) c.titulos.set(titulo + ' ' + nome, (c.titulos.get(titulo + ' ' + nome) ?? 0) + 1)
  }

  for (const { i, texto } of caps) {
    for (const frase of frasesDe(texto)) {
      // onde uma maiúscula não quer dizer nome próprio: começo da frase e retomada de fala depois do travessão ou das aspas
      const comecos = new Set<number>()
      for (const m of frase.matchAll(/(?:^|[—–-]\s+|[“"«(]\s*|[:;]\s+)[^\p{L}]*(?=\p{Lu})/gu)) comecos.add(m.index + m[0].length)
      for (const m of frase.matchAll(NOME)) {
        const tokens = m[0].split(/\s+/)
        const depois = /^[\s]*([\p{L}]+)/u.exec(frase.slice(m.index + m[0].length))?.[1] ?? ''
        const antes = frase.slice(0, m.index).split(/[^\p{L}]+/u).filter(Boolean)
        if (comecos.has(m.index)) {
          inicios.push({ seq: tokens, depois, cap: i, frase })
          // "Quando Júlio…": a primeira palavra só abre a frase; o resto é nome no meio dela
          const resto = tokens.slice(1)
          while (resto.length && /^d[aeo]s?$/.test(resto[0])) resto.shift()
          if (resto.length && COMUNS.has(min(tokens[0]))) anotar(resto, [tokens[0]], depois, i, frase)
        } else anotar(tokens, antes, depois, i, frase)
      }
    }
  }
  // nomes que abrem frases: contam para quem já é conhecido, e revelam quem só aparece agindo ("Júlio diminuiu…")
  const abrem = new Map<string, number>()
  for (const s of inicios) if (s.seq.length === 1 && !COMUNS.has(min(s.seq[0])) && FALA.has(min(s.depois))) abrem.set(s.seq[0], (abrem.get(s.seq[0]) ?? 0) + 1)
  for (const s of inicios) {
    if (COMUNS.has(min(s.seq[0]))) continue
    const cheio = s.seq.join(' ')
    if (cands.has(cheio) || (s.seq.length === 1 && (abrem.get(cheio) ?? 0) >= 3)) anotar(s.seq, [], s.depois, s.cap, s.frase)
    else if (s.seq.length > 1 && cands.has(s.seq.slice(1).join(' '))) anotar(s.seq.slice(1), [], s.depois, s.cap, s.frase)
    else if (s.seq.length > 1 && cands.has(s.seq[0])) anotar([s.seq[0]], [], s.seq[1], s.cap, s.frase)
  }

  // palavra que o texto usa em minúscula com frequência não é nome ("Apenas", "Queria", "Casa")
  for (const c of [...cands.values()]) if (!c.nome.includes(' ') && (minusculas.get(min(c.nome)) ?? 0) > c.n * 0.3) cands.delete(c.nome)
  const apelidos = new Map<Cand, string[]>()
  const fundir = (de: Cand, em: Cand, apelido: boolean) => {
    em.n += de.n; em.pessoa += de.pessoa; em.lugar += de.lugar; em.objeto += de.objeto
    de.caps.forEach(x => em.caps.add(x))
    de.titulos.forEach((v, k) => em.titulos.set(k.replace(de.nome, em.nome), (em.titulos.get(k) ?? 0) + v))
    if (de.primeira.cap < em.primeira.cap) em.primeira = de.primeira
    if (apelido) apelidos.set(em, [...(apelidos.get(em) ?? []), de.nome, ...(apelidos.get(de) ?? [])])
    cands.delete(de.nome)
  }
  const fortes = () => [...cands.values()].filter(c => c.n >= 2).sort((a, b) => b.n - a.n)
  // "Katia" e "Kátia" são a mesma pessoa: fica a grafia mais usada
  for (const c of fortes()) { const igual = fortes().find(o => o !== c && o.n >= c.n && cands.has(c.nome) && sem(o.nome) === sem(c.nome)); if (igual) fundir(c, igual, false) }
  // "Helena" ou "Duarte" sozinhos e "Helena Duarte" são a mesma pessoa, quando só há um nome composto possível
  for (const curto of fortes().filter(c => !c.nome.includes(' '))) {
    const longos = fortes().filter(l => l.nome.startsWith(curto.nome + ' ') || l.nome.endsWith(' ' + curto.nome))
    if (longos.length === 1) fundir(curto, longos[0], true)
  }
  const tipo = (c: Cand) => ((c.lugar > c.pessoa || c.lugar >= c.n) && c.lugar >= c.objeto ? 'lugar' : c.objeto > c.pessoa && c.objeto > c.lugar ? 'objeto' : 'pessoa')
  const todos = [...cands.values()]
  const pessoas = todos.filter(c => tipo(c) === 'pessoa' && c.n >= 3 && (c.pessoa >= 2 || c.n >= 8))
  const elenco = pessoas.sort((a, b) => b.n - a.n).slice(0, 60)
  const lugares = todos.filter(c => tipo(c) === 'lugar' && c.n >= 2).sort((a, b) => b.n - a.n).slice(0, 40)
  const objetos = todos.filter(c => tipo(c) === 'objeto' && c.n >= 5).sort((a, b) => b.n - a.n).slice(0, 20)

  const nomesDe = (c: Cand) => [c.nome, ...(apelidos.get(c) ?? [])]
  const reDe = new Map(elenco.map(c => [c, regexNomes(nomesDe(c), 'u')]))
  const titulo = (k: number) => livro.capitulos[k]?.titulo || `Capítulo ${k + 1}`

  // características físicas: só quando a frase fala de um único personagem e a descrição vem logo depois do nome
  const tracos = new Map<Cand, Extracao['personagens'][number]['tracos']>()
  const pares = new Map<string, number>()
  const relacoes: Extracao['relacoes'] = []
  const porCap = caps.map(() => new Map<Cand, number>())
  const reTodos = elenco.length ? regexNomes(elenco.flatMap(nomesDe), 'gu') : null
  const dono = new Map<string, Cand>()
  for (const c of elenco) for (const n of nomesDe(c)) dono.set(n, c)
  if (reTodos) for (const { i, texto } of caps) {
    for (const par of texto.split('\n')) {
      const noPar = new Set<Cand>()
      for (const frase of frasesDe(par)) {
        const achados = [...frase.matchAll(reTodos)].map(m => ({ c: dono.get(m[1])!, i: m.index, fim: m.index + m[1].length }))
        const presentes = new Set(achados.map(a => a.c))
        presentes.forEach(c => { noPar.add(c); porCap[i].set(c, (porCap[i].get(c) ?? 0) + 1) })
        if (presentes.size === 1) {
          const { c, fim } = achados[0]
          const lista = tracos.get(c) ?? []
          const cauda = frase.slice(fim, fim + 110)
          for (const [chave, padrao] of TRACOS_FISICOS) {
            if (lista.some(t => t.chave === chave)) continue
            const m = padrao.exec(cauda)
            if (!m || OUTREM.test(cauda.slice(0, m.index)) || OUTREM.test(cauda.slice(m.index + m[0].length, m.index + m[0].length + 18))) continue
            const tokens = (m[1] ?? m[0]).trim().split(/\s+/)
            while (tokens.length > 1 && FINAIS.has(min(tokens.at(-1)!))) tokens.pop()
            if (chave !== 'marcas' || tokens.length > 1) lista.push({ chave: chave as never, valor: tokens.join(' '), trecho: frase })
          }
          tracos.set(c, lista)
        }
        if (presentes.size === 2) {
          const [x, y] = achados
          const meio = frase.slice(x.fim, achados.find(a => a.c !== x.c)!.i)
          const m = new RegExp(`^,?\\s*(?:(?:a|o|sua|seu)\\s+)?(${PARENTESCO})\\s+d[eoa]\\s*$`, 'iu').exec(meio)
          const outro = achados.find(a => a.c !== x.c)!.c
          if (m && !relacoes.some(r => (r.a === x.c.nome && r.b === outro.nome) || (r.a === outro.nome && r.b === x.c.nome))) relacoes.push({ a: x.c.nome, b: outro.nome, rotulo: min(m[1]) + ' de' })
          void y
        }
      }
      const l = [...noPar]
      for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const k = [l[a].nome, l[b].nome].sort().join('\u0001'); pares.set(k, (pares.get(k) ?? 0) + 1) }
    }
  }
  // quem divide muitas cenas, mesmo sem parentesco declarado
  for (const [k, n] of [...pares.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    const [a, b] = k.split('\u0001')
    if (n >= 5 && !relacoes.some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a))) relacoes.push({ a, b, rotulo: 'contracena com' })
  }

  const vezes = (c: Cand) => `${Math.round(c.n)} ${Math.round(c.n) === 1 ? 'menção' : 'menções'} em ${c.caps.size} ${c.caps.size === 1 ? 'capítulo' : 'capítulos'}`
  const origem = (c: Cand) => `Primeira aparição em “${titulo(c.primeira.cap)}”: “${cortar(c.primeira.frase, 180)}”`
  const cenas: Extracao['cenas'] = caps.filter(x => !x.c.avulsa && x.texto.trim()).map(({ i, c, texto }) => ({
    titulo: c.titulo || `Capítulo ${i + 1}`,
    resumo: `Abre com: “${cortar(frasesDe(texto).find(f => f.split(/\s+/).length > 5) ?? frasesDe(texto)[0] ?? '', 200)}”`,
    virada: false, quando: '', capitulo: i + 1,
    personagens: [...porCap[i].entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p.nome),
  }))

  return {
    genero: '',
    personagens: elenco.map((c, k) => ({
      nome: c.nome,
      apelidos: [...(apelidos.get(c) ?? []), ...[...c.titulos.entries()].filter(([, n]) => n >= 2).map(([t]) => t)],
      papel: k === 0 && c.n > (elenco[1]?.n ?? 0) * 1.3 ? 'Personagem mais presente no texto' : '',
      descricao: `${vezes(c)}. ${origem(c)}`,
      tracos: tracos.get(c) ?? [],
    })),
    lugares: lugares.map(c => ({ nome: c.nome, descricao: `${vezes(c)}. ${origem(c)}` })),
    objetos: objetos.map(c => ({ nome: c.nome, descricao: `${vezes(c)}. ${origem(c)}` })),
    relacoes, cenas,
  }
}

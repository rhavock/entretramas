// Varredura do manuscrito sem IA: lê o texto no próprio navegador e levanta, por regras da língua,
// os nomes próprios (personagens, lugares, objetos), as características físicas ditas no texto,
// as relações declaradas e uma cena por capítulo. Só registra o que consegue apontar no texto.
import type { Livro } from './types'
import { evidencias, frasesDe, regexNomes, textoDe, type Texto } from './analise'
import type { Extracao } from './esquema'

const TITULOS = new Set(['dona', 'seu', 'sr', 'sra', 'senhor', 'senhora', 'dr', 'dra', 'doutor', 'doutora', 'tio', 'tia', 'vó', 'vô', 'vovó', 'vovô', 'professor', 'professora', 'padre', 'pastor', 'irmã', 'irmão', 'sargento', 'cabo', 'tenente', 'capitão', 'major', 'coronel', 'general', 'delegado', 'delegada', 'soldado', 'mestre', 'comandante', 'detetive', 'investigador', 'investigadora', 'rei', 'rainha', 'príncipe', 'princesa', 'lorde', 'lady', 'sir', 'madame'])
const LOCAIS = new Set(['rua', 'avenida', 'av', 'praça', 'bairro', 'vila', 'morro', 'jardim', 'parque', 'bar', 'hospital', 'escola', 'colégio', 'faculdade', 'universidade', 'igreja', 'delegacia', 'estrada', 'rodovia', 'ponte', 'rio', 'lago', 'lagoa', 'serra', 'monte', 'cidade', 'estado', 'hotel', 'restaurante', 'cemitério', 'mercado', 'shopping', 'favela', 'fazenda', 'sítio', 'praia', 'ilha', 'largo', 'travessa', 'beco', 'vale', 'floresta', 'reino', 'castelo', 'porto', 'estação', 'aeroporto', 'batalhão', 'quartel', 'capela', 'catedral', 'biblioteca', 'museu', 'teatro', 'clube', 'padaria', 'lanchonete', 'locadora', 'condomínio', 'edifício', 'santa', 'santo', 'são'])
// palavras que aparecem com maiúscula sem serem nome de alguém ou de algum lugar da história
const COMUNS = new Set(['deus', 'jesus', 'cristo', 'nossa', 'senhor', 'senhora', 'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado', 'domingo', 'natal', 'páscoa', 'carnaval', 'capítulo', 'prólogo', 'epílogo', 'parte', 'fim', 'ok', 'tv', 'internet', 'ele', 'ela', 'eles', 'elas', 'eu', 'você', 'vocês', 'nós', 'tu', 'alguém', 'ninguém', 'quem', 'aquilo', 'isso', 'isto', 'tudo', 'nada', 'todos', 'todas', 'não', 'sim', 'mas', 'que', 'como', 'quando', 'onde', 'então', 'talvez', 'agora', 'depois', 'antes', 'ainda', 'assim', 'aqui', 'ali', 'lá', 'hoje', 'ontem', 'amanhã', 'meu', 'minha', 'seu', 'sua', 'esse', 'essa', 'este', 'esta', 'aquele', 'aquela', 'um', 'uma', 'o', 'a', 'os', 'as', 'no', 'na', 'em', 'de', 'do', 'da', 'se', 'já', 'só', 'por', 'para', 'com', 'sem', 'foi', 'era', 'há', 'mãe', 'pai', 'filho', 'filha', 'obrigado', 'obrigada', 'desculpa', 'desculpe', 'olha', 'vamos', 'calma', 'claro', 'certo', 'bom', 'boa', 'meus', 'nosso', 'ah', 'oh', 'ei', 'ué', 'né', 'tá', 'pois', 'porque', 'porém', 'enquanto', 'apesar', 'além', 'cada', 'outro', 'outra', 'algo', 'qual', 'será', 'eram', 'estava', 'tinha', 'havia', 'nem', 'ou', 'e', 'é'])
const FALA = new Set(['disse', 'perguntou', 'respondeu', 'falou', 'gritou', 'murmurou', 'sussurrou', 'indagou', 'retrucou', 'pensou', 'sorriu', 'riu', 'olhou', 'sentiu', 'sabia', 'viu', 'ouviu', 'pegou', 'abriu', 'entrou', 'saiu', 'correu', 'ficou', 'estava', 'era', 'tinha', 'foi', 'fez', 'queria', 'parou', 'levantou', 'virou', 'suspirou', 'assentiu', 'continuou', 'começou', 'voltou', 'chegou', 'percebeu', 'decidiu', 'explicou', 'comentou', 'completou', 'insistiu', 'concordou', 'exclamou', 'avisou', 'chamou', 'pediu', 'mandou', 'devolveu', 'brincou', 'balançou', 'ergueu', 'engoliu', 'hesitou', 'acenou', 'encarou', 'observou', 'franziu', 'respirou', 'permaneceu', 'aproximou', 'diminuiu', 'ligou', 'apertou', 'seguiu', 'deixou', 'tentou', 'conseguiu', 'precisava', 'podia', 'não', 'se', 'também', 'já', 'nunca', 'sempre', 'ainda'])
const EM = new Set(['em', 'no', 'na', 'nos', 'nas', 'até', 'pelo', 'pela', 'rumo', 'sobre'])
const ARTIGO = new Set(['o', 'a', 'um', 'uma', 'aquele', 'aquela', 'esse', 'essa', 'seu', 'sua', 'meu', 'minha', 'velho', 'velha'])
const PARENTESCO = 'irmã|irmão|mãe|pai|filho|filha|esposa|marido|mulher|namorada|namorado|noiva|noivo|tio|tia|avó|avô|primo|prima|sobrinho|sobrinha|amigo|amiga|chefe|parceiro|parceira|sócio|sócia|vizinho|vizinha|colega|padrasto|madrasta|cunhado|cunhada|sogro|sogra|neto|neta'

// pistas do tipo de cada lugar e objeto
const PAISES = new Set(['brasil', 'alemanha', 'estados unidos', 'uruguai', 'argentina', 'paraguai', 'chile', 'bolívia', 'peru', 'colômbia', 'venezuela', 'méxico', 'canadá', 'portugal', 'espanha', 'frança', 'itália', 'inglaterra', 'irlanda', 'holanda', 'suíça', 'áustria', 'polônia', 'rússia', 'japão', 'china', 'índia', 'angola', 'moçambique', 'cuba', 'israel', 'egito', 'austrália'])
const CIDADES = new Set(['são paulo', 'rio de janeiro', 'belo horizonte', 'salvador', 'brasília', 'curitiba', 'porto alegre', 'recife', 'fortaleza', 'manaus', 'belém', 'goiânia', 'florianópolis', 'vitória', 'campinas', 'santos', 'osasco', 'guarulhos', 'niterói', 'lisboa', 'porto', 'paris', 'londres', 'berlim', 'munique', 'roma', 'madri', 'nova york', 'nova iorque', 'buenos aires', 'montevidéu', 'tóquio', 'miami'])
const TIPO_LUGAR = new Set(['cidade', 'bairro', 'estado', 'país', 'vila', 'região', 'zona', 'favela', 'comunidade', 'distrito', 'município', 'província', 'reino', 'ilha', 'rua', 'avenida', 'praça', 'morro', 'quebrada', 'periferia'])
const TIPO_OBJETO: [string, RegExp][] = [
  ['Veículo', /(?<!\p{L})(?:carro|veículo|motor|volante|dirigi[ua]|dirigindo|estacion\p{L}+|aceler\p{L}+|pneus?|porta-malas|far[óo]is|farol|banco\s+d[eo]|para-brisa|capô|placa|moto)(?!\p{L})/iu],
  ['Arma', /(?<!\p{L})(?:arma|pistola|revólver|gatilho|disparo|dispar\p{L}+|atirou|bala|munição|espada|lâmina|faca|punhal)(?!\p{L})/iu],
  ['Livro ou documento', /(?<!\p{L})(?:livro|páginas?|carta|diário|mapa|documento|pasta|arquivo|caderno)(?!\p{L})/iu],
  ['Joia ou amuleto', /(?<!\p{L})(?:anel|colar|amuleto|medalhão|pingente|pulseira|relógio)(?!\p{L})/iu],
]
const maiuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1)

const NOME = /\p{Lu}[\p{L}'’-]*(?:\s+(?:d[aeo]s?\s+)?\p{Lu}[\p{L}'’-]+){0,3}/gu
const min = (s: string) => s.toLowerCase()
const cortar = (s: string, n: number) => (s.length > n ? s.slice(0, n).replace(/\s+\S*$/, '') + '…' : s)

interface Cand { nome: string; n: number; pessoa: number; lugar: number; objeto: number; caps: Set<number>; primeira: { cap: number; frase: string }; titulos: Map<string, number>; tipos: Map<string, number> }
export interface Campo { rotulo: string; valor: string }
/** além do que a IA também devolve, a varredura traz a ficha técnica de cada item (chave: "tipo|nome") */
export type Varredura = Extracao & { campos: Record<string, Campo[]> }

export function varrer(livro: Livro): Varredura {
  const caps = livro.capitulos.map((c, i) => ({ i, c, texto: textoDe(c.html) }))
  const cands = new Map<string, Cand>()
  const minusculas = new Map<string, number>()
  for (const { texto } of caps) for (const m of texto.matchAll(/(?<!\p{L})\p{Ll}[\p{L}]+/gu)) minusculas.set(m[0], (minusculas.get(m[0]) ?? 0) + 1)
  const sem = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
  const inicios: { seq: string[]; depois: string; cap: number; frase: string }[] = []

  const anotar = (tokens: string[], antes: string[], depois: string, cap: number, frase: string, peso = 1) => {
    let lugar = 0, pessoa = 0, objeto = 0, titulo = '', tipoLugar = ''
    while (tokens.length > 1 && TITULOS.has(min(tokens[0]).replace(/\.$/, ''))) { titulo = tokens[0]; tokens = tokens.slice(1); pessoa += 3 }
    while (tokens.length && COMUNS.has(min(tokens.at(-1)!))) tokens = tokens.slice(0, -1)
    if (!tokens.length || tokens.every(t => t.length > 1 && t === t.toUpperCase())) return
    const nome = tokens.join(' ')
    if (nome.length < 3 || (tokens.length === 1 && (COMUNS.has(min(nome)) || TITULOS.has(min(nome))))) return
    if (LOCAIS.has(min(tokens[0])) && tokens.length > 1) lugar += 5
    const a1 = min(antes.at(-1) ?? ''), a2 = min(antes.at(-2) ?? '')
    if (!titulo) {
      // "o cabo Morais", "a cidade de Santos"
      if (TITULOS.has(a1) && a1 !== 'seu') { titulo = a1; pessoa += 3 }
      if (/^d[aeo]s?$/.test(a1) && TIPO_LUGAR.has(a2)) { tipoLugar = a2; lugar += 4 }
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
    if (!c) { c = { nome, n: 0, pessoa: 0, lugar: 0, objeto: 0, caps: new Set(), primeira: { cap, frase }, titulos: new Map(), tipos: new Map() }; cands.set(nome, c) }
    if (tipoLugar) c.tipos.set(tipoLugar, (c.tipos.get(tipoLugar) ?? 0) + 1)
    c.n += peso; c.pessoa += pessoa; c.lugar += lugar; c.objeto += objeto
    c.caps.add(cap)
    if (titulo) c.titulos.set(min(titulo), (c.titulos.get(min(titulo)) ?? 0) + 1)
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
    de.titulos.forEach((v, k) => em.titulos.set(k, (em.titulos.get(k) ?? 0) + v))
    de.tipos.forEach((v, k) => em.tipos.set(k, (em.tipos.get(k) ?? 0) + v))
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
  const conhecido = (c: Cand) => PAISES.has(min(c.nome)) || CIDADES.has(min(c.nome))
  const tipo = (c: Cand) => (conhecido(c) || ((c.lugar > c.pessoa || c.lugar >= c.n) && c.lugar >= c.objeto) ? 'lugar' : c.objeto > c.pessoa && c.objeto > c.lugar ? 'objeto' : 'pessoa')
  const todos = [...cands.values()]
  const pessoas = todos.filter(c => tipo(c) === 'pessoa' && c.n >= 3 && (c.pessoa >= 2 || c.n >= 8))
  const elenco = pessoas.sort((a, b) => b.n - a.n).slice(0, 60)
  const lugares = todos.filter(c => tipo(c) === 'lugar' && (c.n >= 3 || (c.n >= 2 && (conhecido(c) || c.tipos.size > 0 || LOCAIS.has(min(c.nome.split(' ')[0])))))).sort((a, b) => b.n - a.n).slice(0, 40)
  const objetos = todos.filter(c => tipo(c) === 'objeto' && c.n >= 5).sort((a, b) => b.n - a.n).slice(0, 20)

  const nomesDe = (c: Cand) => [c.nome, ...(apelidos.get(c) ?? [])]
  const titulo = (k: number) => livro.capitulos[k]?.titulo || `Capítulo ${k + 1}`
  const texto: Texto = { caps: caps.map(x => ({ id: x.c.id, titulo: x.c.titulo, pars: x.texto.split('\n').map(frasesDe).filter(p => p.length) })) }

  // quem aparece com quem (e onde, e com o quê), frase a frase
  const pares = new Map<string, number>()
  const relacoes: Extracao['relacoes'] = []
  const porCap = caps.map(() => new Map<Cand, number>())
  const junto = new Map<Cand, Map<Cand, number>>() // lugar ou objeto → personagens por perto
  const pistas = new Map<Cand, Map<string, number>>() // objeto → tipos sugeridos pelo contexto
  const itens = [...elenco, ...lugares, ...objetos]
  const reTodos = itens.length ? regexNomes(itens.flatMap(nomesDe), 'gu') : null
  const dono = new Map<string, Cand>()
  for (const c of itens) for (const n of nomesDe(c)) dono.set(n, c)
  const ehPessoa = new Set(elenco), ehObjeto = new Set(objetos)
  if (reTodos) for (const { i, texto: t } of caps) {
    for (const par of t.split('\n')) {
      const noPar = new Set<Cand>()
      for (const frase of frasesDe(par)) {
        const todosAchados = [...frase.matchAll(reTodos)].map(m => ({ c: dono.get(m[1])!, i: m.index, fim: m.index + m[1].length }))
        const achados = todosAchados.filter(a => ehPessoa.has(a.c))
        const presentes = new Set(achados.map(a => a.c))
        presentes.forEach(c => { noPar.add(c); porCap[i].set(c, (porCap[i].get(c) ?? 0) + 1) })
        for (const coisa of new Set(todosAchados.filter(a => !ehPessoa.has(a.c)).map(a => a.c))) {
          noPar.add(coisa)
          if (ehObjeto.has(coisa)) for (const [rot, re] of TIPO_OBJETO) if (re.test(frase)) { const m = pistas.get(coisa) ?? new Map(); m.set(rot, (m.get(rot) ?? 0) + 1); pistas.set(coisa, m) }
        }
        if (presentes.size === 2) {
          const x = achados[0]
          const y = achados.find(a => a.c !== x.c)!
          const m = new RegExp(`^,?\\s*(?:(?:a|o|sua|seu)\\s+)?(${PARENTESCO})\\s+d[eoa]\\s*$`, 'iu').exec(frase.slice(x.fim, y.i))
          if (m && !relacoes.some(r => (r.a === x.c.nome && r.b === y.c.nome) || (r.a === y.c.nome && r.b === x.c.nome))) relacoes.push({ a: x.c.nome, b: y.c.nome, rotulo: min(m[1]) + ' de', tipo: 'familiar', capitulo: i + 1, trecho: frase.trim() })
        }
      }
      const l = [...noPar].filter(c => ehPessoa.has(c))
      for (let a = 0; a < l.length; a++) for (let b = a + 1; b < l.length; b++) { const k = [l[a].nome, l[b].nome].sort().join('\u0001'); pares.set(k, (pares.get(k) ?? 0) + 1) }
      for (const coisa of noPar) if (!ehPessoa.has(coisa)) { const m = junto.get(coisa) ?? new Map<Cand, number>(); l.forEach(p => m.set(p, (m.get(p) ?? 0) + 1)); junto.set(coisa, m) }
    }
  }
  const parentescos = [...relacoes]
  // quem divide muitas cenas, mesmo sem parentesco declarado
  const parceiros = new Map<string, string[]>()
  for (const [k, n] of [...pares.entries()].sort((a, b) => b[1] - a[1])) {
    if (n < 5) break
    const [a, b] = k.split('\u0001')
    parceiros.set(a, [...(parceiros.get(a) ?? []), b]); parceiros.set(b, [...(parceiros.get(b) ?? []), a])
    if (relacoes.length < parentescos.length + 12 && !relacoes.some(r => (r.a === a && r.b === b) || (r.a === b && r.b === a))) relacoes.push({ a, b, rotulo: 'contracena com', tipo: 'indefinida', capitulo: 0, trecho: '' })
  }

  // características físicas: só entra na ficha o que a frase diz deste personagem, com a citação
  const tracos = new Map<Cand, Extracao['personagens'][number]['tracos']>()
  for (const c of elenco) {
    const lista: Extracao['personagens'][number]['tracos'] = []
    for (const e of evidencias(texto, nomesDe(c), elenco.filter(o => o !== c).flatMap(nomesDe)))
      if (e.forca === 'forte' && !lista.some(t => t.chave === e.chave)) lista.push({ chave: e.chave as never, valor: e.valor, trecho: e.trecho })
    tracos.set(c, lista)
  }

  // ficha técnica de cada item
  const campos: Record<string, Campo[]> = {}
  const onde = (c: Cand) => {
    const ks = [...c.caps].sort((a, b) => a - b)
    return ks.length <= 3 ? ks.map(k => `“${titulo(k)}”`).join(', ') : `${ks.length} capítulos, de “${titulo(ks[0])}” a “${titulo(ks.at(-1)!)}”`
  }
  const comuns = (c: Cand) => [{ rotulo: 'Aparece em', valor: onde(c) }, { rotulo: 'Menções no texto', valor: String(Math.round(c.n)) }]
  const maisFrequente = (m: Map<string, number>, minimo: number) => [...m.entries()].sort((a, b) => b[1] - a[1]).find(([, n]) => n >= minimo)?.[0]
  const vizinhos = (c: Cand) => [...(junto.get(c)?.entries() ?? [])].sort((a, b) => b[1] - a[1]).filter(([, n]) => n >= 2).slice(0, 5).map(([p]) => p.nome).join(', ')
  elenco.forEach((c, k) => {
    const lista: Campo[] = []
    if (k === 0 && c.n > (elenco[1]?.n ?? 0) * 1.3) lista.push({ rotulo: 'Papel na história', valor: 'Protagonista (personagem mais presente no texto)' })
    const oficio = maisFrequente(c.titulos, 2)
    if (oficio) lista.push({ rotulo: 'Ocupação ou título', valor: maiuscula(oficio) })
    const vinculos = parentescos.flatMap(r => (r.a === c.nome ? [`${r.rotulo} ${r.b}`] : r.b === c.nome ? [`${r.a} é ${r.rotulo.replace(/ de$/, '')}`] : []))
    if (vinculos.length) lista.push({ rotulo: 'Vínculos', valor: vinculos.join('; ') })
    const com = (parceiros.get(c.nome) ?? []).slice(0, 4)
    if (com.length) lista.push({ rotulo: 'Contracena com', valor: com.join(', ') })
    campos['personagem|' + c.nome] = [...lista, ...comuns(c)]
  })
  for (const c of lugares) {
    const lista: Campo[] = []
    const t = PAISES.has(min(c.nome)) ? 'País' : CIDADES.has(min(c.nome)) ? 'Cidade' : LOCAIS.has(min(c.nome.split(' ')[0])) && !/^s(?:ão|anta|anto)$/i.test(c.nome.split(' ')[0]) ? c.nome.split(' ')[0] : maisFrequente(c.tipos, 1) ?? ''
    if (t) lista.push({ rotulo: 'Tipo', valor: maiuscula(min(t)) })
    if (vizinhos(c)) lista.push({ rotulo: 'Quem aparece aqui', valor: vizinhos(c) })
    campos['lugar|' + c.nome] = [...lista, ...comuns(c)]
  }
  for (const c of objetos) {
    const lista: Campo[] = []
    const t = maisFrequente(pistas.get(c) ?? new Map(), Math.max(2, c.n * 0.15))
    if (t) lista.push({ rotulo: 'Tipo', valor: t })
    if (vizinhos(c)) lista.push({ rotulo: 'Aparece com', valor: vizinhos(c) })
    campos['objeto|' + c.nome] = [...lista, ...comuns(c)]
  }

  const origem = (c: Cand) => `Primeira aparição em “${titulo(c.primeira.cap)}”: “${cortar(c.primeira.frase, 180)}”`
  const cenas: Extracao['cenas'] = caps.filter(x => !x.c.avulsa && x.texto.trim()).map(({ i, c, texto }) => ({
    titulo: c.titulo || `Capítulo ${i + 1}`,
    resumo: `Abre com: “${cortar(frasesDe(texto).find(f => f.split(/\s+/).length > 5) ?? frasesDe(texto)[0] ?? '', 200)}”`,
    virada: false, quando: '', capitulo: i + 1,
    personagens: [...porCap[i].entries()].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([p]) => p.nome),
  }))

  return {
    genero: '',
    personagens: elenco.map(c => ({
      nome: c.nome,
      apelidos: apelidos.get(c) ?? [],
      papel: '',
      descricao: origem(c),
      tracos: tracos.get(c) ?? [],
      ocupacao: '', personalidade: '', objetivo: '', origem: '',
    })),
    lugares: lugares.map(c => ({ nome: c.nome, descricao: origem(c), tipo: '', localizacao: '', atmosfera: '', importancia: '' })),
    objetos: objetos.map(c => ({ nome: c.nome, descricao: origem(c), tipo: '', dono: '', aparencia: '', importancia: '' })),
    relacoes, cenas, campos,
  }
}

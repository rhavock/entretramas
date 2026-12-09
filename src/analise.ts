import type { Ficha, Livro } from './types'

export const TRACOS = [
  { chave: 'idade', rotulo: 'Idade', exemplo: 'trinta e poucos anos' },
  { chave: 'cabelo', rotulo: 'Cabelo', exemplo: 'castanhos, curtos' },
  { chave: 'olhos', rotulo: 'Olhos', exemplo: 'castanhos-escuros' },
  { chave: 'pele', rotulo: 'Pele', exemplo: 'morena' },
  { chave: 'porte', rotulo: 'Altura e porte', exemplo: 'alto e magro' },
  { chave: 'marcas', rotulo: 'Marcas e cicatrizes', exemplo: 'cicatriz na sobrancelha' },
  { chave: 'vestimenta', rotulo: 'Vestimenta', exemplo: 'jaqueta de couro, sempre' },
]

/** Campos que toda ficha técnica deveria ter, por tipo. O que faltar vira sugestão de preenchimento. */
export const FICHA_TECNICA: Record<Ficha['tipo'], { rotulo: string; exemplo: string }[]> = {
  personagem: [
    { rotulo: 'Papel na história', exemplo: 'protagonista, antagonista, mentor, aliado…' },
    { rotulo: 'Ocupação ou título', exemplo: 'policial, estudante, médica…' },
    { rotulo: 'Vínculos', exemplo: 'irmã de…, namorado de…, chefe de…' },
    { rotulo: 'Personalidade', exemplo: 'impulsivo, leal, desconfiado…' },
    { rotulo: 'Objetivo na história', exemplo: 'o que esta pessoa quer e o que a impede' },
    { rotulo: 'Origem', exemplo: 'de onde vem, onde mora' },
  ],
  lugar: [
    { rotulo: 'Tipo', exemplo: 'cidade, bairro, casa, bar, país…' },
    { rotulo: 'Localização', exemplo: 'onde fica, perto de quê' },
    { rotulo: 'Aparência e atmosfera', exemplo: 'como é, o que se vê, ouve e sente ali' },
    { rotulo: 'Importância na história', exemplo: 'o que acontece neste lugar' },
  ],
  objeto: [
    { rotulo: 'Tipo', exemplo: 'veículo, arma, carta, joia…' },
    { rotulo: 'Dono ou portador', exemplo: 'com quem fica' },
    { rotulo: 'Aparência', exemplo: 'cor, tamanho, estado de conservação' },
    { rotulo: 'Importância na história', exemplo: 'para que serve na trama' },
  ],
}

export const FINAIS = new Set(['e', 'que', 'com', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'a', 'o', 'as', 'os', 'um', 'uma', 'quando', 'enquanto', 'mas', 'para', 'por', 'se', 'como', 'ao', 'à', 'ele', 'ela', 'sua', 'seu', 'lhe', 'era', 'eram', 'pelo', 'pela', 'até', 'sem', 'sob', 'sobre'])
const PARA = new Set(['e', 'que', 'quando', 'enquanto', 'mas', 'se', 'como', 'ele', 'ela', 'era', 'eram', 'lhe', 'para', 'ao', 'à', 'até', 'sem', 'porque', 'pois', 'já', 'não'])

export function textoDe(html: string) {
  const d = new DOMParser().parseFromString(html, 'text/html')
  return [...d.body.children].map(e => e.textContent ?? '').join('\n')
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const nomesDe = (f: Ficha) => [f.nome, ...f.apelidos.split(',')].map(s => s.trim()).filter(s => s.length > 1)
export function regexNomes(nomes: string[], flags = 'iu') {
  return new RegExp(`(?<!\\p{L})(${[...nomes].sort((a, b) => b.length - a.length).map(esc).join('|')})(?!\\p{L})`, flags)
}

// ---- texto do livro em capítulos, parágrafos e frases (lido uma vez por versão do manuscrito)
export interface Texto { caps: { id: string; titulo: string; pars: string[][] }[] }
export const frasesDe = (t: string) => t.split(/(?<=[.!?…])\s+|\n+/).map(f => f.trim()).filter(Boolean)
export const chaveTexto = (l: Livro) => l.id + ':' + l.capitulos.map(c => c.id + c.html.length).join(',')
let memo: { chave: string; texto: Texto } | undefined
export function lerTexto(livro: Livro): Texto {
  const chave = chaveTexto(livro)
  if (memo?.chave !== chave) memo = { chave, texto: { caps: livro.capitulos.map(c => ({ id: c.id, titulo: c.titulo, pars: textoDe(c.html).split('\n').map(frasesDe).filter(p => p.length) })) } }
  return memo.texto
}

// ---- características físicas: só valem com um descritor reconhecível, para não registrar "estreitou os olhos" ou "cantava alto"
const UNI = 'um|uma|dois|duas|três|quatro|cinco|seis|sete|oito|nove'
const NUM = `(?:\\d{1,3}|(?:dez|onze|doze|treze|catorze|quatorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)(?:\\s+e\\s+(?:${UNI}))?)`
const COR = 'loir[oa]s?|lour[oa]s?|castanh[oa]s?|pret[oa]s?|negr[oa]s?|ruiv[oa]s?|grisalh[oa]s?|branc[oa]s?|escur[oa]s?|clar[oa]s?|dourad[oa]s?|acinzentad[oa]s?|platinad[oa]s?'
const CABELO = COR + '|curt[oa]s?|long[oa]s?|comprid[oa]s?|cachead[oa]s?|cresp[oa]s?|lis[oa]s?|ondulad[oa]s?|enrolad[oa]s?|encaracolad[oa]s?|raspad[oa]s?|ralos?|desgrenhad[oa]s?|pres[oa]s?|trançad[oa]s?'
const OLHOS = 'azuis|azul|verdes?|castanhos|pretos|negros|escuros|claros|cinzentos|cinzas?|puxados|amendoados|cor\\s+de\\s+mel|âmbar|esverdeados|azulados'
const PELE = 'clara|morena|negra|escura|pálida|bronzeada|parda|branca|sardenta|alva|queimada\\s+de\\s+sol|enrugada'
const PORTE = 'alt[oa]|baix[oa]|baixinh[oa]|magr[oa]|magrel[oa]|esgui[oa]|robust[oa]|corpulent[oa]|franzin[oa]|musculos[oa]|gord[oa]|forte|atarracad[oa]|grandalh(?:ão|ona)|miúd[oa]|esbelt[oa]|troncud[oa]|parrud[oa]'
const lista = (d: string) => `(?:${d})(?:-\\p{L}+)?(?:(?:\\s+e\\s+|,\\s+)(?:${d}))*`
const ATE2 = '(?:(?!que\\b|de\\b|se\\b)\\p{L}+\\s+){0,2}?'
const re = (s: string) => new RegExp(s, 'giu')

/** colado: só vale encostado no nome ("Helga, loira,"); fraca: nunca entra sozinha na ficha (roupa muda de cena para cena) */
const FISICOS: { chave: string; re: RegExp; colado?: boolean; fraca?: boolean }[] = [
  { chave: 'idade', re: re(`(?<!\\p{L})(?:tinha|tem|com|de|aos|completou|completara|fez|fazia|beirava)\\s+(?:apenas\\s+|só\\s+|seus\\s+)?((?:mais\\s+de\\s+|uns\\s+|quase\\s+|cerca\\s+de\\s+)?${NUM}\\s+anos)(?!\\s+(?:depois|atrás|antes|mais|de\\s+(?!idade)))`) },
  { chave: 'idade', re: re(`(?<!\\p{L})((?:na\\s+casa\\s+dos|beirando\\s+os|perto\\s+dos|passava\\s+dos)\\s+${NUM}(?:\\s+anos)?)`) },
  { chave: 'cabelo', re: re(`(?<!\\p{L})((?:cabelos?|cabeleira|franja|tranças?|cachos)\\s+${ATE2}${lista(CABELO)})`) },
  { chave: 'cabelo', re: re(`^[,\\s]*(?:(?:a|o|um|uma)\\s+)?(loir[oa]|ruiv[oa]|grisalh[oa]|careca|calv[oa])(?!\\p{L})`), colado: true },
  { chave: 'cabelo', re: re(`(?<!\\p{L})(?:era|é|estava|ficou|ficara)\\s+(?:completamente\\s+|quase\\s+|meio\\s+)?(careca|calv[oa]|grisalh[oa])(?!\\p{L})`) },
  { chave: 'olhos', re: re(`(?<!\\p{L})(olhos\\s+${ATE2}${lista(OLHOS)})`) },
  { chave: 'pele', re: re(`(?<!\\p{L})((?:pele|tez)\\s+${ATE2}${lista(PELE)})`) },
  { chave: 'porte', re: re(`(?<!\\p{L})(?:era|é|parecia|sempre\\s+foi)\\s+(?:(?:muito|bem|um\\s+pouco|tão|bastante|um\\s+tanto)\\s+)?(${lista(PORTE)})(?!\\p{L})`) },
  { chave: 'porte', re: re(`(?<!\\p{L})(?:homem|mulher|rapaz|garot[oa]|menin[oa]|sujeito|senhora?|mo[çc][oa]|figura|corpo|jovem|cara|tipo)\\s+(${lista(PORTE)})(?!\\p{L})`) },
  { chave: 'porte', re: re(`(?<!\\p{L})(ombros\\s+largos|quase\\s+dois\\s+metros|dois\\s+metros\\s+de\\s+altura|um\\s+metro\\s+e\\s+\\p{L}+(?:\\s+e\\s+\\p{L}+)?|\\d[,.]\\d{2}\\s*m(?:etros?)?(?!\\p{L}))`) },
  { chave: 'marcas', re: re(`(?<!\\p{L})((?:(?:longa|espessa|rala|cerrada|grisalha|branca)\\s+)?(?:cicatriz(?:es)?|sardas|tatuage(?:m|ns)|barba|bigode|cavanhaque|costeletas|covinhas?|piercing|marca\\s+de\\s+nascen[çc]a|óculos|aparelho\\s+nos\\s+dentes)(?!\\p{L})(?:\\s+[\\p{L}-]+){0,4})`) },
  { chave: 'vestimenta', re: re(`(?<!\\p{L})(?:vestia|usava|trajava|envergava)\\s+((?:[\\p{L}-]+\\s*){1,7})`), fraca: true },
]

// quando a frase descreve outra pessoa ("os olhos da amiga", "o rapaz de cabelo enrolado"), a característica não é de quem foi citado
const OUTREM = /(?<!\p{L})(?:mo[çc][oa]|amig[oa]|rapaz|homem|mulher|garot[oa]|menin[oa]|senhora?|velh[oa]|m[ãa]e|pai|irm[ãa]o?|filh[oa]|del[ea]s?|outr[oa]|estranh[oa]|desconhecid[oa]|policial|motorista|sujeito|cara|jovem|crian[çc]a|alem[ãa]o?|vizinh[oa]|colega|chefe|médic[oa]|namorad[oa]|marido|esposa)(?!\p{L})/iu
// …a não ser que seja um aposto do próprio personagem: "Morais, um homem de barba grisalha"
const APOSTO = /^[,\s—–-]*(?:(?:ele|ela)\s+)?(?:(?:era|é|parecia|continuava|sempre\s+foi)\s+)?(?:(?:um|uma|o|a)\s+(?:\p{L}+\s+){1,3})?(?:(?:de|com|tinha|tem|os|as|seus|suas|e)\s+){0,2}$/iu
// quem "percebeu", "viu" ou "olhou para" está descrevendo outra pessoa
const PERCEBE = /(?<!\p{L})(?:percebeu|percebia|notou|notava|viu|via|reparou|observou|observava|olhou|olhava|encarou|encarava|fitou|fitava|avistou|admirou|admirava|reconheceu|para|contra)(?!\p{L})/iu
const alheio = (t: string) => PERCEBE.test(t) || (OUTREM.test(t) && !APOSTO.test(t))
const RETOMA = /^(?:Ele|Ela|Seus?|Suas?|Tinha|Era|Usava|Vestia|Os\s+(?:cabelos|olhos)|O\s+cabelo|A\s+pele|Devia\s+ter|Aparentava)(?!\p{L})/u

function valorDe(chave: string, bruto: string) {
  let tokens = bruto.trim().replace(/[,;:]+$/, '').split(/\s+/)
  if (chave === 'marcas' || chave === 'vestimenta') {
    const corte = tokens.findIndex((t, i) => i > 0 && PARA.has(t.toLowerCase()) && !(t.toLowerCase() === 'por' && tokens[i + 1]?.toLowerCase() === 'fazer'))
    if (corte > 0) tokens = tokens.slice(0, corte)
  }
  while (tokens.length > 1 && FINAIS.has(tokens.at(-1)!.toLowerCase())) tokens.pop()
  return tokens.join(' ')
}

export interface Sugestao {
  chave: string
  valor: string
  trecho: string
  capituloId: string
  capitulo: string
  /** forte: a frase descreve este personagem; fraca: a descrição está perto do nome, mas pode ser de outra pessoa */
  forca: 'forte' | 'fraca'
}

/** Descrições físicas ditas pelo texto sobre quem atende por `nomes`. `outros` são os demais personagens conhecidos. */
export function evidencias(texto: Texto, nomes: string[], outros: string[]): Sugestao[] {
  nomes = nomes.filter(n => n.trim().length > 1)
  if (!nomes.length) return []
  const meu = regexNomes(nomes, 'giu')
  const deles = outros.length ? regexNomes(outros, 'giu') : null
  const out: Sugestao[] = []
  const vistos = new Map<string, Sugestao>()
  const por = (s: Sugestao) => {
    const id = s.chave + '|' + s.valor.toLowerCase()
    const antes = vistos.get(id)
    if (!antes) { vistos.set(id, s); out.push(s) } else if (antes.forca === 'fraca' && s.forca === 'forte') Object.assign(antes, s)
  }
  for (const cap of texto.caps) {
    for (const par of cap.pars) {
      let foco = false // a frase anterior falava só deste personagem
      for (const frase of par) {
        const eu = [...frase.matchAll(meu)].map(m => ({ i: m.index, fim: m.index + m[0].length }))
        const eles = deles ? [...frase.matchAll(deles)].map(m => ({ i: m.index, fim: m.index + m[0].length })).filter(o => !eu.some(e => o.i < e.fim && e.i < o.fim)) : []
        const retoma = !eu.length && !eles.length && foco && RETOMA.test(frase)
        if (eu.length || retoma) {
          for (const p of FISICOS) {
            for (const m of frase.matchAll(p.re)) {
              const bruto = m[1] ?? m[0]
              const ini = m.index + m[0].indexOf(bruto), fim = ini + bruto.length
              let forca: Sugestao['forca'] | null = null
              if (p.colado) continue // ancorado: é testado abaixo, no que vem logo depois de cada menção
              if (/(?<!\p{L})del[ea]s?(?!\p{L})/iu.test(bruto)) continue
              // retomada ("Ele tinha…") quase sempre é do personagem da frase anterior, mas não dá para garantir: fica como pista
              if (retoma) forca = alheio(frase.slice(0, ini)) ? null : 'fraca'
              else {
                const antes = eu.filter(e => e.fim <= m.index).at(-1)
                const vao = antes ? frase.slice(antes.fim, m.index) : ''
                const posse = new RegExp(`^\\s+d[aeo]\\s+(?:\\p{Ll}+\\s+)?(?:${nomes.map(esc).join('|')})(?!\\p{L})`, 'iu').test(frase.slice(fim))
                const deOutro = /^\s+d[aeo]s?\s+/iu.test(frase.slice(fim)) && !posse && (OUTREM.test(frase.slice(fim, fim + 22)) || eles.some(o => o.i >= fim && o.i - fim < 14))
                if (posse) forca = 'forte'
                else if (deOutro) forca = null
                else if (antes && vao.length <= 130 && !alheio(vao) && !eles.some(o => o.i >= antes.fim && o.i < m.index)) forca = 'forte'
                else if (!eles.length && !alheio(frase.slice(0, m.index))) forca = 'fraca'
              }
              if (!forca) continue
              const valor = valorDe(p.chave, bruto)
              if (valor.length < 3 || (p.chave === 'vestimenta' && !valor.includes(' '))) continue
              por({ chave: p.chave, valor, trecho: frase, capituloId: cap.id, capitulo: cap.titulo, forca: p.fraca ? 'fraca' : forca })
            }
          }
          for (const p of FISICOS.filter(x => x.colado)) for (const e of eu) {
            p.re.lastIndex = 0
            const m = p.re.exec(frase.slice(e.fim, e.fim + 40))
            p.re.lastIndex = 0
            if (m) por({ chave: p.chave, valor: valorDe(p.chave, m[1] ?? m[0]), trecho: frase, capituloId: cap.id, capitulo: cap.titulo, forca: 'forte' })
          }
        }
        if (eu.length) foco = !eles.length && !OUTREM.test(frase)
        else if (!retoma) foco = false
      }
    }
  }
  return out.sort((a, b) => (a.forca === b.forca ? 0 : a.forca === 'forte' ? -1 : 1))
}

/** O que o manuscrito diz sobre a aparência do personagem desta ficha. Roda no navegador; nada é enviado. */
export function analisar(livro: Livro, ficha: Ficha): Sugestao[] {
  const outros = livro.fichas.filter(f => f.tipo === 'personagem' && f.id !== ficha.id).flatMap(nomesDe)
  return evidencias(lerTexto(livro), nomesDe(ficha), outros)
}

const CORES = ['azul', 'azuis', 'verde', 'verdes', 'castanho', 'castanhos', 'castanha', 'preto', 'pretos', 'negro', 'negros', 'loiro', 'loiros', 'louro', 'louros', 'ruivo', 'ruivos', 'grisalho', 'grisalhos', 'branco', 'brancos', 'cinza', 'cinzentos', 'violeta', 'mel', 'âmbar', 'clara', 'morena', 'negra', 'pálida']
const raiz = (c: string) => c.toLowerCase().replace(/(os|as|is|s|o|a)$/, '').replace(/^azu$/, 'azul')
const coresDe = (t: string) => new Set(t.toLowerCase().split(/[^\p{L}]+/u).filter(p => CORES.includes(p)).map(raiz))

export interface Alerta {
  tipo: string
  texto: string
  trecho: string
  capituloId?: string
}

/** Compara o que o manuscrito diz com o que a ficha registra. */
export function inconsistencias(livro: Livro): Alerta[] {
  const out: Alerta[] = []
  for (const f of livro.fichas.filter(x => x.tipo === 'personagem')) {
    if (!Object.keys(f.tracos).length) continue
    for (const s of analisar(livro, f)) {
      const t = f.tracos[s.chave]
      if (!t?.valor || s.forca !== 'forte') continue
      const a = coresDe(t.valor), b = coresDe(s.valor)
      if (a.size && b.size && ![...b].some(c => a.has(c)))
        out.push({ tipo: 'Inconsistência', texto: `${f.nome}: a ficha registra “${t.valor}”, mas ${s.capitulo} diz “${s.valor}”.`, trecho: s.trecho, capituloId: s.capituloId })
    }
  }
  return out
}

/** Revisão básica por regras: só aponta, nunca altera o texto. */
export function revisar(html: string): Alerta[] {
  const out: Alerta[] = []
  const regras: [RegExp, string][] = [
    [/\S {2,}\S/g, 'Espaço duplo'],
    [/(?<!\p{L})(\p{L}{2,})\s+\1(?!\p{L})/giu, 'Palavra repetida'],
    [/\s+[,.;:!?]/g, 'Espaço antes da pontuação'],
    [/^\s*"[^"]+"/g, 'Diálogo com aspas (o padrão editorial brasileiro usa travessão)'],
    [/\.{3}/g, 'Três pontos soltos (prefira reticências “…”)'],
  ]
  for (const par of textoDe(html).split('\n')) {
    for (const [re, tipo] of regras) {
      re.lastIndex = 0
      const m = re.exec(par)
      if (m) out.push({ tipo, texto: m[0].trim(), trecho: par.slice(Math.max(0, m.index - 40), m.index + m[0].length + 40) })
    }
    for (const frase of par.split(/(?<=[.!?…])\s+/))
      if (frase.split(/\s+/).length > 45) out.push({ tipo: 'Frase muito longa', texto: `${frase.split(/\s+/).length} palavras`, trecho: frase.slice(0, 120) + '…' })
  }
  // parágrafo partido no meio: o de cima acaba sem pontuação e o de baixo continua em minúscula (um Enter que caiu dentro da frase ou da palavra)
  const ps = [...new DOMParser().parseFromString(html, 'text/html').body.children]
  for (let i = 1; i < ps.length; i++) {
    if (ps[i - 1].tagName !== 'P' || ps[i].tagName !== 'P') continue
    const cima = (ps[i - 1].textContent ?? '').trimEnd(), baixo = (ps[i].textContent ?? '').trimStart()
    if (/[\p{L}\p{N},]$/u.test(cima) && /^\p{Ll}/u.test(baixo))
      out.push({ tipo: 'Parágrafo partido no meio', texto: 'o de cima termina sem pontuação e o de baixo continua em minúscula; se for a mesma frase, junte os dois com Backspace', trecho: cima.slice(-50) + ' ⏎ ' + baixo.slice(0, 50) })
  }
  return out
}

import type { Ficha, Livro } from './types'

export const TRACOS = [
  { chave: 'idade', rotulo: 'Idade' },
  { chave: 'cabelo', rotulo: 'Cabelo' },
  { chave: 'olhos', rotulo: 'Olhos' },
  { chave: 'pele', rotulo: 'Pele' },
  { chave: 'porte', rotulo: 'Altura e porte' },
  { chave: 'marcas', rotulo: 'Marcas e cicatrizes' },
  { chave: 'vestimenta', rotulo: 'Vestimenta' },
]

const SEG = '((?:\\s+[\\p{L}-]+){0,5})'
export const PADROES: Record<string, RegExp> = {
  idade: /(\d{1,3}\s+anos|\b(?:jovem|idos[oa]|velh[oa]|adolescente|crian[çc]a|menin[oa]|anci[ãa]o?)\b)/iu,
  cabelo: new RegExp('\\b(?:cabelos?|cabeleira|tran[çc]as?|cachos|madeixas|careca)\\b' + SEG, 'iu'),
  olhos: new RegExp('\\bolhos?\\b' + SEG, 'iu'),
  pele: new RegExp('\\b(?:pele|tez)\\b' + SEG, 'iu'),
  porte: /\b(?:alt[oa]|baix[oa]|magr[oa]|esgui[oa]|robust[oa]|corpulent[oa]|franzin[oa]|musculos[oa]|ombros\s+largos)\b/iu,
  marcas: new RegExp('\\b(?:cicatriz(?:es)?|sardas|tatuagem|tatuagens|barba|bigode|marca\\s+de\\s+nascen[çc]a)\\b' + SEG, 'iu'),
  vestimenta: new RegExp('\\b(?:vestia|usava|trajava|envergava)\\b' + SEG, 'iu'),
}
export const FINAIS = new Set(['e', 'que', 'com', 'de', 'da', 'do', 'das', 'dos', 'em', 'na', 'no', 'a', 'o', 'as', 'os', 'um', 'uma', 'quando', 'enquanto', 'mas', 'para', 'por', 'se', 'como', 'ao', 'à', 'ele', 'ela', 'sua', 'seu', 'lhe', 'era', 'eram'])

export function textoDe(html: string) {
  const d = new DOMParser().parseFromString(html, 'text/html')
  return [...d.body.children].map(e => e.textContent ?? '').join('\n')
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
export const nomesDe = (f: Ficha) => [f.nome, ...f.apelidos.split(',')].map(s => s.trim()).filter(s => s.length > 1)
export function regexNomes(nomes: string[], flags = 'iu') {
  return new RegExp(`(?<!\\p{L})(${[...nomes].sort((a, b) => b.length - a.length).map(esc).join('|')})(?!\\p{L})`, flags)
}

export interface Sugestao {
  chave: string
  valor: string
  trecho: string
  capituloId: string
  capitulo: string
}

/** Procura, nas frases que citam o personagem, descrições físicas. Roda no navegador; nada é enviado. */
export function analisar(livro: Livro, ficha: Ficha): Sugestao[] {
  const nomes = nomesDe(ficha)
  if (!nomes.length) return []
  const re = regexNomes(nomes)
  const achados: Sugestao[] = []
  const vistos = new Set<string>()
  for (const cap of livro.capitulos) {
    for (const frase of textoDe(cap.html).split(/(?<=[.!?…])\s+|\n+/)) {
      if (!re.test(frase)) continue
      for (const [chave, padrao] of Object.entries(PADROES)) {
        const m = padrao.exec(frase)
        if (!m) continue
        const tokens = m[0].trim().split(/\s+/)
        while (tokens.length > 1 && FINAIS.has(tokens[tokens.length - 1].toLowerCase())) tokens.pop()
        const valor = tokens.join(' ')
        const id = chave + '|' + valor.toLowerCase()
        if (vistos.has(id)) continue
        vistos.add(id)
        achados.push({ chave, valor, trecho: frase.trim(), capituloId: cap.id, capitulo: cap.titulo })
      }
    }
  }
  return achados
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
    for (const s of analisar(livro, f)) {
      const t = f.tracos[s.chave]
      if (!t?.valor) continue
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
  return out
}

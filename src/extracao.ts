import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { z } from 'zod'
import type { Livro } from './types'
import { textoDe, TRACOS } from './analise'
import { uid } from './store'

const CHAVE_SESSAO = 'entretramas:chave-claude'
// Como a chave de imagens: só nesta aba, fora do IndexedDB e dos backups.
export const lerChaveClaude = () => sessionStorage.getItem(CHAVE_SESSAO) ?? ''
export const gravarChaveClaude = (k: string) => (k ? sessionStorage.setItem(CHAVE_SESSAO, k) : sessionStorage.removeItem(CHAVE_SESSAO))

const CHAVES = TRACOS.map(t => t.chave) as [string, ...string[]]

const Esquema = z.object({
  genero: z.string().describe('Gênero literário provável, em poucas palavras. Vazio se não der para dizer.'),
  personagens: z.array(z.object({
    nome: z.string().describe('Nome principal, como aparece no texto.'),
    apelidos: z.array(z.string()).describe('Outros nomes, apelidos e títulos usados para o mesmo personagem.'),
    papel: z.string().describe('Papel na história: protagonista, antagonista, mentor, coadjuvante…'),
    descricao: z.string().describe('Quem é, em uma ou duas frases, só com o que o texto sustenta.'),
    tracos: z.array(z.object({
      chave: z.enum(CHAVES),
      valor: z.string().describe('A característica, curta. Ex.: "ruivos e longos".'),
      trecho: z.string().describe('Citação literal e curta do manuscrito que sustenta a característica.'),
    })).describe('Somente características físicas ditas no texto. Não invente nem deduza.'),
  })),
  lugares: z.array(z.object({ nome: z.string(), descricao: z.string() })),
  objetos: z.array(z.object({ nome: z.string(), descricao: z.string() })).describe('Objetos com importância narrativa, não adereços de passagem.'),
  relacoes: z.array(z.object({
    a: z.string().describe('Nome principal de um personagem da lista.'),
    b: z.string().describe('Nome principal de outro personagem da lista.'),
    rotulo: z.string().describe('Relação de A para B, curta. Ex.: "irmã de", "mentor de".'),
  })),
  cenas: z.array(z.object({
    titulo: z.string(),
    resumo: z.string().describe('O que acontece, em uma ou duas frases.'),
    virada: z.boolean().describe('Verdadeiro se for um ponto de virada do enredo.'),
    quando: z.string().describe('Marcação de tempo dada pelo texto, se houver. Vazio se não houver.'),
    capitulo: z.number().describe('Número do capítulo (como nos marcadores do manuscrito) em que a cena acontece.'),
    personagens: z.array(z.string()).describe('Nomes principais dos personagens presentes.'),
  })).describe('As cenas principais na ordem em que acontecem; de uma a quatro por capítulo.'),
})

export type Extracao = z.infer<typeof Esquema>

const SISTEMA = `Você ajuda um autor de ficção a organizar o próprio livro no EntreTramas, uma oficina de escrita. A partir do manuscrito, você preenche as fichas do universo da história: personagens, lugares, objetos, relações e as cenas principais.

O autor vai revisar tudo antes de gravar, e depois vai confiar nessas fichas para manter a coerência enquanto escreve. Por isso, registre apenas o que está no texto. Uma ficha com campo vazio é útil; uma ficha com um detalhe inventado engana o autor mais tarde. Características físicas só entram quando o manuscrito as afirma, sempre com a citação literal que as sustenta, copiada exatamente como está escrita.

Quando o mesmo personagem aparece com nomes diferentes, reúna-os em uma ficha só, com os demais nomes como apelidos. Deixe de fora figurantes sem nome e sem papel na história. Escreva em português do Brasil, no registro do próprio autor.`

export const textoDoLivro = (l: Livro) => l.capitulos.map((c, i) => `=== Capítulo ${i + 1}: ${c.titulo} ===\n${textoDe(c.html)}`).join('\n\n')

/** Envia o texto do livro à API da Anthropic (com a chave do próprio autor) e devolve o universo extraído. */
export async function extrairUniverso(livro: Livro, chave: string, aoAvancar?: (caracteres: number) => void): Promise<Extracao> {
  // O app roda inteiro no navegador e a chave é do próprio usuário, digitada por ele nesta sessão.
  const client = new Anthropic({ apiKey: chave, dangerouslyAllowBrowser: true })
  try {
    const stream = client.beta.messages.stream({
      model: 'claude-opus-5-5',
      max_tokens: 64000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      system: SISTEMA,
      output_config: { effort: 'medium', format: betaZodOutputFormat(Esquema) },
      messages: [{ role: 'user', content: `<manuscrito titulo="${livro.titulo}">\n${textoDoLivro(livro)}\n</manuscrito>\n\nExtraia o universo deste manuscrito.` }],
    })
    let n = 0
    stream.on('text', t => { n += t.length; aoAvancar?.(n) })
    const msg = await stream.finalMessage()
    if (msg.stop_reason === 'refusal') throw new Error('A IA recusou este pedido. Nada foi alterado no livro.')
    if (msg.stop_reason === 'max_tokens') throw new Error('A resposta ficou longa demais e foi cortada. Tente com menos capítulos por vez.')
    const texto = msg.content.flatMap(b => (b.type === 'text' ? [b.text] : [])).join('')
    return Esquema.parse(JSON.parse(texto))
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('A chave de API foi recusada. Confira se ela está correta e ativa.')
    if (e instanceof Anthropic.PermissionDeniedError) throw new Error('Esta chave não tem permissão para usar o modelo.')
    if (e instanceof Anthropic.RateLimitError) throw new Error('Limite de uso da sua conta na API atingido. Aguarde um pouco e tente de novo.')
    if (e instanceof Anthropic.BadRequestError) throw new Error('A API não aceitou o pedido (o manuscrito pode ser grande demais): ' + e.message)
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Não foi possível conectar à API. Verifique a internet.')
    if (e instanceof Anthropic.APIError) throw new Error(`A API respondeu com erro ${e.status ?? ''}. Tente de novo em instantes.`)
    if (e instanceof SyntaxError || e instanceof z.ZodError) throw new Error('A resposta da IA veio em formato inesperado. Tente de novo.')
    throw e
  }
}

// ---------- IA local (Ollama): o texto não sai do computador ----------

export const OLLAMA = 'http://localhost:11434'
const MAX_PEDACO = 24000 // caracteres por pedido (~8 mil tokens), para caber no contexto de modelos locais
const CONTEXTO = 16384

export async function modelosLocais(): Promise<string[]> {
  const r = await fetch(OLLAMA + '/api/tags')
  if (!r.ok) throw new Error('O Ollama respondeu com erro ' + r.status)
  return ((await r.json()).models ?? []).map((m: { name: string }) => m.name)
}

/** Divide o livro em pedidos por capítulo; capítulos longos são quebrados em parágrafos inteiros, sem cortar texto. */
function pedacos(l: Livro) {
  const out: { cap: number; titulo: string; texto: string }[] = []
  l.capitulos.forEach((c, i) => {
    let atual = ''
    for (const par of textoDe(c.html).split('\n')) {
      if (atual && atual.length + par.length > MAX_PEDACO) { out.push({ cap: i + 1, titulo: c.titulo, texto: atual }); atual = '' }
      atual += (atual ? '\n' : '') + par
    }
    if (atual.trim()) out.push({ cap: i + 1, titulo: c.titulo, texto: atual })
  })
  return out
}

/** Mesmo nome, ou um deles é só a primeira palavra do outro ("Helena" e "Helena Duarte"). */
function mesmoNome(a: string, b: string) {
  const x = a.trim().toLowerCase(), y = b.trim().toLowerCase()
  if (x === y) return true
  const [curto, longo] = x.length < y.length ? [x, y] : [y, x]
  return curto.length > 2 && !curto.includes(' ') && longo.startsWith(curto + ' ')
}

const LOCAL = `

Você recebe um trecho do livro por vez. Responda somente com o JSON pedido, usando listas vazias quando o trecho não tiver nada daquele tipo.

Cada característica física dita no texto (idade, cabelo, olhos, pele, porte, marcas, vestimenta) vira uma entrada própria em "tracos", com a citação; ela não vai na descrição. Por exemplo, a frase "Bia, de olhos castanhos, tinha vinte anos" gera dois traços para Bia: olhos "castanhos" e idade "vinte anos", ambos com o trecho "Bia, de olhos castanhos, tinha vinte anos".

A descrição do personagem e o resumo de cada cena são escritos com as suas palavras, em uma ou duas frases, sem copiar parágrafos do texto. Registre de uma a três cenas por trecho, só os acontecimentos que movem a história. Cada personagem, lugar e objeto aparece uma única vez na resposta.`

/** Diz ao modelo quem já foi fichado nos trechos anteriores, para ele reutilizar os mesmos nomes. */
function conhecidos(partes: Extracao[]) {
  const nomes = mesclar(partes).personagens.map(p => p.nome)
  return nomes.length ? `Personagens já fichados em trechos anteriores: ${nomes.join(', ')}. Quando um deles reaparecer, use exatamente esse nome.\n\n` : ''
}

function mesclar(partes: Extracao[]): Extracao {
  const r: Extracao = { genero: partes.find(p => p.genero)?.genero ?? '', personagens: [], lugares: [], objetos: [], relacoes: [], cenas: [] }
  for (const p of partes) {
    for (const x of p.personagens) {
      const nomes = [x.nome, ...x.apelidos]
      const ja = r.personagens.find(y => [y.nome, ...y.apelidos].some(a => nomes.some(b => mesmoNome(a, b))))
      if (!ja) { r.personagens.push(structuredClone(x)); continue }
      // fica como nome principal o mais completo; os demais viram apelidos
      if (mesmoNome(ja.nome, x.nome) && x.nome.length > ja.nome.length) { ja.apelidos.push(ja.nome); ja.nome = x.nome }
      for (const a of nomes) if (![ja.nome, ...ja.apelidos].some(b => igual(a, b))) ja.apelidos.push(a)
      if (!ja.descricao) ja.descricao = x.descricao
      if (!ja.papel) ja.papel = x.papel
      for (const t of x.tracos) if (!ja.tracos.some(z => z.chave === t.chave)) ja.tracos.push(t)
    }
    for (const grupo of ['lugares', 'objetos'] as const) for (const x of p[grupo]) {
      const ja = r[grupo].find(y => mesmoNome(y.nome, x.nome))
      if (!ja) r[grupo].push({ ...x })
      else { if (x.nome.length > ja.nome.length) ja.nome = x.nome; if (!ja.descricao) ja.descricao = x.descricao }
    }
    for (const x of p.relacoes) if (!r.relacoes.some(y => (igual(y.a, x.a) && igual(y.b, x.b)) || (igual(y.a, x.b) && igual(y.b, x.a)))) r.relacoes.push(x)
    r.cenas.push(...p.cenas)
  }
  return r
}

/** Extrai o universo com um modelo rodando no Ollama deste computador, um trecho por vez. */
export async function extrairLocal(livro: Livro, modelo: string, aoAvancar?: (feito: number, total: number) => void): Promise<Extracao> {
  const lista = pedacos(livro)
  const formato = z.toJSONSchema(Esquema)
  const partes: Extracao[] = []
  for (const [i, p] of lista.entries()) {
    aoAvancar?.(i, lista.length)
    let ok: Extracao | null = null
    for (let tentativa = 0; tentativa < 2 && !ok; tentativa++) {
      let resp: Response
      try {
        resp = await fetch(OLLAMA + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelo, stream: false, think: false, format: formato, options: { temperature: 0, num_ctx: CONTEXTO },
            messages: [
              { role: 'system', content: SISTEMA + LOCAL },
              { role: 'user', content: `${conhecidos(partes)}<trecho capitulo="${p.cap}" titulo="${p.titulo}">\n${p.texto}\n</trecho>\n\nExtraia o universo deste trecho. Todas as cenas pertencem ao capítulo ${p.cap}.` },
            ],
          }),
        })
      } catch {
        throw new Error('A conexão com o Ollama caiu durante a análise. Confira se ele continua aberto.')
      }
      if (!resp.ok) throw new Error(`O Ollama recusou o pedido (erro ${resp.status}). Confira se o modelo “${modelo}” está instalado.`)
      try {
        const lido = Esquema.safeParse(JSON.parse((await resp.json())?.message?.content ?? ''))
        if (lido.success) ok = lido.data
      } catch { /* resposta fora do formato: tenta mais uma vez */ }
    }
    if (!ok) throw new Error(`O modelo local não devolveu fichas válidas para o capítulo ${p.cap}. Modelos maiores costumam seguir melhor o formato.`)
    ok.cenas.forEach(c => { c.capitulo = p.cap })
    partes.push(ok)
  }
  aoAvancar?.(lista.length, lista.length)
  return mesclar(partes)
}

export interface Selecao { personagens: boolean[]; lugares: boolean[]; objetos: boolean[]; relacoes: boolean; cenas: boolean }

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Grava no livro o que o autor aprovou. Nunca sobrescreve o que ele já tinha escrito nas fichas. */
export function aplicar(l: Livro, ex: Extracao, sel: Selecao) {
  const resumo = { fichas: 0, completadas: 0, relacoes: 0, cenas: 0 }
  const textos = l.capitulos.map(c => ({ id: c.id, t: textoDe(c.html) }))
  const achar = (nome: string) => l.fichas.find(f => f.tipo === 'personagem' && [f.nome, ...f.apelidos.split(',')].some(n => igual(n, nome)))
    ?? l.fichas.find(f => f.tipo === 'personagem' && mesmoNome(f.nome, nome))

  ex.personagens.forEach((p, i) => {
    if (!sel.personagens[i]) return
    let f = achar(p.nome) ?? p.apelidos.map(achar).find(Boolean)
    if (f) resumo.completadas++
    else {
      f = { id: uid(), tipo: 'personagem', nome: p.nome, apelidos: '', descricao: '', campos: [], tracos: {} }
      l.fichas.push(f)
      resumo.fichas++
    }
    const ficha = f
    const nomes = new Set([...ficha.apelidos.split(','), ...p.apelidos].map(s => s.trim()).filter(s => s && !igual(s, ficha.nome)))
    ficha.apelidos = [...nomes].join(', ')
    if (!ficha.descricao) ficha.descricao = p.descricao
    if (p.papel && !ficha.campos.some(c => igual(c.rotulo, 'Papel na história'))) ficha.campos.push({ rotulo: 'Papel na história', valor: p.papel })
    for (const t of p.tracos) {
      if (ficha.tracos[t.chave] || !t.valor.trim()) continue
      // só vale como "do manuscrito" se a citação existir mesmo no texto
      const origem = textos.find(c => t.trecho.trim().length > 3 && c.t.includes(t.trecho.trim()))
      if (origem) { ficha.tracos[t.chave] = { valor: t.valor, origem: 'manuscrito', trecho: t.trecho.trim(), capituloId: origem.id }; continue }
      // citação inexata: procura a frase do manuscrito que contém a própria característica
      const alvo = t.valor.trim().toLowerCase()
      let achado: { trecho: string; capituloId: string } | undefined
      for (const c of textos) {
        const frase = c.t.split(/(?<=[.!?…])\s+|\n+/).find(fr => fr.toLowerCase().includes(alvo))
        if (frase) { achado = { trecho: frase.trim(), capituloId: c.id }; break }
      }
      ficha.tracos[t.chave] = achado && alvo.length > 3 ? { valor: t.valor, origem: 'manuscrito', ...achado } : { valor: t.valor, origem: 'criativa' }
    }
  })

  for (const [tipo, lista, marcados] of [['lugar', ex.lugares, sel.lugares], ['objeto', ex.objetos, sel.objetos]] as const) {
    lista.forEach((x, i) => {
      if (!marcados[i] || l.fichas.some(f => f.tipo === tipo && igual(f.nome, x.nome))) return
      l.fichas.push({ id: uid(), tipo, nome: x.nome, apelidos: '', descricao: x.descricao, campos: [], tracos: {} })
      resumo.fichas++
    })
  }

  if (sel.relacoes) for (const r of ex.relacoes) {
    const a = achar(r.a), b = achar(r.b)
    if (!a || !b || a.id === b.id || l.relacoes.some(x => (x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id))) continue
    l.relacoes.push({ id: uid(), a: a.id, b: b.id, rotulo: r.rotulo })
    resumo.relacoes++
  }

  if (sel.cenas) for (const c of ex.cenas) {
    if (l.cenas.some(x => igual(x.titulo, c.titulo))) continue
    l.cenas.push({
      id: uid(), titulo: c.titulo, resumo: c.resumo, tipo: c.virada ? 'virada' : 'cena', quando: c.quando,
      capituloId: l.capitulos[Math.round(c.capitulo) - 1]?.id,
      personagens: [...new Set(c.personagens.map(n => achar(n)?.id).filter((x): x is string => !!x))],
    })
    resumo.cenas++
  }
  if (!l.genero && ex.genero) l.genero = ex.genero
  return resumo
}

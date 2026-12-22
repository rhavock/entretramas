/**
 * Strella · a busca pelo sentido (fase 2 da estória de Busca Inteligente).
 *
 * Três decisões moram aqui.
 *
 * 1. O índice é uma coluna, e não um banco de vetores. O catálogo tinha oito obras publicadas quando isto foi
 *    escrito; um produto de busca vetorial cobraria assinatura para ordenar oito linhas. Cada obra guarda os seus
 *    vetores em `cat_vetores`, e a comparação roda no Worker, em memória. Isso vale enquanto o catálogo couber numa
 *    leitura: a 256 dimensões em inteiros de um byte são 256 bytes por vetor, de modo que dez mil obras são 5 MB
 *    lidos por pergunta — o ponto em que esta escolha deixa de servir, e não um dia antes.
 *
 * 2. O vetor é inteiro de um byte, e não decimal. O modelo devolve o vetor já normalizado, com todos os valores
 *    entre -1 e 1: multiplicados por 127 e arredondados, cabem num byte com perda que não muda a ordem dos
 *    resultados. É o que torna a coluna pequena o bastante para ser lida inteira.
 *
 * 3. Cada obra tem dois vetores, e não um. A ficha (título, autoria, gênero, coleção) e o enredo (a sinopse) dizem
 *    coisas diferentes: quem procura "fantasia com dragões" quer o enredo, e quem procura "os livros daquela editora
 *    mineira" quer a ficha. Separados, o mais próximo dos dois responde também *por que* a obra apareceu — a
 *    classificação contextual que a estória pede — sem custar nenhuma chamada a mais na hora da busca.
 *
 * A RN04 é o limite de tudo isto: só entra no vetor o que já está publicado no catálogo. Capítulo, ficha de
 * personagem e manuscrito em desenvolvimento não são lidos aqui, nem por engano, porque não chegam a esta função.
 */

const API = 'https://generativelanguage.googleapis.com/v1beta/models/'
// O modelo 2 devolve o vetor já normalizado quando se pede menos dimensões; o 001 não, e por isso a normalização
// acontece aqui de todo jeito. Ele fica como reserva: se o principal sair do ar, a busca pelo sentido continua.
const MODELOS = ['gemini-embedding-2', 'gemini-embedding-001']
const DIMENSOES = 256
/**
 * O corte. A proximidade que este modelo devolve é comprimida: no catálogo real, medido em dez. 2026 com as oito
 * obras publicadas, tudo caía entre 0,42 e 0,69 — não existe um número em que "parecido" vire "igual". Por isso o
 * corte tem duas partes. O piso absoluto barra a pergunta que não tem resposta aqui: "receitas de bolo de chocolate"
 * chegou a 0,538 na melhor obra, e "poesia brasileira contemporânea" a 0,557. A margem sobre a média barra a obra
 * que só parece perto porque a pergunta inteira parece perto: "fantasia com dragões e guerra entre famílias" deu
 * média 0,625, e com a margem só os quatro volumes de Westeros passaram, deixando de fora um livro de terror que
 * vinha a 0,638. Os dois juntos acertaram as onze perguntas da medição, sem um falso positivo.
 *
 * Com o catálogo crescendo estes números merecem nova medição, e é para isso que ficam escritos.
 */
export const PERTO = 0.63
/** Quanto a obra precisa estar acima da média daquela pergunta. Só vale com candidatos bastantes para haver média. */
export const MARGEM = 0.03
export const MINIMO_PARA_MEDIA = 5

export type Vetor = Int8Array

/**
 * O vetor de um texto, já normalizado e em inteiros de um byte. Devolve null quando a IA não respondeu: a busca
 * comum segue sem ela, e ninguém fica esperando.
 *
 * `falhas` é por onde o motivo sai. Sem isso, o painel da moderação só sabia dizer que nada entrou no índice —
 * e "nada entrou" descreve igualmente uma chave recusada, uma cota estourada e um modelo que saiu do ar, que
 * são três consertos diferentes. Quem busca não vê nada disto: o motivo é para quem administra.
 */
export async function vetorDe(chave: string, texto: string, tipo: 'documento' | 'pergunta', falhas?: string[]): Promise<Vetor | null> {
  const corpo = JSON.stringify({
    content: { parts: [{ text: texto.slice(0, 8000) }], role: 'user' },
    taskType: tipo === 'pergunta' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT',
    outputDimensionality: DIMENSOES,
  })
  for (const modelo of MODELOS) {
    let r: Response
    try { r = await fetch(API + modelo + ':embedContent', { method: 'POST', headers: { 'x-goog-api-key': chave, 'Content-Type': 'application/json' }, body: corpo, signal: AbortSignal.timeout(8000) }) } catch { falhas?.push(`${modelo}: não respondeu a tempo`); continue }
    if (!r.ok) {
      const msg = ((await r.json().catch(() => ({}))) as { error?: { message?: string } }).error?.message ?? ''
      falhas?.push(`${modelo}: ${r.status}${msg ? ' — ' + msg.slice(0, 160) : ''}`)
      continue
    }
    const j = (await r.json().catch(() => null)) as { embedding?: { values?: number[] } } | null
    const v = j?.embedding?.values
    if (!v?.length) { falhas?.push(`${modelo}: respondeu sem vetor`); continue }
    // normaliza antes de encolher: sem isso, o vetor do 001 em 256 dimensões sai com norma 0,38 e toda proximidade sai menor do que é
    const norma = Math.hypot(...v) || 1
    const q = new Int8Array(v.length)
    for (let i = 0; i < v.length; i++) q[i] = Math.max(-127, Math.min(127, Math.round((v[i] / norma) * 127)))
    return q
  }
  return null
}

/** O vetor como texto, para caber numa coluna. */
export function empacotar(v: Vetor): string {
  const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength)
  let s = ''
  for (const x of b) s += String.fromCharCode(x)
  return btoa(s)
}
/** O caminho de volta; devolve null quando a coluna está vazia ou estragada, e aí a obra simplesmente não concorre. */
export function desempacotar(s: string): Vetor | null {
  if (!s) return null
  try {
    const b = atob(s)
    if (b.length !== DIMENSOES) return null
    const u = new Uint8Array(b.length)
    for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i)
    return new Int8Array(u.buffer)
  } catch { return null }
}

/** Quanto dois vetores normalizados se parecem, de -1 a 1. Como os dois têm norma 1, o produto interno já é o cosseno. */
export function proximidade(a: Vetor, b: Vetor): number {
  let s = 0
  for (let i = 0; i < a.length; i++) s += a[i] * b[i]
  return s / (127 * 127)
}

/** Uma assinatura curta do texto que foi ao vetor: é por ela que o índice sabe que a obra mudou e precisa ser refeita. */
export function assinatura(texto: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < texto.length; i++) { h ^= texto.charCodeAt(i); h = Math.imul(h, 0x01000193) }
  return (h >>> 0).toString(36) + ':' + texto.length
}

export interface ParaVetorizar { titulo: string; subtitulo: string; autores: string; editora: string; colecao: string; genero: string; ano: number; idioma: string; sinopse: string }
/** A ficha bibliográfica em palavras, que é o que o modelo entende: "Livro: X, de Y. Gênero: Z." e não uma linha de campos. */
export const textoDaFicha = (l: ParaVetorizar) => [
  `Livro: ${l.titulo}${l.subtitulo ? ': ' + l.subtitulo : ''}.`,
  l.autores ? `Autoria: ${l.autores}.` : '',
  l.genero ? `Gênero: ${l.genero}.` : '',
  l.colecao ? `Coleção: ${l.colecao}.` : '',
  l.editora ? `Editora: ${l.editora}.` : '',
  l.ano ? `Publicado em ${l.ano}.` : '',
].filter(Boolean).join(' ')
/** O enredo só vira vetor quando há enredo: uma sinopse de duas linhas de catálogo não diz nada que a ficha já não diga. */
export const textoDoEnredo = (l: ParaVetorizar) => (l.sinopse ?? '').trim().length >= 80 ? `${l.titulo}. ${l.sinopse.trim()}` : ''

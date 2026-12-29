// O que o site e o serviço precisam entender do mesmo jeito sobre a sala de leitores beta: a forma do texto que vai
// para a versão de leitura, as categorias dos comentários, a conta do progresso e a situação de cada convite.

export const CATEGORIAS = {
  duvida: 'Dúvida ou confusão', inconsistencia: 'Inconsistência narrativa', portugues: 'Erro de português', sugestao: 'Sugestão de melhoria',
  ritmo: 'Problema de ritmo', personagem: 'Comportamento de personagem', favorito: 'Trecho favorito', geral: 'Comentário geral',
} as const
export type Categoria = keyof typeof CATEGORIAS
export const ehCategoria = (v: unknown): v is Categoria => typeof v === 'string' && Object.hasOwn(CATEGORIAS, v)

export const ESTADOS_COMENTARIO = { pendente: 'Pendente', resolvido: 'Resolvido', descartado: 'Descartado' } as const
export type EstadoComentario = keyof typeof ESTADOS_COMENTARIO
export const ehEstado = (v: unknown): v is EstadoComentario => typeof v === 'string' && Object.hasOwn(ESTADOS_COMENTARIO, v)

export const SITUACOES = {
  pendente: 'Convite pendente', aguardando: 'Aguardando início', lendo: 'Leitura em andamento', concluida: 'Leitura concluída',
  revogado: 'Acesso revogado', expirado: 'Acesso expirado',
} as const
export type Situacao = keyof typeof SITUACOES

export const MAX_SALAS = 20, MAX_LEITORES = 50, MAX_CAPITULOS = 400, MAX_COMENTARIO = 2000, MAX_TRECHO = 4000
/** o texto inteiro de uma versão, já no formato de leitura */
export const MAX_VERSAO = 8_000_000
/** um capítulo ocupa uma linha do banco, que tem limite próprio */
export const MAX_CAPITULO = 1_400_000

export const TERMO_PADRAO = 'Este texto é uma obra ainda não publicada, compartilhada comigo em confiança. Comprometo-me a não copiar, divulgar, publicar nem repassar o conteúdo, no todo ou em parte, e a não entregar o meu link de acesso a outra pessoa.'

/** Um pedaço de texto com a mesma formatação: 1 = negrito, 2 = itálico, 3 = os dois. */
export type Pedaco = [texto: string, marcas?: number]
/** Um parágrafo da versão de leitura. `t`: p parágrafo, h subtítulo, c citação, s separador de cena. Nunca leva HTML. */
export interface Bloco { t: 'p' | 'h' | 'c' | 's'; x: Pedaco[] }
/** Uma parte da obra como a diagramação a deixou, congelada na versão. As figuras saem do HTML e ficam em `imgs`, pela impressão digital. */
export interface FolhaBeta {
  html: string; titulo: string; sub: string; avulsa: boolean; peca: string; secao: string; tit?: unknown; coresTit?: unknown; coresSub?: unknown; imgs: string[]
  /** onde ela cai no livro inteiro: o leitor de um capítulo só vê o mesmo número de página da prévia do autor */
  numero: number; pagina: number; paginas: number; inicio: number; branca: boolean
}
/** O que vale para o livro todo: a página, as cores, e o que vai escrito nas margens. */
export interface DesenhoBeta { pagina: Record<string, unknown>; cores: Record<string, unknown>; titulo: string; autor: string; total: number; /** fontes do autor que não podem ser enviadas, e a que entrou no lugar */ trocadas: [de: string, para: string][] }
export interface MedidaBeta { id: string; numero: number; pagina: number; paginas: number; inicio: number; branca: boolean }
export interface CapituloBeta { id: string; titulo: string; sub: string; blocos: Bloco[]; folha?: FolhaBeta }

/** Partes que o próprio Entretramas escreve: não há o que comentar nelas. */
export const escritaSozinha = (peca: string | undefined) => peca === 'sumario' || peca === 'indice'
export const ehImagem = (id: unknown): id is string => typeof id === 'string' && /^[0-9a-f]{64}$/.test(id)
/** o que as figuras de uma sala podem ocupar, somadas todas as versões */
export const MAX_IMAGENS = 24_000_000

export const textoDoBloco = (b: Bloco) => b.x.map(p => p[0]).join('')
export const palavrasDosBlocos = (bs: Bloco[]) => bs.reduce((n, b) => n + textoDoBloco(b).split(/\s+/).filter(Boolean).length, 0)

const objeto = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string, unknown> : {})
const contagem = (v: unknown, max: number) => { const n = Number(v); return Number.isFinite(n) ? Math.min(max, Math.max(0, n)) : 0 }
const linha = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n)

/** Confere o que chegou do navegador e devolve só o que tem a forma esperada. Lança com a frase que a pessoa vai ler. */
export function conferirCapitulos(v: unknown): CapituloBeta[] {
  if (!Array.isArray(v) || !v.length) throw new Error('Escolha pelo menos um capítulo para a sala.')
  if (v.length > MAX_CAPITULOS) throw new Error(`Uma versão de leitura leva no máximo ${MAX_CAPITULOS} capítulos.`)
  const vistos = new Set<string>()
  const caps = v.map((c): CapituloBeta => {
    const id = String(c?.id ?? '')
    if (!/^[\w-]{1,60}$/.test(id) || vistos.has(id)) throw new Error('A lista de capítulos chegou com defeito. Recarregue a página e tente de novo.')
    vistos.add(id)
    if (!Array.isArray(c.blocos)) throw new Error('O texto de um capítulo chegou com defeito. Recarregue a página e tente de novo.')
    const blocos = c.blocos.map((b: unknown): Bloco => {
      const { t, x } = (b ?? {}) as { t?: unknown; x?: unknown }
      return {
        t: t === 'h' || t === 'c' || t === 's' ? t : 'p',
        x: (Array.isArray(x) ? x : []).filter(p => Array.isArray(p) && typeof p[0] === 'string' && p[0]).map((p): Pedaco => {
          const m = Number(p[1]) & 3, texto = String(p[0]).replace(/\u0000/g, '')
          return m ? [texto, m] : [texto]
        }),
      }
    })
    return { id, titulo: linha(c.titulo, 200) || 'Sem título', sub: linha(c.sub, 200), blocos, ...(c.folha ? { folha: conferirFolha(c.folha) } : {}) }
  })
  if (!caps.some(c => palavrasDosBlocos(c.blocos))) throw new Error('Os capítulos escolhidos ainda não têm texto.')
  return caps
}

/** A folha guardada é dado, não código: quem a desenha limpa o HTML de novo antes de pô-lo na página (src/obraBeta.ts). */
function conferirFolha(v: unknown): FolhaBeta {
  const f = objeto(v)
  if (typeof f.html !== 'string') throw new Error('A diagramação de um capítulo chegou com defeito. Recarregue a página e tente de novo.')
  const imgs = Array.isArray(f.imgs) ? f.imgs.filter(ehImagem) : []
  return {
    html: f.html.replace(/\u0000/g, ''), titulo: String(f.titulo ?? '').slice(0, 400), sub: String(f.sub ?? '').slice(0, 400), avulsa: f.avulsa === true, peca: linha(f.peca, 30), secao: linha(f.secao, 30),
    ...(f.tit ? { tit: f.tit } : {}), ...(f.coresTit ? { coresTit: f.coresTit } : {}), ...(f.coresSub ? { coresSub: f.coresSub } : {}), imgs: [...new Set(imgs)],
    numero: contagem(f.numero, 9999), pagina: Math.max(1, contagem(f.pagina, 99_999)), paginas: Math.max(1, contagem(f.paginas, 9999)), inicio: contagem(f.inicio, 9999), branca: f.branca === true,
  }
}
export function conferirDesenho(v: unknown): DesenhoBeta | null {
  if (!v || typeof v !== 'object') return null
  const d = objeto(v)
  return {
    pagina: objeto(d.pagina), cores: objeto(d.cores), titulo: linha(d.titulo, 300), autor: linha(d.autor, 200), total: contagem(d.total, 99_999),
    trocadas: (Array.isArray(d.trocadas) ? d.trocadas : []).slice(0, 20).map((t): [string, string] => [linha(t?.[0], 80), linha(t?.[1], 80)]),
  }
}

/** O sumário de quem lê só uma parte: as linhas dos capítulos que ele não recebeu não vão, nem no desenho nem no texto. */
export function sumarioPara(c: { html: string; blocos: Bloco[] }, pode: (id: string) => boolean): { html: string; blocos: Bloco[] } {
  const ficam: boolean[] = []
  const html = c.html.replace(/<p data-pag="[^"]*"(?: data-cap="([^"]*)")?>.*?<\/p>/gs, (tudo, id: string | undefined) => { const f = !!id && pode(id); ficam.push(f); return f ? tudo : '' })
  // o título do sumário vem antes das linhas, que são uma por bloco e na mesma ordem
  const antes = c.blocos.length - ficam.length
  return { html, blocos: antes < 0 ? [] : c.blocos.filter((_, i) => i < antes || ficam[i - antes]) }
}

export const ALVOS = { trecho: 'Trecho', paragrafo: 'Parágrafo', geral: 'Comentário geral' } as const
export type AlvoComentario = keyof typeof ALVOS
/** Confere uma âncora contra o texto da versão: parágrafos que existem, limites que cabem, algum texto dentro. Nada é ajustado em silêncio. */
export function conferirAncora(blocos: Bloco[], a: { bloco: unknown; ini: unknown; blocoFim: unknown; fim: unknown }) {
  const [bloco, ini, blocoFim, fim] = [a.bloco, a.ini, a.blocoFim, a.fim].map(Number)
  if (![bloco, ini, blocoFim, fim].every(n => Number.isInteger(n) && n >= 0) || blocoFim < bloco || blocoFim >= blocos.length) return null
  const tam = (i: number) => textoDoBloco(blocos[i]).length
  if (ini > tam(bloco) || fim > tam(blocoFim) || (bloco === blocoFim && fim <= ini)) return null
  const trecho = trechoDe(blocos, bloco, ini, blocoFim, fim)
  return trecho ? { bloco, ini, blocoFim, fim, trecho, alvo: (bloco === blocoFim && ini === 0 && fim === tam(bloco) ? 'paragrafo' : 'trecho') as AlvoComentario } : null
}

/** O trecho que vai do ponto `ini` do parágrafo `bloco` ao ponto `fim` do parágrafo `blocoFim`, tirado do próprio texto guardado. */
export function trechoDe(blocos: Bloco[], bloco: number, ini: number, blocoFim: number, fim: number) {
  const partes: string[] = []
  for (let i = bloco; i <= blocoFim && i < blocos.length; i++) {
    const t = textoDoBloco(blocos[i])
    partes.push(t.slice(i === bloco ? ini : 0, i === blocoFim ? fim : t.length))
  }
  const t = partes.join('\n').trim()
  return t.length > MAX_TRECHO ? t.slice(0, MAX_TRECHO).trimEnd() + '…' : t
}

export type Lidos = Record<string, number>
/** a partir daqui o capítulo conta como lido: o último parágrafo nem sempre chega ao alto da tela */
export const LIDO = 0.98
export function lerLidos(v: string): Lidos { try { const o = JSON.parse(v || '{}'); return o && typeof o === 'object' ? o : {} } catch { return {} } }

/** O progresso estimado, só sobre os capítulos autorizados e pelo peso de cada um em palavras (RF08). */
export function progressoDe(caps: { id: string; palavras: number }[], lidos: Lidos) {
  let total = 0, feito = 0, concluidos = 0
  for (const c of caps) {
    const peso = Math.max(1, c.palavras), f = Math.min(1, Math.max(0, Number(lidos[c.id]) || 0))
    total += peso
    if (f >= LIDO) { concluidos++; feito += peso } else feito += peso * f
  }
  // 100% só quando todos foram até o fim; o arredondamento não conclui a leitura por ninguém
  const pct = !caps.length ? 0 : concluidos === caps.length ? 100 : Math.min(99, Math.round((feito / total) * 100))
  return { pct, concluidos, total: caps.length }
}

/** O prazo que vale para um leitor: o dele, se o autor deu um, ou o da sala. Zero é sem prazo. */
export const prazoDe = (doLeitor: number, daSala: number) => doLeitor || daSala
export function situacaoDe(l: { aceitoEm: number; revogadoEm: number; prazo: number }, prazoSala: number, pct: number, agora: number): Situacao {
  if (l.revogadoEm) return 'revogado'
  const prazo = prazoDe(l.prazo, prazoSala)
  if (prazo && agora > prazo) return 'expirado'
  if (!l.aceitoEm) return 'pendente'
  return pct >= 100 ? 'concluida' : pct > 0 ? 'lendo' : 'aguardando'
}

/** Os capítulos que um leitor pode abrir. Vazio é todos os da sala; a lista que ficou sem nenhum continua sendo nenhum. */
export const autorizados = <T extends { id: string }>(caps: T[], permitidos: string): T[] => {
  if (!permitidos) return caps
  let ids: unknown
  try { ids = JSON.parse(permitidos) } catch { return [] }
  return Array.isArray(ids) ? caps.filter(c => ids.includes(c.id)) : []
}

// ---------- avaliação da leitura: notas, questionários e o mapa de calor ----------
/** Folha de rosto, sumário, créditos e outras páginas de apoio não recebem nota nem questionário. */
export const avaliavel = (c: { peca?: string }) => !c.peca || c.peca === 'prefacio'
export const pecaDaFolha = (f: Pick<FolhaBeta, 'peca' | 'avulsa'> | undefined) => f?.peca || (f?.avulsa ? 'avulsa' : '')

export const TIPOS_PERGUNTA = { escolha: 'Múltipla escolha', aberta: 'Resposta aberta', estrelas: 'Estrelas (1 a 5)', escala: 'Escala de 0 a 10', simnao: 'Sim ou não' } as const
export type TipoPergunta = keyof typeof TIPOS_PERGUNTA
export interface Pergunta { id: string; tipo: TipoPergunta; texto: string; opcoes?: string[]; /** pode marcar mais de uma opção */ varias?: boolean; opcional?: boolean }
/** escolha guarda as posições das opções; as outras, o próprio valor */
export type Resposta = string | number | boolean | number[]
export type Respostas = Record<string, Resposta>
export const MAX_QUESTIONARIOS = 60, MAX_PERGUNTAS = 20, MAX_OPCOES = 10, MAX_PERGUNTA = 300, MAX_OPCAO = 120, MAX_ABERTA = 2000

/** Confere as perguntas que o autor montou. Lança com a frase que ele vai ler. */
export function conferirPerguntas(v: unknown): Pergunta[] {
  if (!Array.isArray(v) || !v.length) throw new Error('Escreva pelo menos uma pergunta.')
  if (v.length > MAX_PERGUNTAS) throw new Error(`Um questionário tem no máximo ${MAX_PERGUNTAS} perguntas.`)
  const vistos = new Set<string>()
  return v.map((x, i): Pergunta => {
    const q = objeto(x), id = String(q.id ?? ''), texto = linha(q.texto, MAX_PERGUNTA)
    if (!/^[\w-]{1,40}$/.test(id) || vistos.has(id) || !Object.hasOwn(TIPOS_PERGUNTA, String(q.tipo))) throw new Error('Uma pergunta chegou com defeito. Recarregue a página e tente de novo.')
    vistos.add(id)
    if (!texto) throw new Error(`A pergunta ${i + 1} está sem texto.`)
    const base = { id, tipo: q.tipo as TipoPergunta, texto, ...(q.opcional === true ? { opcional: true } : {}) }
    if (q.tipo !== 'escolha') return base
    const opcoes = (Array.isArray(q.opcoes) ? q.opcoes : []).map(o => linha(o, MAX_OPCAO)).filter(Boolean)
    if (opcoes.length < 2 || opcoes.length > MAX_OPCOES) throw new Error(`A pergunta ${i + 1} precisa de 2 a ${MAX_OPCOES} opções.`)
    if (new Set(opcoes.map(o => o.toLowerCase())).size < opcoes.length) throw new Error(`A pergunta ${i + 1} tem opções repetidas.`)
    return { ...base, opcoes, ...(q.varias === true ? { varias: true } : {}) }
  })
}

/** Confere as respostas contra as perguntas guardadas. O que não corresponde a uma pergunta não entra. */
export function conferirRespostas(perguntas: Pergunta[], v: unknown): Respostas {
  const veio = objeto(v), out: Respostas = {}
  const errada = (q: Pergunta) => new Error(`A resposta de “${q.texto}” não é válida.`)
  for (const q of perguntas) {
    const r = Object.hasOwn(veio, q.id) ? veio[q.id] : undefined
    const vazia = r === undefined || r === null || (typeof r === 'string' && !r.trim()) || (Array.isArray(r) && !r.length)
    if (vazia) { if (!q.opcional) throw new Error(`Falta responder “${q.texto}”.`); continue }
    if (q.tipo === 'aberta') { if (typeof r !== 'string') throw errada(q); out[q.id] = r.replace(/\u0000/g, '').trim().slice(0, MAX_ABERTA) }
    else if (q.tipo === 'simnao') { if (typeof r !== 'boolean') throw errada(q); out[q.id] = r }
    else if (q.tipo === 'escolha') {
      const os = Array.isArray(r) ? [...new Set(r)].sort((a, b) => a - b) : []
      if (!os.length || (!q.varias && os.length > 1) || os.some(o => !Number.isInteger(o) || o < 0 || o >= q.opcoes!.length)) throw errada(q)
      out[q.id] = os
    } else {
      const [de, ate] = q.tipo === 'estrelas' ? [1, 5] : [0, 10]
      if (typeof r !== 'number' || !Number.isInteger(r) || r < de || r > ate) throw errada(q)
      out[q.id] = r
    }
  }
  if (!Object.keys(out).length) throw new Error('Responda pelo menos uma pergunta.')
  return out
}

export const mediaDe = (ns: number[]) => (ns.length ? ns.reduce((a, b) => a + b, 0) / ns.length : 0)
/** O resumo de uma pergunta: quantos responderam, a média das que têm número e quantas vezes cada resposta apareceu. */
export function resumoDe(q: Pergunta, todas: Respostas[]) {
  const rs = todas.map(r => r[q.id]).filter(r => r !== undefined), conta = (f: (r: Resposta) => boolean) => rs.filter(f).length
  const linhas = q.tipo === 'escolha' ? q.opcoes!.map((o, i) => ({ rotulo: o, n: conta(r => Array.isArray(r) && r.includes(i)) }))
    : q.tipo === 'simnao' ? [{ rotulo: 'Sim', n: conta(r => r === true) }, { rotulo: 'Não', n: conta(r => r === false) }]
      : q.tipo === 'estrelas' ? [5, 4, 3, 2, 1].map(n => ({ rotulo: n === 1 ? '1 estrela' : `${n} estrelas`, n: conta(r => r === n) }))
        : q.tipo === 'escala' ? Array.from({ length: 11 }, (_, n) => ({ rotulo: String(n), n: conta(r => r === n) })) : []
  return { n: rs.length, media: q.tipo === 'estrelas' || q.tipo === 'escala' ? mediaDe(rs as number[]) : null, linhas }
}

/** Os grupos do mapa de calor. O elogio fica à parte: um trecho favorito não é um problema do capítulo. */
export const GRUPOS_CALOR: Record<'tudo' | 'duvidas' | 'criticas' | 'elogios', { nome: string; categorias: Categoria[] | null }> = {
  tudo: { nome: 'Todos os comentários', categorias: null }, duvidas: { nome: 'Dúvidas', categorias: ['duvida'] },
  criticas: { nome: 'Críticas e sugestões', categorias: ['inconsistencia', 'portugues', 'sugestao', 'ritmo', 'personagem'] }, elogios: { nome: 'Trechos favoritos', categorias: ['favorito'] },
}
export type GrupoCalor = keyof typeof GRUPOS_CALOR
export type Nivel = 'nenhum' | 'poucos' | 'moderados' | 'muitos'
/** Em relação ao capítulo mais comentado, e com um piso: um ou dois comentários nunca são “muitos”. */
export const nivelDe = (n: number, max: number): Nivel => !n ? 'nenhum' : n >= 3 && n > max * 2 / 3 ? 'muitos' : n >= 2 && n > max / 3 ? 'moderados' : 'poucos'

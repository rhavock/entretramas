// Catálogo literário: a biblioteca pública do Entretramas, separada do ambiente de escrita. Só entram livros já
// publicados (RN01); o manuscrito do editor nunca sobe sozinho (RN02). A busca, os filtros e a paginação são feitos
// aqui, no serviço: o navegador recebe só a página pedida. As notas e as resenhas são do Entretramas, nunca importadas
// de outras plataformas (RN06), e pertencem à obra, de modo que as edições as compartilham (RN09).
import { Recusa, type Banco } from './portal'
import { registrar } from './privacidade'
import { sem } from './comunidade'
import { aVista, exigirLaco, exigirVoz } from './moderacao'
import { apagarLeitor, leitor, pontuar } from './leitor'
import { escaparLike, palavrasDe } from './busca'
import { assinatura, desempacotar, empacotar, MARGEM, MINIMO_PARA_MEDIA, PERTO, type ParaVetorizar, proximidade, textoDaFicha, textoDoEnredo, vetorDe } from './semantica'

export const POR_PAGINA = 24
const MAX_RESENHA = 6000, MAX_COMENTARIO = 1000
const CADASTROS_POR_DIA = 10
const SEM_NOME = 'Autor(a) convidado(a)'
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').replace(/\s+/g, ' ').trim().slice(0, n)
const texto = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()
/** A capa própria chega como data URL já reduzida pelo navegador; o campo `capa` do livro guarda só esta marca. */
const CAPA_PROPRIA = 'propria', MAX_CAPA = 700_000
function capaValida(v: unknown): string {
  if (v == null || v === '') return ''
  const d = String(v)
  if (!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/.test(d)) throw new Recusa(400, 'A capa precisa ser JPG, PNG ou WebP.')
  if (d.length > MAX_CAPA) throw new Recusa(413, 'A capa ficou grande demais. Tente uma imagem menor.')
  return d
}
/** só dígitos e o X final: é assim que um ISBN é guardado e comparado */
const soIsbn = (v: unknown) => String(v ?? '').toUpperCase().replace(/[^0-9X]/g, '').slice(0, 13)
const inteiro = (v: unknown, max: number) => Math.min(max, Math.max(0, Math.round(Number(v) || 0)))
const ESTADOS = ['quero', 'lendo', 'li', 'relendo', 'abandonei', 'pausado'] as const
const ORDENS = ['relevancia', 'avaliados', 'melhores', 'populares', 'lancamentos', 'alfabetica'] as const
/** Os estados do cadastro (RF06): na fila da moderação, em poder do responsável, ou já no catálogo público. */
const NA_FILA: readonly string[] = ['pendente', 'revalidar']
const COM_O_AUTOR: readonly string[] = ['recusado', 'corrigindo']
/** Os campos do cadastro que o responsável pode corrigir (RF01), com o nome que vai para o histórico (RF07). */
const CAMPOS: Record<string, string> = {
  titulo: 'título', subtitulo: 'subtítulo', autores: 'autor(es)', editora: 'editora', colecao: 'coleção', isbn: 'ISBN', asin: 'ASIN',
  genero: 'gênero', idioma: 'idioma', paginas: 'páginas', ano: 'ano de publicação', sinopse: 'sinopse', capa: 'capa',
  formato: 'formato', independente: 'publicação independente', nacional: 'autoria nacional', compra: 'links de compra',
  evidencia: 'evidência de publicação',
}

/** O que se pode pedir para corrigir numa obra já publicada (RF06). A capa e a evidência têm caminho próprio. */
const CORRIGIVEIS = ['titulo', 'subtitulo', 'autores', 'editora', 'colecao', 'isbn', 'asin', 'genero', 'idioma', 'paginas', 'ano', 'sinopse', 'formato', 'compra'] as const
type Corrigivel = typeof CORRIGIVEIS[number]
/** Como se pode ordenar as resenhas (RF09). A relevância junta as curtidas, a conversa que rendeu e o quanto a pessoa desenvolveu o texto. */
const ORDEM_RESENHAS: Record<string, string> = {
  relevancia: 'curtidas * 3 + conversas + MIN(LENGTH(r.texto), 1200) / 400.0 DESC, r.criadoEm DESC',
  popularidade: 'curtidas DESC, conversas DESC, r.criadoEm DESC',
  data: 'r.criadoEm DESC',
}
/** Links de compra, um por linha. Só endereço de site entra: isto vira um link em que qualquer leitor clica. */
function linksDe(v: unknown): string {
  const linhas = texto(v, 4000).split('\n').map(x => x.trim()).filter(Boolean)
  if (linhas.length > 10) throw new Recusa(400, 'Guarde no máximo 10 links de venda.')
  for (const u of linhas) {
    let ok = u.length <= 400
    try { ok &&= /^https?:$/.test(new URL(u).protocol) } catch { ok = false }
    if (!ok) throw new Recusa(400, `Este link não parece um endereço completo: ${u.slice(0, 80)}. Comece por https://`)
  }
  return [...new Set(linhas)].join('\n')
}

interface Livro {
  id: string; obra: string; titulo: string; subtitulo: string; autores: string; editora: string; isbn: string; asin: string
  colecao: string; sinopse: string; genero: string; idioma: string; paginas: number; ano: number; capa: string; formato: string
  independente: number; nacional: number; fonte: string; externo: string; compra: string; evidencia: string
  dono: string; estado: string; motivo: string; criadoEm: number
}
const COLUNAS = 'id, obra, titulo, subtitulo, autores, editora, colecao, isbn, asin, sinopse, genero, idioma, paginas, ano, capa, formato, independente, nacional, fonte, externo, compra, evidencia, dono, estado, motivo, criadoEm'

/** O texto por onde um livro é encontrado: título, subtítulo, autores, editora, gênero e identificadores, sem acentos. */
const chaveBusca = (l: Partial<Livro>) => sem([l.titulo, l.subtitulo, l.autores, l.editora, l.colecao, l.genero, l.isbn, l.asin].filter(Boolean).join(' ')).slice(0, 600)
/** A identidade da obra, para agrupar as edições: título e primeiro autor, sem acentos nem pontuação. */
const chaveObra = (titulo: string, autores: string) => sem(`${titulo} ${autores.split(/[,;]/)[0] ?? ''}`).replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 300)

/** Quanto dois textos se parecem (0 a 1), por pares de letras: é o que sustenta a sugestão para quem digitou errado. */
function parecido(a: string, b: string) {
  const pares = (t: string) => { const s = new Set<string>(); for (let i = 0; i < t.length - 1; i++) s.add(t.slice(i, i + 2)); return s }
  const x = pares(a), y = pares(b)
  if (!x.size || !y.size) return 0
  let juntos = 0
  for (const p of x) if (y.has(p)) juntos++
  return (2 * juntos) / (x.size + y.size)
}

/** Uma linha do histórico do cadastro (RF07): sem ela, o autor não sabe o que já foi analisado nem o que corrigiu. */
const anotar = (db: Banco, livro: string, quem: string, papel: 'autor' | 'moderacao', acao: string, de: string, para: string, motivo: string, campos: string, em: number) =>
  db.prepare('INSERT INTO cat_historico (id, livro, quem, papel, acao, de, para, motivo, campos, em) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(id(), livro, quem, papel, acao, de, para, motivo, campos, em)

/** Um aviso para a pessoa: o que a moderação decidiu. Sem dono (a conta saiu), não há a quem avisar. */
const avisarPessoa = (db: Banco, dono: string, livro: string, tipo: string, motivo: string, em: number) =>
  dono ? [db.prepare('INSERT INTO cat_avisos (id, dono, livro, tipo, texto, em) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), dono, livro, tipo, motivo, em)] : []

/** Os avisos de quem pediu e, para a moderação, quanto há na fila à espera dela. */
async function avisos(db: Banco, eu: string, adm: boolean) {
  const [r, n, fila] = await Promise.all([
    db.prepare('SELECT a.id, a.livro, a.tipo, a.texto, a.em, a.lidoEm, l.titulo FROM cat_avisos a JOIN cat_livros l ON l.id = a.livro WHERE a.dono = ? ORDER BY a.em DESC, a.rowid DESC LIMIT 30').bind(eu)
      .all<{ id: string; livro: string; tipo: string; texto: string; em: number; lidoEm: number; titulo: string }>(),
    db.prepare('SELECT COUNT(*) AS n FROM cat_avisos a JOIN cat_livros l ON l.id = a.livro WHERE a.dono = ? AND a.lidoEm = 0').bind(eu).first<{ n: number }>(),
    adm ? db.prepare(`SELECT (SELECT COUNT(*) FROM cat_livros WHERE estado IN ('pendente', 'revalidar')) AS cadastros,
      (SELECT COUNT(*) FROM cat_livros WHERE estado = 'revalidar') AS reenvios,
      (SELECT COUNT(*) FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro WHERE a.estado = 'pendente') AS autorias,
      (SELECT COUNT(*) FROM cat_correcoes c JOIN cat_livros l ON l.id = c.livro WHERE c.estado = 'pendente') AS correcoes,
      (SELECT COUNT(*) FROM cat_denuncias) AS denuncias`).first<Record<string, number>>() : null,
  ])
  return { avisos: r.results.map(a => ({ id: a.id, livro: a.livro, titulo: a.titulo, tipo: a.tipo, motivo: a.texto, em: a.em, lido: !!a.lidoEm })), novos: n?.n ?? 0, fila }
}

async function perfis(db: Banco) {
  const r = await db.prepare('SELECT dono, pseudonimo FROM perfis').all<{ dono: string; pseudonimo: string }>()
  return new Map(r.results.map(p => [p.dono, p.pseudonimo]))
}

/** O código público de cada pessoa, com que o nome numa resenha vira uma porta para o perfil dela (RN04). */
async function codigos(db: Banco) {
  const r = await db.prepare('SELECT dono, pid FROM com_pessoas').all<{ dono: string; pid: string }>()
  return new Map(r.results.map(p => [p.dono, p.pid]))
}

/** As notas de um grupo de obras: média, quantidade e a distribuição de 1 a 5. */
async function notasDe(db: Banco, obras: string[]) {
  if (!obras.length) return () => ({ media: 0, quantas: 0, dist: [0, 0, 0, 0, 0] })
  const r = await db.prepare(`SELECT obra, nota, COUNT(*) AS n FROM cat_notas WHERE obra IN (${obras.map(() => '?').join(',')}) GROUP BY obra, nota`).bind(...obras).all<{ obra: string; nota: number; n: number }>()
  const mapa = new Map<string, number[]>()
  for (const x of r.results) { const d = mapa.get(x.obra) ?? [0, 0, 0, 0, 0]; d[x.nota - 1] = x.n; mapa.set(x.obra, d) }
  return (obra: string) => {
    const dist = mapa.get(obra) ?? [0, 0, 0, 0, 0]
    const quantas = dist.reduce((s, n) => s + n, 0)
    const soma = dist.reduce((s, n, i) => s + n * (i + 1), 0)
    return { media: quantas ? Math.round((soma / quantas) * 10) / 10 : 0, quantas, dist }
  }
}
/** Quantas resenhas cada obra tem. */
async function resenhasDe(db: Banco, obras: string[]) {
  if (!obras.length) return () => 0
  const r = await db.prepare(`SELECT obra, COUNT(*) AS n FROM cat_resenhas WHERE obra IN (${obras.map(() => '?').join(',')}) GROUP BY obra`).bind(...obras).all<{ obra: string; n: number }>()
  const mapa = new Map(r.results.map(x => [x.obra, x.n]))
  return (obra: string) => mapa.get(obra) ?? 0
}

/** O histórico de validações e correções de um cadastro (RF07), do mais antigo ao mais novo. */
async function historicoDe(db: Banco, livro: string, nomes: Map<string, string>) {
  const r = await db.prepare('SELECT quem, papel, acao, de, para, motivo, campos, em FROM cat_historico WHERE livro = ? ORDER BY em, rowid')
    .bind(livro).all<{ quem: string; papel: string; acao: string; de: string; para: string; motivo: string; campos: string; em: number }>()
  return r.results.map(h => ({
    acao: h.acao, de: h.de, para: h.para, motivo: h.motivo, campos: h.campos, em: h.em,
    porQuem: h.papel === 'moderacao' ? (nomes.get(h.quem) ? `${nomes.get(h.quem)} (moderação)` : 'Moderação do catálogo') : (nomes.get(h.quem) || SEM_NOME),
  }))
}

const fichaDe = (l: Livro) => ({
  id: l.id, obra: l.obra, titulo: l.titulo, subtitulo: l.subtitulo, autores: l.autores, editora: l.editora, colecao: l.colecao,
  isbn: l.isbn, asin: l.asin, sinopse: l.sinopse, genero: l.genero, idioma: l.idioma, paginas: l.paginas, ano: l.ano,
  capa: l.capa, formato: l.formato, independente: !!l.independente, nacional: !!l.nacional, fonte: l.fonte,
  compra: l.compra.split('\n').filter(Boolean), estado: l.estado, motivo: l.motivo, criadoEm: l.criadoEm,
})

// ---------- Fontes externas (RF04): só os campos que os fornecedores permitem ----------
// Documentação: openlibrary.org/dev/docs/api/search · openlibrary.org/dev/docs/api/covers · brasilapi.com.br/docs
export interface Externo { fonte: string; chave: string; titulo: string; subtitulo: string; autores: string; editora: string; isbn: string; idioma: string; paginas: number; ano: number; capa: string; sinopse: string; colecao: string; /** o id da obra do catálogo, quando este achado já está lá: a lista mostra o caminho em vez do convite para importar */ jaNoCatalogo?: string }

const buscarJson = async (url: string) => { const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(6000) }); return r.ok ? await r.json() : null }

/** Consulta as bases externas. Qualquer falha devolve lista vazia: a busca interna continua respondendo (CA08). */
async function externas(termo: string, googleBooks?: string): Promise<Externo[]> {
  const isbn = soIsbn(termo)
  const fontes: Promise<Externo[]>[] = []
  if (isbn.length === 10 || isbn.length === 13) fontes.push(porIsbn(isbn))
  fontes.push(porTermo(termo, isbn))
  // sem a chave guardada, esta fonte não entra: o resto da busca continua igual, sem erro e sem aviso
  if (googleBooks) fontes.push(porGoogle(termo, isbn, googleBooks))
  const listas = await Promise.all(fontes.map(p => p.catch(() => [] as Externo[])))
  const vistos = new Set<string>()
  return listas.flat().filter(e => !vistos.has(e.chave) && vistos.add(e.chave)).slice(0, 12)
}

/** ISBN brasileiro na BrasilAPI (CBL, Mercado Editorial e Open Library). */
async function porIsbn(isbn: string): Promise<Externo[]> {
  const j = (await buscarJson(`https://brasilapi.com.br/api/isbn/v1/${isbn}`)) as Record<string, unknown> | null
  if (!j || !j.title) return []
  return [{
    fonte: 'brasilapi', chave: 'isbn:' + isbn, titulo: cortar(j.title, 220), subtitulo: cortar(j.subtitle, 220),
    autores: (Array.isArray(j.authors) ? j.authors : []).map(a => cortar(a, 80)).filter(Boolean).join(', ').slice(0, 300),
    editora: cortar(j.publisher, 120), isbn, idioma: 'pt', paginas: inteiro(j.page_count, 9999), ano: inteiro(j.year, 2100),
    capa: typeof j.cover_url === 'string' && j.cover_url.startsWith('https://') ? j.cover_url : '',
    sinopse: texto(j.synopsis, 4000), colecao: '', // a BrasilAPI não informa a coleção
  }]
}

/**
 * Google Books: a fonte que acha livro brasileiro pelo título, que é o que falta às outras duas — a Open Library
 * indexa pouco do catálogo em português, e a BrasilAPI só responde a ISBN, e ninguém chega nela digitando um nome.
 * Pede o recorte em português e traz a sinopse já na busca, sem a segunda ida que a Open Library exige.
 * Precisa de chave (gratuita, 1000 buscas por dia); sem ela, `externas` nem chama esta função.
 */
async function porGoogle(termo: string, isbn: string, chave: string): Promise<Externo[]> {
  const consulta = isbn.length >= 10 ? `isbn:${isbn}` : termo
  const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(consulta)}&maxResults=10&printType=books${isbn ? '' : '&langRestrict=pt'}&key=${encodeURIComponent(chave)}`
  const j = (await buscarJson(url)) as { items?: { id?: string; volumeInfo?: Record<string, unknown> }[] } | null
  return (j?.items ?? []).map(it => {
    const v = it.volumeInfo ?? {}
    const lista = (k: string) => (Array.isArray(v[k]) ? (v[k] as unknown[]) : [])
    const ids = lista('industryIdentifiers') as { type?: string; identifier?: string }[]
    const imagens = (v.imageLinks ?? {}) as Record<string, string>
    // a capa vem em http em muitos registros, e página em https não mostra imagem em http
    const capa = (imagens.thumbnail ?? imagens.smallThumbnail ?? '').replace(/^http:/, 'https:')
    return {
      fonte: 'google', chave: 'gb:' + cortar(it.id, 80), titulo: cortar(v.title, 220), subtitulo: cortar(v.subtitle, 220),
      autores: lista('authors').map(a => cortar(a, 80)).join(', ').slice(0, 300), editora: cortar(v.publisher, 120),
      isbn: soIsbn(ids.find(x => x.type === 'ISBN_13')?.identifier ?? ids[0]?.identifier),
      idioma: cortar(v.language, 8), paginas: inteiro(v.pageCount, 9999), ano: inteiro(String(v.publishedDate ?? '').slice(0, 4), 2100),
      capa: capa.startsWith('https://') ? capa : '', sinopse: texto(v.description, 4000), colecao: '', // o Google Books não devolve a série nesta busca
    }
  }).filter(e => !!e.titulo)
}

/**
 * A mesma peneira que o navegador aplica (ver `semOsSemNada` no Catálogo), para o caso de esta consulta de
 * reserva voltar a funcionar: sem ela o ruído da Open Library entraria por aqui. A regra e o porquê de cada
 * trava estão explicados lá, junto com as buscas em que foi medida.
 */
const PAREM = new Set(['a', 'o', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'um', 'uma', 'no', 'na', 'the', 'of', 'and', 'for', 'to', 'in'])
const picar = (t: string) => sem(t).replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
const significativas = (termo: string) => picar(termo).filter(p => p.length > 2 && !PAREM.has(p))

function semOsSemNada(termo: string, achados: Externo[]): Externo[] {
  const chaves = significativas(termo)
  if (chaves.length < 2) return achados
  const forte = (e: Externo) => { const p = new Set(picar(`${e.titulo} ${e.subtitulo} ${e.autores}`)); return chaves.every(c => p.has(c)) }
  const comoAutor = (e: Externo) => e.autores.split(/\s*,\s*/).map(a => picar(a).join(' ')).filter(Boolean)
  const autores = new Set(achados.filter(forte).flatMap(comoAutor))
  return achados.filter(e => forte(e) || comoAutor(e).some(a => autores.has(a)))
}

/**
 * Busca por título, autor ou ISBN na Open Library. De dentro da rede da Cloudflare o openlibrary.org
 * responde 521, então na prática quem traz esses resultados é o navegador (ver `openLibrary` no
 * Catálogo); esta consulta fica como reserva, para o dia em que o caminho de cá voltar a funcionar.
 */
async function porTermo(termo: string, isbn: string): Promise<Externo[]> {
  const campos = 'key,title,subtitle,author_name,publisher,first_publish_year,isbn,language,number_of_pages_median,cover_i'
  const perguntar = async (busca: string) => {
  const consulta = isbn.length >= 10 ? `isbn=${isbn}` : `q=${encodeURIComponent(busca)}`
  const j = (await buscarJson(`https://openlibrary.org/search.json?${consulta}&limit=10&fields=${campos}`)) as { docs?: Record<string, unknown>[] } | null
  const achados = (j?.docs ?? []).map(d => {
    const lista = (k: string) => (Array.isArray(d[k]) ? (d[k] as unknown[]) : [])
    return {
      fonte: 'openlibrary', chave: 'ol:' + cortar(d.key, 80), titulo: cortar(d.title, 220), subtitulo: cortar(d.subtitle, 220),
      autores: lista('author_name').map(a => cortar(a, 80)).join(', ').slice(0, 300), editora: cortar(lista('publisher')[0], 120),
      isbn: soIsbn(lista('isbn').find(x => soIsbn(x).length === 13) ?? lista('isbn')[0]), idioma: cortar(lista('language')[0], 8),
      paginas: inteiro(d.number_of_pages_median, 9999), ano: inteiro(d.first_publish_year, 2100),
      capa: d.cover_i ? `https://covers.openlibrary.org/b/id/${inteiro(d.cover_i, 99_999_999)}-M.jpg` : '', sinopse: '', colecao: '', // a série vem das edições, que o navegador consulta ao importar
    }
  }).filter(e => !!e.titulo)
    return achados
  }

  if (isbn) return perguntar(termo)
  // a mesma segunda pergunta do navegador, com a busca sem artigos nem preposições (ver `openLibrary` no Catálogo)
  const primeira = semOsSemNada(termo, await perguntar(termo))
  if (primeira.length) return primeira
  const enxuto = significativas(termo).join(' ')
  if (!enxuto || enxuto === sem(termo).trim()) return []
  return semOsSemNada(termo, await perguntar(enxuto))
}

/** A sinopse de uma obra da Open Library, buscada só na hora de importar. */
async function sinopseOl(chave: string): Promise<string> {
  try {
    const j = (await buscarJson(`https://openlibrary.org${chave}.json`)) as { description?: unknown } | null
    const d = j?.description
    return texto(typeof d === 'string' ? d : (d as { value?: string } | undefined)?.value, 4000)
  } catch { return '' }
}

// ---------- Cadastro e prevenção de duplicidades (RF11) ----------

/** A obra a que um título pertence: a mesma de outra edição, quando houver, ou uma nova. */
async function obraDe(db: Banco, titulo: string, autores: string, agora: number) {
  const chave = chaveObra(titulo, autores)
  const ja = await db.prepare('SELECT id FROM cat_obras WHERE chave = ?').bind(chave).first<{ id: string }>()
  if (ja) return ja.id
  const novo = id()
  await db.prepare('INSERT INTO cat_obras (id, titulo, autores, chave, criadoEm) VALUES (?, ?, ?, ?, ?)').bind(novo, titulo, autores, chave, agora).run()
  return novo
}

/** Já existe este livro no catálogo? Procura por ISBN, ASIN, identificador externo e por título com o mesmo autor. */
async function jaExiste(db: Banco, l: { isbn?: string; asin?: string; externo?: string; titulo: string; autores: string }, eu: string) {
  for (const [onde, valor] of [['isbn', l.isbn], ['asin', l.asin], ['externo', l.externo]] as const) {
    if (!valor) continue
    const r = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE ${onde} = ?`).bind(valor).first<Livro>()
    if (r) return r
  }
  const obra = await db.prepare('SELECT id FROM cat_obras WHERE chave = ?').bind(chaveObra(l.titulo, l.autores)).first<{ id: string }>()
  if (!obra) return null
  // RF04: o cadastro recusado também é duplicidade — para o responsável é a porta da correção, para os outros é barreira.
  // Entre vários, vem primeiro o que já está no catálogo, depois o que está na fila, e por último o que é do próprio autor.
  return db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE obra = ?
    ORDER BY CASE estado WHEN 'publicado' THEN 0 WHEN 'pendente' THEN 1 WHEN 'revalidar' THEN 1 ELSE 2 END, dono = ? DESC LIMIT 1`).bind(obra.id, eu).first<Livro>()
}

async function gravarLivro(db: Banco, dados: Partial<Livro> & { titulo: string }, agora: number) {
  const autores = cortar(dados.autores, 300)
  const obra = dados.obra ?? (await obraDe(db, dados.titulo, autores, agora))
  const novo: Livro = {
    id: id(), obra, titulo: dados.titulo, subtitulo: cortar(dados.subtitulo, 220), autores, editora: cortar(dados.editora, 120), colecao: cortar(dados.colecao, 120),
    isbn: soIsbn(dados.isbn), asin: cortar(dados.asin, 20).toUpperCase(), sinopse: texto(dados.sinopse, 4000), genero: cortar(dados.genero, 80),
    idioma: cortar(dados.idioma, 8) || 'pt', paginas: inteiro(dados.paginas, 9999), ano: inteiro(dados.ano, 2100),
    capa: cortar(dados.capa, 400), formato: dados.formato === 'digital' ? 'digital' : 'fisico', independente: dados.independente ? 1 : 0,
    nacional: dados.nacional === 0 ? 0 : 1, fonte: cortar(dados.fonte, 20) || 'manual', externo: cortar(dados.externo, 80),
    compra: texto(dados.compra, 600), evidencia: cortar(dados.evidencia, 400), dono: dados.dono ?? '',
    estado: dados.estado ?? 'publicado', motivo: '', criadoEm: agora,
  }
  await db.prepare(`INSERT INTO cat_livros (${COLUNAS}, busca) VALUES (${COLUNAS.split(', ').map(() => '?').join(', ')}, ?)`)
    .bind(novo.id, novo.obra, novo.titulo, novo.subtitulo, novo.autores, novo.editora, novo.colecao, novo.isbn, novo.asin, novo.sinopse, novo.genero,
      novo.idioma, novo.paginas, novo.ano, novo.capa, novo.formato, novo.independente, novo.nacional, novo.fonte, novo.externo,
      novo.compra, novo.evidencia, novo.dono, novo.estado, novo.motivo, novo.criadoEm, chaveBusca(novo)).run()
  return novo
}

// ---------- Leitura das telas ----------

/** A estante de quem está pedindo: em que prateleira cada livro está. */
async function minhaEstante(db: Banco, eu: string) {
  const r = await db.prepare('SELECT livro, obra, estado FROM cat_estante WHERE dono = ?').bind(eu).all<{ livro: string; obra: string; estado: string }>()
  return new Map(r.results.map(x => [x.livro, x.estado]))
}

/** Os favoritos de quem está pedindo. Favorito não é prateleira: anda ao lado do status de leitura. */
async function meusFavoritos(db: Banco, eu: string) {
  const r = await db.prepare('SELECT livro FROM cat_favoritos WHERE dono = ?').bind(eu).all<{ livro: string }>()
  return new Set(r.results.map(x => x.livro))
}

/**
 * Tira dos achados de fora tudo o que o catálogo já tem, para ninguém ser convidado a importar o que está ali ao
 * lado. Confere pelas três chaves que o próprio importar usa — ISBN, chave da fonte e chave da obra —, porque a
 * mesma obra chega com ISBN diferente a cada edição.
 */
async function marcarOsQueJaTemos(db: Banco, achados: Externo[]): Promise<Externo[]> {
  if (!achados.length) return achados
  const isbns = [...new Set(achados.map(e => soIsbn(e.isbn)).filter(Boolean))]
  const chaves = [...new Set(achados.map(e => e.chave).filter(Boolean))]
  const obras = [...new Set(achados.map(e => chaveObra(e.titulo, e.autores)).filter(Boolean))]
  // só o que está publicado vira marca: um cadastro pendente ou recusado não é página que o leitor possa abrir
  const campos = [...isbns, ...chaves]
  const porCampo = campos.length
    ? (await db.prepare(`SELECT id, isbn, externo FROM cat_livros WHERE estado = 'publicado' AND (isbn IN (${isbns.map(() => '?').join(',') || "''"}) OR externo IN (${chaves.map(() => '?').join(',') || "''"}))`)
        .bind(...campos).all<{ id: string; isbn: string; externo: string }>()).results
    : []
  const porObra = obras.length
    ? (await db.prepare(`SELECT o.chave, (SELECT l.id FROM cat_livros l WHERE l.obra = o.id AND l.estado = 'publicado' LIMIT 1) AS id FROM cat_obras o WHERE o.chave IN (${obras.map(() => '?').join(',')})`)
        .bind(...obras).all<{ chave: string; id: string | null }>()).results
    : []
  const porIsbn = new Map(porCampo.filter(x => x.isbn).map(x => [x.isbn, x.id]))
  const porChave = new Map(porCampo.filter(x => x.externo).map(x => [x.externo, x.id]))
  const porTitulo = new Map(porObra.filter(x => x.id).map(x => [x.chave, x.id as string]))
  return achados.map(e => {
    const ja = porIsbn.get(soIsbn(e.isbn)) ?? porChave.get(e.chave) ?? porTitulo.get(chaveObra(e.titulo, e.autores))
    return ja ? { ...e, jaNoCatalogo: ja } : e
  })
}

/** Explorar o catálogo: busca, filtros, ordenação e paginação (RF02 e RF03). */
async function explorar(db: Banco, eu: string, corpo: Record<string, unknown>, googleBooks?: string, gemini?: string) {
  const termo = sem(cortar(corpo.busca, 120))
  const f = (corpo.filtros ?? {}) as Record<string, unknown>
  const ordem = (ORDENS as readonly string[]).includes(String(corpo.ordem)) ? String(corpo.ordem) as typeof ORDENS[number] : (termo ? 'relevancia' : 'populares')
  // os filtros vêm separados do termo: a busca pelo sentido, mais abaixo, usa os mesmos filtros e outra pergunta,
  // e misturar os dois aqui obrigaria a desfazer a cláusula do termo depois
  const filtros: string[] = ["l.estado = 'publicado'"], argsFiltros: unknown[] = []
  const onde: string[] = [], args: unknown[] = []
  if (termo) {
    // o termo vem sem acentos e em minúsculas, como a coluna de busca; o ISBN digitado com traços também é limpo
    const palavras = palavrasDe(termo)
    const alvo = soIsbn(corpo.busca)
    const porPalavras = palavras.map(() => "l.busca LIKE ? ESCAPE '\\'").join(' AND ') || '1 = 1'
    const porIdentificador = alvo.length >= 10 ? 'l.isbn = ? OR l.asin = ?' : ''
    onde.push('(' + [porPalavras, porIdentificador].filter(Boolean).join(' OR ') + ')')
    args.push(...palavras.map(p => '%' + escaparLike(p) + '%'))
    if (porIdentificador) args.push(alvo, alvo)
  }
  // os filtros de texto procuram na coluna de busca, que já está sem acentos
  for (const campo of ['genero', 'autor', 'editora'] as const) {
    const v = cortar(f[campo], 120)
    if (v) { filtros.push("l.busca LIKE ? ESCAPE '\\'"); argsFiltros.push('%' + escaparLike(sem(v)) + '%') }
  }
  // a coleção procura na mesma chave, mas só entre os livros que têm uma: assim "fantasia" não traz o gênero junto
  const colecao = cortar(f.colecao, 120)
  if (colecao) { filtros.push("l.colecao != '' AND l.busca LIKE ? ESCAPE '\\'"); argsFiltros.push('%' + escaparLike(sem(colecao)) + '%') }
  if (cortar(f.idioma, 8)) { filtros.push('l.idioma = ?'); argsFiltros.push(cortar(f.idioma, 8)) }
  if (f.formato === 'fisico' || f.formato === 'digital') { filtros.push('l.formato = ?'); argsFiltros.push(f.formato) }
  if (f.independente) filtros.push('l.independente = 1')
  if (f.nacional === 'sim') filtros.push('l.nacional = 1')
  if (f.nacional === 'nao') filtros.push('l.nacional = 0')
  if (inteiro(f.anoDe, 2100)) { filtros.push('l.ano >= ?'); argsFiltros.push(inteiro(f.anoDe, 2100)) }
  if (inteiro(f.anoAte, 2100)) { filtros.push('l.ano <= ? AND l.ano > 0'); argsFiltros.push(inteiro(f.anoAte, 2100)) }
  if (inteiro(f.paginasDe, 9999)) { filtros.push('l.paginas >= ?'); argsFiltros.push(inteiro(f.paginasDe, 9999)) }
  if (inteiro(f.paginasAte, 9999)) { filtros.push('l.paginas <= ? AND l.paginas > 0'); argsFiltros.push(inteiro(f.paginasAte, 9999)) }
  const notaMin = Math.min(5, Math.max(0, Number(f.nota) || 0))

  const sql = `SELECT ${COLUNAS.split(', ').map(c => 'l.' + c).join(', ')},
      (SELECT COUNT(*) FROM cat_notas n WHERE n.obra = l.obra) AS quantas,
      (SELECT AVG(n.nota) FROM cat_notas n WHERE n.obra = l.obra) AS media,
      (SELECT COUNT(*) FROM cat_estante e WHERE e.obra = l.obra) AS leitores
    FROM cat_livros l WHERE ${[...filtros, ...onde].join(' AND ')}${notaMin ? ' AND (SELECT AVG(n.nota) FROM cat_notas n WHERE n.obra = l.obra) >= ?' : ''}
    GROUP BY l.obra`
  const todosArgs = [...argsFiltros, ...args]
  if (notaMin) todosArgs.push(notaMin)
  /**
   * "Relevância" quer dizer correspondência, não popularidade (RF08). Antes esta ordem era `quantas DESC`, de modo
   * que quem digitasse o título exato de uma obra pouco avaliada a via abaixo de outra, mais votada, que só citava
   * a palavra na sinopse. A tabela de classificação da US é explícita: correspondências exatas primeiro, depois as
   * semelhantes, depois as contextuais.
   *
   * O posto sai da coluna `busca`, que começa pelo título e segue por subtítulo, autoria, editora, coleção, gênero
   * e ISBN — nessa ordem, montada por chaveBusca(). Então a posição em que o termo aparece nela já diz quanto a
   * obra corresponde: no começo é o título; mais adiante é a autoria; em lugar nenhum significa que só bateram
   * palavras soltas. É um índice que já existia, lido de outro jeito, em vez de uma coluna nova para manter.
   *
   * A popularidade não some: ela decide o empate dentro de cada posto, que é o lugar certo dela.
   */
  const posto = `CASE
    WHEN l.busca = ? THEN 0
    WHEN instr(l.busca, ?) = 1 THEN 1
    WHEN instr(l.busca, ?) > 0 THEN 2
    ELSE 3 END`
  const argsOrdem: unknown[] = []
  let relevancia = 'quantas DESC, media DESC, l.criadoEm DESC'
  if (termo) { relevancia = `${posto} ASC, quantas DESC, media DESC, l.criadoEm DESC`; argsOrdem.push(termo, termo, termo) }
  const por = {
    relevancia, avaliados: 'quantas DESC, media DESC', melhores: 'media DESC, quantas DESC',
    populares: 'leitores DESC, quantas DESC', lancamentos: 'l.ano DESC, l.criadoEm DESC', alfabetica: 'l.titulo COLLATE NOCASE',
  }[ordem]
  const total = (await db.prepare(`SELECT COUNT(*) AS n FROM (${sql})`).bind(...todosArgs).first<{ n: number }>())?.n ?? 0
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA))
  const pagina = Math.min(paginas, Math.max(1, Math.floor(Number(corpo.pagina)) || 1))
  // os argumentos do ORDER BY entram depois dos do WHERE e antes do OFFSET, que é a ordem em que aparecem no SQL
  const r = await db.prepare(`${sql} ORDER BY ${por}, l.id LIMIT ${POR_PAGINA} OFFSET ?`)
    .bind(...todosArgs, ...(ordem === 'relevancia' ? argsOrdem : []), (pagina - 1) * POR_PAGINA)
    .all<Livro & { quantas: number; media: number | null; leitores: number }>()
  const resenhas = await resenhasDe(db, r.results.map(l => l.obra))
  const naEstante = await minhaEstante(db, eu)

  // nada encontrado: sugere obras parecidas (CA02)
  let sugestoes: ReturnType<typeof fichaDe>[] = [], achados: Externo[] = []
  if (termo && !total) {
    const candidatos = await db.prepare("SELECT id, titulo, autores, busca FROM cat_livros WHERE estado = 'publicado' ORDER BY criadoEm DESC LIMIT 400").all<{ id: string; titulo: string; autores: string; busca: string }>()
    const perto = candidatos.results
      .map(c => ({ c, p: Math.max(parecido(termo, sem(c.titulo)), parecido(termo, sem(c.autores))) }))
      .filter(x => x.p >= 0.42).sort((a, b) => b.p - a.p).slice(0, 6)
    if (perto.length) {
      const ids = perto.map(x => x.c.id)
      const lista = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<Livro>()
      sugestoes = ids.map(i => lista.results.find(l => l.id === i)).filter((l): l is Livro => !!l).map(fichaDe)
    }
  }
  // ---------- a busca pelo sentido (fase 2) ----------
  // Roda depois da busca por palavras, nunca no lugar dela: a RN05 manda a correspondência exata vir primeiro, e
  // é por isso que o resultado sai num bloco à parte em vez de se misturar à lista. Custa uma chamada de IA por
  // pergunta — por isso só acontece quando vale: na primeira página, quando a pessoa escreveu uma frase (e não um
  // título ou um ISBN) ou quando as palavras não acharam nada. Sem chave de IA, nada disto existe e a busca é a de sempre.
  let sentido: { livro: ReturnType<typeof fichaDe>; perto: number; porque: 'ficha' | 'enredo' }[] = []
  const frase = termo.split(/\s+/).filter(p => p.length > 2 && !VAZIAS.has(p)).length >= 3
  if (gemini && termo && pagina === 1 && !soIsbn(corpo.busca) && (frase || !total)) {
    sentido = await porSentido(db, gemini, cortar(corpo.busca, 200), filtros, argsFiltros, new Set(r.results.map(l => l.obra)))
  }

  // as bases externas respondem a toda busca, e não só quando o catálogo falha (RF04): o catálogo nasce pequeno,
  // e quem procura "guerra" quer ver também o que ainda não foi importado — não só a única obra que já entrou.
  // O que já está no catálogo não some da lista: aparece marcado, porque sumir sem explicação confunde mais.
  if (termo && pagina === 1) achados = await marcarOsQueJaTemos(db, await externas(cortar(corpo.busca, 120), googleBooks))
  if (termo && pagina === 1) await db.prepare('INSERT INTO cat_buscas (dia, achou, n) VALUES (?, ?, 1) ON CONFLICT(dia, achou) DO UPDATE SET n = n + 1').bind(new Date().toISOString().slice(0, 10), total ? 1 : 0).run().catch(() => {})

  return {
    total, pagina, paginas, porPagina: POR_PAGINA, ordem, sugestoes, externos: achados, sentido,
    livros: r.results.map(l => ({ ...fichaDe(l), media: l.media ? Math.round(l.media * 10) / 10 : 0, quantas: l.quantas, resenhas: resenhas(l.obra), naEstante: naEstante.get(l.id) ?? '' })),
  }
}


// ---------- o índice semântico (fase 2 da Busca Inteligente) ----------
/** Palavras que não dizem nada sozinhas: é por elas que se distingue uma frase ("um livro sobre luto") de um título. */
const VAZIAS = new Set('a o as os um uma uns umas de do da dos das em no na nos nas por para com sem sob ate e ou que se me te lhe nos vos eu tu ele ela nao sim mais menos muito pouco ser ter haver estar quero queria gostaria livro livros obra obras leitura'.split(' '))
/** Quantos vetores a pergunta chega a ler. Acima disto a leitura inteira deixaria de ser barata, e o índice pediria outro desenho. */
const TETO_VETORES = 4000
/** Quantas obras o índice vetoriza por chamada: cada uma custa duas chamadas de IA, e o Worker tem teto de pedidos externos por requisição. */
const POR_RODADA = 12

/**
 * As obras mais próximas do que foi pedido, pelo sentido e não pelas palavras. Sai sempre num bloco à parte, depois
 * da lista de verdade (RN05), e nunca repete uma obra que a busca por palavras já trouxe. A obra entra pelo melhor
 * dos seus dois vetores, e o que ganhou vira o motivo que a tela mostra: pela ficha ou pelo enredo.
 */
async function porSentido(db: Banco, gemini: string, pergunta: string, filtros: string[], argsFiltros: unknown[], jaVistas: Set<string>) {
  const q = await vetorDe(gemini, pergunta, 'pergunta')
  if (!q) return [] // a IA não respondeu: a busca por palavras já foi entregue, e ninguém fica esperando por ela
  const linhas = (await db.prepare(`SELECT v.livro, v.obra, v.ficha, v.enredo FROM cat_vetores v JOIN cat_livros l ON l.id = v.livro WHERE ${filtros.join(' AND ')} LIMIT ${TETO_VETORES}`)
    .bind(...argsFiltros).all<{ livro: string; obra: string; ficha: string; enredo: string }>()).results
  const porObra = new Map<string, { livro: string; perto: number; porque: 'ficha' | 'enredo' }>()
  for (const linha of linhas) {
    const vf = desempacotar(linha.ficha), ve = desempacotar(linha.enredo)
    const pf = vf ? proximidade(q, vf) : -1, pe = ve ? proximidade(q, ve) : -1
    const perto = Math.max(pf, pe)
    if (perto < 0) continue
    const atual = porObra.get(linha.obra)
    if (!atual || perto > atual.perto) porObra.set(linha.obra, { livro: linha.livro, perto, porque: pe >= pf ? 'enredo' : 'ficha' })
  }
  // A média entra no corte, e por isso é tirada de TODAS as obras, inclusive as que a busca por palavras já trouxe:
  // tirá-la só das sobras mudaria o corte conforme o que a outra busca achou, e a mesma obra passaria ou não
  // dependendo de quem a acompanhava. As já vistas saem depois de a média estar feita.
  const todas = [...porObra.values()]
  const media = todas.reduce((a, b) => a + b.perto, 0) / (todas.length || 1)
  const corte = todas.length >= MINIMO_PARA_MEDIA ? Math.max(PERTO, media + MARGEM) : PERTO
  const sobras = [...porObra.entries()].filter(([obra]) => !jaVistas.has(obra)).map(([, v]) => v)
  const melhores = sobras.filter(x => x.perto >= corte).sort((a, b) => b.perto - a.perto).slice(0, 6)
  if (!melhores.length) return []
  const ids = melhores.map(m => m.livro)
  const lista = (await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id IN (${ids.map(() => '?').join(',')})`).bind(...ids).all<Livro>()).results
  return melhores.flatMap(m => {
    const l = lista.find(x => x.id === m.livro)
    return l ? [{ livro: fichaDe(l), perto: Math.round(m.perto * 100) / 100, porque: m.porque }] : []
  })
}

/**
 * Preenche o índice: vetoriza as obras publicadas que ainda não têm vetor, ou cujo texto mudou desde o último.
 * Trabalha por rodadas e devolve quantas faltam, em vez de tentar o catálogo inteiro de uma vez — o Worker tem
 * teto de pedidos externos por requisição, e uma rodada que estoura esse teto não grava nada do que já fez.
 */
async function indexar(db: Banco, gemini: string, ids?: string[]) {
  const alvo = ids?.length ? ` AND l.id IN (${ids.map(() => '?').join(',')})` : ''
  const candidatos = (await db.prepare(
    `SELECT l.id, l.obra, l.titulo, l.subtitulo, l.autores, l.editora, l.colecao, l.genero, l.ano, l.idioma, l.sinopse, COALESCE(v.assina, '') AS assina
       FROM cat_livros l LEFT JOIN cat_vetores v ON v.livro = l.id WHERE l.estado = 'publicado'${alvo}`)
    .bind(...(ids ?? [])).all<ParaVetorizar & { id: string; obra: string; assina: string }>()).results
  const pendentes = candidatos.filter(c => assinatura(textoDaFicha(c) + '\u0000' + textoDoEnredo(c)) !== c.assina)
  const rodada = pendentes.slice(0, POR_RODADA)
  const falhas: string[] = []
  let feitos = 0
  for (const c of rodada) {
    const ficha = textoDaFicha(c), enredo = textoDoEnredo(c)
    const [vf, ve] = await Promise.all([vetorDe(gemini, ficha, 'documento', falhas), enredo ? vetorDe(gemini, enredo, 'documento', falhas) : Promise.resolve(null)])
    if (!vf) continue // sem a ficha não há linha: um vetor de enredo sozinho acharia a obra sem saber o título dela
    await db.prepare('INSERT INTO cat_vetores (livro, obra, ficha, enredo, assina, em) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(livro) DO UPDATE SET obra = excluded.obra, ficha = excluded.ficha, enredo = excluded.enredo, assina = excluded.assina, em = excluded.em')
      .bind(c.id, c.obra, empacotar(vf), ve ? empacotar(ve) : '', assinatura(ficha + '\u0000' + enredo), Date.now()).run()
    feitos++
  }
  // o motivo só sai quando nada entrou: com uma obra que seja gravada, a rodada funcionou e o resto é ruído
  const motivo = feitos || !falhas.length ? '' : [...new Set(falhas)][0]
  return { feitos, faltam: pendentes.length - feitos, total: candidatos.length, motivo }
}

/**
 * Os livros aparentados a uma obra: da mesma coleção, do mesmo autor, da mesma editora, do mesmo gênero — nesta
 * ordem, do laço mais estreito ao mais largo. O autor vem num texto só, com vários nomes: casa-se o primeiro deles
 * contra a coluna de busca, que já está sem acentos. Nunca sai a própria obra, nem a mesma obra duas vezes.
 */
async function parecidas(db: Banco, l: Livro, naEstante: Map<string, string>) {
  const porMotivo = async (onde: string, args: unknown[]) => (await db.prepare(
    `SELECT ${COLUNAS.split(', ').map(c => 'l.' + c).join(', ')},
        (SELECT COUNT(*) FROM cat_notas n WHERE n.obra = l.obra) AS quantas,
        (SELECT AVG(n.nota) FROM cat_notas n WHERE n.obra = l.obra) AS media,
        (SELECT COUNT(*) FROM cat_estante e WHERE e.obra = l.obra) AS leitores,
        MIN(l.criadoEm) AS primeira -- o mínimo agregado escolhe, no SQLite, qual edição da obra representa o grupo: a mais antiga
      FROM cat_livros l WHERE l.estado = 'publicado' AND l.obra != ? AND ${onde}
      GROUP BY l.obra ORDER BY leitores DESC, quantas DESC, media DESC, l.criadoEm DESC LIMIT 12`)
    .bind(l.obra, ...args).all<Livro & { quantas: number; media: number | null; leitores: number }>()).results

  const autor = cortar(l.autores.split(/[,;]/)[0], 120)
  const chaves = [
    l.colecao ? { motivo: 'colecao', termo: l.colecao, onde: 'l.colecao = ? COLLATE NOCASE', args: [l.colecao] } : null,
    autor.length >= 4 ? { motivo: 'autor', termo: autor, onde: "l.busca LIKE ? ESCAPE '\\'", args: ['%' + escaparLike(sem(autor)) + '%'] } : null,
    l.editora ? { motivo: 'editora', termo: l.editora, onde: 'l.editora = ? COLLATE NOCASE', args: [l.editora] } : null,
    l.genero ? { motivo: 'genero', termo: l.genero, onde: 'l.genero = ? COLLATE NOCASE', args: [l.genero] } : null,
  ].filter((x): x is { motivo: string; termo: string; onde: string; args: string[] } => !!x)

  const vistas = new Set([l.obra])
  const grupos: { motivo: string; termo: string; livros: (ReturnType<typeof fichaDe> & { media: number; quantas: number; naEstante: string })[] }[] = []
  for (const c of chaves) {
    const achados = await porMotivo(c.onde, c.args)
    const livros: (ReturnType<typeof fichaDe> & { media: number; quantas: number; naEstante: string })[] = []
    for (const a of achados) {
      if (vistas.has(a.obra) || livros.length >= 4) continue
      vistas.add(a.obra)
      livros.push({ ...fichaDe(a), media: a.media ? Math.round(a.media * 10) / 10 : 0, quantas: a.quantas, naEstante: naEstante.get(a.id) ?? '' })
    }
    if (livros.length) grupos.push({ motivo: c.motivo, termo: c.termo, livros })
  }
  return grupos
}

/** A página individual da obra (RF07): dados bibliográficos, edições, avaliações e resenhas. */
async function obra(db: Banco, eu: string, adm: boolean, livroId: string, ordem = '') {
  const l = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id = ?`).bind(livroId).first<Livro>()
  if (!l) throw new Recusa(404, 'Este livro não está mais no catálogo.')
  if (l.estado !== 'publicado' && l.dono !== eu && !adm) throw new Recusa(404, 'Este livro ainda não entrou no catálogo.')
  const [edicoes, notas, nomes, naEstante, souAutor, pedido, lidoEm] = await Promise.all([
    db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE obra = ? AND estado = 'publicado' ORDER BY ano DESC, criadoEm`).bind(l.obra).all<Livro>(),
    notasDe(db, [l.obra]),
    perfis(db),
    minhaEstante(db, eu),
    db.prepare("SELECT 1 AS x FROM cat_autorias a JOIN cat_livros v ON v.id = a.livro WHERE a.dono = ? AND v.obra = ? AND a.estado = 'aceita'").bind(eu, l.obra).first(),
    db.prepare('SELECT estado FROM cat_autorias WHERE livro = ? AND dono = ?').bind(l.id, eu).first<{ estado: string }>(),
    db.prepare('SELECT em FROM cat_lidos WHERE dono = ? AND livro = ?').bind(eu, l.id).first<{ em: number }>(),
  ])
  const favorito = !!(await db.prepare('SELECT 1 AS x FROM cat_favoritos WHERE dono = ? AND livro = ?').bind(eu, l.id).first())
  const souDono = !!eu && l.dono === eu
  // RF07: o histórico é do responsável pelo cadastro e da moderação; o leitor comum não precisa dele
  const historico = souDono || adm ? await historicoDe(db, l.id, nomes) : []
  // RF06: publicada a obra, quem a assina ou cadastrou propõe a correção; e quem teve a autoria confirmada cuida dos links
  const publicada = l.estado === 'publicado', podePedir = publicada && (!!souAutor || souDono)
  const correcao = podePedir ? await db.prepare('SELECT campos, nota, estado, motivo, criadoEm FROM cat_correcoes WHERE livro = ? AND dono = ? ORDER BY criadoEm DESC LIMIT 1').bind(l.id, eu)
    .first<{ campos: string; nota: string; estado: string; motivo: string; criadoEm: number }>() : null
  const minha = await db.prepare('SELECT nota FROM cat_notas WHERE obra = ? AND dono = ?').bind(l.obra, eu).first<{ nota: number }>()
  const aparentadas = await parecidas(db, l, naEstante)
  // resenha e comentário de perfil suspenso, ou com bloqueio no meio, saem da página da obra; a nota continua na média
  const vr = aVista('r.dono', eu, adm), vc = aVista('dono', eu, adm)
  const rs = await db.prepare(`SELECT r.id, r.dono, r.texto, r.spoiler, r.criadoEm, r.editadoEm,
      (SELECT COUNT(*) FROM cat_curtidas c WHERE c.resenha = r.id) AS curtidas,
      (SELECT COUNT(*) FROM cat_comentarios k WHERE k.resenha = r.id) AS conversas,
      (SELECT COUNT(*) FROM cat_curtidas c WHERE c.resenha = r.id AND c.dono = ?) AS curti,
      (SELECT n.nota FROM cat_notas n WHERE n.obra = r.obra AND n.dono = r.dono) AS nota
    FROM cat_resenhas r WHERE r.obra = ? AND ${vr.sql} ORDER BY ${(Object.hasOwn(ORDEM_RESENHAS, ordem) && ORDEM_RESENHAS[ordem]) || ORDEM_RESENHAS.relevancia} LIMIT 100`).bind(eu, l.obra, ...vr.args).all<{ id: string; dono: string; texto: string; spoiler: number; criadoEm: number; editadoEm: number; curtidas: number; curti: number; nota: number | null }>()
  const ids = rs.results.map(r => r.id)
  const cs = ids.length ? (await db.prepare(`SELECT id, resenha, dono, texto, criadoEm FROM cat_comentarios WHERE resenha IN (SELECT id FROM cat_resenhas WHERE obra = ?) AND ${vc.sql} ORDER BY criadoEm LIMIT 400`).bind(l.obra, ...vc.args).all<{ id: string; resenha: string; dono: string; texto: string; criadoEm: number }>()).results : []
  const nome = (dono: string) => nomes.get(dono) || SEM_NOME
  const pids = await codigos(db)
  const pid = (dono: string) => pids.get(dono) ?? ''
  return {
    // a evidência de publicação é material do cadastro: só o responsável e a moderação a veem
    livro: { ...fichaDe(l), evidencia: souDono || adm ? l.evidencia : '' }, ...notas(l.obra), minhaNota: minha?.nota ?? 0, naEstante: naEstante.get(l.id) ?? '', favorito,
    souAutor: !!souAutor, souDono, pedidoAutoria: pedido?.estado ?? '', lidoEm: lidoEm?.em ?? 0,
    // RF01/RF05: só o responsável corrige, e só enquanto o cadastro estiver com ele (recusado ou em correção)
    historico, reenvios: historico.filter(h => h.acao === 'reenvio').length, podeEditar: souDono && COM_O_AUTOR.includes(l.estado),
    podePedir, podeLinks: publicada && !!souAutor, correcao: correcao && { ...correcao, campos: JSON.parse(correcao.campos) as Record<string, string | number> },
    parecidas: aparentadas,
    edicoes: edicoes.results.map(e => ({ id: e.id, titulo: e.titulo, editora: e.editora, isbn: e.isbn, ano: e.ano, paginas: e.paginas, idioma: e.idioma, capa: e.capa, formato: e.formato, atual: e.id === l.id })),
    resenhas: rs.results.map(r => ({
      id: r.id, autor: nome(r.dono), pid: pid(r.dono), meu: r.dono === eu, texto: r.texto, spoiler: !!r.spoiler, nota: r.nota ?? 0,
      criadoEm: r.criadoEm, editadoEm: r.editadoEm, curtidas: r.curtidas, curti: !!r.curti,
      comentarios: cs.filter(c => c.resenha === r.id).map(c => ({ id: c.id, autor: nome(c.dono), pid: pid(c.dono), meu: c.dono === eu, texto: c.texto, criadoEm: c.criadoEm })),
    })),
  }
}

/** A estante virtual de quem pediu (RF10), com os livros de cada prateleira. */
/**
 * O ano que a pessoa escolheu. A meta conta por ano, então o dia exato nunca importou: do ano corrente guarda-se
 * o instante de agora, para o livro cair no mês certo dos rankings, e de um ano passado, o seu último dia.
 */
function anoDaLeitura(v: unknown, agora: number): number {
  // uma aba aberta antes desta mudança ainda pode mandar a data inteira; dela se aproveita só o ano
  const ano = Number(/^(\d{4})/.exec(cortar(v, 10))?.[1] ?? 0)
  const esteAno = new Date(agora).getFullYear()
  if (ano < 1000 || ano > esteAno) return 0 // leitura no futuro, não
  return ano === esteAno ? agora : Date.parse(`${ano}-12-31T12:00:00-03:00`)
}

async function estante(db: Banco, eu: string) {
  const r = await db.prepare(`SELECT e.estado AS prateleira, e.em, (SELECT d.em FROM cat_lidos d WHERE d.dono = e.dono AND d.livro = e.livro) AS lidoEm, ${COLUNAS.split(', ').map(c => 'l.' + c).join(', ')}
    FROM cat_estante e JOIN cat_livros l ON l.id = e.livro WHERE e.dono = ? ORDER BY e.em DESC LIMIT 500`).bind(eu).all<Livro & { prateleira: string; em: number; lidoEm: number | null }>()
  // um favorito pode não estar em prateleira nenhuma: ele entra na lista do mesmo jeito, sem status
  const f = await db.prepare(`SELECT 0 AS em2, v.em, ${COLUNAS.split(', ').map(c => 'l.' + c).join(', ')}
    FROM cat_favoritos v JOIN cat_livros l ON l.id = v.livro
    WHERE v.dono = ? AND v.livro NOT IN (SELECT livro FROM cat_estante WHERE dono = ?) ORDER BY v.em DESC LIMIT 500`).bind(eu, eu).all<Livro & { em: number }>()
  const todos = [...r.results.map(l => ({ l, prateleira: l.prateleira, em: l.em, lidoEm: l.lidoEm ?? 0 })), ...f.results.map(l => ({ l, prateleira: '', em: l.em, lidoEm: 0 }))]
  const favoritos = await meusFavoritos(db, eu)
  const notas = await notasDe(db, todos.map(x => x.l.obra))
  const minhas = await db.prepare('SELECT obra, nota FROM cat_notas WHERE dono = ?').bind(eu).all<{ obra: string; nota: number }>()
  const minha = new Map(minhas.results.map(x => [x.obra, x.nota]))
  return { livros: todos.map(x => ({ ...fichaDe(x.l), prateleira: x.prateleira, em: x.em, lidoEm: x.lidoEm, ...notas(x.l.obra), minhaNota: minha.get(x.l.obra) ?? 0, favorito: favoritos.has(x.l.id) })) }
}

/** O que a moderação precisa ver (RF12): cadastros aguardando, pedidos de autoria, denúncias e os números do catálogo. */
async function moderacao(db: Banco) {
  const [pendentes, autorias, denuncias, numeros, buscas, correcoes] = await Promise.all([
    // RF03/CA07: a fila junta os cadastros novos e os que voltaram corrigidos, e diz quantas vezes cada um já voltou
    db.prepare(`SELECT ${COLUNAS}, (SELECT COUNT(*) FROM cat_historico h WHERE h.livro = cat_livros.id AND h.acao = 'reenvio') AS reenvios
      FROM cat_livros WHERE estado IN ('pendente', 'revalidar') ORDER BY estado DESC, criadoEm`).all<Livro & { reenvios: number }>(),
    db.prepare(`SELECT a.id, a.livro, a.dono, a.nome, a.evidencia, a.criadoEm, l.titulo, l.autores FROM cat_autorias a JOIN cat_livros l ON l.id = a.livro WHERE a.estado = 'pendente' ORDER BY a.criadoEm`).all<{ id: string; livro: string; dono: string; nome: string; evidencia: string; criadoEm: number; titulo: string; autores: string }>(),
    db.prepare(`SELECT d.id, d.resenha, d.comentario, d.motivo, d.criadoEm, CASE WHEN d.comentario != '' THEN k.texto ELSE r.texto END AS texto, o.titulo
      FROM cat_denuncias d LEFT JOIN cat_comentarios k ON k.id = d.comentario AND d.comentario != ''
      LEFT JOIN cat_resenhas r ON r.id = COALESCE(k.resenha, d.resenha) LEFT JOIN cat_obras o ON o.id = r.obra ORDER BY d.criadoEm`).all<{ id: string; resenha: string; comentario: string; motivo: string; criadoEm: number; texto: string | null; titulo: string | null }>(),
    db.prepare(`SELECT (SELECT COUNT(*) FROM cat_livros WHERE estado = 'publicado') AS livros,
      (SELECT COUNT(*) FROM cat_livros WHERE estado = 'revalidar') AS revalidar,
      (SELECT COUNT(*) FROM cat_livros WHERE estado IN ('recusado', 'corrigindo')) AS recusados,
      (SELECT COUNT(*) FROM cat_obras) AS obras, (SELECT COUNT(*) FROM cat_notas) AS notas,
      (SELECT COUNT(*) FROM cat_resenhas) AS resenhas, (SELECT COUNT(DISTINCT dono) FROM cat_estante) AS leitores,
      (SELECT COUNT(*) FROM cat_autorias WHERE estado = 'aceita') AS autores`).first<Record<string, number>>(),
    db.prepare("SELECT achou, SUM(n) AS n FROM cat_buscas WHERE dia >= ? GROUP BY achou").bind(new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10)).all<{ achou: number; n: number }>(),
    db.prepare(`SELECT c.id AS pedido, c.dono AS quem, c.campos AS muda, c.nota, c.criadoEm AS pedidoEm, ${COLUNAS.split(', ').map(x => 'l.' + x).join(', ')}
      FROM cat_correcoes c JOIN cat_livros l ON l.id = c.livro WHERE c.estado = 'pendente' ORDER BY c.criadoEm`).all<Livro & { pedido: string; quem: string; muda: string; nota: string; pedidoEm: number }>(),
  ])
  const nomes = await perfis(db)
  return {
    pendentes: pendentes.results.map(l => ({ ...fichaDe(l), evidencia: l.evidencia, porQuem: nomes.get(l.dono) || SEM_NOME, reenvios: l.reenvios })),
    autorias: autorias.results.map(a => ({ id: a.id, livro: a.livro, titulo: a.titulo, autores: a.autores, nome: a.nome || nomes.get(a.dono) || SEM_NOME, evidencia: a.evidencia, criadoEm: a.criadoEm })),
    // cada campo com o que está no catálogo hoje e o que o autor propõe: sem o antes, não há o que conferir
    correcoes: correcoes.results.map(c => ({
      id: c.pedido, livro: c.id, titulo: c.titulo, autores: c.autores, porQuem: nomes.get(c.quem) || SEM_NOME, nota: c.nota, criadoEm: c.pedidoEm,
      campos: Object.entries(JSON.parse(c.muda) as Record<string, string | number>).map(([k, para]) => ({ nome: CAMPOS[k] ?? k, de: String(c[k as Corrigivel] || ''), para: String(para || '') })),
    })),
    denuncias: denuncias.results.map(d => ({ id: d.id, resenha: d.resenha, comentario: d.comentario, motivo: d.motivo, criadoEm: d.criadoEm, texto: d.texto ?? '', obra: d.titulo ?? '' })),
    numeros: { ...(numeros ?? {}), buscasComResultado: buscas.results.find(b => b.achou === 1)?.n ?? 0, buscasSemResultado: buscas.results.find(b => b.achou === 0)?.n ?? 0 },
  }
}

// ---------- Pedidos ----------

/** Trata um pedido do catálogo. `eu` é a conta de quem pede (já conferida) e `adm` diz se ela modera o serviço. */
export async function catalogo(db: Banco, rota: string, eu: string, adm: boolean, corpo: Record<string, unknown>, googleBooks?: string, gemini?: string) {
  const agora = Date.now()
  const obraDoLivro = async (alvo: string) => {
    const l = await db.prepare('SELECT id, obra, estado FROM cat_livros WHERE id = ?').bind(alvo).first<{ id: string; obra: string; estado: string }>()
    if (!l || l.estado !== 'publicado') throw new Recusa(404, 'Este livro não está no catálogo.')
    return l
  }
  /** autoria confirmada nesta obra: o autor não avalia o próprio livro por estrelas (RN08) */
  const autorDaObra = async (obra: string) => !!(await db.prepare("SELECT 1 AS x FROM cat_autorias a JOIN cat_livros v ON v.id = a.livro WHERE a.dono = ? AND v.obra = ? AND a.estado = 'aceita'").bind(eu, obra).first())

  if (rota === 'explorar') return explorar(db, eu, corpo, googleBooks, gemini)
  // a Open Library que o navegador consulta por conta própria não passa pelo serviço: ele pergunta aqui quais
  // daqueles achados o catálogo já tem, porque só o serviço enxerga o catálogo inteiro, e não só a busca da tela
  if (rota === 'conhecidos') {
    const lista = Array.isArray(corpo.achados) ? corpo.achados.slice(0, 40) as Record<string, unknown>[] : []
    const achados = lista.map(e => ({
      fonte: '', subtitulo: '', editora: '', idioma: '', paginas: 0, ano: 0, capa: '', sinopse: '', colecao: '',
      chave: cortar(e.chave, 80), titulo: cortar(e.titulo, 220), autores: cortar(e.autores, 300), isbn: soIsbn(e.isbn),
    })).filter(e => e.titulo)
    const marcados = await marcarOsQueJaTemos(db, achados)
    return { conhecidos: Object.fromEntries(marcados.filter(e => e.jaNoCatalogo).map(e => [e.chave, e.jaNoCatalogo])) }
  }
  // a ordem das resenhas vem em todo pedido que devolve a obra: curtir uma delas não pode desarrumar a lista
  const ordem = cortar(corpo.ordem, 20)
  if (rota === 'obra') return obra(db, eu, adm, cortar(corpo.id, 60), ordem)
  if (rota === 'avisos') return avisos(db, eu, adm)
  if (rota === 'avisos-lidos') {
    const um = cortar(corpo.id, 60)
    // sem dizer qual, valem os que a tela mostrou: um aviso que chegou nesse meio-tempo continua novo
    await (um ? db.prepare('UPDATE cat_avisos SET lidoEm = ? WHERE dono = ? AND lidoEm = 0 AND id = ?').bind(agora, eu, um)
      : db.prepare('UPDATE cat_avisos SET lidoEm = ? WHERE dono = ? AND lidoEm = 0 AND em <= ?').bind(agora, eu, inteiro(corpo.ate, agora))).run()
    return avisos(db, eu, adm)
  }
  if (rota === 'estante') return estante(db, eu)

  // RF04: importa do resultado externo que a pessoa escolheu, com os dados que a fonte permite
  if (rota === 'importar') {
    const e = (corpo.externo ?? {}) as Record<string, unknown>
    const titulo = cortar(e.titulo, 220)
    if (!titulo) throw new Recusa(400, 'O resultado escolhido não traz título.')
    const chave = cortar(e.chave, 80)
    const repetido = await jaExiste(db, { isbn: soIsbn(e.isbn), externo: chave, titulo, autores: cortar(e.autores, 300) }, eu)
    if (repetido) return { livro: fichaDe(repetido), repetido: true }
    const sinopse = texto(e.sinopse, 4000) || (chave.startsWith('ol:/works/') || chave.startsWith('ol:/books/') ? await sinopseOl(chave.slice(3)) : '')
    const novo = await gravarLivro(db, {
      titulo, subtitulo: cortar(e.subtitulo, 220), autores: cortar(e.autores, 300), editora: cortar(e.editora, 120), colecao: cortar(e.colecao, 120),
      isbn: soIsbn(e.isbn), sinopse, idioma: cortar(e.idioma, 8), paginas: inteiro(e.paginas, 9999), ano: inteiro(e.ano, 2100),
      capa: cortar(e.capa, 400), fonte: cortar(e.fonte, 20), externo: chave, nacional: cortar(e.idioma, 8) === 'por' || cortar(e.idioma, 8) === 'pt' ? 1 : 0,
    }, agora)
    return { livro: fichaDe(novo), repetido: false }
  }

  // RF05: o autor cadastra uma obra já publicada; o cadastro manual passa por validação (RN03)
  if (rota === 'cadastrar') {
    await exigirVoz(db, eu)
    const titulo = cortar(corpo.titulo, 220), autores = cortar(corpo.autores, 300)
    if (!titulo || !autores) throw new Recusa(400, 'Informe ao menos o título e o autor da obra.')
    if (!corpo.declaro) throw new Recusa(400, 'É preciso declarar que a obra já foi publicada e que você pode fornecer os materiais.')
    const isbn = soIsbn(corpo.isbn), asin = cortar(corpo.asin, 20).toUpperCase()
    const evidencia = cortar(corpo.evidencia, 400)
    // RN04: o ISBN não é obrigatório para obra independente, mas a publicação precisa de comprovação
    if (!isbn && !asin && !evidencia) throw new Recusa(400, 'Sem ISBN ou ASIN, informe o link oficial que comprova a publicação (Amazon, editora ou outra plataforma).')
    const propria = capaValida(corpo.capaPropria)
    const repetido = await jaExiste(db, { isbn, asin, titulo, autores }, eu)
    // CA06/CA12: nunca um registro novo — o autor volta ao que já existe, para corrigi-lo ou para pedir a vinculação (RF04)
    if (repetido) return { livro: fichaDe(repetido), repetido: true, meu: !!repetido.dono && repetido.dono === eu, podeVer: repetido.estado === 'publicado' || repetido.dono === eu || adm }
    const hoje = await db.prepare('SELECT COUNT(*) AS n FROM cat_livros WHERE dono = ? AND criadoEm > ?').bind(eu, agora - 86_400_000).first<{ n: number }>()
    if ((hoje?.n ?? 0) >= CADASTROS_POR_DIA) throw new Recusa(429, `Você já cadastrou ${CADASTROS_POR_DIA} obras hoje. Tente de novo amanhã.`)
    const novo = await gravarLivro(db, {
      titulo, autores, subtitulo: cortar(corpo.subtitulo, 220), editora: cortar(corpo.editora, 120), colecao: cortar(corpo.colecao, 120), isbn, asin,
      sinopse: texto(corpo.sinopse, 4000), genero: cortar(corpo.genero, 80), idioma: cortar(corpo.idioma, 8),
      paginas: inteiro(corpo.paginas, 9999), ano: inteiro(corpo.ano, 2100), capa: propria ? CAPA_PROPRIA : cortar(corpo.capa, 400),
      formato: cortar(corpo.formato, 10), independente: corpo.independente ? 1 : 0, nacional: corpo.nacional === false ? 0 : 1,
      compra: texto(corpo.compra, 600), evidencia, fonte: 'autor', dono: eu, estado: 'pendente',
    }, agora)
    // RF01/RF02: a imagem enviada ou importada da biblioteca do autor fica no próprio Entretramas, junto do cadastro (RF05)
    if (propria) await db.prepare('INSERT OR REPLACE INTO cat_capas (livro, dados, em) VALUES (?, ?, ?)').bind(novo.id, propria, agora).run()
    // quem cadastra a própria obra já entra na fila de validação da autoria (RN07)
    await db.prepare("INSERT OR IGNORE INTO cat_autorias (id, livro, dono, nome, evidencia, estado, criadoEm) VALUES (?, ?, ?, ?, ?, 'pendente', ?)").bind(id(), novo.id, eu, autores, evidencia, agora).run()
    await anotar(db, novo.id, eu, 'autor', 'cadastro', '', 'pendente', '', '', agora).run()
    await registrar(db, eu, 'catalogo', { alvo: titulo, detalhe: 'Obra cadastrada no catálogo: só os dados bibliográficos, nunca o manuscrito' })
    return { livro: fichaDe(novo), repetido: false, pendente: true }
  }

  /**
   * RF01/RF03: o responsável corrige o cadastro recusado e o reenvia para a fila. A recusa não é bloqueio definitivo:
   * não há limite de tentativas, e a correção acontece sempre no mesmo registro, sem duplicar nada (RF04, CA12).
   */
  if (rota === 'editar') {
    await exigirVoz(db, eu)
    const alvo = cortar(corpo.id, 60)
    const l = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id = ?`).bind(alvo).first<Livro>()
    if (!l) throw new Recusa(404, 'Este cadastro não existe mais.')
    // RF05/CA02: editar, corrigir e reenviar são do responsável pelo cadastro — a moderação só aprova ou recusa
    if (!l.dono || l.dono !== eu) throw new Recusa(403, 'Só quem cadastrou a obra pode corrigir este cadastro.')
    if (l.estado === 'publicado') throw new Recusa(409, 'Esta obra já está no catálogo. Use “Pedir correção” na página dela.')
    if (NA_FILA.includes(l.estado)) throw new Recusa(409, 'Este cadastro está em análise. Aguarde a decisão da moderação para corrigi-lo de novo.')
    const enviar = !!corpo.reenviar
    const titulo = cortar(corpo.titulo, 220), autores = cortar(corpo.autores, 300)
    const isbn = soIsbn(corpo.isbn), asin = cortar(corpo.asin, 20).toUpperCase(), evidencia = cortar(corpo.evidencia, 400)
    // RF03: o reenvio confere os campos obrigatórios; um rascunho de correção pode esperar pelo link que falta
    if (!titulo || !autores) throw new Recusa(400, 'Informe ao menos o título e o autor da obra.')
    if (enviar && !isbn && !asin && !evidencia) throw new Recusa(400, 'Sem ISBN ou ASIN, informe o link oficial que comprova a publicação (Amazon, editora ou outra plataforma).')
    // a capa só é tocada quando o autor mexe nela: sem isso, salvar o cadastro apagaria a imagem já guardada
    const trocar = !!corpo.trocarCapa
    const propria = trocar ? capaValida(corpo.capaPropria) : ''
    const novo: Livro = {
      ...l, titulo, autores, subtitulo: cortar(corpo.subtitulo, 220), editora: cortar(corpo.editora, 120), colecao: cortar(corpo.colecao, 120), isbn, asin,
      sinopse: texto(corpo.sinopse, 4000), genero: cortar(corpo.genero, 80), idioma: cortar(corpo.idioma, 8) || 'pt',
      paginas: inteiro(corpo.paginas, 9999), ano: inteiro(corpo.ano, 2100), formato: corpo.formato === 'digital' ? 'digital' : 'fisico',
      capa: trocar ? (propria ? CAPA_PROPRIA : cortar(corpo.capa, 400)) : l.capa, independente: corpo.independente ? 1 : 0,
      nacional: corpo.nacional === false ? 0 : 1, compra: texto(corpo.compra, 600), evidencia,
      // RF06: o autor nunca põe 'publicado' — ele devolve o cadastro à fila e quem aprova é a moderação (CA08)
      estado: enviar ? 'revalidar' : 'corrigindo',
    }
    // RF07: os campos que a correção tocou; uma imagem nova não muda a marca da capa, mas é uma troca do mesmo jeito
    const mudou = Object.keys(CAMPOS).filter(c => String(novo[c as keyof Livro]) !== String(l[c as keyof Livro]))
    if (trocar && propria && !mudou.includes('capa')) mudou.push('capa')
    // título ou autoria corrigidos: o cadastro passa a pertencer à obra certa, sem virar um registro à parte
    novo.obra = titulo !== l.titulo || autores !== l.autores ? await obraDe(db, titulo, autores, agora) : l.obra
    const instrucoes = [db.prepare(`UPDATE cat_livros SET obra = ?, titulo = ?, subtitulo = ?, autores = ?, editora = ?, colecao = ?, isbn = ?, asin = ?, sinopse = ?,
        genero = ?, idioma = ?, paginas = ?, ano = ?, capa = ?, formato = ?, independente = ?, nacional = ?, compra = ?, evidencia = ?, estado = ?, busca = ? WHERE id = ?`)
      .bind(novo.obra, novo.titulo, novo.subtitulo, novo.autores, novo.editora, novo.colecao, novo.isbn, novo.asin, novo.sinopse, novo.genero, novo.idioma,
        novo.paginas, novo.ano, novo.capa, novo.formato, novo.independente, novo.nacional, novo.compra, novo.evidencia, novo.estado, chaveBusca(novo), alvo)]
    if (trocar) instrucoes.push(propria
      ? db.prepare('INSERT OR REPLACE INTO cat_capas (livro, dados, em) VALUES (?, ?, ?)').bind(alvo, propria, agora)
      : db.prepare('DELETE FROM cat_capas WHERE livro = ?').bind(alvo))
    if (mudou.length || !enviar) instrucoes.push(anotar(db, alvo, eu, 'autor', 'correcao', l.estado, novo.estado, '', mudou.map(c => CAMPOS[c]).join(', '), agora))
    if (enviar) instrucoes.push(anotar(db, alvo, eu, 'autor', 'reenvio', l.estado, 'revalidar', '', '', agora))
    await db.batch(instrucoes)
    // a obra antiga ficou sem nenhuma edição apontando para ela: sai, para não sobrar agrupamento vazio
    if (novo.obra !== l.obra) await db.prepare('DELETE FROM cat_obras WHERE id = ? AND NOT EXISTS (SELECT 1 FROM cat_livros WHERE obra = ?)').bind(l.obra, l.obra).run()
    return obra(db, eu, adm, alvo, ordem)
  }

  /** RF06: a obra já está no catálogo. O autor diz o que está errado, e a moderação confere antes de mudar a ficha pública. */
  if (rota === 'pedir-correcao') {
    await exigirVoz(db, eu)
    const alvo = cortar(corpo.livro, 60)
    const l = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id = ?`).bind(alvo).first<Livro>()
    if (!l || l.estado !== 'publicado') throw new Recusa(404, 'Este livro não está no catálogo.')
    if (l.dono !== eu && !(await autorDaObra(l.obra))) throw new Recusa(403, 'Só quem assina ou cadastrou a obra pode pedir a correção.')
    const quer = (corpo.campos ?? {}) as Record<string, unknown>
    const limites: Partial<Record<Corrigivel, number>> = { titulo: 220, subtitulo: 220, autores: 300, editora: 120, colecao: 120, genero: 80, idioma: 8 }
    const muda: Record<string, string | number> = {}
    for (const c of CORRIGIVEIS) {
      if (!Object.hasOwn(quer, c)) continue
      const v = c === 'isbn' ? soIsbn(quer[c]) : c === 'asin' ? cortar(quer[c], 20).toUpperCase() : c === 'paginas' ? inteiro(quer[c], 9999) : c === 'ano' ? inteiro(quer[c], 2100)
        : c === 'sinopse' ? texto(quer[c], 4000) : c === 'formato' ? (quer[c] === 'digital' ? 'digital' : 'fisico') : c === 'compra' ? (String(quer[c] ?? '').trim() === l.compra.trim() ? l.compra : linksDe(quer[c])) : cortar(quer[c], limites[c] ?? 120)
      if (String(v) !== String(l[c])) muda[c] = v
    }
    if (muda.titulo === '' || muda.autores === '') throw new Recusa(400, 'O título e o autor da obra não podem ficar em branco.')
    if (!Object.keys(muda).length) throw new Recusa(400, 'Nada mudou: altere ao menos um campo antes de enviar o pedido.')
    await db.batch([
      db.prepare("DELETE FROM cat_correcoes WHERE livro = ? AND dono = ? AND estado = 'pendente'").bind(alvo, eu),
      db.prepare('INSERT INTO cat_correcoes (id, livro, dono, campos, nota, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), alvo, eu, JSON.stringify(muda), texto(corpo.nota, 400), agora),
      anotar(db, alvo, eu, 'autor', 'pedido', l.estado, l.estado, '', Object.keys(muda).map(c => CAMPOS[c]).join(', '), agora),
    ])
    return obra(db, eu, adm, alvo, ordem)
  }

  // RF06: os links oficiais de venda são do autor confirmado e valem na hora — não descrevem a obra, dizem onde ela está
  if (rota === 'links') {
    await exigirVoz(db, eu)
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    if (!(await autorDaObra(l.obra))) throw new Recusa(403, 'Só quem teve a autoria confirmada atualiza os links de venda.')
    await db.batch([
      db.prepare('UPDATE cat_livros SET compra = ? WHERE id = ?').bind(linksDe(corpo.compra), l.id),
      anotar(db, l.id, eu, 'autor', 'links', l.estado, l.estado, '', 'links de compra', agora),
    ])
    return obra(db, eu, adm, l.id, ordem)
  }

  // A capa guardada: pública depois da aprovação (CA10); antes, só para quem cadastrou e para a moderação
  if (rota === 'capa') {
    const alvo = cortar(corpo.livro, 60)
    const l = await db.prepare('SELECT dono, estado FROM cat_livros WHERE id = ?').bind(alvo).first<{ dono: string; estado: string }>()
    if (!l) throw new Recusa(404, 'Este livro não existe mais.')
    if (l.estado !== 'publicado' && l.dono !== eu && !adm) throw new Recusa(403, 'Esta capa ainda está em validação.')
    const r = await db.prepare('SELECT dados FROM cat_capas WHERE livro = ?').bind(alvo).first<{ dados: string }>()
    return { dados: r?.dados ?? '' }
  }

  // RF04: trocar ou tirar a capa própria depois do cadastro — quem cadastrou a obra, ou a moderação
  if (rota === 'trocar-capa') {
    await exigirVoz(db, eu)
    const alvo = cortar(corpo.livro, 60)
    const l = await db.prepare('SELECT dono FROM cat_livros WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (!l) throw new Recusa(404, 'Este livro não existe mais.')
    if (l.dono !== eu && !adm) throw new Recusa(403, 'Só quem cadastrou a obra pode trocar a capa.')
    const nova = capaValida(corpo.capaPropria), link = cortar(corpo.capa, 400)
    await db.batch(nova
      ? [db.prepare('INSERT OR REPLACE INTO cat_capas (livro, dados, em) VALUES (?, ?, ?)').bind(alvo, nova, agora), db.prepare('UPDATE cat_livros SET capa = ? WHERE id = ?').bind(CAPA_PROPRIA, alvo)]
      : [db.prepare('DELETE FROM cat_capas WHERE livro = ?').bind(alvo), db.prepare('UPDATE cat_livros SET capa = ? WHERE id = ?').bind(link, alvo)])
    return { ok: true, capa: nova ? CAPA_PROPRIA : link }
  }

  // RF06: pedir a vinculação de uma obra que já está no catálogo ao perfil do autor
  if (rota === 'vincular') {
    await exigirVoz(db, eu)
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    const evidencia = cortar(corpo.evidencia, 400)
    if (!evidencia) throw new Recusa(400, 'Informe um link oficial que comprove a sua autoria.')
    await db.prepare("INSERT INTO cat_autorias (id, livro, dono, nome, evidencia, estado, criadoEm) VALUES (?, ?, ?, ?, ?, 'pendente', ?) ON CONFLICT(livro, dono) DO UPDATE SET evidencia = excluded.evidencia, estado = 'pendente', criadoEm = excluded.criadoEm, decididoEm = 0")
      .bind(id(), l.id, eu, cortar(corpo.nome, 120), evidencia, agora).run()
    return obra(db, eu, adm, l.id, ordem)
  }

  // RF08: uma nota por pessoa e obra; 0 tira a nota. A média e a distribuição são recalculadas na leitura.
  if (rota === 'avaliar') {
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    const nota = Math.min(5, Math.max(0, Math.round(Number(corpo.nota) || 0)))
    if (nota) await exigirVoz(db, eu)
    if (await autorDaObra(l.obra)) throw new Recusa(403, 'As estrelas são dos leitores: quem assina a obra não avalia o próprio livro.')
    await db.prepare(nota ? 'INSERT INTO cat_notas (obra, dono, nota, em) VALUES (?, ?, ?, ?) ON CONFLICT(obra, dono) DO UPDATE SET nota = excluded.nota, em = excluded.em' : 'DELETE FROM cat_notas WHERE obra = ? AND dono = ?')
      .bind(...(nota ? [l.obra, eu, nota, agora] : [l.obra, eu])).run()
    if (nota) await pontuar(db, eu, 'nota', l.obra, agora)
    return obra(db, eu, adm, l.id, ordem)
  }

  // RF09: criar, editar e excluir a própria resenha
  if (rota === 'resenhar') {
    await exigirVoz(db, eu)
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    const t = texto(corpo.texto, MAX_RESENHA)
    if (t.length < 10) throw new Recusa(400, 'Escreva um pouco mais na resenha.')
    const spoiler = corpo.spoiler ? 1 : 0
    const minha = await db.prepare('SELECT id FROM cat_resenhas WHERE obra = ? AND dono = ?').bind(l.obra, eu).first<{ id: string }>()
    await db.prepare(minha
      ? 'UPDATE cat_resenhas SET texto = ?, spoiler = ?, editadoEm = ? WHERE id = ?'
      : 'INSERT INTO cat_resenhas (id, obra, dono, texto, spoiler, criadoEm) VALUES (?, ?, ?, ?, ?, ?)')
      .bind(...(minha ? [t, spoiler, agora, minha.id] : [id(), l.obra, eu, t, spoiler, agora])).run()
    await pontuar(db, eu, 'resenha', l.obra, agora)
    return obra(db, eu, adm, l.id, ordem)
  }
  if (rota === 'apagar-resenha') {
    const alvo = cortar(corpo.id, 60)
    const r = await db.prepare('SELECT id, dono, obra FROM cat_resenhas WHERE id = ?').bind(alvo).first<{ id: string; dono: string; obra: string }>()
    if (!r) throw new Recusa(404, 'Esta resenha não existe mais.')
    // RN11: nem o autor do livro nem ninguém além de quem escreveu (ou da moderação) retira uma crítica legítima
    if (r.dono !== eu && !adm) throw new Recusa(403, 'Só quem escreveu a resenha pode retirá-la.')
    await db.batch([
      db.prepare('DELETE FROM cat_denuncias WHERE comentario IN (SELECT id FROM cat_comentarios WHERE resenha = ?)').bind(alvo),
      db.prepare('DELETE FROM cat_curtidas WHERE resenha = ?').bind(alvo), db.prepare('DELETE FROM cat_comentarios WHERE resenha = ?').bind(alvo),
      db.prepare('DELETE FROM cat_denuncias WHERE resenha = ?').bind(alvo), db.prepare('DELETE FROM cat_resenhas WHERE id = ?').bind(alvo),
    ])
    const l = await db.prepare(`SELECT id FROM cat_livros WHERE obra = ? AND estado = 'publicado' LIMIT 1`).bind(r.obra).first<{ id: string }>()
    return l ? obra(db, eu, adm, l.id, ordem) : { ok: true }
  }
  if (rota === 'curtir-resenha') {
    const alvo = cortar(corpo.id, 60)
    const r = await db.prepare('SELECT id, obra, dono FROM cat_resenhas WHERE id = ?').bind(alvo).first<{ id: string; obra: string; dono: string }>()
    if (!r) throw new Recusa(404, 'Esta resenha não existe mais.')
    await exigirLaco(db, eu, r.dono)
    const ja = await db.prepare('SELECT 1 AS x FROM cat_curtidas WHERE resenha = ? AND dono = ?').bind(alvo, eu).first()
    await db.prepare(ja ? 'DELETE FROM cat_curtidas WHERE resenha = ? AND dono = ?' : 'INSERT INTO cat_curtidas (resenha, dono, em) VALUES (?, ?, ?)').bind(...(ja ? [alvo, eu] : [alvo, eu, agora])).run()
    return obra(db, eu, adm, cortar(corpo.livro, 60), ordem)
  }
  if (rota === 'comentar-resenha') {
    const alvo = cortar(corpo.id, 60), t = texto(corpo.texto, MAX_COMENTARIO)
    if (!t) throw new Recusa(400, 'O comentário está vazio.')
    const r = await db.prepare('SELECT dono FROM cat_resenhas WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (!r) throw new Recusa(404, 'Esta resenha não existe mais.')
    await exigirLaco(db, eu, r.dono)
    const n = await db.prepare('SELECT COUNT(*) AS n FROM cat_comentarios WHERE resenha = ?').bind(alvo).first<{ n: number }>()
    if ((n?.n ?? 0) >= 200) throw new Recusa(409, 'Esta resenha já chegou ao limite de comentários.')
    await db.prepare('INSERT INTO cat_comentarios (id, resenha, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?)').bind(id(), alvo, eu, t, agora).run()
    return obra(db, eu, adm, cortar(corpo.livro, 60), ordem)
  }
  if (rota === 'apagar-comentario') {
    const alvo = cortar(corpo.id, 60)
    await db.prepare(adm ? 'DELETE FROM cat_comentarios WHERE id = ?' : 'DELETE FROM cat_comentarios WHERE id = ? AND dono = ?').bind(...(adm ? [alvo] : [alvo, eu])).run()
    await db.prepare("DELETE FROM cat_denuncias WHERE comentario = ? AND comentario NOT IN (SELECT id FROM cat_comentarios)").bind(alvo).run()
    return obra(db, eu, adm, cortar(corpo.livro, 60), ordem)
  }
  if (rota === 'denunciar') {
    const resenha = cortar(corpo.resenha, 60), comentario = cortar(corpo.comentario, 60)
    if (!resenha && !comentario) throw new Recusa(400, 'Nada a denunciar.')
    const alvo = await db.prepare(comentario ? 'SELECT dono FROM cat_comentarios WHERE id = ?' : 'SELECT dono FROM cat_resenhas WHERE id = ?').bind(comentario || resenha).first<{ dono: string }>()
    if (!alvo) throw new Recusa(404, 'Este conteúdo já não está no catálogo.')
    if (alvo.dono === eu) throw new Recusa(400, 'Este conteúdo é seu: você mesmo pode excluí-lo.')
    // uma denúncia por pessoa e conteúdo: a segunda troca o motivo, em vez de encher a fila
    await db.prepare(`DELETE FROM cat_denuncias WHERE dono = ? AND ${comentario ? 'comentario = ?' : "resenha = ? AND comentario = ''"}`).bind(eu, comentario || resenha).run()
    await db.prepare('INSERT INTO cat_denuncias (id, resenha, comentario, dono, motivo, criadoEm) VALUES (?, ?, ?, ?, ?, ?)').bind(id(), comentario ? '' : resenha, comentario, eu, cortar(corpo.motivo, 300), agora).run()
    return { ok: true }
  }

  // RF10: a prateleira em que o livro fica; vazio tira o livro da estante
  if (rota === 'guardar') {
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    const estado = String(corpo.estado ?? '')
    if (estado && !(ESTADOS as readonly string[]).includes(estado)) throw new Recusa(400, 'Prateleira desconhecida.')
    await db.prepare(estado
      ? 'INSERT INTO cat_estante (dono, livro, obra, estado, em) VALUES (?, ?, ?, ?, ?) ON CONFLICT(dono, livro) DO UPDATE SET estado = excluded.estado, em = excluded.em'
      : 'DELETE FROM cat_estante WHERE dono = ? AND livro = ?')
      .bind(...(estado ? [eu, l.id, l.obra, estado, agora] : [eu, l.id])).run()
    // o ano da leitura só faz sentido na prateleira de quem já leu; sair de lá o apaga
    const quando = estado === 'li' ? anoDaLeitura(corpo.lidoEm, agora) : 0
    await (quando
      ? db.prepare('INSERT INTO cat_lidos (dono, livro, em) VALUES (?, ?, ?) ON CONFLICT(dono, livro) DO UPDATE SET em = excluded.em').bind(eu, l.id, quando)
      : db.prepare('DELETE FROM cat_lidos WHERE dono = ? AND livro = ?').bind(eu, l.id)).run()
    // a leitura concluída rende pontos de leitor; o mesmo livro paga uma vez só
    const ganhou = estado === 'li' ? await pontuar(db, eu, 'lido', l.id, quando || agora) : 0
    return { ok: true, naEstante: estado, lidoEm: quando, ganhou }
  }

  // Favoritar não mexe na prateleira: um livro pode ser lido e favorito ao mesmo tempo (US do perfil, 6.2)
  if (rota === 'favoritar') {
    const l = await obraDoLivro(cortar(corpo.livro, 60))
    const marcar = corpo.marcar !== false
    await db.prepare(marcar
      ? 'INSERT INTO cat_favoritos (dono, livro, obra, em) VALUES (?, ?, ?, ?) ON CONFLICT(dono, livro) DO NOTHING'
      : 'DELETE FROM cat_favoritos WHERE dono = ? AND livro = ?')
      .bind(...(marcar ? [eu, l.id, l.obra, agora] : [eu, l.id])).run()
    return { ok: true, favorito: marcar }
  }

  // só a data da leitura, sem mexer na prateleira (RF: dizer depois quando terminou o livro)
  if (rota === 'quando-li') {
    const alvo = cortar(corpo.livro, 60)
    const naEstante = await db.prepare("SELECT estado FROM cat_estante WHERE dono = ? AND livro = ? AND estado = 'li'").bind(eu, alvo).first<{ estado: string }>()
    if (!naEstante) throw new Recusa(400, 'Marque o livro como lido antes de dizer quando foi.')
    const quando = anoDaLeitura(corpo.lidoEm, agora)
    await (quando
      ? db.prepare('INSERT INTO cat_lidos (dono, livro, em) VALUES (?, ?, ?) ON CONFLICT(dono, livro) DO UPDATE SET em = excluded.em').bind(eu, alvo, quando)
      : db.prepare('DELETE FROM cat_lidos WHERE dono = ? AND livro = ?').bind(eu, alvo)).run()
    return { ok: true, lidoEm: quando }
  }

  // RF12: moderação e administração do catálogo
  if (rota === 'moderar' || rota === 'decidir' || rota === 'unificar' || rota === 'corrigir' || rota === 'vetorizar') {
    if (!adm) throw new Recusa(403, 'Esta área é só da moderação do catálogo.')
    // o índice do sentido se preenche por rodadas, a pedido: é a moderação que decide quando gastar IA com ele
    if (rota === 'vetorizar') {
      if (!gemini) throw new Recusa(503, 'A busca pelo sentido precisa da chave de IA, que não está ligada neste serviço.')
      return { ...(await indexar(db, gemini)), ...(await moderacao(db)) }
    }
    if (rota === 'decidir') {
      const tipo = String(corpo.tipo ?? ''), alvo = cortar(corpo.id, 60), ok = !!corpo.ok, motivo = cortar(corpo.motivo, 300)
      if (tipo === 'livro') {
        const l = await db.prepare('SELECT estado, dono FROM cat_livros WHERE id = ?').bind(alvo).first<{ estado: string; dono: string }>()
        if (!l) throw new Recusa(404, 'Este cadastro não existe mais.')
        if (!NA_FILA.includes(l.estado)) throw new Recusa(409, 'Este cadastro não está aguardando decisão da moderação.')
        // RF02/CA03: recusar sem dizer o porquê deixaria o autor sem saber o que corrigir
        if (!ok && !motivo) throw new Recusa(400, 'Informe o motivo da recusa: é por ele que o responsável sabe o que precisa corrigir.')
        await db.batch([
          db.prepare('UPDATE cat_livros SET estado = ?, motivo = ?, decididoEm = ? WHERE id = ?').bind(ok ? 'publicado' : 'recusado', ok ? '' : motivo, agora, alvo),
          anotar(db, alvo, eu, 'moderacao', ok ? 'aprovacao' : 'recusa', l.estado, ok ? 'publicado' : 'recusado', ok ? '' : motivo, '', agora),
          ...avisarPessoa(db, l.dono, alvo, ok ? 'aprovacao' : 'recusa', ok ? '' : motivo, agora),
        ])
        // a obra aprovada entra no índice do sentido agora, e não na próxima rodada: quem acabou de publicar quer
        // achá-la já. Se a IA não responder, a linha fica pendente e a rodada da moderação a pega depois.
        if (ok && gemini) await indexar(db, gemini, [alvo]).catch(() => {})
      } else if (tipo === 'autoria') {
        const a = await db.prepare("SELECT livro, dono FROM cat_autorias WHERE id = ? AND estado = 'pendente'").bind(alvo).first<{ livro: string; dono: string }>()
        if (!a) throw new Recusa(409, 'Este pedido de autoria já foi decidido.')
        await db.batch([
          db.prepare('UPDATE cat_autorias SET estado = ?, decididoEm = ? WHERE id = ?').bind(ok ? 'aceita' : 'recusada', agora, alvo),
          ...avisarPessoa(db, a.dono, a.livro, ok ? 'autoria-aceita' : 'autoria-recusada', ok ? '' : motivo, agora),
        ])
      } else if (tipo === 'correcao') {
        const c = await db.prepare("SELECT livro, dono, campos FROM cat_correcoes WHERE id = ? AND estado = 'pendente'").bind(alvo).first<{ livro: string; dono: string; campos: string }>()
        if (!c) throw new Recusa(409, 'Este pedido já foi decidido, ou o autor enviou outro no lugar dele.')
        if (!ok && !motivo) throw new Recusa(400, 'Informe o motivo da recusa: é por ele que o autor sabe o que faltou.')
        const l = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id = ?`).bind(c.livro).first<Livro>()
        if (!l) throw new Recusa(404, 'Este livro não existe mais.')
        const pedido = JSON.parse(c.campos) as Record<string, string | number>, quais = CORRIGIVEIS.filter(k => Object.hasOwn(pedido, k))
        const novo = { ...l, ...Object.fromEntries(quais.map(k => [k, pedido[k]])) } as Livro
        // o título da obra só acompanha quando esta é a única edição dela: as outras não pediram para mudar
        const sozinha = ok && (novo.titulo !== l.titulo || novo.autores !== l.autores) && (await db.prepare('SELECT COUNT(*) AS n FROM cat_livros WHERE obra = ?').bind(l.obra).first<{ n: number }>())?.n === 1
        await db.batch([
          db.prepare('UPDATE cat_correcoes SET estado = ?, motivo = ?, decididoEm = ? WHERE id = ?').bind(ok ? 'aceita' : 'recusada', ok ? '' : motivo, agora, alvo),
          // os nomes das colunas saem da lista fixa CORRIGIVEIS, nunca do pedido
          ...(ok ? [db.prepare(`UPDATE cat_livros SET ${quais.map(k => k + ' = ?').join(', ')}, busca = ? WHERE id = ?`).bind(...quais.map(k => pedido[k]), chaveBusca(novo), c.livro)] : []),
          ...(sozinha ? [db.prepare('UPDATE cat_obras SET titulo = ?, autores = ?, chave = ? WHERE id = ?').bind(novo.titulo, novo.autores, chaveObra(novo.titulo, novo.autores), l.obra)] : []),
          anotar(db, c.livro, eu, 'moderacao', ok ? 'pedido-aceito' : 'pedido-recusado', l.estado, l.estado, ok ? '' : motivo, quais.map(k => CAMPOS[k]).join(', '), agora),
          ...avisarPessoa(db, c.dono, c.livro, ok ? 'correcao-aceita' : 'correcao-recusada', ok ? '' : motivo, agora),
        ])
      }
      else if (tipo === 'denuncia') {
        const d = await db.prepare('SELECT resenha, comentario FROM cat_denuncias WHERE id = ?').bind(alvo).first<{ resenha: string; comentario: string }>()
        // "ok" aqui é acatar a denúncia: o conteúdo inadequado sai
        if (d && ok) await db.batch(d.comentario
          ? [db.prepare('DELETE FROM cat_comentarios WHERE id = ?').bind(d.comentario), db.prepare('DELETE FROM cat_denuncias WHERE comentario = ?').bind(d.comentario)]
          : [db.prepare('DELETE FROM cat_denuncias WHERE resenha = ? OR comentario IN (SELECT id FROM cat_comentarios WHERE resenha = ?)').bind(d.resenha, d.resenha), db.prepare('DELETE FROM cat_curtidas WHERE resenha = ?').bind(d.resenha), db.prepare('DELETE FROM cat_comentarios WHERE resenha = ?').bind(d.resenha), db.prepare('DELETE FROM cat_resenhas WHERE id = ?').bind(d.resenha)])
        await db.prepare('DELETE FROM cat_denuncias WHERE id = ?').bind(alvo).run()
      } else throw new Recusa(400, 'Decisão desconhecida.')
    }
    // RF11: duas obras que eram a mesma viram uma; as edições, as notas e as resenhas passam para a que fica
    if (rota === 'unificar') {
      const de = cortar(corpo.de, 60), para = cortar(corpo.para, 60)
      const [a, b] = await Promise.all([db.prepare('SELECT obra FROM cat_livros WHERE id = ?').bind(de).first<{ obra: string }>(), db.prepare('SELECT obra FROM cat_livros WHERE id = ?').bind(para).first<{ obra: string }>()])
      if (!a || !b) throw new Recusa(404, 'Um dos livros não existe mais.')
      if (a.obra === b.obra) throw new Recusa(409, 'As duas edições já pertencem à mesma obra.')
      await db.batch([
        db.prepare('UPDATE OR IGNORE cat_notas SET obra = ? WHERE obra = ?').bind(b.obra, a.obra),
        db.prepare('DELETE FROM cat_notas WHERE obra = ?').bind(a.obra),
        db.prepare('UPDATE cat_resenhas SET obra = ? WHERE obra = ?').bind(b.obra, a.obra),
        db.prepare('UPDATE cat_estante SET obra = ? WHERE obra = ?').bind(b.obra, a.obra),
        db.prepare('UPDATE cat_livros SET obra = ? WHERE obra = ?').bind(b.obra, a.obra),
        db.prepare('DELETE FROM cat_obras WHERE id = ?').bind(a.obra),
      ])
    }
    // correção bibliográfica feita pela moderação
    if (rota === 'corrigir') {
      const alvo = cortar(corpo.id, 60)
      const l = await db.prepare(`SELECT ${COLUNAS} FROM cat_livros WHERE id = ?`).bind(alvo).first<Livro>()
      if (!l) throw new Recusa(404, 'Este livro não existe mais.')
      const novo = { ...l, titulo: cortar(corpo.titulo, 220) || l.titulo, subtitulo: cortar(corpo.subtitulo, 220), autores: cortar(corpo.autores, 300) || l.autores, editora: cortar(corpo.editora, 120), colecao: cortar(corpo.colecao, 120), genero: cortar(corpo.genero, 80), isbn: soIsbn(corpo.isbn), ano: inteiro(corpo.ano, 2100), paginas: inteiro(corpo.paginas, 9999), sinopse: texto(corpo.sinopse, 4000) }
      await db.prepare('UPDATE cat_livros SET titulo = ?, subtitulo = ?, autores = ?, editora = ?, colecao = ?, genero = ?, isbn = ?, ano = ?, paginas = ?, sinopse = ?, busca = ? WHERE id = ?')
        .bind(novo.titulo, novo.subtitulo, novo.autores, novo.editora, novo.colecao, novo.genero, novo.isbn, novo.ano, novo.paginas, novo.sinopse, chaveBusca(novo), alvo).run()
    }
    return moderacao(db)
  }

  // gamificação de leitores: pontos, conquistas de leitura, meta do ano e os dois rankings
  if (['leitor', 'meta', 'ranking-leitores', 'participar-leitores', 'sair-leitores', 'ranking-livros'].includes(rota)) return leitor(db, rota, eu, corpo)

  throw new Recusa(404, 'Pedido desconhecido.')
}

/**
 * As instruções que apagam do catálogo o que é de uma conta (na exclusão da conta): a estante, as notas, as resenhas
 * com as suas curtidas e comentários, os pedidos de autoria e a gamificação de leitura. Os livros que ela cadastrou
 * ficam no catálogo, já validados e com avaliações de outras pessoas: só deixam de apontar para a conta.
 */
export const apagarCatalogo = (db: Banco, dono: string) => [
  db.prepare('DELETE FROM cat_avisos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_correcoes WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_denuncias WHERE comentario IN (SELECT id FROM cat_comentarios WHERE dono = ? OR resenha IN (SELECT id FROM cat_resenhas WHERE dono = ?))').bind(dono, dono),
  db.prepare('DELETE FROM cat_curtidas WHERE resenha IN (SELECT id FROM cat_resenhas WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM cat_comentarios WHERE resenha IN (SELECT id FROM cat_resenhas WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM cat_denuncias WHERE resenha IN (SELECT id FROM cat_resenhas WHERE dono = ?)').bind(dono),
  db.prepare('DELETE FROM cat_resenhas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_curtidas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_comentarios WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_denuncias WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_notas WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_estante WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_favoritos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM cat_autorias WHERE dono = ?').bind(dono),
  db.prepare("DELETE FROM cat_capas WHERE livro IN (SELECT id FROM cat_livros WHERE dono = ? AND estado != 'publicado')").bind(dono),
  db.prepare("UPDATE cat_livros SET dono = '' WHERE dono = ?").bind(dono),
  db.prepare("UPDATE cat_historico SET quem = '' WHERE quem = ?").bind(dono),
  ...apagarLeitor(db, dono),
]

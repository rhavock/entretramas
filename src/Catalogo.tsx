// Catálogo literário: a biblioteca pública do Entretramas, onde se descobre, avalia e resenha livros já publicados.
// Fica separada do ambiente de escrita: manuscrito do editor não entra aqui, e só obras publicadas são cadastradas.
// A busca, os filtros e a paginação acontecem no serviço; esta tela recebe só a página pedida.
import { useEffect, useRef, useState } from 'react'
import { NomeDePessoa } from './Perfil'
import { useApp } from './store'
import RankingDoCatalogo, { MetaNaEstante } from './Leitor'
import { Esperando, Modal, avisar, confirmar } from './ui'
import { capaMiniatura } from './capa'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'
import { haQuanto } from './Comunidade'
import { CAPA_PROPRIA, useCapa } from './CapaDoCatalogo'
import { buscarAvisos } from './avisosCatalogo'

export interface FichaLivro {
  id: string; obra: string; titulo: string; subtitulo: string; autores: string; editora: string; colecao: string; isbn: string; asin: string
  sinopse: string; genero: string; idioma: string; paginas: number; ano: number; capa: string; formato: string
  independente: boolean; nacional: boolean; fonte: string; compra: string[]; estado: string; motivo: string; criadoEm: number
  /** só chega para o responsável pelo cadastro e para a moderação */
  evidencia?: string
}
/** Uma linha do histórico de validações do cadastro (RF07). */
interface Historia { acao: string; de: string; para: string; motivo: string; campos: string; em: number; porQuem: string }
/** Os estados do cadastro, como o autor os lê (RF06). */
const ESTADOS: Record<string, string> = { pendente: 'Aguardando validação', recusado: 'Recusado', corrigindo: 'Em correção', revalidar: 'Aguardando revalidação', publicado: 'Aprovado' }
const ACOES: Record<string, string> = { cadastro: 'Cadastro realizado', recusa: 'Cadastro recusado', correcao: 'Informações corrigidas', reenvio: 'Reenvio para análise', aprovacao: 'Cadastro aprovado', pedido: 'Correção pedida', 'pedido-aceito': 'Correção aplicada', 'pedido-recusado': 'Correção recusada', links: 'Links de venda atualizados' }
export interface NaBusca extends FichaLivro { media: number; quantas: number; resenhas: number; naEstante: string }
interface Externo { fonte: string; chave: string; titulo: string; subtitulo: string; autores: string; editora: string; isbn: string; idioma: string; paginas: number; ano: number; capa: string; sinopse: string; colecao: string; /** o título da obra na língua dela, quando o que se mostra é o de uma tradução */ original?: string; /** o nome de uma edição noutra língua, quando foi por ele que a busca achou a obra */ tambem?: string; /** o id da obra do catálogo, quando este achado já está lá */ jaNoCatalogo?: string }
/**
 * Tira do resultado da Open Library o que não tem nada a ver com a busca. Ela casa por campos que não vemos, e
 * devolve junto livros que não trazem nenhuma palavra do que foi pedido — procurar "cem anos de solidão" trazia
 * oito devocionais atrás dos dois livros certos.
 *
 * A regra, medida contra buscas reais antes de entrar: vale só para busca de duas palavras significativas ou
 * mais, porque com uma só a palavra pedida é toda a relevância que existe, e exigi-la jogaria fora a tradução
 * ("guerra" não casa com "war"). Fica quem traz todas as palavras no título, subtítulo ou autoria — e também
 * quem é do mesmo autor de alguém que as traz, que é o que salva as edições em outras línguas: "senhor dos
 * anéis" continua trazendo "The Lord of the Rings", de Tolkien. Se a peneira zerar a lista, ela não se aplica:
 * uma busca que só casa por outra língua é melhor respondida com os resultados de lá do que com o silêncio.
 */
const PAREM = new Set(['a', 'o', 'os', 'as', 'de', 'do', 'da', 'dos', 'das', 'e', 'em', 'um', 'uma', 'no', 'na', 'the', 'of', 'and', 'for', 'to', 'in'])
const picar = (t: string) => t.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter(Boolean)
/** As palavras que carregam o sentido da busca: sem artigos, sem preposições e sem as curtas demais para distinguir. */
const significativas = (termo: string) => picar(termo).filter(p => p.length > 2 && !PAREM.has(p))

/**
 * A Open Library casa por campos que não aparecem na tela, e devolve junto livros sem nenhuma palavra do que
 * foi pedido. Fica quem traz todas as palavras significativas no título, subtítulo ou autoria — e também quem
 * é do mesmo autor de alguém que as traz, que é o que mantém as edições em outras línguas na lista.
 *
 * De uma palavra só, a peneira não se aplica: exigir a palavra derrubava a tradução ("guerra" não casa com
 * "war") e a busca caía de dez resultados para dois.
 *
 * Se nada passa, a lista volta vazia de propósito. Antes ela voltava inteira, e era pior do que não achar
 * nada: "a tormenta das espadas" devolvia sete devocionais de um autor independente. Quem cuida desse caso
 * é a pergunta reescrita que vai junto em `openLibrary`.
 */
function semOsSemNada(termo: string, achados: Externo[]): Externo[] {
  const chaves = significativas(termo)
  if (chaves.length < 2) return achados
  const palavrasDe = (e: Externo) => new Set(picar(`${e.titulo} ${e.subtitulo} ${e.autores} ${e.original ?? ''} ${e.tambem ?? ''}`))
  const forte = (e: Externo) => { const p = palavrasDe(e); return chaves.every(c => p.has(c)) }
  // a autoria é comparada normalizada: a mesma pessoa vem escrita de jeitos diferentes em registros diferentes
  const comoAutor = (e: Externo) => e.autores.split(/\s*,\s*/).map(a => picar(a).join(' ')).filter(Boolean)
  const autores = new Set(achados.filter(forte).flatMap(comoAutor))
  return achados.filter(e => forte(e) || comoAutor(e).some(a => autores.has(a)))
}

/**
 * A Open Library é consultada pelo navegador, e não pelo serviço: de dentro da rede da Cloudflare o
 * openlibrary.org responde 521 e a busca voltava vazia. O que o serviço ainda alcança (a BrasilAPI,
 * pelo ISBN) continua vindo de lá, e as duas listas se juntam sem repetir a mesma obra.
 */
const JA_PERGUNTADO = new Map<string, Externo[]>()
async function openLibrary(termo: string, sinal: AbortSignal, aoChegar: (itens: Externo[]) => Promise<void>): Promise<void> {
  // voltar a uma busca já feita não espera de novo: a resposta fica guardada enquanto a aba estiver aberta
  const memoria = picar(termo).join(' '), pronto = JA_PERGUNTADO.get(memoria)
  if (pronto) return aoChegar(pronto)
  const so = termo.replace(/[^0-9Xx]/g, '')
  const isbn = so.length === 10 || so.length === 13 ? so : ''
  const campos = 'key,title,subtitle,author_name,publisher,first_publish_year,isbn,language,number_of_pages_median,cover_i'
    + ',editions,editions.title,editions.subtitle,editions.language,editions.isbn,editions.publisher,editions.publish_date,editions.cover_i'
  // Pedir esta mesma busca recortada em português (`&language=por`) foi medido e não muda nada: em quase toda
  // busca a lista volta idêntica, porque o que falta à Open Library é acervo brasileiro, e não ordenação.
  // Quem preenche essa falta é o Google Books, no serviço.
  const txt = (v: unknown, n: number) => (typeof v === 'string' ? v.trim().slice(0, n) : '')
  const num = (v: unknown, teto: number) => { const i = Math.floor(Number(v)); return Number.isFinite(i) && i > 0 && i <= teto ? i : 0 }
  const perguntar = async (busca: string) => {
  const url = `https://openlibrary.org/search.json?${isbn ? 'isbn=' + isbn : 'q=' + encodeURIComponent(busca)}&limit=10&fields=${campos}`
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: sinal })
  if (!r.ok) throw new Error('A Open Library não respondeu agora.')
  const j = await r.json() as { docs?: Record<string, unknown>[] }
  const achados = (j.docs ?? []).map(d => {
    // A obra vem com o título na língua dela, e a edição que casou com a busca vem ao lado, com o nome que a pessoa
    // conhece: "a fúria dos reis" devolve "A Clash of Kings". Sem olhar a edição, a peneira jogava fora justamente o
    // livro certo. A edição vale quando o nome dela traz mais palavras da busca que o da obra. Em português, ela assume
    // o lugar da obra; noutra língua, só explica por que a obra apareceu, porque quem procura "guerra" não quer
    // importar a edição italiana. No ISBN, a edição é o próprio pedido.
    const ed = (d.editions as { docs?: Record<string, unknown>[] } | undefined)?.docs?.[0]
    const quantas = (x: Record<string, unknown>) => { const p = new Set(picar(`${txt(x.title, 220)} ${txt(x.subtitle, 220)}`)); return significativas(busca).filter(c => p.has(c)).length }
    const casou = !!ed && !!txt(ed.title, 220) && (!!isbn || quantas(ed) > quantas(d))
    const linguas = casou && Array.isArray(ed.language) ? (ed.language as unknown[]) : []
    const traduzida = casou && (!!isbn || !linguas.length || linguas.includes('por'))
    const x: Record<string, unknown> = traduzida ? ed : d
    const lista = (k: string) => (Array.isArray(x[k]) ? (x[k] as unknown[]) : [])
    const autores = Array.isArray(d.author_name) ? (d.author_name as unknown[]) : []
    const todosIsbn = lista('isbn').map(x => txt(x, 20).replace(/[^0-9Xx]/g, ''))
    const ano = traduzida ? /\b(1[4-9]|20)\d\d\b/.exec(String(lista('publish_date')[0] ?? ed.publish_date ?? ''))?.[0] : d.first_publish_year
    const capa = num(x.cover_i, 99_999_999) || num(d.cover_i, 99_999_999)
    return {
      fonte: 'openlibrary', chave: 'ol:' + txt(d.key, 80), titulo: txt(x.title, 220), subtitulo: txt(x.subtitle, 220),
      autores: autores.map(a => txt(a, 80)).join(', ').slice(0, 300), editora: txt(lista('publisher')[0], 120),
      isbn: todosIsbn.find(x => x.length === 13) ?? todosIsbn[0] ?? '', idioma: txt(lista('language')[0], 8),
      paginas: num(d.number_of_pages_median, 9999), ano: num(ano, 2100),
      capa: capa ? `https://covers.openlibrary.org/b/id/${capa}-M.jpg` : '', sinopse: '', colecao: '',
      ...(!casou || picar(txt(ed.title, 220)).join() === picar(txt(d.title, 220)).join() ? {} : traduzida ? { original: txt(d.title, 220) } : { tambem: txt(ed.title, 220) }),
    }
  }).filter(e => !!e.titulo)
    return achados
  }

  // Quando a busca tem artigos ou preposições, vão duas perguntas: a frase como foi escrita e ela sem essas palavras,
  // porque a Open Library trata a frase inteira e as palavras vazias chegam a afundar o livro certo. Medido: "a tormenta
  // das espadas" devolve sete devocionais de um autor independente, e "tormenta espadas" as edições de George R. R.
  // Martin. A segunda só saía depois de a primeira voltar vazia, e eram 7 s mais 3 s; agora saem juntas, e o que chega
  // primeiro já aparece. O que vier depois entra no fim da lista, para nada mudar de lugar debaixo do dedo.
  // O ISBN é pedido exato: ali não há ruído a tirar, e a peneira de palavras não faria sentido.
  const enxuto = isbn ? '' : significativas(termo).join(' ')
  const juntos: Externo[] = []
  const voltas = await Promise.allSettled([termo, ...(enxuto && enxuto !== memoria ? [enxuto] : [])].map(async p => {
    const achados = await perguntar(p)
    const novos = (isbn ? achados : semOsSemNada(termo, achados)).filter(e => !juntos.some(x => x.chave === e.chave))
    if (!novos.length) return
    juntos.push(...novos)
    await aoChegar([...juntos])
  }))
  const falhas = voltas.filter(v => v.status === 'rejected')
  if (!falhas.length) JA_PERGUNTADO.set(memoria, juntos)
  else if (!juntos.length) throw falhas[0].reason
}

/** O nome da coleção sem o número do volume: é por ele que os livros de uma mesma série se reconhecem. */
const semVolume = (t: string) => t.replace(/[,;:]?\s*(#|n[.ºo°]?|bks?\.?|vols?\.?|volumes?|books?|livros?|tomos?|partes?|parts?)?\s*\d+([.,]\d+)?\.?\s*$/i, '').replace(/[\s,;:.–—-]+$/, '').trim()

/**
 * A coleção de uma obra da Open Library. Nem a busca nem a obra trazem a série: quem a guarda é cada edição.
 * Então, na hora de importar, o navegador olha as edições e fica com a série da edição do mesmo ISBN; sem ela,
 * com a mais repetida entre as edições no mesmo idioma — uma saga tem um nome em cada língua, e vale o nosso —
 * e, em último caso, com a mais repetida de todas. Sempre sem o número do volume.
 */
async function colecaoDaOl(chave: string, isbn: string, idioma: string): Promise<string> {
  try {
    const r = await fetch(`https://openlibrary.org${chave.slice(3)}/editions.json?limit=50`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return ''
    const entradas = ((await r.json()) as { entries?: Record<string, unknown>[] }).entries ?? []
    const serieDe = (e: Record<string, unknown>) => semVolume(typeof (e.series as unknown[] | undefined)?.[0] === 'string' ? String((e.series as string[])[0]) : '').slice(0, 120)
    const codigos = (e: Record<string, unknown>, k: string) => (Array.isArray(e[k]) ? (e[k] as unknown[]) : []).map(x => String(x).replace(/[^0-9Xx]/g, '').toUpperCase())
    const naLingua = (e: Record<string, unknown>) => (Array.isArray(e.languages) ? (e.languages as { key?: string }[]) : []).some(l => String(l?.key ?? '').endsWith('/' + idioma))
    const minha = isbn ? entradas.find(e => [...codigos(e, 'isbn_13'), ...codigos(e, 'isbn_10')].includes(isbn.toUpperCase())) : undefined
    if (minha && serieDe(minha)) return serieDe(minha)
    const maisVista = (lista: Record<string, unknown>[]) => {
      const quantas = new Map<string, number>()
      for (const e of lista) { const t = serieDe(e); if (t) quantas.set(t, (quantas.get(t) ?? 0) + 1) }
      return [...quantas].sort((a, b) => b[1] - a[1])[0]?.[0] ?? ''
    }
    return (idioma ? maisVista(entradas.filter(naLingua)) : '') || maisVista(entradas)
  } catch { return '' }
}

/** A sinopse da obra, pedida só na hora de importar — também pelo navegador, pelo mesmo motivo. */
async function sinopseDaOl(chave: string): Promise<string> {
  try {
    const r = await fetch(`https://openlibrary.org${chave.slice(3)}.json`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    if (!r.ok) return ''
    const d = (await r.json() as { description?: unknown }).description
    const t = typeof d === 'string' ? d : (d as { value?: string } | undefined)?.value
    return typeof t === 'string' ? t.trim().slice(0, 4000) : ''
  } catch { return '' }
}

interface PeloSentido { livro: FichaLivro; perto: number; porque: 'ficha' | 'enredo' }
export interface Resultado { total: number; pagina: number; paginas: number; porPagina: number; ordem: string; livros: NaBusca[]; sugestoes: FichaLivro[] }
interface Comentario { id: string; autor: string; pid?: string; meu: boolean; texto: string; criadoEm: number }
interface Resenha { id: string; autor: string; pid?: string; meu: boolean; texto: string; spoiler: boolean; nota: number; criadoEm: number; editadoEm: number; curtidas: number; curti: boolean; comentarios: Comentario[] }
interface Edicao { id: string; titulo: string; editora: string; isbn: string; ano: number; paginas: number; idioma: string; capa: string; formato: string; atual: boolean }
interface Parecida extends FichaLivro { media: number; quantas: number; naEstante: string }
interface Grupo { motivo: string; termo: string; livros: Parecida[] }
interface Obra { livro: FichaLivro; media: number; quantas: number; dist: number[]; minhaNota: number; naEstante: string; favorito: boolean; lidoEm: number; souAutor: boolean; souDono: boolean; pedidoAutoria: string; edicoes: Edicao[]; resenhas: Resenha[]; parecidas: Grupo[]; historico: Historia[]; reenvios: number; podeEditar: boolean; /** publicada: dá para pedir correção à moderação */ podePedir?: boolean; /** autoria confirmada: os links de venda são da pessoa */ podeLinks?: boolean; correcao?: PedidoCorrecao | null }
/** O último pedido de correção da pessoa para esta edição, com o que ela propôs e o que a moderação respondeu. */
interface PedidoCorrecao { campos: Record<string, string | number>; nota: string; estado: 'pendente' | 'aceita' | 'recusada'; motivo: string; criadoEm: number }
const ORDENS_RESENHA = [{ id: 'relevancia', nome: 'relevância' }, { id: 'popularidade', nome: 'mais curtidas' }, { id: 'data', nome: 'mais recentes' }]
interface NaEstante extends FichaLivro { prateleira: string; em: number; lidoEm: number; media: number; quantas: number; dist: number[]; minhaNota: number; favorito: boolean }

/** O ano de uma leitura guardada, e vazio quando a pessoa não disse quando foi. */
const emAno = (t: number) => (t ? String(new Date(t).getFullYear()) : '')
/** Os anos oferecidos no campo: deste para trás, que é o quanto uma estante costuma alcançar. */
const ANOS = Array.from({ length: 80 }, (_, i) => new Date().getFullYear() - i)
const porExtenso = (t: number) => (t ? new Date(t - 3 * 3_600_000).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', timeZone: 'UTC' }) : '')
/** O instante de um registro do histórico: o dia e a hora, que é o que a US pede ver (RF07). */
const dataHora = (t: number) => (t ? new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '')

export const PRATELEIRAS = [
  { id: 'quero', nome: 'Quero ler', dica: 'Lista de interesse' },
  { id: 'lendo', nome: 'Estou lendo', dica: 'Leitura em andamento' },
  { id: 'li', nome: 'Já li', dica: 'Leitura concluída' },
  { id: 'relendo', nome: 'Relendo', dica: 'Leitura repetida' },
  { id: 'abandonei', nome: 'Abandonei', dica: 'Leitura interrompida' },
  { id: 'pausado', nome: 'Pausados', dica: 'Retomar depois' },
] as const

const ORDENS: { id: string; nome: string }[] = [
  { id: 'relevancia', nome: 'relevância' }, { id: 'avaliados', nome: 'mais avaliados' }, { id: 'melhores', nome: 'melhores avaliados' },
  { id: 'populares', nome: 'mais populares' }, { id: 'lancamentos', nome: 'lançamentos recentes' }, { id: 'alfabetica', nome: 'ordem alfabética' },
]
const IDIOMAS: { id: string; nome: string }[] = [{ id: 'pt', nome: 'português' }, { id: 'por', nome: 'português (fonte externa)' }, { id: 'eng', nome: 'inglês' }, { id: 'spa', nome: 'espanhol' }, { id: 'fre', nome: 'francês' }]

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/catalogo/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o catálogo. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O catálogo não respondeu agora. Tente de novo em instantes.')
  return j as T
}

const nota1 = (n: number) => n.toFixed(1).replace('.', ',')
const numero = (n: number) => n.toLocaleString('pt-BR')

/** Estrelas de uma obra: só para ver, ou para dar a nota, quando `avaliar` vem junto. */
function Estrelas({ nota, avaliar, tam = 'normal' }: { nota: number; avaliar?(n: number): void; tam?: 'normal' | 'grande' }) {
  const [sobre, setSobre] = useState(0)
  const mostrar = sobre || nota
  if (!avaliar) return (
    <span className={'cat-estrelas ' + tam} aria-label={nota ? `${nota1(nota)} de 5` : 'sem avaliações'}>
      {[1, 2, 3, 4, 5].map(i => <i key={i} className={nota >= i ? 'cheia' : nota >= i - 0.5 ? 'meia' : ''}>★</i>)}
    </span>
  )
  return (
    <span className={'cat-estrelas interativa ' + tam} onMouseLeave={() => setSobre(0)} role="radiogroup" aria-label="Sua nota para este livro">
      {[1, 2, 3, 4, 5].map(i => (
        <button key={i} role="radio" aria-checked={nota === i} aria-label={`${i} ${i === 1 ? 'estrela' : 'estrelas'}`} className={mostrar >= i ? 'cheia' : ''}
          onMouseEnter={() => setSobre(i)} onClick={() => avaliar(nota === i ? 0 : i)}>★</button>
      ))}
    </span>
  )
}

/**
 * A capa do catálogo: a arte original, quando a fonte permite, a imagem que o autor enviou (buscada sob demanda,
 * para a lista não carregar dezenas delas) ou uma capa lisa com título e autor.
 */
function Capa({ livro, altura = 190, versao = 0 }: { livro: { id?: string; capa: string; titulo: string; autores: string }; altura?: number; versao?: number }) {
  const { src, falhou, aoFalhar } = useCapa(livro.capa, livro.id, versao)
  const estilo = { height: altura, width: Math.round(altura * 0.66) }
  if (falhou) return <span className="cat-capa lisa" style={estilo}><strong>{livro.titulo}</strong><em>{livro.autores}</em></span>
  if (!src) return <span className="cat-capa lisa carregando" style={estilo} aria-label={`Carregando a capa de ${livro.titulo}`} />
  return <img className="cat-capa" style={estilo} src={src} alt={`Capa de ${livro.titulo}`} loading="lazy" onError={aoFalhar} />
}

/** Um livro no resultado da busca. */
export function CardLivro({ livro, abrir, semColecao }: { livro: NaBusca; abrir(): void; /** no grupo da própria coleção, repeti-la em cada card seria eco */ semColecao?: boolean }) {
  const prateleira = PRATELEIRAS.find(p => p.id === livro.naEstante)
  return (
    <button className="cat-card" onClick={abrir} title={`${livro.titulo}${livro.autores ? ', de ' + livro.autores : ''}${livro.colecao ? ' · ' + livro.colecao : ''}`}>
      <Capa livro={livro} />
      <strong>{livro.titulo}</strong>
      <em>{livro.autores || 'autoria não informada'}</em>
      {livro.colecao && !semColecao && <small className="cat-card-colecao">{livro.colecao}</small>}
      <span className="cat-card-nota">
        {livro.quantas ? <><Estrelas nota={livro.media} /> <small>{nota1(livro.media)} · {numero(livro.quantas)}</small></> : <small className="dica">ainda sem avaliações</small>}
      </span>
      {prateleira && <span className="etiqueta">{prateleira.nome}</span>}
    </button>
  )
}

/** Como se apresenta cada parentesco entre as obras sugeridas ao pé da página. */
const MOTIVOS: Record<string, string> = { colecao: 'Na mesma coleção', autor: 'Do mesmo autor', editora: 'Da mesma editora', genero: 'Do mesmo gênero' }

/** Os campos que a moderação pode corrigir, como texto, do jeito que o formulário os guarda. */
const aCorrigir = (l: FichaLivro) => ({
  id: l.id, titulo: l.titulo, subtitulo: l.subtitulo, autores: l.autores, editora: l.editora, colecao: l.colecao,
  genero: l.genero, isbn: l.isbn, ano: l.ano ? String(l.ano) : '', paginas: l.paginas ? String(l.paginas) : '', sinopse: l.sinopse,
})
const CAMPOS_CORRECAO = [['titulo', 'Título', 220], ['subtitulo', 'Subtítulo', 220], ['autores', 'Autor(es)', 300], ['editora', 'Editora', 120],
  ['colecao', 'Coleção', 120], ['genero', 'Gênero', 80], ['isbn', 'ISBN', 20], ['ano', 'Ano de publicação', 4], ['paginas', 'Páginas', 4]] as const

/** O quadro de correção bibliográfica: o mesmo na fila da moderação e na página de uma obra já publicada. */
function QuadroCorrecao({ livro, ocupado, fechar, guardar }: { livro: FichaLivro; ocupado: boolean; fechar(): void; guardar(c: Record<string, unknown>): void }) {
  const [c, setC] = useState(aCorrigir(livro))
  return (
    <Modal titulo="Corrigir dados bibliográficos" onClose={fechar}>
      <p className="dica">O que a fonte trouxe errado se conserta aqui — a coleção de uma saga, uma editora trocada, o ano. Título e autoria em branco ficam como estão; os demais campos valem como estiverem escritos, inclusive vazios. A correção é desta edição, e a obra continua a mesma.</p>
      <div className="cat-grade-filtros">
        {CAMPOS_CORRECAO.map(([k, rotulo, tam]) => (
          <label key={k}>{rotulo}<input value={c[k]} maxLength={tam} onChange={e => setC({ ...c, [k]: e.target.value })} /></label>
        ))}
      </div>
      <label>Sinopse<textarea rows={5} maxLength={4000} value={c.sinopse} onChange={e => setC({ ...c, sinopse: e.target.value })} /></label>
      <div className="rodape">
        <button onClick={fechar}>Cancelar</button>
        <button className="primario" disabled={ocupado || !c.titulo.trim()} onClick={() => guardar({ ...c, ano: Number(c.ano) || 0, paginas: Number(c.paginas) || 0 })}>Guardar a correção</button>
      </div>
    </Modal>
  )
}

/** O pedido de correção de uma obra publicada: a ficha de hoje, que a pessoa conserta, e um recado para quem confere. */
function PedirCorrecao({ livro, pedido, comLinks, ocupado, erro, fechar, enviar }: { livro: FichaLivro; pedido: PedidoCorrecao | null; /** quem ainda não teve a autoria confirmada pede também a troca dos links */ comLinks: boolean; ocupado: boolean; erro: string; fechar(): void; enviar(campos: Record<string, string>, nota: string): void }) {
  const [f, setF] = useState<Record<string, string>>(() => ({
    ...aCorrigir(livro), asin: livro.asin, idioma: livro.idioma, formato: livro.formato === 'digital' ? 'digital' : 'fisico', ...(comLinks ? { compra: livro.compra.join('\n') } : {}),
    ...Object.fromEntries(Object.entries(pedido?.campos ?? {}).map(([k, v]) => [k, String(v || '')])),
  }))
  const [nota, setNota] = useState(pedido?.nota ?? '')
  const campo = (k: string, rotulo: string, tam: number) => <label key={k}>{rotulo}<input value={f[k]} maxLength={tam} onChange={e => setF({ ...f, [k]: e.target.value })} /></label>
  const { id: _id, ...campos } = f
  return (
    <Modal titulo="Pedir correção" onClose={fechar}>
      <p className="dica">Conserte o que está errado e envie. A moderação compara com a ficha atual antes de publicar; avaliações e resenhas não mudam.{pedido ? ' Você já tem um pedido em análise: este entra no lugar dele.' : ''}</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <div className="cat-grade-filtros">
        {CAMPOS_CORRECAO.map(([k, rotulo, tam]) => campo(k, rotulo, tam))}
        {campo('asin', 'ASIN', 20)}
        <label>Idioma<select value={f.idioma} onChange={e => setF({ ...f, idioma: e.target.value })}>
          {!IDIOMAS.some(i => i.id === f.idioma) && <option value={f.idioma}>{f.idioma || 'não informado'}</option>}
          {IDIOMAS.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
        <label>Formato<select value={f.formato} onChange={e => setF({ ...f, formato: e.target.value })}><option value="fisico">físico</option><option value="digital">digital</option></select></label>
      </div>
      <label>Sinopse<textarea rows={4} maxLength={4000} value={f.sinopse} onChange={e => setF({ ...f, sinopse: e.target.value })} /></label>
      {comLinks && <label>Links de compra (um por linha)<textarea rows={2} value={f.compra} placeholder="https://" onChange={e => setF({ ...f, compra: e.target.value })} /></label>}
      <label>Recado para a moderação (opcional)<textarea rows={2} maxLength={400} value={nota} placeholder="onde conferir: o site da editora, a ficha catalográfica…" onChange={e => setNota(e.target.value)} /></label>
      <div className="rodape">
        <button onClick={fechar}>Cancelar</button>
        <button className="primario" disabled={ocupado || !f.titulo.trim() || !f.autores.trim()} onClick={() => enviar(campos, nota.trim())}>Enviar à moderação</button>
      </div>
    </Modal>
  )
}

/** A página individual da obra: dados bibliográficos, edições, avaliação, resenhas e onde comprar. */
function PaginaObra({ id, voltar, abrir, aoMudar }: { id: string; voltar(): void; abrir(id: string): void; aoMudar?(): void }) {
  const [o, setO] = useState<Obra | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [resenha, setResenha] = useState<{ texto: string; spoiler: boolean } | null>(null)
  const [abertas, setAbertas] = useState<string[]>([])
  const [comentando, setComentando] = useState<Record<string, string>>({})
  const [vincular, setVincular] = useState(false)
  const [evidencia, setEvidencia] = useState('')
  /** a capa que o autor está trocando: o arquivo novo e o link, enquanto o quadro está aberto */
  const [trocando, setTrocando] = useState<{ propria: string; link: string } | null>(null)
  /** sobe de um a cada troca de capa, para a imagem na tela ser buscada de novo em vez de ficar a antiga */
  const [versaoCapa, setVersaoCapa] = useState(0)
  /** a resenha ou o comentário que está sendo denunciado e o motivo que a pessoa escreve */
  const [denuncia, setDenuncia] = useState<{ id: string; de: 'resenha' | 'comentario'; motivo: string } | null>(null)
  const [ordem, setOrdem] = useState('relevancia')
  /** o pedido de correção e os links de venda da obra já publicada (RF06) */
  const [pedindo, setPedindo] = useState(false)
  const [links, setLinks] = useState<string | null>(null)
  /** o formulário de correção do cadastro recusado está aberto (RF01) */
  const [corrigindo, setCorrigindo] = useState(false)
  const [historico, setHistorico] = useState(false)
  /** a correção bibliográfica da moderação, outra coisa: alcança também as obras já publicadas */
  const [ficha, setFicha] = useState(false)
  const souAdm = useApp(s => s.sub.conta?.admin)

  // quase todo pedido devolve a obra inteira e a tela se redesenha com ela; os que não devolvem (guardar na estante,
  // denunciar) não mexem no que está na tela, e quem chamou pede a obra de novo se precisar
  const agir = async (rota: string, corpo: Record<string, unknown> = {}) => {
    setOcupado(true); setErro('')
    try { const v = await pedir<Obra>(rota, { livro: id, ordem, ...corpo }); if (v?.livro) { setO(v); aoMudar?.() } return true } catch (e) { setErro((e as Error).message); return false } finally { setOcupado(false) }
  }
  useEffect(() => { void agir('obra', { id }) }, [id]) // eslint-disable-line react-hooks/exhaustive-deps

  if (erro && !o) return <div className="bloco"><div className="aviso erro" role="alert">{erro}</div><div className="rodape"><button onClick={voltar}>Voltar ao catálogo</button></div></div>
  if (!o) return <div className="bloco"><p className="dica">Abrindo a obra…</p></div>
  const l = o.livro
  const minha = o.resenhas.find(r => r.meu)
  const maior = Math.max(1, ...o.dist)

  return (
    <div className="cat-obra">
      <button className="link voltar" onClick={voltar}>← Voltar ao catálogo</button>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {l.estado === 'pendente' && <div className="aviso">Esta obra está aguardando a validação da moderação. Enquanto isso, ela aparece só para você.</div>}
      {l.estado === 'revalidar' && <div className="aviso">As suas correções foram encaminhadas: o cadastro voltou para a fila da moderação e aguarda uma nova análise.{o.reenvios > 1 ? ` Este é o ${o.reenvios}º reenvio.` : ''}</div>}
      {l.estado === 'recusado' && (
        <div className="aviso erro cat-recusa">
          <strong>Motivo da recusa</strong>
          <p>{l.motivo || 'A moderação não registrou o motivo deste cadastro.'}</p>
          {o.podeEditar && <p className="dica">A recusa não é ponto final: corrija o que falta e reenvie a obra para validação quantas vezes precisar.</p>}
        </div>
      )}
      {l.estado === 'corrigindo' && (
        <div className="aviso cat-recusa">
          <strong>Cadastro em correção</strong>
          <p>As alterações estão guardadas, mas a obra ainda não voltou para a fila. Reenvie para validação quando terminar.</p>
          {!!l.motivo && <p className="dica">Motivo da última recusa: {l.motivo}</p>}
        </div>
      )}

      {o.correcao?.estado === 'pendente' && <div className="aviso">O seu pedido de correção está com a moderação. Enquanto ela confere, a página continua como está.</div>}
      {o.correcao?.estado === 'recusada' && (
        <div className="aviso erro cat-recusa"><strong>O seu último pedido de correção não foi aceito</strong><p>{o.correcao.motivo}</p>
          <p className="dica">Você pode ajustar e pedir de novo quando quiser.</p></div>
      )}

      <div className="cat-cabecalho">
        <Capa livro={l} altura={300} versao={versaoCapa} />
        <div className="cat-dados">
          <h2>{l.titulo}</h2>
          {l.subtitulo && <p className="cat-sub">{l.subtitulo}</p>}
          <p className="autoria">{l.autores || <em>autoria não informada</em>}{l.genero ? ` · ${l.genero}` : ''}</p>
          <div className="cat-media">
            <strong>{o.quantas ? nota1(o.media) : '—'}</strong><span>/ 5</span>
            <Estrelas nota={o.media} tam="grande" />
            <small>{o.quantas ? `${numero(o.quantas)} ${o.quantas === 1 ? 'avaliação' : 'avaliações'}` : 'ainda sem avaliações'} · {numero(o.resenhas.length)} {o.resenhas.length === 1 ? 'resenha' : 'resenhas'}</small>
          </div>
          <dl className="cat-ficha">
            {l.editora && <><dt>Editora</dt><dd>{l.editora}</dd></>}
            {l.colecao && <><dt>Coleção</dt><dd>{l.colecao}</dd></>}
            {l.independente && <><dt>Publicação</dt><dd>independente</dd></>}
            {l.isbn && <><dt>ISBN</dt><dd>{l.isbn}</dd></>}
            {l.asin && <><dt>ASIN</dt><dd>{l.asin}</dd></>}
            {!!l.ano && <><dt>Publicado em</dt><dd>{l.ano}</dd></>}
            {!!l.paginas && <><dt>Páginas</dt><dd>{numero(l.paginas)}</dd></>}
            {l.idioma && <><dt>Idioma</dt><dd>{IDIOMAS.find(i => i.id === l.idioma)?.nome ?? l.idioma}</dd></>}
            <dt>Formato</dt><dd>{l.formato === 'digital' ? 'digital' : 'físico'}</dd>
            {l.fonte !== 'manual' && <><dt>Origem dos dados</dt><dd>{l.fonte === 'autor' ? 'cadastrada pelo autor(a)' : l.fonte === 'openlibrary' ? 'Open Library' : l.fonte === 'brasilapi' ? 'BrasilAPI' : l.fonte === 'google' ? 'Google Books' : l.fonte}</dd></>}
          </dl>
          <div className="cat-acoes">
            <label>Minha estante
              <select value={o.naEstante} disabled={ocupado || l.estado !== 'publicado'} onChange={e => void agir('guardar', { estado: e.target.value, lidoEm: e.target.value === 'li' ? emAno(o.lidoEm || Date.now()) : '' }).then(() => agir('obra', { id }))}>
                <option value="">não está na estante</option>
                {PRATELEIRAS.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}
              </select>
            </label>
            <button className={'cat-favorito' + (o.favorito ? ' marcado' : '')} disabled={ocupado || l.estado !== 'publicado'} aria-pressed={o.favorito}
              title={o.favorito ? 'Tirar dos meus favoritos' : 'Marcar como favorito — vale junto com a prateleira, não no lugar dela'}
              onClick={() => void agir('favoritar', { marcar: !o.favorito }).then(() => agir('obra', { id }))}>
              <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true"><path d="M10 15.6l-4.6 2.6 1-5.2L2.6 9.2l5.3-.7L10 3.6l2.1 4.9 5.3.7-3.8 3.8 1 5.2z" fill={o.favorito ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
              {o.favorito ? 'Favorito' : 'Favoritar'}
            </button>
            {o.naEstante === 'li' && (
              <label className="cat-quando-li">Terminei de ler em
                <select value={emAno(o.lidoEm)} disabled={ocupado}
                  onChange={e => void agir('quando-li', { lidoEm: e.target.value }).then(() => agir('obra', { id }))}>
                  <option value="">não informado</option>
                  {ANOS.map(a => <option key={a} value={a}>{a}</option>)}
                </select>
                <small className="dica">É por este ano que a meta conta o livro. Em branco, vale o ano em que você o marcou como lido.</small>
              </label>
            )}
            {!!l.compra.length && <details className="cat-comprar"><summary>Onde comprar</summary><ul>{l.compra.map((u, i) => <li key={i}><a href={u} target="_blank" rel="noreferrer noopener">{u.replace(/^https?:\/\//, '').slice(0, 60)}</a></li>)}</ul></details>}
            {!o.souAutor && l.estado === 'publicado' && (o.pedidoAutoria === 'pendente'
              ? <span className="etiqueta">Vinculação de autoria em análise</span>
              : <button onClick={() => setVincular(true)} title={o.pedidoAutoria === 'recusada' ? 'O pedido anterior não foi aceito; envie uma prova de autoria mais clara' : 'Pedir a validação da autoria desta obra'}>{o.pedidoAutoria === 'recusada' ? 'Pedir a validação de novo' : 'Esta obra é minha'}</button>)}
            {o.souAutor && <span className="etiqueta">Autoria confirmada</span>}
            {o.podeEditar && <button className="primario" onClick={() => setCorrigindo(true)}>Corrigir cadastro</button>}
            {o.podePedir && <button onClick={() => setPedindo(true)} title="Propor um conserto nos dados desta obra; a moderação confere antes de publicar">{o.correcao?.estado === 'pendente' ? 'Rever o pedido de correção' : 'Pedir correção'}</button>}
            {o.podeLinks && <button onClick={() => setLinks(l.compra.join('\n'))} title="Os endereços oficiais em que a obra está à venda">Links de venda</button>}
            {!!o.historico.length && <button onClick={() => setHistorico(true)}>Histórico do cadastro</button>}
            {(o.souDono || souAdm) && !o.podeEditar && <button onClick={() => setTrocando({ propria: '', link: l.capa === CAPA_PROPRIA ? '' : l.capa })} title="A capa que aparece no catálogo">Trocar a capa</button>}
            {souAdm && <button onClick={() => setFicha(true)} title="Correção bibliográfica da moderação">Corrigir dados</button>}
          </div>
        </div>
      </div>

      {l.sinopse && <div className="bloco"><h3>Sinopse</h3><p className="cat-sinopse">{l.sinopse}</p></div>}

      {o.edicoes.length > 1 && (
        <div className="bloco">
          <h3>Edições ({o.edicoes.length})</h3>
          <p className="dica">As edições da mesma obra compartilham a avaliação geral; cada uma guarda a própria capa, o ISBN e as demais características.</p>
          <ul className="cat-edicoes">{o.edicoes.map(e => (
            <li key={e.id} className={e.atual ? 'atual' : ''}>
              <Capa livro={{ id: e.id, capa: e.capa, titulo: e.titulo, autores: '' }} altura={84} />
              <div><strong>{e.editora || 'editora não informada'}</strong><small>{[e.ano || null, e.isbn ? 'ISBN ' + e.isbn : null, e.paginas ? e.paginas + ' p.' : null, e.formato === 'digital' ? 'digital' : null].filter(Boolean).join(' · ')}</small></div>
              {e.atual ? <span className="etiqueta">edição aberta</span> : <button className="link" onClick={() => { location.hash = `#/catalogo/obra/${encodeURIComponent(e.id)}` }}>Abrir</button>}
            </li>))}</ul>
        </div>
      )}

      <div className="bloco cat-avaliar">
        <h3>Como você avalia este livro?</h3>
        {o.souAutor ? <p className="dica">As estrelas são dos leitores: quem assina a obra não avalia o próprio livro.</p> : (
          <>
            <Estrelas nota={o.minhaNota} tam="grande" avaliar={n => agir('avaliar', { nota: n })} />
            <p className="dica">{o.minhaNota ? `Sua nota: ${o.minhaNota} de 5. Clique na mesma estrela para retirá-la.` : 'Escolha de 1 a 5 estrelas. Você pode mudar ou retirar a nota depois.'}</p>
          </>
        )}
        <div className="cat-dist">
          {[5, 4, 3, 2, 1].map(n => { const q = o.dist[n - 1] ?? 0; return (
            <div key={n}><span>{n}</span><div className="progresso"><i style={{ width: (q / maior) * 100 + '%' }} /></div><small>{o.quantas ? Math.round((q / o.quantas) * 100) + '%' : '0%'}</small></div>
          ) })}
        </div>
      </div>

      <div className="bloco">
        <div className="secao-topo">
          <h3>Resenhas ({o.resenhas.length})</h3>
          {o.resenhas.length > 1 && <label className="cat-ordem">Ordenar por
            <select value={ordem} disabled={ocupado} onChange={e => { setOrdem(e.target.value); void agir('obra', { id, ordem: e.target.value }) }}>{ORDENS_RESENHA.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select>
          </label>}
          {l.estado === 'publicado' && <button className="primario" onClick={() => setResenha({ texto: minha?.texto ?? '', spoiler: minha?.spoiler ?? false })}>{minha ? 'Editar minha resenha' : 'Escrever resenha'}</button>}
        </div>
        {!o.resenhas.length && <p className="dica">Nenhuma resenha ainda. A primeira pode ser a sua.</p>}
        <ul className="cat-resenhas">{o.resenhas.map(r => {
          const aberta = abertas.includes(r.id) || r.meu
          return (
            <li key={r.id}>
              <div className="cat-quem">
                <NomeDePessoa nome={r.autor + (r.meu ? ' (você)' : '')} pid={r.pid} />
                {!!r.nota && <Estrelas nota={r.nota} />}
                <span className="dica">{haQuanto(r.criadoEm)}{r.editadoEm ? ' · editada' : ''}</span>
              </div>
              {r.spoiler && !aberta
                ? <p className="cat-spoiler">Esta resenha contém spoilers. <button className="link" onClick={() => setAbertas([...abertas, r.id])}>Mostrar mesmo assim</button></p>
                : <p className="cat-texto">{r.spoiler && <span className="etiqueta">spoiler</span>}{r.texto}</p>}
              <div className="acoes">
                <button className={r.curti ? 'ativo' : ''} disabled={ocupado} onClick={() => agir('curtir-resenha', { id: r.id })}>♥ {r.curtidas || ''} Curtir</button>
                <button onClick={() => setComentando({ ...comentando, [r.id]: comentando[r.id] ?? '' })}>Comentar{r.comentarios.length ? ` (${r.comentarios.length})` : ''}</button>
                {r.meu
                  ? <button className="link perigo" onClick={async () => { if (await confirmar('Excluir a sua resenha? Os comentários e as curtidas dela saem junto.', 'Excluir')) void agir('apagar-resenha', { id: r.id }) }}>Excluir</button>
                  : <button className="link" onClick={() => setDenuncia({ id: r.id, de: 'resenha', motivo: '' })}>Denunciar</button>}
              </div>
              {!!r.comentarios.length && <ul className="cat-comentarios">{r.comentarios.map(c => (
                <li key={c.id}><NomeDePessoa nome={c.autor} pid={c.pid} /> <span className="dica">{haQuanto(c.criadoEm)}</span><p>{c.texto}</p>
                  {c.meu
                    ? <button className="link perigo" onClick={() => agir('apagar-comentario', { id: c.id })}>Excluir</button>
                    : <button className="link" onClick={() => setDenuncia({ id: c.id, de: 'comentario', motivo: '' })}>Denunciar</button>}
                </li>))}</ul>}
              {comentando[r.id] !== undefined && (
                <form className="comentar" onSubmit={e => { e.preventDefault(); const t = comentando[r.id].trim(); if (!t) return; void agir('comentar-resenha', { id: r.id, texto: t }).then(() => setComentando({ ...comentando, [r.id]: '' })) }}>
                  <input value={comentando[r.id]} maxLength={1000} placeholder="Comentar a resenha" aria-label="Comentário" onChange={e => setComentando({ ...comentando, [r.id]: e.target.value })} />
                  <button disabled={ocupado || !comentando[r.id].trim()}>Enviar</button>
                </form>
              )}
            </li>
          )
        })}</ul>
      </div>

      {!!o.parecidas.length && (
        <div className="bloco cat-parecidas">
          <h3>Quem leu este, leu também</h3>
          {o.parecidas.map(g => (
            <div key={g.motivo}>
              <h4>{MOTIVOS[g.motivo] ?? 'Parecidos'} <span className="dica">{g.termo}</span></h4>
              <div className="cat-grade">{g.livros.map(p => <CardLivro key={p.id} livro={{ ...p, resenhas: 0 }} semColecao={g.motivo === 'colecao'} abrir={() => { abrir(p.id); scrollTo({ top: 0 }) }} />)}</div>
            </div>
          ))}
        </div>
      )}

      {resenha && (
        <Modal titulo={minha ? 'Editar resenha' : 'Escrever resenha'} onClose={() => setResenha(null)}>
          <form onSubmit={e => { e.preventDefault(); void agir('resenhar', { texto: resenha.texto, spoiler: resenha.spoiler }).then(() => setResenha(null)) }}>
            <label>Sua resenha de <strong>{l.titulo}</strong>
              <textarea autoFocus rows={10} maxLength={6000} value={resenha.texto} onChange={e => setResenha({ ...resenha, texto: e.target.value })} placeholder="O que você achou da leitura?" />
            </label>
            <label className="caixa"><input type="checkbox" checked={resenha.spoiler} onChange={e => setResenha({ ...resenha, spoiler: e.target.checked })} /> Contém spoilers (o texto fica escondido até o leitor escolher ver)</label>
            <p className="dica">{resenha.texto.length} de 6000 caracteres. Você pode editar ou excluir a sua resenha quando quiser.</p>
            <div className="rodape"><button type="button" onClick={() => setResenha(null)}>Cancelar</button><button className="primario" disabled={ocupado || resenha.texto.trim().length < 10}>{minha ? 'Salvar' : 'Publicar resenha'}</button></div>
          </form>
        </Modal>
      )}

      {denuncia && (
        <Modal titulo={denuncia.de === 'resenha' ? 'Denunciar resenha' : 'Denunciar comentário'} onClose={() => setDenuncia(null)}>
          <p>A moderação do catálogo analisa o conteúdo denunciado e remove o que for inadequado. Crítica negativa, por si só, não é motivo de remoção.</p>
          <label>O que há de errado {denuncia.de === 'resenha' ? 'nesta resenha' : 'neste comentário'}?<textarea autoFocus rows={3} maxLength={300} value={denuncia.motivo} onChange={e => setDenuncia({ ...denuncia, motivo: e.target.value })} /></label>
          <div className="rodape">
            <button onClick={() => setDenuncia(null)}>Cancelar</button>
            <button className="perigo" disabled={ocupado} onClick={async () => {
              setOcupado(true)
              try { await pedir('denunciar', { [denuncia.de]: denuncia.id, motivo: denuncia.motivo.trim() }); setDenuncia(null); void buscarAvisos(); await avisar('Denúncia enviada à moderação. Obrigado por avisar.') }
              catch (e) { setDenuncia(null); setErro((e as Error).message) } finally { setOcupado(false) }
            }}>Enviar denúncia</button>
          </div>
        </Modal>
      )}

      {pedindo && <PedirCorrecao livro={l} pedido={o.correcao?.estado === 'pendente' ? o.correcao : null} comLinks={!o.podeLinks} ocupado={ocupado} erro={erro} fechar={() => setPedindo(false)} enviar={async (campos, nota) => {
        if (!(await agir('pedir-correcao', { campos, nota }))) return
        setPedindo(false); void buscarAvisos()
        await avisar('Pedido enviado à moderação. Quando ela decidir, o aviso chega no sino, no alto da página.')
      }} />}
      {links !== null && (
        <Modal titulo="Links de venda" onClose={() => setLinks(null)}>
          <p className="dica">Os endereços oficiais em que a sua obra está à venda. Valem assim que você guardar e aparecem em “Onde comprar”, para esta edição.</p>
          {erro && <div className="aviso erro" role="alert">{erro}</div>}
          <label>Um link por linha, até dez<textarea autoFocus rows={5} value={links} placeholder="https://" onChange={e => setLinks(e.target.value)} /></label>
          <div className="rodape">
            <button onClick={() => setLinks(null)}>Cancelar</button>
            <button className="primario" disabled={ocupado} onClick={() => void agir('links', { compra: links }).then(ok => { if (ok) setLinks(null) })}>Guardar os links</button>
          </div>
        </Modal>
      )}

      {ficha && <QuadroCorrecao livro={l} ocupado={ocupado} fechar={() => setFicha(false)} guardar={c => {
        setOcupado(true); setErro('')
        void pedir('corrigir', c).then(() => { setFicha(false); return agir('obra', { id }) }).catch(e => setErro((e as Error).message)).finally(() => setOcupado(false))
      }} />}

      {trocando && (
        <Modal titulo="Trocar a capa da obra" onClose={() => setTrocando(null)}>
          <p className="dica">A capa nova entra no lugar da atual assim que você confirmar. Enquanto a obra estiver em validação, só você e a moderação a veem.</p>
          <CampoCapa propria={trocando.propria} link={trocando.link} mudar={v => setTrocando(v)} />
          <div className="rodape">
            <button onClick={() => setTrocando(null)}>Cancelar</button>
            <button className="primario" disabled={ocupado} onClick={() => void agir('trocar-capa', { capaPropria: trocando.propria, capa: trocando.link }).then(() => { setTrocando(null); setVersaoCapa(v => v + 1); void agir('obra', { id }) })}>Guardar a capa</button>
          </div>
        </Modal>
      )}
      {corrigindo && (
        <CorrigirCadastro livro={l} ocupado={ocupado} fechar={() => setCorrigindo(false)} salvar={async (f, reenviar) => {
          await agir('editar', {
            id, ...f, ano: Number(f.ano) || 0, paginas: Number(f.paginas) || 0, reenviar,
            capa: f.trocarCapa ? f.capa : '', capaPropria: f.trocarCapa ? f.capaPropria : '',
          })
          setCorrigindo(false); setVersaoCapa(v => v + 1)
          // RF03: o autor precisa saber que o reenvio deu certo, e não só ver a tela mudar
          if (reenviar) await avisar('Correções enviadas. O cadastro voltou para a fila da moderação e o resultado da nova análise chega no sino, no alto da página.')
        }} />
      )}
      {historico && (
        <Modal titulo="Histórico do cadastro" onClose={() => setHistorico(false)}>
          <p className="dica">Cada análise da moderação e cada correção sua ficam registradas aqui. Situação atual: <strong>{ESTADOS[l.estado] ?? l.estado}</strong>{o.reenvios ? ` · ${o.reenvios} ${o.reenvios === 1 ? 'reenvio' : 'reenvios'}` : ''}.</p>
          <ol className="cat-historico">{o.historico.map((h, i) => (
            <li key={i} className={h.acao}>
              <strong>{ACOES[h.acao] ?? h.acao}</strong>
              <small className="dica">{h.porQuem} · {dataHora(h.em)}</small>
              {!!h.de && h.de !== h.para && <small>{ESTADOS[h.de] ?? h.de} → {ESTADOS[h.para] ?? h.para}</small>}
              {!!h.motivo && <small>Motivo: {h.motivo}</small>}
              {!!h.campos && <small>Alteração: {h.campos}</small>}
            </li>))}</ol>
          <div className="rodape"><button onClick={() => setHistorico(false)}>Fechar</button></div>
        </Modal>
      )}
      {vincular && (
        <Modal titulo="Vincular ao meu perfil" onClose={() => setVincular(false)}>
          <p>Você assina <strong>{l.titulo}</strong>? Informe um link oficial que comprove a autoria — a página da obra na Amazon, no site da editora ou em outra plataforma. A moderação confere antes de vincular.</p>
          <p className="dica">O pedido é conferido por gente, e não aceito sozinho: é o que impede alguém de reivindicar o livro de outra pessoa. Enquanto espera, nada muda no catálogo; validado, o livro passa a aparecer entre as obras do seu perfil literário.</p>
          <label>Evidência de autoria / link oficial<input autoFocus value={evidencia} maxLength={400} placeholder="https://" onChange={e => setEvidencia(e.target.value)} /></label>
          <p className="dica">Depois de validada, a obra aparece no seu perfil e você pode pedir correções bibliográficas e atualizar os links de venda. As avaliações e resenhas dos leitores continuam como estão: ninguém retira crítica legítima sobre a própria obra.</p>
          <div className="rodape"><button onClick={() => setVincular(false)}>Cancelar</button><button className="primario" disabled={ocupado || !evidencia.trim()} onClick={() => void agir('vincular', { evidencia: evidencia.trim() }).then(() => { setVincular(false); setEvidencia('') })}>Enviar para validação</button></div>
        </Modal>
      )}
    </div>
  )
}

const FILTROS_VAZIOS = { genero: '', autor: '', editora: '', colecao: '', idioma: '', formato: '', nacional: '', independente: false, anoDe: '', anoAte: '', paginasDe: '', paginasAte: '', nota: '' }
type Filtros = typeof FILTROS_VAZIOS

/** Anterior e próxima. Com uma página só, não há o que mostrar. */
export function Paginas({ r, carregando, ir }: { r: Resultado; carregando: boolean; ir(pagina: number): void }) {
  if (r.paginas <= 1) return null
  return (
    <div className="cat-paginas">
      <button disabled={r.pagina <= 1 || carregando} onClick={() => ir(r.pagina - 1)}>← Anterior</button>
      <span>Página {r.pagina} de {r.paginas}</span>
      <button disabled={r.pagina >= r.paginas || carregando} onClick={() => ir(r.pagina + 1)}>Próxima →</button>
    </div>
  )
}

/** O que há além do catálogo: bases bibliográficas, só obras parecidas pelo sentido, ou nada. */
export type DeFora = 'procurando' | 'achou' | 'sentido' | 'nada'
/**
 * O que a busca traz além da lista: o que se parece pelo sentido, o que talvez a pessoa quisesse ter digitado e o que
 * existe nas bases bibliográficas. É a mesma peça em Explorar e nos resultados da busca do cabeçalho. Quando só
 * Explorar a tinha, a mesma pergunta feita no cabeçalho respondia "nada encontrado" com a resposta na mão.
 */
export function AlemDaLista({ busca, r, filtros = '{}', pagina, carregando, abrir, aoErro, aoFora }: { busca: string; r: Resultado | null; /** os filtros da tela, como texto: a busca pelo sentido respeita os mesmos */ filtros?: string; pagina: number; carregando: boolean; abrir(id: string): void; aoErro(erro: string): void; /** quem desenha a página precisa saber disto antes de dizer que nada foi encontrado */ aoFora?(estado: DeFora): void }) {
  /** o que a Open Library devolveu para esta busca, e o aviso de quando ela não respondeu */
  const [daOl, setDaOl] = useState<{ chave: string; itens: Externo[]; falhou: boolean }>({ chave: '', itens: [], falhou: false })
  /** o que só o serviço alcança: a BrasilAPI pelo ISBN e, com a chave ligada, o Google Books */
  const [doServico, setDoServico] = useState<Externo[]>([])
  const [buscandoFora, setBuscandoFora] = useState(false)
  const [sentido, setSentido] = useState<{ chave: string; itens: PeloSentido[] }>({ chave: '', itens: [] })
  /** o livro que está sendo adicionado, e os que já foram nesta busca */
  const [adicionando, setAdicionando] = useState<Externo | null>(null)
  const [feitos, setFeitos] = useState<Record<string, { livro: string; prateleira: string }>>({})

  // As bases de fora são perguntadas assim que há o que buscar, sem esperar o catálogo: uma não depende da outra, e em
  // fila a pessoa pagava a soma das esperas. O navegador fala com a Open Library, que o serviço nem sempre alcança.
  useEffect(() => {
    setDoServico([])
    if (busca.length < 3 || pagina > 1) { setDaOl({ chave: busca, itens: [], falhou: false }); setBuscandoFora(false); return }
    const corta = new AbortController()
    let vivo = true
    setDaOl({ chave: busca, itens: [], falhou: false }); setBuscandoFora(true)
    // sem este limite, uma Open Library engasgada deixava "Procurando…" na tela para sempre
    const limite = setTimeout(() => corta.abort(), 15_000)
    const daOpenLibrary = openLibrary(busca, corta.signal, async itens => {
      // o serviço enxerga o catálogo inteiro; esta tela só enxerga a busca — por isso a pergunta vai até lá
      const marcas = await pedir<{ conhecidos: Record<string, string> }>('conhecidos', { achados: itens.map(e => ({ chave: e.chave, titulo: e.titulo, autores: e.autores, isbn: e.isbn })) })
        .then(v => v.conhecidos).catch(() => ({} as Record<string, string>))
      // a resposta de uma leva menor pode chegar depois da maior: ela não apaga o que já está na tela
      if (vivo) setDaOl(d => (d.itens.length > itens.length ? d : { chave: busca, itens: itens.map(e => (marcas[e.chave] ? { ...e, jaNoCatalogo: marcas[e.chave] } : e)), falhou: false }))
    }).catch(() => { if (vivo) setDaOl(d => ({ ...d, falhou: true })) }).finally(() => clearTimeout(limite))
    const daqui = pedir<{ externos?: Externo[] }>('explorar', { busca, parte: 'externas' }).then(v => { if (vivo) setDoServico(v.externos ?? []) }).catch(() => { /* a Open Library continua valendo */ })
    void Promise.all([daOpenLibrary, daqui]).then(() => { if (vivo) setBuscandoFora(false) })
    return () => { vivo = false; clearTimeout(limite); corta.abort() }
  }, [busca, pagina])

  const perguntaSentido = busca && pagina === 1 ? busca + filtros : ''
  useEffect(() => {
    if (!perguntaSentido) { setSentido({ chave: '', itens: [] }); return }
    let vivo = true
    pedir<{ sentido?: PeloSentido[] }>('explorar', { busca, filtros: JSON.parse(filtros), parte: 'sentido' })
      .then(v => v.sentido ?? [], () => [] as PeloSentido[]).then(itens => { if (vivo) setSentido({ chave: perguntaSentido, itens }) })
    return () => { vivo = false }
  }, [perguntaSentido]) // eslint-disable-line react-hooks/exhaustive-deps
  const parecidas = sentido.chave === perguntaSentido ? sentido.itens : []

  // as duas bases juntas, sem repetir a mesma obra. Nada é escondido: o que o catálogo já tem vem marcado, de
  // um lado e do outro, porque um resultado que some sem dizer por quê confunde mais do que ajuda.
  const externos = (() => {
    const meus = daOl.chave === busca ? daOl.itens : [], vistos = new Set(meus.map(e => e.chave))
    // a mesma obra vinda dos dois lados fica com a versão do navegador, que conhece a edição traduzida
    return [...doServico.filter(e => !vistos.has(e.chave)), ...meus].map(e => (feitos[e.chave] ? { ...e, jaNoCatalogo: feitos[e.chave].livro } : e))
  })()

  const fora: DeFora = externos.length ? 'achou' : parecidas.length ? 'sentido' : pagina === 1 && (carregando || buscandoFora || daOl.chave !== busca || sentido.chave !== perguntaSentido) ? 'procurando' : 'nada'
  useEffect(() => { aoFora?.(fora) }, [fora]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      {!!parecidas.length && (
        <div className="bloco cat-sentido">
          <h3>Pelo sentido do que você pediu</h3>
          {/* a RN05 manda a correspondência exata vir antes: por isso este bloco fica depois da lista, e nunca se mistura a ela */}
          <p className="dica">Estas não trazem as palavras que você digitou. Vieram por se parecerem com o que você descreveu — pela ficha ou pelo enredo, conforme marcado em cada uma.</p>
          <div className="cat-grade">{parecidas.map(x => (
            <div key={x.livro.id} className="cat-por-sentido">
              <CardLivro livro={{ ...x.livro, media: 0, quantas: 0, resenhas: 0, naEstante: '' }} abrir={() => abrir(x.livro.id)} />
              <small className="dica">{x.porque === 'enredo' ? 'pelo enredo' : 'pela ficha'} · {x.perto >= 0.75 ? 'bem perto' : 'perto'} do que você pediu</small>
            </div>))}</div>
        </div>
      )}

      {!!r?.sugestoes.length && (
        <div className="bloco">
          <h3>Você quis dizer…</h3>
          <p className="dica">Obras do catálogo com nome parecido com o que você digitou.</p>
          <div className="cat-grade">{r.sugestoes.map(l => <CardLivro key={l.id} livro={{ ...l, media: 0, quantas: 0, resenhas: 0, naEstante: '' }} abrir={() => abrir(l.id)} />)}</div>
        </div>
      )}

      {!!busca && !carregando && !externos.length && !r?.total && (buscandoFora
        ? <p className="dica" role="status">Procurando em bases bibliográficas… Pode levar alguns segundos.</p>
        : daOl.falhou
          ? <p className="dica" role="status">A Open Library não respondeu agora. Tente de novo em alguns instantes, ou cadastre a obra por <strong>Cadastrar minha obra</strong>.</p>
          : daOl.chave === busca && <p className="dica" role="status">As bases bibliográficas também não têm nada com esse nome. Procure por outro termo, pelo ISBN, ou cadastre a obra por <strong>Cadastrar minha obra</strong>.</p>)}
      {!!busca && !!r?.total && !externos.length && buscandoFora && <p className="dica" role="status">Procurando outras em bases bibliográficas…</p>}
      {!!externos.length && (
        <div className="bloco cat-externos">
          <h3>Encontradas em bases bibliográficas</h3>
          <p className="dica">Importar cria a página da obra com os dados permitidos pela fonte e, no mesmo passo, põe o livro na sua lista com nota, resenha e ano da leitura. As que já estão no Entretramas vêm marcadas, com o caminho para a página delas.</p>
          <ul>{externos.map(e => (
            <li key={e.chave}>
              <Capa livro={{ capa: e.capa, titulo: e.titulo, autores: e.autores }} altura={96} />
              <div>
                <strong>{e.titulo}</strong>
                {!!e.original && <small>título original: {e.original}</small>}
                {!!e.tambem && <small>também publicada como: {e.tambem}</small>}
                <small>{[e.autores, e.editora, e.ano || null, e.isbn ? 'ISBN ' + e.isbn : null].filter(Boolean).join(' · ')}</small>
                <small className="dica">{e.fonte === 'brasilapi' ? 'BrasilAPI' : e.fonte === 'google' ? 'Google Books' : 'Open Library'}{e.jaNoCatalogo && <em className="cat-ja-tem">{PRATELEIRAS.find(p => p.id === feitos[e.chave]?.prateleira)?.nome ?? 'já está no catálogo'}</em>}</small>
              </div>
              {e.jaNoCatalogo
                ? <button onClick={() => abrir(e.jaNoCatalogo!)}>Ver no catálogo</button>
                : <button className="primario" onClick={() => { aoErro(''); setAdicionando(e) }}>Importar</button>}
            </li>))}</ul>
          {buscandoFora && <p className="dica" role="status">Procurando mais…</p>}
        </div>
      )}
      {adicionando && <AdicionarLivro externo={adicionando} fechar={() => setAdicionando(null)} abrir={abrir}
        feito={(livro, prateleira) => { setFeitos(f => ({ ...f, [adicionando.chave]: { livro, prateleira } })); setAdicionando(null) }} />}
    </>
  )
}

/**
 * O quadro que o "Importar" abre: a prateleira, a nota, o ano da leitura e a resenha, de uma vez. A sinopse e a coleção,
 * que a Open Library demora a dar, são buscadas enquanto a pessoa preenche.
 */
function AdicionarLivro({ externo: e, fechar, feito, abrir }: { externo: Externo; fechar(): void; feito(livro: string, prateleira: string): void; abrir(id: string): void }) {
  const [prateleira, setPrateleira] = useState('')
  const [nota, setNota] = useState(0)
  const [quando, setQuando] = useState(String(new Date().getFullYear()))
  const [resenha, setResenha] = useState({ texto: '', spoiler: false })
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  /** o que já foi gravado: se um passo falhar, tentar de novo não repete os outros */
  const gravado = useRef<{ livro: string; passos: Set<string> }>({ livro: '', passos: new Set() })
  const complemento = useRef<Promise<[string, string]> | null>(null)
  useEffect(() => {
    const daOl = e.chave.startsWith('ol:/')
    complemento.current ??= Promise.all([e.sinopse || (daOl ? sinopseDaOl(e.chave) : ''), e.colecao || (daOl ? colecaoDaOl(e.chave, e.isbn, e.idioma) : '')])
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const texto = resenha.texto.trim(), curta = !!texto && texto.length < 10
  /** Cria a página da obra, se ainda não foi criada; diz se ela já existia. */
  async function importar() {
    if (gravado.current.livro) return false
    const [sinopse, colecao] = await (complemento.current ?? ['', ''])
    const { livro, repetido } = await pedir<{ livro: FichaLivro; repetido: boolean }>('importar', { externo: { ...e, sinopse, colecao } })
    gravado.current.livro = livro.id
    return repetido
  }
  async function guardar() {
    setOcupado(true); setErro('')
    try {
      // a obra pode já estar aqui, com uma resenha desta mesma pessoa: ninguém perde o próprio texto sem ser perguntado
      if (await importar() && texto) {
        const o = await pedir<Obra>('obra', { id: gravado.current.livro })
        if (o.resenhas.some(x => x.meu) && !(await confirmar('Você já escreveu uma resenha desta obra. Trocar pela nova?', 'Trocar'))) { gravado.current.passos.add('resenhar') }
      }
      const { livro, passos } = gravado.current
      const passo = async (rota: string, corpo: Record<string, unknown>) => { if (!passos.has(rota)) { await pedir(rota, { livro, ...corpo }); passos.add(rota) } }
      const voltas = await Promise.allSettled([
        passo('guardar', { estado: prateleira, lidoEm: prateleira === 'li' ? quando : '' }),
        ...(nota ? [passo('avaliar', { nota })] : []),
        ...(texto ? [passo('resenhar', { texto, spoiler: resenha.spoiler })] : []),
      ])
      const falhas = voltas.flatMap(v => (v.status === 'rejected' ? [(v.reason as Error).message] : []))
      if (falhas.length) { setErro([...new Set(falhas)].join(' ') + (passos.size ? ' O restante já foi guardado.' : '')); return }
      feito(livro, prateleira)
    } catch (x) { setErro((x as Error).message) } finally { setOcupado(false) }
  }
  async function soImportar() {
    setOcupado(true); setErro('')
    try { await importar(); abrir(gravado.current.livro) } catch (x) { setErro((x as Error).message); setOcupado(false) }
  }
  // o que foi escrito não some com um Esc ou um clique fora
  const sair = async () => { if (!ocupado && (!texto || await confirmar('Fechar sem guardar a resenha que você escreveu?', 'Fechar'))) fechar() }

  return (
    <Modal titulo="Adicionar à minha lista" onClose={() => void sair()}>
      <div className="cat-adicionar">
        <Capa livro={{ capa: e.capa, titulo: e.titulo, autores: e.autores }} altura={120} />
        <div><strong>{e.titulo}</strong><small>{[e.autores, e.editora, e.ano || null].filter(Boolean).join(' · ')}</small></div>
      </div>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <p className="rotulo" id="cat-ad-lista">Em qual lista?</p>
      <div className="busca-filtros" role="group" aria-labelledby="cat-ad-lista">
        {PRATELEIRAS.map(p => <button key={p.id} type="button" className={'busca-chip' + (prateleira === p.id ? ' marcado' : '')} aria-pressed={prateleira === p.id} title={p.dica} onClick={() => setPrateleira(p.id)}>{p.nome}</button>)}
      </div>
      {prateleira === 'li' && (
        <label>Terminei de ler em
          <select value={quando} onChange={x => setQuando(x.target.value)}><option value="">não informado</option>{ANOS.map(a => <option key={a} value={a}>{a}</option>)}</select>
        </label>
      )}
      <p className="rotulo">Sua nota <small className="dica">(opcional)</small></p>
      <Estrelas nota={nota} tam="grande" avaliar={setNota} />
      <label>Sua resenha (opcional)
        <textarea rows={5} maxLength={6000} value={resenha.texto} placeholder="O que você achou da leitura?" onChange={x => setResenha({ ...resenha, texto: x.target.value })} />
      </label>
      {!!texto && <label className="caixa"><input type="checkbox" checked={resenha.spoiler} onChange={x => setResenha({ ...resenha, spoiler: x.target.checked })} /> Contém spoilers (o texto fica escondido até o leitor escolher ver)</label>}
      {curta && <p className="dica">Escreva um pouco mais na resenha, ou deixe em branco.</p>}
      <p className="dica">A nota e a resenha aparecem na página pública da obra.</p>
      <div className="rodape">
        <button className="link" disabled={ocupado} onClick={() => void soImportar()} title="Cria a página da obra no catálogo, sem pôr o livro em nenhuma lista">Só importar</button>
        <button disabled={ocupado} onClick={() => void sair()}>Cancelar</button>
        <button className="primario" disabled={ocupado || !prateleira || curta} title={prateleira ? '' : 'Escolha uma lista'} onClick={() => void guardar()}>{ocupado ? 'Guardando…' : 'Adicionar'}</button>
      </div>
    </Modal>
  )
}

/** Explorar: a busca, os filtros, a ordenação e o resultado paginado. */
function Explorar({ abrir }: { abrir(id: string): void }) {
  const [campo, setCampo] = useState('')
  const [busca, setBusca] = useState('')
  const [filtros, setFiltros] = useState<Filtros>(FILTROS_VAZIOS)
  const [ordem, setOrdem] = useState('')
  const [pagina, setPagina] = useState(1)
  const [r, setR] = useState<Resultado | null>(null)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(false)
  const vez = useRef(0)

  // a busca espera a pessoa parar de digitar
  useEffect(() => { const t = setTimeout(() => { setBusca(campo.trim()); setPagina(1) }, 350); return () => clearTimeout(t) }, [campo])
  const chave = JSON.stringify([busca, filtros, ordem, pagina])
  const paraServico = { ...filtros, nota: Number(filtros.nota) || 0, anoDe: Number(filtros.anoDe) || 0, anoAte: Number(filtros.anoAte) || 0, paginasDe: Number(filtros.paginasDe) || 0, paginasAte: Number(filtros.paginasAte) || 0 }
  useEffect(() => {
    const n = ++vez.current
    setCarregando(true)
    pedir<Resultado>('explorar', { busca, filtros: paraServico, ordem, pagina, parte: 'catalogo' })
      .then(v => { if (n === vez.current) { setR(v); setErro('') } })
      .catch(e => { if (n === vez.current) setErro((e as Error).message) })
      .finally(() => { if (n === vez.current) setCarregando(false) })
  }, [chave]) // eslint-disable-line react-hooks/exhaustive-deps

  const usados = Object.entries(filtros).filter(([, v]) => v !== '' && v !== false).length

  return (
    <>
      <div className="bloco cat-busca">
        <label className="cat-campo">
          <span className="dica">Buscar por título, autor, ISBN, editora ou palavra-chave</span>
          <input type="search" autoFocus={!matchMedia('(pointer: coarse)').matches /* no celular, abriria o teclado por cima dos livros */} value={campo} maxLength={120} placeholder="O Iluminado, Mary Shelley, 9788576570000…" aria-label="Buscar no catálogo" onChange={e => setCampo(e.target.value)} />
        </label>
        <label>Ordenar por
          <select value={ordem || (busca ? 'relevancia' : 'populares')} onChange={e => { setOrdem(e.target.value); setPagina(1) }}>
            {ORDENS.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}
          </select>
        </label>
      </div>

      <details className="bloco cat-filtros">
        <summary>Filtros{usados ? ` (${usados})` : ''}</summary>
        <div className="cat-grade-filtros">
          <label>Gênero<input value={filtros.genero} maxLength={80} placeholder="terror, romance…" onChange={e => { setFiltros({ ...filtros, genero: e.target.value }); setPagina(1) }} /></label>
          <label>Autor(a)<input value={filtros.autor} maxLength={120} onChange={e => { setFiltros({ ...filtros, autor: e.target.value }); setPagina(1) }} /></label>
          <label>Editora<input value={filtros.editora} maxLength={120} onChange={e => { setFiltros({ ...filtros, editora: e.target.value }); setPagina(1) }} /></label>
          <label>Coleção<input value={filtros.colecao} maxLength={120} placeholder="o nome da série" onChange={e => { setFiltros({ ...filtros, colecao: e.target.value }); setPagina(1) }} /></label>
          <label>Idioma<select value={filtros.idioma} onChange={e => { setFiltros({ ...filtros, idioma: e.target.value }); setPagina(1) }}><option value="">qualquer</option>{IDIOMAS.map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
          <label>Autoria<select value={filtros.nacional} onChange={e => { setFiltros({ ...filtros, nacional: e.target.value }); setPagina(1) }}><option value="">qualquer</option><option value="sim">nacional</option><option value="nao">internacional</option></select></label>
          <label>Formato<select value={filtros.formato} onChange={e => { setFiltros({ ...filtros, formato: e.target.value }); setPagina(1) }}><option value="">qualquer</option><option value="fisico">físico</option><option value="digital">digital</option></select></label>
          <label>Avaliação mínima<select value={filtros.nota} onChange={e => { setFiltros({ ...filtros, nota: e.target.value }); setPagina(1) }}><option value="">qualquer</option>{[4.5, 4, 3.5, 3, 2].map(n => <option key={n} value={n}>{nota1(n)} ou mais</option>)}</select></label>
          <label>Ano de<input type="number" min={0} max={2100} value={filtros.anoDe} onChange={e => { setFiltros({ ...filtros, anoDe: e.target.value }); setPagina(1) }} /></label>
          <label>Ano até<input type="number" min={0} max={2100} value={filtros.anoAte} onChange={e => { setFiltros({ ...filtros, anoAte: e.target.value }); setPagina(1) }} /></label>
          <label>Páginas de<input type="number" min={0} max={9999} value={filtros.paginasDe} onChange={e => { setFiltros({ ...filtros, paginasDe: e.target.value }); setPagina(1) }} /></label>
          <label>Páginas até<input type="number" min={0} max={9999} value={filtros.paginasAte} onChange={e => { setFiltros({ ...filtros, paginasAte: e.target.value }); setPagina(1) }} /></label>
          <label className="caixa"><input type="checkbox" checked={filtros.independente} onChange={e => { setFiltros({ ...filtros, independente: e.target.checked }); setPagina(1) }} /> só autores independentes</label>
        </div>
        {!!usados && <div className="rodape"><button onClick={() => { setFiltros(FILTROS_VAZIOS); setPagina(1) }}>Limpar filtros</button></div>}
      </details>

      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <p className="dica" role="status">{carregando ? 'Procurando…' : r ? (r.total ? `${numero(r.total)} ${r.total === 1 ? 'obra encontrada' : 'obras encontradas'}` : busca || usados ? 'Nenhuma obra do catálogo corresponde à busca.' : 'O catálogo ainda está vazio. Busque uma obra para trazê-la de uma base bibliográfica.') : ''}</p>

      {/* só na primeira busca: depois dela a lista anterior continua na tela, e trocá-la por retângulos seria perder o que já estava à vista */}
      {carregando && !r && <Esperando rotulo="Procurando no catálogo…" quantos={12} />}
      {!!r?.livros.length && <div className="cat-grade">{r.livros.map(l => <CardLivro key={l.id} livro={l} abrir={() => abrir(l.id)} />)}</div>}

      <AlemDaLista busca={busca} r={r} filtros={JSON.stringify(paraServico)} pagina={pagina} carregando={carregando} abrir={abrir} aoErro={setErro} />

      {!!r && <Paginas r={r} carregando={carregando} ir={setPagina} />}
    </>
  )
}

/** A estante virtual: os livros do catálogo arrumados por prateleira. */
function Estante({ abrir }: { abrir(id: string): void }) {
  const [livros, setLivros] = useState<NaEstante[] | null>(null)
  const [erro, setErro] = useState('')
  const [so, setSo] = useState('')
  useEffect(() => { pedir<{ livros: NaEstante[] }>('estante').then(v => setLivros(v.livros)).catch(e => setErro((e as Error).message)) }, [])
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!livros) return <Esperando rotulo="Abrindo a sua estante…" quantos={12} />
  const conta = (p: string) => (p === 'favorito' ? livros.filter(l => l.favorito).length : livros.filter(l => l.prateleira === p).length)
  const lista = !so ? livros : so === 'favorito' ? livros.filter(l => l.favorito) : livros.filter(l => l.prateleira === so)
  return (
    <>
      <MetaNaEstante />
      <div className="chips cat-prateleiras">
        <button className={!so ? 'ativo' : ''} onClick={() => setSo('')}>Todos ({livros.length})</button>
        {PRATELEIRAS.map(p => <button key={p.id} className={so === p.id ? 'ativo' : ''} title={p.dica} onClick={() => setSo(p.id)}>{p.nome} ({conta(p.id)})</button>)}
        <button className={so === 'favorito' ? 'ativo' : ''} title="Favoritos, em qualquer prateleira" onClick={() => setSo('favorito')}>★ Favoritos ({conta('favorito')})</button>
      </div>
      {!livros.length && <p className="dica">A sua estante está vazia. Guarde um livro do catálogo em “Quero ler”, “Estou lendo” ou em outra prateleira, e ele aparece aqui.</p>}
      {!!livros.length && !lista.length && <p className="dica">Nenhum livro nesta prateleira.</p>}
      <div className="cat-grade">{lista.map(l => (
        <div key={l.id} className="cat-item-estante">
          <CardLivro livro={{ ...l, resenhas: 0, naEstante: l.prateleira }} abrir={() => abrir(l.id)} />
          {l.favorito && <p className="dica cat-marca-favorito">★ Favorito</p>}
          {!!l.minhaNota && <p className="dica">Sua nota: {l.minhaNota} de 5</p>}
          {l.prateleira === 'li' && <p className="dica">{l.lidoEm ? `Lido em ${emAno(l.lidoEm)}` : `Marcado como lido em ${porExtenso(l.em)}`}</p>}
        </div>
      ))}</div>
    </>
  )
}

const MAX_ARQUIVO = 10 * 1024 * 1024 // 10 MB de arquivo escolhido; o que viaja é a versão reduzida
const TIPOS_CAPA = /^image\/(jpeg|png|webp)$/

/** Reduz a capa escolhida antes de enviar: o catálogo guarda uma versão leve, nunca o arquivo original. */
async function reduzirCapa(arq: File): Promise<string> {
  if (!TIPOS_CAPA.test(arq.type)) throw new Error('A capa precisa ser JPG, PNG ou WEBP.')
  if (arq.size > MAX_ARQUIVO) throw new Error('A imagem passa de 10 MB. Escolha uma menor.')
  const url = URL.createObjectURL(arq)
  try {
    const img = new Image()
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('Não foi possível abrir esta imagem.')); img.src = url })
    for (const [lado, q] of [[1400, 0.86], [1100, 0.8], [900, 0.74], [700, 0.66]] as const) {
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
      const cv = document.createElement('canvas')
      cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k))
      const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height)
      const dados = cv.toDataURL('image/jpeg', q)
      if (dados.length <= 600_000) return dados
    }
    throw new Error('Mesmo reduzida, esta imagem ficou grande demais. Tente outra.')
  } finally { URL.revokeObjectURL(url) }
}

/**
 * Recorta a capa na proporção de livro (2:3) a partir do ponto escolhido. Só acontece quando o autor pede:
 * o padrão guarda a imagem inteira, com a proporção original, para nada ser cortado sem querer (RF04).
 */
async function enquadrar(dados: string, foco: 'topo' | 'centro' | 'base'): Promise<string> {
  const img = new Image()
  await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('Não foi possível abrir esta imagem.')); img.src = dados })
  const alvo = 2 / 3
  const larg = Math.min(img.naturalWidth, Math.round(img.naturalHeight * alvo)), alt = Math.round(larg / alvo)
  const cv = document.createElement('canvas'); cv.width = larg; cv.height = alt
  const sobra = img.naturalHeight - alt, y = foco === 'topo' ? 0 : foco === 'base' ? sobra : Math.round(sobra / 2)
  const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, larg, alt)
  g.drawImage(img, Math.round((img.naturalWidth - larg) / 2), Math.max(0, y), larg, alt, 0, 0, larg, alt)
  return cv.toDataURL('image/jpeg', 0.86)
}

type Metodo = 'enviar' | 'meus' | 'link'

/**
 * A capa da obra por três caminhos: um arquivo do computador, a capa de um livro da biblioteca do próprio autor,
 * ou um endereço de fora. A prévia mostra a imagem inteira, sem deformar, e deixa trocar, enquadrar ou remover.
 */
function CampoCapa({ propria, link, mudar }: { propria: string; link: string; mudar(v: { propria: string; link: string }): void }) {
  const livros = useApp(s => s.livros)
  const [metodo, setMetodo] = useState<Metodo>('enviar')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [sobre, setSobre] = useState(false) // arquivo pairando sobre a área de soltar
  const [linkRuim, setLinkRuim] = useState(false)
  const [bruta, setBruta] = useState('') // a imagem como chegou: o enquadramento sempre parte dela
  const [foco, setFoco] = useState<'' | 'topo' | 'centro' | 'base'>('')
  const arquivo = useRef<HTMLInputElement>(null)

  async function receber(arq: File | undefined) {
    if (!arq) return
    setErro(''); setOcupado(true)
    try { const d = await reduzirCapa(arq); setBruta(d); setFoco(''); mudar({ propria: d, link: '' }) } // CA01, CA02, CA05
    catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  async function daBiblioteca(id: string) {
    const l = livros.find(x => x.id === id)
    if (!l) return
    setErro(''); setOcupado(true)
    try { const d = await capaMiniatura(l); setBruta(d); setFoco(''); mudar({ propria: d, link: '' }) } // CA03: a capa do editor continua intacta
    catch { setErro('Não foi possível montar a capa deste livro.') } finally { setOcupado(false) }
  }
  async function reenquadrar(f: '' | 'topo' | 'centro' | 'base') {
    if (!bruta) return
    setFoco(f); setOcupado(true)
    try { mudar({ propria: f ? await enquadrar(bruta, f) : bruta, link: '' }) }
    catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  const limpar = () => { setBruta(''); setFoco(''); setErro(''); setLinkRuim(false); mudar({ propria: '', link: '' }) } // CA08

  return (
    <div className="cat-campo-capa">
      <div className="cat-capa-previa">
        <span className="rotulo">Prévia da capa</span>
        {propria || link
          ? <>
              <img src={propria || link} alt="Prévia da capa da obra" onError={() => setLinkRuim(true)} />
              {!!bruta && (
                <div className="chips pequenos" role="group" aria-label="Enquadramento">
                  <button type="button" className={foco ? '' : 'ativo'} onClick={() => reenquadrar('')}>Inteira</button>
                  {(['topo', 'centro', 'base'] as const).map(f => <button type="button" key={f} className={foco === f ? 'ativo' : ''} onClick={() => reenquadrar(f)}>{f === 'topo' ? 'Topo' : f === 'centro' ? 'Centro' : 'Base'}</button>)}
                </div>
              )}
              <button type="button" className="link perigo" onClick={limpar}>Remover a capa</button>
            </>
          : <span className="cat-capa lisa vazia">sem capa ainda</span>}
      </div>
      <div className="cat-capa-metodos">
        <div className="abas-admin" role="tablist" aria-label="Como incluir a capa">
          {([['enviar', 'Enviar imagem'], ['meus', 'Meus livros'], ['link', 'Link externo']] as const).map(([id, nome]) => (
            <button type="button" key={id} role="tab" aria-selected={metodo === id} className={metodo === id ? 'ativo' : ''} onClick={() => setMetodo(id)}>{nome}</button>
          ))}
        </div>
        {erro && <p className="aviso erro" role="alert">{erro}</p>}
        {metodo === 'enviar' && (
          <div className={'cat-soltar' + (sobre ? ' sobre' : '')}
            onDragOver={e => { e.preventDefault(); setSobre(true) }} onDragLeave={() => setSobre(false)}
            onDrop={e => { e.preventDefault(); setSobre(false); receber(e.dataTransfer.files[0]) }}>
            <strong>Arraste sua capa até aqui</strong>
            <small>Ou selecione um arquivo do computador.</small>
            <button type="button" disabled={ocupado} onClick={() => arquivo.current?.click()}>{ocupado ? 'Preparando…' : propria ? 'Substituir arquivo' : 'Selecionar arquivo'}</button>
            <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { receber(e.target.files?.[0]); e.target.value = '' }} />
            <em>JPG, PNG ou WEBP · até 10 MB</em>
          </div>
        )}
        {metodo === 'meus' && (
          <div className="cat-meus-livros">
            {livros.length
              ? <>
                  <p className="dica">Selecione uma obra cadastrada no seu Entretramas. A capa do editor continua como está: aqui vai só uma cópia.</p>
                  {livros.map(l => <button type="button" key={l.id} disabled={ocupado} onClick={() => daBiblioteca(l.id)}>Importar a capa de <strong>{l.titulo || 'Livro sem título'}</strong></button>)}
                </>
              : <p className="dica">A sua biblioteca ainda não tem livros. Crie um no editor, monte a capa, e ela aparece aqui.</p>}
          </div>
        )}
        {metodo === 'link' && (
          <div className="cat-link-capa">
            <label>Endereço da imagem<input value={link} maxLength={400} placeholder="https://" onChange={e => { setLinkRuim(false); setBruta(''); setFoco(''); mudar({ propria: '', link: e.target.value }) }} /></label>
            <p className="dica">Informe o endereço direto da imagem da capa.</p>
            {linkRuim && link && <p className="aviso erro" role="alert">Não foi possível carregar a imagem deste endereço.</p>}
          </div>
        )}
      </div>
    </div>
  )
}

/** Os campos do cadastro como o formulário de correção os edita; os números viram texto enquanto se digita. */
const doCadastro = (l: FichaLivro) => ({
  titulo: l.titulo, subtitulo: l.subtitulo, autores: l.autores, editora: l.editora, colecao: l.colecao ?? '', isbn: l.isbn, asin: l.asin,
  genero: l.genero, sinopse: l.sinopse, ano: l.ano ? String(l.ano) : '', paginas: l.paginas ? String(l.paginas) : '',
  idioma: l.idioma || 'pt', formato: l.formato === 'digital' ? 'digital' : 'fisico',
  capa: l.capa === CAPA_PROPRIA ? '' : l.capa, capaPropria: '', trocarCapa: false,
  compra: l.compra.join('\n'), evidencia: l.evidencia ?? '', independente: l.independente, nacional: l.nacional,
})
type Cadastro = ReturnType<typeof doCadastro>

/**
 * Corrigir um cadastro recusado (RF01) e devolvê-lo à fila de validação (RF03). São dois caminhos: guardar a correção
 * para continuar depois, ou reenviar de uma vez. A capa só é tocada se o autor pedir, para não apagar a que já existe.
 */
function CorrigirCadastro({ livro, ocupado, salvar, fechar }: { livro: FichaLivro; ocupado: boolean; salvar(f: Cadastro, reenviar: boolean): void; fechar(): void }) {
  const [f, setF] = useState<Cadastro>(() => doCadastro(livro))
  const campo = (k: keyof Cadastro, rotulo: string, extra: Record<string, unknown> = {}) => (
    <label>{rotulo}<input value={String(f[k])} onChange={e => setF({ ...f, [k]: e.target.value })} {...extra} /></label>
  )
  const falta = !f.titulo.trim() || !f.autores.trim()
  const semProva = !f.isbn.trim() && !f.asin.trim() && !f.evidencia.trim()
  return (
    <Modal titulo="Corrigir cadastro" onClose={fechar}>
      {!!livro.motivo && <div className="aviso erro cat-recusa"><strong>Motivo da recusa</strong><p>{livro.motivo}</p></div>}
      <p className="dica">Ajuste o que a moderação apontou e reenvie para validação. O cadastro continua sendo o mesmo — nada é duplicado — e não há limite de tentativas de correção.</p>
      <div className="cat-grade-filtros">
        {campo('titulo', 'Título', { autoFocus: true, maxLength: 220, required: true })}
        {campo('subtitulo', 'Subtítulo', { maxLength: 220 })}
        {campo('autores', 'Autor(es)', { maxLength: 300, required: true, placeholder: 'separe por vírgula' })}
        {campo('editora', 'Editora', { maxLength: 120, placeholder: 'em branco, se for independente' })}
        {campo('colecao', 'Coleção', { maxLength: 120, placeholder: 'a série a que pertence' })}
        {campo('isbn', 'ISBN', { maxLength: 20 })}
        {campo('asin', 'ASIN', { maxLength: 20 })}
        {campo('genero', 'Gênero', { maxLength: 80 })}
        {campo('ano', 'Ano de publicação', { type: 'number', min: 0, max: 2100 })}
        {campo('paginas', 'Páginas', { type: 'number', min: 0, max: 9999 })}
        <label>Idioma<select value={f.idioma} onChange={e => setF({ ...f, idioma: e.target.value })}>{IDIOMAS.filter(i => i.id !== 'por').map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
        <label>Formato<select value={f.formato} onChange={e => setF({ ...f, formato: e.target.value })}><option value="fisico">físico</option><option value="digital">digital</option></select></label>
      </div>
      <fieldset className="cat-capa-caixa"><legend>Capa da obra</legend>
        {f.trocarCapa
          ? <CampoCapa propria={f.capaPropria} link={f.capa} mudar={v => setF({ ...f, capaPropria: v.propria, capa: v.link, trocarCapa: true })} />
          : (
            <div className="cat-campo-capa">
              <div className="cat-capa-previa">
                <span className="rotulo">Capa atual</span>
                <Capa livro={livro} altura={190} />
              </div>
              <div className="cat-capa-metodos">
                <p className="dica">{livro.capa ? 'Esta é a capa guardada hoje no cadastro. Ela continua como está enquanto você não trocar.' : 'Este cadastro ainda está sem imagem de capa.'}</p>
                <button type="button" onClick={() => setF({ ...f, trocarCapa: true })}>{livro.capa ? 'Substituir capa' : 'Incluir capa'}</button>
              </div>
            </div>
          )}
      </fieldset>
      <label>Sinopse<textarea rows={4} maxLength={4000} value={f.sinopse} onChange={e => setF({ ...f, sinopse: e.target.value })} /></label>
      <label>Links de compra (um por linha)<textarea rows={2} maxLength={600} value={f.compra} placeholder="https://" onChange={e => setF({ ...f, compra: e.target.value })} /></label>
      <label>Evidência de publicação / link oficial<input value={f.evidencia} maxLength={400} placeholder="Amazon, editora ou outra plataforma" onChange={e => setF({ ...f, evidencia: e.target.value })} /></label>
      <label className="caixa"><input type="checkbox" checked={f.independente} onChange={e => setF({ ...f, independente: e.target.checked })} /> publicação independente</label>
      <label className="caixa"><input type="checkbox" checked={!f.nacional} onChange={e => setF({ ...f, nacional: !e.target.checked })} /> autor(a) internacional</label>
      {falta && <p className="dica">O título e o autor são obrigatórios.</p>}
      {!falta && semProva && <p className="dica">Para reenviar, informe o ISBN, o ASIN ou o link oficial que comprova a publicação.</p>}
      <div className="rodape">
        <button type="button" onClick={fechar}>Cancelar</button>
        <button type="button" disabled={ocupado || falta} onClick={() => salvar(f, false)}>Salvar alterações</button>
        <button type="button" className="primario" disabled={ocupado || falta || semProva} onClick={() => salvar(f, true)}>Reenviar para validação</button>
      </div>
    </Modal>
  )
}

const OBRA_VAZIA = { titulo: '', subtitulo: '', autores: '', editora: '', colecao: '', isbn: '', asin: '', genero: '', sinopse: '', ano: '', paginas: '', idioma: 'pt', formato: 'fisico', capa: '', capaPropria: '', compra: '', evidencia: '', independente: false, nacional: true, declaro: false }

/** Cadastrar uma obra já publicada (inclusive independente, sem ISBN, com comprovação). */
function Cadastrar({ abrir, inicial }: { abrir(id: string): void; inicial?: { titulo: string; autores: string; genero: string } }) {
  const [f, setF] = useState({ ...OBRA_VAZIA, ...inicial })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  /** o cadastro que já existe para esta obra, e o que se pode fazer com ele (RF04) */
  const [repetida, setRepetida] = useState<{ livro: FichaLivro; meu: boolean; podeVer: boolean } | null>(null)
  const [pronta, setPronta] = useState<FichaLivro | null>(null)
  const campo = (k: keyof typeof OBRA_VAZIA, rotulo: string, extra: Record<string, unknown> = {}) => (
    <label>{rotulo}<input value={String(f[k])} onChange={e => setF({ ...f, [k]: e.target.value })} {...extra} /></label>
  )

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    setOcupado(true); setErro(''); setRepetida(null)
    try {
      const r = await pedir<{ livro: FichaLivro; repetido: boolean; meu: boolean; podeVer: boolean }>('cadastrar', { ...f, ano: Number(f.ano) || 0, paginas: Number(f.paginas) || 0 })
      if (r.repetido) setRepetida({ livro: r.livro, meu: !!r.meu, podeVer: !!r.podeVer })
      else { setPronta(r.livro); setF({ ...OBRA_VAZIA }) }
    } catch (err) { setErro((err as Error).message) } finally { setOcupado(false) }
  }

  return (
    <div className="bloco cat-cadastro">
      <h3>Cadastrar minha obra</h3>
      <p className="dica">O catálogo é exclusivo para livros <strong>já publicados</strong>. Manuscritos, rascunhos e obras em desenvolvimento continuam no editor do Entretramas e não entram aqui. Obras independentes podem ser cadastradas sem ISBN, desde que a publicação seja comprovada. Todo cadastro manual passa por validação antes de aparecer no catálogo.</p>
      <p className="dica">Cadastrar um livro aqui não faz de você o autor dele: se a obra é sua, o vínculo de autoria é conferido à parte, com uma prova de publicação, e é isso que impede alguém de reivindicar o livro de outra pessoa. Obras suas que ainda não foram publicadas podem ser divulgadas no seu perfil literário, em Obras em desenvolvimento.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {repetida && (() => {
        const { livro: j, meu, podeVer } = repetida
        const nome = <><strong>{j.titulo}</strong>{j.autores ? `, de ${j.autores}` : ''}</>
        // RF04: aprovada, abre a página; em análise, avisa; recusada e sua, leva para a correção; de outra pessoa, barra
        const [recado, botao] = j.estado === 'publicado'
          ? [<>Esta obra já está no catálogo: {nome}. Em vez de criar um registro repetido, abra a página dela e peça a vinculação ao seu perfil.</>, 'Abrir a obra existente']
          : !meu
            ? [<>Esta obra já foi cadastrada por outra pessoa e está em validação: {nome}. Um cadastro novo criaria um registro repetido, e só quem cadastrou pode corrigi-lo. Se a obra é sua, peça a vinculação depois que ela entrar no catálogo.</>, '']
            : j.estado === 'pendente' || j.estado === 'revalidar'
              ? [<>Você já cadastrou esta obra e existe uma análise em andamento: {nome}. Aguarde a decisão da moderação — não é preciso cadastrar de novo.</>, 'Ver o cadastro']
              : [<>Você já cadastrou esta obra e o cadastro está {j.estado === 'recusado' ? 'recusado' : 'em correção'}: {nome}. Corrija o cadastro existente e reenvie para validação, em vez de criar outro.</>, 'Corrigir o cadastro']
        return (
          <div className="aviso">
            <p>{recado}</p>
            {!!botao && podeVer && <div className="rodape"><button className="primario" onClick={() => abrir(j.id)}>{botao}</button></div>}
          </div>
        )
      })()}
      {pronta && (
        <div className="aviso">
          <p><strong>{pronta.titulo}</strong> foi enviada para validação. Assim que a moderação conferir a publicação e a autoria, a obra entra no catálogo público.</p>
          <div className="rodape"><button onClick={() => abrir(pronta.id)}>Ver o cadastro</button></div>
        </div>
      )}
      <form onSubmit={enviar}>
        <div className="cat-grade-filtros">
          {campo('titulo', 'Título', { autoFocus: true, maxLength: 220, required: true })}
          {campo('subtitulo', 'Subtítulo', { maxLength: 220 })}
          {campo('autores', 'Autor(es)', { maxLength: 300, required: true, placeholder: 'separe por vírgula' })}
          {campo('editora', 'Editora', { maxLength: 120, placeholder: 'em branco, se for independente' })}
          {campo('colecao', 'Coleção', { maxLength: 120, placeholder: 'a série ou coleção a que pertence' })}
          {campo('isbn', 'ISBN', { maxLength: 20, placeholder: 'informe quando disponível' })}
          {campo('asin', 'ASIN', { maxLength: 20, placeholder: 'informe quando disponível' })}
          {campo('genero', 'Gênero', { maxLength: 80, placeholder: 'terror e suspense…' })}
          {campo('ano', 'Ano de publicação', { type: 'number', min: 0, max: 2100 })}
          {campo('paginas', 'Páginas', { type: 'number', min: 0, max: 9999 })}
          <label>Idioma<select value={f.idioma} onChange={e => setF({ ...f, idioma: e.target.value })}>{IDIOMAS.filter(i => i.id !== 'por').map(i => <option key={i.id} value={i.id}>{i.nome}</option>)}</select></label>
          <label>Formato<select value={f.formato} onChange={e => setF({ ...f, formato: e.target.value })}><option value="fisico">físico</option><option value="digital">digital</option></select></label>
        </div>
        <fieldset className="cat-capa-caixa"><legend>Capa da obra</legend>
          <CampoCapa propria={f.capaPropria} link={f.capa} mudar={v => setF({ ...f, capaPropria: v.propria, capa: v.link })} />
        </fieldset>
        <label>Sinopse<textarea rows={4} maxLength={4000} value={f.sinopse} onChange={e => setF({ ...f, sinopse: e.target.value })} /></label>
        <label>Links de compra (um por linha)<textarea rows={2} maxLength={600} value={f.compra} placeholder="https://" onChange={e => setF({ ...f, compra: e.target.value })} /></label>
        <label>Evidência de publicação / link oficial<input value={f.evidencia} maxLength={400} placeholder="Amazon, editora ou outra plataforma" onChange={e => setF({ ...f, evidencia: e.target.value })} /></label>
        <label className="caixa"><input type="checkbox" checked={f.independente} onChange={e => setF({ ...f, independente: e.target.checked })} /> publicação independente</label>
        <label className="caixa"><input type="checkbox" checked={!f.nacional} onChange={e => setF({ ...f, nacional: !e.target.checked })} /> autor(a) internacional</label>
        <label className="caixa"><input type="checkbox" required checked={f.declaro} onChange={e => setF({ ...f, declaro: e.target.checked })} /> Declaro que a obra foi publicada e que posso fornecer os materiais.</label>
        <div className="rodape"><button className="primario" disabled={ocupado || !f.titulo.trim() || !f.autores.trim() || !f.declaro}>{ocupado ? 'Enviando…' : 'Enviar para validação'}</button></div>
      </form>
    </div>
  )
}

/** O livro do editor que o autor quis publicar: o catálogo explica que só obra publicada entra, e já preenche o cadastro. */
export let doEditor: { titulo: string; autores: string; genero: string } | null = null
export const publicarNoCatalogo = (dados: { titulo: string; autores: string; genero: string }) => { doEditor = dados; location.hash = '#/catalogo/cadastrar' }

type Aba = 'explorar' | 'estante' | 'ranking' | 'cadastrar'
const abaDoEndereco = (): { aba: Aba; obra: string } => {
  const [, , b, c] = location.hash.split('/')
  if (b === 'obra' && c) return { aba: 'explorar', obra: decodeURIComponent(c) }
  return { aba: b === 'estante' || b === 'cadastrar' || b === 'ranking' ? b : 'explorar', obra: '' }
}

export default function Catalogo() {
  const sessao = useApp(s => s.sub.conta?.sessao)
  const ligado = !!STRELLA && EXIGE_CONVITE && !!sessao
  const [{ aba, obra }, setOnde] = useState(abaDoEndereco)
  const [vindoDoEditor] = useState(() => { const d = doEditor; doEditor = null; return d })
  useEffect(() => {
    const mudou = () => setOnde(abaDoEndereco())
    window.addEventListener('hashchange', mudou)
    return () => window.removeEventListener('hashchange', mudou)
  }, [])
  const ir = (a: Aba) => { location.hash = a === 'explorar' ? '#/catalogo' : `#/catalogo/${a}` }
  const abrir = (id: string) => { location.hash = `#/catalogo/obra/${encodeURIComponent(id)}` }

  return (
    <section className="pagina larga catalogo">
      <div className="cabecalho">
        <div>
          <h1>Catálogo literário</h1>
          <p className="sub">Descubra, avalie e compartilhe livros já publicados. A biblioteca pública do Entretramas, aberta a quem escreve e a quem lê.</p>
        </div>
      </div>

      {!ligado ? (
        <div className="bloco"><p>O catálogo literário funciona com a sua conta do Entretramas. {sessao ? 'Ele ainda não foi ligado nesta cópia do app.' : 'Entre na sua conta para explorar, avaliar e guardar livros na estante.'}</p></div>
      ) : (
        <>
          <div className="capa-modelos abas-admin" role="tablist" aria-label="Áreas do catálogo">
            <button role="tab" aria-selected={aba === 'explorar'} className={aba === 'explorar' ? 'ativo' : ''} onClick={() => ir('explorar')}>Explorar livros</button>
            <button role="tab" aria-selected={aba === 'estante'} className={aba === 'estante' ? 'ativo' : ''} onClick={() => ir('estante')}>Minha estante</button>
            <button role="tab" aria-selected={aba === 'ranking'} className={aba === 'ranking' ? 'ativo' : ''} onClick={() => ir('ranking')}>Ranking</button>
            <button role="tab" aria-selected={aba === 'cadastrar'} className={aba === 'cadastrar' ? 'ativo' : ''} onClick={() => ir('cadastrar')}>Cadastrar minha obra</button>
          </div>
          {obra
            ? <PaginaObra key={obra} id={obra} voltar={() => ir('explorar')} abrir={abrir} />
            : aba === 'estante' ? <Estante abrir={abrir} />
            : aba === 'ranking' ? <RankingDoCatalogo abrir={abrir} />
            : aba === 'cadastrar' ? <Cadastrar abrir={abrir} inicial={vindoDoEditor ?? undefined} />
            : <Explorar abrir={abrir} />}
        </>
      )}
    </section>
  )
}

// ---------- Moderação do catálogo (abre no painel de administração) ----------

interface Pendente extends FichaLivro { evidencia: string; porQuem: string; reenvios: number }
interface Autoria { id: string; livro: string; titulo: string; autores: string; nome: string; evidencia: string; criadoEm: number }
interface DenunciaCat { id: string; resenha: string; comentario: string; motivo: string; criadoEm: number; texto: string; obra: string }
interface CorrecaoCat { id: string; livro: string; titulo: string; autores: string; porQuem: string; nota: string; criadoEm: number; campos: { nome: string; de: string; para: string }[] }
interface Moderacao { pendentes: Pendente[]; autorias: Autoria[]; denuncias: DenunciaCat[]; correcoes?: CorrecaoCat[]; numeros: Record<string, number>; feitos?: number; faltam?: number; total?: number; motivo?: string }

/** Validar cadastros e autorias, unificar obras repetidas, corrigir dados e analisar denúncias (RF12). */
export function ModeracaoCatalogo() {
  const [m, setM] = useState<Moderacao | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [recusar, setRecusar] = useState<{ tipo: string; id: string; titulo: string; motivo: string } | null>(null)
  const [unir, setUnir] = useState<{ de: string; para: string } | null>(null)
  /** a ficha bibliográfica em correção, com os campos como estão no formulário */
  const [corrigindo, setCorrigindo] = useState<Pendente | null>(null)

  const agir = async (rota: string, corpo: Record<string, unknown> = {}) => {
    setOcupado(true); setErro('')
    try { setM(await pedir<Moderacao>(rota, corpo)); void buscarAvisos(); return true } catch (e) { setErro((e as Error).message); return false } finally { setOcupado(false) }
  }
  useEffect(() => { void agir('moderar') }, []) // eslint-disable-line react-hooks/exhaustive-deps

  if (erro && !m) return <div className="bloco"><div className="aviso erro" role="alert">{erro}</div></div>
  if (!m) return <div className="bloco"><p className="dica">Carregando o catálogo…</p></div>
  const n = m.numeros
  return (
    <>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      <div className="bloco placar-admin">
        <div><strong>{numero(n.livros ?? 0)}</strong><small>livros no catálogo</small></div>
        <div><strong>{numero(n.obras ?? 0)}</strong><small>obras (edições agrupadas)</small></div>
        <div><strong>{numero(n.notas ?? 0)}</strong><small>avaliações</small></div>
        <div><strong>{numero(n.resenhas ?? 0)}</strong><small>resenhas</small></div>
        <div><strong>{numero(n.leitores ?? 0)}</strong><small>leitores com estante</small></div>
        <div><strong>{numero(n.autores ?? 0)}</strong><small>autorias vinculadas</small></div>
        <div><strong>{numero(n.revalidar ?? 0)}</strong><small>aguardando revalidação</small></div>
        <div><strong>{numero(n.recusados ?? 0)}</strong><small>recusados ou em correção</small></div>
        <div><strong>{numero(n.buscasComResultado ?? 0)}</strong><small>buscas com resultado (30 dias)</small></div>
        <div><strong>{numero(n.buscasSemResultado ?? 0)}</strong><small>buscas sem resultado (30 dias)</small></div>
      </div>

      <div className="bloco">
        <h3>Cadastros aguardando validação ({m.pendentes.length})</h3>
        <p className="dica">A fila junta os cadastros novos e os que voltaram corrigidos pelo responsável. Recusar pede sempre um motivo: é por ele que o autor sabe o que precisa ajustar.</p>
        {!m.pendentes.length && <p className="dica">Nenhum cadastro manual na fila.</p>}
        <ul className="cat-moderacao">{m.pendentes.map(l => (
          <li key={l.id}>
            <Capa livro={l} altura={96} />
            <div>
              <strong>{l.titulo}</strong>
              <small>{[l.autores, l.editora || (l.independente ? 'publicação independente' : ''), l.ano || null, l.isbn ? 'ISBN ' + l.isbn : null, l.asin ? 'ASIN ' + l.asin : null].filter(Boolean).join(' · ')}</small>
              <small className="dica">cadastrada por {l.porQuem} · {haQuanto(l.criadoEm)}</small>
              {l.estado === 'revalidar' && <small><span className="etiqueta">Aguardando revalidação</span> {l.reenvios ? `${l.reenvios}º reenvio` : 'corrigida pelo responsável'}{l.motivo ? ` · recusa anterior: ${l.motivo}` : ''}</small>}
              {l.evidencia && <small>Evidência: <a href={l.evidencia} target="_blank" rel="noreferrer noopener">{l.evidencia.slice(0, 70)}</a></small>}
            </div>
            <div className="acoes">
              <button className="primario" disabled={ocupado} onClick={() => agir('decidir', { tipo: 'livro', id: l.id, ok: true })}>Publicar</button>
              <button className="perigo" disabled={ocupado} onClick={() => setRecusar({ tipo: 'livro', id: l.id, titulo: l.titulo, motivo: '' })}>Recusar</button>
              <button disabled={ocupado} onClick={() => setCorrigindo(l)}>Corrigir dados</button>
              <button disabled={ocupado} onClick={() => setUnir({ de: l.id, para: '' })}>Unificar com outra</button>
            </div>
          </li>))}</ul>
      </div>

      <div className="bloco">
        <h3>Vinculações de autoria ({m.autorias.length})</h3>
        <p className="dica">A vinculação é validada antes de valer: depois de aceita, a pessoa passa a constar como autor(a) da obra e deixa de poder avaliá-la por estrelas.</p>
        {!m.autorias.length && <p className="dica">Nenhum pedido aguardando.</p>}
        <ul className="cat-moderacao">{m.autorias.map(a => (
          <li key={a.id}>
            <div>
              <strong>{a.nome}</strong>
              <small>pede a autoria de <strong>{a.titulo}</strong>{a.autores ? ` (creditada a ${a.autores})` : ''}</small>
              <small className="dica">{haQuanto(a.criadoEm)}</small>
              {a.evidencia && <small>Evidência: <a href={a.evidencia} target="_blank" rel="noreferrer noopener">{a.evidencia.slice(0, 70)}</a></small>}
            </div>
            <div className="acoes">
              <button className="primario" disabled={ocupado} onClick={() => agir('decidir', { tipo: 'autoria', id: a.id, ok: true })}>Aceitar</button>
              <button className="perigo" disabled={ocupado} onClick={() => setRecusar({ tipo: 'autoria', id: a.id, titulo: a.titulo, motivo: '' })}>Recusar</button>
            </div>
          </li>))}</ul>
      </div>

      <div className="bloco">
        <h3>Correções pedidas ({m.correcoes?.length ?? 0})</h3>
        <p className="dica">Quem assina ou cadastrou uma obra publicada propõe o conserto; aceitar troca a ficha pública na hora. Recusar pede um motivo, que vai no aviso à pessoa.</p>
        {!m.correcoes?.length && <p className="dica">Nenhum pedido aguardando.</p>}
        <ul className="cat-moderacao">{m.correcoes?.map(c => (
          <li key={c.id}>
            <div>
              <strong><a href={`#/catalogo/obra/${encodeURIComponent(c.livro)}`}>{c.titulo}</a></strong>
              <small className="dica">pedida por {c.porQuem} · {haQuanto(c.criadoEm)}</small>
              <dl className="cat-antes-depois">{c.campos.map(x => <div key={x.nome}><dt>{x.nome}</dt><dd><del>{x.de || 'em branco'}</del> <ins>{x.para || 'em branco'}</ins></dd></div>)}</dl>
              {c.nota && <small>Recado: {c.nota}</small>}
            </div>
            <div className="acoes">
              <button className="primario" disabled={ocupado} onClick={() => agir('decidir', { tipo: 'correcao', id: c.id, ok: true })}>Aplicar</button>
              <button className="perigo" disabled={ocupado} onClick={() => setRecusar({ tipo: 'correcao', id: c.id, titulo: c.titulo, motivo: '' })}>Recusar</button>
            </div>
          </li>))}</ul>
      </div>

      <div className="bloco">
        <h3>Denúncias ({m.denuncias.length})</h3>
        {!m.denuncias.length && <p className="dica">Nenhuma denúncia aguardando análise.</p>}
        <ul className="cat-moderacao">{m.denuncias.map(d => (
          <li key={d.id}>
            <div>
              <strong>{d.comentario ? 'Comentário' : 'Resenha'}{d.obra ? ` em ${d.obra}` : ''}</strong>
              <small className="dica">{haQuanto(d.criadoEm)}</small>
              {d.texto ? <p className="cat-texto">{d.texto.length > 600 ? d.texto.slice(0, 600) + '…' : d.texto}</p> : <small className="dica">(o conteúdo já foi removido)</small>}
              {d.motivo && <small>Motivo informado: {d.motivo}</small>}
            </div>
            <div className="acoes">
              <button disabled={ocupado} title="O conteúdo fica no ar e a denúncia sai da lista" onClick={() => agir('decidir', { tipo: 'denuncia', id: d.id, ok: false })}>Manter o conteúdo</button>
              <button className="perigo" disabled={ocupado} onClick={async () => { if (await confirmar('Remover este conteúdo do catálogo? Não tem volta.', 'Remover')) void agir('decidir', { tipo: 'denuncia', id: d.id, ok: true }) }}>Remover</button>
            </div>
          </li>))}</ul>
      </div>

      {/* o índice do sentido: preenchido a pedido, por rodadas, porque cada obra custa duas chamadas de IA */}
      <div className="bloco">
        <h3>Índice da busca pelo sentido</h3>
        <p className="dica">
          A busca pelo sentido acha a obra pelo que ela é, e não pelas palavras digitadas. Para isso cada obra publicada
          precisa estar no índice. Só entram título, autoria, gênero, coleção, editora, ano e sinopse: manuscrito, capítulo
          e ficha de personagem não são lidos (RN04). Uma rodada vetoriza até doze obras; repita até não faltar nenhuma.
        </p>
        {m.faltam != null && <p className="dica" role="status">{m.feitos ? `${m.feitos} ${m.feitos === 1 ? 'obra entrou' : 'obras entraram'} no índice nesta rodada. ` : 'Nada entrou nesta rodada. '}{m.faltam ? `Ainda faltam ${m.faltam} de ${m.total}.` : `O índice está completo: ${m.total} ${m.total === 1 ? 'obra' : 'obras'}.`}</p>}
        {/* “nada entrou” descreve igualmente uma chave recusada, uma cota estourada e um modelo fora do ar, que são
            três consertos diferentes: quando a rodada falha inteira, o serviço conta qual dos três foi */}
        {!!m.motivo && <p className="aviso" role="alert">A IA recusou o pedido: <code>{m.motivo}</code></p>}
        <div className="rodape"><button disabled={ocupado} onClick={() => agir('vetorizar')}>{ocupado ? 'Vetorizando…' : 'Preencher o índice'}</button></div>
      </div>

      <div className="rodape"><button disabled={ocupado} onClick={() => agir('moderar')}>Atualizar</button></div>

      {recusar && (
        <Modal titulo={recusar.tipo === 'livro' ? 'Recusar cadastro' : recusar.tipo === 'autoria' ? 'Recusar autoria' : 'Recusar correção'} onClose={() => setRecusar(null)}>
          {recusar.tipo === 'livro'
            ? <p>Recusar o cadastro de <strong>{recusar.titulo}</strong>? A obra não entra no catálogo público, mas a recusa não é definitiva: o responsável vê o motivo, corrige o cadastro e pode reenviá-lo para nova análise.</p>
            : recusar.tipo === 'autoria'
              ? <p>Recusar o pedido de autoria de <strong>{recusar.titulo}</strong>? A pessoa recebe um aviso e pode pedir de novo com outra prova.</p>
              : <p>Recusar a correção de <strong>{recusar.titulo}</strong>? A ficha continua como está, e a pessoa pode ajustar o pedido.</p>}
          {erro && <div className="aviso erro" role="alert">{erro}</div>}
          <label>Motivo<textarea autoFocus rows={3} maxLength={300} value={recusar.motivo} onChange={e => setRecusar({ ...recusar, motivo: e.target.value })} placeholder={recusar.tipo === 'livro' ? 'ex.: a obra não possui uma imagem de capa' : recusar.tipo === 'autoria' ? 'ex.: o link não mostra quem assina a obra' : 'ex.: o ISBN informado é de outra edição'} /></label>
          <p className="dica">{recusar.tipo === 'autoria' ? 'O motivo é opcional, mas ajuda a pessoa a trazer a prova certa.' : 'O motivo é obrigatório e vai no aviso à pessoa.'}</p>
          <div className="rodape">
            <button onClick={() => setRecusar(null)}>Cancelar</button>
            <button className="perigo" disabled={ocupado || (recusar.tipo !== 'autoria' && !recusar.motivo.trim())} onClick={() => void agir('decidir', { tipo: recusar.tipo, id: recusar.id, ok: false, motivo: recusar.motivo.trim() }).then(ok => { if (ok) setRecusar(null) })}>Recusar</button>
          </div>
        </Modal>
      )}

      {corrigindo && <QuadroCorrecao livro={corrigindo} ocupado={ocupado} fechar={() => setCorrigindo(null)} guardar={c => void agir('corrigir', c).then(() => setCorrigindo(null))} />}

      {unir && (
        <Modal titulo="Unificar obras" onClose={() => setUnir(null)}>
          <p>Informe o código do livro que fica com a obra. As duas edições passam a compartilhar a mesma página de avaliação; as capas, os ISBNs e as demais características de cada edição continuam separadas.</p>
          <label>Código do livro que fica<input autoFocus value={unir.para} maxLength={60} placeholder="cole o código da obra que permanece" onChange={e => setUnir({ ...unir, para: e.target.value })} /></label>
          <p className="dica">As notas repetidas da mesma pessoa são descartadas, para que ninguém fique com duas avaliações da mesma obra.</p>
          <div className="rodape">
            <button onClick={() => setUnir(null)}>Cancelar</button>
            <button className="primario" disabled={ocupado || !unir.para.trim()} onClick={() => void agir('unificar', { de: unir.de, para: unir.para.trim() }).then(() => setUnir(null))}>Unificar</button>
          </div>
        </Modal>
      )}
    </>
  )
}

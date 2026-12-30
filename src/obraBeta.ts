// A obra diagramada na sala de leitores beta. Do lado do autor, congela a versão: as páginas são medidas uma vez, com as
// fontes que o leitor vai ter, e o resultado sobe pronto. Do lado de quem lê, monta de novo as mesmas páginas com o mesmo
// motor da prévia do autor (medir.ts); nada é diagramado outra vez.
import { sumarioPara, type Bloco, type CapituloBeta, type DesenhoBeta, type FolhaBeta, type MedidaBeta } from './betaRegras'
import { pedirBeta, pedirLeitura, tituloNaSala, type CapituloLido, type DesenhoLido, type SalaAberta } from './beta'
import { fontesNoTexto, htmlSumario, medirLivro, montar, type Medida } from './medir'
import { conferirMapa, letraDoMapa, margemDoMapa, soVisivel } from './mapaPagina'
import { arteDoAutor, conhecerArtes, ilusDe, completar, comVersos, familia, geoDe, nomeFonte, numeroCap, PAGINA_PADRAO, paginaDe } from './pagina'
import { paginar } from './paginar'
import { EMBUTIDAS, EQUIVALENTES, FAMILIA_PADRAO } from './pdf'
import { faixasDe, mapear } from './textoDoDom'
import type { IlusAbertura, Capitulo, Livro, Pagina } from './types'

// ---------- fontes ----------
const daCasa = /^(literata|eb garamond|cormorant garamond)$/
const VARIANTES = [['n', '400', 'normal', ''], ['b', '700', 'normal', ' Bold'], ['i', '400', 'italic', ' Italic'], ['bi', '700', 'italic', ' Bold Italic']] as const
const registradas = new Map<string, FontFace[]>()
function fontesDaObra(l: Livro) {
  const pg = paginaDe(l)
  return [...new Set([pg.fonte, pg.tituloFonte === 'texto' ? '' : pg.tituloFonte ?? '', ...l.capitulos.map(c => c.tit?.fonte ?? ''), ...fontesNoTexto(l)].map(f => nomeFonte(f)).filter(Boolean))]
}
/**
 * Deixa prontas as fontes da obra, ou diz que não deu. A que é do Windows ou do Word e não pode ser distribuída sai com a do
 * computador, se ele a tiver, ou com a gêmea livre de mesmas larguras: a linha quebra no mesmo lugar nos dois casos.
 */
export async function fontesProntasDe(l: Livro) {
  const nomes = [...fontesDaObra(l), 'Cormorant Garamond']
  if (l.capitulos.some(c => c.mapa)) await letraDoMapa()
  await Promise.all(nomes.map(async nome => {
    const k = nome.toLowerCase(), arq = EMBUTIDAS[k] ?? EMBUTIDAS[EQUIVALENTES[k] ?? '']
    const registrar = () => {
      registradas.get(k)?.forEach(f => document.fonts.delete(f))
      const fs = VARIANTES.map(([v, weight, style, sufixo]) => new FontFace(nome, `${EMBUTIDAS[k] ? '' : `local("${nome}${sufixo}"), `}url("${arq[v]}")`, { weight, style }))
      fs.forEach(f => document.fonts.add(f)); registradas.set(k, fs)
      return Promise.all(fs.map(f => f.load()))
    }
    if (!arq) return
    try {
      if (daCasa.test(k)) await Promise.all(['400', '700', 'italic 400'].map(v => document.fonts.load(`${v} 16px "${nome}"`)))
      else if (!registradas.get(k)?.every(f => f.status === 'loaded')) await registrar()
    } catch {
      // a da casa que falhou uma vez não é pedida de novo pelo navegador: vai por fora
      try { await registrar() } catch { throw new Error(`A fonte ${nome}, usada nas páginas, não carregou. Verifique a internet e tente de novo.`) }
    }
  }))
  await document.fonts.ready
}
/** A que entra no lugar de uma fonte que não temos como mandar. */
const NOME_DA_CASA: Record<string, string> = { tinos: 'Tinos', arimo: 'Arimo', cousine: 'Cousine' }
const substituta = (f: string) => { const g = familia(f); return NOME_DA_CASA[FAMILIA_PADRAO[g.endsWith('sans-serif') ? 'sans' : g.endsWith('monospace') ? 'mono' : 'serif']] }
const viaja = (f: string) => { const k = f.toLowerCase(); return !!(EMBUTIDAS[k] ?? EQUIVALENTES[k]) }

// ---------- figuras ----------
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('')
const digital = async (t: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(t)))
const LARGURA = 1600
const abrir = async (src: string) => { const im = new Image(); im.src = src; await im.decode(); return im }
/** as figuras já abertas ficam à mão: assim o navegador as desenha na hora, e a página é medida com o tamanho certo delas */
const abertas = new Map<string, HTMLImageElement>()
async function deixarPronta(src: string) { if (!abertas.has(src)) { if (abertas.size > 200) abertas.clear(); abertas.set(src, await abrir(src)) } }
async function comoDados(src: string): Promise<string> {
  if (src.startsWith('data:')) return src
  const b = await (await fetch(src)).blob()
  return new Promise((ok, erro) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => erro(l.error); l.readAsDataURL(b) })
}
/** A figura no tamanho que uma tela aproveita. Só a largura em pontos diminui: na página ela ocupa o mesmo lugar. */
async function reduzir(src: string): Promise<string> {
  const d = await comoDados(src)
  if (/^data:image\/(svg|gif)/i.test(d) || d.length < 300_000) return d
  const im = await abrir(d), k = Math.min(1, LARGURA / im.naturalWidth), c = document.createElement('canvas')
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k)
  const g = c.getContext('2d')
  if (!g) return d
  g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, c.width, c.height)
  const novo = c.toDataURL('image/webp', .9)
  return novo.length < d.length ? novo : d
}

// ---------- do lado do autor: a versão congelada ----------
export interface ObraCongelada { capitulos: CapituloBeta[]; desenho: DesenhoBeta; medidas: MedidaBeta[]; imagens: Record<string, string>; avisos: string[] }
const noHtml = (html: string, fn: (d: Document) => void) => { const d = new DOMParser().parseFromString(html, 'text/html'); fn(d); return d.body.innerHTML }

/** Prepara os capítulos escolhidos (nulo = todos) como estão agora no manuscrito. O manuscrito não muda. */
export async function congelarObra(original: Livro, escolhidos: string[] | null, passo: (t: string) => void = () => {}): Promise<ObraCongelada> {
  const avisos: string[] = [], trocadas: DesenhoBeta['trocadas'] = [], livro = structuredClone({ ...original, fichas: [], cenas: [], relacoes: [], imagens: [], capa: undefined }) as Livro
  const pode = (id: string) => !escolhidos || escolhidos.includes(id), pg = completar(livro.pagina)
  livro.pagina = pg
  passo('Preparando as fontes e as imagens…')
  for (const f of fontesDaObra(livro)) if (!viaja(f)) trocadas.push([f, substituta(f)])
  const troca = (f: string | undefined) => trocadas.find(([de]) => de === nomeFonte(f))?.[1]
  pg.fonte = troca(pg.fonte) ?? pg.fonte; if (pg.tituloFonte) pg.tituloFonte = troca(pg.tituloFonte) ?? pg.tituloFonte
  if (trocadas.length) avisos.push(`${trocadas.map(([de, para]) => `A fonte ${de} não pode ser enviada: na sala, o texto sai em ${para}`).join('. ')}. As quebras de linha podem mudar em relação à sua tela.`)
  let semImagem = 0
  for (const c of livro.capitulos) {
    if (c.tit?.fonte) c.tit.fonte = troca(c.tit.fonte) ?? c.tit.fonte
    if (trocadas.length && /font-family/.test(c.html)) c.html = noHtml(c.html, d => d.querySelectorAll<HTMLElement>('[style*=font-family]').forEach(e => { const p = troca(e.style.fontFamily); if (p) e.style.fontFamily = familia(p) }))
    if (!/<img\b/i.test(c.html)) continue
    const d = new DOMParser().parseFromString(c.html, 'text/html')
    for (const im of d.querySelectorAll('img')) try { const s = await reduzir(im.getAttribute('src') ?? ''); await deixarPronta(s); im.setAttribute('src', s) } catch { im.removeAttribute('src'); if (pode(c.id)) semImagem++ }
    c.html = d.body.innerHTML
  }
  // a ilustração de abertura é resolvida capítulo a capítulo: a do livro não segue no desenho comum, que todos os leitores
  // recebem. A imagem do autor passa a ter o nome que a sala dá às figuras.
  for (const c of livro.capitulos) {
    const i = ilusDe(pg, c), sua = i && arteDoAutor(i.arte)
    c.ilus = i && { ...i }
    if (sua) try { const src = await reduzir(sua.src), id = await digital(src); await deixarPronta(src); conhecerArtes([{ ...sua, id, src }]); c.ilus!.arte = 'm:' + id } catch { c.ilus = null; if (pode(c.id)) semImagem++ }
  }
  delete pg.abertura.ilus
  if (semImagem) avisos.push(semImagem === 1 ? 'Uma imagem não pôde ser lida e não vai aparecer na sala. Troque-a no manuscrito por um arquivo do seu computador.' : `${semImagem} imagens não puderam ser lidas e não vão aparecer na sala. Troque-as no manuscrito por arquivos do seu computador.`)
  if (pg.abertura.emblema) try { pg.abertura.emblema = await reduzir(pg.abertura.emblema); await deixarPronta(pg.abertura.emblema) } catch { pg.abertura.emblema = undefined }
  // o mapa vai em vetor, só com o que está à vista, e com a margem já resolvida: o perfil de impressão não segue com a obra
  for (const c of livro.capitulos) if (c.mapa) { const m = margemDoMapa(c.mapa, original); c.mapa = { ...soVisivel(c.mapa), de: '' }; if (m !== null) c.mapa.margem = m }
  await fontesProntasDe(livro)
  passo('Compondo as páginas…')
  const medida = (await medirLivro(livro, () => true, true))!
  const inteira = livro.capitulos.every(c => pode(c.id)), capitulos: CapituloBeta[] = [], medidas: MedidaBeta[] = [], imagens: Record<string, string> = {}
  for (let i = 0; i < livro.capitulos.length; i++) {
    const c = livro.capitulos[i], med = medida.caps[i]
    // o índice remissivo cita a obra inteira: só vai quando ela vai inteira
    if (!pode(c.id) || (c.peca === 'indice' && !inteira)) continue
    let html = c.peca === 'sumario' ? htmlSumario(livro, pg, medida.caps, true) : med.html ?? c.html
    const { raiz, desmontar } = montar({ ...c, html }, pg)
    let blocos: Bloco[]
    try { blocos = mapear(raiz).map(v => v.bloco) } finally { desmontar() }
    if (c.peca === 'sumario') ({ html, blocos } = sumarioPara({ html, blocos }, pode))
    const imgs: string[] = []
    if (/<img\b/i.test(html)) {
      const d = new DOMParser().parseFromString(html, 'text/html')
      for (const im of d.querySelectorAll('img')) { const s = im.getAttribute('src'); if (!s) continue; const id = await digital(s); imagens[id] = s; if (!imgs.includes(id)) imgs.push(id); im.removeAttribute('src'); im.setAttribute('data-img', id) }
      html = d.body.innerHTML
    }
    const sua = c.ilus && arteDoAutor(c.ilus.arte)
    if (sua) { imagens[sua.id] = sua.src; if (!imgs.includes(sua.id)) imgs.push(sua.id) }
    const lugar = { numero: numeroCap(livro, c.id), pagina: med.pagina, paginas: med.paginas, inicio: med.inicio, branca: med.branca }
    const folha: FolhaBeta = { html, titulo: c.titulo, sub: c.sub ?? '', avulsa: !!c.avulsa, peca: c.peca ?? '', secao: c.secao ?? '', tit: c.ilus || c.mapa ? { ...c.tit, ...(c.ilus ? { ilus: c.ilus } : {}), ...(c.mapa ? { mapa: c.mapa } : {}) } as unknown as Capitulo['tit'] : c.tit, // vai junto da formatação do título, que o serviço guarda como veio
      coresTit: c.coresTit, coresSub: c.coresSub, imgs, ...lugar }
    capitulos.push({ id: c.id, titulo: tituloNaSala(original, original.capitulos[i]), sub: c.sub ?? '', blocos, folha }); medidas.push({ id: c.id, ...lugar })
  }
  // as chaves de cor levam o nome do capítulo: as dos que não vão ficam aqui
  const cores = Object.fromEntries(Object.entries(livro.cores ?? {}).filter(([k]) => k === 'l' || capitulos.some(c => k === 'c:' + c.id || k.startsWith(`p:${c.id}:`))))
  return { capitulos, desenho: { pagina: pg as unknown as Record<string, unknown>, cores: cores as Record<string, unknown>, titulo: livro.titulo, autor: livro.autor, total: medida.total, trocadas }, medidas, imagens, avisos }
}

/** Sobe as figuras que a sala ainda não tem, em pedidos pequenos. */
async function subirImagens(id: string, o: ObraCongelada, passo: (t: string) => void) {
  const ids = Object.keys(o.imagens)
  if (!ids.length) return
  const { faltam } = await pedirBeta<{ faltam: string[] }>('imagens', { id, ids })
  let lote: Record<string, string> = {}, peso = 0, feitas = 0
  const mandar = async () => { const n = Object.keys(lote).length; if (!n) return; passo(`Enviando as imagens (${feitas + n} de ${faltam.length})…`); await pedirBeta('imagens', { id, imagens: lote }); feitas += n; lote = {}; peso = 0 }
  for (const i of faltam) { if (peso && peso + o.imagens[i].length > 3_000_000) await mandar(); lote[i] = o.imagens[i]; peso += o.imagens[i].length }
  await mandar()
}
export async function criarSala(corpo: object, o: ObraCongelada, passo: (t: string) => void): Promise<SalaAberta> {
  passo('Criando a sala…')
  const r = await pedirBeta('criar', { ...corpo, capitulos: o.capitulos, desenho: o.desenho })
  // sem as figuras a sala não serve: desfaz-se o que acabou de nascer, para o autor tentar de novo do começo
  try { await subirImagens(r.sala.id, o, passo) } catch (e) { await pedirBeta('excluir', { id: r.sala.id, confirmo: true }).catch(() => {}); throw e }
  return r
}
export async function mandarVersao(rota: 'versao' | 'diagramar', id: string, corpo: object, o: ObraCongelada, passo: (t: string) => void): Promise<SalaAberta> {
  await subirImagens(id, o, passo)
  passo('Enviando as páginas…')
  return pedirBeta(rota, { id, ...corpo, capitulos: o.capitulos, desenho: o.desenho })
}

// ---------- do lado de quem lê ----------
const TAGS = new Set('P H1 H2 H3 H4 H5 H6 BLOCKQUOTE UL OL LI DIV SPAN STRONG B EM I U S STRIKE DEL SUB SUP BR HR TABLE TBODY THEAD TR TD TH MARK CODE PRE IMG'.split(' '))
const perigoso = (v: string) => /url\s*\(|image-set|expression|javascript:|@import|\\|[<>]/i.test(v)
/**
 * O HTML vem de outra pessoa, e a página do leitor guarda a chave dele: só passam as marcas do editor, sem endereço nenhum
 * que faça o navegador buscar algo fora. As figuras entram pela impressão digital, já conferidas pelo serviço.
 */
export function limparHtml(html: string, imagem: (id: string) => string | undefined): string {
  const d = new DOMParser().parseFromString(html, 'text/html')
  for (const e of [...d.body.querySelectorAll('*')]) {
    if (!TAGS.has(e.tagName)) { if (/^(SCRIPT|STYLE|IFRAME|OBJECT|EMBED|TEMPLATE|NOSCRIPT|SVG|MATH|TITLE|TEXTAREA|LINK|META|BASE)$/i.test(e.tagName)) e.remove(); else e.replaceWith(...e.childNodes); continue }
    const id = e.tagName === 'IMG' ? e.getAttribute('data-img') : null
    for (const a of [...e.attributes]) {
      const ok = a.name === 'style' ? !perigoso(a.value) && !/position\s*:\s*(fixed|sticky)/i.test(a.value) : a.name === 'class' ? /^(cx-[\w-]+\s*)+$/.test(a.value) : /^(data-[\w-]+|colspan|rowspan|start|width|height|alt|lang|dir)$/.test(a.name)
      if (!ok) e.removeAttribute(a.name)
    }
    const src = id && imagem(id)
    if (src && /^data:image\//.test(src)) e.setAttribute('src', src)
  }
  return d.body.innerHTML
}
/** Só entra o que tem o mesmo feitio do padrão: um número onde se espera número, um texto sem endereço onde se espera texto. */
function conferirPagina(v: Record<string, unknown>): Pagina {
  const igual = (molde: Record<string, unknown>, x: Record<string, unknown>) => Object.fromEntries(Object.entries(x).filter(([k, y]) => {
    const m = molde[k]
    if (typeof y === 'number') return Number.isFinite(y) && (m === undefined || typeof m === 'number' || k === 'capitular')
    if (typeof y === 'boolean') return m === undefined || typeof m === 'boolean'
    if (typeof y === 'string') return (m === undefined || typeof m === 'string') && (k === 'emblema' ? /^data:image\//.test(y) : y.length < 200 && !perigoso(y))
    return false
  }))
  const sub = (k: 'abertura' | 'num' | 'cabecalho') => igual(PAGINA_PADRAO[k] as unknown as Record<string, unknown>, (v[k] && typeof v[k] === 'object' ? v[k] : {}) as Record<string, unknown>)
  return completar({ ...igual(PAGINA_PADRAO as unknown as Record<string, unknown>, v), abertura: sub('abertura'), num: sub('num'), cabecalho: sub('cabecalho') } as unknown as Partial<Pagina>)
}
const cor = (v: unknown) => typeof v === 'string' && /^(#[0-9a-f]{3,8}|rgba?\([\d.,\s]+\)|)$/i.test(v)
const conferirCores = (v: Record<string, unknown>) => Object.fromEntries(Object.entries(v).flatMap(([k, x]) => (x && typeof x === 'object' ? [[k, Object.fromEntries(Object.entries(x).filter(([, y]) => cor(y)))]] : []))) as Livro['cores']
const conferirFaixas = (v: unknown) => (Array.isArray(v) ? v.filter(f => f && typeof f === 'object' && Object.values(f).every(y => typeof y === 'number' || cor(y))) : undefined) as Capitulo['coresTit']
const conferirTit = (v: unknown) => (v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).filter(([, y]) => typeof y === 'number' || typeof y === 'boolean' || (typeof y === 'string' && y.length < 100 && !perigoso(y)))) : undefined) as Capitulo['tit']

const conferirIlus = (t: unknown, imagem: (id: string) => string | undefined): IlusAbertura | null => {
  const v = (t && typeof t === 'object' ? (t as Record<string, unknown>).ilus : null) as Record<string, unknown> | null
  const n = (x: unknown, min: number, max: number) => typeof x === 'number' && x >= min && x <= max
  if (!v || typeof v !== 'object' || typeof v.arte !== 'string' || !n(v.largura, 1, 100) || !n(v.espaco, 0, 200) || !n(v.prop, 0.01, 20)) return null
  if (v.arte.startsWith('m:')) { const id = v.arte.slice(2), src = imagem(id); if (!src || !/^data:image\//.test(src)) return null; conhecerArtes([{ id, nome: '', src, w: 0, h: 0 }]) }
  return { arte: v.arte, largura: v.largura as number, espaco: v.espaco as number, prop: v.prop as number, alinha: v.alinha === 'esq' || v.alinha === 'dir' ? v.alinha : 'centro' }
}

/** De onde vêm as partes da obra: do serviço, para quem lê e para o autor na sala; ou da memória, na prévia antes de enviar. */
export interface FonteDaObra { desenho(): Promise<DesenhoLido>; capitulo(id: string): Promise<CapituloLido>; imagem(cap: string, img: string): Promise<string> }
export const fonteCongelada = (o: ObraCongelada): FonteDaObra => ({
  desenho: async () => ({ desenho: o.desenho, medidas: o.medidas }),
  capitulo: async id => { const c = o.capitulos.find(x => x.id === id)!; return { ...c, versao: 0, folha: c.folha! } },
  imagem: async (_cap, img) => o.imagens[img],
})
export const fonteDoLeitor = (codigo: string, versao: number): FonteDaObra => ({
  desenho: () => pedirLeitura<DesenhoLido>(codigo, 'desenho', { versao }), capitulo: cap => pedirLeitura<CapituloLido>(codigo, 'capitulo', { versao, cap }),
  imagem: async (cap, img) => (await pedirLeitura<{ dados: string }>(codigo, 'imagem', { versao, cap, img })).dados,
})
export const fonteDoAutor = (id: string, versao: number): FonteDaObra => ({
  desenho: () => pedirBeta<DesenhoLido>('desenho', { id, versao }), capitulo: cap => pedirBeta<CapituloLido>('capitulo', { id, versao, cap }),
  imagem: async (_cap, img) => (await pedirBeta<{ dados: string }>('imagem', { id, img })).dados,
})

/** A obra aberta: guarda o que já chegou e entrega o livro como o motor de páginas o espera, só com o que esta pessoa pode ler. */
export class ObraAberta {
  private caps = new Map<string, Promise<CapituloLido>>()
  private figuras = new Map<string, Promise<string>>()
  private prontos = new Map<string, Promise<Capitulo>>()
  readonly medida: Medida
  readonly pagina: Pagina
  /** as páginas que existem para esta pessoa, em ordem, com as brancas que o autor deixou antes de um capítulo */
  readonly paginas: number[]
  private livro: Livro
  constructor(private fonte: FonteDaObra, readonly desenho: DesenhoBeta, readonly medidas: MedidaBeta[]) {
    this.pagina = conferirPagina(desenho.pagina)
    this.medida = { caps: medidas.map(m => ({ pagina: m.pagina, paginas: m.paginas, inicio: m.inicio, branca: m.branca, numero: m.numero })), total: desenho.total }
    this.paginas = [...new Set(medidas.flatMap(m => [...(m.branca && m.pagina > 1 ? [m.pagina - 1] : []), ...Array.from({ length: m.paginas }, (_, i) => m.pagina + i)]))].sort((a, b) => a - b)
    this.livro = { id: 'leitura', titulo: desenho.titulo, autor: desenho.autor, genero: '', cor: '', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [], pagina: this.pagina, cores: conferirCores(desenho.cores), capitulos: medidas.map(m => ({ id: m.id, titulo: '', html: '' })) }
  }
  /** Um pedido que falhou não fica guardado: tentar de novo pede de novo. */
  private guardar<T>(m: Map<string, Promise<T>>, k: string, fn: () => Promise<T>) { let p = m.get(k); if (!p) { p = fn(); m.set(k, p); p.catch(() => m.delete(k)) } return p }
  texto = (id: string) => this.guardar(this.caps, id, () => this.fonte.capitulo(id))
  private pronto = (id: string) => this.guardar(this.prontos, id, async () => {
    const c = await this.texto(id), f = c.folha
    if (!f) throw new Error('Este capítulo não tem a diagramação do autor.')
    const imgs = new Map(await Promise.all(f.imgs.map(async i => { const s = await this.guardar(this.figuras, i, () => this.fonte.imagem(id, i)); return [i, s] as const })))
    const mapa = f.peca === 'mapa' ? conferirMapa((f.tit as { mapa?: unknown } | undefined)?.mapa) : null
    for (const s of imgs.values()) await deixarPronta(s).catch(() => { throw new Error('Uma imagem desta página não abriu. Tente de novo.') })
    return { id, html: limparHtml(f.html, i => imgs.get(i)), titulo: f.titulo, sub: f.sub || undefined, avulsa: f.avulsa || undefined, peca: (f.peca || undefined) as Capitulo['peca'], ...(mapa ? { mapa } : {}), secao: (f.secao || undefined) as Capitulo['secao'], tit: conferirTit(f.tit), ilus: conferirIlus(f.tit, i => imgs.get(i)), coresTit: conferirFaixas(f.coresTit), coresSub: conferirFaixas(f.coresSub) }
  })
  /** O livro com os capítulos pedidos já dentro, as fontes e as figuras deles prontas. */
  async com(ids: string[]): Promise<Livro> {
    const cs = await Promise.all(ids.map(this.pronto))
    for (const c of cs) this.livro.capitulos[this.medidas.findIndex(m => m.id === c.id)] = c
    if (this.pagina.abertura.emblema) await deixarPronta(this.pagina.abertura.emblema).catch(() => {})
    await fontesProntasDe({ ...this.livro, capitulos: cs })
    return this.livro
  }
  capsDaPagina = (p: number) => this.medidas.filter(m => p >= m.pagina && p < m.pagina + m.paginas).map(m => m.id)
  /** A página em que cai uma letra do capítulo, e a que altura dela: é para lá que a tela rola, mesmo antes de a página ser desenhada. */
  async ondeEsta(cap: string, bloco: number, letra: number): Promise<{ pagina: number; y: number } | null> {
    const i = this.medidas.findIndex(m => m.id === cap), m = this.medidas[i]
    if (!m) return null
    if (!bloco && !letra) return { pagina: m.pagina, y: 0 }
    const c = (await this.com([cap])).capitulos[i], pg = this.pagina, g = geoDe(pg), { raiz, desmontar } = montar(c, pg, m.numero)
    try {
      const { tops } = paginar(raiz, g.util, m.inicio, pg.viuvas, comVersos(pg, c)), v = mapear(raiz)[bloco], r = v && faixasDe(v, letra, letra + 1)[0]
      if (!r) return { pagina: m.pagina, y: 0 }
      const y = r.getBoundingClientRect().top - raiz.getBoundingClientRect().top
      let k = 0
      while (k + 1 < tops.length && tops[k + 1] <= y + 2) k++
      return { pagina: m.pagina + k, y: g.sup + y - tops[k] }
    } finally { desmontar() }
  }
  static async abrir(fonte: FonteDaObra) { const { desenho, medidas } = await fonte.desenho(); return desenho && medidas.length ? new ObraAberta(fonte, desenho, medidas) : null }
}

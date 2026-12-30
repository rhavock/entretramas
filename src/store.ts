import { create } from 'zustand'
import { del, get, getMany, set, setMany } from 'idb-keyval'
import { completar } from './pagina'
import type { Assinatura, Config, Inspiracao, Livro, Portal } from './types'
import { novaAssinatura } from './planos'
import { apagarVersoes, guardarVersao, vigiarPartes } from './historico'
import { artesDoLivro } from './artes'
import { acompanhar } from './faixasCor'
import { baseDe, juntar as unir } from './unir'

const CHAVE = 'entretramas:estado'
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

interface Estado {
  pronto: boolean
  /** por que a estante guardada não abriu, quando não abriu */
  falhaAbrir: string | null
  livros: Livro[]
  sub: Assinatura
  config: Config
  portal: Portal
  inspiracoes: Inspiracao[]
  /** livros excluídos, guardados neste aparelho por 30 dias: dá para restaurar */
  lixeira: NaLixeira[]
  /** e-mail da conta dona dos livros abertos agora neste navegador; vazio enquanto não são de nenhuma conta */
  donoLocal?: string
  /** conta as vezes em que a sincronização trocou um texto por fora do editor, para ele reabrir */
  externo: number
  /** o mesmo, capítulo a capítulo: só reabre o editor do capítulo que mudou, e o cursor dos outros fica onde está */
  trocas: Record<string, number>
  salvoEm: number | null
  erro: string | null
  iniciar(): Promise<void>
  criarLivro(dados: Partial<Livro>): string
  inserirLivro(l: Livro): void
  /** a sincronização troca um livro pelo resultado de juntá-lo com o da nuvem */
  aplicarSinc(l: Livro): void
  /** manda o livro para a lixeira deste aparelho */
  excluirLivro(id: string): void
  restaurarLivro(id: string): void
  /** apaga de vez um livro da lixeira, com imagens, arquivo original e histórico */
  apagarDaLixeira(id: string): void
  editarLivro(id: string, fn: (l: Livro) => void): void
  /** guarda onde o autor estava: não é edição, então não mexe na data do livro, no histórico nem no diário */
  anotarLugar(id: string, onde: NonNullable<Livro['onde']>): void
  setSub(fn: (s: Assinatura) => Assinatura): void
  setConfig(c: Partial<Config>): void
  setPortal(fn: (p: Portal) => void): void
  setInspiracoes(lista: Inspiracao[]): void
}

const CORES = ['#16294a', '#1c6f73', '#7a2e3b', '#5b4a8a', '#8a5a1f', '#2f5d3a']
let timer: ReturnType<typeof setTimeout> | undefined
/** o último livro editado neste aparelho e quando: a sincronização não troca um texto que está sendo digitado */
export const ultimaEdicao = { id: '', t: 0 }
/** avisados quando o autor exclui um livro */
export const aoExcluirLivro: ((id: string) => void)[] = []
/** avisados quando um livro volta da lixeira */
export const aoRestaurarLivro: ((id: string) => void)[] = []
export interface NaLixeira { livro: Livro; em: number; dono?: string }
export const DIAS_LIXEIRA = 30
/** tira de vez o que um livro guardava fora do estado: imagens, arquivo original e histórico de versões */
function limparRestos(livro: Livro) {
  try { localStorage.removeItem('entretramas:lugar:' + livro.id) } catch { /* sem permissão de guarda: não havia o que apagar */ }
  livro.imagens.forEach(i => apagarImagem(i.id))
  for (const id of artesDoLivro(livro)) void apagarImagem(id)
  void apagarDocx(livro.id)
  void apagarVersoes(livro.id)
}
/** Dia do calendário local, aaaa-mm-dd. */
export const diaDe = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** livros editados desde a última gravação: o diário de escrita deles é atualizado junto com ela */
const sujos = new Set<string>()

function agendar() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    if (sujos.size) {
      const hoje = diaDe()
      useApp.setState(s => ({ livros: s.livros.map(l => { const d = l.diario?.[hoje]; if (!sujos.has(l.id) || !d) return l; const n = palavrasLivro(l); return d[1] === n ? l : { ...l, diario: { ...l.diario, [hoje]: [d[0], n] as [number, number] } } }) }))
      sujos.clear()
    }
    await salvarJa().catch(() => { /* o aviso já está na tela */ })
  }, 400)
}

// ---------- várias abas ----------
// O estado é um registro só, e cada aba tem o seu na memória. Sem cuidado, a aba parada com o texto de ontem grava por
// cima do que foi escrito na outra. Aqui, cada gravação leva uma marca; quem vai gravar confere se a marca ainda é a que
// conhece e, se não for, junta o que a outra aba fez antes de escrever. Quem grava avisa as demais, que se atualizam.
const VEZ = 'entretramas:vez'
const CAMPOS = ['livros', 'sub', 'config', 'portal', 'inspiracoes', 'donoLocal', 'lixeira'] as const
type Foto = Pick<Estado, (typeof CAMPOS)[number]>
const foto = (): Foto => { const { livros, sub, config, portal, inspiracoes, donoLocal, lixeira } = useApp.getState(); return { livros, sub, config, portal, inspiracoes, donoLocal, lixeira } }
/** o registro como esta aba o leu ou gravou por último, e a marca que ele tinha */
let visto: Foto | null = null, marca: string | undefined
const mesmaLista = (a: unknown[], b: unknown[]) => a.length === b.length && a.every((x, i) => x === b[i])
const mesmaFoto = (a: Foto, b: Foto) => CAMPOS.every(k => { const x = a[k], y = b[k]; return x === y || (Array.isArray(x) && Array.isArray(y) && mesmaLista(x, y)) })
const mesmo = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b)
/** soma um a cada capítulo cujo texto é outro nos livros que entram */
function comTrocas(trocas: Record<string, number>, antes: Livro[], depois: Livro[]) {
  const r = { ...trocas }
  for (const l of depois) { const a = antes.find(x => x.id === l.id); if (a && a !== l) for (const c of l.capitulos) { const v = a.capitulos.find(x => x.id === c.id); if (v && v.html !== c.html) r[c.id] = (r[c.id] ?? 0) + 1 } }
  return r
}
/** Uma gravação por vez, somadas todas as abas. */
let filaLocal: Promise<unknown> = Promise.resolve()
const naVez = <T,>(fn: () => Promise<T>): Promise<T> => {
  if (navigator.locks) return navigator.locks.request('entretramas:estado', fn) as Promise<T>
  const r = filaLocal.then(fn); filaLocal = r.catch(() => {}); return r
}
const canal = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('entretramas')

/** os editores abertos entregam aqui o que foi digitado e ainda espera a pausa */
export const descargas = new Set<() => void>()
export const descarregarEditores = () => descargas.forEach(f => f())

/** Traz o que outra aba gravou desde a última vez. Só roda na vez desta aba. */
async function absorver() {
  if (!visto || (await get<string>(VEZ)) === marca) return
  const [lido, nova] = await getMany([CHAVE, VEZ]) as [Foto | undefined, string | undefined]
  descarregarEditores()
  const a = foto(), v = visto
  if (!lido || !Array.isArray(lido.livros)) { marca = nova; return }
  const s: Foto = { ...lido, lixeira: lido.lixeira ?? [], inspiracoes: lido.inspiracoes ?? [] }
  if (s.donoLocal !== v.donoLocal && a.donoLocal === v.donoLocal) {
    // na outra aba a pessoa entrou, saiu ou trocou de conta: esta recomeça com a estante que ficou
    for (const l of a.livros) { const x = v.livros.find(y => y.id === l.id); if (x !== l) for (const c of l.capitulos) if (c.html !== x?.capitulos.find(y => y.id === c.id)?.html) await guardarVersao(l.id, c, { forcar: true }) }
    marca = nova; visto = s
    useApp.setState({ ...s })
    setTimeout(() => location.reload(), 900) // a conta é gravada logo depois da estante: recarregar já leria a metade
    return
  }
  // livro a livro: o que não mudou nesta aba vem da outra; o que mudou nas duas é juntado
  const antes = new Map(v.livros.map(l => [l.id, l])), aqui = new Map(a.livros.map(l => [l.id, l])), la = new Set(s.livros.map(l => l.id))
  s.livros = s.livros.map(r => { const l = aqui.get(r.id); return l && mesmo(l, r) ? l : r })
  const livros: Livro[] = []
  for (const r of s.livros) {
    const l = aqui.get(r.id), b = antes.get(r.id)
    if (l) livros.push(l === r || l === b ? r : b && mesmo(b, r) ? l : unir(l, r, b && baseDe(b, 0)))
    else if (!b) livros.push(r) // criado na outra aba; o que esta excluiu não volta
  }
  // os que só esta aba tem: criados aqui, ou excluídos na outra depois de mexidos aqui
  for (const l of a.livros) if (!la.has(l.id) && antes.get(l.id) !== l) livros.push(l)
  const eraLix = new Set(v.lixeira.map(x => x.livro.id)), temLix = new Set(a.lixeira.map(x => x.livro.id)), laLix = new Set(s.lixeira.map(x => x.livro.id)), vivos = new Set(livros.map(l => l.id))
  const lixeira = [...a.lixeira.filter(x => laLix.has(x.livro.id) || !eraLix.has(x.livro.id)), ...s.lixeira.filter(x => !temLix.has(x.livro.id) && !eraLix.has(x.livro.id))].filter(x => !vivos.has(x.livro.id))
  const campo = <K extends 'sub' | 'config' | 'portal' | 'inspiracoes' | 'donoLocal'>(k: K): Foto[K] => { if (mesmo(a[k], s[k])) s[k] = a[k]; return a[k] === v[k] ? s[k] : a[k] }
  const novo: Foto = { livros: mesmaLista(livros, a.livros) ? a.livros : livros, sub: campo('sub'), config: campo('config'), portal: campo('portal'), inspiracoes: campo('inspiracoes'), donoLocal: campo('donoLocal'), lixeira: mesmo(lixeira, a.lixeira) ? a.lixeira : lixeira }
  if (mesmo(novo.lixeira, s.lixeira)) s.lixeira = novo.lixeira
  marca = nova; visto = s
  useApp.setState(e => ({ ...novo, trocas: comTrocas(e.trocas, a.livros, novo.livros) }))
}
async function gravar() {
  // trava: um estado que ainda não leu o que está guardado nunca grava por cima dele
  if (!useApp.getState().pronto) return
  try {
    await absorver()
    const f = foto()
    if (!visto || !mesmaFoto(f, visto)) {
      const nova = uid()
      // o estado e a marca entram juntos: ou os dois, ou nenhum
      await setMany([[CHAVE, f], [VEZ, nova]])
      visto = f; marca = nova
      canal?.postMessage('gravou')
      useApp.setState({ salvoEm: Date.now(), erro: null })
    } else if (useApp.getState().erro) useApp.setState({ erro: null })
  } catch (e) {
    useApp.setState({ erro: 'Não foi possível salvar: ' + (e as Error).message })
    throw e
  }
}
/** Grava agora o que esta aba tem, já com o que as outras fizeram. */
export function salvarJa(): Promise<void> { descarregarEditores(); return naVez(gravar) }
if (canal) canal.onmessage = () => { void salvarJa().catch(() => {}) }
if (typeof document !== 'undefined') {
  // saiu da aba (ou vai fechá-la): grava sem esperar a pausa. Voltou: traz o que a outra aba escreveu nesse meio-tempo.
  const ja = () => { void salvarJa().catch(() => {}) }
  document.addEventListener('visibilitychange', ja)
  window.addEventListener('pagehide', ja)
  window.addEventListener('beforeunload', ja)
}

export const useApp = create<Estado>((setState, getState) => ({
  pronto: false,
  falhaAbrir: null,
  livros: [],
  sub: novaAssinatura(),
  config: { provedor: 'demo', endpoint: 'https://api.openai.com/v1/images/generations', modelo: 'gpt-image-1', iaModelo: '', links: true, iaAutorizada: false, revisaoAutorizada: false, skin: 'pergaminho', fundo: 'liso' },
  portal: { pseudonimo: '', bio: '', trechos: [] },
  inspiracoes: [],
  lixeira: [],
  externo: 0,
  trocas: {},
  salvoEm: null,
  erro: null,
  async iniciar() {
    if (getState().pronto) return
    setState({ falhaAbrir: null })
    // enquanto a leitura não dá certo, `pronto` continua falso, e a trava de agendar() impede que uma estante vazia
    // seja gravada por cima da que está guardada
    try {
      const [salvo, vez] = await getMany([CHAVE, VEZ])
      if (salvo && !Array.isArray(salvo.livros)) throw new Error('A estante guardada não pôde ser lida.')
      if (salvo) setState({ livros: salvo.livros, sub: salvo.sub, config: { ...getState().config, ...salvo.config }, portal: { ...getState().portal, ...salvo.portal }, inspiracoes: salvo.inspiracoes ?? [], donoLocal: salvo.donoLocal, pronto: true, lixeira: (() => { const todos: NaLixeira[] = salvo.lixeira ?? [], limite = Date.now() - DIAS_LIXEIRA * 86_400_000; todos.filter(x => x.em < limite).forEach(x => limparRestos(x.livro)); return todos.filter(x => x.em >= limite) })() })
      if (salvo) limparDescartadas([...getState().livros, ...getState().lixeira.map(x => x.livro)])
      else setState({ pronto: true })
      marca = vez; visto = foto()
      if (!salvo) agendar()
    } catch (e) { setState({ falhaAbrir: (e as Error)?.message || 'O navegador não respondeu.' }) }
  },
  criarLivro(dados) {
    const id = uid()
    const n = getState().livros.length
    const livro: Livro = {
      id, titulo: 'Livro sem título', autor: '', genero: '', cor: CORES[n % CORES.length], meta: 50000,
      criadoEm: Date.now(), atualizadoEm: Date.now(),
      capitulos: [{ id: uid(), titulo: 'Capítulo 1', html: '<p></p>' }], fichas: [], cenas: [], relacoes: [], imagens: [],
      ...dados,
      // livro novo ou manuscrito importado: os parágrafos já nascem com o recuo automático
      pagina: { ...completar(dados.pagina), corpoAuto: true },
    }
    setState(s => ({ livros: [...s.livros, livro] }))
    agendar()
    return id
  },
  inserirLivro(l) {
    setState(s => ({ livros: [...s.livros, l] }))
    agendar()
  },
  aplicarSinc(l) {
    setState(s => ({ livros: s.livros.map(x => (x.id === l.id ? l : x)), trocas: comTrocas(s.trocas, s.livros, [l]) }))
    agendar()
  },
  excluirLivro(id) {
    const livro = getState().livros.find(l => l.id === id)
    if (!livro) return
    // os estilos pessoais e as imagens de abertura guardados neste livro valem para todos: passam para outro, em vez de sumir com ele
    const herdeiro = livro.estilos?.length || livro.artes?.length ? getState().livros.find(l => l.id !== id && !l.somenteLeitura) : undefined
    if (herdeiro) getState().editarLivro(herdeiro.id, l => { for (const k of ['estilos', 'artes'] as const) { const tem = new Set(l[k]?.map(e => e.id)), novos = (livro[k] ?? []).filter(e => !tem.has(e.id)); if (novos.length) (l[k] as unknown[]) = [...l[k] ?? [], ...novos] } })
    // nada é apagado agora: o livro, as imagens, o arquivo original e o histórico ficam até a lixeira ser esvaziada
    setState(s => ({ livros: s.livros.filter(l => l.id !== id), lixeira: [{ livro, em: Date.now(), dono: s.donoLocal }, ...s.lixeira.filter(x => x.livro.id !== id)] }))
    aoExcluirLivro.forEach(f => f(id))
    agendar()
  },
  restaurarLivro(id) {
    const item = getState().lixeira.find(x => x.livro.id === id)
    if (!item) return
    setState(s => ({ lixeira: s.lixeira.filter(x => x.livro.id !== id), livros: s.livros.some(l => l.id === id) ? s.livros : [...s.livros, { ...item.livro, atualizadoEm: Date.now() }] }))
    aoRestaurarLivro.forEach(f => f(id))
    agendar()
  },
  apagarDaLixeira(id) {
    const item = getState().lixeira.find(x => x.livro.id === id)
    if (!item) return
    limparRestos(item.livro)
    setState(s => ({ lixeira: s.lixeira.filter(x => x.livro.id !== id) }))
    agendar()
  },
  editarLivro(id, fn) {
    setState(s => ({
      livros: s.livros.map(l => {
        if (l.id !== id) return l
        const copia = structuredClone(l)
        fn(copia)
        copia.atualizadoEm = Date.now()
        ultimaEdicao.id = id; ultimaEdicao.t = copia.atualizadoEm
        // o título mudou, por qualquer caminho: as cores aplicadas a um trecho dele vão junto com as letras
        for (const n of copia.capitulos) {
          const c = n.coresTit || n.coresSub ? l.capitulos.find(x => x.id === n.id) : undefined
          if (c) for (const [campo, linha] of [['coresTit', 'titulo'], ['coresSub', 'sub']] as const) {
            if (!n[campo] || c[linha] === n[linha] || JSON.stringify(c[campo]) !== JSON.stringify(n[campo])) continue
            const fs = acompanhar(n[campo], c[linha] ?? '', n[linha] ?? '')
            if (fs.length) n[campo] = fs; else delete n[campo]
          }
        }
        // cada capítulo mexido leva a hora da mudança
        for (const n of copia.capitulos) { const c = l.capitulos.find(x => x.id === n.id); if (!c || c.html !== n.html || c.titulo !== n.titulo || c.sub !== n.sub || c.avulsa !== n.avulsa || c.peca !== n.peca || c.secao !== n.secao || JSON.stringify([c.tit, c.coresTit, c.coresSub, c.ilus === undefined ? 0 : c.ilus, c.mapa]) !== JSON.stringify([n.tit, n.coresTit, n.coresSub, n.ilus === undefined ? 0 : n.ilus, n.mapa])) n.em = copia.atualizadoEm }
        // histórico: antes de um capítulo mudar (ou sumir), o texto que ele tinha fica guardado
        for (const c of l.capitulos) { const n = copia.capitulos.find(x => x.id === c.id); if (c.mapa) continue; if (!n) guardarVersao(id, c, { forcar: true, excluido: true }); else if (n.html !== c.html) guardarVersao(id, c) }
        // e o mesmo para o Universo, o Enredo e a Capa
        vigiarPartes(l, copia)
        const hoje = diaDe()
        if (!copia.diario?.[hoje]) { const n = palavrasLivro(l); copia.diario = { ...copia.diario, [hoje]: [n, n] } }
        sujos.add(id)
        return copia
      }),
    }))
    agendar()
  },
  anotarLugar(id, onde) {
    setState(s => ({ livros: s.livros.map(l => (l.id === id ? { ...l, onde } : l)) }))
    agendar()
  },
  setSub(fn) {
    setState(s => ({ sub: fn(s.sub) }))
    agendar()
  },
  setConfig(c) {
    setState(s => ({ config: { ...s.config, ...c } }))
    agendar()
  },
  setInspiracoes(lista) {
    setState({ inspiracoes: lista })
    agendar()
  },
  setPortal(fn) {
    setState(s => { const p = structuredClone(s.portal); fn(p); return { portal: p } })
    agendar()
  },
}))

// ---------- Estante por conta ----------
// Os livros abertos são os da conta que entrou. Ao sair, eles vão para uma gaveta própria da conta, neste mesmo
// navegador, e voltam quando ela entra de novo; outra conta que entre aqui não os vê. Nada é apagado nessas trocas:
// primeiro grava-se o destino, depois limpa-se a origem, e livros repetidos (mesmo id) são reconhecidos ao juntar.
const GAVETA = 'entretramas:gaveta:'
interface Gaveta { livros: Livro[]; portal: Portal; inspiracoes: Inspiracao[] }
const PORTAL_VAZIO: Portal = { pseudonimo: '', bio: '', trechos: [] }
const juntar = <T extends { id: string }>(a: T[], b: T[] = []) => [...a, ...b.filter(x => !a.some(y => y.id === x.id))]

/** A conta `email` entrou: traz os livros dela. Livros abertos que ainda não eram de nenhuma conta passam a ser dela. */
export const abrirEstanteDe = (email: string) => naVez(async () => {
  if (!useApp.getState().pronto) return
  await gravar() // o que outra aba escreveu entra antes da troca
  const s = useApp.getState()
  if (s.donoLocal === email) return
  if (s.donoLocal) await fechar()
  const base = useApp.getState()
  const g = await get<Gaveta>(GAVETA + email)
  useApp.setState({
    livros: juntar(base.livros, g?.livros),
    inspiracoes: juntar(base.inspiracoes, g?.inspiracoes),
    portal: g && !base.portal.trechos.length && !base.portal.pseudonimo ? g.portal : base.portal,
    donoLocal: email,
  })
  await gravar()
  if (g) await del(GAVETA + email)
})
/** A conta saiu: os livros abertos vão para a gaveta dela e a estante fica vazia para quem entrar depois. */
export const fecharEstante = () => naVez(async () => { await gravar(); await fechar() })
async function fechar() {
  const s = useApp.getState()
  if (!s.pronto || !s.donoLocal) return
  const ja = await get<Gaveta>(GAVETA + s.donoLocal)
  await set(GAVETA + s.donoLocal, { livros: juntar(s.livros, ja?.livros), portal: s.portal, inspiracoes: juntar(s.inspiracoes, ja?.inspiracoes) } satisfies Gaveta)
  useApp.setState({ livros: [], portal: PORTAL_VAZIO, inspiracoes: [], donoLocal: undefined })
  await gravar()
}
/** A conta foi excluída: os livros continuam abertos neste navegador, sem dono, até outra conta entrar. */
export async function soltarEstante() {
  useApp.setState({ donoLocal: undefined })
  await salvarJa()
}

// Imagens ficam em registros próprios do IndexedDB, fora do estado principal.
const cache = new Map<string, string>()
export async function salvarImagem(id: string, dataUrl: string) {
  cache.set(id, dataUrl)
  await set('img:' + id, dataUrl)
}
export async function carregarImagem(id: string): Promise<string | undefined> {
  if (cache.has(id)) return cache.get(id)
  const v = await get('img:' + id)
  if (v) cache.set(id, v)
  return v
}
const DESCARTE = 'entretramas:imagens-descartadas', ESPERA_DESCARTE = 86_400_000
/**
 * A imagem saiu da capa, mas o desfazer ainda pode pedi-la de volta: ela só é apagada de vez um dia depois, na abertura do
 * site, e se nenhum livro, versão ou item da lixeira a usa.
 */
export function descartarImagem(id: string | undefined) {
  if (!id) return
  try { localStorage.setItem(DESCARTE, JSON.stringify([...descartadas().filter(x => x.id !== id), { id, em: Date.now() }])) } catch { /* sem guarda local: a imagem fica, e nada se perde */ }
}
const descartadas = (): { id: string; em: number }[] => { try { const v = JSON.parse(localStorage.getItem(DESCARTE) ?? '[]'); return Array.isArray(v) ? v : [] } catch { return [] } }
function limparDescartadas(livros: Livro[]) {
  const todas = descartadas()
  if (!todas.length) return
  const usadas = new Set(livros.flatMap(l => [...artesDoLivro(l), ...l.imagens.map(i => i.id)])), vencidas = todas.filter(x => Date.now() - x.em > ESPERA_DESCARTE)
  for (const x of vencidas) if (!usadas.has(x.id)) void apagarImagem(x.id)
  if (vencidas.length) try { localStorage.setItem(DESCARTE, JSON.stringify(todas.filter(x => !vencidas.includes(x)))) } catch { /* fica para a próxima */ }
}
export function apagarImagem(id: string) {
  cache.delete(id)
  return del('img:' + id)
}

// O DOCX de origem de um livro importado fica guardado inteiro, à parte, para poder ser devolvido sem alterações.
export const salvarDocx = (livroId: string, original: unknown) => set('docx:' + livroId, original)
export const carregarDocx = <T,>(livroId: string) => get<T>('docx:' + livroId)
export const apagarDocx = (livroId: string) => del('docx:' + livroId)

export const palavras = (html: string) => {
  const t = html.replace(/<[^>]+>/g, ' ').trim()
  return t ? t.split(/\s+/).length : 0
}
export const palavrasLivro = (l: Livro) => l.capitulos.reduce((n, c) => n + palavras(c.html), 0)

// Em desenvolvimento, mudar este arquivo recarrega a página inteira: uma segunda cópia do estado, vazia, não pode conviver com a primeira.
if (import.meta.hot) import.meta.hot.accept(() => location.reload())

/** O texto dos capítulos mudou por fora do editor (a diagramação mexeu nos parágrafos): os que estão abertos o leem de novo, senão regravariam o antigo. */
export const relerTextos = () => useApp.setState(s => ({ externo: s.externo + 1 }))

import { create } from 'zustand'
import { del, get, set } from 'idb-keyval'
import type { Assinatura, Config, Livro, Portal } from './types'
import { novaAssinatura } from './planos'

const CHAVE = 'entretramas:estado'
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8)

interface Estado {
  pronto: boolean
  livros: Livro[]
  sub: Assinatura
  config: Config
  portal: Portal
  salvoEm: number | null
  erro: string | null
  iniciar(): Promise<void>
  criarLivro(dados: Partial<Livro>): string
  inserirLivro(l: Livro): void
  excluirLivro(id: string): void
  editarLivro(id: string, fn: (l: Livro) => void): void
  setSub(fn: (s: Assinatura) => Assinatura): void
  setConfig(c: Partial<Config>): void
  setPortal(fn: (p: Portal) => void): void
}

const CORES = ['#16294a', '#1c6f73', '#7a2e3b', '#5b4a8a', '#8a5a1f', '#2f5d3a']
let timer: ReturnType<typeof setTimeout> | undefined

function agendar() {
  clearTimeout(timer)
  timer = setTimeout(async () => {
    const { livros, sub, config, portal, pronto } = useApp.getState()
    // trava: um estado que ainda não leu o que está guardado nunca grava por cima dele
    if (!pronto) return
    try {
      await set(CHAVE, { livros, sub, config, portal })
      useApp.setState({ salvoEm: Date.now(), erro: null })
    } catch (e) {
      useApp.setState({ erro: 'Não foi possível salvar: ' + (e as Error).message })
    }
  }, 400)
}

export const useApp = create<Estado>((setState, getState) => ({
  pronto: false,
  livros: [],
  sub: novaAssinatura(),
  config: { provedor: 'demo', endpoint: 'https://api.openai.com/v1/images/generations', modelo: 'gpt-image-1', iaModelo: '', links: true, iaAutorizada: false, revisaoAutorizada: false },
  portal: { pseudonimo: '', bio: '', trechos: [] },
  salvoEm: null,
  erro: null,
  async iniciar() {
    const salvo = await get(CHAVE)
    if (salvo) setState({ livros: salvo.livros, sub: salvo.sub, config: { ...getState().config, ...salvo.config }, portal: { ...getState().portal, ...salvo.portal }, pronto: true })
    else {
      setState({ pronto: true })
      agendar()
    }
  },
  criarLivro(dados) {
    const id = uid()
    const n = getState().livros.length
    const livro: Livro = {
      id, titulo: 'Livro sem título', autor: '', genero: '', cor: CORES[n % CORES.length], meta: 50000,
      criadoEm: Date.now(), atualizadoEm: Date.now(),
      capitulos: [{ id: uid(), titulo: 'Capítulo 1', html: '<p></p>' }], fichas: [], cenas: [], relacoes: [], imagens: [],
      ...dados,
    }
    setState(s => ({ livros: [...s.livros, livro] }))
    agendar()
    return id
  },
  inserirLivro(l) {
    setState(s => ({ livros: [...s.livros, l] }))
    agendar()
  },
  excluirLivro(id) {
    const livro = getState().livros.find(l => l.id === id)
    livro?.imagens.forEach(i => apagarImagem(i.id))
    if (livro?.capa?.imagemId) void apagarImagem(livro.capa.imagemId)
    void apagarDocx(id)
    setState(s => ({ livros: s.livros.filter(l => l.id !== id) }))
    agendar()
  },
  editarLivro(id, fn) {
    setState(s => ({
      livros: s.livros.map(l => {
        if (l.id !== id) return l
        const copia = structuredClone(l)
        fn(copia)
        copia.atualizadoEm = Date.now()
        return copia
      }),
    }))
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
  setPortal(fn) {
    setState(s => { const p = structuredClone(s.portal); fn(p); return { portal: p } })
    agendar()
  },
}))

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

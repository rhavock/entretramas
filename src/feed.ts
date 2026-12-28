// O lado do site no Feed: os ajustes da conta e o aviso das ações que só acontecem no navegador (o serviço não lê os
// livros). Sem o Feed ligado, nada é enviado; o título e a capa só saem daqui se a pessoa permitiu.
import { create } from 'zustand'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'
import { GRUPO_DE, type GrupoFeed, type TipoDoSite, type TipoFeed } from './feedRegras'
import { useApp } from './store'
import type { Livro } from './types'

export interface AjustesFeed { ligado: boolean; publico: 'todos' | 'seguidores'; titulos: boolean; grupos: GrupoFeed[]; respondeu: boolean }
export interface ItemFeed {
  id: string; tipo: TipoFeed; em: number; meu: boolean; autor: string; pid: string; foto: number; detalhe: string; titulo: string; spoiler: boolean
  texto: string; imagem: boolean; livro: { id: string; autores: string; capa: string } | null; nota: number; curtidas: number; curti: boolean; comentarios: number
}
export interface ComentarioFeed { id: string; pai: string; autor: string; pid: string; foto: number; texto: string; criadoEm: number; meu: boolean; podeTirar: boolean }
export interface PaginaFeed { ajustes: AjustesFeed; fotos: string[]; mais: boolean; itens: ItemFeed[] }

const sessao = () => useApp.getState().sub.conta?.sessao ?? ''
export const feedLigavel = () => !!STRELLA && EXIGE_CONVITE && !!sessao()

export async function pedirFeed<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/feed/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o Feed. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O Feed não respondeu agora. Tente de novo em instantes.')
  return j as T
}

/** Os ajustes que o serviço respondeu por último, e de que sessão: trocar de conta não herda a escolha da outra. */
const useAjustes = create<{ de: string; ajustes: AjustesFeed | null }>(() => ({ de: '', ajustes: null }))
export const guardarAjustes = (ajustes: AjustesFeed) => useAjustes.setState({ de: sessao(), ajustes })
async function ajustesAtuais() {
  const g = useAjustes.getState()
  if (g.ajustes && g.de === sessao()) return g.ajustes
  const { ajustes } = await pedirFeed<{ ajustes: AjustesFeed }>('ajustes')
  guardarAjustes(ajustes)
  return ajustes
}

/** Conta ao Feed uma grande ação feita num livro. Nunca atrapalha a ação: se algo falhar, ela só não vira publicação. */
export async function contarNoFeed(tipo: TipoDoSite, livro: Livro | undefined, detalhe = '') {
  if (!livro || !feedLigavel()) return
  try {
    const a = await ajustesAtuais(), grupo = GRUPO_DE[tipo]
    if (!a.ligado || (grupo && !a.grupos.includes(grupo))) return
    let titulo = '', imagem = ''
    if (a.titulos) {
      titulo = livro.titulo === 'Livro sem título' ? '' : livro.titulo
      // só a capa que o autor fez; a que o site desenha sozinho para a estante não diz nada a ninguém
      if (livro.capa || livro.capaVersoes?.length) imagem = await import('./capa').then(m => m.capaMiniatura(livro)).catch(() => '')
      if (imagem.length > 200_000) imagem = ''
    }
    await pedirFeed('registrar', { tipo, livro: livro.id, detalhe, titulo, imagem })
  } catch { /* o Feed fora do ar não é assunto de quem está escrevendo */ }
}
export const livroAgora = (id: string) => useApp.getState().livros.find(l => l.id === id)

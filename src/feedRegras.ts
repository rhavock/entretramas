// Regras do Feed: que ações entram, em que grupo cada uma fica e com que frase aparece. Vale no site e no serviço,
// para a publicação que se lê na tela e o relato que chega à moderação dizerem a mesma coisa.
import { nomeConquista } from './penasRegras'
import type { ModeloMiolo } from './types'

export type GrupoFeed = 'escrita' | 'livro' | 'publicacao' | 'leitura' | 'conquista'
export type TipoFeed = 'chegada' | 'manuscrito' | 'finalizou' | 'diagramou' | 'exportou' | 'capa' | 'trecho' | 'obra' | 'leu' | 'resenha' | 'conquista'

/** Os grupos que a pessoa liga e desliga. A chegada não tem grupo: é a publicação que abre a história dela no Feed. */
export const GRUPOS_FEED: { id: GrupoFeed; nome: string; dica: string }[] = [
  { id: 'escrita', nome: 'Escrita', dica: 'Manuscrito adicionado e manuscrito terminado.' },
  { id: 'livro', nome: 'Produção do livro', dica: 'Capa criada, livro diagramado e arquivo exportado.' },
  { id: 'publicacao', nome: 'Publicações', dica: 'Trechos publicados e obras aprovadas no catálogo.' },
  { id: 'leitura', nome: 'Leituras', dica: 'Livros lidos e resenhas.' },
  { id: 'conquista', nome: 'Conquistas', dica: 'Penas e conquistas ganhas.' },
]
export const GRUPO_DE: Record<TipoFeed, GrupoFeed | null> = {
  chegada: null, manuscrito: 'escrita', finalizou: 'escrita', diagramou: 'livro', exportou: 'livro', capa: 'livro',
  trecho: 'publicacao', obra: 'publicacao', leu: 'leitura', resenha: 'leitura', conquista: 'conquista',
}
/** As ações que acontecem no navegador e que o serviço só conhece se o site contar. */
export const DO_SITE = ['manuscrito', 'finalizou', 'diagramou', 'exportou', 'capa'] as const
export type TipoDoSite = (typeof DO_SITE)[number]

/** Um modelo novo de diagramação não compila enquanto não ganhar a sua frase aqui. */
const COMO: Record<ModeloMiolo, string> = { romance: 'como romance', contos: 'como livro de contos', poesia: 'como poesia', naoficcao: 'como não ficção', edital: 'para um edital' }
export const detalheValido = (tipo: TipoDoSite, detalhe: string) =>
  tipo === 'diagramou' ? Object.hasOwn(COMO, detalhe) : tipo === 'exportou' ? ['epub', 'pdf', 'docx'].includes(detalhe) : detalhe === ''

/** A frase da publicação, em volta do título: antes, título (ou o que dizer sem ele) e depois. */
export function fraseFeed(tipo: TipoFeed, detalhe: string, titulo: string): { antes: string; titulo: string; depois: string } {
  const obra = (antes: string, depois = '') => titulo ? { antes, titulo, depois } : { antes: antes + ' um manuscrito', titulo: '', depois }
  switch (tipo) {
    case 'chegada': return { antes: 'começou no Entretramas', titulo: '', depois: '' }
    case 'manuscrito': { const antes = detalhe === 'primeiro' ? 'adicionou seu primeiro manuscrito' : 'adicionou um manuscrito'; return { antes: titulo ? antes + ':' : antes, titulo, depois: '' } }
    case 'finalizou': return obra('terminou de escrever')
    case 'diagramou': return obra('diagramou', COMO[detalhe as ModeloMiolo] ?? '')
    case 'exportou': return obra('exportou', 'para ' + detalhe.toUpperCase())
    case 'capa': return titulo ? { antes: 'criou a capa de', titulo, depois: '' } : { antes: 'criou a capa de um manuscrito', titulo: '', depois: '' }
    case 'trecho': return { antes: 'publicou o trecho', titulo, depois: '' }
    case 'obra': return { antes: 'levou', titulo, depois: 'para o catálogo' }
    case 'leu': return { antes: 'leu', titulo, depois: detalhe ? 'em ' + detalhe : '' }
    case 'resenha': return { antes: 'resenhou', titulo, depois: '' }
    case 'conquista': return { antes: detalhe.includes(':') ? 'ganhou a' : 'ganhou a conquista', titulo: nomeConquista(detalhe).nome, depois: '' }
  }
}
export const fraseCorrida = (tipo: TipoFeed, detalhe: string, titulo: string) => { const f = fraseFeed(tipo, detalhe, titulo); return [f.antes, f.titulo && `“${f.titulo}”`, f.depois].filter(Boolean).join(' ') }

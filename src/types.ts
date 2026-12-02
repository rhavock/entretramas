export type OrigemTraco = 'manuscrito' | 'autor' | 'criativa'

export interface Traco {
  valor: string
  origem: OrigemTraco
  trecho?: string
  capituloId?: string
}

export interface Ficha {
  id: string
  tipo: 'personagem' | 'lugar' | 'objeto'
  nome: string
  apelidos: string
  descricao: string
  campos: { rotulo: string; valor: string }[]
  tracos: Record<string, Traco>
  retratoId?: string
}

export interface Imagem {
  id: string
  fichaId: string
  origem: 'gerada' | 'importada'
  estilo?: string
  enquadramento?: string
  expressao?: string
  prompt?: string
  seed?: number
  refId?: string
  capituloId?: string
  cenaId?: string
  fase?: string
  criadaEm: number
}

export interface Capitulo {
  id: string
  titulo: string
  html: string
  /** página avulsa (capa, dedicatória, epígrafe…): sem título de capítulo na folha nem nas exportações */
  avulsa?: boolean
}

export interface Cena {
  id: string
  titulo: string
  resumo: string
  tipo: 'cena' | 'virada'
  quando: string
  capituloId?: string
  personagens: string[]
}

export interface Relacao {
  id: string
  a: string
  b: string
  rotulo: string
}

export interface Livro {
  id: string
  titulo: string
  autor: string
  genero: string
  cor: string
  meta: number
  criadoEm: number
  atualizadoEm: number
  capitulos: Capitulo[]
  fichas: Ficha[]
  cenas: Cena[]
  relacoes: Relacao[]
  imagens: Imagem[]
}

export type PlanoId = 'essencial' | 'premium'
export type Ciclo = 'mensal' | 'anual'

export interface Assinatura {
  testeInicio: number
  testeImagens: number
  plano: PlanoId | null
  ciclo: Ciclo
  inicio: number
  canceladoFim: number | null
  usoMes: { chave: number; usados: number }
  editaveis: string[] | null
}

export interface Config {
  provedor: 'demo' | 'externo'
  endpoint: string
  modelo: string
  iaModelo: string
  /** nomes com ficha aparecem como links no manuscrito */
  links: boolean
  /** o autor já autorizou o envio do manuscrito à Strella */
  iaAutorizada: boolean
}

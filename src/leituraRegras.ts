// Regras da gamificação de leitores. Arquivo sem dependências: vale no site e no serviço, para os dois contarem igual.
// Ler, avaliar e resenhar rendem pontos que somam ao mesmo PenScore da escrita — não rendem penas, que continuam
// sendo da produção literária validada pela Strella. O ranking de leitores é separado do ranking de escritores.

/** Quanto vale cada gesto de leitura. Cada alvo paga uma vez só: desmarcar e marcar de novo não rende de novo. */
export const PONTOS = { lido: 50, nota: 10, resenha: 80 } as const
export type AcaoLeitura = keyof typeof PONTOS

export const CONQUISTAS_LEITOR: { id: string; nome: string; como: string; pontos: number }[] = [
  { id: 'leitor-primeira', nome: 'Primeira Leitura', como: 'Marcar o primeiro livro do catálogo como lido.', pontos: 100 },
  { id: 'leitor-resenhista', nome: 'A Primeira Resenha', como: 'Publicar a primeira resenha no catálogo.', pontos: 100 },
  { id: 'leitor-devorador', nome: 'Devorador de Livros', como: 'Ler dez livros do catálogo.', pontos: 400 },
  { id: 'leitor-biblioteca', nome: 'Biblioteca Viva', como: 'Ler cinquenta livros do catálogo.', pontos: 1000 },
  { id: 'leitor-ecletico', nome: 'Leitor Eclético', como: 'Ler livros de cinco gêneros diferentes.', pontos: 300 },
  { id: 'leitor-critico', nome: 'Crítico Literário', como: 'Publicar dez resenhas.', pontos: 400 },
  { id: 'leitor-voz', nome: 'Voz da Estante', como: 'Receber vinte e cinco curtidas nas suas resenhas.', pontos: 300 },
  { id: 'leitor-maratona', nome: 'Maratonista', como: 'Cumprir a sua meta de leitura do ano.', pontos: 500 },
]
export const ehDeLeitura = (id: string) => id.startsWith('leitor-')

/** O que a conta já fez como leitora; é o que decide as conquistas e o progresso de cada uma. */
export interface Leituras { lidos: number; resenhas: number; generos: number; curtidas: number; metaFeita: boolean }

/** As conquistas de leitura que estes números merecem. */
export function conquistasDeLeitura(l: Leituras): string[] {
  return [
    ...(l.lidos >= 1 ? ['leitor-primeira'] : []),
    ...(l.lidos >= 10 ? ['leitor-devorador'] : []),
    ...(l.lidos >= 50 ? ['leitor-biblioteca'] : []),
    ...(l.generos >= 5 ? ['leitor-ecletico'] : []),
    ...(l.resenhas >= 1 ? ['leitor-resenhista'] : []),
    ...(l.resenhas >= 10 ? ['leitor-critico'] : []),
    ...(l.curtidas >= 25 ? ['leitor-voz'] : []),
    ...(l.metaFeita ? ['leitor-maratona'] : []),
  ]
}
/** Progresso das conquistas de leitura que dá para medir; as outras são só feitas ou não. */
export function progressoLeitura(id: string, l: Leituras): { feito: number; de: number } | null {
  const alvo: Record<string, [number, number]> = {
    'leitor-devorador': [l.lidos, 10], 'leitor-biblioteca': [l.lidos, 50], 'leitor-ecletico': [l.generos, 5],
    'leitor-critico': [l.resenhas, 10], 'leitor-voz': [l.curtidas, 25],
  }
  const p = alvo[id]
  return p ? { feito: Math.min(p[1], p[0]), de: p[1] } : null
}

/** Metas de leitura sugeridas quando a pessoa ainda não escolheu a sua. */
export const METAS_SUGERIDAS = [6, 12, 24, 52]
export const META_MAXIMA = 999

/** Como o ranking de livros pode ser ordenado. */
export const RANKINGS_LIVRO = [
  { id: 'lidos', nome: 'Mais lidos', dica: 'Quantos leitores marcaram a obra como lida.' },
  { id: 'avaliados', nome: 'Mais avaliados', dica: 'Quantas avaliações a obra recebeu.' },
  { id: 'melhores', nome: 'Melhores avaliados', dica: 'Maior nota média, entre as obras com pelo menos três avaliações.' },
  { id: 'resenhados', nome: 'Mais resenhados', dica: 'Quantas resenhas a obra recebeu.' },
] as const
export type RankingLivro = typeof RANKINGS_LIVRO[number]['id']
/** Avaliações mínimas para uma obra entrar no ranking de melhores avaliados: evita que uma nota só lidere a lista. */
export const MINIMO_MELHORES = 3

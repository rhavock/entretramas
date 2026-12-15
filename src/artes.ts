// As imagens que uma capa usa (a arte principal e, quando existem, as da contracapa e da lombada).
// Fica à parte, sem depender de mais nada, para o backup, a sincronização e a lixeira saberem que arquivos são do livro.
import type { Capa, Livro } from './types'

export const artesDaCapa = (c?: Capa): string[] => [c?.imagemId, c?.arteVerso?.imagemId, c?.arteLombada?.imagemId].filter((x): x is string => !!x)
/** as artes da capa em edição e as de todas as versões guardadas, sem repetir */
export const artesDoLivro = (l: Livro): string[] => [...new Set([...artesDaCapa(l.capa), ...(l.capaVersoes ?? []).flatMap(v => artesDaCapa(v.capa))])]

import type { Ficha, Livro } from './types'

export const TIPOS: Record<Ficha['tipo'], string> = { personagem: 'Personagens', lugar: 'Lugares', objeto: 'Objetos' }
export const UM_TIPO: Record<Ficha['tipo'], string> = { personagem: 'Personagem', lugar: 'Lugar', objeto: 'Objeto' }
export const PARA_TIPO: Record<Ficha['tipo'], string> = { personagem: 'Personagens', lugar: 'Lugares', objeto: 'Objetos' }

/**
 * Troca a gaveta da ficha sem perder nada: nome, retrato, descrição, campos, características,
 * imagens, relações e cenas continuam como estavam. A escolha fica marcada como do autor, e a
 * Strella não mexe mais nela em leitura nenhuma.
 */
export function reclassificar(l: Livro, id: string, tipo: Ficha['tipo']) {
  const f = l.fichas.find(x => x.id === id)
  if (!f || f.tipo === tipo) return
  f.tipo = tipo
  f.tipoManual = true
}

/** Volta atrás na última troca, inclusive na marca de escolha do autor, se não havia uma antes. */
export function desreclassificar(l: Livro, id: string, tipo: Ficha['tipo'], eraManual: boolean) {
  const f = l.fichas.find(x => x.id === id)
  if (!f) return
  f.tipo = tipo
  if (eraManual) f.tipoManual = true
  else delete f.tipoManual
}

/**
 * Leva a ficha para outra posição dentro da própria gaveta. As outras gavetas ficam onde estão:
 * a lista é uma só por baixo, e aqui só trocam de lugar as fichas do mesmo tipo.
 */
export function mover(l: Livro, id: string, destino: number) {
  const f = l.fichas.find(x => x.id === id)
  if (!f) return
  const casas: number[] = []
  l.fichas.forEach((x, i) => { if (x.tipo === f.tipo) casas.push(i) })
  const lista = casas.map(i => l.fichas[i])
  const de = lista.indexOf(f)
  if (de < 0 || destino < 0 || destino >= lista.length || de === destino) return
  lista.splice(destino, 0, ...lista.splice(de, 1))
  casas.forEach((pos, k) => { l.fichas[pos] = lista[k] })
}

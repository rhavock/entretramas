// Organização dos capítulos: numeração dos títulos e o desfazer/refazer de criar, dividir, duplicar, mover e excluir.
// Nenhuma destas funções mexe no texto de um capítulo, a não ser para juntar de volta as duas metades de uma divisão.
import type { Capitulo, Livro } from './types'

const PADRAO = /^cap[ií]tulo\s+\d+$/i

/** Numeração automática: os títulos que estão no padrão "Capítulo N" ganham o número da posição; os demais não mudam. */
export function renumerar(l: Livro) {
  if ((l.numeracaoCaps ?? 'auto') !== 'auto') return
  let n = 0
  for (const c of l.capitulos) {
    if (c.avulsa) continue
    n++
    if (PADRAO.test(c.titulo.trim()) && c.titulo.trim() !== `Capítulo ${n}`) c.titulo = `Capítulo ${n}`
  }
}
/** Título de um capítulo novo: no padrão numerado (a numeração automática acerta o número) ou neutro, na manual. */
export const tituloNovo = (l: Livro) => ((l.numeracaoCaps ?? 'auto') === 'auto' ? 'Capítulo 0' : 'Novo capítulo')

/** Uma operação de organização: a lista de capítulos antes e depois dela. */
export interface Passo { rotulo: string; antes: Capitulo[]; depois: Capitulo[]; /** divisão: o capítulo original e o que nasceu dela */ divisao?: { de: string; novo: string } }

/**
 * Leva a lista atual do estado `de` para o estado `para` (desfazer ou refazer), sem perder o que foi escrito no meio do caminho:
 * o texto de cada capítulo é o que está na tela agora, e só volta ao guardado onde a própria operação o tinha mudado.
 * Devolve null quando não dá para refazer com segurança (o texto de uma divisão mudou depois dela).
 */
export function transicao(atual: Capitulo[], de: Capitulo[], para: Capitulo[], juntar?: { de: string; novo: string }): Capitulo[] | null {
  const agora = new Map(atual.map(c => [c.id, c])), eraDe = new Map(de.map(c => [c.id, c]))
  const res: Capitulo[] = []
  for (const p of para) {
    const d = eraDe.get(p.id), c = agora.get(p.id)
    if (!d) { res.push(c ?? p); continue } // a operação o tinha tirado (ou ainda não o tinha criado): volta
    if (!c) continue // saiu do livro por outro caminho
    let n = c
    if (d.html !== p.html) {
      // desfazer uma divisão: se as duas metades estão como a divisão as deixou, volta o texto exato de antes;
      // se alguma foi editada, elas são emendadas como estão agora
      const metade = juntar?.de === p.id ? agora.get(juntar.novo) : undefined
      const intacta = c.html === d.html && (juntar?.de !== p.id || metade?.html === eraDe.get(juntar.novo)?.html)
      if (intacta) n = { ...n, html: p.html }
      else if (metade) n = { ...n, html: c.html + metade.html }
      else return null
    }
    if (d.titulo !== p.titulo && c.titulo === d.titulo) n = { ...n, titulo: p.titulo }
    res.push(n)
  }
  // capítulos criados depois, por fora desta operação: ficam, logo após o vizinho que tinham
  atual.forEach((c, i) => {
    if (eraDe.has(c.id) || res.some(r => r.id === c.id)) return
    const vizinho = atual.slice(0, i).reverse().find(x => res.some(r => r.id === x.id))
    res.splice(vizinho ? res.findIndex(r => r.id === vizinho.id) + 1 : 0, 0, c)
  })
  return res
}

// Organização dos capítulos: numeração dos títulos e o desfazer/refazer de criar, dividir, duplicar, mover e excluir.
// Nenhuma destas funções mexe no texto de um capítulo, a não ser para juntar de volta as duas metades de uma divisão.
import { textoDe } from './analise'
import { contaComoCapitulo, SECOES } from './secoes'
import type { Capitulo, Livro, TipoSecao } from './types'

const PADRAO = /^cap[ií]tulo\s+\d+$/i

/** Numeração automática: os títulos que estão no padrão "Capítulo N" ganham o número da posição; os demais não mudam. */
export function renumerar(l: Livro) {
  if ((l.numeracaoCaps ?? 'auto') !== 'auto') return
  let n = 0
  for (const c of l.capitulos) {
    if (!contaComoCapitulo(c)) continue // prólogo, interlúdio e epílogo não gastam número (RN03)
    n++
    if (PADRAO.test(c.titulo.trim()) && c.titulo.trim() !== `Capítulo ${n}`) c.titulo = `Capítulo ${n}`
  }
}
/** Título de um capítulo novo: no padrão numerado (a numeração automática acerta o número) ou neutro, na manual. */
export const tituloNovo = (l: Livro) => ((l.numeracaoCaps ?? 'auto') === 'auto' ? 'Capítulo 0' : 'Novo capítulo')

/** Muda o que uma parte é. O título que o app tinha dado ("Capítulo 3") não faz sentido num prólogo, e vira o nome dele. */
export function mudarTipo(c: Capitulo, tipo: TipoSecao) {
  c.secao = tipo
  if (tipo !== 'capitulo' && tipo !== 'outra' && PADRAO.test(c.titulo.trim())) c.titulo = SECOES[tipo]
}

const chao = (t: string) => t.replace(/\s+/g, ' ').trim().toLowerCase()
/**
 * Depois de uma divisão, o que veio da segunda metade passa a apontar para o capítulo novo: os traços das fichas e as
 * provas dos vínculos, pelo trecho citado; as cenas e as imagens, pelo trecho ou por quem só aparece nessa metade.
 * O que não dá para saber fica onde estava.
 */
export function religarMetade(l: Livro, de: string, novo: string) {
  const texto = (id: string) => chao(textoDe(l.capitulos.find(c => c.id === id)?.html ?? ''))
  const A = texto(de), B = texto(novo)
  const passou = (trecho?: string) => { const t = chao(trecho ?? '').replace(/^…|…$/g, '').trim(); return t.length > 3 && !A.includes(t) && B.includes(t) }
  const cita = (onde: string, nome: string) => { const n = chao(nome); return n.length > 1 && new RegExp('(?<![\\p{L}\\p{N}])' + n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '(?![\\p{L}\\p{N}])', 'u').test(onde) }
  const nomes = (ids: string[]) => l.fichas.filter(f => ids.includes(f.id)).flatMap(f => [f.nome, ...f.apelidos.split(',')])
  const soDepois = (ids: string[]) => { const n = nomes(ids); return n.some(x => cita(B, x)) && !n.some(x => cita(A, x)) }
  for (const f of l.fichas) for (const t of Object.values(f.tracos)) if (t.capituloId === de && passou(t.trecho)) t.capituloId = novo
  for (const r of l.relacoes) if (r.evidencia?.capituloId === de && passou(r.evidencia.trecho)) { r.evidencia.capituloId = novo; if (r.desde === de) r.desde = novo }
  for (const c of l.cenas) if (c.capituloId === de && (passou(c.resumo) || soDepois(c.personagens))) c.capituloId = novo
  for (const i of l.imagens) if (i.capituloId === de && (i.cenaId ? l.cenas.find(c => c.id === i.cenaId)?.capituloId === novo : soDepois([i.fichaId]))) i.capituloId = novo
}
/** Desfeita a divisão, tudo o que apontava para o capítulo novo volta ao original. */
export function religarTudo(l: Livro, de: string, para: string) {
  for (const f of l.fichas) for (const t of Object.values(f.tracos)) if (t.capituloId === de) t.capituloId = para
  for (const r of l.relacoes) { if (r.evidencia?.capituloId === de) r.evidencia.capituloId = para; if (r.desde === de) r.desde = para }
  for (const x of [...l.cenas, ...l.imagens]) if (x.capituloId === de) x.capituloId = para
}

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
    if (d.sub !== p.sub && c.sub === d.sub) { n = { ...n, sub: p.sub }; if (p.sub === undefined) delete n.sub }
    if (d.secao !== p.secao && c.secao === d.secao) n = { ...n, secao: p.secao }
    if (p.mapa && JSON.stringify(d.mapa) !== JSON.stringify(p.mapa) && JSON.stringify(c.mapa) === JSON.stringify(d.mapa)) n = { ...n, mapa: p.mapa }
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

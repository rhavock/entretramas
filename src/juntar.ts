// Fichas repetidas: junta sozinho o que é certamente a mesma coisa e aponta o que só parece ser, para o autor decidir.
import type { Ficha, Livro } from './types'

const sem = (x: string) => x.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()
const nomesDe = (f: Ficha) => [f.nome, ...f.apelidos.split(',')].map(s => s.trim()).filter(Boolean)
const AUTOMATICA = /^(?:\d+ menç(?:ão|ões) em |Primeira aparição em “)/
/** Quanto a ficha já tem preenchido; a mais completa é a que fica. */
const peso = (f: Ficha) => (f.retratoId ? 50 : 0) + Object.keys(f.tracos).length * 5 + f.campos.filter(c => c.valor.trim()).length + (f.descricao && !AUTOMATICA.test(f.descricao) ? 10 : 0)

/** Junta a ficha `origemId` dentro da `destinoId`: nada do que estava escrito se perde, e imagens, relações e cenas passam para a que fica. */
export function juntar(l: Livro, destinoId: string, origemId: string) {
  const d = l.fichas.find(f => f.id === destinoId), o = l.fichas.find(f => f.id === origemId)
  if (!d || !o || d === o) return
  const nomes = [...nomesDe(d), ...nomesDe(o)]
  d.apelidos = nomes.filter((n, i) => sem(n) !== sem(d.nome) && nomes.findIndex(x => sem(x) === sem(n)) === i).join(', ')
  if (!d.descricao || (AUTOMATICA.test(d.descricao) && o.descricao && !AUTOMATICA.test(o.descricao))) d.descricao = o.descricao
  else if (o.descricao && !AUTOMATICA.test(o.descricao) && sem(o.descricao) !== sem(d.descricao)) d.descricao += '\n' + o.descricao
  for (const c of o.campos) {
    const atual = d.campos.find(x => sem(x.rotulo) === sem(c.rotulo))
    if (!atual) d.campos.push({ ...c })
    else if (!atual.valor.trim()) atual.valor = c.valor
  }
  for (const [k, t] of Object.entries(o.tracos)) if (!d.tracos[k]) d.tracos[k] = t
  if (!d.retratoId) d.retratoId = o.retratoId
  l.imagens.forEach(i => { if (i.fichaId === o.id) i.fichaId = d.id })
  const pessoa = d.tipo === 'personagem'
  l.relacoes.forEach(r => { if (r.a === o.id) r.a = d.id; if (r.b === o.id) r.b = d.id })
  l.relacoes = l.relacoes.filter((r, i) => pessoa && r.a !== r.b && l.relacoes.findIndex(x => x.rotulo === r.rotulo && ((x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a))) === i || (!pessoa && r.a !== d.id && r.b !== d.id))
  l.cenas.forEach(c => { if (c.pov === o.id) c.pov = d.id; if (c.lugarId === o.id) c.lugarId = d.id })
  l.cenas.forEach(c => { c.personagens = [...new Set(c.personagens.map(p => (p === o.id ? d.id : p)))].filter(p => pessoa || p !== d.id) })
  l.mapas?.forEach(m => m.simbolos.forEach(s => { if (s.fichaId === o.id) s.fichaId = d.id }))
  l.fichas = l.fichas.filter(f => f.id !== o.id)
  l.distintas = l.distintas?.filter(p => !p.includes(o.id))
}

/** Um nome é só a primeira palavra do outro ("Santana" e "Santana vermelho"). */
const primeiraPalavra = (a: string, b: string) => { const [c, g] = a.length < b.length ? [a, b] : [b, a]; return c.length > 2 && !c.includes(' ') && g.startsWith(c + ' ') }

/** Junta o que é certamente repetido: mesmo tipo e mesmo nome (sem contar acento e maiúsculas) ou, em lugares e objetos, nome que só ganhou um complemento. Devolve quantas fichas saíram. */
export function juntarCertas(l: Livro) {
  let n = 0
  for (let mudou = true; mudou;) {
    mudou = false
    busca: for (const a of l.fichas) for (const b of l.fichas) {
      if (a === b || a.tipo !== b.tipo) continue
      const x = sem(a.nome), y = sem(b.nome)
      if (x !== y && !(a.tipo !== 'personagem' && primeiraPalavra(x, y))) continue
      const [fica, sai] = peso(b) > peso(a) ? [b, a] : [a, b]
      // entre "Julia" e "Júlia", vale a grafia com acento
      if (x === y && sai.nome !== fica.nome && sai.nome.normalize('NFD').length > fica.nome.normalize('NFD').length) fica.nome = sai.nome
      juntar(l, fica.id, sai.id)
      n++
      mudou = true
      break busca
    }
  }
  return n
}

export interface Suspeita { a: Ficha; b: Ficha; motivo: string }
export const chavePar = (a: string, b: string) => [a, b].sort().join('|')

/** Pares que parecem a mesma coisa, mas que só o autor pode confirmar. */
export function suspeitas(l: Livro): Suspeita[] {
  const out: Suspeita[] = [], negadas = new Set(l.distintas ?? [])
  const por = (a: Ficha, b: Ficha, motivo: string) => { if (!negadas.has(chavePar(a.id, b.id)) && !out.some(s => chavePar(s.a.id, s.b.id) === chavePar(a.id, b.id))) out.push({ a, b, motivo }) }
  for (const [i, a] of l.fichas.entries()) for (const b of l.fichas.slice(i + 1)) {
    const x = sem(a.nome), y = sem(b.nome)
    if (a.tipo !== b.tipo) {
      if (x === y || nomesDe(a).some(n => nomesDe(b).some(m => sem(n) === sem(m)))) por(a, b, 'mesmo nome em gavetas diferentes')
      continue
    }
    if (nomesDe(a).some(n => nomesDe(b).some(m => sem(n) === sem(m)))) { por(a, b, 'têm um nome em comum'); continue }
    if (a.tipo !== 'personagem') {
      // "Armazém de Franky Scott" e "Armazém do Franky Scott"
      const miolo = (t: string) => t.split(/\s+/).filter(w => !/^(?:de|do|da|dos|das|o|a|os|as)$/.test(w)).join(' ')
      if (miolo(x) === miolo(y)) por(a, b, 'nomes quase iguais')
      continue
    }
    for (const [longa, curta] of [[a, b], [b, a]]) {
      const c = sem(curta.nome)
      if (c.includes(' ') || c.length < 3) continue
      if (nomesDe(longa).some(n => sem(n).split(/\s+/).slice(1).includes(c))) { por(longa, curta, `“${curta.nome}” pode ser o sobrenome`); break }
      const primeiro = sem(longa.nome).split(/\s+/)[0]
      if (primeiro.startsWith(c) && primeiro !== c) { por(longa, curta, `“${curta.nome}” pode ser o apelido`); break }
    }
  }
  return out
}

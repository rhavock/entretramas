import type { CategoriaVinculo, Relacao } from './types'

/** Categorias de vínculo do Painel. Cada uma tem cor e desenho de linha próprios, para não depender só da cor. */
export const CATEGORIAS: Record<CategoriaVinculo, { nome: string; cor: string; traco: string; desenho: string }> = {
  familiar: { nome: 'Familiar', cor: '#2f6b4f', traco: '', desenho: 'linha contínua' },
  romantica: { nome: 'Romântica', cor: '#b0436a', traco: '14 5', desenho: 'traços longos' },
  profissional: { nome: 'Profissional', cor: '#3a66a0', traco: '9 4 2 4', desenho: 'traço e ponto' },
  conflito: { nome: 'Conflito', cor: '#b23a2e', traco: '4 4', desenho: 'traços curtos' },
  amizade: { nome: 'Amizade', cor: '#c08a1e', traco: '1 6', desenho: 'pontilhada' },
  misteriosa: { nome: 'Misteriosa', cor: '#6b4fa0', traco: '12 4 2 4 2 4', desenho: 'traço e dois pontos' },
  indefinida: { nome: 'Indefinida', cor: '#7b7468', traco: '6 8', desenho: 'traços espaçados' },
}
export const ORDEM = Object.keys(CATEGORIAS) as CategoriaVinculo[]

const sem = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
const PISTAS: [CategoriaVinculo, RegExp][] = [
  ['familiar', /irma|pai |pai$|mae|filh|tio|tia|avo|prim[oa]|sobrinh|net[oa]|padrasto|madrasta|cunhad|sogr|genro|nora|padrinho|madrinha|afilhad|parente|gemeo/],
  ['romantica', /namorad|marid|espos|mulher de|amante|noiv|apaixonad|casad|ex-|amor|caso com|flert/],
  ['conflito', /inimig|rival|odeia|persegu|ameac|trai|mata|matou|vitima|suspeit|advers|chantag|desafeto|briga/],
  ['profissional', /chefe|colega|soci[oa]|funcionari|patra|patrao|empregad|mentor|alun|professor|cliente|parceir|subordinad|comanda|medic|advogad|assistente|secretari|motorista|contrat|trabalha/],
  ['amizade', /amig|companheir|aliad|confident|vizinh/],
  ['misteriosa', /misteri|segred|desconhecid|oculto/],
]
/** Deduz a categoria pelo texto do rótulo ("irmã de" é familiar). Serve para as relações antigas e para a varredura. */
export function categoriaDoRotulo(rotulo: string): CategoriaVinculo {
  const r = sem(rotulo)
  return PISTAS.find(([, re]) => re.test(r))?.[0] ?? 'indefinida'
}
export const categoriaDe = (r: Relacao): CategoriaVinculo => r.categoria ?? categoriaDoRotulo(r.rotulo)
export const estadoDe = (r: Relacao) => r.estado ?? 'confirmada'
export const corDe = (r: Relacao) => r.cor ?? CATEGORIAS[categoriaDe(r)].cor
export const tracoDe = (r: Relacao) => (r.traco === 'solida' ? '' : r.traco === 'tracejada' ? '10 6' : r.traco === 'pontilhada' ? '2 6' : CATEGORIAS[categoriaDe(r)].traco)

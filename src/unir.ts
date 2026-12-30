// Comparar e juntar duas cópias do mesmo livro: a deste aparelho com a da nuvem (sinc.ts) e a desta aba com a que outra
// aba do navegador gravou (store.ts). Capítulo a capítulo e campo a campo, fica o que mudou desde a cópia em comum.
import { guardarVersao } from './historico'
import type { Capitulo, Livro } from './types'

/** o que este aparelho sabe da última vez em que um livro ficou igual ao da nuvem */
export interface Base { rev: number; em: number; caps: Record<string, string>; ordem: string[]; campos: Record<string, string>; solto?: boolean; /** voltou da lixeira: sobe de novo, por cima da marca de excluído */ reviver?: boolean }

/** resumo curto de um valor, para saber se mudou sem guardar o valor inteiro */
export function resumo(v: unknown) {
  const s = JSON.stringify(v) ?? ''
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return s.length.toString(36) + ':' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
const FORA = new Set(['id', 'capitulos', 'atualizadoEm'])
const rCap = (c: Capitulo) => resumo([c.titulo, c.sub ?? '', c.html, !!c.avulsa, c.peca ?? '', c.o ?? null, ...(c.tit ? [c.tit] : []), ...(c.secao ? [c.secao] : []), ...(c.coresTit || c.coresSub ? [{ coresTit: c.coresTit, coresSub: c.coresSub }] : []), ...(c.ilus !== undefined ? [{ ilus: c.ilus }] : []), ...(c.mapa ? [{ mapa: c.mapa }] : [])])
const rCampos = (l: Livro) => { const o: Record<string, string> = {}; for (const [k, v] of Object.entries(l)) if (!FORA.has(k) && v !== undefined) o[k] = resumo(v); return o }
export const baseDe = (l: Livro, rev: number): Base => ({ rev, em: l.atualizadoEm, caps: Object.fromEntries(l.capitulos.map(c => [c.id, rCap(c)])), ordem: l.capitulos.map(c => c.id), campos: rCampos(l) })
const mesmaLista = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
export const igualBase = (l: Livro, b: Base) => { const n = baseDe(l, b.rev); return mesmaLista(n.ordem, b.ordem) && n.ordem.every(id => n.caps[id] === b.caps[id]) && Object.keys({ ...n.campos, ...b.campos }).every(k => n.campos[k] === b.campos[k]) }
/** dois livros têm o mesmo conteúdo (datas de edição à parte)? */
export function iguais(a: Livro, b: Livro) {
  if (!mesmaLista(a.capitulos.map(c => c.id), b.capitulos.map(c => c.id)) || a.capitulos.some((c, i) => rCap(c) !== rCap(b.capitulos[i]))) return false
  const ca = rCampos(a), cb = rCampos(b), ks = new Set([...Object.keys(ca), ...Object.keys(cb)])
  for (const k of ks) if (ca[k] !== cb[k]) return false
  return true
}

/** Avisados quando o mesmo capítulo foi mudado dos dois lados com textos diferentes: um fica, o outro vai para o histórico. */
export const aoConflito = new Set<(livro: string, ficou: Capitulo, saiu: Capitulo, qual: 'esta' | 'outra') => void>()

/** Junta o livro deste aparelho (L) com o da nuvem (R), sabendo como ele estava na última sincronização (base). */
export function juntar(L: Livro, R: Livro, base?: Base): Livro {
  const novoR = R.atualizadoEm > L.atualizadoEm
  const A = novoR ? R : L
  const res = { ...A } as Livro & Record<string, unknown>
  const eL = L as unknown as Record<string, unknown>, eR = R as unknown as Record<string, unknown>
  // campos fora dos capítulos (fichas, enredo, página, capa…): vale o lado que mudou; se os dois mudaram, o mais recente
  if (base) for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    if (FORA.has(k)) continue
    const hl = eL[k] === undefined ? undefined : resumo(eL[k]), hr = eR[k] === undefined ? undefined : resumo(eR[k]), hb = base.campos[k]
    if (hl === hr) continue
    // a posição do autor vai por conta própria: vale a mais recente, e não a do livro editado por último
    if (k === 'onde' && L.onde && R.onde) { res.onde = R.onde.em > L.onde.em ? R.onde : L.onde; continue }
    const v = hl === hb ? eR[k] : hr === hb ? eL[k] : (A as unknown as Record<string, unknown>)[k]
    if (v === undefined) delete res[k]; else res[k] = v
  }
  // imagens de abertura: a que está em uso num dos lados não pode faltar; mexidas nos dois, ficam as dos dois
  if (!base || (resumo(L.artes) !== base.campos.artes && resumo(R.artes) !== base.campos.artes)) {
    const todas = new Map([...R.artes ?? [], ...L.artes ?? []].map(a => [a.id, a]))
    if (todas.size) res.artes = [...todas.values()]
  }
  // diário de escrita: os dias dos dois aparelhos
  if (L.diario || R.diario) res.diario = { ...(novoR ? L : R).diario, ...A.diario }

  const bc = base?.caps ?? {}
  const mL = new Map(L.capitulos.map(c => [c.id, c])), mR = new Map(R.capitulos.map(c => [c.id, c]))
  const fica = new Map<string, Capitulo>()
  for (const id of new Set([...mL.keys(), ...mR.keys()])) {
    const l = mL.get(id), r = mR.get(id), b = bc[id]
    if (l && r) {
      const hl = rCap(l), hr = rCap(r)
      const v = hl === hr ? l : hl === b ? r : hr === b ? l : (r.em ?? 0) > (l.em ?? 0) || ((r.em ?? 0) === (l.em ?? 0) && novoR) ? r : l
      // o texto que não ficou entra no histórico de versões do capítulo
      if (l.html !== r.html) {
        void guardarVersao(L.id, v === l ? r : l, { forcar: true })
        if (hl !== b && hr !== b) aoConflito.forEach(f => f(L.id, v, v === l ? r : l, v === l ? 'esta' : 'outra'))
      }
      fica.set(id, v)
    } else {
      const so = (l ?? r)!
      // estava nos dois e um lado excluiu: sai, a não ser que o outro lado tenha mexido nele depois
      if (b !== undefined && rCap(so) === b) void guardarVersao(L.id, so, { forcar: true, excluido: true })
      else fica.set(id, so)
    }
  }
  // ordem dos capítulos: a do lado que a mudou; os capítulos novos do outro lado entram depois do vizinho que tinham
  const oL = L.capitulos.map(c => c.id), oR = R.capitulos.map(c => c.id)
  const usaR = base ? (mesmaLista(oL, base.ordem) ? true : mesmaLista(oR, base.ordem) ? false : novoR) : novoR
  const primeira = usaR ? oR : oL, segunda = usaR ? oL : oR
  const ordem = primeira.filter(id => fica.has(id))
  segunda.forEach((id, i) => {
    if (!fica.has(id) || ordem.includes(id)) return
    const p = i > 0 ? ordem.indexOf(segunda[i - 1]) : -1
    ordem.splice(p >= 0 ? p + 1 : i === 0 ? 0 : ordem.length, 0, id)
  })
  res.capitulos = ordem.map(id => fica.get(id)!)
  res.atualizadoEm = Math.max(L.atualizadoEm, R.atualizadoEm)
  return res
}

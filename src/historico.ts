// Histórico de versões dos capítulos: antes de um texto mudar, o que havia fica guardado à parte, neste navegador.
import { del, get, set, update } from 'idb-keyval'
import type { Capitulo, Livro } from './types'

export interface Versao { id: string; capId: string; titulo: string; html: string; em: number; palavras: number; excluido?: boolean }

const MAX = 15 // versões guardadas por capítulo
const INTERVALO = 10 * 60_000 // enquanto o autor escreve, uma versão nova a cada dez minutos
const ultimo = new Map<string, number>()
let fila: Promise<unknown> = Promise.resolve()
const contar = (html: string) => { const t = html.replace(/<[^>]+>/g, ' ').trim(); return t ? t.split(/\s+/).length : 0 }

export const lerVersoes = async (livroId: string) => (await get<Versao[]>('hist:' + livroId)) ?? []
export const apagarVersoes = (livroId: string) => Promise.all([del('hist:' + livroId), del('histp:' + livroId)])

/** Guarda o texto de um capítulo como ele está. Sem `forcar`, respeita o intervalo; a primeira mudança de cada sessão sempre guarda. */
export function guardarVersao(livroId: string, cap: Capitulo, o: { forcar?: boolean; excluido?: boolean } = {}) {
  const palavras = contar(cap.html)
  if (!palavras) return fila
  const k = livroId + '|' + cap.id, agora = Date.now()
  if (!o.forcar && agora - (ultimo.get(k) ?? 0) < INTERVALO) return fila
  ultimo.set(k, agora)
  const nova: Versao = { id: agora.toString(36) + Math.random().toString(36).slice(2, 6), capId: cap.id, titulo: cap.titulo, html: cap.html, em: agora, palavras, excluido: o.excluido }
  // lê e grava de uma vez: outra aba pode estar guardando uma versão do mesmo livro
  fila = fila.then(() => update<Versao[]>('hist:' + livroId, (v = []) => {
    const igual = v.find(x => x.capId === cap.id && x.html === cap.html)
    if (igual) { if (o.excluido) igual.excluido = true; return v }
    v.push(nova)
    const doCap = v.filter(x => x.capId === cap.id)
    const sobra = new Set(doCap.slice(0, Math.max(0, doCap.length - MAX)).map(x => x.id))
    return v.filter(x => !sobra.has(x.id))
  })).catch(() => {})
  return fila
}

/** Depois de recuperar um capítulo excluído, as versões dele deixam de constar como "excluído". */
export function desmarcarExcluido(livroId: string, capId: string, novoId: string) {
  fila = fila.then(async () => { const v = await lerVersoes(livroId); v.forEach(x => { if (x.capId === capId) { x.capId = novoId; delete x.excluido } }); await set('hist:' + livroId, v) }).catch(() => {})
  return fila
}

// ---------- Histórico do Universo, do Enredo e da Capa: o estado de cada parte antes de mudar ----------

export type Parte = 'universo' | 'enredo' | 'capa'
export interface VersaoParte { id: string; parte: Parte; em: number; dados: string; resumo: string }
const CAMPOS: Record<Parte, (keyof Livro)[]> = { universo: ['fichas', 'relacoes', 'distintas', 'linguas'], enredo: ['cenas'], capa: ['capa', 'marcaPagina'] }
const MAX_PARTE = 12
const visto = new Map<string, number>()

/** O estado de uma parte do livro, como texto, para comparar e guardar. */
export const fotoDe = (l: Livro, parte: Parte) => JSON.stringify(CAMPOS[parte].map(c => l[c] ?? null))
export function resumoDe(l: Livro, parte: Parte) {
  const n = (q: number, um: string, mais: string) => `${q} ${q === 1 ? um : mais}`
  if (parte === 'universo') return `${n(l.fichas.length, 'ficha', 'fichas')}, ${n(l.relacoes.length, 'vínculo', 'vínculos')}`
  if (parte === 'enredo') return n(l.cenas.length, 'cena', 'cenas')
  return l.capa ? `Capa ${l.capa.modelo ?? ''}${l.capa.subtitulo ? ` · “${l.capa.subtitulo.slice(0, 40)}”` : ''}`.trim() : 'Capa ainda não montada'
}
export const lerPartes = async (livroId: string) => (await get<VersaoParte[]>('histp:' + livroId)) ?? []

/**
 * Chamado a cada edição do livro: se a parte mudou, guarda como ela estava. Como nos capítulos, no máximo uma versão a cada
 * dez minutos; a primeira mudança de cada sessão sempre guarda. A comparação é espaçada para não pesar enquanto o autor digita.
 */
export function vigiarPartes(antes: Livro, depois: Livro) {
  const agora = Date.now()
  for (const parte of Object.keys(CAMPOS) as Parte[]) {
    const k = antes.id + '|' + parte
    if (agora - (ultimo.get(k) ?? 0) < INTERVALO || agora - (visto.get(k) ?? 0) < 4000) continue
    // sem mexer nos campos da parte, as referências continuam as mesmas na cópia editada? Não: a cópia é sempre nova. Compara-se o conteúdo.
    const foto = fotoDe(antes, parte)
    if (foto === fotoDe(depois, parte)) { visto.set(k, agora); continue }
    ultimo.set(k, agora)
    guardarParte(antes.id, parte, foto, resumoDe(antes, parte))
  }
}
export function guardarParte(livroId: string, parte: Parte, dados: string, resumo: string) {
  const agora = Date.now()
  fila = fila.then(async () => {
    const v = await lerPartes(livroId)
    if (v.some(x => x.parte === parte && x.dados === dados)) return
    v.push({ id: agora.toString(36) + Math.random().toString(36).slice(2, 6), parte, em: agora, dados, resumo })
    const daParte = v.filter(x => x.parte === parte)
    const sobra = new Set(daParte.slice(0, Math.max(0, daParte.length - MAX_PARTE)).map(x => x.id))
    await set('histp:' + livroId, v.filter(x => !sobra.has(x.id)))
  }).catch(() => {})
  return fila
}
/** Põe no livro o estado guardado de uma parte. */
export function aplicarParte(l: Livro, v: VersaoParte) {
  const valores = JSON.parse(v.dados) as unknown[], alvo = l as unknown as Record<string, unknown>
  CAMPOS[v.parte].forEach((c, i) => { if (valores[i] == null) delete alvo[c]; else alvo[c] = valores[i] })
}

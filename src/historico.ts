// Histórico de versões dos capítulos: antes de um texto mudar, o que havia fica guardado à parte, neste navegador.
import { del, get, set } from 'idb-keyval'
import type { Capitulo } from './types'

export interface Versao { id: string; capId: string; titulo: string; html: string; em: number; palavras: number; excluido?: boolean }

const MAX = 15 // versões guardadas por capítulo
const INTERVALO = 10 * 60_000 // enquanto o autor escreve, uma versão nova a cada dez minutos
const ultimo = new Map<string, number>()
let fila: Promise<unknown> = Promise.resolve()
const contar = (html: string) => { const t = html.replace(/<[^>]+>/g, ' ').trim(); return t ? t.split(/\s+/).length : 0 }

export const lerVersoes = async (livroId: string) => (await get<Versao[]>('hist:' + livroId)) ?? []
export const apagarVersoes = (livroId: string) => del('hist:' + livroId)

/** Guarda o texto de um capítulo como ele está. Sem `forcar`, respeita o intervalo; a primeira mudança de cada sessão sempre guarda. */
export function guardarVersao(livroId: string, cap: Capitulo, o: { forcar?: boolean; excluido?: boolean } = {}) {
  const palavras = contar(cap.html)
  if (!palavras) return fila
  const k = livroId + '|' + cap.id, agora = Date.now()
  if (!o.forcar && agora - (ultimo.get(k) ?? 0) < INTERVALO) return fila
  ultimo.set(k, agora)
  const nova: Versao = { id: agora.toString(36) + Math.random().toString(36).slice(2, 6), capId: cap.id, titulo: cap.titulo, html: cap.html, em: agora, palavras, excluido: o.excluido }
  fila = fila.then(async () => {
    const v = await lerVersoes(livroId)
    const igual = v.find(x => x.capId === cap.id && x.html === cap.html)
    if (igual) { if (o.excluido && !igual.excluido) { igual.excluido = true; await set('hist:' + livroId, v) } return }
    v.push(nova)
    const doCap = v.filter(x => x.capId === cap.id)
    const sobra = new Set(doCap.slice(0, Math.max(0, doCap.length - MAX)).map(x => x.id))
    await set('hist:' + livroId, v.filter(x => !sobra.has(x.id)))
  }).catch(() => {})
  return fila
}

/** Depois de recuperar um capítulo excluído, as versões dele deixam de constar como "excluído". */
export function desmarcarExcluido(livroId: string, capId: string, novoId: string) {
  fila = fila.then(async () => { const v = await lerVersoes(livroId); v.forEach(x => { if (x.capId === capId) { x.capId = novoId; delete x.excluido } }); await set('hist:' + livroId, v) }).catch(() => {})
  return fila
}

// Penas (gamificação), lado do site: conversa com o serviço, valida um livro em lotes e guarda o que a tela mostra.
import { create } from 'zustand'
import type { Livro } from './types'
import { textoDe } from './analise'
import { identidade, STRELLA } from './extracao'
import { useApp } from './store'
import { acesso } from './planos'

export interface EstadoPenas { palavras: number; paginas: number; analises: number; seguidos: number; conquistas: { id: string; em: number }[]; livros: { livro: string; palavras: number; finalizadoEm: number }[]; recompensas?: Recompensa[] }
export interface Recompensa { mes: string; lugar: number; desconto: number; creditos: number; resgatadaEm: number; paginas: number | null }
interface Resposta { estado: EstadoPenas; novas: string[]; contadas?: number; repetidas?: number; recusadas?: number; recusas?: { cap: string; trecho: string; motivo: string }[] }
export interface Resultado { contadas: number; repetidas: number; recusadas: number; recusas: { capitulo: string; trecho: string; motivo: string }[] }

interface Loja { estado: EstadoPenas | null; erro: string; fila: string[]; tirar(): void }
/** O que o serviço disse por último e as conquistas novas que ainda vão aparecer na tela. */
export const usePenas = create<Loja>(set => ({ estado: null, erro: '', fila: [], tirar: () => set(s => ({ fila: s.fila.slice(1) })) }))

async function pedir(rota: string, corpo: unknown = {}): Promise<Resposta> {
  if (!useApp.getState().sub.conta) throw new Error('Entre na sua conta para acumular penas.')
  let resp: Response
  try { resp = await fetch(`${STRELLA}/penas/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) } catch { throw new Error('Não foi possível falar com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j?.estado) throw new Error(j?.erro || 'As penas não responderam agora. Tente de novo em instantes.')
  usePenas.setState(s => ({ estado: j.estado, erro: '', fila: [...s.fila, ...(j.novas ?? [])] }))
  return j as Resposta
}

export interface Ranking { periodo: 'mes' | 'ano' | 'historico'; participo: boolean; nome: string; participantes: number; posicao: number; minhasPaginas: number; lista: { pos: number; nome: string; paginas: number; eu: boolean }[] }
/** Consulta o ranking; com `acao`, entra (com o nome público) ou sai dele antes de consultar. */
export async function pedirRanking(periodo: Ranking['periodo'], acao?: { participar: string } | 'sair'): Promise<Ranking> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/penas/${acao === 'sair' ? 'sair' : acao ? 'participar' : 'ranking'}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ periodo, ...(acao && acao !== 'sair' ? { nome: acao.participar } : {}) }) }) } catch { throw new Error('Não foi possível falar com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j?.ranking) throw new Error(j?.erro || 'O ranking não respondeu agora. Tente de novo em instantes.')
  return j.ranking as Ranking
}

export async function carregarPenas() {
  try { await pedir('ver') } catch (e) { usePenas.setState({ erro: (e as Error).message }) }
}
/** Resgata a recompensa de um mês: os créditos de imagem entram na conta deste aparelho e o desconto fica registrado na assinatura. */
export async function resgatar(mes: string) {
  const j = (await pedir('resgatar', { mes })) as Resposta & { resgatada?: { desconto: number; creditos: number } }
  const r = j.resgatada
  if (r) useApp.getState().setSub(s => { const ac = acesso(s); return { ...s, bonusImagens: (s.bonusImagens ?? 0) + r.creditos, desconto: { pct: r.desconto, mes, ...(ac.tipo === 'plano' ? { ate: ac.renovacao } : {}) } } })
  return r
}
export const finalizarLivro = (livro: Livro) => pedir('finalizar', { livro: livro.id })

const LOTE = 55_000 // caracteres por pedido
const contar = (t: string) => (t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]*[a-z][a-z0-9]*/g) ?? []).length
/** Os capítulos que contam para as penas: o texto do autor, sem as páginas prontas (rosto, sumário, créditos…). */
export const capitulosQueContam = (l: Livro) => l.capitulos.filter(c => !c.peca).map(c => ({ id: c.id, titulo: c.titulo, texto: textoDe(c.html).trim() })).filter(c => c.texto)
export const palavrasDoLivro = (l: Livro) => capitulosQueContam(l).reduce((s, c) => s + contar(c.texto), 0)

/** Manda o texto do livro para validação, em lotes. O texto vai ao serviço e à Strella; nada dele fica guardado lá. */
export async function validarLivro(livro: Livro, andar?: (fracao: number) => void): Promise<Resultado> {
  const caps = capitulosQueContam(livro)
  // capítulo maior que um lote vai em pedaços, cada um com o total de palavras do capítulo
  const pedacos = caps.flatMap(c => {
    if (c.texto.length <= LOTE) return [{ id: c.id, texto: c.texto, palavras: contar(c.texto) }]
    const total = contar(c.texto), out: { id: string; texto: string; palavras: number }[] = []
    let atual = ''
    for (const p of c.texto.split('\n')) {
      if (atual && atual.length + p.length > LOTE) { out.push({ id: c.id, texto: atual, palavras: total }); atual = '' }
      atual += (atual ? '\n' : '') + p.slice(0, LOTE)
    }
    if (atual) out.push({ id: c.id, texto: atual, palavras: total })
    return out
  })
  const lotes: (typeof pedacos)[] = []
  let tam = 0
  for (const p of pedacos) {
    if (!lotes.length || tam + p.texto.length > LOTE) { lotes.push([]); tam = 0 }
    lotes.at(-1)!.push(p); tam += p.texto.length
  }
  const titulo = new Map(caps.map(c => [c.id, c.titulo]))
  const r: Resultado = { contadas: 0, repetidas: 0, recusadas: 0, recusas: [] }
  for (const [i, lote] of lotes.entries()) {
    andar?.(i / lotes.length)
    const j = await pedir('validar', { livro: livro.id, capitulos: lote })
    r.contadas += j.contadas ?? 0; r.repetidas += j.repetidas ?? 0; r.recusadas += j.recusadas ?? 0
    r.recusas.push(...(j.recusas ?? []).map(x => ({ capitulo: titulo.get(x.cap) ?? '', trecho: x.trecho, motivo: x.motivo })))
  }
  andar?.(1)
  return r
}

/** Um toque curto de dois sinos, feito na hora (sem arquivo de som). */
export function tocarConquista() {
  try {
    const ctx = new AudioContext()
    for (const [i, f] of [880, 1318.5].entries()) {
      const o = ctx.createOscillator(), g = ctx.createGain(), t = ctx.currentTime + i * 0.14
      o.type = 'sine'; o.frequency.value = f
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.18, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g).connect(ctx.destination); o.start(t); o.stop(t + 1)
    }
    setTimeout(() => void ctx.close(), 1500)
  } catch { /* sem som neste navegador */ }
}

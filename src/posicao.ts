// O lugar em que o autor estava no manuscrito: a passagem que ele lia, o cursor, o zoom, o painel e o modo foco.
//
// Três decisões moldam este arquivo.
//
// Primeira: a passagem é guardada pelo texto, e não pela página nem pelo pixel. Página muda quando muda a letra, a
// margem ou o aparelho; o parágrafo continua sendo o mesmo. Guarda-se o capítulo, qual parágrafo, qual letra dele
// estava no alto da tela e a que distância do alto. Para reconhecer o parágrafo depois que outros entraram ou saíram
// antes dele, vai junto um resumo do começo e do fim — um número, e não o texto: a posição não é lugar de guardar
// pedaço de manuscrito (RN10).
//
// Segunda: há dois lugares de guarda. O navegador grava na hora, inclusive no instante em que a janela fecha, quando
// o banco já não dá tempo. O livro leva a mesma anotação de tempos em tempos, e é por ele que a posição chega aos
// outros aparelhos, dentro da cópia cifrada da conta. Na abertura vale a mais recente das duas.
//
// Terceira: zoom, painel e modo foco não viajam. Um zoom de 125% escolhido no computador não serve no celular.
import type { Node as PMNode } from '@tiptap/pm/model'
import type { Livro, Lugar, Marca } from './types'
import { useApp } from './store'

export interface Vista { zoom?: number; /** em tela estreita: texto corrido, sem a folha */ texto?: boolean; painel?: string | null; foco?: boolean }
interface Guardado { dono: string; lugar?: Lugar; vista?: Vista }

const CHAVE = 'entretramas:lugar:'
const dono = () => useApp.getState().donoLocal ?? ''

function ler(id: string): Guardado | null {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE + id) ?? 'null') as Guardado | null
    return g && g.dono === resumo(dono()) ? g : null // o que outra conta deixou neste navegador não é deste autor
  } catch { return null }
}
function gravar(id: string, m: Partial<Guardado>) {
  try { localStorage.setItem(CHAVE + id, JSON.stringify({ ...ler(id), ...m, dono: resumo(dono()) })) } catch { /* sem espaço ou sem permissão: fica a cópia do livro */ }
}
export const guardarVista = (id: string, v: Vista) => gravar(id, { vista: v })
export const lerVista = (id: string): Vista => ler(id)?.vista ?? {}
export const guardarLugarAqui = (id: string, lugar: Lugar) => gravar(id, { lugar })
export const esquecerLugar = (id: string) => { try { localStorage.removeItem(CHAVE + id) } catch { /* nada a apagar */ } }

/** O lugar mais recente que se conhece deste livro, deste aparelho ou de outro, já num capítulo que existe. */
export function lugarDe(livro: Livro): Lugar | null {
  const aqui = ler(livro.id)?.lugar, la = livro.onde
  const l = !aqui ? la : !la ? aqui : aqui.em >= la.em ? aqui : la
  if (!l || !livro.capitulos.length) return null
  if (livro.capitulos.some(c => c.id === l.cap)) return l
  // o capítulo foi excluído: o ponto válido mais próximo é o começo do que ficou no lugar dele (RF06)
  const viz = livro.capitulos[Math.min(l.n ?? 0, livro.capitulos.length - 1)]
  return { cap: viz.id, pos: 1, em: l.em }
}

/** Resumo curto de um texto: serve para reconhecê-lo, não para lê-lo. */
export function resumo(s: string) {
  let h = 5381
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 33) ^ s.charCodeAt(i)) >>> 0
  return h.toString(36)
}
const TRECHO = 40
const pontas = (t: string): [string, string] => [resumo(t.slice(0, TRECHO)), resumo(t.slice(-TRECHO))]

/** Os blocos de texto do capítulo, na ordem, com a posição em que cada um começa. */
function blocos(doc: PMNode) {
  const out: { pos: number; tam: number; t: string }[] = []
  doc.descendants((n, pos) => { if (n.isTextblock) { out.push({ pos, tam: n.content.size, t: n.textContent }); return false } return true })
  return out
}

/** A marca de uma posição do documento. */
export function marcar(doc: PMNode, pos: number): Marca | undefined {
  const bs = blocos(doc)
  if (!bs.length) return undefined
  let i = bs.length - 1
  while (i > 0 && bs[i].pos > pos) i--
  const [ini, fim] = pontas(bs[i].t)
  return { b: i, d: Math.max(0, Math.min(bs[i].tam, pos - bs[i].pos - 1)), ini, fim }
}

/** Onde a marca está agora. O texto pode ter mudado: procura o mesmo parágrafo, do mais perto para o mais longe, e na falta dele fica o que ocupou o lugar. */
export function achar(doc: PMNode, m: Marca): number {
  const bs = blocos(doc)
  if (!bs.length) return 1
  const alvo = Math.min(m.b, bs.length - 1)
  const pts = bs.map(b => (b.t ? pontas(b.t) : null))
  const procurar = (serve: (p: [string, string]) => boolean) => {
    for (let k = 0; k < bs.length; k++) for (const i of [alvo - k, alvo + k]) if (pts[i] && serve(pts[i]!)) return i
    return -1
  }
  // o parágrafo intacto vale mais que o mexido, e o começo vale mais que o fim: refrões e falas curtas se repetem
  let i = procurar(p => p[0] === m.ini && p[1] === m.fim)
  if (i < 0) i = procurar(p => p[0] === m.ini)
  if (i < 0) i = procurar(p => p[1] === m.fim)
  if (i < 0) i = alvo
  return bs[i].pos + 1 + Math.min(m.d, bs[i].tam)
}

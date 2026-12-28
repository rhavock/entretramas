// O fundo da capa: degradê e textura, desenhados em milímetros e só com formas, sem arquivo de imagem nenhum.
// Por ser desenho, o mesmo fundo serve à prévia, ao PDF, ao TIFF, à miniatura e ao SVG vetorial, nítido em qualquer
// tamanho; e, por contar a partir do corte da frente, a frente sozinha é igual à frente da capa aberta.
import type { Capa, DegradeCapa, TexturaCapa } from './types'

type Rgb = [number, number, number]
const rgb = (h: string): Rgb => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255] }
const hex = (c: Rgb) => '#' + c.map(v => Math.round(v).toString(16).padStart(2, '0')).join('')
/** Mistura duas cores; `t` é quanto entra da segunda. */
export const misturar = (a: string, b: string, t: number) => { const x = rgb(a), y = rgb(b); return hex(x.map((v, i) => v + (y[i] - v) * t) as Rgb) }
/** A segunda cor que combina com um fundo: a mesma cor na sombra ou, se ela já é quase preta, um pouco mais clara. */
export function parDoFundo(fundo: string) {
  const [r, g, b] = rgb(fundo)
  return r * 0.3 + g * 0.59 + b * 0.11 < 46 ? misturar(fundo, '#ffffff', 0.28) : misturar(fundo, '#000000', 0.55)
}

// ---------- degradê ----------

type Area = [x: number, y: number, w: number, h: number]
/**
 * Por onde o degradê corre dentro de uma área. Reto: 0° vai de cima para baixo e 90° da esquerda para a direita, e as
 * pontas caem nos cantos, para as duas cores aparecerem inteiras em qualquer ângulo. Redondo: do meio até o canto.
 */
export function linhaDoDegrade(d: DegradeCapa, [x, y, w, h]: Area) {
  const cx = x + w / 2, cy = y + h / 2
  if (d.tipo === 'redondo') return { cx, cy, r: Math.hypot(w, h) / 2 }
  const t = (d.giro ?? 0) * Math.PI / 180, sx = Math.sin(t), sy = Math.cos(t), m = (Math.abs(w * sx) + Math.abs(h * sy)) / 2
  return { x1: cx - sx * m, y1: cy - sy * m, x2: cx + sx * m, y2: cy + sy * m }
}
export function tintaDoDegrade(g: CanvasRenderingContext2D, d: DegradeCapa, de: string, area: Area): CanvasGradient {
  const l = linhaDoDegrade(d, area)
  const t = l.r !== undefined ? g.createRadialGradient(l.cx, l.cy, 0, l.cx, l.cy, l.r) : g.createLinearGradient(l.x1, l.y1, l.x2, l.y2)
  t.addColorStop(0, de)
  const meio = Math.min(90, Math.max(10, d.meio ?? 50))
  if (meio !== 50) t.addColorStop(meio / 100, misturar(de, d.cor, 0.5))
  t.addColorStop(1, d.cor)
  return t
}

// ---------- texturas ----------

/** Um traço ou uma mancha do ladrilho. `tom`: luz e sombra vêm da textura; `cor` é a cor escolhida para o enfeite. */
interface Traco { d: string; tom: 'luz' | 'sombra' | 'cor'; alfa: number; /** espessura do traço; sem ela, a forma é cheia */ linha?: number }
export interface Ladrilho { lado: number; tracos: Traco[]; /** o desenho encosta nas bordas: cada ladrilho desenha também os vizinhos */ emenda?: boolean }

export const TEXTURAS: { id: TexturaCapa['id']; nome: string; enfeite?: boolean }[] = [
  { id: 'papel', nome: 'Papel artesanal' }, { id: 'linho', nome: 'Linho' }, { id: 'granulado', nome: 'Granulado' }, { id: 'gasta', nome: 'Gasta pelo tempo' },
  { id: 'listras', nome: 'Listras', enfeite: true }, { id: 'pontos', nome: 'Pontos', enfeite: true }, { id: 'losangos', nome: 'Losangos', enfeite: true }, { id: 'leques', nome: 'Leques', enfeite: true },
]
export const ehEnfeite = (id: TexturaCapa['id']) => !!TEXTURAS.find(t => t.id === id)?.enfeite

/** Sorteio com semente: a textura é a mesma em todas as telas e em todos os arquivos. */
function sorteio(s: number) { return () => { s = s + 0x6d2b79f5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296 } }
const n = (v: number) => String(Math.round(v * 100) / 100)

const prontos = new Map<string, Ladrilho>()
export function ladrilhoDe(id: TexturaCapa['id']): Ladrilho {
  let l = prontos.get(id)
  if (!l) prontos.set(id, l = fazer(id))
  return l
}
function fazer(id: TexturaCapa['id']): Ladrilho {
  const s = sorteio(id.length * 7919 + id.charCodeAt(0)), entre = (a: number, b: number) => a + s() * (b - a)
  /** riscos espalhados pelo ladrilho; o que passa da borda reaparece do outro lado, e a emenda não se vê */
  const riscos = (lado: number, quantos: number, comp: [number, number], ang?: number) => {
    let d = ''
    for (let i = 0; i < quantos; i++) {
      const c = entre(...comp), a = ang === undefined ? entre(0, Math.PI) : ang + entre(-0.12, 0.12), x = entre(0, lado), y = entre(0, lado), dx = Math.cos(a) * c, dy = Math.sin(a) * c, k = entre(-0.2, 0.2) * c
      for (const ox of [-lado, 0, lado]) for (const oy of [-lado, 0, lado]) {
        const x0 = x + ox, y0 = y + oy
        if (Math.max(x0, x0 + dx) < -1 || Math.min(x0, x0 + dx) > lado + 1 || Math.max(y0, y0 + dy) < -1 || Math.min(y0, y0 + dy) > lado + 1) continue
        d += c < 0.3 ? `M${n(x0)} ${n(y0)}l${n(dx)} ${n(dy)}` : `M${n(x0)} ${n(y0)}q${n(dx / 2 - dy / c * k)} ${n(dy / 2 + dx / c * k)} ${n(dx)} ${n(dy)}`
      }
    }
    return d
  }
  if (id === 'papel') return { lado: 40, tracos: [
    { d: riscos(40, 260, [0.8, 3]), tom: 'sombra', alfa: 0.16, linha: 0.09 }, { d: riscos(40, 260, [0.8, 3]), tom: 'luz', alfa: 0.2, linha: 0.09 },
    { d: riscos(40, 700, [0.05, 0.2]), tom: 'sombra', alfa: 0.14, linha: 0.16 }, { d: riscos(40, 700, [0.05, 0.2]), tom: 'luz', alfa: 0.16, linha: 0.16 },
  ] }
  if (id === 'granulado') return { lado: 30, tracos: [
    { d: riscos(30, 1500, [0.04, 0.12]), tom: 'sombra', alfa: 0.26, linha: 0.14 }, { d: riscos(30, 1500, [0.04, 0.12]), tom: 'luz', alfa: 0.2, linha: 0.14 },
  ] }
  if (id === 'gasta') return { lado: 60, tracos: [
    { d: riscos(60, 26, [6, 24]), tom: 'luz', alfa: 0.2, linha: 0.12 }, { d: riscos(60, 16, [5, 18]), tom: 'sombra', alfa: 0.26, linha: 0.14 },
    { d: riscos(60, 420, [0.05, 0.28]), tom: 'luz', alfa: 0.3, linha: 0.3 }, { d: riscos(60, 60, [0.1, 0.5]), tom: 'luz', alfa: 0.26, linha: 0.8 }, { d: riscos(60, 120, [0.05, 0.4]), tom: 'sombra', alfa: 0.24, linha: 0.5 },
  ] }
  if (id === 'linho') {
    // fios que se cruzam: cada um é partido em trechos, e o trecho que falta é onde o outro fio passa por cima
    const lado = 24, passo = 0.4, fio = (deitado: boolean, resto: number) => {
      let d = ''
      for (let i = resto; i * passo < lado - 0.01; i += 2) for (let p = -entre(0, 3); p < lado;) { const c = entre(1.2, 5); const a = n(Math.max(0, p)), b = n(Math.min(lado, p + c)), q = n((i + 0.5) * passo); if (p + c > 0) d += deitado ? `M${a} ${q}H${b}` : `M${q} ${a}V${b}`; p += c + entre(0.3, 1.1) }
      return d
    }
    return { lado, tracos: [
      { d: fio(true, 0), tom: 'sombra', alfa: 0.18, linha: 0.17 }, { d: fio(false, 0), tom: 'sombra', alfa: 0.18, linha: 0.17 },
      { d: fio(true, 1), tom: 'luz', alfa: 0.15, linha: 0.17 }, { d: fio(false, 1), tom: 'luz', alfa: 0.15, linha: 0.17 },
    ] }
  }
  const bola = (x: number, y: number, r: number) => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(r * 2)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-r * 2)} 0Z`
  if (id === 'listras') return { lado: 6, tracos: [{ d: 'M1.5 0H4.5V6H1.5Z', tom: 'cor', alfa: 0.3 }] }
  if (id === 'pontos') return { lado: 8, tracos: [{ d: bola(2, 2, 0.65) + bola(6, 6, 0.65), tom: 'cor', alfa: 0.6 }] }
  if (id === 'losangos') return { lado: 10, emenda: true, tracos: [{ d: 'M0 0L10 10M10 0L0 10', tom: 'cor', alfa: 0.55, linha: 0.14 }, { d: 'M5 4.2L5.8 5L5 5.8L4.2 5ZM0 -.8L.8 0L0 .8L-.8 0Z', tom: 'cor', alfa: 0.75 }] }
  const leque = (x: number, y: number) => [6, 4.2, 2.4].map(r => `M${n(x - r)} ${y}A${r} ${r} 0 0 1 ${n(x + r)} ${y}`).join('')
  return { lado: 12, emenda: true, tracos: [{ d: leque(6, 6) + leque(0, 12) + leque(12, 12), tom: 'cor', alfa: 0.55, linha: 0.16 }] }
}
/** Cor e opacidade com que um traço sai, conforme a força pedida (50% é a do desenho original). */
export const tomDe = (t: Traco, x: TexturaCapa, padrao: string) => ({ cor: t.tom === 'luz' ? '#ffffff' : t.tom === 'sombra' ? '#000000' : x.cor ?? padrao, alfa: Math.min(1, t.alfa * (x.forca ?? 50) / 50) })
/** Os lugares, em ladrilhos, em que o desenho se repete dentro de um só. */
export const vizinhos = (l: Ladrilho, lado = l.lado) => (l.emenda ? [-1, 0, 1].flatMap(i => [-1, 0, 1].map(j => [i * lado, j * lado] as const)) : [[0, 0] as const])

const pintados = new Map<string, HTMLCanvasElement>()
/** O ladrilho em pontos, no tamanho em que vai aparecer. */
function pintarLadrilho(x: TexturaCapa, padrao: string, px: number): HTMLCanvasElement {
  const chave = JSON.stringify([x, padrao, px]), feito = pintados.get(chave)
  if (feito) return feito
  const l = ladrilhoDe(x.id), cv = document.createElement('canvas'), g = cv.getContext('2d')!
  cv.width = cv.height = px
  g.scale(px / l.lado, px / l.lado)
  g.lineCap = 'round'
  for (const t of l.tracos) {
    const { cor, alfa } = tomDe(t, x, padrao), p = new Path2D(t.d)
    g.globalAlpha = alfa; g.fillStyle = g.strokeStyle = cor; g.lineWidth = t.linha ?? 0
    for (const [i, j] of vizinhos(l)) { g.save(); g.translate(i, j); if (t.linha) g.stroke(p); else g.fill(p); g.restore() }
  }
  if (pintados.size > 24) pintados.clear()
  pintados.set(chave, cv)
  return cv
}

/** Cobre a área com a textura, contada a partir de `origem`. */
export function texturizar(g: CanvasRenderingContext2D, x: TexturaCapa, padrao: string, area: Area, origem: [number, number]) {
  const lado = ladrilhoDe(x.id).lado * (x.tamanho ?? 100) / 100
  g.save()
  g.beginPath(); g.rect(...area); g.clip()
  g.translate(...origem)
  const [ax, ay, w, h] = area, onde: Area = [ax - origem[0], ay - origem[1], w, h]
  const vetor = g as unknown as { ladrilho?(x: TexturaCapa, padrao: string, lado: number, area: Area): void }
  if (vetor.ladrilho) vetor.ladrilho(x, padrao, lado, onde)
  else {
    const px = Math.max(8, Math.round(lado * g.getTransform().a)), p = g.createPattern(pintarLadrilho(x, padrao, px), 'repeat')
    if (p) { p.setTransform(new DOMMatrix().scale(lado / px)); g.fillStyle = p; g.fillRect(...onde) }
  }
  g.restore()
}

/** Uma amostra da textura sobre o fundo da capa, para o autor escolher pelo olho. */
export function amostra(c: Capa, id: TexturaCapa['id'], lado = 56): string {
  const cv = document.createElement('canvas'), g = cv.getContext('2d')!, mm = 18
  cv.width = cv.height = lado * 2
  g.scale(lado * 2 / mm, lado * 2 / mm)
  g.fillStyle = c.fundo; g.fillRect(0, 0, mm, mm)
  texturizar(g, { ...(c.textura?.id === id ? c.textura : {}), id, tamanho: 100 }, c.destaque, [0, 0, mm, mm], [0, 0])
  return cv.toDataURL()
}

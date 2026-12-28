// O texto com efeito: lê o texto de uma caixa, pergunta à conta do arco onde vai cada letra e a desenha.
//
// O texto de verdade continua dentro da caixa, em linha reta, e é ele que se edita, se procura e se conta. A curva é
// um desenho por cima, refeito a cada mudança. Se o desenho faltar em algum lugar, o que aparece é o texto reto:
// um efeito pode deixar de ser visto, o conteúdo não (RN05).
//
// O desenho é SVG, letra por letra, na mesma fonte da folha: continua vetor na impressão e no e-book.
import { comporArco, type Alinha, type Composto, type LetraArco, type LinhaArco } from './arco'

export const LETRAS = ['maiusculas', 'minusculas'] as const
export const comLetras = (t: string, modo: string | null | undefined) => (modo === 'maiusculas' ? t.toLocaleUpperCase('pt-BR') : modo === 'minusculas' ? t.toLocaleLowerCase('pt-BR') : t)

/** Escreve no texto a caixa alta ou baixa que na tela é só estilo: quem mede ou exporta lê o texto, e não o estilo. */
export function assentarLetras(raiz: ParentNode) {
  for (const cx of raiz.querySelectorAll<HTMLElement>('[data-caixa][data-letras]')) {
    const tw = (cx.ownerDocument ?? document).createTreeWalker(cx, NodeFilter.SHOW_TEXT)
    for (let n: Node | null; (n = tw.nextNode());) n.nodeValue = comLetras(n.nodeValue ?? '', cx.getAttribute('data-letras'))
  }
}

/** O que não tem como seguir uma curva. Uma caixa com uma destas peças mostra o texto reto, e o painel diz por quê. */
const RETO = 'img, hr, table, ul, ol, sup[data-nota], sup[data-nota-n], [data-caixa]'
/** O que o editor põe no meio do texto e não é texto. */
const ALHEIO = '.ProseMirror-separator, .ProseMirror-trailingBreak, .ProseMirror-gapcursor, .pg-quebra, [data-sem-pdf]'

const dentroDe = (caixa: Element) => caixa.querySelector<HTMLElement>(':scope > .cx-dentro')
const curvaDe = (caixa: Element) => Number(caixa.getAttribute('data-curva')) || 0
export const giroDe = (el: Element) => (el.hasAttribute('data-caixa') ? Number(el.getAttribute('data-giro')) || 0 : 0)
export const aceitaCurva = (caixa: Element) => { const d = dentroDe(caixa); return !!d && !d.querySelector(RETO) }

/** Onde o elemento começa e termina na vertical, desfeito o giro: é o lugar que ele ocupa na fila do texto. */
export function reto(el: HTMLElement, escala = 1): { top: number; bottom: number } {
  const r = el.getBoundingClientRect()
  if (!giroDe(el)) return r
  const meio = (r.top + r.bottom) / 2, h = el.offsetHeight * escala / 2
  return { top: meio - h, bottom: meio + h }
}

/** Uma letra com tudo o que é preciso para desenhá-la. `de` é o elemento de onde ela saiu, para quem precisa do estilo dele. */
export interface Glifo { t: string; x: number; y: number; ang: number; larg: number; /** a largura da letra sozinha, sem o ajuste com a seguinte */ so: number; fonte: string; px: number; cor: string | null; u: boolean; s: boolean; de: HTMLElement }
export interface Arranjo { glifos: Glifo[]; largura: number; altura: number; uso: number; texto: string }

let tela: CanvasRenderingContext2D | null = null
const regua = () => (tela ??= document.createElement('canvas').getContext('2d')!)
const segmentos = new Intl.Segmenter('pt-BR', { granularity: 'grapheme' })

/** Compõe o texto da caixa sobre a curva dela. Nulo quando não há curva, não há texto ou há algo que não se curva. */
export function arranjar(caixa: HTMLElement): Arranjo | null {
  const curva = curvaDe(caixa), dentro = dentroDe(caixa)
  if (!curva || !dentro || !aceitaCurva(caixa)) return null
  const cx = getComputedStyle(caixa), n = (v: string) => parseFloat(v) || 0
  const largura = caixa.clientWidth - n(cx.paddingLeft) - n(cx.paddingRight)
  if (largura < 4) return null
  const espaco = n(cx.letterSpacing), modo = caixa.getAttribute('data-letras'), ctx = regua()
  type Fonte = Omit<Glifo, 'x' | 'y' | 'ang' | 't' | 'larg' | 'so'>
  const linhas: (LinhaArco & { fontes: (Fonte & { so: number })[] })[] = []

  for (const b of dentro.querySelectorAll<HTMLElement>('p, h1, h2, h3, h4, h5, h6, pre')) {
    const cs = getComputedStyle(b), alt = n(cs.lineHeight) || n(cs.fontSize) * 1.2
    const ta = cs.textAlign
    // justificado é o padrão do parágrafo, e numa curva não quer dizer nada: ali o natural é o meio
    const alinha: Alinha = ta === 'left' || ta === 'start' ? 'inicio' : ta === 'right' || ta === 'end' ? 'fim' : 'centro'
    let l: (typeof linhas)[number]
    const abrir = (folga: number) => { l = { letras: [], fontes: [], alinha, passo: alt + folga }; linhas.push(l) }
    abrir(n(cs.paddingTop) + n(cs.paddingBottom) + n(cs.marginTop) + n(cs.marginBottom))
    const andar = (no: Node) => {
      for (const f of no.childNodes) {
        if (f.nodeType === 1) { const e = f as Element; if (e.matches(ALHEIO)) continue; if (e.tagName === 'BR') abrir(0); else andar(e); continue }
        const texto = comLetras((f.textContent ?? '').replace(/[\u00ad\n]/g, ''), modo), pai = f.parentElement
        if (f.nodeType !== 3 || !texto || !pai) continue
        const s = getComputedStyle(pai), fonte = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
        ctx.font = fonte
        const m = ctx.measureText('x'), asc = m.fontBoundingBoxAscent, desc = m.fontBoundingBoxDescent
        l.passo = Math.max(l.passo, n(s.lineHeight))
        const estilo: Fonte = { fonte, px: n(s.fontSize), cor: s.color === cx.color ? null : s.color, u: !!pai.closest('u, a[href]'), s: !!pai.closest('s, del, strike'), de: pai }
        const ts = [...segmentos.segment(texto)].map(x => x.segment)
        ts.forEach((t, i) => {
          // a largura até a letra seguinte já traz o ajuste entre as duas; f com i ou l viraria uma letra só, e aqui cada uma é uma
          const prox = ts[i + 1], junta = prox && !(t === 'f' && /^[fijlt]/.test(prox))
          const larg = junta ? ctx.measureText(t + prox).width - ctx.measureText(prox).width : ctx.measureText(t).width, so = ctx.measureText(t).width
          l.letras.push({ t, larg, asc, desc } as LetraArco)
          l.fontes.push({ ...estilo, so })
        })
      }
    }
    andar(b)
  }
  // linha vazia no começo ou no fim não puxa o arco para fora do lugar
  const vazia = (l: LinhaArco | undefined) => !!l && !l.letras.some(x => x.t.trim())
  while (vazia(linhas[0])) linhas.shift()
  while (vazia(linhas.at(-1))) linhas.pop()
  if (!linhas.length) return null
  // o espaço esquecido na ponta da linha tiraria o texto do meio
  for (const l of linhas) { while (l.letras.length && !l.letras.at(-1)!.t.trim()) { l.letras.pop(); l.fontes.pop() } while (l.letras.length && !l.letras[0].t.trim()) { l.letras.shift(); l.fontes.shift() } }
  const c: Composto = comporArco(linhas, largura, curva, espaco)
  const glifos = c.postas.map(p => { const l = linhas[p.linha], x = l.letras[p.letra]; return { ...l.fontes[p.letra], t: x.t, larg: x.larg, x: p.x, y: p.y, ang: p.ang } }).filter(g => g.t.trim() || g.u || g.s)
  return { glifos, largura, altura: c.altura, uso: c.uso, texto: linhas.map(l => l.letras.map(x => x.t).join('')).join(' ') }
}

const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const r2 = (v: number) => String(Math.round(v * 100) / 100)

/** O desenho por dentro do SVG. */
function miolo(a: Arranjo): string {
  return a.glifos.map(g => {
    const cor = g.cor ? ` fill="${xml(g.cor)}"` : '', lugar = `translate(${r2(g.x)} ${r2(g.y)}) rotate(${r2(g.ang)})`
    const traco = (y: number) => `<line transform="${lugar}" x1="-0.4" x2="${r2(g.larg + 0.4)}" y1="${r2(y)}" y2="${r2(y)}" stroke="${g.cor ? xml(g.cor) : 'currentColor'}" stroke-width="${r2(g.px * 0.05)}"/>`
    return (g.t.trim() ? `<text transform="${lugar}" style="font:${xml(g.fonte)}"${cor}>${xml(g.t)}</text>` : '') + (g.u ? traco(g.px * 0.12) : '') + (g.s ? traco(-g.px * 0.24) : '')
  }).join('')
}

/** O SVG inteiro, como texto: para o arquivo do e-book, onde ele cresce com a coluna. */
export function svgDe(a: Arranjo, giro = 0): string {
  // o giro entra no próprio desenho: muitos leitores ignoram a rotação escrita no estilo
  const t = giro * Math.PI / 180, W = a.largura, H = a.altura, w = giro ? Math.abs(W * Math.cos(t)) + Math.abs(H * Math.sin(t)) : W, h = giro ? Math.abs(W * Math.sin(t)) + Math.abs(H * Math.cos(t)) : H
  const dentro = giro ? `<g transform="translate(${r2(w / 2)} ${r2(h / 2)}) rotate(${r2(giro)}) translate(${r2(-W / 2)} ${r2(-H / 2)})">${miolo(a)}</g>` : miolo(a)
  return `<svg xmlns="http://www.w3.org/2000/svg" role="img" aria-label="${xml(a.texto)}" viewBox="0 0 ${r2(w)} ${r2(h)}" width="${r2(Math.min(100, w / W * 100))}%" fill="currentColor" style="display:block;overflow:visible;margin:0 auto">${dentro}</svg>`
}

const NS = 'http://www.w3.org/2000/svg'
const feito = new WeakMap<Element, string>()
const guardado = new WeakMap<Element, Arranjo>()
/** O arranjo que está desenhado agora na caixa. */
export const arranjoDe = (caixa: Element) => (caixa.classList.contains('curvada') ? guardado.get(caixa) ?? null : null)

/** Desenha a curva da caixa, ou a desfaz quando ela não tem mais nenhuma. Refaz só o que mudou. */
export function desenharCurva(caixa: HTMLElement): Arranjo | null {
  const a = arranjar(caixa)
  let svg = caixa.querySelector<SVGSVGElement>(':scope > svg.cx-curva')
  if (!a) {
    svg?.remove()
    caixa.classList.remove('curvada', 'excede')
    caixa.removeAttribute('data-uso')
    return null
  }
  if (!svg) {
    svg = document.createElementNS(NS, 'svg')
    svg.setAttribute('class', 'cx-curva')
    svg.setAttribute('data-sem-pdf', '')
    svg.setAttribute('fill', 'currentColor')
    svg.setAttribute('aria-hidden', 'true') // o texto de verdade está ao lado, e é ele que o leitor de tela lê
    caixa.append(svg)
  }
  const dentro = miolo(a), chave = r2(a.largura) + '|' + r2(a.altura) + '|' + dentro
  if (feito.get(svg) !== chave) {
    feito.set(svg, chave)
    svg.setAttribute('width', r2(a.largura)); svg.setAttribute('height', r2(a.altura)); svg.setAttribute('viewBox', `0 0 ${r2(a.largura)} ${r2(a.altura)}`)
    svg.innerHTML = dentro
  }
  guardado.set(caixa, a)
  caixa.classList.add('curvada')
  caixa.classList.toggle('excede', a.uso > 1.005)
  caixa.setAttribute('data-uso', r2(a.uso))
  return a
}

/** Desenha as curvas de uma cópia estática do capítulo (a medição, a prévia, o PDF). */
export function curvarTudo(raiz: ParentNode) {
  for (const cx of raiz.querySelectorAll<HTMLElement>('[data-caixa][data-curva]')) desenharCurva(cx)
}

/**
 * O elemento com efeito como figura, para o Word, que não tem como receber letra por letra num lugar exato. Sai do
 * mesmo arranjo, em 600 pontos por polegada no papel, com o fundo transparente.
 */
export function comoFigura(caixa: HTMLElement): string | null {
  const W = caixa.offsetWidth, H = caixa.offsetHeight
  if (!W || !H) return null
  const k = Math.min(6.25, 8000 / Math.max(W, H)), c = document.createElement('canvas')
  c.width = Math.ceil(W * k); c.height = Math.ceil(H * k)
  const ctx = c.getContext('2d')
  if (!ctx) return null
  ctx.scale(k, k)
  const cs = getComputedStyle(caixa), traco = caixa.hasAttribute('data-borda') ? parseFloat(cs.borderTopWidth) || 1 : 0
  if (caixa.hasAttribute('data-fundo')) { ctx.fillStyle = cs.backgroundColor; ctx.fillRect(0, 0, W, H) }
  if (traco) { ctx.strokeStyle = cs.borderTopColor; ctx.lineWidth = traco; ctx.strokeRect(traco / 2, traco / 2, W - traco, H - traco) }
  const a = arranjoDe(caixa), corBase = cs.color
  // a medição do giro atrapalharia a leitura do lugar das palavras: ele sai por um instante e volta
  const antes = caixa.style.transform
  caixa.style.transform = 'none'
  const base = caixa.getBoundingClientRect(), esc = base.width / W || 1
  const riscar = (x: number, larg: number, px: number, u: boolean, s: boolean) => { if (u) ctx.fillRect(x, px * 0.1, larg, px * 0.05); if (s) ctx.fillRect(x, -px * 0.265, larg, px * 0.05) }
  if (a) {
    const r = caixa.querySelector(':scope > svg.cx-curva')!.getBoundingClientRect()
    for (const g of a.glifos) {
      ctx.save()
      ctx.translate((r.left - base.left) / esc + g.x, (r.top - base.top) / esc + g.y); ctx.rotate(g.ang * Math.PI / 180)
      ctx.font = g.fonte; ctx.fillStyle = g.cor ?? corBase
      ctx.fillText(g.t, 0, 0); riscar(-0.4, g.larg + 0.8, g.px, g.u, g.s)
      ctx.restore()
    }
  } else {
    const faixa = document.createRange(), tw = document.createTreeWalker(caixa, NodeFilter.SHOW_TEXT)
    for (let n: Node | null; (n = tw.nextNode());) {
      const pai = n.parentElement, t = n.textContent ?? ''
      if (!pai || pai.closest('[data-sem-pdf]')) continue
      const s = getComputedStyle(pai)
      ctx.font = `${s.fontStyle} ${s.fontWeight} ${s.fontSize} ${s.fontFamily}`
      ctx.letterSpacing = s.letterSpacing === 'normal' ? '0px' : s.letterSpacing
      ctx.fillStyle = s.color
      const asc = ctx.measureText('x').fontBoundingBoxAscent
      for (const m of t.matchAll(/\S+/g)) {
        faixa.setStart(n, m.index); faixa.setEnd(n, m.index + m[0].length)
        const r = [...faixa.getClientRects()].find(q => q.width > 0)
        if (!r) continue
        ctx.save(); ctx.translate((r.left - base.left) / esc, (r.top - base.top) / esc + asc)
        ctx.fillText(m[0].replace(/\u00ad/g, ''), 0, 0)
        riscar(0, r.width / esc, parseFloat(s.fontSize), !!pai.closest('u, a[href]'), !!pai.closest('s, del, strike'))
        ctx.restore()
      }
    }
  }
  caixa.style.transform = antes
  return c.toDataURL('image/png')
}

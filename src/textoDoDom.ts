// Da página desenhada para o texto guardado, e de volta. O comentário de um leitor beta é preso a parágrafo e letra, não a
// um lugar da tela: por isso quem publica e quem lê passam o mesmo capítulo por aqui, e os dois chegam aos mesmos números,
// qualquer que seja o tamanho da tela, o zoom ou a página em que o trecho caiu.
import { textoDoBloco, type Bloco, type Pedaco } from './betaRegras'

/** Um pedaço de texto da página e as letras do parágrafo a que ele corresponde. */
export interface Fio { no: Text; de: number; ini: number; n: number }
export interface BlocoVivo { bloco: Bloco; fios: Fio[] }
export interface Ponto { b: number; o: number }
export interface Trecho { bloco: number; ini: number; blocoFim: number; fim: number }

const SEPARADOR = /^(\*\s*){1,5}$|^✦$/
/** desenho, não texto: a curva é riscada em cima da frase, que continua na página */
const DESENHO = 'svg, img, [data-sem-pdf]'
type Fios = { x: Pedaco[]; fios: Fio[]; n: number }

function linhaDe(el: Element): Fios {
  const l: Fios = { x: [], fios: [], n: 0 }
  desce(el, 0, l)
  return l
}
function por(l: Fios, t: string, m: number, no?: Text, de = 0) {
  if (!t) return
  const u = l.x[l.x.length - 1]
  if (u && (u[1] ?? 0) === m) u[0] += t; else l.x.push(m ? [t, m] : [t])
  if (no) l.fios.push({ no, de, ini: l.n, n: t.length })
  l.n += t.length
}
const simples = (t: string) => t.replace(/\u00a0/g, ' ')
function desce(pai: Node, m: number, l: Fios) {
  for (const no of pai.childNodes) {
    if (no.nodeType === 3) { por(l, simples((no as Text).data), m, no as Text); continue }
    if (no.nodeType !== 1) continue
    const e = no as Element
    if (e.matches(DESENHO)) continue
    if (e.tagName === 'BR') { por(l, '\n', m); continue }
    const nota = e.hasAttribute('data-nota-n')
    if (nota) por(l, '[', m)
    desce(e, m | (/^(STRONG|B)$/.test(e.tagName) ? 1 : 0) | (/^(EM|I)$/.test(e.tagName) ? 2 : 0), l)
    if (nota) por(l, ']', m)
  }
}
/** Junta outra linha a esta, como nas células de uma tabela. */
function juntar(l: Fios, outra: Fios) {
  for (const [t, m = 0] of outra.x) por(l, t, m)
  const base = l.n - outra.n
  l.fios.push(...outra.fios.map(f => ({ ...f, ini: f.ini + base })))
}

/** Os parágrafos de um capítulo já preparado para a página (`montar`, em medir.ts), cada um com o texto da tela que o forma. */
export function mapear(raiz: Element): BlocoVivo[] {
  const out: BlocoVivo[] = [], temVerso = !!raiz.querySelector('p[data-verso]')
  const guardar = (t: Bloco['t'], l: Fios) => {
    const texto = l.x.map(p => p[0]).join('')
    if (t === 'p' && SEPARADOR.test(texto.trim())) return void out.push({ bloco: { t: 's', x: [] }, fios: [] })
    if (texto.trim()) out.push({ bloco: { t, x: l.x }, fios: l.fios })
    // a linha em branco separa estrofes; na prosa, o espaço entre parágrafos já é da leitura
    else if (temVerso && out.length && out[out.length - 1].bloco.x.length) out.push({ bloco: { t: 'p', x: [] }, fios: [] })
  }
  const bloco = (el: Element, t: Bloco['t'] = 'p') => {
    if (el.matches(DESENHO)) return
    if (el.tagName === 'HR') { if (!el.hasAttribute('data-quebra')) out.push({ bloco: { t: 's', x: [] }, fios: [] }) }
    else if (/^H\d$/.test(el.tagName)) guardar('h', linhaDe(el))
    else if (el.tagName === 'BLOCKQUOTE') [...el.children].forEach(f => bloco(f, 'c'))
    else if (/^[UO]L$/.test(el.tagName)) [...el.children].forEach((li, i) => { const l: Fios = { x: [], fios: [], n: 0 }; por(l, el.tagName === 'OL' ? `${i + 1}. ` : '• ', 0); juntar(l, linhaDe(li)); guardar(t, l) })
    else if (el.hasAttribute('data-tabela')) for (const tr of el.querySelectorAll('tr')) { const l: Fios = { x: [], fios: [], n: 0 }; [...tr.children].forEach((c, i) => { if (i) por(l, ' · ', 0); juntar(l, linhaDe(c)) }); guardar(t, l) }
    else if (el.hasAttribute('data-nota-fim')) {
      // a lista de notas: na página é "1. texto"; no texto corrido, "[1] texto", como o número que a chama
      if (el.getAttribute('data-nota-fim') === 't') return
      const cru = linhaDe(el), m = /^(\d+)\. /.exec(cru.x.map(p => p[0]).join('')), l: Fios = { x: [], fios: [], n: 0 }
      if (!m) return guardar('c', cru)
      por(l, `[${m[1]}] `, 0)
      const tira = m[0].length, base = l.n - tira
      let pos = 0
      for (const [txt, marca = 0] of cru.x) { const resto = txt.slice(Math.max(0, tira - pos)); pos += txt.length; por(l, resto, marca) }
      l.fios = cru.fios.flatMap(f => { const corta = Math.max(0, tira - f.ini); return corta >= f.n ? [] : [{ no: f.no, de: f.de + corta, ini: f.ini + corta + base, n: f.n - corta }] })
      guardar('c', l)
    } else if (el.tagName === 'DIV') [...el.children].forEach(f => bloco(f, t))
    else guardar(el.hasAttribute('data-epigrafe') ? 'c' : t, linhaDe(el))
  }
  ;[...raiz.children].forEach(e => bloco(e))
  while (out.length && !out[out.length - 1].bloco.x.length) out.pop()
  return out
}

/** Onde cai no texto uma ponta da seleção. Se ela parou fora das letras (na margem, numa figura), vale a letra mais próxima para dentro. */
export function pontoDe(vivos: BlocoVivo[], no: Node, off: number, ponta: 'ini' | 'fim'): Ponto | null {
  const r = document.createRange()
  try { r.setStart(no, off); r.collapse(true) } catch { return null }
  let antes: Ponto | null = null
  for (let b = 0; b < vivos.length; b++) for (const f of vivos[b].fios) {
    if (f.no === no) {
      if (ponta === 'ini' ? off < f.de + f.n : off <= f.de + f.n) { if (ponta === 'fim' && off <= f.de) return antes; return { b, o: f.ini + Math.max(0, off - f.de) } }
      antes = { b, o: f.ini + f.n }
    } else if (r.comparePoint(f.no, f.de) >= 0) return ponta === 'ini' ? { b, o: f.ini } : antes
    else antes = { b, o: f.ini + f.n }
  }
  return ponta === 'fim' ? antes : null
}
export const antesDe = (a: Ponto, b: Ponto) => a.b < b.b || (a.b === b.b && a.o < b.o)

/** As pontas sem espaço sobrando e sem parágrafo vazio encostado; nulo quando não sobra letra nenhuma. */
export function aparar(blocos: Bloco[], a: Ponto, z: Ponto): Trecho | null {
  let { b: bloco, o: ini } = a, { b: blocoFim, o: fim } = z
  const t = (i: number) => (blocos[i] ? textoDoBloco(blocos[i]) : '')
  while (bloco <= blocoFim) { const x = t(bloco); const lim = bloco === blocoFim ? fim : x.length; while (ini < lim && /\s/.test(x[ini])) ini++; if (ini < lim) break; bloco++; ini = 0 }
  if (bloco > blocoFim) return null
  while (blocoFim >= bloco) { const x = t(blocoFim); const de = bloco === blocoFim ? ini : 0; while (fim > de && /\s/.test(x[fim - 1])) fim--; if (fim > de) break; blocoFim--; fim = t(blocoFim).length }
  return blocoFim < bloco ? null : { bloco, ini, blocoFim, fim }
}

/** As faixas da página que cobrem [ini, fim) de um parágrafo: uma por nó de texto, para nenhuma pegar a caixa de um elemento inteiro. */
export function faixasDe(v: BlocoVivo, ini: number, fim: number): Range[] {
  return v.fios.flatMap(f => {
    const de = Math.max(ini, f.ini), ate = Math.min(fim, f.ini + f.n)
    if (de >= ate) return []
    const r = document.createRange()
    r.setStart(f.no, f.de + de - f.ini); r.setEnd(f.no, f.de + ate - f.ini)
    return [r]
  })
}
export const tamanhoDe = (v: BlocoVivo) => textoDoBloco(v.bloco).length

/** O pedaço do capítulo que aparece entre duas alturas da tela. A página do leitor guarda o capítulo inteiro atrás de uma janela: só o que passa por ela pode ser escolhido. */
export function aVista(vivos: BlocoVivo[], alto: number, baixo: number): { ini: Ponto; fim: Ponto } | null {
  let ini: Ponto | null = null, fim: Ponto | null = null
  for (let b = 0; b < vivos.length; b++) {
    const v = vivos[b]
    for (const f of v.fios) {
      const r = document.createRange()
      r.setStart(f.no, f.de); r.setEnd(f.no, f.de + f.n)
      const c = r.getBoundingClientRect()
      if (!c.height || c.bottom <= alto || c.top >= baixo) continue
      // as linhas de um texto descem na ordem das letras: procura-se a primeira dentro da janela e a primeira depois dela
      const meio = (i: number) => { r.setStart(f.no, f.de + i); r.setEnd(f.no, f.de + i + 1); const x = r.getClientRects()[0]; return x ? (x.top + x.bottom) / 2 : -Infinity }
      const primeira = (passou: (y: number) => boolean) => { let lo = 0, hi = f.n; while (lo < hi) { const m = (lo + hi) >> 1; if (passou(meio(m))) hi = m; else lo = m + 1 } return lo }
      const de = c.top >= alto ? 0 : primeira(y => y >= alto), ate = c.bottom <= baixo ? f.n : primeira(y => y >= baixo)
      if (de >= ate) continue
      ini ??= { b, o: f.ini + de }
      fim = { b, o: f.ini + ate }
    }
  }
  return ini && fim ? { ini, fim } : null
}

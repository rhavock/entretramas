// A página cartográfica: um mapa do Entretramas pronto para o livro.
//
// A página guarda uma cópia do que é publicável no mapa e o nome do original. A cópia é o que faz a página continuar igual
// se o mapa for mudado ou excluído; o nome do original é o que permite avisar que há atualização. O desenho nunca é
// guardado: é refeito, em vetor, para o tamanho e as margens que o livro tiver na hora. Assim, trocar de formato ou de
// perfil de impressão não estraga a página, e a prévia, o PDF, o Word, o EPUB e a sala beta mostram a mesma coisa.
import { xmlSeguro } from './formato'
import { geoDe, margensDe, PX_MM, SANGRIA_MM } from './pagina'
import { perfilDe, SEGURANCA_MM } from './perfisImpressao'
import type { CamadaMapa, Livro, Mapa, Pagina, PaginaMapa } from './types'

export type Ponto = [number, number]
/** O tamanho da mesa de desenho dos mapas. */
export const MAPA_W = 1600, MAPA_H = 1100
export const FONTE_MAPA = '"Cormorant Garamond", Georgia, serif'

/** Símbolos de mapa, desenhados em uma caixa de 40 × 40 centrada na origem. O conteúdo é fixo (não vem do autor). */
export const SIMBOLOS: Record<string, { nome: string; svg: string; cor: string }> = {
  cidade: { nome: 'Cidade', cor: '#d9b98a', svg: '<path d="M-16 12V0l6-6 6 6v12Z M-4 12V-6l7-8 7 8v18Z M10 12V2l4-4 4 4v10Z"/><path d="M-19 12H20" fill="none"/>' },
  vila: { nome: 'Vila', cor: '#d9b98a', svg: '<path d="M-9 10V-1l9-9 9 9v11Z"/><path d="M-3 10V3h6v7" fill="none"/>' },
  castelo: { nome: 'Castelo', cor: '#c9c2b4', svg: '<path d="M-14 12V-8h3v3h3v-3h3v3h4v-9h3v3h3v-3h3v24Z"/><path d="M-4 12V5a3 3 0 0 1 6 0V12" fill="none"/>' },
  torre: { nome: 'Torre', cor: '#c9c2b4', svg: '<path d="M-5 12V-8H-7V-13H-4V-10H-1.5V-13H1.5V-10H4V-13H7V-8H5V12Z"/><path d="M-1.5 12V6H1.5V12" fill="none"/>' },
  montanha: { nome: 'Montanhas', cor: '#b9ad9a', svg: '<path d="M-20 12L-6 -12L2 0L7 -7L20 12Z"/><path d="M-6 -12L-3 0L-7 5 M7 -7L9 2" fill="none"/>' },
  colinas: { nome: 'Colinas', cor: '#c7cf9a', svg: '<path d="M-20 10Q-12 -6 -3 10Z M-6 10Q3 -10 13 10Z M8 10Q14 0 20 10Z"/>' },
  floresta: { nome: 'Floresta', cor: '#8fae6b', svg: '<path d="M-10 12V5M2 12V3M13 12V6" fill="none"/><ellipse cx="-10" cy="-2" rx="6" ry="7"/><ellipse cx="2" cy="-5" rx="7" ry="8"/><ellipse cx="13" cy="0" rx="5" ry="6"/>' },
  pinheiros: { nome: 'Pinheiros', cor: '#6f9463', svg: '<path d="M-8 12V8M8 12V9" fill="none"/><path d="M-14 8L-8 -10L-2 8Z M3 9L8 -5L13 9Z"/>' },
  porto: { nome: 'Porto', cor: '#9fc3d6', svg: '<circle cx="0" cy="-10" r="3"/><path d="M0 -7V12 M-7 -2H7 M-11 4Q-10 12 0 12Q10 12 11 4" fill="none"/>' },
  ruina: { nome: 'Ruínas', cor: '#c9c2b4', svg: '<path d="M-12 12V-6L-6 -10V12 M4 12V-2 M10 12V2 M-16 12H16" fill="none"/>' },
  caverna: { nome: 'Caverna', cor: '#a8998a', svg: '<path d="M-14 12Q-14 -10 0 -10Q14 -10 14 12Z"/><path d="M-6 12Q-6 0 0 0Q6 0 6 12Z" fill="#3a2f28"/>' },
  acampamento: { nome: 'Acampamento', cor: '#e0c9a0', svg: '<path d="M-12 12L0 -10L12 12Z"/><path d="M0 -10V-14 M-3 12L0 2L3 12" fill="none"/>' },
  marco: { nome: 'Marco (X)', cor: '#b8402e', svg: '<path d="M-7 -7L7 7 M7 -7L-7 7" fill="none" stroke-width="3"/>' },
}
export const ESTILOS_MAPA = {
  pena: { nome: 'À pena', mar: '#efe3c8', terra: '#f7eeda', tinta: '#3a2f28', costa: '#3a2f28', rio: '#3a2f28', estrada: '#6b5a4a', agua: '#4a5a66' },
  colorido: { nome: 'Colorido', mar: '#bcd9e6', terra: '#d5e2ae', tinta: '#3a2f28', costa: '#6c8f9e', rio: '#4f8fb3', estrada: '#8a5a2b', agua: '#2f6f8f' },
}
export const MODELOS_MAPA: Record<PaginaMapa['modelo'], { nome: string; texto: string }> = {
  simples: { nome: 'Página simples', texto: 'O mapa centralizado em uma página, com moldura.' },
  dupla: { nome: 'Página dupla', texto: 'O mapa em duas páginas que se olham com o livro aberto.' },
  inteira: { nome: 'Página inteira', texto: 'O mapa ocupa toda a área de uma página.' },
}
export const CAMADAS_MAPA: Record<CamadaMapa, string> = { terras: 'Terras', rios: 'Rios', estradas: 'Estradas', simbolos: 'Símbolos', nomes: 'Nomes dos símbolos', textos: 'Nomes de regiões e mares' }

/** Traço à mão livre suavizado: passa pelos pontos médios, com cada ponto como controle. */
export function caminho(p: Ponto[], fechado: boolean) {
  if (p.length < 2) return ''
  const m = (a: Ponto, b: Ponto) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`
  if (!fechado) return `M${p[0][0]} ${p[0][1]}` + p.slice(1, -1).map((q, i) => `Q${q[0]} ${q[1]} ${m(q, p[i + 2])}`).join('') + `L${p[p.length - 1][0]} ${p[p.length - 1][1]}`
  return `M${m(p[p.length - 1], p[0])}` + p.map((q, i) => `Q${q[0]} ${q[1]} ${m(q, p[(i + 1) % p.length])}`).join('') + 'Z'
}

/** Regras @font-face da fonte dos rótulos com os arquivos embutidos, para a imagem sair com a mesma letra da tela. */
export async function fontesEmbutidas(familia: string) {
  const regras: CSSFontFaceRule[] = []
  for (const folha of document.styleSheets) {
    let lista: CSSRuleList
    try { lista = folha.cssRules } catch { continue }
    for (const r of lista) if (r instanceof CSSFontFaceRule && r.style.getPropertyValue('font-family').includes(familia) && /^(500|600)$/.test(r.style.getPropertyValue('font-weight')) && /^U\+0{0,3}0-(?:00)?FF|^U\+0?100-/i.test(r.style.getPropertyValue('unicode-range').trim())) regras.push(r)
  }
  const partes = await Promise.all(regras.map(async r => {
    const url = r.style.getPropertyValue('src').match(/url\(["']?([^"')]+\.woff2)["']?\)/)?.[1]
    if (!url) return ''
    try {
      const bytes = new Uint8Array(await (await fetch(new URL(url, r.parentStyleSheet?.href ?? location.href))).arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return `@font-face{font-family:"${familia}";font-style:${r.style.getPropertyValue('font-style')};font-weight:${r.style.getPropertyValue('font-weight')};src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2");unicode-range:${r.style.getPropertyValue('unicode-range')}}`
    } catch { return '' }
  }))
  return partes.join('')
}
let letra = '', buscando: Promise<void> | null = null
/** Deixa a letra dos mapas pronta. O desenho é imediato e usa a que já chegou: chame antes de desenhar. */
export function letraDoMapa(): Promise<void> {
  if (letra) return Promise.resolve()
  return buscando ??= fontesEmbutidas('Cormorant Garamond').then(css => { letra = css }).catch(() => {}).finally(() => { buscando = null })
}

// ---------- a cópia que vai para o livro ----------
/** Só o que se publica: sem as marcas particulares do autor e sem as ligações com as fichas (RN07). */
export const publicavel = (m: Mapa): Mapa => ({
  id: m.id, nome: m.nome, estilo: m.estilo, rosa: true,
  terras: m.terras.map(t => ({ id: t.id, pontos: t.pontos })), rios: m.rios.map(t => ({ id: t.id, pontos: t.pontos })), estradas: m.estradas.map(t => ({ id: t.id, pontos: t.pontos })),
  simbolos: m.simbolos.filter(s => !s.privado).map(s => ({ id: s.id, tipo: s.tipo, x: s.x, y: s.y, rotulo: s.rotulo, tam: s.tam })),
  textos: m.textos.filter(t => !t.privado).map(t => ({ id: t.id, x: t.x, y: t.y, texto: t.texto, tam: t.tam, agua: !!t.agua })),
})
/** O original mudou desde que a página foi feita ou atualizada? (RN03) */
export const temAtualizacao = (mp: PaginaMapa, original: Mapa | undefined) => !!original && JSON.stringify(publicavel(original)) !== JSON.stringify(publicavel(mp.mapa))
/** O mapa original de uma página: o deste livro ou, se veio de outro livro do escritor, o de lá. */
export const originalDe = (mp: PaginaMapa, livro: Livro, livros: Livro[] = []): Mapa | undefined => [livro, ...livros].flatMap(l => l.mapas ?? []).find(m => m.id === mp.de)

export const doModelo = (modelo: PaginaMapa['modelo']) => ({ modelo, giro: modelo === 'inteira', margem: undefined })
export function novaPaginaMapa(mapa: Mapa, livro: Livro): PaginaMapa {
  return { de: mapa.id, mapa: structuredClone(publicavel(mapa)), ...doModelo('simples'), titulo: true, legenda: false, rosa: mapa.rosa, numero: false, ocultas: [], escala: 1, fx: 0.5, fy: 0.5, cor: perfilDe(livro)?.u.cor === 'pb' ? 'pb' : 'cor' }
}
/** A página sem o que o autor escondeu: é o que sai deste aparelho para a sala de leitores beta. */
export function soVisivel(mp: PaginaMapa): PaginaMapa {
  const m = mp.mapa, oc = (c: CamadaMapa) => mp.ocultas.includes(c)
  return { ...mp, mapa: { ...m, terras: oc('terras') ? [] : m.terras, rios: oc('rios') ? [] : m.rios, estradas: oc('estradas') ? [] : m.estradas, simbolos: oc('simbolos') ? [] : m.simbolos.map(s => (oc('nomes') ? { ...s, rotulo: '' } : s)), textos: oc('textos') ? [] : m.textos } }
}

/** Uma página de mapa vinda de outra pessoa: só passa o que tem o feitio certo, refeito campo a campo. */
export function conferirMapa(v: unknown): PaginaMapa | null {
  type O = Record<string, unknown>
  const obj = (x: unknown): O => (x && typeof x === 'object' ? x as O : {}), lista = (x: unknown, max: number): unknown[] => (Array.isArray(x) ? x.slice(0, max) : [])
  const n = (x: unknown, min: number, max: number, padrao: number) => (typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : padrao), t = (x: unknown, max: number) => (typeof x === 'string' ? x.slice(0, max) : '')
  if (!v || typeof v !== 'object') return null
  const o = v as O, m = obj(o.mapa)
  if (typeof o.modelo !== 'string' || !Object.hasOwn(MODELOS_MAPA, o.modelo) || !o.mapa) return null
  const xy = (x: unknown) => n(x, -20000, 20000, 0)
  const tracos = (x: unknown) => lista(x, 2000).map((r, i) => ({ id: String(i), pontos: lista(obj(r).pontos, 20000).map((p): Ponto => { const q = lista(p, 2); return [xy(q[0]), xy(q[1])] }) }))
  return {
    de: '', modelo: o.modelo as PaginaMapa['modelo'], giro: o.giro === true, titulo: o.titulo === true, legenda: o.legenda === true, rosa: o.rosa === true, numero: o.numero === true,
    ...(o.estilo === 'pena' || o.estilo === 'colorido' ? { estilo: o.estilo } : {}), ...(typeof o.margem === 'number' ? { margem: n(o.margem, 0, 100, 0) } : {}),
    ocultas: lista(o.ocultas, 10).filter((c): c is CamadaMapa => typeof c === 'string' && Object.hasOwn(CAMADAS_MAPA, c)), escala: n(o.escala, 1, 5, 1), fx: n(o.fx, 0, 1, 0.5), fy: n(o.fy, 0, 1, 0.5), cor: o.cor === 'pb' || o.cor === 'sepia' ? o.cor : 'cor',
    mapa: {
      id: '', nome: t(m.nome, 200), estilo: m.estilo === 'colorido' ? 'colorido' : 'pena', rosa: true, terras: tracos(m.terras), rios: tracos(m.rios), estradas: tracos(m.estradas),
      simbolos: lista(m.simbolos, 5000).map((x, i) => { const s = obj(x); return { id: String(i), tipo: typeof s.tipo === 'string' && Object.hasOwn(SIMBOLOS, s.tipo) ? s.tipo : 'marco', x: xy(s.x), y: xy(s.y), rotulo: t(s.rotulo, 200), tam: n(s.tam, 0.1, 10, 1) } }),
      textos: lista(m.textos, 5000).map((x, i) => { const s = obj(x); return { id: String(i), x: xy(s.x), y: xy(s.y), texto: t(s.texto, 300), tam: n(s.tam, 1, 400, 34), agua: s.agua === true } }),
    },
  }
}

// ---------- onde o mapa cai na página ----------
export const paginasDoMapa = (mp: PaginaMapa) => (mp.modelo === 'dupla' ? 2 : 1)
/** A margem em mm que vale de fato; nula = as margens do livro. Zero vai até a borda, com sangria, se a plataforma aceitar. */
export function margemDoMapa(mp: PaginaMapa, livro: Pick<Livro, 'diagrama'>): number | null {
  const quer = mp.margem ?? (mp.modelo === 'inteira' ? 0 : null)
  if (quer === null) return null
  // sem sangria publicada, arte até a borda é recusada; e perto demais do corte ela seria aparada torta
  return quer <= 0 && mp.modelo !== 'simples' && perfilDe(livro)?.p.sangria !== null ? 0 : Math.max(SEGURANCA_MM, quer)
}

interface Caixa { x: number; y: number; w: number; h: number }
/** O lugar do mapa em cada página, em px a partir do canto da folha. `p` é a página física da primeira. */
function caixasDe(mp: PaginaMapa, pg: Pagina, livro: Pick<Livro, 'diagrama'>, p: number): { cs: Caixa[]; sangra: boolean } {
  const g = geoDe(pg), m = margemDoMapa(mp, livro), mm = (v: number) => v * PX_MM
  // o número da página, quando aparece, fica na faixa dele, fora da moldura
  const faixa = (onde: 'cabecalho' | 'rodape', doLivro: number) => (m === null ? doLivro : m && mp.numero && pg.num.ativa && pg.num.onde === onde ? Math.max(m, doLivro) : m)
  const y = mm(faixa('cabecalho', pg.sup)), h = g.H - y - mm(faixa('rodape', pg.inf))
  if (mp.modelo === 'dupla') {
    // do lado da lombada vale a margem interna do livro: a encadernação esconderia o que passasse dela
    const a = margensDe(p, pg), b = margensDe(p + 1, pg), dentro = m === 0 ? 0 : mm(Math.max(a.dir, b.esq)), w = Math.min(g.W - mm(m ?? a.esq), g.W - mm(m ?? b.dir)) - dentro
    return { cs: [{ x: g.W - dentro - w, y, w, h }, { x: dentro, y, w, h }], sangra: m === 0 }
  }
  const a = margensDe(p, pg), x = mm(m ?? a.esq), w = g.W - x - mm(m ?? a.dir)
  if (mp.modelo === 'inteira') return { cs: [{ x, y, w, h }], sangra: m === 0 }
  // na página simples a moldura acompanha a forma do mapa, no meio do espaço
  const [mw, mh] = mp.giro ? [MAPA_H, MAPA_W] : [MAPA_W, MAPA_H], k = Math.min(w / mw, h / mh)
  return { cs: [{ x: x + (w - mw * k) / 2, y: y + (h - mh * k) / 2, w: mw * k, h: mh * k }], sangra: false }
}

// ---------- o desenho ----------
const cinzaDe = (h: string) => { const [r, g, b] = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)); return r * 0.299 + g * 0.587 + b * 0.114 }
const hex = (v: number[]) => '#' + v.map(x => Math.round(Math.max(0, Math.min(255, x))).toString(16).padStart(2, '0')).join('')
/** A mesma cor em tons de cinza ou de sépia. */
export const emTom = (h: string, tom: PaginaMapa['cor']) => {
  if (tom === 'cor') return h
  const l = cinzaDe(h)
  return tom === 'pb' ? hex([l, l, l]) : hex([[58, 250], [38, 240], [22, 216]].map(([a, b]) => a + (b - a) * l / 255))
}
const n1 = (v: number) => String(Math.round(v * 100) / 100)
const esc = (t: string) => xmlSeguro(t).replace(/#/g, '&#35;') // as cores do desenho são trocadas pelo texto delas: um # escrito pelo autor não pode passar por cor

/** O que entra na legenda: cada tipo de símbolo à vista, e rios e estradas. */
export function itensDaLegenda(mp: PaginaMapa): { nome: string; tipo?: string }[] {
  const v = soVisivel(mp).mapa
  return [...Object.keys(SIMBOLOS).filter(k => v.simbolos.some(s => s.tipo === k)).map(k => ({ nome: SIMBOLOS[k].nome.replace(/ \(.*/, ''), tipo: k })), ...(v.rios.length ? [{ nome: 'Rio' }] : []), ...(v.estradas.length ? [{ nome: 'Estrada' }] : [])]
}

/** O mapa inteiro num quadro de cw × ch px, em pé. Com `sangria`, o mar e as terras seguem essa medida para fora do quadro. */
function quadro(mp: PaginaMapa, cw: number, ch: number, sangria: number, partido: boolean): string {
  const m = soVisivel(mp).mapa, estilo = mp.estilo ?? m.estilo, pena = estilo === 'pena'
  // em preto e branco, o traço à pena vai sobre o papel: um mar cinza viraria retícula na impressão
  const est = { ...ESTILOS_MAPA[estilo], ...(pena && mp.cor === 'pb' ? { mar: '#ffffff', terra: '#f3f3f3', tinta: '#1a1a1a', costa: '#1a1a1a', rio: '#1a1a1a' } : {}) }
  const base = Math.min(cw / MAPA_W, ch / MAPA_H), s = base * mp.escala
  const ox = (MAPA_W - cw / s) * mp.fx, oy = (MAPA_H - ch / s) * mp.fy, e = sangria / s
  const vx = ox - e, vy = oy - e, vw = cw / s + e * 2, vh = ch / s + e * 2
  const fonte = `font-family='${FONTE_MAPA}'`, out: string[] = []
  const simbolo = (tipo: string, k: number) => { const d = SIMBOLOS[tipo] ?? SIMBOLOS.marco; return `<g transform="scale(${n1(k)})" fill="${pena ? est.terra : d.cor}" stroke="${tipo === 'marco' ? d.cor : est.tinta}" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round">${d.svg}</g>` }
  out.push(`<rect x="${n1(-sangria)}" y="${n1(-sangria)}" width="${n1(cw + sangria * 2)}" height="${n1(ch + sangria * 2)}" fill="${est.mar}"/><g transform="translate(${n1(-ox * s)} ${n1(-oy * s)}) scale(${s})">`)
  if (pena) {
    const linhas: string[] = []
    for (let y = Math.ceil(vy / 40) * 40; y < vy + vh; y += 40) linhas.push(`<path d="M${n1(vx)} ${y}H${n1(vx + vw)}" stroke-dashoffset="${((y / 40) * 9 % 36 + 36) % 36}"/>`)
    out.push(`<g stroke="${est.tinta}" stroke-width="1" opacity=".13" stroke-dasharray="14 22">${linhas.join('')}</g>`)
  }
  const costa = m.terras.map(t => caminho(t.pontos, true)).filter(Boolean)
  out.push(`<g fill="none" stroke="${est.costa}" stroke-linejoin="round">${costa.map(d => `<path d="${d}" stroke-width="26" opacity=".1"/><path d="${d}" stroke-width="13" opacity=".16"/>`).join('')}</g>`)
  out.push(...costa.map(d => `<path d="${d}" fill="${est.terra}" stroke="${est.tinta}" stroke-width="2.6" stroke-linejoin="round"/>`))
  out.push(...m.rios.map(r => `<path d="${caminho(r.pontos, false)}" fill="none" stroke="${est.rio}" stroke-width="${pena ? 2.2 : 4}" stroke-linecap="round"/>`))
  out.push(...m.estradas.map(r => `<path d="${caminho(r.pontos, false)}" fill="none" stroke="${est.estrada}" stroke-width="2.4" stroke-dasharray="9 7" stroke-linecap="round"/>`))
  for (const x of m.simbolos) out.push(`<g transform="translate(${n1(x.x)} ${n1(x.y)})">${simbolo(x.tipo, x.tam * 1.25)}${x.rotulo.trim() ? `<text y="${n1(24 * x.tam * 1.25 + 14)}" text-anchor="middle" ${fonte} font-weight="600" font-size="${Math.round(17 + x.tam * 5)}" fill="${est.tinta}" stroke="#fffaf0" stroke-opacity=".7" stroke-width="5" stroke-linejoin="round" paint-order="stroke">${esc(x.rotulo)}</text>` : ''}</g>`)
  for (const t of m.textos) out.push(`<text x="${n1(t.x)}" y="${n1(t.y)}" text-anchor="middle" ${fonte} font-weight="${t.agua ? 500 : 600}" font-style="${t.agua ? 'italic' : 'normal'}" font-size="${t.tam}" letter-spacing="${n1(t.tam * (t.agua ? 0.06 : 0.16))}" fill="${t.agua ? est.agua : est.tinta}" opacity=".88">${esc(t.agua ? t.texto : t.texto.toUpperCase())}</text>`)
  // título, rosa, legenda e moldura são da página, e não do mapa: o enquadramento não os corta
  const U = cw / base, V = ch / base, i = sangria ? 6 * PX_MM / base : 0
  out.push(`</g><g transform="scale(${base})">`)
  if (mp.rosa) out.push(`<g transform="translate(${n1(U - 130 - i)} ${n1(135 + i)})" stroke="${est.tinta}" stroke-width="1.6" fill="${est.terra}"><circle r="46" fill="none"/><circle r="38" fill="none" stroke-width=".8"/><path d="M0 -70L9 -9L70 0L9 9L0 70L-9 9L-70 0L-9 -9Z"/><path d="M0 -70L0 0L9 -9Z M70 0L0 0L9 9Z M0 70L0 0L-9 9Z M-70 0L0 0L-9 -9Z" fill="${est.tinta}"/><text y="-78" text-anchor="middle" ${fonte} font-weight="600" font-size="26" fill="${est.tinta}" stroke="none">N</text></g>`)
  const nome = m.nome.trim().toUpperCase()
  if (mp.titulo && nome) {
    // na página dupla o meio é a lombada: o título vai para o meio da página da direita
    const vao = (partido ? U / 2 : U) - 120 - i * 2, tam = Math.min(40, vao / ([...nome].length * 0.82))
    out.push(`<text x="${n1(partido ? U * 0.75 : U / 2)}" y="${n1(V - 46 - i)}" text-anchor="middle" ${fonte} font-weight="600" font-size="${n1(tam)}" letter-spacing="${n1(tam * 0.15)}" fill="${est.tinta}" stroke="${est.mar}" stroke-width="8" stroke-linejoin="round" paint-order="stroke">${esc(nome)}</text>`)
  }
  const leg = mp.legenda ? itensDaLegenda(mp) : []
  if (leg.length) {
    const cols = leg.length > 7 ? 2 : 1, lin = Math.ceil(leg.length / cols), lw = 236 * cols + 24, lh = lin * 46 + 66
    // o título fica no pé, no meio: a legenda sobe quando os dois não cabem lado a lado
    const sobe = mp.titulo && nome && !partido && 44 + lw > U / 2 - [...nome].length * 17 ? 60 : 0
    out.push(`<g transform="translate(${n1(44 + i)} ${n1(V - 44 - i - lh - sobe)})"><rect width="${lw}" height="${lh}" fill="${est.terra}" opacity=".94" stroke="${est.tinta}" stroke-width="1.6"/><text x="${lw / 2}" y="38" text-anchor="middle" ${fonte} font-weight="600" font-size="28" letter-spacing="3" fill="${est.tinta}">LEGENDA</text>`)
    leg.forEach((l, k) => {
      const cor = l.nome === 'Rio' ? est.rio : est.estrada
      out.push(`<g transform="translate(${44 + 236 * Math.floor(k / lin)} ${80 + (k % lin) * 46})">${l.tipo ? simbolo(l.tipo, 0.9) : `<path d="M-20 5Q-8 -9 2 0T20 -4" fill="none" stroke="${cor}" stroke-width="${l.nome === 'Rio' ? (pena ? 2.2 : 4) : 2.4}"${l.nome === 'Rio' ? '' : ' stroke-dasharray="9 7"'} stroke-linecap="round"/>`}<text x="32" y="8" ${fonte} font-weight="600" font-size="25" fill="${est.tinta}">${l.nome}</text></g>`)
    })
    out.push('</g>')
  }
  if (!sangria) out.push(`<rect x="14" y="14" width="${n1(U - 28)}" height="${n1(V - 28)}" fill="none" stroke="${est.tinta}" stroke-width="3"/><rect x="24" y="24" width="${n1(U - 48)}" height="${n1(V - 48)}" fill="none" stroke="${est.tinta}" stroke-width="1"/>`)
  out.push('</g>')
  return out.join('').replace(/#[0-9a-f]{6}\b/g, c => emTom(c, mp.cor))
}
/** `pw` × `ph`: o tamanho em pontos da imagem quando ela virar pixels. */
const comoImagem = (miolo: string, x: number, y: number, w: number, h: number, pw: number, ph: number) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n1(x)} ${n1(y)} ${n1(w)} ${n1(h)}" width="${Math.round(pw)}" height="${Math.round(ph)}" preserveAspectRatio="none">${letra ? `<style>${letra}</style>` : ''}${miolo}</svg>`)

export interface FolhaDeMapa extends Caixa { src: string; /** vai até a borda, e segue pela sangria */ sangra: boolean }
/** Nitidez de impressão: 400 pontos por polegada, menos só nas folhas em que isso passaria do que um navegador de celular desenha. */
const DPI = 400, MAX_PONTOS = 16e6
/** O mapa como sai em cada página: a imagem e o lugar dela, em px a partir do canto da folha. A que vai até a borda já vem com a sangria. */
export function folhasDoMapa(mp: PaginaMapa, pg: Pagina, livro: Pick<Livro, 'diagrama'>, p: number): FolhaDeMapa[] {
  const { cs, sangra } = caixasDe(mp, pg, livro, p), g = geoDe(pg), S = sangra ? SANGRIA_MM * PX_MM : 0
  const bw = cs.reduce((n, c) => n + c.w, 0), bh = cs[0].h
  const dentro = mp.giro ? `<g transform="translate(0 ${n1(bh)}) rotate(-90)">${quadro(mp, bh, bw, S, false)}</g>` : quadro(mp, bw, bh, S, cs.length > 1)
  return cs.map((c, i) => {
    const r = sangra ? { x: -S, y: -S, w: g.W + S * 2, h: g.H + S * 2 } : c, k = Math.min(DPI / 96, Math.sqrt(MAX_PONTOS / (r.w * r.h)))
    return { ...r, sangra, src: comoImagem(dentro, r.x - c.x + (i ? cs[0].w : 0), r.y - c.y, r.w, r.h, r.w * k, r.h * k) }
  })
}
/** O mapa numa imagem só, em pé: no e-book e no texto corrido não há folha para virar nem para dividir (RN08). */
export function imagemUnica(mp: PaginaMapa, pg: Pagina, livro: Pick<Livro, 'diagrama'>, lado = 2400): string {
  const { cs } = caixasDe(mp, pg, livro, 2), bw = cs.reduce((n, c) => n + c.w, 0), [w, h] = mp.giro ? [cs[0].h, bw] : [bw, cs[0].h], k = lado / Math.max(w, h)
  return comoImagem(quadro(mp, w, h, 0, false), 0, 0, w, h, w * k, h * k)
}
/** O mapa como foi desenhado, em miniatura, para escolher na lista. */
export const miniatura = (m: Mapa) => comoImagem(quadro({ de: m.id, mapa: publicavel(m), modelo: 'simples', giro: false, titulo: false, legenda: false, rosa: false, numero: false, ocultas: [], escala: 1, fx: 0.5, fy: 0.5, cor: 'cor' }, 320, 220, 0, false), 0, 0, 320, 220, 320, 220)

/** O que a imagem diz a quem não a vê. */
export function descricaoDoMapa(mp: PaginaMapa): string {
  const m = soVisivel(mp).mapa, nomes = [...new Set([...m.textos.map(t => t.texto.trim()), ...m.simbolos.map(s => s.rotulo.trim())].filter(Boolean))]
  return `Mapa${m.nome.trim() ? `: ${m.nome.trim()}` : ''}.${nomes.length ? ` Lugares: ${nomes.slice(0, 40).join(', ')}.` : ''}`
}
/** A menor letra que sai no papel, em pontos; nula quando o mapa não tem nomes à vista. */
export function menorLetra(mp: PaginaMapa, pg: Pagina, livro: Pick<Livro, 'diagrama'>): number | null {
  const m = soVisivel(mp).mapa, { cs } = caixasDe(mp, pg, livro, 2), bw = cs.reduce((n, c) => n + c.w, 0), [w, h] = mp.giro ? [cs[0].h, bw] : [bw, cs[0].h]
  const tams = [...m.simbolos.filter(s => s.rotulo.trim()).map(s => Math.round(17 + s.tam * 5)), ...m.textos.filter(t => t.texto.trim()).map(t => t.tam)]
  return tams.length ? Math.min(...tams) * Math.min(w / MAPA_W, h / MAPA_H) * mp.escala * 0.75 : null
}
/** Abaixo disto, em pontos, um nome não se lê com conforto no papel. */
export const LETRA_MINIMA = 5

import type { Config } from './types'
import { TRACOS } from './analise'
import { guardarCreditos, pedir, strellaPronta } from './extracao'

export const ESTILOS = ['Realista', 'Cinematográfico', 'Quadrinhos', 'Fantasia', 'Anime', 'Esboço artístico']
export const EXPRESSOES = ['Neutra', 'Sorriso', 'Raiva', 'Tristeza', 'Surpresa']

export interface Opcoes {
  estilo: string
  enquadramento: 'Retrato' | 'Corpo inteiro'
  expressao: string
  vestimenta: string
  contexto: string
}

/** Descrição enviada ao gerador: só características confirmadas e opções. Nunca o manuscrito nem o nome. */
export function montarPrompt(tracos: Record<string, string>, o: Opcoes) {
  const partes = TRACOS.filter(t => tracos[t.chave]?.trim()).map(t => `${t.rotulo.toLowerCase()}: ${tracos[t.chave].trim()}`)
  return [
    `Personagem de ficção, estilo ${o.estilo.toLowerCase()}, ${o.enquadramento.toLowerCase()}.`,
    partes.length ? `Características — ${partes.join('; ')}.` : '',
    `Expressão: ${o.expressao.toLowerCase()}.`,
    o.vestimenta.trim() ? `Vestimenta: ${o.vestimenta.trim()}.` : '',
    o.contexto.trim() ? `Contexto: ${o.contexto.trim()}.` : '',
  ].filter(Boolean).join(' ')
}

const CHAVE_SESSAO = 'entretramas:chave-api'
// A chave fica só na memória desta aba (sessionStorage): não entra no backup nem no IndexedDB.
export const lerChave = () => sessionStorage.getItem(CHAVE_SESSAO) ?? ''
export const gravarChave = (k: string) => (k ? sessionStorage.setItem(CHAVE_SESSAO, k) : sessionStorage.removeItem(CHAVE_SESSAO))

export type Motor = 'strella' | 'externo' | 'demo'
/** Quem vai desenhar: o serviço da Strella (IA), um serviço externo com chave do autor, ou a demonstração local. */
// Com a Strella desligada nas preferências, nenhum serviço de IA é chamado: nem o da Strella, nem o externo.
export const motorDe = async (cfg: Config): Promise<Motor> => (cfg.strellaDesligada ? 'demo' : cfg.provedor === 'externo' ? 'externo' : (await strellaPronta()) ? 'strella' : 'demo')

/** Descrição de um lugar ou objeto para o gerador. Aqui o nome vai junto: "Opala preto" é a própria descrição. */
export function montarPromptItem(tipo: 'lugar' | 'objeto', visual: string, estilo: string, contexto: string) {
  return [
    `${tipo === 'lugar' ? 'Cenário (lugar)' : 'Objeto'} de uma história de ficção, estilo ${estilo.toLowerCase()}: ${visual.trim().replace(/[.\s]+$/, '')}.`,
    tipo === 'lugar' ? 'Vista ampla do ambiente, sem pessoas em primeiro plano.' : 'O objeto inteiro em destaque, bem iluminado.',
    contexto.trim() ? `Contexto: ${contexto.trim()}.` : '',
  ].filter(Boolean).join(' ')
}

/** Gera a imagem a partir do texto já montado. `demo` desenha a ilustração local quando não há serviço de IA. */
/**
 * Dá largura e altura explícitas a uma ilustração SVG. Sem elas o navegador a trata como uma figura de 300 × 150 e
 * desenha a cena numa faixa estreita no meio; com elas, a cena ocupa o quadro inteiro (cortando a sobra, se a proporção for outra).
 */
export function comMedidas(dataUrl: string, w: number, h: number) {
  try {
    const m = /^data:image\/svg\+xml;base64,(.*)$/.exec(dataUrl)
    if (!m) return dataUrl
    const texto = new TextDecoder().decode(Uint8Array.from(atob(m[1]), ch => ch.charCodeAt(0)))
    const doc = new DOMParser().parseFromString(texto, 'image/svg+xml'), raiz = doc.documentElement
    if (raiz.nodeName !== 'svg' || doc.querySelector('parsererror')) return dataUrl
    if (!raiz.getAttribute('viewBox')) {
      const lw = parseFloat(raiz.getAttribute('width') ?? ''), lh = parseFloat(raiz.getAttribute('height') ?? '')
      raiz.setAttribute('viewBox', `0 0 ${lw > 0 ? lw : w} ${lh > 0 ? lh : h}`)
    }
    raiz.setAttribute('width', String(w))
    raiz.setAttribute('height', String(h))
    raiz.setAttribute('preserveAspectRatio', 'xMidYMid slice')
    const bytes = new TextEncoder().encode(new XMLSerializer().serializeToString(raiz))
    let bin = ''
    for (const b of bytes) bin += String.fromCharCode(b)
    return 'data:image/svg+xml;base64,' + btoa(bin)
  } catch { return dataUrl }
}

export async function gerar(cfg: Config, prompt: string, alto: boolean, demo?: () => string, /** imagem anterior (data URL) usada como referência visual; só a Strella a recebe */ referencia?: string, /** manuscrito de que a imagem é: o serviço confere as permissões dele */ obra?: { id: string; titulo: string }): Promise<{ dataUrl: string; ilustracao: boolean; /** feita no próprio navegador: não gasta crédito */ gratis?: boolean; /** o serviço já descontou o crédito na conta */ contado?: boolean }> {
  const motor = await motorDe(cfg)
  if (motor === 'demo') {
    if (!demo) throw new Error(cfg.strellaDesligada ? 'A Strella está desligada nas preferências (Minha conta).' : 'A imagem de lugares e objetos é criada pela Strella, que não está disponível agora.')
    await new Promise(r => setTimeout(r, 500))
    return { dataUrl: demo(), ilustracao: true, gratis: true }
  }
  if (motor === 'strella') {
    const r = await pedir<{ dataUrl: string; tipo: 'imagem' | 'ilustracao'; creditos?: Parameters<typeof guardarCreditos>[0] }>('/imagem', { prompt, alto, ...(obra ? { livro: obra.id, titulo: obra.titulo } : {}), ...(referencia ? { referencia: await reduzida(referencia) } : {}) })
    guardarCreditos(r.creditos)
    const contado = !!r.creditos
    if (r.tipo === 'imagem') return { dataUrl: r.dataUrl, ilustracao: false, contado }
    // ilustração vetorial: vira PNG aqui, para ser guardada e exportada como as outras imagens
    const c = document.createElement('canvas')
    c.width = 1024
    c.height = alto ? 1536 : 1024
    const img = await carregar(comMedidas(r.dataUrl, c.width, c.height))
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return { dataUrl: c.toDataURL('image/png'), ilustracao: true, contado, gratis: !contado } // a ilustração de reserva não gasta crédito
  }
  const chave = lerChave()
  if (!chave) throw new Error('Informe a chave de API do serviço externo em Conta › Strella.')
  let resp: Response
  try {
    resp = await fetch(cfg.endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + chave },
      body: JSON.stringify({ model: cfg.modelo, prompt, size: alto ? '1024x1536' : '1024x1024', n: 1 }),
    })
  } catch {
    throw new Error('Não foi possível conectar ao serviço de imagens. Verifique a internet e o endereço configurado.')
  }
  if (!resp.ok) throw new Error(`O serviço de imagens recusou o pedido (HTTP ${resp.status}).`)
  const item = (await resp.json())?.data?.[0]
  if (item?.b64_json) return { dataUrl: 'data:image/png;base64,' + item.b64_json, ilustracao: false }
  if (item?.url) return { dataUrl: await paraDataUrl(await (await fetch(item.url)).blob()), ilustracao: false }
  throw new Error('O serviço respondeu sem imagem.')
}

/** A referência viaja pequena (no máximo 768 px, em JPEG): basta para a IA reconhecer o rosto e as cores. */
async function reduzida(dataUrl: string) {
  const img = await carregar(dataUrl), k = Math.min(1, 768 / Math.max(img.width, img.height)), c = document.createElement('canvas')
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k)
  const g = c.getContext('2d')!
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/jpeg', 0.85)
}

const paraDataUrl = (b: Blob) => new Promise<string>((ok, erro) => {
  const r = new FileReader()
  r.onload = () => ok(r.result as string)
  r.onerror = () => erro(new Error('Falha ao ler a imagem.'))
  r.readAsDataURL(b)
})

const carregar = (src: string) => new Promise<HTMLImageElement>((ok, erro) => {
  const i = new Image()
  i.onload = () => ok(i)
  i.onerror = () => erro(new Error('Arquivo de imagem inválido.'))
  i.src = src
})

/** Lê um arquivo enviado pelo autor e reduz para no máximo 1024 px. */
export async function importarArquivo(f: File) {
  const img = await carregar(await paraDataUrl(f))
  const k = Math.min(1, 1024 / Math.max(img.width, img.height))
  const c = document.createElement('canvas')
  c.width = Math.round(img.width * k)
  c.height = Math.round(img.height * k)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  return c.toDataURL('image/png')
}

export async function converter(dataUrl: string, tipo: 'png' | 'jpeg'): Promise<Blob> {
  const img = await carregar(dataUrl)
  const c = document.createElement('canvas')
  c.width = img.width
  c.height = img.height
  const g = c.getContext('2d')!
  if (tipo === 'jpeg') { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height) }
  g.drawImage(img, 0, 0)
  return new Promise(ok => c.toBlob(b => ok(b!), 'image/' + tipo, 0.92))
}

// ---------- Gerador de demonstração: ilustração procedural feita no próprio navegador ----------

function aleatorio(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const TONS: [RegExp, string][] = [
  [/pret|negr|escur|azevich|corvo/, '#1d1a18'], [/castanh|marrom|chocolate/, '#5a3a22'], [/loir|lour|dourad/, '#d8b25a'],
  [/ruiv|vermelh|acobread|cobre/, '#a8431f'], [/grisalh|cinz/, '#9a9a9a'], [/branc|pratead|alv/, '#e8e8e8'],
  [/azu/, '#3b6fb5'], [/verde|esmeralda/, '#3f8a5a'], [/mel|âmbar|ambar/, '#b07a2a'], [/violeta|rox|lilás/, '#7a4fb0'],
]
const tom = (t: string | undefined, padrao: string) => TONS.find(([re]) => re.test((t ?? '').toLowerCase()))?.[1] ?? padrao
function tomPele(t = '') {
  const s = t.toLowerCase()
  if (/negr|escur|retint|ébano|ebano/.test(s)) return '#6b4226'
  if (/moren|pard|bronz|oliva|canela/.test(s)) return '#b98058'
  if (/clar|pálid|palid|branc|alv|leitos/.test(s)) return '#f1d6bf'
  return '#d9a47c'
}

export function desenhar(tr: Record<string, string>, o: Opcoes, seed: number): string {
  const corpo = o.enquadramento === 'Corpo inteiro'
  const W = 512, H = corpo ? 768 : 640
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')!
  const r = aleatorio(seed)
  const est = o.estilo
  const traco = est === 'Quadrinhos' ? 5 : est === 'Anime' || est === 'Esboço artístico' ? 2.5 : 0
  const fill = (cor: string) => { g.fillStyle = cor; g.fill(); if (traco) { g.lineWidth = traco; g.strokeStyle = '#1a1a1a'; g.stroke() } }
  const elipse = (x: number, y: number, rx: number, ry: number, a0 = 0, a1 = Math.PI * 2) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, a0, a1) }

  // fundo
  const fundos: Record<string, [string, string]> = {
    Realista: ['#cfd6dc', '#8d99a6'], Cinematográfico: ['#27323f', '#0b0f14'], Quadrinhos: ['#ffd84d', '#f29f3d'],
    Fantasia: ['#4b2a7a', '#141033'], Anime: ['#cfe9ff', '#f7d6e6'], 'Esboço artístico': ['#f4efe4', '#e6dfd0'],
  }
  const [f1, f2] = fundos[est] ?? fundos.Realista
  const grad = g.createLinearGradient(0, 0, W * r(), H)
  grad.addColorStop(0, f1)
  grad.addColorStop(1, f2)
  g.fillStyle = grad
  g.fillRect(0, 0, W, H)
  if (est === 'Quadrinhos') { g.fillStyle = 'rgba(255,255,255,.35)'; for (let y = 0; y < H; y += 18) for (let x = (y / 18) % 2 ? 9 : 0; x < W; x += 18) { g.beginPath(); g.arc(x, y, 3, 0, 7); g.fill() } }
  if (est === 'Fantasia') { const gl = g.createRadialGradient(W / 2, H * .35, 20, W / 2, H * .35, 300); gl.addColorStop(0, 'rgba(255,214,120,.55)'); gl.addColorStop(1, 'rgba(255,214,120,0)'); g.fillStyle = gl; g.fillRect(0, 0, W, H) }

  const idade = parseInt(tr.idade ?? '') || (/idos|velh|anci/.test((tr.idade ?? '').toLowerCase()) ? 70 : 30)
  const pele = tomPele(tr.pele)
  const cab = (tr.cabelo ?? '').toLowerCase()
  const corCabelo = idade >= 60 && !/pret|castanh|loir|ruiv/.test(cab) ? '#c9c9c9' : tom(tr.cabelo, '#3b2a1e')
  const corOlhos = tom(tr.olhos, '#4a3424')
  const roupa = tom(o.vestimenta || tr.vestimenta, ['#2f4858', '#6b2d3a', '#3d5a40', '#4a3f6b'][Math.floor(r() * 4)])
  const R = corpo ? 62 : 118
  const cx = W / 2 + (r() - .5) * 10
  const hy = corpo ? 150 : 270
  const longo = /long|tran[çc]|comprid|cascata|ombro|cintura/.test(cab)
  const careca = /careca|calv|raspad/.test(cab)

  if (longo && !careca) { elipse(cx, hy + R * .5, R * 1.08, R * 1.75); fill(corCabelo) }
  // corpo
  if (corpo) {
    g.beginPath(); g.roundRect(cx - R * .55, hy + R * 4.4, R * .5, R * 4.6, 12); fill('#2b2b33')
    g.beginPath(); g.roundRect(cx + R * .05, hy + R * 4.4, R * .5, R * 4.6, 12); fill('#2b2b33')
    g.beginPath(); g.roundRect(cx - R * 1.45, hy + R * 1.35, R * .5, R * 3.2, 16); fill(roupa)
    g.beginPath(); g.roundRect(cx + R * .95, hy + R * 1.35, R * .5, R * 3.2, 16); fill(roupa)
    g.beginPath(); g.roundRect(cx - R * 1.05, hy + R * 1.2, R * 2.1, R * 3.6, 24); fill(roupa)
  } else {
    elipse(cx, hy + R * 2.75, R * 2.1, R * 1.45); fill(roupa)
  }
  g.beginPath(); g.rect(cx - R * .3, hy + R * .7, R * .6, R * .75); fill(pele)
  elipse(cx, hy, R * .86, R); fill(pele)
  if (!careca) {
    g.beginPath()
    g.ellipse(cx, hy - R * .12, R * .93, R * .98, 0, Math.PI, Math.PI * 2)
    g.quadraticCurveTo(cx + R * .3, hy - R * (.55 + r() * .2), cx - R * .93, hy - R * .12)
    fill(corCabelo)
  }
  // olhos, sobrancelhas, boca
  const ex = R * .36, ey = hy + R * .08, eo = est === 'Anime' ? R * .2 : R * .13
  const sobr: Record<string, number> = { Raiva: .25, Tristeza: -.25, Surpresa: 0, Neutra: 0, Sorriso: 0 }
  for (const lado of [-1, 1]) {
    elipse(cx + lado * ex, ey, eo * 1.25, o.expressao === 'Surpresa' ? eo * 1.2 : eo * .85); fill('#fff')
    g.beginPath(); g.arc(cx + lado * ex, ey, eo * .62, 0, 7); g.fillStyle = corOlhos; g.fill()
    g.beginPath(); g.arc(cx + lado * ex, ey, eo * .28, 0, 7); g.fillStyle = '#111'; g.fill()
    g.beginPath()
    const inc = (sobr[o.expressao] ?? 0) * lado * R * .3, alt = ey - eo * (o.expressao === 'Surpresa' ? 2.6 : 1.9)
    g.moveTo(cx + lado * (ex - eo * 1.3), alt + inc); g.lineTo(cx + lado * (ex + eo * 1.3), alt - inc)
    g.lineWidth = Math.max(3, R * .05); g.strokeStyle = corCabelo === '#e8e8e8' || careca ? '#5a4a40' : corCabelo; g.stroke()
  }
  g.beginPath(); g.moveTo(cx, ey + R * .1); g.lineTo(cx - R * .07, hy + R * .38); g.lineTo(cx + R * .05, hy + R * .4)
  g.lineWidth = 2; g.strokeStyle = 'rgba(0,0,0,.35)'; g.stroke()
  const by = hy + R * .62
  g.beginPath()
  if (o.expressao === 'Sorriso') g.arc(cx, by - R * .1, R * .3, .15 * Math.PI, .85 * Math.PI)
  else if (o.expressao === 'Raiva' || o.expressao === 'Tristeza') g.arc(cx, by + R * .22, R * .26, 1.2 * Math.PI, 1.8 * Math.PI)
  else if (o.expressao === 'Surpresa') g.ellipse(cx, by, R * .1, R * .14, 0, 0, 7)
  else { g.moveTo(cx - R * .2, by); g.lineTo(cx + R * .2, by) }
  g.lineWidth = Math.max(3, R * .04); g.strokeStyle = '#7a2f2f'; g.stroke()

  const marcas = (tr.marcas ?? '').toLowerCase()
  if (/barba|bigode/.test(marcas)) { g.globalAlpha = .85; g.beginPath(); g.ellipse(cx, hy + R * .62, R * .62, R * .42, 0, 0, Math.PI); g.fillStyle = corCabelo; g.fill(); g.globalAlpha = 1 }
  if (/cicatriz/.test(marcas)) { g.beginPath(); g.moveTo(cx + R * .25, hy - R * .2); g.lineTo(cx + R * .55, hy + R * .45); g.lineWidth = Math.max(3, R * .035); g.strokeStyle = '#a04a4a'; g.stroke() }
  if (/sarda/.test(marcas)) { g.fillStyle = 'rgba(120,70,40,.6)'; for (let i = 0; i < 14; i++) { g.beginPath(); g.arc(cx + (r() - .5) * R, hy + R * (.2 + r() * .2), 2, 0, 7); g.fill() } }
  if (idade >= 55) { g.strokeStyle = 'rgba(0,0,0,.25)'; g.lineWidth = 2; for (const l of [-1, 1]) { g.beginPath(); g.arc(cx + l * R * .3, hy + R * .5, R * .22, l > 0 ? -.4 : Math.PI - .4, l > 0 ? .8 : Math.PI + .8); g.stroke() } }

  if (est === 'Cinematográfico') {
    const v = g.createRadialGradient(W / 2, H / 2, H * .25, W / 2, H / 2, H * .75)
    v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.75)')
    g.fillStyle = v; g.fillRect(0, 0, W, H)
    g.fillStyle = '#000'; g.fillRect(0, 0, W, 38); g.fillRect(0, H - 38, W, 38)
  }
  if (est === 'Esboço artístico') {
    const d = g.getImageData(0, 0, W, H)
    for (let i = 0; i < d.data.length; i += 4) { const m = d.data[i] * .3 + d.data[i + 1] * .59 + d.data[i + 2] * .11; const n = Math.min(255, m * .7 + 80); d.data[i] = n; d.data[i + 1] = n * .98; d.data[i + 2] = n * .93 }
    g.putImageData(d, 0, 0)
  }
  return c.toDataURL('image/png')
}

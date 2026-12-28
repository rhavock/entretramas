// A paleta automática (RF06): olhar um cenário e tirar dele as cores da oficina. O cenário é desenhado em SVG aqui
// mesmo, então o caminho é o mesmo que serviria para uma fotografia: pintar num canvas pequeno, contar as cores que
// mais aparecem e montar com elas um tema legível. O contraste não é negociável — cor bonita que esconde o texto
// não entra (WCAG 2.2 AA, 4.5:1 para o texto corrido).

export interface PaletaPropria {
  /** o ambiente de onde as cores saíram, para a oficina saber de quem é a paleta que está vestindo */
  de: string
  nome: string
  escura: boolean
  /** as variáveis que a folha de estilo usa; é o mesmo conjunto que cada skin define à mão */
  vars: Record<string, string>
  /** as cores cruas que foram achadas, para mostrar ao escritor o que o cenário tinha */
  achadas: string[]
}

type RGB = [number, number, number]

const limitar = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
const hex = ([r, g, b]: RGB) => '#' + [r, g, b].map(v => limitar(v).toString(16).padStart(2, '0')).join('')
export const deHex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)]

/** Luminância relativa, como a norma define: é com ela que se mede contraste, não com o brilho que o olho acha. */
export function luz([r, g, b]: RGB) {
  const f = (v: number) => { const c = v / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4 }
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
}
export function contraste(a: RGB, b: RGB) {
  const [x, y] = [luz(a), luz(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

const paraHsl = ([r, g, b]: RGB): [number, number, number] => {
  const [R, G, B] = [r / 255, g / 255, b / 255]
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B), d = mx - mn, l = (mx + mn) / 2
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = mx === R ? ((G - B) / d + (G < B ? 6 : 0)) : mx === G ? (B - R) / d + 2 : (R - G) / d + 4
  return [h * 60, s, l]
}
const deHsl = (h: number, s: number, l: number): RGB => {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return [(r + m) * 255, (g + m) * 255, (b + m) * 255]
}
/**
 * Empurra a claridade de uma cor até ela destacar o bastante sobre o fundo, sem mudar o matiz que o cenário deu.
 * Tenta os dois sentidos e fica com o que chega ao alvo andando menos: um fundo de meio-tom contrasta tanto com o
 * claro quanto com o escuro, e decidir isso por um limite fixo é o que fazia cor virar branco. Os extremos têm
 * trava (`teto` e `piso`), para o resultado continuar sendo uma cor e não um branco ou um preto chapado.
 */
function ateContrastar(cor: RGB, fundo: RGB, alvo: number, teto = 0.9, piso = 0.08): RGB {
  const [h, s, l0] = paraHsl(cor)
  const tentar = (passo: number) => {
    for (let l = l0, i = 0; i < 70; i++, l += passo) {
      if (l > teto || l < piso) return null
      const c = deHsl(h, s, l)
      if (contraste(c, fundo) >= alvo) return { c, anda: Math.abs(l - l0) }
    }
    return null
  }
  const cima = tentar(0.015), baixo = tentar(-0.015)
  if (cima && baixo) return cima.anda <= baixo.anda ? cima.c : baixo.c
  if (cima) return cima.c
  if (baixo) return baixo.c
  // nenhum dos dois sentidos chega ao alvo dentro das travas: fica com o extremo que mais contrasta
  const a = deHsl(h, s, teto), b = deHsl(h, s, piso)
  return contraste(a, fundo) >= contraste(b, fundo) ? a : b
}
const misturar = (a: RGB, b: RGB, p: number): RGB => [a[0] + (b[0] - a[0]) * p, a[1] + (b[1] - a[1]) * p, a[2] + (b[2] - a[2]) * p]

/**
 * As cores que mais aparecem na imagem. Agrupa por caixas largas para que mil tons de verde contem como um verde só,
 * e devolve a média de cada grupo, da mais presente para a menos — é a cor que o olho vê, não um pixel sorteado.
 */
export function dominantes(dados: Uint8ClampedArray, quantas = 6): string[] {
  const caixas = new Map<number, { n: number; r: number; g: number; b: number }>()
  for (let i = 0; i < dados.length; i += 4) {
    if (dados[i + 3] < 128) continue
    const [r, g, b] = [dados[i], dados[i + 1], dados[i + 2]]
    const k = (r >> 5 << 10) | (g >> 5 << 5) | (b >> 5)
    const c = caixas.get(k) ?? { n: 0, r: 0, g: 0, b: 0 }
    c.n++; c.r += r; c.g += g; c.b += b
    caixas.set(k, c)
  }
  return [...caixas.values()].sort((a, b) => b.n - a.n).slice(0, quantas).map(c => hex([c.r / c.n, c.g / c.n, c.b / c.n]))
}

/** Pinta um SVG que está na tela num canvas pequeno e lê as cores dele. Pequeno de propósito: é média, não detalhe. */
export async function coresDoSvg(svg: SVGSVGElement): Promise<string[]> {
  const texto = new XMLSerializer().serializeToString(svg)
  const url = URL.createObjectURL(new Blob([texto], { type: 'image/svg+xml;charset=utf-8' }))
  try {
    const img = new Image()
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('não deu para ler o cenário')); img.src = url })
    const cv = document.createElement('canvas'); cv.width = 80; cv.height = 48
    const g = cv.getContext('2d', { willReadFrequently: true })!
    g.drawImage(img, 0, 0, 80, 48)
    return dominantes(g.getImageData(0, 0, 80, 48).data)
  } finally { URL.revokeObjectURL(url) }
}

/**
 * O mesmo para uma fotografia de banco de imagens. Lê a miniatura, que é pequena e vem do próprio acervo com
 * permissão de leitura entre sites — a imagem grande nem sempre deixa, e para tirar uma média a miniatura basta.
 */
export const coresDaImagem = async (url: string): Promise<string[]> => dominantes(await pixelsDaImagem(url))
export async function pixelsDaImagem(url: string): Promise<Uint8ClampedArray> {
  const img = new Image()
  img.crossOrigin = 'anonymous'
  await new Promise<void>((ok, falha) => {
    img.onload = () => ok()
    img.onerror = () => falha(new Error('Esta imagem não deixou ler as cores dela. Tente outra fotografia.'))
    img.src = url
  })
  const cv = document.createElement('canvas'); cv.width = 80; cv.height = 48
  const g = cv.getContext('2d', { willReadFrequently: true })!
  g.drawImage(img, 0, 0, 80, 48)
  try { return g.getImageData(0, 0, 80, 48).data }
  catch { throw new Error('Esta imagem não deixou ler as cores dela. Tente outra fotografia.') }
}

/**
 * Monta o tema a partir das cores achadas. O fundo é a cor que mais ocupa a imagem; a cor forte e o detalhe são as
 * mais vivas que sobraram, cada uma empurrada até contrastar com o fundo. Se o cenário for todo de um tom só, o
 * detalhe nasce do próprio fundo, girado no círculo das cores, para a oficina nunca ficar sem um ponto de luz.
 */
export function montarPaleta(achadas: string[], de: string, nome: string): PaletaPropria {
  const cores = achadas.map(deHex)
  const fundo = cores[0] ?? [20, 20, 20]
  const escura = luz(fundo) < 0.5
  const vivacidade = (c: RGB) => { const [, s, l] = paraHsl(c); return s * (1 - Math.abs(l - 0.55) * 1.2) }
  const resto = cores.slice(1).sort((a, b) => vivacidade(b) - vivacidade(a))
  const girar = (c: RGB, g: number) => { const [h, s, l] = paraHsl(c); return deHsl((h + g + 360) % 360, Math.max(s, 0.35), l) }
  const bruta1 = resto[0] && vivacidade(resto[0]) > 0.06 ? resto[0] : girar(fundo, 150)
  const bruta2 = resto[1] && vivacidade(resto[1]) > 0.06 ? resto[1] : girar(fundo, 40)

  // o detalhe é o ponto de luz da oficina: quando o cenário só oferece um tom muito apagado ou muito aceso para o
  // papel, ele é trazido para a faixa do meio, onde uma cor ainda é cor, antes de passar pela prova de contraste
  const aoMeio = (c: RGB): RGB => { const [h, sa, l] = paraHsl(c); return l < 0.22 || l > 0.84 ? deHsl(h, Math.max(sa, 0.3), l < 0.22 ? 0.42 : 0.66) : c }
  const forte = ateContrastar(bruta1, fundo, 3.2)
  // num cenário de um tom só as duas cores saem quase iguais, e a oficina fica sem ponto de luz: aí o detalhe é
  // afastado do principal — primeiro no matiz, se houver de onde, e depois na claridade, até os dois se distinguirem
  let ouro = ateContrastar(aoMeio(bruta2), fundo, 3.6)
  if (contraste(forte, ouro) < 1.6) {
    // primeiro pela claridade, no mesmo matiz — num cenário quente o detalhe é o mesmo marrom, só mais aceso
    for (let i = 0; i < 48 && contraste(forte, ouro) < 1.9; i++) {
      const [hh, ss, ll] = paraHsl(ouro)
      const novo = ll + (escura ? 0.018 : -0.018)
      if (novo > 0.92 || novo < 0.1) break
      ouro = deHsl(hh, Math.min(1, ss * 1.02), novo)
    }
    // se nem assim os dois se separarem, só então o matiz anda um pouco no círculo
    if (contraste(forte, ouro) < 1.5) { const [h, sa, l] = paraHsl(ouro); ouro = ateContrastar(deHsl((h + 36) % 360, Math.max(sa, 0.4), l), fundo, 3.6) }
  }
  const texto = ateContrastar(escura ? [240, 236, 226] : [34, 28, 24], fundo, 7, 0.97, 0.03)
  const ouroClaro = escura ? misturar(ouro, [255, 255, 255], 0.45) : misturar(ouro, [255, 255, 255], 0.6)
  const suave = ateContrastar(misturar(texto, fundo, 0.42), fundo, 4.5)
  // o vermelho do perigo não sai do cenário: ele precisa gritar sempre, e um cenário verde não tem vermelho nenhum
  const perigo = ateContrastar(escura ? [255, 155, 143] : [156, 47, 42], fundo, 4.5)

  const vars: Record<string, string> = escura ? {
    '--vinho': hex(forte), '--vinho-escuro': hex(misturar(forte, fundo, 0.35)),
    '--ouro': hex(ouro), '--ouro-claro': hex(ouroClaro),
    '--fundo': hex(fundo), '--mesa': hex(misturar(fundo, [255, 255, 255], 0.05)),
    '--papel': hex(misturar(fundo, [255, 255, 255], 0.07)), '--cartao': hex(misturar(fundo, [255, 255, 255], 0.09)),
    '--tinta': hex(ouroClaro), '--texto': hex(texto), '--suave': hex(suave), '--perigo': hex(perigo),
    '--vidro-base': misturar(fundo, [255, 255, 255], 0.07).map(v => String(limitar(v))).join(', '),
  } : {
    '--vinho': hex(forte), '--vinho-escuro': hex(misturar(forte, [0, 0, 0], 0.22)),
    '--ouro': hex(ouro), '--ouro-claro': hex(ouroClaro),
    '--fundo': hex(fundo), '--mesa': hex(misturar(fundo, [0, 0, 0], 0.05)),
    '--papel': hex(misturar(fundo, [255, 255, 255], 0.55)), '--cartao': hex(misturar(fundo, [255, 255, 255], 0.4)),
    '--borda': hex(misturar(fundo, [0, 0, 0], 0.1)), '--borda-forte': hex(misturar(fundo, [0, 0, 0], 0.2)),
    '--tinta': hex(ateContrastar(forte, fundo, 7)), '--texto': hex(texto), '--suave': hex(suave), '--perigo': hex(perigo),
  }
  return { de, nome, escura, vars, achadas }
}

/** Veste a paleta na oficina inteira. É só pôr as variáveis na raiz: a folha de estilo já sabe o que fazer com elas. */
export function vestir(p: PaletaPropria | null) {
  const r = document.documentElement
  for (const nome of VARIAVEIS) r.style.removeProperty(nome)
  if (!p) { delete r.dataset.paleta; return }
  r.dataset.paleta = 'propria'
  for (const [k, v] of Object.entries(p.vars)) r.style.setProperty(k, v)
}
const VARIAVEIS = ['--perigo', '--vinho', '--vinho-escuro', '--ouro', '--ouro-claro', '--fundo', '--mesa', '--papel', '--cartao', '--borda', '--borda-forte', '--tinta', '--texto', '--suave', '--vidro-base']

/** O contraste que a paleta entrega, para a tela poder dizer em números que o texto continua legível. */
export const contrasteDe = (p: PaletaPropria) => Math.round(contraste(deHex(p.vars['--texto']), deHex(p.vars['--fundo'])) * 10) / 10

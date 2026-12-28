// Uma imagem do manuscrito pronta para morar dentro de um arquivo exportado.
//
// O manuscrito aceita o que o navegador sabe desenhar: PNG, JPEG, GIF, WebP, SVG, AVIF. O Word, o PDF e as lojas de
// e-book aceitam menos. Antes, o que não coubesse no formato simplesmente não saía — sem uma palavra. Aqui a figura é
// convertida para PNG quando o destino não a conhece, e só volta nula quando nem o navegador consegue abri-la; aí quem
// chama tem de dizer isso ao autor, antes do download.
export type ExtImagem = 'png' | 'jpg' | 'gif' | 'webp' | 'svg'
export interface ImagemPronta { ext: ExtImagem; mime: string; bytes: Uint8Array; w: number; h: number }

const MIME: Record<ExtImagem, string> = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml' }

/** O tipo de verdade, pelos primeiros bytes: o nome que veio no endereço às vezes mente, e o Word não perdoa. */
function tipoDe(b: Uint8Array, dito: string): ExtImagem | null {
  if (b[0] === 0x89 && b[1] === 0x50) return 'png'
  if (b[0] === 0xff && b[1] === 0xd8) return 'jpg'
  if (b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'gif'
  if (b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45) return 'webp'
  return /svg/.test(dito) ? 'svg' : null
}
function bytesDe(src: string): { dito: string; bytes: Uint8Array } | null {
  const v = src.indexOf(',')
  if (!/^data:image\//i.test(src) || v < 0) return null
  const cab = src.slice(5, v), corpo = src.slice(v + 1)
  try { return { dito: cab, bytes: /;base64$/i.test(cab) ? Uint8Array.from(atob(corpo), c => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(corpo)) } } catch { return null }
}
const abrir = (src: string) => new Promise<HTMLImageElement | null>(ok => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ok(null); i.src = src })

const memo = new Map<string, Promise<ImagemPronta | null>>()
/** A imagem num dos formatos que o destino aceita, com o tamanho dela em pixels; nula quando não há como abri-la. */
export function prontaPara(src: string, aceita: ExtImagem[]): Promise<ImagemPronta | null> {
  const chave = aceita.join() + '|' + src
  let p = memo.get(chave)
  if (!p) {
    if (memo.size > 60) memo.clear()
    p = preparar(src, aceita)
    memo.set(chave, p)
  }
  return p
}
async function preparar(src: string, aceita: ExtImagem[]): Promise<ImagemPronta | null> {
  const im = await abrir(src)
  if (!im) return null
  const w = im.naturalWidth || 300, h = im.naturalHeight || 150
  const d = bytesDe(src), tipo = d && tipoDe(d.bytes, d.dito)
  if (d && tipo && aceita.includes(tipo)) return { ext: tipo, mime: MIME[tipo], bytes: d.bytes, w, h }
  // converte sem perda; o desenho vetorial é ampliado antes, para não sair borrado no papel
  const k = tipo === 'svg' ? Math.max(1, Math.min(4, 2400 / Math.max(w, h))) : 1
  const c = document.createElement('canvas')
  c.width = Math.round(w * k); c.height = Math.round(h * k)
  const g = c.getContext('2d')
  if (!g) return null
  g.drawImage(im, 0, 0, c.width, c.height)
  try {
    const url = c.toDataURL('image/png')
    return { ext: 'png', mime: MIME.png, bytes: Uint8Array.from(atob(url.split(',')[1]), x => x.charCodeAt(0)), w, h }
  } catch { return null } // imagem de outro endereço, que o navegador não deixa ler
}

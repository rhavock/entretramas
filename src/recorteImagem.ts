// Recorte de imagem para a exportação.
//
// Na tela o recorte é CSS: a figura cobre a moldura e o que sobra fica escondido. Nem o PDF nem o Word
// têm esse conceito à mão — o pdf-lib não sabe recortar, e o formato do Word até sabe, mas a biblioteca
// que usamos não expõe. Então aqui os pixels são cortados de verdade, na hora de exportar, e só ali: o
// arquivo guardado no manuscrito segue inteiro, e desfazer o recorte devolve a figura toda.
//
// A conta é a de object-fit: cover. A figura é ampliada até cobrir a moldura pelo lado mais apertado, e
// o que sobra para fora é repartido entre os dois lados conforme o foco — 0% encosta de um lado, 100% do
// outro, 50% divide ao meio. Invertê-la dá o retângulo da figura original que está à mostra.

/** O retângulo da figura original que aparece dentro de uma moldura de `larg` × `alt`, em pixels dela. */
export function areaVisivel(natW: number, natH: number, larg: number, alt: number, focoX: number, focoY: number) {
  if (!natW || !natH || !larg || !alt) return null
  const escala = Math.max(larg / natW, alt / natH)
  // o tanto que fica de fora, em pixels da figura original
  const sobraX = Math.max(0, natW - larg / escala)
  const sobraY = Math.max(0, natH - alt / escala)
  return {
    x: (focoX / 100) * sobraX,
    y: (focoY / 100) * sobraY,
    w: Math.min(natW, larg / escala),
    h: Math.min(natH, alt / escala),
  }
}

/**
 * Corta uma imagem e devolve o pedaço como data URL. PNG sempre: um JPEG recomprimido a cada exportação
 * perderia um pouco mais de qualidade de cada vez, e o original aqui já vem de um arquivo que ninguém
 * mais vai abrir — o custo em bytes é menor que o custo em borrões.
 */
export async function cortar(src: string, focoX: number, focoY: number, larg: number, alt: number): Promise<string> {
  const im = await new Promise<HTMLImageElement | null>(ok => {
    const i = new Image()
    i.onload = () => ok(i)
    i.onerror = () => ok(null)
    i.src = src
  })
  if (!im) return src
  const a = areaVisivel(im.naturalWidth, im.naturalHeight, larg, alt, focoX, focoY)
  if (!a || a.w < 1 || a.h < 1) return src
  const c = document.createElement('canvas')
  c.width = Math.round(a.w)
  c.height = Math.round(a.h)
  const g = c.getContext('2d')
  if (!g) return src
  g.drawImage(im, a.x, a.y, a.w, a.h, 0, 0, c.width, c.height)
  try { return c.toDataURL('image/png') } catch { return src }
}

/** Lê o foco gravado em data-recorte; nulo quando a imagem não está recortada. */
export function focoDe(el: Element): { x: number; y: number } | null {
  const v = el.getAttribute('data-recorte')
  if (!v) return null
  const [x, y] = v.split(',').map(Number)
  return { x: isNaN(x) ? 50 : x, y: isNaN(y) ? 50 : y }
}

/** A rotação gravada, em graus, no sentido do CSS (horário). Zero quando não há. */
export const rotacaoDe = (el: Element) => Number(el.getAttribute('data-rotacao')) || 0

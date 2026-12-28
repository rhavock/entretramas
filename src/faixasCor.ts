// Cor aplicada à mão num pedaço do título do capítulo, ou da linha abaixo dele.
//
// O título é texto puro porque muita coisa depende disso: sumário, cabeçalho corrente, numeração, nome do capítulo na
// lista. A cor fica ao lado, como trechos contados em letras, e quem muda o título não precisa saber que ela existe:
// `acompanhar` leva os trechos junto.
import type { FaixaCor } from './types'

const juntar = (fs: FaixaCor[]): FaixaCor[] => {
  const r: FaixaCor[] = []
  for (const f of fs.filter(x => x.ate > x.de).sort((a, b) => a.de - b.de)) {
    const u = r.at(-1)
    if (u && u.cor === f.cor && f.de <= u.ate) u.ate = Math.max(u.ate, f.ate); else r.push({ de: f.de, ate: f.ate, cor: f.cor })
  }
  return r
}

/** Pinta de `de` até `ate`; sem cor, devolve o trecho à cor padrão. O resto do título não muda (RN02). */
export function pintarFaixa(fs: FaixaCor[] | undefined, de: number, ate: number, cor: string | null): FaixaCor[] {
  const r = (fs ?? []).flatMap(f => [{ ...f, ate: Math.min(f.ate, de) }, { ...f, de: Math.max(f.de, ate) }])
  return juntar(cor ? [...r, { de, ate, cor }] : r)
}

/** Os trechos depois que o texto mudou: o que se escreve no meio ou no fim de um trecho colorido entra nele. */
export function acompanhar(fs: FaixaCor[], antes: string, depois: string): FaixaCor[] {
  const menor = Math.min(antes.length, depois.length)
  let p = 0, s = 0
  while (p < menor && antes[p] === depois[p]) p++
  while (s < menor - p && antes[antes.length - 1 - s] === depois[depois.length - 1 - s]) s++
  const fim = antes.length - s, d = depois.length - antes.length
  return juntar(fs.map(f => ({
    cor: f.cor,
    de: f.de < p ? f.de : f.de >= fim && f.de > 0 ? f.de + d : p,
    ate: f.ate < p ? f.ate : f.ate >= fim ? f.ate + d : p,
  })))
}

/** O texto partido nos trechos em que muda de cor; `aparar` tira os espaços das pontas, como faz quem imprime. */
export function pedacos(texto: string, fs: FaixaCor[] | undefined, aparar = false): { t: string; cor?: string }[] {
  const ini = aparar ? texto.length - texto.trimStart().length : 0, fim = aparar ? texto.trimEnd().length : texto.length
  const r: { t: string; cor?: string }[] = []
  let p = ini
  for (const f of fs ?? []) {
    const a = Math.max(p, Math.min(f.de, fim)), b = Math.min(f.ate, fim)
    if (b <= a) continue
    if (a > p) r.push({ t: texto.slice(p, a) })
    r.push({ t: texto.slice(a, b), cor: f.cor })
    p = b
  }
  if (p < fim) r.push({ t: texto.slice(p, fim) })
  return r
}

/** A cor do trecho inteiro, quando ele tem uma só; vazio quando é a padrão ou há mais de uma. */
export function corDoTrecho(fs: FaixaCor[] | undefined, de: number, ate: number): string {
  return fs?.find(f => f.de <= de && f.ate >= ate)?.cor ?? ''
}

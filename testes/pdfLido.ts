// Lê de volta o que foi desenhado num PDF: cada letra com o lugar, o ângulo e a proporção que o leitor lhe dará, e cada
// figura, na ordem em que cobrem umas às outras.
import { inflateSync } from 'node:zlib'
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, type PDFPage } from 'pdf-lib'

export type Traco = { tipo: 'letra'; t: string; x: number; y: number; ang: number; ex: number; ey: number; px: number; cor: string } | { tipo: 'figura'; x: number; y: number }
type M = [number, number, number, number, number, number]
const vezes = (a: M, b: M): M => [a[0] * b[0] + a[1] * b[2], a[0] * b[1] + a[1] * b[3], a[2] * b[0] + a[3] * b[2], a[2] * b[1] + a[3] * b[3], a[4] * b[0] + a[5] * b[2] + b[4], a[4] * b[1] + a[5] * b[3] + b[5]]
const conteudo = (s: PDFRawStream) => Buffer.from(s.dict.get(PDFName.of('Filter')) ? inflateSync(s.contents) : s.contents).toString('latin1')

function letrasDe(p: PDFPage): Map<string, Map<string, string>> {
  const out = new Map<string, Map<string, string>>(), fontes = p.node.Resources()?.lookupMaybe(PDFName.of('Font'), PDFDict)
  for (const [nome, ref] of fontes?.entries() ?? []) {
    const f = p.doc.context.lookup(ref, PDFDict), u = f.lookup(PDFName.of('ToUnicode')), mapa = new Map<string, string>()
    if (u instanceof PDFRawStream) for (const m of conteudo(u).matchAll(/<([0-9a-f]{4})>\s*<([0-9a-f]{4,})>/gi)) mapa.set(m[1].toUpperCase(), String.fromCharCode(...m[2].match(/.{4}/g)!.map(h => parseInt(h, 16))))
    out.set(nome.asString(), mapa)
  }
  return out
}

export async function lerPdf(base64: string): Promise<{ W: number; H: number; tracos: Traco[]; bruto: string }[]> {
  const doc = await PDFDocument.load(Buffer.from(base64, 'base64'))
  return doc.getPages().map(p => {
    const c = p.node.Contents(), partes = c instanceof PDFArray ? c.asArray().map(r => doc.context.lookup(r) as PDFRawStream) : c ? [c as unknown as PDFRawStream] : []
    const bruto = partes.map(conteudo).join('\n'), mapas = letrasDe(p), tracos: Traco[] = []
    let ctm: M = [1, 0, 0, 1, 0, 0], tm: M = [1, 0, 0, 1, 0, 0], fonte = '', px = 0, tc = 0, cor = ''
    const pilha: [M, number, string][] = [], v: string[] = []
    for (const m of bruto.matchAll(/<([0-9A-Fa-f]*)>|\/[^\s/<>[\]()]+|\[|\]|[^\s<>[\]()/]+/g)) {
      const t = m[0], n = (i: number) => Number(v.at(i)), seis = () => v.slice(-6).map(Number) as M
      if (/^[-+.\d]/.test(t) || t[0] === '/' || t[0] === '<' || t === '[' || t === ']') { v.push(t); continue }
      if (t === 'q') pilha.push([ctm, tc, cor])
      else if (t === 'Q') [ctm, tc, cor] = pilha.pop()!
      else if (t === 'cm') ctm = vezes(seis(), ctm)
      else if (t === 'BT') tm = [1, 0, 0, 1, 0, 0]
      else if (t === 'Tm') tm = seis()
      else if (t === 'Tf') { fonte = v.at(-2)!; px = n(-1) }
      else if (t === 'Tc') tc = n(-1)
      else if (t === 'rg' || t === 'g') cor = v.join(' ')
      else if (t === 'Tj') {
        const f = vezes(tm, ctm), ids = v.at(-1)!.slice(1, -1).toUpperCase().match(/.{4}/g) ?? []
        tracos.push({ tipo: 'letra', t: ids.map(i => mapas.get(fonte)?.get(i) ?? '?').join(''), x: f[4], y: f[5], ang: Math.atan2(f[1], f[0]) * 180 / Math.PI, ex: Math.hypot(f[0], f[1]), ey: Math.hypot(f[2], f[3]), px, cor })
        void tc
      } else if (t === 'Do') tracos.push({ tipo: 'figura', x: ctm[4], y: ctm[5] })
      v.length = 0
    }
    return { W: p.getWidth(), H: p.getHeight(), tracos, bruto }
  })
}

// A capitular que desce da linha (o Q) não encosta no texto, e o Tab do começo do parágrafo não se perde ao abrir o livro.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import JSZip from 'jszip'
import { abrirPagina, type Pagina } from './navegador.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)
const pg = (fonte: string, n: 2 | 3) => ({ fonte, tamanho: 11, entre: 1.35, abertura: { capitular: n } }) as never
const afastadas = (l: number[]) => { let k = 0; while (l[k] > 10) k++; return k }

test('o Q reserva uma linha a mais, na mesma altura das outras letras; as que não descem ficam como eram', async () => {
  for (const fonte of ['Literata', 'EB Garamond']) for (const n of [2, 3] as const) {
    const q = await chamar('capitular', 'Q', pg(fonte, n)), o = await chamar('capitular', 'O', pg(fonte, n))
    for (const onde of ['previa', 'editor'] as const) {
      const a = q[onde], b = o[onde], qual = `${fonte} ${n} ${onde}`
      assert.equal(b.desce, false, qual); assert.equal(afastadas(b.linhas), n, qual)
      assert.equal(a.desce, true, qual); assert.equal(afastadas(a.linhas), n + 1, qual)
      assert.ok(Math.abs(a.y - b.y) < 0.5, `${qual}: ${a.y} e ${b.y}`)
      for (const x of a.linhas.slice(0, n + 1)) assert.ok(x > a.direita, qual)
    }
  }
})

test('Word e EPUB também dão lugar à cauda', async () => {
  const mais = (l: string) => ({ capitulos: [{ id: 'c1', titulo: 'Um', html: `<p>${l}uando a chuva começou.</p>` }], pagina: pg('Literata', 3) }) as never
  const ler = async (f: 'docx' | 'epub', l: string, re: RegExp) => { const z = await JSZip.loadAsync(Buffer.from((await chamar('exportar', f, '', mais(l))).arquivo, 'base64')); return (await Promise.all(Object.keys(z.files).filter(x => re.test(x)).map(x => z.file(x)!.async('string')))).join('') }
  const q = await ler('docx', 'Q', /document\.xml$/), o = await ler('docx', 'O', /document\.xml$/)
  assert.match(q, /w:dropCap="drop" w:lines="4"/); assert.match(o, /w:dropCap="drop" w:lines="3"/); assert.match(o, /<w:position w:val="-\d+"/); assert.match(q, /<w:position w:val="\d+"/)
  assert.match(await ler('epub', 'Q', /xhtml$/), /class="capitular desce"/); assert.match(await ler('epub', 'O', /xhtml$/), /class="capitular"/)
})

test('dois Tabs ficam como estão, e abrir de novo não muda mais nada', async () => {
  const r = await chamar('tabs', '<p>Antes.</p><p data-recuo="0">\t\t<strong>1</strong></p><p>\t<strong>\t2</strong></p>', 1)
  assert.equal(r.uma, r.ida); assert.equal(r.duas, r.ida); assert.notEqual(r.antiga, r.ida)
})
test('um Tab vira o recuo, também quando o Word gravou recuo zero', async () => {
  const r = await chamar('tabs', '<p>Antes.</p><p data-recuo="0">\tUm.</p><p data-recuo="1.25">\tDois.</p><p>\tTrês.</p>', 0.8)
  assert.ok(!r.uma.includes('\t')); assert.equal(r.duas, r.uma)
  assert.deepEqual([...r.uma.matchAll(/<p([^>]*)>/g)].map(m => /data-recuo="([^"]*)"/.exec(m[1])?.[1]), [undefined, '0.8', '1.25', undefined])
})

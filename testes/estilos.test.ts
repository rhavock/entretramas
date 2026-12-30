// Estilos editoriais: aplicar muda o visual inteiro e nenhuma palavra; desfazer devolve tudo e guarda o que se escreveu depois.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import JSZip from 'jszip'
import { abrirPagina, type Pagina } from './navegador.ts'
import { lerPdf } from './pdfLido.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)
const FICA = { tamanho: true, ajustes: true }, MUDA = { tamanho: false, ajustes: false }
const texto = (h: string) => h.replace(/<[^>]*>/g, '')

const longo = 'E seguiu em frente, carregando a filha nos braços, sem olhar para trás nem uma vez, enquanto a chuva apagava as pegadas que os dois deixavam na estrada de terra batida. '
const html = `<p data-recuo="1.25">Era <strong>uma</strong> <span style="font-family: Georgia; font-size: 15pt;">vez</span>.</p><p data-entre="2">Com <span style="color: #aa0000; font-size: 9pt;">cor</span>.</p><p>* * *</p><h2>Parte</h2>${`<p>${longo.repeat(4)}</p>`.repeat(12)}`
const capitulos = [{ id: 'c1', titulo: 'Um', html, tit: { tam: 31 } }, { id: 'c2', titulo: 'Dois', html: `<p>${longo}</p>` }]
const livro = { capitulos } as never

test('o catálogo tem os nove estilos, com as medidas da história', async () => {
  const c = await chamar('catalogo')
  const m = Object.fromEntries(c.map(({ id, pagina: p }) => [id, [p.largura, p.altura, p.tamanho, p.entre, p.versos ? p.recuo : p.corpoRecuo, p.versos ? p.estrofe : p.corpoEspaco, p.corpoAlinha, p.esq, p.dir, p.sup, p.inf]]))
  const m14 = [20, 16, 18, 20], m16 = [25, 20, 20, 25]
  assert.deepEqual(m, {
    classico: [140, 210, 11, 1.35, 0.8, 0, 'justify', ...m14], sombrio: [140, 210, 11, 1.3, 0.7, 0, 'justify', ...m14], epico: [160, 230, 11.5, 1.4, 0.8, 0, 'justify', ...m16],
    contemporaneo: [140, 210, 11, 1.4, 0.7, 0, 'justify', ...m14], poetico: [140, 210, 12, 1.5, 0, 6, 'left', ...m14], essencial: [160, 230, 11, 1.4, 0, 6, 'left', ...m16],
    antologia: [140, 210, 11, 1.35, 0.8, 0, 'justify', ...m14], academico: [210, 297, 12, 1.5, 1, 0, 'justify', ...m16], infantojuvenil: [160, 230, 13, 1.5, 0, 4, 'left', ...m16],
  })
  assert.deepEqual(c.filter(e => e.pagina.abertura.capitular).map(e => e.id), ['classico', 'epico'])
})

test('o gênero sugere o estilo; sem gênero, nada é sugerido', async () => {
  for (const [g, id] of [['Terror', 'sombrio'], ['Suspense psicológico', 'sombrio'], ['Fantasia', 'epico'], ['Ficção científica', 'epico'], ['Poesia', 'poetico'], ['Contos', 'antologia'], ['Não ficção', 'essencial'], ['Não-ficção', 'essencial'], ['Biografia', 'essencial'], ['Infantojuvenil', 'infantojuvenil'], ['Romance', 'classico'], ['Drama', 'contemporaneo'], ['', undefined], ['  ', undefined], ['Xadrez', undefined]] as const) assert.equal((await chamar('sugestao', g))[0], id, g)
})

test('aplicar guardando os ajustes não toca no manuscrito, mantém o tamanho e marca o estilo em uso', async () => {
  const r = await chamar('estilo', livro, 'sombrio', FICA)
  assert.ok(r.intacto, 'a prévia não altera o livro')
  assert.deepEqual(r.com.capitulos, r.era.capitulos)
  assert.equal(r.com.estilo!.id, 'sombrio'); assert.equal(r.ajustado, false); assert.equal(r.mexido, true)
  const p = r.com.pagina!, sem = (await chamar('estilo', livro, 'sombrio', MUDA)).com.pagina!
  assert.deepEqual([sem.largura, sem.altura], [140, 210]); assert.notDeepEqual([p.largura, p.altura, p.esq], [140, 210, 20]); assert.equal(p.corpoRecuo, 0.7)
})

test('sem guardar os ajustes, a letra dos trechos sai, e as palavras, a cor e o negrito ficam; desfazer devolve tudo', async () => {
  const r = await chamar('estilo', livro, 'epico', MUDA, '<p>Escrito depois.</p>'), h = r.com.capitulos[0].html
  assert.doesNotMatch(h, /font-(family|size)|data-entre/); assert.match(h, /<strong>uma<\/strong>/); assert.match(h, /color:/); assert.equal(r.com.capitulos[0].tit, undefined)
  assert.equal(texto(h), texto(r.era.capitulos[0].html))
  assert.equal(r.voltou.capitulos[0].html, r.era.capitulos[0].html + '<p>Escrito depois.</p>')
  assert.deepEqual(r.voltou.capitulos[0].tit, { tam: 31 }); assert.equal(r.voltou.estilo, undefined)
  const { com } = await chamar('estilo', { ...(r.era as object) } as never, 'epico', MUDA)
  assert.deepEqual(r.voltou.pagina, com.estilo!.antes!.pagina)
})

test('Sombrio e Épico são visivelmente diferentes e o livro é repaginado', async () => {
  const s = await chamar('exportar', 'pdf', '', (await chamar('estilo', livro, 'sombrio', MUDA)).com), e = await chamar('exportar', 'pdf', '', (await chamar('estilo', livro, 'epico', MUDA)).com)
  const a = await lerPdf(s.arquivo), b = await lerPdf(e.arquivo)
  assert.deepEqual([s.erros, e.erros], [[], []])
  assert.notEqual(a[0].W, b[0].W); assert.notDeepEqual(a[0].tracos.slice(0, 40), b[0].tracos.slice(0, 40))
  assert.notEqual(await chamar('paginasCom', livro, 'infantojuvenil', true), await chamar('paginasCom', livro, 'sombrio', true))
})

test('PDF sai em 14 × 21, e o Word e o EPUB levam a letra e o recuo do estilo', async () => {
  const l = (await chamar('estilo', livro, 'classico', MUDA)).com
  const folhas = await lerPdf((await chamar('exportar', 'pdf', '', l)).arquivo)
  for (const f of folhas) assert.ok(Math.abs(f.W - 396.85) < 1 && Math.abs(f.H - 595.28) < 1, `${f.W} × ${f.H}`)
  const docx = await JSZip.loadAsync(Buffer.from((await chamar('exportar', 'docx', '', l)).arquivo, 'base64')), doc = await docx.file('word/document.xml')!.async('string')
  assert.match(doc, /w:w="793\d"/); assert.match(doc, /w:firstLine="45[34]"/); assert.match(doc + await docx.file('word/styles.xml')!.async('string'), /EB Garamond/)
  const epub = await JSZip.loadAsync(Buffer.from((await chamar('exportar', 'epub', '', l)).arquivo, 'base64'))
  const css = (await Promise.all(Object.keys(epub.files).filter(f => f.endsWith('.css')).map(f => epub.file(f)!.async('string')))).join('')
  assert.match(css, /em/); assert.doesNotMatch(css, /font-size:\s*11pt/)
})

test('Poético: cada linha é um verso, à esquerda, e o espaço de 6 pt entra só entre as estrofes', async () => {
  const poema = '<p data-alinha="justify" data-recuo="0">Um verso<br>outro verso<br>o terceiro</p><p>A segunda<br>estrofe</p><p>Um verso só</p>'
  const r = await chamar('estilo', { capitulos: [{ id: 'c1', titulo: 'Poema', html: poema }] } as never, 'poetico', FICA)
  assert.equal(texto(r.com.capitulos[0].html), texto(poema)); assert.equal(r.voltou.capitulos[0].html, r.era.capitulos[0].html)
  const v = await chamar('recuos', r.com.capitulos[0].html, r.com.pagina!)
  assert.deepEqual(v.map(p => Math.round(p.depois)), [6, 6, 0]); for (const p of v) assert.match(p.alinha, /left|start/)
  const e = await chamar('exportar', 'epub', '', r.com), z = await JSZip.loadAsync(Buffer.from(e.arquivo, 'base64'))
  const x = (await Promise.all(Object.keys(z.files).filter(f => f.endsWith('.xhtml')).map(f => z.file(f)!.async('string')))).join('')
  assert.match(x, /Um verso<br\s*\/?>outro verso/)
})

test('meu estilo leva só o visual, vale em outro livro e não some com o livro de origem', async () => {
  const pg = { largura: 150, altura: 220, fonte: 'Literata', tamanho: 12.5, abertura: { altura: 'terco', capitular: 2, numero: '', ornamento: 'proprio', separador: 'proprio', emblema: 'imagem-secreta' }, num: { ativa: true, onde: 'rodape', alinha: 'dir', ocultas: 7 } }
  const r = await chamar('meuEstilo', { titulo: 'Segredo', capitulos, pagina: pg } as never, { capitulos: [{ id: 'z', titulo: 'Outro', html: '<p>Meu texto.</p>' }] } as never)
  assert.doesNotMatch(JSON.stringify(r.e), /imagem-secreta|Segredo|Era|ocultas|proprio/)
  assert.deepEqual(r.achados, ['Sombra de Abaddon']); assert.deepEqual(r.depois, ['Sombra de Abaddon'])
  assert.equal(r.no.pagina!.largura, 150); assert.equal(r.no.pagina!.tamanho, 12.5); assert.equal(r.no.capitulos[0].html, '<p>Meu texto.</p>')
})

test('a palavra que a letra nova parte ao meio é apontada; a que cabe e a que só muda de linha, não', async () => {
  const l = (tam: number) => ({ capitulos: [{ id: 'c', titulo: 'Capa', avulsa: true, html: `<h2><span style="font-size: ${tam}pt;">A Sombra de Abaddon</span></h2>` }], pagina: { fonte: 'Literata' } }) as never
  assert.deepEqual(await chamar('partidas', l(90)), [{ onde: 'Capa', palavra: 'Sombra' }, { onde: 'Capa', palavra: 'Abaddon' }]); assert.deepEqual(await chamar('partidas', l(36)), [])
})

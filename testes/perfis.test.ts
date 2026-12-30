// Perfis de impressão: as medidas de cada plataforma, o que barra e o que só avisa, e o PDF que sai de verdade.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { PDFDocument, StandardFonts } from 'pdf-lib'
import { abrirPagina, type Pagina } from './navegador.ts'
import { aceitaTamanho, conferirArquivo, conferirArte, conferirPerfil, fisicas, paginaDoPerfil, papeisDe, papelValido, perfilDe, PERFIS, tamanhoSugerido, usar, type ArteVista, type Item } from '../src/perfisImpressao.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)

const { uiclap, clube } = PERFIS, MM = 72 / 25.4
const pg = (w: number, h: number, mais = {}) => ({ ...paginaDoPerfil({} as never, w, h), ...mais })
const item = (v: Item[] | null, id: string) => v!.find(i => i.id === id)
const estado = (v: Item[] | null, id: string) => item(v, id)?.estado
const livro = (perfil: object | undefined, w: number, h: number, mais = {}) => ({ pagina: pg(w, h), diagrama: { destino: 'impresso', modo: 'auto', ...(perfil ? { perfil } : {}) }, ...mais }) as never
const texto = '<p>Uma linha de texto que fica na página.</p>', quebra = '<hr data-quebra="1">'
const doPdf = async (b64: string) => (await PDFDocument.load(Buffer.from(b64, 'base64'))).getPages().map(x => { const m = x.getMediaBox(), t = x.getTrimBox(); return [m.width, m.height, t.x, t.y, t.width, t.height].map(v => Math.round(v / MM * 100) / 100) })

test('livro novo na UICLAP: 16 × 23, margens de fábrica, preto e branco; o tamanho aceito de um livro já feito fica (CA01)', () => {
  assert.deepEqual(tamanhoSugerido(uiclap, pg(140, 210), true), [160, 230])
  assert.deepEqual(tamanhoSugerido(uiclap, pg(140, 210), false), [140, 210])
  const p = pg(160, 230)
  assert.deepEqual([p.esq, p.dir, p.sup, p.inf, p.espelhadas], [25, 20, 20, 20, true])
  assert.deepEqual(usar('uiclap'), { id: 'uiclap', versao: 1, papel: 'avena80', cor: 'pb' })
  assert.ok(aceitaTamanho(uiclap, 70, 110)); assert.ok(!aceitaTamanho(uiclap, 69, 110)); assert.ok(!aceitaTamanho(uiclap, 280, 210))
})

test('o Clube só aceita os cinco formatos: 14 × 21 é barrado e a sugestão é 16 × 23 (CA02)', () => {
  assert.ok(!aceitaTamanho(clube, 140, 210)); assert.deepEqual(tamanhoSugerido(clube, pg(140, 210), false), [160, 230])
  for (const [w, h] of [[105, 148], [148, 210], [160, 230], [200, 200], [210, 297]]) assert.ok(aceitaTamanho(clube, w, h))
  const i = item(conferirPerfil(clube, usar('clube'), pg(140, 210), 100), 'tamanho')!
  assert.equal(i.estado, 'erro'); assert.match(i.texto, /14 × 21/); assert.match(i.texto, /16 × 23/)
})

test('papel e cor: só as combinações que a plataforma imprime (CA05)', () => {
  assert.deepEqual(papeisDe(uiclap, 160, 230, 'pb').map(x => x.id), ['avena80', 'offset75']); assert.deepEqual(papeisDe(uiclap, 160, 230, 'cor').map(x => x.id), ['couche90'])
  assert.deepEqual(papeisDe(clube, 105, 148, 'pb').map(x => x.id), ['polen', 'offset75']); assert.deepEqual(papeisDe(clube, 105, 148, 'cor'), []); assert.equal(papeisDe(clube, 148, 210, 'cor').length, 5)
  assert.equal(papelValido(uiclap, 160, 230, 'cor', 'avena80'), '', 'o papel não é trocado sozinho')
  assert.equal(estado(conferirPerfil(uiclap, { ...usar('uiclap'), cor: 'cor' }, pg(160, 230), 100), 'papel'), 'erro')
  assert.match(item(conferirPerfil(uiclap, usar('uiclap', ''), pg(160, 230), 100), 'papel')!.texto, /Escolha o papel/)
})

test('número de páginas: 201 viram 204 na UICLAP; o Clube barra 19 e 701 (CA06)', () => {
  assert.equal(fisicas(uiclap, 201), 204); assert.equal(fisicas(uiclap, 200), 200); assert.equal(fisicas(clube, 201), 201)
  assert.match(item(conferirPerfil(uiclap, usar('uiclap'), pg(160, 230), 201), 'paginas')!.texto, /201 páginas, impressas como 204/)
  const e = (p: typeof clube, n: number) => estado(conferirPerfil(p, usar(p.id), pg(160, 230), n), 'paginas')
  assert.deepEqual([19, 20, 700, 701].map(n => e(clube, n)), ['erro', 'ok', 'ok', 'erro']); assert.deepEqual([3, 4, 1000, 1001].map(n => e(uiclap, n)), ['erro', 'ok', 'ok', 'erro'])
  assert.equal(estado(conferirPerfil(uiclap, usar('uiclap'), pg(160, 230), 59), 'acabamento'), 'alerta'); assert.equal(estado(conferirPerfil(uiclap, usar('uiclap'), pg(160, 230), 60), 'acabamento'), undefined)
})

test('margens fora do recomendado avisam, e não barram', () => {
  assert.equal(estado(conferirPerfil(uiclap, usar('uiclap'), pg(160, 230), 100), 'margens'), 'ok')
  for (const x of [{ esq: 15 }, { dir: 10 }, { espelhadas: false }, { sup: 5 }]) assert.equal(estado(conferirPerfil(uiclap, usar('uiclap'), pg(160, 230, x), 100), 'margens'), 'alerta')
})

test('só digital ou outra gráfica: sem perfil', () => {
  assert.equal(perfilDe({ diagrama: { destino: 'digital', modo: 'auto', perfil: usar('uiclap') } }), null); assert.equal(perfilDe({}), null)
  assert.equal(perfilDe({ diagrama: { destino: 'ambos', modo: 'auto', perfil: usar('clube') } })!.p.id, 'clube')
})

test('o PDF sai na medida exata, com as fontes dentro, sem sangria nem marcas (CA01, CA02)', async () => {
  for (const [id, w, h] of [['uiclap', 160, 230], ['clube', 148, 210]] as const) {
    const r = await chamar('exportar', 'pdf', (texto + quebra).repeat(20) + texto, livro(usar(id), w, h))
    assert.deepEqual(r.erros, [], JSON.stringify(r.itens)); assert.equal(r.nome, `Prova_miolo_${id}.pdf`); assert.match(r.resumo, /validado pelas regras do Entretramas/)
    const m = await doPdf(r.arquivo)
    assert.ok(m.length >= 20); for (const x of m) assert.deepEqual(x, [w, h, 0, 0, w, h])
    assert.equal(estado(r.itens, 'fontes'), 'ok'); assert.match(item(r.itens, 'sangria')!.texto, /sem sangria/)
  }
})

const AZUL = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1600" height="2300"><rect width="1600" height="2300" fill="#2050c0"/></svg>')
test('arte até a borda na UICLAP: 170 × 240 em todas as páginas, corte em 160 × 230 e a arte vai até o fim (CA03)', async () => {
  const cores = { 'p:c1:1': { fundo: '#203040', texto: '#ffffff' } }
  const r = await chamar('exportar', 'pdf', (texto + quebra).repeat(4) + texto, livro(usar('uiclap', 'couche90', 'cor'), 160, 230, { cores }))
  assert.deepEqual(r.erros, [], JSON.stringify(r.itens))
  for (const x of await doPdf(r.arquivo)) assert.deepEqual(x, [170, 240, 5, 5, 160, 230])
  assert.match(item(r.itens, 'sangria')!.texto, /na página 2.*5 mm/)
  // a figura de página inteira, que na tela para na linha de corte, passa dela no arquivo
  const f = await chamar('exportar', 'pdf', `<p><img src="${AZUL}" data-ajuste="pagina"></p>` + (texto + quebra).repeat(4) + texto, livro(usar('uiclap', 'couche90', 'cor'), 160, 230))
  assert.deepEqual(f.erros, [], JSON.stringify(f.itens))
  const { lerPdf } = await import('./pdfLido.ts'), fig = (await lerPdf(f.arquivo)).flatMap(x => x.tracos.filter(t => t.tipo === 'figura'))
  assert.ok(Math.abs(fig[0].x) < 0.1, `a figura começa em ${fig[0].x}, e não na borda da sangria`)
})

test('arte até a borda no Clube é barrada, com o que fazer (CA04)', async () => {
  const r = await chamar('exportar', 'pdf', (texto + quebra).repeat(20) + texto, livro(usar('clube'), 160, 230, { cores: { 'p:c1:1': { fundo: '#203040' } } }))
  assert.equal(estado(r.itens, 'sangria'), 'erro'); assert.match(r.erros[0], /página 2.*Afaste a arte/)
  assert.deepEqual((await doPdf(r.arquivo))[0].slice(0, 2), [160, 230])
})

test('cor num miolo preto e branco só avisa, e nada é convertido', async () => {
  const r = await chamar('exportar', 'pdf', '<p><span style="color: #c01020">Vermelho</span></p>' + (texto + quebra).repeat(4) + texto, livro(usar('uiclap'), 160, 230))
  assert.deepEqual(r.erros, []); assert.equal(estado(r.itens, 'cor'), 'alerta'); assert.match(item(r.itens, 'cor')!.texto, /na página 1\./)
})

test('conferência da arte: segurança, texto cortado, fundo escuro e resolução', () => {
  const v: ArteVista = { borda: [], giradas: [], perto: [], cortado: [], cor: [], escuras: [], baixas: [] }, c = (x: Partial<ArteVista>, p = uiclap) => conferirArte(p, usar(p.id), { ...v, ...x }, 100)
  assert.ok(c({}).every(i => i.estado === 'ok'))
  assert.equal(estado(c({ perto: [3] }), 'seguranca'), 'alerta'); assert.equal(estado(c({ cortado: [3] }), 'seguranca'), 'erro'); assert.equal(estado(c({ giradas: [3] }), 'sangria'), 'erro')
  assert.equal(estado(c({ escuras: [1, 2, 3, 4, 5] }), 'escuras'), undefined); assert.equal(estado(c({ escuras: [1, 2, 3, 4, 5, 6] }), 'escuras'), 'alerta')
  assert.match(item(c({ baixas: [{ pagina: 7, dpi: 90 }] }), 'imagens')!.texto, /página 7.*90 dpi/)
})

test('arquivo com defeito: diz qual é e barra (CA08)', async () => {
  const faz = async (medidas: [number, number][], comFonte = false) => { const d = await PDFDocument.create(); for (const [w, h] of medidas) d.addPage([w * MM, h * MM]); if (comFonte) d.getPage(0).drawText('oi', { font: await d.embedFont(StandardFonts.Helvetica) }); return d.save() }
  const vinte = Array.from({ length: 20 }, () => [160, 230] as [number, number]), o = { w: 160, h: 230, sangria: 0 }
  assert.ok((await conferirArquivo(await faz(vinte), clube, o)).every(i => i.estado === 'ok'))
  const erro = async (b: Uint8Array, id: string, re: RegExp, x = o, p = clube) => { const i = item(await conferirArquivo(b, p, x), id)!; assert.equal(i?.estado, 'erro', id); assert.match(i.texto, re) }
  await erro(await faz([...vinte, [161, 230]]), 'medida', /na página 21/)
  await erro(await faz([[320, 230], ...vinte]), 'medida', /duas páginas juntas/)
  await erro(await faz(vinte), 'medida', /corte|esperado/, { ...o, sangria: 5 })
  await erro(await faz(vinte.slice(1)), 'contagem', /19 páginas/)
  await erro(await faz(vinte, true), 'fontes', /Helvetica/)
  await erro(await faz(vinte), 'peso', /não aceita/, o, { ...clube, megabytes: 0.0001 })
  await erro(new TextEncoder().encode('nada'), 'abre', /não abre/)
  const d = await PDFDocument.create(); for (const [w, h] of vinte) d.addPage([w * MM, h * MM]); d.context.trailerInfo.Encrypt = d.context.register(d.context.obj({ Filter: 'Standard', V: 1, R: 2, P: -4 }))
  await erro(await d.save({ useObjectStreams: false }), 'senha', /senha/)
})

test('o perfil manda na folha: estilo e desfazer mudam o visual, e não o tamanho nem as margens (CA07)', async () => {
  const r = await chamar('comPerfil', texto, livro(usar('uiclap'), 138, 210), 'epico')
  assert.deepEqual([r.com.largura, r.com.altura, r.com.esq, r.com.dir], [138, 210, 25, 20]); assert.equal(r.com.tamanho, 11.5)
  assert.deepEqual([r.sem.largura, r.sem.esq], [138, 23], 'desfazer o estilo guarda a margem de agora'); assert.equal(r.sem.tamanho, r.era.tamanho)
})

test('outra gráfica: o PDF comum continua como era, e o EPUB não leva medida nenhuma (CA09)', async () => {
  const r = await chamar('exportar', 'pdf', texto, livro(undefined, 160, 230), true)
  assert.equal(r.itens, null); assert.ok(!/UICLAP|Clube/.test(r.resumo)); assert.deepEqual((await doPdf(r.arquivo))[0].slice(0, 2), [170, 240])
  const e = await chamar('exportar', 'epub', texto, livro(usar('uiclap'), 160, 230)), { default: JSZip } = await import('jszip')
  const css = await (await JSZip.loadAsync(Buffer.from(e.arquivo, 'base64'))).file('OEBPS/estilo.css')!.async('string')
  assert.ok(!/160mm|230mm|@page/.test(css))
})

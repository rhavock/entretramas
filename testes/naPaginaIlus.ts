// O lado do navegador dos testes da ilustração de abertura.
import JSZip from 'jszip'
import { conferirCapitulos, conferirDesenho } from '../src/betaRegras'
import { importarDocx } from '../src/docx'
import { comEstilo, ESTILOS, marcaDe, semEstilo } from '../src/estilos'
import { gerarDocx } from '../src/exportar'
import { preparar } from '../src/fidelidade'
import { lerArte } from '../src/IlustracaoAbertura'
import { desenharPagina, medirLivro } from '../src/medir'
import { congelarObra, fonteCongelada, ObraAberta } from '../src/obraBeta'
import { arteDaBiblioteca, cabecaDe, completar, conhecerArtes, geoDe, paginaDe } from '../src/pagina'
import { salvarDocx } from '../src/store'
import { baseDe, juntar } from '../src/unir'
import { comIlustracao } from '../src/IlustracaoAbertura'
import type { ArteDoAutor, Capitulo, IlusAbertura, Livro, Pagina } from '../src/types'

const base64 = async (b: Blob) => { const v = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
const TEXTO = Array.from({ length: 14 }, (_, i) => `<p>Parágrafo ${i + 1}: a chuva desceu a ladeira a noite inteira, e ninguém na casa quis abrir a janela para ver o que batia no portão.</p>`).join('')
export const ilusDa = (id: string, mais: Partial<IlusAbertura> = {}): IlusAbertura => { const a = arteDaBiblioteca('b:' + id)!; return { arte: 'b:' + id, largura: 60, alinha: 'centro', espaco: 4, prop: a.caixa[3] / a.caixa[2], ...mais } }
const pintada = (w: number, h: number, tipo = 'image/png', transparente = false) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d')!; if (!transparente) { g.fillStyle = '#fff'; g.fillRect(0, 0, w, h) } g.fillStyle = '#a03020'; g.fillRect(w / 4, h / 4, w / 2, h / 2); return c.toDataURL(tipo) }
const minha = (w: number, h: number): ArteDoAutor => ({ id: `prova${w}x${h}`, nome: 'Minha', src: pintada(w, h), w, h })
const livro = (caps: Partial<Capitulo>[], pagina: Partial<Pagina> = {}, mais: Partial<Livro> = {}): Livro => ({
  id: 'ilus', titulo: 'Prova', autor: 'Autor', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [],
  capitulos: caps.map((c, i) => ({ id: 'c' + i, titulo: 'Título ' + (i + 1), html: TEXTO, ...c })), pagina: completar(pagina), ...mais,
})
const abertura = (ilus?: IlusAbertura, mais: Partial<Pagina['abertura']> = {}) => ({ ...completar().abertura, ...(ilus ? { ilus } : {}), ...mais })
/** onde a ilustração, o título e a primeira letra do texto caem na página desenhada, em px da folha */
async function naFolha(l: Livro, i = 0) {
  const m = (await medirLivro(l, undefined, true))!, el = desenharPagina(l, m, m.caps[i].pagina, false)
  document.body.append(el); el.style.position = 'absolute'; el.style.left = '0'; el.style.top = '0'
  for (const im of el.querySelectorAll('img')) await im.decode().catch(() => {})
  const o = el.getBoundingClientRect(), j = el.querySelector<HTMLElement>(`[data-capitulo="${l.capitulos[i].id}"]`)!, r = (s: string) => { const e = j.querySelector(s); if (!e) return null; const c = e.getBoundingClientRect(); return { x: c.left - o.left, y: c.top - o.top, w: c.width, h: c.height } }
  const v = { ilus: r('.ilus'), dentro: r('.ilus > *'), rotulo: r('.rotulo-cap'), titulo: r('.titulo-cap'), orn: r('.ornamento'), texto: r('.ProseMirror > p'), paginas: m.caps[i].paginas, total: m.total, pagina: m.caps[i].pagina }
  el.remove()
  return v
}

export const provasIlus = {
  /** tamanhos de página, desenhos e imagens de toda forma, com tudo o que a abertura pode ter */
  async ilusCabe() {
    const out: { caso: string; erro: string }[] = []
    const alta = minha(400, 1600), larga = minha(1600, 200)
    conhecerArtes([alta, larga])
    for (const [w, h] of [[105, 148], [140, 210], [160, 230], [210, 297]]) for (const altura of ['alto', 'terco'] as const) for (const [nome, i] of [['desenho', ilusDa('terror-caveira', { largura: 100, espaco: 30 })], ['alta', { arte: 'm:' + alta.id, largura: 100, alinha: 'dir', espaco: 0, prop: 4 }], ['larga', { arte: 'm:' + larga.id, largura: 40, alinha: 'esq', espaco: 8, prop: 0.125 }]] as [string, IlusAbertura][]) for (const cheio of [false, true]) {
      const l = livro([{ sub: cheio ? 'Um subtítulo' : undefined }], { largura: w, altura: h, abertura: abertura(i, { altura, numero: cheio }) }, { artes: [alta, larga] })
      const v = await naFolha(l), g = geoDe(paginaDe(l)), caso = [w + 'x' + h, altura, nome, cheio].join(' '), falha = (c: boolean, erro: string) => { if (c) out.push({ caso, erro }) }
      if (!v.ilus || !v.titulo || !v.dentro) { out.push({ caso, erro: 'sem ilustração' }); continue }
      falha(Math.abs(v.ilus.h / v.ilus.w - i.prop) > i.prop * 0.02 + 0.01, 'deformada')
      falha(Math.abs(v.dentro.w - v.ilus.w) > 1 || Math.abs(v.dentro.h - v.ilus.h) > 1, 'o desenho não enche a caixa')
      falha(v.ilus.x < g.esq - 1 || v.ilus.x + v.ilus.w > g.W - g.dir + 1, 'fora da coluna')
      falha(v.ilus.y < g.sup - 1, 'fora da margem de cima')
      const abaixo = v.rotulo ?? v.titulo
      falha(v.ilus.y + v.ilus.h > abaixo.y + 1, 'por cima do título')
      falha(!v.texto || v.texto.y > g.H - g.inf - 40, 'sem texto na página de abertura')
      falha(!!v.orn && !!v.texto && v.orn.y + v.orn.h > v.texto.y + 1, 'emblema por cima do texto')
      const lado = v.ilus.x - g.esq, resto = g.W - g.dir - v.ilus.x - v.ilus.w
      falha(i.alinha === 'esq' ? lado > 1 : i.alinha === 'dir' ? resto > 1 : Math.abs(lado - resto) > 1, 'alinhamento')
    }
    return out
  },
  /** a posição na prévia, e o PDF pronto do mesmo livro */
  async ilusPdf(w: number, h: number, propria: boolean) {
    const m = minha(900, 600), i = propria ? { ...ilusDa('terror-caveira'), arte: 'm:' + m.id, prop: 600 / 900 } : ilusDa('natureza-pinheiros')
    const l = livro([{}, {}], { largura: w, altura: h, abertura: abertura(i) }, { artes: [m] }), v = await naFolha(l), r = await preparar('pdf', l, { capa: true, sangria: false, grafica: false, modo: 'novo' })
    return { ...v, caixa: arteDaBiblioteca(i.arte)?.caixa ?? null, pdf: await base64(r.blob), erros: r.erros, paginasPdf: r.paginas }
  },
  /** sem ilustração, a abertura mede o que sempre mediu; a do capítulo ganha da do livro; página avulsa não tem */
  async ilusRegras() {
    const a = ilusDa('terror-caveira'), b = ilusDa('romance-rosa'), pg = completar({ abertura: abertura(a) }), nada = completar()
    const h = (p: Pagina, c: Partial<Capitulo>) => cabecaDe(p, { titulo: 'x', ...c }), qual = async (c: Partial<Capitulo>) => (await naFolha(livro([c], pg))).ilus?.h ?? 0
    const l = livro([{}, { ilus: null }, { ilus: b }, { avulsa: true }], pg), m = (await medirLivro(l, undefined, true))!
    const arte = (n: number) => { const q = desenharPagina(l, m, m.caps[n].pagina, false).querySelector<HTMLElement>('[data-ilus]'); return q?.dataset.ilus ?? null }
    return { sem: [h(nada, {}), h(pg, { ilus: null })], comTerco: h(completar({ abertura: abertura(undefined, { altura: 'terco' }) }), {}), maior: h(pg, {}) > h(nada, {}), artes: [0, 1, 2, 3].map(arte), semImagem: (await qual({ ilus: { ...a, arte: 'm:sumiu' } })), inventada: await qual({ ilus: { ...a, arte: 'b:nao-existe' } }) }
  },
  async ilusEstilo() {
    const l = livro([{}], { abertura: abertura(ilusDa('terror-caveira')) }), com = comEstilo(l, ESTILOS[0], { tamanho: true, ajustes: true }), trocada = { ...com, pagina: { ...com.pagina!, abertura: { ...com.pagina!.abertura, ilus: ilusDa('romance-rosa') } } }
    return { fica: com.pagina!.abertura.ilus?.arte, volta: semEstilo(trocada).pagina!.abertura.ilus?.arte, marca: marcaDe(com.pagina!) === marcaDe(trocada.pagina) }
  },
  /** Word: sai, abre de novo com a ilustração no lugar, e o arquivo reaberto sem edição é o mesmo */
  async ilusWord() {
    const m = minha(900, 600), l = livro([{}, { ilus: null }, { ilus: { ...ilusDa('terror-caveira'), arte: 'm:' + m.id, prop: 600 / 900, alinha: 'dir', largura: 45, espaco: 7 } }, { titulo: 'Prólogo' }], { abertura: abertura(ilusDa('romance-rosa'), { numero: true }) }, { artes: [m] })
    const r = await preparar('docx', l, { capa: false, sangria: false, grafica: false, modo: 'novo' }), xml = await (await JSZip.loadAsync(r.blob)).file('word/document.xml')!.async('string')
    const v = await importarDocx(r.blob, 'x.docx')
    return { erros: r.erros, xml, ilus: v.capitulos.map(c => c.ilus ?? null), titulos: v.capitulos.map(c => c.titulo), figuras: v.capitulos.map(c => (c.html.match(/<img/g) ?? []).length), textos: v.capitulos.map(c => c.html.includes('Parágrafo 1:') && c.html.includes('Parágrafo 14:')), artes: v.artes?.map(a => [a.w, a.h, a.src.slice(0, 15)]) }
  },
  /** por cima do arquivo do Word do autor: a figura entra antes do título, e é ela que abre a página */
  async ilusSobreOriginal(comQuebra: 'propria' | 'estilo' | 'br') {
    const z = new JSZip(), W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"', p = (t: string, ppr = '', antes = '') => `<w:p>${ppr ? `<w:pPr>${ppr}</w:pPr>` : ''}<w:r>${antes}<w:t>${t}</w:t></w:r></w:p>`
    const tit = `<w:pStyle w:val="Ttulo1"/>${comQuebra === 'propria' ? '<w:pageBreakBefore/>' : ''}`, br = comQuebra === 'br' ? '<w:br w:type="page"/>' : ''
    z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>')
    z.file('_rels/.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>')
    z.file('word/_rels/document.xml.rels', '<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>')
    z.file('word/styles.xml', `<?xml version="1.0"?><w:styles ${W}><w:style w:type="paragraph" w:styleId="Base"><w:name w:val="Base"/><w:pPr>${comQuebra === 'estilo' ? '<w:pageBreakBefore/>' : ''}</w:pPr></w:style><w:style w:type="paragraph" w:styleId="Ttulo1"><w:name w:val="heading 1"/><w:basedOn w:val="Base"/></w:style></w:styles>`)
    z.file('word/document.xml', `<?xml version="1.0"?><w:document ${W}><w:body>${p('Primeiro', tit)}${p('Era uma vez um texto.')}${p('Segundo', tit, br)}${p('E outro texto depois.')}<w:sectPr/></w:body></w:document>`)
    const blob = await z.generateAsync({ type: 'blob' }), v = await importarDocx(blob, 'a.docx'), id = 'orig-' + comQuebra
    await salvarDocx(id, v.original)
    const l: Livro = { ...livro([], {}), id, docx: 'a.docx', pagina: completar(v.pagina), capitulos: v.capitulos }
    const semMexer = (await gerarDocx(l, true, 'original')).intacto
    l.capitulos[1].ilus = ilusDa('terror-caveira')
    const r = await gerarDocx(l, true, 'original'), xml = await (await JSZip.loadAsync(r.blob)).file('word/document.xml')!.async('string'), volta = await importarDocx(r.blob, 'b.docx')
    return { semMexer, intacto: r.intacto, xml, volta: volta.capitulos.map(c => [c.titulo, c.ilus?.arte ?? null, (c.html.match(/<img|<hr/g) ?? []).length]) }
  },
  /** onde aplicar, e dois aparelhos que puseram cada um a sua imagem */
  ilusAplicar() {
    const a = ilusDa('terror-caveira'), b = ilusDa('romance-rosa'), quais = (l: Livro) => [l.pagina!.abertura.ilus?.arte ?? null, ...l.capitulos.map(c => (c.ilus === undefined ? 'segue' : c.ilus?.arte ?? null))]
    const l = livro([{ ilus: a }, { ilus: null }, {}, { avulsa: true }]), out: unknown[] = []
    comIlustracao(l, b, null); out.push(quais(l)); comIlustracao(l, a, ['c2', 'c3']); out.push(quais(l)); comIlustracao(l, null, null, true); out.push(quais(l))
    const [x, y] = [minha(30, 20), minha(20, 30)]; conhecerArtes([x, y])
    const base = livro([{}, {}]), L = structuredClone(base), R = structuredClone(base)
    comIlustracao(L, { ...a, arte: 'm:' + x.id }, ['c0']); comIlustracao(R, { ...a, arte: 'm:' + y.id }, ['c1']); R.atualizadoEm = 5
    const j = juntar(L, R, baseDe(base, 1))
    return { out, junto: quais(j), artes: j.artes!.map(q => q.id).sort() }
  },
  async ilusEpub() {
    const m = minha(900, 600), l = livro([{}, { ilus: null }, { ilus: { ...ilusDa('terror-caveira'), arte: 'm:' + m.id, prop: 600 / 900, alinha: 'dir', largura: 45 } }], { abertura: abertura(ilusDa('romance-rosa')) }, { artes: [m] })
    const r = await preparar('epub', l, { capa: true, sangria: false, grafica: false, modo: 'novo' }), z = await JSZip.loadAsync(r.blob)
    return { erros: r.erros, caps: await Promise.all([1, 2, 3].map(i => z.file(`OEBPS/cap${i}.xhtml`)!.async('string'))), arquivos: Object.keys(z.files) }
  },
  /** a sala beta desenha a mesma abertura, e quem não recebe um capítulo não recebe a ilustração dele */
  async ilusBeta() {
    const m = minha(900, 600), sua = { ...ilusDa('terror-caveira'), arte: 'm:' + m.id, prop: 600 / 900 }, l = livro([{}, { ilus: sua }, { ilus: null }], { abertura: abertura(ilusDa('romance-rosa')) }, { artes: [m] })
    const abrir = async (ids: string[] | null) => { const o = await congelarObra(l, ids), capitulos = conferirCapitulos(JSON.parse(JSON.stringify(o.capitulos))), desenho = conferirDesenho(JSON.parse(JSON.stringify(o.desenho)))!; return { o, a: (await ObraAberta.abrir(fonteCongelada({ ...o, capitulos, desenho })))! } }
    const { a } = await abrir(null), lida = await a.com(['c0', 'c1', 'c2']), minhas = [], dela = []
    for (const i of [0, 1, 2]) { minhas.push((await naFolha(l, i))); const el = desenharPagina(lida, a.medida, a.medida.caps[i].pagina, false); document.body.append(el); const x = el.querySelector('.ilus')?.getBoundingClientRect(), t = el.querySelector('.titulo-cap')!.getBoundingClientRect(), o = el.getBoundingClientRect(); dela.push([x ? [x.width, x.height, x.top - o.top] : null, t.top - o.top]); el.remove() }
    const so = await abrir(['c2'])
    return { iguais: minhas.map((v, i) => JSON.stringify([v.ilus && [v.ilus.w, v.ilus.h, v.ilus.y], v.titulo!.y].flat().map(n => n && Math.round(n))) === JSON.stringify((dela[i] as any[]).flat().map((n: number) => n && Math.round(n)))), vaza: /romance-rosa|m:|prova900/.test(JSON.stringify([so.o.desenho, so.o.capitulos])), imagens: Object.keys(so.o.imagens).length }
  },
  /** o que se pode enviar, pelo conteúdo e não pelo nome */
  async ilusEnvio() {
    const arq = async (url: string, nome: string) => new File([await (await fetch(url)).blob()], nome), tenta = async (f: File) => { try { const a = await lerArte(f); return [a.w, a.h, a.src.slice(5, 15), a.nome, a.id] } catch (e) { return (e as Error).message } }
    return {
      png: await tenta(await arq(pintada(300, 200, 'image/png', true), 'flor.png')), jpg: await tenta(await arq(pintada(300, 200, 'image/jpeg'), 'b.jpg')), webp: await tenta(await arq(pintada(300, 200, 'image/webp'), 'c.webp')),
      grande: await tenta(await arq(pintada(4000, 1000, 'image/jpeg'), 'd.jpg')), denovo: await tenta(await arq(pintada(300, 200, 'image/png', true), 'outro nome.png')),
      disfarcado: await tenta(new File(['<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"/>'], 'e.png', { type: 'image/png' })),
      defeito: await tenta(new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47, 13, 10, 26, 10, 1, 2, 3])], 'f.png')), pesado: await tenta(new File([new Uint8Array(11 * 1024 * 1024)], 'g.png')),
    }
  },
}

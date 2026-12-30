// O lado do navegador dos testes da página cartográfica.
import JSZip from 'jszip'
import { conferirCapitulos, conferirDesenho } from '../src/betaRegras'
import { transicao } from '../src/capitulos'
import { gerarBackup, lerBackup, modoDocx } from '../src/exportar'
import { preparar } from '../src/fidelidade'
import { prontaPara } from '../src/imagemArquivo'
import { conferirMapa, folhasDoMapa, letraDoMapa, MODELOS_MAPA, novaPaginaMapa, originalDe, publicavel, SIMBOLOS, soVisivel, temAtualizacao } from '../src/mapaPagina'
import { desenharPagina, htmlSumario, medirLivro } from '../src/medir'
import { congelarObra, fonteCongelada, ObraAberta } from '../src/obraBeta'
import { completar, geoDe, margensDe, numeroCap, paginaDe } from '../src/pagina'
import { paginaDoPerfil, PERFIS, usar, type PlataformaId } from '../src/perfisImpressao'
import { baseDe, juntar } from '../src/unir'
import type { Capitulo, Livro, Mapa, Pagina, PaginaMapa } from '../src/types'

const base64 = async (b: Blob) => { const v = new Uint8Array(await b.arrayBuffer()); let s = ''; for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
const roda = (cx: number, cy: number, r: number): [number, number][] => Array.from({ length: 24 }, (_, i) => [Math.round(cx + Math.cos(i / 24 * 6.283) * r * (1 + (i % 3) * 0.08)), Math.round(cy + Math.sin(i / 24 * 6.283) * r * 0.7)])
export const mapaDeProva = (mais: Partial<Mapa> = {}): Mapa => ({
  id: 'm1', nome: 'As Três Coroas', estilo: 'colorido', rosa: true, terras: [{ id: 't1', pontos: roda(560, 520, 380) }, { id: 't2', pontos: roda(1230, 640, 200) }],
  rios: [{ id: 'r1', pontos: [[420, 380], [500, 480], [560, 600], [700, 760]] }], estradas: [{ id: 'e1', pontos: [[380, 520], [520, 540], [760, 560]] }],
  simbolos: [{ id: 's1', tipo: 'castelo', x: 420, y: 460, rotulo: 'Alta Guarda', tam: 1.4, fichaId: 'ficha-secreta' }, { id: 's2', tipo: 'floresta', x: 700, y: 600, rotulo: 'Bosque & <Névoa> #a1b2c3', tam: 1.4 }, { id: 's3', tipo: 'marco', x: 1230, y: 640, rotulo: 'TESOUROSECRETO', tam: 1.4, privado: true }],
  textos: [{ id: 'x1', x: 560, y: 330, texto: 'Reino do Norte', tam: 40, agua: false }, { id: 'x2', x: 1000, y: 950, texto: 'Mar Calado', tam: 44, agua: true }, { id: 'x3', x: 300, y: 200, texto: 'ANOTACAOPARTICULAR', tam: 34, agua: false, privado: true }], ...mais,
})
const TEXTO = Array.from({ length: 14 }, (_, i) => `<p>Parágrafo ${i + 1}: a chuva desceu a ladeira a noite inteira, e ninguém na casa quis abrir a janela para ver o que batia no portão.</p>`).join('')
const livro = (caps: Partial<Capitulo>[], pagina: Partial<Pagina> = {}, mais: Partial<Livro> = {}): Livro => ({ id: 'mapas', titulo: 'Prova', autor: 'Autor', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 0, atualizadoEm: 0, fichas: [], cenas: [], relacoes: [], imagens: [], mapas: [mapaDeProva()], capitulos: caps.map((c, i) => ({ id: 'c' + i, titulo: 'Título ' + (i + 1), html: TEXTO, ...c })), pagina: completar(pagina), ...mais })
const doMapa = (mais: Partial<PaginaMapa> = {}, mapa = mapaDeProva()): Partial<Capitulo> => ({ titulo: 'Mapa', html: '', avulsa: true, peca: 'mapa', mapa: { ...novaPaginaMapa(mapa, livro([])), ...mais } })
const inteira = { modelo: 'inteira', giro: true } as const, dupla = { modelo: 'dupla' } as const
const comPerfil = (id: PlataformaId, caps: Partial<Capitulo>[]) => { const l = livro(caps); return { ...l, pagina: paginaDoPerfil(paginaDe(l), 160, 230), diagrama: { ...l.diagrama, perfil: usar(id) } as Livro['diagrama'] } }
const svgDe = (src: string) => decodeURIComponent(src.slice(src.indexOf(',') + 1))
const opcoes = { capa: true, sangria: false, grafica: false, modo: 'novo' } as const

export const provasMapa = {
  /** todo tamanho, modelo, margem e perfil: dentro da folha e das margens, e as metades do mapa duplo se encontram */
  async mapaCabe() {
    const out: string[] = []
    for (const [w, h] of [[105, 148], [140, 210], [160, 230], [210, 297], [200, 200]]) for (const modelo of Object.keys(MODELOS_MAPA) as PaginaMapa['modelo'][]) for (const giro of [false, true]) for (const margem of [undefined, 0, 2, 20]) for (const perfil of [null, 'uiclap', 'clube'] as const) for (const numero of [false, true]) for (const p of [4, 5]) {
      if (modelo === 'dupla' && p % 2) continue
      const l = livro([], { largura: w, altura: h, esq: 25, dir: 15, espelhadas: true }, perfil ? { diagrama: { perfil: usar(perfil) } as Livro['diagrama'] } : {}), pg = paginaDe(l), g = geoDe(pg), mm = 96 / 25.4
      const mp = { ...doMapa({ modelo, giro, margem, numero }).mapa! }, fs = folhasDoMapa(mp, pg, l, p), falha = (c: boolean, t: string) => { if (c) out.push([w + 'x' + h, modelo, giro, margem, perfil, numero, p, t].join(' ')) }
      falha(fs.length !== (modelo === 'dupla' ? 2 : 1), 'páginas')
      fs.forEach((f, i) => {
        const borda = Math.min(f.x, f.y, g.W - f.x - f.w, g.H - f.y - f.h), mg = margensDe(p + i, pg)
        falha(!(f.w > 40 && f.h > 40), 'pequeno demais')
        if (f.sangra) { falha(Math.abs(borda + 5 * mm) > 0.1, 'sangria'); falha(perfil === 'clube' || modelo === 'simples', 'borda onde não podia') } else falha(borda < 5 * mm - 0.1, 'perto do corte')
        if (margem === undefined && modelo !== 'inteira') falha(f.x < mg.esq * mm - 0.1 || f.x + f.w > g.W - mg.dir * mm + 0.1 || f.y < pg.sup * mm - 0.1 || f.y + f.h > g.H - pg.inf * mm + 0.1, 'fora das margens do livro')
        if (modelo === 'simples') falha(Math.abs(f.w / f.h - (giro ? 1100 / 1600 : 1600 / 1100)) > 0.01, 'deformado')
        const s = svgDe(f.src), vb = /viewBox="([^"]+)"/.exec(s)![1].split(' ').map(Number), nat = Number(/ width="(\d+)" height/.exec(s)![1])
        falha(nat / (f.w / 96) < 300, 'pouca nitidez')
        falha(Math.abs(vb[2] - f.w) > 0.1 || Math.abs(vb[3] - f.h) > 0.1, 'escala')
        if (i && !f.sangra) falha(Math.abs(vb[0] - fs[0].w) > 0.1, 'as metades não se encontram')
        if (new DOMParser().parseFromString(s, 'image/svg+xml').querySelector('parsererror')) falha(true, 'desenho com defeito')
      })
    }
    return out
  },
  /** posição no livro: a dupla começa à esquerda, nada vai para o sumário nem mexe na conta dos capítulos */
  async mapaNoLivro() {
    const l = livro([{ peca: 'sumario', avulsa: true, html: '', titulo: 'Sumário' }, doMapa(dupla), {}, doMapa(), doMapa(dupla, mapaDeProva({ id: 'm2', nome: 'Outro' })), {}], { impar: true }), m = (await medirLivro(l, undefined, true))!, pg = paginaDe(l)
    const nums = (p: number) => desenharPagina(l, m, p, false).querySelector('.previa-margem')?.textContent ?? ''
    const comNum = { ...l, capitulos: l.capitulos.map(c => (c.mapa ? { ...c, mapa: { ...c.mapa, numero: true } } : c)) }
    return { caps: m.caps.map(c => [c.pagina, c.paginas, c.branca]), total: m.total, sumario: htmlSumario(l, pg, m.caps), numeros: [numeroCap(l, 'c2'), numeroCap(l, 'c5')], semNumero: nums(m.caps[3].pagina), comNumero: desenharPagina(comNum, m, m.caps[3].pagina, false).querySelector('.previa-margem')?.textContent ?? '', figuras: [0, 1].map(k => desenharPagina(l, m, m.caps[1].pagina + k, false).querySelectorAll('img.previa-mapa').length) }
  },
  /** o que é particular do autor não sai em lugar nenhum, e o que foi escondido não segue para a sala */
  async mapaSegredos() {
    // a página de provas não carrega a letra dos mapas; o site, sim
    const st = document.createElement('style'); st.textContent = (await import('@fontsource/cormorant-garamond/600.css?inline')).default; document.head.append(st)
    await letraDoMapa(); st.remove()
    const l = livro([doMapa({ ocultas: ['rios', 'nomes'], legenda: true }), {}]), pg = paginaDe(l), svg = svgDe(folhasDoMapa(l.capitulos[0].mapa!, pg, l, 1)[0].src)
    const o = await congelarObra(l, null), sala = JSON.stringify(o.capitulos), textos: string[] = []
    for (const f of ['docx', 'epub'] as const) { const z = await JSZip.loadAsync((await preparar(f, l, opcoes)).blob); for (const n of Object.keys(z.files)) if (/\.(xml|xhtml|opf|ncx)$/.test(n)) textos.push(await z.file(n)!.async('string')) }
    const ha = (t: string) => /TESOUROSECRETO|ANOTACAOPARTICULAR|ficha-secreta/.test(t)
    return { guardado: ha(JSON.stringify(l.capitulos[0])), svg: ha(svg), sala: ha(sala), arquivos: textos.some(ha), escondidoNaSala: /Alta Guarda|"pontos":\[\[420,380\]/.test(sala), fonte: svg.includes('@font-face'), rotulo: svg.includes('Alta Guarda'), legenda: ['Castelo', 'Floresta', 'Rio', 'Marco', 'Estrada'].map(t => svg.includes(`>${t}<`)) }
  },
  async mapaPdf(modelo: PaginaMapa['modelo'], sangria: boolean) {
    const l = livro([{}, doMapa({ modelo, giro: modelo === 'inteira' }), {}], { largura: 140, altura: 210 }), m = (await medirLivro(l, undefined, true))!, r = await preparar('pdf', l, { ...opcoes, sangria })
    const fs = folhasDoMapa(l.capitulos[1].mapa!, paginaDe(l), l, m.caps[1].pagina)
    return { pdf: await base64(r.blob), erros: r.erros, paginas: r.paginas, total: m.total, pagina: m.caps[1].pagina, onde: fs.map(({ x, y, w, h }) => ({ x, y, w, h })) }
  },
  async mapaPlataforma(id: PlataformaId, modelo: PaginaMapa['modelo']) {
    const l = comPerfil(id, [{}, { ...doMapa(), mapa: { ...novaPaginaMapa(mapaDeProva(), comPerfil(id, [])), modelo, giro: modelo === 'inteira' } }, ...Array.from({ length: 24 }, () => ({}))]), r = await preparar('pdf', l, opcoes)
    return { itens: Object.fromEntries((r.itens ?? []).map(i => [i.id, i.estado])), cor: l.capitulos[1].mapa!.cor, nome: PERFIS[id].nome }
  },
  async mapaWord(modelo: PaginaMapa['modelo']) {
    const l = livro([{}, doMapa({ modelo, giro: modelo === 'inteira' }), {}]), r = await preparar('docx', l, opcoes), z = await JSZip.loadAsync(r.blob), d = await z.file('word/document.xml')!.async('string'), m = (await medirLivro(l, undefined, true))!
    const f = folhasDoMapa(l.capitulos[1].mapa!, paginaDe(l), l, m.caps[1].pagina), emu = (v: string) => Number(v) / 9525
    return { erros: r.erros, modo: await modoDocx(l), par: /<w:type w:val="evenPage"\/>/.test(d), alt: /descr="(Mapa: [^"]*)"/.exec(d)?.[1], onde: [...d.matchAll(/relativeFrom="page"><wp:posOffset>(-?\d+)<\/wp:posOffset><\/wp:positionH><wp:positionV relativeFrom="page"><wp:posOffset>(-?\d+)<\/wp:posOffset><\/wp:positionV><wp:extent cx="(\d+)" cy="(\d+)"/g)].map(x => ({ x: emu(x[1]), y: emu(x[2]), w: emu(x[3]), h: emu(x[4]) })), devia: f.map(({ x, y, w, h }) => ({ x, y, w, h })), png: Object.keys(z.files).filter(n => n.startsWith('word/media/')).length }
  },
  async mapaEpub(modelo: PaginaMapa['modelo']) {
    const l = livro([{}, doMapa({ modelo, giro: modelo === 'inteira' }), {}]), r = await preparar('epub', l, opcoes), z = await JSZip.loadAsync(r.blob), x = await z.file('OEBPS/cap2.xhtml')!.async('string'), nav = await z.file('OEBPS/nav.xhtml')!.async('string')
    const im = await createImageBitmap(await z.file('OEBPS/' + /src="([^"]+)"/.exec(x)![1])!.async('blob'))
    return { erros: r.erros, imagens: x.match(/<img/g)?.length ?? 0, alt: /alt="([^"]*)"/.exec(x)?.[1], w: im.width, h: im.height, noSumario: nav.includes('cap2.xhtml') }
  },
  /** o vínculo com o original: avisa só quando muda o que se publica, e a página não depende dele */
  mapaVinculo() {
    const l = livro([doMapa()]), mp = l.capitulos[0].mapa!, com = (fn: (m: Mapa) => void) => { const m = mapaDeProva(); fn(m); return temAtualizacao(mp, m) }, pg = paginaDe(l), antes = folhasDoMapa(mp, pg, l, 1)[0].src
    const novo = mapaDeProva({ nome: 'Quatro Coroas' }), atual = { ...mp, legenda: true, mapa: publicavel(novo) }, sem = { ...l, mapas: [] }
    return {
      igual: com(() => {}), ficha: com(m => { m.simbolos[0].fichaId = 'outra' }), privado: com(m => { m.simbolos[2].x += 50 }), rosa: com(m => { m.rosa = false }),
      moveu: com(m => { m.simbolos[0].x += 50 }), nome: com(m => { m.nome = 'X' }), revelou: com(m => { delete m.simbolos[2].privado }), depois: temAtualizacao(atual, novo),
      semOriginal: [temAtualizacao(mp, undefined), folhasDoMapa(mp, pg, sem, 1)[0].src === antes], deOutroLivro: originalDe(mp, sem, [l])?.nome,
    }
  },
  /** salvar, sincronizar, desfazer, copiar para outro aparelho e abrir na sala: a página continua a mesma (CA23) */
  async mapaGuarda() {
    const l = livro([{}, doMapa({ ...dupla, legenda: true, escala: 1.5, fx: 0.2, cor: 'sepia', ocultas: ['estradas'] })]), pg = paginaDe(l), src = (c: Capitulo) => folhasDoMapa(c.mapa!, pg, l, 4).map(f => f.src).join(), antes = src(l.capitulos[1])
    const volta = await lerBackup(new File([await gerarBackup(l)], 'x.json'))
    const base = baseDe(l, 1), la: Livro = { ...structuredClone(l), atualizadoEm: 5 }, ca: Livro = { ...structuredClone(l), atualizadoEm: 9 }
    la.capitulos[1].mapa!.cor = 'pb'; la.capitulos[1].em = 5; ca.capitulos[0].html += '<p>Fim.</p>'; ca.capitulos[0].em = 9
    const junto = juntar(la, ca, base), mudado = structuredClone(l.capitulos); mudado[1].mapa!.cor = 'pb'
    const o = await congelarObra(l, null), lidos = conferirCapitulos(JSON.parse(JSON.stringify(o.capitulos))), obra = (await ObraAberta.abrir(fonteCongelada({ ...o, capitulos: lidos, desenho: conferirDesenho(JSON.parse(JSON.stringify(o.desenho)))! })))!, sala = await obra.com(['c1']), m = o.medidas[1]
    const desenho = (li: Livro, me: Parameters<typeof desenharPagina>[1]) => [0, 1].map(k => (desenharPagina(li, me, m.pagina + k, false).querySelector('img.previa-mapa') as HTMLImageElement)?.src).join()
    return { backup: src(volta.capitulos[1]) === antes, junto: [junto.capitulos[1].mapa?.cor, junto.capitulos[0].html.endsWith('<p>Fim.</p>')], desfaz: transicao(mudado, mudado, l.capitulos)?.[1].mapa?.cor, sala: desenho(sala, obra.medida) === desenho(l, (await medirLivro(l, undefined, true))!), semVinculo: sala.capitulos[1].mapa?.de }
  },
  /** o que chega de outra pessoa é refeito campo a campo */
  mapaHostil() {
    const ruim = JSON.parse(JSON.stringify({ ...doMapa().mapa, escala: 1e9, margem: 'x', cor: 'url(x)', ocultas: ['nada', 3] }))
    ruim.mapa.nome = '</text><script>alert(1)</script>'; ruim.mapa.simbolos = [{ tipo: '__proto__', x: '1', y: null, rotulo: '<image href="http://x"/>', tam: 'NaN' }, { tipo: 'constructor' }]; ruim.mapa.terras = [{ pontos: [['" onload="x', 2], [3, 4], null] }, 5]
    const c = conferirMapa(ruim)!, l = livro([]), svg = svgDe(folhasDoMapa({ ...c, legenda: true }, paginaDe(l), l, 1)[0].src), d = new DOMParser().parseFromString(svg, 'image/svg+xml')
    return { nulos: [conferirMapa(null), conferirMapa({}), conferirMapa({ modelo: 'toString', mapa: {} })], escala: c.escala, cor: c.cor, ocultas: c.ocultas, tipos: c.mapa.simbolos.map(s => s.tipo), limpo: !d.querySelector('parsererror, script, image') && !/NaN|undefined| onload="/.test(svg.replace(/<style>[^]*?<\/style>|<text[^]*?<\/text>/g, '')) }
  },
  /** as cores pedidas, medidas nos pontos da imagem; e o # escrito pelo autor continua como ele escreveu */
  async mapaCores() {
    await letraDoMapa()
    const l = livro([]), pg = paginaDe(l), out: Record<string, number> = {}
    for (const cor of ['cor', 'pb', 'sepia'] as const) for (const estilo of ['pena', 'colorido'] as const) {
      const im = (await prontaPara(folhasDoMapa({ ...doMapa().mapa!, cor, estilo }, pg, l, 1)[0].src, ['png']))!, b = await createImageBitmap(new Blob([im.bytes as BlobPart])), c = document.createElement('canvas'); c.width = 200; c.height = 140
      const g = c.getContext('2d')!; g.drawImage(b, 0, 0, 200, 140); const d = g.getImageData(0, 0, 200, 140).data; let maior = 0
      for (let i = 0; i < d.length; i += 4) maior = Math.max(maior, Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]))
      out[cor + ' ' + estilo] = maior
    }
    return { out, cerquilha: svgDe(folhasDoMapa({ ...doMapa().mapa!, cor: 'pb' }, pg, l, 1)[0].src).includes('&#35;a1b2c3'), simbolos: Object.keys(SIMBOLOS).length, vis: soVisivel(doMapa({ ocultas: ['simbolos'] }).mapa!).mapa.simbolos.length }
  },
}

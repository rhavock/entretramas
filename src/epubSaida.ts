// O e-book: um EPUB 3 que leva da página diagramada tudo o que sobrevive sem página.
//
// O aparelho de leitura repagina pela tela e pela letra de quem lê. O que é de estilo viaja: fonte, entrelinha, recuos,
// capitular, ornamentos, separadores, cor do capítulo, caixa com fundo e traço. O que é de lugar — um ponto exato da
// folha, o cabeçalho, o número — não tem onde ficar, e é dito ao autor antes do download (fidelidade.ts).
import JSZip from 'jszip'
import type { Livro } from './types'
import { capaJpeg } from './capa'
import { CHAVE_LIVRO, chaveDaPagina, corDaPagina, corDoPapel, type CorPagina, type PapelTexto } from './coresPagina'
import { pedacos } from './faixasCor'
import { xmlSeguro as xml } from './formato'
import { prontaPara, type ImagemPronta } from './imagemArquivo'
import { svgDaArte } from './ilustracoes'
import { descricaoDoMapa, imagemUnica } from './mapaPagina'
import { fontesNoTexto, lugaresDe, medirLivro, noSumario, tituloNoSumario } from './medir'
import { agrupar, comNotas } from './notas'
import { comoNaPagina } from './corpo'
import { arteDaBiblioteca, arteDoAutor, caixaIlus, caudaCapitular, ilusDe, comRotulo, emblemaProprio, EMB_H, fonteTitulo, geoDe, LETRA_CAPITULAR, numeroCap, ORNAMENTOS, ORN_H, ORN_W, paginaDe, SEP_H, separadorProprio, TITULO_PT } from './pagina'
import { EMBUTIDAS, EQUIVALENTES } from './pdf'
import { cortar, focoDe, rotacaoDe } from './recorteImagem'
import { assentarLetras } from './textoCurvo'

/** As cores de uma página ou de um capítulo; o que ele deixou no padrão precisa ser dito quando a cor de fora é outra. */
const corCss = (c?: CorPagina | null, fora?: CorPagina | null) => [
  c?.fundo ? `background-color:${c.fundo}` : fora?.fundo && 'background-color:#ffffff', c?.texto ? `color:${c.texto}` : fora?.texto && 'color:#000000',
].filter(Boolean).join(';')
/** A cor de um título ou subtítulo, só quando ela não é a do corpo, que já vale para tudo em volta. */
const corTit = (c: CorPagina | null, papel: PapelTexto) => { const v = corDoPapel(c, papel); return v === (c?.texto || undefined) ? '' : `color:${v ?? '#000000'}` }
/** Uma linha de título com os trechos coloridos à mão. */
const linhaHtml = (t: string, cores?: { de: number; ate: number; cor: string }[]) => pedacos(t, cores, true).map(p => (p.cor ? `<span style="color:${p.cor}">${xml(p.t)}</span>` : xml(p.t))).join('')

/** Gira os pixels de uma figura: muitos leitores ignoram a rotação escrita no estilo. */
async function girar(src: string, graus: number, w: number, h: number): Promise<{ src: string; w: number }> {
  const im = new Image()
  im.src = src
  try { await im.decode() } catch { return { src, w } }
  const rad = graus * Math.PI / 180, cos = Math.abs(Math.cos(rad)), sen = Math.abs(Math.sin(rad))
  const W = im.naturalWidth, H = W * h / w, c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(W * cos + H * sen)); c.height = Math.max(1, Math.round(W * sen + H * cos))
  const g = c.getContext('2d')!
  g.translate(c.width / 2, c.height / 2); g.rotate(rad); g.drawImage(im, -W / 2, -H / 2, W, H)
  try { return { src: c.toDataURL('image/png'), w: w * cos + h * sen } } catch { return { src, w } }
}

export async function gerarEpub(livro: Livro, comCapa = true): Promise<Blob> {
  const pg = paginaDe(livro), g = geoDe(pg), util = g.W - g.esq - g.dir
  const medida = await medirLivro(livro)
  if (!medida) throw new Error('A medição das páginas foi interrompida. Tente de novo.')
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>')
  const ser = new XMLSerializer()
  const pagina = (titulo: string, corpo: string, estilo = '') => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR" xml:lang="pt-BR"><head><meta charset="utf-8"/><title>${xml(titulo.trim()) || 'Sem título'}</title><link rel="stylesheet" type="text/css" href="estilo.css"/></head><body${estilo ? ` style="${xml(estilo)}"` : ''}>${corpo}</body></html>`

  // cada figura vira um arquivo do e-book, uma vez só, no formato que as lojas aceitam
  const figuras = new Map<ImagemPronta, string>()
  const arquivoDe = (im: ImagemPronta) => {
    let nome = figuras.get(im)
    if (!nome) { nome = `img${figuras.size + 1}.${im.ext}`; figuras.set(im, nome); zip.file('OEBPS/' + nome, im.bytes) }
    return nome
  }
  const vetor = (id: string, cor: string) => prontaPara('data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${ORN_W} ${ORN_H}" width="${ORN_W}" height="${ORN_H}"><path d="${ORNAMENTOS[id].d}" fill="${cor}"/></svg>`), ['png'])
  /** O ornamento ou o emblema do autor, já como marcação; vazio quando não há. */
  const desenho = async (id: string, proprio: string, altMax: number, cor: string) => {
    const im = proprio ? await prontaPara(proprio, ['png', 'jpg', 'gif']) : ORNAMENTOS[id] ? await vetor(id, cor) : null
    if (!im) return ''
    const k = Math.min(ORN_W / im.w, altMax / im.h, proprio ? 1 : Infinity)
    return `<img class="orn" src="${arquivoDe(im)}" alt="" role="presentation" style="width:${Math.round(im.w * k)}px"/>`
  }
  const emPt = (v: string) => { const n = parseFloat(v); return v.endsWith('px') ? n * 0.75 : v.endsWith('pt') ? n : NaN }

  const cmEm = (cm: number) => Math.round(cm * 72 / 2.54 / pg.tamanho * 1000) / 1000 + 'em'

  /** capítulos com desenho vetorial no texto: o e-book pede que isso seja declarado */
  const comSvg = new Set<number>()
  for (const [i, c] of livro.capitulos.entries()) {
    if (c.mapa) {
      const im = await prontaPara(imagemUnica(c.mapa, pg, livro), ['png'])
      zip.file(`OEBPS/cap${i + 1}.xhtml`, pagina(c.titulo, im ? `<div class="mapa"><img src="${arquivoDe(im)}" alt="${xml(descricaoDoMapa(c.mapa))}"/></div>` : '<p></p>', corCss(corDaPagina(livro.cores, c.id, -1))))
      continue
    }
    const corLiv = livro.cores?.[CHAVE_LIVRO], corCap = corDaPagina(livro.cores, c.id, -1), corEm = (k: number) => corDaPagina(livro.cores, c.id, k)
    const tinta = (k: number, papel: PapelTexto = 'texto') => corDoPapel(corEm(k), papel) ?? '#000000'
    const temCorPg = Object.keys(livro.cores ?? {}).some(k => k.startsWith(`p:${c.id}:`))
    const lg = temCorPg || c.html.includes('<img') || /data-(curva|giro)=/.test(c.html) ? await lugaresDe(livro, pg, c, medida.caps[i]) : null
    // caractere de controle, colado de outro programa, deixaria a página inteira ilegível para o leitor
    const d = new DOMParser().parseFromString(comoNaPagina(c.html, pg, c).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, ''), 'text/html')
    assentarLetras(d)
    const caixas = [...d.querySelectorAll<HTMLElement>('div[data-caixa]')]
    for (const [n, img] of [...d.querySelectorAll('img')].entries()) {
      const m = lg?.imgs[n], aj = img.getAttribute('data-ajuste'), foco = focoDe(img), giro = rotacaoDe(img)
      const cheia = aj === 'inteira' || aj === 'sangria', w0 = m?.w || 0, h0 = m?.h || 0
      let src = img.getAttribute('src') ?? '', w = w0
      if (foco && w0 && h0 && !cheia) src = await cortar(src, foco.x, foco.y, w0, h0)
      if (giro && w0 && h0) { const r = await girar(src, giro, w0, h0); src = r.src; w = r.w }
      const pronta = await prontaPara(src, ['png', 'jpg', 'gif'])
      if (!pronta) { img.remove(); continue } // a conferência conta as figuras e barra o arquivo
      img.setAttribute('src', arquivoDe(pronta))
      if (!img.hasAttribute('alt')) img.setAttribute('alt', '')
      for (const a of ['width', 'height', 'title']) img.removeAttribute(a)
      // largura relativa quando o autor a escolheu; a de tamanho natural só encolhe se a tela for menor que ela
      img.setAttribute('style', cheia || aj ? 'width:100%' : !w ? '' : img.hasAttribute('data-largura') ? `width:${Math.min(100, Math.round(w / util * 100))}%` : `width:${Math.round(w)}px`)
      if (!img.getAttribute('style')) img.removeAttribute('style')
    }
    for (const v of d.querySelectorAll('p[data-verso]')) if (v.querySelector('br')) v.classList.add('quebras')
    const filhos = [...d.body.children]
    // tamanhos em pontos viram proporção do corpo: assim crescem junto quando o leitor aumenta a letra
    for (const el of d.querySelectorAll<HTMLElement>('[style*="font-size"]')) { const pt = emPt(el.style.fontSize); if (pt) el.style.fontSize = Math.round(pt / pg.tamanho * 100) / 100 + 'em' }
    for (const cx of d.querySelectorAll<HTMLElement>('div[data-caixa]')) {
      const solta = cx.getAttribute('data-ancora') === 'pagina'
      for (const p of ['position', 'left', 'top', 'right', 'bottom', 'min-height', 'z-index', 'transform', 'text-transform']) cx.style.removeProperty(p)
      for (const a of ['data-origem', 'data-letras']) cx.removeAttribute(a)
      const esp = Number(cx.getAttribute('data-espaco'))
      if (esp) cx.style.letterSpacing = Math.round(esp / pg.tamanho * 100) / 100 + 'em'
      const ef = lg?.efeitos[caixas.indexOf(cx)]
      // a curva vai como desenho vetorial, com as mesmas letras; o texto dela segue legível para quem ouve o livro
      if (ef?.svg) cx.innerHTML = ef.svg
      if (ef?.giro && !ef.noDesenho) {
        cx.style.transform = `rotate(${ef.giro}deg)`
        // girado, o texto sai do lugar que a fila lhe reservou: a folga em volta impede que ele pise nos vizinhos
        const rad = ef.giro * Math.PI / 180, alto = Math.abs(ef.w * Math.sin(rad)) + Math.abs(ef.h * Math.cos(rad)), folga = Math.max(0, alto - ef.h) / 2 / (pg.tamanho / 0.75)
        cx.style.marginTop = cx.style.marginBottom = Math.round((folga + 1) * 100) / 100 + 'em'
        cx.classList.add('girada')
      }
      if (solta) { cx.style.marginLeft = cx.style.marginRight = 'auto' }
      if (!cx.getAttribute('data-recheio') && (cx.getAttribute('data-fundo') || cx.getAttribute('data-borda'))) cx.style.padding = '.6em'
    }
    for (const a of d.querySelectorAll('a')) { const h = a.getAttribute('href') ?? ''; if (!/^(https?:\/\/|mailto:)\S+$/i.test(h) && !(h.startsWith('#') && d.getElementById(h.slice(1)))) a.replaceWith(...a.childNodes); else for (const x of ['target', 'rel', 'class']) a.removeAttribute(x) }
    // o recuo automático vai como estilo do livro, e não escrito em cada parágrafo: assim o leitor pode ajustá-lo
    for (const p of d.querySelectorAll<HTMLElement>('p[data-corpo]')) {
      p.classList.add('corpo'); if (p.getAttribute('data-corpo') === 'abre') p.classList.add('abre')
      for (const x of ['text-indent', 'text-align', 'padding-top', 'padding-bottom']) p.style.removeProperty(x)
      for (const a of ['corpo', 'recuo', 'alinha', 'antes', 'depois']) p.removeAttribute('data-' + a)
      if (!p.getAttribute('style')?.trim()) p.removeAttribute('style')
    }
    // recuo escrito à mão: em proporção da letra, para crescer com ela
    for (const p of d.querySelectorAll<HTMLElement>('p[style*="text-indent"]')) if (p.style.textIndent.endsWith('cm')) p.style.textIndent = cmEm(parseFloat(p.style.textIndent))
    // o primeiro parágrafo do capítulo e o que vem depois de um subtítulo ou de uma pausa não têm recuo, como na página
    filhos.forEach((el, n) => { if (el.tagName === 'P' && !pg.recuoTodos && !el.classList.contains('corpo') && (!n || /^(H\d|HR)$/.test(filhos[n - 1].tagName))) el.classList.add('abre') })
    if (!c.avulsa && pg.abertura.capitular) {
      const p = filhos.find(el => !el.hasAttribute('data-epigrafe'))
      if (p?.tagName === 'P' && !p.hasAttribute('data-verso') && !/^(center|right)$/.test(p.getAttribute('data-alinha') ?? '')) {
        let no: Node | null = p.firstChild
        while (no?.nodeType === 1 && /^(STRONG|B|EM|I|U|SPAN)$/.test((no as Element).tagName)) no = no.firstChild
        if (no?.nodeType === 3 && LETRA_CAPITULAR.test(no.textContent ?? '')) {
          const t = no as Text, letra = String.fromCodePoint(t.data.codePointAt(0)!), s = d.createElement('span')
          const pai = t.parentElement!, lado = caudaCapitular(letra, pg, pai.closest<HTMLElement>('[style*="font-family"]')?.style.fontFamily, !!pai.closest('strong, b'))
          s.className = lado === null ? 'capitular' : 'capitular desce'; s.textContent = letra
          t.data = t.data.slice(letra.length); t.before(s); p.classList.add('abre')
        }
      }
    }
    for (const hr of d.querySelectorAll('hr:not([data-quebra])')) {
      const k = lg ? lg.blocos[filhos.indexOf(hr)] ?? 0 : 0, s = await desenho(pg.abertura.separador, separadorProprio(pg), SEP_H, tinta(k))
      if (s) { const div = d.createElement('div'); div.className = 'sep'; div.innerHTML = s; hr.replaceWith(div); const n = filhos.indexOf(hr); if (n >= 0) filhos[n] = div }
    }
    // títulos e subtítulos de dentro do texto, na cor deles; o trecho pintado à mão traz a sua por dentro e a mantém
    for (const h of d.querySelectorAll<HTMLElement>('h1,h2,h3,h4,h5,h6')) {
      const no = filhos.findIndex(e => e.contains(h)), cor = corTit(corEm(lg ? lg.blocos[no] ?? 0 : 0), /^H[12]$/.test(h.tagName) ? 'titulo' : 'subtitulo')
      if (cor) h.setAttribute('style', [h.getAttribute('style'), cor].filter(Boolean).join(';'))
    }
    for (const q of d.querySelectorAll('hr[data-quebra]')) q.setAttribute('data-quebra', 'pagina')

    // a abertura do capítulo
    let abertura = ''
    if (!c.avulsa) {
      const t = c.tit, st = [t?.fonte && `font-family:"${t.fonte}",serif`, t?.tam && `font-size:${Math.round(t.tam / pg.tamanho * 100) / 100}em`, t?.b !== undefined && `font-weight:${t.b ? 'bold' : 'normal'}`, t?.i && 'font-style:italic', t?.alinha && `text-align:${t.alinha}`, corTit(corEm(0), 'titulo')].filter(Boolean).join(';')
      const sub = c.sub?.trim(), emb = await desenho(pg.abertura.ornamento, emblemaProprio(pg), EMB_H, tinta(0, 'titulo'))
      const cr = corTit(corEm(0), 'titulo'), cs = corTit(corEm(0), 'subtitulo')
      const pct = (w: number) => Math.round(w / (geoDe(pg).W - geoDe(pg).esq - geoDe(pg).dir) * 1000) / 10
      const i = ilusDe(pg, c), daBib = i && arteDaBiblioteca(i.arte)
      const fig = i && await prontaPara(daBib ? 'data:image/svg+xml,' + encodeURIComponent(svgDaArte(daBib, tinta(0, 'titulo'), 1200)) : arteDoAutor(i.arte)!.src, ['png', 'jpg', 'gif'])
      // a largura em % acompanha a tela; a distância até o título vai em em, como as outras da abertura
      if (fig) abertura = `<div class="ilus" style="text-align:${{ esq: 'left', centro: 'center', dir: 'right' }[i!.alinha]};margin-bottom:${cmEm(i!.espaco / 10)}"><img src="${arquivoDe(fig)}" alt="" role="presentation" style="width:${pct(caixaIlus(pg, c)!.w)}%"/></div>`
      abertura += `${comRotulo(pg, c) ? `<p class="rotulo"${cr ? ` style="${cr}"` : ''}>Capítulo ${numeroCap(livro, c.id)}</p>` : ''}<h1${sub || emb ? ' class="segue"' : ''}${st ? ` style="${xml(st)}"` : ''}>${linhaHtml(c.titulo, c.coresTit) || '…'}</h1>${sub ? `<p class="sub-cap"${cs ? ` style="${cs}"` : ''}>${linhaHtml(c.sub!, c.coresSub)}</p>` : ''}${emb ? `<div class="emblema">${emb}</div>` : ''}`
    }
    // a cor de uma página só acompanha a passagem que estava nela
    if (lg && temCorPg) {
      let faixa: HTMLElement | null = null, atual = -1
      filhos.forEach((el, n) => {
        const k = lg.blocos[n] ?? 0, cor = livro.cores?.[chaveDaPagina(c.id, k)] ? corCss(corEm(k), corCap) : ''
        if (k !== atual) { atual = k; faixa = null; if (cor) { faixa = d.createElement('div'); faixa.className = 'folha-cor'; faixa.setAttribute('style', cor); el.before(faixa); if (k === 0 && abertura) { faixa.innerHTML = abertura; abertura = '' } } }
        if (faixa && el.parentNode) faixa.append(el)
      })
    }

    // o sumário do e-book não tem números de página: cada entrada é um link para o seu capítulo
    // no e-book não há página fixa: cada termo do índice leva aos capítulos em que foi marcado
    const termos = c.peca === 'indice' ? agrupar(livro.capitulos.flatMap((x, k) => (x.peca === 'indice' ? [] : [...new DOMParser().parseFromString(x.html, 'text/html').querySelectorAll('span[data-indice]')].map(s => ({ termo: s.getAttribute('data-indice') ?? '', onde: k }))))) : []
    const ct = corTit(corEm(0), 'titulo'), h2 = (t: string) => `<h2${ct ? ` style="${ct}"` : ''}>${t}</h2>`
    const corpo = c.peca === 'indice'
      ? h2('Índice remissivo') + termos.map(t => `<p class="sum">${xml(t.termo)}: ${[...new Set(t.onde)].map(k => `<a href="cap${k + 1}.xhtml">${xml(tituloNoSumario(livro.capitulos[k]))}</a>`).join(', ')}</p>`).join('')
      : c.peca === 'sumario'
      ? h2('Sumário') + livro.capitulos.map((x, k) => (noSumario(x) ? `<p class="sum"><a href="cap${k + 1}.xhtml">${xml(tituloNoSumario(x))}</a></p>` : '')).join('')
      : (() => { const f = new DOMParser().parseFromString(comNotas(d.body.innerHTML, true), 'text/html'); return [...f.body.childNodes].map(nd => ser.serializeToString(nd)).join('') })()
    if (corpo.includes('<svg')) comSvg.add(i)
    zip.file(`OEBPS/cap${i + 1}.xhtml`, pagina(c.titulo, (abertura + corpo) || '<p></p>', corCap && corCap !== corLiv ? corCss(corCap, corLiv) : ''))
  }

  // as fontes livres que o Entretramas traz vão junto; as da Microsoft vão na substituta de mesmas medidas, sob o nome pedido
  const fontes: { nome: string; css: string }[] = []
  const ftit = fonteTitulo(pg) || 'Cormorant Garamond'
  for (const f of new Set([pg.fonte, ftit, ...livro.capitulos.map(c => c.tit?.fonte ?? ''), ...fontesNoTexto(livro)])) {
    const emb = EMBUTIDAS[f.toLowerCase()] ?? EMBUTIDAS[EQUIVALENTES[f.toLowerCase()] ?? '']
    if (emb) for (const [v, st] of [['n', ''], ['b', 'font-weight:bold;'], ['i', 'font-style:italic;'], ['bi', 'font-weight:bold;font-style:italic;']] as const) {
      const nome = `fonte${fontes.length + 1}.woff`
      zip.file('OEBPS/' + nome, await (await fetch(emb[v])).arrayBuffer())
      fontes.push({ nome, css: `@font-face{font-family:"${f}";${st}src:url(${nome}) format("woff")}` })
    }
  }

  // a capa criada na aba Capa abre o e-book e é a imagem que as lojas e os leitores mostram
  const capa = livro.capa && comCapa ? await capaJpeg(livro).catch(() => null) : null
  if (capa) {
    zip.file('OEBPS/capa.jpg', await capa.arrayBuffer())
    zip.file('OEBPS/capa.xhtml', pagina(livro.titulo, `<div style="text-align:center;margin:0;padding:0"><img src="capa.jpg" alt="Capa: ${xml(livro.titulo)}" style="max-width:100%;max-height:100%;margin:0 auto"/></div>`))
  }
  const em = (pt: number) => Math.round(pt / pg.tamanho * 100) / 100 + 'em', generica = /arial|helvet|calibri|verdana|tahoma|segoe|aptos|sans|arimo|carlito/i.test(pg.fonte) ? 'sans-serif' : 'serif'
  const corLivro = corCss(livro.cores?.[CHAVE_LIVRO]), n = pg.abertura.capitular
  zip.file('OEBPS/estilo.css', [
    ...fontes.map(f => f.css),
    `body{font-family:"${pg.fonte}",${generica};line-height:${pg.entre};${pg.hifenizar ? '-epub-hyphens:auto;hyphens:auto;' : ''}${corLivro}}`,
    `h1{font-family:"${ftit}",serif;font-size:${em(pg.tituloTamanho ?? TITULO_PT)};font-weight:${pg.tituloNegrito === false ? 'normal' : 'bold'};line-height:1.2;text-align:center;margin:${pg.abertura.altura === 'terco' ? '5em' : '2em'} 0 1.4em}h1.segue{margin-bottom:.4em}p.rotulo+h1{margin-top:.4em}`,
    `p.sub-cap{font-family:"${ftit}",serif;text-align:center;text-indent:0;font-style:italic;margin:0 0 1.6em}p.rotulo{font-family:"${ftit}",serif;text-align:center;text-indent:0;margin:${pg.abertura.altura === 'terco' ? '6em' : '3em'} 0 0;font-size:.85em;letter-spacing:.25em;text-transform:uppercase}`,
    'h2,h3,h4{text-align:center;line-height:1.25;hyphens:none}h2{font-size:1.45em;margin:1.1em 0 .5em}h3{font-size:1.2em;margin:.9em 0 .4em}h1,h2,h3,hr,.sep{clear:both}h1,h2,h3{page-break-after:avoid;break-after:avoid}',
    `p{margin:${em(pg.antes)} 0 ${em(pg.depois)};text-indent:${cmEm(pg.recuo)};text-align:justify;white-space:pre-wrap${pg.viuvas ? ';orphans:2;widows:2' : ''}}p.abre{text-indent:0}p.sum{text-indent:0;text-align:left;margin:.4em 0}p:empty{min-height:1.5em}p[data-alinha="center"],p[data-alinha="right"]{text-indent:0}`,
    'p[data-epigrafe]{margin-left:35%;text-align:right;text-indent:0;font-style:italic;font-size:.92em}p[data-epigrafe]+p:not([data-epigrafe]){margin-top:1.6em;text-indent:0}p[data-verso]{text-align:left;text-indent:-1.5em;padding-left:1.5em;min-height:1.5em}p[data-verso][data-alinha="center"],p[data-verso][data-alinha="right"],p.quebras[data-verso]{text-indent:0;padding-left:0}p[data-verso][data-recuo]{padding-left:0}p[data-alinha="center"][data-verso]{text-align:center}p[data-alinha="right"][data-verso]{text-align:right}p[data-junto]{page-break-before:avoid;break-before:avoid}',
    pg.corpoAuto ? `p.corpo,p[data-epigrafe]+p.corpo{margin-top:0;margin-bottom:${em(pg.corpoEspaco)};text-indent:${cmEm(pg.corpoRecuo)};text-align:${pg.corpoAlinha}}p[data-epigrafe]+p.corpo{margin-top:1.6em}p.corpo.abre,p[data-epigrafe]+p.corpo.abre{text-indent:0}` : '',
    n ? `.capitular{float:left;font-size:${n === 3 ? 3.4 : 2.3}em;line-height:.85;padding:.04em .08em 0 0}.capitular.desce{padding-right:.14em;padding-bottom:.18em}` : '',
    'sup[data-nota-n]{font-size:.7em;line-height:0}sup a,p[data-nota-fim] a{text-decoration:none}p[data-nota-fim]{text-indent:0;text-align:left;font-size:.88em;margin:.4em 0}p[data-nota-fim="t"]{margin:2.4em 0 .6em;font-variant:small-caps;letter-spacing:.08em}',
    'div[data-caixa]{box-sizing:border-box;max-width:100%;margin-top:1em;margin-bottom:1em;page-break-inside:avoid;break-inside:avoid}div[data-caixa] p{text-indent:0}.folha-cor{padding:1em;margin:1em 0}',
    'img{max-width:100%;height:auto;display:block;margin:1em auto}img[data-alinhamento=esquerda]{margin-left:0}img[data-alinhamento=direita]{margin-right:0}img[data-fluxo=contorno]{float:left;max-width:50%;margin:.2em 1em .6em 0}img[data-fluxo=contorno][data-alinhamento=direita]{float:right;margin:.2em 0 .6em 1em}img[data-fluxo=linha]{display:inline;vertical-align:baseline;margin:0 .2em}',
    '.ilus{margin-top:1.5em;page-break-inside:avoid;break-inside:avoid;page-break-after:avoid;break-after:avoid}.ilus img{display:inline-block;margin:0;height:auto}.ilus+h1{margin-top:.6em}.ilus+p.rotulo{margin-top:.6em}',
    '.mapa{text-align:center;page-break-inside:avoid;break-inside:avoid}.mapa img{max-width:100%;max-height:95vh;margin:0 auto}',
    'img.orn{display:inline-block;margin:0}.emblema{text-align:center;margin:0 0 1.8em}.sep{text-align:center;margin:1.5em 0}li p{text-indent:0}blockquote{margin:1em 2.4em}pre,code{font-family:monospace;white-space:pre-wrap}',
    'table{border-collapse:collapse;margin:1em auto;font-size:.92em}td,th{border:1px solid #8a8076;padding:.2em .5em;vertical-align:top;text-align:left}hr{border:0;margin:1.5em 0;text-align:center}hr:after{content:"* * *"}hr[data-quebra]{page-break-after:always;break-after:page;margin:0}hr[data-quebra]:after{content:""}',
  ].join('\n'))

  const lista = livro.capitulos.map((c, i) => ({ c, i })).filter(({ c }) => noSumario(c) || !livro.capitulos.some(noSumario)), rotulo = (c: Livro['capitulos'][number]) => xml(tituloNoSumario(c).trim()) || 'Sem título'
  zip.file('OEBPS/nav.xhtml', pagina('Sumário', `<nav epub:type="toc"><h1>Sumário</h1><ol>${lista.map(({ c, i }) => `<li><a href="cap${i + 1}.xhtml">${rotulo(c)}</a></li>`).join('')}</ol></nav>`))
  // sumário no formato antigo (NCX): leitores mais velhos ainda navegam por ele
  zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="pt-BR"><head><meta name="dtb:uid" content="urn:entretramas:${livro.id}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${xml(livro.titulo)}</text></docTitle><navMap>${lista.map(({ c, i }, k) => `<navPoint id="np${k + 1}" playOrder="${k + 1}"><navLabel><text>${rotulo(c)}</text></navLabel><content src="cap${i + 1}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`)
  // o que as lojas mostram na vitrine: sinopse e editora (da aba Capa) e o gênero do livro
  const vitrine = [livro.capa?.sinopse?.trim() ? `<dc:description>${xml(livro.capa.sinopse.trim())}</dc:description>` : '', livro.capa?.editora?.trim() ? `<dc:publisher>${xml(livro.capa.editora.trim())}</dc:publisher>` : '', livro.genero?.trim() ? `<dc:subject>${xml(livro.genero.trim())}</dc:subject>` : ''].join('')
  const isbn = livro.capa?.isbn?.replace(/[^0-9Xx]/g, ''), figs = [...figuras].map(([im, nome]) => ({ nome, tipo: im.mime }))
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id" xml:lang="pt-BR">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:entretramas:${livro.id}</dc:identifier><dc:title>${xml(livro.titulo.trim()) || 'Sem título'}</dc:title><dc:creator>${xml(livro.autor.trim()) || 'Autor'}</dc:creator><dc:language>pt-BR</dc:language>${vitrine}${isbn ? `<dc:source>urn:isbn:${isbn}</dc:source>` : ''}${capa ? '<meta name="cover" content="capa-img"/>' : ''}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="estilo.css" media-type="text/css"/>${fontes.map((f, i) => `<item id="fonte${i + 1}" href="${f.nome}" media-type="font/woff"/>`).join('')}${figs.map((f, i) => `<item id="fig${i + 1}" href="${f.nome}" media-type="${f.tipo}"/>`).join('')}${capa ? '<item id="capa-img" href="capa.jpg" media-type="image/jpeg" properties="cover-image"/><item id="capa" href="capa.xhtml" media-type="application/xhtml+xml"/>' : ''}${livro.capitulos.map((_, i) => `<item id="c${i + 1}" href="cap${i + 1}.xhtml" media-type="application/xhtml+xml"${comSvg.has(i) ? ' properties="svg"' : ''}/>`).join('')}</manifest>
<spine toc="ncx">${capa ? '<itemref idref="capa"/>' : ''}${livro.capitulos.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine>
</package>`)
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip', compression: 'DEFLATE' })
}

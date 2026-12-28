import { artesDoLivro } from './artes'
import { AlignmentType, Document, Footer, FootnoteReferenceRun, Header, HeadingLevel, ImageRun, LineRuleType, NumberFormat, Packer, PageBreak, PageNumber, Paragraph, Tab, Table, TableCell, TableRow, TextRun, WidthType } from 'docx'
import JSZip from 'jszip'
import type { Livro } from './types'
import { apagarImagem, carregarDocx, carregarImagem, salvarDocx, salvarImagem, uid } from './store'
import { geoDe, nomeFonte, numeroCap, paginaDe } from './pagina'
import { cortar } from './recorteImagem'
import { CHAVE_LIVRO } from './coresPagina'
import { docxSobreOriginal, emblemaDocx, tamanhosImg } from './docxSaida'
import { MARCA_EMBLEMA } from './docx'
import type { Original } from './docx'
import { capaJpeg } from './capa'
import { arquivoSeguro } from './ui'
import { noSumario, tituloNoSumario } from './medir'
import { corHex } from './formato'
import { agrupar, comNotas, partesNota } from './notas'
import { ENTRE_WORD, fonteTitulo } from './pagina'

interface Trecho { t: string; b: boolean; i: boolean; u: boolean; fonte?: string; tam?: number; cor?: string; br?: boolean; nota?: string }
interface Bloco { tipo: 'p' | 'h2' | 'h3' | 'hr' | 'pg' | 'img' | 'tab'; src?: string; alt?: string; imgLarg?: number | null; imgAlinh?: string | null; imgAlt?: number | null; imgFoco?: string | null; imgGiro?: number; linhas?: { t: string; cab: boolean }[][]; trechos: Trecho[]; alinha: string | null; recuo: number | null; antes: number | null; depois: number | null; entre: number | null; esq: number; ep?: boolean; vs?: boolean }

function blocos(html: string): Bloco[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: Bloco[] = []
  const coletar = (n: Node, m: Omit<Trecho, 't'>, acc: Trecho[]) => {
    if (n.nodeType === 3) { if (n.textContent) acc.push({ ...m, t: n.textContent }); return }
    const el = n as HTMLElement
    if (el.tagName === 'BR') { acc.push({ ...m, t: '', br: true }); return }
    if (el.tagName === 'SUP' && el.hasAttribute('data-nota')) { acc.push({ ...m, t: '', nota: el.getAttribute('data-nota') ?? '' }); return }
    const tam = el.style?.fontSize ? parseFloat(el.style.fontSize) * (el.style.fontSize.endsWith('px') ? 0.75 : 1) : undefined
    const novo = { b: m.b || /^(STRONG|B)$/.test(el.tagName), i: m.i || /^(EM|I)$/.test(el.tagName), u: m.u || el.tagName === 'U', fonte: el.style?.fontFamily ? nomeFonte(el.style.fontFamily) : m.fonte, tam: tam ?? m.tam, cor: corHex(el.style?.color) || m.cor }
    n.childNodes.forEach(f => coletar(f, novo, acc))
  }
  const dado = (el: Element, a: string) => { const v = el.getAttribute('data-' + a); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) }
  const visitar = (el: Element) => {
    const nulo = { trechos: [], alinha: null, recuo: null, antes: null, depois: null, entre: null, esq: 0 }
    if (el.tagName === 'IMG') {
      // o PDF mede a tela e por isso não precisa disto; o Word monta o documento do zero e precisa
      const larg = dado(el, 'largura'), aj = el.getAttribute('data-ajuste')
      out.push({ tipo: 'img', src: el.getAttribute('src') ?? '', alt: el.getAttribute('alt') ?? '',
        imgLarg: aj === 'coluna' || aj === 'pagina' || aj === 'inteira' || aj === 'sangria' ? 100 : larg,
        imgAlinh: el.getAttribute('data-alinhamento'), imgAlt: dado(el, 'altura'), imgFoco: el.getAttribute('data-recorte'), imgGiro: dado(el, 'rotacao') ?? 0, ...nulo })
      return
    }
    if (el.hasAttribute('data-tabela')) {
      const linhas = [...el.querySelectorAll('tr')].map(tr => [...tr.children].filter(c => /^(TD|TH)$/.test(c.tagName)).map(c => ({ t: (c as HTMLElement).innerText ?? c.textContent ?? '', cab: c.tagName === 'TH' })))
      if (linhas.some(l => l.length)) out.push({ tipo: 'tab', linhas, ...nulo })
      return
    }
    if (/^(UL|OL|LI|BLOCKQUOTE|DIV)$/.test(el.tagName)) { [...el.children].forEach(visitar); return }
    if (el.tagName === 'HR') { out.push({ tipo: el.hasAttribute('data-quebra') ? 'pg' : 'hr', trechos: [], alinha: null, recuo: null, antes: null, depois: null, entre: null, esq: 0 }); return }
    if (!/^(P|H\d)$/.test(el.tagName)) return
    // A imagem passou a ser um nó em linha, e com isso toda figura vive dentro de um parágrafo. Sem este
    // desvio ela sumiria do Word sem avisar: coletar() conhece texto, quebra e nota, e um <img> dentro do
    // parágrafo não é nenhum dos três. Perder uma ilustração em silêncio é o pior desfecho possível aqui.
    const figuras = [...el.children].filter(c => c.tagName === 'IMG')
    // o parágrafo que só embrulha a figura não é parágrafo nenhum: é a figura, como sempre foi
    if (figuras.length && !(el.textContent ?? '').trim()) { figuras.forEach(visitar); return }
    const trechos: Trecho[] = []
    coletar(el, { b: false, i: el.hasAttribute('data-epigrafe'), u: false }, trechos)
    out.push({ tipo: el.tagName === 'P' ? 'p' : el.tagName === 'H3' ? 'h3' : 'h2', trechos, alinha: el.getAttribute('data-alinha'), recuo: dado(el, 'recuo'), antes: dado(el, 'antes'), depois: dado(el, 'depois'), entre: dado(el, 'entre'), esq: dado(el, 'esq') ?? 0, ep: el.hasAttribute('data-epigrafe'), vs: el.hasAttribute('data-verso') || el.hasAttribute('data-indice-linha') })
    // a figura que estava no meio da frase sai logo depois dela, em parágrafo próprio: é o que o DOCX
    // sabe fazer, e vale mais que deixá-la de fora
    figuras.forEach(visitar)
  }
  ;[...doc.body.children].forEach(visitar)
  return out
}

// ---------- DOCX ----------

const TIPO_DOCX = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'

/** DOCX do livro. Livro importado: parte do arquivo original (idêntico se nada mudou). Livro escrito aqui: documento novo. */
export async function gerarDocx(livro: Livro, rosto = true): Promise<{ blob: Blob; intacto: boolean; avisos: string[] }> {
  const sobre = await docxSobreOriginal(livro)
  // o livro veio de um DOCX e sai por cima do original: ali as cores das páginas não entram de jeito
  // nenhum, porque o arquivo de origem é preservado como está
  if (sobre) return { ...sobre, avisos: livro.cores && Object.keys(livro.cores).length ? ['Este manuscrito é exportado sobre o DOCX original, que é preservado como veio: as cores das páginas não entram neste arquivo. Elas saem no PDF.'] : [] }
  const pg = paginaDe(livro)
  const tw = (mm: number) => Math.round(mm / 25.4 * 1440)
  const util = tw(pg.largura - pg.esq - pg.dir)
  const ALINHA: Record<string, (typeof AlignmentType)[keyof typeof AlignmentType]> = { left: AlignmentType.LEFT, center: AlignmentType.CENTER, right: AlignmentType.RIGHT, justify: AlignmentType.JUSTIFIED }
  const rodape: Record<number, { children: Paragraph[] }> = {}
  const corridas = (b: Bloco) => b.trechos.flatMap(t => {
    const estilo = { bold: t.b || undefined, italics: t.i || undefined, underline: t.u ? {} : undefined, font: t.fonte, size: t.tam ? Math.round(t.tam * 2) : undefined, color: t.cor || undefined }
    if (t.br) return [new TextRun({ ...estilo, break: 1 })]
    // nota do autor: no Word é nota de rodapé de verdade, numerada e posta no pé da página por ele
    if (t.nota !== undefined) { const id = Object.keys(rodape).length + 1; rodape[id] = { children: [new Paragraph({ children: partesNota(t.nota).map(p => new TextRun({ text: p.t, italics: p.i || undefined, bold: p.b || undefined, size: Math.round(pg.tamanho * 2 * 0.85) })) })] }; return [new FootnoteReferenceRun(id)] }
    return t.t.split(/(\t)/).filter(Boolean).map(parte => new TextRun(parte === '\t' ? { ...estilo, children: [new Tab()] } : { ...estilo, text: parte }))
  })
  // se o livro já abre com uma página avulsa (a capa do autor), não gera outra folha de rosto
  const tamanhos = await tamanhosImg(livro)
  // O Word não recorta imagem pela biblioteca que usamos, então os pixels são cortados aqui, antes. O
  // laço que monta o documento é síncrono, e cortar não é: por isso a passagem é em duas etapas, uma
  // que junta o que precisa de tesoura e outra que monta. A chave inclui a forma da moldura, porque é
  // ela que decide o que fica de fora.
  const gPg = geoDe(pg)
  const colunaPx = gPg.W - gPg.esq - gPg.dir
  const formaDe = (b: Bloco) => (b.imgLarg != null && b.imgAlt ? ((b.imgLarg / 100) * colunaPx) / b.imgAlt : 0)
  const chaveCorte = (b: Bloco) => `${b.src}|${b.imgFoco}|${Math.round(formaDe(b) * 1000)}`
  const recortes = new Map<string, string>()
  for (const cap of livro.capitulos) for (const b of blocos(cap.html)) {
    if (b.tipo !== 'img' || !b.imgFoco || !formaDe(b)) continue
    const k = chaveCorte(b)
    if (recortes.has(k)) continue
    const [fx, fy] = b.imgFoco.split(',').map(Number)
    recortes.set(k, await cortar(b.src ?? '', isNaN(fx) ? 50 : fx, isNaN(fy) ? 50 : fy, formaDe(b) * 1000, 1000))
  }
  const emb = await emblemaDocx(pg)
  // o emblema da abertura do capítulo, igual ao da tela e ao do PDF
  const emblema = () => emb ? [new Paragraph({ alignment: AlignmentType.CENTER, spacing: { after: 360 }, children: [new ImageRun({ type: emb.ext === 'jpg' ? 'jpg' : 'png', data: Uint8Array.from(atob(emb.b64), ch => ch.charCodeAt(0)), transformation: { width: emb.w, height: emb.h }, altText: { title: MARCA_EMBLEMA, description: MARCA_EMBLEMA, name: MARCA_EMBLEMA } })] })] : []
  const filhos: (Paragraph | Table)[] = livro.capitulos[0]?.avulsa || !rosto ? [] : [
    new Paragraph({ text: livro.titulo, heading: HeadingLevel.TITLE, alignment: AlignmentType.CENTER }),
    new Paragraph({ text: livro.autor, alignment: AlignmentType.CENTER }),
  ]
  /** onde termina a parte inicial (as páginas avulsas do começo): índice em `filhos` do primeiro capítulo */
  let corte = 0
  livro.capitulos.forEach((cap, k) => {
    const abreTexto = !cap.avulsa && !corte && k > 0 && livro.capitulos.slice(0, k).every(c => c.avulsa)
    if (abreTexto) corte = filhos.length
    // a seção nova já começa em outra página: o título que a abre não pede mais uma quebra
    const novaPagina = !(abreTexto && pg.num.ativa && pg.num.ocultas > 0) && filhos.length > 0 && (pg.capNova || cap.avulsa || !!livro.capitulos[k - 1]?.avulsa || k === 0)
    const ft = cap.tit
    if (!cap.avulsa) filhos.push(new Paragraph({ ...(ft ? { children: [new TextRun({ text: cap.titulo, font: ft.fonte, size: ft.tam ? Math.round(ft.tam * 2) : undefined, bold: ft.b, italics: ft.i })] } : { text: cap.titulo }), heading: HeadingLevel.HEADING_1, alignment: ft?.alinha === 'left' ? AlignmentType.LEFT : ft?.alinha === 'right' ? AlignmentType.RIGHT : AlignmentType.CENTER, pageBreakBefore: novaPagina, spacing: { after: cap.sub?.trim() || emb ? 80 : 360 } }), ...(cap.sub?.trim() ? [new Paragraph({ children: [new TextRun({ text: cap.sub.trim(), italics: true })], alignment: AlignmentType.CENTER, indent: { firstLine: 0 }, spacing: { after: emb ? 120 : 360 } })] : []), ...emblema())
    else if (novaPagina) filhos.push(new Paragraph({ children: [new PageBreak()] }))
    for (const b of blocos(cap.html)) {
      if (b.tipo === 'pg') { filhos.push(new Paragraph({ children: [new PageBreak()] })); continue }
      if (b.tipo === 'hr') { filhos.push(new Paragraph({ text: '* * *', alignment: AlignmentType.CENTER, spacing: { before: 240, after: 240 } })); continue }
      if (b.tipo === 'img') {
        const corte = b.imgFoco ? recortes.get(chaveCorte(b)) : null
        const fonte = corte ?? b.src ?? ''
        const m = fonte.match(/^data:image\/(png|jpe?g|gif);base64,(.+)$/i), t = tamanhos.get(b.src ?? '')
        // a largura vem em porcentagem da coluna; t.w já é o que cabe nela, então a conta é direta
        // e a altura acompanha, que é o que mantém a proporção também no Word
        const escala = b.imgLarg == null ? 1 : Math.max(0.05, Math.min(1, b.imgLarg / 100))
        const alinha = b.imgAlinh === 'esquerda' ? AlignmentType.LEFT : b.imgAlinh === 'direita' ? AlignmentType.RIGHT : AlignmentType.CENTER
        if (m && t) {
          const larguraW = Math.round(t.w * escala)
          // recortada, a figura tem a forma da moldura e não mais a sua; esticada de propósito pela alça
          // de cima, tem a altura que a pessoa deu. Sem nenhum dos dois, a proporção manda, como sempre.
          const forma = formaDe(b)
          const alturaW = corte && forma ? Math.round(larguraW / forma)
            : b.imgAlt != null && b.imgLarg != null ? Math.round(b.imgAlt * (larguraW / ((b.imgLarg / 100) * colunaPx)))
            : Math.round(t.h * escala)
          filhos.push(new Paragraph({ alignment: alinha, children: [new ImageRun({ type: m[1].toLowerCase() === 'png' ? 'png' : m[1].toLowerCase() === 'gif' ? 'gif' : 'jpg', data: Uint8Array.from(atob(m[2]), ch => ch.charCodeAt(0)), transformation: { width: larguraW, height: alturaW, ...(b.imgGiro ? { rotation: b.imgGiro } : {}) }, altText: { title: b.alt ?? '', description: b.alt ?? '', name: b.alt ?? '' } })] }))
        }
        continue
      }
      if (b.tipo === 'tab') {
        const colunas = Math.max(...b.linhas!.map(l => l.length))
        filhos.push(new Table({ width: { size: 100, type: WidthType.PERCENTAGE }, rows: b.linhas!.filter(l => l.length).map(l => new TableRow({ children: Array.from({ length: colunas }, (_, i) => new TableCell({ children: (l[i]?.t ?? '').split('\n').map(t => new Paragraph({ indent: { firstLine: 0 }, alignment: AlignmentType.LEFT, children: [new TextRun({ text: t.trim(), bold: l[i]?.cab || undefined })] })) })) })) }))
        filhos.push(new Paragraph({}))
        continue
      }
      const titulo = b.tipo !== 'p'
      const centro = b.alinha === 'center' || b.alinha === 'right'
      filhos.push(new Paragraph({
        heading: b.tipo === 'h2' ? HeadingLevel.HEADING_2 : b.tipo === 'h3' ? HeadingLevel.HEADING_3 : undefined,
        alignment: ALINHA[b.alinha ?? (titulo ? 'center' : b.ep ? 'right' : b.vs ? 'left' : 'justify')],
        indent: titulo ? undefined : b.vs && b.recuo === null ? { left: Math.round(util * b.esq / 100) + 567, hanging: 567 } : { firstLine: Math.round((b.recuo ?? (centro || b.ep ? 0 : pg.recuo)) * 567), left: b.esq || b.ep ? Math.round(util * (b.esq || 35) / 100) : undefined },
        spacing: { before: b.antes !== null ? Math.round(b.antes * 20) : undefined, after: b.depois !== null ? Math.round(b.depois * 20) : undefined, ...(b.entre !== null ? { line: Math.round(b.entre / ENTRE_WORD * 240), lineRule: LineRuleType.AUTO } : {}) },
        children: corridas(b),
      }))
    }
  })
  const numero = () => new Paragraph({ alignment: pg.num.alinha === 'esq' ? AlignmentType.LEFT : pg.num.alinha === 'dir' ? AlignmentType.RIGHT : AlignmentType.CENTER, children: [new TextRun({ children: [PageNumber.CURRENT], size: Math.round((pg.num.tamanho ?? 9) * 2) })] })
  const comNumero = pg.num.ativa
  const vazio = () => new Paragraph({})
  const pagina = { size: { width: tw(pg.largura), height: tw(pg.altura) }, margin: { top: tw(pg.sup), bottom: tw(pg.inf), left: tw(pg.esq), right: tw(pg.dir) } }
  const partes = (c: Paragraph) => ({ headers: comNumero && pg.num.onde === 'cabecalho' ? { default: new Header({ children: [c] }), first: new Header({ children: [vazio()] }) } : undefined, footers: comNumero && pg.num.onde === 'rodape' ? { default: new Footer({ children: [c] }), first: new Footer({ children: [vazio()] }) } : undefined })
  // As páginas iniciais (capa, dedicatória…) formam uma seção própria, sem número ou em romanos, e o texto começa outra,
  // com a numeração no valor escolhido. Sem páginas iniciais separadas, o Word só sabe esconder o número da primeira página.
  const iniciais = corte > 0 && comNumero && pg.num.ocultas > 0
  const secoes = iniciais ? [
    { properties: { page: { ...pagina, pageNumbers: { start: 1, formatType: NumberFormat.LOWER_ROMAN } } }, ...(pg.num.romanos ? partes(numero()) : {}), children: filhos.slice(0, corte) },
    { properties: { page: { ...pagina, pageNumbers: { start: Math.max(1, pg.num.inicio + (pg.num.contar ? pg.num.ocultas : 0)), formatType: NumberFormat.DECIMAL } } }, ...partes(numero()), children: filhos.slice(corte) },
  ] : [{
    properties: { titlePage: comNumero && pg.num.ocultas > 0, page: { ...pagina, pageNumbers: { start: Math.max(0, pg.num.inicio - (pg.num.contar ? 0 : pg.num.ocultas)), formatType: NumberFormat.DECIMAL } } },
    ...partes(numero()), children: filhos,
  }]
  // As cores das páginas no Word, com honestidade sobre o que o formato aceita.
  // O DOCX não tem página fixa: o Word repagina pelo que couber na tela e na impressora de quem abre,
  // então "a página 11 é preta" não existe lá — não há onde prender essa cor. O que existe é um fundo
  // de documento inteiro e a cor de cada palavra. Logo: a cor do livro inteiro viaja fiel; as de
  // página e de capítulo não viajam, e o aviso diz isso em vez de entregar um arquivo torto.
  const avisos: string[] = []
  const corLivro = livro.cores?.[CHAVE_LIVRO]
  const outras = Object.keys(livro.cores ?? {}).filter(k => k !== CHAVE_LIVRO).length
  if (outras) avisos.push(`${outras} ${outras === 1 ? 'página ou capítulo tem cor própria, e ela não' : 'páginas ou capítulos têm cor própria, e elas não'} ${outras === 1 ? 'vai' : 'vão'} para o Word: o DOCX não tem página de tamanho fixo, e sem página não há onde prender uma cor de página. No PDF elas saem exatamente como estão na tela.`)
  if (corLivro?.fundo) avisos.push('O fundo do documento vai no arquivo, mas o Word só o mostra na tela: para ele sair impresso, quem abrir precisa marcar “Imprimir cores e imagens de plano de fundo” nas opções de exibição do Word.')
  // As caixas de texto e os elementos soltos na página são diagramação, e diagramação pede página de
  // tamanho fixo — que o DOCX não tem. O texto das caixas vai todo, em parágrafos comuns e na ordem em
  // que está no manuscrito: nenhuma palavra se perde, só o lugar onde ela estava.
  const soltos = livro.capitulos.reduce((n, c) => n + (c.html.match(/data-ancora="pagina"/g)?.length ?? 0), 0)
  const caixas = livro.capitulos.reduce((n, c) => n + (c.html.match(/data-caixa/g)?.length ?? 0), 0)
  if (caixas) avisos.push(`${caixas === 1 ? 'Uma caixa de texto sai' : `${caixas} caixas de texto saem`} no Word como ${caixas === 1 ? 'parágrafo comum' : 'parágrafos comuns'}, no lugar do manuscrito em que ${caixas === 1 ? 'está' : 'estão'}: o texto vai inteiro, o fundo e o traço da caixa não. No PDF ${caixas === 1 ? 'ela sai' : 'elas saem'} como ${caixas === 1 ? 'está' : 'estão'} na tela.`)
  if (soltos) avisos.push(`${soltos === 1 ? 'Um elemento fixado na página volta' : `${soltos} elementos fixados na página voltam`} ao fluxo do texto no Word, porque o DOCX repagina pelo que couber na impressora de quem abrir, e sem página fixa não há onde fixar nada.`)
  // O contorno existe no Word, mas não por este caminho: aqui cada imagem é um parágrafo só dela, e um
  // parágrafo não tem texto correndo ao lado. Dizê-lo é melhor que entregar a página com o contorno
  // desfeito e deixar quem abrir descobrir sozinho por que o capítulo ficou mais comprido.
  const contornadas = livro.capitulos.reduce((n, c) => n + (c.html.match(/data-fluxo="contorno"/g)?.length ?? 0), 0)
  const emLinha = livro.capitulos.reduce((n, c) => n + (c.html.match(/data-fluxo="linha"/g)?.length ?? 0), 0)
  if (emLinha) avisos.push(`${emLinha === 1 ? 'Uma imagem está em linha com o texto, e no Word ela sai' : `${emLinha} imagens estão em linha com o texto, e no Word elas saem`} logo depois do parágrafo em que ${emLinha === 1 ? 'está' : 'estão'}, em ${emLinha === 1 ? 'parágrafo próprio' : 'parágrafos próprios'}. Nenhuma se perde; o que não viaja é a figura no meio da frase.`)
  if (contornadas) avisos.push(`${contornadas === 1 ? 'Uma imagem tem o texto contornando-a, e no Word ela sai' : `${contornadas} imagens têm o texto contornando-as, e no Word elas saem`} em ${contornadas === 1 ? 'parágrafo só dela' : 'parágrafos só delas'}, com o texto acima e abaixo em vez de ao redor. No PDF e no EPUB o contorno é preservado.`)

  const documento = new Document({
    creator: livro.autor || 'Entretramas', title: livro.titulo,
    ...(corLivro?.fundo ? { background: { color: corLivro.fundo.replace('#', '') } } : {}),
    footnotes: rodape,
    styles: { paragraphStyles: [
      // títulos sempre em preto (o padrão do Word é azul); fonte e tamanho do título do capítulo são os escolhidos na página
      { id: 'Heading1', name: 'Heading 1', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fonteTitulo(pg) || undefined, size: Math.round((pg.tituloTamanho ?? 16) * 2), bold: pg.tituloNegrito === false ? false : !!(fonteTitulo(pg) || pg.tituloTamanho) || undefined, color: '000000' } },
      { id: 'Heading2', name: 'Heading 2', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fonteTitulo(pg) || undefined, size: Math.round(Math.min(13, (pg.tituloTamanho ?? 13)) * 2), bold: true, color: '000000' } },
      { id: 'Heading3', name: 'Heading 3', basedOn: 'Normal', next: 'Normal', quickFormat: true, run: { font: fonteTitulo(pg) || undefined, size: Math.round(Math.min(12, (pg.tituloTamanho ?? 12)) * 2), bold: true, italics: true, color: '000000' } },
    ], default: { document: { run: { font: pg.fonte, size: Math.round(pg.tamanho * 2), ...(corLivro?.texto ? { color: corLivro.texto.replace('#', '') } : {}) }, paragraph: { spacing: { line: Math.round(pg.entre / ENTRE_WORD * 240), lineRule: LineRuleType.AUTO, before: Math.round(pg.antes * 20), after: Math.round(pg.depois * 20) } } } } },
    sections: secoes,
  })
  return { blob: new Blob([await Packer.toBlob(documento)], { type: TIPO_DOCX }), intacto: false, avisos }
}

// ---------- EPUB ----------

/**
 * O que o e-book não consegue reproduzir, em palavras (RF10). O EPUB não tem página: o aparelho de leitura
 * repagina conforme a tela, a fonte e o tamanho que a pessoa escolheu, e o que foi posto num ponto exato da
 * página não tem mais ponto exato onde ficar. Uma sobreposição feita para uma página de 14 por 21 vira, numa
 * tela de telefone, uma figura em cima de outra coisa — ou nada em cima de nada.
 *
 * Fica à parte de gerarEpub() de propósito: as duas telas que exportam e-book só precisam da frase, e não
 * carregar um aviso por dentro de um gerador que devolve um arquivo mantém cada coisa no seu lugar.
 */
export function avisosEpub(livro: Livro): string[] {
  const avisos: string[] = []
  const conta = (re: RegExp) => livro.capitulos.reduce((n, c) => n + (c.html.match(re)?.length ?? 0), 0)
  const soltos = conta(/data-ancora="pagina"/g)
  const camadas = conta(/data-camada="(atras|frente)"/g)
  const caixas = conta(/data-caixa/g)
  if (soltos) avisos.push(`${soltos === 1 ? 'Um elemento está fixado num ponto da página, e no e-book ele volta' : `${soltos} elementos estão fixados em pontos da página, e no e-book eles voltam`} ao fluxo do texto: o aparelho de leitura repagina pela tela e pela fonte de quem lê, e sem página fixa não há ponto exato onde ficar. No PDF ${soltos === 1 ? 'ele sai' : 'eles saem'} exatamente como ${soltos === 1 ? 'está' : 'estão'} na tela.`)
  if (camadas) avisos.push(`${camadas === 1 ? 'Uma imagem está atrás ou à frente do texto; essa sobreposição não' : `${camadas} imagens estão atrás ou à frente do texto; essas sobreposições não`} ${camadas === 1 ? 'se repete' : 'se repetem'} no e-book, porque ela foi medida para uma página de tamanho fixo e a tela de quem lê não tem esse tamanho. ${camadas === 1 ? 'A imagem sai' : 'As imagens saem'} no texto, na ordem em que ${camadas === 1 ? 'está' : 'estão'} no manuscrito.`)
  if (caixas) avisos.push(`${caixas === 1 ? 'Uma caixa de texto sai' : `${caixas} caixas de texto saem`} como ${caixas === 1 ? 'parágrafo comum' : 'parágrafos comuns'}: o texto vai inteiro, o fundo, o traço e o lugar na página não.`)
  const cores = Object.keys(livro.cores ?? {}).filter(k => k !== CHAVE_LIVRO).length
  if (cores) avisos.push(`${cores === 1 ? 'Uma página ou capítulo tem cor própria, e ela não vai' : `${cores} páginas ou capítulos têm cor própria, e elas não vão`} para o e-book: sem página não há onde prender uma cor de página. A cor do livro inteiro, essa, viaja.`)
  return avisos
}

const xml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export async function gerarEpub(livro: Livro, comCapa = true): Promise<Blob> {
  const zip = new JSZip()
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' })
  zip.file('META-INF/container.xml', `<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>`)
  const ser = new XMLSerializer()
  const pagina = (titulo: string, corpo: string) => `<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE html>\n<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" lang="pt-BR"><head><meta charset="utf-8"/><title>${xml(titulo)}</title><link rel="stylesheet" type="text/css" href="estilo.css"/></head><body>${corpo}</body></html>`
  // imagens do texto viram arquivos do e-book (leitores e lojas recusam imagem embutida no próprio texto)
  const figuras: { nome: string; tipo: string }[] = []
  const comRotulo = paginaDe(livro).abertura.numero
  livro.capitulos.forEach((c, i) => {
    const d = new DOMParser().parseFromString(comNotas(c.html, true), 'text/html')
    for (const img of d.querySelectorAll('img')) {
      const m = (img.getAttribute('src') ?? '').match(/^data:(image\/(png|jpe?g|gif|webp|svg\+xml));base64,(.+)$/i)
      if (!m) continue
      const nome = `img${figuras.length + 1}.${m[2].toLowerCase().replace('jpeg', 'jpg').replace('svg+xml', 'svg')}`
      zip.file('OEBPS/' + nome, m[3], { base64: true })
      figuras.push({ nome, tipo: m[1].toLowerCase() })
      img.setAttribute('src', nome)
      if (!img.hasAttribute('alt')) img.setAttribute('alt', '')
    }
    // o sumário do e-book não tem números de página: cada entrada é um link para o seu capítulo
    // no e-book não há página fixa: cada termo do índice leva aos capítulos em que foi marcado
    const termos = c.peca === 'indice' ? agrupar(livro.capitulos.flatMap((x, k) => (x.peca === 'indice' ? [] : [...new DOMParser().parseFromString(x.html, 'text/html').querySelectorAll('span[data-indice]')].map(s => ({ termo: s.getAttribute('data-indice') ?? '', onde: k }))))) : []
    const corpo = c.peca === 'indice'
      ? '<h2>Índice remissivo</h2>' + termos.map(t => `<p class="sum">${xml(t.termo)}: ${t.onde.map(k => `<a href="cap${k + 1}.xhtml">${xml(tituloNoSumario(livro.capitulos[k]))}</a>`).join(', ')}</p>`).join('')
      : c.peca === 'sumario'
      ? '<h2>Sumário</h2>' + livro.capitulos.map((x, k) => (noSumario(x) ? `<p class="sum"><a href="cap${k + 1}.xhtml">${xml(tituloNoSumario(x))}</a></p>` : '')).join('')
      : [...d.body.childNodes].map(nd => ser.serializeToString(nd)).join('')
    zip.file(`OEBPS/cap${i + 1}.xhtml`, pagina(c.titulo, (c.avulsa ? '' : `${comRotulo ? `<p class="rotulo">Capítulo ${numeroCap(livro, c.id)}</p>` : ''}<h1${c.sub?.trim() ? ' class="com-sub"' : ''}${c.tit ? ` style="${[c.tit.b !== undefined ? `font-weight:${c.tit.b ? 'bold' : 'normal'}` : '', c.tit.i ? 'font-style:italic' : '', c.tit.alinha ? `text-align:${c.tit.alinha}` : ''].filter(Boolean).join(';')}"` : ''}>${xml(c.titulo)}</h1>${c.sub?.trim() ? `<p class="sub-cap">${xml(c.sub.trim())}</p>` : ''}`) + corpo))
  })
  // a capa criada na aba Capa abre o e-book e é a imagem que as lojas e os leitores mostram
  const capa = livro.capa && comCapa ? await capaJpeg(livro).catch(() => null) : null
  if (capa) {
    zip.file('OEBPS/capa.jpg', await capa.arrayBuffer())
    zip.file('OEBPS/capa.xhtml', pagina(livro.titulo, `<div style="text-align:center;margin:0;padding:0"><img src="capa.jpg" alt="Capa: ${xml(livro.titulo)}" style="max-width:100%;max-height:100%;margin:0 auto"/></div>`))
  }
  // No EPUB também não há página: o texto escorre pelo aparelho de quem lê. A cor do livro inteiro é a
  // única que faz sentido ali, e ainda assim como sugestão — muitos leitores têm tema próprio e passam
  // por cima dela, que é o certo: quem lê no escuro escolheu ler no escuro.
  const corEpub = livro.cores?.[CHAVE_LIVRO]
  zip.file('OEBPS/estilo.css', `body{font-family:serif;line-height:1.5${corEpub?.fundo ? ';background:' + corEpub.fundo : ''}${corEpub?.texto ? ';color:' + corEpub.texto : ''}}` + 'h1{text-align:center;margin:3em 0 2em}h1.com-sub{margin-bottom:.4em}p.sub-cap{text-align:center;text-indent:0;font-style:italic;margin:0 0 2em}p.rotulo{text-align:center;text-indent:0;margin:3em 0 -2.4em;font-size:.8em;letter-spacing:.25em;text-transform:uppercase}h2,h3{text-align:center;margin:1.6em 0 .6em}p{margin:0;text-indent:1.5em;text-align:justify;white-space:pre-wrap}p.sum{text-indent:0;text-align:left;margin:.4em 0}p[data-epigrafe]{margin-left:35%;text-align:right;text-indent:0;font-style:italic;font-size:.92em}p[data-epigrafe]+p:not([data-epigrafe]){margin-top:1.6em;text-indent:0}p[data-verso]{text-align:left;text-indent:-1.5em;padding-left:1.5em;min-height:1.5em}sup[data-nota-n]{font-size:.7em;line-height:0}sup a,p[data-nota-fim] a{text-decoration:none}p[data-nota-fim]{text-indent:0;text-align:left;font-size:.88em;margin:.4em 0}p[data-nota-fim="t"]{margin:2.4em 0 .6em;font-variant:small-caps;letter-spacing:.08em}p:empty{height:1.5em}p[data-alinha="center"],p[data-alinha="right"]{text-indent:0}div[data-caixa]{position:static!important;width:auto!important;left:auto!important;top:auto!important;min-height:0!important;margin:1em 0;padding:.6em;page-break-inside:avoid}div[data-caixa] p{text-indent:0}img{max-width:100%;height:auto;display:block;margin:1em auto}img[data-ancora=pagina]{position:static!important;left:auto!important;top:auto!important}img[data-fluxo=contorno]{float:left;max-width:50%;margin:.2em 1em .6em 0}img[data-fluxo=contorno][data-alinhamento=direita]{float:right;margin:.2em 0 .6em 1em}h1,h2,h3,hr{clear:both}img[data-fluxo=linha]{display:inline;vertical-align:baseline;margin:0 .2em}table{border-collapse:collapse;margin:1em auto}td{border:1px solid #888;padding:.2em .5em}hr{border:0;margin:1.5em 0;text-align:center}hr:after{content:"* * *"}hr[data-quebra]{page-break-after:always;margin:0}hr[data-quebra]:after{content:""}')
  zip.file('OEBPS/nav.xhtml', pagina('Sumário', `<nav epub:type="toc"><h1>Sumário</h1><ol>${livro.capitulos.map((c, i) => (noSumario(c) || !livro.capitulos.some(noSumario) ? `<li><a href="cap${i + 1}.xhtml">${xml(tituloNoSumario(c))}</a></li>` : '')).join('')}</ol></nav>`))
  // sumário no formato antigo (NCX): leitores mais velhos ainda navegam por ele
  const noNcx = livro.capitulos.map((c, i) => ({ c, i })).filter(({ c }) => noSumario(c) || !livro.capitulos.some(noSumario))
  zip.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="utf-8"?>
<ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1" xml:lang="pt-BR"><head><meta name="dtb:uid" content="urn:entretramas:${livro.id}"/><meta name="dtb:depth" content="1"/><meta name="dtb:totalPageCount" content="0"/><meta name="dtb:maxPageNumber" content="0"/></head><docTitle><text>${xml(livro.titulo)}</text></docTitle><navMap>${noNcx.map(({ c, i }, k) => `<navPoint id="np${k + 1}" playOrder="${k + 1}"><navLabel><text>${xml(tituloNoSumario(c))}</text></navLabel><content src="cap${i + 1}.xhtml"/></navPoint>`).join('')}</navMap></ncx>`)
  // o que as lojas mostram na vitrine: sinopse e editora (da aba Capa) e o gênero do livro
  const vitrine = [livro.capa?.sinopse?.trim() ? `<dc:description>${xml(livro.capa.sinopse.trim())}</dc:description>` : '', livro.capa?.editora?.trim() ? `<dc:publisher>${xml(livro.capa.editora.trim())}</dc:publisher>` : '', livro.genero?.trim() ? `<dc:subject>${xml(livro.genero.trim())}</dc:subject>` : ''].join('')
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?>
<package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="id">
<metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="id">urn:entretramas:${livro.id}</dc:identifier><dc:title>${xml(livro.titulo)}</dc:title><dc:creator>${xml(livro.autor || 'Autor')}</dc:creator><dc:language>pt-BR</dc:language>${vitrine}${livro.capa?.isbn?.replace(/[^0-9Xx]/g, '') ? `<dc:source>urn:isbn:${livro.capa.isbn.replace(/[^0-9Xx]/g, '')}</dc:source>` : ''}${capa ? '<meta name="cover" content="capa-img"/>' : ''}<meta property="dcterms:modified">${new Date().toISOString().replace(/\.\d+Z$/, 'Z')}</meta></metadata>
<manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="estilo.css" media-type="text/css"/>${figuras.map((f, i) => `<item id="fig${i + 1}" href="${f.nome}" media-type="${f.tipo}"/>`).join('')}${capa ? '<item id="capa-img" href="capa.jpg" media-type="image/jpeg" properties="cover-image"/><item id="capa" href="capa.xhtml" media-type="application/xhtml+xml"/>' : ''}${livro.capitulos.map((_, i) => `<item id="c${i + 1}" href="cap${i + 1}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest>
<spine toc="ncx">${capa ? '<itemref idref="capa"/>' : ''}${livro.capitulos.map((_, i) => `<itemref idref="c${i + 1}"/>`).join('')}</spine>
</package>`)
  return zip.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' })
}

// ---------- Backup local ----------

export async function gerarBackup(livro: Livro): Promise<Blob> {
  const imagens: Record<string, string> = {}
  for (const i of livro.imagens) { const d = await carregarImagem(i.id); if (d) imagens[i.id] = d }
  // a arte da capa atual e as das versões guardadas (cada uma é o arquivo original, sem alterações)
  for (const id of artesDoLivro(livro)) { const d = await carregarImagem(id); if (d) imagens[id] = d }
  const docx = await carregarDocx<Original>(livro.id)
  const base64 = (b: ArrayBuffer) => { let s = ''; const v = new Uint8Array(b); for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
  return new Blob([JSON.stringify({ formato: 'entretramas.autor', versao: 1, livro, imagens, docx: docx ? { ...docx, bytes: base64(docx.bytes) } : undefined })], { type: 'application/json' })
}

export async function lerBackup(arquivo: File): Promise<Livro> {
  let dados: any
  try { dados = JSON.parse(await arquivo.text()) } catch { throw new Error('O arquivo não é um backup válido.') }
  if (dados?.formato !== 'entretramas.autor' || !dados.livro?.capitulos) throw new Error('O arquivo não é um backup do Entretramas.')
  const livro: Livro = { ...dados.livro, id: uid(), criadoEm: Date.now(), atualizadoEm: Date.now() }
  // novas chaves para as imagens, para não sobrescrever as do livro original
  const troca = new Map<string, string>()
  for (const img of livro.imagens) {
    const novo = uid()
    troca.set(img.id, novo)
    const d = dados.imagens?.[img.id]
    if (d) await salvarImagem(novo, d)
    img.id = novo
  }
  // artes de capa (a atual e as das versões): a mesma arte usada em várias versões é guardada uma vez só
  const artes = new Map<string, string | undefined>()
  for (const c of [livro.capa, ...(livro.capaVersoes ?? []).map(v => v.capa)]) {
    if (!c) continue
    const trazer = async (id: string) => { if (!artes.has(id)) { const d = dados.imagens?.[id]; const novo = d ? uid() : undefined; if (d && novo) await salvarImagem(novo, d); artes.set(id, novo) } return artes.get(id) }
    if (c.imagemId) { const novo = await trazer(c.imagemId); if (novo) c.imagemId = novo; else delete c.imagemId }
    for (const k of ['arteVerso', 'arteLombada'] as const) { const a = c[k]; if (!a) continue; const novo = await trazer(a.imagemId); if (novo) a.imagemId = novo; else delete c[k] }
  }
  livro.imagens.forEach(i => { if (i.refId) i.refId = troca.get(i.refId) })
  livro.fichas.forEach(f => { if (f.retratoId) f.retratoId = troca.get(f.retratoId) })
  if (dados.docx?.bytes && typeof dados.docx.bytes === 'string') await salvarDocx(livro.id, { ...dados.docx, bytes: Uint8Array.from(atob(dados.docx.bytes), c => c.charCodeAt(0)).buffer })
  else delete livro.docx
  return livro
}

/** Backup de toda a estante: um ZIP com o backup de cada livro. */
export async function gerarBackupTotal(livros: Livro[]): Promise<Blob> {
  const zip = new JSZip(), usados = new Set<string>()
  for (const l of livros) {
    let nome = arquivoSeguro(l.titulo)
    for (let i = 2; usados.has(nome); i++) nome = `${arquivoSeguro(l.titulo)}_${i}`
    usados.add(nome)
    zip.file(`${nome}.autor.json`, await gerarBackup(l))
  }
  return zip.generateAsync({ type: 'blob', compression: 'DEFLATE' })
}
/** Arquivos de backup dentro de um ZIP da estante, um por livro. */
export async function abrirBackupTotal(arquivo: File): Promise<File[]> {
  let zip: JSZip
  try { zip = await JSZip.loadAsync(arquivo) } catch { throw new Error('O arquivo não é um backup válido.') }
  const itens = Object.values(zip.files).filter(f => !f.dir && f.name.endsWith('.json'))
  if (!itens.length) throw new Error('Este ZIP não tem backups do Entretramas.')
  return Promise.all(itens.map(async f => new File([await f.async('blob')], f.name)))
}

export { apagarImagem }

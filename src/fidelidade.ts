// A promessa da exportação: o que sai é a versão diagramada, e o que um formato não consegue levar é dito antes, com
// nome e saída — nunca descoberto depois pelo autor, no arquivo já enviado.
//
// São três peças. `limitesDe` lê o livro e diz o que aquele formato muda nesta obra (e só o que ela usa). `preparar` gera
// o arquivo e o reabre: estrutura, texto inteiro, figuras. `erros` barra o download; `avisos` pede que o autor decida.
// Quem acrescentar um elemento novo ao manuscrito precisa passar por aqui: um tipo sem estratégia cai em `limitesDe`.
import JSZip from 'jszip'
import type { Livro } from './types'
import { CHAVE_LIVRO } from './coresPagina'
import { semCapa, temCapa, validarEpub } from './diagramacao'
import { gerarDocx, modoDocx, type ModoDocx } from './exportar'
import { arteDoAutor, fonteTitulo, ilusDe, paginaDe } from './pagina'
import { prontaPara } from './imagemArquivo'
import { fontesNoTexto, medirLivro } from './medir'
import { paginasDoMapa } from './mapaPagina'
import { avisoFontes, EMBUTIDAS, EQUIVALENTES, gerarPdf } from './pdf'
import { assentarLetras } from './textoCurvo'
import { conferirArquivo, conferirArte, conferirPerfil, fisicas, perfilDe, type Item } from './perfisImpressao'
import { arquivoSeguro } from './ui'

export type Formato = 'docx' | 'epub' | 'pdf'
export interface Limite { titulo: string; texto: string; saida?: string }
export interface Opcoes { capa: boolean; sangria: boolean; grafica: boolean; modo: ModoDocx; /** falso: o PDF comum, mesmo com um perfil de impressão escolhido */ perfil?: boolean }
export interface Pronto { blob: Blob; nome: string; erros: string[]; avisos: string[]; resumo: string; paginas?: number; /** a conferência do perfil de impressão, item a item */ itens?: Item[] }

const lista = (v: string[]) => (v.length < 2 ? v.join('') : v.slice(0, -1).join(', ') + ' e ' + v.at(-1))

/** O que o formato muda nesta obra. Vazio quer dizer: sai como está na tela. */
export function limitesDe(f: Formato, livro: Livro, o: Pick<Opcoes, 'modo'>): Limite[] {
  const pg = paginaDe(livro), out: Limite[] = []
  const conta = (re: RegExp) => livro.capitulos.reduce((n, c) => n + (c.html.match(re)?.length ?? 0), 0)
  const caixas = conta(/<div[^>]*data-caixa/g), soltos = conta(/data-ancora="pagina"/g), camadas = conta(/data-camada="(atras|frente)"/g), contorno = conta(/data-fluxo="contorno"/g)
  const efeito = (a: string) => conta(new RegExp(`<div[^>]*data-caixa[^>]*data-${a}=|<div[^>]*data-${a}=[^>]*data-caixa`, 'g')), curvos = efeito('curva'), girados = efeito('giro')
  const cores = Object.keys(livro.cores ?? {}), corPagina = cores.filter(k => k.startsWith('p:')).length, corCap = cores.filter(k => k.startsWith('c:')).length, corLivro = cores.includes(CHAVE_LIVRO)
  const fontes = [...new Set([pg.fonte, fonteTitulo(pg) || 'Cormorant Garamond', ...livro.capitulos.map(c => c.tit?.fonte ?? ''), ...fontesNoTexto(livro)])].filter(Boolean)
  const fora = fontes.filter(x => !EMBUTIDAS[x.toLowerCase()])
  const NO_PDF = 'No PDF ela sai exatamente como na tela.'

  if (f === 'epub') {
    const dupla = livro.capitulos.some(c => c.mapa?.modelo === 'dupla'), deitado = livro.capitulos.some(c => c.mapa?.giro)
    if (dupla || deitado) out.push({ titulo: 'Páginas de mapa', texto: `No e-book não há folha: ${[dupla && 'o mapa de página dupla vai inteiro numa imagem só', deitado && 'o mapa deitado vai em pé'].filter(Boolean).join(', e ')}.`, saida: NO_PDF })
    out.push({ titulo: 'Páginas, margens e numeração', texto: `O e-book não tem página fixa: o aparelho repagina pela tela e pela letra de quem lê. Margens${pg.cabecalho.ativo ? ', cabeçalho' : ''}${pg.num.ativa ? ', número de página' : ''} e quebras de linha não acompanham o arquivo.`, saida: 'Para páginas idênticas às da tela, exporte em PDF.' })
    if (corLivro || corCap || corPagina) out.push({ titulo: 'Cor de fundo', texto: `As cores vão no arquivo, mas o leitor pode substituir a cor de fundo, sobretudo no modo noturno.${corPagina ? ' A cor de uma página só acompanha a passagem que estava nela, como um bloco colorido.' : ''}`, saida: 'Confira se o texto continua legível sem a cor.' })
    if (soltos) out.push({ titulo: `${soltos} ${soltos === 1 ? 'elemento fixado na página' : 'elementos fixados na página'}`, texto: 'Sem página não há ponto exato onde ficar: voltam ao fluxo, no lugar em que estão no texto.', saida: NO_PDF })
    if (curvos || girados) out.push({ titulo: 'Texto em arco ou girado', texto: `O arco vai como desenho vetorial, nítido em qualquer tamanho, e o leitor em voz alta lê o que está escrito.${girados ? ' A rotação de uma caixa com fundo, traço ou texto reto depende do aparelho: alguns a mostram reta.' : ''} Aumentar a letra no aparelho não aumenta o arco.`, saida: NO_PDF.replace('ela sai', 'ele sai') })
    if (camadas) out.push({ titulo: 'Imagens atrás ou à frente do texto', texto: 'A sobreposição foi medida para uma folha de tamanho fixo. No e-book a imagem sai junto do texto, sem sobrepor.', saida: NO_PDF })
    if (fora.length) out.push({ titulo: 'Fontes', texto: `${lista(fora)}: ${fora.length === 1 ? 'a licença dela não deixa' : 'as licenças delas não deixam'} ir dentro do arquivo. ${fora.every(x => EQUIVALENTES[x.toLowerCase()]) ? 'Vai no lugar uma fonte livre com as mesmas medidas.' : 'O aparelho usa a que tiver.'}`, saida: 'Literata, EB Garamond e Cormorant Garamond vão embutidas.' })
    return out
  }

  if (f === 'docx') {
    if (o.modo === 'original') {
      if (livro.capitulos.some(c => c.mapa)) out.push({ titulo: 'Páginas de mapa', texto: 'Por cima do arquivo original, cada mapa entra como uma figura no meio do texto, sem ocupar a folha.', saida: 'Escolha “Versão diagramada” para levar as páginas de mapa.' })
      const perde = [cores.length && 'cores de página, de títulos e de subtítulos', livro.capitulos.some(c => c.coresTit || c.coresSub) && 'cor aplicada no título do capítulo', caixas && 'fundo e traço das caixas de texto', (curvos || girados) && 'curva e rotação de texto', (soltos || camadas) && 'posição dos elementos fixados', contorno && 'texto em volta das imagens', conta(/data-(recorte|rotacao)=/g) && 'recorte e rotação de imagens', pg.abertura.capitular && 'capitular', ORNAMENTADO(pg.abertura.separador) && 'separador de cena desenhado', pg.cabecalho.ativo && 'cabeçalho criado aqui'].filter((x): x is string => !!x)
      if (pg.corpoAuto && !pg.versos) out.push({ titulo: 'Recuo automático', texto: 'Por cima do arquivo original, cada parágrafo sai com o recuo, o espaço e o alinhamento que tinha no Word.', saida: 'Escolha “Versão diagramada” para levar o recuo automático.' })
      if (perde.length) out.push({ titulo: 'Diagramação feita no Entretramas', texto: `Por cima do arquivo original não ${perde.length === 1 ? 'entra' : 'entram'}: ${lista(perde)}. O texto vai inteiro.`, saida: 'Escolha “Versão diagramada” para levar tudo.' })
      return out
    }
    out.push({ titulo: 'Quebras de página', texto: 'O Word e o Google Docs refazem as quebras por conta própria; uma página pode começar uma ou duas linhas antes ou depois da que está na tela.', saida: 'Para páginas idênticas, exporte em PDF.' })
    out.push({ titulo: 'Fontes', texto: `As fontes livres vão dentro do arquivo e aparecem no Word para computador. O Google Docs e o Word no celular ignoram fontes embutidas${fora.length ? `, e ${lista(fora)} ${fora.length === 1 ? 'vai' : 'vão'} só pelo nome: quem abrir precisa ter` : ''}.` })
    if (curvos || girados) out.push({ titulo: 'Texto em arco ou girado', texto: 'O Word não tem parágrafo em curva. O elemento vai como figura de alta resolução, no mesmo lugar e com a mesma aparência, e o que está escrito nele fica na descrição da figura. Para mudar o texto, mude aqui e exporte de novo.', saida: 'No PDF ele sai como letra, e não como figura.' })
    if (corLivro) out.push({ titulo: 'Cor do livro inteiro', texto: 'Aparece na tela; ao imprimir, o Word deixa o fundo branco, a menos que se ligue “Imprimir cores de fundo” nas opções dele.' })
    if (corPagina || soltos) out.push({ titulo: corPagina ? 'Cor de uma página só' : 'Elementos fixados na página', texto: 'Ficam presos ao parágrafo que abre a página. Se a quebra mudar no Word, acompanham a passagem, e não o número da página.', saida: NO_PDF })
    if (corCap || camadas) out.push({ titulo: 'Google Docs', texto: `${corCap ? 'A cor de capítulo é pintada atrás do texto, e' : 'Imagens atrás do texto:'} o Google Docs nem sempre mostra desenhos nessa posição.`, saida: 'No Word aparece como na tela.' })
    if (pg.abertura.capitular) out.push({ titulo: 'Capitular', texto: 'É a capitular do próprio Word. O Google Docs não tem esse recurso e pode mostrar a letra solta acima do parágrafo.' })
    if (livro.capitulos.some(c => c.peca === 'sumario' || c.peca === 'indice')) out.push({ titulo: 'Números do sumário', texto: 'São os da paginação daqui. Se as quebras mudarem, atualize no Word: Ctrl+T e depois F9.' })
    return out
  }

  const semPar = fora.filter(x => !EQUIVALENTES[x.toLowerCase()])
  if (semPar.length) out.push({ titulo: 'Fontes', texto: `${lista(semPar)} não ${semPar.length === 1 ? 'vem' : 'vêm'} com o Entretramas. Sem o arquivo da fonte, sai uma livre do mesmo feitio.`, saida: 'Aponte os arquivos da fonte nas opções do PDF.' })
  return out
}
const ORNAMENTADO = (s: string) => !!s && s !== 'asteriscos' && s !== 'nenhum'

// ---------- a conferência do arquivo pronto ----------

/** Só as letras e os algarismos: espaço, hífen e pontuação mudam de codificação entre formatos sem que nada se perca. */
const letras = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N}]/gu, '').toLocaleLowerCase('pt-BR')
/** Cada parágrafo da obra com texto, para procurar no arquivo. */
function passagens(livro: Livro): { cap: string; t: string; bruto: string }[] {
  return livro.capitulos.filter(c => c.peca !== 'sumario' && c.peca !== 'indice').flatMap(c => {
    const d = new DOMParser().parseFromString(c.html, 'text/html')
    d.querySelectorAll('sup[data-nota]').forEach(s => s.remove())
    assentarLetras(d)
    const cel = [...d.querySelectorAll('p, h1, h2, h3, h4, h5, h6, td, th, pre')].filter(e => !e.querySelector('p, td, th'))
    const ps = cel.map(e => ({ cap: c.titulo, bruto: (e.textContent ?? '').trim(), t: letras(e.textContent ?? '') }))
    if (!c.avulsa) ps.unshift({ cap: c.titulo, bruto: c.titulo, t: letras(c.titulo) })
    return ps.filter(p => p.t)
  })
}
/** As passagens da obra que não estão no texto do arquivo. */
function faltando(livro: Livro, texto: string): string[] {
  const tudo = letras(texto), fora: string[] = []
  let onde = 0
  for (const p of passagens(livro)) {
    let k = tudo.indexOf(p.t, onde)
    if (k < 0) k = tudo.indexOf(p.t)
    if (k < 0) fora.push(`“${p.bruto.slice(0, 50)}${p.bruto.length > 50 ? '…' : ''}” (${p.cap || 'sem título'})`)
    else onde = k + p.t.length
  }
  return fora
}
const frase = (v: string[]) => (v.length ? [`${v.length === 1 ? 'uma passagem não foi encontrada' : `${v.length} passagens não foram encontradas`} no arquivo: ${v.slice(0, 3).join('; ')}`] : [])

/** As ilustrações de abertura que deviam estar no arquivo e não estão. */
function semIlus(livro: Livro, n: number): string[] {
  const pg = paginaDe(livro), quer = livro.capitulos.filter(c => ilusDe(pg, c)).length
  return n < quer ? [`${quer - n} de ${quer} ilustrações de abertura não entraram no arquivo`] : []
}
/** Confere um DOCX: partes obrigatórias, XML bem formado, ligações que resolvem, identificadores sem repetição, texto e figuras inteiros. */
export async function validarDocx(blob: Blob, livro: Livro, figuras: boolean): Promise<string[]> {
  const erros: string[] = [], W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main'
  const zip = await JSZip.loadAsync(blob).catch(() => null)
  if (!zip) return ['o arquivo gerado não abre']
  for (const n of ['[Content_Types].xml', '_rels/.rels', 'word/document.xml']) if (!zip.file(n)) erros.push(`falta a parte ${n}`)
  const docs = new Map<string, Document>()
  for (const n of Object.keys(zip.files)) {
    if (!/\.(xml|rels)$/.test(n)) continue
    const d = new DOMParser().parseFromString(await zip.file(n)!.async('string'), 'application/xml')
    if (d.querySelector('parsererror')) erros.push(`${n} não é XML bem formado`); else docs.set(n, d)
  }
  for (const [n, d] of docs) {
    if (!n.endsWith('.rels')) continue
    const base = n.replace(/_rels\/[^/]*$/, '')
    for (const r of d.getElementsByTagName('Relationship')) {
      const alvo = r.getAttribute('Target') ?? ''
      if (r.getAttribute('TargetMode') === 'External' || alvo.startsWith('#')) continue
      const partes: string[] = []
      for (const p of (alvo.startsWith('/') ? alvo.slice(1) : base + alvo).split('/')) if (p === '..') partes.pop(); else if (p !== '.') partes.push(p)
      if (!zip.file(partes.join('/'))) erros.push(`${n} aponta para ${alvo}, que não está no arquivo`)
    }
  }
  const doc = docs.get('word/document.xml')
  if (!doc) return erros
  const ids = new Set([...(docs.get('word/_rels/document.xml.rels')?.getElementsByTagName('Relationship') ?? [])].map(r => r.getAttribute('Id')))
  let nFig = 0, nIlus = 0
  for (const el of doc.getElementsByTagName('*')) {
    for (const a of ['r:id', 'r:embed']) { const v = el.getAttribute(a); if (v && !ids.has(v)) erros.push(`o texto usa a ligação ${v}, que não existe`) }
    if (el.localName === 'blip') nFig++
    if (el.localName === 'docPr' && el.getAttribute('descr')?.startsWith('entretramas:ilustracao')) nIlus++
  }
  // o texto com curva ou giro vai como figura, com o que está escrito na descrição: também conta como presente
  const t = [...doc.getElementsByTagNameNS(W, 't')].map(e => e.textContent).join('') + '\n' + [...doc.getElementsByTagName('wp:docPr')].map(e => e.getAttribute('descr') ?? '').join('\n')
  erros.push(...frase(faltando(livro, t)))
  const quer = livro.capitulos.reduce((n, c) => n + (c.mapa ? paginasDoMapa(c.mapa) : c.html.match(/<img\b/g)?.length ?? 0), 0)
  if (figuras && nFig - nIlus < quer) erros.push(`${quer - nFig + nIlus} de ${quer} imagens não entraram no arquivo`)
  erros.push(...semIlus(livro, nIlus))
  return erros
}

async function conferirEpub(blob: Blob, livro: Livro): Promise<string[]> {
  const erros = await validarEpub(blob), zip = await JSZip.loadAsync(blob)
  let texto = '', nFig = 0, nIlus = 0
  for (let i = 1; zip.file(`OEBPS/cap${i}.xhtml`); i++) {
    const d = new DOMParser().parseFromString(await zip.file(`OEBPS/cap${i}.xhtml`)!.async('string'), 'application/xhtml+xml')
    d.querySelectorAll('sup[data-nota-n]').forEach(s => s.remove())
    texto += d.querySelector('body')?.textContent ?? ''
    nFig += d.querySelectorAll(':not(.ilus) > img:not(.orn)').length
    nIlus += d.querySelectorAll('.ilus > img').length
  }
  erros.push(...frase(faltando(livro, texto)))
  const quer = livro.capitulos.reduce((n, c) => n + (c.mapa ? 1 : c.html.match(/<img\b/g)?.length ?? 0), 0)
  if (nFig < quer) erros.push(`${quer - nFig} de ${quer} imagens não entraram no arquivo`)
  erros.push(...semIlus(livro, nIlus))
  return erros
}

/** As figuras do livro que nem o navegador consegue abrir: nenhum formato as levaria. */
async function quebradas(livro: Livro): Promise<string[]> {
  const out: string[] = [], pg = paginaDe(livro)
  for (const c of livro.capitulos) { const a = arteDoAutor(ilusDe(pg, c)?.arte ?? ''); if (a && !(await prontaPara(a.src, ['png', 'jpg', 'gif']))) out.push(c.titulo || 'sem título') }
  for (const c of livro.capitulos) for (const im of new DOMParser().parseFromString(c.html, 'text/html').querySelectorAll('img'))
    if (!(await prontaPara(im.getAttribute('src') ?? '', ['png', 'jpg', 'gif']))) out.push(c.titulo || 'sem título')
  return out
}

/** Gera o arquivo, confere o que saiu e devolve o veredito. Não baixa nada: quem baixa é o autor, depois de ler. */
export async function preparar(f: Formato, livro: Livro, o: Opcoes): Promise<Pronto> {
  const base = arquivoSeguro(livro.titulo), sobre = f === 'docx' && o.modo === 'original'
  const obra = o.capa || sobre ? livro : await semCapa(livro)
  const q = await quebradas(obra), erros: string[] = q.length && !sobre ? [`${q.length === 1 ? 'uma imagem não abre' : `${q.length} imagens não abrem`} (${[...new Set(q)].slice(0, 3).join(', ')}): troque ou retire do manuscrito`] : []
  const avisos: string[] = []
  if (f === 'docx') {
    const r = await gerarDocx(obra, o.capa, o.modo)
    if (!r.intacto) erros.push(...(await validarDocx(r.blob, obra, !sobre)))
    return { blob: r.blob, nome: `${base}.docx`, erros, avisos, resumo: r.intacto ? 'É o arquivo original, sem nenhuma alteração.' : sobre ? 'Suas edições aplicadas sobre o arquivo original.' : 'Documento novo, com a diagramação do Entretramas.' }
  }
  if (f === 'epub') {
    const { gerarEpub } = await import('./epubSaida')
    const blob = await gerarEpub(obra, o.capa)
    erros.push(...(await conferirEpub(blob, obra)))
    return { blob, nome: `${base}.epub`, erros, avisos, resumo: 'Estrutura, sumário, ordem de leitura, imagens e texto conferidos.' }
  }
  const perfil = o.perfil === false ? null : perfilDe(livro)
  if (perfil) return paraPlataforma(perfil, obra, base, erros, livro)
  const r = await gerarPdf(obra, o.sangria, o.grafica), m = await medirLivro(obra)
  const { PDFDocument } = await import('pdf-lib')
  const paginas = await PDFDocument.load(r.bytes, { updateMetadata: false }).then(d => d.getPageCount(), () => 0)
  if (!paginas) erros.push('o arquivo gerado não abre')
  else if (m && paginas !== m.total) erros.push(`o arquivo saiu com ${paginas} páginas, e a diagramação tem ${m.total}`)
  if (r.semFigura) erros.push(`${r.semFigura === 1 ? 'uma imagem não entrou' : `${r.semFigura} imagens não entraram`} no arquivo`)
  if (r.perdidas.length) avisos.push(`A fonte escolhida não tem ${r.perdidas.length === 1 ? 'o caractere' : 'os caracteres'} ${r.perdidas.slice(0, 12).join(' ')}: no PDF ${r.perdidas.length === 1 ? 'ele sai' : 'eles saem'} como “?”. Troque ${r.perdidas.length === 1 ? 'o caractere' : 'os caracteres'} ou a fonte.`)
  const fontes = avisoFontes(r.substituidas, o.grafica).replace(/^\. Atenção: /, '')
  if (fontes) avisos.push(fontes)
  return { blob: new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), nome: `${base}_miolo${o.grafica ? '_grafica' : ''}.pdf`, erros, avisos, paginas, resumo: `${paginas} ${paginas === 1 ? 'página' : 'páginas'}${!o.capa && temCapa(livro) ? ', sem a capa' : ''}${o.grafica ? ', no padrão PDF/X-4 para papel não revestido' : ''}.` }
}
/** O miolo para uma plataforma de impressão: gera, põe a sangria só se a arte pedir, reabre e confere item a item. */
async function paraPlataforma({ p, u }: NonNullable<ReturnType<typeof perfilDe>>, obra: Livro, base: string, antes: string[], livro: Livro): Promise<Pronto> {
  const pg = paginaDe(obra), m = await medirLivro(obra)
  let r = await gerarPdf(obra, false, false, true), sangria = 0
  if (p.sangria && r.arte.borda.length) { sangria = p.sangria; r = await gerarPdf(obra, true, false, true) }
  const itens = [...conferirPerfil(p, u, pg, m?.total ?? null), ...(await conferirArquivo(r.bytes, p, { w: pg.largura, h: pg.altura, sangria, paginas: m?.total })), ...conferirArte(p, u, r.arte, m?.total ?? r.paginas)]
  const poe = (id: string, titulo: string, estado: Item['estado'], texto: string) => itens.push({ id, titulo, estado, texto })
  for (const t of antes) poe('conteudo', 'Conteúdo', 'erro', t[0].toUpperCase() + t.slice(1) + '.')
  if (r.semFigura) poe('conteudo', 'Conteúdo', 'erro', `${r.semFigura === 1 ? 'Uma imagem não entrou' : `${r.semFigura} imagens não entraram`} no arquivo.`)
  if (r.perdidas.length) poe('letras', 'Caracteres', 'alerta', `A fonte escolhida não tem ${r.perdidas.slice(0, 12).join(' ')}: no PDF sai “?”. Troque a fonte ou o caractere.`)
  const fontes = avisoFontes(r.substituidas, false).replace(/^\. Atenção: /, '')
  if (fontes) poe('trocadas', 'Fonte trocada', 'alerta', fontes)
  // a capa vai em arquivo à parte nas duas plataformas; a folha de rosto fica
  const c = obra.capitulos[0]
  if (c?.avulsa && !c.peca && /<img\b/.test(c.html) && !c.html.replace(/<[^>]*>|&nbsp;/g, '').trim()) poe('capa', 'Capa', 'alerta', 'A primeira página é só uma imagem. Se for a capa, tire-a do miolo: ela vai em arquivo separado.')
  const erros = itens.filter(i => i.estado === 'erro').map(i => i.texto), n = fisicas(p, r.paginas)
  return {
    blob: new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), nome: `${base}_miolo_${p.id}.pdf`, itens, erros, avisos: itens.filter(i => i.estado === 'alerta').map(i => i.texto), paginas: r.paginas,
    resumo: `PDF validado pelas regras do Entretramas para ${p.o}: ${r.paginas} páginas${n !== r.paginas ? ` (${n} impressas)` : ''}${livro !== obra ? ', sem a folha de rosto' : ''}${sangria ? `, com sangria de ${sangria} mm` : ''}. A aprovação final é da plataforma.`,
  }
}
export { modoDocx, type ModoDocx }

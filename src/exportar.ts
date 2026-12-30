import { artesDoLivro } from './artes'
import JSZip from 'jszip'
import type { Livro, Pagina } from './types'
import { apagarImagem, carregarDocx, carregarImagem, salvarDocx, salvarImagem, uid } from './store'
import { completar, ilusDe, paginaDe } from './pagina'
import { temCores } from './coresPagina'
import { prontaPara } from './imagemArquivo'
import { docxSobreOriginal } from './docxSaida'
import { assinaturaLivro, type Original } from './docx'
import { descricaoDoMapa, imagemUnica, letraDoMapa } from './mapaPagina'
import { arquivoSeguro } from './ui'

// ---------- DOCX ----------

/** Como o livro que veio de um DOCX sai de novo: por cima do arquivo dele, ou num documento novo, com a página do Entretramas. */
export type ModoDocx = 'original' | 'novo'

/**
 * O caminho que perde menos, para um livro importado. Por cima do original vale enquanto o autor só escreveu: tudo o que
 * o arquivo trazia continua lá. Quando ele diagramou aqui — cor, caixa, figura no meio do texto, outra página —, isso não
 * tem onde entrar no arquivo antigo, e o documento novo é que mostra a obra como ela está na tela.
 */
export async function modoDocx(livro: Livro): Promise<ModoDocx> {
  const orig = await carregarDocx<Original>(livro.id)
  if (!orig || livro.capitulos.some(c => c.mapa)) return 'novo' // a página de mapa tem lugar certo na folha
  const ilustrado = livro.capitulos.some(c => ilusDe(paginaDe(livro), c)) // o arquivo antigo a recebe, mas as medidas da abertura são do documento novo
  const colorido = temCores(livro) || livro.capitulos.some(c => c.coresTit || c.coresSub)
  if (assinaturaLivro(livro) === orig.assinatura && !colorido) return mudouPagina(livro, orig) ? 'novo' : 'original'
  const elementos = livro.capitulos.some(c => /data-caixa|data-ancora="pagina"|data-fluxo="contorno"|data-camada|data-recorte|data-rotacao|data-ajuste|<(ul|ol|blockquote)\b/.test(c.html))
  return colorido || ilustrado || elementos || mudouPagina(livro, orig) ? 'novo' : 'original'
}
/** O que o autor mudou na página e o arquivo original não tem como receber (o tamanho e as margens ele recebe). */
function mudouPagina(livro: Livro, orig: Original): boolean {
  const so = (p: Pagina) => { const { largura, altura, sup, inf, esq, dir, abertura, corpoRecuo, corpoEspaco, corpoAlinha, corpoSemPrimeiro, ...r } = p; void [largura, altura, sup, inf, esq, dir]; if (p.corpoAuto) Object.assign(r, { corpoRecuo, corpoEspaco, corpoAlinha, corpoSemPrimeiro }); return JSON.stringify([{ ...r, num: { ...r.num, ocultas: 0 } }, abertura.capitular, abertura.separador, abertura.numero, abertura.altura]) }
  return so(paginaDe(livro)) !== so(completar(orig.pagina))
}

/** No arquivo original não há folha marcada: cada mapa entra como uma figura na fila do texto. */
async function comMapasNoTexto(livro: Livro): Promise<Livro> {
  if (!livro.capitulos.some(c => c.mapa)) return livro
  await letraDoMapa()
  const pg = paginaDe(livro), capitulos: Livro['capitulos'] = []
  for (const c of livro.capitulos) {
    const im = c.mapa && await prontaPara(imagemUnica(c.mapa, pg, livro), ['png'])
    if (!c.mapa || !im) { capitulos.push(c); continue }
    const el = document.createElement('img')
    let s = ''
    for (let i = 0; i < im.bytes.length; i += 0x8000) s += String.fromCharCode(...im.bytes.subarray(i, i + 0x8000))
    el.src = 'data:image/png;base64,' + btoa(s); el.alt = descricaoDoMapa(c.mapa)
    capitulos.push({ ...c, html: `<p>${el.outerHTML}</p>` })
  }
  return { ...livro, capitulos }
}

/** DOCX do livro. Sobre o original, sai o arquivo do autor (idêntico, se nada mudou); no modo novo, a versão diagramada. */
export async function gerarDocx(livro: Livro, rosto = true, modo: ModoDocx = 'novo'): Promise<{ blob: Blob; intacto: boolean }> {
  const sobre = modo === 'original' ? await docxSobreOriginal(await comMapasNoTexto(livro)) : null
  if (sobre) return sobre
  const { docxNovo } = await import('./docxNovo')
  return { blob: await docxNovo(livro, rosto), intacto: false }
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

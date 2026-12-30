// Perfis de impressão: o que cada plataforma pede do miolo, e a conferência disso no livro e no PDF pronto.
//
// O catálogo tem versão e data de verificação. Um livro guarda a versão com que foi preparado e nunca muda sozinho quando
// o catálogo muda. O que a plataforma exige barra a exportação; o que ela só recomenda, ou o que é escolha do
// Entretramas, vira alerta. Conferir aqui não é aprovação oficial de ninguém, e nenhum texto pode dar a entender que é.
import type { Livro, Pagina, PerfilUsado, VisualPagina } from './types'

export type PlataformaId = 'uiclap' | 'clube'
export type CorMiolo = 'pb' | 'cor'
export interface Papel { id: string; nome: string; cores: CorMiolo[] }
export interface Formato { id: string; nome: string; w: number; h: number; /** papéis e cores aceitos só neste formato, quando são menos que os da plataforma */ papeis?: string[]; cores?: CorMiolo[]; acabamento?: string }
export interface PerfilImpressao {
  id: PlataformaId; versao: number; nome: string; /** com o artigo: "a UICLAP" */ o: string; de: string
  /** dia em que as páginas oficiais foram lidas */
  verificado: string
  /** só vira verdadeiro depois de um envio de verdade aceito no portal */
  homologado: boolean
  fontes: { nome: string; url: string }[]
  formatos: Formato[]
  /** limites de um tamanho fora da lista; sem isso, só os da lista servem */
  livre?: { wMin: number; hMin: number; wMax: number; hMax: number }
  paginas: { min: number; max: number; multiplo: number }
  /** a partir de quantas páginas o livro tem lombada; `texto` diz o que acontece abaixo disso */
  lombada: { desde: number; texto: string }
  /** margens que a plataforma recomenda, em mm: de quanto a quanto */
  interna: [number, number]; externa: [number, number]
  papeis: Papel[]
  papelPadrao: string
  /** sangria em mm quando há arte até a borda; nula quando a plataforma não publica a regra */
  sangria: number | null
  megabytes: number
  /** parte das páginas, de 0 a 1, que pode ter fundo escuro no miolo em preto e branco */
  escuras?: number
}

export const PERFIS: Record<PlataformaId, PerfilImpressao> = {
  uiclap: {
    id: 'uiclap', versao: 1, nome: 'UICLAP', o: 'a UICLAP', de: 'da UICLAP', verificado: '2026-12-30', homologado: false,
    fontes: [
      { nome: 'Miolo: tamanho, páginas e papel', url: 'https://suporte.uiclap.com/support/solutions/articles/67000449671-miolo-tamanho-quantidade-de-p%C3%A1ginas-tipo-de-arquivo-e-papel' },
      { nome: 'Arquivos aceitos', url: 'https://suporte.uiclap.com/support/solutions/articles/67000453406-quais-os-tipos-de-arquivos-aceitos-qual-o-tamanho-m%C3%A1ximo-permitido-' },
      { nome: 'Páginas pretas ou coloridas', url: 'https://suporte.uiclap.com/support/solutions/articles/67000700900-como-fazer-o-envio-do-miolo-com-p%C3%A1ginas-pretas-ou-coloridas-' },
    ],
    formatos: [
      { id: '115x180', nome: '11,5 × 18 cm (bolso)', w: 115, h: 180 }, { id: '138x210', nome: '13,8 × 21 cm', w: 138, h: 210 },
      { id: '160x230', nome: '16 × 23 cm', w: 160, h: 230 }, { id: '200x200', nome: '20 × 20 cm', w: 200, h: 200 }, { id: '210x297', nome: 'A4 (21 × 29,7 cm)', w: 210, h: 297 },
    ],
    livre: { wMin: 70, hMin: 110, wMax: 210, hMax: 297 },
    paginas: { min: 4, max: 1000, multiplo: 4 },
    lombada: { desde: 60, texto: 'Com menos de 60 páginas o livro sai grampeado, sem lombada: a capa também não leva texto na lombada.' },
    interna: [20, 25], externa: [15, 20],
    papeis: [{ id: 'avena80', nome: 'Avena 80 g (creme)', cores: ['pb'] }, { id: 'offset75', nome: 'Offset 75 g (branco)', cores: ['pb'] }, { id: 'couche90', nome: 'Couchê fosco 90 g', cores: ['cor'] }],
    papelPadrao: 'avena80', sangria: 5, megabytes: 300, escuras: 0.05,
  },
  clube: {
    id: 'clube', versao: 1, nome: 'Clube de Autores', o: 'o Clube de Autores', de: 'do Clube de Autores', verificado: '2026-12-30', homologado: false,
    fontes: [
      { nome: 'Guia de publicação (página 14)', url: 'https://media.clubedeautores.com.br/assets/templates/GuiaPublicacaoLivros.pdf#page=14' },
      { nome: 'Margens e páginas', url: 'https://blog.clubedeautores.com.br/2024/04/detalhes-de-impressao-que-o-autor-deve-se-atentar-antes-de-publicar-um-livro.html' },
      { nome: 'Do Word para o PDF', url: 'https://blog.clubedeautores.com.br/2025/01/word-para-pdf-saiba-como-criar-um-livro-para-publicar-no-clube-de-autores.html' },
      { nome: 'Simulador: papéis e acabamentos', url: 'https://clubedeautores.com.br/simulador-de-publicacao' },
    ],
    // papéis, cores e acabamentos por formato: o que o simulador oficial oferece em cada um
    formatos: [
      { id: '105x148', nome: 'Pocket (10,5 × 14,8 cm)', w: 105, h: 148, papeis: ['polen', 'offset75'], cores: ['pb'], acabamento: 'brochura sem orelha' },
      { id: '148x210', nome: 'A5 (14,8 × 21 cm)', w: 148, h: 210, acabamento: 'brochura com orelha, capa dura ou espiral' },
      { id: '160x230', nome: '16 × 23 cm', w: 160, h: 230, acabamento: 'brochura com ou sem orelha, capa dura ou espiral' },
      { id: '200x200', nome: 'Quadrado (20 × 20 cm)', w: 200, h: 200, acabamento: 'brochura sem orelha ou capa dura' },
      { id: '210x297', nome: 'A4 (21 × 29,7 cm)', w: 210, h: 297, acabamento: 'brochura sem orelha, capa dura ou espiral' },
    ],
    paginas: { min: 20, max: 700, multiplo: 1 },
    lombada: { desde: 70, texto: 'O guia do Clube diz que livros com menos de 70 páginas saem grampeados, sem lombada (o blog deles fala em até 40): confirme no portal antes de fechar a capa.' },
    interna: [25, 25], externa: [20, 20],
    papeis: [{ id: 'polen', nome: 'Pólen (creme)', cores: ['pb', 'cor'] }, { id: 'offset75', nome: 'Offset 75 g', cores: ['pb', 'cor'] }, { id: 'offset90', nome: 'Offset 90 g', cores: ['pb', 'cor'] }, { id: 'couche115', nome: 'Couchê 115 g', cores: ['pb', 'cor'] }, { id: 'couche150', nome: 'Couchê 150 g', cores: ['pb', 'cor'] }],
    papelPadrao: 'polen', sangria: null, megabytes: 25,
  },
}

/** Distância da borda, em mm, em que um corte um pouco torto ainda pega. A UICLAP fala em variação de até 5 mm. */
export const SEGURANCA_MM = 5
const FOLHA = ['largura', 'altura', 'sup', 'inf', 'esq', 'dir', 'espelhadas'] as const
/** A página com o tamanho e as margens de outra: o perfil manda na folha, e o resto do visual continua livre. */
export const comFolha = <T extends Pagina | VisualPagina>(pg: T, folha: Pagina): T => ({ ...pg, ...Object.fromEntries(FOLHA.map(k => [k, folha[k]])) })

/** O perfil em uso no livro. Nulo em "Outra gráfica" e no livro só digital. */
export function perfilDe(l: Pick<Livro, 'diagrama'>): { p: PerfilImpressao; u: PerfilUsado } | null {
  const u = l.diagrama?.perfil, p = u && PERFIS[u.id]
  return p && l.diagrama?.destino !== 'digital' ? { p, u } : null
}

const perto = (a: number, b: number) => Math.abs(a - b) < 0.05
export const formatoDe = (p: PerfilImpressao, w: number, h: number) => p.formatos.find(f => perto(f.w, w) && perto(f.h, h))
export const aceitaTamanho = (p: PerfilImpressao, w: number, h: number) => !!formatoDe(p, w, h) || !!p.livre && w >= p.livre.wMin && w <= p.livre.wMax && h >= p.livre.hMin && h <= p.livre.hMax
export const coresDe = (p: PerfilImpressao, w: number, h: number): CorMiolo[] => formatoDe(p, w, h)?.cores ?? ['pb', 'cor']
/** Os papéis que aquela plataforma imprime naquele tamanho e naquela cor. */
export function papeisDe(p: PerfilImpressao, w: number, h: number, cor: CorMiolo): Papel[] {
  const f = formatoDe(p, w, h)
  return !coresDe(p, w, h).includes(cor) ? [] : p.papeis.filter(x => x.cores.includes(cor) && (!f?.papeis || f.papeis.includes(x.id)))
}
/** O papel que continua valendo depois de uma mudança: o mesmo, se ainda serve; senão nenhum, e o autor escolhe. */
export const papelValido = (p: PerfilImpressao, w: number, h: number, cor: CorMiolo, papel: string) => (papeisDe(p, w, h, cor).some(x => x.id === papel) ? papel : '')

/** O tamanho sugerido ao escolher a plataforma: o de agora, se ela o aceita; 16 × 23 se não, ou se o livro ainda está na página de fábrica. */
export function tamanhoSugerido(p: PerfilImpressao, pg: Pagina, deFabrica: boolean): [number, number] {
  return aceitaTamanho(p, pg.largura, pg.altura) && !deFabrica ? [pg.largura, pg.altura] : [160, 230]
}
/** Interna 25 e externa 20 são o recomendado pelas duas; 20 em cima e embaixo é escolha do Entretramas. */
export const paginaDoPerfil = (pg: Pagina, w: number, h: number): Pagina => ({ ...pg, largura: w, altura: h, esq: 25, dir: 20, sup: 20, inf: 20, espelhadas: true })
export const usar = (id: PlataformaId, papel = PERFIS[id].papelPadrao, cor: CorMiolo = 'pb'): PerfilUsado => ({ id, versao: PERFIS[id].versao, papel, cor })

/** Quantas páginas a gráfica imprime de fato: as que faltam para fechar o caderno entram em branco no fim. */
export const fisicas = (p: PerfilImpressao, total: number) => Math.ceil(total / p.paginas.multiplo) * p.paginas.multiplo

export interface Item { id: string; titulo: string; estado: 'ok' | 'alerta' | 'erro'; texto: string }
export const maiusc = (t: string) => t[0].toUpperCase() + t.slice(1)
const cm = (mm: number) => String(Math.round(mm * 10) / 100).replace('.', ',')
const mm = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',')
const faixa = ([a, b]: [number, number]) => (a === b ? `${cm(a)} cm` : `${cm(a)} a ${cm(b)} cm`)
export const listaPaginas = (v: number[]) => (v.length === 1 ? 'na página ' : 'nas páginas ') + v.slice(0, 6).join(', ') + (v.length > 6 ? ` e mais ${v.length - 6}` : '')

/** O que se sabe só pelo livro, sem gerar o arquivo. */
export function conferirPerfil(p: PerfilImpressao, u: PerfilUsado, pg: Pagina, total: number | null): Item[] {
  const out: Item[] = [], poe = (id: string, titulo: string, estado: Item['estado'], texto: string) => out.push({ id, titulo, estado, texto })
  const { largura: w, altura: h } = pg
  if (aceitaTamanho(p, w, h)) poe('tamanho', 'Tamanho da página', 'ok', `${cm(w)} × ${cm(h)} cm${formatoDe(p, w, h) ? '' : ', tamanho personalizado'}.`)
  else poe('tamanho', 'Tamanho da página', 'erro', `${maiusc(p.o)} não imprime ${cm(w)} × ${cm(h)} cm. ${p.livre ? `Use de ${cm(p.livre.wMin)} × ${cm(p.livre.hMin)} a ${cm(p.livre.wMax)} × ${cm(p.livre.hMax)} cm.` : `Escolha ${p.formatos.map(f => f.nome).join('; ')}.`}`)

  const papel = p.papeis.find(x => x.id === u.papel)
  if (papelValido(p, w, h, u.cor, u.papel)) poe('papel', 'Papel e cor', 'ok', `${papel!.nome}, ${u.cor === 'pb' ? 'preto e branco' : 'colorido'}. Escolha o mesmo no portal.`)
  else poe('papel', 'Papel e cor', 'erro', papel ? `${papel.nome} não está entre as opções ${p.de} para miolo ${u.cor === 'pb' ? 'em preto e branco' : 'colorido'} neste tamanho. Escolha outro papel ou outra cor.` : 'Escolha o papel do miolo.')

  if (total !== null) {
    const { min, max } = p.paginas, n = fisicas(p, total)
    if (total < min || total > max) poe('paginas', 'Número de páginas', 'erro', `O miolo tem ${total} páginas, e ${p.o} aceita de ${min} a ${max.toLocaleString('pt-BR')}. ${total < min ? 'Acrescente conteúdo ou páginas iniciais.' : 'Diminua a letra ou as margens, use um tamanho maior ou divida em volumes.'}`)
    else poe('paginas', 'Número de páginas', 'ok', `${total} páginas${n !== total ? `, impressas como ${n}: ${p.o} completa o caderno com ${n - total} em branco no fim. O seu arquivo não muda` : ''}.`)
    if (total >= min && total < p.lombada.desde) poe('acabamento', 'Acabamento', 'alerta', p.lombada.texto)
  }

  const dentro = pg.espelhadas ? pg.esq : Math.min(pg.esq, pg.dir), fora = pg.espelhadas ? pg.dir : Math.min(pg.esq, pg.dir), falta: string[] = []
  if (dentro < p.interna[0]) falta.push(`a interna está com ${cm(dentro)} cm (recomendado: ${faixa(p.interna)})`)
  if (fora < p.externa[0]) falta.push(`a externa está com ${cm(fora)} cm (recomendado: ${faixa(p.externa)})`)
  if (!pg.espelhadas) falta.push('elas não estão espelhadas, e nas páginas pares a margem da lombada fica do lado errado')
  const menor = Math.min(pg.sup, pg.inf)
  if (menor < 10) falta.push(`há ${cm(menor)} cm em cima ou embaixo, pouco para o corte`)
  poe('margens', 'Margens', falta.length ? 'alerta' : 'ok', falta.length ? `As margens fogem do recomendado: ${falta.join('; ')}. Dá para enviar assim, mas confira a prova.` : `Interna ${cm(pg.esq)} cm, externa ${cm(pg.dir)} cm, espelhadas.`)
  return out
}

/** O que o gerador de PDF viu enquanto desenhava, por página do arquivo. */
export interface ArteVista {
  /** fundo ou figura que chega à linha de corte */
  borda: number[]
  /** arte girada que encosta na borda: não dá para esticá-la até a sangria com segurança */
  giradas: number[]
  /** texto ou figura a menos de 5 mm do corte, sem chegar a ele */
  perto: number[]
  /** texto cortado pela borda da folha */
  cortado: number[]
  /** páginas com alguma cor que não é cinza */
  cor: number[]
  /** páginas de fundo escuro */
  escuras: number[]
  /** figuras com pouca resolução */
  baixas: { pagina: number; dpi: number }[]
}

/** Reabre o PDF pronto e confere, item a item, o que a plataforma pede do arquivo. */
export async function conferirArquivo(bytes: Uint8Array, p: PerfilImpressao, o: { w: number; h: number; sangria: number; paginas?: number }): Promise<Item[]> {
  const { PDFDocument, PDFDict, PDFName } = await import('pdf-lib')
  const out: Item[] = [], poe = (id: string, titulo: string, estado: Item['estado'], texto: string) => out.push({ id, titulo, estado, texto })
  const doc = await PDFDocument.load(bytes, { updateMetadata: false, ignoreEncryption: true }).catch(() => null)
  if (!doc) { poe('abre', 'Arquivo', 'erro', 'O PDF não abre. Exporte de novo.'); return out }
  if (doc.isEncrypted) { poe('senha', 'Senha', 'erro', `O arquivo está protegido por senha, e ${p.o} não aceita. Gere o PDF sem proteção.`); return out }
  poe('senha', 'Senha', 'ok', 'Sem senha.')

  const MM = 72 / 25.4, W = o.w + o.sangria * 2, H = o.h + o.sangria * 2, igual = (a: number, b: number) => Math.abs(a - b) < 0.1
  const pags = doc.getPages(), m = pags.map(x => { const b = x.getMediaBox(), t = x.getTrimBox(), g = x.getRotation().angle % 180 !== 0; return { w: (g ? b.height : b.width) / MM, h: (g ? b.width : b.height) / MM, tw: (g ? t.height : t.width) / MM, th: (g ? t.width : t.height) / MM } })
  const quais = (f: (x: (typeof m)[number]) => boolean) => m.flatMap((x, i) => (f(x) ? [i + 1] : []))
  const duplas = quais(x => igual(x.w, W * 2) && igual(x.h, H)), erradas = quais(x => !igual(x.w, W) || !igual(x.h, H)), corte = quais(x => !igual(x.tw, o.w) || !igual(x.th, o.h))
  if (duplas.length) poe('medida', 'Medida do arquivo', 'erro', `Há duas páginas juntas numa só ${listaPaginas(duplas)}. O arquivo precisa ter uma página por folha.`)
  else if (erradas.length) { const e = m[erradas[0] - 1]; poe('medida', 'Medida do arquivo', 'erro', `${erradas.length === m.length ? 'As páginas têm' : 'As páginas não são todas iguais: há'} ${mm(e.w)} × ${mm(e.h)} mm ${listaPaginas(erradas)}, e o esperado é ${mm(W)} × ${mm(H)} mm.`) }
  else if (corte.length) poe('medida', 'Medida do arquivo', 'erro', `A linha de corte não está em ${mm(o.w)} × ${mm(o.h)} mm ${listaPaginas(corte)}.`)
  else poe('medida', 'Medida do arquivo', 'ok', `Todas as páginas com ${mm(W)} × ${mm(H)} mm${o.sangria ? `, corte em ${mm(o.w)} × ${mm(o.h)} mm` : ''}, uma por folha, sem marcas de corte.`)

  const n = pags.length
  if (o.paginas !== undefined && n !== o.paginas) poe('contagem', 'Páginas do arquivo', 'erro', `O arquivo saiu com ${n} páginas, e a diagramação tem ${o.paginas}. Exporte de novo.`)
  else if (n < p.paginas.min || n > p.paginas.max) poe('contagem', 'Páginas do arquivo', 'erro', `O arquivo tem ${n} páginas, e ${p.o} aceita de ${p.paginas.min} a ${p.paginas.max.toLocaleString('pt-BR')}.`)

  const soltas = new Set<string>()
  for (const [, obj] of doc.context.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFDict) || String(obj.get(PDFName.of('Type'))) !== '/Font') continue
    const sub = String(obj.get(PDFName.of('Subtype')))
    if (sub === '/Type0' || sub === '/Type3') continue // a primeira aponta para a que tem os desenhos; a segunda os traz nela mesma
    const d = obj.lookup(PDFName.of('FontDescriptor'))
    if (!(d instanceof PDFDict) || !['FontFile', 'FontFile2', 'FontFile3'].some(k => d.get(PDFName.of(k)))) soltas.add(String(obj.get(PDFName.of('BaseFont')) ?? '/sem nome').slice(1))
  }
  poe('fontes', 'Fontes', soltas.size ? 'erro' : 'ok', soltas.size ? `Não ${soltas.size === 1 ? 'está' : 'estão'} dentro do arquivo: ${[...soltas].join(', ')}. Troque a fonte ou aponte o arquivo dela.` : 'Todas dentro do arquivo.')

  const mb = bytes.length / 1048576, txt = mb < 0.1 ? 'menos de 0,1' : mb.toFixed(1).replace('.', ',')
  poe('peso', 'Tamanho do arquivo', mb >= p.megabytes ? 'erro' : mb > p.megabytes * 0.9 ? 'alerta' : 'ok', `${txt} MB, de até ${p.megabytes} MB${mb >= p.megabytes ? `: ${p.o} não aceita. Reduza as imagens do miolo` : mb > p.megabytes * 0.9 ? ': está perto do limite' : ''}.`)
  return out
}

/** O que a arte pede: sangria, margem de segurança, cor e resolução. */
export function conferirArte(p: PerfilImpressao, u: PerfilUsado, a: ArteVista, total: number): Item[] {
  const out: Item[] = [], poe = (id: string, titulo: string, estado: Item['estado'], texto: string) => out.push({ id, titulo, estado, texto })
  if (!a.borda.length && !a.giradas.length) poe('sangria', 'Sangria', 'ok', 'Nenhuma arte chega à borda: o arquivo vai sem sangria.')
  else if (p.sangria === null) poe('sangria', 'Sangria', 'erro', `Há fundo ou figura até a borda ${listaPaginas([...new Set([...a.borda, ...a.giradas])].sort((x, y) => x - y))}. ${maiusc(p.o)} não publica medida de sangria, e sem ela o corte pode deixar um filete branco. Afaste a arte da borda, tire a cor de fundo, ou escolha “Outra gráfica” e combine com ela.`)
  else if (a.giradas.length) poe('sangria', 'Sangria', 'erro', `Uma figura girada encosta na borda ${listaPaginas(a.giradas)}, e não dá para completar a sangria dela sozinha. Aumente-a até passar ${p.sangria} mm da folha ou afaste-a da borda.`)
  else poe('sangria', 'Sangria', 'ok', `Há arte até a borda ${listaPaginas(a.borda)}: o arquivo inteiro ganhou ${p.sangria} mm de cada lado, e a arte vai até o fim deles.`)

  if (a.cortado.length) poe('seguranca', 'Margem de segurança', 'erro', `Há texto passando da borda da folha ${listaPaginas(a.cortado)}: ele sairia cortado. Traga-o para dentro.`)
  else if (a.perto.length) poe('seguranca', 'Margem de segurança', 'alerta', `Há texto ou figura a menos de ${SEGURANCA_MM} mm do corte ${listaPaginas(a.perto)}: um corte um pouco torto pode pegar.`)
  else poe('seguranca', 'Margem de segurança', 'ok', `Texto e figuras a mais de ${SEGURANCA_MM} mm do corte.`)

  if (u.cor === 'pb' && a.cor.length) poe('cor', 'Cor', 'alerta', `O miolo é preto e branco, mas há cor ${listaPaginas(a.cor)}. Nada foi convertido: ${p.id === 'uiclap' ? 'a UICLAP pede as figuras em tons de cinza, ou o livro inteiro como colorido' : 'elas saem em tons de cinza no papel, e o resultado pode decepcionar'}.`)
  else if (u.cor === 'cor' && !a.cor.length) poe('cor', 'Cor', 'alerta', 'O miolo foi marcado como colorido, mas não há cor em nenhuma página: em preto e branco custa menos.')
  if (u.cor === 'pb' && p.escuras && a.escuras.length > total * p.escuras) poe('escuras', 'Fundo escuro', 'alerta', `${a.escuras.length} de ${total} páginas têm fundo escuro. A UICLAP limita isso a ${p.escuras * 100}% das páginas no miolo em preto e branco, e pode recusar a produção.`)
  if (a.baixas.length) poe('imagens', 'Nitidez das imagens', 'alerta', `${a.baixas.length === 1 ? 'Uma imagem tem' : `${a.baixas.length} imagens têm`} pouca resolução ${listaPaginas([...new Set(a.baixas.map(x => x.pagina))])} (a menor, ${Math.min(...a.baixas.map(x => x.dpi))} dpi; o ideal é 300). Podem sair borradas.`)
  return out
}
export const veredito = (v: Item[]) => (v.some(i => i.estado === 'erro') ? 'erro' : v.some(i => i.estado === 'alerta') ? 'alerta' : 'ok')

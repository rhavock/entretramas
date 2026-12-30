// Diagramação do miolo: modelos editoriais prontos, conferência antes de exportar e checagem do EPUB gerado.
import { ESPACOS_CORPO, RECUO_MAX } from './corpo'
import JSZip from 'jszip'
import type { DestinoMiolo, Livro, ModeloMiolo, Pagina, Peca } from './types'
import { arteDoAutor, caixaIlus, completar, ilusDe, nomeFonte, paginaDe, PX_MM, ENTRE_WORD } from './pagina'
import { medirLivro, montar, PECAS, type Medida } from './medir'
import { LETRA_MINIMA, margemDoMapa, menorLetra, temAtualizacao } from './mapaPagina'
import { EMBUTIDAS } from './pdf'
import { conferirPerfil, perfilDe } from './perfisImpressao'

export const DESTINOS: Record<DestinoMiolo, { nome: string; dica: string }> = {
  impresso: { nome: 'Livro impresso', dica: 'PDF do miolo para gráfica ou KDP' },
  digital: { nome: 'E-book', dica: 'EPUB fluido para leitores digitais' },
  ambos: { nome: 'Os dois', dica: 'PDF para imprimir e EPUB para ler na tela' },
}

type Parcial = Omit<Partial<Pagina>, 'abertura' | 'num' | 'cabecalho'> & { abertura: Partial<Pagina['abertura']>; num: Partial<Pagina['num']>; cabecalho: Pagina['cabecalho'] }
export const MODELOS: Record<ModeloMiolo, { nome: string; para: string; resumo: string; pagina: Parcial; pecas: Peca[] }> = {
  romance: {
    nome: 'Romance e ficção', para: 'Romance, terror, suspense, fantasia, ficção científica',
    resumo: '14 × 21 cm, Literata 11, texto corrido com recuo, “Capítulo N” e título com respiro, autor e título no cabeçalho.',
    pagina: {
      largura: 140, altura: 210, sup: 20, inf: 22, esq: 20, dir: 15, espelhadas: true,
      fonte: 'Literata', tamanho: 11, entre: 1.45, recuo: 0.6, antes: 0, depois: 0, capNova: true, impar: false, viuvas: true,
      cabecalho: { ativo: true, par: 'autor', impar: 'titulo' },
      abertura: { altura: 'terco', numero: true },
      num: { ativa: true, onde: 'rodape', alinha: 'centro', inicio: 1, contar: true, romanos: false },
    },
    pecas: ['rosto'],
  },
  contos: {
    nome: 'Contos e crônicas', para: 'Contos, crônicas e antologias',
    resumo: '14 × 21 cm, Literata 11, cada texto abre em página nova com o título no alto; título do livro e do conto no cabeçalho; sumário.',
    pagina: {
      largura: 140, altura: 210, sup: 20, inf: 22, esq: 20, dir: 15, espelhadas: true,
      fonte: 'Literata', tamanho: 11, entre: 1.45, recuo: 0.6, antes: 0, depois: 0, capNova: true, impar: false, viuvas: true,
      cabecalho: { ativo: true, par: 'titulo', impar: 'capitulo' },
      abertura: { altura: 'alto', numero: false },
      num: { ativa: true, onde: 'rodape', alinha: 'centro', inicio: 1, contar: true, romanos: false },
    },
    pecas: ['rosto', 'sumario'],
  },
  poesia: {
    nome: 'Poesia', para: 'Poemas, haicais, cordel e prosa poética',
    resumo: '14 × 21 cm, EB Garamond 11,5, um poema por página, com o título no alto. Cada linha é um verso: à esquerda, sem recuo e com os espaços que você digitou; o verso que não cabe dobra recolhido. A estrofe não se parte entre duas páginas. Sem cabeçalho; sumário com os poemas.',
    pagina: {
      largura: 140, altura: 210, sup: 22, inf: 24, esq: 24, dir: 16, espelhadas: true,
      fonte: 'EB Garamond', tamanho: 11.5, entre: 1.5, recuo: 0, antes: 0, depois: 0, capNova: true, impar: false, viuvas: true, hifenizar: false, versos: true,
      cabecalho: { ativo: false, par: 'titulo', impar: 'capitulo' },
      abertura: { altura: 'alto', numero: false, capitular: 0 },
      num: { ativa: true, onde: 'rodape', alinha: 'fora', inicio: 1, contar: true, romanos: false },
    },
    pecas: ['rosto', 'sumario'],
  },
  naoficcao: {
    nome: 'Não ficção', para: 'Ensaio, biografia, guia e outros livros de texto',
    resumo: '16 × 23 cm, EB Garamond 11,5, parágrafos separados por espaço, capítulos em página ímpar, título do livro e do capítulo no cabeçalho; sumário e páginas iniciais em romanos.',
    pagina: {
      largura: 160, altura: 230, sup: 22, inf: 24, esq: 22, dir: 18, espelhadas: true,
      fonte: 'EB Garamond', tamanho: 11.5, entre: 1.4, recuo: 0, antes: 0, depois: 6, capNova: true, impar: true, viuvas: true,
      cabecalho: { ativo: true, par: 'titulo', impar: 'capitulo' },
      abertura: { altura: 'alto', numero: true },
      num: { ativa: true, onde: 'rodape', alinha: 'fora', inicio: 1, contar: true, romanos: true },
    },
    pecas: ['rosto', 'sumario'],
  },
  edital: {
    nome: 'Edital, concurso ou trabalho', para: 'Texto no formato pedido por editais, concursos literários e trabalhos acadêmicos',
    resumo: 'A4, margens de 3 cm nas laterais e 2,5 cm em cima e embaixo, Times New Roman 12, entrelinha 1,5, recuo de 1,25 cm em todos os parágrafos, título na mesma fonte e tamanho do texto, sem emblema, sem cabeçalho e sem folha de rosto. Confira com o seu edital e ajuste o que for diferente no modo avançado.',
    pagina: {
      largura: 210, altura: 297, sup: 25, inf: 25, esq: 30, dir: 30, espelhadas: false,
      fonte: 'Times New Roman', tamanho: 12, entre: 1.5 * ENTRE_WORD, recuo: 1.25, recuoTodos: true, tituloFonte: 'texto', tituloTamanho: 12,
      antes: 0, depois: 0, capNova: true, impar: false, viuvas: false, hifenizar: false,
      cabecalho: { ativo: false, par: 'autor', impar: 'titulo' },
      abertura: { altura: 'alto', numero: false, capitular: 0, ornamento: 'nenhum' },
      num: { ativa: true, onde: 'rodape', alinha: 'centro', inicio: 1, contar: true, romanos: false },
    },
    pecas: [],
  },
}

/** A página do modelo, guardando do livro o que é gosto do autor: o emblema e o separador de cena. */
export function paginaDoModelo(l: Livro, m: ModeloMiolo): Pagina {
  const atual = paginaDe(l), p = MODELOS[m].pagina
  // o recuo automático segue ligado ou desligado, como o autor deixou, e toma do modelo o recuo e o espaço
  const corpo = {
    corpoAuto: atual.corpoAuto, corpoAlinha: atual.corpoAlinha, corpoSemPrimeiro: atual.corpoSemPrimeiro,
    corpoRecuo: p.versos ? atual.corpoRecuo : Math.min(RECUO_MAX, p.recuo ?? atual.corpoRecuo),
    corpoEspaco: ESPACOS_CORPO.includes(p.depois ?? -1) ? p.depois! : atual.corpoEspaco,
  }
  return completar({ ...p, ...corpo, abertura: { ...atual.abertura, ...p.abertura }, num: { ...atual.num, ...p.num } } as Partial<Pagina>)
}

// ---------- conferência ----------
export interface Achado { nivel: 'erro' | 'aviso' | 'info'; texto: string }
const cm = (mm: number) => String(Math.round(mm) / 10).replace('.', ',') + ' cm'

function tamanhoImagem(src: string): Promise<{ w: number; h: number } | null> {
  return new Promise(ok => { const i = new Image(); i.onload = () => ok({ w: i.naturalWidth, h: i.naturalHeight }); i.onerror = () => ok(null); i.src = src })
}

/** O que precisa de atenção antes de exportar. Erros impedem um bom resultado; avisos pedem só uma olhada. */
/** Tamanhos de livro de capa comum que a Amazon KDP oferece, em mm (largura × altura). */
export const TAMANHOS_KDP: [number, number][] = [[127, 203.2], [128.5, 198.4], [133.4, 203.2], [139.7, 215.9], [152.4, 228.6], [156, 233.9], [169.9, 244.1], [177.8, 254], [189, 246.1], [190.5, 235], [203.2, 254], [209.6, 279.4], [210, 297], [215.9, 279.4]]
/** Margem mínima do lado da lombada no KDP, em mm, conforme o número de páginas. */
export const lombadaKdp = (paginas: number) => (paginas <= 150 ? 9.6 : paginas <= 300 ? 12.7 : paginas <= 500 ? 15.9 : paginas <= 700 ? 19.1 : 22.3)

/** Regras do miolo de capa comum da Amazon KDP (sem sangria): tamanho, número de páginas e margens. */
function conferirKdp(pg: Pagina, medida: Medida | null, erro: (t: string) => void, aviso: (t: string) => void, info: (t: string) => void) {
  const pol = (mm: number) => String(Math.round(mm / 25.4 * 100) / 100).replace('.', ',')
  if (pg.largura < 101.6 || pg.largura > 215.9 || pg.altura < 152.4 || pg.altura > 296.9) erro(`KDP: a página de ${cm(pg.largura)} × ${cm(pg.altura)} está fora do que a Amazon imprime (largura de 10,16 a 21,59 cm; altura de 15,24 a 29,69 cm).`)
  else if (!TAMANHOS_KDP.some(([l, a]) => Math.abs(l - pg.largura) <= 0.6 && Math.abs(a - pg.altura) <= 0.6)) aviso(`KDP: ${cm(pg.largura)} × ${cm(pg.altura)} não é um dos tamanhos padrão da Amazon. Ela aceita como tamanho personalizado, mas a distribuição expandida exige tamanho padrão (por exemplo 14 × 21,6 cm ou 15,2 × 22,9 cm).`)
  const fora = Math.min(pg.sup, pg.inf, pg.espelhadas ? pg.dir : Math.min(pg.esq, pg.dir))
  if (fora < 6.4) erro(`KDP: as margens de cima, de baixo e de fora precisam de pelo menos 0,64 cm (0,25 pol); a menor está com ${cm(fora)}.`)
  if (medida) {
    if (medida.total < 24) erro(`KDP: o miolo tem ${medida.total} páginas, e a Amazon só imprime livros de capa comum com 24 ou mais.`)
    if (medida.total > 828) erro(`KDP: o miolo tem ${medida.total} páginas, acima do máximo de 828 da Amazon.`)
    const interna = pg.espelhadas ? pg.esq : Math.min(pg.esq, pg.dir), minima = lombadaKdp(medida.total)
    if (interna < minima) erro(`KDP: com ${medida.total} páginas, a margem do lado da lombada precisa de pelo menos ${cm(minima)} (${pol(minima)} pol); está com ${cm(interna)}.`)
    if (!pg.espelhadas && pg.esq !== pg.dir) aviso('KDP: a Amazon mede a margem da lombada em toda página. Sem “Margens espelhadas”, as páginas pares ficam com a margem menor do lado da lombada.')
  }
  info('KDP: envie o PDF comum do miolo, sem marcas de corte. Use a opção PDF/X-4 só se a Amazon pedir, e a capa em arquivo separado, pela aba Capa (PDF para KDP).')
}

export async function conferir(livro: Livro, medida: Medida | null, destino: DestinoMiolo): Promise<Achado[]> {
  const pg = paginaDe(livro), a: Achado[] = []
  const erro = (texto: string) => a.push({ nivel: 'erro', texto }), aviso = (texto: string) => a.push({ nivel: 'aviso', texto }), info = (texto: string) => a.push({ nivel: 'info', texto })
  const impresso = destino !== 'digital', digital = destino !== 'impresso'
  const docs = livro.capitulos.map(c => new DOMParser().parseFromString(c.html, 'text/html'))
  const nome = (i: number) => `“${livro.capitulos[i].titulo || 'Sem título'}”`

  // ----- o que vale para os dois destinos -----
  if (!livro.capitulos.some(c => !c.avulsa)) erro('O livro ainda não tem capítulos.')
  livro.capitulos.forEach((c, i) => {
    if (!c.avulsa && !c.titulo.trim()) erro(`O ${i + 1}º item da lista de capítulos está sem título: ele aparece vazio no sumário.`)
    if (!c.avulsa && !docs[i].body.textContent?.trim() && !docs[i].querySelector('img')) aviso(`O capítulo ${nome(i)} está vazio.`)
  })
  livro.capitulos.forEach((c, i) => { if (c.mapa && temAtualizacao(c.mapa, livro.mapas?.find(m => m.id === c.mapa!.de))) aviso(`O mapa original de ${nome(i)} mudou depois que a página foi feita. Para levar as mudanças, use “Atualizar” na página, no Manuscrito.`) })
  if (!livro.autor.trim()) aviso('O livro está sem nome de autor (ele vai na folha de rosto, no cabeçalho e nos dados do e-book). Preencha em Minhas Obras, em Editar.')
  // links
  docs.forEach((d, i) => {
    for (const l of d.querySelectorAll('a')) {
      const h = (l.getAttribute('href') ?? '').trim()
      if (!h || h === '#') erro(`Em ${nome(i)}, o link “${(l.textContent ?? '').slice(0, 40)}” não leva a lugar nenhum.`)
      else if (h.startsWith('#') && !docs.some(x => x.getElementById(h.slice(1)))) erro(`Em ${nome(i)}, o link “${(l.textContent ?? '').slice(0, 40)}” aponta para um ponto do livro que não existe.`)
      else if (!/^(#|https?:|mailto:)/i.test(h)) aviso(`Em ${nome(i)}, o link “${(l.textContent ?? '').slice(0, 40)}” tem um endereço incomum (${h.slice(0, 40)}).`)
    }
  })

  // ----- livro impresso -----
  const perfil = perfilDe(livro)
  if (perfil) for (const i of conferirPerfil(perfil.p, perfil.u, pg, medida?.total ?? null)) (i.estado === 'erro' ? erro : i.estado === 'alerta' ? aviso : info)(`${perfil.p.nome}: ${i.texto}`)
  if (impresso && !perfil && livro.diagrama?.kdp) conferirKdp(pg, medida, erro, aviso, info)
  if (impresso) {
    const menor = Math.min(pg.sup, pg.inf, pg.esq, pg.dir)
    if (menor < 10) erro(`Há margem de ${cm(menor)}: o texto fica fora da área segura. Gráficas pedem pelo menos 1 cm (o KDP, 0,64 cm nas externas).`)
    else if (menor < 12.7) aviso(`A menor margem tem ${cm(menor)}. Funciona, mas 1,3 cm ou mais dá folga para o corte.`)
    if (medida) {
      const interna = pg.espelhadas ? pg.esq : Math.min(pg.esq, pg.dir)
      const minima = medida.total > 600 ? 22 : medida.total > 400 ? 19 : medida.total > 150 ? 16 : 12.7
      if (interna < minima) aviso(`Com ${medida.total} páginas, a margem do lado da lombada deveria ter pelo menos ${cm(minima)} (está com ${cm(interna)}): a encadernação esconde parte dela.`)
      if (!pg.espelhadas && pg.esq !== pg.dir) aviso('As margens esquerda e direita são diferentes, mas não estão espelhadas: nas páginas pares, a margem maior fica do lado de fora. Ligue “Margens espelhadas”.')
      if (medida.total < 24 && !perfil && !livro.diagrama?.kdp) aviso(`O miolo tem ${medida.total} páginas; o KDP só imprime livros com 24 ou mais.`)
      const primeiro = livro.capitulos.findIndex(c => !c.avulsa)
      const antes = primeiro > 0 ? medida.caps[primeiro].pagina - 1 : 0
      if (pg.num.ativa && primeiro > 0 && pg.num.ocultas !== antes) aviso(`O texto começa na página ${antes + 1} do arquivo, mas ${pg.num.ocultas} ${pg.num.ocultas === 1 ? 'página inicial está' : 'páginas iniciais estão'} marcada${pg.num.ocultas === 1 ? '' : 's'} ${pg.num.romanos ? 'para romanos' : 'como sem número'}. Para a numeração começar junto com o texto, use ${antes}.`)
      if (medida.caps.some(c => c.branca)) info(`${medida.caps.filter(c => c.branca).length} páginas ficam em branco de propósito, para os capítulos abrirem em página ímpar${livro.capitulos.some(c => c.mapa?.modelo === 'dupla') ? ' e os mapas de página dupla, em página par' : ''}.`)
    }
    if (pg.cabecalho.ativo && [pg.cabecalho.par, pg.cabecalho.impar].includes('autor') && !livro.autor.trim()) erro('O cabeçalho pede o nome do autor, mas o livro está sem autor.')
    // fontes que não vão embutidas
    const usadas = new Set([pg.fonte])
    for (const c of livro.capitulos) for (const m of c.html.matchAll(/font-family:\s*([^;"]+)/g)) usadas.add(nomeFonte(m[1].replace(/&quot;/g, '"')))
    const fora = [...usadas].filter(f => f && !EMBUTIDAS[f.toLowerCase()])
    if (fora.length) aviso(`${fora.length === 1 ? 'A fonte' : 'As fontes'} ${fora.join(', ')} não ${fora.length === 1 ? 'vai embutida' : 'vão embutidas'} no PDF: o texto sai em Times, Helvetica ou Courier e as quebras podem mudar um pouco. Literata, EB Garamond e Cormorant Garamond vão embutidas e saem idênticas à prévia.`)
    // imagens
    const larguraUtil = (pg.largura - pg.esq - pg.dir) * PX_MM
    for (let i = 0; i < docs.length; i++) for (const im of docs[i].querySelectorAll('img')) {
      const src = im.getAttribute('src') ?? ''
      const t = await tamanhoImagem(src)
      if (!t) { erro(`Em ${nome(i)}, há uma imagem que não abre.`); continue }
      const dpi = Math.round(t.w / (Math.min(t.w, larguraUtil) / 96))
      if (dpi < 200) aviso(`Em ${nome(i)}, uma imagem de ${t.w} × ${t.h} px sai com ${dpi} dpi: pode ficar sem nitidez no papel (o ideal é 300).`)
    }
    for (const [i, c] of livro.capitulos.entries()) {
      const m = arteDoAutor(ilusDe(pg, c)?.arte ?? ''), cx = m && caixaIlus(pg, c), dpi = m && cx ? Math.round(m.w / (cx.w / 96)) : 300
      if (dpi < 200) aviso(`Em ${nome(i)}, a ilustração de abertura sai com ${dpi} dpi: pode ficar sem nitidez no papel (o ideal é 300). Diminua a largura ou envie uma imagem maior.`)
    }
    // páginas de mapa
    for (const [i, c] of livro.capitulos.entries()) if (c.mapa) {
      const pt = menorLetra(c.mapa, pg, livro)
      if (pt !== null && pt < LETRA_MINIMA) aviso(`Em ${nome(i)}, os menores nomes do mapa saem com ${pt.toFixed(1).replace('.', ',')} pt: podem ficar difíceis de ler no papel. Deite o mapa, use a página dupla ou aumente a escala.`)
      if (!perfil && margemDoMapa(c.mapa, livro) === 0) info(`${nome(i)} vai até a borda da folha: exporte com sangria, para o corte não deixar um filete branco.`)
    }
    // títulos de capítulo que não cabem na linha
    const { folha, desmontar } = montar({ id: '-', titulo: '', html: '<p></p>' }, pg, 1)
    try {
      const t = folha.querySelector<HTMLElement>('.titulo-cap')
      if (t) livro.capitulos.forEach((c, i) => { if (c.avulsa) return; t.textContent = c.titulo; if (t.scrollWidth > t.clientWidth + 1) erro(`O título do capítulo ${nome(i)} não cabe na largura da página e sai cortado. Encurte-o ou reduza as margens.`) })
    } finally { desmontar() }
    // versos que não cabem em uma linha: não é defeito, mas o poeta quer saber
    if (pg.versos) {
      let dobram = 0, onde = ''
      for (const c of livro.capitulos) {
        if (c.avulsa) continue
        const m = montar(c, pg, 1)
        try {
          for (const p of m.raiz.querySelectorAll<HTMLElement>(':scope > p[data-verso]')) {
            if (p.querySelector('br')) continue
            const r = document.createRange(); r.selectNodeContents(p)
            const topos = [...r.getClientRects()].filter(x => x.width > 0).map(x => x.top)
            if (topos.length && Math.max(...topos) - Math.min(...topos) > parseFloat(getComputedStyle(p).fontSize)) { dobram++; onde ||= `“${(p.textContent ?? '').trim().slice(0, 40)}…”, em “${c.titulo || 'Sem título'}”` }
          }
        } finally { m.desmontar() }
      }
      if (dobram) info(`${dobram === 1 ? 'Um verso não cabe' : `${dobram} versos não cabem`} na largura da linha e ${dobram === 1 ? 'dobra' : 'dobram'} com recuo (${dobram === 1 ? '' : 'o primeiro: '}${onde}). Para evitar, diminua as margens ou o corpo da letra no modo avançado.`)
    }
    // tabelas mais largas que a coluna
    docs.forEach((d, i) => { if (d.querySelector('div[data-tabela]')) info(`${nome(i)} tem tabela vinda do Word: confira na prévia se ela cabe na largura do texto.`) })
    if (!perfil) info('O PDF sai em RGB e não é PDF/X: se a gráfica exigir esse padrão, peça a conversão a ela.')
  }

  // ----- e-book -----
  if (digital) {
    if (!livro.capa) aviso('O livro ainda não tem capa: o e-book sai sem imagem de capa. Crie uma na aba Capa.')
    const semAlt = docs.reduce((n, d) => n + [...d.querySelectorAll('img')].filter(im => !im.getAttribute('alt')?.trim()).length, 0)
    if (semAlt) aviso(`${semAlt} ${semAlt === 1 ? 'imagem está' : 'imagens estão'} sem texto alternativo: leitores de tela não conseguem descrevê-la${semAlt === 1 ? '' : 's'}.`)
    info('No e-book o texto é fluido: tamanho da página, margens, cabeçalhos e números de página não se aplicam; quem lê escolhe a fonte e o tamanho.')
    info('Kindle: envie o EPUB pelo KDP ou pelo Send to Kindle, que o convertem. Na conversão, a fonte do livro costuma ser trocada pela do aparelho.')
  }
  return a
}

/** Confere a estrutura de um EPUB: arquivos obrigatórios, tudo o que o índice cita existe, páginas bem formadas, imagens e links internos resolvem. */
export async function validarEpub(blob: Blob): Promise<string[]> {
  const erros: string[] = []
  const zip = await JSZip.loadAsync(blob)
  const nomes = Object.keys(zip.files)
  if (nomes[0] !== 'mimetype' || (await zip.file('mimetype')!.async('string')) !== 'application/epub+zip') erros.push('o arquivo “mimetype” não é o primeiro ou tem conteúdo errado')
  const xmlDe = async (caminho: string) => {
    const f = zip.file(caminho)
    if (!f) { erros.push(`falta o arquivo ${caminho}`); return null }
    const d = new DOMParser().parseFromString(await f.async('string'), 'application/xml')
    if (d.querySelector('parsererror')) { erros.push(`${caminho} não é XML bem formado`); return null }
    return d
  }
  const cont = await xmlDe('META-INF/container.xml')
  const opfCaminho = cont?.querySelector('rootfile')?.getAttribute('full-path')
  if (!opfCaminho) { erros.push('o container não aponta para o índice do livro'); return erros }
  const opf = await xmlDe(opfCaminho)
  if (!opf) return erros
  const base = opfCaminho.includes('/') ? opfCaminho.slice(0, opfCaminho.lastIndexOf('/') + 1) : ''
  for (const t of ['title', 'language', 'identifier']) if (!opf.getElementsByTagNameNS('http://purl.org/dc/elements/1.1/', t)[0]?.textContent?.trim()) erros.push(`falta o dado obrigatório “${t}”`)
  const itens = new Map<string, { href: string; tipo: string; props: string }>()
  for (const it of opf.querySelectorAll('manifest > item')) itens.set(it.getAttribute('id') ?? '', { href: it.getAttribute('href') ?? '', tipo: it.getAttribute('media-type') ?? '', props: it.getAttribute('properties') ?? '' })
  if (![...itens.values()].some(i => i.props.split(' ').includes('nav'))) erros.push('falta o sumário navegável (nav)')
  const espinha = [...opf.querySelectorAll('spine > itemref')].map(r => r.getAttribute('idref') ?? '')
  if (!espinha.length) erros.push('a ordem de leitura está vazia')
  for (const id of espinha) if (!itens.has(id)) erros.push(`a ordem de leitura cita “${id}”, que não está no índice`)
  for (const [, it] of itens) {
    if (!zip.file(base + it.href)) { erros.push(`o índice cita ${it.href}, que não está no arquivo`); continue }
    if (it.tipo !== 'application/xhtml+xml') continue
    const d = await xmlDe(base + it.href)
    if (!d) continue
    for (const el of d.querySelectorAll('img[src], a[href], link[href]')) {
      const alvo = (el.getAttribute('src') ?? el.getAttribute('href') ?? '').split('#')[0]
      if (!alvo || /^(https?:|mailto:|data:)/i.test(alvo)) continue
      if (!zip.file(base + decodeURIComponent(alvo))) erros.push(`${it.href} cita ${alvo}, que não está no arquivo`)
    }
  }
  return erros
}

export const NOME_PECA = (p: Peca) => PECAS[p].nome

type Medido = 'recuo' | 'antes' | 'depois' | 'entre'
const CSS_DE: Record<Medido, string> = { recuo: 'text-indent', antes: 'padding-top', depois: 'padding-bottom', entre: 'line-height' }
/** O que tem arranjo próprio e não segue o corpo do texto: verso, epígrafe, nota e o que o autor centralizou ou pôs à direita. */
const FORA_DO_CORPO = /\sdata-(verso|epigrafe|nota-fim|pag|indice-linha)\b|\sdata-alinha="(center|right)"/
const valorDe = (tag: string, a: Medido) => { const m = new RegExp(`\\sdata-${a}="([^"]*)"`).exec(tag); return m && m[1] !== '' && !isNaN(Number(m[1])) ? Number(m[1]) : null }
const paragrafos = (html: string) => (html.match(/<p\b[^>]*>/g) ?? []).filter(t => !FORA_DO_CORPO.test(t))
const corpoDe = (l: Livro) => l.capitulos.filter(c => !c.avulsa)

/**
 * O recuo gravado na maior parte dos parágrafos do livro; nulo quando a maior parte segue a página. O Word escreve o
 * recuo em cada parágrafo, até o zero: o valor que se repete no livro inteiro é o padrão do arquivo, não uma escolha.
 */
export function recuoComum(l: Livro): number | null {
  const conta = new Map<number | null, number>()
  for (const c of corpoDe(l)) for (const t of paragrafos(c.html)) { const v = valorDe(t, 'recuo'); conta.set(v, (conta.get(v) ?? 0) + 1) }
  return [...conta].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null
}

/** Quantos parágrafos dos capítulos têm recuo, entrelinha ou espaço próprios, diferentes dos da página: mexer nos campos dela não os muda. */
export function foraDaPagina(l: Livro): number {
  const pg = paginaDe(l)
  // com o recuo automático, só a entrelinha ainda depende do parágrafo
  const quais: Medido[] = pg.corpoAuto && !pg.versos ? ['entre'] : ['recuo', 'antes', 'depois', 'entre']
  let n = 0
  for (const c of corpoDe(l)) for (const t of paragrafos(c.html)) if (quais.some(a => { const v = valorDe(t, a); return v !== null && Math.abs(v - pg[a]) > 0.011 })) n++
  return n
}

/**
 * Tira dos parágrafos do corpo as medidas gravadas neles (pelo Tab, pela barra ou pelo Word de origem), para voltarem a
 * seguir a página. `recuos` são os valores de recuo que saem; `true` tira qualquer um. `espacos` leva também a entrelinha
 * e o espaço antes e depois ('entre', só a entrelinha). O texto não muda.
 */
export function soltarMedidas(html: string, recuos: number[] | true, espacos: boolean | 'entre'): string {
  if (!/data-(recuo|entre|antes|depois)=/.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  let mudou = false
  const tirar = (el: HTMLElement, a: Medido) => {
    if (!el.hasAttribute('data-' + a)) return
    el.removeAttribute('data-' + a); el.style.removeProperty(CSS_DE[a])
    if (!el.getAttribute('style')?.trim()) el.removeAttribute('style')
    mudou = true
  }
  for (const el of doc.body.querySelectorAll<HTMLElement>('p')) {
    const tag = (el.cloneNode(false) as HTMLElement).outerHTML
    if (FORA_DO_CORPO.test(tag)) continue
    const v = valorDe(tag, 'recuo')
    if (v !== null && (recuos === true || recuos.some(r => Math.abs(v - r) < 0.011))) tirar(el, 'recuo')
    if (espacos) for (const a of espacos === 'entre' ? ['entre'] as const : ['antes', 'depois', 'entre'] as const) tirar(el, a)
  }
  return mudou ? doc.body.innerHTML : html
}

/** Os textos em que uma diagramação mexeu, para o Desfazer devolver a formatação de cada parágrafo. */
export type Soltos = Map<string, { antes: string; depois: string }>
/** Muda a formatação dos capítulos do livro (as páginas avulsas ficam) e devolve o que mudou. */
export function soltarNoLivro(l: Livro, muda: (html: string) => string): Soltos {
  const r: Soltos = new Map()
  for (const c of corpoDe(l)) { const h = muda(c.html); if (h !== c.html) { r.set(c.id, { antes: c.html, depois: h }); c.html = h } }
  return r
}
const soLetras = (html: string) => html.replace(/<[^>]*>/g, '')
/** Devolve a formatação de antes aos capítulos cujo texto continua o mesmo. */
export function voltarSoltos(l: Livro, s: Soltos) {
  for (const c of l.capitulos) { const x = s.get(c.id); if (x && soLetras(c.html) === soLetras(x.depois)) c.html = x.antes }
}

/**
 * Prosa que vira verso: o texto vindo do Word traz o alinhamento e o recuo zero escritos em cada parágrafo, e eles
 * impediriam o verso longo de dobrar recolhido. Só na passagem para poesia: depois dela, justificar é dizer que é prosa.
 */
export function soltarParaVersos(html: string): string {
  if (!/data-(alinha="(justify|left)"|recuo="0")/.test(html)) return html
  const doc = new DOMParser().parseFromString(html, 'text/html')
  for (const el of doc.body.querySelectorAll<HTMLElement>(':scope > p:not([data-epigrafe], [data-nota-fim])')) {
    if (/^(justify|left)$/.test(el.getAttribute('data-alinha') ?? '')) { el.removeAttribute('data-alinha'); el.style.removeProperty('text-align') }
    if (Number(el.getAttribute('data-recuo') ?? NaN) === 0) { el.removeAttribute('data-recuo'); el.style.removeProperty('text-indent') }
    if (!el.getAttribute('style')?.trim()) el.removeAttribute('style')
  }
  return doc.body.innerHTML
}

/** A capa dentro do miolo: a folha de rosto pronta ou a página avulsa que o autor pôs no começo do livro. */
const ehCapa = (l: Livro, i: number) => l.capitulos[i].peca === 'rosto' || (i === 0 && !!l.capitulos[i].avulsa && !l.capitulos[i].peca)
export const temCapa = (l: Livro) => l.capitulos.some((_, i) => ehCapa(l, i))
/**
 * Uma cópia do livro sem a capa, só para exportar: o livro guardado não muda. A numeração é acertada para o texto
 * continuar com os mesmos números (as páginas iniciais sem número diminuem junto).
 */
export async function semCapa(livro: Livro): Promise<Livro> {
  if (!temCapa(livro)) return livro
  const pg = paginaDe(livro), m = await medirLivro(livro).catch(() => null)
  let fora = 0
  livro.capitulos.forEach((_, i) => { if (ehCapa(livro, i)) fora += m?.caps[i]?.paginas ?? 1 })
  return { ...livro, capitulos: livro.capitulos.filter((_, i) => !ehCapa(livro, i)), pagina: { ...pg, num: { ...pg.num, ocultas: Math.max(0, pg.num.ocultas - fora) } } }
}

// Estilos editoriais: conjuntos prontos de letra, espaço e abertura de capítulo, aplicados de uma vez ao livro inteiro.
//
// Um estilo só mexe na página do livro (`Livro.pagina`), que é onde os valores de verdade ficam guardados. O catálogo pode
// mudar depois: um livro já diagramado não relê o catálogo, e continua como estava. Antes de aplicar, o que havia é
// guardado em `Livro.estilo.antes`, para voltar atrás mesmo noutro dia e sem desfazer o que se escreveu desde então.
import { soltarParaVersos } from './diagramacao'
import { assinar } from './formato'
import { completar, paginaDe } from './pagina'
import { comFolha, perfilDe } from './perfisImpressao'
import type { Capitulo, EstiloAntes, Livro, MeuEstilo, Pagina, VisualPagina } from './types'

export interface EstiloEditorial { id: string; versao: number; nome: string; para: string; tipo: 'ficcao' | 'naoficcao'; resumo: string; pagina: VisualPagina }

/** Margens propostas: as do formato de bolso e do 14 × 21, e as dos formatos maiores. A interna é a da lombada. */
const M14 = { largura: 140, altura: 210, sup: 18, inf: 20, esq: 20, dir: 16, espelhadas: true }
const M16 = { largura: 160, altura: 230, sup: 20, inf: 25, esq: 25, dir: 20, espelhadas: true }
const corpo = (fonte: string, tamanho: number, entre: number, recuo: number, espaco: number, alinha: Pagina['corpoAlinha']): VisualPagina => ({
  fonte, tamanho, entre, recuo, antes: 0, depois: espaco, corpoAuto: true, corpoRecuo: recuo, corpoEspaco: espaco, corpoAlinha: alinha,
  versos: false, estrofe: 0, viuvas: true, capNova: true,
})
const titulo = (fonte: string | undefined, tam: number, negrito: boolean) => ({ tituloFonte: fonte, tituloTamanho: tam, tituloNegrito: negrito ? undefined : false })
const abre = (altura: 'alto' | 'terco', capitular: 0 | 2 | 3, ornamento: string, separador: string) => ({ altura, capitular, ornamento, separador })
const pe = (alinha: Pagina['num']['alinha']) => ({ ativa: true, onde: 'rodape' as const, alinha })

/** O catálogo. Mudou um estilo que já saiu? Suba a `versao` dele: os livros feitos com a anterior não mudam. */
export const ESTILOS: EstiloEditorial[] = [
  { id: 'classico', versao: 1, nome: 'Clássico', para: 'Romances e ficção', tipo: 'ficcao', resumo: 'Serifa tradicional, capitular de três linhas e abertura com respiro.',
    pagina: { ...M14, ...corpo('EB Garamond', 11, 1.35, 0.8, 0, 'justify'), ...titulo('texto', 20, false), abertura: abre('terco', 3, 'folha', 'losango'), num: pe('centro') } },
  { id: 'sombrio', versao: 1, nome: 'Sombrio', para: 'Terror e suspense', tipo: 'ficcao', resumo: 'Composição sóbria e fechada, título grande e pesado, sem adornos.',
    pagina: { ...M14, ...corpo('Literata', 11, 1.3, 0.7, 0, 'justify'), ...titulo('texto', 24, true), abertura: abre('terco', 0, 'nenhum', 'fio'), num: pe('centro') } },
  { id: 'epico', versao: 1, nome: 'Épico', para: 'Fantasia e aventura', tipo: 'ficcao', resumo: 'Página maior, abertura ornamentada com capitular e separadores discretos.',
    pagina: { ...M16, ...corpo('Literata', 11.5, 1.4, 0.8, 0, 'justify'), ...titulo(undefined, 24, true), abertura: abre('terco', 3, 'estrela', 'tres'), num: pe('centro') } },
  { id: 'contemporaneo', versao: 1, nome: 'Contemporâneo', para: 'Drama e ficção atual', tipo: 'ficcao', resumo: 'Tipografia limpa e abertura direta: o título no alto e o texto logo abaixo.',
    pagina: { ...M14, ...corpo('Literata', 11, 1.4, 0.7, 0, 'justify'), ...titulo('texto', 17, false), abertura: abre('alto', 0, 'nenhum', 'asteriscos'), num: pe('fora') } },
  { id: 'poetico', versao: 1, nome: 'Poético', para: 'Poesia e versos', tipo: 'ficcao', resumo: 'Mais branco na página. Cada linha é um verso, sem recuo nem hifenização, e as estrofes não se partem.',
    pagina: { ...M14, ...corpo('EB Garamond', 12, 1.5, 0, 0, 'left'), versos: true, estrofe: 6, hifenizar: false, ...titulo('texto', 16, false), abertura: abre('alto', 0, 'nenhum', 'asteriscos'), num: pe('fora') } },
  { id: 'essencial', versao: 1, nome: 'Essencial', para: 'Não ficção e biografias', tipo: 'naoficcao', resumo: 'Letra sem serifa, parágrafos separados por espaço e hierarquia clara de títulos.',
    pagina: { ...M16, ...corpo('Arial', 11, 1.4, 0, 6, 'left'), ...titulo('texto', 18, true), abertura: abre('alto', 0, 'nenhum', 'fio'), num: pe('fora') } },
  { id: 'antologia', versao: 1, nome: 'Antologia', para: 'Contos e crônicas', tipo: 'ficcao', resumo: 'Cada conto abre a sua página, com título próprio em destaque e um fio.',
    pagina: { ...M14, ...corpo('EB Garamond', 11, 1.35, 0.8, 0, 'justify'), ...titulo(undefined, 22, true), abertura: abre('terco', 0, 'fio', 'tres'), num: pe('centro') } },
  { id: 'academico', versao: 1, nome: 'Acadêmico', para: 'Ensaios e estudos', tipo: 'naoficcao', resumo: 'Folha A4 para leitura técnica. Não é declaração de conformidade com a ABNT: confira as regras da sua instituição.',
    pagina: { ...M16, largura: 210, altura: 297, ...corpo('Times New Roman', 12, 1.5, 1, 0, 'justify'), ...titulo('texto', 14, true), abertura: abre('alto', 0, 'nenhum', 'asteriscos'), num: pe('dir') } },
  { id: 'infantojuvenil', versao: 1, nome: 'Infantojuvenil', para: 'Ficção para jovens', tipo: 'ficcao', resumo: 'Letra maior, sem serifa, e mais respiro entre linhas e parágrafos.',
    pagina: { ...M16, ...corpo('Arial', 13, 1.5, 0, 4, 'left'), ...titulo('texto', 22, true), abertura: abre('alto', 0, 'estrelas', 'brilho'), num: pe('centro') } },
]

const liso = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const GENEROS: [RegExp, string][] = [
  [/terror|horror|suspense|thriller|policial|crime|misterio|gotic|noir/, 'sombrio'], [/infanto|juvenil|jovem|jovens|young|\bya\b|infantil/, 'infantojuvenil'],
  [/fantasia|aventura|epic|cientific|sci-?fi|distop/, 'epico'], [/poesia|poema|poetic|verso|haicai|cordel/, 'poetico'], [/conto|cronica|antologia|coletanea/, 'antologia'],
  [/academ|\btese|dissertac|ensaio|\btcc\b|artigo|estudo/, 'academico'], [/nao[ -]?ficc|biograf|memorias|autoajuda|negocio|guia|didatic|relig|historia real/, 'essencial'],
  [/drama|contemporan/, 'contemporaneo'], [/romance|classic|historic|(?<!nao[ -]?)ficcao(?! cientific)/, 'classico'],
]
/** Os estilos que combinam com o gênero cadastrado, o mais próprio primeiro; vazio quando não há gênero ou ele não diz nada. */
export const sugeridos = (genero: string | undefined) => { const g = liso(genero ?? ''); return g.trim() ? GENEROS.filter(([re]) => re.test(g)).map(([, id]) => id) : [] }
export const combina = (termo: string, ...onde: string[]) => { const t = liso(termo.trim()); return !t || liso(onde.join(' ')).includes(t) }

/** Só o visual de uma página: sem a imagem de emblema do autor e sem o que é daquele livro (páginas sem número, contagem). */
export function visualDe(p: Pagina): VisualPagina {
  const { abertura, num, cabecalho, ...r } = completar(p)
  const { emblema: _e, ilus: _i, numero, ...ab } = abertura // a ilustração é do livro, não do estilo
  const troca = (v: string, por: string) => (v === 'proprio' ? por : v)
  return structuredClone({ ...r, abertura: { ...ab, numero, ornamento: troca(ab.ornamento, 'nenhum'), separador: troca(ab.separador, 'asteriscos') }, num: { ativa: num.ativa, onde: num.onde, alinha: num.alinha, tamanho: num.tamanho }, cabecalho })
}

export interface OpcoesEstilo { /** guarda o tamanho e as margens de agora */ tamanho: boolean; /** guarda o que o autor formatou à parte: letra e entrelinha de trechos, títulos e o emblema dele */ ajustes: boolean }
const FOLHA = ['largura', 'altura', 'sup', 'inf', 'esq', 'dir', 'espelhadas'] as const

/** A página do livro com o visual do estilo. O que o estilo não diz (cabeçalho, contagem das páginas, "Capítulo N") fica como está. */
export function paginaDoEstilo(atual: Pagina, v: VisualPagina, o: OpcoesEstilo): Pagina {
  const a = completar(atual), { abertura, num, cabecalho, ...r } = v
  const ab = { ...a.abertura, ...abertura }
  if (o.ajustes && a.abertura.emblema) for (const k of ['ornamento', 'separador'] as const) if (a.abertura[k] === 'proprio') ab[k] = 'proprio'
  const nova = completar({ ...a, ...r, abertura: ab, num: { ...a.num, ...num }, cabecalho: { ...a.cabecalho, ...cabecalho } })
  if (o.tamanho) for (const k of FOLHA) (nova as unknown as Record<string, unknown>)[k] = a[k]
  // o número não divide o alto da página com o cabeçalho
  if (nova.cabecalho.ativo && nova.num.onde === 'cabecalho' && nova.num.alinha === 'centro') nova.num.onde = 'rodape'
  return nova
}

// ---------- os ajustes que o autor fez à parte ----------
const abrir = (html: string) => new DOMParser().parseFromString(html, 'text/html')
const corpoDoLivro = (l: Livro) => l.capitulos.filter(c => !c.avulsa)
/** trechos de texto corrido com letra própria: as caixas de texto e os títulos de dentro do capítulo são arte ou estrutura, e ficam */
const comLetra = (d: Document) => [...d.body.querySelectorAll<HTMLElement>(':scope > p span[style], :scope > blockquote p span[style], :scope > ul span[style], :scope > ol span[style]')].filter(s => s.style.fontFamily || s.style.fontSize)
/** O que o autor formatou à mão e o estilo encontraria pela frente. */
export function ajustesLocais(l: Livro): { letras: number; entrelinhas: number; titulos: number; emblema: boolean } {
  const r = { letras: 0, entrelinhas: 0, titulos: 0, emblema: paginaDe(l).abertura.ornamento === 'proprio' || paginaDe(l).abertura.separador === 'proprio' }
  for (const c of corpoDoLivro(l)) {
    if (c.tit) r.titulos++
    if (/font-(family|size)/.test(c.html)) r.letras += comLetra(abrir(c.html)).length
    r.entrelinhas += c.html.match(/<p\b[^>]*\sdata-entre=/g)?.length ?? 0
  }
  return r
}
/** Tira de um texto a letra própria dos trechos e a entrelinha própria dos parágrafos. As palavras, o negrito e a cor ficam. */
function soltarLetras(html: string): string {
  if (!/font-(family|size)|data-entre=/.test(html)) return html
  const d = abrir(html)
  for (const s of comLetra(d)) {
    s.style.removeProperty('font-family'); s.style.removeProperty('font-size')
    if (!s.getAttribute('style')?.trim()) { s.removeAttribute('style'); if (!s.attributes.length) s.replaceWith(...s.childNodes) }
  }
  for (const p of d.body.querySelectorAll<HTMLElement>(':scope > p[data-entre]')) { p.removeAttribute('data-entre'); p.style.removeProperty('line-height'); if (!p.getAttribute('style')?.trim()) p.removeAttribute('style') }
  return d.body.innerHTML
}

// ---------- aplicar e voltar ----------
/** Cada parágrafo mudado: a assinatura do texto, os atributos que tinha e, se a letra mudou, o que havia dentro. */
function registrar(antes: string, depois: string): EstiloAntes['paragrafos'][string] {
  const a = [...abrir(antes).body.children], b = [...abrir(depois).body.children], r: EstiloAntes['paragrafos'][string] = []
  a.forEach((x, i) => { const y = b[i]; if (y && x.outerHTML !== y.outerHTML) r.push({ t: assinar(x.textContent ?? ''), a: Object.fromEntries([...x.attributes].map(t => [t.name, t.value])), ...(x.innerHTML !== y.innerHTML ? { d: x.innerHTML } : {}) }) })
  return r
}
function devolver(html: string, reg: EstiloAntes['paragrafos'][string]): string {
  const d = abrir(html), blocos = [...d.body.children]
  let k = 0
  for (const { t: sinal, a: atributos, d: dentro } of reg) {
    // o autor pode ter escrito, tirado ou mudado parágrafos: só volta o que tem o mesmo texto, na mesma ordem
    let i = k
    while (i < blocos.length && assinar(blocos[i].textContent ?? '') !== sinal) i++
    if (i === blocos.length) continue
    k = i + 1
    const e = blocos[i]
    for (const t of [...e.attributes]) e.removeAttribute(t.name)
    for (const [n, v] of Object.entries(atributos)) e.setAttribute(n, v)
    if (dentro !== undefined && abrir(soltarLetras(`<p>${dentro}</p>`)).body.innerHTML === `<p>${e.innerHTML}</p>`) e.innerHTML = dentro
  }
  return d.body.innerHTML
}

export interface Escolhido { id: string; versao: number; nome: string; pagina: VisualPagina }
/** O livro como fica com o estilo, inteiro e de uma vez. O original não é tocado: serve para a prévia e para aplicar. */
export function comEstilo(l: Livro, e: Escolhido, o: OpcoesEstilo): Livro {
  const era = paginaDe(l), pagina = paginaDoEstilo(era, e.pagina, perfilDe(l) ? { ...o, tamanho: true } : o) // com um perfil de impressão, a folha é dele
  const antes: EstiloAntes = { pagina: structuredClone(era), titulos: {}, paragrafos: {}, ...(l.estilo ? { estilo: { id: l.estilo.id, versao: l.estilo.versao, nome: l.estilo.nome, feito: l.estilo.feito } } : {}) }
  const capitulos = l.capitulos.map((c): Capitulo => {
    if (c.avulsa) return c
    let html = o.ajustes ? c.html : soltarLetras(c.html)
    // da prosa para o verso, o alinhamento e o recuo zero que o Word escreve em cada parágrafo não podem valer como escolha
    if (pagina.versos && !era.versos) html = soltarParaVersos(html)
    const novo = { ...c, html }
    if (html !== c.html) antes.paragrafos[c.id] = registrar(c.html, html)
    if (!o.ajustes && c.tit) { antes.titulos[c.id] = c.tit; delete novo.tit }
    return novo
  })
  return { ...l, pagina, capitulos, estilo: { id: e.id, versao: e.versao, nome: e.nome, feito: marcaDe(pagina), antes } }
}
/** Volta o layout ao que era antes do último estilo. O que se escreveu depois fica. */
export function semEstilo(l: Livro): Livro {
  const a = l.estilo?.antes
  if (!a) return l
  const capitulos = l.capitulos.map((c): Capitulo => {
    const novo = { ...c }
    if (a.paragrafos[c.id]) novo.html = devolver(c.html, a.paragrafos[c.id])
    if (a.titulos[c.id] && !c.tit) novo.tit = a.titulos[c.id]
    return novo
  })
  const r: Livro = { ...l, pagina: perfilDe(l) ? comFolha(structuredClone(a.pagina), paginaDe(l)) : structuredClone(a.pagina), capitulos }
  // a ilustração de abertura não veio do estilo: fica a de agora
  const ab = r.pagina!.abertura = { ...completar(r.pagina).abertura }, ilus = paginaDe(l).abertura.ilus
  if (ilus) ab.ilus = structuredClone(ilus); else delete ab.ilus
  if (a.estilo) r.estilo = { ...a.estilo }; else delete r.estilo
  return r
}
/** a marca do visual aplicado, para saber se o autor mudou algo depois; a contagem das páginas iniciais não conta */
export const marcaDe = (p: Pagina) => assinar(JSON.stringify(visualDe(p)))
export const ajustadoDepois = (l: Livro) => !!l.estilo && l.estilo.feito !== marcaDe(paginaDe(l))

// ---------- meus estilos ----------
/** Os estilos pessoais moram nos livros do autor (e vão com eles para a nuvem e para o backup), mas valem em todos. */
export const meusEstilos = (livros: Livro[]): MeuEstilo[] => {
  const v = new Map<string, MeuEstilo>()
  for (const l of livros) for (const e of l.estilos ?? []) if (!v.has(e.id) || v.get(e.id)!.versao < e.versao) v.set(e.id, e)
  return [...v.values()].sort((a, b) => b.criadoEm - a.criadoEm)
}

// ---------- o que muda ----------
const n = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')
const TIT = (p: Pagina) => `${p.tituloFonte === 'texto' ? p.fonte : p.tituloFonte || 'Cormorant Garamond'} ${n(p.tituloTamanho ?? 19.5)}${p.tituloNegrito === false ? '' : ', negrito'}`
const ORN: Record<string, string> = { nenhum: 'sem emblema', proprio: 'o seu emblema', asteriscos: '* * *' }
/** As linhas do resumo: o nome do parâmetro, como está e como fica. */
export function mudancas(a: Pagina, b: Pagina, nomeOrn: (id: string) => string | undefined): [string, string, string][] {
  const orn = (v: string) => ORN[v] ?? nomeOrn(v) ?? v
  const paragrafo = (p: Pagina) => p.versos ? `versos à esquerda${p.estrofe ? `, ${n(p.estrofe)} pt entre estrofes` : ''}` : p.corpoAuto ? `recuo de ${n(p.corpoRecuo)} cm, ${n(p.corpoEspaco)} pt entre parágrafos, ${p.corpoAlinha === 'left' ? 'à esquerda' : 'justificado'}` : 'recuo de cada parágrafo'
  const linhas: [string, (p: Pagina) => string][] = [
    ['Tamanho', p => `${n(p.largura / 10)} × ${n(p.altura / 10)} cm`],
    ['Margens', p => `${n(p.sup / 10)} em cima, ${n(p.inf / 10)} embaixo, ${n(p.esq / 10)} ${p.espelhadas ? 'dentro' : 'à esquerda'}, ${n(p.dir / 10)} ${p.espelhadas ? 'fora' : 'à direita'}`],
    ['Letra', p => `${p.fonte} ${n(p.tamanho)}, entrelinha ${n(p.entre)}`], ['Parágrafos', paragrafo], ['Título', TIT],
    ['Abertura', p => `${p.abertura.altura === 'terco' ? 'com respiro' : 'no alto'}, ${p.abertura.capitular ? `capitular de ${p.abertura.capitular} linhas` : 'sem capitular'}, ${orn(p.abertura.ornamento)}`],
    ['Separador de cena', p => orn(p.abertura.separador)], ['Cabeçalho', p => (p.cabecalho.ativo ? 'ligado' : 'desligado')],
    ['Número da página', p => (!p.num.ativa ? 'desligado' : `${p.num.onde === 'rodape' ? 'embaixo' : 'em cima'}, ${{ esq: 'à esquerda', centro: 'no centro', dir: 'à direita', fora: 'do lado de fora' }[p.num.alinha]}`)],
  ]
  return linhas.map(([r, f]): [string, string, string] => [r, f(a), f(b)]).filter(([, x, y]) => x !== y)
}

// O que a imagem e a caixa de texto têm em comum quando viram elementos de uma página diagramada.
//
// Até a etapa 2 havia um elemento só — a imagem —, e a geometria morava dentro dela. Com a caixa de
// texto passam a ser dois, e dois elementos que se posicionam de maneiras diferentes não se agrupam,
// não se empilham e não se imantam um no outro. Então a geometria sai de dentro da imagem e vem para
// cá: os mesmos atributos, as mesmas contas, lidas do mesmo jeito por quem desenha e por quem exporta.
//
// Três decisões moldam este arquivo.
//
// Primeira: o x é porcentagem da caixa que posiciona, e o y é pixel desde o alto da folha. A folha de um
// capítulo é uma coluna comprida com as páginas desenhadas dentro, e é o pixel que diz em qual delas o
// elemento caiu. A porcentagem no x é o que faz a diagramação sobreviver à troca de formato do livro.
//
// Segunda: grupo é um apelido compartilhado, e não uma caixa que contém os outros. Uma caixa que contém
// mudaria a árvore do documento — e mexer na árvore para agrupar significa mexer no texto para agrupar,
// o que a RN03 proíbe. Com um apelido, agrupar e desagrupar são a mesma transação trivial, e o texto
// nunca soube que existiu um grupo.
//
// Terceira: o imã mede em pixels de tela e devolve em pixels de tela. Quem converte para a unidade do
// atributo é quem chamou, porque só ele sabe se está mexendo num x que é porcentagem ou num y que é px.
import type { Node as PMNode } from '@tiptap/pm/model'

type At = Record<string, any>

/** Atributo de texto simples, gravado como data-*, que some do HTML quando está vazio. */
export const atribTexto = (nome: string, valores: readonly string[]) => ({
  default: null as string | null,
  parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-' + nome); return v && valores.includes(v) ? v : null },
  renderHTML: (at: At) => (at[nome] == null ? {} : { ['data-' + nome]: at[nome] }),
})

/** Atributo numérico, gravado como data-*, que some do HTML quando está vazio. */
export const atribNumero = (nome: string) => ({
  default: null as number | null,
  parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-' + nome); return v === null || v === '' || isNaN(Number(v)) ? null : Number(v) },
  renderHTML: (at: At) => (at[nome] == null ? {} : { ['data-' + nome]: at[nome] }),
})

/** Atributo livre: qualquer texto serve (o apelido de um grupo, uma cor). */
export const atribLivre = (nome: string) => ({
  default: null as string | null,
  parseHTML: (el: HTMLElement) => el.getAttribute('data-' + nome) || null,
  renderHTML: (at: At) => (at[nome] == null || at[nome] === '' ? {} : { ['data-' + nome]: at[nome] }),
})

export const CAMADAS = ['atras', 'frente'] as const
export const ANCORAS = ['paragrafo', 'pagina'] as const
/** Os dois tipos de elemento que uma página diagramada pode ter. */
export const TIPOS_ELEMENTO = ['image', 'caixaTexto'] as const
export type TipoElemento = (typeof TIPOS_ELEMENTO)[number]

export const entre = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v))

/** Apelido curto de grupo. Curto porque viaja no HTML guardado, e lá cada letra é peso. */
export const novoGrupo = () => 'g' + Math.random().toString(36).slice(2, 7)

/**
 * Encosta num valor próximo quando a distância é pequena, e diz se encostou — a linha-guia vive disso.
 * Com o imã desligado (RN07) devolve o valor cru: o gesto manda, e nada o corrige.
 */
export function imantar(v: number, pontos: number[], tolerancia = 2, ligado = true) {
  if (!ligado) return { v, imantou: false }
  let melhor: { v: number; d: number } | null = null
  for (const p of pontos) { const d = Math.abs(v - p); if (d <= tolerancia && (!melhor || d < melhor.d)) melhor = { v: p, d } }
  return melhor ? { v: melhor.v, imantou: true } : { v, imantou: false }
}

export interface Elemento { pos: number; tipo: TipoElemento; attrs: At; rotulo: string }

/** Todo elemento diagramável de um documento, na ordem em que aparece, com um nome que serve de rótulo. */
export function elementosDo(doc: PMNode | null | undefined): Elemento[] {
  const out: Elemento[] = []
  if (!doc) return out
  doc.descendants((n, pos) => {
    if (n.type.name === 'image') out.push({ pos, tipo: 'image', attrs: n.attrs, rotulo: String(n.attrs.alt || '').trim() || 'Imagem' })
    else if (n.type.name === 'caixaTexto') {
      const t = (n.textContent || '').trim()
      out.push({ pos, tipo: 'caixaTexto', attrs: n.attrs, rotulo: t ? (t.length > 28 ? t.slice(0, 28) + '…' : t) : 'Caixa de texto' })
      return false // o que está dentro da caixa é texto, não elemento
    }
    return undefined
  })
  return out
}

/** Como o elemento se chama na lista: o nome mais o que o distingue dos outros. */
export function descricaoDe(e: Elemento): string {
  const p: string[] = []
  if (e.attrs.ancora === 'pagina') p.push('fixa na página')
  if (e.attrs.camada === 'atras') p.push('atrás do texto')
  if (e.attrs.camada === 'frente') p.push('à frente do texto')
  if (e.attrs.grupo) p.push('agrupada')
  return p.join(' · ')
}

/**
 * Os lugares onde um elemento solto quer parar, em porcentagem da caixa que o posiciona: as margens e o
 * meio da página, e as bordas e o meio de todo outro elemento solto. Sem os outros elementos, duas
 * figuras lado a lado nunca ficam alinhadas de verdade — ficam quase, que em papel impresso é pior.
 */
export function pontosDeIma(caixa: HTMLElement, larguraPropria: number): number[] {
  const refer = (caixa.offsetParent as HTMLElement | null) ?? caixa.closest<HTMLElement>('.folha')
  const largura = refer?.clientWidth || 1
  const pontos = [0, 50 - larguraPropria / 2, 100 - larguraPropria]
  const folha = caixa.closest<HTMLElement>('.folha')
  if (!folha) return pontos
  const base = refer?.getBoundingClientRect()
  const escala = folha.offsetWidth ? folha.getBoundingClientRect().width / folha.offsetWidth : 1
  for (const outro of folha.querySelectorAll<HTMLElement>('[data-ancora=pagina]')) {
    if (outro === caixa || outro.contains(caixa) || caixa.contains(outro)) continue
    const r = outro.getBoundingClientRect()
    if (!r.width || !base) continue
    const esq = ((r.left - base.left) / escala / largura) * 100
    const dir = ((r.right - base.left) / escala / largura) * 100
    // encostar a borda esquerda na esquerda do outro, encostar a direita na direita dele, e os meios juntos
    pontos.push(esq, dir - larguraPropria, (esq + dir) / 2 - larguraPropria / 2)
  }
  return pontos
}

/**
 * Quais elementos soltos se sobrepõem na folha: é o que a RF08 manda sinalizar. Devolve índices na
 * ordem em que os elementos soltos aparecem na folha, que é a ordem do documento — a lista do painel
 * conta pela mesma régua, e assim os dois lados falam do mesmo elemento sem precisar de identidade
 * guardada em lugar nenhum.
 */
export function sobreposicoes(folha: HTMLElement | null | undefined): Set<number> {
  const marcados = new Set<number>()
  if (!folha) return marcados
  const soltos = [...folha.querySelectorAll<HTMLElement>('[data-ancora=pagina]')].map((el, i) => ({ el, i, r: el.getBoundingClientRect() }))
  for (let i = 0; i < soltos.length; i++) for (let j = i + 1; j < soltos.length; j++) {
    const a = soltos[i], b = soltos[j]
    if (!a.r.width || !b.r.width) continue
    // elementos do mesmo grupo se sobrepõem de propósito: foi a pessoa que os encostou
    if (a.el.getAttribute('data-grupo') && a.el.getAttribute('data-grupo') === b.el.getAttribute('data-grupo')) continue
    // e atrás do texto não conflita com nada: ser fundo é justamente ficar debaixo
    if (a.el.getAttribute('data-camada') === 'atras' || b.el.getAttribute('data-camada') === 'atras') continue
    if (!(a.r.left < b.r.right && b.r.left < a.r.right && a.r.top < b.r.bottom && b.r.top < a.r.bottom)) continue
    marcados.add(a.i)
    marcados.add(b.i)
  }
  return marcados
}

/**
 * Quais elementos soltos estão por cima do texto. É o outro lado da RF08, e o que mais importa: o elemento
 * fixado na página não se move quando o texto cresce — essa é a razão de fixá-lo —, de modo que uma edição
 * num capítulo anterior empurra o texto para debaixo dele sem que nada se mexa na página onde o estrago
 * aparece. Quem escreveu o capítulo 3 não tem como saber que o 12 quebrou, e é justamente esse o caso que a
 * história chama de essencial.
 *
 * Mede-se contra as linhas, não contra o bloco do parágrafo: o parágrafo é uma caixa com folgas, e uma figura
 * pousada no vão entre duas linhas não cobre palavra alguma. Só os parágrafos que cruzam a figura são abertos
 * linha a linha, então o custo acompanha o que há de elemento solto, e não o tamanho do capítulo.
 *
 * Fica de fora o que está atrás do texto, que é fundo por escolha de quem o pôs lá, e o que a pessoa mesma
 * acabou de arrastar para cima de uma palavra — isso ela está vendo. O alvo é o conflito que ninguém pediu.
 */
export function cobrindoTexto(folha: HTMLElement | null | undefined): Set<number> {
  const marcados = new Set<number>()
  if (!folha) return marcados
  const soltos = [...folha.querySelectorAll<HTMLElement>('[data-ancora=pagina]')]
  if (!soltos.length) return marcados
  const paragrafos = [...folha.querySelectorAll<HTMLElement>('.texto p, .texto h1, .texto h2, .texto h3')]
  soltos.forEach((el, i) => {
    if (el.getAttribute('data-camada') === 'atras') return
    const r = el.getBoundingClientRect()
    if (!r.width || !r.height) return
    for (const p of paragrafos) {
      if (p.contains(el)) continue
      const b = p.getBoundingClientRect()
      if (!(r.left < b.right && b.left < r.right && r.top < b.bottom && b.top < r.bottom)) continue
      if (!(p.textContent ?? '').trim()) continue
      // o parágrafo cruza a figura: abrir em linhas e ver se alguma delas está mesmo debaixo dela
      const faixa = document.createRange()
      faixa.selectNodeContents(p)
      for (const l of faixa.getClientRects()) {
        if (!l.width || !l.height) continue
        if (r.left < l.right && l.left < r.right && r.top < l.bottom && l.top < r.bottom) { marcados.add(i); return }
      }
    }
  })
  return marcados
}

/** Os outros elementos do mesmo grupo, com a posição que têm no documento agora. */
export function irmaosDoGrupo(doc: PMNode | null | undefined, grupo: string | null | undefined, exceto: number): { pos: number; attrs: At }[] {
  const out: { pos: number; attrs: At }[] = []
  if (!doc || !grupo) return out
  for (const e of elementosDo(doc)) if (e.attrs.grupo === grupo && e.pos !== exceto) out.push({ pos: e.pos, attrs: e.attrs })
  return out
}

/**
 * O estilo que a geometria comum pede, em pares prontos para um style. Vive fora dos NodeViews porque
 * três lugares precisam do mesmo cálculo: o HTML guardado (que o PDF mede), o desenho no editor e a
 * exportação. A camada e a ordem saem como z-index escrito à mão: atributo não vira empilhamento, e
 * sem número escrito dois elementos soltos na mesma página empilham-se pela ordem do documento, que
 * não é a ordem que a pessoa escolheu.
 */
export function estiloComum(at: At): Record<string, string> {
  const e: Record<string, string> = {}
  if (at.ancora === 'pagina') { e.left = (at.x ?? 0) + '%'; e.top = (at.y ?? 0) + 'px' }
  if (at.ordem != null) e.zIndex = String((at.camada === 'atras' ? 0 : at.camada === 'frente' ? 3 : 2) + at.ordem)
  return e
}

/** O mesmo, escrito como texto de atributo style — é assim que entra no HTML que fica guardado. */
export const emTextoDeEstilo = (e: Record<string, string>) =>
  Object.entries(e).map(([k, v]) => `${k.replace(/[A-Z]/g, c => '-' + c.toLowerCase())}:${v}`).join(';')

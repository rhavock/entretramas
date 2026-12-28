// As cores que o autor aplicou à mão num trecho: achar e, só quando ele pede, tirar.
//
// Elas têm prioridade sobre as da página (US04, RF05), e por isso nada aqui roda sozinho: o painel de cores mostra
// quantas há e oferece substituí-las.
import { papelDe, type PapelTexto } from './coresPagina'
import { corHex } from './formato'

/** Mesmo seletor da medição (medir.ts, `cores`): a ordem em que os trechos aparecem é o que liga um ao outro. */
export const COM_COR = 'span[style*="color"]'

export interface CorManual { papel: PapelTexto; /** #rrggbb */ cor: string; /** fundo da caixa de texto em que está, se houver */ fundo?: string }

const ler = (html: string) => new DOMParser().parseFromString(html, 'text/html')

/** Um item por elemento do seletor; nulo onde o elemento não muda a cor da letra. */
export function coresNoTexto(html: string): (CorManual | null)[] {
  if (!/color/.test(html)) return []
  return [...ler(html).querySelectorAll<HTMLElement>(COM_COR)].map(e => {
    const h = corHex(e.style.color)
    return h ? { papel: papelDe(e), cor: '#' + h.toLowerCase(), fundo: e.closest('[data-fundo]')?.getAttribute('data-fundo') || undefined } : null
  })
}

/** Tira a cor dos trechos escolhidos, e mais nada: fonte, tamanho, negrito e o texto ficam (RF03). */
export function tirarCores(html: string, quais: Set<number>): string {
  if (!quais.size) return html
  const d = ler(html)
  ;[...d.querySelectorAll<HTMLElement>(COM_COR)].forEach((e, i) => {
    if (!quais.has(i)) return
    e.style.removeProperty('color')
    if (!e.getAttribute('style')?.trim()) e.removeAttribute('style')
    if (!e.attributes.length) e.replaceWith(...e.childNodes)
  })
  return d.body.innerHTML
}

// O título do capítulo, ou a linha abaixo dele, na folha: um campo de uma linha em que dá para colorir só um trecho.
//
// Continua sendo um campo de texto comum, com o cursor, a seleção e o desfazer do navegador. Campo não sabe mostrar duas
// cores, então, quando há trecho colorido, as letras dele ficam transparentes e o mesmo texto é desenhado atrás, com as
// cores. A ferramenta de cor é a mesma do texto (CorTexto, no Manuscrito): ela avisa o campo pelo evento `cor-do-trecho`.
import { useEffect, useLayoutEffect, useRef, type CSSProperties, type InputHTMLAttributes } from 'react'
import { corDoTrecho, pedacos } from './faixasCor'
import type { FaixaCor } from './types'

export const COR_DO_TRECHO = 'cor-do-trecho'

export default function CampoTitulo({ classe, valor, cores, estilo, aoCor, ...resto }: {
  classe: 'titulo-cap' | 'sub-cap'; valor: string; cores?: FaixaCor[]; estilo?: CSSProperties
  aoCor(de: number, ate: number, cor: string | null): void
} & Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'style' | 'className'>) {
  const campo = useRef<HTMLInputElement>(null), linha = useRef<HTMLSpanElement>(null)
  const ref = useRef(aoCor)
  ref.current = aoCor
  /** o trecho selecionado; sem seleção, a linha inteira */
  const trecho = (e: HTMLInputElement): [number, number] => { const a = e.selectionStart ?? 0, b = e.selectionEnd ?? 0; return a === b ? [0, e.value.length] : [a, b] }
  const anotar = () => { const e = campo.current; if (e) e.dataset.cor = corDoTrecho(cores, ...trecho(e)) }
  const acertar = () => { if (campo.current && linha.current) linha.current.scrollLeft = campo.current.scrollLeft }
  useEffect(() => {
    const e = campo.current
    if (!e) return
    const pintar = (ev: Event) => { const [de, ate] = trecho(e); if (ate > de) ref.current(de, ate, (ev as CustomEvent<string | null>).detail) }
    e.addEventListener(COR_DO_TRECHO, pintar)
    return () => e.removeEventListener(COR_DO_TRECHO, pintar)
  }, [])
  useLayoutEffect(() => { anotar(); acertar() })
  const pintado = !!cores?.length && !!valor
  return (
    <div className="campo-titulo">
      {pintado && <div className={classe + ' espelho'} style={estilo} aria-hidden="true"><span ref={linha}>{pedacos(valor, cores).map((p, i) => <span key={i} style={p.cor ? { color: p.cor } : undefined}>{p.t}</span>)}</span></div>}
      <input {...resto} ref={campo} className={classe + (pintado ? ' pintado' : '')} style={estilo} value={valor} onSelect={anotar} onScroll={acertar} />
    </div>
  )
}

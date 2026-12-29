// O texto da versão de leitura, desenhado do mesmo jeito para quem lê e para o autor que confere um comentário.
// É montado parágrafo a parágrafo a partir de texto puro: nada do que chega do serviço entra na página como HTML.
import { memo, type ReactNode } from 'react'
import type { Bloco } from './betaRegras'

export interface Marca { id: string; bloco: number; ini: number; blocoFim: number; fim: number; classe?: string }

function pintar(b: Bloco, i: number, marcas: Marca[], aoTocar?: (ids: string[]) => void): ReactNode[] {
  const daqui = marcas.filter(m => m.bloco <= i && i <= m.blocoFim).map(m => ({ ...m, de: m.bloco === i ? m.ini : 0, ate: m.blocoFim === i ? m.fim : Infinity }))
  const out: ReactNode[] = []
  let pos = 0
  b.x.forEach(([t, m = 0], k) => {
    const cortes = [...new Set([0, t.length, ...daqui.flatMap(x => [x.de - pos, x.ate - pos])])].filter(c => c >= 0 && c <= t.length).sort((x, y) => x - y)
    for (let j = 1; j < cortes.length; j++) {
      const de = pos + cortes[j - 1], ate = pos + cortes[j], sob = daqui.filter(x => x.de < ate && x.ate > de)
      let no: ReactNode = t.slice(cortes[j - 1], cortes[j])
      if (m & 2) no = <em>{no}</em>
      if (m & 1) no = <strong>{no}</strong>
      // onde dois destaques se cruzam, o toque leva os dois: quem abre decide qual vem primeiro
      const alvo = sob.find(x => x.classe?.includes('aceso')) ?? sob[sob.length - 1]
      out.push(alvo ? <mark key={`${k}-${j}`} className={alvo.classe} onClick={aoTocar && (() => { if (getSelection()?.isCollapsed !== false) aoTocar(sob.map(x => x.id)) })}>{no}</mark> : <span key={`${k}-${j}`}>{no}</span>)
    }
    pos += t.length
  })
  return out
}

export const TextoBeta = memo(function TextoBeta({ blocos, marcas = [], aoTocar, aoComentar }: { blocos: Bloco[]; marcas?: Marca[]; aoTocar?(ids: string[]): void; /** botão ao lado de cada parágrafo */ aoComentar?(bloco: number): void }) {
  return (
    <div className="beta-texto">
      {blocos.map((b, i) => {
        if (b.t === 's') return <div key={i} data-b={i} className="sep" role="separator">✦</div>
        if (!b.x.length) return <div key={i} data-b={i} className="vao" />
        const T = b.t === 'h' ? 'h3' : 'p', aqui = marcas.filter(m => m.bloco === i && m.classe !== 'novo').map(m => m.id)
        return (
          <div key={i} className="linha">
            <T data-b={i} className={b.t === 'c' ? 'citacao' : undefined}>{pintar(b, i, marcas, aoTocar)}</T>
            {aoComentar && <button className="comentar-par" title="Comentar este parágrafo" aria-label={`Comentar o parágrafo ${i + 1}`} onClick={() => aoComentar(i)}>+</button>}
            {aoTocar && !!aqui.length && <button className="marca-par" aria-label={aqui.length > 1 ? `Abrir ${aqui.length} comentários deste parágrafo` : 'Abrir o comentário deste parágrafo'} onClick={() => aoTocar(aqui)}>{aqui.length}</button>}
          </div>
        )
      })}
    </div>
  )
})

/** Onde começa e onde termina a seleção, em parágrafo e letra. Nulo quando não há nada escolhido dentro de `raiz`. */
export function selecaoEm(raiz: HTMLElement | null) {
  const s = getSelection()
  if (!raiz || !s || s.isCollapsed || !s.rangeCount) return null
  const r = s.getRangeAt(0)
  if (!raiz.contains(r.commonAncestorContainer)) return null
  const paragrafos = [...raiz.querySelectorAll<HTMLElement>('p[data-b], h3[data-b]')].filter(p => r.intersectsNode(p))
  const partes = paragrafos.map(p => {
    const dentro = document.createRange()
    dentro.selectNodeContents(p)
    const tudo = dentro.toString().length
    let ini = 0, fim = tudo
    if (p.contains(r.startContainer)) { const a = dentro.cloneRange(); a.setEnd(r.startContainer, r.startOffset); ini = a.toString().length }
    if (p.contains(r.endContainer)) { const a = dentro.cloneRange(); a.setEnd(r.endContainer, r.endOffset); fim = a.toString().length }
    return { b: Number(p.dataset.b), ini, fim }
  }).filter(p => p.fim > p.ini) // o clique triplo encosta no parágrafo de baixo sem pegar nenhuma letra dele
  if (!partes.length || !s.toString().trim()) return null
  const a = partes[0], z = partes[partes.length - 1]
  return { bloco: a.b, ini: a.ini, blocoFim: z.b, fim: z.fim, lugar: r.getBoundingClientRect() }
}

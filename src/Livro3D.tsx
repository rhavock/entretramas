import { useEffect, useRef, useState } from 'react'
import type { Livro } from './types'
import { medidasDe, renderizar } from './capa'
import { Modal } from './ui'

/** O livro fechado, em 3D, com a capa, a lombada e a contracapa que estão na aba Capa. Arraste para girar. */
export default function Livro3D({ livro, paginas, onClose }: { livro: Livro; paginas: number; onClose(): void }) {
  const m = { ...medidasDe(livro, paginas, 0), orelha: 0 } // o livro fechado: as orelhas ficam dobradas para dentro
  const [arte, setArte] = useState('')
  const [giro, setGiro] = useState({ x: -8, y: -32 })
  // quem pediu menos movimento ao sistema vê o livro parado
  const [sozinho, setSozinho] = useState(() => !window.matchMedia('(prefers-reduced-motion: reduce)').matches)
  const arrasto = useRef<{ x: number; y: number; gx: number; gy: number } | null>(null)
  useEffect(() => { void renderizar(livro, m, 'aberta', 1800 / (m.larg * 2 + m.lombada)).then(c => setArte(c.toDataURL('image/jpeg', 0.9))) }, [])
  useEffect(() => {
    if (!sozinho) return
    let q = 0, antes = performance.now()
    const passo = (t: number) => { setGiro(g => ({ x: g.x, y: g.y + (t - antes) * 0.02 })); antes = t; q = requestAnimationFrame(passo) }
    q = requestAnimationFrame(passo)
    return () => cancelAnimationFrame(q)
  }, [sozinho])

  const H = 400, k = H / m.alt, W = m.larg * k, D = Math.max(2, m.lombada * k)
  const fundo = (x: number) => ({ backgroundImage: `url(${arte})`, backgroundSize: `${W * 2 + D}px ${H}px`, backgroundPosition: `${-x}px 0` })
  return (
    <Modal titulo="Seu livro em 3D" onClose={onClose} largo>
      <div className="cena3d" style={{ height: H + 120 }} tabIndex={0} role="img" aria-label="Livro em 3D. Use as setas do teclado para girar."
        onKeyDown={e => { const d = ({ ArrowLeft: [0, -15], ArrowRight: [0, 15], ArrowUp: [10, 0], ArrowDown: [-10, 0] } as Record<string, number[]>)[e.key]; if (!d) return; e.preventDefault(); setSozinho(false); setGiro(g => ({ x: Math.max(-60, Math.min(60, g.x + d[0])), y: g.y + d[1] })) }}
        onPointerDown={e => { setSozinho(false); arrasto.current = { x: e.clientX, y: e.clientY, gx: giro.x, gy: giro.y }; try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* sem captura */ } }}
        onPointerMove={e => { const a = arrasto.current; if (a) setGiro({ x: Math.max(-60, Math.min(60, a.gx - (e.clientY - a.y) * 0.4)), y: a.gy + (e.clientX - a.x) * 0.5 }) }}
        onPointerUp={() => { arrasto.current = null }} onPointerCancel={() => { arrasto.current = null }}>
        {!arte ? <p className="dica">Montando o livro…</p> : (
          <div className="livro3d" style={{ width: W, height: H, transform: `rotateX(${giro.x}deg) rotateY(${giro.y}deg)` }}>
            <i style={{ width: W, height: H, transform: `translateZ(${D / 2}px)`, ...fundo(W + D) }} />
            <i style={{ width: W, height: H, transform: `rotateY(180deg) translateZ(${D / 2}px)`, ...fundo(0) }} />
            <i style={{ width: D, height: H, left: (W - D) / 2, transform: `rotateY(-90deg) translateZ(${W / 2}px)`, ...fundo(W) }} />
            <i className="folhas" style={{ width: D - 2, height: H - 6, left: (W - D) / 2 + 1, top: 3, transform: `rotateY(90deg) translateZ(${W / 2 - 3}px)` }} />
            <i className="folhas deitada" style={{ width: W - 4, height: D - 2, top: (H - D) / 2 + 1, left: 1, transform: `rotateX(90deg) translateZ(${H / 2 - 3}px)` }} />
            <i className="folhas deitada" style={{ width: W - 4, height: D - 2, top: (H - D) / 2 + 1, left: 1, transform: `rotateX(-90deg) translateZ(${H / 2 - 3}px)` }} />
          </div>
        )}
      </div>
      <p className="dica" style={{ textAlign: 'center' }}>Arraste ou use as setas para girar. {paginas ? `${paginas} ${paginas === 1 ? 'página' : 'páginas'}, lombada de ${String(m.lombada).replace('.', ',')} mm.` : ''} <button className="link" onClick={() => setSozinho(!sozinho)}>{sozinho ? 'Parar de girar' : 'Girar sozinho'}</button></p>
    </Modal>
  )
}

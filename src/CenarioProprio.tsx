/**
 * Envio de cenário próprio (RF04): o escritor traz uma imagem dele, enquadra à mão e ela vira cenário da oficina.
 * A imagem é conferida pelo que ela é — os primeiros bytes do arquivo —, e não pelo nome: extensão trocada não passa.
 * O recorte nunca estica: o que se mexe é a janela por cima da imagem, e a proporção dela fica onde estava.
 */
import { useEffect, useRef, useState } from 'react'
import { Modal, avisar } from './ui'

/** O tamanho em que um cenário é guardado: largo o bastante para a tela, leve o bastante para o banco. */
const L = 1200, A = 720
const TETO = 600_000

/** Confere o que o arquivo é de verdade, lendo a assinatura dos primeiros bytes (RF04). */
async function tipoDeVerdade(arq: File): Promise<'jpeg' | 'png' | 'webp' | null> {
  const b = new Uint8Array(await arq.slice(0, 16).arrayBuffer())
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpeg'
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'png'
  const texto = (i: number, n: number) => String.fromCharCode(...b.slice(i, i + n))
  if (texto(0, 4) === 'RIFF' && texto(8, 4) === 'WEBP') return 'webp'
  return null
}

export function Enquadrar({ arq, aoGuardar, aoSair }: { arq: File; aoGuardar: (nome: string, dados: string) => Promise<void>; aoSair: () => void }) {
  const tela = useRef<HTMLCanvasElement | null>(null)
  const img = useRef<HTMLImageElement | null>(null)
  const [pronto, setPronto] = useState(false)
  const [escala, setEscala] = useState(1)
  const [desl, setDesl] = useState({ x: 0, y: 0 })
  const [nome, setNome] = useState(arq.name.replace(/\.[^.]+$/, '').slice(0, 60) || 'Cenário meu')
  const [salvando, setSalvando] = useState(false)
  const arrasto = useRef<{ x: number; y: number; dx: number; dy: number } | null>(null)

  useEffect(() => {
    let url = ''
    let vivo = true
    void (async () => {
      const tipo = await tipoDeVerdade(arq)
      if (!tipo) { void avisar('Este arquivo não é uma imagem JPG, PNG ou WebP — o conteúdo dele não bate com o nome.'); aoSair(); return }
      url = URL.createObjectURL(arq)
      const i = new Image()
      i.onload = () => { if (vivo) { img.current = i; setPronto(true) } }
      i.onerror = () => { if (vivo) { void avisar('Não foi possível abrir esta imagem.'); aoSair() } }
      i.src = url
    })()
    return () => { vivo = false; if (url) URL.revokeObjectURL(url) }
  }, [arq])

  /** O mesmo desenho serve de prévia e de resultado, então o que se vê é exatamente o que fica guardado. */
  function pintar(cv: HTMLCanvasElement) {
    const i = img.current
    if (!i) return
    const base = Math.max(L / i.naturalWidth, A / i.naturalHeight)
    const s = base * escala
    const l = i.naturalWidth * s, a = i.naturalHeight * s
    // a janela nunca sai da imagem: assim não aparece tarja branca em canto nenhum
    const limX = Math.max(0, (l - L) / 2), limY = Math.max(0, (a - A) / 2)
    const x = Math.min(limX, Math.max(-limX, desl.x)), y = Math.min(limY, Math.max(-limY, desl.y))
    const g = cv.getContext('2d')!
    g.fillStyle = '#000'
    g.fillRect(0, 0, L, A)
    g.imageSmoothingQuality = 'high'
    g.drawImage(i, (L - l) / 2 + x, (A - a) / 2 + y, l, a)
  }
  useEffect(() => { if (pronto && tela.current) pintar(tela.current) }, [pronto, escala, desl])

  function mover(e: React.PointerEvent) {
    if (!arrasto.current || !tela.current) return
    const cv = tela.current, f = L / cv.getBoundingClientRect().width
    setDesl({ x: arrasto.current.dx + (e.clientX - arrasto.current.x) * f, y: arrasto.current.dy + (e.clientY - arrasto.current.y) * f })
  }

  async function guardar() {
    const cv = document.createElement('canvas')
    cv.width = L; cv.height = A
    pintar(cv)
    let dados = cv.toDataURL('image/jpeg', 0.82)
    // se ainda ficou pesada, aperta mais a qualidade antes de desistir — ninguém quer ouvir "tente outra imagem"
    for (let q = 0.72; dados.length > TETO && q >= 0.5; q -= 0.1) dados = cv.toDataURL('image/jpeg', q)
    if (dados.length > TETO) { void avisar('Esta imagem ficou grande demais mesmo depois de apertada. Tente uma com menos detalhe.'); return }
    setSalvando(true)
    try { await aoGuardar(nome.trim().slice(0, 60) || 'Cenário meu', dados) }
    finally { setSalvando(false) }
  }

  return (
    <Modal titulo="Enquadrar o cenário" onClose={aoSair}>
      <p className="dica">Arraste a imagem para escolher o que aparece e use a barra para aproximar. A proporção dela não muda: o que se move é a janela.</p>
      <canvas
        ref={tela} className="cp-tela" width={L} height={A}
        onPointerDown={e => { arrasto.current = { x: e.clientX, y: e.clientY, dx: desl.x, dy: desl.y }; e.currentTarget.setPointerCapture(e.pointerId) }}
        onPointerMove={mover}
        onPointerUp={() => { arrasto.current = null }}
        onPointerCancel={() => { arrasto.current = null }}
        aria-label="Prévia do cenário; arraste para reposicionar"
      />
      <label>Aproximar<input type="range" min={1} max={3} step={0.05} value={escala} aria-label="Aproximar" onChange={e => setEscala(+e.target.value)} /></label>
      <label>Nome<input type="text" value={nome} maxLength={60} aria-label="Nome do cenário" onChange={e => setNome(e.target.value)} /></label>
      <p className="dica">Este cenário fica só na sua conta: não entra no catálogo, não aparece na comunidade e ninguém mais o vê (RN08).</p>
      <div className="amb-botoes">
        <button className="primario" disabled={!pronto || salvando} onClick={() => void guardar()}>{salvando ? 'Guardando…' : 'Guardar na coleção'}</button>
        <button onClick={aoSair}>Cancelar</button>
      </div>
    </Modal>
  )
}

import { useEffect, useState, type ReactNode } from 'react'
import { carregarImagem } from './store'

export function Modal({ titulo, onClose, children, largo }: { titulo: string; onClose(): void; children: ReactNode; largo?: boolean }) {
  return (
    <div className="veu" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (largo ? ' largo' : '')} role="dialog" aria-label={titulo}>
        <header>
          <h3>{titulo}</h3>
          <button className="icone" onClick={onClose} aria-label="Fechar">×</button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>
  )
}

export function useImagem(id?: string) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let vivo = true
    setSrc(undefined)
    if (id) carregarImagem(id).then(s => vivo && setSrc(s))
    return () => { vivo = false }
  }, [id])
  return src
}

export function Retrato({ id, nome, tam = 48 }: { id?: string; nome: string; tam?: number }) {
  const src = useImagem(id)
  const estilo = { width: tam, height: tam, fontSize: tam * 0.4 }
  return src ? <img className="retrato" style={estilo} src={src} alt={nome} /> : <span className="retrato vazio" style={estilo}>{nome.trim()[0]?.toUpperCase() ?? '?'}</span>
}

export function baixar(blob: Blob, nome: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export const arquivoSeguro = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'livro'

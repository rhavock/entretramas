import { useState } from 'react'
import { useApp } from './store'
import { podeEditar } from './planos'
import Manuscrito from './Manuscrito'
import Universo from './Universo'
import Enredo from './Enredo'
import Capa from './TelaCapa'
import Mapas from './Mapas'
import Exportar from './TelaExportar'
import Norte from './Norte'
import ExtrairIA from './ExtrairIA'
import type { Tela } from './App'

const ABAS = ['Manuscrito', 'Universo', 'Enredo', 'Mapas', 'Capa', 'Norte', 'Exportar'] as const

export default function Oficina({ id, ir, extrair }: { id: string; ir(t: Tela): void; extrair?: boolean }) {
  const { livros, sub, editarLivro, salvoEm } = useApp()
  const livro = livros.find(l => l.id === id)
  const [aba, setAba] = useState<(typeof ABAS)[number]>('Manuscrito')
  const [foco, setFoco] = useState(false)
  const [ia, setIa] = useState(!!extrair)
  const [fichaInicial, setFichaInicial] = useState<string | undefined>()
  if (!livro) return <section className="pagina"><p>Livro não encontrado.</p></section>
  const editavel = podeEditar(sub, livros, id)

  return (
    <section className={'oficina' + (foco ? ' foco' : '')}>
      {!foco && (
        <div className="barra-livro">
          <input className="titulo-livro" value={livro.titulo} disabled={!editavel} aria-label="Título do livro" onChange={e => editarLivro(id, l => { l.titulo = e.target.value })} />
          <input className="autor-livro" value={livro.autor} disabled={!editavel} placeholder="Autor(a)" aria-label="Autor" onChange={e => editarLivro(id, l => { l.autor = e.target.value })} />
          <div className="abas">
            {ABAS.map(a => <button key={a} className={a === aba ? 'ativo' : ''} onClick={() => setAba(a)}>{a}</button>)}
          </div>
          {editavel && <button className="ia" onClick={() => setIa(true)} title="Extrair personagens, lugares, objetos, relações e cenas do manuscrito">✦ Montar universo</button>}
          <span className="salvo">{!editavel ? 'Modo leitura' : salvoEm ? `Salvo às ${new Date(salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Salvamento automático'}</span>
        </div>
      )}
      {!editavel && !foco && (
        <div className="aviso">Este livro está em modo leitura: o texto, as fichas e as imagens continuam disponíveis, e a exportação em DOCX segue liberada. <button className="link" onClick={() => ir({ nome: 'conta' })}>Ver planos</button></div>
      )}
      {aba === 'Manuscrito' && <Manuscrito livro={livro} editavel={editavel} foco={foco} setFoco={setFoco} abrirFicha={f => { setFichaInicial(f); setFoco(false); setAba('Universo') }} />}
      {aba === 'Universo' && <Universo livro={livro} editavel={editavel} inicial={fichaInicial} />}
      {aba === 'Enredo' && <Enredo livro={livro} editavel={editavel} />}
      {aba === 'Mapas' && <Mapas livro={livro} editavel={editavel} abrirFicha={f => { setFichaInicial(f); setAba('Universo') }} />}
      {aba === 'Norte' && <Norte livro={livro} editavel={editavel} />}
      {aba === 'Capa' && <Capa livro={livro} editavel={editavel} />}
      {ia && editavel && <ExtrairIA livro={livro} onClose={() => setIa(false)} />}
      {aba === 'Exportar' && <Exportar livro={livro} editavel={editavel} />}
    </section>
  )
}

import { useEffect, useState } from 'react'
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
type Aba = (typeof ABAS)[number]
const DICAS: Partial<Record<Aba, string>> = { Norte: 'Cronograma: meta, prazo e ritmo de escrita', Enredo: 'Cenas, roteiro, linha do tempo e relações', Universo: 'Fichas, línguas e galeria' }
const abaDoEndereco = (): Aba => { const nome = location.hash.split('/')[3]; return ABAS.find(a => a.toLowerCase() === nome) ?? 'Manuscrito' }

export default function Oficina({ id, ir, extrair }: { id: string; ir(t: Tela): void; extrair?: boolean }) {
  const { livros, sub, editarLivro, salvoEm } = useApp()
  const livro = livros.find(l => l.id === id)
  const [aba, setAbaEstado] = useState<Aba>(abaDoEndereco)
  const setAba = (a: Aba) => { setAbaEstado(a); location.hash = `#/livro/${encodeURIComponent(id)}/${a.toLowerCase()}` }
  useEffect(() => {
    const mudou = () => { if (location.hash.startsWith(`#/livro/${encodeURIComponent(id)}`)) setAbaEstado(abaDoEndereco()) }
    window.addEventListener('hashchange', mudou)
    return () => window.removeEventListener('hashchange', mudou)
  }, [id])
  const [foco, setFoco] = useState(false)
  const [ia, setIa] = useState(!!extrair)
  const [fichaInicial, setFichaInicial] = useState<string | undefined>()
  if (!livro) return <section className="pagina"><p>Livro não encontrado.</p></section>
  const editavel = podeEditar(sub, livros, id)

  return (
    <section className={'oficina' + (foco ? ' foco' : '')}>
      {!foco && (
        <div className="barra-livro">
          <input className="titulo-livro" style={{ width: `${Math.max(8, livro.titulo.length * 0.95 + 2)}ch` }} title={livro.titulo} value={livro.titulo} disabled={!editavel} aria-label="Título do livro" onChange={e => editarLivro(id, l => { l.titulo = e.target.value })} />
          <input className="autor-livro" value={livro.autor} disabled={!editavel} placeholder="Autor(a)" aria-label="Autor" onChange={e => editarLivro(id, l => { l.autor = e.target.value })} />
          <div className="abas">
            {ABAS.map(a => <button key={a} className={a === aba ? 'ativo' : ''} aria-current={a === aba ? 'page' : undefined} title={DICAS[a]} onClick={() => setAba(a)}>{a}</button>)}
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

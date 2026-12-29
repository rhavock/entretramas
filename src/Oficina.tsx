import { useEffect, useRef, useState } from 'react'
import { useFaixaRolavel } from './ui'
import { useApp } from './store'
import { EstadoNuvem } from './TelaNuvem'
import { RitmoCurto } from './Ritmo'
import { sincDisponivel } from './sinc'
import Manuscrito from './Manuscrito'
import Universo from './Universo'
import Enredo from './Enredo'
import Painel from './Painel'
import Capa from './TelaCapa'
import Mapas from './Mapas'
import Exportar from './TelaExportar'
import Norte from './Norte'
import ExtrairIA from './ExtrairIA'
import type { Tela } from './App'
import { HistoricoParte } from './TelaHistorico'
import { PainelDaObra } from './CentralPrivacidade'
import { centralLigada } from './central'
import type { Parte } from './historico'

const ABAS = ['Manuscrito', 'Universo', 'Enredo', 'Painel', 'Mapas', 'Capa', 'Norte', 'Exportar'] as const
type Aba = (typeof ABAS)[number]
const DICAS: Partial<Record<Aba, string>> = { Norte: 'Cronograma: meta, prazo e ritmo de escrita', Enredo: 'Cenas, roteiro e linha do tempo', Painel: 'Quadro de personagens, vínculos e anotações', Universo: 'Fichas, línguas e galeria' }
const abaDoEndereco = (): Aba => { const nome = location.hash.split('/')[3]; return ABAS.find(a => a.toLowerCase() === nome) ?? 'Manuscrito' }

export default function Oficina({ id, ir, extrair, cap, trecho }: { id: string; ir(t: Tela): void; extrair?: boolean; cap?: string; trecho?: string }) {
  const { livros, sub, editarLivro, salvoEm } = useApp()
  const livro = livros.find(l => l.id === id)
  const [aba, setAbaEstado] = useState<Aba>(abaDoEndereco)
  // a biblioteca pode apontar o capítulo em que o autor parou (RF05): o manuscrito abre nele
  const [capInicial, setCapInicial] = useState<string | undefined>(cap)
  const [trechoInicial, setTrechoInicial] = useState<string | undefined>(trecho)
  const setAba = (a: Aba) => { if (a !== 'Manuscrito') setCapInicial(undefined); setAbaEstado(a); location.hash = `#/livro/${encodeURIComponent(id)}/${a.toLowerCase()}` }
  useEffect(() => {
    const mudou = () => { if (location.hash.startsWith(`#/livro/${encodeURIComponent(id)}`)) setAbaEstado(abaDoEndereco()) }
    window.addEventListener('hashchange', mudou)
    return () => window.removeEventListener('hashchange', mudou)
  }, [id])
  const [foco, setFoco] = useState(false)
  const faixa = useRef<HTMLDivElement>(null)
  useFaixaRolavel(faixa, aba, foco)
  /** no celular, o que não é título nem aba fica atrás do ⋯ */
  const [mais, setMais] = useState(false)
  const [ia, setIa] = useState(!!extrair)
  const [fichaInicial, setFichaInicial] = useState<string | undefined>()
  if (!livro) return <section className="pagina"><p>Livro não encontrado.</p></section>
  // modo leitura: ligado e desligado pelo autor, livro a livro
  const editavel = !livro.somenteLeitura
  const [histParte, setHistParte] = useState<Parte | null>(null)
  const [privacidade, setPrivacidade] = useState(false)

  return (
    <section className={'oficina' + (foco ? ' foco' : '')}>
      {/* O título do livro é um campo que se edita, e campo não é cabeçalho: a tela não tinha nível 1
          nenhum, e os rótulos das laterais abriam direto no 4. Este h1 dá à oficina o título que ela já
          mostra — para o leitor de tela e para quem salta de cabeçalho em cabeçalho. Aos olhos não existe. */}
      <h1 className="so-leitores">{livro.titulo || 'Manuscrito sem título'}</h1>
      {!foco && (
        <div className={'barra-livro' + (mais ? ' aberta' : '')}>
          <button className="icone so-celular voltar" aria-label="Voltar para Minhas Obras" title="Voltar para Minhas Obras" onClick={() => ir({ nome: 'biblioteca' })}>←</button>
          <span className="titulo-caixa" data-valor={livro.titulo}><input className="titulo-livro" size={1} title={livro.titulo} value={livro.titulo} disabled={!editavel} aria-label="Título do livro" onChange={e => editarLivro(id, l => { l.titulo = e.target.value })} /></span>
          <input className="autor-livro" value={livro.autor} disabled={!editavel} placeholder="Autor(a)" aria-label="Autor" onChange={e => editarLivro(id, l => { l.autor = e.target.value })} />
          <button className={'icone so-celular mais-livro' + (mais ? ' ativo' : '')} aria-expanded={mais} aria-label="Mais opções do livro" title="Mais opções do livro" onClick={() => setMais(!mais)}>⋯</button>
          <div className="abas" ref={faixa}>
            {ABAS.map(a => <button key={a} className={a === aba ? 'ativo' : ''} aria-current={a === aba ? 'page' : undefined} title={DICAS[a]} onClick={() => setAba(a)}>{a}</button>)}
          </div>
          {editavel && <button className="ia" onClick={() => setIa(true)} title="Extrair personagens, lugares, objetos, vínculos e cenas do manuscrito">✦ Montar universo</button>}
          {(aba === 'Universo' || aba === 'Enredo' || aba === 'Capa') && <button className="trava" title={`Ver como ${aba === 'Capa' ? 'a Capa' : 'o ' + aba} estava antes das últimas mudanças e voltar, se quiser`} onClick={() => setHistParte(aba.toLowerCase() as Parte)}>Histórico</button>}
          {centralLigada() && <button className="trava" data-novo="privacidade" title="Privacidade deste manuscrito: quem alcança a obra, o que a Strella pode ler e os certificados de integridade" onClick={() => setPrivacidade(true)}>🔒 Privado</button>}
          <button className={'trava' + (editavel ? '' : ' ativo')} aria-pressed={!editavel} title={editavel ? 'Travar o livro para ler e consultar sem alterar nada por engano' : 'Voltar a editar este livro'} onClick={() => editarLivro(id, l => { l.somenteLeitura = l.somenteLeitura ? undefined : true })}>{editavel ? 'Modo leitura' : 'Voltar a editar'}</button>
          <span className="salvo">{!editavel ? 'Somente leitura' : salvoEm ? `Salvo às ${new Date(salvoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Salvamento automático'}</span>
          {editavel && <RitmoCurto barra />}
          {sincDisponivel() && <EstadoNuvem />}
        </div>
      )}
      {!editavel && !foco && (
        <div className="aviso">Este livro está em modo leitura: dá para ler, consultar as fichas e exportar, mas nada é alterado. <button className="link" onClick={() => editarLivro(id, l => { l.somenteLeitura = undefined })}>Voltar a editar</button></div>
      )}
      {aba === 'Manuscrito' && <Manuscrito livro={livro} editavel={editavel} foco={foco} setFoco={setFoco} capInicial={capInicial} trechoInicial={trechoInicial} abrirFicha={f => { setFichaInicial(f); setFoco(false); setAba('Universo') }} />}
      {aba === 'Universo' && <Universo livro={livro} editavel={editavel} inicial={fichaInicial} />}
      {aba === 'Enredo' && <Enredo livro={livro} editavel={editavel} />}
      {aba === 'Painel' && <Painel livro={livro} editavel={editavel} analisar={() => setIa(true)} abrirFicha={f => { setFichaInicial(f); setAba('Universo') }} abrirCapitulo={(c, trecho) => { setTrechoInicial(trecho); setCapInicial(c); setAba('Manuscrito') }} />}
      {aba === 'Mapas' && <Mapas livro={livro} editavel={editavel} abrirFicha={f => { setFichaInicial(f); setAba('Universo') }} />}
      {aba === 'Norte' && <Norte livro={livro} editavel={editavel} />}
      {aba === 'Capa' && <Capa livro={livro} editavel={editavel} />}
      {histParte && <HistoricoParte livro={livro} parte={histParte} editavel={editavel} onClose={() => setHistParte(null)} />}
      {privacidade && <PainelDaObra livro={livro} onClose={() => setPrivacidade(false)} />}
      {ia && editavel && <ExtrairIA livro={livro} onClose={() => setIa(false)} />}
      {aba === 'Exportar' && <Exportar livro={livro} editavel={editavel} />}
    </section>
  )
}

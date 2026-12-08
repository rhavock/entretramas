import { useState } from 'react'
import logo from './logo.png'
import { useApp } from './store'
import { conferirConvite } from './extracao'

/** Porta do teste fechado: o app só abre depois que o serviço reconhece o código de convite. */
export default function Convite() {
  const setSub = useApp(s => s.setSub)
  const [codigo, setCodigo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')

  async function entrar(e: React.FormEvent) {
    e.preventDefault()
    const c = codigo.trim()
    if (!c || ocupado) return
    setOcupado(true)
    setErro('')
    try {
      const nome = await conferirConvite(c)
      setSub(s => ({ ...s, convite: { codigo: c, nome } }))
    } catch (x) { setErro((x as Error).message) } finally { setOcupado(false) }
  }

  return (
    <div className="app">
      <header className="topo"><span className="marca"><img src={logo} alt="Entretramas" /></span></header>
      <main>
        <section className="pagina convite">
          <h1>Teste fechado</h1>
          <p className="sub">O Entretramas está aberto, por enquanto, só para convidados.</p>
          <form className="bloco" onSubmit={entrar}>
            <label>Código de convite<input autoFocus value={codigo} autoComplete="off" autoCapitalize="characters" spellCheck={false} placeholder="TRAMA-XXXX-XXXX" onChange={e => setCodigo(e.target.value)} /></label>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            <div className="rodape"><button className="primario" disabled={!codigo.trim() || ocupado}>{ocupado ? 'Conferindo…' : 'Entrar'}</button></div>
            <p className="dica">O código é conferido uma vez e fica guardado neste navegador; nas próximas visitas o app abre direto, mesmo sem internet. Seus livros ficam guardados só neste aparelho: quem tem outro convite não vê o que você escreve.</p>
          </form>
        </section>
      </main>
    </div>
  )
}

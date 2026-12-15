// Porta do app no site publicado: entrar na conta ou criar uma. O formulário de cadastro também é usado em
// "Minha conta". O cadastro só acontece com um código de convite.
import { useState } from 'react'
import logo from './logo.png'
import { aceitarTermos, criarConta, entrarNaConta, sairDaConta, SENHA_MIN } from './sessao'
import { LinkPrivacidade } from './Privacidade'
import { LinkTermos } from './Termos'
import { Dialogos } from './ui'
import { useApp } from './store'

/** Formulário de entrar ou criar conta. `convite`, quando vem, é o que já está guardado neste navegador. */
export function FormConta({ modo, convite, aoTerminar }: { modo: 'entrar' | 'criar'; convite?: string; aoTerminar?(): void }) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [deNovo, setDeNovo] = useState('')
  const [codigo, setCodigo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [aceito, setAceito] = useState(false)
  const criar = modo === 'criar'
  const pronto = !!email.trim() && (criar ? !!nome.trim() && senha.length >= SENHA_MIN && senha === deNovo && !!(convite || codigo.trim()) && aceito : !!senha)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!pronto || ocupado) return
    setOcupado(true); setErro('')
    try {
      if (criar) await criarConta({ nome: nome.trim(), email: email.trim(), senha, convite: convite || codigo.trim() })
      else await entrarNaConta(email.trim(), senha)
      aoTerminar?.()
    } catch (x) { setErro((x as Error).message); setOcupado(false) }
  }

  return (
    <form onSubmit={enviar}>
      {criar && !convite && <label>Código de convite<input autoFocus value={codigo} autoComplete="off" spellCheck={false} placeholder="como você recebeu" onChange={e => setCodigo(e.target.value)} /></label>}
      {criar && <label>Seu nome<input autoFocus={!!convite} value={nome} autoComplete="name" maxLength={80} onChange={e => setNome(e.target.value)} /></label>}
      <label>E-mail<input type="email" autoFocus={!criar} value={email} autoComplete="email" spellCheck={false} onChange={e => setEmail(e.target.value)} /></label>
      <label>{criar ? `Senha (mínimo de ${SENHA_MIN} caracteres)` : 'Senha'}<input type="password" value={senha} autoComplete={criar ? 'new-password' : 'current-password'} onChange={e => setSenha(e.target.value)} /></label>
      {criar && <label>Repita a senha<input type="password" value={deNovo} autoComplete="new-password" onChange={e => setDeNovo(e.target.value)} /></label>}
      {criar && deNovo.length > 0 && senha !== deNovo && <p className="dica">As duas senhas ainda não são iguais.</p>}

      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {criar && <p className="dica">Guarde bem a senha: ainda não há recuperação por e-mail. O serviço guarda o seu nome, o e-mail e a senha em forma embaralhada, que não pode ser lida. Seus livros ficam neste aparelho e na nuvem da sua conta. <LinkPrivacidade>Privacidade</LinkPrivacidade></p>}
      {criar && <label className="aceite"><input type="checkbox" id="aceite-termos" checked={aceito} onChange={e => setAceito(e.target.checked)} /><span>Li e concordo com os <LinkTermos>Termos e condições</LinkTermos> e com a <LinkPrivacidade>Privacidade</LinkPrivacidade> do Entretramas.</span></label>}
      <div className="rodape"><button className="primario" disabled={!pronto || ocupado}>{ocupado ? 'Um instante…' : criar ? 'Criar conta' : 'Entrar'}</button></div>
    </form>
  )
}

/** Para quem já tinha conta quando os Termos chegaram (ou mudaram): pede o aceite antes de abrir a oficina. */
export function PedirAceite() {
  const nome = useApp(s => s.sub.conta?.nome)
  const [aceito, setAceito] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  async function confirmar(e: React.FormEvent) {
    e.preventDefault()
    if (!aceito || ocupado) return
    setOcupado(true); setErro('')
    try { await aceitarTermos() } catch (x) { setErro((x as Error).message); setOcupado(false) }
  }
  return (
    <div className="app">
      <header className="topo"><span className="marca"><img src={logo} alt="Entretramas" /></span></header>
      <main>
        <section className="pagina entrada">
          <h1>Termos e condições</h1>
          <p className="sub">{nome ? `${nome}, os` : 'Os'} Termos e condições e a Privacidade do Entretramas foram atualizados: agora incluem a Comunidade. Para continuar usando a sua conta, leia e confirme que concorda. Os seus livros continuam guardados, do jeito que estavam.</p>
          <div className="bloco">
            <form onSubmit={confirmar}>
              <label className="aceite"><input type="checkbox" id="aceite-termos-conta" checked={aceito} onChange={e => setAceito(e.target.checked)} /><span>Li e concordo com os <LinkTermos>Termos e condições</LinkTermos> e com a <LinkPrivacidade>Privacidade</LinkPrivacidade> do Entretramas.</span></label>
              {erro && <div className="aviso erro" role="alert">{erro}</div>}
              <div className="rodape"><button className="primario" disabled={!aceito || ocupado}>{ocupado ? 'Um instante…' : 'Concordar e continuar'}</button></div>
            </form>
            <p className="dica">Não concorda? <button type="button" className="link" onClick={() => void sairDaConta()}>Sair da conta</button>. Os livros guardados neste aparelho não são apagados, e a conta pode ser excluída em Minha conta depois do aceite ou a pedido, pelo contato que está nos Termos.</p>
          </div>
        </section>
      </main>
      <Dialogos />
    </div>
  )
}

export default function Entrada() {
  // quem já usava o app só com o código de convite cria a conta com ele, sem digitar de novo
  const guardado = useApp(s => s.sub.convite?.codigo)
  const [modo, setModo] = useState<'entrar' | 'criar'>(guardado ? 'criar' : 'entrar')
  return (
    <div className="app">
      <header className="topo"><span className="marca"><img src={logo} alt="Entretramas" /></span></header>
      <main>
        <section className="pagina entrada">
          <h1>{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
          <p className="sub">{modo === 'entrar' ? 'Entre com o e-mail e a senha da sua conta.' : guardado ? 'O Entretramas agora pede uma conta. Crie a sua: o convite que você já usava neste navegador vale para ela, e os seus livros continuam aqui.' : 'O cadastro é só por convite: informe o código que você recebeu. Com a conta você entra em qualquer aparelho e os seus livros ficam guardados na nuvem.'}</p>
          <div className="bloco">
            <FormConta key={modo} modo={modo} convite={modo === 'criar' ? guardado : undefined} />
            <p className="dica">{modo === 'entrar'
              ? <>Recebeu um convite? <button type="button" className="link" onClick={() => setModo('criar')}>Criar conta</button></>
              : <>Já tem conta? <button type="button" className="link" onClick={() => setModo('entrar')}>Entrar</button></>}</p>
          </div>
          <p className="dica"><LinkPrivacidade>Privacidade: o que o Entretramas guarda e onde</LinkPrivacidade> · <LinkTermos>Termos e condições</LinkTermos></p>
        </section>
      </main>
      <Dialogos />
    </div>
  )
}

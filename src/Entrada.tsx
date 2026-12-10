// Porta do app no site publicado: entrar na conta ou criar uma. O formulário de cadastro também é usado em
// "Conta e planos", por quem já estava dentro só com o convite.
import { useState } from 'react'
import logo from './logo.png'
import { criarConta, entrarNaConta, SENHA_MIN } from './sessao'
import { LinkPrivacidade } from './Privacidade'
import { Dialogos } from './ui'

/** Formulário de entrar ou criar conta. `convite`, quando vem, é o que já está guardado neste navegador. */
export function FormConta({ modo, convite, aoTerminar }: { modo: 'entrar' | 'criar'; convite?: string; aoTerminar?(): void }) {
  const [nome, setNome] = useState('')
  const [email, setEmail] = useState('')
  const [senha, setSenha] = useState('')
  const [deNovo, setDeNovo] = useState('')
  const [codigo, setCodigo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const criar = modo === 'criar'
  const pronto = !!email.trim() && (criar ? !!nome.trim() && senha.length >= SENHA_MIN && senha === deNovo : !!senha)

  async function enviar(e: React.FormEvent) {
    e.preventDefault()
    if (!pronto || ocupado) return
    setOcupado(true); setErro('')
    try {
      if (criar) await criarConta({ nome: nome.trim(), email: email.trim(), senha, convite: convite ?? codigo.trim() })
      else await entrarNaConta(email.trim(), senha)
      aoTerminar?.()
    } catch (x) { setErro((x as Error).message); setOcupado(false) }
  }

  return (
    <form onSubmit={enviar}>
      {criar && <label>Seu nome<input autoFocus value={nome} autoComplete="name" maxLength={80} onChange={e => setNome(e.target.value)} /></label>}
      <label>E-mail<input type="email" autoFocus={!criar} value={email} autoComplete="email" spellCheck={false} onChange={e => setEmail(e.target.value)} /></label>
      <label>{criar ? `Senha (mínimo de ${SENHA_MIN} caracteres)` : 'Senha'}<input type="password" value={senha} autoComplete={criar ? 'new-password' : 'current-password'} onChange={e => setSenha(e.target.value)} /></label>
      {criar && <label>Repita a senha<input type="password" value={deNovo} autoComplete="new-password" onChange={e => setDeNovo(e.target.value)} /></label>}
      {criar && deNovo.length > 0 && senha !== deNovo && <p className="dica">As duas senhas ainda não são iguais.</p>}
      {criar && convite === undefined && <label>Código de convite (se você recebeu um)<input value={codigo} autoComplete="off" spellCheck={false} placeholder="opcional" onChange={e => setCodigo(e.target.value)} /></label>}
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {criar && <p className="dica">Guarde bem a senha: ainda não há recuperação por e-mail. O serviço guarda o seu nome, o e-mail e a senha em forma embaralhada, que não pode ser lida. Seus livros continuam só neste aparelho. <LinkPrivacidade>Privacidade</LinkPrivacidade></p>}
      <div className="rodape"><button className="primario" disabled={!pronto || ocupado}>{ocupado ? 'Um instante…' : criar ? 'Criar conta' : 'Entrar'}</button></div>
    </form>
  )
}

export default function Entrada() {
  const [modo, setModo] = useState<'entrar' | 'criar'>('entrar')
  return (
    <div className="app">
      <header className="topo"><span className="marca"><img src={logo} alt="Entretramas" /></span></header>
      <main>
        <section className="pagina entrada">
          <h1>{modo === 'entrar' ? 'Entrar' : 'Criar conta'}</h1>
          <p className="sub">{modo === 'entrar' ? 'Entre com o e-mail e a senha da sua conta.' : 'Com a conta você entra em qualquer aparelho. O teste gratuito dura 7 dias, sem cartão.'}</p>
          <div className="bloco">
            <FormConta key={modo} modo={modo} />
            <p className="dica">{modo === 'entrar'
              ? <>Ainda não tem conta? <button type="button" className="link" onClick={() => setModo('criar')}>Criar conta</button></>
              : <>Já tem conta? <button type="button" className="link" onClick={() => setModo('entrar')}>Entrar</button></>}</p>
          </div>
          <p className="dica"><LinkPrivacidade>Privacidade: o que o Entretramas guarda e onde</LinkPrivacidade></p>
        </section>
      </main>
      <Dialogos />
    </div>
  )
}

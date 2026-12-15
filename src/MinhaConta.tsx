// Bloco "Sua conta" de Minha conta: quem entrou vê os dados, sai, troca a senha ou exclui a conta;
// quem está dentro só com o convite é chamado a criar a conta.
import { useState } from 'react'
import { useApp } from './store'
import { EXIGE_CONVITE } from './extracao'
import { excluirConta, sairDaConta, SENHA_MIN, trocarSenha } from './sessao'
import { FormConta } from './Entrada'
import { confirmar, Modal } from './ui'
import { LinkPrivacidade } from './Privacidade'
import { LinkTermos } from './Termos'

export function MinhaConta() {
  const sub = useApp(s => s.sub)
  const [janela, setJanela] = useState<'criar' | 'entrar' | 'senha' | 'excluir' | null>(null)
  const [atual, setAtual] = useState('')
  const [nova, setNova] = useState('')
  const [deNovo, setDeNovo] = useState('')
  const [erro, setErro] = useState('')
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  if (!EXIGE_CONVITE) return null
  const abrir = (j: typeof janela) => { setJanela(j); setAtual(''); setNova(''); setDeNovo(''); setErro(''); setMsg('') }
  const tentar = async (fn: () => Promise<unknown>, depois: () => void) => { setOcupado(true); setErro(''); try { await fn(); depois() } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) } }

  async function sair() {
    if (await confirmar('Sair da conta neste navegador? Os livros dela continuam na nuvem da conta e também ficam guardados aqui; quem entrar com outra conta não os vê na estante. Eles não são cifrados: se o aparelho não é seu, faça antes uma cópia e exclua os livros.', 'Sair', false)) await sairDaConta()
  }

  return (
    <div className="bloco">
      <h3>Sua conta</h3>
      {sub.conta ? <>
        <p><strong>{sub.conta.nome}</strong> · {sub.conta.email}</p>
        {msg && <div className="aviso">{msg}</div>}
        <div className="acoes"><button onClick={sair}>Sair</button><button onClick={() => abrir('senha')}>Trocar a senha</button><button className="link perigo" onClick={() => abrir('excluir')}>Excluir a conta</button></div>
      </> : <>
        <p>Você está usando o Entretramas só com o código de convite, que vale neste navegador. Crie a sua conta para entrar em outros aparelhos com e-mail e senha; o que você já publicou no Portal e guardou na nuvem passa para ela.</p>
        <div className="acoes"><button className="primario" onClick={() => abrir('criar')}>Criar minha conta</button><button onClick={() => abrir('entrar')}>Já tenho conta: entrar</button></div>
      </>}

      <p className="dica"><LinkPrivacidade>O que o Entretramas guarda sobre você</LinkPrivacidade> · <LinkTermos>Termos e condições</LinkTermos></p>
      {janela === 'criar' && <Modal titulo="Criar minha conta" onClose={() => setJanela(null)}><FormConta modo="criar" convite={sub.convite?.codigo ?? ''} aoTerminar={() => setJanela(null)} /></Modal>}
      {janela === 'entrar' && <Modal titulo="Entrar na conta" onClose={() => setJanela(null)}><FormConta modo="entrar" aoTerminar={() => setJanela(null)} /></Modal>}
      {janela === 'senha' && (
        <Modal titulo="Trocar a senha" onClose={() => setJanela(null)}>
          <form onSubmit={e => { e.preventDefault(); void tentar(() => trocarSenha(atual, nova), () => { setJanela(null); setMsg('Senha trocada. Os outros aparelhos em que você estava vão pedir a senha nova.') }) }}>
            <label>Senha atual<input type="password" autoFocus autoComplete="current-password" value={atual} onChange={e => setAtual(e.target.value)} /></label>
            <label>Senha nova (mínimo de {SENHA_MIN} caracteres)<input type="password" autoComplete="new-password" value={nova} onChange={e => setNova(e.target.value)} /></label>
            <label>Repita a senha nova<input type="password" autoComplete="new-password" value={deNovo} onChange={e => setDeNovo(e.target.value)} /></label>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            <p className="dica">Esta é a senha da conta. A senha da cópia extra da estante, se você criou uma, é outra e não muda aqui.</p>
            <div className="rodape"><button type="button" onClick={() => setJanela(null)}>Cancelar</button><button className="primario" disabled={ocupado || !atual || nova.length < SENHA_MIN || nova !== deNovo}>Trocar a senha</button></div>
          </form>
        </Modal>
      )}
      {janela === 'excluir' && (
        <Modal titulo="Excluir a conta" onClose={() => setJanela(null)}>
          <form onSubmit={e => { e.preventDefault(); void tentar(() => excluirConta(atual), () => setJanela(null)) }}>
            <p>Excluir a conta apaga do serviço o seu cadastro, o que você publicou no Portal, os livros guardados na nuvem, as penas e a cópia extra da estante. <strong>Isso não pode ser desfeito.</strong> Os livros guardados neste navegador não são tocados: ficam na estante e passam para a próxima conta que entrar aqui.</p>
            <label>Confirme com a senha da conta<input type="password" autoFocus autoComplete="current-password" value={atual} onChange={e => setAtual(e.target.value)} /></label>
            {erro && <div className="aviso erro" role="alert">{erro}</div>}
            <div className="rodape"><button type="button" onClick={() => setJanela(null)}>Cancelar</button><button className="perigo" disabled={ocupado || !atual}>Excluir definitivamente</button></div>
          </form>
        </Modal>
      )}
    </div>
  )
}

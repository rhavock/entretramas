import { useEffect, useState } from 'react'
import { useApp } from './store'
import { acesso, creditos, PLANOS } from './planos'
import Biblioteca from './Biblioteca'
import Oficina from './Oficina'
import Conta from './Conta'
import Portal from './Portal'
import Ambiente, { CenarioFundo } from './Ambiente'
import { Dialogos } from './ui'
import Entrada from './Entrada'
import { conferirSessao } from './sessao'
import { retomarSinc } from './sinc'
import { LinkPrivacidade } from './Privacidade'
import { EXIGE_CONVITE } from './extracao'
import Conquistas, { AvisoConquista } from './Conquistas'
import logo from './logo.png'

export type Tela = { nome: 'biblioteca' } | { nome: 'livro'; id: string; extrair?: boolean } | { nome: 'conta' } | { nome: 'portal' } | { nome: 'conquistas' }

/** A tela aberta fica no endereço (#/livro/<id>/<aba>, #/portal, #/conta): voltar do navegador e recarregar funcionam. */
function telaDoEndereco(): Tela {
  const [, a, b] = location.hash.split('/')
  return a === 'conquistas' ? { nome: 'conquistas' } : a === 'portal' ? { nome: 'portal' } : a === 'conta' ? { nome: 'conta' } : a === 'livro' && b ? { nome: 'livro', id: decodeURIComponent(b) } : { nome: 'biblioteca' }
}

export default function App() {
  const { pronto, iniciar, sub, erro } = useApp()
  const [tela, setTelaEstado] = useState<Tela>(telaDoEndereco)
  const setTela = (t: Tela) => {
    setTelaEstado(t)
    const alvo = t.nome === 'livro' ? `#/livro/${encodeURIComponent(t.id)}` : t.nome === 'biblioteca' ? '#/' : '#/' + t.nome
    if (!(t.nome === 'livro' && location.hash.startsWith(alvo + '/')) && location.hash !== alvo) location.hash = alvo
  }
  useEffect(() => {
    const mudou = () => setTelaEstado(antes => { const t = telaDoEndereco(); return t.nome === 'livro' && antes.nome === 'livro' && antes.id === t.id ? antes : t })
    window.addEventListener('hashchange', mudou)
    return () => window.removeEventListener('hashchange', mudou)
  }, [])
  useEffect(() => { iniciar() }, [iniciar])
  useEffect(() => { if (pronto) void conferirSessao() }, [pronto])
  // a sincronização é da conta: retoma quando a estante aberta é a dela
  const donoLocal = useApp(s => s.donoLocal), emailConta = useApp(s => s.sub.conta?.email)
  useEffect(() => { if (pronto && emailConta && donoLocal === emailConta) void retomarSinc() }, [pronto, donoLocal, emailConta])
  if (!pronto) return <p className="carregando">Abrindo sua oficina…</p>

  if (EXIGE_CONVITE && !sub.conta && !sub.convite) return <Entrada />

  const ac = acesso(sub)
  const cr = creditos(sub)
  const rotulo = ac.tipo === 'convidado' ? `Convidado${ac.nome ? ' · ' + ac.nome : ''}` : ac.tipo === 'teste' ? `Teste gratuito · ${ac.dias} ${ac.dias === 1 ? 'dia' : 'dias'}` : ac.tipo === 'plano' ? `Plano ${PLANOS[ac.plano].nome}` : 'Modo leitura'

  return (
    <div className="app">
      <CenarioFundo />
      <header className="topo">
        <button className="marca" title="Ir para a Biblioteca" onClick={() => setTela({ nome: 'biblioteca' })}><img src={logo} alt="Entretramas" /></button>
        <nav>
          <button className={tela.nome !== 'conta' && tela.nome !== 'portal' && tela.nome !== 'conquistas' ? 'ativo' : ''} aria-current={tela.nome !== 'conta' && tela.nome !== 'portal' && tela.nome !== 'conquistas' ? 'page' : undefined} onClick={() => setTela({ nome: 'biblioteca' })}>Biblioteca</button>
          <button className={tela.nome === 'portal' ? 'ativo' : ''} aria-current={tela.nome === 'portal' ? 'page' : undefined} onClick={() => setTela({ nome: 'portal' })}>Portal do Escritor</button>
          <button className={tela.nome === 'conquistas' ? 'ativo' : ''} aria-current={tela.nome === 'conquistas' ? 'page' : undefined} onClick={() => setTela({ nome: 'conquistas' })}>Conquistas</button>
          <button className={tela.nome === 'conta' ? 'ativo' : ''} aria-current={tela.nome === 'conta' ? 'page' : undefined} onClick={() => setTela({ nome: 'conta' })}>Conta e planos</button>
        </nav>
        <Ambiente />
        <button className={'selo ' + ac.tipo} onClick={() => setTela({ nome: 'conta' })} title="Ver assinatura">
          {rotulo}{ac.tipo !== 'expirado' && <> · {cr.saldo} {cr.saldo === 1 ? 'crédito' : 'créditos'} de imagem</>}
        </button>
      </header>
      {erro && <div className="aviso erro">{erro}</div>}
      {ac.tipo === 'expirado' && tela.nome !== 'conta' && (
        <div className="aviso">
          Seu acesso terminou. Todos os livros continuam aqui, em modo leitura e com exportação em DOCX.{' '}
          <button className="link" onClick={() => setTela({ nome: 'conta' })}>Ver planos</button>
        </div>
      )}
      <main>
        {tela.nome === 'biblioteca' && <Biblioteca ir={setTela} />}
        {tela.nome === 'livro' && <Oficina key={tela.id} id={tela.id} extrair={tela.extrair} ir={setTela} />}
        {tela.nome === 'conta' && <Conta />}
        {tela.nome === 'portal' && <Portal />}
        {tela.nome === 'conquistas' && <Conquistas irConta={() => setTela({ nome: 'conta' })} />}
      </main>
      <Dialogos />
      <AvisoConquista />
      <footer className="versao" title="Versão do Entretramas que está aberta agora">
        Entretramas · versão 0.{__VERSAO__.numero} · {__VERSAO__.commit} · {__VERSAO__.local ? `cópia local em desenvolvimento, aberta em ${__VERSAO__.data}` : `publicada em ${__VERSAO__.data}`} · <LinkPrivacidade>Privacidade</LinkPrivacidade>
      </footer>
    </div>
  )
}

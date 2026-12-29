import { naFila, useAvisosCatalogo, useVigiaDeAvisos } from './avisosCatalogo'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { usePreferenciasDaConta } from './preferencias'
import { useApp } from './store'
import Admin from './Admin'
import Biblioteca from './Biblioteca'
import Oficina from './Oficina'
import Conta from './Conta'
import Catalogo from './Catalogo'
import Comunidade, { FotoDePerfil, SinoDeAvisos, useMeuPerfil } from './Comunidade'
import { BotaoConvites } from './Convites'
import { AvisosDeNovidade, LinkNovidades } from './Novidades'
import Ambiente, { CenarioFundo } from './Ambiente'
import { CELULAR, Dialogos, useFaixaRolavel, useTela } from './ui'
import Entrada, { PedirAceite } from './Entrada'
import { conferirSessao } from './sessao'
import { retomarSinc } from './sinc'
import { LinkPrivacidade } from './Privacidade'
import Verificar from './Verificar'
import { LinkTermos } from './Termos'
import { EXIGE_CONVITE } from './extracao'
import Feed from './TelaFeed'
import SalasBeta from './SalasBeta'
import LeituraBeta from './LeituraBeta'
import Conquistas, { AvisoConquista } from './Conquistas'
import Perfil from './Perfil'
import { BuscaNoTopo, Resultados, type Filtro } from './BuscaPublica'
import logo from './logo.png'

export type Tela = { nome: 'biblioteca' } | { nome: 'livro'; id: string; extrair?: boolean; /** capítulo em que o editor reabre: a retomada da escrita volta ao ponto em que o autor parou */ cap?: string; /** trecho que o editor procura ao abrir, vindo de um comentário */ trecho?: string } | { nome: 'conta' } | { nome: 'portal' } | { nome: 'feed'; /** publicação que o aviso do sino abre */ post?: string; comentario?: string } | { nome: 'beta'; sala?: string; /** comentário que o aviso do sino abre */ comentario?: string; /** obra para uma sala nova */ livro?: string } | { nome: 'leitura'; codigo: string } | { nome: 'comunidade' } | { nome: 'catalogo' } | { nome: 'conquistas' } | { nome: 'admin' } | { nome: 'perfil'; quem: string } | { nome: 'verificar'; chave: string } | { nome: 'busca'; termo: string; filtro: Filtro }

/** Um endereço copiado do papel pode vir truncado: decodeURIComponent estoura num % solto, e isso abriria o app em branco. */
const trecho = (v = '') => { try { return decodeURIComponent(v) } catch { return v } }

/** A tela aberta fica no endereço (#/livro/<id>/<aba>, #/portal, #/conta): voltar do navegador e recarregar funcionam. */
function telaDoEndereco(): Tela {
  const [, a, b, c] = location.hash.split('/')
  // a busca leva o termo e o filtro no endereço: recarregar a página e voltar do navegador devolvem o mesmo resultado
  if (a === 'busca' && b) return { nome: 'busca', termo: trecho(b), filtro: (c === 'livros' || c === 'autores' ? c : 'todos') }
  if (a === 'leitura' && b) return { nome: 'leitura', codigo: trecho(b) }
  if (a === 'beta') return b === 'nova' ? { nome: 'beta', livro: trecho(c) } : { nome: 'beta', sala: trecho(b), comentario: trecho(c) }
  return a === 'verificar' ? { nome: 'verificar', chave: trecho(b) } : a === 'perfil' ? { nome: 'perfil', quem: trecho(b) } : a === 'admin' ? { nome: 'admin' } : a === 'feed' ? { nome: 'feed', post: trecho(b), comentario: trecho(c) } : a === 'conquistas' ? { nome: 'conquistas' } : a === 'catalogo' ? { nome: 'catalogo' } : a === 'portal' ? { nome: 'portal' } : a === 'comunidade' ? { nome: 'comunidade' } : a === 'conta' ? { nome: 'conta' } : a === 'livro' && b ? { nome: 'livro', id: trecho(b) } : { nome: 'biblioteca' }
}

/**
 * A espera da abertura. Se a leitura do que está guardado falhar, ou demorar demais, a tela diz o que houve e oferece
 * tentar de novo, em vez de ficar parada para sempre. Nada é gravado enquanto a estante não abrir.
 */
function Abrindo() {
  const falha = useApp(s => s.falhaAbrir), iniciar = useApp(s => s.iniciar)
  const [demora, setDemora] = useState(false)
  useEffect(() => { const t = setTimeout(() => setDemora(true), 10_000); return () => clearTimeout(t) }, [])
  if (!falha && !demora) return <p className="carregando">Abrindo sua oficina…</p>
  return (
    <div className="carregando" role="alert">
      <p>{falha ? 'Não consegui abrir a sua oficina.' : 'Está demorando mais que o normal para abrir a sua oficina.'}</p>
      <p className="dica">Os seus livros continuam guardados neste navegador: nada foi apagado nem gravado por cima. Feche outras abas do Entretramas e tente de novo.{falha && <><br />O navegador respondeu: {falha}</>}</p>
      <p><button className="primario" onClick={() => void iniciar()}>Tentar de novo</button> <button onClick={() => location.reload()}>Recarregar a página</button></p>
    </div>
  )
}

export default function App() {
  const { pronto, iniciar, sub, erro } = useApp()
  const [tela, setTelaEstado] = useState<Tela>(telaDoEndereco)
  const setTela = (t: Tela) => {
    setTelaEstado(t)
    const alvo = t.nome === 'leitura' ? `#/leitura/${encodeURIComponent(t.codigo)}` : t.nome === 'beta' ? '#/beta' + (t.sala ? '/' + encodeURIComponent(t.sala) + (t.comentario ? '/' + encodeURIComponent(t.comentario) : '') : t.livro ? '/nova/' + encodeURIComponent(t.livro) : '') : t.nome === 'busca' ? `#/busca/${encodeURIComponent(t.termo)}/${t.filtro}` : t.nome === 'livro' ? `#/livro/${encodeURIComponent(t.id)}` : t.nome === 'perfil' ? `#/perfil/${encodeURIComponent(t.quem)}` : t.nome === 'verificar' ? `#/verificar/${encodeURIComponent(t.chave)}` : t.nome === 'biblioteca' ? '#/' : '#/' + t.nome
    if (!(t.nome === 'livro' && location.hash.startsWith(alvo + '/')) && location.hash !== alvo) location.hash = alvo
  }
  useEffect(() => {
    const mudou = () => setTelaEstado(antes => { const t = telaDoEndereco(); return (t.nome === 'livro' && antes.nome === 'livro' && antes.id === t.id) || (t.nome === 'catalogo' && antes.nome === 'catalogo') ? antes : t })
    window.addEventListener('hashchange', mudou)
    return () => window.removeEventListener('hashchange', mudou)
  }, [])
  // a vista da biblioteca e a atmosfera da oficina seguem a conta, não este navegador (RF04, RN02, CA02)
  usePreferenciasDaConta()
  useEffect(() => { iniciar() }, [iniciar])
  useEffect(() => { if (pronto) void conferirSessao() }, [pronto])
  // a sincronização é da conta: retoma quando a estante aberta é a dela
  const meuPerfil = useMeuPerfil()
  const donoLocal = useApp(s => s.donoLocal), emailConta = useApp(s => s.sub.conta?.email)
  useEffect(() => { if (pronto && emailConta && donoLocal === emailConta) void retomarSinc() }, [pronto, donoLocal, emailConta])
  const nav = useRef<HTMLElement | null>(null)
  useFaixaRolavel(nav, tela.nome, pronto)
  // Tela nova começa do alto: o <main> é um só, e guardava a rolagem da tela anterior.
  const corpo = useRef<HTMLElement | null>(null)
  const quem = tela.nome === 'perfil' ? tela.quem : tela.nome === 'beta' ? tela.sala ?? '' : ''
  useLayoutEffect(() => { if (corpo.current) corpo.current.scrollTop = 0 }, [tela.nome, quem])
  const celular = useTela(CELULAR)
  useVigiaDeAvisos()
  const filaCatalogo = useAvisosCatalogo(s => naFila(s.fila))
  if (!pronto) return <Abrindo />

  // a verificação de certificado é para quem recebeu o documento: abre sem conta e sem convite
  if (tela.nome === 'verificar' && tela.chave) return <Verificar chave={tela.chave} sair={() => setTela({ nome: 'biblioteca' })} />
  // a leitura beta também: quem foi convidado por um autor não precisa ter conta
  if (tela.nome === 'leitura') return <LeituraBeta key={tela.codigo} codigo={tela.codigo} sair={() => setTela({ nome: 'biblioteca' })} />
  if (EXIGE_CONVITE && !sub.conta) return <Entrada />
  if (sub.conta?.aceite === false) return <PedirAceite />

  const fora = tela.nome === 'busca' || tela.nome === 'conta' || tela.nome === 'catalogo' || tela.nome === 'portal' || tela.nome === 'perfil' || tela.nome === 'feed' || tela.nome === 'comunidade' || tela.nome === 'conquistas' || tela.nome === 'admin'
  // Meu Perfil e a página pública são a mesma tela por dois endereços: #/portal, do menu, e #/perfil/, de
  // quem chega por um link. Sem esta segunda metade, o segundo acendia Minhas Obras — que nem é onde se está.
  const naMinhaPagina = tela.nome === 'portal' || (tela.nome === 'perfil' && !tela.quem)

  const rodape = (
    <footer className="versao" title="Versão do Entretramas que está aberta agora">
      Entretramas · versão 0.{__VERSAO__.numero} · {__VERSAO__.commit} · {__VERSAO__.local ? `cópia local em desenvolvimento, aberta em ${__VERSAO__.data}` : `publicada em ${__VERSAO__.data}`} · <LinkNovidades>Novidades</LinkNovidades> · <LinkPrivacidade>Privacidade</LinkPrivacidade> · <LinkTermos>Termos</LinkTermos>
    </footer>
  )

  return (
    <div className="app">
      <CenarioFundo livroId={tela.nome === 'livro' ? tela.id : undefined} />
      <header className="topo">
        <button className="marca" title="Ir para Minhas Obras" onClick={() => setTela({ nome: 'biblioteca' })}><img src={logo} alt="Entretramas" /></button>
        <nav ref={nav}>
          <button className={!fora ? 'ativo' : ''} aria-current={!fora ? 'page' : undefined} onClick={() => setTela({ nome: 'biblioteca' })}>Minhas Obras</button>
          <button data-novo="catalogo" className={tela.nome === 'catalogo' ? 'ativo' : ''} aria-current={tela.nome === 'catalogo' ? 'page' : undefined} onClick={() => setTela({ nome: 'catalogo' })}>Explorar</button>
          <button className={naMinhaPagina ? 'ativo' : ''} aria-current={naMinhaPagina ? 'page' : undefined} onClick={() => setTela({ nome: 'portal' })}>Meu Perfil</button>
          <button data-novo="feed" className={tela.nome === 'feed' ? 'ativo' : ''} aria-current={tela.nome === 'feed' ? 'page' : undefined} onClick={() => setTela({ nome: 'feed' })}>Feed</button>
          <button data-novo="comunidade" className={tela.nome === 'comunidade' ? 'ativo' : ''} aria-current={tela.nome === 'comunidade' ? 'page' : undefined} onClick={() => setTela({ nome: 'comunidade' })}>Comunidade</button>
          <button className={tela.nome === 'conquistas' ? 'ativo' : ''} aria-current={tela.nome === 'conquistas' ? 'page' : undefined} onClick={() => setTela({ nome: 'conquistas' })}>Conquistas</button>
          {sub.conta?.admin && <button className={tela.nome === 'admin' ? 'ativo' : ''} aria-current={tela.nome === 'admin' ? 'page' : undefined} onClick={() => setTela({ nome: 'admin' })}>Administração{!!filaCatalogo && <span className="nav-conta" title="Itens do catálogo à espera da moderação">{filaCatalogo}<span className="so-leitores"> itens do catálogo à espera</span></span>}</button>}
        </nav>
        <BuscaNoTopo abrirResultados={(termo, filtro) => setTela({ nome: 'busca', termo, filtro })} />
        <Ambiente livroId={tela.nome === 'livro' ? tela.id : undefined} />
        <BotaoConvites />
        <SinoDeAvisos irComunidade={() => setTela({ nome: 'comunidade' })} />
        <button className={'selo' + (tela.nome === 'conta' ? ' aberto' : '')} onClick={() => setTela({ nome: 'conta' })} title="Minha conta e perfil">
          {sub.conta && <FotoDePerfil nome={meuPerfil?.pseudonimo || sub.conta.nome} foto={meuPerfil?.foto} />}
          <span className="selo-nome">{sub.conta?.nome || 'Minha conta'}</span>
        </button>
      </header>
      {erro && <div className="aviso erro">{erro}</div>}
      <main ref={corpo}>
        {tela.nome === 'biblioteca' && <Biblioteca ir={setTela} />}
        {tela.nome === 'livro' && <Oficina key={tela.id} id={tela.id} extrair={tela.extrair} cap={tela.cap} trecho={tela.trecho} ir={setTela} />}
        {tela.nome === 'catalogo' && <Catalogo />}
        {tela.nome === 'busca' && <Resultados key={tela.termo} termo={tela.termo} filtro={tela.filtro} aoFiltro={f => setTela({ nome: 'busca', termo: tela.termo, filtro: f })} />}
        {tela.nome === 'conta' && <Conta ir={setTela} />}
        {/* Meu Perfil é a página pública vista por dentro: a mesma de #/perfil/, sem segunda tela que repita o perfil */}
        {tela.nome === 'portal' && <Perfil key="eu" quem="" ir={setTela} />}
        {tela.nome === 'feed' && <Feed post={tela.post} comentario={tela.comentario} />}
        {tela.nome === 'comunidade' && <Comunidade />}
        {tela.nome === 'beta' && <SalasBeta sala={tela.sala} comentario={tela.comentario} livro={tela.livro} abrirManuscrito={(id, cap, trecho) => setTela({ nome: 'livro', id, cap, trecho })} />}
        {tela.nome === 'admin' && <Admin />}
        {tela.nome === 'perfil' && <Perfil key={tela.quem} quem={tela.quem} ir={setTela} />}
        {tela.nome === 'conquistas' && <Conquistas irConta={() => setTela({ nome: 'conta' })} />}
        {/* no celular o rodapé vai para o fim da página: preso embaixo, comia uma faixa de todas as telas */}
        {celular && tela.nome !== 'livro' && rodape}
      </main>
      <Dialogos />
      <AvisoConquista />
      <AvisosDeNovidade veterano={useApp.getState().livros.length > 0} />
      {!celular && rodape}
    </div>
  )
}

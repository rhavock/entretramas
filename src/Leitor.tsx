// Gamificação de leitores, lado do site: os pontos de leitura, as conquistas, a meta do ano e os dois rankings
// (de leitores e de livros). Os pontos somam ao mesmo PenScore da escrita, que a tela de conquistas mostra inteiro.
import { useEffect, useState } from 'react'
import { useApp } from './store'
import { identidade, STRELLA } from './extracao'
import { CONQUISTAS_LEITOR, META_MAXIMA, METAS_SUGERIDAS, MINIMO_MELHORES, PONTOS, progressoLeitura, RANKINGS_LIVRO, type Leituras, type RankingLivro } from './leituraRegras'
import { avisar, confirmar, Modal } from './ui'
import { data } from './planos'
import { CapaPequena } from './CapaDoCatalogo'

const num = (n: number) => n.toLocaleString('pt-BR')
const nota1 = (n: number) => n.toFixed(1).replace('.', ',')

export interface Painel extends Leituras { pontos: number; novas: string[]; conquistas: { id: string; em: number }[]; recentes: { acao: string; alvo: string; pontos: number; em: number }[]; meta: { ano: string; alvo: number; feitos: number } }
export interface RankingLeitores { periodo: 'mes' | 'ano' | 'historico'; participo: boolean; nome: string; participantes: number; posicao: number; meusPontos: number; lista: { pos: number; nome: string; pontos: number; eu: boolean }[] }
interface LivroNoRanking { pos: number; id: string; titulo: string; autores: string; capa: string; genero: string; ano: number; lidos: number; quantas: number; media: number; resenhas: number }

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/catalogo/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o catálogo. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O catálogo não respondeu agora. Tente de novo em instantes.')
  return j as T
}
/** O painel do leitor, pedido ao serviço; é ele que também concede as conquistas de leitura que ficaram para trás. */
export const pedirPainel = () => pedir<Painel>('leitor')

/** A barra da meta de leitura do ano, com o botão de mudar o alvo. */
function Meta({ painel, recarregar }: { painel: Painel; recarregar(p: Painel): void }) {
  const [abrindo, setAbrindo] = useState(false)
  const [alvo, setAlvo] = useState(String(painel.meta.alvo || 12))
  const [erro, setErro] = useState('')
  const { feitos, ano } = painel.meta, m = painel.meta.alvo
  const fracao = m ? Math.min(1, feitos / m) : 0
  async function salvar(n: number) {
    setErro('')
    try { recarregar(await pedir<Painel>('meta', { alvo: n })); setAbrindo(false) } catch (e) { setErro((e as Error).message) }
  }
  return (
    <div className="leitor-meta">
      {m ? <>
        <b>Meta de {ano}: {num(feitos)} de {num(m)} {m === 1 ? 'livro' : 'livros'}</b>
        <div className="rumo-linha">
          <div className="trilho" role="progressbar" aria-label={`Meta de leitura de ${ano}`} aria-valuemin={0} aria-valuemax={m} aria-valuenow={feitos}><i style={{ width: `${fracao * 100}%` }} /></div>
          <em>{Math.floor(fracao * 100)}%</em>
        </div>
        <small>{feitos >= m ? 'Meta cumprida. A conquista Maratonista é sua.' : `${feitos === m - 1 ? 'Falta 1 livro' : `Faltam ${num(m - feitos)} livros`} até o fim do ano.`}</small>
      </> : <>
        <b>Você ainda não tem meta de leitura</b>
        <small>Escolha quantos livros quer ler em {ano}. Dá para mudar quando quiser, e cumprir a meta rende a conquista Maratonista.</small>
      </>}
      <button onClick={() => setAbrindo(true)}>{m ? 'Mudar a meta' : 'Definir a minha meta'}</button>
      {abrindo && <Modal titulo="Meta de leitura" onClose={() => setAbrindo(false)}>
        <p>Quantos livros do catálogo você quer marcar como lidos em {ano}? Contam os livros que você marcar como lidos de agora em diante e os que já marcou neste ano ({num(feitos)} até aqui).</p>
        <div className="chips">{METAS_SUGERIDAS.map(n => <button key={n} className={Number(alvo) === n ? 'ativo' : ''} onClick={() => setAlvo(String(n))}>{n} livros</button>)}</div>
        <label>Livros no ano
          <input type="number" min={1} max={META_MAXIMA} value={alvo} onChange={e => setAlvo(e.target.value)} />
        </label>
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
        <div className="acoes">
          <button className="primario" disabled={!(Number(alvo) >= 1)} onClick={() => void salvar(Number(alvo))}>Guardar a meta</button>
          {!!m && <button onClick={async () => { if (await confirmar('Tirar a sua meta de leitura deste ano? Os livros já lidos continuam na estante.', 'Tirar a meta', true)) void salvar(0) }}>Tirar a meta</button>}
        </div>
      </Modal>}
    </div>
  )
}

/** As conquistas de leitura, com o progresso de cada uma que dá para medir. */
function ConquistasDeLeitura({ painel }: { painel: Painel }) {
  const datas = new Map(painel.conquistas.map(c => [c.id, c.em]))
  return (
    <ul className="leitor-conquistas">
      {CONQUISTAS_LEITOR.map(c => {
        const em = datas.get(c.id), pr = progressoLeitura(c.id, painel)
        return (
          <li key={c.id} className={em ? 'feita' : pr && pr.feito > 0 ? 'rumo' : 'trancada'}>
            <strong>{c.nome}</strong>
            <small>{c.como}</small>
            {!em && pr && <div className="trilho" role="progressbar" aria-label={`Progresso de ${c.nome}`} aria-valuemin={0} aria-valuemax={pr.de} aria-valuenow={pr.feito}><i style={{ width: `${(pr.feito / pr.de) * 100}%` }} /></div>}
            <em>{em ? `Conquistada em ${data(em)} · +${num(c.pontos)} PenScore` : pr ? `${num(pr.feito)} de ${num(pr.de)} · vale ${num(c.pontos)} PenScore` : `Vale ${num(c.pontos)} PenScore`}</em>
          </li>
        )
      })}
    </ul>
  )
}

/** Bloco da tela de conquistas: o que a conta fez como leitora e o que isso rendeu de PenScore. */
export function BlocoLeitura() {
  const conta = useApp(s => s.sub.conta)
  const [painel, setPainel] = useState<Painel | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => { if (conta) pedirPainel().then(setPainel).catch(e => setErro((e as Error).message)) }, [conta])
  if (!conta || (!painel && !erro)) return null
  return (
    <div className="bloco bloco-leitura">
      <h2>Leitura <span className="contador-especiais">{num(painel?.pontos ?? 0)} PenScore de leitura</span></h2>
      <p className="dica">Ler, avaliar e resenhar no catálogo literário somam ao mesmo PenScore da escrita: {PONTOS.lido} pontos por livro lido, {PONTOS.resenha} por resenha e {PONTOS.nota} por avaliação. Cada livro paga uma vez só. As penas continuam sendo da escrita validada pela Strella.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {painel && <>
        <div className="placar leitor-placar">
          <div><small>Livros lidos</small><strong>{num(painel.lidos)}</strong></div>
          <div><small>Resenhas publicadas</small><strong>{num(painel.resenhas)}</strong></div>
          <div><small>Gêneros diferentes</small><strong>{num(painel.generos)}</strong></div>
          <div><small>Curtidas nas resenhas</small><strong>{num(painel.curtidas)}</strong></div>
        </div>
        <Meta painel={painel} recarregar={setPainel} />
        <ConquistasDeLeitura painel={painel} />
      </>}
    </div>
  )
}

/** Faixa da estante: os pontos de leitura e a meta do ano, sem sair do catálogo. */
export function MetaNaEstante() {
  const [painel, setPainel] = useState<Painel | null>(null)
  useEffect(() => { pedirPainel().then(setPainel).catch(() => {}) }, [])
  if (!painel) return null
  return (
    <div className="bloco leitor-faixa">
      <div className="leitor-pontos"><small>PenScore de leitura</small><strong>{num(painel.pontos)}</strong><small>{num(painel.lidos)} {painel.lidos === 1 ? 'livro lido' : 'livros lidos'} · {num(painel.resenhas)} {painel.resenhas === 1 ? 'resenha' : 'resenhas'}</small></div>
      <Meta painel={painel} recarregar={setPainel} />
    </div>
  )
}

/** O ranking de leitores do catálogo: quem quiser aparece, com o nome que escolher. */
function Leitores() {
  const conta = useApp(s => s.sub.conta)
  const [periodo, setPeriodo] = useState<RankingLeitores['periodo']>('mes')
  const [r, setR] = useState<RankingLeitores | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [nome, setNome] = useState('')
  const [entrando, setEntrando] = useState(false)
  const carregar = async (p: RankingLeitores['periodo'], rota = 'ranking-leitores', corpo: Record<string, unknown> = {}) => {
    setOcupado(true); setErro('')
    try { setR((await pedir<{ ranking: RankingLeitores }>(rota, { periodo: p, ...corpo })).ranking) } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  useEffect(() => { void carregar(periodo) }, [periodo])
  const PERIODOS = [['mes', 'Este mês'], ['ano', 'Este ano'], ['historico', 'Histórico']] as const
  return (
    <div className="bloco">
      <h3>Ranking de leitores</h3>
      <p className="dica">Aparecer é escolha sua. Os pontos são os da leitura no catálogo — livros lidos, resenhas e avaliações. O mês e o ano contam o que foi ganho no período; o histórico soma tudo.</p>
      <div className="abas-ranking" role="tablist">{PERIODOS.map(([id, n]) => <button key={id} role="tab" aria-selected={periodo === id} className={periodo === id ? 'ativo' : ''} onClick={() => setPeriodo(id)}>{n}</button>)}</div>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {!r ? <p className="dica">Abrindo o ranking…</p> : <>
        {r.participo
          ? <p className="dica">Você aparece como <strong>{r.nome}</strong>{r.posicao ? ` · ${r.posicao}º lugar com ${num(r.meusPontos)} pontos` : ' · ainda sem pontos neste período'}. <button className="link" disabled={ocupado} onClick={async () => { if (await confirmar('Sair do ranking de leitores? Os seus pontos continuam contando no PenScore; você só deixa de aparecer na lista.', 'Sair do ranking', true)) void carregar(periodo, 'sair-leitores') }}>Sair do ranking</button></p>
          : <p className="dica">Você ainda não aparece no ranking de leitores. <button className="link" onClick={() => { setNome(conta?.nome.split(' ')[0] ?? ''); setEntrando(true) }}>Quero aparecer</button></p>}
        {!r.lista.length
          ? <p>Ninguém marcou pontos de leitura neste período ainda. O primeiro livro lido já coloca alguém aqui.</p>
          : <ol className="ranking">{r.lista.map(x => <li key={x.pos} className={x.eu ? 'eu' : ''}><span>{x.pos}º</span><strong>{x.nome}</strong><em>{num(x.pontos)} pontos</em></li>)}</ol>}
        <p className="dica">{num(r.participantes)} {r.participantes === 1 ? 'leitor participando' : 'leitores participando'} neste período.</p>
      </>}
      {entrando && <Modal titulo="Entrar no ranking de leitores" onClose={() => setEntrando(false)}>
        <p>Escolha o nome que vai aparecer na lista. Ele fica visível para quem usa o Entretramas; o seu e-mail, nunca.</p>
        <label>Nome no ranking<input value={nome} maxLength={40} onChange={e => setNome(e.target.value)} /></label>
        <div className="acoes"><button className="primario" disabled={nome.trim().length < 2 || ocupado} onClick={async () => { await carregar(periodo, 'participar-leitores', { nome: nome.trim() }); setEntrando(false); void avisar('Pronto: você já aparece no ranking de leitores.') }}>Entrar no ranking</button></div>
      </Modal>}
    </div>
  )
}

/** O ranking de livros: as obras mais lidas, mais avaliadas, mais bem avaliadas e mais resenhadas do catálogo. */
function Livros({ abrir }: { abrir(id: string): void }) {
  const [ordem, setOrdem] = useState<RankingLivro>('lidos')
  const [livros, setLivros] = useState<LivroNoRanking[] | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    setLivros(null); setErro('')
    pedir<{ livros: LivroNoRanking[] }>('ranking-livros', { ordem }).then(v => setLivros(v.livros)).catch(e => setErro((e as Error).message))
  }, [ordem])
  const atual = RANKINGS_LIVRO.find(r => r.id === ordem)!
  return (
    <div className="bloco">
      <h3>Ranking de livros</h3>
      <div className="chips" role="group" aria-label="Como ordenar o ranking de livros">
        {RANKINGS_LIVRO.map(r => <button key={r.id} className={ordem === r.id ? 'ativo' : ''} aria-pressed={ordem === r.id} title={r.dica} onClick={() => setOrdem(r.id)}>{r.nome}</button>)}
      </div>
      <p className="dica">{atual.dica}{ordem === 'melhores' ? ` Entram as obras com pelo menos ${MINIMO_MELHORES} avaliações, para uma nota solitária não liderar a lista.` : ''} As edições de um mesmo livro contam juntas.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {!livros ? <p className="dica">Montando o ranking…</p>
        : !livros.length ? <p>Ainda não há leituras, avaliações nem resenhas suficientes para montar este ranking.</p>
        : <ol className="ranking-livros">{livros.map(l => (
            <li key={l.id}>
              <span className="pos">{l.pos}º</span>
              <button className="capinha" onClick={() => abrir(l.id)} aria-label={`Abrir ${l.titulo}`}><CapaPequena capa={l.capa} livro={l.id} semCapa={<i aria-hidden="true">{l.titulo.slice(0, 1)}</i>} /></button>
              <div>
                <button className="link" onClick={() => abrir(l.id)}><strong>{l.titulo}</strong></button>
                <small>{l.autores || 'Autoria não informada'}{l.ano ? ` · ${l.ano}` : ''}{l.genero ? ` · ${l.genero}` : ''}</small>
                <em>{num(l.lidos)} {l.lidos === 1 ? 'leitor' : 'leitores'} · {l.quantas ? `${nota1(l.media)} de 5 em ${num(l.quantas)} ${l.quantas === 1 ? 'avaliação' : 'avaliações'}` : 'sem avaliações'} · {num(l.resenhas)} {l.resenhas === 1 ? 'resenha' : 'resenhas'}</em>
              </div>
            </li>))}</ol>}
    </div>
  )
}

/** A aba Ranking do catálogo: os livros do acervo e os leitores da casa. */
export default function RankingDoCatalogo({ abrir }: { abrir(id: string): void }) {
  return <div className="duas-colunas"><Livros abrir={abrir} /><Leitores /></div>
}

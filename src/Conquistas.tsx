import { contarNoFeed } from './feed'
import { useEffect, useRef, useState } from 'react'
import type React from 'react'
import { useApp } from './store'
import type { Livro } from './types'
import { contagem, ESPECIAIS, nomeConquista, nomeMes, PALAVRAS_PAGINA, PENAS, penScore, penScoreTotal, progresso, progressoEspecial, proxima, RECOMPENSAS, type TipoPena } from './penasRegras'
import { BlocoLeitura } from './Leitor'
import { carregarPenas, finalizarLivro, palavrasDoLivro, pedirRanking, resgatar, tocarConquista, usePenas, validarLivro, type Ranking, type Resultado } from './penas'
import { avisar, confirmar, Progresso } from './ui'
import { data } from './planos'
import { strellaPronta } from './extracao'
import { BlocoRitmo } from './Ritmo'

const num = (n: number) => n.toLocaleString('pt-BR')

/** A pena, símbolo do Entretramas, na cor da conquista. */
export function Pena({ tipo, tam = 44, apagada }: { tipo?: TipoPena; tam?: number; apagada?: boolean }) {
  const cor = apagada ? '#b9b2a6' : PENAS.find(p => p.tipo === tipo)?.cor ?? '#7a4b12'
  return (
    <svg className="pena" width={tam} height={tam} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill={cor} opacity=".16" />
      <path d="M36 9c1.5 9-2 17-9 21-4 2.3-8 2.5-11 5l-3 4c1-9 4-17 10-23 4-4 8-6 13-7z" fill={cor} stroke="rgba(0,0,0,.25)" strokeWidth=".8" />
      <path d="M11 40 34 12M19 30h8M22 26l1-7" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".85" />
      {tipo === 'diamante' && !apagada && <path d="M9 9l1.5 4 4 1.5-4 1.5L9 20l-1.5-4-4-1.5 4-1.5z" fill={cor} />}
    </svg>
  )
}

/**
 * O aviso de conquista, sobre qualquer tela. As penas ganhas de uma vez saem num aviso só, breve; cada conquista
 * especial tem o seu, maior e mais demorado. Quem silenciou os avisos de penas continua vendo os das especiais.
 */
export function AvisoConquista() {
  const fila = usePenas(s => s.fila), tirar = usePenas(s => s.tirar)
  const som = useApp(s => s.config.somConquistas !== false), avisaPenas = useApp(s => s.config.avisosPenas !== false)
  const ehPena = (id: string) => id.includes(':')
  // o grupo da vez: todas as penas do começo da fila, ou uma conquista especial
  const grupo = fila.length ? (ehPena(fila[0]) ? fila.slice(0, fila.findIndex(x => !ehPena(x)) === -1 ? fila.length : fila.findIndex(x => !ehPena(x))) : [fila[0]]) : []
  const chave = grupo.join(','), especial = grupo.length === 1 && !ehPena(grupo[0])
  const mudo = grupo.length > 0 && !especial && !avisaPenas
  useEffect(() => {
    if (!chave) return
    if (mudo) { tirar(grupo.length); return }
    if (som) tocarConquista()
    const t = setTimeout(() => tirar(grupo.length), especial ? 9000 : 5000)
    return () => clearTimeout(t)
  }, [chave, mudo]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!grupo.length || mudo) return null
  if (especial) {
    const c = nomeConquista(grupo[0])
    return (
      <div className="aviso-conquista especial" role="status" aria-live="polite">
        <IconeEspecial id={grupo[0]} />
        <div><small>Conquista especial desbloqueada</small><strong>{c.nome}</strong><span>{c.detalhe}</span></div>
        <button className="link" onClick={() => tirar(1)} aria-label="Fechar o aviso">Fechar</button>
      </div>
    )
  }
  const porTipo = PENAS.map(p => ({ p, n: grupo.filter(id => id.startsWith(p.tipo + ':')).length })).filter(x => x.n)
  const maior = porTipo[porTipo.length - 1].p, pontos = porTipo.reduce((s, x) => s + x.n * x.p.pontos, 0)
  const lista = porTipo.map(x => `${x.n} ${x.p.nome.replace('Pena', x.n > 1 ? 'Penas' : 'Pena')}`)
  return (
    <div className="aviso-conquista" role="status" aria-live="polite">
      <Pena tipo={maior.tipo} tam={48} />
      <div>
        <small>{grupo.length > 1 ? `${grupo.length} penas novas` : 'Pena nova'}</small>
        <strong>{grupo.length === 1 ? nomeConquista(grupo[0]).nome : lista.length > 1 ? lista.slice(0, -1).join(', ') + ' e ' + lista[lista.length - 1] : lista[0]}</strong>
        <span>+{num(pontos)} PenScore</span>
      </div>
      <button className="link" onClick={() => tirar(grupo.length)} aria-label="Fechar o aviso">Fechar</button>
    </div>
  )
}

export default function Conquistas({ irConta }: { irConta(): void }) {
  const [filtro, setFiltro] = useState<'todas' | 'feita' | 'rumo'>('todas')
  const [aberta, setAberta] = useState<string | null>(null)
  const abrirNorte = (id: string) => { location.hash = `#/livro/${encodeURIComponent(id)}/norte` }
  const conta = useApp(s => s.sub.conta), livros = useApp(s => s.livros), config = useApp(s => s.config), setConfig = useApp(s => s.setConfig)
  const { estado, erro } = usePenas()
  const [andando, setAndando] = useState<{ id: string; fracao: number } | null>(null)
  const [ultimo, setUltimo] = useState<{ titulo: string; r: Resultado } | null>(null)
  const [falha, setFalha] = useState('')
  const [resgatando, setResgatando] = useState(false)
  useEffect(() => { if (conta) void carregarPenas() }, [conta])

  if (!conta) return (
    <section className="pagina conquistas">
      <h1>Minhas conquistas</h1>
      <div className="bloco">
        <p>As penas ficam guardadas na sua conta, para valerem em qualquer aparelho. <button className="link" onClick={irConta}>Entre ou crie sua conta</button> para começar a acumular.</p>
        <TabelaPenas />
      </div>
    </section>
  )

  async function validar(l: Livro) {
    setFalha(''); setUltimo(null)
    if (!(await strellaPronta())) return void avisar('A Strella está desligada ou indisponível agora. A validação das páginas depende dela.')
    if (!config.penasAutorizada) {
      if (!(await confirmar('Para validar as páginas, o texto dos capítulos deste livro é enviado ao serviço do Entretramas e à Strella (IA do Google Gemini), que só confere se ele é texto de verdade. O texto não fica guardado: o serviço mantém apenas uma marca de cada parágrafo, para não contar o mesmo conteúdo duas vezes. Enviar?', 'Enviar e validar', false))) return
      setConfig({ penasAutorizada: true })
    }
    setAndando({ id: l.id, fracao: 0 })
    try { setUltimo({ titulo: l.titulo, r: await validarLivro(l, f => setAndando({ id: l.id, fracao: f })) }) } catch (e) { setFalha((e as Error).message) }
    setAndando(null)
  }
  async function finalizar(l: Livro) {
    if (!(await confirmar(`Marcar "${l.titulo}" como manuscrito finalizado? A marca vale para as conquistas e não pode ser desfeita. O livro continua editável.`, 'Marcar como finalizado', false))) return
    setFalha('')
    try { await finalizarLivro(l); void contarNoFeed('finalizou', l) } catch (e) { setFalha((e as Error).message) }
  }

  const paginas = estado?.paginas ?? 0
  const c = contagem(paginas), prox = proxima(paginas), totalPenas = PENAS.reduce((t, p) => t + c[p.tipo], 0)
  const datas = new Map(estado?.conquistas.map(x => [x.id, x.em]))
  const doLivro = new Map(estado?.livros.map(x => [x.livro, x]))
  const medida = { paginas, seguidos: estado?.seguidos ?? 0, finalizados: estado?.livros.filter(l => l.finalizadoEm).length ?? 0 }
  const especiais = ESPECIAIS.map(e => { const em = datas.get(e.id), pr = progressoEspecial(e.id, medida); return { ...e, em, pr, situacao: em ? 'feita' as const : pr && pr.feito > 0 ? 'rumo' as const : 'trancada' as const } })
  const feitas = especiais.filter(e => e.em).length
  return (
    <section className="pagina conquistas larga">
      <h1>Minhas conquistas</h1>
      {(erro || falha) && <div className="aviso erro">{falha || erro}</div>}
      <div className="bloco placar">
        <div className="louros"><Louros /><small>PenScore</small><strong>{num(penScoreTotal(paginas, estado?.pontosLeitura ?? 0))}</strong>{!!estado?.pontosLeitura && <small className="de-onde">{num(penScore(paginas))} da escrita · {num(estado.pontosLeitura)} da leitura</small>}</div>
        <div><small>Páginas validadas</small><strong>{num(paginas)}</strong></div>
        <div title="Dias seguidos em que pelo menos uma página nova foi validada nas penas. A sequência de dias escrevendo, que conta qualquer palavra, aparece em Ritmo de escrita."><small>Dias seguidos com página validada</small><strong>{estado?.seguidos ?? 0}</strong></div>
        <div className="rumo">
          <b>Próxima pena: <span className={`pena-nome pena-${prox.pena.tipo}`}>{prox.pena.nome.replace('Pena de ', '')}</span></b>
          <div className="rumo-linha"><div className="trilho" role="progressbar" aria-label={`Rumo à próxima ${prox.pena.nome}`} aria-valuemin={0} aria-valuemax={prox.pena.paginas} aria-valuenow={prox.feitas}><i style={{ width: `${(prox.feitas / prox.pena.paginas) * 100}%` }} /></div><em>{Math.floor((prox.feitas / prox.pena.paginas) * 100)}%</em></div>
          <small>{num(prox.feitas)} / {num(prox.pena.paginas)} páginas · {prox.faltam === 1 ? 'Falta 1' : `Faltam ${num(prox.faltam)}`} · uma página são {PALAVRAS_PAGINA} palavras validadas ({num(estado?.palavras ?? 0)} até agora)</small>
        </div>
      </div>

      <BlocoRitmo abrirLivro={abrirNorte} />

      <div className="penas-grandes">
        {PENAS.map(p => {
          const pr = progresso(paginas, p), rumo = prox.pena.tipo === p.tipo, quando = datas.get(`${p.tipo}:${pr.n}`)
          return (
            <div key={p.tipo} className={'pena-grande ' + p.tipo + (rumo ? ' rumo' : pr.n ? ' feita' : ' bloqueada')} style={{ '--cor': p.cor } as React.CSSProperties}>
              <span className="vezes" aria-hidden="true">×{num(pr.n)}</span>
              <PenaArte tipo={p.tipo} apagada={!pr.n && !rumo} />
              <span className="estado-pena"><Marca tipo={pr.n ? 'feita' : rumo ? 'rumo' : 'trancada'} />{pr.n === 1 ? '1 conquistada' : `${num(pr.n)} conquistadas`}{rumo && ' · a próxima a chegar'}</span>
              <strong>{p.nome}</strong>
              <span>A cada {num(p.paginas)} páginas · {num(p.pontos)} pts</span>
              <div className="rumo-linha"><div className="trilho" role="progressbar" aria-label={`Rumo à próxima ${p.nome}`} aria-valuemin={0} aria-valuemax={p.paginas} aria-valuenow={pr.feitas}><i style={{ width: `${(pr.feitas / p.paginas) * 100}%` }} /></div></div>
              <small>{num(pr.feitas)} / {num(p.paginas)} · {pr.faltam === 1 ? 'Falta 1' : `Faltam ${num(pr.faltam)}`}{quando ? ` · última em ${data(quando)}` : ''}</small>
            </div>
          )
        })}
      </div>
      <p className="dica nota-penas"><strong>{totalPenas === 1 ? '1 pena conquistada' : `${num(totalPenas)} penas conquistadas`}</strong> · As penas medem quanto você escreveu: cada tipo é ganho de novo a cada intervalo de páginas, sem limite e sem reinício. As páginas somam entre todos os seus manuscritos; contos e romances contam do mesmo jeito.</p>

      <div className="duas-colunas">
        <div className="bloco bloco-especiais">
          <div className="secao-topo">
            <h2>Conquistas especiais <span className="contador-especiais">{feitas} de {ESPECIAIS.length}</span></h2>
            <div className="chips" role="group" aria-label="Filtrar conquistas especiais">{([['todas', 'Todas'], ['feita', 'Conquistadas'], ['rumo', 'Em progresso']] as const).map(([id, n]) => <button key={id} className={filtro === id ? 'ativo' : ''} aria-pressed={filtro === id} onClick={() => setFiltro(id)}>{n}</button>)}</div>
          </div>
          <p className="dica">As conquistas especiais marcam o que você realizou como escritor. Cada uma é desbloqueada uma vez só, fica para sempre e não soma PenScore.</p>
          <ul className="especiais">
            {especiais.filter(e => filtro === 'todas' || e.situacao === filtro).map(e => (
              <li key={e.id} className={e.situacao + (aberta === e.id ? ' aberta' : '')}>
                <button className="especial" aria-expanded={aberta === e.id} onClick={() => setAberta(aberta === e.id ? null : e.id)}>
                  <IconeEspecial id={e.id} />
                  <div>
                    <strong>{e.nome}</strong>
                    <small><Marca tipo={e.situacao} />{e.em ? `Conquistada em ${data(e.em)}` : e.situacao === 'rumo' ? `Em progresso · ${num(e.pr!.feito)}/${num(e.pr!.de)}` : 'Bloqueada'}</small>
                    {!e.em && e.pr && <div className="trilho" role="progressbar" aria-label={`Progresso de ${e.nome}`} aria-valuemin={0} aria-valuemax={e.pr.de} aria-valuenow={e.pr.feito}><i style={{ width: `${(e.pr.feito / e.pr.de) * 100}%` }} /></div>}
                  </div>
                </button>
                {aberta === e.id && <div className="detalhe-especial">
                  <p><b>Como conquistar:</b> {e.como}</p>
                  {e.pr && !e.em && <p><b>Seu progresso:</b> {num(e.pr.feito)} de {num(e.pr.de)} {e.id === 'incansavel' ? 'dias seguidos com página validada' : e.id === 'alem' ? 'manuscritos finalizados' : 'páginas validadas'}.</p>}
                  <p>{e.em ? `Desbloqueada em ${data(e.em)}. Ela continua sua, aconteça o que acontecer depois.` : 'Ainda não desbloqueada.'}</p>
                </div>}
              </li>))}
          </ul>
          {!especiais.some(e => filtro === 'todas' || e.situacao === filtro) && <p className="dica">{filtro === 'feita' ? 'Você ainda não desbloqueou nenhuma conquista especial. A primeira vem com a primeira página validada.' : 'Nenhuma conquista em progresso agora.'}</p>}
        </div>
        <div className="coluna-penas">
      <BlocoRanking nomeSugerido={conta.nome.split(' ')[0]} marca={estado?.palavras ?? 0} />
      <div className="bloco">
        <h2>Validar páginas</h2>
        <p className="dica">A validação confere se o texto é produção de verdade (sem repetições para fazer volume, sem enchimento, sem conteúdo já contado). Ela não avalia a qualidade: erros de ortografia, linguagem coloquial e texto sem revisão contam normalmente. Mudar fonte, margens ou espaçamento não altera a contagem.</p>
        {livros.length === 0 && <p>Você ainda não tem livros na estante.</p>}
        <ul className="lista-validar">
          {livros.map(l => {
            const tem = palavrasDoLivro(l), ja = doLivro.get(l.id), aqui = andando?.id === l.id
            return (
              <li key={l.id}>
                <div><strong>{l.titulo || 'Sem título'}</strong><small>{num(tem)} palavras no texto · {num(ja?.palavras ?? 0)} já validadas{ja?.finalizadoEm ? ` · finalizado em ${data(ja.finalizadoEm)}` : ''}</small></div>
                {aqui ? <Progresso rotulo="A Strella está conferindo o texto" fracao={andando.fracao} estimativa={30} /> : <>
                  <button className="primario" disabled={!!andando || tem === 0} onClick={() => validar(l)}>Validar páginas</button>
                  {!ja?.finalizadoEm && <button disabled={!!andando || !ja || ja.palavras < PALAVRAS_PAGINA} title={!ja || ja.palavras < PALAVRAS_PAGINA ? 'Valide pelo menos uma página deste livro antes' : 'Conta para as conquistas de manuscrito finalizado'} onClick={() => finalizar(l)}>Marcar como finalizado</button>}
                </>}
              </li>
            )
          })}
        </ul>
        {ultimo && (
          <div className="resultado-validar" role="status">
            <strong>{ultimo.titulo}: {ultimo.r.contadas ? `${num(ultimo.r.contadas)} palavras novas validadas.` : 'nenhuma palavra nova para contar.'}</strong>
            {ultimo.r.repetidas > 0 && <p>{num(ultimo.r.repetidas)} palavras já tinham sido validadas antes e não contam de novo.</p>}
            {ultimo.r.contadas === 0 && ultimo.r.repetidas === 0 && ultimo.r.recusadas === 0 && <p>Este capítulo já rendeu tudo o que o tamanho dele permite: reescrever um trecho não gera páginas novas.</p>}
            {ultimo.r.recusadas > 0 && <>
              <p>{num(ultimo.r.recusadas)} palavras não foram contadas. Se a recusa estiver errada, peça uma nova análise com o botão "Validar páginas": só os trechos recusados são conferidos outra vez.</p>
              <ul>{ultimo.r.recusas.map((x, i) => <li key={i}><em>{x.capitulo && x.capitulo + ': '}"{x.trecho}{x.trecho.length >= 90 ? '…' : ''}"</em><br />{x.motivo}</li>)}</ul>
            </>}
          </div>
        )}
      </div>
        </div>
      </div>

      {MOSTRAR_RECOMPENSAS && <div className="bloco recompensas">
        <h2>Recompensas do pódio mensal</h2>
        <ul className="tabela-podio">{RECOMPENSAS.map(x => <li key={x.lugar}><strong>{x.lugar}º lugar</strong><span>{x.creditos} créditos de imagem</span></li>)}</ul>
        <p className="dica">Vale para os três primeiros do ranking mensal, quando o mês fecha. Os créditos de imagem entram na hora do resgate, neste aparelho, e não vencem. Os valores podem ser ajustados.</p>
        {(estado?.recompensas ?? []).length === 0
          ? <p>Você ainda não tem recompensas. Elas aparecem aqui depois que um mês termina com você no pódio.</p>
          : <ul className="minhas-recompensas">{estado!.recompensas!.map(x => (
              <li key={x.mes}>
                <div><strong>{x.lugar}º lugar em {nomeMes(x.mes)}</strong><small>{x.paginas ? `${num(x.paginas)} páginas validadas no mês · ` : ''}{x.creditos} créditos de imagem</small></div>
                {x.resgatadaEm ? <span className="resgatada">Resgatada em {data(x.resgatadaEm)}</span> : <button className="primario" disabled={resgatando} onClick={async () => { setFalha(''); setResgatando(true); try { const r = await resgatar(x.mes); if (r) void avisar(`Recompensa resgatada: ${r.creditos} créditos de imagem já estão na sua conta.`) } catch (e) { setFalha((e as Error).message) } setResgatando(false) }}>Resgatar</button>}
              </li>))}</ul>}
      </div>}

      <BlocoLeitura />

      {estado && estado.conquistas.length > 0 && (
        <div className="bloco">
          <h2>Histórico</h2>
          <ul className="historico-penas">{estado.conquistas.slice(0, 40).map(x => { const n = nomeConquista(x.id); return <li key={x.id}><span>{data(x.em)}</span><strong>{n.nome}</strong>{n.pontos > 0 ? <em>+{num(n.pontos)} PenScore</em> : <em>conquista especial</em>}</li> })}</ul>
          {estado.conquistas.length > 40 && <p className="dica">Aparecem as 40 mais recentes, de {num(estado.conquistas.length)}.</p>}
        </div>
      )}
      <label className="som-conquista"><input type="checkbox" checked={config.avisosPenas !== false} onChange={e => setConfig({ avisosPenas: e.target.checked })} /> Mostrar um aviso a cada pena nova (as conquistas especiais sempre avisam)</label>
      <label className="som-conquista"><input type="checkbox" checked={config.somConquistas !== false} onChange={e => setConfig({ somConquistas: e.target.checked })} /> Tocar um som ao desbloquear uma conquista</label>
    </section>
  )
}

function TabelaPenas() {
  return <div className="penas">{PENAS.map(p => <div key={p.tipo} className="pena-cartao"><Pena tipo={p.tipo} /><div><strong>{p.nome}</strong><span>{num(p.paginas)} páginas validadas · {num(p.pontos)} pontos</span></div></div>)}</div>
}

/** As recompensas do pódio ficam fora da tela enquanto os valores não estão fechados. */
const MOSTRAR_RECOMPENSAS = false
const PERIODOS: [Ranking['periodo'], string, string][] = [['mes', 'Mensal', 'páginas validadas neste mês'], ['ano', 'Anual', 'páginas validadas neste ano'], ['historico', 'Histórico', 'páginas validadas desde o cadastro']]
/** Ranking de escritores: mensal, anual e histórico. Só aparece nele quem escolhe participar. `marca` muda quando há páginas novas. */
function BlocoRanking({ nomeSugerido, marca }: { nomeSugerido: string; marca: number }) {
  const [periodo, setPeriodo] = useState<Ranking['periodo']>('mes')
  const [r, setR] = useState<Ranking | null>(null)
  const [nome, setNome] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  /** o campo para trocar o nome que os outros veem, escondido até alguém pedir */
  const [trocarNome, setTrocarNome] = useState(false)
  const pedir = async (acao?: { participar: string } | 'sair') => {
    setErro(''); setOcupado(true)
    try { const x = await pedirRanking(periodo, acao); setR(x); setNome(n => x.nome || n) } catch (e) { setErro((e as Error).message) }
    setOcupado(false)
  }
  useEffect(() => { void pedir() }, [periodo, marca]) // eslint-disable-line react-hooks/exhaustive-deps
  // quem escreve no Entretramas está no ranking: a entrada é feita na primeira visita, com o nome da conta
  useEffect(() => { if (r && !r.participo && !ocupado) void pedir({ participar: nomeSugerido }) }, [r?.participo]) // eslint-disable-line react-hooks/exhaustive-deps
  const rotulo = PERIODOS.find(p => p[0] === periodo)![2]
  return (
    <div className="bloco ranking">
      <h2>Ranking de escritores</h2>
      <div className="abas-ranking" role="tablist">{PERIODOS.map(([id, n]) => <button key={id} role="tab" aria-selected={periodo === id} className={periodo === id ? 'ativo' : ''} onClick={() => setPeriodo(id)}>{n}</button>)}</div>
      {erro && <div className="aviso erro">{erro}</div>}
      {r && (r.lista.length === 0
        ? <p className="dica">Ainda não há escritores no ranking deste período. Conta quem escolheu participar e tem pelo menos uma página validada nele.</p>
        : <>
          <ol className="linhas-ranking">{r.lista.map(x => <li key={x.pos} className={'p' + Math.min(x.pos, 4) + (x.eu ? ' eu' : '')}><Louros pequeno coroa={x.pos === 1} /><span>{x.pos}º</span><strong>{x.nome}</strong><em>{num(x.paginas)} {x.paginas === 1 ? 'página' : 'páginas'}</em></li>)}</ol>
          <p className="dica">Contam as {rotulo}. Em empate, fica à frente quem chegou primeiro ao total. {r.participantes} {r.participantes === 1 ? 'escritor participa' : 'escritores participam'}.</p>
        </>)}
      {r?.participo && (
        <p className="minha-posicao">
          {r.posicao
            ? <>Você está em <strong>{r.posicao}º lugar</strong>, como <strong>{r.nome}</strong>, com {num(r.minhasPaginas)} {r.minhasPaginas === 1 ? 'página' : 'páginas'}.</>
            : <>Você aparece como <strong>{r.nome}</strong>, e entra na lista assim que validar a primeira página do período.</>}
          {' '}
          {trocarNome
            ? <form className="trocar-nome" onSubmit={e => { e.preventDefault(); setTrocarNome(false); void pedir({ participar: nome.trim() || r.nome }) }}>
                <label>Nome que os outros veem <input value={nome} placeholder={r.nome} maxLength={40} autoFocus onChange={e => setNome(e.target.value)} /></label>
                <button disabled={ocupado}>Guardar</button>
                <button type="button" className="link" onClick={() => setTrocarNome(false)}>Cancelar</button>
              </form>
            : <button className="link" onClick={() => { setNome(r.nome); setTrocarNome(true) }}>Trocar o nome</button>}
        </p>
      )}
    </div>
  )
}

/** Faixa da Biblioteca: o PenScore e quanto falta para a próxima pena. Só aparece para quem entrou na conta. */
export function ResumoPenas({ abrir }: { abrir(): void }) {
  const conta = useApp(s => s.sub.conta), estado = usePenas(s => s.estado)
  useEffect(() => { if (conta && !usePenas.getState().estado) void carregarPenas() }, [conta])
  if (!conta || !estado) return null
  const prox = proxima(estado.paginas), ultima = [...PENAS].reverse().find(p => contagem(estado.paginas)[p.tipo] > 0)
  return (
    <button className="resumo-penas" onClick={abrir} title="Abrir Minhas conquistas">
      <Pena tipo={ultima?.tipo} tam={34} apagada={!ultima} />
      <span><strong>PenScore {num(penScoreTotal(estado.paginas, estado.pontosLeitura ?? 0))}</strong> · {num(estado.paginas)} {estado.paginas === 1 ? 'página validada' : 'páginas validadas'}</span>
      <span className="rumo-curto"><i className="trilho"><i style={{ width: `${(prox.feitas / prox.pena.paginas) * 100}%`, background: prox.pena.cor }} /></i>{prox.faltam === 1 ? '1 página' : `${num(prox.faltam)} páginas`} para a {prox.pena.nome}</span>
    </button>
  )
}

/** No fim do Montar universo com a Strella: valida as páginas do livro para as penas, sem o autor ter de ir a outra tela. */
export function ValidarAposUniverso({ livro }: { livro: Livro }) {
  const conta = useApp(s => s.sub.conta), autorizada = useApp(s => !!s.config.penasAutorizada), setConfig = useApp(s => s.setConfig)
  const [fase, setFase] = useState<'espera' | 'andando' | 'feito' | 'erro'>('espera')
  const [fracao, setFracao] = useState(0)
  const [texto, setTexto] = useState('')
  const partiu = useRef(false)
  async function rodar() {
    if (partiu.current) return
    partiu.current = true
    setConfig({ penasAutorizada: true })
    setFase('andando')
    try {
      const r = await validarLivro(livro, setFracao)
      setTexto((r.contadas ? `${num(r.contadas)} palavras novas validadas para as suas penas.` : 'Nenhuma palavra nova para as penas: este texto já estava contado.') + (r.recusadas ? ` ${num(r.recusadas)} palavras não foram contadas; para ver os motivos ou pedir nova análise, use "Validar páginas" na aba Conquistas.` : ''))
      setFase('feito')
    } catch (e) { setTexto((e as Error).message); setFase('erro'); partiu.current = false }
  }
  useEffect(() => { if (conta && autorizada) void rodar() }, []) // eslint-disable-line react-hooks/exhaustive-deps
  if (!conta) return null
  return (
    <div className="penas-universo" role="status">
      <Pena tam={28} />
      {fase === 'andando' ? <Progresso rotulo="Validando as páginas para as penas" fracao={fracao} estimativa={30} />
        : fase === 'feito' ? <span>{texto}</span>
        : <span>{fase === 'erro' ? texto + ' ' : 'Quer contar as páginas deste livro para as suas penas? O texto já foi lido pela Strella; a validação o envia de novo, só para conferir se é texto de verdade, e não o guarda. '}<button className="link" onClick={rodar}>{fase === 'erro' ? 'Tentar de novo' : 'Validar as páginas'}</button></span>}
    </div>
  )
}

/** Coroa de louros em volta de um número (PenScore) ou ao lado de uma posição do ranking. */
function Louros({ pequeno, coroa }: { pequeno?: boolean; coroa?: boolean }) {
  const folhas = [0, 1, 2, 3, 4, 5]
  const lado = (espelho: boolean) => folhas.map(i => { const a = (-70 + i * 28) * Math.PI / 180, x = 50 + (espelho ? 1 : -1) * 40 * Math.cos(a), y = 34 + 30 * Math.sin(a); return <ellipse key={(espelho ? 'd' : 'e') + i} cx={x} cy={y} rx="7" ry="3" transform={`rotate(${espelho ? 90 + (-70 + i * 28) + 32 : 90 - (-70 + i * 28) - 32} ${x} ${y})`} /> })
  return (
    <svg className={'louros-arte' + (pequeno ? ' pequeno' : '')} viewBox="0 0 100 68" aria-hidden="true" fill="currentColor">
      {lado(false)}{lado(true)}
      {coroa && <path d="M38 40l-3-14 8 6 7-10 7 10 8-6-3 14z" />}
    </svg>
  )
}
/** Selo do estado de uma conquista: feita, em progresso ou trancada. */
function Marca({ tipo }: { tipo: 'feita' | 'rumo' | 'trancada' }) {
  return (
    <svg className={'marca-estado ' + tipo} viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
      {tipo === 'feita' ? <><circle cx="10" cy="10" r="9" fill="currentColor" /><path d="M5.5 10.300l3 3 6-6.5" fill="none" stroke="#14261c" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" /></>
        : tipo === 'rumo' ? <circle cx="10" cy="10" r="7.5" fill="none" stroke="currentColor" strokeWidth="2" strokeDasharray="30 18" />
        : <><rect x="4.5" y="9" width="11" height="8" rx="1.5" fill="currentColor" /><path d="M7 9V6.500a3 3 0 0 1 6 0V9" fill="none" stroke="currentColor" strokeWidth="1.8" /></>}
    </svg>
  )
}
/** A pena em destaque, com coroa de louros, na cor de cada conquista. */
function PenaArte({ tipo, apagada }: { tipo: TipoPena; apagada?: boolean }) {
  const cor = PENAS.find(p => p.tipo === tipo)!.cor, id = 'pena-' + tipo
  const folhas = Array.from({ length: 9 }, (_, i) => i)
  return (
    <svg className={'pena-arte' + (apagada ? ' apagada' : '')} viewBox="0 0 200 150" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0.2" y1="1" x2="0.8" y2="0"><stop offset="0" stopColor={cor} stopOpacity=".75" /><stop offset=".55" stopColor={cor} /><stop offset="1" stopColor="#fff" stopOpacity=".95" /></linearGradient>
      </defs>
      <g fill={cor} opacity=".5">
        {[false, true].flatMap(esp => folhas.map(i => { const a = (-100 + i * 26) * Math.PI / 180, x = 100 + (esp ? 1 : -1) * 52 * Math.cos(a), y = 84 + 52 * Math.sin(a); return <ellipse key={(esp ? 'd' : 'e') + i} cx={x} cy={y} rx="9" ry="3.6" transform={`rotate(${esp ? 90 + (-100 + i * 26) + 32 : 90 - (-100 + i * 26) - 32} ${x} ${y})`} /> }))}
      </g>
      <path d="M150 12c8 34-4 66-30 84-14 9-30 11-42 20l-14 18c4-36 16-66 40-90 14-14 28-24 46-32z" fill={`url(#${id})`} stroke="rgba(0,0,0,.35)" strokeWidth="1" />
      <path d="M62 136 142 26" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" opacity=".8" />
      <path d="M84 106l26-6M96 90l28-10M108 72l26-12M118 56l20-12M92 96l-4-22M104 80l-2-24M116 62l0-22" fill="none" stroke="rgba(0,0,0,.28)" strokeWidth="1.2" strokeLinecap="round" />
      {tipo === 'diamante' && <path d="M112 44l22 4-10 26zM96 70l16-26 12 30zM84 100l12-30 28 4z" fill="#fff" opacity=".28" stroke="#fff" strokeWidth=".8" />}
    </svg>
  )
}
/** Um desenho para cada conquista especial. */
function IconeEspecial({ id }: { id: string }) {
  const d: Record<string, React.ReactNode> = {
    'primeiro-traco': <><path d="M14 30h14l2 8H12z" fill="currentColor" opacity=".5" /><path d="M16 24h10v6H16zM21 24c2-10 8-16 16-19-1 9-6 15-16 19z" /></>,
    'ultima-palavra': <><path d="M6 12c6-2 11-1 16 2v22c-5-3-10-4-16-2zM38 12c-6-2-11-1-16 2v22c5-3 10-4 16-2z" /><path d="M22 14v26l-3-3-3 3" opacity=".6" /></>,
    incansavel: <><path d="M22 6c2 8 10 10 8 20-1 5-5 8-8 8s-8-3-8-9c0-5 4-6 4-11 2 2 3 4 3 6 1-4 1-9 1-14z" fill="currentColor" opacity=".45" /><path d="M6 36c6-3 11-3 16 0 5-3 10-3 16 0" /></>,
    alem: <><rect x="8" y="28" width="28" height="7" rx="1" /><rect x="11" y="20" width="24" height="7" rx="1" fill="currentColor" opacity=".4" /><rect x="7" y="12" width="26" height="7" rx="1" /></>,
    mestre: <><path d="M6 32l-2-18 9 8 9-14 9 14 9-8-2 18z" fill="currentColor" opacity=".4" /><path d="M6 36h32" /></>,
    'entre-estrelas': <><ellipse cx="22" cy="22" rx="18" ry="8" transform="rotate(-25 22 22)" /><path d="M22 10l3.5 8 8.5 1-6.5 5.5 2 8.5-7.5-4.5-7.5 4.5 2-8.500L10 19l8.5-1z" fill="currentColor" opacity=".55" /></>,
    topo: <><circle cx="22" cy="12" r="6" fill="currentColor" opacity=".45" /><path d="M4 38l11-16 6 8 5-6 14 14z" /></>,
  }
  return <svg className="icone-especial" viewBox="0 0 44 44" width="46" height="46" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinejoin="round" strokeLinecap="round">{d[id]}</svg>
}

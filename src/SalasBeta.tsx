// Leitores beta, do lado do escritor: criar a sala a partir de um manuscrito, convidar, decidir o que cada pessoa lê,
// acompanhar a leitura e tratar os comentários. O manuscrito nunca é tocado daqui: a sala lê uma cópia dele.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useAoVivo } from './aoVivo'
import { betaLigada, blocosDe, linkDoConvite, partesDaObra, pedirBeta, type CapituloLido, type LeitorBeta, type ListaDeSalas, type PassoDoHistorico, type SalaAberta } from './beta'
import { ALVOS, CATEGORIAS, ESTADOS_COMENTARIO, GRUPOS_CALOR, MAX_COMENTARIO, prazoDe, SITUACOES, TERMO_PADRAO, textoDoBloco, type Bloco, type Categoria, type EstadoComentario, type GrupoCalor } from './betaRegras'
import { identidade, STRELLA } from './extracao'
import { marcaDagua } from './LeituraBeta'
import { congelarObra, criarSala, fonteCongelada, fonteDoAutor, mandarVersao, ObraAberta, type ObraCongelada } from './obraBeta'
import Paginas, { type MaoDasPaginas } from './PaginasBeta'
import Questionarios from './QuestionariosBeta'
import Relatorio, { type FiltroDoMapa } from './RelatorioBeta'
import { useApp } from './store'
import { TextoBeta } from './TextoBeta'
import { confirmar, Esperando, Modal } from './ui'
import type { Livro } from './types'

const num = (n: number) => n.toLocaleString('pt-BR')
const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
const diaHora = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
/** O prazo é um dia inteiro: vale até o último minuto dele, no relógio de quem escolheu. */
const paraCampo = (t: number) => { if (!t) return ''; const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
const doCampo = (v: string) => (v ? new Date(v + 'T23:59:59').getTime() || 0 : 0)
const hoje = () => paraCampo(Date.now())
const ir = (h: string) => { location.hash = h }

type AbrirManuscrito = (livro: string, cap: string, trecho: string) => void
export default function SalasBeta({ sala, comentario, livro, abrirManuscrito }: { sala?: string; /** comentário que o sino avisou */ comentario?: string; /** obra que o menu da biblioteca trouxe para uma sala nova */ livro?: string; abrirManuscrito: AbrirManuscrito }) {
  const sessao = useApp(s => s.sub.conta?.sessao)
  if (!betaLigada() || !sessao) return <section className="pagina"><h1 className="titulo-regua">Leitores beta</h1><p>A sala de leitores beta precisa da sua conta no Entretramas. Entre na conta pelo site para usá-la.</p></section>
  return sala ? <Sala key={sala} id={sala} comentario={comentario} abrirManuscrito={abrirManuscrito} /> : <Lista livro={livro} />
}

function Lista({ livro }: { livro?: string }) {
  const [l, setL] = useState<ListaDeSalas | null>(null)
  const [erro, setErro] = useState('')
  const [nova, setNova] = useState(!!livro)
  const temLivros = useApp(s => s.livros.length > 0)
  const ver = () => { setErro(''); pedirBeta<ListaDeSalas>('salas').then(setL).catch(e => setErro((e as Error).message)) }
  useEffect(ver, [])
  useEffect(() => { if (livro) setNova(true) }, [livro])
  return (
    <section className="pagina beta">
      <div className="cabecalho">
        <div><h1 className="titulo-regua">Leitores beta</h1><p className="sub">Mostre a obra a quem você confia antes de publicar</p></div>
        <div className="acoes"><button onClick={() => ir('#/')}>Minhas Obras</button>{temLivros && <button className="primario" onClick={() => setNova(true)}>Nova sala</button>}</div>
      </div>
      {erro && <p className="aviso erro" role="alert">{erro} <button className="link" onClick={ver}>Tentar de novo</button></p>}
      {!l && !erro && <Esperando rotulo="Carregando as suas salas" quantos={3} forma="linha" />}
      {l && !l.salas.length && (
        <div className="bloco">
          <h2>Nenhuma sala ainda</h2>
          <p>Em uma sala, as pessoas que você convida leem uma cópia da obra e comentam os trechos. Só entra quem você chamou, com ou sem conta no Entretramas.</p>
          {temLivros ? <button className="primario" onClick={() => setNova(true)}>Criar a primeira sala</button> : <button onClick={() => ir('#/')}>Criar um manuscrito primeiro</button>}
        </div>
      )}
      {!!l?.salas.length && <ul className="beta-salas">{l.salas.map(s => (
        <li key={s.id} className="bloco">
          <h2><a href={'#/beta/' + s.id}>{s.nome}</a><EstadoDaSala s={s} /></h2>
          <p className="dica">{s.titulo} · {s.capitulos} {s.capitulos === 1 ? 'capítulo' : 'capítulos'}{s.versao > 1 && ` · versão ${s.versao}`}</p>
          <p>{s.convidados ? `${s.aceitos} de ${s.convidados} ${s.convidados === 1 ? 'convite aceito' : 'convites aceitos'} · ${s.progresso}% lido em média · ${s.concluidas} ${s.concluidas === 1 ? 'leitura concluída' : 'leituras concluídas'}` : 'Ninguém foi convidado ainda.'}</p>
          <p>{s.comentarios ? <>{s.comentarios} {s.comentarios === 1 ? 'comentário' : 'comentários'}{!!s.pendentes && <strong> · {s.pendentes} {s.pendentes === 1 ? 'pendente' : 'pendentes'}</strong>}</> : 'Sem comentários ainda.'}</p>
        </li>
      ))}</ul>}
      {!!l?.recebidas.length && <>
        <h2>Leituras para as quais você foi convidado</h2>
        <ul className="beta-salas">{l.recebidas.map(r => (
          <li key={r.codigo} className="bloco"><h3>{r.titulo}</h3><p className="dica">{r.autor && `de ${r.autor} · `}{r.nome}{!!r.prazo && ` · até ${dia(r.prazo)}`}</p><button className="primario" onClick={() => ir('#/leitura/' + r.codigo)}>{r.aceito ? 'Continuar a leitura' : 'Ver o convite'}</button></li>
        ))}</ul>
      </>}
      {nova && <NovaSala inicial={livro} onClose={() => { setNova(false); if (livro) ir('#/beta') }} />}
    </section>
  )
}
const EstadoDaSala = ({ s }: { s: { encerradaEm: number; prazo: number } }) => <span className={'etiqueta' + (s.encerradaEm ? '' : s.prazo && s.prazo < Date.now() ? ' ausente' : ' manuscrito')}>{s.encerradaEm ? 'Encerrada' : s.prazo && s.prazo < Date.now() ? 'Prazo vencido' : 'Sala ativa'}</span>

/** A escolha dos capítulos, usada ao criar a sala, ao mandar uma versão nova e nas permissões de cada leitor. */
function Escolha({ itens, marcados, mudar, tudo }: { itens: { id: string; titulo: string; palavras: number }[]; marcados: string[] | null; mudar(m: string[] | null): void; tudo: string }) {
  const m = marcados ?? itens.map(i => i.id)
  return (
    <fieldset className="beta-escolha">
      <legend>O que pode ser lido</legend>
      <label className="check"><input type="radio" checked={!marcados} onChange={() => mudar(null)} />{tudo}</label>
      <label className="check"><input type="radio" checked={!!marcados} onChange={() => mudar(m)} />Só os capítulos que eu escolher</label>
      {marcados && <div className="beta-caps">{itens.map(i => <label key={i.id} className="check"><input type="checkbox" checked={m.includes(i.id)} onChange={e => mudar(e.target.checked ? itens.filter(x => x.id === i.id || m.includes(x.id)).map(x => x.id) : m.filter(x => x !== i.id))} /><span>{i.titulo} {!!i.palavras && <small>{num(i.palavras)} palavras</small>}</span></label>)}</div>}
    </fieldset>
  )
}
const Prazo = ({ v, mudar, rotulo = 'Prazo da leitura (opcional)' }: { v: number; mudar(t: number): void; rotulo?: string }) => <label>{rotulo}<input type="date" min={hoje()} value={paraCampo(v)} onChange={e => mudar(doCampo(e.target.value))} /></label>

/** Pede ao serviço e cuida do botão ocupado e do erro: é o que toda janela daqui faz. */
function useEnvio() {
  const [ocupado, setOcupado] = useState(false), [erro, setErro] = useState('')
  const enviar = async (fn: () => Promise<void>) => { setOcupado(true); setErro(''); try { await fn() } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) } }
  return { ocupado, enviar, aviso: erro && <p className="aviso erro" role="alert">{erro}</p> }
}

function Partes({ livro, marcados, mudar }: { livro: Livro; marcados: string[] | null; mudar(m: string[] | null): void }) {
  const partes = usePartes(livro)
  return partes.length ? <Escolha itens={partes.map(p => ({ id: p.cap.id, titulo: p.titulo, palavras: p.palavras }))} marcados={marcados} mudar={mudar} tudo={`A obra completa (${partes.length} ${partes.length === 1 ? 'parte' : 'partes'})`} /> : <p className="aviso">Este manuscrito ainda não tem texto para ler.</p>
}
const usePartes = (livro?: Livro) => useMemo(() => (livro ? partesDaObra(livro) : []), [livro])

/** A versão pronta para sair. Guardada enquanto a janela está aberta: o que o autor viu na prévia é exatamente o que vai. */
function useObra() {
  const [passo, setPasso] = useState(''), pronta = useRef<{ chave: string; obra: ObraCongelada } | null>(null)
  const preparar = async (livro: Livro, ids: string[] | null) => {
    const chave = JSON.stringify([livro.id, livro.atualizadoEm, ids])
    if (pronta.current?.chave !== chave) {
      const todas = partesDaObra(livro).map(p => p.cap.id), vao = ids ? todas.filter(i => ids.includes(i)) : todas
      try { pronta.current = { chave, obra: await congelarObra(livro, vao.length === livro.capitulos.length ? null : vao, setPasso) } } finally { setPasso('') }
    }
    return pronta.current!.obra
  }
  return { passo, setPasso, preparar }
}
/** O que o leitor vai ver, antes de qualquer coisa sair daqui. */
function Previa({ titulo, livro, ids, preparar, onClose }: { titulo: string; livro: Livro; ids: string[] | null; preparar: ReturnType<typeof useObra>['preparar']; onClose(): void }) {
  const [o, setO] = useState<{ aberta: ObraAberta; avisos: string[] } | null>(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0)
  useEffect(() => {
    let vivo = true
    setErro('')
    // um respiro para a janela aparecer antes de a página ficar ocupada medindo
    const t = setTimeout(() => void (async () => { const c = await preparar(livro, ids), aberta = await ObraAberta.abrir(fonteCongelada(c)); if (!aberta) throw new Error('Não há página para mostrar.'); if (vivo) setO({ aberta, avisos: c.avisos }) })().catch(e => vivo && setErro((e as Error).message)), 50)
    return () => { vivo = false; clearTimeout(t) }
  }, [vez])
  return (
    <Modal titulo={titulo} classe="visor" onClose={onClose}>
      {o?.avisos.map(a => <p key={a} className="aviso">{a}</p>)}
      {erro ? <p className="aviso erro" role="alert">{erro} <button className="link" onClick={() => setVez(v => v + 1)}>Tentar de novo</button></p> : !o ? <p role="status">Compondo as páginas como o leitor vai vê-las…</p>
        : <div className="visor-paginas"><Paginas obra={o.aberta} marcas={[]} rotulo="Páginas como o leitor vai ver" /><div className="b-agua" aria-hidden="true" style={{ backgroundImage: marcaDagua('nome ou e-mail do leitor') }} /></div>}
      <p className="dica">Nesta prévia nada é enviado. Na sala, a marca ao fundo leva o nome ou o e-mail de cada leitor.</p>
    </Modal>
  )
}

function NovaSala({ inicial, onClose }: { inicial?: string; onClose(): void }) {
  const livros = useApp(s => s.livros)
  const [f, setF] = useState(() => ({ livro: livros.some(l => l.id === inicial) ? inicial! : [...livros].sort((a, b) => b.atualizadoEm - a.atualizadoEm)[0]?.id ?? '', nome: 'Primeiros leitores', mensagem: '', prazo: 0, comentarios: true, termo: TERMO_PADRAO }))
  const [caps, setCaps] = useState<string[] | null>(null)
  const livro = livros.find(l => l.id === f.livro)
  const { ocupado, enviar, aviso } = useEnvio()
  const { passo, setPasso, preparar } = useObra(), [previa, setPrevia] = useState(false)
  const criar = (e: FormEvent) => { e.preventDefault(); if (livro) void enviar(async () => { try { const r = await criarSala({ ...f, titulo: livro.titulo, autor: livro.autor }, await preparar(livro, caps), setPasso); onClose(); ir('#/beta/' + r.sala.id) } finally { setPasso('') } }) }
  return (
    <Modal titulo="Nova sala de leitura beta" onClose={onClose}>
      <form onSubmit={criar}>
        <label>Manuscrito<select value={f.livro} onChange={e => { setF({ ...f, livro: e.target.value }); setCaps(null) }}>{livros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}</select></label>
        <label>Nome da sala<input value={f.nome} maxLength={120} required onChange={e => setF({ ...f, nome: e.target.value })} /></label>
        <label>Mensagem de boas-vindas (opcional)<textarea rows={3} maxLength={1000} value={f.mensagem} onChange={e => setF({ ...f, mensagem: e.target.value })} /></label>
        {livro && <Partes livro={livro} marcados={caps} mudar={setCaps} />}
        {livro && <p><button type="button" disabled={ocupado || caps?.length === 0} onClick={() => setPrevia(true)}>Visualizar como leitor beta</button></p>}
        <Prazo v={f.prazo} mudar={prazo => setF({ ...f, prazo })} />
        <label className="check"><input type="checkbox" checked={f.comentarios} onChange={e => setF({ ...f, comentarios: e.target.checked })} />Receber comentários</label>
        <details><summary>Termo de confidencialidade</summary><textarea aria-label="Termo de confidencialidade" rows={5} maxLength={2000} value={f.termo} onChange={e => setF({ ...f, termo: e.target.value })} /><p className="dica">Cada leitor precisa concordar com ele antes de ler.</p></details>
        <p className="aviso">Ao criar a sala, uma cópia das partes escolhidas, com o texto, as imagens e a diagramação, vai para o serviço do Entretramas, que precisa conseguir lê-la para mostrá-la aos convidados. Excluir a sala apaga a cópia.</p>
        <p className="dica">Na leitura, copiar e imprimir ficam bloqueados e o nome ou o e-mail do leitor aparece ao fundo do texto. Isso desestimula o vazamento, mas nenhum site consegue impedir uma foto ou uma captura de tela: convide quem você confia.</p>
        {aviso}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado || !livro || caps?.length === 0}>{ocupado ? 'Criando…' : 'Criar sala'}</button></div>
        {ocupado && passo && <p className="dica" role="status">{passo}</p>}
      </form>
      {previa && livro && <Previa titulo="Como o leitor beta vai ver" livro={livro} ids={caps} preparar={preparar} onClose={() => setPrevia(false)} />}
    </Modal>
  )
}

const ABAS = ['Leitores', 'Comentários', 'Questionários', 'Relatório', 'Versões', 'Acessos', 'Ajustes'] as const
function Sala({ id, comentario: pedido, abrirManuscrito }: { id: string; comentario?: string; abrirManuscrito: AbrirManuscrito }) {
  // o sino de um questionário respondido leva a `avaliacoes`, no lugar do número de um comentário
  const avaliacoes = pedido === 'avaliacoes', comentario = avaliacoes ? undefined : pedido
  const [d, setD] = useState<SalaAberta | null>(null)
  const [erro, setErro] = useState('')
  const [aba, setAba] = useState<(typeof ABAS)[number]>(avaliacoes ? 'Questionários' : comentario ? 'Comentários' : 'Leitores')
  const [janela, setJanela] = useState<'convidar' | { permissoes: string } | { link: string } | null>(null)
  /** o capítulo e o tipo que a pessoa tocou no mapa do relatório */
  const [doMapa, setDoMapa] = useState<FiltroDoMapa | null>(null)
  const trocarAba = (a: (typeof ABAS)[number]) => { setDoMapa(null); setAba(a) }
  useEffect(() => { if (avaliacoes) trocarAba('Questionários'); else if (comentario) trocarAba('Comentários') }, [pedido])
  /** o que chegou depois que a tela abriu, e o que está sendo respondido: vivem aqui para sobreviver à troca de aba */
  const [novos, setNovos] = useState<string[]>([]), respostas = useState<Record<string, string>>({}), conhecidos = useRef<Set<string> | null>(null)
  const aplicar = useCallback((r: SalaAberta) => {
    const antes = conhecidos.current
    conhecidos.current = new Set(r.comentarios.map(c => c.id))
    if (antes) { const chegou = r.comentarios.filter(c => !antes.has(c.id)).map(c => c.id); if (chegou.length) setNovos(n => [...new Set([...n, ...chegou])]) }
    setD(d => (!d || r.rev >= d.rev ? r : d))
  }, [])
  const ver = () => { setErro(''); pedirBeta('sala', { id }).then(aplicar).catch(e => setErro((e as Error).message)) }
  useEffect(ver, [id])
  const ligacao = useAoVivo<SalaAberta>(id, d?.rev ?? null, (rev, signal) => pedirBeta('novidades', { id, rev }, signal), aplicar, e => setErro(e.message))
  const fazer = async (rota: string, corpo: object = {}) => { try { const r = await pedirBeta(rota, { id, ...corpo }); /* excluir não devolve a sala: ela não existe mais */ if (r.sala) aplicar(r); setErro(''); return r } catch (e) { setErro((e as Error).message); return null } }
  if (!d) return <section className="pagina beta">{erro ? <><p className="aviso erro" role="alert">{erro}</p><button onClick={() => ir('#/beta')}>Ver as minhas salas</button></> : <Esperando rotulo="Abrindo a sala" quantos={4} forma="linha" />}</section>
  const s = d.sala, dentro = d.leitores.filter(l => l.aceitoEm && l.situacao !== 'revogado'), convidados = d.leitores.filter(l => l.situacao !== 'revogado')
  const comNota = d.leitores.filter(l => l.nota)
  const { pendentes, comentarios } = d.totais // contados no serviço: a lista da tela pode ter um limite
  const doLink = janela && typeof janela === 'object' && 'link' in janela ? d.leitores.find(l => l.id === janela.link) : undefined
  const dasPermissoes = janela && typeof janela === 'object' && 'permissoes' in janela ? d.leitores.find(l => l.id === janela.permissoes) : undefined
  return (
    <section className="pagina beta">
      <p><a href="#/beta">← Leitores beta</a></p>
      <div className="cabecalho">
        <div><h1 className="titulo-regua">{s.nome}<EstadoDaSala s={s} /></h1><p className="sub">{s.titulo} · {d.capitulos.length} {d.capitulos.length === 1 ? 'capítulo' : 'capítulos'} · versão {s.versao}{!!s.prazo && ` · até ${dia(s.prazo)}`}</p></div>
        <div className="acoes">{s.encerradaEm ? <button className="primario" onClick={() => void fazer('reabrir')}>Reabrir a sala</button> : <button className="primario" onClick={() => setJanela('convidar')}>Convidar leitor</button>}</div>
      </div>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {ligacao === 'reconectando' && <p className="dica" role="status">Reconectando… O que chegar enquanto isso aparece assim que a internet voltar.</p>}
      {!!s.encerradaEm && <p className="aviso">A sala está encerrada: ninguém consegue ler. Os comentários continuam aqui.</p>}
      <dl className="beta-numeros">
        <div><dt>Progresso médio</dt><dd>{dentro.length ? Math.round(dentro.reduce((n, l) => n + l.pct, 0) / dentro.length) : 0}%</dd></div>
        <div><dt>Leituras concluídas</dt><dd>{dentro.filter(l => l.pct >= 100).length} de {convidados.length}</dd></div>
        <div><dt>Comentários</dt><dd aria-live="polite">{comentarios}</dd></div>
        <div><dt>Pendentes</dt><dd>{pendentes}</dd></div>
        {!!comNota.length && <div><dt>Avaliação geral</dt><dd>★ {(comNota.reduce((n, l) => n + l.nota, 0) / comNota.length).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}</dd></div>}
      </dl>
      <div className="abas" role="group" aria-label="Partes da sala">{ABAS.map(a => <button key={a} className={a === aba ? 'ativo' : ''} aria-pressed={a === aba} onClick={() => trocarAba(a)}>{a}{a === 'Comentários' && pendentes ? ` (${pendentes})` : ''}{a === 'Comentários' && aba !== a && !!novos.length && <i className="b-ponto" title="Chegaram comentários" />}</button>)}</div>
      {aba === 'Leitores' && <Leitores d={d} fazer={fazer} link={l => setJanela({ link: l })} permissoes={l => setJanela({ permissoes: l })} />}
      {aba === 'Comentários' && <Comentarios {...{ d, fazer, novos, respostas, abrirManuscrito }} abrirEm={doMapa ? undefined : comentario} doMapa={doMapa} esquecer={() => setNovos([])} />}
      {aba === 'Questionários' && <Questionarios d={d} fazer={fazer} mudou={aplicar} />}
      {aba === 'Relatório' && <Relatorio d={d} verComentarios={f => { setDoMapa(f); setAba('Comentários') }} />}
      {aba === 'Versões' && <Versoes d={d} mudou={aplicar} />}
      {aba === 'Acessos' && <Acessos d={d} />}
      {aba === 'Ajustes' && <Ajustes d={d} fazer={fazer} />}
      {janela === 'convidar' && <Convidar d={d} onClose={() => setJanela(null)} feito={r => { aplicar(r); const l = r.leitores.find(x => x.id === r.convite); setJanela(l ? { link: l.id } : null) }} />}
      {doLink && <LinkDoLeitor l={doLink} titulo={s.titulo} onClose={() => setJanela(null)} />}
      {dasPermissoes && <Permissoes d={d} l={dasPermissoes} onClose={() => setJanela(null)} mudou={aplicar} />}
    </section>
  )
}
type Fazer = (rota: string, corpo?: object) => Promise<SalaAberta | null>

function Leitores({ d, fazer, link, permissoes }: { d: SalaAberta; fazer: Fazer; link(l: string): void; permissoes(l: string): void }) {
  if (!d.leitores.length) return <p>Ninguém foi convidado ainda. Você pode chamar quem tem conta no Entretramas ou qualquer outra pessoa, por um link só dela.</p>
  const revogar = async (l: LeitorBeta) => { if (await confirmar(`Revogar o acesso de ${l.nome || l.email}? A leitura fecha na hora e o link deixa de funcionar. Os comentários dessa pessoa continuam com você.`, 'Revogar')) await fazer('revogar', { leitor: l.id }) }
  const devolver = async (l: LeitorBeta) => {
    if (l.situacao === 'expirado') return permissoes(l.id)
    if (await confirmar(`Autorizar ${l.nome || l.email} de novo? Um link novo é criado; o antigo continua sem funcionar.`, 'Autorizar', false)) { if (await fazer('reautorizar', { leitor: l.id, prazo: l.prazo && l.prazo < Date.now() ? 0 : l.prazo })) link(l.id) }
  }
  return (
    <ul className="beta-leitores">{d.leitores.map(l => (
      <li key={l.id} className="bloco">
        <div className="beta-quem"><h3>{l.nome || l.email}</h3><span className="dica">{l.membro ? 'Membro' : 'Convidado externo'}{l.email && l.nome && ` · ${l.email}`}</span><span className={'etiqueta sit-' + l.situacao}>{SITUACOES[l.situacao]}</span></div>
        {!!l.aceitoEm && <>
          <div className="beta-barra"><div className="progresso grande" role="progressbar" aria-label={`Progresso de ${l.nome}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={l.pct}><i style={{ width: l.pct + '%' }} /></div><strong>{l.pct}%</strong></div>
          <p className="dica">{l.concluidos} de {l.total} capítulos{l.cap && ` · está em “${l.cap}”`} · {l.comentarios} {l.comentarios === 1 ? 'comentário' : 'comentários'}{!!d.questionarios.length && ` · ${l.respondidos} ${l.respondidos === 1 ? 'questionário respondido' : 'questionários respondidos'}`}{!!l.nota && <> · deu <strong>★ {l.nota}</strong> à obra</>} · entrou em {dia(l.aceitoEm)}{!!l.ultimoEm && ` · último acesso ${diaHora(l.ultimoEm)}`}</p>
        </>}
        {!l.aceitoEm && <p className="dica">Convite criado em {dia(l.criadoEm)}.</p>}
        <div className="acoes">
          {l.situacao === 'revogado' ? <button onClick={() => void devolver(l)}>Autorizar de novo</button> : l.situacao === 'expirado' ? <button onClick={() => permissoes(l.id)}>Renovar o prazo</button> : <button onClick={() => link(l.id)}>{l.membro ? 'Ver o link' : 'Enviar o link'}</button>}
          {l.situacao !== 'revogado' && <><button onClick={() => permissoes(l.id)}>Permissões</button><button className="link perigo" onClick={() => void revogar(l)}>Revogar</button></>}
        </div>
      </li>
    ))}</ul>
  )
}

interface Perm { caps: string[] | null; comentar: boolean; geral: boolean; outros: boolean; avaliar: boolean; prazo: number }
function CamposPerm({ d, p, mudar }: { d: SalaAberta; p: Perm; mudar(p: Perm): void }) {
  const caixa = (k: 'comentar' | 'geral' | 'outros' | 'avaliar', nome: string) => <label className="check"><input type="checkbox" checked={p[k]} disabled={(k === 'comentar' || k === 'geral') && !d.sala.comentarios} onChange={e => mudar({ ...p, [k]: e.target.checked })} />{nome}</label>
  return <>
    <Escolha itens={d.capitulos} marcados={p.caps} mudar={caps => mudar({ ...p, caps })} tudo="Tudo o que está na sala" />
    {caixa('comentar', 'Comentar os parágrafos')}{caixa('geral', 'Fazer comentários gerais')}{caixa('avaliar', 'Dar notas e responder aos questionários')}{caixa('outros', 'Ver os comentários dos outros leitores')}
    {!d.sala.comentarios && <p className="dica">Os comentários estão desligados para a sala inteira, em Ajustes.</p>}
    <Prazo v={p.prazo} mudar={prazo => mudar({ ...p, prazo })} rotulo={d.sala.prazo ? `Prazo só desta pessoa (sem ele, vale o da sala: ${dia(d.sala.prazo)})` : 'Prazo só desta pessoa (opcional)'} />
  </>
}
function Permissoes({ d, l, onClose, mudou }: { d: SalaAberta; l: LeitorBeta; onClose(): void; mudou(d: SalaAberta): void }) {
  const [p, setP] = useState<Perm>({ caps: l.caps, comentar: l.comentar, geral: l.geral, outros: l.outros, avaliar: l.avaliar, prazo: l.prazo })
  const { ocupado, enviar, aviso } = useEnvio()
  const vencido = !!prazoDe(p.prazo, d.sala.prazo) && prazoDe(p.prazo, d.sala.prazo) < Date.now()
  return (
    <Modal titulo={`Permissões de ${l.nome || l.email}`} onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); void enviar(async () => { mudou(await pedirBeta('leitor', { id: d.sala.id, leitor: l.id, ...p })); onClose() }) }}>
        <CamposPerm d={d} p={p} mudar={setP} />
        {vencido && <p className="aviso">Este prazo já passou: com ele, a pessoa não consegue ler.</p>}
        <p className="dica">Baixar, exportar e editar o manuscrito nunca são permitidos na sala.</p>
        {aviso}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado || p.caps?.length === 0}>Salvar</button></div>
      </form>
    </Modal>
  )
}

const MODOS = [['membro', 'Membro do Entretramas'], ['email', 'Pessoa de fora'], ['link', 'Link individual']] as const
function Convidar({ d, onClose, feito }: { d: SalaAberta; onClose(): void; feito(r: SalaAberta): void }) {
  const [modo, setModo] = useState<(typeof MODOS)[number][0]>('email')
  const [f, setF] = useState({ nome: '', email: '', mensagem: '' })
  const [p, setP] = useState<Perm>({ caps: null, comentar: true, geral: true, outros: false, avaliar: true, prazo: 0 })
  const [termo, setTermo] = useState('')
  const [pessoas, setPessoas] = useState<{ pid: string; nome: string }[] | null>(null)
  const [quem, setQuem] = useState<{ pid: string; nome: string } | null>(null)
  const { ocupado, enviar, aviso } = useEnvio()
  useEffect(() => {
    if (modo !== 'membro' || termo.trim().length < 2) return setPessoas(null)
    let vivo = true
    const t = setTimeout(() => void fetch(`${STRELLA}/comunidade/pessoas`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ termo }) }).then(r => r.json()).then(j => vivo && setPessoas(j.pessoas ?? [])).catch(() => vivo && setPessoas([])), 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [termo, modo])
  const pronto = modo === 'membro' ? !!quem : modo === 'email' ? !!f.email.trim() : !!f.nome.trim()
  return (
    <Modal titulo="Convidar leitor beta" onClose={onClose}>
      <form onSubmit={e => { e.preventDefault(); if (pronto) void enviar(async () => feito(await pedirBeta('convidar', { id: d.sala.id, modo, ...f, ...(modo === 'link' ? { email: '' } : {}), pid: quem?.pid, ...p }))) }}>
        <div className="abas beta-modos" role="group" aria-label="Quem você quer convidar">{MODOS.map(([id, nome]) => <button type="button" key={id} className={modo === id ? 'ativo' : ''} aria-pressed={modo === id} onClick={() => setModo(id)}>{nome}</button>)}</div>
        {modo === 'membro' && (quem ? <p>Convidar <strong>{quem.nome}</strong>. <button type="button" className="link" onClick={() => setQuem(null)}>Trocar</button></p> : <>
          <label>Procurar pelo nome<input type="search" value={termo} onChange={e => setTermo(e.target.value)} /></label>
          {pessoas && (pessoas.length ? <ul className="beta-pessoas">{pessoas.map(x => <li key={x.pid}><button type="button" onClick={() => setQuem(x)}>{x.nome}</button></li>)}</ul> : <p className="dica">Ninguém com esse nome. Se você sabe o e-mail, convide como pessoa de fora: quem tem conta também entra por lá.</p>)}
          <p className="dica">A pessoa recebe o convite no sino do Entretramas.</p>
        </>)}
        {modo === 'email' && <><label>E-mail do convidado<input type="email" value={f.email} maxLength={200} required onChange={e => setF({ ...f, email: e.target.value })} /></label><p className="dica">O Entretramas ainda não envia e-mails: você recebe um link pronto para mandar. Só quem informar este e-mail consegue abrir a leitura.</p></>}
        {modo !== 'membro' && <label>Nome{modo === 'email' ? ' (opcional)' : ' de quem vai receber o link'}<input value={f.nome} maxLength={80} required={modo === 'link'} onChange={e => setF({ ...f, nome: e.target.value })} /></label>}
        {modo === 'link' && <p className="dica">O link fica com a primeira pessoa que o abrir e se identificar. Se você sabe o e-mail dela, prefira “Pessoa de fora”, que é mais seguro.</p>}
        <label>Mensagem personalizada (opcional)<textarea rows={2} maxLength={1000} value={f.mensagem} onChange={e => setF({ ...f, mensagem: e.target.value })} /></label>
        <CamposPerm d={d} p={p} mudar={setP} />
        {aviso}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado || !pronto || p.caps?.length === 0}>{ocupado ? 'Criando…' : 'Criar convite'}</button></div>
      </form>
    </Modal>
  )
}
function LinkDoLeitor({ l, titulo, onClose }: { l: LeitorBeta; titulo: string; onClose(): void }) {
  const link = linkDoConvite(l.codigo), [copiado, setCopiado] = useState(false)
  const recado = `Olá${l.nome ? ', ' + l.nome : ''}! Quero que você seja um dos primeiros leitores de “${titulo}”. O link é só seu: ${link}`
  return (
    <Modal titulo={`Convite de ${l.nome || l.email}`} onClose={onClose}>
      <p>{l.membro ? 'O convite já está no sino do Entretramas dessa pessoa. Se quiser, mande também o link:' : <>Mande este link para <strong>{l.nome || l.email}</strong>{l.email && <>. Ele só abre com o e-mail {l.email}</>}.</>}</p>
      <label>Link do convite<input readOnly value={link} onFocus={e => e.target.select()} /></label>
      <div className="acoes">
        <button className="primario" onClick={() => void navigator.clipboard.writeText(link).then(() => setCopiado(true), () => setCopiado(false))}>{copiado ? 'Copiado' : 'Copiar o link'}</button>
        <a className="botao" target="_blank" rel="noreferrer" href={'https://wa.me/?text=' + encodeURIComponent(recado)}>WhatsApp</a>
        <a className="botao" href={`mailto:${encodeURIComponent(l.email)}?subject=${encodeURIComponent('Leitura beta: ' + titulo)}&body=${encodeURIComponent(recado)}`}>Meu e-mail</a>
      </div>
    </Modal>
  )
}

type Fala = SalaAberta['comentarios'][number]
type Respostas = [Record<string, string>, (f: (r: Record<string, string>) => Record<string, string>) => void]
const quemE = (d: SalaAberta, id: string) => { const l = d.leitores.find(x => x.id === id); return l?.nome || l?.email || 'Leitor' }
const SEM_FILTRO = { estado: '', alvo: '', categoria: '', leitor: '', cap: '', versao: '' }
function Comentarios({ d, fazer, novos, respostas, abrirManuscrito, abrirEm, doMapa, esquecer }: { d: SalaAberta; fazer: Fazer; novos: string[]; respostas: Respostas; abrirManuscrito: AbrirManuscrito; abrirEm?: string; doMapa: FiltroDoMapa | null; esquecer(): void }) {
  const [f, setF] = useState({ ...SEM_FILTRO, estado: abrirEm || doMapa ? '' : 'pendente', ...doMapa })
  const [ver, setVer] = useState<string | null>(null), [aceso, setAceso] = useState(abrirEm ?? '')
  const alto = useRef<HTMLDivElement>(null)
  /** Os que chegaram enquanto a pessoa lia mais abaixo ou respondia: os números sobem, mas a lista só cresce quando ela pedir. */
  const [guardados, setGuardados] = useState<string[]>([]), mostrados = useRef<Set<string> | null>(null)
  if (!mostrados.current) mostrados.current = new Set(d.comentarios.map(c => c.id))
  const escrevendo = Object.keys(respostas[0]).length > 0 || ver !== null
  useEffect(() => {
    const chegou = d.comentarios.filter(c => !mostrados.current!.has(c.id)).map(c => c.id)
    if (!chegou.length) return
    const lendo = (alto.current?.getBoundingClientRect().top ?? 0) < 0
    chegou.forEach(i => mostrados.current!.add(i))
    if (escrevendo || lendo) setGuardados(g => [...g, ...chegou])
  }, [d.comentarios])
  useEffect(() => { if (!abrirEm) return; setF(SEM_FILTRO); setAceso(abrirEm); const t = setTimeout(() => document.getElementById('fala-' + abrirEm)?.scrollIntoView({ block: 'center' }), 80); return () => clearTimeout(t) }, [abrirEm])
  // sair da aba é ter visto: na volta, só o que chegar depois é novo
  useEffect(() => esquecer, [])
  const mudar = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setGuardados([]) }
  if (!d.comentarios.length) return <p>Nenhum comentário ainda. Assim que chegar o primeiro, ele aparece aqui, e o sino avisa.</p>
  const caps = [...new Map(d.comentarios.map(c => [c.cap, c.cap ? c.capTitulo : 'Obra inteira'])).entries()]
  const serve = (c: Fala) => (!f.estado || c.estado === f.estado) && (!f.alvo || c.alvo === f.alvo) && (!f.categoria || (f.categoria.startsWith('g:') ? !!GRUPOS_CALOR[f.categoria.slice(2) as GrupoCalor]?.categorias?.includes(c.categoria as Categoria) : c.categoria === f.categoria)) && (!f.leitor || c.leitor === f.leitor) && (!f.cap || c.cap === (f.cap === '-' ? '' : f.cap)) && (!f.versao || c.versao === +f.versao)
  const lista = d.comentarios.filter(serve), naTela = lista.filter(c => !guardados.includes(c.id)), esperando = lista.length - naTela.length
  const campo = (k: keyof typeof f, rotulo: string, opcoes: [string, string][]) => <label>{rotulo}<select value={f[k]} onChange={e => mudar({ [k]: e.target.value })}><option value="">Todos</option>{opcoes.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
  const aberto = ver && d.comentarios.find(c => c.id === ver)
  return <>
    <div ref={alto} />
    <div className="beta-filtros">
      {campo('estado', 'Situação', Object.entries(ESTADOS_COMENTARIO))}{campo('alvo', 'Tipo', Object.entries(ALVOS))}{campo('categoria', 'Categoria', [['g:criticas', GRUPOS_CALOR.criticas.nome], ...Object.entries(CATEGORIAS)])}
      {campo('leitor', 'Leitor', d.leitores.filter(l => l.comentarios).map(l => [l.id, quemE(d, l.id)]))}{campo('cap', 'Capítulo', caps.map(([id, t]) => [id || '-', t]))}
      {d.versoes.length > 1 && campo('versao', 'Versão', d.versoes.map(v => [String(v.n), 'Versão ' + v.n]))}
    </div>
    <p className="dica" role="status">{lista.length} de {d.totais.comentarios} {d.totais.comentarios === 1 ? 'comentário' : 'comentários'}</p>
    {!!esperando && <button className="beta-chegaram primario" onClick={() => { setGuardados([]); alto.current?.scrollIntoView({ block: 'start' }) }}>{esperando === 1 ? 'Um comentário novo' : `${esperando} comentários novos`}: mostrar</button>}
    {!lista.length && <p>Nenhum comentário com estes filtros.</p>}
    <ul className="beta-comentarios">{naTela.map(c => <Comentario key={c.id} {...{ d, c, fazer, respostas }} aceso={c.id === aceso} novo={novos.includes(c.id)} ver={() => { setAceso(c.id); setVer(c.id) }} />)}</ul>
    {aberto && <NoTrecho {...{ d, fazer, respostas, abrirManuscrito, novos }} c={aberto} onClose={() => setVer(null)} />}
  </>
}
const PASSOS = (p: PassoDoHistorico, nome: string) => p.tipo === 'editou' ? <>{nome} mudou o texto. Antes: “{p.valor || 'sem texto'}”</> : p.tipo === 'estado' ? <>Você marcou como {(ESTADOS_COMENTARIO[p.valor as EstadoComentario] ?? p.valor).toLowerCase()}</> : p.valor ? <>Você respondeu: “{p.valor}”</> : 'Você apagou a resposta'
function Comentario({ d, c, fazer, respostas, ver, aceso, novo, escolher }: { d: SalaAberta; c: Fala; fazer: Fazer; respostas: Respostas; ver?(): void; aceso?: boolean; novo?: boolean; /** no visor: acende o trecho dele na página */ escolher?(): void }) {
  const nome = quemE(d, c.leitor), resposta = respostas[0][c.id] ?? null, [historico, setHistorico] = useState<PassoDoHistorico[] | null>(null)
  const setResposta = (t: string | null) => respostas[1](r => { const { [c.id]: _, ...resto } = r; return t === null ? resto : { ...resto, [c.id]: t } })
  const marcar = (estado: EstadoComentario) => void fazer('marcar', { comentario: c.id, estado })
  // o histórico aberto acompanha o que muda no comentário
  const verHistorico = () => void pedirBeta<{ passos: PassoDoHistorico[] }>('historico', { id: d.sala.id, comentario: c.id }).then(r => setHistorico(r.passos)).catch(() => {})
  useEffect(() => { if (historico) verHistorico() }, [c.estado, c.resposta, c.texto])
  return (
    <li className={'bloco' + (aceso ? ' aceso' : '')} id={(escolher ? 'visor-' : 'fala-') + c.id}>
      <p className="beta-quem">{novo && <b className="selo-novo">NOVO</b>}<strong>{nome}</strong><span className="etiqueta">{ALVOS[c.alvo]}</span><span className="etiqueta">{CATEGORIAS[c.categoria as Categoria] ?? c.categoria}</span><span className="dica">{c.cap ? c.capTitulo : 'Obra inteira'} · versão {c.versao} · {diaHora(c.criadoEm)}</span></p>
      {c.trecho && (escolher ? <button type="button" className="b-trecho" title="Mostrar o trecho na página" onClick={escolher}>{c.trecho}</button> : <blockquote>{c.trecho}</blockquote>)}
      {c.texto && <p className="beta-fala">{c.texto}</p>}
      {c.resposta && resposta === null && <div className="beta-resposta"><small>Sua resposta</small><p>{c.resposta}</p></div>}
      {resposta !== null && <form onSubmit={async e => { e.preventDefault(); if (await fazer('responder', { comentario: c.id, texto: resposta })) setResposta(null) }}><label>Resposta para {nome}<textarea autoFocus rows={3} maxLength={MAX_COMENTARIO} value={resposta} onChange={e => setResposta(e.target.value)} /></label><div className="acoes"><button type="button" onClick={() => setResposta(null)}>Cancelar</button><button className="primario" disabled={!resposta.trim() && !c.resposta}>Responder</button></div></form>}
      <div className="acoes">
        <span className="beta-estados" role="group" aria-label="Situação do comentário">{(Object.entries(ESTADOS_COMENTARIO) as [EstadoComentario, string][]).map(([id, n]) => <button type="button" key={id} className={c.estado === id ? 'ativo' : ''} aria-pressed={c.estado === id} onClick={() => marcar(id)}>{n}</button>)}</span>
        {resposta === null && <button type="button" onClick={() => setResposta(c.resposta)}>{c.resposta ? 'Editar a resposta' : 'Responder'}</button>}
        {ver && c.bloco >= 0 && <button type="button" onClick={ver}>Ir para o trecho</button>}
        <button type="button" className="link" aria-expanded={!!historico} onClick={() => (historico ? setHistorico(null) : verHistorico())}>Histórico</button>
      </div>
      {historico && <ul className="beta-historico"><li>{diaHora(c.criadoEm)} · {nome} comentou</li>{historico.map((p, i) => <li key={i}>{diaHora(p.em)} · {PASSOS(p, nome)}</li>)}</ul>}
    </li>
  )
}

/** Onde o trecho está no manuscrito de hoje. Só leva até lá quando há um lugar só possível, pelo próprio trecho ou por ele com o que o cerca; repetido ou ausente, diz qual dos dois. */
function noManuscrito(livro: Livro | undefined, c: Fala, blocos: Bloco[]): { linha: string } | 'varios' | 'mudou' {
  const cap = livro?.capitulos.find(x => x.id === c.cap)
  if (!cap) return 'mudou'
  const um = (t: string) => t.replace(/\s+/g, ' '), hoje = um(blocosDe(cap.html).map(textoDoBloco).join(' ')), conta = (t: string) => (t ? hoje.split(t).length - 1 : 0)
  // o trecho cortado pelo tamanho termina em reticências que não são do texto
  const trecho = um(c.trecho).replace(/…$/, '').trim()
  if (!conta(trecho)) return 'mudou'
  // o Localizar do manuscrito procura dentro de um parágrafo: leva-se a primeira linha, com o vizinho que a torne única
  const linha = c.trecho.split('\n')[0].replace(/…$/, ''), ini = textoDoBloco(blocos[c.bloco] ?? { t: 'p', x: [] })
  const antes = ini.slice(Math.max(0, c.ini - 40), c.ini), depois = c.bloco === c.blocoFim ? ini.slice(c.fim, c.fim + 40) : ''
  const so = [linha, antes + linha, linha + depois, antes + linha + depois].map(t => um(t).trim().slice(0, 90).trim()).find(t => conta(t) === 1)
  return so ? { linha: so } : 'varios'
}
/** A página comentada, na versão em que o comentário foi feito, com o trecho aceso e a conversa ao lado. */
function NoTrecho({ d, c: primeiro, fazer, respostas, abrirManuscrito, novos, onClose }: { d: SalaAberta; c: Fala; fazer: Fazer; respostas: Respostas; abrirManuscrito: AbrirManuscrito; novos: string[]; onClose(): void }) {
  const [aceso, setAceso] = useState(primeiro.id), [obra, setObra] = useState<ObraAberta | null | undefined>(undefined), [t, setT] = useState<CapituloLido | null>(null), [erro, setErro] = useState(''), [vez, setVez] = useState(0)
  const versao = primeiro.versao, c = d.comentarios.find(x => x.id === aceso) ?? primeiro, mao = useRef<MaoDasPaginas>(null), livro = useApp(s => s.livros.find(l => l.id === d.sala.livro))
  useEffect(() => { let vivo = true; setErro(''); ObraAberta.abrir(fonteDoAutor(d.sala.id, versao)).then(o => vivo && setObra(o)).catch(e => vivo && setErro((e as Error).message)); return () => { vivo = false } }, [vez])
  // o texto do capítulo comentado: é ele que diz o que cerca o trecho e, nas versões sem páginas, é ele que se lê
  useEffect(() => { let vivo = true; if (c.cap) (obra ? obra.texto(c.cap) : pedirBeta<CapituloLido>('capitulo', { id: d.sala.id, versao, cap: c.cap })).then(x => vivo && setT(x)).catch(e => vivo && setErro((e as Error).message)); return () => { vivo = false } }, [c.cap, obra, vez])
  useEffect(() => { if (obra) void mao.current?.ir(c.cap, c.bloco, c.ini).catch(e => setErro((e as Error).message)) }, [obra])
  useEffect(() => { if (obra === null && t) document.querySelector('.visor mark.aceso')?.scrollIntoView({ block: 'center' }) }, [obra, t, aceso])
  const daqui = d.comentarios.filter(x => x.versao === versao && x.bloco >= 0).sort((a, b) => a.bloco - b.bloco || a.ini - b.ini), doCap = daqui.filter(x => x.cap === c.cap)
  const marcas = useMemo(() => daqui.map(x => ({ id: x.id, cap: x.cap, bloco: x.bloco, ini: x.ini, blocoFim: x.blocoFim, fim: x.fim, classe: 'outro' + (x.id === aceso ? ' aceso' : '') })), [d.comentarios, versao, aceso])
  const abrir = (x: Fala) => { setAceso(x.id); void mao.current?.ir(x.cap, x.bloco, x.ini).catch(() => {}) }
  const refAceso = useRef(aceso); refAceso.current = aceso
  const tocar = useCallback((ids: string[]) => setAceso(ids[(ids.indexOf(refAceso.current) + 1) % ids.length]), [])
  useEffect(() => { document.getElementById('visor-' + aceso)?.scrollIntoView({ block: 'nearest' }) }, [aceso, obra])
  const hoje = useMemo(() => (t && t.id === c.cap ? noManuscrito(livro, c, t.blocos) : undefined), [t, c, livro])
  return (
    <Modal titulo={`${c.capTitulo} · versão ${versao}${versao < d.sala.versao ? ' (anterior)' : ''}`} classe="visor" onClose={onClose}>
      {erro && <p className="aviso erro" role="alert">{erro} <button className="link" onClick={() => setVez(v => v + 1)}>Tentar de novo</button></p>}
      <div className="visor-corpo">
        <div className="visor-paginas">
          {obra ? <Paginas obra={obra} marcas={marcas} mao={mao} aoTocar={tocar} rotulo={`Páginas da versão ${versao}`} /> : obra === null && t ? <div className="visor-texto"><TextoBeta blocos={t.blocos} marcas={marcas.filter(m => m.cap === t.id)} aoTocar={tocar} /></div> : !erro && <p role="status">Abrindo as páginas…</p>}
        </div>
        <aside aria-label="Comentários deste capítulo">
          {livro && hoje !== undefined && <p className="dica">{typeof hoje === 'object' ? <>O trecho continua no manuscrito. <button className="link" onClick={() => abrirManuscrito(livro.id, c.cap, hoje.linha)}>Abrir no manuscrito</button></> : hoje === 'varios' ? <>O trecho aparece mais de uma vez no manuscrito de hoje. O comentário é sobre o que está aceso na página.</> : <><strong>Trecho alterado na versão atual.</strong> A página aberta aqui é a que o leitor viu.</>}</p>}
          <ul className="beta-comentarios">{doCap.map(x => <Comentario key={x.id} {...{ d, fazer, respostas }} c={x} aceso={x.id === aceso} novo={novos.includes(x.id)} escolher={() => abrir(x)} />)}</ul>
        </aside>
      </div>
    </Modal>
  )
}

function Versoes({ d, mudou }: { d: SalaAberta; mudou(d: SalaAberta): void }) {
  const livro = useApp(s => s.livros.find(l => l.id === d.sala.livro))
  const [nova, setNova] = useState(false), [nota, setNota] = useState('')
  const [caps, setCaps] = useState<string[] | null>(null)
  const { ocupado, enviar, aviso } = useEnvio()
  const { passo, setPasso, preparar } = useObra(), [previa, setPrevia] = useState<{ ids: string[] | null; titulo: string } | null>(null)
  const emLeitura = d.versoes.find(v => v.n === d.sala.versao), daVersao = d.capitulos.map(c => c.id)
  const abrir = () => {
    // parte da mesma escolha da versão em uso: a sala de alguns capítulos não vira a obra inteira sem querer
    const partes = livro ? partesDaObra(livro).map(p => p.cap.id) : []
    setCaps(partes.every(p => daVersao.includes(p)) ? null : partes.filter(p => daVersao.includes(p))); setNota(''); setNova(true)
  }
  const mandar = (rota: 'versao' | 'diagramar', ids: string[] | null, corpo: object = {}) => enviar(async () => { try { mudou(await mandarVersao(rota, d.sala.id, corpo, await preparar(livro!, ids), setPasso)); setNova(false) } finally { setPasso('') } })
  const restritos = d.leitores.filter(l => l.caps).length, andamento = ocupado && passo && <p className="dica" role="status">{passo}</p>
  return <>
    <p>Os leitores leem uma cópia parada no tempo. O que você muda no manuscrito só chega a eles quando você enviar uma versão nova, e os comentários antigos continuam ligados à versão em que foram feitos.</p>
    {emLeitura && !emLeitura.diagramada && (
      <div className="bloco">
        <h3>Esta versão ainda não tem as suas páginas</h3>
        <p>Ela foi enviada antes de a sala mostrar a diagramação, e os leitores veem só o texto corrido. Você pode acrescentar as páginas sem mudar a versão: os convites, o progresso e os comentários ficam como estão. Só funciona se o texto não mudou desde então; se mudou, envie uma versão nova.</p>
        {livro && <div className="acoes"><button onClick={() => setPrevia({ ids: daVersao, titulo: 'Como o leitor beta vai ver' })} disabled={ocupado}>Visualizar como leitor beta</button><button className="primario" disabled={ocupado} onClick={() => void mandar('diagramar', daVersao)}>{ocupado && !nova ? 'Enviando…' : 'Acrescentar as páginas'}</button></div>}
        {!nova && <>{andamento}{aviso}</>}
      </div>
    )}
    {livro ? <button className="primario" disabled={ocupado} onClick={abrir}>Enviar versão nova</button> : <p className="aviso">O manuscrito desta sala não está neste aparelho. Para enviar uma versão nova, abra a obra aqui primeiro.</p>}
    <ul className="beta-lista">{d.versoes.map(v => <li key={v.n}><strong>Versão {v.n}</strong>{v.n === d.sala.versao && <span className="etiqueta manuscrito">Em leitura</span>}{!v.diagramada && <span className="etiqueta">Só texto</span>} <span className="dica">{diaHora(v.criadaEm)} · comentários recebidos: {d.comentarios.filter(c => c.versao === v.n).length}</span>{v.nota && <p>{v.nota}</p>}</li>)}</ul>
    {nova && livro && (
      <Modal titulo={`Enviar a versão ${d.sala.versao + 1}`} onClose={() => setNova(false)}>
        <form onSubmit={e => { e.preventDefault(); void mandar('versao', caps, { nota }) }}>
          <Partes livro={livro} marcados={caps} mudar={setCaps} />
          <p><button type="button" disabled={ocupado || caps?.length === 0} onClick={() => setPrevia({ ids: caps, titulo: `Como o leitor beta vai ver a versão ${d.sala.versao + 1}` })}>Visualizar como leitor beta</button></p>
          <label>O que mudou (opcional, os leitores veem)<textarea rows={2} maxLength={500} value={nota} onChange={e => setNota(e.target.value)} /></label>
          <p className="dica">Quem está lendo agora não é interrompido: aparece um aviso, e a pessoa passa para a versão nova quando quiser.</p>
          {!!restritos && <p className="dica">{restritos === 1 ? 'Um leitor tem' : `${restritos} leitores têm`} capítulos escolhidos um a um: capítulos novos não aparecem para {restritos === 1 ? 'ele' : 'eles'} até você liberar em Permissões.</p>}
          {aviso}{andamento}
          <div className="rodape"><button type="button" onClick={() => setNova(false)}>Cancelar</button><button className="primario" disabled={ocupado || caps?.length === 0}>{ocupado ? 'Enviando…' : 'Enviar aos leitores'}</button></div>
        </form>
      </Modal>
    )}
    {previa && livro && <Previa titulo={previa.titulo} livro={livro} ids={previa.ids} preparar={preparar} onClose={() => setPrevia(null)} />}
  </>
}

const ACESSOS: Record<string, string> = { aceitou: 'aceitou o convite', abriu: 'abriu a leitura', concluiu: 'concluiu a leitura', revogado: 'teve o acesso revogado por você', reautorizado: 'foi autorizado de novo por você' }
function Acessos({ d }: { d: SalaAberta }) {
  return <>
    <p className="dica">Os últimos 100 registros. O progresso é uma estimativa pelo que passou na tela, não uma prova de que o texto foi lido.</p>
    {d.acessos.length ? <ul className="beta-lista">{d.acessos.map((a, i) => { const l = d.leitores.find(x => x.id === a.leitor); return <li key={i}><strong>{l?.nome || l?.email || 'Leitor'}</strong> {ACESSOS[a.tipo] ?? a.tipo} <span className="dica">{diaHora(a.em)}{a.aparelho && ` · ${a.aparelho}`}</span></li> })}</ul> : <p>Nenhum acesso ainda.</p>}
  </>
}

function Ajustes({ d, fazer }: { d: SalaAberta; fazer: Fazer }) {
  const s = d.sala
  const [f, setF] = useState({ nome: s.nome, mensagem: s.mensagem, prazo: s.prazo, comentarios: s.comentarios, termo: s.termo })
  const [salvo, setSalvo] = useState(false)
  const mudar = (x: Partial<typeof f>) => { setF({ ...f, ...x }); setSalvo(false) }
  const excluir = async () => {
    if (!(await confirmar(`Excluir a sala “${s.nome}” de vez? Saem os convites, a cópia do texto, ${d.comentarios.length} ${d.comentarios.length === 1 ? 'comentário recebido' : 'comentários recebidos'}, os questionários e as notas. Isso não pode ser desfeito. O manuscrito não é alterado.`, 'Excluir a sala'))) return
    if (await fazer('excluir', { confirmo: true })) ir('#/beta')
  }
  const linha = (titulo: string, texto: string, botao: ReactNode) => <div className="beta-linha"><div><strong>{titulo}</strong><p className="dica">{texto}</p></div>{botao}</div>
  return <>
    <form className="bloco" onSubmit={async e => { e.preventDefault(); if (await fazer('editar', f)) setSalvo(true) }}>
      <label>Nome da sala<input value={f.nome} maxLength={120} required onChange={e => mudar({ nome: e.target.value })} /></label>
      <label>Mensagem de boas-vindas<textarea rows={3} maxLength={1000} value={f.mensagem} onChange={e => mudar({ mensagem: e.target.value })} /></label>
      <Prazo v={f.prazo} mudar={prazo => mudar({ prazo })} />
      <label className="check"><input type="checkbox" checked={f.comentarios} onChange={e => mudar({ comentarios: e.target.checked })} />Receber comentários</label>
      <label>Termo de confidencialidade<textarea rows={4} maxLength={2000} value={f.termo} onChange={e => mudar({ termo: e.target.value })} /></label>
      <div className="acoes"><button className="primario">Salvar</button>{salvo && <span role="status">Ajustes salvos.</span>}</div>
    </form>
    {linha(s.encerradaEm ? 'Reabrir a sala' : 'Encerrar a sala', s.encerradaEm ? 'Quem ainda tem acesso volta a poder ler.' : 'Ninguém mais lê, e os comentários continuam com você. Dá para reabrir.', <button onClick={() => void fazer(s.encerradaEm ? 'reabrir' : 'encerrar')}>{s.encerradaEm ? 'Reabrir' : 'Encerrar'}</button>)}
    {linha('Excluir a sala', 'Apaga os convites, a cópia do texto, os comentários e as avaliações.', <button className="perigo" onClick={() => void excluir()}>Excluir</button>)}
  </>
}

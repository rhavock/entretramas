// Leitores beta, do lado do escritor: criar a sala a partir de um manuscrito, convidar, decidir o que cada pessoa lê,
// acompanhar a leitura e tratar os comentários. O manuscrito nunca é tocado daqui: a sala lê uma cópia dele.
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { betaLigada, linkDoConvite, paraASala, partesDaObra, pedirBeta, type CapituloLido, type LeitorBeta, type ListaDeSalas, type SalaAberta } from './beta'
import { CATEGORIAS, ESTADOS_COMENTARIO, MAX_COMENTARIO, prazoDe, SITUACOES, TERMO_PADRAO, type Categoria, type EstadoComentario } from './betaRegras'
import { identidade, STRELLA } from './extracao'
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

export default function SalasBeta({ sala, livro }: { sala?: string; /** obra que o menu da biblioteca trouxe para uma sala nova */ livro?: string }) {
  const sessao = useApp(s => s.sub.conta?.sessao)
  if (!betaLigada() || !sessao) return <section className="pagina"><h1 className="titulo-regua">Leitores beta</h1><p>A sala de leitores beta precisa da sua conta no Entretramas. Entre na conta pelo site para usá-la.</p></section>
  return sala ? <Sala key={sala} id={sala} /> : <Lista livro={livro} />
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
      {marcados && <div className="beta-caps">{itens.map(i => <label key={i.id} className="check"><input type="checkbox" checked={m.includes(i.id)} onChange={e => mudar(e.target.checked ? itens.filter(x => x.id === i.id || m.includes(x.id)).map(x => x.id) : m.filter(x => x !== i.id))} /><span>{i.titulo} <small>{num(i.palavras)} palavras</small></span></label>)}</div>}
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
const escolhidas = (livro: Livro, m: string[] | null) => paraASala(partesDaObra(livro).filter(p => !m || m.includes(p.cap.id)))

function NovaSala({ inicial, onClose }: { inicial?: string; onClose(): void }) {
  const livros = useApp(s => s.livros)
  const [f, setF] = useState(() => ({ livro: livros.some(l => l.id === inicial) ? inicial! : [...livros].sort((a, b) => b.atualizadoEm - a.atualizadoEm)[0]?.id ?? '', nome: 'Primeiros leitores', mensagem: '', prazo: 0, comentarios: true, termo: TERMO_PADRAO }))
  const [caps, setCaps] = useState<string[] | null>(null)
  const livro = livros.find(l => l.id === f.livro)
  const { ocupado, enviar, aviso } = useEnvio()
  const criar = (e: FormEvent) => { e.preventDefault(); if (livro) void enviar(async () => { const r = await pedirBeta('criar', { ...f, titulo: livro.titulo, autor: livro.autor, capitulos: escolhidas(livro, caps) }); onClose(); ir('#/beta/' + r.sala.id) }) }
  return (
    <Modal titulo="Nova sala de leitura beta" onClose={onClose}>
      <form onSubmit={criar}>
        <label>Manuscrito<select value={f.livro} onChange={e => { setF({ ...f, livro: e.target.value }); setCaps(null) }}>{livros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}</select></label>
        <label>Nome da sala<input value={f.nome} maxLength={120} required onChange={e => setF({ ...f, nome: e.target.value })} /></label>
        <label>Mensagem de boas-vindas (opcional)<textarea rows={3} maxLength={1000} value={f.mensagem} onChange={e => setF({ ...f, mensagem: e.target.value })} /></label>
        {livro && <Partes livro={livro} marcados={caps} mudar={setCaps} />}
        <Prazo v={f.prazo} mudar={prazo => setF({ ...f, prazo })} />
        <label className="check"><input type="checkbox" checked={f.comentarios} onChange={e => setF({ ...f, comentarios: e.target.checked })} />Receber comentários</label>
        <details><summary>Termo de confidencialidade</summary><textarea aria-label="Termo de confidencialidade" rows={5} maxLength={2000} value={f.termo} onChange={e => setF({ ...f, termo: e.target.value })} /><p className="dica">Cada leitor precisa concordar com ele antes de ler.</p></details>
        <p className="aviso">Ao criar a sala, uma cópia do texto escolhido vai para o serviço do Entretramas, que precisa conseguir lê-la para mostrá-la aos convidados. Imagens e diagramação não vão. Excluir a sala apaga a cópia.</p>
        <p className="dica">Na leitura, copiar e imprimir ficam bloqueados e o nome ou o e-mail do leitor aparece ao fundo do texto. Isso desestimula o vazamento, mas nenhum site consegue impedir uma foto ou uma captura de tela: convide quem você confia.</p>
        {aviso}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado || !livro || caps?.length === 0}>{ocupado ? 'Criando…' : 'Criar sala'}</button></div>
      </form>
    </Modal>
  )
}

const ABAS = ['Leitores', 'Comentários', 'Versões', 'Acessos', 'Ajustes'] as const
function Sala({ id }: { id: string }) {
  const [d, setD] = useState<SalaAberta | null>(null)
  const [erro, setErro] = useState('')
  const [aba, setAba] = useState<(typeof ABAS)[number]>('Leitores')
  const [janela, setJanela] = useState<'convidar' | { permissoes: string } | { link: string } | null>(null)
  const ver = () => { setErro(''); pedirBeta('sala', { id }).then(setD).catch(e => setErro((e as Error).message)) }
  useEffect(ver, [id])
  const fazer = async (rota: string, corpo: object = {}) => { try { const r = await pedirBeta(rota, { id, ...corpo }); /* excluir não devolve a sala: ela não existe mais */ if (r.sala) setD(r); setErro(''); return r } catch (e) { setErro((e as Error).message); return null } }
  if (!d) return <section className="pagina beta">{erro ? <><p className="aviso erro" role="alert">{erro}</p><button onClick={() => ir('#/beta')}>Ver as minhas salas</button></> : <Esperando rotulo="Abrindo a sala" quantos={4} forma="linha" />}</section>
  const s = d.sala, dentro = d.leitores.filter(l => l.aceitoEm && l.situacao !== 'revogado'), convidados = d.leitores.filter(l => l.situacao !== 'revogado')
  const pendentes = d.comentarios.filter(c => c.estado === 'pendente').length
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
      {!!s.encerradaEm && <p className="aviso">A sala está encerrada: ninguém consegue ler. Os comentários continuam aqui.</p>}
      <dl className="beta-numeros">
        <div><dt>Progresso médio</dt><dd>{dentro.length ? Math.round(dentro.reduce((n, l) => n + l.pct, 0) / dentro.length) : 0}%</dd></div>
        <div><dt>Leituras concluídas</dt><dd>{dentro.filter(l => l.pct >= 100).length} de {convidados.length}</dd></div>
        <div><dt>Comentários</dt><dd>{d.comentarios.length}</dd></div>
        <div><dt>Pendentes</dt><dd>{pendentes}</dd></div>
      </dl>
      <div className="abas" role="group" aria-label="Partes da sala">{ABAS.map(a => <button key={a} className={a === aba ? 'ativo' : ''} aria-pressed={a === aba} onClick={() => setAba(a)}>{a}{a === 'Comentários' && pendentes ? ` (${pendentes})` : ''}</button>)}</div>
      {aba === 'Leitores' && <Leitores d={d} fazer={fazer} link={l => setJanela({ link: l })} permissoes={l => setJanela({ permissoes: l })} />}
      {aba === 'Comentários' && <Comentarios d={d} fazer={fazer} />}
      {aba === 'Versões' && <Versoes d={d} mudou={setD} />}
      {aba === 'Acessos' && <Acessos d={d} />}
      {aba === 'Ajustes' && <Ajustes d={d} fazer={fazer} />}
      {janela === 'convidar' && <Convidar d={d} onClose={() => setJanela(null)} feito={r => { setD(r); const l = r.leitores.find(x => x.id === r.convite); setJanela(l ? { link: l.id } : null) }} />}
      {doLink && <LinkDoLeitor l={doLink} titulo={s.titulo} onClose={() => setJanela(null)} />}
      {dasPermissoes && <Permissoes d={d} l={dasPermissoes} onClose={() => setJanela(null)} mudou={setD} />}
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
          <p className="dica">{l.concluidos} de {l.total} capítulos{l.cap && ` · está em “${l.cap}”`} · {l.comentarios} {l.comentarios === 1 ? 'comentário' : 'comentários'} · entrou em {dia(l.aceitoEm)}{!!l.ultimoEm && ` · último acesso ${diaHora(l.ultimoEm)}`}</p>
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

interface Perm { caps: string[] | null; comentar: boolean; geral: boolean; outros: boolean; prazo: number }
function CamposPerm({ d, p, mudar }: { d: SalaAberta; p: Perm; mudar(p: Perm): void }) {
  const caixa = (k: 'comentar' | 'geral' | 'outros', nome: string) => <label className="check"><input type="checkbox" checked={p[k]} disabled={k !== 'outros' && !d.sala.comentarios} onChange={e => mudar({ ...p, [k]: e.target.checked })} />{nome}</label>
  return <>
    <Escolha itens={d.capitulos} marcados={p.caps} mudar={caps => mudar({ ...p, caps })} tudo="Tudo o que está na sala" />
    {caixa('comentar', 'Comentar os parágrafos')}{caixa('geral', 'Fazer comentários gerais')}{caixa('outros', 'Ver os comentários dos outros leitores')}
    {!d.sala.comentarios && <p className="dica">Os comentários estão desligados para a sala inteira, em Ajustes.</p>}
    <Prazo v={p.prazo} mudar={prazo => mudar({ ...p, prazo })} rotulo={d.sala.prazo ? `Prazo só desta pessoa (sem ele, vale o da sala: ${dia(d.sala.prazo)})` : 'Prazo só desta pessoa (opcional)'} />
  </>
}
function Permissoes({ d, l, onClose, mudou }: { d: SalaAberta; l: LeitorBeta; onClose(): void; mudou(d: SalaAberta): void }) {
  const [p, setP] = useState<Perm>({ caps: l.caps, comentar: l.comentar, geral: l.geral, outros: l.outros, prazo: l.prazo })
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
  const [p, setP] = useState<Perm>({ caps: null, comentar: true, geral: true, outros: false, prazo: 0 })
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

function Comentarios({ d, fazer }: { d: SalaAberta; fazer: Fazer }) {
  const [f, setF] = useState({ estado: 'pendente', categoria: '', leitor: '', cap: '', versao: '' })
  const [ver, setVer] = useState<SalaAberta['comentarios'][number] | null>(null)
  const nome = (id: string) => { const l = d.leitores.find(x => x.id === id); return l?.nome || l?.email || 'Leitor' }
  if (!d.comentarios.length) return <p>Nenhum comentário ainda. O sino avisa quando chegar o primeiro.</p>
  const caps = [...new Map(d.comentarios.map(c => [c.cap, c.cap ? c.capTitulo : 'Obra inteira'])).entries()]
  const lista = d.comentarios.filter(c => (!f.estado || c.estado === f.estado) && (!f.categoria || c.categoria === f.categoria) && (!f.leitor || c.leitor === f.leitor) && (!f.cap || c.cap === (f.cap === '-' ? '' : f.cap)) && (!f.versao || c.versao === +f.versao))
  const campo = (k: keyof typeof f, rotulo: string, opcoes: [string, string][]) => <label>{rotulo}<select value={f[k]} onChange={e => setF({ ...f, [k]: e.target.value })}><option value="">Todos</option>{opcoes.map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
  return <>
    <div className="beta-filtros">
      {campo('estado', 'Situação', Object.entries(ESTADOS_COMENTARIO))}{campo('categoria', 'Tipo', Object.entries(CATEGORIAS))}
      {campo('leitor', 'Leitor', d.leitores.filter(l => l.comentarios).map(l => [l.id, nome(l.id)]))}{campo('cap', 'Capítulo', caps.map(([id, t]) => [id || '-', t]))}
      {d.versoes.length > 1 && campo('versao', 'Versão', d.versoes.map(v => [String(v.n), 'Versão ' + v.n]))}
    </div>
    <p className="dica" role="status">{lista.length} de {d.comentarios.length} {d.comentarios.length === 1 ? 'comentário' : 'comentários'}</p>
    {!lista.length && <p>Nenhum comentário com estes filtros.</p>}
    <ul className="beta-comentarios">{lista.map(c => <Comentario key={c.id} c={c} nome={nome(c.leitor)} fazer={fazer} ver={() => setVer(c)} varias={d.versoes.length > 1} />)}</ul>
    {ver && <NoCapitulo sala={d.sala.id} c={ver} onClose={() => setVer(null)} />}
  </>
}
function Comentario({ c, nome, fazer, ver, varias }: { c: SalaAberta['comentarios'][number]; nome: string; fazer: Fazer; ver(): void; varias: boolean }) {
  const [resposta, setResposta] = useState<string | null>(null)
  const marcar = (estado: EstadoComentario) => void fazer('marcar', { comentario: c.id, estado })
  return (
    <li className="bloco">
      <p className="beta-quem"><strong>{nome}</strong><span className="etiqueta">{CATEGORIAS[c.categoria as Categoria] ?? c.categoria}</span><span className="dica">{c.cap ? c.capTitulo : 'Obra inteira'}{varias && ` · versão ${c.versao}`} · {diaHora(c.criadoEm)}</span></p>
      {c.trecho && <blockquote>{c.trecho}</blockquote>}
      {c.texto && <p className="beta-fala">{c.texto}</p>}
      {c.resposta && resposta === null && <div className="beta-resposta"><small>Sua resposta</small><p>{c.resposta}</p></div>}
      {resposta !== null && <form onSubmit={async e => { e.preventDefault(); if (await fazer('responder', { comentario: c.id, texto: resposta })) setResposta(null) }}><label>Resposta para {nome}<textarea autoFocus rows={3} maxLength={MAX_COMENTARIO} value={resposta} onChange={e => setResposta(e.target.value)} /></label><div className="acoes"><button type="button" onClick={() => setResposta(null)}>Cancelar</button><button className="primario" disabled={!resposta.trim() && !c.resposta}>Responder</button></div></form>}
      <div className="acoes">
        <span className="beta-estados" role="group" aria-label="Situação do comentário">{(Object.entries(ESTADOS_COMENTARIO) as [EstadoComentario, string][]).map(([id, n]) => <button key={id} className={c.estado === id ? 'ativo' : ''} aria-pressed={c.estado === id} onClick={() => marcar(id)}>{n}</button>)}</span>
        {resposta === null && <button onClick={() => setResposta(c.resposta)}>{c.resposta ? 'Editar a resposta' : 'Responder'}</button>}
        {c.bloco >= 0 && <button className="link" onClick={ver}>Ver no capítulo</button>}
      </div>
    </li>
  )
}
function NoCapitulo({ sala, c, onClose }: { sala: string; c: SalaAberta['comentarios'][number]; onClose(): void }) {
  const [t, setT] = useState<CapituloLido | null>(null), [erro, setErro] = useState('')
  useEffect(() => { pedirBeta<CapituloLido>('capitulo', { id: sala, versao: c.versao, cap: c.cap }).then(setT).catch(e => setErro((e as Error).message)) }, [sala, c])
  useEffect(() => { if (t) document.querySelector('.modal .beta-texto mark')?.scrollIntoView({ block: 'center' }) }, [t])
  return <Modal titulo={`${c.capTitulo} · versão ${c.versao}`} largo onClose={onClose}>{erro ? <p className="aviso erro" role="alert">{erro}</p> : t ? <TextoBeta blocos={t.blocos} marcas={[c]} /> : <p>Abrindo o capítulo…</p>}</Modal>
}

function Versoes({ d, mudou }: { d: SalaAberta; mudou(d: SalaAberta): void }) {
  const livro = useApp(s => s.livros.find(l => l.id === d.sala.livro))
  const [nova, setNova] = useState(false), [nota, setNota] = useState('')
  const [caps, setCaps] = useState<string[] | null>(null)
  const { ocupado, enviar, aviso } = useEnvio()
  const abrir = () => {
    // parte da mesma escolha da versão em uso: a sala de alguns capítulos não vira a obra inteira sem querer
    const tem = d.capitulos.map(c => c.id), partes = livro ? partesDaObra(livro).map(p => p.cap.id) : []
    setCaps(partes.every(p => tem.includes(p)) ? null : partes.filter(p => tem.includes(p))); setNota(''); setNova(true)
  }
  const restritos = d.leitores.filter(l => l.caps).length
  return <>
    <p>Os leitores leem uma cópia parada no tempo. O que você muda no manuscrito só chega a eles quando você enviar uma versão nova, e os comentários antigos continuam ligados à versão em que foram feitos.</p>
    {livro ? <button className="primario" onClick={abrir}>Enviar versão nova</button> : <p className="aviso">O manuscrito desta sala não está neste aparelho. Para enviar uma versão nova, abra a obra aqui primeiro.</p>}
    <ul className="beta-lista">{d.versoes.map(v => <li key={v.n}><strong>Versão {v.n}</strong>{v.n === d.sala.versao && <span className="etiqueta manuscrito">Em leitura</span>} <span className="dica">{diaHora(v.criadaEm)} · comentários recebidos: {d.comentarios.filter(c => c.versao === v.n).length}</span>{v.nota && <p>{v.nota}</p>}</li>)}</ul>
    {nova && livro && (
      <Modal titulo={`Enviar a versão ${d.sala.versao + 1}`} onClose={() => setNova(false)}>
        <form onSubmit={e => { e.preventDefault(); void enviar(async () => { mudou(await pedirBeta('versao', { id: d.sala.id, nota, capitulos: escolhidas(livro, caps) })); setNova(false) }) }}>
          <Partes livro={livro} marcados={caps} mudar={setCaps} />
          <label>O que mudou (opcional, os leitores veem)<textarea rows={2} maxLength={500} value={nota} onChange={e => setNota(e.target.value)} /></label>
          {!!restritos && <p className="dica">{restritos === 1 ? 'Um leitor tem' : `${restritos} leitores têm`} capítulos escolhidos um a um: capítulos novos não aparecem para {restritos === 1 ? 'ele' : 'eles'} até você liberar em Permissões.</p>}
          {aviso}
          <div className="rodape"><button type="button" onClick={() => setNova(false)}>Cancelar</button><button className="primario" disabled={ocupado || caps?.length === 0}>{ocupado ? 'Enviando…' : 'Enviar aos leitores'}</button></div>
        </form>
      </Modal>
    )}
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
    if (!(await confirmar(`Excluir a sala “${s.nome}” de vez? Saem os convites, a cópia do texto e ${d.comentarios.length} ${d.comentarios.length === 1 ? 'comentário recebido' : 'comentários recebidos'}. Isso não pode ser desfeito. O manuscrito não é alterado.`, 'Excluir a sala'))) return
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
    {linha('Excluir a sala', 'Apaga os convites, a cópia do texto e os comentários.', <button className="perigo" onClick={() => void excluir()}>Excluir</button>)}
  </>
}

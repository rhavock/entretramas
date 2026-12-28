// Feed: as grandes ações de cada pessoa no Entretramas, em forma de publicação: começou, escreveu, diagramou, exportou,
// leu, conquistou. Ninguém escreve aqui: a publicação nasce da ação, e só de quem ligou o próprio Feed.
import { useEffect, useRef, useState } from 'react'
import { CapaPequena } from './CapaDoCatalogo'
import { FotoDePerfil, haQuanto } from './Comunidade'
import { feedLigavel, guardarAjustes, pedirFeed, type AjustesFeed, type ComentarioFeed, type ItemFeed, type PaginaFeed } from './feed'
import { fraseFeed, GRUPOS_FEED, type TipoFeed } from './feedRegras'
import { irParaPerfil, NomeDePessoa } from './Perfil'
import { useApp } from './store'
import { avisar, confirmar, Esperando, Modal } from './ui'

type Quem = 'todos' | 'sigo' | 'eu'
const VISTAS: { id: Quem; nome: string }[] = [{ id: 'todos', nome: 'Todos' }, { id: 'sigo', nome: 'Quem acompanho' }, { id: 'eu', nome: 'Minhas' }]
const SINAL: Record<TipoFeed, string> = { chegada: '✦', manuscrito: '✎', finalizou: '✔', diagramou: '¶', exportou: '↓', capa: '◧', trecho: '❝', obra: '❖', leu: '☙', resenha: '★', conquista: '♛' }
const mesmoDia = (a: number, b: number) => new Date(a).toDateString() === new Date(b).toDateString()

/** Quem já estava aqui antes de ligar o Feed não "começou hoje": diz desde quando está. */
function frase(i: ItemFeed) {
  if (i.tipo !== 'chegada') return fraseFeed(i.tipo, i.detalhe, i.titulo)
  const desde = Number(i.detalhe) || i.em
  if (!mesmoDia(desde, i.em)) return { antes: 'está no Entretramas desde ' + new Date(desde).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' }), titulo: '', depois: '' }
  return { antes: mesmoDia(desde, Date.now()) ? 'começou hoje no Entretramas' : 'começou no Entretramas', titulo: '', depois: '' }
}

function Imagem({ id, alt }: { id: string; alt: string }) {
  const [dados, setDados] = useState<string | null>(null)
  useEffect(() => { let vivo = true; pedirFeed<{ dados: string }>('imagem', { id }).then(r => { if (vivo) setDados(r.dados) }, () => { if (vivo) setDados('') }); return () => { vivo = false } }, [id])
  return dados === '' ? null : dados ? <img className="feed-imagem" src={dados} alt={alt} /> : <div className="feed-imagem vazia" aria-hidden="true" />
}

function Denunciar({ id, comentario = '', onClose }: { id: string; comentario?: string; onClose(): void }) {
  const [motivo, setMotivo] = useState(''), [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    setOcupado(true)
    try { const r = await pedirFeed<{ aviso: string }>('denunciar', { id, comentario, motivo }); onClose(); void avisar(r.aviso) }
    catch (e) { void avisar((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <Modal titulo={comentario ? 'Denunciar comentário' : 'Denunciar publicação'} onClose={onClose}>
      <p className="dica">A denúncia vai para a moderação do Entretramas. Quem publicou não fica sabendo quem denunciou.</p>
      <label>O que há de errado?<textarea rows={3} maxLength={400} value={motivo} onChange={e => setMotivo(e.target.value)} autoFocus /></label>
      <div className="acoes"><button onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado || !motivo.trim()} onClick={enviar}>Enviar denúncia</button></div>
    </Modal>
  )
}

/** O consentimento e as escolhas. É a mesma tela para ligar da primeira vez e para mudar depois. */
function Ajustes({ inicial, onClose, aoMudar }: { inicial: AjustesFeed; onClose(): void; aoMudar(): void }) {
  const [a, setA] = useState<AjustesFeed>(inicial.ligado ? inicial : { ...inicial, ligado: true })
  const [ocupado, setOcupado] = useState(false)
  const muda = (x: Partial<AjustesFeed>) => setA(v => ({ ...v, ...x }))
  const gravar = async (ligado: boolean) => {
    setOcupado(true)
    try {
      const r = await pedirFeed<{ ajustes: AjustesFeed }>('ajustar', { ...a, ligado })
      guardarAjustes(r.ajustes); onClose(); aoMudar()
    } catch (e) { void avisar((e as Error).message) } finally { setOcupado(false) }
  }
  const apagarTudo = async () => {
    if (!(await confirmar('Apagar do Feed todas as suas publicações? Elas não voltam. Os seus livros, trechos, resenhas e conquistas continuam como estão.', 'Apagar tudo'))) return
    try { await pedirFeed('apagar', { tudo: true }); onClose(); aoMudar() } catch (e) { void avisar((e as Error).message) }
  }
  return (
    <Modal titulo={inicial.ligado ? 'O que eu compartilho no Feed' : 'Compartilhar as minhas ações no Feed'} onClose={onClose}>
      <p className="dica">Com o Feed ligado, as suas próximas grandes ações viram publicações sozinhas, com o seu nome de autor(a) e a sua foto. O texto dos manuscritos nunca aparece. Do que você fez antes, só entra a data em que começou aqui. Quem vê pode curtir e comentar. Você pode apagar qualquer uma ou desligar quando quiser.</p>
      <fieldset className="feed-escolha">
        <legend>Quem vê</legend>
        <label className="check"><input type="radio" name="feed-publico" checked={a.publico === 'todos'} onChange={() => muda({ publico: 'todos' })} /> Todas as pessoas com conta</label>
        <label className="check"><input type="radio" name="feed-publico" checked={a.publico === 'seguidores'} onChange={() => muda({ publico: 'seguidores' })} /> Só quem me acompanha</label>
      </fieldset>
      <fieldset className="feed-escolha">
        <legend>O que entra</legend>
        {GRUPOS_FEED.map(g => <label key={g.id} className="check"><input type="checkbox" checked={a.grupos.includes(g.id)} onChange={e => muda({ grupos: e.target.checked ? [...a.grupos, g.id] : a.grupos.filter(x => x !== g.id) })} /> <span>{g.nome}<small>{g.dica}</small></span></label>)}
      </fieldset>
      <fieldset className="feed-escolha">
        <legend>Manuscritos</legend>
        <label className="check"><input type="checkbox" checked={a.titulos} onChange={e => muda({ titulos: e.target.checked })} /> <span>Mostrar o título e a capa<small>Desmarcado, a publicação diz só “um manuscrito”. Ao desmarcar, os títulos e as capas já publicados saem do Feed.</small></span></label>
      </fieldset>
      <div className="acoes">
        {inicial.ligado
          ? <><button className="link perigo" onClick={() => void apagarTudo()}>Apagar todas as minhas</button><button disabled={ocupado} title="As suas publicações somem para os outros; voltam se você ligar de novo" onClick={() => void gravar(false)}>Desligar</button></>
          : <button onClick={onClose}>Cancelar</button>}
        <button className="primario" disabled={ocupado} onClick={() => void gravar(true)}>{inicial.ligado ? 'Guardar' : 'Ligar o meu Feed'}</button>
      </div>
    </Modal>
  )
}

function Escrever({ rotulo, botao, ocupado, foco, enviar, cancelar }: { rotulo: string; botao: string; ocupado: boolean; foco?: boolean; enviar(t: string): Promise<boolean>; cancelar?(): void }) {
  const [texto, setTexto] = useState('')
  return (
    <div className="com-linha">
      <textarea rows={2} maxLength={1000} value={texto} onChange={e => setTexto(e.target.value)} placeholder={rotulo} aria-label={rotulo} autoFocus={foco} />
      <button className="primario" disabled={ocupado || !texto.trim()} onClick={async () => { if (await enviar(texto)) setTexto('') }}>{botao}</button>
      {cancelar && <button onClick={cancelar}>Cancelar</button>}
    </div>
  )
}

/** A conversa de uma publicação. Quem publicou também pode tirar comentários: a publicação é dela. */
function Comentarios({ id, aoContar, destaque }: { id: string; aoContar(n: number): void; destaque?: string }) {
  const [r, setR] = useState<{ comentarios: ComentarioFeed[]; fotos: string[] } | null>(null)
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const [respondendo, setRespondendo] = useState(''), [denuncia, setDenuncia] = useState('')
  const alvo = useRef<HTMLLIElement>(null)
  const agir = async (rota: string, corpo: Record<string, unknown> = {}) => {
    setOcupado(true)
    try { const x = await pedirFeed<{ comentarios: ComentarioFeed[]; fotos: string[] }>(rota, { id, ...corpo }); setR(x); aoContar(x.comentarios.length); setErro(''); return true }
    catch (e) { setErro((e as Error).message); return false } finally { setOcupado(false) }
  }
  useEffect(() => { void agir('comentarios') }, [id]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { alvo.current?.scrollIntoView({ block: 'center' }) }, [!!r, destaque])
  if (!r) return <div className="com-comentarios">{erro ? <p className="aviso erro" role="alert">{erro} <button className="link" onClick={() => void agir('comentarios')}>Tentar de novo</button></p> : <p className="dica">Carregando os comentários…</p>}</div>
  const um = (c: ComentarioFeed) => (
    <li key={c.id} ref={destaque === c.id ? alvo : undefined} className={(c.pai ? 'resposta' : '') + (destaque === c.id ? ' destaque' : '')}>
      <FotoDePerfil nome={c.autor} foto={r.fotos[c.foto]} />
      <div className="com-balao">
        <div className="com-quem"><NomeDePessoa nome={c.autor} pid={c.pid} /> <span className="dica">{haQuanto(c.criadoEm)}</span></div>
        <p className="com-texto">{c.texto}</p>
        <div className="com-mini">
          <button className="link" onClick={() => setRespondendo(c.id)}>Responder</button>
          {c.podeTirar && <button className="link perigo" disabled={ocupado} onClick={async () => { if (await confirmar('Apagar este comentário? As respostas a ele saem junto.', 'Apagar')) void agir('apagar-comentario', { comentario: c.id }) }}>Apagar</button>}
          {!c.meu && <button className="link" onClick={() => setDenuncia(c.id)}>Denunciar</button>}
        </div>
        {respondendo === c.id && <Escrever rotulo={`Responder a ${c.autor}…`} botao="Responder" ocupado={ocupado} foco cancelar={() => setRespondendo('')} enviar={async texto => { const ok = await agir('comentar', { pai: c.id, texto }); if (ok) setRespondendo(''); return ok }} />}
      </div>
    </li>
  )
  return (
    <div className="com-comentarios">
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <ul>{r.comentarios.filter(c => !c.pai).flatMap(c => [um(c), ...r.comentarios.filter(x => x.pai === c.id).map(um)])}</ul>
      {!r.comentarios.length && <p className="dica">Ninguém comentou ainda.</p>}
      <Escrever rotulo="Escreva um comentário…" botao="Comentar" ocupado={ocupado} enviar={texto => agir('comentar', { texto })} />
      {denuncia && <Denunciar id={id} comentario={denuncia} onClose={() => setDenuncia('')} />}
    </div>
  )
}

function Cartao({ i, foto, aoApagar, aberto = false, destaque }: { i: ItemFeed; foto?: string; aoApagar(): void; aberto?: boolean; destaque?: string }) {
  const [conversa, setConversa] = useState(aberto), [falas, setFalas] = useState(i.comentarios)
  const [c, setC] = useState({ curti: i.curti, n: i.curtidas })
  const [denunciando, setDenunciando] = useState(false), [ocupado, setOcupado] = useState(false)
  const f = frase(i)
  const curtir = async () => {
    setOcupado(true)
    try { const r = await pedirFeed<{ curti: boolean; curtidas: number }>('curtir', { id: i.id }); setC({ curti: r.curti, n: r.curtidas }) }
    catch (e) { void avisar((e as Error).message) } finally { setOcupado(false) }
  }
  const apagar = async () => {
    if (!(await confirmar('Apagar esta publicação do Feed? Ela não volta, mesmo que você repita a ação.', 'Apagar'))) return
    try { await pedirFeed('apagar', { id: i.id }); aoApagar() } catch (e) { void avisar((e as Error).message) }
  }
  const destino = i.livro ? '#/catalogo/obra/' + encodeURIComponent(i.livro.id) : ''
  return (
    <article className="com-post feed-post">
      <header>
        <FotoDePerfil nome={i.autor} foto={foto} />
        <div className="com-quem">
          <p className="feed-frase"><NomeDePessoa nome={i.autor} pid={i.pid} /> {f.antes} {f.titulo && (destino ? <a href={destino}>{f.titulo}</a> : <strong>{f.titulo}</strong>)} {f.depois}</p>
          <small className="dica" title={new Date(i.em).toLocaleString('pt-BR')}>{haQuanto(i.em)}</small>
        </div>
        <span className="feed-sinal" aria-hidden="true">{SINAL[i.tipo]}</span>
      </header>
      {(i.livro || i.texto || i.spoiler || i.imagem) && (
        <div className={'feed-corpo' + (i.livro || i.imagem ? ' com-capa' : '')}>
          {i.livro && <a href={destino} className="feed-capa" tabIndex={-1} aria-hidden="true"><CapaPequena capa={i.livro.capa} livro={i.livro.id} semCapa={<span className="feed-sem-capa">{i.titulo}</span>} /></a>}
          {i.imagem && <Imagem id={i.id} alt={i.titulo ? `Imagem de ${i.titulo}` : 'Imagem da publicação'} />}
          <div>
            {i.livro?.autores && <p className="dica">{i.livro.autores}</p>}
            {i.nota > 0 && <p className="feed-nota" aria-label={`Nota ${i.nota} de 5`}>{'★'.repeat(i.nota)}<span>{'★'.repeat(5 - i.nota)}</span></p>}
            {i.texto && <p className="com-texto">{i.texto}</p>}
            {i.spoiler && <p className="dica">O texto tem spoiler: abra para ler.</p>}
            {i.tipo === 'trecho' && i.pid && <button className="link" onClick={() => irParaPerfil(i.pid)}>Ler no perfil</button>}
          </div>
        </div>
      )}
      <footer>
        <button className={'com-acao' + (c.curti ? ' ativo' : '')} aria-pressed={c.curti} disabled={ocupado} onClick={() => void curtir()}>{c.curti ? '♥' : '♡'} Curtir{c.n > 0 && ` · ${c.n}`}</button>
        <button className={'com-acao' + (conversa ? ' ativo' : '')} aria-expanded={conversa} onClick={() => setConversa(v => !v)}>Comentar{falas > 0 && ` · ${falas}`}</button>
        {i.meu ? <button className="com-acao" onClick={() => void apagar()}>Apagar</button> : <button className="com-acao" onClick={() => setDenunciando(true)}>Denunciar</button>}
      </footer>
      {conversa && <Comentarios id={i.id} aoContar={setFalas} destaque={destaque} />}
      {denunciando && <Denunciar id={i.id} onClose={() => setDenunciando(false)} />}
    </article>
  )
}

/** `post` abre uma publicação só, com a conversa à vista: é para onde o aviso do sino leva. */
export default function Feed({ post = '', comentario = '' }: { post?: string; comentario?: string }) {
  const sessao = useApp(s => s.sub.conta?.sessao)
  const [quem, setQuem] = useState<Quem>('todos')
  const [itens, setItens] = useState<(ItemFeed & { src?: string })[]>([])
  const [ajustes, setAjustes] = useState<AjustesFeed | null>(null)
  const [mais, setMais] = useState(false), [lendo, setLendo] = useState(true), [erro, setErro] = useState('')
  const [abertos, setAbertos] = useState(false)
  const vez = useRef(0)

  const carregar = async (vista: Quem, depoisDe?: ItemFeed) => {
    if (!feedLigavel()) return
    const n = ++vez.current
    setLendo(true); setErro('')
    if (!depoisDe) setItens([])
    try {
      const p = await pedirFeed<PaginaFeed>('ler', { quem: vista, post, ...(depoisDe && { antes: depoisDe.em, id: depoisDe.id }) })
      if (n !== vez.current) return
      guardarAjustes(p.ajustes); setAjustes(p.ajustes); setMais(p.mais)
      const novos = p.itens.map(i => ({ ...i, src: p.fotos[i.foto] }))
      setItens(antes => depoisDe ? [...antes, ...novos] : novos)
    } catch (e) { if (n === vez.current) setErro((e as Error).message) } finally { if (n === vez.current) setLendo(false) }
  }
  useEffect(() => { void carregar(quem) }, [quem, sessao, post])

  if (!feedLigavel()) return <div className="comunidade"><h1>Feed</h1><p className="aviso">O Feed funciona com a sua conta do Entretramas. Entre na conta para acompanhar.</p></div>

  return (
    <div className="comunidade feed">
      <div className="com-topo">
        <div><h1>Feed</h1><p className="dica">O que anda acontecendo entre quem escreve e lê por aqui.</p></div>
        {ajustes?.ligado && <button onClick={() => setAbertos(true)}>O que eu compartilho</button>}
      </div>
      {!post && ajustes && !ajustes.ligado && (
        <section className="feed-convite">
          <div><strong>{ajustes.respondeu ? 'O seu Feed está desligado' : 'Quer aparecer aqui também?'}</strong>
            <p>{ajustes.respondeu ? 'As suas ações não são registradas, e o que você já publicou está fora da vista dos outros.' : 'O primeiro manuscrito, a diagramação, o EPUB pronto: as suas grandes ações podem virar publicações. Nada aparece antes de você ligar.'}</p></div>
          <button className="primario" onClick={() => setAbertos(true)}>{ajustes.respondeu ? 'Ligar de novo' : 'Escolher e ligar'}</button>
        </section>
      )}
      {post ? <p><button className="link" onClick={() => { location.hash = '#/feed' }}>← Ver o Feed inteiro</button></p> : (
        <div className="com-botoes" role="group" aria-label="De quem são as publicações">
          {VISTAS.map(v => <button key={v.id} className={quem === v.id ? 'ativo' : ''} aria-pressed={quem === v.id} onClick={() => setQuem(v.id)}>{v.nome}</button>)}
        </div>
      )}
      {erro && <p className="aviso erro" role="alert">{erro} <button className="link" onClick={() => void carregar(quem, itens.at(-1))}>Tentar de novo</button></p>}
      <div className="com-lista">
        {itens.map(i => <Cartao key={i.id} i={i} foto={i.src} aberto={!!post} destaque={comentario} aoApagar={() => setItens(l => l.filter(x => x.id !== i.id))} />)}
      </div>
      {!lendo && !erro && !itens.length && <p className="com-vazio">{post ? 'Esta publicação não está mais no Feed.' : quem === 'sigo' ? 'Ninguém que você acompanha publicou no Feed ainda. Encontre pessoas pela busca do alto da tela.' : quem === 'eu' ? 'Você ainda não tem publicações no Feed.' : 'O Feed ainda está em branco. A primeira publicação pode ser a sua.'}</p>}
      {lendo && <Esperando rotulo="Abrindo o Feed…" quantos={3} forma="linha" />}
      {!lendo && mais && !erro && <button className="feed-mais" onClick={() => void carregar(quem, itens.at(-1))}>Ver mais antigas</button>}
      {abertos && ajustes && <Ajustes inicial={ajustes} onClose={() => setAbertos(false)} aoMudar={() => void carregar(quem)} />}
    </div>
  )
}

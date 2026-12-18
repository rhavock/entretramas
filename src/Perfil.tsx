import { useEffect, useState } from 'react'
import { Modal, avisar } from './ui'
import { identidade, STRELLA } from './extracao'
import { FotoDePerfil } from './Comunidade'
import type { Tela } from './App'

/* O perfil literário: a página individual de cada pessoa (US Perfil Literário, entrega 1). Junta num lugar só o que
   ela já tornou público nos outros módulos e não sabe nada da biblioteca privada — manuscrito, capítulo, ficha,
   mapa e rascunho não passam por aqui, nem para quem segue, nem para a administração (item 8.2 da US). */

interface Numeros { li: number; lendo: number; quero: number; favoritos: number; resenhas: number; trechos: number; obras: number; conquistas: number; publicacoes: number }
interface Resenha { id: string; obra: string; titulo: string; autores: string; texto: string; spoiler: boolean; nota: number; em: number }
interface Trecho { id: string; titulo: string; livro: string; texto: string; em: number }
interface Obra { id: string; obra: string; titulo: string; genero: string; capa: string; ano: number }
export interface Visao {
  pid: string; usuario: string; nome: string; bio: string; foto: string; eu: boolean; desde: number
  tipo: string; leio: string; escrevo: string; links: string
  numeros: Numeros; resenhas: Resenha[]; trechos: Trecho[]; obras: Obra[]
}

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/perfil/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O perfil não respondeu agora. Tente de novo em instantes.')
  return j as T
}

/** Abre o perfil de alguém a partir do código permanente dela. O endereço é a porta: funciona de qualquer ambiente. */
export const irParaPerfil = (pid: string) => { location.hash = pid ? '#/perfil/' + encodeURIComponent(pid) : '#/perfil/' }

/** O nome de uma pessoa num ambiente social: clicável, leva ao perfil dela (RN04). Sem código, fica texto, como antes. */
export function NomeDePessoa({ nome, pid, classe = '' }: { nome: string; pid?: string; classe?: string }) {
  if (!pid) return <strong className={classe}>{nome}</strong>
  return <button className={'pessoa-link ' + classe} title={`Ver o perfil de ${nome}`} onClick={() => irParaPerfil(pid)}>{nome}</button>
}

const num = (n: number) => n.toLocaleString('pt-BR')
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
const TIPOS: Record<string, string> = { leitor: 'Leitora ou leitor', escritor: 'Escritora ou escritor', ambos: 'Escreve e lê' }

/** O endereço público de um perfil: o @usuario quando existe, o código permanente quando ainda não (RF03). */
export const enderecoDoPerfil = (v: { usuario: string; pid: string }) => `${location.origin}${location.pathname}#/perfil/${v.usuario || v.pid}`

const Estrelas = ({ nota }: { nota: number }) => (
  <span className="perfil-estrelas" aria-label={`${nota} de 5 estrelas`}>{'★★★★★'.slice(0, nota)}<span className="apagadas">{'★★★★★'.slice(nota)}</span></span>
)

/** Um número do perfil, com o seu nome embaixo. Só conta o que o visitante já poderia ver nos outros módulos (RN13). */
const Conta = ({ n, nome }: { n: number; nome: string }) => (
  <div className="perfil-numero"><strong>{num(n)}</strong><span>{nome}</span></div>
)

function Editar({ v, onClose, aoSalvar }: { v: Visao; onClose(): void; aoSalvar(n: Visao): void }) {
  const [usuario, setUsuario] = useState(v.usuario)
  const [tipo, setTipo] = useState(v.tipo)
  const [leio, setLeio] = useState(v.leio)
  const [escrevo, setEscrevo] = useState(v.escrevo)
  const [links, setLinks] = useState(v.links)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const salvar = async (e: React.FormEvent) => {
    e.preventDefault(); setOcupado(true); setErro('')
    try { aoSalvar(await pedir<Visao>('salvar', { usuario, tipo, leio, escrevo, links })); onClose() }
    catch (x) { setErro((x as Error).message) } finally { setOcupado(false) }
  }
  return (
    <Modal titulo="Editar o perfil literário" onClose={onClose}>
      <form onSubmit={salvar}>
        <label>@usuario
          <input value={usuario} onChange={e => setUsuario(e.target.value)} placeholder="autor.saturnino" maxLength={24} autoFocus />
        </label>
        <p className="dica">É o endereço da sua página. Letras sem acento, números, ponto e traço-baixo. Se mudar depois, o endereço antigo continua levando até aqui.</p>
        <fieldset className="perfil-tipos">
          <legend>No Entretramas eu</legend>
          {Object.entries(TIPOS).map(([k, r]) => (
            <label key={k} className="perfil-radio"><input type="radio" name="tipo" checked={tipo === k} onChange={() => setTipo(k)} />{r}</label>
          ))}
        </fieldset>
        <p className="dica">Não é preciso ter livro publicado para se dizer escritora ou escritor.</p>
        <label>Gêneros que costumo ler<input value={leio} onChange={e => setLeio(e.target.value)} placeholder="Fantasia, policial, memórias…" maxLength={200} /></label>
        <label>Gêneros que costumo escrever<input value={escrevo} onChange={e => setEscrevo(e.target.value)} placeholder="Terror, suspense…" maxLength={200} /></label>
        <label>Meus links<input value={links} onChange={e => setLinks(e.target.value)} placeholder="site.com.br, @meu.perfil" maxLength={400} /></label>
        <p className="dica">O nome de autor(a), a apresentação e a foto ficam em Minha conta, e valem para todos os ambientes.</p>
        {erro && <p className="erro">{erro}</p>}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado}>{ocupado ? 'Guardando…' : 'Guardar'}</button></div>
      </form>
    </Modal>
  )
}

export default function Perfil({ quem, ir }: { quem: string; ir(t: Tela): void }) {
  const [v, setV] = useState<Visao | null>(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState(false)
  useEffect(() => {
    let vivo = true
    setV(null); setErro('')
    pedir<Visao>('ver', { quem }).then(r => { if (vivo) setV(r) }).catch(e => { if (vivo) setErro((e as Error).message) })
    return () => { vivo = false }
  }, [quem])

  const copiar = async () => {
    if (!v) return
    try { await navigator.clipboard.writeText(enderecoDoPerfil(v)); void avisar('O endereço do perfil foi copiado.') }
    catch { void avisar(enderecoDoPerfil(v)) }
  }

  if (erro) return (
    <div className="pagina-largura perfil">
      <p className="erro">{erro}</p>
      <button onClick={() => ir({ nome: 'comunidade' })}>Ir para a Comunidade</button>
    </div>
  )
  if (!v) return <div className="pagina-largura perfil"><p className="dica">Abrindo o perfil…</p></div>

  const n = v.numeros
  const vazio = !n.li && !n.lendo && !n.quero && !n.resenhas && !n.trechos && !n.obras

  return (
    <div className="pagina-largura perfil">
      <header className="perfil-capa">
        <div className="perfil-id">
          <span className="perfil-foto"><FotoDePerfil nome={v.nome} foto={v.foto} /></span>
          <div className="perfil-quem">
            <h1>{v.nome}</h1>
            <p className="perfil-arroba">
              {v.usuario ? <span className="perfil-usuario">@{v.usuario}</span> : <span className="dica">sem @usuario ainda</span>}
              <span className="perfil-tipo">{TIPOS[v.tipo] ?? TIPOS.ambos}</span>
            </p>
            {v.bio && <p className="perfil-bio">{v.bio}</p>}
            <p className="perfil-desde">
              {v.desde ? `No Entretramas desde ${quando(v.desde)}` : 'Perfil do Entretramas'}
              {v.escrevo && <> · escreve {v.escrevo}</>}
              {v.leio && <> · lê {v.leio}</>}
            </p>
            {v.links && <p className="perfil-links">{v.links}</p>}
          </div>
          <div className="perfil-acoes">
            {v.eu && <button className="primario" onClick={() => setEditando(true)}>Editar perfil</button>}
            <button onClick={copiar} title="Copiar o endereço desta página">Copiar o link</button>
          </div>
        </div>
      </header>

      <section className="perfil-numeros" aria-label="Números do perfil">
        <Conta n={n.li} nome="Lidos" />
        <Conta n={n.lendo} nome="Lendo" />
        <Conta n={n.quero} nome="Quero ler" />
        <Conta n={n.favoritos} nome="Favoritos" />
        <Conta n={n.resenhas} nome={n.resenhas === 1 ? 'Resenha' : 'Resenhas'} />
        <Conta n={n.trechos} nome={n.trechos === 1 ? 'Trecho' : 'Trechos'} />
        <Conta n={n.obras} nome={n.obras === 1 ? 'Obra' : 'Obras'} />
        <Conta n={n.conquistas} nome="Conquistas" />
      </section>

      {vazio && (
        <p className="perfil-vazio">
          {v.eu
            ? 'A sua página ainda está em branco. Avalie um livro no Catálogo, ponha um na estante ou publique um trecho no Portal do Escritor: o que você tornar público aparece aqui.'
            : 'Esta pessoa ainda não tornou nada público no Entretramas.'}
        </p>
      )}

      {v.obras.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Obras {v.eu ? 'minhas' : 'do escritor'}</h2>
          <div className="perfil-obras">
            {v.obras.map(o => (
              <button key={o.id} className="perfil-obra" onClick={() => ir({ nome: 'catalogo' })} title={`Ver ${o.titulo} no Catálogo`}>
                {o.capa ? <img src={o.capa} alt="" loading="lazy" /> : <span className="perfil-capa-lisa">{o.titulo}</span>}
                <strong>{o.titulo}</strong>
                <small>{[o.genero, o.ano || ''].filter(Boolean).join(' · ')}</small>
              </button>
            ))}
          </div>
        </section>
      )}

      {v.resenhas.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Últimas resenhas</h2>
          <div className="perfil-lista">
            {v.resenhas.map(r => (
              <article key={r.id} className="perfil-resenha">
                <header><strong>{r.titulo}</strong>{r.autores && <small>{r.autores}</small>}</header>
                {r.nota > 0 && <Estrelas nota={r.nota} />}
                <p className={r.spoiler ? 'perfil-spoiler' : ''}>{r.spoiler ? 'Resenha com aviso de spoiler. Abra no Catálogo para ler.' : r.texto}</p>
                <button className="link" onClick={() => ir({ nome: 'catalogo' })}>Ver no Catálogo</button>
              </article>
            ))}
          </div>
        </section>
      )}

      {v.trechos.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Últimos trechos</h2>
          <div className="perfil-lista">
            {v.trechos.map(t => (
              <article key={t.id} className="perfil-trecho">
                <header><strong>{t.titulo}</strong>{t.livro && <small>{t.livro}</small>}</header>
                <p>{t.texto}</p>
                <button className="link" onClick={() => ir({ nome: 'portal' })}>Ler no Portal do Escritor</button>
              </article>
            ))}
          </div>
        </section>
      )}

      <p className="perfil-rodape dica">
        Esta página mostra apenas o que {v.eu ? 'você tornou' : 'esta pessoa tornou'} público nos outros ambientes.
        Manuscritos, capítulos, fichas, mapas e rascunhos ficam na biblioteca privada e não aparecem aqui — nem para quem acompanha, nem para a administração.
      </p>

      {editando && v && <Editar v={v} onClose={() => setEditando(false)} aoSalvar={setV} />}
    </div>
  )
}

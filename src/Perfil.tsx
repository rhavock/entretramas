import { useEffect, useState } from 'react'
import { Modal, avisar, confirmar } from './ui'
import Trechos, { temTrechoDoEditor } from './Portal'
import { identidade, STRELLA } from './extracao'
import { FotoDePerfil } from './Comunidade'
import { Denunciar } from './Portal'
import type { Tela } from './App'
import { CapaPequena } from './CapaDoCatalogo'
import { ESPECIAIS, nomeConquista, PENAS, penScoreTotal } from './penasRegras'
import { CONQUISTAS_LEITOR } from './leituraRegras'

/* O perfil literário: a página individual de cada pessoa (US Perfil Literário, entrega 1). Junta num lugar só o que
   ela já tornou público nos outros módulos e não sabe nada da biblioteca privada — manuscrito, capítulo, ficha,
   mapa e rascunho não passam por aqui, nem para quem segue, nem para a administração (item 8.2 da US). */

interface Numeros { li: number; lendo: number; quero: number; favoritos: number; resenhas: number; trechos: number; obras: number; conquistas: number; publicacoes: number }
interface Resenha { id: string; obra: string; livro: string; titulo: string; autores: string; texto: string; spoiler: boolean; nota: number; em: number }
interface NaEstante { id: string; obra: string; titulo: string; autores: string; capa: string; genero: string; ano: number; prateleira: string; em: number; lidoEm: number; nota: number; favorito: boolean }
interface ResenhaCheia { id: string; obra: string; livro: string; capa: string; titulo: string; autores: string; texto: string; spoiler: boolean; nota: number; criadoEm: number; editadoEm: number; curtidas: number; comentarios: number }
interface Avaliacao { obra: string; livro: string; capa: string; titulo: string; autores: string; nota: number; em: number }
interface Publicada { id: string; obra: string; titulo: string; subtitulo: string; sinopse: string; genero: string; capa: string; ano: number; editora: string; em: number; compra: string[]; media: number; avaliacoes: number; resenhas: number }
interface Projeto { id: string; titulo: string; provisorio: boolean; capa: string; sinopse: string; genero: string; situacao: string; visivel: boolean; criadoEm: number; editadoEm: number; trechos: number }
interface PedidoAutoria { estado: string; criadoEm: number; titulo: string; livro: string }

/** As situações de uma obra em desenvolvimento, nas palavras da estória (6.3). */
const SITUACOES: { id: string; nome: string }[] = [
  { id: 'desenvolvimento', nome: 'Em desenvolvimento' },
  { id: 'preparacao', nome: 'Em preparação para publicação' },
  { id: 'pausada', nome: 'Em pausa' },
  { id: 'concluida', nome: 'Concluída, ainda não publicada' },
]
const NOME_SITUACAO: Record<string, string> = Object.fromEntries(SITUACOES.map(x => [x.id, x.nome]))

interface TrechoCheio { id: string; titulo: string; texto: string; livro: string; capitulo: string; imagem: string; visibilidade: string; comentar: boolean; spoiler: boolean; fixado: boolean; palavras: number; criadoEm: number; editadoEm: number; brilhos: number; comentarios: number; brilhei: boolean; guardei: boolean }

/** O brilho e o guardar são do Portal: o trecho é um registro só, e daqui mexemos nele pelas mesmas rotas (6.5). */
async function noPortal(rota: string, corpo: Record<string, unknown>) {
  const resp = await fetch(`${STRELLA}/portal/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
  const j = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(j?.erro || 'O Portal não respondeu agora. Tente de novo em instantes.')
}
interface Trecho { id: string; titulo: string; livro: string; texto: string; em: number }
interface Obra { id: string; obra: string; titulo: string; genero: string; capa: string; ano: number }
export interface Visao {
  pid: string; usuario: string; nome: string; bio: string; foto: string; eu: boolean; desde: number
  /** Medida da moderação: a área social fecha, a biblioteca privada da pessoa continua inteira e só dela. */
  suspenso?: boolean; suspensoMotivo?: string
  /** O laço social: quantos acompanham esta pessoa, quantos ela acompanha, e de que lado do muro estamos (RF04). */
  seguidores: number; seguindo: number; sigo: boolean; bloqueei: boolean; bloqueou: boolean; murado?: boolean
  tipo: string; leio: string; escrevo: string; links: string
  /** A personalização do alto da página (RF01, 6.1): a imagem de capa e a obra que a pessoa pôs em destaque. */
  capa: string; destaque: Destaque | null
  numeros: Numeros; resenhas: Resenha[]; trechos: Trecho[]; obras: Obra[]
}

/** A obra em destaque, já resolvida pelo serviço: pode ser um livro do Catálogo ou uma obra em desenvolvimento. */
export interface Destaque { tipo: 'livro' | 'projeto'; id: string; obra: string; titulo: string; genero: string; capa: string; ano: number; sinopse: string; provisorio: boolean; situacao: string }

/**
 * A imagem de capa do perfil: uma faixa larga, cortada no centro e reduzida a 1200×360, que é o bastante para a tela
 * mais larga e cabe com folga no limite do serviço. O mesmo caminho da foto, só que deitado.
 */
async function reduzirFaixa(arq: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.')
  const url = URL.createObjectURL(arq)
  try {
    const img = new Image()
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('Não foi possível abrir esta imagem.')); img.src = url })
    const [L, A] = [1200, 360]
    // corta o maior retângulo de 10:3 que cabe na imagem, pelo centro, para a faixa nunca sair esticada
    const escala = Math.max(L / img.naturalWidth, A / img.naturalHeight)
    const cl = L / escala, ca = A / escala
    const cv = document.createElement('canvas'); cv.width = L; cv.height = A
    const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, L, A); g.imageSmoothingQuality = 'high'
    g.drawImage(img, (img.naturalWidth - cl) / 2, (img.naturalHeight - ca) / 2, cl, ca, 0, 0, L, A)
    return cv.toDataURL('image/jpeg', 0.82)
  } finally { URL.revokeObjectURL(url) }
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

/** Abre a página do livro no Catálogo: é o mesmo registro, nunca uma cópia (6.2 e 6.4 da US). */
const irParaLivro = (livro: string) => { if (livro) location.hash = '#/catalogo/obra/' + encodeURIComponent(livro) }

/** As prateleiras da estante, na ordem em que a US as lista (6.2). Favorito não é prateleira: anda ao lado. */
const PRATELEIRAS: { id: string; nome: string }[] = [
  { id: 'li', nome: 'Lidos' }, { id: 'lendo', nome: 'Lendo' }, { id: 'quero', nome: 'Quero ler' },
  { id: 'relendo', nome: 'Relendo' }, { id: 'pausado', nome: 'Pausados' }, { id: 'abandonei', nome: 'Abandonados' },
]
const NOME_PRATELEIRA: Record<string, string> = Object.fromEntries(PRATELEIRAS.map(p => [p.id, p.nome]))
const ORDENS: { id: string; nome: string }[] = [
  { id: 'recentes', nome: 'mais recentes' }, { id: 'alfabetica', nome: 'ordem alfabética' },
  { id: 'autor', nome: 'por autoria' }, { id: 'nota', nome: 'minha nota' },
]
const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const num = (n: number) => n.toLocaleString('pt-BR')
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
const dia = (t: number) => (t ? new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' }) : '')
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

/** A capa de um livro na estante ou numa resenha; sem capa cadastrada, o título faz as vezes dela. */
const CapaLivro = ({ capa, titulo, livro }: { capa: string; titulo: string; livro?: string }) =>
  <CapaPequena capa={capa} livro={livro} semCapa={<span className="perfil-capa-lisa">{titulo}</span>} />

/** A aba da estante (6.2): o que o Catálogo já guarda, com busca, prateleiras e ordenação. */
function AbaEstante({ quem, eu }: { quem: string; eu: boolean }) {
  const [livros, setLivros] = useState<NaEstante[] | null>(null)
  const [erro, setErro] = useState('')
  const [so, setSo] = useState('')
  const [termo, setTermo] = useState('')
  const [ordem, setOrdem] = useState('recentes')
  useEffect(() => { pedir<{ livros: NaEstante[] }>('estante', { quem }).then(r => setLivros(r.livros)).catch(e => setErro((e as Error).message)) }, [quem])
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!livros) return <p className="dica">Abrindo a estante…</p>
  const conta = (p: string) => (p === 'favorito' ? livros.filter(l => l.favorito).length : livros.filter(l => l.prateleira === p).length)
  const t = semAcento(termo.trim())
  const lista = livros
    .filter(l => (!so ? true : so === 'favorito' ? l.favorito : l.prateleira === so))
    .filter(l => !t || semAcento(l.titulo + ' ' + l.autores + ' ' + l.genero).includes(t))
    .sort((a, b) => ordem === 'alfabetica' ? a.titulo.localeCompare(b.titulo, 'pt-BR')
      : ordem === 'autor' ? (a.autores || 'zzz').localeCompare(b.autores || 'zzz', 'pt-BR')
      : ordem === 'nota' ? b.nota - a.nota || a.titulo.localeCompare(b.titulo, 'pt-BR')
      : b.em - a.em)
  return (
    <>
      <div className="chips perfil-prateleiras">
        <button className={!so ? 'ativo' : ''} onClick={() => setSo('')}>Todos ({livros.length})</button>
        {PRATELEIRAS.map(p => <button key={p.id} className={so === p.id ? 'ativo' : ''} onClick={() => setSo(p.id)}>{p.nome} ({conta(p.id)})</button>)}
        <button className={so === 'favorito' ? 'ativo' : ''} title="Favoritos, em qualquer prateleira" onClick={() => setSo('favorito')}>★ Favoritos ({conta('favorito')})</button>
      </div>
      {livros.length > 0 && (
        <div className="perfil-filtros">
          <input type="search" value={termo} placeholder="Buscar por título, autoria ou gênero" aria-label="Buscar na estante" onChange={e => setTermo(e.target.value)} />
          <label>Ordenar por <select value={ordem} onChange={e => setOrdem(e.target.value)}>{ORDENS.map(o => <option key={o.id} value={o.id}>{o.nome}</option>)}</select></label>
        </div>
      )}
      {!livros.length && <p className="dica">{eu ? 'A sua estante está vazia. Guarde um livro do Catálogo em “Quero ler”, “Estou lendo” ou em outra prateleira, e ele aparece aqui.' : 'Esta pessoa ainda não guardou livros na estante.'}</p>}
      {!!livros.length && !lista.length && <p className="dica">Nenhum livro aqui com esse filtro.</p>}
      <div className="perfil-estante">
        {lista.map(l => (
          <div key={l.id} className="perfil-livro">
            <button className="perfil-livro-capa" onClick={() => irParaLivro(l.id)} title={`Ver ${l.titulo} no Catálogo`}>
              <CapaLivro capa={l.capa} titulo={l.titulo} livro={l.id} />
              {l.favorito && <span className="perfil-favorito" title="Favorito" aria-label="Favorito">★</span>}
            </button>
            <strong>{l.titulo}</strong>
            <small>{l.autores || 'autoria não informada'}</small>
            <p className="perfil-livro-estado">
              {l.prateleira ? <span className="perfil-prateleira">{NOME_PRATELEIRA[l.prateleira] ?? l.prateleira}</span> : <span className="dica">só favorito</span>}
              {l.nota > 0 && <> · <Estrelas nota={l.nota} /></>}
            </p>
          </div>
        ))}
      </div>
    </>
  )
}

/** A aba das resenhas e avaliações (6.4): o mesmo registro do Catálogo, com as interações que ele já recebeu. */
function AbaResenhas({ quem, eu }: { quem: string; eu: boolean }) {
  const [dados, setDados] = useState<{ resenhas: ResenhaCheia[]; avaliacoes: Avaliacao[] } | null>(null)
  const [erro, setErro] = useState('')
  const [abertos, setAbertos] = useState<string[]>([])
  useEffect(() => { pedir<{ resenhas: ResenhaCheia[]; avaliacoes: Avaliacao[] }>('resenhas', { quem }).then(setDados).catch(e => setErro((e as Error).message)) }, [quem])
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!dados) return <p className="dica">Abrindo as resenhas…</p>
  if (!dados.resenhas.length && !dados.avaliacoes.length)
    return <p className="dica">{eu ? 'Você ainda não avaliou nem resenhou nenhum livro. As estrelas e as resenhas que você deixar no Catálogo aparecem aqui.' : 'Esta pessoa ainda não publicou resenhas nem avaliações.'}</p>
  return (
    <>
      {dados.resenhas.map(r => {
        const escondida = r.spoiler && !abertos.includes(r.id)
        return (
          <article key={r.id} className="perfil-resenha-cheia">
            <button className="perfil-livro-capa" onClick={() => irParaLivro(r.livro)} title={`Ver ${r.titulo} no Catálogo`}><CapaLivro capa={r.capa} titulo={r.titulo} livro={r.livro} /></button>
            <div>
              <header>
                <strong>{r.titulo}</strong>
                {r.autores && <small>{r.autores}</small>}
              </header>
              {r.nota > 0 && <p className="perfil-nota"><Estrelas nota={r.nota} /> <small>{r.nota} de 5</small></p>}
              {escondida
                ? <p className="perfil-spoiler">Esta resenha tem aviso de spoiler. <button className="link" onClick={() => setAbertos([...abertos, r.id])}>Mostrar mesmo assim</button></p>
                : <p className="perfil-resenha-texto">{r.texto}</p>}
              <p className="perfil-resenha-pe">
                <span>{dia(r.criadoEm)}{r.editadoEm > r.criadoEm ? ' · editada' : ''}</span>
                <span>{r.curtidas} {r.curtidas === 1 ? 'brilho' : 'brilhos'}</span>
                <span>{r.comentarios} {r.comentarios === 1 ? 'comentário' : 'comentários'}</span>
                <button className="link" onClick={() => irParaLivro(r.livro)}>Ver no Catálogo</button>
              </p>
            </div>
          </article>
        )
      })}
      {dados.avaliacoes.length > 0 && (
        <>
          <h3 className="perfil-sub">Avaliações sem resenha</h3>
          <div className="perfil-estante">
            {dados.avaliacoes.map(a => (
              <div key={a.obra} className="perfil-livro">
                <button className="perfil-livro-capa" onClick={() => irParaLivro(a.livro)} title={`Ver ${a.titulo} no Catálogo`}><CapaLivro capa={a.capa} titulo={a.titulo} livro={a.livro} /></button>
                <strong>{a.titulo}</strong>
                <small>{a.autores || 'autoria não informada'}</small>
                <p className="perfil-livro-estado"><Estrelas nota={a.nota} /></p>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  )
}

export interface Pessoa { pid: string; usuario: string; nome: string; bio: string; foto: string; papel: string; sigo?: boolean; eu?: boolean; em?: number }

/** A linha de uma pessoa: foto, nome, @usuario e o papel, com atalho para o perfil dela (RF06). */
export function CartaoPessoa({ p, aoIr, aoSeguir }: { p: Pessoa; aoIr(): void; aoSeguir?(ligar: boolean): void }) {
  return (
    <li className="pessoa-linha">
      <button className="pessoa-quem" onClick={aoIr} title={`Ver o perfil de ${p.nome}`}>
        <FotoDePerfil nome={p.nome} foto={p.foto} />
        <span>
          <strong>{p.nome}</strong>
          <small>{p.usuario ? '@' + p.usuario : 'sem @usuario'} · {TIPOS[p.papel] ?? TIPOS.ambos}</small>
          {p.bio && <em>{p.bio}</em>}
        </span>
      </button>
      {aoSeguir && !p.eu && <button className={p.sigo ? '' : 'primario'} onClick={() => aoSeguir(!p.sigo)}>{p.sigo ? 'Seguindo' : 'Seguir'}</button>}
    </li>
  )
}

/** Quem acompanha esta pessoa, ou quem ela acompanha. Cada linha leva ao perfil de lá (RF02). */
function ListaDeGente({ quem, qual, nome, aoFechar, ir }: { quem: string; qual: 'seguidores' | 'seguindo'; nome: string; aoFechar(): void; ir(t: Tela): void }) {
  const [gente, setGente] = useState<Pessoa[] | null>(null)
  const [erro, setErro] = useState('')
  const carregar = () => pedir<{ gente: Pessoa[] }>('seguidores', { quem, qual }).then(r => setGente(r.gente)).catch(e => setErro((e as Error).message))
  useEffect(() => { void carregar() }, [quem, qual])
  return (
    <Modal titulo={qual === 'seguidores' ? `Quem acompanha ${nome}` : `Quem ${nome} acompanha`} onClose={aoFechar}>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {!gente && !erro && <p className="dica">Abrindo…</p>}
      {gente && !gente.length && <p className="dica">{qual === 'seguidores' ? 'Ninguém por aqui ainda. Os seguidores chegam com o que se publica.' : 'Esta pessoa ainda não acompanha ninguém.'}</p>}
      {!!gente?.length && (
        <ul className="pessoa-lista">
          {gente.map(p => (
            <CartaoPessoa key={p.pid} p={p}
              aoIr={() => { aoFechar(); ir({ nome: 'perfil', quem: p.usuario || p.pid }) }}
              aoSeguir={async ligar => { await pedir('seguir', { quem: p.usuario || p.pid, seguir: ligar }).catch(e => void avisar((e as Error).message)); void carregar() }} />
          ))}
        </ul>
      )}
    </Modal>
  )
}

/** A aba das obras autorais (6.3): as publicadas, que vêm do Catálogo com a autoria já validada, e as em
    desenvolvimento, que o autor escreve e mostra se quiser. */
/* ---------- A aba de Conquistas (6.6) ---------- */

interface VitrineConquistas { meu: boolean; paginas: number; pontos: number; resumoAberto: boolean; conquistas: { id: string; em: number }[]; ocultas: string[] }

/** Uma conquista na vitrine. O olho só aparece para o dono, e é o que decide se ela fica à vista de quem visita. */
function Medalha({ id, em, oculta, meu, aoVirar }: { id: string; em: number; oculta: boolean; meu: boolean; aoVirar?(): void }) {
  const c = nomeConquista(id)
  const cor = c.tipo ? PENAS.find(p => p.tipo === c.tipo)?.cor : ''
  return (
    <li className={`conq-medalha${oculta ? ' conq-escondida' : ''}`}>
      <span className="conq-selo" style={cor ? { background: cor } : undefined} aria-hidden="true">{c.tipo ? '✒' : id.startsWith('leitor-') ? '◈' : '★'}</span>
      <span className="conq-texto">
        <strong>{c.nome}</strong>
        <small>{c.detalhe}</small>
        {em > 0 && <small className="conq-quando">Conquistada em {quando(em)}</small>}
      </span>
      {meu && aoVirar && (
        <button className="link conq-olho" onClick={aoVirar} aria-pressed={!oculta}
          title={oculta ? 'Mostrar esta conquista a quem visita o seu perfil' : 'Esconder esta conquista de quem visita o seu perfil'}>
          {oculta ? 'Escondida' : 'À vista'}
        </button>
      )}
    </li>
  )
}

/**
 * As conquistas que a pessoa quis mostrar. O que o dono vê é a vitrine inteira, com o botão de esconder em cada peça;
 * quem visita vê só o que ficou à vista. As penas e as medalhas são as mesmas da tela de Conquistas, lidas das mesmas
 * regras (RN16): esta aba não inventa prêmio nenhum, só mostra o que já foi ganho.
 */
function AbaConquistas({ quem, eu }: { quem: string; eu: boolean }) {
  const [d, setD] = useState<VitrineConquistas | null>(null)
  const [erro, setErro] = useState('')
  const [salvando, setSalvando] = useState(false)
  useEffect(() => { pedir<VitrineConquistas>('conquistas', { quem }).then(setD).catch(e => setErro((e as Error).message)) }, [quem])
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!d) return <p className="dica">Abrindo a vitrine…</p>

  const ocultas = new Set(d.ocultas)
  const virar = async (id: string) => {
    const novas = new Set(ocultas)
    novas.has(id) ? novas.delete(id) : novas.add(id)
    setD({ ...d, ocultas: [...novas], resumoAberto: !novas.has('resumo') })
    setSalvando(true)
    try { await pedir('vitrine', { ocultar: [...novas] }) }
    catch (e) { void avisar((e as Error).message); setD(await pedir<VitrineConquistas>('conquistas', { quem })) }
    finally { setSalvando(false) }
  }

  // as penas vêm com identificador "tipo:n"; o resto é conquista especial ou de leitura
  const penas = d.conquistas.filter(c => PENAS.some(p => c.id.startsWith(`${p.tipo}:`)))
  const especiais = d.conquistas.filter(c => ESPECIAIS.some(e => e.id === c.id))
  const leitura = d.conquistas.filter(c => CONQUISTAS_LEITOR.some(l => l.id === c.id))
  const nada = !d.conquistas.length && !(eu || d.resumoAberto)

  return (
    <section className="perfil-bloco perfil-conquistas">
      {eu && <p className="dica">Esta é a sua vitrine. Tudo o que você ganha entra aqui já à vista; use <strong>À vista</strong> para esconder o que preferir guardar só para você. O que você esconde some para quem visita, mas continua valendo na sua tela de Conquistas.{salvando && <> Guardando…</>}</p>}

      {(eu || d.resumoAberto) && (
        <div className={`conq-resumo${eu && !d.resumoAberto ? ' conq-escondida' : ''}`}>
          <p><strong>{num(d.paginas)}</strong> <span>{d.paginas === 1 ? 'página validada' : 'páginas validadas'}</span></p>
          <p><strong>{num(penScoreTotal(d.paginas, d.pontos))}</strong> <span>de PenScore</span></p>
          {eu && (
            <button className="link conq-olho" onClick={() => void virar('resumo')} aria-pressed={d.resumoAberto}
              title={d.resumoAberto ? 'Esconder as páginas e o PenScore de quem visita' : 'Mostrar as páginas e o PenScore a quem visita'}>
              {d.resumoAberto ? 'À vista' : 'Escondido'}
            </button>
          )}
        </div>
      )}

      {penas.length > 0 && <>
        <h3 className="titulo-regua">Penas</h3>
        <ul className="conq-lista">{penas.map(c => <Medalha key={c.id} id={c.id} em={c.em} oculta={ocultas.has(c.id)} meu={d.meu} aoVirar={() => void virar(c.id)} />)}</ul>
      </>}
      {especiais.length > 0 && <>
        <h3 className="titulo-regua">Conquistas especiais</h3>
        <ul className="conq-lista">{especiais.map(c => <Medalha key={c.id} id={c.id} em={c.em} oculta={ocultas.has(c.id)} meu={d.meu} aoVirar={() => void virar(c.id)} />)}</ul>
      </>}
      {leitura.length > 0 && <>
        <h3 className="titulo-regua">Como leitor</h3>
        <ul className="conq-lista">{leitura.map(c => <Medalha key={c.id} id={c.id} em={c.em} oculta={ocultas.has(c.id)} meu={d.meu} aoVirar={() => void virar(c.id)} />)}</ul>
      </>}

      {nada && <p className="perfil-vazio">Esta pessoa ainda não pôs conquistas à vista.</p>}
      {eu && !d.conquistas.length && <p className="perfil-vazio">Você ainda não tem conquistas. Valide páginas do seu manuscrito ou marque um livro como lido no Catálogo: as primeiras chegam rápido.</p>}
    </section>
  )
}

/** Pôr uma obra no alto da página, ou tirar a que já está lá (6.1). Uma de cada vez: o destaque é um lugar só. */
function BotaoDestaque({ tipo, id, destaque, aoDestacar }: { tipo: 'livro' | 'projeto'; id: string; destaque: Destaque | null; aoDestacar(tipo: '' | 'livro' | 'projeto', alvo: string): void }) {
  const ehEsta = destaque?.tipo === tipo && destaque.id === id
  return (
    <button className="link" onClick={() => aoDestacar(ehEsta ? '' : tipo, ehEsta ? '' : id)}
      title={ehEsta ? 'Tirar esta obra do alto do seu perfil' : 'Pôr esta obra no alto do seu perfil'}>
      {ehEsta ? 'Tirar do destaque' : 'Pôr em destaque'}
    </button>
  )
}

function AbaObras({ quem, eu, ir, destaque, aoDestacar }: { quem: string; eu: boolean; ir(t: Tela): void; destaque: Destaque | null; aoDestacar(tipo: '' | 'livro' | 'projeto', alvo: string): void }) {
  const [d, setD] = useState<{ publicadas: Publicada[]; projetos: Projeto[]; pedidos: PedidoAutoria[] } | null>(null)
  const [erro, setErro] = useState('')
  const [editando, setEditando] = useState<null | Projeto | 'nova'>(null)
  const carregar = () => pedir<{ publicadas: Publicada[]; projetos: Projeto[]; pedidos: PedidoAutoria[] }>('obras', { quem }).then(setD).catch(e => setErro((e as Error).message))
  useEffect(() => { void carregar() }, [quem])
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!d) return <p className="dica">Abrindo as obras…</p>
  const nada = !d.publicadas.length && !d.projetos.length
  return (
    <>
      {eu && (
        <p className="perfil-filtros">
          <button className="primario" onClick={() => setEditando('nova')}>Divulgar uma obra em desenvolvimento</button>
          <button onClick={() => ir({ nome: 'catalogo' })}>Reivindicar a autoria de uma obra publicada</button>
        </p>
      )}
      {nada && <p className="dica">{eu ? 'Nenhuma obra por aqui ainda. Uma obra publicada aparece quando a sua autoria for validada no Catálogo; uma em desenvolvimento aparece quando você escolher divulgá-la.' : 'Esta pessoa ainda não tem obras no perfil.'}</p>}

      {!!d.publicadas.length && (
        <section className="perfil-bloco">
          <h3 className="perfil-sub">Obras publicadas</h3>
          {d.publicadas.map(o => (
            <article key={o.id} className="perfil-obra-cheia">
              <button className="perfil-livro-capa" onClick={() => irParaLivro(o.id)} title={`Ver ${o.titulo} no Catálogo`}><CapaLivro capa={o.capa} titulo={o.titulo} livro={o.id} /></button>
              <div>
                <header>
                  <strong>{o.titulo}{o.subtitulo && <>: {o.subtitulo}</>}</strong>
                  <small>{[o.genero, o.editora, o.ano || ''].filter(Boolean).join(' · ')}</small>
                </header>
                {o.sinopse && <p className="perfil-sinopse">{o.sinopse}</p>}
                <p className="perfil-resenha-pe">
                  {o.media > 0
                    ? <span><Estrelas nota={Math.round(o.media)} /> {String(o.media).replace('.', ',')} de 5 · {num(o.avaliacoes)} {o.avaliacoes === 1 ? 'avaliação' : 'avaliações'}</span>
                    : <span>ainda sem avaliações</span>}
                  <span>{num(o.resenhas)} {o.resenhas === 1 ? 'resenha' : 'resenhas'}</span>
                  <button className="link" onClick={() => irParaLivro(o.id)}>Ver no Catálogo</button>
                  {eu && <BotaoDestaque tipo="livro" id={o.id} destaque={destaque} aoDestacar={aoDestacar} />}
                </p>
                {!!o.compra.length && (
                  <p className="perfil-compra">Onde comprar: {o.compra.map((u, i) => <a key={i} href={u} target="_blank" rel="noreferrer noopener">{u.replace(/^https?:\/\//, '').split('/')[0]}</a>)}</p>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {!!d.projetos.length && (
        <section className="perfil-bloco">
          <h3 className="perfil-sub">Obras em desenvolvimento</h3>
          {d.projetos.map(p => (
            <article key={p.id} className={'perfil-obra-cheia' + (p.visivel ? '' : ' guardada')}>
              <span className="perfil-livro-capa estatica"><CapaLivro capa={p.capa} titulo={p.titulo} /></span>
              <div>
                <header>
                  <strong>{p.titulo}{p.provisorio && <em className="perfil-provisorio"> (título provisório)</em>}</strong>
                  <small>{[p.genero, NOME_SITUACAO[p.situacao] ?? p.situacao].filter(Boolean).join(' · ')}{!p.visivel && ' · só você vê'}</small>
                </header>
                {p.sinopse && <p className="perfil-sinopse">{p.sinopse}</p>}
                <p className="perfil-resenha-pe">
                  <span>{p.trechos ? `${num(p.trechos)} ${p.trechos === 1 ? 'trecho publicado' : 'trechos publicados'}` : 'sem trechos publicados ainda'}</span>
                  {eu && <button className="link" onClick={() => setEditando(p)}>Editar</button>}
                  {eu && p.visivel && <BotaoDestaque tipo="projeto" id={p.id} destaque={destaque} aoDestacar={aoDestacar} />}
                </p>
              </div>
            </article>
          ))}
        </section>
      )}

      {eu && !!d.pedidos.length && (
        <section className="perfil-bloco">
          <h3 className="perfil-sub">Autorias em análise</h3>
          <ul className="priv-lista">
            {d.pedidos.map(x => (
              <li key={x.livro}>
                <div><strong>{x.titulo}</strong><small>{x.estado === 'pendente' ? `Pedido feito em ${dia(x.criadoEm)}, esperando a moderação` : 'Pedido recusado pela moderação'}</small></div>
                <div className="acoes"><button onClick={() => irParaLivro(x.livro)}>Ver no Catálogo</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <p className="perfil-rodape dica">
        Cadastrar um livro no Catálogo não torna ninguém autor dele: o vínculo é conferido pela moderação, com uma
        prova de autoria, antes de a obra aparecer aqui. É o que impede alguém de reivindicar o livro de outra pessoa.
      </p>

      {editando && <EditarProjeto p={editando === 'nova' ? null : editando} aoFechar={pronto => { setEditando(null); if (pronto) void carregar() }} />}
    </>
  )
}

/** A ficha de uma obra em desenvolvimento, escrita pelo autor. Nada aqui é lido do manuscrito. */
function EditarProjeto({ p, aoFechar }: { p: Projeto | null; aoFechar(pronto: boolean): void }) {
  const [titulo, setTitulo] = useState(p?.titulo ?? '')
  const [provisorio, setProvisorio] = useState(p?.provisorio ?? false)
  const [genero, setGenero] = useState(p?.genero ?? '')
  const [situacao, setSituacao] = useState(p?.situacao ?? 'desenvolvimento')
  const [sinopse, setSinopse] = useState(p?.sinopse ?? '')
  const [capa, setCapa] = useState(p?.capa ?? '')
  const [visivel, setVisivel] = useState(p?.visivel ?? true)
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState('')
  async function pegarCapa(f: File | undefined) {
    if (!f) return
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { void avisar('A capa precisa ser PNG, JPEG ou WebP.'); return }
    if (f.size > 500_000) { void avisar('A capa passa de 500 KB. Escolha uma menor.'); return }
    setCapa(await new Promise<string>((ok, nao) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => nao(l.error); l.readAsDataURL(f) }).catch(() => ''))
  }
  return (
    <Modal titulo={p ? 'Obra em desenvolvimento' : 'Divulgar uma obra em desenvolvimento'} onClose={() => aoFechar(false)} largo>
      <form onSubmit={async e => {
        e.preventDefault()
        if (!titulo.trim() || indo) return
        setIndo(true); setErro('')
        try { await pedir('projeto', { id: p?.id, titulo: titulo.trim(), provisorio, capa, sinopse: sinopse.trim(), genero: genero.trim(), situacao, visivel }); aoFechar(true) }
        catch (x) { setErro((x as Error).message) } finally { setIndo(false) }
      }}>
        <label>Título<input autoFocus value={titulo} maxLength={160} onChange={e => setTitulo(e.target.value)} placeholder="Como a obra se chama, por enquanto" /></label>
        <label className="caixa"><input type="checkbox" checked={provisorio} onChange={e => setProvisorio(e.target.checked)} /> O título ainda é provisório</label>
        <div className="duas">
          <label>Gênero<input value={genero} maxLength={60} onChange={e => setGenero(e.target.value)} placeholder="Ex.: Terror sobrenatural" /></label>
          <label>Em que pé está<select value={situacao} onChange={e => setSituacao(e.target.value)}>{SITUACOES.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}</select></label>
        </div>
        <label>Apresentação<textarea rows={5} value={sinopse} maxLength={1200} onChange={e => setSinopse(e.target.value)} placeholder="O que você quer contar sobre esta obra a quem chega ao seu perfil." /></label>
        <label>Capa, se você já tiver uma
          <span className="trecho-imagem-campo">
            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void pegarCapa(e.target.files?.[0]); e.target.value = '' }} />
            {capa && <button type="button" className="link" onClick={() => setCapa('')}>Tirar a capa</button>}
          </span>
        </label>
        {capa && <img className="trecho-imagem" src={capa} alt="Capa escolhida" />}
        <label className="caixa"><input type="checkbox" checked={visivel} onChange={e => setVisivel(e.target.checked)} /> Mostrar esta obra no meu perfil</label>
        <div className="aviso">Divulgar é escolha sua, e só vai daqui o que você escrever nesta ficha: o manuscrito continua privado, e nada dele entra aqui sozinho. Os trechos que você publicar com este mesmo nome de obra aparecem contados ao lado dela.</div>
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
        <div className="rodape">
          {p && <button type="button" className="link perigo" onClick={async () => { if (await confirmar(`Retirar “${p.titulo}” do seu perfil? Os trechos que você publicou continuam no ar.`)) { await pedir('projeto-retirar', { id: p.id }).catch(() => null); aoFechar(true) } }}>Retirar do perfil</button>}
          <button type="button" onClick={() => aoFechar(false)}>Cancelar</button>
          <button className="primario" disabled={!titulo.trim() || indo}>{indo ? 'Guardando…' : 'Guardar'}</button>
        </div>
      </form>
    </Modal>
  )
}

/** Os trechos publicados por outra pessoa, com o fixado à frente. No meu próprio perfil quem fica no lugar desta
    aba é o mural de trechos, que já trazia a mesma lista sob o filtro "Meus trechos". */
function AbaTrechos({ quem, eu }: { quem: string; eu: boolean }) {
  const [trechos, setTrechos] = useState<TrechoCheio[] | null>(null)
  const [erro, setErro] = useState('')
  const [abertos, setAbertos] = useState<string[]>([])
  const [ocupado, setOcupado] = useState('')
  const carregar = () => pedir<{ trechos: TrechoCheio[] }>('trechos', { quem }).then(r => setTrechos(r.trechos)).catch(e => setErro((e as Error).message))
  useEffect(() => { void carregar() }, [quem])
  const mexer = async (rota: string, id: string) => {
    setOcupado(id)
    try { await noPortal(rota, { ...(rota === 'brilho' ? { trecho: id } : { id }) }); await carregar() }
    catch (e) { void avisar((e as Error).message) } finally { setOcupado('') }
  }
  if (erro) return <div className="aviso erro" role="alert">{erro}</div>
  if (!trechos) return <p className="dica">Abrindo os trechos…</p>
  if (!trechos.length) return (
    <p className="dica">
      Esta pessoa ainda não publicou trechos.
    </p>
  )
  return (
    <>
      {trechos.map(t => {
        const escondido = t.spoiler && !abertos.includes(t.id)
        return (
          <article key={t.id} className={'perfil-trecho-cheio' + (t.fixado ? ' fixado' : '')}>
            {t.fixado && <p className="trecho-fixado">✛ Fixado no topo</p>}
            {t.imagem && <img className="trecho-imagem" src={t.imagem} alt="" loading="lazy" />}
            <header>
              <strong>{t.titulo}</strong>
              <small>
                {t.livro ? <>de “{t.livro}”{t.capitulo && `, ${t.capitulo}`} · </> : null}{dia(t.criadoEm)}
                {!!t.editadoEm && ' · editado'} · {num(t.palavras)} {t.palavras === 1 ? 'palavra' : 'palavras'}
                {t.visibilidade === 'seguidores' && <span className="etiqueta" title="Só quem segue o autor vê este trecho">Só seguidores</span>}
              </small>
            </header>
            {escondido
              ? <p className="perfil-spoiler">Este trecho tem aviso de spoiler. <button className="link" onClick={() => setAbertos([...abertos, t.id])}>Ler mesmo assim</button></p>
              : <div className="perfil-trecho-texto">{t.texto}</div>}
            <p className="perfil-resenha-pe">
              {eu
                ? <span title="O brilho é dos leitores">✦ {num(t.brilhos)} {t.brilhos === 1 ? 'brilho' : 'brilhos'}</span>
                : <button className={'link' + (t.brilhei ? ' ativo' : '')} disabled={ocupado === t.id} onClick={() => void mexer('brilho', t.id)}>✦ {t.brilhei ? 'Brilhou' : 'Dar brilho'} · {num(t.brilhos)}</button>}
              <span>{num(t.comentarios)} {t.comentarios === 1 ? 'comentário' : 'comentários'}</span>
              {!eu && <button className={'link' + (t.guardei ? ' ativo' : '')} disabled={ocupado === t.id} onClick={() => void mexer('guardar', t.id)}>{t.guardei ? 'Guardado' : 'Guardar'}</button>}
              {eu && <button className="link" disabled={ocupado === t.id} onClick={() => void mexer('fixar', t.id)}>{t.fixado ? 'Soltar do topo' : 'Fixar no topo'}</button>}
            </p>
          </article>
        )
      })}
    </>
  )
}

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
  // chegando com um recorte do editor, a aba dos trechos é a que importa: é lá que o formulário de publicação espera
  const [aba, setAba] = useState<'geral' | 'estante' | 'obras' | 'conquistas' | 'resenhas' | 'trechos'>(temTrechoDoEditor() ? 'trechos' : 'geral')
  const [faixa, setFaixa] = useState(false)
  const [denunciando, setDenunciando] = useState(false)
  const [lista, setLista] = useState<null | 'seguidores' | 'seguindo'>(null)
  const [indo, setIndo] = useState(false)
  useEffect(() => {
    let vivo = true
    setV(null); setErro(''); setLista(null)
    pedir<Visao>('ver', { quem }).then(r => { if (vivo) setV(r) }).catch(e => { if (vivo) setErro((e as Error).message) })
    return () => { vivo = false }
  }, [quem])

  /** Seguir e bloquear mexem no laço e nos números: o jeito honesto de mostrar o resultado é reler a página. */
  const refazer = async (acao: Promise<unknown>) => {
    setIndo(true)
    try { await acao; setV(await pedir<Visao>('ver', { quem })) }
    catch (e) { void avisar((e as Error).message) }
    finally { setIndo(false) }
  }
  const seguir = (ligar: boolean) => refazer(pedir('seguir', { quem, seguir: ligar }))
  /** A imagem de capa e o destaque mudam o alto da página: guardar e reler deixa os dois sempre de acordo (6.1). */
  const trocarFaixa = async (arq: File | null) => {
    setFaixa(true)
    try {
      const dados = arq ? await reduzirFaixa(arq) : ''
      await pedir('capa', { dados })
      setV(await pedir<Visao>('ver', { quem }))
    } catch (e) { void avisar((e as Error).message) }
    finally { setFaixa(false) }
  }
  const destacar = (tipo: '' | 'livro' | 'projeto', alvo: string) => void refazer(pedir('destaque', { tipo, alvo }))
  const bloquear = async (ligar: boolean) => {
    if (ligar && !await confirmar('Bloquear esta pessoa? Ela deixa de seguir você, você deixa de segui-la, e os dois perfis somem um para o outro. Dá para desfazer depois.')) return
    await refazer(pedir('bloquear', { quem, bloquear: ligar }))
  }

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
  const vazio = !n.li && !n.lendo && !n.quero && !n.resenhas && !n.trechos && !n.obras && !v.destaque

  // bloqueio: a página fecha dos dois lados, e não diz quem levantou o muro — só o próprio bloqueio é dito a quem o fez
  if (v.murado) return (
    <div className="pagina-largura perfil">
      <header className="perfil-capa">
        <div className="perfil-id">
          <span className="perfil-foto"><FotoDePerfil nome={v.nome} foto="" /></span>
          <div className="perfil-quem">
            <h1>{v.nome}</h1>
            {v.usuario && <p className="perfil-arroba"><span className="perfil-usuario">@{v.usuario}</span></p>}
            <p className="perfil-desde">{v.bloqueei ? 'Você bloqueou esta pessoa.' : 'Este perfil não está disponível para você.'}</p>
          </div>
          {v.bloqueei && <div className="perfil-acoes"><button disabled={indo} onClick={() => void bloquear(false)}>Desfazer o bloqueio</button></div>}
        </div>
      </header>
      <p className="perfil-vazio">Enquanto o bloqueio durar, cada perfil some para o outro e nenhum dos dois segue ou interage com o que o outro publica. Nada foi apagado: é só uma distância.</p>
    </div>
  )

  // perfil suspenso pela moderação: a área social fecha para quem visita, e a página diz por quê em vez de sumir
  if (v.suspenso && !v.eu) return (
    <div className="pagina-largura perfil">
      <header className="perfil-capa">
        <div className="perfil-id">
          <span className="perfil-foto"><FotoDePerfil nome={v.nome} foto="" /></span>
          <div className="perfil-quem">
            <h1>{v.nome}</h1>
            {v.usuario && <p className="perfil-arroba"><span className="perfil-usuario">@{v.usuario}</span></p>}
            <p className="perfil-desde">Este perfil está suspenso da área social por decisão da moderação.</p>
          </div>
        </div>
      </header>
      <p className="perfil-vazio">A estante, as resenhas e os trechos desta pessoa não estão em exibição enquanto a medida durar. Os textos e a autoria continuam intactos: suspender não apaga nem reescreve nada.</p>
    </div>
  )

  return (
    <div className="pagina-largura perfil">
      <header className="perfil-capa">
        {(v.capa || v.eu) && (
          <div className={`perfil-faixa${v.capa ? '' : ' vazia'}`}>
            {v.capa && <img src={v.capa} alt="" />}
            {v.eu && (
              <p className="perfil-faixa-acoes">
                <label className="link">
                  {faixa ? 'Guardando…' : v.capa ? 'Trocar a imagem' : 'Pôr uma imagem de capa'}
                  <input type="file" accept="image/jpeg,image/png,image/webp" hidden disabled={faixa}
                    onChange={e => { const a = e.target.files?.[0]; e.target.value = ''; if (a) void trocarFaixa(a) }} />
                </label>
                {v.capa && <button className="link" disabled={faixa} onClick={() => void trocarFaixa(null)}>Tirar</button>}
              </p>
            )}
          </div>
        )}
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
            <p className="perfil-laco">
              <button className="link" onClick={() => setLista('seguidores')}>{num(v.seguidores)} {v.seguidores === 1 ? 'seguidor' : 'seguidores'}</button>
              <span aria-hidden="true">·</span>
              <button className="link" onClick={() => setLista('seguindo')}>{num(v.seguindo)} seguindo</button>
            </p>
          </div>
          <div className="perfil-acoes">
            {v.eu && <button className="primario" onClick={() => setEditando(true)}>Editar perfil</button>}
            {!v.eu && !v.bloqueou && !v.bloqueei && (
              <button className={v.sigo ? '' : 'primario'} disabled={indo} onClick={() => void seguir(!v.sigo)}
                title={v.sigo ? 'Deixar de acompanhar as publicações desta pessoa' : 'Acompanhar as publicações desta pessoa'}>
                {indo ? '…' : v.sigo ? 'Seguindo' : 'Seguir'}
              </button>
            )}
            <button onClick={copiar} title="Copiar o endereço desta página">Copiar o link</button>
            {!v.eu && <button className="link" onClick={() => setDenunciando(true)}>Denunciar este perfil</button>}
            {!v.eu && (v.bloqueei
              ? <button className="link" disabled={indo} onClick={() => void bloquear(false)}>Desfazer o bloqueio</button>
              : <button className="link perigo" disabled={indo} onClick={() => void bloquear(true)}>Bloquear</button>)}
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

      <div className="perfil-abas" role="tablist" aria-label="Seções do perfil">
        {([['geral', 'Visão geral'], ['estante', 'Estante'], ['obras', 'Obras'], ['conquistas', 'Conquistas'], ['resenhas', 'Resenhas'], ['trechos', 'Trechos']] as const).map(([id, nome]) =>
          <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'ativo' : ''} onClick={() => setAba(id)}>{nome}</button>)}
      </div>

      {aba === 'estante' && <AbaEstante quem={quem} eu={v.eu} />}
      {aba === 'resenhas' && <AbaResenhas quem={quem} eu={v.eu} />}
      {aba === 'obras' && <AbaObras quem={quem} eu={v.eu} ir={ir} destaque={v.destaque} aoDestacar={destacar} />}
      {aba === 'conquistas' && <AbaConquistas quem={quem} eu={v.eu} />}
      {aba === 'trechos' && (v.eu
        // no meu perfil, a aba é o próprio mural de trechos, que já trazia "Meus trechos" como filtro: eram a
        // mesma lista em dois lugares. Abre filtrada no que eu publiquei, com o resto da comunidade a um clique.
        ? <Trechos inicial="meus" />
        : <AbaTrechos quem={quem} eu={v.eu} />)}

      {v.suspenso && v.eu && <div className="aviso atencao" role="alert"><strong>Seu perfil está suspenso da área social.</strong> Enquanto a medida durar, a sua estante, as suas resenhas e os seus trechos não aparecem para outras pessoas, e você não publica nem comenta. {v.suspensoMotivo && <>Motivo registrado: {v.suspensoMotivo}. </>}Sua biblioteca continua inteira, privada e só sua — manuscritos, capítulos, fichas, mapas e rascunhos não foram tocados.</div>}

      {aba === 'geral' && v.destaque && (
        <section className="perfil-bloco perfil-destaque">
          <h2 className="titulo-regua">Em destaque</h2>
          <article className="perfil-obra-cheia">
            {v.destaque.tipo === 'livro'
              ? <button className="perfil-livro-capa" onClick={() => irParaLivro(v.destaque!.id)} title={`Ver ${v.destaque.titulo} no Catálogo`}><CapaLivro capa={v.destaque.capa} titulo={v.destaque.titulo} livro={v.destaque.id} /></button>
              : <span className="perfil-livro-capa estatica"><CapaLivro capa={v.destaque.capa} titulo={v.destaque.titulo} livro={v.destaque.id} /></span>}
            <div>
              <header>
                <strong>{v.destaque.titulo}{v.destaque.provisorio && <em className="perfil-provisorio"> (título provisório)</em>}</strong>
                <small>{[v.destaque.genero, v.destaque.tipo === 'livro' ? (v.destaque.ano || '') : NOME_SITUACAO[v.destaque.situacao] ?? v.destaque.situacao].filter(Boolean).join(' · ')}</small>
              </header>
              {v.destaque.sinopse && <p className="perfil-sinopse">{v.destaque.sinopse}</p>}
              <p className="perfil-resenha-pe">
                {v.destaque.tipo === 'livro'
                  ? <button className="link" onClick={() => irParaLivro(v.destaque!.id)}>Ver no Catálogo</button>
                  : <span>Obra em desenvolvimento</span>}
                {v.eu && <button className="link" onClick={() => destacar('', '')}>Tirar do destaque</button>}
              </p>
            </div>
          </article>
        </section>
      )}

      {aba === 'geral' && vazio && (
        <p className="perfil-vazio">
          {v.eu
            ? 'A sua página ainda está em branco. Avalie um livro no Catálogo, ponha um na estante ou publique um trecho em Meu Perfil: o que você tornar público aparece aqui.'
            : 'Esta pessoa ainda não tornou nada público no Entretramas.'}
        </p>
      )}

      {aba === 'geral' && v.obras.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Obras {v.eu ? 'minhas' : 'do escritor'}</h2>
          <div className="perfil-obras">
            {v.obras.map(o => (
              <button key={o.id} className="perfil-obra" onClick={() => irParaLivro(o.id)} title={`Ver ${o.titulo} no Catálogo`}>
                <CapaLivro capa={o.capa} titulo={o.titulo} livro={o.id} />
                <strong>{o.titulo}</strong>
                <small>{[o.genero, o.ano || ''].filter(Boolean).join(' · ')}</small>
              </button>
            ))}
          </div>
          <p><button className="link" onClick={() => setAba('obras')}>Ver todas as obras, com sinopse e avaliações</button></p>
        </section>
      )}

      {aba === 'geral' && v.resenhas.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Últimas resenhas</h2>
          <div className="perfil-lista">
            {v.resenhas.map(r => (
              <article key={r.id} className="perfil-resenha">
                <header><strong>{r.titulo}</strong>{r.autores && <small>{r.autores}</small>}</header>
                {r.nota > 0 && <Estrelas nota={r.nota} />}
                <p className={r.spoiler ? 'perfil-spoiler' : ''}>{r.spoiler ? 'Resenha com aviso de spoiler. Abra no Catálogo para ler.' : r.texto}</p>
                <button className="link" onClick={() => (r.livro ? irParaLivro(r.livro) : ir({ nome: 'catalogo' }))}>Ver no Catálogo</button>
              </article>
            ))}
          </div>
        </section>
      )}

      {aba === 'geral' && v.trechos.length > 0 && (
        <section className="perfil-bloco">
          <h2 className="titulo-regua">Últimos trechos</h2>
          <div className="perfil-lista">
            {v.trechos.map(t => (
              <article key={t.id} className="perfil-trecho">
                <header><strong>{t.titulo}</strong>{t.livro && <small>{t.livro}</small>}</header>
                <p>{t.texto}</p>
                <button className="link" onClick={() => setAba('trechos')}>Ler na aba Trechos</button>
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
      {lista && <ListaDeGente quem={quem} qual={lista} nome={v.nome} aoFechar={() => setLista(null)} ir={ir} />}
      {denunciando && <Denunciar o_que={`o perfil de ${v.nome}`} enviar={m => pedir('denunciar', { alvo: v.pid, motivo: m }).then(() => true).catch(() => false)} onClose={() => setDenunciando(false)} />}
    </div>
  )
}

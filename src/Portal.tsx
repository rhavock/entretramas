import { useEffect, useRef, useState } from 'react'
import { uid, useApp } from './store'
import { textoDe } from './analise'
import { Modal, avisar } from './ui'
import { CartaoPessoa, NomeDePessoa, irParaPerfil, type Pessoa } from './Perfil'
import { EditarPerfil, FotoDePerfil, useMeuPerfil } from './Comunidade'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'

const MAX_PALAVRAS = 1500
const contar = (t: string) => t.split(/\s+/).filter(Boolean).length
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })

/** O Portal como a tela o mostra, venha ele do serviço (convidados) ou deste navegador (prévia local). */
interface Comentario { id: string; autor: string; pid?: string; texto: string; criadoEm: number; meu: boolean }
interface Publicado { id: string; titulo: string; texto: string; livro: string; capitulo: string; autor: string; pid?: string; sobre?: string; criadoEm: number; meu: boolean; brilhos: number; brilhei: boolean; comentarios: Comentario[]
  /** As escolhas do autor sobre a publicação (US do perfil literário, 6.5). Trechos antigos não as têm: valem os padrões. */
  imagem?: string; visibilidade?: string; comentar?: boolean; spoiler?: boolean; fixado?: boolean; palavras?: number; editadoEm?: number; guardei?: boolean
  /** Sigo quem publicou? E de que gênero é a obra? São os dois filtros de descoberta do Portal (RF05). */
  sigo?: boolean; genero?: string }

/** Um trecho recortado no editor de manuscritos, à espera de virar publicação (a terceira porta de publicação, 6.5). */
let doEditor: { titulo: string; texto: string; livro: string; capitulo: string } | null = null
export const publicarTrechoDoEditor = (d: { titulo: string; texto: string; livro: string; capitulo: string }) => { doEditor = d; location.hash = '#/portal' }
interface Visao { pseudonimo: string; bio: string; trechos: Publicado[] }
type Pedido = (rota: string, corpo?: Record<string, unknown>) => Promise<boolean>

/** Selos: conquistas simples, calculadas a partir dos trechos do próprio autor. */
const SELOS: { nome: string; como: string; tem(meus: Publicado[]): boolean }[] = [
  { nome: 'Primeira página', como: 'Publique o primeiro trecho', tem: m => m.length >= 1 },
  { nome: 'Contador de histórias', como: 'Publique 5 trechos', tem: m => m.length >= 5 },
  { nome: 'Fôlego longo', como: 'Publique um trecho com mais de 1.000 palavras', tem: m => m.some(t => contar(t.texto) > 1000) },
  { nome: 'Constância', como: 'Publique em 3 dias diferentes', tem: m => new Set(m.map(t => new Date(t.criadoEm).toDateString())).size >= 3 },
  { nome: 'Primeiro brilho', como: 'Receba um brilho', tem: m => m.some(t => t.brilhos > 0) },
  { nome: 'Boa conversa', como: 'Reúna 3 comentários', tem: m => m.reduce((n, t) => n + t.comentarios.length, 0) >= 3 },
]

/** O Portal de verdade: trechos, comentários e brilhos ficam no serviço e são vistos pelos convidados do teste fechado. */
function useServico(ligado: boolean) {
  const codigo = useApp(s => s.sub.conta?.sessao)
  const [visao, setVisao] = useState<Visao | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const pedir: Pedido = async (rota, corpo = {}) => {
    if (!ligado || !codigo) return false
    if (rota !== 'ler') setOcupado(true)
    try {
      const resp = await fetch(`${STRELLA}/portal/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
      const j = await resp.json().catch(() => null)
      if (!resp.ok || !j?.trechos) { setErro(j?.erro || 'O Portal não respondeu agora. Tente de novo em instantes.'); if (resp.status === 404 || resp.status === 403) void pedir('ler'); return false }
      setVisao(j as Visao); setErro('')
      return true
    } catch { setErro('Não foi possível falar com o Portal. Verifique a internet e tente de novo.'); return false } finally { if (rota !== 'ler') setOcupado(false) }
  }
  const ref = useRef(pedir); ref.current = pedir
  // carrega ao abrir e busca novidades de tempos em tempos e ao voltar para a aba
  useEffect(() => {
    if (!ligado) return
    void ref.current('ler')
    const novidades = () => { if (document.visibilityState === 'visible') void ref.current('ler') }
    const t = setInterval(novidades, 60_000)
    document.addEventListener('visibilitychange', novidades)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', novidades) }
  }, [ligado, codigo])
  return { visao, erro, ocupado, pedir }
}

// Meu Perfil, que era o Portal do Escritor: o perfil de autor(a) e os trechos publicados, na mesma tela. O perfil veio
// de Minha conta, onde vivia em duplicata — quem você é e o que você publicou são a mesma coisa vista de dois ângulos,
// e separá-los obrigava a trocar de tela para arrumar a foto. A Minha conta ficaram os dados de acesso e as preferências.
// No site publicado, quem entrou com convite usa o serviço de verdade (guardado no serviço e visto pelos outros
// convidados). Sem serviço (no computador de desenvolvimento), vale a prévia local: nada sai do navegador.
export default function Portal() {
  const { livros, portal, setPortal, sub } = useApp()
  const noAr = EXIGE_CONVITE && !!sub.conta
  const servico = useServico(noAr)
  const [novo, setNovo] = useState<null | { editando?: Publicado; partida?: { titulo: string; texto: string; livro: string; capitulo: string } }>(doEditor ? { partida: doEditor } : null)
  useEffect(() => { doEditor = null }, [])
  const [aberto, setAberto] = useState<string | null>(null)
  const [filtro, setFiltro] = useState('explorar')
  const [busca, setBusca] = useState('')
  const [procurando, setProcurando] = useState(false)
  const [fala, setFala] = useState<Record<string, string>>({})
  const [excluir, setExcluir] = useState<string | null>(null)
  const [denuncia, setDenuncia] = useState<{ tipo: 'trecho' | 'comentario'; alvo: string; o_que: string } | null>(null)
  const [perfil, setPerfil] = useState<{ pseudonimo: string; bio: string } | null>(null) // rascunho do perfil enquanto digita (no ar, grava ao sair do campo)

  const local: Visao = { pseudonimo: portal.pseudonimo, bio: portal.bio, trechos: [...portal.trechos].sort((a, b) => Number(!!b.fixado) - Number(!!a.fixado)).map(t => ({ ...t, meu: true, brilhos: t.brilho ? 1 : 0, brilhei: t.brilho, comentarios: t.comentarios.map(c => ({ ...c, meu: true })) })) }
  const visao = noAr ? servico.visao : local
  const nome = portal.pseudonimo.trim() || 'Você'
  /** Na prévia local, os pedidos mexem só no que está guardado neste navegador. */
  const pedirLocal: Pedido = async (rota, c = {}) => {
    setPortal(p => {
      const t = p.trechos.find(y => y.id === (c.trecho ?? c.id))
      if (rota === 'perfil') { p.pseudonimo = String(c.pseudonimo); p.bio = String(c.bio) }
      else if (rota === 'publicar') p.trechos.unshift({ id: uid(), titulo: String(c.titulo), texto: String(c.texto), livro: String(c.livro), capitulo: String(c.capitulo), autor: p.pseudonimo.trim() || String(c.autorDoLivro || '') || 'Autor(a)', criadoEm: Date.now(), brilho: false, comentarios: [], imagem: String(c.imagem ?? ''), visibilidade: String(c.visibilidade ?? 'todos'), comentar: c.comentar !== false, spoiler: c.spoiler === true })
      else if (rota === 'editar' && t) Object.assign(t, { titulo: String(c.titulo), texto: String(c.texto), livro: String(c.livro), capitulo: String(c.capitulo), imagem: String(c.imagem ?? ''), visibilidade: String(c.visibilidade ?? 'todos'), comentar: c.comentar !== false, spoiler: c.spoiler === true, editadoEm: Date.now() })
      else if (rota === 'fixar' && t) { const estava = t.fixado; p.trechos.forEach(y => { y.fixado = false }); t.fixado = !estava }
      else if (rota === 'retirar') p.trechos = p.trechos.filter(y => y.id !== c.id)
      else if (rota === 'comentar' && t) t.comentarios.push({ id: uid(), autor: nome, texto: String(c.texto), criadoEm: Date.now() })
      else if (rota === 'descomentar') p.trechos.forEach(y => { y.comentarios = y.comentarios.filter(x => x.id !== c.id) })
      else if (rota === 'brilho' && t) t.brilho = !t.brilho
    })
    return true
  }
  const pedir = noAr ? servico.pedir : pedirLocal
  const meus = visao?.trechos.filter(t => t.meu) ?? []
  const meuPerfil = useMeuPerfil()
  const [editandoPerfil, setEditandoPerfil] = useState(false)
  const campo = perfil ?? { pseudonimo: visao?.pseudonimo ?? '', bio: visao?.bio ?? '' }
  const mudarPerfil = (m: Partial<typeof campo>) => { const p = { ...campo, ...m }; if (noAr) setPerfil(p); else void pedir('perfil', p) }
  const gravarPerfil = async () => { if (noAr && perfil && (perfil.pseudonimo !== visao?.pseudonimo || perfil.bio !== visao?.bio) && await pedir('perfil', perfil)) setPerfil(null) }
  const alvo = visao?.trechos.find(t => t.id === excluir)

  // Os filtros de descoberta (RF05): o Portal deixa de ser só um mural de publicação e vira um jeito de achar gente.
  const todos = visao?.trechos ?? []
  const generos = [...new Set(todos.map(t => t.genero).filter(Boolean))].sort((a, b) => a!.localeCompare(b!, 'pt'))
  const porFiltro = (() => {
    if (filtro === 'seguindo') return todos.filter(t => t.sigo && !t.meu)
    if (filtro === 'meus') return meus
    if (filtro === 'salvos') return todos.filter(t => t.guardei)
    if (filtro === 'recentes') return [...todos].sort((a, b) => b.criadoEm - a.criadoEm)
    if (filtro.startsWith('genero:')) return todos.filter(t => t.genero === filtro.slice(7))
    return todos
  })()
  const lista = busca.trim()
    ? porFiltro.filter(t => (t.titulo + ' ' + t.texto + ' ' + t.autor + ' ' + (t.livro ?? '')).toLowerCase().includes(busca.trim().toLowerCase()))
    : porFiltro
  const FILTROS: { id: string; nome: string; dica: string }[] = [
    { id: 'explorar', nome: 'Explorar', dica: 'Tudo o que foi aberto à comunidade' },
    { id: 'seguindo', nome: 'Seguindo', dica: 'Só de quem você acompanha' },
    { id: 'meus', nome: 'Meus trechos', dica: 'O que você publicou' },
    { id: 'salvos', nome: 'Salvos', dica: 'O que você guardou para depois' },
    { id: 'recentes', nome: 'Recentes', dica: 'Do mais novo ao mais antigo, sem os fixados na frente' },
  ]

  return (
    <section className="pagina portal">
      <div className="cabecalho">
        <div>
          <h1>Meu Perfil</h1>
          <p className="sub">Quem você é como autor(a), os trechos que você publicou e o que a comunidade está escrevendo.</p>
        </div>
        <div className="acoes"><button className="primario" disabled={!livros.length || !visao} onClick={() => setNovo({})}>Publicar um trecho</button></div>
      </div>
      {noAr
        ? <p className="dica">O que você publica aqui é visto por quem tem conta no Entretramas, e só por essas pessoas. Vai para a comunidade apenas o trecho que você escolher; o resto do manuscrito não é publicado.</p>
        : <div className="aviso"><strong>Prévia local.</strong> Este endereço não está ligado ao serviço: o que você publica aqui fica guardado só neste navegador e ninguém mais vê. Use para experimentar como funciona.</div>}
      {noAr && servico.erro && <div className="aviso erro" role="alert">{servico.erro} <button className="link" onClick={() => void servico.pedir('ler')}>Tentar de novo</button></div>}
      {!visao ? (!servico.erro && <p className="dica" role="status">Abrindo o seu perfil…</p>) : <>

      <section className="bloco">
        <h3>Seu perfil</h3>
        {/* a foto, o retrato e a porta da página pública vieram de Minha conta: perfil é um só, e mora aqui */}
        <div className="perfil-retrato">
          <FotoDePerfil nome={meuPerfil?.pseudonimo || campo.pseudonimo || sub.conta?.nome || 'Você'} foto={meuPerfil?.foto} />
          <div className="perfil-acoes">
            <button onClick={() => setEditandoPerfil(true)}>Editar foto e apresentação</button>
            <button className="link" onClick={() => irParaPerfil('')} title="A sua página literária, do jeito que as outras pessoas a veem">Ver minha página pública</button>
          </div>
        </div>
        {editandoPerfil && <EditarPerfil onClose={() => setEditandoPerfil(false)} />}
        <div className="perfil">
          <label>Nome de autor(a)<input value={campo.pseudonimo} maxLength={60} placeholder="Como você assina" onChange={e => mudarPerfil({ pseudonimo: e.target.value })} onBlur={gravarPerfil} /></label>
          <label>Sobre você<input value={campo.bio} maxLength={160} placeholder="Uma linha: o que você escreve" onChange={e => mudarPerfil({ bio: e.target.value })} onBlur={gravarPerfil} /></label>
        </div>
        <ul className="selos-lista">
          {SELOS.map(s => { const tem = s.tem(meus); return <li key={s.nome}><span className={'selo-portal' + (tem ? '' : ' falta')}>{tem ? '✦ ' : ''}{s.nome}</span><small>{tem ? 'Conquistado' : s.como}</small></li> })}
        </ul>
        <p className="dica">{SELOS.filter(s => s.tem(meus)).length} de {SELOS.length} selos conquistados.{noAr && ' Seu nome de autor(a) aparece nos seus trechos e comentários.'}</p>
      </section>

      <section className="portal-descobrir" aria-label="Filtros dos trechos">
        <div className="portal-filtros">
          {FILTROS.map(f => (
            <button key={f.id} className={'chip' + (filtro === f.id ? ' ativo' : '')} title={f.dica} onClick={() => setFiltro(f.id)}>
              {f.nome}{f.id === 'seguindo' && ` (${todos.filter(t => t.sigo && !t.meu).length})`}{f.id === 'salvos' && ` (${todos.filter(t => t.guardei).length})`}
            </button>
          ))}
          {generos.map(g => (
            <button key={g} className={'chip' + (filtro === 'genero:' + g ? ' ativo' : '')} title={`Trechos de ${g}`} onClick={() => setFiltro('genero:' + g)}>{g}</button>
          ))}
        </div>
        <div className="portal-busca">
          <input value={busca} placeholder="Buscar nos trechos" aria-label="Buscar nos trechos" onChange={e => setBusca(e.target.value)} />
          <button onClick={() => setProcurando(true)}>Procurar pessoas</button>
        </div>
      </section>

      {!!visao.trechos.length && !lista.length && (
        <p className="dica">
          {filtro === 'seguindo' ? 'Você ainda não acompanha ninguém que tenha publicado. Procure pessoas e comece a seguir quem escreve o que você gosta de ler.'
            : filtro === 'salvos' ? 'Nada guardado ainda. O botão Guardar, no pé de cada trecho, deixa um de lado para você voltar depois.'
            : filtro === 'meus' ? 'Você ainda não publicou nenhum trecho.'
            : 'Nenhum trecho aqui com esse filtro.'}
        </p>
      )}

      {!visao.trechos.length && <blockquote className="epigrafe">“Um trecho de cada vez.”<cite>{livros.length ? 'Escolha uma cena de que você gosta e publique o primeiro trecho.' : 'Crie ou importe um livro na Biblioteca para ter de onde tirar o primeiro trecho.'}</cite></blockquote>}
      {procurando && <ProcurarPessoas onClose={() => setProcurando(false)} />}
      {lista.map(t => {
        const inteiro = aberto === t.id
        return (
          <article key={t.id} className={'trecho-pub' + (t.fixado ? ' fixado' : '')}>
            {t.fixado && <p className="trecho-fixado">✛ Fixado no topo do perfil</p>}
            {t.imagem && <img className="trecho-imagem" src={t.imagem} alt="" loading="lazy" />}
            <h3>{t.titulo}</h3>
            <p className="origem">
              <NomeDePessoa nome={t.autor} pid={t.pid} />{noAr && t.meu && ' (você)'} · de “{t.livro}”{t.capitulo && `, ${t.capitulo}`} · {quando(t.criadoEm)}
              {!!t.editadoEm && ' · editado'} · {contar(t.texto).toLocaleString('pt-BR')} palavras
              {t.visibilidade === 'seguidores' && <span className="etiqueta" title="Só quem segue você verá este trecho; enquanto os seguidores não chegam, ele fica guardado para você">Só seguidores</span>}
              {t.spoiler && <span className="etiqueta">Spoiler</span>}
            </p>
            {t.spoiler && !inteiro
              ? <p className="trecho-spoiler">Este trecho tem aviso de spoiler. <button className="link" onClick={() => setAberto(t.id)}>Ler mesmo assim</button></p>
              : <div className={'leitura' + (inteiro ? ' inteiro' : '')}>{inteiro || t.texto.length < 900 ? t.texto : t.texto.slice(0, 900).replace(/\s+\S*$/, '') + '…'}</div>}
            <div className="acoes-pub">
              {!(t.spoiler && !inteiro) && t.texto.length >= 900 && <button className="link" onClick={() => setAberto(inteiro ? null : t.id)}>{inteiro ? 'Recolher' : 'Ler o trecho inteiro'}</button>}
              {noAr && t.meu
                ? <span className="dica" title="O brilho é dos leitores">✦ {t.brilhos} {t.brilhos === 1 ? 'brilho' : 'brilhos'}</span>
                : <button className={'brilho' + (t.brilhei ? ' ativo' : '')} aria-pressed={t.brilhei} disabled={servico.ocupado} onClick={() => void pedir('brilho', { trecho: t.id })}>✦ {t.brilhei ? 'Brilhou' : 'Dar brilho'} · {t.brilhos}</button>}
              <span className="dica">{t.comentarios.length} {t.comentarios.length === 1 ? 'comentário' : 'comentários'}</span>
              {!t.meu && noAr && <button className={'link' + (t.guardei ? ' ativo' : '')} disabled={servico.ocupado} onClick={() => void pedir('guardar', { id: t.id })}>{t.guardei ? 'Guardado' : 'Guardar'}</button>}
              {!t.meu && noAr && <button className="link" onClick={() => setDenuncia({ tipo: 'trecho', alvo: t.id, o_que: t.titulo })}>Denunciar</button>}
              {t.meu && <button className="link" style={{ marginLeft: 'auto' }} onClick={() => setNovo({ editando: t })}>Editar</button>}
              {t.meu && <button className="link" title="Um trecho de cada vez fica no topo do seu perfil" disabled={servico.ocupado} onClick={() => void pedir('fixar', { id: t.id })}>{t.fixado ? 'Soltar do topo' : 'Fixar no topo'}</button>}
              {t.meu && <button className="link perigo" onClick={() => setExcluir(t.id)}>Retirar do Portal</button>}
            </div>
            {t.comentarios.map(c => <div key={c.id} className="comentario"><NomeDePessoa nome={c.autor} pid={c.pid} /><small>{quando(c.criadoEm)}</small>{c.meu && <button className="link" style={{ marginLeft: 8 }} disabled={servico.ocupado} onClick={() => void pedir('descomentar', { id: c.id })}>Apagar</button>}{!c.meu && noAr && <button className="link" style={{ marginLeft: 8 }} onClick={() => setDenuncia({ tipo: 'comentario', alvo: c.id, o_que: 'o comentário de ' + c.autor })}>Denunciar</button>}<div>{c.texto}</div></div>)}
            {t.comentar === false
              ? <p className="dica">Quem publicou este trecho preferiu não receber comentários.</p>
              : (
                <form className="comentar" onSubmit={async e => { e.preventDefault(); const texto = (fala[t.id] ?? '').trim(); if (!texto) return; if (await pedir('comentar', { trecho: t.id, texto })) setFala(f => ({ ...f, [t.id]: '' })) }}>
                  <input value={fala[t.id] ?? ''} placeholder="Escreva um comentário" aria-label={`Comentar “${t.titulo}”`} maxLength={600} onChange={e => setFala({ ...fala, [t.id]: e.target.value })} />
                  <button disabled={!(fala[t.id] ?? '').trim() || servico.ocupado}>Comentar</button>
                </form>
              )}
          </article>
        )
      })}

      </>}

      {denuncia && <Denunciar o_que={denuncia.o_que} enviar={m => pedir('denunciar', { tipo: denuncia.tipo, alvo: denuncia.alvo, motivo: m })} onClose={() => setDenuncia(null)} />}
      {novo && <Publicar noAr={noAr} pedir={pedir} editando={novo.editando} partida={novo.partida} onClose={() => setNovo(null)} />}
      {alvo && (
        <Modal titulo="Retirar do Portal" onClose={() => setExcluir(null)}>
          <p>Retirar <strong>{alvo.titulo}</strong> do Portal, com os comentários dele? O texto continua intacto no seu manuscrito, e a publicação sai de todos os lugares em que aparecia — Portal e perfil.</p>
          <p className="dica">O que já foi lido não volta atrás: quem teve acesso ao trecho enquanto ele esteve no ar pode ter copiado ou guardado uma captura, e disso a plataforma não tem como retirar.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { void pedir('retirar', { id: alvo.id }); setExcluir(null) }}>Retirar</button></div>
        </Modal>
      )}
    </section>
  )
}

/** Denunciar uma publicação ou um comentário (tabela da seção 9 da US do perfil). Quem decide é a moderação. */
/** Procurar escritores e leitores (RF06): nome, pseudônimo, @usuario e quem assina obra no Catálogo, com ou sem acento. */
function ProcurarPessoas({ onClose }: { onClose(): void }) {
  const [termo, setTermo] = useState('')
  const [gente, setGente] = useState<Pessoa[] | null>(null)
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState('')
  // a busca anda sozinha enquanto se digita, com uma pausa para não perguntar a cada tecla
  useEffect(() => {
    const t = termo.trim()
    if (t.length < 2) { setGente(null); return }
    const tempo = setTimeout(() => {
      setIndo(true); setErro('')
      fetch(`${STRELLA}/perfil/buscar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ termo: t }) })
        .then(r => r.json())
        .then((r: { gente?: Pessoa[]; erro?: string }) => { if (r.erro) setErro(r.erro); else setGente(r.gente ?? []) })
        .catch(() => setErro('Não foi possível buscar agora.'))
        .finally(() => setIndo(false))
    }, 350)
    return () => clearTimeout(tempo)
  }, [termo])
  const seguir = async (p: Pessoa, ligar: boolean) => {
    await fetch(`${STRELLA}/perfil/seguir`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ quem: p.usuario || p.pid, seguir: ligar }) })
      .then(r => r.json()).then((r: { erro?: string }) => { if (r.erro) void avisar(r.erro) })
    setGente(g => g?.map(x => x.pid === p.pid ? { ...x, sigo: ligar } : x) ?? null)
  }
  return (
    <Modal titulo="Procurar pessoas" onClose={onClose}>
      <label>Quem você procura<input autoFocus value={termo} maxLength={60} placeholder="Um nome, um @usuario ou quem assina um livro" onChange={e => setTermo(e.target.value)} /></label>
      <p className="dica">Vale o nome, o pseudônimo, o @usuario e o nome de quem assina uma obra no Catálogo. Parte do nome basta, e acento não faz diferença.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {indo && <p className="dica">Procurando…</p>}
      {gente && !gente.length && !indo && <p className="dica">Ninguém com esse nome por aqui.</p>}
      {!!gente?.length && (
        <ul className="pessoa-lista">
          {gente.map(p => (
            <CartaoPessoa key={p.pid} p={p}
              aoIr={() => { onClose(); location.hash = '#/perfil/' + (p.usuario || p.pid) }}
              aoSeguir={ligar => void seguir(p, ligar)} />
          ))}
        </ul>
      )}
    </Modal>
  )
}

export function Denunciar({ o_que, enviar, onClose }: { o_que: string; enviar(motivo: string): Promise<boolean>; onClose(): void }) {
  const [motivo, setMotivo] = useState('')
  const [indo, setIndo] = useState(false)
  const [erro, setErro] = useState('')
  return (
    <Modal titulo="Denunciar à moderação" onClose={onClose}>
      <form onSubmit={async e => {
        e.preventDefault()
        if (!motivo.trim() || indo) return
        setIndo(true); setErro('')
        const ok = await enviar(motivo.trim())
        setIndo(false)
        if (ok) { await avisar('Denúncia recebida. A moderação olha os relatos em ordem de chegada.'); onClose() }
        else setErro('Não foi possível enviar a denúncia agora. Tente de novo em instantes.')
      }}>
        <p>Você está denunciando <strong>{o_que}</strong>.</p>
        <label>O que há de errado?<textarea rows={4} autoFocus maxLength={600} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Em uma ou duas linhas: é o que a moderação lê primeiro." /></label>
        <p className="dica">A moderação pode ocultar o conteúdo ou suspender o perfil, sem mudar o texto nem a autoria do que foi publicado. Você não recebe aviso do desfecho: é o que preserva quem foi denunciado de saber quem o denunciou.</p>
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={!motivo.trim() || indo}>{indo ? 'Enviando…' : 'Enviar a denúncia'}</button></div>
      </form>
    </Modal>
  )
}

/** Publicar um trecho, ou reabrir um já publicado para mudar o que ele mostra (6.5). O manuscrito não é tocado nem num caso nem no outro. */
function Publicar({ noAr, pedir, editando, partida, onClose }: { noAr: boolean; pedir: Pedido; editando?: Publicado; partida?: { titulo: string; texto: string; livro: string; capitulo: string }; onClose(): void }) {
  const { livros } = useApp()
  const [enviando, setEnviando] = useState(false)
  const [falhou, setFalhou] = useState('')
  // de onde vem o trecho: o livro escolhido aqui, ou o recorte que chegou do editor de manuscritos
  const deFora = editando ?? partida
  const [livroId, setLivroId] = useState(deFora ? (livros.find(l => l.titulo === deFora.livro)?.id ?? '') : (livros[0]?.id ?? ''))
  const livro = livros.find(l => l.id === livroId)
  const caps = livro?.capitulos.filter(c => textoDe(c.html).trim()) ?? []
  const [capId, setCapId] = useState('')
  const [tituloObra, setTituloObra] = useState(deFora?.livro ?? '')
  const [capitulo, setCapitulo] = useState(deFora?.capitulo ?? '')
  const [titulo, setTitulo] = useState(deFora?.titulo ?? '')
  const [texto, setTexto] = useState(deFora?.texto ?? '')
  const [imagem, setImagem] = useState(editando?.imagem ?? '')
  const [visibilidade, setVisibilidade] = useState(editando?.visibilidade ?? 'todos')
  const [comentar, setComentar] = useState(editando?.comentar !== false)
  const [spoiler, setSpoiler] = useState(editando?.spoiler === true)
  const [previa, setPrevia] = useState(false)
  const refImagem = useRef<HTMLInputElement>(null)
  const n = contar(texto)
  const obra = deFora ? tituloObra : (livro?.titulo ?? '')
  const cap = deFora ? capitulo : (livro?.capitulos.find(c => c.id === capId)?.titulo ?? '')

  /** Ao escolher o capítulo, o campo recebe o começo dele (cerca de 400 palavras, em parágrafos inteiros) para o autor recortar. */
  function escolher(id: string) {
    setCapId(id)
    const c = livro?.capitulos.find(x => x.id === id)
    if (!c) return
    let t = ''
    for (const par of textoDe(c.html).split('\n').map(p => p.replace(/[\t ]+/g, ' ').trim()).filter(Boolean)) { if (t && contar(t) + contar(par) > 400) break; t += (t ? '\n\n' : '') + par }
    setTexto(t)
    if (!titulo.trim()) setTitulo(c.titulo)
  }

  /** A imagem de divulgação, opcional: fica guardada junto da publicação, não do manuscrito. */
  async function pegarImagem(f: File | undefined) {
    if (!f) return
    if (!/^image\/(png|jpeg|webp)$/.test(f.type)) { void avisar('A imagem precisa ser PNG, JPEG ou WebP.'); return }
    if (f.size > 500_000) { void avisar('A imagem passa de 500 KB. Escolha uma menor.'); return }
    setImagem(await new Promise<string>((ok, nao) => { const l = new FileReader(); l.onload = () => ok(String(l.result)); l.onerror = () => nao(l.error); l.readAsDataURL(f) }).catch(() => ''))
  }

  const podeEnviar = !!texto.trim() && n <= MAX_PALAVRAS && !enviando && (!!editando || !!partida || !!livro)
  return (
    <Modal titulo={editando ? 'Editar a publicação' : 'Publicar um trecho'} onClose={onClose} largo>
      <form onSubmit={async e => {
        e.preventDefault()
        if (!podeEnviar) return
        setEnviando(true); setFalhou('')
        const dados = { titulo: titulo.trim() || 'Sem título', texto: texto.trim(), livro: obra, capitulo: cap, imagem, visibilidade, comentar, spoiler, ...(noAr ? {} : { autorDoLivro: livro?.autor }) }
        const ok = await pedir(editando ? 'editar' : 'publicar', editando ? { ...dados, id: editando.id } : dados)
        setEnviando(false)
        if (ok) onClose(); else setFalhou(editando ? 'Não foi possível guardar as mudanças agora. Tente de novo em instantes.' : 'Não foi possível publicar agora. O trecho continua aqui: tente de novo em instantes.')
      }}>
        {previa ? (
          <article className="trecho-pub previa">
            {imagem && <img className="trecho-imagem" src={imagem} alt="" />}
            <h3>{titulo.trim() || 'Sem título'}</h3>
            <p className="origem">
              {obra ? <>de “{obra}”{cap && `, ${cap}`} · </> : null}{n.toLocaleString('pt-BR')} palavras
              {visibilidade === 'seguidores' && <span className="etiqueta">Só seguidores</span>}
              {spoiler && <span className="etiqueta">Spoiler</span>}
            </p>
            <div className="leitura inteiro">{texto}</div>
            <p className="dica">{comentar ? 'Quem puder ler poderá comentar.' : 'Os comentários ficarão fechados.'}</p>
          </article>
        ) : (
          <>
            {deFora ? (
              <div className="duas">
                <label>Obra relacionada<input value={tituloObra} maxLength={160} placeholder="Opcional" onChange={e => setTituloObra(e.target.value)} /></label>
                <label>Capítulo de origem<input value={capitulo} maxLength={160} placeholder="Opcional" onChange={e => setCapitulo(e.target.value)} /></label>
              </div>
            ) : (
              <div className="duas">
                <label>Livro<select value={livroId} onChange={e => { setLivroId(e.target.value); setCapId(''); setTexto('') }}>{livros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}</select></label>
                <label>Capítulo<select value={capId} onChange={e => escolher(e.target.value)}><option value="">Escolha de onde vem o trecho…</option>{caps.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
              </div>
            )}
            <label>Título da publicação<input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex.: A noite do clarão" /></label>
            <label>Trecho<textarea rows={12} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escolha um capítulo para trazer o começo dele, ou cole aqui o trecho que quer compartilhar." /></label>
            <p className={'dica' + (n > MAX_PALAVRAS ? ' perigo' : '')}>{n.toLocaleString('pt-BR')} de até {MAX_PALAVRAS.toLocaleString('pt-BR')} palavras. O campo é uma cópia: editar aqui não altera o manuscrito.</p>
            <div className="duas">
              <label>Quem poderá ler?
                <select value={visibilidade} onChange={e => setVisibilidade(e.target.value)}>
                  <option value="todos">Quem tem conta no Entretramas</option>
                  <option value="seguidores">Apenas meus seguidores</option>
                </select>
              </label>
              <label>Imagem de divulgação
                <span className="trecho-imagem-campo">
                  <input ref={refImagem} type="file" accept="image/png,image/jpeg,image/webp" onChange={e => { void pegarImagem(e.target.files?.[0]); e.target.value = '' }} />
                  {imagem && <button type="button" className="link" onClick={() => setImagem('')}>Tirar a imagem</button>}
                </span>
              </label>
            </div>
            {visibilidade === 'seguidores' && <p className="dica">Os seguidores ainda estão por vir. Até eles chegarem, um trecho assim fica guardado só para você — ninguém mais o vê.</p>}
            <div className="escolhas">
              <label className="caixa"><input type="checkbox" checked={comentar} onChange={e => setComentar(e.target.checked)} /> Permitir comentários</label>
              <label className="caixa"><input type="checkbox" checked={spoiler} onChange={e => setSpoiler(e.target.checked)} /> Adicionar aviso de spoiler</label>
            </div>
            {imagem && <img className="trecho-imagem" src={imagem} alt="Imagem de divulgação escolhida" />}
          </>
        )}
        <div className="aviso"><strong>Sua obra continua protegida.</strong> {noAr ? 'Vai para o Entretramas somente o trecho que você escolheu; o manuscrito inteiro continua privado, e depois de publicado o trecho não acompanha as mudanças que você fizer nele.' : 'Prévia local: o trecho fica guardado só neste navegador e ninguém mais vê.'}</div>
        {falhou && <div className="aviso erro" role="alert">{falhou}</div>}
        <div className="rodape">
          <button type="button" onClick={onClose}>Cancelar</button>
          <button type="button" disabled={!texto.trim()} onClick={() => setPrevia(!previa)}>{previa ? 'Voltar a editar' : 'Pré-visualizar'}</button>
          <button className="primario" disabled={!podeEnviar}>{enviando ? (editando ? 'Guardando…' : 'Publicando…') : (editando ? 'Guardar' : 'Publicar')}</button>
        </div>
      </form>
    </Modal>
  )
}

import { useEffect, useRef, useState } from 'react'
import { uid, useApp } from './store'
import { textoDe } from './analise'
import { Modal } from './ui'
import { NomeDePessoa } from './Perfil'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'

const MAX_PALAVRAS = 1500
const contar = (t: string) => t.split(/\s+/).filter(Boolean).length
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })

/** O Portal como a tela o mostra, venha ele do serviço (convidados) ou deste navegador (prévia local). */
interface Comentario { id: string; autor: string; pid?: string; texto: string; criadoEm: number; meu: boolean }
interface Publicado { id: string; titulo: string; texto: string; livro: string; capitulo: string; autor: string; pid?: string; sobre?: string; criadoEm: number; meu: boolean; brilhos: number; brilhei: boolean; comentarios: Comentario[] }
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

// Portal do Escritor. No site publicado, quem entrou com convite usa o Portal de verdade (guardado no serviço e visto
// pelos outros convidados). Sem serviço (no computador de desenvolvimento), vale a prévia local: nada sai do navegador.
export default function Portal() {
  const { livros, portal, setPortal, sub } = useApp()
  const noAr = EXIGE_CONVITE && !!sub.conta
  const servico = useServico(noAr)
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState<string | null>(null)
  const [fala, setFala] = useState<Record<string, string>>({})
  const [excluir, setExcluir] = useState<string | null>(null)
  const [perfil, setPerfil] = useState<{ pseudonimo: string; bio: string } | null>(null) // rascunho do perfil enquanto digita (no ar, grava ao sair do campo)

  const local: Visao = { pseudonimo: portal.pseudonimo, bio: portal.bio, trechos: portal.trechos.map(t => ({ ...t, meu: true, brilhos: t.brilho ? 1 : 0, brilhei: t.brilho, comentarios: t.comentarios.map(c => ({ ...c, meu: true })) })) }
  const visao = noAr ? servico.visao : local
  const nome = portal.pseudonimo.trim() || 'Você'
  /** Na prévia local, os pedidos mexem só no que está guardado neste navegador. */
  const pedirLocal: Pedido = async (rota, c = {}) => {
    setPortal(p => {
      const t = p.trechos.find(y => y.id === (c.trecho ?? c.id))
      if (rota === 'perfil') { p.pseudonimo = String(c.pseudonimo); p.bio = String(c.bio) }
      else if (rota === 'publicar') p.trechos.unshift({ id: uid(), titulo: String(c.titulo), texto: String(c.texto), livro: String(c.livro), capitulo: String(c.capitulo), autor: p.pseudonimo.trim() || String(c.autorDoLivro || '') || 'Autor(a)', criadoEm: Date.now(), brilho: false, comentarios: [] })
      else if (rota === 'retirar') p.trechos = p.trechos.filter(y => y.id !== c.id)
      else if (rota === 'comentar' && t) t.comentarios.push({ id: uid(), autor: nome, texto: String(c.texto), criadoEm: Date.now() })
      else if (rota === 'descomentar') p.trechos.forEach(y => { y.comentarios = y.comentarios.filter(x => x.id !== c.id) })
      else if (rota === 'brilho' && t) t.brilho = !t.brilho
    })
    return true
  }
  const pedir = noAr ? servico.pedir : pedirLocal
  const meus = visao?.trechos.filter(t => t.meu) ?? []
  const campo = perfil ?? { pseudonimo: visao?.pseudonimo ?? '', bio: visao?.bio ?? '' }
  const mudarPerfil = (m: Partial<typeof campo>) => { const p = { ...campo, ...m }; if (noAr) setPerfil(p); else void pedir('perfil', p) }
  const gravarPerfil = async () => { if (noAr && perfil && (perfil.pseudonimo !== visao?.pseudonimo || perfil.bio !== visao?.bio) && await pedir('perfil', perfil)) setPerfil(null) }
  const alvo = visao?.trechos.find(t => t.id === excluir)

  return (
    <section className="pagina portal">
      <div className="cabecalho">
        <div>
          <h1>Portal do Escritor</h1>
          <p className="sub">Compartilhe trechos do que está escrevendo, receba comentários e brilhos e colecione selos.</p>
        </div>
        <div className="acoes"><button className="primario" disabled={!livros.length || !visao} onClick={() => setNovo(true)}>Publicar um trecho</button></div>
      </div>
      {noAr
        ? <p className="dica">O que você publica aqui é visto por quem tem conta no Entretramas, e só por essas pessoas. Vai para o Portal apenas o trecho que você escolher; o resto do manuscrito não é publicado.</p>
        : <div className="aviso"><strong>Prévia local.</strong> Este endereço não está ligado ao serviço do Portal: o que você publica aqui fica guardado só neste navegador e ninguém mais vê. Use para experimentar como funciona.</div>}
      {noAr && servico.erro && <div className="aviso erro" role="alert">{servico.erro} <button className="link" onClick={() => void servico.pedir('ler')}>Tentar de novo</button></div>}
      {!visao ? (!servico.erro && <p className="dica" role="status">Abrindo o Portal…</p>) : <>

      <section className="bloco">
        <h3>Seu perfil</h3>
        <div className="perfil">
          <label>Nome de autor(a)<input value={campo.pseudonimo} maxLength={60} placeholder="Como você assina" onChange={e => mudarPerfil({ pseudonimo: e.target.value })} onBlur={gravarPerfil} /></label>
          <label>Sobre você<input value={campo.bio} maxLength={160} placeholder="Uma linha: o que você escreve" onChange={e => mudarPerfil({ bio: e.target.value })} onBlur={gravarPerfil} /></label>
        </div>
        <ul className="selos-lista">
          {SELOS.map(s => { const tem = s.tem(meus); return <li key={s.nome}><span className={'selo-portal' + (tem ? '' : ' falta')}>{tem ? '✦ ' : ''}{s.nome}</span><small>{tem ? 'Conquistado' : s.como}</small></li> })}
        </ul>
        <p className="dica">{SELOS.filter(s => s.tem(meus)).length} de {SELOS.length} selos conquistados.{noAr && ' Seu nome de autor(a) aparece nos seus trechos e comentários.'}</p>
      </section>

      {!visao.trechos.length && <blockquote className="epigrafe">“Um trecho de cada vez.”<cite>{livros.length ? 'Escolha uma cena de que você gosta e publique o primeiro trecho.' : 'Crie ou importe um livro na Biblioteca para ter de onde tirar o primeiro trecho.'}</cite></blockquote>}
      {visao.trechos.map(t => {
        const inteiro = aberto === t.id
        return (
          <article key={t.id} className="trecho-pub">
            <h3>{t.titulo}</h3>
            <p className="origem"><NomeDePessoa nome={t.autor} pid={t.pid} />{noAr && t.meu && ' (você)'} · de “{t.livro}”{t.capitulo && `, ${t.capitulo}`} · {quando(t.criadoEm)} · {contar(t.texto).toLocaleString('pt-BR')} palavras</p>
            <div className={'leitura' + (inteiro ? ' inteiro' : '')}>{inteiro || t.texto.length < 900 ? t.texto : t.texto.slice(0, 900).replace(/\s+\S*$/, '') + '…'}</div>
            <div className="acoes-pub">
              {t.texto.length >= 900 && <button className="link" onClick={() => setAberto(inteiro ? null : t.id)}>{inteiro ? 'Recolher' : 'Ler o trecho inteiro'}</button>}
              {noAr && t.meu
                ? <span className="dica" title="O brilho é dos leitores">✦ {t.brilhos} {t.brilhos === 1 ? 'brilho' : 'brilhos'}</span>
                : <button className={'brilho' + (t.brilhei ? ' ativo' : '')} aria-pressed={t.brilhei} disabled={servico.ocupado} onClick={() => void pedir('brilho', { trecho: t.id })}>✦ {t.brilhei ? 'Brilhou' : 'Dar brilho'} · {t.brilhos}</button>}
              <span className="dica">{t.comentarios.length} {t.comentarios.length === 1 ? 'comentário' : 'comentários'}</span>
              {t.meu && <button className="link perigo" style={{ marginLeft: 'auto' }} onClick={() => setExcluir(t.id)}>Retirar do Portal</button>}
            </div>
            {t.comentarios.map(c => <div key={c.id} className="comentario"><NomeDePessoa nome={c.autor} pid={c.pid} /><small>{quando(c.criadoEm)}</small>{c.meu && <button className="link" style={{ marginLeft: 8 }} disabled={servico.ocupado} onClick={() => void pedir('descomentar', { id: c.id })}>Apagar</button>}<div>{c.texto}</div></div>)}
            <form className="comentar" onSubmit={async e => { e.preventDefault(); const texto = (fala[t.id] ?? '').trim(); if (!texto) return; if (await pedir('comentar', { trecho: t.id, texto })) setFala(f => ({ ...f, [t.id]: '' })) }}>
              <input value={fala[t.id] ?? ''} placeholder="Escreva um comentário" aria-label={`Comentar “${t.titulo}”`} maxLength={600} onChange={e => setFala({ ...fala, [t.id]: e.target.value })} />
              <button disabled={!(fala[t.id] ?? '').trim() || servico.ocupado}>Comentar</button>
            </form>
          </article>
        )
      })}

      </>}

      {novo && <Publicar noAr={noAr} pedir={pedir} onClose={() => setNovo(false)} />}
      {alvo && (
        <Modal titulo="Retirar do Portal" onClose={() => setExcluir(null)}>
          <p>Retirar <strong>{alvo.titulo}</strong> do Portal, com os comentários dele? O texto continua intacto no seu manuscrito.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { void pedir('retirar', { id: alvo.id }); setExcluir(null) }}>Retirar</button></div>
        </Modal>
      )}
    </section>
  )
}

function Publicar({ noAr, pedir, onClose }: { noAr: boolean; pedir: Pedido; onClose(): void }) {
  const { livros } = useApp()
  const [enviando, setEnviando] = useState(false)
  const [falhou, setFalhou] = useState(false)
  const [livroId, setLivroId] = useState(livros[0]?.id ?? '')
  const livro = livros.find(l => l.id === livroId)
  const caps = livro?.capitulos.filter(c => textoDe(c.html).trim()) ?? []
  const [capId, setCapId] = useState('')
  const [titulo, setTitulo] = useState('')
  const [texto, setTexto] = useState('')
  const n = contar(texto)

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

  return (
    <Modal titulo="Publicar um trecho" onClose={onClose} largo>
      <form onSubmit={async e => {
        e.preventDefault()
        if (!livro || !texto.trim() || n > MAX_PALAVRAS || enviando) return
        setEnviando(true); setFalhou(false)
        const ok = await pedir('publicar', { titulo: titulo.trim() || 'Sem título', texto: texto.trim(), livro: livro.titulo, capitulo: livro.capitulos.find(c => c.id === capId)?.titulo ?? '', ...(noAr ? {} : { autorDoLivro: livro.autor }) })
        setEnviando(false)
        if (ok) onClose(); else setFalhou(true)
      }}>
        <div className="duas">
          <label>Livro<select value={livroId} onChange={e => { setLivroId(e.target.value); setCapId(''); setTexto('') }}>{livros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}</select></label>
          <label>Capítulo<select value={capId} onChange={e => escolher(e.target.value)}><option value="">Escolha de onde vem o trecho…</option>{caps.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
        </div>
        <label>Título da publicação<input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex.: A noite do clarão" /></label>
        <label>Trecho<textarea rows={12} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escolha um capítulo para trazer o começo dele, ou cole aqui o trecho que quer compartilhar." /></label>
        <p className={'dica' + (n > MAX_PALAVRAS ? ' perigo' : '')}>{n.toLocaleString('pt-BR')} de até {MAX_PALAVRAS.toLocaleString('pt-BR')} palavras. O campo é uma cópia: editar aqui não altera o manuscrito.</p>
        <div className="aviso">{noAr ? 'Ao publicar, este trecho (título, texto, nome do livro e do capítulo) é enviado ao serviço do Entretramas e fica visível para quem tem conta no Entretramas. Você pode retirá-lo quando quiser.' : 'Prévia local: o trecho fica guardado só neste navegador e ninguém mais vê.'}</div>
        {falhou && <div className="aviso erro" role="alert">Não foi possível publicar agora. O trecho continua aqui: tente de novo em instantes.</div>}
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={!texto.trim() || n > MAX_PALAVRAS || enviando}>{enviando ? 'Publicando…' : 'Publicar'}</button></div>
      </form>
    </Modal>
  )
}

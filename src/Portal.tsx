import { useState } from 'react'
import { uid, useApp } from './store'
import { textoDe } from './analise'
import type { Portal as TPortal } from './types'
import { Modal } from './ui'

const MAX_PALAVRAS = 1500
const contar = (t: string) => t.split(/\s+/).filter(Boolean).length
const quando = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })

/** Selos: conquistas simples, calculadas a partir do que o autor já publicou. */
const SELOS: { nome: string; como: string; tem(p: TPortal): boolean }[] = [
  { nome: 'Primeira página', como: 'Publique o primeiro trecho', tem: p => p.trechos.length >= 1 },
  { nome: 'Contador de histórias', como: 'Publique 5 trechos', tem: p => p.trechos.length >= 5 },
  { nome: 'Fôlego longo', como: 'Publique um trecho com mais de 1.000 palavras', tem: p => p.trechos.some(t => contar(t.texto) > 1000) },
  { nome: 'Constância', como: 'Publique em 3 dias diferentes', tem: p => new Set(p.trechos.map(t => new Date(t.criadoEm).toDateString())).size >= 3 },
  { nome: 'Primeiro brilho', como: 'Receba um brilho', tem: p => p.trechos.some(t => t.brilho) },
  { nome: 'Boa conversa', como: 'Reúna 3 comentários', tem: p => p.trechos.reduce((n, t) => n + t.comentarios.length, 0) >= 3 },
]

// Portal do Escritor, em prévia local: o fluxo inteiro (publicar, comentar, brilhar, selos) funciona,
// mas nada sai deste navegador. A versão com outros leitores depende de um serviço em nuvem.
export default function Portal() {
  const { livros, portal, setPortal } = useApp()
  const [novo, setNovo] = useState(false)
  const [aberto, setAberto] = useState<string | null>(null)
  const [fala, setFala] = useState<Record<string, string>>({})
  const [excluir, setExcluir] = useState<string | null>(null)
  const nome = portal.pseudonimo.trim() || 'Você'
  const alvo = portal.trechos.find(t => t.id === excluir)

  return (
    <section className="pagina portal">
      <div className="cabecalho">
        <div>
          <h1>Portal do Escritor</h1>
          <p className="sub">Compartilhe trechos do que está escrevendo, receba comentários e brilhos e colecione selos.</p>
        </div>
        <div className="acoes"><button className="primario" disabled={!livros.length} onClick={() => setNovo(true)}>Publicar um trecho</button></div>
      </div>
      <div className="aviso"><strong>Prévia local.</strong> O Portal ainda não está ligado à internet: o que você publica aqui fica guardado só neste navegador e ninguém mais vê. Os comentários e brilhos, por enquanto, são os seus. Use para experimentar como vai funcionar.</div>

      <section className="bloco">
        <h3>Seu perfil</h3>
        <div className="perfil">
          <label>Nome de autor(a)<input value={portal.pseudonimo} placeholder="Como você assina" onChange={e => setPortal(p => { p.pseudonimo = e.target.value })} /></label>
          <label>Sobre você<input value={portal.bio} placeholder="Uma linha: o que você escreve" onChange={e => setPortal(p => { p.bio = e.target.value })} /></label>
        </div>
        <div className="selos">
          {SELOS.map(s => { const tem = s.tem(portal); return <span key={s.nome} className={'selo-portal' + (tem ? '' : ' falta')} title={tem ? 'Selo conquistado' : s.como}>{tem ? '✦ ' : ''}{s.nome}</span> })}
        </div>
        <p className="dica">{SELOS.filter(s => s.tem(portal)).length} de {SELOS.length} selos. Passe o mouse sobre um selo apagado para ver como conquistá-lo.</p>
      </section>

      {!portal.trechos.length && <blockquote className="epigrafe">“Um trecho de cada vez.”<cite>{livros.length ? 'Escolha uma cena de que você gosta e publique o primeiro trecho.' : 'Crie ou importe um livro na Biblioteca para ter de onde tirar o primeiro trecho.'}</cite></blockquote>}
      {portal.trechos.map(t => {
        const inteiro = aberto === t.id
        return (
          <article key={t.id} className="trecho-pub">
            <h3>{t.titulo}</h3>
            <p className="origem">{t.autor} · de “{t.livro}”{t.capitulo && `, ${t.capitulo}`} · {quando(t.criadoEm)} · {contar(t.texto).toLocaleString('pt-BR')} palavras</p>
            <div className={'leitura' + (inteiro ? ' inteiro' : '')}>{inteiro || t.texto.length < 900 ? t.texto : t.texto.slice(0, 900).replace(/\s+\S*$/, '') + '…'}</div>
            <div className="acoes-pub">
              {t.texto.length >= 900 && <button className="link" onClick={() => setAberto(inteiro ? null : t.id)}>{inteiro ? 'Recolher' : 'Ler o trecho inteiro'}</button>}
              <button className={'brilho' + (t.brilho ? ' ativo' : '')} aria-pressed={t.brilho} onClick={() => setPortal(p => { const x = p.trechos.find(y => y.id === t.id)!; x.brilho = !x.brilho })}>✦ {t.brilho ? 'Brilhou' : 'Dar brilho'} · {t.brilho ? 1 : 0}</button>
              <span className="dica">{t.comentarios.length} {t.comentarios.length === 1 ? 'comentário' : 'comentários'}</span>
              <button className="link perigo" style={{ marginLeft: 'auto' }} onClick={() => setExcluir(t.id)}>Retirar do Portal</button>
            </div>
            {t.comentarios.map(c => <div key={c.id} className="comentario"><strong>{c.autor}</strong><small>{quando(c.criadoEm)}</small><div>{c.texto}</div></div>)}
            <form className="comentar" onSubmit={e => { e.preventDefault(); const texto = (fala[t.id] ?? '').trim(); if (!texto) return; setPortal(p => { p.trechos.find(y => y.id === t.id)!.comentarios.push({ id: uid(), autor: nome, texto, criadoEm: Date.now() }) }); setFala({ ...fala, [t.id]: '' }) }}>
              <input value={fala[t.id] ?? ''} placeholder="Escreva um comentário" aria-label={`Comentar “${t.titulo}”`} maxLength={600} onChange={e => setFala({ ...fala, [t.id]: e.target.value })} />
              <button disabled={!(fala[t.id] ?? '').trim()}>Comentar</button>
            </form>
          </article>
        )
      })}

      {novo && <Publicar onClose={() => setNovo(false)} />}
      {alvo && (
        <Modal titulo="Retirar do Portal" onClose={() => setExcluir(null)}>
          <p>Retirar <strong>{alvo.titulo}</strong> do Portal, com os comentários dele? O texto continua intacto no seu manuscrito.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { setPortal(p => { p.trechos = p.trechos.filter(t => t.id !== alvo.id) }); setExcluir(null) }}>Retirar</button></div>
        </Modal>
      )}
    </section>
  )
}

function Publicar({ onClose }: { onClose(): void }) {
  const { livros, portal, setPortal } = useApp()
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
      <form onSubmit={e => {
        e.preventDefault()
        if (!livro || !texto.trim() || n > MAX_PALAVRAS) return
        setPortal(p => { p.trechos.unshift({ id: uid(), titulo: titulo.trim() || 'Sem título', texto: texto.trim(), livro: livro.titulo, capitulo: livro.capitulos.find(c => c.id === capId)?.titulo ?? '', autor: portal.pseudonimo.trim() || livro.autor || 'Autor(a)', criadoEm: Date.now(), brilho: false, comentarios: [] }) })
        onClose()
      }}>
        <div className="duas">
          <label>Livro<select value={livroId} onChange={e => { setLivroId(e.target.value); setCapId(''); setTexto('') }}>{livros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}</select></label>
          <label>Capítulo<select value={capId} onChange={e => escolher(e.target.value)}><option value="">Escolha de onde vem o trecho…</option>{caps.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
        </div>
        <label>Título da publicação<input value={titulo} onChange={e => setTitulo(e.target.value)} placeholder="Ex.: A noite do clarão" /></label>
        <label>Trecho<textarea rows={12} value={texto} onChange={e => setTexto(e.target.value)} placeholder="Escolha um capítulo para trazer o começo dele, ou cole aqui o trecho que quer compartilhar." /></label>
        <p className={'dica' + (n > MAX_PALAVRAS ? ' perigo' : '')}>{n.toLocaleString('pt-BR')} de até {MAX_PALAVRAS.toLocaleString('pt-BR')} palavras. O campo é uma cópia: editar aqui não altera o manuscrito.</p>
        <div className="aviso">Prévia local: o trecho fica guardado só neste navegador e ninguém mais vê.</div>
        <div className="rodape"><button type="button" onClick={onClose}>Cancelar</button><button className="primario" disabled={!texto.trim() || n > MAX_PALAVRAS}>Publicar</button></div>
      </form>
    </Modal>
  )
}

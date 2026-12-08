import { useState } from 'react'
import type { Cena, Livro } from './types'
import { uid, useApp } from './store'
import { arquivoSeguro, baixar, confirmar, Retrato, useImagem } from './ui'

const VISOES = ['Mural', 'Roteiro', 'Linha do tempo', 'Mapa de relações'] as const

export default function Enredo({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [visao, setVisao] = useState<(typeof VISOES)[number]>('Mural')
  const personagens = livro.fichas.filter(f => f.tipo === 'personagem')
  const mudar = (id: string, fn: (c: Cena) => void) => editarLivro(livro.id, l => { const c = l.cenas.find(x => x.id === id); if (c) fn(c) })
  const mover = (i: number, d: number) => editarLivro(livro.id, l => { const [c] = l.cenas.splice(i, 1); l.cenas.splice(i + d, 0, c) })

  return (
    <div className="conteudo solto">
      <div className="secao-topo">
        <div className="chips">{VISOES.map(v => <button key={v} className={v === visao ? 'ativo' : ''} aria-pressed={v === visao} onClick={() => setVisao(v)}>{v}</button>)}</div>
        {editavel && visao !== 'Mapa de relações' && <button className="primario" onClick={() => { editarLivro(livro.id, l => { l.cenas.push({ id: uid(), titulo: 'Nova cena', resumo: '', tipo: 'cena', quando: '', personagens: [] }) }); setVisao('Mural') }}>+ Cartão de cena</button>}
      </div>

      {visao === 'Mural' && !livro.cenas.length && <p className="dica">Crie cartões para as cenas e viradas da história. A ordem dos cartões é a ordem da linha do tempo.</p>}
      {visao === 'Mural' && (
        <div className="mural">
          {livro.cenas.map((c, i) => (
            <article key={c.id} className={'cartao ' + c.tipo}>
              <input className="titulo-cartao" value={c.titulo} disabled={!editavel} aria-label="Título da cena" onChange={e => mudar(c.id, x => { x.titulo = e.target.value })} />
              <textarea rows={3} value={c.resumo} disabled={!editavel} placeholder="O que acontece?" aria-label="O que acontece na cena" onChange={e => mudar(c.id, x => { x.resumo = e.target.value })} />
              <div className="duas">
                <select value={c.tipo} disabled={!editavel} aria-label="Tipo" onChange={e => mudar(c.id, x => { x.tipo = e.target.value as Cena['tipo'] })}><option value="cena">Cena</option><option value="virada">Virada</option></select>
                <input value={c.quando} disabled={!editavel} placeholder="Quando (ex.: Ano 3)" aria-label="Quando" onChange={e => mudar(c.id, x => { x.quando = e.target.value })} />
              </div>
              <select value={c.capituloId ?? ''} disabled={!editavel} aria-label="Capítulo" onChange={e => mudar(c.id, x => { x.capituloId = e.target.value || undefined })}>
                <option value="">Sem capítulo</option>{livro.capitulos.map(k => <option key={k.id} value={k.id}>{k.titulo}</option>)}
              </select>
              <div className="chips pequenos">
                {personagens.map(p => (
                  <button key={p.id} disabled={!editavel} className={c.personagens.includes(p.id) ? 'ativo' : ''} aria-pressed={c.personagens.includes(p.id)} onClick={() => mudar(c.id, x => { x.personagens = x.personagens.includes(p.id) ? x.personagens.filter(y => y !== p.id) : [...x.personagens, p.id] })}>{p.nome}</button>
                ))}
              </div>
              {editavel && (
                <span className="mini">
                  <button disabled={i === 0} onClick={() => mover(i, -1)} title="Antes">←</button>
                  <button disabled={i === livro.cenas.length - 1} onClick={() => mover(i, 1)} title="Depois">→</button>
                  <button title="Excluir cartão" onClick={async () => { if (await confirmar(`Excluir o cartão “${c.titulo}”?`)) editarLivro(livro.id, l => { l.cenas = l.cenas.filter(x => x.id !== c.id); l.imagens.forEach(im => { if (im.cenaId === c.id) delete im.cenaId }) }) }}>×</button>
                </span>
              )}
            </article>
          ))}
        </div>
      )}

      {visao === 'Roteiro' && (() => {
        // o roteiro segue a ordem dos capítulos do livro; dentro de cada um, a ordem dos cartões
        const grupos = [...livro.capitulos.filter(k => !k.avulsa).map(k => ({ titulo: k.titulo, cenas: livro.cenas.filter(c => c.capituloId === k.id) })), { titulo: 'Sem capítulo', cenas: livro.cenas.filter(c => !livro.capitulos.some(k => k.id === c.capituloId && !k.avulsa)) }].filter(g => g.cenas.length)
        const elenco = (c: Cena) => c.personagens.map(id => personagens.find(p => p.id === id)?.nome).filter(Boolean).join(', ')
        const NL = String.fromCharCode(10)
        const texto = () => [`ROTEIRO — ${livro.titulo}`, '', ...grupos.flatMap(g => [g.titulo.toUpperCase(), ...g.cenas.flatMap((c, i) => [`  ${i + 1}. ${c.titulo}${c.tipo === 'virada' ? ' [virada]' : ''}${c.quando ? ` (${c.quando})` : ''}`, ...(c.resumo ? c.resumo.split(NL).map(x => '     ' + x) : []), ...(elenco(c) ? [`     Com: ${elenco(c)}`] : [])]), ''])].join(NL)
        return (
          <div className="roteiro">
            {!grupos.length ? <p className="dica">O roteiro é montado a partir dos cartões do mural, agrupados pelo capítulo de cada um.</p> : <div className="acoes"><button onClick={() => baixar(new Blob([texto()], { type: 'text/plain;charset=utf-8' }), `${arquivoSeguro(livro.titulo)}_roteiro.txt`)}>Baixar roteiro (.txt)</button></div>}
            {grupos.map(g => (
              <section key={g.titulo}>
                <h3>{g.titulo}</h3>
                <ol>
                  {g.cenas.map(c => (
                    <li key={c.id}>
                      <strong>{c.titulo}</strong>{c.tipo === 'virada' && <span className="etiqueta criativa">Virada</span>}{c.quando && <small> · {c.quando}</small>}
                      {c.resumo && <p>{c.resumo}</p>}
                      {elenco(c) && <p className="dica">Com: {elenco(c)}</p>}
                    </li>
                  ))}
                </ol>
              </section>
            ))}
          </div>
        )
      })()}

      {visao === 'Linha do tempo' && (
        <ol className="tempo">
          {!livro.cenas.length && <p className="dica">A linha do tempo é montada a partir dos cartões do mural.</p>}
          {livro.cenas.map(c => (
            <li key={c.id} className={c.tipo}>
              <div className="quando">{c.quando || '—'}</div>
              <div>
                <strong>{c.titulo}</strong>{c.tipo === 'virada' && <span className="etiqueta criativa">Virada</span>}
                {c.capituloId && <small> · {livro.capitulos.find(k => k.id === c.capituloId)?.titulo}</small>}
                {c.resumo && <p>{c.resumo}</p>}
                <div className="elenco">
                  {c.personagens.map(pid => {
                    const p = personagens.find(x => x.id === pid)
                    if (!p) return null
                    // evolução visual: usa a imagem vinculada a esta cena, se houver; senão o retrato oficial
                    const versao = livro.imagens.find(im => im.fichaId === pid && im.cenaId === c.id)
                    return <span key={pid} title={versao?.fase}><Retrato id={versao?.id ?? p.retratoId} nome={p.nome} tam={56} /><small>{p.nome}{versao?.fase && <em> · {versao.fase}</em>}</small></span>
                  })}
                </div>
              </div>
            </li>
          ))}
        </ol>
      )}

      {visao === 'Mapa de relações' && <Relacoes livro={livro} editavel={editavel} />}
    </div>
  )
}

function Relacoes({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const editarLivro = useApp(s => s.editarLivro)
  const ps = livro.fichas.filter(f => f.tipo === 'personagem')
  const [nova, setNova] = useState({ a: '', b: '', rotulo: '' })
  const T = 560, R = 200
  const pos = new Map(ps.map((p, i) => { const ang = (i / Math.max(1, ps.length)) * Math.PI * 2 - Math.PI / 2; return [p.id, { x: T / 2 + Math.cos(ang) * R, y: T / 2 + Math.sin(ang) * R }] }))
  if (ps.length < 2) return <p className="dica">Crie pelo menos dois personagens na aba Universo para montar o mapa de relações.</p>
  return (
    <div className="relacoes">
      <svg viewBox={`0 0 ${T} ${T}`} role="img" aria-label="Mapa de relações entre personagens">
        {livro.relacoes.map(r => {
          const a = pos.get(r.a), b = pos.get(r.b)
          if (!a || !b) return null
          return <g key={r.id}><line x1={a.x} y1={a.y} x2={b.x} y2={b.y} /><text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 4} textAnchor="middle">{r.rotulo}</text></g>
        })}
        {ps.map(p => { const q = pos.get(p.id)!; return <No key={p.id} x={q.x} y={q.y} nome={p.nome} img={p.retratoId} /> })}
      </svg>
      <div className="lista-rel">
        <h4>Relações</h4>
        {livro.relacoes.map(r => (
          <p key={r.id}>{ps.find(p => p.id === r.a)?.nome} — <em>{r.rotulo}</em> — {ps.find(p => p.id === r.b)?.nome} {editavel && <button className="icone" title="Remover relação" onClick={() => editarLivro(livro.id, l => { l.relacoes = l.relacoes.filter(x => x.id !== r.id) })}>×</button>}</p>
        ))}
        {editavel && (
          <form onSubmit={e => { e.preventDefault(); if (nova.a && nova.b && nova.a !== nova.b && nova.rotulo.trim()) { editarLivro(livro.id, l => { l.relacoes.push({ id: uid(), ...nova }) }); setNova({ a: '', b: '', rotulo: '' }) } }}>
            <select value={nova.a} aria-label="Personagem" onChange={e => setNova({ ...nova, a: e.target.value })}><option value="">Personagem…</option>{ps.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
            <input value={nova.rotulo} placeholder="relação (ex.: irmã de)" aria-label="Relação" onChange={e => setNova({ ...nova, rotulo: e.target.value })} />
            <select value={nova.b} aria-label="Outro personagem" onChange={e => setNova({ ...nova, b: e.target.value })}><option value="">Personagem…</option>{ps.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
            <button className="primario">Adicionar</button>
          </form>
        )}
      </div>
    </div>
  )
}

function No({ x, y, nome, img }: { x: number; y: number; nome: string; img?: string }) {
  const src = useImagem(img)
  const id = 'clip' + Math.round(x) + '_' + Math.round(y)
  return (
    <g>
      <clipPath id={id}><circle cx={x} cy={y} r={34} /></clipPath>
      <circle cx={x} cy={y} r={36} className="no" />
      {src ? <image href={src} x={x - 34} y={y - 34} width={68} height={68} preserveAspectRatio="xMidYMin slice" clipPath={`url(#${id})`} /> : <text x={x} y={y + 8} textAnchor="middle" className="inicial">{nome[0]?.toUpperCase()}</text>}
      <text x={x} y={y + 54} textAnchor="middle" className="rotulo-no">{nome}</text>
    </g>
  )
}

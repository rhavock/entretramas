import { useState } from 'react'
import type { Cena, Livro } from './types'
import { uid, useApp } from './store'
import { arquivoSeguro, baixar, confirmar, Retrato } from './ui'

const VISOES = ['Mural', 'Roteiro', 'Linha do tempo'] as const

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
        {editavel && <button className="primario" onClick={() => { editarLivro(livro.id, l => { l.cenas.push({ id: uid(), titulo: 'Nova cena', resumo: '', tipo: 'cena', quando: '', personagens: [] }) }); setVisao('Mural') }}>+ Cartão de cena</button>}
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

    </div>
  )
}

import { useLayoutEffect, useRef, useState } from 'react'
import type { Cena, Livro } from './types'
import { uid, useApp } from './store'
import { confirmar, Retrato } from './ui'
import Roteiro from './Roteiro'

const VISOES = ['Mural', 'Roteiro', 'Linha do tempo'] as const

export default function Enredo({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [visao, setVisao] = useState<(typeof VISOES)[number]>('Mural')
  const personagens = livro.fichas.filter(f => f.tipo === 'personagem')
  const mudar = (id: string, fn: (c: Cena) => void) => editarLivro(livro.id, l => { const c = l.cenas.find(x => x.id === id); if (c) fn(c) })
  // ----- cartões conectados: setas entre as cenas que levam umas às outras -----
  const mural = useRef<HTMLDivElement>(null)
  const [setas, setSetas] = useState<{ d: string; de: string; para: string }[]>([])
  const [foco, setFoco] = useState('')
  const ligas = livro.cenas.flatMap(c => (c.leva ?? []).filter(p => livro.cenas.some(x => x.id === p)).map(p => c.id + '>' + p)).join()
  useLayoutEffect(() => {
    const el = mural.current
    if (!el || visao !== 'Mural') return
    const medir = () => {
      const base = el.getBoundingClientRect(), caixa = (id: string) => el.querySelector<HTMLElement>(`[data-cena="${id}"]`)?.getBoundingClientRect()
      const novas: typeof setas = []
      for (const par of ligas ? ligas.split(',') : []) {
        const [de, para] = par.split('>'), a = caixa(de), b = caixa(para)
        if (!a || !b) continue
        const mesmaLinha = Math.abs(a.top - b.top) < a.height / 2
        // na mesma fileira a seta sai pelo lado; entre fileiras, por baixo ou por cima
        const [x1, y1, x2, y2] = mesmaLinha
          ? (b.left > a.left ? [a.right, a.top + a.height / 2, b.left, b.top + b.height / 2] : [a.left, a.top + a.height / 2, b.right, b.top + b.height / 2])
          : (b.top > a.top ? [a.left + a.width / 2, a.bottom, b.left + b.width / 2, b.top] : [a.left + a.width / 2, a.top, b.left + b.width / 2, b.bottom])
        const X1 = x1 - base.left, Y1 = y1 - base.top, X2 = x2 - base.left, Y2 = y2 - base.top
        const adjacente = mesmaLinha && Math.abs(X2 - X1) < 60
        const d = mesmaLinha
          ? (adjacente ? `M${X1},${Y1} L${X2},${Y2}` : `M${X1},${Y1} C${X1 + (X2 > X1 ? 40 : -40)},${Y1 - 70} ${X2 + (X2 > X1 ? -40 : 40)},${Y2 - 70} ${X2},${Y2}`)
          : `M${X1},${Y1} C${X1},${Y1 + (Y2 > Y1 ? 46 : -46)} ${X2},${Y2 + (Y2 > Y1 ? -46 : 46)} ${X2},${Y2}`
        novas.push({ d, de, para })
      }
      setSetas(s => (JSON.stringify(s) === JSON.stringify(novas) ? s : novas))
    }
    medir()
    const ro = new ResizeObserver(medir)
    ro.observe(el); el.querySelectorAll('[data-cena]').forEach(c => ro.observe(c))
    return () => ro.disconnect()
  }, [ligas, visao, livro.cenas.length, livro.cenas.map(c => c.id).join()])
  const irPara = (id: string) => { const el = mural.current?.querySelector<HTMLElement>(`[data-cena="${id}"]`); el?.scrollIntoView({ behavior: 'smooth', block: 'center' }); setFoco(id); setTimeout(() => setFoco(f => (f === id ? '' : f)), 1800) }
  const mover = (i: number, d: number) => editarLivro(livro.id, l => { const [c] = l.cenas.splice(i, 1); l.cenas.splice(i + d, 0, c) })

  return (
    <div className="conteudo solto">
      <div className="secao-topo">
        <div className="chips">{VISOES.map(v => <button key={v} className={v === visao ? 'ativo' : ''} aria-pressed={v === visao} onClick={() => setVisao(v)}>{v}</button>)}</div>
        {editavel && <button className="primario" onClick={() => { editarLivro(livro.id, l => { l.cenas.push({ id: uid(), titulo: 'Nova cena', resumo: '', tipo: 'cena', quando: '', personagens: [] }) }); setVisao('Mural') }}>+ Cartão de cena</button>}
      </div>

      {visao === 'Mural' && !livro.cenas.length && <p className="dica">Crie cartões para as cenas e viradas da história. A ordem dos cartões é a ordem da linha do tempo, e em “Leva a…” você liga um cartão ao que ele provoca.</p>}
      {visao === 'Mural' && (
        <div className="mural" ref={mural}>
          <svg className="mural-setas" aria-hidden="true">
            <defs><marker id="ponta-seta" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0,0 L10,5 L0,10 z" /></marker></defs>
            {setas.map(s => <path key={s.de + s.para} d={s.d} className={foco && (s.de === foco || s.para === foco) ? 'viva' : ''} markerEnd="url(#ponta-seta)" />)}
          </svg>
          {livro.cenas.map((c, i) => { const leva = (c.leva ?? []).filter(p => livro.cenas.some(x => x.id === p)), vem = livro.cenas.filter(x => x.leva?.includes(c.id)); return (
            <article key={c.id} data-cena={c.id} className={'cartao ' + c.tipo + (foco === c.id ? ' em-foco' : '')} onMouseEnter={() => setFoco(c.id)} onMouseLeave={() => setFoco(f => (f === c.id ? '' : f))}>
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
              <div className="ligas">
                {vem.length > 0 && <p><span>Vem de</span>{vem.map(x => <button key={x.id} className="link" onClick={() => irPara(x.id)}>{x.titulo || 'Cena sem título'}</button>)}</p>}
                {leva.length > 0 && <p><span>Leva a</span>{leva.map(p => { const x = livro.cenas.find(y => y.id === p)!; return <span key={p} className="liga"><button className="link" onClick={() => irPara(p)}>{x.titulo || 'Cena sem título'}</button>{editavel && <button aria-label={`Desfazer a ligação com ${x.titulo}`} title="Desfazer a ligação" onClick={() => mudar(c.id, y => { y.leva = y.leva?.filter(z => z !== p); if (!y.leva?.length) delete y.leva })}>×</button>}</span> })}</p>}
                {editavel && livro.cenas.length > 1 && (
                  <select value="" aria-label="Ligar este cartão a outro" onChange={e => { const p = e.target.value; if (p) mudar(c.id, y => { y.leva = [...(y.leva ?? []).filter(z => z !== p), p] }) }}>
                    <option value="">Leva a… (ligar a outro cartão)</option>
                    {livro.cenas.filter(x => x.id !== c.id && !leva.includes(x.id)).map(x => <option key={x.id} value={x.id}>{x.titulo || 'Cena sem título'}</option>)}
                  </select>
                )}
              </div>
              {editavel && (
                <span className="mini">
                  <button disabled={i === 0} onClick={() => mover(i, -1)} title="Antes">←</button>
                  <button disabled={i === livro.cenas.length - 1} onClick={() => mover(i, 1)} title="Depois">→</button>
                  <button title="Excluir cartão" onClick={async () => { if (await confirmar(`Excluir o cartão “${c.titulo}”?`)) editarLivro(livro.id, l => { l.cenas = l.cenas.filter(x => x.id !== c.id); l.cenas.forEach(x => { if (x.leva) { x.leva = x.leva.filter(z => z !== c.id); if (!x.leva.length) delete x.leva } }); l.imagens.forEach(im => { if (im.cenaId === c.id) delete im.cenaId }) }) }}>×</button>
                </span>
              )}
            </article>
          ) })}
        </div>
      )}

      {visao === 'Roteiro' && <Roteiro livro={livro} editavel={editavel} />}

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

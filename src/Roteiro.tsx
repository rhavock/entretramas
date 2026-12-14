// Roteiro de cenas: as cenas do mural na ordem dos capítulos, com o planejamento de cada uma
// (estado, ponto de vista, lugar, objetivo, conflito e desfecho). É a mesma lista do mural e da linha do tempo.
import { useState } from 'react'
import type { Cena, EstadoCena, Livro } from './types'
import { uid, useApp } from './store'
import { arquivoSeguro, baixar, confirmar } from './ui'

const ESTADOS: Record<EstadoCena, string> = { ideia: 'Ideia', planejada: 'Planejada', escrita: 'Escrita', revisada: 'Revisada' }
const ORDEM = Object.keys(ESTADOS) as EstadoCena[]
const estadoDe = (c: Cena): EstadoCena => c.estado ?? 'ideia'

export default function Roteiro({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [aberta, setAberta] = useState<string | null>(null)
  const [filtro, setFiltro] = useState<EstadoCena | ''>('')
  const [quem, setQuem] = useState('')
  const personagens = livro.fichas.filter(f => f.tipo === 'personagem'), lugares = livro.fichas.filter(f => f.tipo === 'lugar')
  const nome = (id?: string) => livro.fichas.find(f => f.id === id)?.nome ?? ''
  const capitulos = livro.capitulos.filter(k => !k.avulsa)
  const noCap = (c: Cena) => (capitulos.some(k => k.id === c.capituloId) ? c.capituloId! : '')
  const mudar = (id: string, fn: (c: Cena) => void) => editarLivro(livro.id, l => { const c = l.cenas.find(x => x.id === id); if (c) fn(c) })
  const passa = (c: Cena) => (!filtro || estadoDe(c) === filtro) && (!quem || c.pov === quem || c.personagens.includes(quem))
  // o roteiro segue a ordem dos capítulos do livro; dentro de cada um, a ordem dos cartões do mural
  const grupos = [...capitulos.map(k => ({ id: k.id, titulo: k.titulo })), { id: '', titulo: 'Sem capítulo' }].map(g => ({ ...g, cenas: livro.cenas.filter(c => noCap(c) === g.id) }))
  const numero = new Map(grupos.flatMap(g => g.cenas).map((c, i) => [c.id, i + 1]))
  const total = livro.cenas.length, conta = (e: EstadoCena) => livro.cenas.filter(c => estadoDe(c) === e).length
  // sobe ou desce dentro do capítulo: troca de lugar com a cena vizinha do mesmo grupo
  const mover = (c: Cena, d: number) => editarLivro(livro.id, l => {
    const doGrupo = l.cenas.map((x, i) => ({ x, i })).filter(({ x }) => noCap(x) === noCap(c)), k = doGrupo.findIndex(({ x }) => x.id === c.id), outro = doGrupo[k + d]
    if (k < 0 || !outro) return
    const a = doGrupo[k].i, b = outro.i; [l.cenas[a], l.cenas[b]] = [l.cenas[b], l.cenas[a]]
  })
  const nova = (capituloId: string) => { const id = uid(); editarLivro(livro.id, l => { l.cenas.push({ id, titulo: 'Nova cena', resumo: '', tipo: 'cena', quando: '', personagens: [], capituloId: capituloId || undefined, estado: 'ideia' }) }); setAberta(id); setFiltro(''); setQuem('') }
  const NL = String.fromCharCode(10)
  const texto = () => [`ROTEIRO DE CENAS — ${livro.titulo}`, `${total} ${total === 1 ? 'cena' : 'cenas'}: ${ORDEM.map(e => `${conta(e)} ${ESTADOS[e].toLowerCase()}`).join(', ')}`, '', ...grupos.filter(g => g.cenas.length).flatMap(g => [g.titulo.toUpperCase(), ...g.cenas.flatMap(c => {
    const linha = (r: string, v?: string) => (v?.trim() ? v.trim().split(NL).map((x, i) => '     ' + (i ? ' '.repeat(r.length + 2) : r + ': ') + x) : [])
    const elenco = c.personagens.map(nome).filter(Boolean).join(', ')
    return [`  ${numero.get(c.id)}. ${c.titulo}${c.tipo === 'virada' ? ' [virada]' : ''} [${ESTADOS[estadoDe(c)].toLowerCase()}]`, ...linha('Quando', c.quando), ...linha('Onde', nome(c.lugarId)), ...linha('Ponto de vista', nome(c.pov)), ...linha('Com', elenco), ...linha('O que acontece', c.resumo), ...linha('Objetivo', c.objetivo), ...linha('Conflito', c.conflito), ...linha('Desfecho', c.desfecho), '']
  })])].join(NL)

  return (
    <div className="roteiro">
      <div className="roteiro-topo">
        <div className="roteiro-conta" aria-label="Andamento das cenas">
          <strong>{total} {total === 1 ? 'cena' : 'cenas'}</strong>
          {total > 0 && <span className="roteiro-barra" role="img" aria-label={ORDEM.map(e => `${conta(e)} ${ESTADOS[e].toLowerCase()}`).join(', ')}>{ORDEM.map(e => conta(e) > 0 && <i key={e} className={e} style={{ flexGrow: conta(e) }} title={`${conta(e)} ${ESTADOS[e].toLowerCase()}`} />)}</span>}
        </div>
        <div className="chips pequenos">
          <button className={!filtro ? 'ativo' : ''} aria-pressed={!filtro} onClick={() => setFiltro('')}>Todas</button>
          {ORDEM.map(e => <button key={e} className={filtro === e ? 'ativo' : ''} aria-pressed={filtro === e} onClick={() => setFiltro(e)}>{ESTADOS[e]} ({conta(e)})</button>)}
        </div>
        {personagens.length > 0 && <select value={quem} aria-label="Só as cenas de um personagem" onChange={e => setQuem(e.target.value)}><option value="">Todos os personagens</option>{personagens.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>}
        {total > 0 && <button onClick={() => baixar(new Blob([texto()], { type: 'text/plain;charset=utf-8' }), `${arquivoSeguro(livro.titulo)}_roteiro.txt`)}>Baixar roteiro (.txt)</button>}
      </div>
      {!total && <p className="dica">Planeje o livro cena por cena: crie as cenas dentro de cada capítulo e anote o que acontece, pelo olhar de quem, onde, o objetivo, o conflito e o desfecho. São as mesmas cenas do mural e da linha do tempo.</p>}
      {grupos.map(g => {
        const visiveis = g.cenas.filter(passa)
        if (!g.id && !g.cenas.length) return null
        if ((filtro || quem) && !visiveis.length) return null
        return (
          <section key={g.id || 'sem'}>
            <h3>{g.titulo}<small>{g.cenas.length ? `${g.cenas.length} ${g.cenas.length === 1 ? 'cena' : 'cenas'}` : 'sem cenas'}</small></h3>
            <ul className="roteiro-cenas">
              {visiveis.map(c => {
                const k = g.cenas.indexOf(c), ab = aberta === c.id
                return (
                  <li key={c.id} className={(ab ? 'aberta ' : '') + estadoDe(c)}>
                    <div className="roteiro-linha">
                      <span className="num">{numero.get(c.id)}</span>
                      <input className="titulo-cartao" value={c.titulo} disabled={!editavel} aria-label="Título da cena" onChange={e => mudar(c.id, x => { x.titulo = e.target.value })} />
                      {c.tipo === 'virada' && <span className="etiqueta criativa">Virada</span>}
                      <select className={'estado ' + estadoDe(c)} value={estadoDe(c)} disabled={!editavel} aria-label="Estado da cena" onChange={e => mudar(c.id, x => { x.estado = e.target.value as EstadoCena })}>{ORDEM.map(e => <option key={e} value={e}>{ESTADOS[e]}</option>)}</select>
                      {editavel && <span className="mini">
                        <button disabled={k === 0} onClick={() => mover(c, -1)} title="Subir no capítulo" aria-label="Subir no capítulo">↑</button>
                        <button disabled={k === g.cenas.length - 1} onClick={() => mover(c, 1)} title="Descer no capítulo" aria-label="Descer no capítulo">↓</button>
                      </span>}
                      <button className="link" aria-expanded={ab} onClick={() => setAberta(ab ? null : c.id)}>{ab ? 'Fechar' : 'Detalhes'}</button>
                    </div>
                    {!ab && (c.resumo || c.pov || c.lugarId || c.quando) && <p className="roteiro-resumo">{[nome(c.pov) && `Olhar de ${nome(c.pov)}`, nome(c.lugarId), c.quando].filter(Boolean).join(' · ')}{c.resumo && <span>{c.resumo}</span>}</p>}
                    {ab && (
                      <div className="roteiro-ficha">
                        <label className="larga">O que acontece<textarea rows={3} value={c.resumo} disabled={!editavel} onChange={e => mudar(c.id, x => { x.resumo = e.target.value })} /></label>
                        <label>Objetivo<textarea rows={2} value={c.objetivo ?? ''} disabled={!editavel} placeholder="O que o personagem quer nesta cena" onChange={e => mudar(c.id, x => { x.objetivo = e.target.value })} /></label>
                        <label>Conflito<textarea rows={2} value={c.conflito ?? ''} disabled={!editavel} placeholder="O que ou quem atrapalha" onChange={e => mudar(c.id, x => { x.conflito = e.target.value })} /></label>
                        <label className="larga">Desfecho<textarea rows={2} value={c.desfecho ?? ''} disabled={!editavel} placeholder="Como termina e o que muda para a próxima cena" onChange={e => mudar(c.id, x => { x.desfecho = e.target.value })} /></label>
                        <label>Ponto de vista<select value={c.pov ?? ''} disabled={!editavel} onChange={e => mudar(c.id, x => { x.pov = e.target.value || undefined })}><option value="">Não definido</option>{personagens.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
                        <label>Lugar<select value={c.lugarId ?? ''} disabled={!editavel} onChange={e => mudar(c.id, x => { x.lugarId = e.target.value || undefined })}><option value="">Não definido</option>{lugares.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select></label>
                        <label>Quando<input value={c.quando} disabled={!editavel} placeholder="ex.: Ano 3, noite" onChange={e => mudar(c.id, x => { x.quando = e.target.value })} /></label>
                        <label>Capítulo<select value={noCap(c)} disabled={!editavel} onChange={e => mudar(c.id, x => { x.capituloId = e.target.value || undefined })}><option value="">Sem capítulo</option>{capitulos.map(k => <option key={k.id} value={k.id}>{k.titulo}</option>)}</select></label>
                        <label>Tipo<select value={c.tipo} disabled={!editavel} onChange={e => mudar(c.id, x => { x.tipo = e.target.value as Cena['tipo'] })}><option value="cena">Cena</option><option value="virada">Virada</option></select></label>
                        {personagens.length > 0 && <div className="larga"><span className="rotulo-grupo">Quem está na cena</span><div className="chips pequenos">{personagens.map(p => <button key={p.id} disabled={!editavel} className={c.personagens.includes(p.id) ? 'ativo' : ''} aria-pressed={c.personagens.includes(p.id)} onClick={() => mudar(c.id, x => { x.personagens = x.personagens.includes(p.id) ? x.personagens.filter(y => y !== p.id) : [...x.personagens, p.id] })}>{p.nome}</button>)}</div></div>}
                        {!personagens.length && !lugares.length && <p className="dica larga">Crie fichas de personagens e lugares na aba Universo para escolher o ponto de vista, o lugar e quem está na cena.</p>}
                        {editavel && <div className="larga"><button className="link perigo" onClick={async () => { if (await confirmar(`Excluir a cena “${c.titulo}”? Ela sai também do mural e da linha do tempo.`)) editarLivro(livro.id, l => { l.cenas = l.cenas.filter(x => x.id !== c.id); l.imagens.forEach(im => { if (im.cenaId === c.id) delete im.cenaId }) }) }}>Excluir cena</button></div>}
                      </div>
                    )}
                  </li>
                )
              })}
            </ul>
            {editavel && !filtro && !quem && <button className="link" onClick={() => nova(g.id)}>+ Cena {g.id ? 'neste capítulo' : 'sem capítulo'}</button>}
          </section>
        )
      })}
      {editavel && !filtro && !quem && !grupos.at(-1)!.cenas.length && <p><button className="link" onClick={() => nova('')}>+ Cena sem capítulo</button></p>}
    </div>
  )
}

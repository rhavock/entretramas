// O relatório da sala: o mapa de atenção (quantos comentários cada capítulo recebeu), as notas e as respostas dos
// questionários, juntos numa página que também sai impressa ou em PDF.
import { useState } from 'react'
import type { SalaAberta } from './beta'
import { avaliavel, GRUPOS_CALOR, mediaDe, nivelDe, type Categoria, type GrupoCalor, type Nivel } from './betaRegras'
import { Barras, Resumo } from './QuestionariosBeta'

const media = (ns: number[]) => mediaDe(ns).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const NIVEIS: Record<Nivel, string> = { nenhum: 'nenhum', poucos: 'poucos', moderados: 'moderados', muitos: 'muitos' }
/** O filtro dos comentários: a categoria única do grupo ou, no das críticas, o grupo inteiro. */
const categoriaDe = (g: GrupoCalor) => { const c = GRUPOS_CALOR[g].categorias; return !c ? '' : c.length === 1 ? c[0] : 'g:' + g }
export interface FiltroDoMapa { cap: string; categoria: string; versao: string }

export default function Relatorio({ d, verComentarios }: { d: SalaAberta; verComentarios(f: FiltroDoMapa): void }) {
  const [grupo, setGrupo] = useState<GrupoCalor>('tudo'), [versao, setVersao] = useState('')
  const serveV = (x: { versao: number }) => !versao || x.versao === +versao
  const cats = GRUPOS_CALOR[grupo].categorias, falas = d.comentarios.filter(serveV), notas = d.notas.filter(serveV)
  const contadas = falas.filter(c => c.cap && (!cats || cats.includes(c.categoria as Categoria)))
  // a ordem é a do livro; o capítulo que saiu da obra continua no mapa enquanto houver o que mostrar dele
  const atuais = d.capitulos.filter(c => avaliavel(c) || falas.some(f => f.cap === c.id)).map(c => ({ id: c.id, titulo: c.titulo, saiu: false }))
  const saidos = [...new Map([...falas, ...notas].filter(x => x.cap && !d.capitulos.some(c => c.id === x.cap)).map(x => [x.cap, x.capTitulo])).entries()].map(([id, titulo]) => ({ id, titulo, saiu: true }))
  const linhas = [...atuais, ...saidos].map(c => ({ ...c, n: contadas.filter(f => f.cap === c.id).length, notas: notas.filter(x => x.cap === c.id).map(x => x.nota) }))
  const max = Math.max(0, ...linhas.map(l => l.n)), daObraToda = falas.filter(c => !c.cap && (!cats || cats.includes(c.categoria as Categoria))).length
  const dentro = d.leitores.filter(l => l.aceitoEm), leram = (cap: string) => dentro.filter(l => l.lidos.includes(cap)).length, podem = (cap: string) => dentro.filter(l => !l.caps || l.caps.includes(cap)).length
  // uma nota por leitor: com todas as versões, vale a da mais nova que ele avaliou
  const daObra = [...new Map(notas.filter(n => !n.cap).sort((a, b) => a.versao - b.versao).map(n => [n.leitor, n.nota])).values()]
  const respondidos = d.questionarios.map(q => ({ q, rs: d.respostas.filter(r => r.questionario === q.id && serveV(r)) })).filter(x => x.rs.length)
  const imprimir = () => { document.body.classList.add('imprime-relatorio'); addEventListener('afterprint', () => document.body.classList.remove('imprime-relatorio'), { once: true }); window.print() }
  return (
    <div className="relatorio">
      <h2 className="so-impresso">{d.sala.titulo}: leitura beta “{d.sala.nome}”</h2>
      <div className="beta-filtros nao-imprime">
        <label>Mostrar<select value={grupo} onChange={e => setGrupo(e.target.value as GrupoCalor)}>{Object.entries(GRUPOS_CALOR).map(([id, g]) => <option key={id} value={id}>{g.nome}</option>)}</select></label>
        {d.versoes.length > 1 && <label>Versão<select value={versao} onChange={e => setVersao(e.target.value)}><option value="">Todas as versões</option>{d.versoes.map(v => <option key={v.n} value={v.n}>Versão {v.n}</option>)}</select></label>}
        <button className="q-imprimir" onClick={imprimir}>Imprimir ou salvar em PDF</button>
      </div>
      <h3>Mapa de atenção narrativa</h3>
      <p className="dica">{GRUPOS_CALOR[grupo].nome} por capítulo{versao ? `, na versão ${versao}` : d.versoes.length > 1 ? ', em todas as versões' : ''}. A cor compara os capítulos entre si.</p>
      <p className="mapa-legenda" aria-hidden="true">{(['poucos', 'moderados', 'muitos'] as const).map(n => <span key={n}><i data-nivel={n} />{n}</span>)}</p>
      <div className="mapa-rolo"><table className="mapa">
        <thead><tr><th scope="col">Capítulo</th><th scope="col">Comentários</th><th scope="col">Nota média</th><th scope="col">Terminaram</th></tr></thead>
        <tbody>{linhas.map(l => { const nivel = nivelDe(l.n, max); return (
          <tr key={l.id}>
            <th scope="row">{l.titulo}{l.saiu && <small> (fora da versão atual)</small>}</th>
            <td>{l.n ? <button className="mapa-barra" title={`Ver ${l.n === 1 ? 'o comentário' : `os ${l.n} comentários`} de “${l.titulo}”`} onClick={() => verComentarios({ cap: l.id, categoria: categoriaDe(grupo), versao })}><i><b data-nivel={nivel} style={{ width: l.n / max * 100 + '%' }} /></i><span><strong>{l.n}</strong> {NIVEIS[nivel]}</span></button> : <span className="dica">nenhum</span>}</td>
            <td data-rotulo="Nota média">{l.notas.length ? <><strong>★ {media(l.notas)}</strong> <small>({l.notas.length} {l.notas.length === 1 ? 'nota' : 'notas'})</small></> : <span className="dica">sem nota</span>}</td>
            <td data-rotulo="Terminaram">{l.saiu ? '–' : `${leram(l.id)} de ${podem(l.id)}`}</td>
          </tr>
        ) })}</tbody>
      </table></div>
      {!!daObraToda && <p>Além destes, {daObraToda === 1 ? '1 comentário fala' : `${daObraToda} comentários falam`} da obra inteira. <button className="link nao-imprime" onClick={() => verComentarios({ cap: '-', categoria: categoriaDe(grupo), versao })}>Ver</button></p>}
      <p className="dica">A quantidade de comentários não determina, isoladamente, a qualidade de um capítulo.</p>

      <h3>Avaliação geral da obra</h3>
      {daObra.length ? <><p><strong className="mapa-media">★ {media(daObra)}</strong> de 5, em {daObra.length} {daObra.length === 1 ? 'avaliação' : 'avaliações'}</p><Barras linhas={[5, 4, 3, 2, 1].map(n => ({ rotulo: n === 1 ? '1 estrela' : `${n} estrelas`, n: daObra.filter(x => x === n).length }))} de={daObra.length} /></> : <p>Ninguém deu nota à obra ainda.</p>}

      <h3>Questionários</h3>
      {respondidos.length ? respondidos.map(({ q, rs }) => <section key={q.id}><h4>{q.titulo} <small className="dica">{q.cap ? `depois de “${q.capTitulo}”` : 'no fim da obra'}</small></h4><ol className="q-resultados">{q.perguntas.map((p, i) => <Resumo key={p.id} {...{ d, i }} q={p} respostas={rs} />)}</ol></section>) : <p>Nenhum questionário respondido ainda.</p>}
    </div>
  )
}

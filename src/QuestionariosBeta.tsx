// Os questionários da sala, do lado do escritor: montar a partir de um modelo ou do zero, abrir, fechar e ler as respostas.
import { useState } from 'react'
import { Estrelas, Formulario } from './AvaliacaoBeta'
import { pedirBeta, type QuestionarioBeta, type RespondidoBeta, type SalaAberta } from './beta'
import { avaliavel, conferirPerguntas, MAX_OPCAO, MAX_OPCOES, MAX_PERGUNTA, MAX_PERGUNTAS, resumoDe, TIPOS_PERGUNTA, type Pergunta, type Resposta, type Respostas, type TipoPergunta } from './betaRegras'
import { MODELOS_DE_QUESTIONARIO, novaPergunta } from './modelosBeta'
import { confirmar, Modal } from './ui'

type Fazer = (rota: string, corpo?: object) => Promise<SalaAberta | null>
interface Rascunho { /** o que já existe e está sendo mudado */ id?: string; cap: string; capTitulo: string; titulo: string; perguntas: Pergunta[]; /** já tem respostas: as perguntas ficam como estão */ preso?: boolean }
const media = (n: number) => n.toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const data = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const quemE = (d: SalaAberta, id: string) => { const l = d.leitores.find(x => x.id === id); return l?.nome || l?.email || 'Leitor' }
const ondeE = (q: { cap: string; capTitulo: string }) => (q.cap ? `Depois de “${q.capTitulo}”` : 'No fim da obra')
export const emTexto = (q: Pergunta, r: Resposta | undefined) => r === undefined ? 'Sem resposta' : typeof r === 'boolean' ? (r ? 'Sim' : 'Não') : Array.isArray(r) ? r.map(i => q.opcoes?.[i]).join(', ') : q.tipo === 'estrelas' ? `${r} de 5 estrelas` : String(r)

export default function Questionarios({ d, fazer, mudou }: { d: SalaAberta; fazer: Fazer; mudou(d: SalaAberta): void }) {
  const [novo, setNovo] = useState(false), [edita, setEdita] = useState<Rascunho | null>(null), [ver, setVer] = useState('')
  const aberto = d.questionarios.find(q => q.id === ver), doQ = (id: string) => d.respostas.filter(r => r.questionario === id)
  /** Quem já pode responder: tem o capítulo liberado, a permissão e terminou o que as perguntas perguntam. */
  const podem = (q: QuestionarioBeta) => d.leitores.filter(l => l.aceitoEm && l.situacao !== 'revogado' && l.avaliar && (q.cap ? l.lidos.includes(q.cap) && (!l.caps || l.caps.includes(q.cap)) : l.pct >= 100)).length
  const apagar = async (q: QuestionarioBeta) => {
    const n = doQ(q.id).length
    if (await confirmar(`Apagar “${q.titulo}”?${n ? ` ${n === 1 ? 'A resposta recebida sai' : `As ${n} respostas recebidas saem`} junto.` : ''} Isso não pode ser desfeito.`, 'Apagar')) await fazer('questionario-excluir', { questionario: q.id, confirmo: true })
  }
  if (aberto) return <Resultados d={d} q={aberto} respostas={doQ(aberto.id)} voltar={() => setVer('')} />
  return <>
    <div className="beta-linha sem-linha"><p className="dica">Cada leitor recebe o questionário quando termina o capítulo, ou a obra. Quem tem conta também recebe um aviso no sino.</p><button className="primario" onClick={() => setNovo(true)}>Novo questionário</button></div>
    {!d.questionarios.length && <p>Nenhum questionário ainda. Há modelos prontos por gênero, e você muda o que quiser antes de abrir.</p>}
    <ul className="beta-leitores">{d.questionarios.map(q => { const rs = doQ(q.id).length, p = podem(q); return (
      <li key={q.id} className="bloco">
        <div className="beta-quem"><h3>{q.titulo}</h3><span className="dica">{ondeE(q)} · {q.perguntas.length} {q.perguntas.length === 1 ? 'pergunta' : 'perguntas'}</span><span className={'etiqueta' + (q.aberto ? ' manuscrito' : '')}>{q.aberto ? 'Aberto' : 'Fechado'}</span></div>
        <p>{rs ? `${rs} ${rs === 1 ? 'resposta' : 'respostas'}` : 'Nenhuma resposta ainda'}<span className="dica"> · {p === 1 ? '1 leitor já pode' : `${p} leitores já podem`} responder</span></p>
        <div className="acoes">
          <button className={rs ? 'primario' : ''} disabled={!rs} onClick={() => setVer(q.id)}>Ver as respostas</button>
          <button onClick={() => setEdita({ ...q, preso: rs > 0 })}>{rs ? 'Mudar o título' : 'Editar'}</button>
          <button onClick={() => setEdita({ cap: q.cap, capTitulo: q.capTitulo, titulo: q.titulo, perguntas: q.perguntas.map(novaPergunta) })}>Duplicar</button>
          <button onClick={() => void fazer('questionario-abrir', { questionario: q.id, aberto: !q.aberto })}>{q.aberto ? 'Fechar' : 'Reabrir'}</button>
          <button className="link perigo" onClick={() => void apagar(q)}>Apagar</button>
        </div>
      </li>
    ) })}</ul>
    {novo && <Modal titulo="Novo questionário" onClose={() => setNovo(false)}>
      <p>Escolha por onde começar. Tudo pode ser mudado.</p>
      <ul className="q-modelos">
        {MODELOS_DE_QUESTIONARIO.map(m => <li key={m.id}><button onClick={() => { const c = m.onde === 'capitulo' ? d.capitulos.find(avaliavel) : undefined; setNovo(false); setEdita({ cap: c?.id ?? '', capTitulo: c?.titulo ?? '', titulo: m.titulo, perguntas: m.perguntas.map(novaPergunta) }) }}><strong>{m.nome}</strong><small>{m.perguntas.length} perguntas · {m.perguntas[0].texto}</small></button></li>)}
        <li><button onClick={() => { setNovo(false); setEdita({ cap: '', capTitulo: '', titulo: '', perguntas: [novaPergunta({ tipo: 'estrelas', texto: '' })] }) }}><strong>Em branco</strong><small>Você escreve todas as perguntas</small></button></li>
      </ul>
    </Modal>}
    {edita && <Editor d={d} inicial={edita} mudou={mudou} onClose={() => setEdita(null)} />}
  </>
}

function Editor({ d, inicial, mudou, onClose }: { d: SalaAberta; inicial: Rascunho; mudou(d: SalaAberta): void; onClose(): void }) {
  const [r, setR] = useState(inicial), [previa, setPrevia] = useState<Respostas | null>(null), [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false)
  const caps = d.capitulos.filter(avaliavel), qs = r.perguntas
  const mudar = (x: Partial<Rascunho>) => { setR({ ...r, ...x }); setErro('') }
  const naPergunta = (i: number, x: Partial<Pergunta>) => mudar({ perguntas: qs.map((q, n) => (n === i ? { ...q, ...x } : q)) })
  const trocarTipo = (i: number, tipo: TipoPergunta) => { const { id, texto, opcional, opcoes } = qs[i]; mudar({ perguntas: qs.map((q, n) => (n === i ? { id, texto, tipo, ...(opcional ? { opcional } : {}), ...(tipo === 'escolha' ? { opcoes: opcoes ?? ['', ''] } : {}) } : q)) }) }
  const mover = (i: number, para: number) => { const l = [...qs]; [l[i], l[para]] = [l[para], l[i]]; mudar({ perguntas: l }) }
  const conferidas = () => { try { return conferirPerguntas(qs) } catch (e) { setErro((e as Error).message); return null } }
  const salvar = async () => {
    const perguntas = r.preso ? qs : conferidas()
    if (!perguntas || ocupado) return
    setOcupado(true)
    try { mudou(await pedirBeta('questionario', { id: d.sala.id, questionario: r.id, titulo: r.titulo, cap: r.cap, perguntas })); onClose() } catch (e) { setErro((e as Error).message); setOcupado(false) }
  }
  if (previa) return (
    <Modal titulo="Como o leitor vai ver" onClose={() => setPrevia(null)}>
      <h3>{r.titulo || 'Sem título'}</h3><p className="dica">{ondeE(r)}</p>
      <Formulario perguntas={qs} respostas={previa} mudar={setPrevia} enviar={e => { e.preventDefault(); setPrevia(null) }}><div className="rodape"><button className="primario">Voltar à edição</button></div></Formulario>
    </Modal>
  )
  return (
    <Modal titulo={r.id ? 'Editar questionário' : 'Novo questionário'} onClose={async () => { if (JSON.stringify(r) === JSON.stringify(inicial) || await confirmar('Sair sem salvar o questionário?', 'Sair sem salvar')) onClose() }} largo>
      <form onSubmit={e => { e.preventDefault(); void salvar() }}>
        <label>Título<input value={r.titulo} maxLength={120} required onChange={e => mudar({ titulo: e.target.value })} /></label>
        {r.preso ? <p className="aviso">Este questionário já tem respostas, e por isso as perguntas não mudam mais. Para fazer outras, use “Duplicar”.</p> : <>
          <label>Quando aparece<select value={r.cap} onChange={e => mudar({ cap: e.target.value, capTitulo: caps.find(c => c.id === e.target.value)?.titulo ?? '' })}>
            <option value="">No fim da obra</option>{r.cap && !caps.some(c => c.id === r.cap) && <option value={r.cap}>Depois de “{r.capTitulo}” (fora da versão atual)</option>}{caps.map(c => <option key={c.id} value={c.id}>Depois de “{c.titulo}”</option>)}
          </select></label>
          <ol className="q-editor">{qs.map((q, i) => (
            <li key={q.id} className="bloco">
              <div className="q-cabeca"><strong>Pergunta {i + 1}</strong><span className="acoes">
                <button type="button" aria-label={`Subir a pergunta ${i + 1}`} disabled={!i} onClick={() => mover(i, i - 1)}>↑</button>
                <button type="button" aria-label={`Descer a pergunta ${i + 1}`} disabled={i === qs.length - 1} onClick={() => mover(i, i + 1)}>↓</button>
                <button type="button" className="link perigo" aria-label={`Remover a pergunta ${i + 1}`} disabled={qs.length === 1} onClick={() => mudar({ perguntas: qs.filter((_, n) => n !== i) })}>Remover</button>
              </span></div>
              <label>Pergunta<input value={q.texto} maxLength={MAX_PERGUNTA} onChange={e => naPergunta(i, { texto: e.target.value })} /></label>
              <label>Tipo de resposta<select value={q.tipo} onChange={e => trocarTipo(i, e.target.value as TipoPergunta)}>{Object.entries(TIPOS_PERGUNTA).map(([v, n]) => <option key={v} value={v}>{n}</option>)}</select></label>
              {q.tipo === 'escolha' && <fieldset className="q-lista"><legend>Opções</legend>
                {q.opcoes!.map((o, n) => <div key={n}><input aria-label={`Opção ${n + 1}`} value={o} maxLength={MAX_OPCAO} onChange={e => naPergunta(i, { opcoes: q.opcoes!.map((x, k) => (k === n ? e.target.value : x)) })} /><button type="button" className="link" aria-label={`Remover a opção ${n + 1}`} disabled={q.opcoes!.length <= 2} onClick={() => naPergunta(i, { opcoes: q.opcoes!.filter((_, k) => k !== n) })}>×</button></div>)}
                {q.opcoes!.length < MAX_OPCOES && <button type="button" className="link" onClick={() => naPergunta(i, { opcoes: [...q.opcoes!, ''] })}>Acrescentar opção</button>}
                <label className="check"><input type="checkbox" checked={!!q.varias} onChange={e => naPergunta(i, { varias: e.target.checked || undefined })} />O leitor pode marcar mais de uma</label>
              </fieldset>}
              <label className="check"><input type="checkbox" checked={!!q.opcional} onChange={e => naPergunta(i, { opcional: e.target.checked || undefined })} />Resposta opcional</label>
            </li>
          ))}</ol>
          {qs.length < MAX_PERGUNTAS && <button type="button" onClick={() => mudar({ perguntas: [...qs, novaPergunta({ tipo: 'aberta', texto: '' })] })}>Acrescentar pergunta</button>}
        </>}
        {erro && <p className="aviso erro" role="alert">{erro}</p>}
        <div className="rodape"><button type="button" onClick={() => { if (r.preso || conferidas()) setPrevia({}) }}>Ver como o leitor</button><button className="primario" disabled={ocupado}>{ocupado ? 'Salvando…' : r.id ? 'Salvar' : 'Abrir aos leitores'}</button></div>
      </form>
    </Modal>
  )
}

/** Uma linha por resposta possível, com o número escrito: a barra só ajuda a comparar. */
export const Barras = ({ linhas, de }: { linhas: { rotulo: string; n: number }[]; de: number }) => (
  <ul className="q-barras">{linhas.map(l => <li key={l.rotulo} title={`${l.rotulo}: ${l.n} de ${de}`}><span>{l.rotulo}</span><i><b style={{ width: (de ? l.n / de * 100 : 0) + '%' }} /></i><span className="q-num">{l.n}{!!de && <small> · {Math.round(l.n / de * 100)}%</small>}</span></li>)}</ul>
)
/** A escala de 0 a 10 em colunas lado a lado: dá para ver de que lado as respostas se juntaram. */
const Colunas = ({ linhas }: { linhas: { rotulo: string; n: number }[] }) => { const max = Math.max(1, ...linhas.map(l => l.n)); return (
  <ul className="q-colunas">{linhas.map(l => <li key={l.rotulo} title={`Nota ${l.rotulo}: ${l.n}`} aria-label={`Nota ${l.rotulo}: ${l.n}`}><span>{l.n || ''}</span><i><b style={{ height: l.n / max * 100 + '%' }} /></i><small>{l.rotulo}</small></li>)}</ul>
) }
export function Resumo({ d, q, respostas, i }: { d: SalaAberta; q: Pergunta; respostas: RespondidoBeta[]; i: number }) {
  const s = resumoDe(q, respostas.map(r => r.respostas))
  return (
    <li className="bloco">
      <h4>{i + 1}. {q.texto}</h4>
      <p className="dica">{s.n} {s.n === 1 ? 'resposta' : 'respostas'}{!!s.n && s.media !== null && <> · média <strong>{media(s.media)}</strong> {q.tipo === 'estrelas' ? 'de 5' : 'de 10'}</>}{q.varias && ' · cada leitor pôde marcar mais de uma'}</p>
      {!!s.n && (q.tipo === 'aberta' ? <ul className="q-abertas">{respostas.filter(r => r.respostas[q.id] !== undefined).map(r => <li key={r.leitor}><p>{String(r.respostas[q.id])}</p><small>{quemE(d, r.leitor)}</small></li>)}</ul> : q.tipo === 'escala' ? <Colunas linhas={s.linhas} /> : <Barras linhas={s.linhas} de={s.n} />)}
    </li>
  )
}
function Resultados({ d, q, respostas, voltar }: { d: SalaAberta; q: QuestionarioBeta; respostas: RespondidoBeta[]; voltar(): void }) {
  const [leitor, setLeitor] = useState(''), so = respostas.find(r => r.leitor === leitor)
  return <>
    <p><button className="link" onClick={voltar}>← Questionários</button></p>
    <h2>{q.titulo}</h2><p className="dica">{ondeE(q)} · {respostas.length} {respostas.length === 1 ? 'leitor respondeu' : 'leitores responderam'}</p>
    <label className="q-quem">Mostrar<select value={so ? leitor : ''} onChange={e => setLeitor(e.target.value)}><option value="">O conjunto das respostas</option>{respostas.map(r => <option key={r.leitor} value={r.leitor}>{quemE(d, r.leitor)}</option>)}</select></label>
    {so ? <><p className="dica">Versão {so.versao} · {data(so.em)}</p><ol className="q-resultados">{q.perguntas.map((p, i) => { const r = so.respostas[p.id]; return <li key={p.id} className="bloco"><h4>{i + 1}. {p.texto}</h4>{p.tipo === 'estrelas' && typeof r === 'number' ? <Estrelas v={r} parado mudar={() => {}} rotulo={emTexto(p, r)} /> : <p className="beta-fala">{emTexto(p, r)}</p>}</li> })}</ol></>
      : <ol className="q-resultados">{q.perguntas.map((p, i) => <Resumo key={p.id} {...{ d, respostas, i }} q={p} />)}</ol>}
  </>
}

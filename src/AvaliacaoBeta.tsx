// A avaliação da leitura do lado de quem lê: a nota de um capítulo ou da obra e o formulário de um questionário.
// O autor usa o mesmo formulário para ver como o questionário vai aparecer.
import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { pedirLeitura, type LeituraAberta, type QuestionarioDoLeitor } from './beta'
import { avaliavel, MAX_ABERTA, type Pergunta, type Resposta, type Respostas } from './betaRegras'

const nomeDaNota = (n: number) => (n === 1 ? '1 estrela' : `${n} estrelas`)
/** Cinco estrelas que se comportam como um grupo de opções: setas do teclado, leitor de tela e toque. */
export function Estrelas({ v, mudar, rotulo, parado }: { v: number; mudar(n: number): void; rotulo: string; parado?: boolean }) {
  const nome = useId()
  return (
    <span className="estrelas" role="radiogroup" aria-label={rotulo}>{[1, 2, 3, 4, 5].map(n => (
      <label key={n} className={n <= v ? 'cheia' : ''} title={nomeDaNota(n)}><input type="radio" name={nome} checked={v === n} disabled={parado} aria-label={nomeDaNota(n)} onChange={() => mudar(n)} /><span aria-hidden="true">{n <= v ? '★' : '☆'}</span></label>
    ))}</span>
  )
}

function Campo({ q, i, v, mudar }: { q: Pergunta; i: number; v: Resposta | undefined; mudar(r: Resposta | undefined): void }) {
  const nome = useId(), titulo = <><span className="q-n">{i + 1}.</span> {q.texto}{q.opcional && <small> (opcional)</small>}</>
  if (q.tipo === 'aberta') return <div className="q-pergunta"><label htmlFor={nome} className="q-texto">{titulo}</label><textarea id={nome} rows={4} maxLength={MAX_ABERTA} value={typeof v === 'string' ? v : ''} onChange={e => mudar(e.target.value || undefined)} /></div>
  const marcadas = Array.isArray(v) ? v : []
  return (
    <fieldset className="q-pergunta">
      <legend className="q-texto">{titulo}</legend>
      {q.tipo === 'estrelas' ? <Estrelas v={typeof v === 'number' ? v : 0} mudar={mudar} rotulo={q.texto} />
        : q.tipo === 'escala' ? <><div className="q-escala">{Array.from({ length: 11 }, (_, n) => <label key={n} className={v === n ? 'marcada' : ''}><input type="radio" name={nome} checked={v === n} onChange={() => mudar(n)} />{n}</label>)}</div><div className="q-pontas"><span>nada</span><span>muito</span></div></>
          : q.tipo === 'simnao' ? <div className="q-opcoes">{[true, false].map(o => <label key={String(o)} className="check"><input type="radio" name={nome} checked={v === o} onChange={() => mudar(o)} />{o ? 'Sim' : 'Não'}</label>)}</div>
            : <div className="q-opcoes">{q.varias && <small>Marque quantas quiser.</small>}{q.opcoes!.map((o, n) => <label key={n} className="check"><input type={q.varias ? 'checkbox' : 'radio'} name={nome} checked={marcadas.includes(n)} onChange={e => { const novas = q.varias ? (e.target.checked ? [...marcadas, n] : marcadas.filter(x => x !== n)) : [n]; mudar(novas.length ? novas : undefined) }} />{o}</label>)}</div>}
      {q.opcional && v !== undefined && <button type="button" className="link" onClick={() => mudar(undefined)}>Limpar a resposta</button>}
    </fieldset>
  )
}
export function Formulario({ perguntas, respostas, mudar, enviar, children }: { perguntas: Pergunta[]; respostas: Respostas; mudar(r: Respostas): void; enviar(e: FormEvent): void; children: ReactNode }) {
  return <form className="q-form" onSubmit={enviar}>{perguntas.map((q, i) => <Campo key={q.id} q={q} i={i} v={respostas[q.id]} mudar={r => { const { [q.id]: _, ...resto } = respostas; mudar(r === undefined ? resto : { ...resto, [q.id]: r }) }} />)}{children}</form>
}

type Parte = Pick<LeituraAberta, 'rev' | 'questionarios' | 'notas'>
interface Mao { codigo: string; sala: LeituraAberta; versao: number; aplicar(r: Parte): void; tratar(e: unknown): void }
/** A nota de um capítulo ou, sem capítulo, da obra. Tocar de novo muda; dá para tirar. */
export function DarNota({ codigo, sala, versao, aplicar, tratar, cap, titulo }: Mao & { cap: string; titulo: string }) {
  const [erro, setErro] = useState(''), [indo, setIndo] = useState<number | null>(null)
  const dada = sala.notas.find(n => n.cap === cap && n.versao === versao)?.nota ?? 0
  const dar = async (nota: number) => {
    setErro(''); setIndo(nota)
    try { aplicar(await pedirLeitura<Parte>(codigo, 'avaliar', { cap, nota, versao })) } catch (e) { if ((e as { status?: number }).status === 401) tratar(e); else setErro((e as Error).message) } finally { setIndo(null) }
  }
  return (
    <div className="b-nota">
      <span>{titulo}</span>
      <span className="b-nota-linha"><Estrelas v={indo ?? dada} parado={indo !== null} mudar={n => void dar(n)} rotulo={titulo} />{!!dada && indo === null && <button type="button" className="link" onClick={() => void dar(0)}>Tirar a nota</button>}</span>
      {erro && <small role="alert">{erro}</small>}
    </div>
  )
}

export type RascunhosDeQuestionario = Record<string, Respostas>
export const podeNotar = (sala: LeituraAberta, cap: string) => sala.leitor.avaliar && sala.capitulos.some(c => c.id === cap && avaliavel(c))
export const paraResponder = (sala: LeituraAberta) => sala.questionarios.filter(q => q.aberto && q.liberado && !q.minha)

/** O painel de avaliação da leitura: a nota do capítulo aberto, a da obra e os questionários do autor. */
export default function PainelAvaliacao({ atual, nomeDo, aberto, abrir, rascunhos, setRascunhos, fechar, ...mao }: Mao & { atual: string; nomeDo(cap: string): string; /** questionário na tela */ aberto: string; abrir(id: string): void; rascunhos: RascunhosDeQuestionario; setRascunhos(f: (r: RascunhosDeQuestionario) => RascunhosDeQuestionario): void; fechar(): void }) {
  const { sala, codigo, versao, aplicar, tratar } = mao
  const [erro, setErro] = useState(''), [ocupado, setOcupado] = useState(false), [recado, setRecado] = useState('')
  const q = sala.questionarios.find(x => x.id === aberto && x.liberado && x.aberto)
  const onde = (x: QuestionarioDoLeitor) => (x.cap ? nomeDo(x.cap) : 'Fim da obra')
  const respostas = q ? rascunhos[q.id] ?? q.minha ?? {} : {}
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!q || ocupado) return
    const falta = q.perguntas.findIndex(p => !p.opcional && respostas[p.id] === undefined)
    if (falta >= 0) return setErro(`Falta responder a pergunta ${falta + 1}.`)
    setOcupado(true); setErro('')
    try {
      aplicar(await pedirLeitura<Parte>(codigo, 'responder-questionario', { questionario: q.id, respostas, versao }))
      setRascunhos(({ [q.id]: _, ...resto }) => resto); setRecado('Avaliação enviada. Obrigado!'); abrir('')
    } catch (x) { if ((x as { status?: number }).status === 401) tratar(x); else setErro(`${(x as Error).message} As suas respostas continuam aqui.`) } finally { setOcupado(false) }
  }
  return (
    <aside className="b-lado b-falas b-avaliar" aria-label="Avaliação">
      <div className="b-topo"><strong>Avaliação</strong><button aria-label="Fechar a avaliação" onClick={fechar}>×</button></div>
      {q ? <>
        <button className="link" onClick={() => { setErro(''); abrir('') }}>← Voltar</button>
        <h2>{q.titulo}</h2><p className="b-dica">{onde(q)}</p>
        <Formulario perguntas={q.perguntas} respostas={respostas} mudar={r => { setErro(''); setRascunhos(t => ({ ...t, [q.id]: r })) }} enviar={enviar}>
          {erro && <p className="b-recado" role="alert">{erro}</p>}
          <button className="primario" disabled={ocupado}>{ocupado ? 'Enviando…' : q.minha ? 'Salvar as respostas' : 'Enviar avaliação'}</button>
          <p className="b-dica">Só o autor vê as suas respostas, com o seu nome.</p>
        </Formulario>
      </> : <>
        {recado && <p className="b-recado" role="status">{recado}</p>}
        {podeNotar(sala, atual) && <DarNota {...mao} cap={atual} titulo={`Este capítulo: ${nomeDo(atual)}`} />}
        <DarNota {...mao} cap="" titulo="A obra inteira" />
        <p className="b-dica">Só o autor vê as suas notas. Você pode mudá-las quando quiser.</p>
        {!!sala.questionarios.length && <><h2>Questionários</h2><ul>{sala.questionarios.map(x => (
          <li key={x.id}>
            {x.liberado ? <strong>{x.titulo}</strong> : null}
            <small>{onde(x)} · {x.quantas} {x.quantas === 1 ? 'pergunta' : 'perguntas'}{x.minha && ' · respondido'}{!x.aberto && ' · fechado pelo autor'}</small>
            {!x.liberado ? <p className="b-dica">{x.cap ? 'Abre quando você terminar este capítulo.' : 'Abre quando você terminar a leitura.'}</p>
              : x.aberto && <button className={x.minha ? 'link' : 'primario'} onClick={() => { setRecado(''); setErro(''); abrir(x.id) }}>{rascunhos[x.id] ? 'Continuar' : x.minha ? 'Ver ou mudar as respostas' : 'Responder'}</button>}
          </li>
        ))}</ul></>}
      </>}
    </aside>
  )
}

import { Progresso } from './ui'
import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { Capitulo } from './types'
import { useApp } from './store'
import { textoDe } from './analise'
import { pedir, strellaPronta } from './extracao'
import { Revisao, type Sugestao } from './esquema'

const MAX = 60_000 // caracteres por pedido; capítulos maiores vão em partes, sem cortar parágrafos

/** Onde o trecho está no documento do editor (posições do ProseMirror), ou null se o texto já mudou. */
function localizar(editor: Editor, trecho: string): { from: number; to: number } | null {
  let achado: { from: number; to: number } | null = null
  editor.state.doc.descendants((no, pos) => {
    if (achado) return false
    if (!no.isTextblock) return true
    // cada nó que não é texto (quebra de linha, por exemplo) conta um caractere, para as posições baterem
    const i = no.textBetween(0, no.content.size, undefined, '￼').indexOf(trecho)
    if (i >= 0) achado = { from: pos + 1 + i, to: pos + 1 + i + trecho.length }
    return false
  })
  return achado
}

/** Revisão com IA: a Strella aponta trechos e propõe a correção; o autor aceita ou ignora cada uma. Nada muda sozinho. */
export default function Revisor({ cap, editor, editavel }: { cap: Capitulo; editor: Editor | null; editavel: boolean }) {
  const { config, setConfig } = useApp()
  const [pronta, setPronta] = useState<boolean | null>(null)
  const [autorizo, setAutorizo] = useState(false)
  const [ocupado, setOcupado] = useState('')
  const [andamento, setAndamento] = useState<{ fracao?: number; passo?: number }>({})
  const [erro, setErro] = useState('')
  const [lista, setLista] = useState<Sugestao[] | null>(null)
  const [feitas, setFeitas] = useState(0)
  useEffect(() => { void strellaPronta().then(setPronta) }, [])
  const palavras = textoDe(cap.html).split(/\s+/).filter(Boolean).length

  async function revisar() {
    if (!editor) return
    setErro('')
    setLista(null)
    setFeitas(0)
    setConfig({ revisaoAutorizada: true })
    // o texto vai como está no editor agora, parágrafo por parágrafo
    const pars: string[] = []
    editor.state.doc.descendants(no => { if (no.isTextblock) { const t = no.textContent.trim(); if (t) pars.push(t); return false } return true })
    const partes: string[] = []
    for (const p of pars) { if (partes.length && partes[partes.length - 1].length + p.length < MAX) partes[partes.length - 1] += '\n' + p; else partes.push(p) }
    const todas: Sugestao[] = []
    try {
      for (const [i, texto] of partes.entries()) {
        setOcupado(partes.length > 1 ? `A Strella está revisando a parte ${i + 1} de ${partes.length}` : 'A Strella está lendo o capítulo')
        setAndamento(partes.length > 1 ? { fracao: i / partes.length, passo: 1 / partes.length } : {})
        const r = Revisao.parse(await pedir('/revisar', { texto }))
        // só fica o que existe mesmo no texto e muda alguma coisa
        for (const s of r.sugestoes) if (s.trecho.trim() && s.trecho !== s.correcao && localizar(editor, s.trecho) && !todas.some(x => x.trecho === s.trecho)) todas.push(s)
      }
      setLista(todas)
    } catch (e) {
      setErro(e instanceof Error && !('issues' in e) ? e.message : 'A revisão veio incompleta. Tente de novo.')
    } finally { setOcupado('') }
  }

  const tirar = (s: Sugestao) => setLista(l => l?.filter(x => x !== s) ?? null)
  function mostrar(s: Sugestao) {
    const onde = editor && localizar(editor, s.trecho)
    if (onde) editor.chain().focus().setTextSelection(onde).scrollIntoView().run()
  }
  function aceitar(s: Sugestao) {
    const onde = editor && localizar(editor, s.trecho)
    if (!onde) { setErro(`O trecho “${s.trecho}” não está mais no texto; a sugestão foi retirada.`); return tirar(s) }
    // troca só o trecho, herdando a formatação que ele tinha; Ctrl+Z desfaz
    editor.view.dispatch(editor.state.tr.insertText(s.correcao, onde.from, onde.to))
    setFeitas(n => n + 1)
    tirar(s)
  }

  if (pronta === null) return null
  if (!pronta) return <p className="dica">{useApp.getState().config.strellaDesligada ? 'A Strella está desligada (você pode religá-la em Conta e planos)' : 'A revisão com IA (Strella) não está disponível agora'}; a verificação por regras acima continua funcionando.</p>
  return (
    <div className="revisor">
      <h4>Revisão com a Strella</h4>
      {!lista && !ocupado && (
        <>
          <p className="dica">A Strella lê este capítulo e aponta ortografia, gramática, pontuação e repetições, sem reescrever o seu estilo. Você aceita ou ignora cada sugestão.</p>
          {!config.revisaoAutorizada && (
            <label className="check autorizacao">
              <input type="checkbox" checked={autorizo} onChange={e => setAutorizo(e.target.checked)} />
              <span>Autorizo o envio do texto do capítulo que eu mandar revisar ao serviço de IA da Strella (Google Gemini), somente para a revisão. Não vou perguntar de novo.</span>
            </label>
          )}
          <button className="primario" disabled={!editavel || !editor || !palavras || (!config.revisaoAutorizada && !autorizo)} onClick={revisar}>Revisar este capítulo ({palavras.toLocaleString('pt-BR')} palavras)</button>
        </>
      )}
      {ocupado && <Progresso rotulo={ocupado} {...andamento} estimativa={Math.round(Math.max(15, Math.min(90, 10 + palavras / 60)))} />}
      {erro && <div className="aviso">{erro}</div>}
      {lista && !ocupado && (
        <>
          <p className="dica">
            {lista.length ? `${lista.length} ${lista.length === 1 ? 'sugestão' : 'sugestões'}. Clique no trecho para vê-lo no texto.` : feitas ? 'Todas as sugestões foram resolvidas.' : 'A Strella não encontrou o que corrigir neste capítulo.'}
            {feitas > 0 && ` ${feitas} ${feitas === 1 ? 'aceita' : 'aceitas'}; Ctrl+Z no texto desfaz.`}
          </p>
          {lista.map((s, i) => (
            <div key={i} className="alerta correcao">
              <strong>{s.tipo}</strong>
              <button className="trecho-de" onClick={() => mostrar(s)} title="Mostrar no texto"><del>{s.trecho}</del></button>
              <ins>{s.correcao || '(retirar)'}</ins>
              {s.motivo && <small>{s.motivo}</small>}
              <span className="botoes"><button disabled={!editavel} onClick={() => aceitar(s)}>Aceitar</button><button onClick={() => tirar(s)}>Ignorar</button></span>
            </div>
          ))}
          <button onClick={revisar} disabled={!editavel}>Revisar de novo</button>
        </>
      )}
    </div>
  )
}

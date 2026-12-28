// Repetições do capítulo, no painel de Revisão. Conta e mostra onde estão; não chama de erro, porque repetir também é recurso.
// A conta é feita no aparelho, com a base da Biblioteca Lexical: nada do texto é enviado.
import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/react'
import type { Livro } from '../types'
import { repetidas, type Repetida } from './base'
import { anotarVocab } from './Lexico'

/** O texto corrido do capítulo e, para cada letra dele, a posição no documento. */
function mapa(editor: Editor) {
  let texto = ''
  const blocos: { i: number; pos: number }[] = []
  editor.state.doc.descendants((n, pos) => {
    if (!n.isTextblock) return true
    blocos.push({ i: texto.length, pos: pos + 1 })
    texto += n.textBetween(0, n.content.size, '\n', '￼') + '\n'
    return false
  })
  return { texto, pos: (i: number) => { const b = [...blocos].reverse().find(b => b.i <= i)!; return b.pos + i - b.i } }
}

/** A última contagem de cada capítulo: no celular o painel se recolhe para mostrar a palavra, e ao voltar a lista está lá. */
const memoria = new Map<string, { lista: Repetida[] | null; vez: { k: string; n: number } | null }>()

export default function Repeticoes({ livro, capId, editor, aoIr }: { livro: Livro; capId: string; editor: Editor | null; aoIr: () => void }) {
  const [lista, setLista] = useState<Repetida[] | null>(memoria.get(capId)?.lista ?? null)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [vez, setVez] = useState<{ k: string; n: number } | null>(memoria.get(capId)?.vez ?? null)
  useEffect(() => { memoria.set(capId, { lista, vez }) }, [capId, lista, vez])
  const proposital = new Set(livro.vocab?.proposital)

  async function procurar() {
    if (!editor || editor.isDestroyed) return
    setOcupado(true); setErro(''); setVez(null)
    // nome de personagem e de lugar se repete porque a história é deles
    const nomes = new Set(livro.fichas.flatMap(f => f.nome.toLowerCase().split(/[^a-zà-ÿ]+/)).filter(Boolean))
    try { setLista(await repetidas(mapa(editor).texto, nomes)) } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  /** Leva o cursor a cada ocorrência, uma por clique. O texto é lido de novo: pode ter mudado desde a contagem. */
  function proxima(r: Repetida) {
    if (!editor || editor.isDestroyed) return
    const { texto, pos } = mapa(editor), formas = new Set(r.formas), onde: [number, number][] = []
    for (const m of texto.toLowerCase().matchAll(/[a-zà-ÿ]+(?:-[a-zà-ÿ]+)*/g)) { const p = m[0].replace(/-(me|te|se|lhe|lhes|nos|vos|o|a|os|as)$/, ''); if (formas.has(p)) onde.push([m.index, p.length]) }
    if (!onde.length) return setLista(l => l?.filter(x => x !== r) ?? null)
    const k = r.lema + r.c, n = vez?.k === k ? (vez.n + 1) % onde.length : 0
    setVez({ k, n }); memoria.set(capId, { lista, vez: { k, n } })
    aoIr()
    editor.chain().focus().setTextSelection({ from: pos(onde[n][0]), to: pos(onde[n][0]) + onde[n][1] }).scrollIntoView().run()
  }
  const linhas = lista?.filter(r => !proposital.has(r.lema)), fora = [...proposital]
  return (
    <div className="revisor lex-reps">
      <h4>Palavras que se repetem</h4>
      {!lista && <p className="dica">Conta as palavras que mais voltam neste capítulo, somando as flexões (olhou, olhava, olhar). Repetição pode ser recurso: aqui ela é mostrada, não corrigida.</p>}
      {erro && <div className="aviso" role="alert">{erro}</div>}
      {linhas && !linhas.length && <p role="status">Nenhuma palavra se repete a ponto de chamar atenção.</p>}
      {!!linhas?.length && (
        <ul>
          {linhas.map(r => (
            <li key={r.lema + r.c}>
              <button className="link" onClick={() => proxima(r)} title="Ir para a próxima vez em que ela aparece. Com a palavra selecionada, a barra oferece sinônimos."><strong>{r.lema}</strong></button>
              <span>{vez?.k === r.lema + r.c ? `${vez.n + 1} de ${r.total}` : `${r.total} vezes`}</span>
              <small>{r.anafora ? 'Costuma abrir a frase: parece recurso.' : r.juntas >= 3 ? `${r.juntas} delas em cerca de uma página` : 'Espalhadas pelo capítulo'}</small>
              <button onClick={() => anotarVocab(livro.id, 'proposital', r.lema)} title="Não aponta mais esta palavra nesta obra">É de propósito</button>
            </li>
          ))}
        </ul>
      )}
      <button disabled={!editor || ocupado} onClick={() => void procurar()}>{ocupado ? 'Contando…' : lista ? 'Contar de novo' : 'Procurar repetições'}</button>
      {fora.length > 0 && <p className="dica">De propósito nesta obra: {fora.map(l => <button key={l} className="link" title="Voltar a apontar esta palavra" onClick={() => anotarVocab(livro.id, 'proposital', l)}>{l} ×</button>)}</p>}
    </div>
  )
}

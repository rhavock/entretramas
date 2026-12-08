import { useEffect, useState } from 'react'
import type { Capitulo, Livro } from './types'
import { palavras, uid, useApp } from './store'
import { desmarcarExcluido, guardarVersao, lerVersoes, type Versao } from './historico'
import { textoDe } from './analise'
import { Modal } from './ui'
import { completo } from './planos'

const quando = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })

/** Versões anteriores do capítulo aberto e capítulos excluídos, com restauração. */
export default function Historico({ livro, cap, editavel, aoMudar, onClose }: { livro: Livro; cap?: Capitulo; editavel: boolean; aoMudar(capId: string): void; onClose(): void }) {
  const { editarLivro, sub } = useApp()
  const avancado = completo(sub)
  const [versoes, setVersoes] = useState<Versao[] | null>(null)
  const [sel, setSel] = useState<Versao | null>(null)
  useEffect(() => { void lerVersoes(livro.id).then(v => setVersoes(v.sort((a, b) => b.em - a.em))) }, [livro.id])

  const vivos = new Set(livro.capitulos.map(c => c.id))
  const todasDoCap = versoes?.filter(v => v.capId === cap?.id) ?? []
  // histórico avançado (15 versões por capítulo) é do Premium; no Essencial ficam à mão as 5 mais recentes
  const doCap = avancado ? todasDoCap : todasDoCap.slice(0, 5)
  // de cada capítulo excluído, só a última versão
  const excluidos = (versoes ?? []).filter((v, i, t) => !vivos.has(v.capId) && t.findIndex(x => x.capId === v.capId) === i)
  const atual = cap ? palavras(cap.html) : 0

  async function restaurar(v: Versao) {
    if (!cap) return
    await guardarVersao(livro.id, cap, { forcar: true }) // o texto de agora também fica guardado
    editarLivro(livro.id, l => { const c = l.capitulos.find(x => x.id === cap.id); if (c) c.html = v.html })
    aoMudar(cap.id)
    onClose()
  }
  async function recuperar(v: Versao) {
    const id = uid()
    editarLivro(livro.id, l => { l.capitulos.push({ id, titulo: v.titulo, html: v.html }) })
    await desmarcarExcluido(livro.id, v.capId, id)
    aoMudar(id)
    onClose()
  }

  return (
    <Modal titulo="Histórico" onClose={onClose} largo>
      {!versoes ? <p className="dica">Abrindo o histórico…</p> : (
        <div className="historico">
          <div className="lista">
            <h4>Versões de “{cap?.titulo ?? ''}”</h4>
            {!doCap.length && <p className="dica">Ainda não há versões anteriores deste capítulo. Elas passam a ser guardadas quando você edita o texto.</p>}
            {doCap.map(v => { const d = v.palavras - atual; return <button key={v.id} className={sel?.id === v.id ? 'ativo' : ''} onClick={() => setSel(v)}><strong>{quando(v.em)}</strong><span>{v.palavras.toLocaleString('pt-BR')} palavras{d ? ` (${d > 0 ? '+' : ''}${d.toLocaleString('pt-BR')} em relação a agora)` : ''}</span></button> })}
            {todasDoCap.length > doCap.length && <p className="dica">Há mais {todasDoCap.length - doCap.length} {todasDoCap.length - doCap.length === 1 ? 'versão mais antiga guardada' : 'versões mais antigas guardadas'}; o histórico avançado do Premium mostra todas.</p>}
            {excluidos.length > 0 && <h4>Capítulos excluídos</h4>}
            {excluidos.map(v => <button key={v.id} className={sel?.id === v.id ? 'ativo' : ''} onClick={() => setSel(v)}><strong>{v.titulo}</strong><span>{v.palavras.toLocaleString('pt-BR')} palavras · excluído em {quando(v.em)}</span></button>)}
          </div>
          <div className="previa">
            {!sel ? <p className="dica">Escolha uma versão para ler. O histórico fica guardado só neste navegador: guarda o texto como estava antes de cada mudança (no máximo uma versão a cada dez minutos, as 15 últimas de cada capítulo) e o texto dos capítulos excluídos.</p> : (
              <>
                <div className="texto">{textoDe(sel.html)}</div>
                <div className="rodape">
                  {vivos.has(sel.capId)
                    ? <button className="primario" disabled={!editavel} onClick={() => restaurar(sel)} title="O texto de agora é guardado no histórico antes da troca">Restaurar esta versão</button>
                    : <button className="primario" disabled={!editavel} onClick={() => recuperar(sel)}>Recuperar este capítulo</button>}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

import { useEffect, useState } from 'react'
import type { Capitulo, Livro } from './types'
import { palavras, uid, useApp } from './store'
import { aplicarParte, desmarcarExcluido, fotoDe, guardarParte, guardarVersao, lerPartes, lerVersoes, resumoDe, type Parte, type Versao, type VersaoParte } from './historico'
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

const NOME_PARTE: Record<Parte, string> = { universo: 'Universo', enredo: 'Enredo', capa: 'Capa' }

/** Histórico do Universo, do Enredo ou da Capa: como a parte estava antes de cada mudança, com a opção de voltar. */
export function HistoricoParte({ livro, parte, editavel, onClose }: { livro: Livro; parte: Parte; editavel: boolean; onClose(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [versoes, setVersoes] = useState<VersaoParte[] | null>(null)
  const [sel, setSel] = useState<VersaoParte | null>(null)
  useEffect(() => { void lerPartes(livro.id).then(v => setVersoes(v.filter(x => x.parte === parte).reverse())) }, [livro.id, parte])
  const quando = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  /** O que a versão guardada tem, em linhas que o autor reconhece. */
  const linhas = (v: VersaoParte): string[] => {
    const d = JSON.parse(v.dados) as unknown[]
    if (v.parte === 'universo') return ((d[0] ?? []) as { nome: string; tipo: string }[]).map(f => `${f.nome || 'Sem nome'} (${f.tipo})`)
    if (v.parte === 'enredo') return ((d[0] ?? []) as { titulo: string }[]).map((c, i) => `${i + 1}. ${c.titulo || 'Cena sem título'}`)
    const c = d[0] as Record<string, unknown> | null
    return c ? Object.entries({ Modelo: c.modelo, Subtítulo: c.subtitulo, Sinopse: c.sinopse, Editora: c.editora, Fonte: c.fonte, Fundo: c.fundo, Degradê: (c.degrade as { cor?: string } | undefined)?.cor, Textura: (c.textura as { id?: string } | undefined)?.id, Tinta: c.tinta, Destaque: c.destaque, Formato: c.formato, 'Textos livres': Array.isArray(c.textos) ? c.textos.length : 0, Arte: c.imagemId ? 'com imagem' : 'sem imagem' }).filter(([, x]) => x !== undefined && x !== '').map(([k, x]) => `${k}: ${String(x).slice(0, 120)}`) : ['A capa ainda não tinha sido montada.']
  }
  async function restaurar(v: VersaoParte) {
    await guardarParte(livro.id, parte, fotoDe(livro, parte), resumoDe(livro, parte)) // o estado de agora também fica guardado
    editarLivro(livro.id, l => aplicarParte(l, v))
    onClose()
  }
  return (
    <Modal titulo={`Histórico · ${NOME_PARTE[parte]}`} onClose={onClose} largo>
      {!versoes ? <p className="dica">Abrindo o histórico…</p> : (
        <div className="historico">
          <div className="lista">
            <h4>Versões anteriores</h4>
            {!versoes.length && <p className="dica">Ainda não há versões anteriores. Elas passam a ser guardadas quando você muda algo nesta aba.</p>}
            {versoes.map(v => <button key={v.id} className={sel?.id === v.id ? 'ativo' : ''} onClick={() => setSel(v)}><strong>{quando(v.em)}</strong><span>{v.resumo}</span></button>)}
          </div>
          <div className="previa">
            {!sel ? <p className="dica">Escolha uma versão para ver o que ela tinha. O histórico fica guardado só neste navegador: guarda a aba como estava antes de cada mudança (no máximo uma versão a cada dez minutos, as 12 últimas). As imagens não entram: só a ligação com elas.</p> : (
              <>
                <div className="texto">{linhas(sel).join('\n') || 'Vazio.'}</div>
                <div className="rodape"><button className="primario" disabled={!editavel} onClick={() => restaurar(sel)} title="O estado de agora é guardado no histórico antes da troca">Restaurar esta versão</button></div>
              </>
            )}
          </div>
        </div>
      )}
    </Modal>
  )
}

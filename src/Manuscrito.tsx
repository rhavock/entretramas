import { useEffect, useMemo, useRef, useState } from 'react'
import { EditorContent, useEditor } from '@tiptap/react'
import { Extension } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Capitulo, Ficha, Livro } from './types'
import { palavras, palavrasLivro, uid, useApp } from './store'
import { inconsistencias, nomesDe, regexNomes, revisar, TRACOS } from './analise'
import { FORMATOS, gerarPdf } from './exportar'
import { Retrato } from './ui'

interface Nomes { re: RegExp; mapa: Map<string, { id: string; tipo: Ficha['tipo'] }> }

/** Nomes e apelidos de todas as fichas (personagens, lugares e objetos); personagens têm prioridade em nomes repetidos. */
function indiceNomes(fichas: Ficha[]): Nomes | null {
  const mapa: Nomes['mapa'] = new Map()
  for (const tipo of ['objeto', 'lugar', 'personagem'] as const)
    for (const f of fichas) if (f.tipo === tipo) for (const n of nomesDe(f)) mapa.set(n.toLowerCase(), { id: f.id, tipo })
  return mapa.size ? { re: regexNomes([...mapa.keys()], 'giu'), mapa } : null
}

const ALINHA = ['center', 'right']
/** Diagramação do parágrafo: alinhamento, margens laterais e parágrafo sem recuo de primeira linha. */
const Diagramacao = Extension.create({
  name: 'diagramacao',
  addGlobalAttributes() {
    const pct = (a: string) => ({
      default: null as number | null,
      parseHTML: (el: HTMLElement) => Number(el.getAttribute('data-' + a)) || null,
      renderHTML: (at: Record<string, number | null>) => (at[a] ? { ['data-' + a]: at[a], style: `margin-${a === 'esq' ? 'left' : 'right'}:${at[a]}%` } : {}),
    })
    return [{
      types: ['paragraph', 'heading'],
      attributes: {
        alinha: {
          default: null as string | null,
          parseHTML: (el: HTMLElement) => { const v = el.getAttribute('data-alinha') || el.style.textAlign; return ALINHA.includes(v) ? v : null },
          renderHTML: (at: { alinha?: string | null }) => (at.alinha ? { 'data-alinha': at.alinha, style: 'text-align:' + at.alinha } : {}),
        },
        esq: pct('esq'),
        dir: pct('dir'),
        recuo: {
          default: null as string | null,
          parseHTML: (el: HTMLElement) => (el.getAttribute('data-recuo') === '0' ? '0' : null),
          renderHTML: (at: { recuo?: string | null }) => (at.recuo === '0' ? { 'data-recuo': '0' } : {}),
        },
      },
    }]
  },
})

/** Quebra de página dentro do capítulo: um separador marcado, diferente do separador de cena. */
const QuebraPagina = Extension.create({
  name: 'quebraPagina',
  addGlobalAttributes() {
    return [{ types: ['horizontalRule'], attributes: { quebra: {
      default: null as string | null,
      parseHTML: (el: HTMLElement) => el.getAttribute('data-quebra'),
      renderHTML: (at: { quebra?: string | null }) => (at.quebra ? { 'data-quebra': at.quebra } : {}),
    } } }]
  },
})

/** Transforma em link (só visualmente, sem alterar o texto) cada nome que tem ficha, e avisa quando o autor clica em um. */
function refPersonagens(nomes: { current: Nomes | null }, aoClicar: (fichaId: string, r: DOMRect) => void) {
  return Extension.create({
    name: 'refPersonagens',
    addProseMirrorPlugins() {
      return [new Plugin({
        props: {
          decorations(state) {
            const n = nomes.current
            if (!n) return null
            const decos: Decoration[] = []
            state.doc.descendants((node, pos) => {
              if (!node.isText || !node.text) return
              n.re.lastIndex = 0
              for (let m; (m = n.re.exec(node.text));) {
                const f = n.mapa.get(m[0].toLowerCase())!
                decos.push(Decoration.inline(pos + m.index, pos + m.index + m[0].length, { class: 'ref-ficha ref-' + f.tipo, 'data-ficha': f.id, title: 'Ver a ficha' }))
              }
            })
            return DecorationSet.create(state.doc, decos)
          },
          handleClick(_v, _p, ev) {
            const el = (ev.target as HTMLElement).closest?.('.ref-ficha') as HTMLElement | null
            if (el?.dataset.ficha) aoClicar(el.dataset.ficha, el.getBoundingClientRect())
            return false
          },
        },
      })]
    },
  })
}

function Editor({ cap, editavel, nomes, aoMudar, aoClicarNome }: { cap: Capitulo; editavel: boolean; nomes: Nomes | null; aoMudar(html: string): void; aoClicarNome(id: string, r: DOMRect): void }) {
  const refNomes = useRef(nomes)
  refNomes.current = nomes
  const refClique = useRef(aoClicarNome)
  refClique.current = aoClicarNome
  const refMudar = useRef(aoMudar)
  refMudar.current = aoMudar
  const pendente = useRef<{ t: ReturnType<typeof setTimeout>; html: string } | null>(null)
  const descarregar = () => { if (pendente.current) { clearTimeout(pendente.current.t); refMudar.current(pendente.current.html); pendente.current = null } }

  const editor = useEditor({
    extensions: [StarterKit, Diagramacao, QuebraPagina, refPersonagens(refNomes, (id, r) => refClique.current(id, r))],
    content: cap.html,
    editable: editavel,
    onUpdate({ editor }) {
      if (pendente.current) clearTimeout(pendente.current.t)
      pendente.current = { html: editor.getHTML(), t: setTimeout(descarregar, 350) }
    },
    onBlur: descarregar,
  })
  useEffect(() => descarregar, [])
  useEffect(() => { editor?.setEditable(editavel) }, [editor, editavel])
  // os links são recalculados a cada transação; quando as fichas ou a opção mudam, força uma
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('links', true)) }, [editor, nomes])

  const alinhar = (alinha: string | null) => editor?.chain().focus().updateAttributes('paragraph', { alinha }).updateAttributes('heading', { alinha }).run()
  const alinhado = (v: string) => !!editor && (editor.isActive('paragraph', { alinha: v }) || editor.isActive('heading', { alinha: v }))

  return (
    <>
      {editavel && editor && (
        <div className="ferramentas">
          <button className={editor.isActive('bold') ? 'ativo' : ''} onClick={() => editor.chain().focus().toggleBold().run()} title="Negrito (Ctrl+B)"><b>N</b></button>
          <button className={editor.isActive('italic') ? 'ativo' : ''} onClick={() => editor.chain().focus().toggleItalic().run()} title="Itálico (Ctrl+I)"><i>I</i></button>
          <button className={editor.isActive('heading', { level: 2 }) ? 'ativo' : ''} onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()} title="Intertítulo">Intertítulo</button>
          <span className="sep" />
          <button className={!alinhado('center') && !alinhado('right') ? 'ativo' : ''} onClick={() => alinhar(null)} title="Texto corrido (justificado)">Corrido</button>
          <button className={alinhado('center') ? 'ativo' : ''} onClick={() => alinhar('center')} title="Centralizar">Centro</button>
          <button className={alinhado('right') ? 'ativo' : ''} onClick={() => alinhar('right')} title="Alinhar à direita">Direita</button>
          <button onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Separador de cena">⁂</button>
          <button onClick={() => editor.chain().focus().insertContent('<hr data-quebra="pagina">').run()} title="Quebra de página">Quebra</button>
          <span className="sep" />
          <button onClick={() => editor.chain().focus().undo().run()} title="Desfazer">↶</button>
          <button onClick={() => editor.chain().focus().redo().run()} title="Refazer">↷</button>
        </div>
      )}
      <EditorContent editor={editor} className="texto" />
    </>
  )
}

export default function Manuscrito({ livro, editavel, foco, setFoco, abrirFicha }: { livro: Livro; editavel: boolean; foco: boolean; setFoco(v: boolean): void; abrirFicha(id: string): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const links = useApp(s => s.config.links)
  const setConfig = useApp(s => s.setConfig)
  const [capId, setCapId] = useState<string | undefined>(livro.capitulos[0]?.id)
  const [painel, setPainel] = useState<'fichas' | 'revisao' | null>('fichas')
  const [aberta, setAberta] = useState<string | null>(null)
  const [balao, setBalao] = useState<{ id: string; x: number; y: number } | null>(null)
  const [formato, setFormato] = useState('14x21')
  const [paginas, setPaginas] = useState<number | null>(null)
  const cap = livro.capitulos.find(c => c.id === capId) ?? livro.capitulos[0]
  const nomes = useMemo(() => (links ? indiceNomes(livro.fichas) : null), [livro.fichas, links])
  const total = palavrasLivro(livro)

  // contagem de páginas no formato escolhido, usando o mesmo motor do PDF
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => gerarPdf(livro, formato, false).then(r => vivo && setPaginas(r.paginas)).catch(() => vivo && setPaginas(null)), 900)
    return () => { vivo = false; clearTimeout(t) }
  }, [livro.capitulos, formato])

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') { setBalao(null); setFoco(false) } }
    window.addEventListener('keydown', fechar)
    return () => window.removeEventListener('keydown', fechar)
  }, [setFoco])

  // Leitura contínua: rolar além do fim da página leva à seguinte; além do topo, à anterior.
  const mesa = useRef<HTMLDivElement>(null)
  const rolagem = useRef({ soma: 0, quando: 0, trava: 0, chegar: null as 'topo' | 'fim' | null })
  const indice = livro.capitulos.findIndex(c => c.id === cap?.id)
  const anterior = livro.capitulos[indice - 1], seguinte = livro.capitulos[indice + 1]
  const virar = (d: 1 | -1) => {
    const alvo = d > 0 ? seguinte : anterior
    if (!alvo) return
    rolagem.current.chegar = d > 0 ? 'topo' : 'fim'
    rolagem.current.trava = Date.now() + 700 // segura a inércia da rolagem para não pular duas páginas
    setCapId(alvo.id)
  }
  useEffect(() => {
    const m = mesa.current, r = rolagem.current
    if (!m || !r.chegar) return
    const onde = r.chegar
    r.chegar = null
    requestAnimationFrame(() => { m.scrollTop = onde === 'topo' ? 0 : m.scrollHeight })
  }, [cap?.id])
  function aoRolar(e: React.WheelEvent) {
    const m = mesa.current, r = rolagem.current
    if (!m || e.ctrlKey) return
    const agora = Date.now()
    const naBorda = e.deltaY > 0 ? m.scrollTop + m.clientHeight >= m.scrollHeight - 2 : m.scrollTop <= 0
    if (!naBorda || agora < r.trava) { r.soma = 0; return }
    if (agora - r.quando > 500 || Math.sign(e.deltaY) !== Math.sign(r.soma)) r.soma = 0
    r.soma += e.deltaY
    r.quando = agora
    if (Math.abs(r.soma) >= 280) { r.soma = 0; virar(e.deltaY > 0 ? 1 : -1) }
  }

  const mover = (i: number, d: number) => editarLivro(livro.id, l => { const [c] = l.capitulos.splice(i, 1); l.capitulos.splice(i + d, 0, c) })
  const alertas = useMemo(() => (painel === 'revisao' && cap ? [...revisar(cap.html), ...inconsistencias(livro).filter(a => a.capituloId === cap.id)] : []), [painel, cap?.html, livro.fichas])
  const fichaBalao = livro.fichas.find(f => f.id === balao?.id)

  return (
    <div className="manuscrito" onClick={() => balao && setBalao(null)}>
      {!foco && (
        <aside className="capitulos">
          <h4>Capítulos</h4>
          <ol>
            {livro.capitulos.map((c, i) => (
              <li key={c.id} className={c.id === cap?.id ? 'ativo' : ''}>
                <button className="nome" onClick={() => setCapId(c.id)}>{c.titulo || 'Sem título'}<small>{c.avulsa ? 'página avulsa · ' : ''}{palavras(c.html).toLocaleString('pt-BR')} palavras</small></button>
                {editavel && (
                  <span className="mini">
                    <button disabled={i === 0} onClick={() => mover(i, -1)} title="Subir">↑</button>
                    <button disabled={i === livro.capitulos.length - 1} onClick={() => mover(i, 1)} title="Descer">↓</button>
                    <button disabled={livro.capitulos.length === 1} title="Excluir capítulo" onClick={() => { if (confirm(`Excluir “${c.titulo}” e todo o seu texto?`)) { editarLivro(livro.id, l => { l.capitulos = l.capitulos.filter(x => x.id !== c.id) }); if (capId === c.id) setCapId(livro.capitulos.find(x => x.id !== c.id)?.id) } }}>×</button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {editavel && <button onClick={() => { const id = uid(); editarLivro(livro.id, l => { l.capitulos.push({ id, titulo: `Capítulo ${l.capitulos.filter(c => !c.avulsa).length + 1}`, html: '<p></p>' }) }); setCapId(id) }}>+ Novo capítulo</button>}
          {editavel && <button title="Capa, dedicatória, epígrafe: uma página sem título de capítulo" onClick={() => { const id = uid(); editarLivro(livro.id, l => { l.capitulos.push({ id, titulo: 'Página avulsa', html: '<p></p>', avulsa: true }) }); setCapId(id) }}>+ Página avulsa</button>}
        </aside>
      )}

      <div className="mesa" ref={mesa} onWheel={aoRolar}>
        <div className="status">
          <span>{palavras(cap?.html ?? '').toLocaleString('pt-BR')} palavras no capítulo · {total.toLocaleString('pt-BR')} no livro</span>
          <span>
            {paginas ? `≈ ${paginas} páginas em ` : 'Páginas em '}
            <select value={formato} onChange={e => setFormato(e.target.value)} aria-label="Formato do livro">{Object.entries(FORMATOS).map(([k, f]) => <option key={k} value={k}>{f.nome}</option>)}</select>
          </span>
          <span className="direita">
            <button className={links ? 'ativo' : ''} onClick={() => setConfig({ links: !links })} title="Mostrar como links os nomes de personagens, lugares e objetos que já têm ficha">Links do universo</button>
            {!foco && <button className={painel === 'fichas' ? 'ativo' : ''} onClick={() => setPainel(painel === 'fichas' ? null : 'fichas')}>Fichas</button>}
            {!foco && <button className={painel === 'revisao' ? 'ativo' : ''} onClick={() => setPainel(painel === 'revisao' ? null : 'revisao')}>Revisão</button>}
            <button className={foco ? 'ativo' : ''} onClick={() => setFoco(!foco)} title="Esc para sair">{foco ? 'Sair do Foco' : 'Modo Foco'}</button>
          </span>
        </div>
        {cap && (
          <div className="folha">
            <input className={'titulo-cap' + (cap.avulsa ? ' avulsa' : '')} title={cap.avulsa ? 'Página avulsa: este nome aparece só na lista ao lado, não no livro' : undefined} value={cap.titulo} disabled={!editavel} aria-label="Título do capítulo" onChange={e => editarLivro(livro.id, l => { l.capitulos.find(c => c.id === cap.id)!.titulo = e.target.value })} />
            {!cap.avulsa && <div className="ornamento" aria-hidden="true">❦</div>}
            <Editor key={cap.id} cap={cap} editavel={editavel} nomes={nomes}
              aoMudar={html => editarLivro(livro.id, l => { const c = l.capitulos.find(x => x.id === cap.id); if (c) c.html = html })}
              aoClicarNome={(id, r) => setTimeout(() => setBalao({ id, x: Math.min(r.left, window.innerWidth - 300), y: r.bottom + 6 }))} />
          </div>
        )}
        {cap && (anterior || seguinte) && (
          <nav className="virar">
            {anterior ? <button onClick={() => virar(-1)}>← {anterior.titulo || 'Sem título'}</button> : <span />}
            {seguinte ? <button onClick={() => virar(1)} title="Ou continue rolando">{seguinte.titulo || 'Sem título'} →</button> : <span />}
          </nav>
        )}
      </div>

      {!foco && painel === 'fichas' && (
        <aside className="lateral">
          <h4>Fichas para consulta</h4>
          {!livro.fichas.length && <p className="dica">Crie fichas na aba Universo. Com “Links do universo” ligado, os nomes que têm ficha viram links no texto: clique em um para ler a ficha.</p>}
          {livro.fichas.map(f => (
            <div key={f.id} className="ficha-mini">
              <button onClick={() => setAberta(aberta === f.id ? null : f.id)}><Retrato id={f.retratoId} nome={f.nome} tam={34} /><span>{f.nome}<small>{f.tipo}</small></span></button>
              {aberta === f.id && <Resumo f={f} />}
            </div>
          ))}
        </aside>
      )}
      {!foco && painel === 'revisao' && (
        <aside className="lateral">
          <h4>Revisão deste capítulo</h4>
          <p className="dica">Verificação local por regras. Aponta, mas não altera o seu texto.</p>
          {!alertas.length && <p>Nenhum apontamento.</p>}
          {alertas.map((a, i) => <div key={i} className="alerta"><strong>{a.tipo}</strong>{a.texto && <span> — {a.texto}</span>}<q>{a.trecho}</q></div>)}
        </aside>
      )}

      {balao && fichaBalao && (
        <div className="balao" style={{ left: balao.x, top: balao.y }} onClick={e => e.stopPropagation()}>
          <Retrato id={fichaBalao.retratoId} nome={fichaBalao.nome} tam={96} />
          <div>
            <small className="tipo">{fichaBalao.tipo}</small>
            <strong>{fichaBalao.nome}</strong>
            <Resumo f={fichaBalao} />
            <button className="link" onClick={() => abrirFicha(fichaBalao.id)}>Abrir a ficha completa →</button>
          </div>
        </div>
      )}
    </div>
  )
}

function Resumo({ f }: { f: Ficha }) {
  const tr = TRACOS.filter(t => f.tracos[t.chave]?.valor)
  return (
    <div className="resumo">
      {f.descricao && <p>{f.descricao}</p>}
      {tr.map(t => <p key={t.chave}><em>{t.rotulo}:</em> {f.tracos[t.chave].valor}</p>)}
      {f.campos.filter(c => c.valor).map((c, i) => <p key={i}><em>{c.rotulo}:</em> {c.valor}</p>)}
      {!f.descricao && !tr.length && !f.campos.length && <p className="dica">Ficha ainda sem detalhes.</p>}
    </div>
  )
}

import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { EditorContent, useEditor, type Editor as TEditor } from '@tiptap/react'
import Revisor from './Revisor'
import Historico from './TelaHistorico'
import { Extension } from '@tiptap/core'
import { Plugin } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import type { Capitulo, Ficha, Livro, Pagina } from './types'
import { palavras, palavrasLivro, uid, useApp } from './store'
import { inconsistencias, nomesDe, regexNomes, revisar, TRACOS } from './analise'
import { ATRIBUTOS_PARAGRAFO, extensoes, LEITURA } from './formato'
import { cabecaDe, chavePagina, CORPOS, estiloFolha, familia, FONTES, geoDe, nomeFonte, numeroCap, numeroDe, ORNAMENTOS, ORN_H, ORN_W, paginaDe, PX_CM, rotuloCap, TAMANHOS } from './pagina'
import { Paginacao, repaginar, type Contexto } from './paginar'
import { medirLivro, type MedidaCap } from './medir'
import { avisar, confirmar, Modal, Retrato } from './ui'

interface Nomes { re: RegExp; mapa: Map<string, { id: string; tipo: Ficha['tipo'] }> }

/** Nomes e apelidos de todas as fichas (personagens, lugares e objetos); personagens têm prioridade em nomes repetidos. */
function indiceNomes(fichas: Ficha[]): Nomes | null {
  const mapa: Nomes['mapa'] = new Map()
  for (const tipo of ['objeto', 'lugar', 'personagem'] as const)
    for (const f of fichas) if (f.tipo === tipo) for (const n of nomesDe(f)) mapa.set(n.toLowerCase(), { id: f.id, tipo })
  return mapa.size ? { re: regexNomes([...mapa.keys()], 'giu'), mapa } : null
}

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

/** Formatação copiada pelo pincel: a dos caracteres e a do parágrafo. */
interface Copiado { b: boolean; i: boolean; u: boolean; fontFamily: string | null; fontSize: string | null; par: Record<string, unknown> }

const numOuNulo = (v: string) => (v.trim() === '' || isNaN(Number(v.replace(',', '.'))) ? null : Number(v.replace(',', '.')))

/** Imagem para o miolo: reduzida a no máximo 1.800 px (cerca de 300 dpi na largura de uma página), em JPEG ou PNG. */
async function imagemDoTexto(f: File): Promise<string> {
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = erro; i.src = url })
    const k = Math.min(1, 1800 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return f.type === 'image/png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9)
  } finally { URL.revokeObjectURL(url) }
}

function Editor({ cap, editavel, nomes, pg, ctx, chaveCtx, barra, aoMudar, aoClicarNome, aoCriar }: {
  cap: Capitulo; editavel: boolean; nomes: Nomes | null; pg: Pagina; ctx: { current: Contexto | null }; chaveCtx: string; barra: HTMLElement | null
  aoMudar(html: string): void; aoClicarNome(id: string, r: DOMRect): void; aoCriar?(e: TEditor | null): void
}) {
  const refNomes = useRef(nomes)
  refNomes.current = nomes
  const refClique = useRef(aoClicarNome)
  refClique.current = aoClicarNome
  const refMudar = useRef(aoMudar)
  refMudar.current = aoMudar
  const pendente = useRef<{ t: ReturnType<typeof setTimeout>; html: string } | null>(null)
  const descarregar = () => { if (pendente.current) { clearTimeout(pendente.current.t); refMudar.current(pendente.current.html); pendente.current = null } }
  const [pincel, setPincel] = useState<Copiado | null>(null)
  const [parAberto, setParAberto] = useState(false)
  const refPar = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    if (!parAberto) return
    const fora = (e: MouseEvent) => { if (!refPar.current?.contains(e.target as Node)) setParAberto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setParAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [parAberto])
  const refImagem = useRef<HTMLInputElement>(null)

  const editor = useEditor({
    extensions: [...extensoes(), Paginacao(ctx), refPersonagens(refNomes, (id, r) => refClique.current(id, r))],
    content: cap.html,
    parseOptions: LEITURA,
    editable: editavel,
    shouldRerenderOnTransaction: true,
    onUpdate({ editor }) {
      if (pendente.current) clearTimeout(pendente.current.t)
      pendente.current = { html: editor.getHTML(), t: setTimeout(descarregar, 350) }
    },
    onBlur: descarregar,
  })
  useEffect(() => descarregar, [])
  useEffect(() => { aoCriar?.(editor); return () => aoCriar?.(null) }, [editor])
  useEffect(() => { editor?.setEditable(editavel) }, [editor, editavel])
  // os links são recalculados a cada transação; quando as fichas ou a opção mudam, força uma
  useEffect(() => { if (editor && !editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta('links', true)) }, [editor, nomes])
  // a página, a numeração ou a posição do capítulo no livro mudaram: refaz as quebras
  useEffect(() => { if (editor && !editor.isDestroyed) repaginar(editor.view) }, [editor, chaveCtx])

  // ----- pincel de formatação -----
  function copiarFormato() {
    if (!editor) return
    if (pincel) { setPincel(null); return }
    const { state, view } = editor
    const { $from, from, to, empty } = state.selection
    const marcas = empty ? (state.storedMarks ?? $from.marks()) : state.doc.resolve(Math.min(from + 1, to)).marks()
    const ts = marcas.find(m => m.type.name === 'textStyle')?.attrs ?? {}
    const tem = (n: string) => marcas.some(m => m.type.name === n)
    const no = $from.parent
    const par: Record<string, unknown> = {}
    if (no.isTextblock) for (const a of ATRIBUTOS_PARAGRAFO) par[a] = no.attrs[a] ?? null
    // tabulação ou espaços no começo do parágrafo contam como recuo: copia-se o efeito, não os caracteres
    const brancos = /^[ \t]+/.exec(no.textContent)?.[0].length ?? 0
    if (brancos && no.isTextblock && $from.depth > 0) {
      try {
        const dom = view.nodeDOM($from.before()) as HTMLElement
        const caixa = dom.getBoundingClientRect()
        const escala = dom.offsetWidth ? caixa.width / dom.offsetWidth : 1
        const x = view.coordsAtPos($from.start() + brancos).left
        if (x > caixa.left) par.recuo = Math.round(((x - caixa.left) / escala / PX_CM) * 100) / 100
      } catch { /* sem medida, fica o recuo declarado */ }
    }
    setPincel({ b: tem('bold'), i: tem('italic'), u: tem('underline'), fontFamily: ts.fontFamily ?? null, fontSize: ts.fontSize ?? null, par })
  }
  useEffect(() => {
    if (!editor || !pincel) return
    const dom = editor.view.dom
    const aplicar = () => setTimeout(() => {
      if (editor.isDestroyed) return
      const ch = editor.chain().focus()
      if (!editor.state.selection.empty) {
        ch.unsetBold().unsetItalic().unsetUnderline().unsetMark('textStyle')
        if (pincel.b) ch.setBold()
        if (pincel.i) ch.setItalic()
        if (pincel.u) ch.setUnderline()
        if (pincel.fontFamily || pincel.fontSize) ch.setMark('textStyle', { fontFamily: pincel.fontFamily, fontSize: pincel.fontSize })
      }
      ch.updateAttributes('paragraph', pincel.par).updateAttributes('heading', pincel.par).run()
      setPincel(null)
    })
    const sair = (e: KeyboardEvent) => { if (e.key === 'Escape') setPincel(null) }
    dom.addEventListener('mouseup', aplicar)
    window.addEventListener('keydown', sair)
    dom.classList.add('com-pincel')
    return () => { dom.removeEventListener('mouseup', aplicar); window.removeEventListener('keydown', sair); dom.classList.remove('com-pincel') }
  }, [editor, pincel])

  // ----- barra de formatação -----
  let ferramentas = null
  if (editavel && editor && barra) {
    const ts = editor.getAttributes('textStyle')
    const fonte = nomeFonte(ts.fontFamily), corpo = ts.fontSize ? String(parseFloat(ts.fontSize)) : ''
    const titulo = editor.isActive('heading')
    const par = editor.getAttributes(titulo ? 'heading' : 'paragraph')
    const alinha = par.alinha ?? (titulo ? 'center' : 'justify')
    /** Layout: vale para os parágrafos tocados pela seleção (ou o parágrafo do cursor). */
    const layout = (attrs: Record<string, unknown>, focar = true) => { const ch = editor.chain(); if (focar) ch.focus(); ch.updateAttributes('paragraph', attrs).updateAttributes('heading', attrs).run() }
    const campo = (a: 'recuo' | 'antes' | 'depois', rotulo: string, padrao: number, passo: number, dica: string) => (
      <label title={dica}>{rotulo}
        <input type="number" min={0} step={passo} value={par[a] ?? ''} placeholder={String(padrao).replace('.', ',')} onChange={e => layout({ [a]: numOuNulo(e.target.value) }, false)} />
      </label>
    )
    const fontes = fonte && !FONTES.includes(fonte) ? [...FONTES, fonte] : FONTES
    ferramentas = createPortal(
      <>
        <button onClick={() => editor.chain().focus().undo().run()} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button>
        <button onClick={() => editor.chain().focus().redo().run()} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button>
        <span className="sep" />
        <select aria-label="Fonte" title="Fonte do texto selecionado" value={fonte} onChange={e => (e.target.value ? editor.chain().focus().setFontFamily(familia(e.target.value)).run() : editor.chain().focus().unsetFontFamily().run())}>
          <option value="">Fonte padrão ({pg.fonte})</option>
          {fontes.map(f => <option key={f} value={f}>{f}</option>)}
        </select>
        <select aria-label="Tamanho da fonte" title="Tamanho do texto selecionado, em pontos" value={corpo} onChange={e => (e.target.value ? editor.chain().focus().setFontSize(e.target.value + 'pt').run() : editor.chain().focus().unsetFontSize().run())}>
          <option value="">{String(pg.tamanho).replace('.', ',')}</option>
          {(corpo && !CORPOS.includes(Number(corpo)) ? [...CORPOS, Number(corpo)].sort((a, b) => a - b) : CORPOS).map(c => <option key={c} value={c}>{String(c).replace('.', ',')}</option>)}
        </select>
        <button className={editor.isActive('bold') ? 'ativo' : ''} aria-pressed={editor.isActive('bold')} aria-label="Negrito" onClick={() => editor.chain().focus().toggleBold().run()} title="Negrito (Ctrl+B)"><b>N</b></button>
        <button className={editor.isActive('italic') ? 'ativo' : ''} aria-pressed={editor.isActive('italic')} aria-label="Itálico" onClick={() => editor.chain().focus().toggleItalic().run()} title="Itálico (Ctrl+I)"><i>I</i></button>
        <button className={editor.isActive('underline') ? 'ativo' : ''} aria-pressed={editor.isActive('underline')} aria-label="Sublinhado" onClick={() => editor.chain().focus().toggleUnderline().run()} title="Sublinhado (Ctrl+U)"><u>S</u></button>
        <span className="sep" />
        <select aria-label="Estilo do parágrafo" title="Estilo do parágrafo" value={editor.isActive('heading', { level: 2 }) ? 'h2' : editor.isActive('heading', { level: 3 }) ? 'h3' : 'p'}
          onChange={e => (e.target.value === 'p' ? editor.chain().focus().setParagraph().run() : editor.chain().focus().setHeading({ level: e.target.value === 'h2' ? 2 : 3 }).run())}>
          <option value="p">Texto</option><option value="h2">Título</option><option value="h3">Subtítulo</option>
        </select>
        <span className="sep" />
        {([['left', 'Esq.', 'Alinhar à esquerda'], ['center', 'Centro', 'Centralizar'], ['right', 'Dir.', 'Alinhar à direita'], ['justify', 'Just.', 'Justificar']] as const).map(([v, r, t]) => (
          <button key={v} className={alinha === v ? 'ativo' : ''} aria-pressed={alinha === v} aria-label={t} onClick={() => layout({ alinha: v })} title={t}>{r}</button>
        ))}
        <span className="sep" />
        <span className="popover" ref={refPar}>
          <button className={parAberto ? 'ativo' : ''} aria-expanded={parAberto} onClick={() => setParAberto(!parAberto)} title="Recuo, entrelinha e espaço antes e depois do parágrafo">Parágrafo ▾</button>
          {parAberto && (
            <div>
              {campo('recuo', 'Recuo', pg.recuo, 0.25, 'Recuo da primeira linha, em centímetros')}
              <label title="Espaçamento entre linhas">Entrelinha
          <select value={par.entre ?? ''} onChange={e => layout({ entre: numOuNulo(e.target.value) })}>
            <option value="">{String(pg.entre).replace('.', ',')}</option>
            {[1, 1.15, 1.3, 1.5, 1.75, 2].map(v => <option key={v} value={v}>{String(v).replace('.', ',')}</option>)}
            {par.entre != null && ![1, 1.15, 1.3, 1.5, 1.75, 2].includes(par.entre) && <option value={par.entre}>{String(par.entre).replace('.', ',')}</option>}
          </select>
              </label>
              {campo('antes', 'Antes', pg.antes, 1, 'Espaço antes do parágrafo, em pontos')}
              {campo('depois', 'Depois', pg.depois, 1, 'Espaço depois do parágrafo, em pontos')}
            </div>
          )}
        </span>
        <span className="sep" />
        <button onClick={() => editor.chain().focus().setHorizontalRule().run()} title="Divisor de cena">* * *</button>
        <button onClick={() => editor.chain().focus().insertContent('<hr data-quebra="pagina">').run()} title="Quebra de página manual">Quebra</button>
        <button onClick={() => refImagem.current?.click()} title="Inserir uma imagem (JPEG ou PNG) na posição do cursor">Imagem</button>
        <input ref={refImagem} type="file" accept="image/png,image/jpeg" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) try { editor.chain().focus().setImage({ src: await imagemDoTexto(f), alt: f.name.replace(/\.[^.]+$/, '') }).run() } catch { void avisar('Não foi possível abrir esta imagem.') } }} />
        <button className={pincel ? 'ativo' : ''} aria-pressed={!!pincel} onClick={copiarFormato} title="Pincel: copia a formatação do trecho onde está o cursor. Depois, selecione o trecho que deve recebê-la (Esc cancela).">Pincel</button>
        {pincel && <em className="aviso-pincel">Formatação copiada: selecione o trecho de destino.</em>}
      </>, barra)
  }

  return <>{ferramentas}<EditorContent editor={editor} className="texto" /></>
}

function ConfigPagina({ livro, onClose }: { livro: Livro; onClose(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const pg = paginaDe(livro)
  const mudar = (p: Partial<Pagina>) => editarLivro(livro.id, l => { l.pagina = { ...paginaDe(l), ...p } })
  const mudarNum = (n: Partial<Pagina['num']>) => mudar({ num: { ...pg.num, ...n } })
  const formato = Object.entries(TAMANHOS).find(([, t]) => t.w === pg.largura && t.h === pg.altura)?.[0] ?? 'outro'
  /** campo numérico em centímetros para uma medida guardada em milímetros */
  const cm = (rotulo: string, k: 'largura' | 'altura' | 'sup' | 'inf' | 'esq' | 'dir', min: number, max: number) => (
    <label>{rotulo}
      <input type="number" step={0.1} min={min} max={max} value={pg[k] / 10} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= min && v <= max) mudar({ [k]: Math.round(v * 100) / 10 }) }} />
    </label>
  )
  const num = (rotulo: string, k: 'tamanho' | 'entre' | 'recuo' | 'antes' | 'depois', passo: number, min: number, max: number) => (
    <label>{rotulo}
      <input type="number" step={passo} min={min} max={max} value={pg[k]} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= min && v <= max) mudar({ [k]: v }) }} />
    </label>
  )
  const fontes = FONTES.includes(pg.fonte) ? FONTES : [...FONTES, pg.fonte]
  return (
    <Modal titulo="Página e numeração" onClose={onClose}>
      <div className="config-pagina">
        <h4>Tamanho da página</h4>
        <div className="grade">
          <label className="largo">Formato
            <select value={formato} onChange={e => { const t = TAMANHOS[e.target.value]; if (t) mudar({ largura: t.w, altura: t.h }) }}>
              {Object.entries(TAMANHOS).map(([k, t]) => <option key={k} value={k}>{t.nome}</option>)}
              <option value="outro">Personalizado</option>
            </select>
          </label>
          {cm('Largura (cm)', 'largura', 7, 35)}
          {cm('Altura (cm)', 'altura', 10, 45)}
        </div>
        <h4>Margens (cm)</h4>
        <div className="grade quatro">
          {cm('Superior', 'sup', 0.5, 8)}{cm('Inferior', 'inf', 0.5, 8)}{cm('Esquerda', 'esq', 0.5, 8)}{cm('Direita', 'dir', 0.5, 8)}
        </div>
        <h4>Texto padrão do livro</h4>
        <div className="grade">
          <label className="largo">Fonte
            <select value={pg.fonte} onChange={e => mudar({ fonte: e.target.value })}>{fontes.map(f => <option key={f} value={f}>{f}</option>)}</select>
          </label>
          {num('Tamanho (pt)', 'tamanho', 0.5, 6, 30)}
          {num('Entrelinha', 'entre', 0.05, 0.9, 3)}
          {num('Recuo da 1ª linha (cm)', 'recuo', 0.25, 0, 5)}
          {num('Espaço antes (pt)', 'antes', 1, 0, 60)}
          {num('Espaço depois (pt)', 'depois', 1, 0, 60)}
        </div>
        <p className="dica">Vale para todo o texto que não tem formatação própria. O que você formatar pela barra, em um trecho ou parágrafo, prevalece sobre o padrão.</p>
        <label className="check"><input type="checkbox" checked={pg.capNova} onChange={e => mudar({ capNova: e.target.checked })} /> Cada capítulo começa em uma página nova</label>
        <h4>Abertura dos capítulos</h4>
        <div className="grade">
          <label>Posição do título
            <select value={pg.abertura.altura} onChange={e => mudar({ abertura: { ...pg.abertura, altura: e.target.value as Pagina['abertura']['altura'] } })}><option value="alto">No alto da página</option><option value="terco">Mais abaixo, com respiro</option></select>
          </label>
          <label>Ornamento sob o título
            <select value={ORNAMENTOS[pg.abertura.ornamento] ? pg.abertura.ornamento : 'nenhum'} onChange={e => mudar({ abertura: { ...pg.abertura, ornamento: e.target.value } })}>{Object.entries(ORNAMENTOS).map(([k, o]) => <option key={k} value={k}>{o.nome}</option>)}<option value="nenhum">Nenhum</option></select>
          </label>
          <label>Separador de cena
            <select value={ORNAMENTOS[pg.abertura.separador] ? pg.abertura.separador : 'asteriscos'} onChange={e => mudar({ abertura: { ...pg.abertura, separador: e.target.value } })}><option value="asteriscos">* * *</option>{Object.entries(ORNAMENTOS).map(([k, o]) => <option key={k} value={k}>{o.nome}</option>)}</select>
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={pg.abertura.numero} onChange={e => mudar({ abertura: { ...pg.abertura, numero: e.target.checked } })} /> Mostrar “Capítulo 1, 2, 3…” acima do título (páginas avulsas não contam)</label>
        <p className="dica">A abertura sai igual na prévia e no PDF. O separador de cena é inserido pelo botão * * * da barra.</p>
        <h4>Numeração das páginas</h4>
        <label className="check"><input type="checkbox" checked={pg.num.ativa} onChange={e => mudarNum({ ativa: e.target.checked })} /> Numerar as páginas</label>
        {pg.num.ativa && (
          <>
            <div className="grade">
              <label>Posição
                <select value={pg.num.onde} onChange={e => mudarNum({ onde: e.target.value as Pagina['num']['onde'] })}><option value="rodape">Rodapé</option><option value="cabecalho">Cabeçalho</option></select>
              </label>
              <label>Alinhamento
                <select value={pg.num.alinha} onChange={e => mudarNum({ alinha: e.target.value as Pagina['num']['alinha'] })}><option value="esq">Esquerda</option><option value="centro">Centro</option><option value="dir">Direita</option></select>
              </label>
              <label>Páginas iniciais sem número
                <input type="number" min={0} max={50} value={pg.num.ocultas} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0) mudarNum({ ocultas: Math.round(v) }) }} />
              </label>
              <label>Começar a numeração em
                <input type="number" min={0} max={9999} value={pg.num.inicio} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0) mudarNum({ inicio: Math.round(v) }) }} />
              </label>
            </div>
            <label className="check"><input type="checkbox" checked={pg.num.contar} onChange={e => mudarNum({ contar: e.target.checked })} /> As páginas sem número entram na contagem</label>
            <p className="dica">Para esconder o número só na capa, deixe 1 página inicial sem número. Com a contagem desligada, a primeira página numerada recebe o número inicial.</p>
          </>
        )}
        <div className="rodape"><button className="primario" onClick={onClose}>Concluir</button></div>
      </div>
    </Modal>
  )
}

export default function Manuscrito({ livro, editavel, foco, setFoco, abrirFicha }: { livro: Livro; editavel: boolean; foco: boolean; setFoco(v: boolean): void; abrirFicha(id: string): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const links = useApp(s => s.config.links)
  const setConfig = useApp(s => s.setConfig)
  const [capId, setCapId] = useState<string | undefined>(livro.capitulos[0]?.id)
  const [painel, setPainel] = useState<'fichas' | 'revisao' | null>(() => (window.innerWidth > 1000 ? 'fichas' : null))
  const [aberta, setAberta] = useState<string | null>(null)
  const [balao, setBalao] = useState<{ id: string; x: number; y: number } | null>(null)
  // a folha tem tamanho real: em tela estreita começa menor, para caber
  const [zoom, setZoom] = useState(() => { const w = window.innerWidth; return w < 480 ? 0.5 : w < 760 ? 0.75 : w < 1100 ? 1 : 1.25 })
  const [config, setConfigAberta] = useState(false)
  const [editorAtual, setEditorAtual] = useState<TEditor | null>(null)
  const [historico, setHistorico] = useState(false)
  const [rev, setRev] = useState(0) // muda quando o texto é trocado por fora do editor (restauração), para ele reabrir
  const [barra, setBarra] = useState<HTMLElement | null>(null)
  const [medida, setMedida] = useState<{ caps: MedidaCap[]; total: number } | null>(null)
  const [naTela, setNaTela] = useState(0) // página do capítulo que está à vista (0 = a primeira)
  const [campoPagina, setCampoPagina] = useState<string | null>(null)
  const cap = livro.capitulos.find(c => c.id === capId) ?? livro.capitulos[0]
  const nomes = useMemo(() => (links ? indiceNomes(livro.fichas) : null), [livro.fichas, links])
  const total = palavrasLivro(livro)
  const pg = paginaDe(livro), geo = geoDe(pg), chavePg = chavePagina(pg)

  // páginas do livro inteiro: recalculadas sempre que o texto ou o layout mudam
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => { medirLivro(livro, () => vivo).then(r => { if (vivo && r) setMedida(r) }).catch(() => {}) }, 500)
    return () => { vivo = false; clearTimeout(t) }
  }, [livro.capitulos, chavePg, pg.capNova])

  useEffect(() => {
    const fechar = (e: KeyboardEvent) => { if (e.key === 'Escape') { setBalao(null); setFoco(false) } }
    window.addEventListener('keydown', fechar)
    return () => window.removeEventListener('keydown', fechar)
  }, [setFoco])

  const mesa = useRef<HTMLDivElement>(null)
  const folha = useRef<HTMLDivElement>(null)
  const topo = useRef<HTMLDivElement>(null)
  const indice = livro.capitulos.findIndex(c => c.id === cap?.id)
  const anterior = livro.capitulos[indice - 1], seguinte = livro.capitulos[indice + 1]
  const med = medida?.caps[indice]
  const primeira = med?.pagina ?? 1
  const inicio = med?.inicio ?? (cap?.avulsa ? 0 : cabecaDe(pg))

  // ----- páginas: qual está à vista, ir para outra -----
  const cabecas = () => [...(folha.current?.querySelectorAll<HTMLElement>('.pg-quebra:not(.final) .pg-cabeca') ?? [])]
  const olhar = () => {
    const m = mesa.current
    if (!m) return
    const meio = m.getBoundingClientRect().top + m.clientHeight * 0.4
    setNaTela(cabecas().filter(c => c.getBoundingClientRect().top <= meio).length)
  }
  const rolarPara = (k: number) => {
    const m = mesa.current, alvo = k <= 0 ? folha.current : cabecas()[k - 1]
    if (!m || !alvo) return
    m.scrollTop += alvo.getBoundingClientRect().top - m.getBoundingClientRect().top - (topo.current?.offsetHeight ?? 0) - 10
    olhar()
  }
  const destino = useRef<number | null>(null)
  const irPara = (p: number) => {
    if (!medida) return
    const alvo = Math.min(Math.max(1, Math.round(p)), medida.total)
    let i = 0
    medida.caps.forEach((c, k) => { if (c.pagina <= alvo) i = k })
    const k = alvo - medida.caps[i].pagina
    if (livro.capitulos[i] && livro.capitulos[i].id !== cap?.id) { destino.current = k; setCapId(livro.capitulos[i].id) } else rolarPara(k)
  }

  const ctx = useRef<Contexto | null>(null)
  ctx.current = {
    geo, inicio, onde: pg.num.onde, alinha: pg.num.alinha,
    numero: k => numeroDe(primeira + k, pg),
    aoPaginar: () => requestAnimationFrame(() => {
      if (destino.current !== null) { const k = destino.current; destino.current = null; rolarPara(k) } else olhar()
    }),
  }
  const chaveCtx = [chavePg, inicio, primeira, JSON.stringify(pg.num), zoom].join('|')

  // Leitura contínua: rolar além do fim do capítulo leva ao seguinte; além do topo, ao anterior.
  const rolagem = useRef({ soma: 0, quando: 0, trava: 0, chegar: null as 'topo' | 'fim' | null })
  const virar = (d: 1 | -1) => {
    const alvo = d > 0 ? seguinte : anterior
    if (!alvo) return
    rolagem.current.chegar = d > 0 ? 'topo' : 'fim'
    rolagem.current.trava = Date.now() + 700 // segura a inércia da rolagem para não pular dois capítulos
    setCapId(alvo.id)
  }
  useEffect(() => {
    const m = mesa.current, r = rolagem.current
    setNaTela(0)
    if (!m || !r.chegar) return
    const onde = r.chegar
    r.chegar = null
    // espera as páginas do capítulo serem desenhadas antes de posicionar
    setTimeout(() => { m.scrollTop = onde === 'topo' ? 0 : m.scrollHeight; olhar() }, 60)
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
  const paginaAtual = primeira + naTela
  const numTopo = pg.num.onde === 'cabecalho' ? numeroDe(primeira, pg) : ''

  return (
    <div className="manuscrito" onClick={() => balao && setBalao(null)}>
      {!foco && (
        <aside className="capitulos">
          <h4>Capítulos</h4>
          <ol>
            {livro.capitulos.map((c, i) => (
              <li key={c.id} className={c.id === cap?.id ? 'ativo' : ''}>
                <button className="nome" onClick={() => setCapId(c.id)}>{c.titulo || 'Sem título'}<small>{c.avulsa ? 'página avulsa · ' : ''}{palavras(c.html).toLocaleString('pt-BR')} palavras{medida?.caps[i] ? ` · pág. ${medida.caps[i].pagina}` : ''}</small></button>
                {editavel && (
                  <span className="mini">
                    <button disabled={i === 0} onClick={() => mover(i, -1)} title="Subir">↑</button>
                    <button disabled={i === livro.capitulos.length - 1} onClick={() => mover(i, 1)} title="Descer">↓</button>
                    <button disabled={livro.capitulos.length === 1} title="Excluir capítulo" onClick={async () => { if (await confirmar(`Excluir “${c.titulo}” e todo o seu texto? Ele fica guardado no Histórico deste navegador, de onde pode ser recuperado.`)) { editarLivro(livro.id, l => { l.capitulos = l.capitulos.filter(x => x.id !== c.id) }); if (capId === c.id) setCapId(livro.capitulos.find(x => x.id !== c.id)?.id) } }}>×</button>
                  </span>
                )}
              </li>
            ))}
          </ol>
          {editavel && <button onClick={() => { const id = uid(); editarLivro(livro.id, l => { l.capitulos.push({ id, titulo: `Capítulo ${l.capitulos.filter(c => !c.avulsa).length + 1}`, html: '<p></p>' }) }); setCapId(id) }}>+ Novo capítulo</button>}
          {editavel && <button title="Capa, dedicatória, epígrafe: uma página sem título de capítulo" onClick={() => { const id = uid(); editarLivro(livro.id, l => { l.capitulos.push({ id, titulo: 'Página avulsa', html: '<p></p>', avulsa: true }) }); setCapId(id) }}>+ Página avulsa</button>}
        </aside>
      )}

      <div className="mesa" ref={mesa} onWheel={aoRolar} onScroll={olhar}>
        <div className="barra-topo" ref={topo}>
          <div className="status">
            <span>{palavras(cap?.html ?? '').toLocaleString('pt-BR')} palavras no capítulo · {total.toLocaleString('pt-BR')} no livro</span>
            <span className="paginas">
              <button disabled={!medida || paginaAtual <= 1} onClick={() => irPara(paginaAtual - 1)} title="Página anterior" aria-label="Página anterior">‹</button>
              Página
              <input aria-label="Ir para a página" title="Digite o número e tecle Enter" inputMode="numeric" value={campoPagina ?? String(paginaAtual)} disabled={!medida}
                onFocus={e => e.target.select()} onChange={e => setCampoPagina(e.target.value.replace(/\D/g, ''))}
                onBlur={() => setCampoPagina(null)} onKeyDown={e => { if (e.key === 'Enter') { if (campoPagina) irPara(Number(campoPagina)); setCampoPagina(null); (e.target as HTMLInputElement).blur() } }} />
              de {medida ? medida.total : '…'}
              <button disabled={!medida || paginaAtual >= medida.total} onClick={() => irPara(paginaAtual + 1)} title="Próxima página" aria-label="Próxima página">›</button>
            </span>
            <span>
              <select value={zoom} onChange={e => setZoom(Number(e.target.value))} aria-label="Zoom da página" title="Zoom da página">
                {[0.5, 0.75, 1, 1.25, 1.5, 2].map(z => <option key={z} value={z}>{z * 100}%</option>)}
              </select>
            </span>
            <span className="direita">
              {editavel && <button onClick={() => setConfigAberta(true)} title="Tamanho da página, margens, texto padrão e numeração">Página</button>}
              <button className={links ? 'ativo' : ''} aria-pressed={links} onClick={() => setConfig({ links: !links })} title="Mostrar como links os nomes de personagens, lugares e objetos que já têm ficha">Links do universo</button>
              {!foco && <button className={painel === 'fichas' ? 'ativo' : ''} aria-pressed={painel === 'fichas'} onClick={() => setPainel(painel === 'fichas' ? null : 'fichas')}>Fichas</button>}
              {!foco && <button className={painel === 'revisao' ? 'ativo' : ''} aria-pressed={painel === 'revisao'} onClick={() => setPainel(painel === 'revisao' ? null : 'revisao')}>Revisão</button>}
              {!foco && <button onClick={() => setHistorico(true)} title="Versões anteriores deste capítulo e capítulos excluídos">Histórico</button>}
              <button className={foco ? 'ativo' : ''} aria-pressed={foco} onClick={() => setFoco(!foco)} title="Esc para sair">{foco ? 'Sair do Foco' : 'Modo Foco'}</button>
            </span>
          </div>
          <div className="barra-formato" ref={setBarra} />
        </div>
        {cap?.avulsa && (
          <input className="rotulo-avulsa" title="Página avulsa: este nome aparece só na lista ao lado, não no livro" value={cap.titulo} disabled={!editavel} aria-label="Nome da página avulsa"
            onChange={e => editarLivro(livro.id, l => { l.capitulos.find(c => c.id === cap.id)!.titulo = e.target.value })} />
        )}
        {cap && (
          <div className="folha paginada" ref={folha} style={{ ...estiloFolha(pg), zoom }}>
            <div className="pg-topo" style={{ height: geo.sup }}>{numTopo && <span className={'pg-num ' + pg.num.alinha} style={{ padding: `0 ${geo.dir}px 0 ${geo.esq}px` }}>{numTopo}</span>}</div>
            {!cap.avulsa && (
              <div className="cabeca-cap" style={{ height: cabecaDe(pg), paddingTop: cabecaDe(pg) - cabecaDe({ ...pg, abertura: { ...pg.abertura, altura: 'alto' } }) }}>
                {pg.abertura.numero && <div className="rotulo-cap" aria-label={`Capítulo ${numeroCap(livro, cap.id)}`}>{rotuloCap(numeroCap(livro, cap.id))}</div>}
                <input className="titulo-cap" value={cap.titulo} disabled={!editavel} aria-label="Título do capítulo" onChange={e => editarLivro(livro.id, l => { l.capitulos.find(c => c.id === cap.id)!.titulo = e.target.value })} />
                <div className="ornamento" aria-hidden="true">{ORNAMENTOS[pg.abertura.ornamento] && <svg viewBox={`0 0 ${ORN_W} ${ORN_H}`} width={ORN_W} height={ORN_H}><path d={ORNAMENTOS[pg.abertura.ornamento].d} fill="currentColor" /></svg>}</div>
              </div>
            )}
            <Editor key={cap.id + ':' + rev} cap={cap} editavel={editavel} nomes={nomes} pg={pg} ctx={ctx} chaveCtx={chaveCtx} barra={barra}
              aoCriar={setEditorAtual}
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

      {historico && <Historico livro={livro} cap={cap} editavel={editavel} aoMudar={id => { setCapId(id); setRev(r => r + 1) }} onClose={() => setHistorico(false)} />}
      {!foco && painel === 'fichas' && (
        <aside className="lateral">
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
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
          <button className="icone fechar-lateral" aria-label="Fechar o painel" onClick={() => setPainel(null)}>×</button>
          <h4>Revisão deste capítulo</h4>
          <p className="dica">Verificação local por regras. Aponta, mas não altera o seu texto.</p>
          {!alertas.length && <p>Nenhum apontamento.</p>}
          {alertas.map((a, i) => <div key={i} className="alerta"><strong>{a.tipo}</strong>{a.texto && <span> — {a.texto}</span>}<q>{a.trecho}</q></div>)}
          {cap && <Revisor key={cap.id} cap={cap} editor={editorAtual} editavel={editavel} />}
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
      {config && <ConfigPagina livro={livro} onClose={() => setConfigAberta(false)} />}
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

// Biblioteca Lexical: selecionada uma palavra no manuscrito, uma barra discreta oferece sinônimos, significado, antônimos e a
// Estrela. A consulta nunca muda o texto; só o clique do autor numa palavra muda, e só naquela ocorrência.
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as Tecla, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import type { Editor } from '@tiptap/react'
import type { Transaction } from '@tiptap/pm/state'
import { closeHistory } from '@tiptap/pm/history'
import { useApp } from '../store'
import { textoDe } from '../analise'
import type { Vocabulario } from '../types'
import { pedir, strellaPronta } from '../extracao'
import { Palavra, type ConsultaPalavra } from '../esquema'
import { aoJeito, aquecer, generoDeEpoca, usosNaObra, comCaixa, descrever, escalaDe, generoDaForma, generoDe, opcoes, procurar, repeticoes, vizinhos, type Achado, type Ajuste, type Listas, type Opcao } from './base'

type Aba = 'sinonimos' | 'significado' | 'antonimos' | 'estrela'
interface Alvo { from: number; to: number; texto: string }
interface Troca { de: string; para: string; ajustes: Ajuste[] }

/** A palavra (ou expressão curta) que a seleção cobre inteira, sem os espaços e a pontuação que vieram junto. */
function palavraDe(editor: Editor): Alvo | null {
  const { from, to, $from, $to, empty } = editor.state.selection
  if (empty || !$from.sameParent($to) || !$from.parent.isTextblock || to - from > 90) return null
  const bruto = editor.state.doc.textBetween(from, to, '\n', '￼')
  const a = /^[^\p{L}]*/u.exec(bruto)![0].length, z = /[^\p{L}]*$/u.exec(bruto)![0].length
  const texto = bruto.slice(a, bruto.length - z)
  if (!texto || a + z >= bruto.length || !/^[\p{L}\p{M}]+(?:[-'’ \u00a0][\p{L}\p{M}]+){0,5}$/u.test(texto)) return null
  const par = $from.parent.textBetween(0, $from.parent.content.size, '\n', '￼'), i = $from.parentOffset + a
  // meia palavra selecionada não é uma palavra: trocar “cas” de “casa” estragaria o texto
  if (/[\p{L}\p{M}]/u.test(par[i - 1] ?? '') || /[\p{L}\p{M}]/u.test(par[i + texto.length] ?? '')) return null
  return { from: from + a, to: from + a + texto.length, texto }
}
/** O parágrafo da palavra e onde ela começa nele. */
function emVolta(editor: Editor, alvo: Alvo) {
  const $p = editor.state.doc.resolve(alvo.from)
  return { par: $p.parent.textBetween(0, $p.parent.content.size, '\n', '￼'), i: $p.parentOffset, inicio: $p.start() }
}
/** Só a frase da palavra, com ela marcada: é tudo o que a Estrela recebe. */
function fraseDe(par: string, i: number, n: number) {
  const LIM = 260
  let a = Math.max(0, i - LIM), z = Math.min(par.length, i + n + LIM)
  const antes = [...par.slice(a, i).matchAll(/[.!?…]["”»]?\s+(?=[\p{Lu}—–"“«])|\n/gu)].at(-1)
  if (antes) a += antes.index + antes[0].length
  else if (a > 0) a += par.slice(a).search(/\s/) + 1
  const depois = /[.!?…]+["”»]?(?=\s|$)|\n/.exec(par.slice(i + n, z))
  if (depois) z = i + n + depois.index + depois[0].length
  else if (z < par.length) z = par.lastIndexOf(' ', z)
  const limpa = (s: string) => s.replace(/[￼⟦⟧]/g, '')
  return { antes: limpa(par.slice(a, i)).trimStart(), depois: limpa(par.slice(i + n, Math.max(z, i + n))).trimEnd() }
}

const Livro = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" aria-hidden="true"><path d="M12 6.2C10 4.7 7 4.3 3 4.5v13.6c4-.2 7 .2 9 1.7 2-1.5 5-1.9 9-1.7V4.5c-4-.2-7 .2-9 1.7Z" /><path d="M12 6.2v13.6" /></svg>
const Dicionario = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M5 5.5A2.5 2.5 0 0 1 7.5 3H19v18H7.5A2.5 2.5 0 0 1 5 18.5Z" /><path d="M5 18.5A2.5 2.5 0 0 1 7.5 16H19" /><path d="m9.5 13 2.5-6.5 2.5 6.5M10.4 11h3.2" /></svg>
const Setas = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d="M4 9h15M15 5l4 4-4 4M20 16H5M9 12l-4 4 4 4" /></svg>
const Brilho = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M11 3c.9 5.2 2.8 7.1 8 8-5.2.9-7.1 2.8-8 8-.9-5.2-2.8-7.1-8-8 5.2-.9 7.1-2.8 8-8ZM19 2.5c.3 1.7.8 2.2 2.5 2.5-1.7.3-2.2.8-2.5 2.5-.3-1.7-.8-2.2-2.5-2.5 1.7-.3 2.2-.8 2.5-2.5Z" /></svg>
const ABAS: { id: Aba; nome: string; dica: string; icone: ReactNode; ouro?: boolean }[] = [
  { id: 'sinonimos', nome: 'Sinônimos', dica: 'Sinônimos (Shift+F7)', icone: <Livro />, ouro: true },
  { id: 'significado', nome: 'Significado', dica: 'O que a palavra quer dizer', icone: <Dicionario /> },
  { id: 'antonimos', nome: 'Antônimos', dica: 'Palavras de sentido contrário', icone: <Setas /> },
  { id: 'estrela', nome: 'Estrela', dica: 'Alternativas para o sentido desta frase, com a IA', icone: <Brilho />, ouro: true },
]
/** Setas andam pelos botões de uma barra; Home e End vão às pontas. */
function andar(e: Tecla<HTMLElement>) {
  const passo = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
  if (!passo && e.key !== 'Home' && e.key !== 'End') return
  const so = e.currentTarget.querySelector('.troca') ? 'button.troca' : 'button:not(:disabled)', b = [...e.currentTarget.querySelectorAll<HTMLElement>(so)], i = b.indexOf(document.activeElement as HTMLElement)
  e.preventDefault()
  b[e.key === 'Home' ? 0 : e.key === 'End' ? b.length - 1 : (i + passo! + b.length) % b.length]?.focus()
}

/** O Tab dá a volta dentro da janela: sair dela sem querer levaria a digitação para outro lugar da página. */
function volta(e: Tecla<HTMLElement>) {
  if (e.key !== 'Tab') return
  const f = [...e.currentTarget.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], input')].filter(x => x.tabIndex >= 0), i = f.indexOf(document.activeElement as HTMLElement)
  if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0]?.focus() }
}

export default function Lexico({ editor, livroId, livre, sozinha, aoAbrir }: { editor: Editor; /** aqui não há barra de formatação flutuante para dividir o espaço */ sozinha?: boolean; livroId: string; aoAbrir(sim: boolean): void; /** nada mais aberto por cima da seleção */ livre: boolean }) {
  const [alvo, setAlvo] = useState<Alvo | null>(null)
  const [aba, setAba] = useState<Aba>('sinonimos')
  /** a seleção para a qual o autor fechou a barra com Esc: não insiste nela */
  const [recusada, setRecusada] = useState('')
  const [feita, setFeita] = useState<{ de: string; para: string } | null>(null)
  const barra = useRef<HTMLDivElement>(null)
  const refAlvo = useRef(alvo)
  refAlvo.current = alvo
  useEffect(() => { aoAbrir(!!alvo); return () => aoAbrir(false) }, [!!alvo])

  // a palavra consultada acompanha o texto: se ele mudar em volta, a troca ainda cai no lugar certo; se ela mudar, a janela fecha
  useEffect(() => {
    const segue = ({ transaction: tr }: { transaction: Transaction }) => {
      if (!tr.docChanged) return
      if (!tr.getMeta('lexico')) setFeita(null)
      const a = refAlvo.current
      if (!a) return
      const from = tr.mapping.map(a.from, 1), to = tr.mapping.map(a.to, -1)
      setAlvo(to > from && tr.doc.textBetween(from, to, '\n', '￼') === a.texto ? { ...a, from, to } : null)
    }
    editor.on('transaction', segue)
    return () => { editor.off('transaction', segue) }
  }, [editor])
  useEffect(() => { if (!feita) return; const t = setTimeout(() => setFeita(null), 12_000); return () => clearTimeout(t) }, [feita])

  const sel = livre && !alvo && editor.isEditable ? palavraDe(editor) : null
  const chave = sel ? `${sel.from}:${sel.to}:${sel.texto}` : ''
  const aberta = !!sel && chave !== recusada && (editor.isFocused || !!barra.current?.contains(document.activeElement))
  useEffect(() => { if (aberta && sel) aquecer(sel.texto) }, [aberta, sel?.texto])
  useEffect(() => { if (!sel && recusada && !alvo) setRecusada('') }, [!sel])

  // Shift+F7, o atalho de dicionário de sinônimos do Word: sem seleção, vale a palavra do cursor. Alt+F10 leva o foco à barra.
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && aberta) { e.preventDefault(); e.stopPropagation() /* fecha só a barra, e não a janela ou o modo em volta */; setRecusada(chave); if (barra.current?.contains(document.activeElement)) editor.commands.focus(); return }
      if (e.key === 'F10' && e.altKey && aberta) { e.preventDefault(); barra.current?.querySelector('button')?.focus(); return }
      if (e.key !== 'F7' || !e.shiftKey || !editor.isFocused || !livre) return
      e.preventDefault()
      if (editor.state.selection.empty) {
        const { $from } = editor.state.selection, t = $from.parent.textBetween(0, $from.parent.content.size, '\n', '￼'), o = $from.parentOffset
        const a = /[\p{L}\p{M}-]*$/u.exec(t.slice(0, o))![0].length, z = /^[\p{L}\p{M}-]*/u.exec(t.slice(o))![0].length
        if (a + z) editor.commands.setTextSelection({ from: $from.pos - a, to: $from.pos + z })
      }
      const p = palavraDe(editor)
      if (p) { setAba('sinonimos'); setAlvo(p) }
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [editor, aberta, chave, livre])

  function fechar(devolver = true) {
    const a = refAlvo.current
    setAlvo(null)
    if (!a) return
    setRecusada(`${a.from}:${a.to}:${a.texto}`)
    if (devolver && !editor.isDestroyed) editor.chain().setTextSelection({ from: a.from, to: a.to }).focus(null, { scrollIntoView: false }).run()
  }

  /** A única porta por onde o texto muda. Uma transação só: um Ctrl+Z desfaz tudo o que ela fez. */
  function trocar(t: Troca) {
    const a = refAlvo.current
    if (!a || !editor.isEditable) return
    const { state, view } = editor, { inicio } = emVolta(editor, a)
    const pecas = [{ from: a.from, de: a.texto, para: t.para }, ...t.ajustes.map(x => ({ from: inicio + x.i, de: x.de, para: x.para }))].sort((x, y) => y.from - x.from)
    if (pecas.some(p => state.doc.textBetween(p.from, p.from + p.de.length, '\n', '￼') !== p.de)) return fechar()
    const tr = closeHistory(state.tr)
    for (const p of pecas) {
      // a palavra nova herda a formatação da antiga: fonte, tamanho, cor, negrito, itálico, sublinhado
      const marcas = state.doc.nodeAt(p.from)?.marks ?? []
      tr.replaceWith(p.from, p.from + p.de.length, state.schema.text(p.para, marcas))
    }
    tr.setMeta('lexico', true)
    setAlvo(null)
    view.dispatch(tr)
    view.dispatch(closeHistory(view.state.tr)) // o que for digitado depois é outro passo do histórico
    const fim = tr.mapping.map(a.to, 1)
    editor.chain().setTextSelection(fim).focus(null, { scrollIntoView: false }).run()
    setFeita({ de: t.de, para: t.para })
  }

  let caixa: { x: number; y: number; cima: boolean } | null = null
  if (aberta && sel) try {
    const a = editor.view.coordsAtPos(sel.from, 1), b = editor.view.coordsAtPos(sel.to, -1)
    const meia = Math.min(170, window.innerWidth / 2 - 8), x = Math.max(meia + 8, Math.min(window.innerWidth - meia - 8, a.top === b.top ? (a.left + b.right) / 2 : b.right))
    // a barra de formatação fica em cima da palavra; esta, embaixo. Perto do topo, a outra desce, e esta vai depois dela;
    // perto do pé da janela, esta sobe para cima da outra
    const outra = sozinha ? -6 : document.querySelector('.bolha-formato')?.getBoundingClientRect().height ?? 40
    const desceu = a.top <= 120, y = b.bottom + 8 + (desceu ? outra + 6 : 0)
    if (b.bottom > 0 && a.top < window.innerHeight) caixa = y + 66 > window.innerHeight ? { x, y: a.top - 8 - outra - 6, cima: true } : { x, y, cima: false }
  } catch { /* a palavra saiu da página enquanto a barra se desenhava */ }

  return createPortal(<>
    {caixa && sel && (
      <div ref={barra} className="lex-barra" role="toolbar" aria-label={`Biblioteca Lexical: ${sel.texto}`} style={{ left: caixa.x, top: caixa.y, transform: `translate(-50%, ${caixa.cima ? '-100%' : '0'})` }} onMouseDown={e => e.preventDefault()} onKeyDown={andar}>
        {ABAS.map((x, i) => <button key={x.id} tabIndex={i ? -1 : 0} className={x.ouro ? 'ouro' : ''} title={x.dica} onClick={() => { setAba(x.id); setAlvo(sel) }}>{x.icone}<span>{x.nome}</span></button>)}
      </div>
    )}
    {alvo && <Janela key={alvo.texto + ':' + livroId} editor={editor} alvo={alvo} aba={aba} setAba={setAba} livroId={livroId} fechar={fechar} trocar={trocar} />}
    {feita && (
      <div className="lex-feita" role="status">
        <span>“{feita.de}” virou “{feita.para}”.</span>
        <button onClick={() => { setFeita(null); editor.chain().undo().focus(null, { scrollIntoView: false }).run() }}>Desfazer substituição</button>
        <button className="icone" aria-label="Fechar aviso" onClick={() => setFeita(null)}>×</button>
      </div>
    )}
  </>, document.body)
}

/** Liga ou desliga uma palavra no vocabulário da obra. Preferir e evitar são contrários: marcar um tira o outro. */
export function anotarVocab(livroId: string, tipo: keyof Vocabulario, lema: string) {
  useApp.getState().editarLivro(livroId, l => {
    const v: Vocabulario = { ...l.vocab }, tinha = v[tipo]?.includes(lema)
    v[tipo] = tinha ? v[tipo]!.filter(x => x !== lema) : [...(v[tipo] ?? []), lema]
    if (!tinha && tipo !== 'proposital') { const o = tipo === 'prefere' ? 'evita' : 'prefere'; if (v[o]) v[o] = v[o]!.filter(x => x !== lema) }
    l.vocab = v
  })
}

/** Resposta da Estrela por frase, enquanto a página estiver aberta: abrir de novo a mesma palavra não pede outra vez. */
const respostas = new Map<string, ConsultaPalavra>()

function Janela({ editor, alvo, aba, setAba, livroId, fechar, trocar }: { editor: Editor; alvo: Alvo; aba: Aba; setAba(a: Aba): void; livroId: string; fechar(devolver?: boolean): void; trocar(t: Troca): void }) {
  const { config, setConfig } = useApp()
  const [achados, setAchados] = useState<Achado[] | null>(null)
  const [qual, setQual] = useState(0)
  const [listas, setListas] = useState<Listas | null>(null)
  const [erro, setErro] = useState('')
  const [vez, setVez] = useState(0)
  const [acerto, setAcerto] = useState<Troca | null>(null)
  const janela = useRef<HTMLDivElement>(null)
  const a = achados?.[qual]
  const literario = !config.lexicoSolto
  const livro = useApp(s => s.livros.find(l => l.id === livroId))
  const vocab = livro?.vocab, epoca = generoDeEpoca(livro?.genero ?? '')
  const [usos] = useState(() => usosNaObra((livro?.capitulos ?? []).map(c => textoDe(c.html))))
  const [verEvitadas, setVerEvitadas] = useState(false)

  useEffect(() => {
    let vivo = true
    setErro('')
    const { par, i } = emVolta(editor, alvo)
    procurar(alvo.texto, /([\p{L}]+)\s+$/u.exec(par.slice(0, i))?.[1] ?? '').then(r => { if (vivo) setAchados(r) }, e => { if (vivo) setErro((e as Error).message) })
    return () => { vivo = false }
  }, [vez])
  useEffect(() => {
    let vivo = true
    setListas(null)
    if (a) opcoes(a, alvo.texto).then(l => { if (vivo) setListas(l) }, e => { if (vivo) setErro((e as Error).message) })
    return () => { vivo = false }
  }, [a, vez])

  useEffect(() => {
    janela.current?.querySelector<HTMLElement>('[role=tab][aria-selected=true]')?.focus()
    const fora = (e: MouseEvent) => { if (!janela.current?.contains(e.target as Node)) fechar(false) }
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); fechar() } }
    document.addEventListener('mousedown', fora); window.addEventListener('keydown', esc, true)
    return () => { document.removeEventListener('mousedown', fora); window.removeEventListener('keydown', esc, true) }
  }, [])

  // ao lado da palavra, sem cobri-la e sem sair da tela; a marca mostra que palavra está em consulta
  const [lugar, setLugar] = useState<{ left: number; top: number } | null>(null)
  const [marcas, setMarcas] = useState<{ left: number; top: number; width: number; height: number }[]>([])
  useLayoutEffect(() => {
    const por = () => {
      if (!janela.current || editor.isDestroyed) return
      try {
        const de = editor.view.domAtPos(alvo.from, 1), ate = editor.view.domAtPos(alvo.to, -1), r = document.createRange()
        r.setStart(de.node, de.offset); r.setEnd(ate.node, ate.offset)
        const rs = [...r.getClientRects()].filter(x => x.width > 1 && !coberta(x)), c = r.getBoundingClientRect()
        setMarcas(rs.map(x => ({ left: x.left, top: x.top, width: x.width, height: x.height })))
        const w = janela.current.offsetWidth, h = janela.current.offsetHeight, W = window.innerWidth, H = window.innerHeight
        const top = c.bottom + 10 + h <= H - 8 ? c.bottom + 10 : c.top - 10 - h >= 8 ? c.top - 10 - h : null
        if (top !== null) setLugar({ left: Math.max(8, Math.min(W - w - 8, c.left - 24)), top })
        else setLugar({ left: c.right + 14 + w <= W - 8 ? c.right + 14 : Math.max(8, c.left - 14 - w), top: Math.max(8, Math.min(H - h - 8, c.top - h / 2)) })
      } catch { /* o parágrafo está sendo redesenhado: a próxima medida acerta */ }
    }
    por()
    const o = new ResizeObserver(por)
    if (janela.current) o.observe(janela.current)
    document.addEventListener('scroll', por, true); window.addEventListener('resize', por)
    return () => { o.disconnect(); document.removeEventListener('scroll', por, true); window.removeEventListener('resize', por) }
  }, [alvo.from, alvo.to])

  /** O autor escolheu. Se o gênero muda e a frase em volta não acompanha, pergunta antes; senão, troca. */
  async function escolher(forma: string, genero?: string) {
    const para = comCaixa(alvo.texto, forma), base = { de: alvo.texto, para }
    const antigo = a?.c === 'n' ? generoDe(a) : ''
    const novo = antigo ? (genero === 'm' || genero === 'f' ? genero : genero ? '' : await generoDaForma(forma)) : ''
    if (antigo && novo && antigo !== novo) {
      const { par, i } = emVolta(editor, alvo)
      const ajustes = await vizinhos(par, i, i + alvo.texto.length, novo as 'm' | 'f').catch(() => [])
      if (ajustes.length) return setAcerto({ ...base, ajustes })
    }
    trocar({ ...base, ajustes: [] })
  }

  const visiveis = (l: Opcao[]) => aoJeito(l, vocab, usos, epoca).filter(o => (o.prefere || !literario || !o.informal) && (verEvitadas || !o.evita))
  const lista = (l: Opcao[], rotulo: string) => (
    <ul className="lex-lista" aria-label={rotulo} onKeyDown={andar}>
      {l.map(o => (
        <li key={o.forma} className={o.evita ? 'evitada' : ''}>
          <button className="troca" onClick={() => void escolher(o.forma, o.g ?? (a?.c === 'n' ? '?' : undefined))} title={`Trocar “${alvo.texto}” por “${comCaixa(alvo.texto, o.forma)}”`}><strong>{o.forma}</strong><small>{o.nuance}{!!o.usos && <span className="usos">já usada {o.usos}×</span>}</small>{o.grau && <Grau n={o.grau} />}</button>
          <button className={'pref' + (o.prefere ? ' sim' : '')} aria-pressed={!!o.prefere} aria-label={`Preferir “${o.lema}” nesta obra`} title={o.prefere ? 'Deixar de preferir' : 'Preferir nesta obra: aparece primeiro'} onClick={() => anotarVocab(livroId, 'prefere', o.lema)}>{o.prefere ? '♥' : '♡'}</button>
          <button className={'pref' + (o.evita ? ' sim' : '')} aria-pressed={!!o.evita} aria-label={`Evitar “${o.lema}” nesta obra`} title={o.evita ? 'Voltar a oferecer' : 'Evitar nesta obra: não aparece mais'} onClick={() => anotarVocab(livroId, 'evita', o.lema)}>⊘</button>
        </li>
      ))}
    </ul>
  )
  const evitadas = listas ? [...listas.escala, ...(aba === 'antonimos' ? listas.antonimos : listas.sinonimos)].filter(o => vocab?.evita?.includes(o.lema)).length : 0
  const rodapeEvitadas = evitadas > 0 && <p className="lex-nota"><button className="link" onClick={() => setVerEvitadas(v => !v)}>{verEvitadas ? 'Esconder' : 'Mostrar'} {evitadas === 1 ? 'a palavra que você evita' : `as ${evitadas} palavras que você evita`}</button></p>
  const semVerbete = achados && !achados.length
  const naoAchei = <p className="lex-vazio">“{alvo.texto}” não está na biblioteca. {aba !== 'estrela' && <button className="link" onClick={() => setAba('estrela')}>Perguntar à Estrela</button>}</p>
  const rep = a ? (() => { const { inicio, i } = emVolta(editor, alvo); const doc = editor.state.doc; return repeticoes(doc.textBetween(0, doc.content.size, '\n', ' '), a, doc.textBetween(0, inicio + i, '\n', ' ').length) })() : null

  let corpo: ReactNode
  if (acerto) {
    corpo = (
      <div className="lex-acerto" role="alertdialog" aria-label="Concordância">
        <p>“{acerto.para}” é {(acerto.ajustes[0] && a && generoDe(a) === 'm') ? 'feminina' : 'masculina'}. Para concordar, a frase pede também:</p>
        <ul>{acerto.ajustes.map(x => <li key={x.i}><del>{x.de}</del> → <ins>{x.para}</ins></li>)}</ul>
        <div className="botoes">
          <button className="primario" autoFocus onClick={() => trocar(acerto)}>Trocar e ajustar</button>
          <button onClick={() => trocar({ ...acerto, ajustes: [] })}>Só a palavra</button>
          <button onClick={() => setAcerto(null)}>Voltar</button>
        </div>
      </div>
    )
  } else if (aba === 'estrela') corpo = <Estrela editor={editor} alvo={alvo} livroId={livroId} autorizada={!!config.lexicoAutorizada} autorizar={() => setConfig({ lexicoAutorizada: true })} escolher={f => void escolher(f)} />
  else if (erro) corpo = <div className="lex-vazio" role="alert"><p>{erro}</p><button onClick={() => setVez(v => v + 1)}>Tentar de novo</button></div>
  else if (semVerbete) corpo = naoAchei
  else if (!a || !listas) corpo = <p className="lex-vazio" role="status">Consultando…</p>
  else if (aba === 'sinonimos') {
    const s = visiveis(listas.sinonimos), ocultas = listas.sinonimos.length - s.length, escala = aoJeito(listas.escala, vocab, usos, epoca).filter(o => verEvitadas || !o.evita).sort((x, y) => x.grau! - y.grau!)
    corpo = <>
      <label className="check lex-ctx"><input type="checkbox" checked={literario} onChange={e => setConfig({ lexicoSolto: !e.target.checked })} /> <span>Contexto literário<small>Deixa de fora gírias e palavras coloquiais</small></span></label>
      {escala.length > 0 && <><h4>Do mais suave ao mais intenso</h4>{lista(escala, 'Escala de intensidade')}</>}
      {s.length > 0 && <>{escala.length > 0 && <h4>Outras palavras próximas</h4>}{lista(s, 'Sinônimos')}</>}
      {!s.length && !escala.length && <p className="lex-vazio">Não encontrei sinônimo adequado para “{a.lema}”{ocultas ? ' no contexto literário' : ''}. <button className="link" onClick={() => setAba('estrela')}>Perguntar à Estrela</button></p>}
      {rodapeEvitadas}
      {rep && rep.total > 4 && !vocab?.proposital?.includes(a.lema) && <p className="lex-rep">“{a.lema}” {a.c === 'v' ? 'e suas formas aparecem' : 'aparece'} {rep.total} vezes neste capítulo{rep.perto > 1 ? `, ${rep.perto} delas aqui por perto` : ''}. Se a repetição é de propósito, está tudo certo.</p>}
    </>
  } else if (aba === 'antonimos') {
    const s = visiveis(listas.antonimos)
    corpo = <>{s.length ? lista(s, 'Antônimos') : <p className="lex-vazio">Não encontrei antônimo adequado para “{a.lema}”.</p>}{rodapeEvitadas}</>
  } else {
    corpo = (
      <div className="lex-def">
        <ol>{(a.verbete.d ?? []).map(([t, m, ex, fonte], i) => <li key={i}>{m && <em>{m}</em>} {t}{ex && <blockquote>{ex}{fonte && <cite>{fonte}</cite>}</blockquote>}</li>)}</ol>
        {a.verbete.o && <p className="lex-origem"><strong>Origem</strong> {a.verbete.o}</p>}
      </div>
    )
  }

  return <>
    {marcas.map((m, i) => <div key={i} className="lex-marca" style={m} aria-hidden="true" />)}
    <div ref={janela} className="lex-janela" role="dialog" aria-label={`Biblioteca Lexical: ${alvo.texto}`} onKeyDown={volta} style={lugar ?? { left: 8, top: 8, opacity: 0 /* e não invisível: elemento invisível não recebe o foco, e o teclado escreveria no texto */ }}>
      <header><span>Biblioteca Lexical</span><button className="icone" aria-label="Fechar a Biblioteca Lexical" onClick={() => fechar()}>×</button></header>
      <div className="lex-abas" role="tablist" onKeyDown={andar}>
        {ABAS.map(x => <button key={x.id} role="tab" aria-selected={aba === x.id} tabIndex={aba === x.id ? 0 : -1} className={aba === x.id ? 'ativo' : ''} onClick={() => { setAcerto(null); setAba(x.id) }}>{x.nome}</button>)}
      </div>
      <div className="lex-palavra">
        <h3>{alvo.texto}</h3>
        {a && <small>{descrever(a)}</small>}
        {!!listas?.grau && aba === 'sinonimos' && <Grau n={listas.grau} />}
        {achados && achados.length > 1 && aba !== 'estrela' && !acerto && (
          <div className="lex-leituras" role="group" aria-label="Como a palavra é lida">
            {achados.map((x, i) => <button key={x.lema + x.c} className={i === qual ? 'ativo' : ''} aria-pressed={i === qual} onClick={() => setQual(i)}>{x.lema} <small>{descrever(x).split(' ')[0]}</small></button>)}
          </div>
        )}
      </div>
      <div className="lex-corpo" role="tabpanel" tabIndex={-1}>{corpo}</div>
      {aba !== 'estrela' && <footer>Fontes: <a href="https://pt.wiktionary.org" target="_blank" rel="noreferrer">Wikcionário</a> e <a href="https://github.com/own-pt/openWordnet-PT" target="_blank" rel="noreferrer">OpenWordnet-PT</a>, adaptadas · <a href={`${import.meta.env.BASE_URL}lexico/LICENCA.txt`} target="_blank" rel="noreferrer">CC BY-SA</a>{a && escalaDe(a) && aba !== 'significado' ? ' · escala do Entretramas' : ''}</footer>}
    </div>
  </>
}

/** A palavra rolou para baixo da barra fixa do manuscrito (ou para fora da janela): a marca não pode aparecer por cima dela. */
function coberta(x: DOMRect) {
  const e = document.elementsFromPoint(x.left + x.width / 2, x.top + x.height / 2).find(e => !e.closest('.lex-janela, .lex-marca, .lex-barra, .bolha-formato'))
  return !e?.closest('.ProseMirror')
}

const Grau = ({ n }: { n: number }) => <span className="lex-grau" role="img" aria-label={`Intensidade ${n} de 5`}>{[1, 2, 3, 4, 5].map(i => <i key={i} className={i <= n ? 'sim' : ''} />)}</span>

function Estrela({ editor, alvo, livroId, autorizada, autorizar, escolher }: { editor: Editor; alvo: Alvo; livroId: string; autorizada: boolean; autorizar(): void; escolher(forma: string): void }) {
  const [pronta, setPronta] = useState<boolean | null>(null)
  const [{ antes, depois }] = useState(() => { const { par, i } = emVolta(editor, alvo); return fraseDe(par, i, alvo.texto.length) })
  const trecho = `${antes}⟦${alvo.texto}⟧${depois}`
  const [r, setR] = useState<ConsultaPalavra | null>(respostas.get(trecho) ?? null)
  const [ocupada, setOcupada] = useState(false)
  const [erro, setErro] = useState('')
  const vivo = useRef(true)
  useEffect(() => { vivo.current = true; void strellaPronta().then(p => { if (vivo.current) setPronta(p) }); return () => { vivo.current = false } }, [])
  async function perguntar() {
    setErro(''); setOcupada(true)
    try {
      const x = Palavra.parse(await pedir('/palavra', { livro: livroId, trecho }))
      const ja = new Set([alvo.texto.toLowerCase()])
      x.sugestoes = x.sugestoes.map(s => ({ ...s, forma: s.forma.trim().replace(/[⟦⟧.,;:!?]/g, '') })).filter(s => { const k = s.forma.toLowerCase(); if (!k || k.length > 60 || ja.has(k)) return false; ja.add(k); return true })
      respostas.set(trecho, x)
      if (vivo.current) setR(x)
    } catch (e) { if (vivo.current) setErro(e instanceof Error && !('issues' in e) ? e.message : 'A resposta veio incompleta. Tente de novo.') } finally { if (vivo.current) setOcupada(false) }
  }
  // quem já autorizou não precisa de outro clique: abrir a aba é o pedido
  useEffect(() => { if (pronta && autorizada && !r && !ocupada && !erro) void perguntar() }, [pronta, autorizada])

  if (r) return (
    <div className="lex-estrela">
      <p>{r.sentido}{r.ambiguidade && <small>{r.ambiguidade}</small>}</p>
      {r.sugestoes.length ? <ul className="lex-lista" aria-label="Alternativas da Estrela" onKeyDown={andar}>{r.sugestoes.map(s => <li key={s.forma}><button onClick={() => escolher(s.forma)} title={`Trocar “${alvo.texto}” por “${comCaixa(alvo.texto, s.forma)}”`}><strong>{s.forma}</strong><small>{s.nuance}</small>{s.intensidade > 0 && <Grau n={Math.min(5, s.intensidade)} />}</button></li>)}</ul> : <p className="lex-vazio">A Estrela não encontrou alternativa melhor para esta frase.</p>}
      <p className="lex-nota">Sugestões de IA, para você escolher ou não.</p>
    </div>
  )
  if (ocupada) return <p className="lex-vazio" role="status"><span className="lex-gira" aria-hidden="true" /> A Estrela está lendo a frase…</p>
  if (pronta === null) return <p className="lex-vazio" role="status">Consultando…</p>
  if (!pronta) return <p className="lex-vazio">A Estrela não está disponível agora{useApp.getState().config.strellaDesligada ? ' (está desligada em Minha conta)' : ''}. Os sinônimos, os antônimos e o significado continuam funcionando.</p>
  if (erro) return <div className="lex-vazio" role="alert"><p>{erro}</p><p>Os sinônimos, os antônimos e o significado continuam funcionando.</p><button onClick={() => void perguntar()}>Tentar de novo</button></div>
  return (
    <div className="lex-estrela">
      <p>A Estrela lê a frase e sugere palavras que cabem naquele sentido. Vai só isto:</p>
      <blockquote>{antes}<mark>{alvo.texto}</mark>{depois}</blockquote>
      <p className="lex-nota">A frase vai ao Google Gemini, somente para esta consulta. Ao continuar, você autoriza o envio da frase sempre que abrir a Estrela numa palavra. Dá para desligar por manuscrito na Central de Privacidade.</p>
      <button className="primario" onClick={() => { autorizar(); void perguntar() }}>Autorizar e perguntar</button>
    </div>
  )
}

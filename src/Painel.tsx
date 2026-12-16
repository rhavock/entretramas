import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as TeclaReact, type PointerEvent as PonteiroReact } from 'react'
import { UM_TIPO } from './fichas'
import type { CategoriaVinculo, Ficha, Livro, NotaPainel, Painel as Dados, Relacao } from './types'
import { palavras, uid, useApp } from './store'
import { PALAVRAS_PAGINA } from './penasRegras'
import { avisar, baixar, arquivoSeguro, confirmar, Modal, Retrato } from './ui'
import { carregarImagem } from './store'
import { FichaView } from './Universo'
import { mesmoNome } from './extracao'
import { CATEGORIAS, ORDEM, categoriaDe, corDe, estadoDe, tracoDe } from './vinculos'

// Painel narrativo: um quadro livre com os personagens em cards, as relações em setas e anotações soltas.
// As posições, as cores e as anotações são do autor: a análise do manuscrito só acrescenta sugestões.

/** Os três tamanhos de card de personagem, à escolha de cada quadro. O do meio é o padrão. */
const TAM_CARD = {
  compacto: { w: 168, h: 112, foto: 46, larg: 46 },
  padrao: { w: 200, h: 176, foto: 84, larg: 84 },
  expandido: { w: 236, h: 296, foto: 150, larg: 212 },
} as const
const TAM_NOMES: Record<keyof typeof TAM_CARD, string> = { compacto: 'Cards compactos', padrao: 'Cards padrão', expandido: 'Cards expandidos' }
const LC = TAM_CARD.padrao.w, AC = TAM_CARD.padrao.h // a arrumação inicial é feita no tamanho padrão
const CORES_NOTA = ['#fdf0a6', '#fbd3c4', '#cfe8d4', '#cfe0f3', '#e6d6f2', '#f3eee3']
const CORES_GRUPO = ['#e3ecd9', '#f3e3d3', '#dde6f1', '#ecdff0', '#f1ead2', '#e4e1da']
const CORES_FIO = ['#2f6b4f', '#b0436a', '#3a66a0', '#b23a2e', '#c08a1e', '#6b4fa0', '#3f3a34']
const CAP_W = 240, CAP_H = 150, COR_CAP = '#e9dcbb' // card de capítulo: uma ficha de papel
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const milhar = (n: number) => n.toLocaleString('pt-BR')
const TAMANHOS: [string, number, number][] = [['P', 160, 110], ['M', 220, 150], ['G', 300, 220]]

type Ponto = { x: number; y: number }
type Caixa = Ponto & { w: number; h: number }
const meio = (c: Caixa): Ponto => ({ x: c.x + c.w / 2, y: c.y + c.h / 2 })
/** Ponto da borda da caixa na direção de `para`: é ali que a seta encosta. */
function borda(c: Caixa, para: Ponto, folga = 5): Ponto {
  const o = meio(c), dx = para.x - o.x, dy = para.y - o.y
  if (!dx && !dy) return o
  const t = Math.min((c.w / 2 + folga) / Math.abs(dx || 1e-9), (c.h / 2 + folga) / Math.abs(dy || 1e-9))
  return { x: o.x + dx * t, y: o.y + dy * t }
}
const ponta = (p: Ponto, de: Ponto) => {
  const d = Math.hypot(p.x - de.x, p.y - de.y) || 1, ux = (p.x - de.x) / d, uy = (p.y - de.y) / d
  return `${p.x},${p.y} ${p.x - ux * 12 - uy * 5.5},${p.y - uy * 12 + ux * 5.5} ${p.x - ux * 12 + uy * 5.5},${p.y - uy * 12 - ux * 5.5}`
}
const papelDe = (f: Ficha) => f.campos.find(c => c.rotulo.trim().toLowerCase() === 'papel na história')?.valor ?? ''
const vivas = (l: Livro) => l.relacoes.filter(r => estadoDe(r) !== 'rejeitada')

/** Primeira arrumação: os mais ligados no centro, os demais em anéis. Quem chega depois entra em fila, abaixo do que já existe. */
function arrumar(ps: Ficha[], rel: Relacao[], ja: Record<string, Ponto>) {
  const falta = ps.filter(p => !ja[p.id])
  if (!falta.length) return ja
  const pos = { ...ja }
  const postos = ps.filter(p => ja[p.id]).map(p => ja[p.id])
  if (!postos.length) {
    const grau = (id: string) => rel.filter(r => r.a === id || r.b === id).length
    const ord = [...falta].sort((a, b) => grau(b.id) - grau(a.id))
    ord.forEach((p, i) => {
      if (!i) { pos[p.id] = { x: -LC / 2, y: -AC / 2 }; return }
      let k = 1, antes = 1
      while (i >= antes + 6 * k) { antes += 6 * k; k++ }
      const n = Math.min(6 * k, ord.length - antes), ang = ((i - antes) / n) * Math.PI * 2 - Math.PI / 2 + (k % 2 ? 0 : Math.PI / (6 * k))
      pos[p.id] = { x: Math.round(Math.cos(ang) * k * 380 - LC / 2), y: Math.round(Math.sin(ang) * k * 240 - AC / 2) }
    })
  } else {
    const base = Math.max(...postos.map(p => p.y)) + AC + 70, x0 = Math.min(...postos.map(p => p.x))
    falta.forEach((p, i) => { pos[p.id] = { x: x0 + (i % 5) * (LC + 40), y: base + Math.floor(i / 5) * (AC + 40) } })
  }
  return pos
}

interface Gesto { tipo: 'pan' | 'mover' | 'puxar' | 'redim' | 'pinca' | 'laco'; x0: number; y0: number; vista: { x: number; y: number; z: number }; moveu: boolean; chave?: string; d0?: number; /** arrasto com a Mão: não mexe na seleção */ mao?: boolean }

export default function Painel({ livro, editavel, analisar, abrirFicha, abrirCapitulo }: { livro: Livro; editavel: boolean; analisar(): void; abrirFicha(id: string): void; abrirCapitulo(id: string, trecho?: string): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  // o quadro principal mostra todos os personagens; os extras, só quem foi trazido para eles
  const [quadroId, setQuadroId] = useState<string | null>(null)
  const extra = livro.quadros?.find(q => q.id === quadroId)
  const dados = extra ?? livro.painel
  // os personagens e quem já estava no quadro: uma ficha reclassificada continua onde o autor a deixou
  const todos = useMemo(() => livro.fichas.filter(f => f.tipo === 'personagem' || dados?.pos[f.id]), [livro.fichas, dados?.pos])
  const ps = useMemo(() => (extra ? todos.filter(f => extra.membros?.includes(f.id)) : todos), [todos, extra?.membros])
  const alvoEm = (l: Livro): Dados => l.quadros?.find(q => q.id === quadroId) ?? (l.painel ??= { pos: {}, notas: [], fios: [] })
  const psDe = (l: Livro, d: Dados) => l.fichas.filter(f => (f.tipo === 'personagem' || d.pos[f.id]) && (!d.membros || d.membros.includes(f.id)))
  const notas = dados?.notas ?? []
  const tamCard = dados?.cards ?? 'padrao'
  const tc = TAM_CARD[tamCard]
  const pos = useMemo(() => arrumar(ps, vivas(livro), dados?.pos ?? {}), [ps, livro.relacoes, dados?.pos])
  // a primeira arrumação fica gravada: daí em diante os cards só saem do lugar pela mão do autor
  useEffect(() => {
    if (editavel && ps.some(p => !dados?.pos[p.id])) editarLivro(livro.id, l => { const d = alvoEm(l); d.pos = arrumar(psDe(l, d), vivas(l), d.pos) })
  }, [ps, editavel, quadroId])

  const quadro = useRef<HTMLDivElement>(null)
  const [vista, setVista] = useState({ x: 0, y: 0, z: 1 })
  const [sel, setSel] = useState<string[]>([]) // 'f:<ficha>' ou 'n:<nota>'
  const [fio, setFio] = useState<string | null>(null) // id da relação, ou 'fio:<id>' de uma anotação
  const [ligar, setLigar] = useState<string | true | null>(null) // modo "Ligar": true espera a origem; depois guarda a origem
  const [delta, setDelta] = useState<Ponto | null>(null)
  const [puxando, setPuxando] = useState<{ de: string; x: number; y: number } | null>(null)
  const [busca, setBusca] = useState('')
  const [ate, setAte] = useState('') // id do capítulo-limite da visão histórica
  const [ocultas, setOcultas] = useState<CategoriaVinculo[]>([])
  const [fichaAberta, setFichaAberta] = useState<string | null>(null)
  const [nome, setNome] = useState<string | null>(null) // campo "novo personagem"
  const [, redesenhar] = useState(0)
  // ferramentas: o Cursor seleciona e edita; a Mão só percorre o mural (a barra de espaço a empresta enquanto estiver apertada)
  const [ferramenta, setFerramenta] = useState<'cursor' | 'mao'>('cursor')
  const [espaco, setEspaco] = useState(false)
  const comMao = ferramenta === 'mao' || espaco
  const [laco, setLaco] = useState<{ a: Ponto; b: Ponto } | null>(null) // retângulo de seleção, em coordenadas do mural
  const [caps, setCaps] = useState<{ busca: string; marcados: string[] } | null>(null) // janela "Adicionar capítulos"
  const [menu, setMenu] = useState<{ x: number; y: number; chave?: string; em: Ponto } | null>(null) // menu de contexto
  useEffect(() => {
    const campo = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName))
    const desce = (e: KeyboardEvent) => { if (e.code !== 'Space' || campo(e.target) || document.querySelector('.modal')) return; e.preventDefault(); if (!e.repeat) setEspaco(true) }
    const sobe = (e: KeyboardEvent) => { if (e.code === 'Space') setEspaco(false) }
    const sai = () => setEspaco(false)
    addEventListener('keydown', desce); addEventListener('keyup', sobe); addEventListener('blur', sai)
    return () => { removeEventListener('keydown', desce); removeEventListener('keyup', sobe); removeEventListener('blur', sai) }
  }, [])

  // ---------- cards de capítulo: sempre lidos do manuscrito, nunca copiados ----------
  const capsNumerados = useMemo(() => { let n = 0; return livro.capitulos.map(c => ({ c, num: c.avulsa ? 0 : ++n })) }, [livro.capitulos])
  const infoCap = (n: NotaPainel) => {
    const a = capsNumerados.find(x => x.c.id === n.capitulo)
    if (!a) return null
    const p = palavras(a.c.html)
    return { cap: a.c, rotulo: a.num ? 'Capítulo ' + a.num : 'Página avulsa', titulo: a.c.titulo || 'Sem título', palavras: p, paginas: Math.max(1, Math.ceil(p / PALAVRAS_PAGINA)) }
  }
  const medidaCap = (i: NonNullable<ReturnType<typeof infoCap>>) => `≈ ${i.paginas} ${i.paginas === 1 ? 'página' : 'páginas'} · ${milhar(i.palavras)} ${i.palavras === 1 ? 'palavra' : 'palavras'}`
  /** O título que um item solto mostra: o do capítulo vem do manuscrito. */
  const tituloNota = (n: NotaPainel) => { if (n.tipo !== 'capitulo') return n.titulo; const i = infoCap(n); return i ? `${i.rotulo} · ${i.titulo}` : 'Capítulo (vínculo indisponível)' }
  const gesto = useRef<Gesto | null>(null)
  const dedos = useRef(new Map<number, Ponto>())
  const clique = useRef({ chave: '', t: 0 })

  // ---------- desfazer e refazer: guardam as relações e o quadro, nunca as fichas ----------
  const hist = useRef({ des: [] as string[], ref: [] as string[], marca: '', chave: '', t: 0 })
  const foto = (l: Livro) => JSON.stringify({ r: l.relacoes, p: l.painel ?? null, q: l.quadros ?? null })
  const agora = () => useApp.getState().livros.find(l => l.id === livro.id) ?? livro
  const fotoAtual = useMemo(() => foto(livro), [livro])
  // mudou por fora (análise, ficha excluída, outra aba): o histórico deixa de valer
  if (hist.current.marca && hist.current.marca !== fotoAtual) hist.current = { des: [], ref: [], marca: '', chave: '', t: 0 }
  function gravar(fn: (l: Livro, p: Dados) => void, chave = '') {
    if (!editavel) return
    const h = hist.current, antes = foto(agora())
    editarLivro(livro.id, l => { fn(l, alvoEm(l)) })
    const depois = foto(agora())
    if (depois === antes) return
    // digitar no mesmo campo conta como uma alteração só
    if (!(chave && chave === h.chave && Date.now() - h.t < 1500)) { h.des.push(antes); if (h.des.length > 80) h.des.shift() }
    h.ref = []; h.marca = depois; h.chave = chave; h.t = Date.now()
    redesenhar(n => n + 1)
  }
  function voltar(de: 'des' | 'ref') {
    const h = hist.current, alvo = h[de].pop()
    if (!alvo) return
    h[de === 'des' ? 'ref' : 'des'].push(foto(agora()))
    const { r, p, q } = JSON.parse(alvo) as { r: Relacao[]; p: Dados | null; q: Dados[] | null }
    editarLivro(livro.id, l => { l.relacoes = r; l.painel = p ?? undefined; l.quadros = q ?? undefined })
    h.marca = alvo; h.chave = ''
    setFio(null); setSel([])
    redesenhar(n => n + 1)
  }

  // ---------- geometria ----------
  const movendo = gesto.current?.tipo === 'mover' && delta, redim = gesto.current?.tipo === 'redim' && delta ? gesto.current.chave : null
  // onde cada coisa está guardada, antes de qualquer arrasto em curso
  const base = new Map<string, Caixa>()
  for (const p of ps) base.set('f:' + p.id, { ...pos[p.id], w: tc.w, h: tc.h })
  for (const n of notas) base.set('n:' + n.id, { x: n.x, y: n.y, w: n.w, h: n.h })
  const ehGrupo = (k: string) => k.startsWith('n:') && notas.find(n => n.id === k.slice(2))?.tipo === 'grupo'
  /** Um grupo leva junto o que está dentro dele (o centro do item dentro da área). */
  const comMembros = (chaves: string[]) => {
    const out = new Set(chaves)
    for (const k of chaves) {
      const g = ehGrupo(k) && base.get(k)
      if (!g) continue
      for (const [q, c] of base) { const o = meio(c); if (q !== k && !ehGrupo(q) && o.x >= g.x && o.x <= g.x + g.w && o.y >= g.y && o.y <= g.y + g.h) out.add(q) }
    }
    return [...out]
  }
  const levados = movendo ? comMembros(sel.includes(gesto.current!.chave!) ? sel : [gesto.current!.chave!]) : []
  const caixas = new Map<string, Caixa>()
  for (const [k, c] of base) {
    const m = levados.includes(k), r = redim === k
    caixas.set(k, { x: c.x + (m ? delta!.x : 0), y: c.y + (m ? delta!.y : 0), w: r ? Math.max(120, c.w + delta!.x) : c.w, h: r ? Math.max(80, c.h + delta!.y) : c.h })
  }
  const noMundo = (cx: number, cy: number): Ponto => { const r = quadro.current!.getBoundingClientRect(); return { x: (cx - r.left - vista.x) / vista.z, y: (cy - r.top - vista.y) / vista.z } }
  const centroDaTela = (): Ponto => { const r = quadro.current!.getBoundingClientRect(); return { x: (r.width / 2 - vista.x) / vista.z, y: (r.height / 2 - vista.y) / vista.z } }
  function ajustar() {
    const el = quadro.current
    if (!el) return
    const cs = [...caixas.values()], W = el.clientWidth, H = el.clientHeight
    if (!cs.length) return setVista({ x: W / 2, y: H / 2, z: 1 })
    const x0 = Math.min(...cs.map(c => c.x)), y0 = Math.min(...cs.map(c => c.y)), x1 = Math.max(...cs.map(c => c.x + c.w)), y1 = Math.max(...cs.map(c => c.y + c.h))
    const z = Math.max(0.2, Math.min(1.2, (W - 80) / (x1 - x0), (H - 80) / (y1 - y0)))
    setVista({ x: W / 2 - ((x0 + x1) / 2) * z, y: H / 2 - ((y0 + y1) / 2) * z, z })
  }
  function centrar(chave: string) {
    const c = caixas.get(chave), el = quadro.current
    if (!c || !el) return
    const z = Math.max(vista.z, 0.7), o = meio(c)
    setVista({ x: el.clientWidth / 2 - o.x * z, y: el.clientHeight / 2 - o.y * z, z })
  }
  function zoom(fator: number, em?: Ponto) {
    const el = quadro.current!
    const p = em ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 }
    setVista(v => { const z = Math.max(0.2, Math.min(2.5, v.z * fator)); return { z, x: p.x - ((p.x - v.x) * z) / v.z, y: p.y - ((p.y - v.y) * z) / v.z } })
  }
  // a posição e o zoom de cada quadro ficam guardados neste navegador, para o mural reabrir onde estava
  const chaveVista = `entretramas:mural:${livro.id}:${quadroId ?? 'principal'}`
  const lerVista = () => { try { const v = JSON.parse(localStorage.getItem(chaveVista) ?? 'null') as { x: number; y: number; z: number } | null; return v && [v.x, v.y, v.z].every(Number.isFinite) ? { x: v.x, y: v.y, z: Math.max(0.2, Math.min(2.5, v.z)) } : null } catch { return null } }
  const abrirVista = () => { const v = lerVista(); if (v) setVista(v); else ajustar() }
  const pronto = useRef(false)
  useLayoutEffect(() => { if (!pronto.current && quadro.current) { pronto.current = true; abrirVista() } })
  useEffect(() => {
    if (!pronto.current) return
    const t = setTimeout(() => { try { localStorage.setItem(chaveVista, JSON.stringify(vista)) } catch { /* sem espaço: a posição só não fica guardada */ } }, 400)
    return () => clearTimeout(t)
  }, [vista, chaveVista])
  const roda = useRef((_e: WheelEvent) => {})
  // a roda percorre o mural; com Ctrl (ou o gesto de pinça do touchpad) aproxima e afasta
  roda.current = e => {
    e.preventDefault(); setMenu(null)
    const r = quadro.current!.getBoundingClientRect(), k = e.deltaMode === 1 ? 32 : 1
    if (e.ctrlKey || e.metaKey) zoom(Math.exp(-e.deltaY * k * 0.0025), { x: e.clientX - r.left, y: e.clientY - r.top })
    else { const lado = e.shiftKey && !e.deltaX; setVista(v => ({ ...v, x: v.x - (lado ? e.deltaY : e.deltaX) * k, y: v.y - (lado ? 0 : e.deltaY) * k })) }
  }
  useEffect(() => {
    const el = quadro.current!, f = (e: WheelEvent) => roda.current(e)
    el.addEventListener('wheel', f, { passive: false })
    return () => el.removeEventListener('wheel', f)
  }, [])

  // ---------- ligações ----------
  function criarLigacao(de: string, para: string) {
    if (de === para || !editavel) return
    if (de.startsWith('f:') && para.startsWith('f:')) {
      const id = uid()
      gravar(l => { l.relacoes.push({ id, a: de.slice(2), b: para.slice(2), rotulo: '', categoria: 'indefinida' }) })
      setFio(id); setSel([])
      return
    }
    const [nota, alvo] = de.startsWith('n:') ? [de.slice(2), para] : [para.slice(2), de]
    gravar((_l, p) => { if (!p.fios.some(f => (f.nota === nota && f.alvo === alvo) || ('n:' + f.nota === alvo && f.alvo === 'n:' + nota))) p.fios.push({ id: uid(), nota, alvo }) })
  }
  const mudarFio = (id: string, fn: (r: Relacao) => void, chave = '') => gravar(l => { const r = l.relacoes.find(x => x.id === id); if (r) fn(r) }, chave && chave + id)
  /** Vínculo que veio da análise não é apagado: fica como rejeitado, para a próxima leitura não o trazer de volta. */
  function tirarFio(id: string) {
    if (id.startsWith('fio:')) gravar((_l, p) => { p.fios = p.fios.filter(f => 'fio:' + f.id !== id) })
    else gravar(l => { const r = l.relacoes.find(x => x.id === id); if (!r) return; if (r.estado) r.estado = 'rejeitada'; else l.relacoes = l.relacoes.filter(x => x.id !== id) })
    setFio(null)
  }
  function tirarNotas(ids: string[]) {
    gravar((_l, p) => { p.notas = p.notas.filter(n => !ids.includes(n.id)); p.fios = p.fios.filter(f => !ids.includes(f.nota) && !ids.some(i => f.alvo === 'n:' + i)) })
    setSel(s => s.filter(k => !ids.includes(k.slice(2))))
  }
  function mover(dx: number, dy: number, pedidas = sel) {
    const chaves = comMembros(pedidas)
    gravar((_l, p) => {
      for (const k of chaves) {
        if (k.startsWith('f:')) { const q = p.pos[k.slice(2)] ?? pos[k.slice(2)]; if (q) p.pos[k.slice(2)] = { x: Math.round(q.x + dx), y: Math.round(q.y + dy) } }
        else { const n = p.notas.find(x => x.id === k.slice(2)); if (n) { n.x = Math.round(n.x + dx); n.y = Math.round(n.y + dy) } }
      }
    }, 'mover' + chaves.join())
  }
  /** Duplica anotações, imagens e grupos selecionados (personagem não se duplica: a ficha é uma só). A cópia entra um pouco deslocada e fica selecionada. */
  function duplicar(chaves = sel) {
    const ids = chaves.filter(k => k.startsWith('n:')).map(k => k.slice(2)).filter(i => notas.find(n => n.id === i)?.tipo !== 'capitulo'), novas: string[] = []
    if (!ids.length) return
    gravar((_l, p) => { for (const n of p.notas.filter(n => ids.includes(n.id))) { const id = uid(); novas.push('n:' + id); p.notas.push({ ...n, id, x: n.x + 28, y: n.y + 28 }) } })
    setSel(novas); setFio(null)
  }
  /** Um card para cada capítulo escolhido, em fileiras a partir do centro da tela. */
  function adicionarCapitulos(ids: string[]) {
    const c = centroDaTela(), novas: string[] = [], porLinha = Math.min(4, ids.length), x0 = c.x - (porLinha * (CAP_W + 30) - 30) / 2
    gravar((_l, p) => {
      ids.forEach((cid, i) => { const id = uid(); novas.push('n:' + id); p.notas.push({ id, tipo: 'capitulo', capitulo: cid, titulo: '', texto: '', cor: COR_CAP, x: Math.round(x0 + (i % 4) * (CAP_W + 30)), y: Math.round(c.y - CAP_H / 2 + Math.floor(i / 4) * (CAP_H + 30)), w: CAP_W, h: CAP_H }) })
    })
    setSel(novas); setFio(null); setCaps(null)
  }
  const campoImagem = useRef<HTMLInputElement>(null)
  /** Imagem de referência: entra reduzida (até 640 px), guardada no próprio livro. */
  async function novaImagem(arq: File | undefined) {
    if (!arq) return
    const url = URL.createObjectURL(arq)
    try {
      const im = new Image()
      im.src = url
      await im.decode()
      const k = Math.min(1, 640 / Math.max(im.naturalWidth, im.naturalHeight, 1))
      const cv = document.createElement('canvas')
      cv.width = Math.max(1, Math.round(im.naturalWidth * k)); cv.height = Math.max(1, Math.round(im.naturalHeight * k))
      const x = cv.getContext('2d')!
      x.fillStyle = '#fff'; x.fillRect(0, 0, cv.width, cv.height)
      x.drawImage(im, 0, 0, cv.width, cv.height)
      const dados = cv.toDataURL('image/jpeg', 0.85), w = 240, h = Math.max(80, Math.round((240 * cv.height) / cv.width))
      const c = centroDaTela(), id = uid()
      gravar((_l, p) => { p.notas.push({ id, tipo: 'imagem', imagem: dados, titulo: '', texto: '', cor: '#ffffff', x: Math.round(c.x - w / 2), y: Math.round(c.y - h / 2), w, h }) })
      setSel(['n:' + id]); setFio(null)
    } catch { void avisar('Não consegui ler essa imagem. Use um arquivo PNG ou JPG.') } finally { URL.revokeObjectURL(url) }
  }
  function novaNota(em?: Ponto) {
    const c = em ?? centroDaTela(), id = uid()
    // entra no centro da tela; se ali já houver alguma coisa, desce até achar um espaço livre
    const n = { x: Math.round(c.x - 110), y: Math.round(c.y - 75), w: 220, h: 150 }
    const cobre = () => [...caixas.values()].some(q => q.x < n.x + n.w && q.x + q.w > n.x && q.y < n.y + n.h && q.y + q.h > n.y)
    for (let i = 0; i < 12 && cobre(); i++) n.y += 90
    gravar((_l, p) => { p.notas.push({ id, titulo: 'Anotação', texto: '', cor: CORES_NOTA[0], ...n }) })
    setSel(['n:' + id]); setFio(null)
  }
  function novoPersonagem() {
    const n = (nome ?? '').trim()
    if (!n) return setNome(null)
    const igual = (a: string) => a.trim().toLowerCase() === n.toLowerCase()
    // quem já tem ficha não é criado de novo: o quadro vai até o card
    const ja = todos.find(f => igual(f.nome) || f.apelidos.split(',').some(igual)) ?? todos.find(f => mesmoNome(f.nome, n))
    setNome(null)
    if (ja && !ps.includes(ja)) return trazer(ja.id)
    if (ja) { setSel(['f:' + ja.id]); setFio(null); centrar('f:' + ja.id); return }
    const c = centroDaTela(), id = uid()
    // se o centro da tela já tem um card, o novo entra um pouco ao lado, para não cobrir
    const livre = { x: Math.round(c.x - LC / 2), y: Math.round(c.y - AC / 2) }
    while (Object.values(pos).some(q => Math.abs(q.x - livre.x) < 30 && Math.abs(q.y - livre.y) < 30)) { livre.x += 36; livre.y += AC + 16 }
    editarLivro(livro.id, l => {
      l.fichas.push({ id, tipo: 'personagem', nome: n, apelidos: '', descricao: '', campos: [], tracos: {} })
      const d = alvoEm(l)
      d.pos[id] = livre
      d.membros?.push(id)
    })
    setSel(['f:' + id]); setFio(null)
  }
  /** Quadro extra: traz um personagem que já tem ficha, no centro da tela. */
  function trazer(id: string) {
    const c = centroDaTela(), livre = { x: Math.round(c.x - LC / 2), y: Math.round(c.y - AC / 2) }
    while (Object.values(pos).some(q => Math.abs(q.x - livre.x) < 30 && Math.abs(q.y - livre.y) < 30)) { livre.x += 36; livre.y += AC + 16 }
    gravar((_l, p) => { if (p.membros && !p.membros.includes(id)) { p.membros.push(id); p.pos[id] = livre } })
    setSel(['f:' + id]); setFio(null)
  }
  function tirarDoQuadro(id: string) {
    gravar((_l, p) => { if (!p.membros) return; p.membros = p.membros.filter(m => m !== id); delete p.pos[id]; p.fios = p.fios.filter(f => f.alvo !== 'f:' + id) })
    setSel([])
  }
  const trocarQuadro = (id: string | null) => { setQuadroId(id); setSel([]); setFio(null); setLigar(null) }
  /** Quadro novo: começa com os personagens selecionados, se houver, nos lugares em que estão. */
  function novoQuadro() {
    const id = uid(), ids = sel.filter(k => k.startsWith('f:')).map(k => k.slice(2))
    gravar(l => { (l.quadros ??= []).push({ id, nome: 'Quadro ' + (l.quadros.length + 2), membros: ids, pos: Object.fromEntries(ids.map(i => [i, pos[i]])), notas: [], fios: [] }) })
    trocarQuadro(id)
  }
  async function excluirQuadro() {
    if (!extra || !(await confirmar(`Excluir o quadro “${extra.nome}”? Os personagens e os vínculos continuam no livro; só a arrumação e as anotações deste quadro saem.`, 'Excluir o quadro'))) return
    const id = extra.id
    trocarQuadro(null)
    // o quadro ativo já é o principal quando a alteração é gravada; Ctrl+Z traz o quadro de volta
    setTimeout(() => { const antes = foto(agora()); editarLivro(livro.id, l => { l.quadros = l.quadros?.filter(q => q.id !== id) }); const h = hist.current; h.des.push(antes); h.ref = []; h.marca = foto(agora()); h.chave = ''; redesenhar(n => n + 1) })
  }
  useEffect(() => { if (pronto.current) abrirVista() }, [quadroId])

  // ---------- mouse e toque ----------
  function escolher(chave: string) { // modo "Ligar": primeiro a origem, depois o destino
    if (ligar === true || ligar === null) setLigar(chave)
    else { criarLigacao(ligar, chave); setLigar(null) }
  }
  function aoApertar(e: PonteiroReact<HTMLDivElement>) {
    setMenu(null)
    if (e.button !== 0) return
    const alvo = e.target as Element, el = quadro.current!
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    try { el.setPointerCapture(e.pointerId) } catch { /* ponteiro que já se foi: o gesto segue sem a captura */ }
    if (dedos.current.size === 2) {
      const [a, b] = [...dedos.current.values()]
      gesto.current = { tipo: 'pinca', x0: (a.x + b.x) / 2, y0: (a.y + b.y) / 2, vista, moveu: true, d0: Math.hypot(a.x - b.x, a.y - b.y) || 1 }
      setDelta(null); setPuxando(null)
      return
    }
    const base = { x0: e.clientX, y0: e.clientY, vista, moveu: false }
    // com a Mão, qualquer arrasto percorre o mural e nada é selecionado nem deslocado
    if (comMao) { gesto.current = { ...base, tipo: 'pan', mao: true }; return }
    const chave = alvo.closest('[data-no]')?.getAttribute('data-no') ?? undefined
    if (chave && ligar !== null) { escolher(chave); gesto.current = null; return }
    if (chave && editavel && alvo.closest('.pn-ancora')) { gesto.current = { ...base, tipo: 'puxar', chave }; return }
    if (chave && editavel && alvo.closest('.pn-canto')) { gesto.current = { ...base, tipo: 'redim', chave }; setSel([chave]); return }
    if (chave) {
      setFio(null)
      if (e.shiftKey) setSel(s => (s.includes(chave) ? s.filter(k => k !== chave) : [...s, chave]))
      else if (!sel.includes(chave)) setSel([chave])
      gesto.current = { ...base, tipo: 'mover', chave }
      return
    }
    const f = alvo.closest('[data-fio]')?.getAttribute('data-fio')
    if (f) { setFio(f); setSel([]); gesto.current = null; return }
    // com o Cursor, arrastar o fundo desenha um retângulo de seleção; no toque (sem teclado nem roda) o dedo continua percorrendo
    gesto.current = { ...base, tipo: e.pointerType === 'touch' ? 'pan' : 'laco' }
  }
  function aoMover(e: PonteiroReact<HTMLDivElement>) {
    const g = gesto.current
    if (!g || !dedos.current.has(e.pointerId)) return
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (g.tipo === 'pinca') {
      if (dedos.current.size < 2) return
      const [a, b] = [...dedos.current.values()], r = quadro.current!.getBoundingClientRect()
      const z = Math.max(0.2, Math.min(2.5, (g.vista.z * Math.hypot(a.x - b.x, a.y - b.y)) / g.d0!)), px = g.x0 - r.left, py = g.y0 - r.top
      setVista({ z, x: px - ((px - g.vista.x) * z) / g.vista.z + ((a.x + b.x) / 2 - g.x0), y: py - ((py - g.vista.y) * z) / g.vista.z + ((a.y + b.y) / 2 - g.y0) })
      return
    }
    const dx = e.clientX - g.x0, dy = e.clientY - g.y0
    if (!g.moveu && Math.hypot(dx, dy) < 4) return
    g.moveu = true
    if (g.tipo === 'pan') setVista({ ...g.vista, x: g.vista.x + dx, y: g.vista.y + dy })
    else if (g.tipo === 'laco') setLaco({ a: noMundo(g.x0, g.y0), b: noMundo(e.clientX, e.clientY) })
    else if (g.tipo === 'puxar') setPuxando({ de: g.chave!, ...noMundo(e.clientX, e.clientY) })
    else if (editavel) setDelta({ x: dx / vista.z, y: dy / vista.z })
  }
  function aoSoltar(e: PonteiroReact<HTMLDivElement>) {
    const g = gesto.current
    dedos.current.delete(e.pointerId)
    if (!g) return
    if (g.tipo === 'pinca') { if (!dedos.current.size) gesto.current = null; return }
    gesto.current = null
    if (g.tipo === 'pan') { if (!g.moveu && !g.mao) { setSel([]); setFio(null); setLigar(null) } }
    else if (g.tipo === 'laco') {
      if (g.moveu && laco) {
        const x0 = Math.min(laco.a.x, laco.b.x), x1 = Math.max(laco.a.x, laco.b.x), y0 = Math.min(laco.a.y, laco.b.y), y1 = Math.max(laco.a.y, laco.b.y)
        const dentro = [...caixas].filter(([, c]) => c.x < x1 && c.x + c.w > x0 && c.y < y1 && c.y + c.h > y0).map(([k]) => k)
        setSel(s => (e.shiftKey ? [...new Set([...s, ...dentro])] : dentro)); setFio(null)
      } else { setSel([]); setFio(null); setLigar(null) }
      setLaco(null)
    }
    else if (g.tipo === 'puxar') {
      const para = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-no]')?.getAttribute('data-no')
      if (g.moveu && para) criarLigacao(g.chave!, para)
      setPuxando(null)
    } else if (g.tipo === 'redim') {
      if (delta) gravar((_l, p) => { const n = p.notas.find(x => 'n:' + x.id === g.chave); if (n) { n.w = Math.round(Math.max(120, n.w + delta.x)); n.h = Math.round(Math.max(80, n.h + delta.y)) } })
      setDelta(null)
    } else {
      if (g.moveu && delta) mover(delta.x, delta.y, sel.includes(g.chave!) ? sel : [g.chave!])
      else if (!e.shiftKey) {
        const t = Date.now()
        const duplo = clique.current.chave === g.chave && t - clique.current.t < 450
        clique.current = { chave: g.chave!, t }
        setSel([g.chave!])
        // um clique no personagem abre a ficha (com Ctrl, só seleciona); no card de capítulo, dois cliques abrem o capítulo
        if (g.chave!.startsWith('f:')) { if (!e.ctrlKey && !e.metaKey) setFichaAberta(g.chave!.slice(2)) }
        else if (duplo) { const n = notas.find(x => 'n:' + x.id === g.chave); if (n?.tipo === 'capitulo' && infoCap(n)) abrirCapitulo(n.capitulo!) }
      }
      setDelta(null)
    }
  }
  function aoTeclar(e: TeclaReact<HTMLDivElement>) {
    const chave = (e.target as Element).closest('[data-no]')?.getAttribute('data-no')
    const seta = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]
    if (seta) {
      e.preventDefault()
      const passo = e.shiftKey ? 64 : 16
      if (sel.length && editavel) mover(seta[0] * passo, seta[1] * passo)
      else setVista(v => ({ ...v, x: v.x - seta[0] * 60, y: v.y - seta[1] * 60 }))
    } else if (e.key === 'Enter' && chave) {
      e.preventDefault()
      if (ligar !== null) escolher(chave)
      else if (chave.startsWith('f:')) setFichaAberta(chave.slice(2))
      else { const n = notas.find(x => 'n:' + x.id === chave); if (n?.tipo === 'capitulo' && infoCap(n)) abrirCapitulo(n.capitulo!) }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && editavel) {
      if (fio) tirarFio(fio)
      else if (sel.some(k => k.startsWith('n:'))) tirarNotas(sel.filter(k => k.startsWith('n:')).map(k => k.slice(2)))
    } else if (e.key === 'Escape') { setLigar(null); setSel([]); setFio(null); setMenu(null) }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'v') setFerramenta('cursor')
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') setFerramenta('mao')
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); voltar(e.shiftKey ? 'ref' : 'des') }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); voltar('ref') }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'd' && editavel) { e.preventDefault(); duplicar() }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); setSel([...caixas.keys()]); setFio(null) }
  }

  // ---------- o que aparece ----------
  const termo = busca.trim().toLowerCase()
  const acha = (k: string) => {
    if (!termo) return true
    if (k.startsWith('f:')) { const f = ps.find(p => p.id === k.slice(2)); return !!f && (f.nome + ' ' + f.apelidos + ' ' + papelDe(f)).toLowerCase().includes(termo) }
    const n = notas.find(x => x.id === k.slice(2)); return !!n && (tituloNota(n) + ' ' + n.texto).toLowerCase().includes(termo)
  }
  // visão "até o capítulo": some o vínculo que nasce depois, e fica apagado quem ainda não foi citado
  const ordemCap = new Map(livro.capitulos.map((c, i) => [c.id, i])), limite = ate ? ordemCap.get(ate) : undefined
  const capDaRel = (r: Relacao) => ordemCap.get(r.desde ?? r.evidencia?.capituloId ?? '')
  const jaExiste = (r: Relacao) => { const c = capDaRel(r); return limite === undefined || c === undefined || c <= limite }
  const ausentes = useMemo(() => {
    const out = new Set<string>(), i = ate ? livro.capitulos.findIndex(c => c.id === ate) : -1
    if (i < 0) return out
    const texto = ' ' + livro.capitulos.slice(0, i + 1).map(c => c.titulo + ' ' + c.html.replace(/<[^>]+>/g, ' ')).join(' ').toLowerCase() + ' '
    // vale o nome inteiro, um apelido ou só o primeiro nome, sempre como palavra inteira
    const citado = (n: string) => { for (let i = texto.indexOf(n); i >= 0; i = texto.indexOf(n, i + 1)) if (!/\p{L}/u.test(texto[i - 1] ?? '') && !/\p{L}/u.test(texto[i + n.length] ?? '')) return true; return false }
    for (const p of todos) if (![p.nome, p.nome.trim().split(/\s+/)[0], ...p.apelidos.split(',')].map(n => n.trim().toLowerCase()).some(n => n.length > 2 && citado(n))) out.add(p.id)
    return out
  }, [ate, livro.capitulos, todos])
  const naTela = livro.relacoes.filter(r => r.a !== r.b && caixas.has('f:' + r.a) && caixas.has('f:' + r.b) && estadoDe(r) !== 'rejeitada' && !ocultas.includes(categoriaDe(r)) && jaExiste(r))
  const porPar = new Map<string, Relacao[]>()
  for (const r of naTela) { const k = [r.a, r.b].sort().join('|'); porPar.set(k, [...(porPar.get(k) ?? []), r]) }
  /** Por onde passa a seta de um vínculo: pontas na borda dos cards, curva e lugar do rótulo. */
  const tracado = (r: Relacao) => {
    const A = caixas.get('f:' + r.a)!, B = caixas.get('f:' + r.b)!, ca = meio(A), cb = meio(B)
    const par = porPar.get([r.a, r.b].sort().join('|'))!, i = par.indexOf(r)
    // o desvio é medido sempre no mesmo sentido do par, para dois vínculos opostos não caírem um sobre o outro
    const [c1, c2] = r.a < r.b ? [ca, cb] : [cb, ca], dist = Math.hypot(c2.x - c1.x, c2.y - c1.y) || 1
    const desvio = (i - (par.length - 1) / 2) * 46 + (r.curva ? 54 : 0)
    const c = { x: (ca.x + cb.x) / 2 - ((c2.y - c1.y) / dist) * desvio * 2, y: (ca.y + cb.y) / 2 + ((c2.x - c1.x) / dist) * desvio * 2 }
    const p0 = borda(A, desvio ? c : cb), p1 = borda(B, desvio ? c : ca)
    const t = desvio ? { x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p1.x, y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p1.y } : { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
    return { p0, p1, c, desvio, t }
  }
  const grau = new Map<string, number>()
  for (const r of naTela) { grau.set(r.a, (grau.get(r.a) ?? 0) + 1); grau.set(r.b, (grau.get(r.b) ?? 0) + 1) }
  const maior = Math.max(0, ...grau.values())
  const pendentes = livro.relacoes.filter(r => estadoDe(r) === 'sugerida' && caixas.has('f:' + r.a) && caixas.has('f:' + r.b))
  const rejeitadas = livro.relacoes.filter(r => estadoDe(r) === 'rejeitada' && caixas.has('f:' + r.a) && caixas.has('f:' + r.b))
  const nomeDe = (id: string) => ps.find(p => p.id === id)?.nome ?? '?'
  const rotuloDaChave = (k: string) => (k.startsWith('f:') ? nomeDe(k.slice(2)) : (n => (n && tituloNota(n)) || (n?.tipo === 'grupo' ? 'Grupo' : n?.tipo === 'imagem' ? 'Imagem' : 'Anotação'))(notas.find(n => n.id === k.slice(2))))
  const relSel = fio && !fio.startsWith('fio:') ? livro.relacoes.find(r => r.id === fio) : undefined
  const fioSel = fio?.startsWith('fio:') ? dados?.fios.find(f => 'fio:' + f.id === fio) : undefined
  const unico = sel.length === 1 ? sel[0] : null
  const fichaSel = unico?.startsWith('f:') ? ps.find(p => p.id === unico.slice(2)) : undefined
  const notaSel = unico?.startsWith('n:') ? notas.find(n => n.id === unico.slice(2)) : undefined
  const mudarNota = (id: string, fn: (n: NotaPainel) => void, chave = '') => gravar((_l, p) => { const n = p.notas.find(x => x.id === id); if (n) fn(n) }, chave && chave + id)
  const selecionarFio = (r: Relacao) => { setFio(r.id); setSel([]); const a = caixas.get('f:' + r.a), b = caixas.get('f:' + r.b), el = quadro.current; if (a && b && el) { const o = { x: (meio(a).x + meio(b).x) / 2, y: (meio(a).y + meio(b).y) / 2 }, z = Math.max(vista.z, 0.6); setVista({ z, x: el.clientWidth / 2 - o.x * z, y: el.clientHeight / 2 - o.y * z }) } }
  const ficha = fichaAberta ? livro.fichas.find(f => f.id === fichaAberta) : undefined
  const nomeFicha = (id: string) => livro.fichas.find(f => f.id === id)?.nome ?? '?'
  /** Os vínculos do personagem, com quem está do outro lado. */
  const ligacoesDe = (id: string) => vivas(livro).filter(r => r.a === id || r.b === id).map(r => ({ r, outro: r.a === id ? r.b : r.a }))
  /** Capítulos em que o nome (ou um apelido) do personagem aparece no manuscrito. */
  const capsDaFicha = useMemo(() => {
    if (!ficha) return []
    const nomes = [ficha.nome, ficha.nome.trim().split(/\s+/)[0], ...ficha.apelidos.split(',')].map(n => n.trim().toLowerCase()).filter(n => n.length > 2)
    if (!nomes.length) return []
    return livro.capitulos.filter(c => {
      const baixo = ' ' + c.html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').toLowerCase() + ' '
      return nomes.some(n => { for (let j = baixo.indexOf(n); j >= 0; j = baixo.indexOf(n, j + 1)) if (!/\p{L}/u.test(baixo[j - 1] ?? '') && !/\p{L}/u.test(baixo[j + n.length] ?? '')) return true; return false })
    })
  }, [ficha?.id, ficha?.nome, ficha?.apelidos, livro.capitulos])

  // ---------- exportar o quadro inteiro, como está (com os filtros de categoria em uso) ----------
  const [exportando, setExportando] = useState<'png' | 'pdf' | null>(null)
  async function exportar(formato: 'png' | 'pdf') {
    setExportando(formato)
    try {
      // com itens selecionados, sai só a seleção (um grupo leva o que está dentro)
      const so = sel.length ? new Set(comMembros(sel)) : null, dentro = (k: string) => !so || so.has(k)
      const cs = [...caixas].filter(([k]) => dentro(k)).map(([, c]) => c), M = 48
      const x0 = Math.min(...cs.map(c => c.x)) - M, y0 = Math.min(...cs.map(c => c.y)) - M, W = Math.max(...cs.map(c => c.x + c.w)) + M - x0, H = Math.max(...cs.map(c => c.y + c.h)) + M - y0
      const S = Math.max(1, Math.min(2, 6000 / Math.max(W, H)))
      const cv = document.createElement('canvas')
      cv.width = Math.round(W * S); cv.height = Math.round(H * S)
      const x = cv.getContext('2d')!
      const carregar = async (src?: string) => { if (!src) return null; try { const im = new Image(); im.src = src; await im.decode(); return im } catch { return null } }
      const cs2 = getComputedStyle(document.documentElement), TITULO = cs2.getPropertyValue('--titulo').trim() || 'Georgia, serif', UI = cs2.getPropertyValue('--ui').trim() || 'system-ui, sans-serif'
      await document.fonts.ready
      x.scale(S, S); x.translate(-x0, -y0)
      x.fillStyle = '#fbf8f0'; x.fillRect(x0, y0, W, H)
      x.textBaseline = 'alphabetic'; x.lineCap = 'round'; x.lineJoin = 'round'
      const caixa = (c: Caixa, r: number) => { x.beginPath(); x.roundRect(c.x, c.y, c.w, c.h, r) }
      const cabe = (t: string, larg: number) => { if (x.measureText(t).width <= larg) return t; let s = t; while (s.length > 1 && x.measureText(s + '…').width > larg) s = s.slice(0, -1); return s + '…' }
      const linhasDe = (t: string, larg: number) => { const out: string[] = []; for (const par of t.split('\n')) { let l = ''; for (const p of par.split(' ')) { const n = l ? l + ' ' + p : p; if (l && x.measureText(n).width > larg) { out.push(l); l = p } else l = n } out.push(l) } return out }
      // grupos, ao fundo
      for (const n of notas.filter(n => n.tipo === 'grupo' && dentro('n:' + n.id))) {
        const c = caixas.get('n:' + n.id)!
        caixa(c, 16); x.globalAlpha = 0.55; x.fillStyle = n.cor; x.fill(); x.globalAlpha = 1
        x.setLineDash([7, 5]); x.lineWidth = 1.5; x.strokeStyle = 'rgba(42,36,28,.35)'; x.stroke(); x.setLineDash([])
        x.font = `600 17px ${TITULO}`; x.fillStyle = '#2a241c'; x.fillText(cabe(n.titulo || 'Grupo', c.w - 28), c.x + 14, c.y + 26)
      }
      // ligações das anotações
      for (const f of dados?.fios ?? []) {
        const a = caixas.get('n:' + f.nota), b = caixas.get(f.alvo)
        if (!a || !b || !dentro('n:' + f.nota) || !dentro(f.alvo)) continue
        const p0 = borda(a, meio(b), 0), p1 = borda(b, meio(a), 2)
        x.beginPath(); x.moveTo(p0.x, p0.y); x.lineTo(p1.x, p1.y); x.setLineDash([3, 5]); x.lineWidth = 1.4; x.strokeStyle = '#7b7468'; x.stroke(); x.setLineDash([])
      }
      // vínculos
      const rotulos: (() => void)[] = []
      for (const r of naTela) {
        if (!dentro('f:' + r.a) || !dentro('f:' + r.b)) continue
        const { p0, p1, c, desvio, t } = tracado(r), cor = corDe(r), dir = r.direcao ?? 'ida', sug = estadoDe(r) === 'sugerida'
        x.globalAlpha = sug ? 0.55 : 1
        x.beginPath(); x.moveTo(p0.x, p0.y); if (desvio) x.quadraticCurveTo(c.x, c.y, p1.x, p1.y); else x.lineTo(p1.x, p1.y)
        x.setLineDash((tracoDe(r) || '').split(' ').filter(Boolean).map(Number)); x.lineWidth = 2; x.strokeStyle = cor; x.stroke(); x.setLineDash([])
        const seta = (p: Ponto, de: Ponto) => { const v = ponta(p, de).split(' ').map(q => q.split(',').map(Number)); x.beginPath(); x.moveTo(v[0][0], v[0][1]); x.lineTo(v[1][0], v[1][1]); x.lineTo(v[2][0], v[2][1]); x.closePath(); x.fillStyle = cor; x.fill() }
        if (dir !== 'sem') seta(p1, desvio ? c : p0)
        if (dir === 'dupla') seta(p0, desvio ? c : p1)
        x.globalAlpha = 1
        const txt = (sug ? '? ' : '') + (r.rotulo || (sug ? CATEGORIAS[categoriaDe(r)].nome : ''))
        if (txt.trim()) rotulos.push(() => { x.font = `italic 600 13px ${TITULO}`; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = '#fbf8f0'; x.strokeText(txt, t.x, t.y - 6); x.fillStyle = cor; x.fillText(txt, t.x, t.y - 6); x.textAlign = 'left' })
      }
      rotulos.forEach(f => f())
      // anotações e imagens
      for (const n of notas.filter(n => n.tipo !== 'grupo' && dentro('n:' + n.id))) {
        const c = caixas.get('n:' + n.id)!
        x.save(); caixa(c, 4); x.shadowColor = 'rgba(28,42,34,.25)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = n.tipo === 'imagem' ? '#fff' : n.cor; x.fill(); x.restore()
        x.save(); caixa(c, 4); x.clip()
        if (n.tipo === 'imagem') {
          const im = await carregar(n.imagem), pe = n.titulo ? 24 : 0
          if (im) { const k = Math.min(c.w / im.naturalWidth, (c.h - pe) / im.naturalHeight), w = im.naturalWidth * k, h = im.naturalHeight * k; x.drawImage(im, c.x + (c.w - w) / 2, c.y + (c.h - pe - h) / 2, w, h) }
          if (n.titulo) { x.font = `600 13px ${TITULO}`; x.fillStyle = '#2a241c'; x.textAlign = 'center'; x.fillText(cabe(n.titulo, c.w - 12), c.x + c.w / 2, c.y + c.h - 8); x.textAlign = 'left' }
        } else {
          const ic = n.tipo === 'capitulo' ? infoCap(n) : null
          const txt = n.tipo === 'capitulo' ? [ic ? medidaCap(ic) : 'O capítulo foi excluído do manuscrito.', n.texto].filter(Boolean).join('\n') : n.texto
          x.font = `600 15px ${TITULO}`; x.fillStyle = '#2a241c'; x.fillText(cabe(tituloNota(n), c.w - 24), c.x + 12, c.y + 25)
          x.font = `13px ${UI}`; linhasDe(txt, c.w - 24).forEach((l, i) => x.fillText(l, c.x + 12, c.y + 46 + i * 17.5))
        }
        x.restore()
      }
      // personagens
      for (const p of ps) {
        if (!dentro('f:' + p.id)) continue
        const c = caixas.get('f:' + p.id)!, g = grau.get(p.id) ?? 0, central = g >= 3 && g >= maior * 0.6, papel = papelDe(p)
        x.globalAlpha = ausentes.has(p.id) ? 0.35 : 1
        x.save(); caixa(c, 14); x.shadowColor = 'rgba(28,42,34,.28)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = '#fffdf7'; x.fill(); x.restore()
        caixa(c, 14); x.lineWidth = central ? 2.5 : 1; x.strokeStyle = central ? '#b89b55' : '#cdbfa6'; x.stroke()
        // o retrato em cima e o nome embaixo, como no card da tela
        const grande = tamCard === 'expandido', foto = tc.foto, fw = tc.larg
        const topo = c.y + (grande ? 10 : 12), fx = c.x + (c.w - fw) / 2
        const im = await carregar(p.retratoId ? await carregarImagem(p.retratoId) : undefined)
        x.save()
        if (tamCard === 'compacto') { x.beginPath(); x.arc(fx + fw / 2, topo + foto / 2, foto / 2, 0, Math.PI * 2) } else caixa({ x: fx, y: topo, w: fw, h: foto }, grande ? 10 : 12)
        x.clip()
        if (im) { const k = Math.max(fw / im.naturalWidth, foto / im.naturalHeight); x.drawImage(im, fx + fw / 2 - (im.naturalWidth * k) / 2, topo + foto / 2 - (im.naturalHeight * k) / 2, im.naturalWidth * k, im.naturalHeight * k) }
        else { x.fillStyle = '#e6dcc8'; x.fillRect(fx, topo, fw, foto); x.font = `600 ${Math.round(foto * 0.42)}px ${TITULO}`; x.fillStyle = '#5d5345'; x.textAlign = 'center'; x.fillText(p.nome.trim()[0]?.toUpperCase() ?? '?', fx + fw / 2, topo + foto / 2 + foto * 0.15); x.textAlign = 'left' }
        x.restore()
        const comPapel = papel && tamCard !== 'compacto'
        const larg = c.w - 28, tx = grande ? c.x + 14 : c.x + c.w / 2
        const tamNome = tamCard === 'compacto' ? 14 : grande ? 18 : 17, entre = tamNome + 3
        x.textAlign = grande ? 'left' : 'center'
        x.font = `600 ${tamNome}px ${TITULO}`; x.fillStyle = '#231d16'
        let y = topo + foto + tamNome + 8
        for (const l of linhasDe(p.nome, larg).slice(0, 2)) { x.fillText(l, tx, y); y += entre }
        if (comPapel) { x.font = `12px ${UI}`; x.fillStyle = '#6f6557'; x.fillText(cabe(papel, larg), tx, y + 2) }
        if (grande) {
          const yl = c.y + c.h - 28
          x.beginPath(); x.moveTo(c.x + 14, yl); x.lineTo(c.x + c.w - 14, yl); x.lineWidth = 1; x.strokeStyle = '#e0d6c2'; x.stroke()
          x.font = `12px ${UI}`; x.fillStyle = '#4a4036'; x.fillText('Consultar ficha', tx, yl + 17)
        }
        x.textAlign = 'left'
      }
      x.globalAlpha = 1
      const png = await new Promise<Blob | null>(ok => cv.toBlob(ok, 'image/png'))
      if (!png) throw new Error('sem imagem')
      const nomeArq = arquivoSeguro(livro.titulo || 'livro') + '_painel' + (so ? '_selecao' : '')
      if (formato === 'png') baixar(png, nomeArq + '.png')
      else {
        const { PDFDocument } = await import('pdf-lib')
        const doc = await PDFDocument.create()
        doc.setTitle(`${livro.titulo} — Painel narrativo`)
        const fig = await doc.embedPng(await png.arrayBuffer())
        // uma página do tamanho do quadro, limitada ao que os leitores de PDF aceitam
        const k = Math.min(0.75, 14000 / Math.max(W, H))
        doc.addPage([W * k, H * k]).drawImage(fig, { x: 0, y: 0, width: W * k, height: H * k })
        baixar(new Blob([(await doc.save()) as BlobPart], { type: 'application/pdf' }), nomeArq + '.pdf')
      }
    } catch { void avisar('Não consegui gerar o arquivo do painel. Tente de novo; se o quadro for muito grande, afaste menos itens entre si.') } finally { setExportando(null) }
  }
  const capDe = (id?: string) => livro.capitulos.find(c => c.id === id)

  return (
    <div className="pn">
      <div className="pn-barra">
        {editavel && (nome === null
          ? <button onClick={() => setNome('')} title="Cria a ficha e o card. Quem já tem ficha não é duplicado.">+ Personagem</button>
          : <form onSubmit={e => { e.preventDefault(); novoPersonagem() }}><input autoFocus value={nome} placeholder="Nome do personagem" aria-label="Nome do personagem" onChange={e => setNome(e.target.value)} onBlur={() => !nome.trim() && setNome(null)} onKeyDown={e => e.key === 'Escape' && setNome(null)} /><button className="primario">Criar</button></form>)}
        {editavel && <button onClick={() => novaNota()} title="Post-it solto no quadro; pode ser ligado a personagens">+ Anotação</button>}
        {editavel && <button onClick={() => setCaps({ busca: '', marcados: [] })} title="Traz capítulos do manuscrito para o mural, como cards ligados a eles">+ Capítulos</button>}
        {editavel && <><button onClick={() => campoImagem.current?.click()} title="Imagem de referência solta no quadro; pode ser ligada a personagens">+ Imagem</button><input ref={campoImagem} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void novaImagem(e.target.files?.[0]); e.target.value = '' }} /></>}
        {editavel && <button className={ligar !== null ? 'ativo' : ''} aria-pressed={ligar !== null} onClick={() => setLigar(ligar !== null ? null : unico ?? true)} title="Liga dois itens sem arrastar: escolha a origem e depois o destino">↗ Ligar</button>}
        {editavel && <span className="pn-grupo"><button className="icone" disabled={!hist.current.des.length} onClick={() => voltar('des')} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button><button className="icone" disabled={!hist.current.ref.length} onClick={() => voltar('ref')} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button></span>}
        {editavel && <select className="pn-tam" value={tamCard} aria-label="Tamanho dos cards de personagem" title="Tamanho dos cards de personagem neste quadro" onChange={e => gravar((_l, d) => { d.cards = e.target.value as typeof tamCard })}>{(Object.keys(TAM_CARD) as (keyof typeof TAM_CARD)[]).map(t => <option key={t} value={t}>{TAM_NOMES[t]}</option>)}</select>}
        <span className="pn-grupo"><button className="icone" onClick={() => zoom(1 / 1.2)} aria-label="Afastar" title="Afastar">−</button><button className="pn-zoom" onClick={() => zoom(1 / vista.z)} title="Voltar a 100%" aria-label={`Zoom de ${Math.round(vista.z * 100)}%. Voltar a 100%`}>{Math.round(vista.z * 100)}%</button><button className="icone" onClick={() => zoom(1.2)} aria-label="Aproximar" title="Aproximar">+</button><button onClick={ajustar} title="Centraliza e mostra todos os elementos do mural">Centralizar</button></span>
        <span className="pn-grupo"><button disabled={!caixas.size || !!exportando} onClick={() => exportar('png')} title={sel.length ? 'Baixa só os itens selecionados como imagem' : 'Baixa o quadro inteiro como imagem. Com itens selecionados, sai só a seleção.'}>{exportando === 'png' ? 'Gerando…' : sel.length ? 'PNG da seleção' : 'PNG'}</button><button disabled={!caixas.size || !!exportando} onClick={() => exportar('pdf')} title={sel.length ? 'Baixa só os itens selecionados em uma página de PDF' : 'Baixa o quadro inteiro em uma página de PDF. Com itens selecionados, sai só a seleção.'}>{exportando === 'pdf' ? 'Gerando…' : sel.length ? 'PDF da seleção' : 'PDF'}</button></span>
        {livro.capitulos.length > 1 && <select className={'pn-ate' + (ate ? ' ativo' : '')} value={ate} aria-label="Mostrar o quadro até um capítulo" title="Mostra os vínculos que já existem até o capítulo escolhido e apaga quem ainda não foi citado" onChange={e => setAte(e.target.value)}><option value="">Livro inteiro</option>{livro.capitulos.map((c, i) => <option key={c.id} value={c.id}>Até: {c.titulo || 'Capítulo ' + (i + 1)}</option>)}</select>}
        <input className="pn-busca" type="search" value={busca} placeholder="Buscar no quadro…" aria-label="Buscar no quadro" onChange={e => setBusca(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { const k = [...caixas.keys()].find(acha); if (k && termo) { setSel([k]); setFio(null); centrar(k) } } }} />
        {editavel && <button className="ia" onClick={analisar} title="Lê o manuscrito e propõe personagens e vínculos. O que você já arrumou, confirmou ou rejeitou não é alterado.">✦ Analisar o manuscrito</button>}
      </div>

      {(editavel || !!livro.quadros?.length) && (
        <div className="pn-quadros" role="tablist" aria-label="Quadros do livro">
          <button role="tab" aria-selected={!extra} className={!extra ? 'ativo' : ''} onClick={() => trocarQuadro(null)}>Quadro principal</button>
          {(livro.quadros ?? []).map(q => <button key={q.id} role="tab" aria-selected={extra?.id === q.id} className={extra?.id === q.id ? 'ativo' : ''} onClick={() => trocarQuadro(q.id!)}>{q.nome || 'Quadro'}</button>)}
          {editavel && <button className="link" onClick={novoQuadro} title="Outro quadro do mesmo livro, com os mesmos personagens e vínculos e arrumação própria. Começa com os personagens selecionados, se houver.">+ Novo quadro</button>}
        </div>
      )}

      <div className="pn-meio">
        <div
          className={'pn-quadro lousa' + (comMao ? ' mao' : '') + (ligar !== null ? ' ligando' : '') + (gesto.current?.tipo === 'pan' ? ' arrastando' : '')} ref={quadro} tabIndex={0} role="application"
          aria-label="Mural do painel narrativo. Com o Cursor, selecione e mova os itens; com a Mão ou a barra de espaço, arraste para percorrer. As setas movem o que estiver selecionado."
          style={{ '--gx': vista.x + 'px', '--gy': vista.y + 'px', '--gs': 24 * vista.z + 'px' } as CSSProperties}
          onPointerDown={aoApertar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar} onKeyDown={aoTeclar}
          onContextMenu={e => {
            const alvo = e.target as Element
            if (alvo.closest('.pn-ferramentas, .pn-mini, .pn-menu')) return
            e.preventDefault()
            const r = quadro.current!.getBoundingClientRect(), chave = alvo.closest('[data-no]')?.getAttribute('data-no') ?? undefined
            if (chave && !sel.includes(chave)) setSel([chave])
            setFio(null); setMenu({ x: e.clientX - r.left, y: e.clientY - r.top, chave, em: noMundo(e.clientX, e.clientY) })
          }}
        >
          <div className="pn-mundo" style={{ transform: `translate(${vista.x}px, ${vista.y}px) scale(${vista.z})` }}>
            {notas.filter(n => n.tipo === 'grupo').map(n => {
              const c = caixas.get('n:' + n.id)!, k = 'n:' + n.id
              return (
                <div key={n.id} data-no={k} className={'pn-area' + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} style={{ left: c.x, top: c.y, width: c.w, height: c.h, '--cor': n.cor } as CSSProperties}>
                  <strong tabIndex={0} role="button" aria-label={`Grupo: ${n.titulo}. As setas movem o grupo com o que está dentro.`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>{n.titulo || 'Grupo'}</strong>
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
            })}
            <svg className="pn-fios" width="1" height="1" aria-hidden="true">
              {(dados?.fios ?? []).map(f => {
                const a = caixas.get('n:' + f.nota), b = caixas.get(f.alvo)
                if (!a || !b) return null
                const p0 = borda(a, meio(b), 0), p1 = borda(b, meio(a), 2), d = `M${p0.x},${p0.y} L${p1.x},${p1.y}`
                return <g key={f.id} className={'pn-fio nota' + (fio === 'fio:' + f.id ? ' sel' : '')}><path d={d} /><path d={d} className="toque" data-fio={'fio:' + f.id} /></g>
              })}
              {naTela.map(r => {
                const { p0, p1, c, desvio, t } = tracado(r)
                const d = desvio ? `M${p0.x},${p0.y} Q${c.x},${c.y} ${p1.x},${p1.y}` : `M${p0.x},${p0.y} L${p1.x},${p1.y}`
                const cor = corDe(r), dir = r.direcao ?? 'ida', sug = estadoDe(r) === 'sugerida'
                const apagado = termo && !acha('f:' + r.a) && !acha('f:' + r.b)
                return (
                  <g key={r.id} className={'pn-fio' + (fio === r.id ? ' sel' : '') + (sug ? ' sugerida' : '') + (apagado ? ' apagado' : '')} style={{ '--cor': cor } as CSSProperties}>
                    <path d={d} strokeDasharray={tracoDe(r) || undefined} />
                    {dir !== 'sem' && <polygon points={ponta(p1, desvio ? c : p0)} />}
                    {dir === 'dupla' && <polygon points={ponta(p0, desvio ? c : p1)} />}
                    <path d={d} className="toque" data-fio={r.id} />
                    {(r.rotulo || sug) && <text x={t.x} y={t.y - 6} textAnchor="middle" data-fio={r.id}>{sug ? '? ' : ''}{r.rotulo || CATEGORIAS[categoriaDe(r)].nome}</text>}
                  </g>
                )
              })}
              {puxando && caixas.get(puxando.de) && (() => { const o = meio(caixas.get(puxando.de)!); return <path className="pn-puxando" d={`M${o.x},${o.y} L${puxando.x},${puxando.y}`} /> })()}
            </svg>
            {laco && <div className="pn-laco" style={{ left: Math.min(laco.a.x, laco.b.x), top: Math.min(laco.a.y, laco.b.y), width: Math.abs(laco.a.x - laco.b.x), height: Math.abs(laco.a.y - laco.b.y) }} />}
            {notas.filter(n => n.tipo !== 'grupo').map(n => {
              const c = caixas.get('n:' + n.id)!, k = 'n:' + n.id
              if (n.tipo === 'imagem') return (
                <div key={n.id} data-no={k} className={'pn-nota pn-imagem' + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} style={{ left: c.x, top: c.y, width: c.w, height: c.h }} tabIndex={0} role="button" aria-label={`Imagem de referência${n.titulo ? ': ' + n.titulo : ''}`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                  <img src={n.imagem} alt="" draggable={false} />
                  {n.titulo && <strong>{n.titulo}</strong>}
                  {editavel && <i className="pn-ancora" title="Arraste até um card para ligar" />}
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
              if (n.tipo === 'capitulo') {
                const i = infoCap(n)
                return (
                  <div key={n.id} data-no={k} className={'pn-nota pn-cap' + (i ? '' : ' sem-vinculo') + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} style={{ left: c.x, top: c.y, width: c.w, height: c.h }} tabIndex={0} role="button" aria-label={i ? `${i.rotulo}: ${i.titulo}. ${medidaCap(i)}. Enter abre o capítulo no editor.` : 'Card de capítulo com vínculo indisponível: o capítulo foi excluído do manuscrito.'} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                    <small>{i ? i.rotulo : 'Capítulo'}</small>
                    <strong>{i ? i.titulo : 'Vínculo indisponível'}</strong>
                    <em>{i ? medidaCap(i) : 'O capítulo foi excluído do manuscrito.'}</em>
                    {n.texto && <p>{n.texto}</p>}
                    {editavel && <i className="pn-ancora" title="Arraste até outro item para ligar" />}
                    {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                  </div>
                )
              }
              return (
                <div key={n.id} data-no={k} className={'pn-nota' + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} style={{ left: c.x, top: c.y, width: c.w, height: c.h, background: n.cor }} tabIndex={0} role="button" aria-label={`Anotação: ${n.titulo}. ${n.texto}`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                  <strong>{n.titulo}</strong>
                  <p>{n.texto}</p>
                  {editavel && <i className="pn-ancora" title="Arraste até um card para ligar" />}
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
            })}
            {ps.map(p => {
              const c = caixas.get('f:' + p.id)!, k = 'f:' + p.id, g = grau.get(p.id) ?? 0, papel = papelDe(p)
              return (
                <div key={p.id} data-no={k} className={'pn-card ' + tamCard + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (g >= 3 && g >= maior * 0.6 ? ' central' : '') + (acha(k) ? '' : ' apagado') + (ausentes.has(p.id) ? ' ausente' : '') + (p.tipo !== 'personagem' ? ' outra-gaveta' : '')} style={{ left: c.x, top: c.y, width: tc.w, height: tc.h }} tabIndex={0} role="button" title={ausentes.has(p.id) ? 'Ainda não foi citado até este capítulo' : undefined} aria-label={`${p.nome}${papel ? ', ' + papel : ''}${ausentes.has(p.id) ? ', ainda não citado até este capítulo' : ''}. ${g} ${g === 1 ? 'vínculo' : 'vínculos'}. Enter abre a ficha.`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                  <Retrato id={p.retratoId} nome={p.nome} tam={tc.foto} larg={tc.larg} />
                  <span><b>{p.nome}</b>{p.tipo !== 'personagem' && tamCard !== 'compacto' && <small className="pn-gaveta">{UM_TIPO[p.tipo]}</small>}{papel && tamCard !== 'compacto' && <small>{papel}</small>}{tamCard === 'expandido' && <small className="pn-ver">Consultar ficha</small>}</span>
                  {editavel && <i className="pn-ancora" title="Arraste até outro card para criar um vínculo" />}
                </div>
              )
            })}
          </div>
          {!ps.length && !notas.length && (extra
            ? <p className="pn-vazio">Este quadro está vazio. Traga personagens pelo painel ao lado, ou digite o nome em <strong>+ Personagem</strong>.</p>
            : <p className="pn-vazio">O quadro está vazio. Crie um personagem ou uma anotação{editavel && <>, ou use <strong>✦ Analisar o manuscrito</strong> para a Strella propor personagens e vínculos</>}.</p>)}
          {caixas.size > 0 && quadro.current && (() => {
            // minimapa: o quadro inteiro em miniatura, com a moldura do que está na tela
            const el = quadro.current!, cs = [...caixas.values()], v = { x: -vista.x / vista.z, y: -vista.y / vista.z, w: el.clientWidth / vista.z, h: el.clientHeight / vista.z }
            const x0 = Math.min(v.x, ...cs.map(c => c.x)) - 40, y0 = Math.min(v.y, ...cs.map(c => c.y)) - 40, x1 = Math.max(v.x + v.w, ...cs.map(c => c.x + c.w)) + 40, y1 = Math.max(v.y + v.h, ...cs.map(c => c.y + c.h)) + 40
            const ir = (e: PonteiroReact<SVGSVGElement>) => { const r = e.currentTarget.getBoundingClientRect(), k = Math.min(r.width / (x1 - x0), r.height / (y1 - y0)), mx = x0 + (x1 - x0) / 2 + (e.clientX - r.left - r.width / 2) / k, my = y0 + (y1 - y0) / 2 + (e.clientY - r.top - r.height / 2) / k; setVista(a => ({ ...a, x: el.clientWidth / 2 - mx * a.z, y: el.clientHeight / 2 - my * a.z })) }
            return (
              <svg className="pn-mini" viewBox={`${x0} ${y0} ${x1 - x0} ${y1 - y0}`} role="img" aria-label="Minimapa do quadro: clique ou arraste para ir a um ponto"
                onPointerDown={e => { e.stopPropagation(); ir(e); try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* sem captura, o arrasto vale só dentro do minimapa */ } }} onPointerMove={e => { e.stopPropagation(); if (e.buttons & 1) ir(e) }} onPointerUp={e => e.stopPropagation()}>
                {notas.filter(n => n.tipo === 'grupo').map(n => { const c = caixas.get('n:' + n.id)!; return <rect key={n.id} x={c.x} y={c.y} width={c.w} height={c.h} fill={n.cor} stroke="rgba(42,36,28,.4)" strokeWidth="1" vectorEffect="non-scaling-stroke" /> })}
                {notas.filter(n => n.tipo !== 'grupo').map(n => { const c = caixas.get('n:' + n.id)!; return <rect key={n.id} x={c.x} y={c.y} width={c.w} height={c.h} fill={n.tipo === 'imagem' ? '#9aa7ae' : n.cor} stroke="rgba(42,36,28,.35)" strokeWidth="1" vectorEffect="non-scaling-stroke" /> })}
                {ps.map(p => { const c = caixas.get('f:' + p.id)!; return <rect key={p.id} x={c.x} y={c.y} width={c.w} height={c.h} rx="14" className={'card' + (sel.includes('f:' + p.id) ? ' sel' : '')} /> })}
                <rect className="vista" x={v.x} y={v.y} width={v.w} height={v.h} vectorEffect="non-scaling-stroke" />
              </svg>
            )
          })()}
          <div className="pn-ferramentas" role="toolbar" aria-label="Ferramentas do mural" aria-orientation="vertical" onPointerDown={e => e.stopPropagation()}>
            <button className={!comMao ? 'ativo' : ''} aria-pressed={!comMao} onClick={() => setFerramenta('cursor')} title="Cursor: selecionar e editar (V)" aria-label="Cursor: selecionar e editar"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path d="M5 3l14 7.5-6 1.8L16.5 19l-2.6 1.3L10.5 13 6 17z" fill="currentColor" /></svg></button>
            <button className={comMao ? 'ativo' : ''} aria-pressed={comMao} onClick={() => setFerramenta('mao')} title="Mão: navegar pelo mural (H, ou segure a barra de espaço)" aria-label="Mão: navegar pelo mural"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M8 13V6.5a1.5 1.5 0 0 1 3 0V11m0-5.5v-1a1.5 1.5 0 0 1 3 0V11m0-5a1.5 1.5 0 0 1 3 0V12m0-3.5a1.5 1.5 0 0 1 3 0V15a6 6 0 0 1-6 6h-1.500a6 6 0 0 1-4.900-2.500L4.300 14a1.600 1.600 0 0 1 2.500-2L8 13" /></svg></button>
            {editavel && <button onClick={() => setCaps({ busca: '', marcados: [] })} title="Capítulos: trazer cards do manuscrito" aria-label="Capítulos: trazer cards do manuscrito"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M12 6c-2-1.400-4.600-1.600-7-1v13c2.400-.600 5-.400 7 1 2-1.400 4.600-1.600 7-1V5c-2.400-.600-5-.400-7 1Zm0 0v13" /></svg></button>}
          </div>
          {menu && (() => {
            const k = menu.chave, n = k?.startsWith('n:') ? notas.find(x => 'n:' + x.id === k) : undefined, el = quadro.current
            const fazer = (f: () => void) => () => { setMenu(null); f() }
            return (
              <div className="pn-menu" role="menu" style={{ left: Math.max(8, Math.min(menu.x, (el?.clientWidth ?? 0) - 240)), top: Math.max(8, Math.min(menu.y, (el?.clientHeight ?? 0) - 190)) }} onPointerDown={e => e.stopPropagation()} onContextMenu={e => e.preventDefault()}>
                {k?.startsWith('f:') && <button role="menuitem" onClick={fazer(() => setFichaAberta(k.slice(2)))}>Abrir a ficha</button>}
                {n?.tipo === 'capitulo' && infoCap(n) && <button role="menuitem" onClick={fazer(() => abrirCapitulo(n.capitulo!))}>Abrir o capítulo no editor</button>}
                {k && editavel && <button role="menuitem" onClick={fazer(() => setLigar(k))}>Ligar a outro item…</button>}
                {n && n.tipo !== 'capitulo' && editavel && <button role="menuitem" onClick={fazer(() => duplicar([k!]))}>Duplicar</button>}
                {n && editavel && <button role="menuitem" className="perigo" onClick={fazer(() => tirarNotas(sel.includes(k!) ? sel.filter(s => s.startsWith('n:')).map(s => s.slice(2)) : [n.id]))}>{n.tipo === 'capitulo' ? 'Tirar do mural (o capítulo fica)' : 'Excluir'}</button>}
                {!k && editavel && <button role="menuitem" onClick={fazer(() => novaNota(menu.em))}>Nova anotação aqui</button>}
                {!k && editavel && <button role="menuitem" onClick={fazer(() => setCaps({ busca: '', marcados: [] }))}>Adicionar capítulos…</button>}
                {!k && <button role="menuitem" onClick={fazer(ajustar)}>Centralizar tudo</button>}
                {!k && <button role="menuitem" onClick={fazer(() => zoom(1 / vista.z))}>Zoom de 100%</button>}
              </div>
            )
          })()}
          {ligar !== null && <p className="pn-aviso">{ligar === true ? 'Escolha o item de origem.' : <>Origem: <strong>{rotuloDaChave(ligar)}</strong>. Agora escolha o destino.</>} <button className="link" onClick={() => setLigar(null)}>Cancelar</button></p>}
        </div>

        <aside className="pn-lado" aria-label="Detalhes do painel">
          {relSel ? (
            <>
              <h4>Vínculo</h4>
              {estadoDe(relSel) === 'sugerida' && (
                <div className="pn-sugestao">
                  <p><strong>Sugestão da análise.</strong> Corrija o que precisar e aceite, ou rejeite: o que for rejeitado não volta nas próximas leituras.</p>
                  {editavel && <div className="rodape"><button onClick={() => tirarFio(relSel.id)}>Rejeitar</button><button className="primario" onClick={() => mudarFio(relSel.id, r => { r.estado = 'confirmada' })}>Aceitar</button></div>}
                </div>
              )}
              <fieldset disabled={!editavel}>
                <label>De<select value={relSel.a} onChange={e => mudarFio(relSel.id, r => { if (e.target.value !== r.b) r.a = e.target.value })}>{ps.map(p => <option key={p.id} value={p.id} disabled={p.id === relSel.b}>{p.nome}</option>)}</select></label>
                <label>Relação<input autoFocus={!relSel.rotulo} value={relSel.rotulo} placeholder="ex.: irmã de, deve dinheiro a" onChange={e => mudarFio(relSel.id, r => { r.rotulo = e.target.value }, 'rotulo')} /></label>
                <label>Para<select value={relSel.b} onChange={e => mudarFio(relSel.id, r => { if (e.target.value !== r.a) r.b = e.target.value })}>{ps.map(p => <option key={p.id} value={p.id} disabled={p.id === relSel.a}>{p.nome}</option>)}</select></label>
                <button onClick={() => mudarFio(relSel.id, r => { [r.a, r.b] = [r.b, r.a] })} title="Troca origem e destino">⇄ Inverter o sentido</button>
                <label>Categoria<select value={categoriaDe(relSel)} onChange={e => mudarFio(relSel.id, r => { r.categoria = e.target.value as CategoriaVinculo })}>{ORDEM.map(c => <option key={c} value={c}>{CATEGORIAS[c].nome}</option>)}</select></label>
                <label>Direção<select value={relSel.direcao ?? 'ida'} onChange={e => mudarFio(relSel.id, r => { r.direcao = e.target.value as Relacao['direcao'] })}><option value="ida">→ de um para o outro</option><option value="dupla">↔ nos dois sentidos</option><option value="sem">— sem direção</option></select></label>
                <label>Linha<select value={relSel.traco ?? ''} onChange={e => mudarFio(relSel.id, r => { r.traco = (e.target.value || undefined) as Relacao['traco'] })}><option value="">Da categoria ({CATEGORIAS[categoriaDe(relSel)].desenho})</option><option value="solida">Contínua</option><option value="tracejada">Tracejada</option><option value="pontilhada">Pontilhada</option></select></label>
                <label>Existe a partir de<select value={relSel.desde ?? ''} onChange={e => mudarFio(relSel.id, r => { r.desde = e.target.value || undefined })}><option value="">{capDe(relSel.evidencia?.capituloId) ? 'Capítulo da evidência' : 'Sempre (não informado)'}</option>{livro.capitulos.map((c, i) => <option key={c.id} value={c.id}>{c.titulo || 'Capítulo ' + (i + 1)}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={!!relSel.curva} onChange={e => mudarFio(relSel.id, r => { r.curva = e.target.checked || undefined })} /> Linha curva</label>
                <div className="pn-cores" role="group" aria-label="Cor da linha">
                  <button className={'da-categoria' + (!relSel.cor ? ' ativo' : '')} onClick={() => mudarFio(relSel.id, r => { delete r.cor })}>Cor da categoria</button>
                  {CORES_FIO.map(c => <button key={c} className={relSel.cor === c ? 'ativo' : ''} style={{ background: c }} aria-label={'Cor ' + c} aria-pressed={relSel.cor === c} onClick={() => mudarFio(relSel.id, r => { r.cor = c })} />)}
                </div>
              </fieldset>
              {relSel.evidencia && (
                <div className="pn-evidencia">
                  <h5>De onde veio</h5>
                  {relSel.evidencia.trecho && <q>{relSel.evidencia.trecho}</q>}
                  {relSel.evidencia.trecho && !relSel.evidencia.literal && <p className="dica">Este trecho não foi encontrado letra por letra no manuscrito: confira antes de aceitar.</p>}
                  {capDe(relSel.evidencia.capituloId) && <p><button className="link" onClick={() => abrirCapitulo(relSel.evidencia!.capituloId!, relSel.evidencia!.literal ? relSel.evidencia!.trecho : undefined)}>Abrir “{capDe(relSel.evidencia.capituloId)!.titulo || 'capítulo sem título'}” no manuscrito →</button></p>}
                </div>
              )}
              {editavel && estadoDe(relSel) !== 'sugerida' && <p><button className="link perigo" onClick={() => tirarFio(relSel.id)} title={relSel.estado ? 'Veio da análise: fica guardado como rejeitado, para não ser sugerido de novo' : undefined}>Excluir este vínculo</button></p>}
            </>
          ) : fioSel ? (
            <>
              <h4>Ligação da anotação</h4>
              <p>{rotuloDaChave('n:' + fioSel.nota)} — {rotuloDaChave(fioSel.alvo)}</p>
              {editavel && <p><button className="link perigo" onClick={() => tirarFio(fio!)}>Remover a ligação</button></p>}
            </>
          ) : notaSel?.tipo === 'capitulo' ? (() => {
            const i = infoCap(notaSel)
            const texto = i ? i.cap.html.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim() : ''
            const baixo = ' ' + texto.toLowerCase() + ' '
            const citado = (nm: string) => { for (let j = baixo.indexOf(nm); j >= 0; j = baixo.indexOf(nm, j + 1)) if (!/\p{L}/u.test(baixo[j - 1] ?? '') && !/\p{L}/u.test(baixo[j + nm.length] ?? '')) return true; return false }
            const presentes = i ? todos.filter(p => [p.nome, p.nome.trim().split(/\s+/)[0], ...p.apelidos.split(',')].map(x => x.trim().toLowerCase()).some(x => x.length > 2 && citado(x))) : []
            return (
              <>
                <h4>{i ? i.rotulo : 'Capítulo'}</h4>
                {i ? (
                  <>
                    <p><strong>{i.titulo}</strong></p>
                    <p className="dica">{medidaCap(i)}</p>
                    <p><button className="primario" onClick={() => abrirCapitulo(i.cap.id)}>Abrir o capítulo no editor →</button></p>
                    <h5>Começo do capítulo</h5>
                    <p className="pn-resumo">{texto ? texto.slice(0, 260) + (texto.length > 260 ? '…' : '') : 'O capítulo ainda está em branco.'}</p>
                    <h5>Personagens presentes</h5>
                    {presentes.length ? <p className="pn-presentes">{presentes.map(p => <button key={p.id} className="link" disabled={!caixas.has('f:' + p.id)} title={caixas.has('f:' + p.id) ? 'Ir até o card' : 'Não está neste quadro'} onClick={() => { setSel(['f:' + p.id]); centrar('f:' + p.id) }}>{p.nome}</button>)}</p> : <p className="dica">Nenhum personagem com ficha é citado neste capítulo.</p>}
                  </>
                ) : <p className="aviso">Vínculo indisponível: o capítulo deste card foi excluído do manuscrito. As suas anotações continuam aqui.</p>}
                <fieldset disabled={!editavel}>
                  <label>Anotações<textarea rows={5} value={notaSel.texto} placeholder="O que este capítulo precisa resolver, pistas, pendências…" onChange={e => mudarNota(notaSel.id, n => { n.texto = e.target.value }, 'texto')} /></label>
                  <label>Ligar a<select value="" onChange={e => e.target.value && criarLigacao('n:' + notaSel.id, e.target.value)}><option value="">Escolha…</option>{ps.map(p => <option key={p.id} value={'f:' + p.id}>{p.nome}</option>)}{notas.filter(n => n.id !== notaSel.id && n.tipo !== 'grupo').map(n => <option key={n.id} value={'n:' + n.id}>{rotuloDaChave('n:' + n.id)}</option>)}</select></label>
                </fieldset>
                {(dados?.fios ?? []).filter(f => f.nota === notaSel.id || f.alvo === 'n:' + notaSel.id).map(f => <p key={f.id} className="pn-item">↔ {rotuloDaChave(f.nota === notaSel.id ? f.alvo : 'n:' + f.nota)} {editavel && <button className="icone" aria-label="Remover a ligação" title="Remover a ligação" onClick={() => tirarFio('fio:' + f.id)}>×</button>}</p>)}
                <p className="dica">O card acompanha o manuscrito: se o título ou o texto do capítulo mudar, ele muda junto.</p>
                {editavel && <p><button className="link perigo" onClick={() => tirarNotas([notaSel.id])}>Tirar o card do mural (o capítulo continua no livro)</button></p>}
              </>
            )
          })() : notaSel ? (
            <>
              <h4>{notaSel.tipo === 'grupo' ? 'Grupo' : notaSel.tipo === 'imagem' ? 'Imagem de referência' : 'Anotação'}</h4>
              <fieldset disabled={!editavel}>
                <label>{notaSel.tipo === 'grupo' ? 'Nome do grupo' : notaSel.tipo === 'imagem' ? 'Legenda' : 'Título'}<input value={notaSel.titulo} onChange={e => mudarNota(notaSel.id, n => { n.titulo = e.target.value }, 'titulo')} /></label>
                {!notaSel.tipo && <label>Texto<textarea rows={6} value={notaSel.texto} onChange={e => mudarNota(notaSel.id, n => { n.texto = e.target.value }, 'texto')} /></label>}
                {notaSel.tipo !== 'imagem' && <div className="pn-cores" role="group" aria-label="Cor">{(notaSel.tipo === 'grupo' ? CORES_GRUPO : CORES_NOTA).map(c => <button key={c} className={notaSel.cor === c ? 'ativo' : ''} style={{ background: c }} aria-label={'Cor ' + c} aria-pressed={notaSel.cor === c} onClick={() => mudarNota(notaSel.id, n => { n.cor = c })} />)}</div>}
                {!notaSel.tipo && <div className="chips pequenos" role="group" aria-label="Tamanho">{TAMANHOS.map(([r, w, h]) => <button key={r} className={notaSel.w === w && notaSel.h === h ? 'ativo' : ''} onClick={() => mudarNota(notaSel.id, n => { n.w = w; n.h = h })}>{r}</button>)}</div>}
                {notaSel.tipo === 'grupo' && <p className="dica">Arraste o grupo por qualquer ponto vazio dele para movê-lo com tudo o que está dentro; o canto muda o tamanho.</p>}
                {notaSel.tipo !== 'grupo' && <label>Ligar a<select value="" onChange={e => e.target.value && criarLigacao('n:' + notaSel.id, e.target.value)}><option value="">Escolha…</option>{ps.map(p => <option key={p.id} value={'f:' + p.id}>{p.nome}</option>)}{notas.filter(n => n.id !== notaSel.id && n.tipo !== 'grupo').map(n => <option key={n.id} value={'n:' + n.id}>{n.tipo === 'capitulo' ? tituloNota(n) : `${n.tipo === 'imagem' ? 'Imagem' : 'Anotação'}: ${n.titulo || 'sem título'}`}</option>)}</select></label>}
              </fieldset>
              {(dados?.fios ?? []).filter(f => f.nota === notaSel.id || f.alvo === 'n:' + notaSel.id).map(f => <p key={f.id} className="pn-item">↔ {rotuloDaChave(f.nota === notaSel.id ? f.alvo : 'n:' + f.nota)} {editavel && <button className="icone" aria-label="Remover a ligação" title="Remover a ligação" onClick={() => tirarFio('fio:' + f.id)}>×</button>}</p>)}
              {editavel && <p><button onClick={() => duplicar()} title="Cria uma cópia ao lado (Ctrl+D)">Duplicar</button></p>}
              {editavel && <p><button className="link perigo" onClick={() => tirarNotas([notaSel.id])}>{notaSel.tipo === 'grupo' ? 'Excluir o grupo (o que está dentro fica)' : notaSel.tipo === 'imagem' ? 'Excluir a imagem' : 'Excluir a anotação'}</button></p>}
            </>
          ) : fichaSel ? (
            <>
              <h4>{fichaSel.nome}</h4>
              {papelDe(fichaSel) && <p className="dica">{papelDe(fichaSel)}</p>}
              <p><button onClick={() => setFichaAberta(fichaSel.id)}>Abrir a ficha</button>{extra && editavel && <> <button onClick={() => tirarDoQuadro(fichaSel.id)} title="Sai só deste quadro: a ficha e os vínculos continuam no livro">Tirar deste quadro</button></>}</p>
              {editavel && <label>Criar vínculo com<select value="" onChange={e => e.target.value && criarLigacao('f:' + fichaSel.id, e.target.value)}><option value="">Escolha…</option>{ps.filter(p => p.id !== fichaSel.id).map(p => <option key={p.id} value={'f:' + p.id}>{p.nome}</option>)}</select></label>}
              <h5>Vínculos</h5>
              {!vivas(livro).some(r => r.a === fichaSel.id || r.b === fichaSel.id) && <p className="dica">Nenhum vínculo ainda.</p>}
              {vivas(livro).filter(r => r.a === fichaSel.id || r.b === fichaSel.id).map(r => <button key={r.id} className="pn-linha" onClick={() => selecionarFio(r)}><i style={{ background: corDe(r) }} />{nomeDe(r.a)} <em>{r.rotulo || CATEGORIAS[categoriaDe(r)].nome.toLowerCase()}</em> {nomeDe(r.b)}{estadoDe(r) === 'sugerida' && <small> (sugestão)</small>}</button>)}
              <p className="dica">Setas do teclado movem o card; Shift move mais.</p>
            </>
          ) : sel.length > 1 ? (
            <>
              <h4>{sel.length} itens selecionados</h4>
              <p className="dica">Arraste qualquer um deles para mover o grupo, ou use as setas do teclado. Shift + clique acrescenta ou tira itens da seleção.</p>
              {editavel && sel.some(k => k.startsWith('n:')) && <p><button onClick={() => duplicar()} title="Copia as anotações, imagens e grupos selecionados (Ctrl+D). Personagens não são duplicados.">Duplicar anotações e grupos</button></p>}
              <p className="dica">Os botões PNG e PDF exportam só estes itens.</p>
            </>
          ) : (
            <>
              {extra && (
                <>
                  <h4>Este quadro</h4>
                  <fieldset disabled={!editavel}>
                    <label>Nome do quadro<input value={extra.nome ?? ''} onChange={e => gravar((_l, p) => { p.nome = e.target.value }, 'nomeq')} /></label>
                    {todos.some(f => !ps.includes(f)) && <label>Trazer personagem<select value="" onChange={e => e.target.value && trazer(e.target.value)}><option value="">Escolha…</option>{todos.filter(f => !ps.includes(f)).map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>}
                  </fieldset>
                  <p className="dica">Os personagens e os vínculos são os mesmos do livro; a arrumação, as anotações e os grupos são só deste quadro.</p>
                  {editavel && <p><button className="link perigo" onClick={excluirQuadro}>Excluir este quadro</button></p>}
                </>
              )}
              <h4>Categorias</h4>
              <div className="pn-legenda">
                {ORDEM.map(c => {
                  const n = vivas(livro).filter(r => categoriaDe(r) === c).length, fora = ocultas.includes(c)
                  return <button key={c} className={fora ? 'fora' : ''} aria-pressed={!fora} title={fora ? 'Mostrar' : 'Ocultar'} onClick={() => setOcultas(o => (fora ? o.filter(x => x !== c) : [...o, c]))}><svg width="34" height="8" aria-hidden="true"><line x1="0" y1="4" x2="34" y2="4" stroke={CATEGORIAS[c].cor} strokeWidth="2.5" strokeDasharray={CATEGORIAS[c].traco || undefined} /></svg>{CATEGORIAS[c].nome}<small>{n}</small></button>
                })}
              </div>
              {pendentes.length > 0 && (
                <>
                  <h4>Sugestões da análise ({pendentes.length})</h4>
                  <p className="dica">Aparecem no quadro com “?” e em tom mais claro. Só entram de vez quando você aceita.</p>
                  {pendentes.map(r => (
                    <div key={r.id} className="pn-sug">
                      <button className="pn-linha" onClick={() => selecionarFio(r)}><i style={{ background: corDe(r) }} />{nomeDe(r.a)} <em>{r.rotulo}</em> {nomeDe(r.b)}</button>
                      {r.evidencia?.trecho && <q>{r.evidencia.trecho}</q>}
                      {editavel && <div><button onClick={() => mudarFio(r.id, x => { x.estado = 'rejeitada' })}>Rejeitar</button><button className="primario" onClick={() => mudarFio(r.id, x => { x.estado = 'confirmada' })}>Aceitar</button></div>}
                    </div>
                  ))}
                  {editavel && pendentes.length > 1 && <p><button className="link" onClick={() => gravar(l => l.relacoes.forEach(r => { if (r.estado === 'sugerida') r.estado = 'confirmada' }))}>Aceitar todas</button></p>}
                </>
              )}
              {rejeitadas.length > 0 && (
                <details className="pn-rejeitadas">
                  <summary>Rejeitadas ({rejeitadas.length})</summary>
                  <p className="dica">Ficam guardadas para a análise não as sugerir de novo.</p>
                  {rejeitadas.map(r => <p key={r.id} className="pn-item">{nomeDe(r.a)} <em>{r.rotulo}</em> {nomeDe(r.b)} {editavel && <button className="link" onClick={() => mudarFio(r.id, x => { x.estado = 'confirmada' })}>Trazer de volta</button>}</p>)}
                </details>
              )}
              <p className="dica">Com o <strong>Cursor</strong>, clique para selecionar e arraste o fundo para selecionar vários itens. Para percorrer o mural, use a <strong>Mão</strong>, segure a barra de espaço ou gire a roda do mouse; Ctrl + roda aproxima e afasta. O botão direito abre um menu. {editavel && 'Para ligar dois personagens, arraste a bolinha da borda de um card até o outro, ou use “↗ Ligar”. '}Dois cliques em um card abrem a ficha.</p>
            </>
          )}
        </aside>
      </div>

      {caps && (() => {
        const noMural = new Set(notas.filter(n => n.tipo === 'capitulo').map(n => n.capitulo)), t = semAcento(caps.busca.trim())
        const lista = capsNumerados.filter(({ c, num }) => !t || semAcento(c.titulo).includes(t) || (num > 0 && (String(num) === t || semAcento('capitulo ' + num).includes(t))))
        const alternar = (id: string) => setCaps(a => a && { ...a, marcados: a.marcados.includes(id) ? a.marcados.filter(x => x !== id) : [...a.marcados, id] })
        return (
          <Modal titulo="Adicionar capítulos ao mural" onClose={() => setCaps(null)}>
            <input type="search" autoFocus value={caps.busca} placeholder="Buscar capítulo pelo nome ou número…" aria-label="Buscar capítulo" onChange={e => setCaps({ ...caps, busca: e.target.value })} />
            <p className="dica" role="status">{lista.length} de {capsNumerados.length} {capsNumerados.length === 1 ? 'capítulo' : 'capítulos'}{quadroId ? ' · os cards entram no quadro aberto' : ''}</p>
            <ul className="pn-caps">
              {lista.map(({ c, num }) => {
                const ja = noMural.has(c.id)
                return (
                  <li key={c.id}>
                    <label className={caps.marcados.includes(c.id) ? 'marcado' : ''}>
                      <input type="checkbox" disabled={ja} checked={ja || caps.marcados.includes(c.id)} onChange={() => alternar(c.id)} />
                      <span>{num ? `Capítulo ${num}` : 'Página avulsa'} · {c.titulo || 'Sem título'}</span>
                      {ja && <small>já está no mural</small>}
                    </label>
                  </li>
                )
              })}
              {!lista.length && <li className="dica">{capsNumerados.length ? 'Nenhum capítulo corresponde à busca.' : 'O manuscrito ainda não tem capítulos.'}</li>}
            </ul>
            <div className="rodape">
              <button onClick={() => setCaps(null)}>Cancelar</button>
              <button className="primario" disabled={!caps.marcados.length} onClick={() => adicionarCapitulos(capsNumerados.filter(x => caps.marcados.includes(x.c.id)).map(x => x.c.id))}>Adicionar ao mural ({caps.marcados.length})</button>
            </div>
          </Modal>
        )
      })()}
      {ficha && (
        <Modal titulo={ficha.nome} largo onClose={() => setFichaAberta(null)}>
          {/* a mesma ficha do Universo, com tudo o que ela tem: o que se edita aqui é gravado no cadastro do livro */}
          <FichaView livro={livro} ficha={ficha} editavel={editavel} aoExcluir={() => setFichaAberta(null)} />
          <section className="pn-ficha-mais">
            <h3>Vínculos</h3>
            {ligacoesDe(ficha.id).length
              ? ligacoesDe(ficha.id).map(({ r, outro }) => (
                <p key={r.id} className="pn-item">
                  <i style={{ background: corDe(r) }} /><em>{r.rotulo}</em>{' '}
                  <button className="link" disabled={!caixas.has('f:' + outro)} title={caixas.has('f:' + outro) ? 'Ir até o card no mural' : 'Não está neste quadro'} onClick={() => { setFichaAberta(null); setSel(['f:' + outro]); centrar('f:' + outro) }}>{nomeFicha(outro)}</button>
                  {r.estado === 'sugerida' && <small> (sugestão da análise)</small>}
                </p>
              ))
              : <p className="dica">Nenhum vínculo ainda. No mural, arraste a bolinha da borda deste card até outro personagem.</p>}
            <h3>Capítulos em que aparece</h3>
            {capsDaFicha.length
              ? <p className="pn-presentes">{capsDaFicha.map(c => <button key={c.id} className="link" title="Abrir o capítulo no editor" onClick={() => { setFichaAberta(null); abrirCapitulo(c.id) }}>{c.titulo || 'Sem título'}</button>)}</p>
              : <p className="dica">O nome não foi encontrado no manuscrito.</p>}
          </section>
          <div className="rodape"><button className="link" onClick={() => abrirFicha(ficha.id)} title="Sai do painel e abre esta ficha na aba Universo">Abrir no Universo →</button><button className="primario" onClick={() => setFichaAberta(null)}>Fechar</button></div>
        </Modal>
      )}
    </div>
  )
}

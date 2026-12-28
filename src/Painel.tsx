import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent as TeclaReact, type PointerEvent as PonteiroReact } from 'react'
import { TIPOS, UM_TIPO } from './fichas'
import type { Alfinete, Capitulo, CategoriaVinculo, Ficha, FioPainel, Livro, NotaPainel, Painel as Dados, Relacao } from './types'
import { palavras, uid, useApp } from './store'
import { PALAVRAS_PAGINA } from './penasRegras'
import { avisar, baixar, arquivoSeguro, confirmar, Modal, Retrato } from './ui'
import { carregarImagem } from './store'
import { FichaView } from './Universo'
import { mesmoNome } from './extracao'
import { CATEGORIAS, ORDEM, categoriaDe, corDe, estadoDe, tracoDe } from './vinculos'
import { contaComoCapitulo, SECOES, tipoDaSecao } from './secoes'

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
/** O que um fio afirma. A cor é o padrão de cada natureza; o traço distingue mesmo em preto e branco. */
// As cores vêm do quadro de investigação de verdade: vermelho de conflito, azul de aliança, verde do que já é fato,
// amarelo de pista, roxo de mistério e cinza do que ainda não tem nome. O autor renomeia cada uma no quadro dele.
const NATUREZAS = {
  confirmada: { nome: 'Confirmada', dica: 'O que já está estabelecido na história.', cor: '#2f6b4f', traco: '', marca: '' },
  alianca: { nome: 'Aliança', dica: 'Relacionamentos, lealdades e alianças.', cor: '#2f5d9e', traco: '', marca: '' },
  conflito: { nome: 'Conflito', dica: 'Conflitos, suspeitas e ameaças.', cor: '#b23a2e', traco: '', marca: '✕ ' },
  pista: { nome: 'Pista a investigar', dica: 'O fio solto que ainda precisa de resposta.', cor: '#b5860f', traco: '2 5', marca: '? ' },
  hipotese: { nome: 'Hipótese', dica: 'O que você suspeita, mas ainda não escreveu.', cor: '#8a6fbf', traco: '7 5', marca: '≈ ' },
  misterio: { nome: 'Mistério', dica: 'Mistérios e eventos sobrenaturais.', cor: '#5b3a8c', traco: '9 4 2 4', marca: '✦ ' },
  indefinida: { nome: 'Indefinida', dica: 'A conexão que você ainda não sabe nomear.', cor: '#7b7368', traco: '4 4', marca: '· ' },
} as const
type Natureza = keyof typeof NATUREZAS
const ORDEM_NAT = Object.keys(NATUREZAS) as Natureza[]
/** As superfícies do mural: cada quadro escolhe a sua, e a escolha não muda nada do que está pregado nele. */
const FUNDOS = [
  { id: 'lousa', nome: 'Lousa antiga' }, { id: 'cortica', nome: 'Quadro de cortiça' }, { id: 'papel', nome: 'Papel envelhecido' },
  { id: 'madeira', nome: 'Madeira rústica' }, { id: 'parede', nome: 'Parede escura' }, { id: 'quadro', nome: 'Quadro tradicional' },
] as const
type Fundo = (typeof FUNDOS)[number]['id']
const CORES_ALFINETE = ['#c0392b', '#2f5d9e', '#2f6b4f', '#b5860f', '#5b3a8c', '#2b2b2b', '#e8e2d4']
/** As duas pontas de um fio: a forma nova guarda chaves de card; a antiga, uma anotação e um alvo. */
const pontas = (f: FioPainel): [string, string] => [f.de ?? 'n:' + f.nota, f.para ?? f.alvo ?? '']
const natDe = (f: FioPainel): Natureza => (f.natureza && NATUREZAS[f.natureza] ? f.natureza : 'confirmada')
const corDoFio = (f: FioPainel) => f.cor || NATUREZAS[natDe(f)].cor
const tracoDoFio = (f: FioPainel) => (f.traco ? { solida: '', tracejada: '7 5', pontilhada: '2 5' }[f.traco] : NATUREZAS[natDe(f)].traco)
/** A superfície do quadro no arquivo exportado: a mesma cor de base e a mesma textura que o CSS dá à tela. */
function pintarFundo(x: CanvasRenderingContext2D, fundo: Fundo, a: { x: number; y: number; w: number; h: number }) {
  const [c0, c1] = { lousa: ['#24332d', '#18231f'], cortica: ['#c2924f', '#a97a3f'], papel: ['#ece1c8', '#d9cbaa'], madeira: ['#8a5e39', '#6b462b'], parede: ['#2a2d32', '#191b1e'], quadro: ['#f7f2e7', '#e9e2d2'] }[fundo]
  const base = x.createLinearGradient(a.x, a.y, a.x + a.w * 0.4, a.y + a.h)
  base.addColorStop(0, c0); base.addColorStop(1, c1)
  x.save(); x.fillStyle = base; x.fillRect(a.x, a.y, a.w, a.h)
  x.beginPath(); x.rect(a.x, a.y, a.w, a.h); x.clip()
  const pontos = (passo: number, px: number, py: number, r: number, cor: string) => { x.fillStyle = cor; x.beginPath(); for (let i = a.x + passo * px; i < a.x + a.w + r; i += passo) for (let j = a.y + passo * py; j < a.y + a.h + r; j += passo) { x.moveTo(i + r, j); x.arc(i, j, r, 0, Math.PI * 2) } x.fill() }
  if (fundo === 'lousa') pontos(24, 0.5, 0.5, 1.1, 'rgba(243, 236, 216, .13)')
  if (fundo === 'cortica') { pontos(46, 0.18, 0.22, 2.4, 'rgba(92, 56, 20, .5)'); pontos(72, 0.62, 0.48, 3.4, 'rgba(120, 78, 32, .42)'); pontos(58, 0.36, 0.74, 2.4, 'rgba(72, 44, 16, .36)'); pontos(38, 0.84, 0.12, 2.4, 'rgba(140, 96, 44, .4)') }
  if (fundo === 'papel') { pontos(180, 0.24, 0.3, 18, 'rgba(142, 112, 64, .16)'); pontos(240, 0.76, 0.68, 24, 'rgba(120, 92, 50, .14)') }
  if (fundo === 'madeira') { x.strokeStyle = 'rgba(50, 30, 14, .32)'; x.lineWidth = 2; x.beginPath(); const t = a.h * 0.07; for (let i = a.x - t; i < a.x + a.w + t; i += 7) { x.moveTo(i, a.y); x.lineTo(i + t, a.y + a.h) } x.stroke() }
  if (fundo === 'parede') { x.fillStyle = 'rgba(0, 0, 0, .18)'; for (let j = a.y; j < a.y + a.h; j += 6) x.fillRect(a.x, j, a.w, 3) }
  x.restore()
}
/** O desenho de um barbante que passa por alfinetes: reto, curvado ou com a barriga frouxa de quem esticou à mão. */
function desenhoDoFio(pts: Ponto[], feitio: FioPainel['feitio']): string {
  if (pts.length < 2) return ''
  if (!feitio || feitio === 'reta') return 'M' + pts.map(p => `${p.x},${p.y}`).join(' L')
  let d = `M${pts[0].x},${pts[0].y}`
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i], mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2
    const dx = b.x - a.x, dy = b.y - a.y, comp = Math.hypot(dx, dy) || 1
    // 'frouxa' deixa o barbante pender; 'curva' o arqueia para o lado, como quem contorna um alfinete
    const q = feitio === 'frouxa' ? { x: mx, y: my + Math.min(60, comp * 0.14) } : { x: mx - (dy / comp) * Math.min(48, comp * 0.12), y: my + (dx / comp) * Math.min(48, comp * 0.12) }
    d += ` Q${Math.round(q.x)},${Math.round(q.y)} ${b.x},${b.y}`
  }
  return d
}
const semAcento = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
const milhar = (n: number) => n.toLocaleString('pt-BR')
const TAMANHOS: [string, number, number][] = [['P', 160, 110], ['M', 220, 150], ['G', 300, 220]]

/** Um traço para cada gaveta: o card diz de relance se é gente, lugar ou coisa. */
const ICONE: Record<'lugar' | 'objeto', string> = {
  lugar: 'M12 21s7-6.2 7-11a7 7 0 1 0-14 0c0 4.8 7 11 7 11Zm0-8.6a2.4 2.4 0 1 1 0-4.8 2.4 2.4 0 0 1 0 4.8Z',
  objeto: 'M4 8.5 12 4l8 4.5v7L12 20l-8-4.5v-7Zm8 4.5 8-4.5M12 13v7m0-7L4 8.5',
}

/** O nome do que não é capítulo: a página avulsa, ou o prólogo, o interlúdio, o epílogo. */
const semNumero = (c: Capitulo) => (c.avulsa ? 'Página avulsa' : SECOES[tipoDaSecao(c)])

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
/** Leva um ponto a girar em volta de outro, em graus, como o CSS gira o card. */
function rodar(p: Ponto, o: Ponto, graus: number): Ponto {
  if (!graus) return p
  const r = graus * Math.PI / 180, s = Math.sin(r), k = Math.cos(r), dx = p.x - o.x, dy = p.y - o.y
  return { x: o.x + dx * k - dy * s, y: o.y + dx * s + dy * k }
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

interface Gesto { tipo: 'pan' | 'mover' | 'puxar' | 'redim' | 'pinca' | 'laco' | 'alfinete'; x0: number; y0: number; vista: { x: number; y: number; z: number }; moveu: boolean; chave?: string; d0?: number; /** o quanto o arrasto já andou, no mundo: fica aqui também, para um arrasto muito rápido não se perder entre dois quadros de tela */ d?: Ponto; /** arrasto com a Mão: não mexe na seleção */ mao?: boolean; /** o toque começou sobre a imagem do card: é ela que abre a ficha */ naFoto?: boolean }

export default function Painel({ livro, editavel, analisar, abrirFicha, abrirCapitulo }: { livro: Livro; editavel: boolean; analisar(): void; abrirFicha(id: string): void; abrirCapitulo(id: string, trecho?: string): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  // o quadro principal mostra todos os personagens; os extras, só quem foi trazido para eles
  const [quadroId, setQuadroId] = useState<string | null>(null)
  const [amplo, setAmplo] = useState(false) // tela ampla: o mural toma a janela e os menus secundários saem
  const [olhoInvestigativo, setOlhoInvestigativo] = useState(false) // em livro só de leitura, o modo é da sessão, não do arquivo
  const extra = livro.quadros?.find(q => q.id === quadroId)
  const dados = extra ?? livro.painel
  // os personagens e quem já estava no quadro: uma ficha reclassificada continua onde o autor a deixou
  const noUniverso = useMemo(() => livro.fichas.filter(f => f.tipo === 'personagem' || dados?.pos[f.id]), [livro.fichas, dados?.pos])
  const todos = useMemo(() => noUniverso.filter(f => !dados?.fora?.includes(f.id)), [noUniverso, dados?.fora])
  const ps = useMemo(() => (extra ? todos.filter(f => extra.membros?.includes(f.id)) : todos), [todos, extra?.membros])
  const alvoEm = (l: Livro): Dados => l.quadros?.find(q => q.id === quadroId) ?? (l.painel ??= { pos: {}, notas: [], fios: [] })
  const psDe = (l: Livro, d: Dados) => l.fichas.filter(f => (f.tipo === 'personagem' || d.pos[f.id]) && !d.fora?.includes(f.id) && (!d.membros || d.membros.includes(f.id)))
  const notas = dados?.notas ?? []
  const tamCard = dados?.cards ?? 'padrao'
  const investigativo = editavel ? !!dados?.investigativo : olhoInvestigativo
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
  const [ferramenta, setFerramenta] = useState<'cursor' | 'mao' | 'alfinete'>('cursor')
  const [alfSel, setAlfSel] = useState<string | null>(null) // alfinete escolhido: o painel lateral trata dele
  const [espaco, setEspaco] = useState(false)
  const comMao = ferramenta === 'mao' || espaco
  const [laco, setLaco] = useState<{ a: Ponto; b: Ponto } | null>(null) // retângulo de seleção, em coordenadas do mural
  const [caps, setCaps] = useState<{ busca: string; marcados: string[] } | null>(null) // janela "Adicionar capítulos"
  const [itens, setItens] = useState<{ tipo: 'lugar' | 'objeto'; busca: string; marcados: string[] } | null>(null) // janela "+ Lugar" / "+ Objeto"
  const [menu, setMenu] = useState<{ x: number; y: number; chave?: string; em: Ponto } | null>(null) // menu de contexto
  const [editando, setEditando] = useState<string | null>(null) // id da anotação aberta para escrever no próprio card
  useEffect(() => {
    const campo = (t: EventTarget | null) => t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT|BUTTON|A)$/.test(t.tagName))
    const desce = (e: KeyboardEvent) => { if (e.code !== 'Space' || campo(e.target) || document.querySelector('.modal')) return; e.preventDefault(); if (!e.repeat) setEspaco(true) }
    const sobe = (e: KeyboardEvent) => { if (e.code === 'Space') setEspaco(false) }
    const sai = () => setEspaco(false)
    addEventListener('keydown', desce); addEventListener('keyup', sobe); addEventListener('blur', sai)
    return () => { removeEventListener('keydown', desce); removeEventListener('keyup', sobe); removeEventListener('blur', sai) }
  }, [])

  // ---------- cards de capítulo: sempre lidos do manuscrito, nunca copiados ----------
  const capsNumerados = useMemo(() => { let n = 0; return livro.capitulos.map(c => ({ c, num: contaComoCapitulo(c) ? ++n : 0 })) }, [livro.capitulos])
  const infoCap = (n: NotaPainel) => {
    const a = capsNumerados.find(x => x.c.id === n.capitulo)
    if (!a) return null
    const p = palavras(a.c.html)
    return { cap: a.c, rotulo: a.num ? 'Capítulo ' + a.num : semNumero(a.c), titulo: a.c.titulo || 'Sem título', palavras: p, paginas: Math.max(1, Math.ceil(p / PALAVRAS_PAGINA)) }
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
  // ---------- alfinetes: onde cada um está, agora, já contando o card que está sendo arrastado ----------
  const alfinetes = dados?.alfinetes ?? []
  const giroDe = (k: string) => dados?.giro?.[k] ?? 0
  /** A borda do card como ele está no mural, torto ou não: a conta é feita com ele reto e o ponto gira de volta. */
  const bordaDe = (k: string, para: Ponto, folga?: number): Ponto => {
    const c = caixas.get(k)!, o = meio(c), g = giroDe(k)
    return rodar(borda(c, rodar(para, o, -g), folga), o, g)
  }
  /** O ponto de um alfinete: dentro do card (e por isso o acompanha) ou fincado na superfície do mural. */
  function pontoAlf(a: Alfinete): Ponto | null {
    if (!a.em) return { x: a.x, y: a.y }
    const c = caixas.get(a.em)
    return c ? rodar({ x: c.x + a.x * c.w, y: c.y + a.y * c.h }, meio(c), giroDe(a.em)) : null
  }
  const alfDe = (id: string) => alfinetes.find(a => a.id === id)
  /** Resolve uma ponta de barbante: 'a:<alfinete>' dá o ponto do alfinete; o resto é chave de card. */
  const pontoDaPonta = (k: string, mirando: Ponto): Ponto | null => {
    if (k.startsWith('a:')) { const a = alfDe(k.slice(2)); return a ? pontoAlf(a) : null }

    const c = caixas.get(k)
    return c ? bordaDe(k, mirando, 0) : null
  }
  const arrastado = gesto.current?.tipo === 'alfinete' && delta ? gesto.current.chave : null
  /** O alfinete que está sendo arrastado já aparece onde o ponteiro o levou, antes de a posição ser gravada. */
  function pontoVivo(a: Alfinete): Ponto | null {
    const p = pontoAlf(a)
    return p && a.id === arrastado ? { x: p.x + delta!.x, y: p.y + delta!.y } : p
  }
  /** O estilo de um card: onde está, de que tamanho, quão torto e em que camada. */
  function estiloDoCard(k: string, base: CSSProperties): CSSProperties {
    const g = giroDe(k), camada = dados?.ordem?.indexOf(k) ?? -1
    return { ...base, ...(g ? { transform: `rotate(${g}deg)` } : {}), ...(camada >= 0 ? { zIndex: 2 + camada } : {}) }
  }
  const pontoDoAlf = (id: string): Ponto | null => { const a = alfDe(id); return a ? pontoVivo(a) : null }
  /** Todos os pontos de um barbante, na ordem: a ponta, os alfinetes de passagem e a outra ponta. */
  function pontosDoFio(f: FioPainel): Ponto[] | null {
    const [ka, kb] = pontas(f)
    const meios = (f.por ?? []).map(pontoDoAlf).filter((p): p is Ponto => !!p)
    const bA = ka.startsWith('a:') ? null : caixas.get(ka), bB = kb.startsWith('a:') ? null : caixas.get(kb)
    const alvoA = meios[0] ?? (bB ? meio(bB) : pontoDaPonta(kb, { x: 0, y: 0 }))
    const alvoB = meios[meios.length - 1] ?? (bA ? meio(bA) : pontoDaPonta(ka, { x: 0, y: 0 }))
    if (!alvoA || !alvoB) return null
    const p0 = ka.startsWith('a:') ? pontoDoAlf(ka.slice(2)) : bA ? bordaDe(ka, alvoA, 0) : null
    const p1 = kb.startsWith('a:') ? pontoDoAlf(kb.slice(2)) : bB ? bordaDe(kb, alvoB, 2) : null
    return p0 && p1 ? [p0, ...meios, p1] : null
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
  /** Personagem com personagem é vínculo da história (vale no livro inteiro); qualquer outro par é um fio deste quadro. */
  const ehPersonagem = (k: string) => k.startsWith('f:') && livro.fichas.find(f => f.id === k.slice(2))?.tipo === 'personagem'
  function criarLigacao(de: string, para: string) {
    if (de === para || !editavel) return
    if (ehPersonagem(de) && ehPersonagem(para)) {
      const id = uid()
      gravar(l => { l.relacoes.push({ id, a: de.slice(2), b: para.slice(2), rotulo: '', categoria: 'indefinida' }) })
      setFio(id); setSel([])
      return
    }
    const id = uid()
    gravar((_l, p) => { if (!p.fios.some(f => { const [a, b] = pontas(f); return (a === de && b === para) || (a === para && b === de) })) p.fios.push({ id, de, para, natureza: 'confirmada' }) })
    setFio('fio:' + id); setSel([]); setAlfSel(null)
  }
  // ---------- alfinetes: espetar, mover, pintar e tirar ----------
  /** Espeta um alfinete: dentro de um card, se o clique caiu sobre um, senão na própria superfície do mural. */
  function espetar(em: string | undefined, p: Ponto) {
    const id = uid(), c = em ? caixas.get(em) : null
    if (c) p = rodar(p, meio(c), -giroDe(em!)) // o lugar no card é guardado com ele reto
    const lugar = c ? { x: Math.max(0.04, Math.min(0.96, (p.x - c.x) / c.w)), y: Math.max(0.04, Math.min(0.96, (p.y - c.y) / c.h)) } : { x: Math.round(p.x), y: Math.round(p.y) }
    gravar((_l, d) => { (d.alfinetes ??= []).push({ id, em, x: lugar.x, y: lugar.y, cor: CORES_ALFINETE[0] }) })
    setSel([]); setFio(null); setAlfSel(id)
  }
  const mudarAlf = (id: string, fn: (a: Alfinete) => void, chave = '') => gravar((_l, d) => { const a = d.alfinetes?.find(x => x.id === id); if (a) fn(a) }, chave && chave + id)
  /** Tira o alfinete: os barbantes que só passavam por ele seguem direto; os que saíam dele saem junto. */
  function tirarAlfinete(id: string) {
    gravar((_l, d) => {
      d.alfinetes = (d.alfinetes ?? []).filter(a => a.id !== id)
      d.fios = d.fios.filter(f => !pontas(f).includes('a:' + id)).map(f => (f.por?.includes(id) ? { ...f, por: f.por.filter(x => x !== id) } : f))
    })
    setAlfSel(null)
  }
  const mudarFioNota = (id: string, fn: (f: FioPainel) => void, chave = '') => gravar((_l, p) => { const f = p.fios.find(x => x.id === id); if (f) fn(f) }, chave && chave + id)
  const mudarFio = (id: string, fn: (r: Relacao) => void, chave = '') => gravar(l => { const r = l.relacoes.find(x => x.id === id); if (r) fn(r) }, chave && chave + id)
  /** Vínculo que veio da análise não é apagado: fica como rejeitado, para a próxima leitura não o trazer de volta. */
  function tirarFio(id: string) {
    if (id.startsWith('fio:')) gravar((_l, p) => { p.fios = p.fios.filter(f => 'fio:' + f.id !== id) })
    else gravar(l => { const r = l.relacoes.find(x => x.id === id); if (!r) return; if (r.estado) r.estado = 'rejeitada'; else l.relacoes = l.relacoes.filter(x => x.id !== id) })
    setFio(null)
  }
  /**
   * Tira do quadro tudo o que estiver selecionado — anotações, imagens, capítulos, personagens, lugares e objetos —
   * numa gravação só, para que um Ctrl+Z devolva os cards e os fios juntos. Nada sai do Universo nem do manuscrito.
   */
  function excluirCards(chaves: string[]) {
    const ids = chaves.filter(k => k.startsWith('n:')).map(k => k.slice(2))
    const fichas = chaves.filter(k => k.startsWith('f:')).map(k => k.slice(2))
    if (!ids.length && !fichas.length) return
    gravar((_l, p) => {
      if (ids.length) p.notas = p.notas.filter(n => !ids.includes(n.id))
      for (const id of fichas) {
        if (p.membros) p.membros = p.membros.filter(m => m !== id)
        // no quadro principal o personagem aparece sozinho: só a lista "fora" o faz sair
        else if (livro.fichas.find(f => f.id === id)?.tipo === 'personagem') (p.fora ??= []).push(id)
        delete p.pos[id]
      }
      // os alfinetes espetados no card saem com ele, e os barbantes que saíam deles também
      const soltos = (p.alfinetes ?? []).filter(a => a.em && chaves.includes(a.em)).map(a => a.id)
      if (soltos.length) p.alfinetes = p.alfinetes!.filter(a => !soltos.includes(a.id))
      p.fios = p.fios.filter(f => !pontas(f).some(k => chaves.includes(k) || soltos.includes(k.slice(2)) && k.startsWith('a:')))
        .map(f => (f.por?.some(id => soltos.includes(id)) ? { ...f, por: f.por.filter(id => !soltos.includes(id)) } : f))
      for (const k of chaves) if (p.giro) delete p.giro[k]
      if (p.ordem) p.ordem = p.ordem.filter(k => !chaves.includes(k))
    })
    setSel(s => s.filter(k => !chaves.includes(k)))
    setFio(null); setEditando(null)
  }
  const tirarNotas = (ids: string[]) => excluirCards(ids.map(i => 'n:' + i))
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
  /** Um ponto vazio perto do centro da tela: o card novo não nasce em cima de outro. */
  function lugarLivre(): Ponto {
    const c = centroDaTela(), q = { x: Math.round(c.x - tc.w / 2), y: Math.round(c.y - tc.h / 2) }
    const ocupado = () => [...caixas.values()].some(b => b.x < q.x + tc.w && b.x + b.w > q.x && b.y < q.y + tc.h && b.y + b.h > q.y)
    for (let i = 0; i < 24 && ocupado(); i++) { q.x += 36; q.y += 30 }
    return q
  }
  /** Traz lugares ou objetos do Universo para o quadro, em fileiras a partir de um ponto vazio. */
  function adicionarFichas(ids: string[]) {
    const c = lugarLivre(), porLinha = Math.min(4, ids.length), x0 = c.x - ((porLinha - 1) * (tc.w + 30)) / 2
    gravar((_l, p) => {
      if (p.fora) p.fora = p.fora.filter(f => !ids.includes(f))
      ids.forEach((id, i) => {
        p.pos[id] = { x: Math.round(x0 + (i % 4) * (tc.w + 30)), y: Math.round(c.y + Math.floor(i / 4) * (tc.h + 30)) }
        if (p.membros && !p.membros.includes(id)) p.membros.push(id)
      })
    })
    setSel(ids.map(i => 'f:' + i)); setFio(null); setItens(null)
  }
  /** Atalho do estado vazio: cadastra o lugar ou o objeto no Universo do livro e já o traz para o quadro. */
  function criarFicha(tipo: 'lugar' | 'objeto', nome: string) {
    const n = nome.trim()
    if (!n) return
    const c = lugarLivre(), id = uid()
    editarLivro(livro.id, l => {
      l.fichas.push({ id, tipo, nome: n, apelidos: '', descricao: '', campos: [], tracos: {} })
      const d = alvoEm(l)
      d.pos[id] = c
      if (d.membros) d.membros.push(id)
    })
    setSel(['f:' + id]); setFio(null); setItens(null)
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
    const ja = noUniverso.find(f => igual(f.nome) || f.apelidos.split(',').some(igual)) ?? noUniverso.find(f => mesmoNome(f.nome, n))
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
    const livre = lugarLivre()
    gravar((_l, p) => {
      if (p.fora) p.fora = p.fora.filter(f => f !== id)
      if (p.membros && !p.membros.includes(id)) p.membros.push(id)
      if (!p.pos[id]) p.pos[id] = livre
    })
    setSel(['f:' + id]); setFio(null)
  }
  /** Tira o card do quadro: a ficha, o Universo e os outros quadros continuam como estavam. */
  const tirarDoQuadro = (id: string) => excluirCards(['f:' + id])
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
    // a lixeira e o texto em edição respondem por si: sem captura do ponteiro, senão o clique nem chega a eles
    if (alvo.closest('.pn-lixo') || alvo.closest('.pn-edit')) { gesto.current = null; return }
    dedos.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    // o quadro fica com o foco: é ele que escuta Delete, Ctrl+Z, as setas e o resto dos atalhos
    if (!el.contains(document.activeElement) || document.activeElement === document.body) el.focus({ preventScroll: true })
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
    const alf = alvo.closest('[data-alf]')?.getAttribute('data-alf') ?? undefined
    if (alf) {
      if (ligar !== null) { escolher('a:' + alf); gesto.current = null; return }
      setSel([]); setFio(null); setAlfSel(alf)
      gesto.current = editavel ? { ...base, tipo: 'alfinete', chave: alf } : null
      return
    }
    if (ferramenta === 'alfinete' && editavel) { espetar(chave, noMundo(e.clientX, e.clientY)); gesto.current = null; return }
    if (chave && ligar !== null) { escolher(chave); gesto.current = null; return }
    if (chave && editavel && alvo.closest('.pn-ancora')) { gesto.current = { ...base, tipo: 'puxar', chave }; return }
    if (chave && editavel && alvo.closest('.pn-canto')) { gesto.current = { ...base, tipo: 'redim', chave }; setSel([chave]); return }
    if (chave) {
      const naFoto = !!alvo.closest('.retrato')
      setFio(null)
      if (e.shiftKey) setSel(s => (s.includes(chave) ? s.filter(k => k !== chave) : [...s, chave]))
      else if (!sel.includes(chave)) setSel([chave])
      gesto.current = { ...base, tipo: 'mover', chave, naFoto }
      return
    }
    const f = alvo.closest('[data-fio]')?.getAttribute('data-fio')
    if (f) { setFio(f); setSel([]); setAlfSel(null); gesto.current = null; return }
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
    else if (editavel) { g.d = { x: dx / vista.z, y: dy / vista.z }; setDelta(g.d) }
  }
  function aoSoltar(e: PonteiroReact<HTMLDivElement>) {
    const g = gesto.current
    dedos.current.delete(e.pointerId)
    if (!g) return
    if (g.tipo === 'pinca') { if (!dedos.current.size) gesto.current = null; return }
    gesto.current = null
    if (g.tipo === 'pan') { if (!g.moveu && !g.mao) { setSel([]); setFio(null); setLigar(null); setAlfSel(null) } }
    else if (g.tipo === 'laco') {
      if (g.moveu && laco) {
        const x0 = Math.min(laco.a.x, laco.b.x), x1 = Math.max(laco.a.x, laco.b.x), y0 = Math.min(laco.a.y, laco.b.y), y1 = Math.max(laco.a.y, laco.b.y)
        const dentro = [...caixas].filter(([, c]) => c.x < x1 && c.x + c.w > x0 && c.y < y1 && c.y + c.h > y0).map(([k]) => k)
        setSel(s => (e.shiftKey ? [...new Set([...s, ...dentro])] : dentro)); setFio(null)
      } else { setSel([]); setFio(null); setLigar(null); setAlfSel(null) }
      setLaco(null)
    }
    else if (g.tipo === 'puxar') {
      const para = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-no]')?.getAttribute('data-no')
      if (g.moveu && para) criarLigacao(g.chave!, para)
      setPuxando(null)
    } else if (g.tipo === 'alfinete') {
      const d = g.d ?? delta
      if (g.moveu && d) mudarAlf(g.chave!, a => {
        const c = a.em ? caixas.get(a.em) : null
        if (c) { const v = rodar(d, { x: 0, y: 0 }, -giroDe(a.em!)); a.x = Math.max(0.04, Math.min(0.96, a.x + v.x / c.w)); a.y = Math.max(0.04, Math.min(0.96, a.y + v.y / c.h)) }
        else { a.x = Math.round(a.x + d.x); a.y = Math.round(a.y + d.y) }
      })
      setDelta(null)
    } else if (g.tipo === 'redim') {
      const d = g.d ?? delta
      if (d) gravar((_l, p) => { const n = p.notas.find(x => 'n:' + x.id === g.chave); if (n) { n.w = Math.round(Math.max(120, n.w + d.x)); n.h = Math.round(Math.max(80, n.h + d.y)) } })
      setDelta(null)
    } else {
      const d = g.d ?? delta
      if (g.moveu && d) mover(d.x, d.y, sel.includes(g.chave!) ? sel : [g.chave!])
      else if (!e.shiftKey) {
        const t = Date.now()
        const duplo = clique.current.chave === g.chave && t - clique.current.t < 450
        clique.current = { chave: g.chave!, t }
        setSel([g.chave!]); setAlfSel(null)
        if (editando && editando !== g.chave!.slice(2)) setEditando(null)
        // a ficha abre pela imagem do card; o corpo fica livre para selecionar e arrumar
        if (g.chave!.startsWith('f:')) { if (!e.ctrlKey && !e.metaKey && g.naFoto) setFichaAberta(g.chave!.slice(2)) }
        else if (duplo) {
          const n = notas.find(x => 'n:' + x.id === g.chave)
          if (n?.tipo === 'capitulo' && infoCap(n)) abrirCapitulo(n.capitulo!)
          else if (n && !n.tipo && editavel) setEditando(n.id) // duplo clique na anotação: escrever no próprio card
        }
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
      else {
        const n = notas.find(x => 'n:' + x.id === chave)
        if (n?.tipo === 'capitulo' && infoCap(n)) abrirCapitulo(n.capitulo!)
        else if (n && !n.tipo && editavel) setEditando(n.id)
      }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && editavel) {
      e.preventDefault()
      if (fio) tirarFio(fio)
      else if (alfSel) tirarAlfinete(alfSel)
      else excluirCards(sel)
    } else if (e.key === 'Escape') {
      if (ligar === null && !sel.length && !fio && !menu && !editando && !alfSel && ferramenta === 'cursor') setAmplo(false)
      setLigar(null); setSel([]); setFio(null); setMenu(null); setEditando(null); setAlfSel(null); setFerramenta('cursor')
    }
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'v') setFerramenta('cursor')
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') setFerramenta('mao')
    else if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'a' && editavel) setFerramenta(f => (f === 'alfinete' ? 'cursor' : 'alfinete'))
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
    const p0 = bordaDe('f:' + r.a, desvio ? c : cb), p1 = bordaDe('f:' + r.b, desvio ? c : ca)
    const t = desvio ? { x: 0.25 * p0.x + 0.5 * c.x + 0.25 * p1.x, y: 0.25 * p0.y + 0.5 * c.y + 0.25 * p1.y } : { x: (p0.x + p1.x) / 2, y: (p0.y + p1.y) / 2 }
    return { p0, p1, c, desvio, t }
  }
  const grau = new Map<string, number>()
  for (const r of naTela) { grau.set(r.a, (grau.get(r.a) ?? 0) + 1); grau.set(r.b, (grau.get(r.b) ?? 0) + 1) }
  const maior = Math.max(0, ...grau.values())
  const pendentes = livro.relacoes.filter(r => estadoDe(r) === 'sugerida' && caixas.has('f:' + r.a) && caixas.has('f:' + r.b))
  const rejeitadas = livro.relacoes.filter(r => estadoDe(r) === 'rejeitada' && caixas.has('f:' + r.a) && caixas.has('f:' + r.b))
  const nomeDe = (id: string) => ps.find(p => p.id === id)?.nome ?? '?'
  /** Gira o card alguns graus: o mural investigativo aceita (e pede) cards tortos. */
  const girar = (k: string, graus: number) => gravar((_l, d) => { const g = Math.round(((d.giro?.[k] ?? 0) + graus) * 10) / 10; (d.giro ??= {})[k] = ((g + 180) % 360 + 360) % 360 - 180 }, 'giro' + k)
  const endireitar = (k: string) => gravar((_l, d) => { if (d.giro) delete d.giro[k] })
  /** Traz para frente ou manda para trás: a ordem das camadas é a lista, do fundo para a frente. */
  const camada = (k: string, frente: boolean) => gravar((_l, d) => {
    const o = (d.ordem ?? []).filter(x => x !== k)
    d.ordem = frente ? [...o, k] : [k, ...o]
  })
  /** Controles de aparência física que todo card tem no mural: inclinação e camada. */
  const fisico = (k: string) => editavel && (
    <div className="pn-fisico">
      <span className="rotulo">No mural</span>
      <div className="chips pequenos" role="group" aria-label="Inclinação e camada do card">
        <button onClick={() => girar(k, -3)} title="Inclinar para a esquerda">↺ 3°</button>
        <button onClick={() => girar(k, 3)} title="Inclinar para a direita">↻ 3°</button>
        <button onClick={() => endireitar(k)} title="Deixar o card reto">Endireitar</button>
        <button onClick={() => camada(k, true)} title="Trazer para frente">Trazer à frente</button>
        <button onClick={() => camada(k, false)} title="Enviar para trás">Mandar atrás</button>
      </div>
    </div>
  )
  /** A lixeira do canto do card: tira do quadro o que estiver selecionado, ou só este card. Ctrl+Z devolve tudo. */
  const lixo = (k: string, oQue: string) => editavel && (
    <button className="pn-lixo" title={`${oQue} (Delete). O cadastro continua no livro.`} aria-label={oQue} onClick={() => excluirCards(sel.includes(k) && sel.length > 1 ? sel : [k])}>
      <svg viewBox="0 0 24 24" width="13" height="13" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round"><path d="M4 6.5h16M9.5 6.5V4.5h5v2M6.5 6.5 7.6 20h8.8l1.1-13.5M10 10v6M14 10v6" /></svg>
    </button>
  )
  const foraDaqui = noUniverso.filter(f => !ps.includes(f))
  const rotuloDaChave = (k: string): string => {
    if (k.startsWith('a:')) { const i = alfinetes.findIndex(a => a.id === k.slice(2)); const a = alfinetes[i]; return a ? (a.em ? `alfinete em ${rotuloDaChave(a.em)}` : `alfinete ${i + 1} do mural`) : 'alfinete' }
    return rotuloDoCard(k)
  }
  const rotuloDoCard = (k: string) => (k.startsWith('f:') ? nomeDe(k.slice(2)) : (n => (n && tituloNota(n)) || (n?.tipo === 'grupo' ? 'Grupo' : n?.tipo === 'imagem' ? 'Imagem' : 'Anotação'))(notas.find(n => n.id === k.slice(2))))
  const relSel = fio && !fio.startsWith('fio:') ? livro.relacoes.find(r => r.id === fio) : undefined
  const fioSel = fio?.startsWith('fio:') ? dados?.fios.find(f => 'fio:' + f.id === fio) : undefined
  const alfineteSel = alfSel ? alfinetes.find(a => a.id === alfSel) : undefined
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
      const M = 48
      // um card torto ocupa mais do que a sua caixa: a folha conta os cantos onde eles de fato estão
      const cantos = [...caixas].filter(([k]) => dentro(k)).flatMap(([k, c]) => [[c.x, c.y], [c.x + c.w, c.y], [c.x, c.y + c.h], [c.x + c.w, c.y + c.h]].map(([px, py]) => rodar({ x: px, y: py }, meio(c), giroDe(k))))
      for (const a of alfinetes) if (!a.em && !so) cantos.push({ x: a.x, y: a.y })
      const x0 = Math.min(...cantos.map(c => c.x)) - M, y0 = Math.min(...cantos.map(c => c.y)) - M, W = Math.max(...cantos.map(c => c.x)) + M - x0, H = Math.max(...cantos.map(c => c.y)) + M - y0
      const S = Math.max(1, Math.min(2, 6000 / Math.max(W, H)))
      const cv = document.createElement('canvas')
      cv.width = Math.round(W * S); cv.height = Math.round(H * S)
      const x = cv.getContext('2d')!
      const carregar = async (src?: string) => { if (!src) return null; try { const im = new Image(); im.src = src; await im.decode(); return im } catch { return null } }
      const cs2 = getComputedStyle(document.documentElement), TITULO = cs2.getPropertyValue('--titulo').trim() || 'Georgia, serif', UI = cs2.getPropertyValue('--ui').trim() || 'system-ui, sans-serif'
      await document.fonts.ready
      x.scale(S, S); x.translate(-x0, -y0)
      const fundo = dados?.fundo ?? 'lousa', escuro = fundo !== 'papel' && fundo !== 'quadro'
      // sobre superfície escura, linhas e rótulos clareiam com o giz, como na lousa da tela
      const noGiz = escuro && fundo !== 'cortica', contorno = noGiz ? '#1d2622' : '#fbf8f0'
      const tinta = (cor: string) => { const h = noGiz && /^#([0-9a-f]{6})$/i.exec(cor); return h ? '#' + [0, 2, 4].map((i, k) => Math.round(parseInt(h[1].slice(i, i + 2), 16) * 0.52 + [243, 236, 216][k] * 0.48).toString(16).padStart(2, '0')).join('') : cor }
      pintarFundo(x, fundo, { x: x0, y: y0, w: W, h: H })
      x.textBaseline = 'alphabetic'; x.lineCap = 'round'; x.lineJoin = 'round'
      const caixa = (c: Caixa, r: number) => { x.beginPath(); x.roundRect(c.x, c.y, c.w, c.h, r) }
      const rotulosFio: (() => void)[] = [] // saem por cima de todas as linhas, para nenhum fio cortar o texto
      const cabe = (t: string, larg: number) => { if (x.measureText(t).width <= larg) return t; let s = t; while (s.length > 1 && x.measureText(s + '…').width > larg) s = s.slice(0, -1); return s + '…' }
      const linhasDe = (t: string, larg: number) => { const out: string[] = []; for (const par of t.split('\n')) { let l = ''; for (const p of par.split(' ')) { const n = l ? l + ' ' + p : p; if (l && x.measureText(n).width > larg) { out.push(l); l = p } else l = n } out.push(l) } return out }
      // grupos, ao fundo
      for (const n of notas.filter(n => n.tipo === 'grupo' && dentro('n:' + n.id))) {
        const c = caixas.get('n:' + n.id)!
        caixa(c, 16); x.globalAlpha = 0.55; x.fillStyle = n.cor; x.fill(); x.globalAlpha = 1
        x.setLineDash([7, 5]); x.lineWidth = 1.5; x.strokeStyle = 'rgba(42,36,28,.35)'; x.stroke(); x.setLineDash([])
        x.font = `600 17px ${TITULO}`; x.fillStyle = escuro ? '#f3ecd8' : '#2a241c'; if (escuro) { x.lineWidth = 3; x.strokeStyle = 'rgba(0,0,0,.55)'; x.strokeText(cabe(n.titulo || 'Grupo', c.w - 28), c.x + 14, c.y + 26) } x.fillText(cabe(n.titulo || 'Grupo', c.w - 28), c.x + 14, c.y + 26)
      }
      // barbantes do mural investigativo, com os alfinetes por onde passam
      for (const f of dados?.fios ?? []) {
        const [ka, kb] = pontas(f)
        if (!dentro(ka) || !dentro(kb)) continue
        const pts = pontosDoFio(f)
        if (!pts) continue
        const p0 = pts[0], p1 = pts[pts.length - 1], meios = pts.slice(1, -1), cor = tinta(corDoFio(f)), dir = f.direcao ?? 'sem'
        const trilha = new Path2D(desenhoDoFio(pts, f.feitio))
        x.setLineDash((tracoDoFio(f) || '').split(' ').filter(Boolean).map(Number)); x.lineWidth = (f.grossura ?? 1.6) * 1.1; x.strokeStyle = cor; x.stroke(trilha); x.setLineDash([])
        const seta = (q: Ponto, de: Ponto) => { const v = ponta(q, de).split(' ').map(w => w.split(',').map(Number)); x.beginPath(); x.moveTo(v[0][0], v[0][1]); x.lineTo(v[1][0], v[1][1]); x.lineTo(v[2][0], v[2][1]); x.closePath(); x.fillStyle = cor; x.fill() }
        if (dir !== 'sem') seta(p1, meios[meios.length - 1] ?? p0)
        if (dir === 'dupla') seta(p0, meios[0] ?? p1)
        const m = pts[Math.floor(pts.length / 2)] ?? p1
        const t = pts.length % 2 ? m : { x: (pts[pts.length / 2 - 1].x + m.x) / 2, y: (pts[pts.length / 2 - 1].y + m.y) / 2 }
        const txt = NATUREZAS[natDe(f)].marca + (f.rotulo ?? '')
        if (txt.trim()) rotulosFio.push(() => { x.font = `italic 600 12.5px ${TITULO}`; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = contorno; x.strokeText(txt, t.x, t.y - 8); x.fillStyle = cor; x.fillText(txt, t.x, t.y - 8); x.textAlign = 'left' })
      }
      // vínculos
      const alfineteNoPapel = (p: Ponto, cor: string, r: number) => {
        const brilho = x.createRadialGradient(p.x - r * 0.3, p.y - r * 0.35, r * 0.1, p.x, p.y, r)
        brilho.addColorStop(0, '#fff'); brilho.addColorStop(0.42, cor); brilho.addColorStop(1, 'rgba(0,0,0,.6)')
        x.beginPath(); x.arc(p.x, p.y, r, 0, Math.PI * 2); x.fillStyle = brilho; x.fill()
      }
      const rotulos: (() => void)[] = [...rotulosFio, () => {
        for (const a of alfinetes) {
          if (a.em && !dentro(a.em)) continue
          const p = pontoAlf(a)
          if (p) alfineteNoPapel(p, a.cor || CORES_ALFINETE[0], a.em ? 8 : 6.5)
        }
      }]
      for (const r of naTela) {
        if (!dentro('f:' + r.a) || !dentro('f:' + r.b)) continue
        const { p0, p1, c, desvio, t } = tracado(r), cor = tinta(corDe(r)), dir = r.direcao ?? 'ida', sug = estadoDe(r) === 'sugerida'
        x.globalAlpha = sug ? 0.55 : 1
        x.beginPath(); x.moveTo(p0.x, p0.y); if (desvio) x.quadraticCurveTo(c.x, c.y, p1.x, p1.y); else x.lineTo(p1.x, p1.y)
        x.setLineDash((tracoDe(r) || '').split(' ').filter(Boolean).map(Number)); x.lineWidth = 2; x.strokeStyle = cor; x.stroke(); x.setLineDash([])
        const seta = (p: Ponto, de: Ponto) => { const v = ponta(p, de).split(' ').map(q => q.split(',').map(Number)); x.beginPath(); x.moveTo(v[0][0], v[0][1]); x.lineTo(v[1][0], v[1][1]); x.lineTo(v[2][0], v[2][1]); x.closePath(); x.fillStyle = cor; x.fill() }
        if (dir !== 'sem') seta(p1, desvio ? c : p0)
        if (dir === 'dupla') seta(p0, desvio ? c : p1)
        x.globalAlpha = 1
        const txt = (sug ? '? ' : '') + (r.rotulo || (sug ? CATEGORIAS[categoriaDe(r)].nome : ''))
        if (txt.trim()) rotulos.push(() => { x.font = `italic 600 13px ${TITULO}`; x.textAlign = 'center'; x.lineWidth = 5; x.strokeStyle = contorno; x.strokeText(txt, t.x, t.y - 6); x.fillStyle = cor; x.fillText(txt, t.x, t.y - 6); x.textAlign = 'left' })
      }
      // os cards saem na ordem das camadas do mural, e cada um com a sua inclinação
      const pecas: { k: string; pintar: () => Promise<void> }[] = []
      // anotações e imagens
      for (const n of notas.filter(n => n.tipo !== 'grupo' && dentro('n:' + n.id))) {
        const c = caixas.get('n:' + n.id)!
        pecas.push({ k: 'n:' + n.id, pintar: async () => {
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
        } })
      }
      // personagens
      for (const p of ps) {
        if (!dentro('f:' + p.id)) continue
        const c = caixas.get('f:' + p.id)!, g = grau.get(p.id) ?? 0, central = g >= 3 && g >= maior * 0.6, papel = papelDe(p)
        pecas.push({ k: 'f:' + p.id, pintar: async () => {
        x.globalAlpha = ausentes.has(p.id) ? 0.35 : 1
        x.save(); caixa(c, 14); x.shadowColor = 'rgba(28,42,34,.28)'; x.shadowBlur = 10; x.shadowOffsetY = 4; x.fillStyle = '#fffdf7'; x.fill(); x.restore()
        caixa(c, 14); x.lineWidth = central ? 2.5 : p.tipo !== 'personagem' ? 1.8 : 1
        x.strokeStyle = p.tipo === 'lugar' ? '#3a7d6a' : p.tipo === 'objeto' ? '#9a6b2f' : central ? '#b89b55' : '#cdbfa6'
        x.stroke()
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
        const legenda = papel || (p.tipo !== 'personagem' ? UM_TIPO[p.tipo] : '')
        const comPapel = legenda && tamCard !== 'compacto'
        const larg = c.w - 28, tx = grande ? c.x + 14 : c.x + c.w / 2
        const tamNome = tamCard === 'compacto' ? 14 : grande ? 18 : 17, entre = tamNome + 3
        x.textAlign = grande ? 'left' : 'center'
        x.font = `600 ${tamNome}px ${TITULO}`; x.fillStyle = '#231d16'
        let y = topo + foto + tamNome + 8
        for (const l of linhasDe(p.nome, larg).slice(0, 2)) { x.fillText(l, tx, y); y += entre }
        if (comPapel) { x.font = `12px ${UI}`; x.fillStyle = '#6f6557'; x.fillText(cabe(legenda, larg), tx, y + 2) }
        if (grande) {
          const yl = c.y + c.h - 28
          x.beginPath(); x.moveTo(c.x + 14, yl); x.lineTo(c.x + c.w - 14, yl); x.lineWidth = 1; x.strokeStyle = '#e0d6c2'; x.stroke()
          const laco = grau.get(p.id) ?? 0
          x.font = `12px ${UI}`; x.fillStyle = '#4a4036'; x.fillText(laco ? `${laco} ${laco === 1 ? 'vínculo' : 'vínculos'}` : 'Sem vínculos ainda', tx, yl + 17)
        }
        x.textAlign = 'left'
        } })
      }
      const naCamada = (k: string) => dados?.ordem?.indexOf(k) ?? -1
      for (const { k, pintar } of pecas.sort((a, b) => naCamada(a.k) - naCamada(b.k))) {
        const o = meio(caixas.get(k)!)
        x.save(); x.translate(o.x, o.y); x.rotate(giroDe(k) * Math.PI / 180); x.translate(-o.x, -o.y)
        await pintar()
        x.restore()
      }
      x.globalAlpha = 1
      // rótulos e alfinetes por cima de tudo, como no mural
      rotulos.forEach(f => f())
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
    <div className={'pn' + (amplo ? ' amplo' : '') + (investigativo ? ' modo-investigativo' : '')}>
      <div className="pn-barra">
        {editavel && (nome === null
          ? <button onClick={() => setNome('')} title="Cria a ficha e o card. Quem já tem ficha não é duplicado.">+ Personagem</button>
          : <form onSubmit={e => { e.preventDefault(); novoPersonagem() }}><input autoFocus value={nome} placeholder="Nome do personagem" aria-label="Nome do personagem" onChange={e => setNome(e.target.value)} onBlur={() => !nome.trim() && setNome(null)} onKeyDown={e => e.key === 'Escape' && setNome(null)} /><button className="primario">Criar</button></form>)}
        {editavel && <button onClick={() => novaNota()} title="Post-it solto no quadro; pode ser ligado a personagens">+ Anotação</button>}
        {editavel && <button onClick={() => setCaps({ busca: '', marcados: [] })} title="Traz capítulos do manuscrito para o mural, como cards ligados a eles">+ Capítulos</button>}
        {editavel && <button onClick={() => setItens({ tipo: 'lugar', busca: '', marcados: [] })} title="Traz lugares do Universo do livro para o mural">+ Lugar</button>}
        {editavel && <button onClick={() => setItens({ tipo: 'objeto', busca: '', marcados: [] })} title="Traz objetos do Universo do livro para o mural">+ Objeto</button>}
        {editavel && <><button onClick={() => campoImagem.current?.click()} title="Imagem de referência solta no quadro; pode ser ligada a personagens">+ Imagem</button><input ref={campoImagem} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={e => { void novaImagem(e.target.files?.[0]); e.target.value = '' }} /></>}
        {editavel && <button className={ligar !== null ? 'ativo' : ''} aria-pressed={ligar !== null} onClick={() => setLigar(ligar !== null ? null : unico ?? true)} title="Liga dois itens sem arrastar: escolha a origem e depois o destino">↗ Ligar</button>}
        <button className={investigativo ? 'ativo' : ''} aria-pressed={investigativo} onClick={() => (editavel ? gravar((_l, d) => { d.investigativo = d.investigativo ? undefined : true }) : setOlhoInvestigativo(o => !o))} title="Quadro de investigação: cartões presos por alfinetes e fios de barbante. Só muda a aparência; posições e conteúdo ficam como estão.">🔎 Modo investigativo</button>
        {editavel && <span className="pn-grupo"><button className="icone" disabled={!hist.current.des.length} onClick={() => voltar('des')} title="Desfazer (Ctrl+Z)" aria-label="Desfazer">↶</button><button className="icone" disabled={!hist.current.ref.length} onClick={() => voltar('ref')} title="Refazer (Ctrl+Y)" aria-label="Refazer">↷</button></span>}
        {editavel && <select className="pn-tam" value={tamCard} aria-label="Tamanho dos cards de personagem" title="Tamanho dos cards de personagem neste quadro" onChange={e => gravar((_l, d) => { d.cards = e.target.value as typeof tamCard })}>{(Object.keys(TAM_CARD) as (keyof typeof TAM_CARD)[]).map(t => <option key={t} value={t}>{TAM_NOMES[t]}</option>)}</select>}
        <span className="pn-grupo"><button className="icone" onClick={() => zoom(1 / 1.2)} aria-label="Afastar" title="Afastar">−</button><button className="pn-zoom" onClick={() => zoom(1 / vista.z)} title="Voltar a 100%" aria-label={`Zoom de ${Math.round(vista.z * 100)}%. Voltar a 100%`}>{Math.round(vista.z * 100)}%</button><button className="icone" onClick={() => zoom(1.2)} aria-label="Aproximar" title="Aproximar">+</button><button onClick={ajustar} title="Centraliza e mostra todos os elementos do mural">Centralizar</button><button className={amplo ? 'ativo' : ''} aria-pressed={amplo} onClick={() => setAmplo(a => !a)} title={amplo ? 'Volta ao tamanho de antes, com as abas e o painel lateral' : 'Tela ampla: o mural ocupa a janela inteira e os menus secundários saem de cena (Esc sai)'}>{amplo ? '✕ Sair da tela ampla' : '⤢ Expandir'}</button></span>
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
          className={'pn-quadro ' + (dados?.fundo ?? 'lousa') + (investigativo ? ' investigativo' : '') + (comMao ? ' mao' : '') + (ferramenta === 'alfinete' ? ' alfinetando' : '') + (ligar !== null ? ' ligando' : '') + (gesto.current?.tipo === 'pan' ? ' arrastando' : '')} ref={quadro} tabIndex={0} role="application"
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
                  {lixo(k, 'Excluir o grupo (o que está dentro fica)')}
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
            })}
            <svg className="pn-fios" width="1" height="1" aria-hidden="true">
              {(dados?.fios ?? []).map(f => {
                const pts = pontosDoFio(f)
                if (!pts) return null
                const [ka, kb] = pontas(f), p0 = pts[0], p1 = pts[pts.length - 1], meios = pts.slice(1, -1)
                const d = desenhoDoFio(pts, f.feitio)
                const dir = f.direcao ?? 'sem', m = pts[Math.floor(pts.length / 2)] ?? p1
                const t = pts.length % 2 ? m : { x: (pts[pts.length / 2 - 1].x + m.x) / 2, y: (pts[pts.length / 2 - 1].y + m.y) / 2 }
                const apagado = termo && !acha(ka) && !acha(kb)
                return (
                  <g key={f.id} className={'pn-fio nota ' + natDe(f) + (fio === 'fio:' + f.id ? ' sel' : '') + (apagado ? ' apagado' : '')} style={{ '--cor': corDoFio(f), '--grossura': f.grossura ?? '' } as CSSProperties}>
                    <path d={d} strokeDasharray={tracoDoFio(f) || undefined} fill="none" />
                    {dir !== 'sem' && <polygon points={ponta(p1, meios[meios.length - 1] ?? p0)} />}
                    {dir === 'dupla' && <polygon points={ponta(p0, meios[0] ?? p1)} />}
                    <path d={d} className="toque" fill="none" data-fio={'fio:' + f.id} />
                    {!!f.rotulo && <text x={t.x} y={t.y - 8} textAnchor="middle" data-fio={'fio:' + f.id}>{NATUREZAS[natDe(f)].marca}{f.rotulo}</text>}
                  </g>
                )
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
                <div key={n.id} data-no={k} style={estiloDoCard(k, { left: c.x, top: c.y, width: c.w, height: c.h })} className={'pn-nota pn-imagem' + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} tabIndex={0} role="button" aria-label={`Imagem de referência${n.titulo ? ': ' + n.titulo : ''}`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                  <img src={n.imagem} alt="" draggable={false} />
                  {n.titulo && <strong>{n.titulo}</strong>}
                  {lixo(k, 'Excluir a imagem')}
                  {editavel && <i className="pn-ancora" title="Arraste até um card para ligar" />}
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
              if (n.tipo === 'capitulo') {
                const i = infoCap(n)
                return (
                  <div key={n.id} data-no={k} style={estiloDoCard(k, { left: c.x, top: c.y, width: c.w, height: c.h })} className={'pn-nota pn-cap' + (i ? '' : ' sem-vinculo') + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado')} tabIndex={0} role="button" aria-label={i ? `${i.rotulo}: ${i.titulo}. ${medidaCap(i)}. Enter abre o capítulo no editor.` : 'Card de capítulo com vínculo indisponível: o capítulo foi excluído do manuscrito.'} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                    <small>{i ? i.rotulo : 'Capítulo'}</small>
                    <strong>{i ? i.titulo : 'Vínculo indisponível'}</strong>
                    <em>{i ? medidaCap(i) : 'O capítulo foi excluído do manuscrito.'}</em>
                    {n.texto && <p>{n.texto}</p>}
                    {lixo(k, 'Tirar do mural (o capítulo fica)')}
                    {editavel && <i className="pn-ancora" title="Arraste até outro item para ligar" />}
                    {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                  </div>
                )
              }
              return (
                <div key={n.id} data-no={k} style={estiloDoCard(k, { left: c.x, top: c.y, width: c.w, height: c.h, background: n.cor })} className={'pn-nota' + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (acha(k) ? '' : ' apagado') + (editando === n.id ? ' escrevendo' : '')} tabIndex={editando === n.id ? -1 : 0} role={editando === n.id ? undefined : 'button'} title={editavel ? 'Duplo clique para escrever no card' : undefined} aria-label={`Anotação: ${n.titulo}. ${n.texto}`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])} onDoubleClick={() => editavel && setEditando(n.id)}>
                  {editando === n.id
                    ? <div className="pn-edit" onPointerDown={e => e.stopPropagation()} onKeyDown={e => { e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); setEditando(null); quadro.current?.focus() } }}>
                        <input value={n.titulo} placeholder="Título" aria-label="Título da anotação" onChange={e => mudarNota(n.id, x => { x.titulo = e.target.value }, 'titulo')} />
                        <textarea value={n.texto} placeholder="Escreva aqui…" aria-label="Texto da anotação" autoFocus onFocus={e => e.currentTarget.setSelectionRange(e.currentTarget.value.length, e.currentTarget.value.length)} onChange={e => mudarNota(n.id, x => { x.texto = e.target.value }, 'texto')} />
                      </div>
                    : <><strong>{n.titulo}</strong><p>{n.texto}</p></>}
                  {lixo(k, 'Excluir a anotação')}
                  {editavel && <i className="pn-ancora" title="Arraste até um card para ligar" />}
                  {editavel && <i className="pn-canto" title="Arraste para mudar o tamanho" />}
                </div>
              )
            })}
            {ps.map(p => {
              const c = caixas.get('f:' + p.id)!, k = 'f:' + p.id, g = grau.get(p.id) ?? 0, papel = papelDe(p)
              return (
                <div key={p.id} data-no={k} style={estiloDoCard(k, { left: c.x, top: c.y, width: tc.w, height: tc.h })} className={'pn-card ' + tamCard + (sel.includes(k) ? ' sel' : '') + (ligar === k ? ' origem' : '') + (g >= 3 && g >= maior * 0.6 ? ' central' : '') + (acha(k) ? '' : ' apagado') + (ausentes.has(p.id) ? ' ausente' : '') + (p.tipo !== 'personagem' ? ' outra-gaveta gaveta-' + p.tipo : '')} tabIndex={0} role="button" title={ausentes.has(p.id) ? 'Ainda não foi citado até este capítulo' : 'A imagem abre a ficha; o corpo do card seleciona e move'} aria-label={`${UM_TIPO[p.tipo]}: ${p.nome}${papel ? ', ' + papel : ''}${ausentes.has(p.id) ? ', ainda não citado até este capítulo' : ''}. ${g} ${g === 1 ? 'vínculo' : 'vínculos'}. Enter abre a ficha.`} onFocus={() => !gesto.current && !sel.includes(k) && setSel([k])}>
                  {p.tipo !== 'personagem' && <svg className="pn-icone" viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={ICONE[p.tipo]} /></svg>}
                  <Retrato id={p.retratoId} nome={p.nome} tam={tc.foto} larg={tc.larg} />
                  <span><b>{p.nome}</b>{p.tipo !== 'personagem' && tamCard !== 'compacto' && <small className="pn-gaveta">{UM_TIPO[p.tipo]}</small>}{papel && tamCard !== 'compacto' && <small>{papel}</small>}{tamCard === 'expandido' && <small className="pn-ver">{g ? `${g} ${g === 1 ? 'vínculo' : 'vínculos'}` : 'Sem vínculos ainda'}</small>}</span>
                  {lixo(k, 'Tirar deste quadro')}
                  {editavel && <i className="pn-ancora" title="Arraste até outro card para criar um vínculo" />}
                </div>
              )
            })}
            {alfinetes.map(a => {
              const p = pontoVivo(a)
              if (!p) return null
              return <button key={a.id} type="button" data-alf={a.id} className={'pn-alfinete' + (alfSel === a.id ? ' sel' : '') + (a.em ? '' : ' solto')}
                style={{ left: p.x, top: p.y, '--cor': a.cor || CORES_ALFINETE[0] } as CSSProperties}
                title={a.em ? 'Alfinete do card: arraste para mudar de lugar' : 'Alfinete do mural: ponto de passagem dos barbantes'} aria-label="Alfinete" />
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
            {editavel && <button className={ferramenta === 'alfinete' ? 'ativo' : ''} aria-pressed={ferramenta === 'alfinete'} onClick={() => setFerramenta(f => (f === 'alfinete' ? 'cursor' : 'alfinete'))} title="Alfinete: espetar um ponto de conexão no card ou no mural (A)" aria-label="Alfinete: espetar um ponto de conexão"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="8" r="4" /><path d="M12 12v9" /></svg></button>}
            {editavel && <button className={ligar !== null ? 'ativo' : ''} aria-pressed={ligar !== null} onClick={() => setLigar(l => (l === null ? true : null))} title="Barbante: ligar dois cards ou dois alfinetes" aria-label="Barbante: ligar dois pontos do mural"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><circle cx="5.5" cy="6" r="2" /><circle cx="18.5" cy="18" r="2" /><path d="M7 7.5c6 1 4 6 10 9" /></svg></button>}
            {editavel && <button onClick={() => novaNota()} title="Anotação: criar uma nota direto no quadro" aria-label="Anotação: criar uma nota direto no quadro"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h14v11l-5 5H5Z" /><path d="M19 15h-5v5" /></svg></button>}
            {editavel && <button onClick={() => campoImagem.current?.click()} title="Imagem: pregar material visual no quadro" aria-label="Imagem: pregar material visual no quadro"><svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3.5" y="5" width="17" height="14" rx="2" /><circle cx="9" cy="10" r="1.6" /><path d="m4.5 17 4.5-5 3.5 3.5L16 12l3.5 4" /></svg></button>}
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
          ) : alfineteSel ? (
            <>
              <h4>Alfinete</h4>
              <p className="dica">{alfineteSel.em ? <>Espetado em <strong>{rotuloDaChave(alfineteSel.em)}</strong>: anda com o card.</> : 'Fincado na superfície do mural, como ponto de passagem dos barbantes.'}</p>
              <fieldset disabled={!editavel}>
                <div className="pn-cores" role="group" aria-label="Cor do alfinete">
                  {CORES_ALFINETE.map(c => <button key={c} className={(alfineteSel.cor || CORES_ALFINETE[0]) === c ? 'ativo' : ''} style={{ background: c }} aria-label={'Cor ' + c} aria-pressed={(alfineteSel.cor || CORES_ALFINETE[0]) === c} onClick={() => mudarAlf(alfineteSel.id, a => { a.cor = c })} />)}
                </div>
                <label>Puxar um barbante<select value="" onChange={e => { if (e.target.value) criarLigacao('a:' + alfineteSel.id, e.target.value) }}><option value="">Até…</option>{[...caixas.keys()].map(k => <option key={k} value={k}>{rotuloDaChave(k)}</option>)}{alfinetes.filter(a => a.id !== alfineteSel.id).map((a, i) => <option key={a.id} value={'a:' + a.id}>Alfinete {i + 1}</option>)}</select></label>
              </fieldset>
              {(dados?.fios ?? []).filter(f => pontas(f).includes('a:' + alfineteSel.id) || f.por?.includes(alfineteSel.id)).map(f => <p key={f.id} className="pn-item"><button className="link" onClick={() => { setFio('fio:' + f.id); setAlfSel(null) }}>↔ {f.rotulo || 'barbante sem nome'}</button></p>)}
              <p className="dica">Arraste o alfinete para mudá-lo de lugar; os barbantes acompanham.</p>
              {editavel && <p><button className="link perigo" onClick={() => tirarAlfinete(alfineteSel.id)}>Tirar este alfinete (Delete)</button></p>}
            </>
          ) : fioSel ? (() => {
            const [ka, kb] = pontas(fioSel), nat = natDe(fioSel)
            return (
              <>
                <h4>Conexão</h4>
                <p className="pn-pontas"><strong>{rotuloDaChave(ka)}</strong> — <strong>{rotuloDaChave(kb)}</strong></p>
                <fieldset disabled={!editavel}>
                  <label>O que liga<input autoFocus={!fioSel.rotulo} value={fioSel.rotulo ?? ''} placeholder="ex.: visitou?, encontrado em, conhece" onChange={e => mudarFioNota(fioSel.id, f => { f.rotulo = e.target.value }, 'rotulofio')} /></label>
                  <label>Natureza<select value={nat} onChange={e => mudarFioNota(fioSel.id, f => { f.natureza = e.target.value as Natureza })}>{ORDEM_NAT.map(n => <option key={n} value={n}>{dados?.legendas?.[n] || NATUREZAS[n].nome}</option>)}</select></label>
                  <p className="dica">{NATUREZAS[nat].dica}</p>
                  <label>Direção<select value={fioSel.direcao ?? 'sem'} onChange={e => mudarFioNota(fioSel.id, f => { f.direcao = e.target.value as FioPainel['direcao'] })}><option value="sem">— sem direção</option><option value="ida">→ de um para o outro</option><option value="dupla">↔ nos dois sentidos</option></select></label>
                  <button onClick={() => mudarFioNota(fioSel.id, f => { const [a, b] = pontas(f); f.de = b; f.para = a; delete f.nota; delete f.alvo })} title="Troca origem e destino">⇄ Inverter o sentido</button>
                  <label>Linha<select value={fioSel.traco ?? ''} onChange={e => mudarFioNota(fioSel.id, f => { f.traco = (e.target.value || undefined) as FioPainel['traco'] })}><option value="">Da natureza</option><option value="solida">Contínua</option><option value="tracejada">Tracejada</option><option value="pontilhada">Pontilhada</option></select></label>
                  <label>Feitio do barbante<select value={fioSel.feitio ?? 'reta'} onChange={e => mudarFioNota(fioSel.id, f => { f.feitio = e.target.value as FioPainel['feitio'] })}><option value="reta">Esticado</option><option value="curva">Curvado</option><option value="frouxa">Frouxo</option></select></label>
                  <label>Grossura<select value={String(fioSel.grossura ?? '')} onChange={e => mudarFioNota(fioSel.id, f => { f.grossura = Number(e.target.value) || undefined })}><option value="">Do modo</option>{[1, 2, 3, 4, 5].map(g => <option key={g} value={g}>{g === 1 ? 'Fino' : g === 5 ? 'Grosso' : String(g)}</option>)}</select></label>
                  {!!alfinetes.length && <label>Passar pelo alfinete<select value="" onChange={e => { const id = e.target.value; if (id) mudarFioNota(fioSel.id, f => { f.por = [...(f.por ?? []), id] }) }}><option value="">Escolha…</option>{alfinetes.filter(a => !fioSel.por?.includes(a.id) && !pontas(fioSel).includes('a:' + a.id)).map((a, i) => <option key={a.id} value={a.id}>Alfinete {i + 1}{a.em ? ' · em ' + rotuloDaChave(a.em) : ' · no mural'}</option>)}</select></label>}
                  {!!fioSel.por?.length && <p className="pn-passagens">{fioSel.por.map((id, i) => <button key={id} className="link" title="Tirar esta passagem" onClick={() => mudarFioNota(fioSel.id, f => { f.por = f.por?.filter(x => x !== id) })}>passa pelo alfinete {alfinetes.findIndex(a => a.id === id) + 1} ×</button>).reduce<React.ReactNode[]>((todos, b, i) => (i ? [...todos, ', ', b] : [b]), [])}</p>}
                  <div className="pn-cores" role="group" aria-label="Cor do fio">
                    <button className={'da-categoria' + (!fioSel.cor ? ' ativo' : '')} onClick={() => mudarFioNota(fioSel.id, f => { delete f.cor })}>Cor da natureza</button>
                    {CORES_FIO.map(c => <button key={c} className={fioSel.cor === c ? 'ativo' : ''} style={{ background: c }} aria-label={'Cor ' + c} aria-pressed={fioSel.cor === c} onClick={() => mudarFioNota(fioSel.id, f => { f.cor = c })} />)}
                  </div>
                </fieldset>
                <p className="dica">A conexão é arrumação do quadro: ela não muda o manuscrito nem cria fatos no Universo.</p>
                {editavel && <p><button className="link perigo" onClick={() => tirarFio(fio!)}>Excluir só esta conexão</button></p>}
              </>
            )
          })() : notaSel?.tipo === 'capitulo' ? (() => {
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
                {(dados?.fios ?? []).filter(f => pontas(f).includes('n:' + notaSel.id)).map(f => { const [a, b] = pontas(f); return <p key={f.id} className="pn-item"><button className="link" onClick={() => { setFio('fio:' + f.id); setSel([]) }}>↔ {rotuloDaChave(a === 'n:' + notaSel.id ? b : a)}{f.rotulo ? ` · ${f.rotulo}` : ''}</button> {editavel && <button className="icone" aria-label="Remover a ligação" title="Remover a ligação" onClick={() => tirarFio('fio:' + f.id)}>×</button>}</p> })}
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
              {(dados?.fios ?? []).filter(f => pontas(f).includes('n:' + notaSel.id)).map(f => { const [a, b] = pontas(f); return <p key={f.id} className="pn-item"><button className="link" onClick={() => { setFio('fio:' + f.id); setSel([]) }}>↔ {rotuloDaChave(a === 'n:' + notaSel.id ? b : a)}{f.rotulo ? ` · ${f.rotulo}` : ''}</button> {editavel && <button className="icone" aria-label="Remover a ligação" title="Remover a ligação" onClick={() => tirarFio('fio:' + f.id)}>×</button>}</p> })}
              {fisico('n:' + notaSel.id)}
              {editavel && <p><button onClick={() => duplicar()} title="Cria uma cópia ao lado (Ctrl+D)">Duplicar</button></p>}
              {editavel && <p><button className="link perigo" onClick={() => tirarNotas([notaSel.id])}>{notaSel.tipo === 'grupo' ? 'Excluir o grupo (o que está dentro fica)' : notaSel.tipo === 'imagem' ? 'Excluir a imagem' : 'Excluir a anotação'}</button></p>}
            </>
          ) : fichaSel ? (
            <>
              <h4>{fichaSel.nome}</h4>
              {fichaSel.tipo !== 'personagem' && <p className="pn-gaveta-lado">{UM_TIPO[fichaSel.tipo]} do Universo</p>}
              {papelDe(fichaSel) && <p className="dica">{papelDe(fichaSel)}</p>}
              <p><button onClick={() => setFichaAberta(fichaSel.id)}>Abrir a ficha</button>{editavel && <> <button onClick={() => tirarDoQuadro(fichaSel.id)} title="Sai só deste quadro: a ficha continua no Universo e nos outros quadros">Tirar deste quadro</button></>}</p>
              {editavel && <label>{fichaSel.tipo === 'personagem' ? 'Criar vínculo com' : 'Conectar a'}<select value="" onChange={e => e.target.value && criarLigacao('f:' + fichaSel.id, e.target.value)}><option value="">Escolha…</option>{ps.filter(p => p.id !== fichaSel.id).map(p => <option key={p.id} value={'f:' + p.id}>{p.nome}</option>)}{notas.filter(n => n.tipo !== 'grupo').map(n => <option key={n.id} value={'n:' + n.id}>{rotuloDaChave('n:' + n.id)}</option>)}</select></label>}
              {(dados?.fios ?? []).filter(f => pontas(f).includes('f:' + fichaSel.id)).map(f => { const [a, b] = pontas(f); return <p key={f.id} className="pn-item"><button className="link" onClick={() => { setFio('fio:' + f.id); setSel([]) }}>↔ {rotuloDaChave(a === 'f:' + fichaSel.id ? b : a)}{f.rotulo ? ` · ${f.rotulo}` : ''}</button> {editavel && <button className="icone" aria-label="Remover a conexão" title="Remover a conexão" onClick={() => tirarFio('fio:' + f.id)}>×</button>}</p> })}
              <p className="dica">Clique na imagem para abrir a ficha; o corpo do card move e seleciona. Tirar o card daqui não altera o cadastro nem os outros quadros.</p>
              {fisico('f:' + fichaSel.id)}
              <h5>Vínculos</h5>
              {!vivas(livro).some(r => r.a === fichaSel.id || r.b === fichaSel.id) && <p className="dica">Nenhum vínculo ainda.</p>}
              {vivas(livro).filter(r => r.a === fichaSel.id || r.b === fichaSel.id).map(r => <button key={r.id} className="pn-linha" onClick={() => selecionarFio(r)}><i style={{ background: corDe(r) }} />{nomeDe(r.a)} <em>{r.rotulo || CATEGORIAS[categoriaDe(r)].nome.toLowerCase()}</em> {nomeDe(r.b)}{estadoDe(r) === 'sugerida' && <small> (sugestão)</small>}</button>)}
              <p className="dica">Setas do teclado movem o card; Shift move mais.</p>
            </>
          ) : sel.length > 1 ? (
            <>
              <h4>{sel.length} itens selecionados</h4>
              <p className="dica">Arraste qualquer um deles para mover o grupo, ou use as setas do teclado. Shift + clique acrescenta ou tira itens da seleção.</p>
              {editavel && <p><button className="link perigo" onClick={() => excluirCards(sel)}>Tirar os {sel.length} do quadro (Delete)</button></p>}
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
                  </fieldset>
                  <p className="dica">Os personagens e os vínculos são os mesmos do livro; a arrumação, as anotações e os grupos são só deste quadro.</p>
                  {editavel && <p><button className="link perigo" onClick={excluirQuadro}>Excluir este quadro</button></p>}
                </>
              )}
              {editavel && !!foraDaqui.length && (
                <>
                  <h4>Fora deste quadro</h4>
                  <p className="dica">Saíram só daqui: continuam no Universo e nos outros quadros. Clique para trazer de volta.</p>
                  <div className="pn-fora">{foraDaqui.map(f => <button key={f.id} className="link" onClick={() => trazer(f.id)}>+ {f.nome}</button>)}</div>
                </>
              )}
              <h4>Superfície do mural</h4>
              <label>Fundo deste quadro<select disabled={!editavel} value={dados?.fundo ?? 'lousa'} onChange={e => gravar((_l, d) => { d.fundo = e.target.value as Fundo })}>{FUNDOS.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select></label>
              <p className="dica">Cada quadro guarda a sua superfície. Trocar o fundo não mexe em nada do que está pregado nele.</p>
              <h4>Tipos de conexão</h4>
              <div className="pn-legenda naturezas">
                {ORDEM_NAT.map(n => {
                  const q = (dados?.fios ?? []).filter(f => natDe(f) === n).length
                  return (
                    <span key={n} title={NATUREZAS[n].dica}>
                      <svg width="34" height="8" aria-hidden="true"><line x1="0" y1="4" x2="34" y2="4" stroke={NATUREZAS[n].cor} strokeWidth="2.5" strokeDasharray={NATUREZAS[n].traco || undefined} /></svg>
                      {editavel
                        ? <input className="pn-legenda-nome" value={dados?.legendas?.[n] ?? ''} placeholder={NATUREZAS[n].nome} aria-label={`Nome que você dá a: ${NATUREZAS[n].nome}`} onChange={e => gravar((_l, d) => { (d.legendas ??= {})[n] = e.target.value }, 'legenda' + n)} />
                        : <>{dados?.legendas?.[n] || NATUREZAS[n].nome}</>}
                      <small>{q}</small>
                    </span>
                  )
                })}
              </div>
              <p className="dica">As conexões ligam qualquer par de cards — personagem, lugar, objeto, capítulo ou anotação — e dizem o que você já confirmou, o que suspeita e o que ainda é pista. Elas ficam só no quadro: não mudam o manuscrito nem o Universo.</p>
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
              <p className="dica">O mural não tem beirada: arraste um card até a borda e o quadro cresce junto; <strong>Centralizar</strong> traz tudo de volta e <strong>⤢ Expandir</strong> dá a janela inteira ao quadro. Com o <strong>Cursor</strong>, clique para selecionar e arraste o fundo para selecionar vários itens. Para percorrer o mural, use a <strong>Mão</strong>, segure a barra de espaço ou gire a roda do mouse; Ctrl + roda aproxima e afasta. O botão direito abre um menu. {editavel && 'Para ligar dois personagens, arraste a bolinha da borda de um card até o outro, ou use “↗ Ligar”. '}Dois cliques em um card abrem a ficha.</p>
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
                      <span>{num ? `Capítulo ${num}` : semNumero(c)} · {c.titulo || 'Sem título'}</span>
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
      {itens && (() => {
        const noQuadro = new Set(ps.map(f => f.id)), t = semAcento(itens.busca.trim())
        const todasDoTipo = livro.fichas.filter(f => f.tipo === itens.tipo)
        const lista = todasDoTipo.filter(f => !t || semAcento(f.nome + ' ' + f.apelidos + ' ' + f.descricao).includes(t))
        const alternar = (id: string) => setItens(a => a && { ...a, marcados: a.marcados.includes(id) ? a.marcados.filter(x => x !== id) : [...a.marcados, id] })
        const um = UM_TIPO[itens.tipo].toLowerCase()
        return (
          <Modal titulo={`Adicionar ${TIPOS[itens.tipo].toLowerCase()} ao mural`} onClose={() => setItens(null)}>
            <input type="search" autoFocus value={itens.busca} placeholder={`Buscar ${um} pelo nome…`} aria-label={`Buscar ${um}`} onChange={e => setItens({ ...itens, busca: e.target.value })} />
            <p className="dica" role="status">{lista.length} de {todasDoTipo.length} {todasDoTipo.length === 1 ? um : TIPOS[itens.tipo].toLowerCase()}{quadroId ? ' · os cards entram no quadro aberto' : ''}</p>
            <ul className="pn-caps pn-itens">
              {lista.map(f => {
                const ja = noQuadro.has(f.id)
                return (
                  <li key={f.id}>
                    <label className={itens.marcados.includes(f.id) ? 'marcado' : ''}>
                      <input type="checkbox" disabled={ja} checked={ja || itens.marcados.includes(f.id)} onChange={() => alternar(f.id)} />
                      <Retrato id={f.retratoId} nome={f.nome} tam={38} />
                      <span>{f.nome}{f.descricao && <em>{f.descricao.slice(0, 80)}</em>}</span>
                      {ja && <small>já está no quadro</small>}
                    </label>
                  </li>
                )
              })}
              {!lista.length && (
                <li className="dica pn-vazia">
                  {todasDoTipo.length
                    ? <>Nenhum {um} com esse nome. {editavel && itens.busca.trim() && <button className="link" onClick={() => criarFicha(itens.tipo, itens.busca)}>Cadastrar “{itens.busca.trim()}” no Universo e trazer para o mural</button>}</>
                    : <>O Universo deste livro ainda não tem {TIPOS[itens.tipo].toLowerCase()}. {editavel && <>Escreva o nome acima e {itens.busca.trim() ? <button className="link" onClick={() => criarFicha(itens.tipo, itens.busca)}>cadastre “{itens.busca.trim()}” agora</button> : 'cadastre o primeiro aqui mesmo'}; ele entra na aba Universo e no quadro.</>}</>}
                </li>
              )}
            </ul>
            <div className="rodape">
              <button onClick={() => setItens(null)}>Cancelar</button>
              <button className="primario" disabled={!itens.marcados.length} onClick={() => adicionarFichas(itens.marcados)}>Adicionar ao mural ({itens.marcados.length})</button>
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

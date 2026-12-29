// As páginas do autor na tela de quem lê: as mesmas da prévia, na mesma proporção, com os comentários por fora. A página
// não é recomposta por causa da tela: só aumenta ou diminui. O destaque é uma camada por cima; o texto não é tocado.
import { memo, useCallback, useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react'
import { textoDoBloco } from './betaRegras'
import { desenharPagina } from './medir'
import type { ObraAberta } from './obraBeta'
import { geoDe } from './pagina'
import { antesDe, aparar, aVista, faixasDe, mapear, pontoDe, tamanhoDe, type BlocoVivo, type Ponto, type Trecho } from './textoDoDom'

export interface MarcaNaObra extends Trecho { id: string; cap: string; classe?: string }
export interface Escolha { cap: string; trecho: Trecho; lugar: { x: number; y: number } }
/** O que está na tela: cada capítulo à vista e quanto dele já passou; o último é o que está no alto. */
export interface NaTela { cap: string; bloco: number; fracao: number }
export interface MaoDasPaginas { ir(cap: string, bloco?: number, letra?: number): Promise<void>; medir(): NaTela[]; raiz: HTMLElement | null }

interface Janela { cap: string; el: HTMLElement; vivos: BlocoVivo[]; vista: { ini: Ponto; fim: Ponto } | null; paragrafos: { b: number; y: number; h: number }[] }
const janelas = new WeakMap<HTMLElement, Janela>()
interface Risco { id: string; x: number; y: number; w: number; h: number; classe: string }

/** O trecho escolhido nas páginas, no capítulo e nas letras do texto guardado. `misto` avisa que a seleção passou de um capítulo para outro. */
export function selecaoNasPaginas(raiz: HTMLElement | null): Escolha | 'misto' | null {
  const s = getSelection()
  if (!raiz || !s || s.isCollapsed || !s.rangeCount) return null
  const r = s.getRangeAt(0)
  if (!raiz.contains(r.commonAncestorContainer)) return null
  const partes: { j: Janela; a: Ponto; z: Ponto }[] = []
  for (const el of raiz.querySelectorAll<HTMLElement>('.previa-janela[data-capitulo]')) {
    const j = r.intersectsNode(el) ? janelas.get(el) : undefined
    if (!j?.vista) continue
    let a = el.contains(r.startContainer) ? pontoDe(j.vivos, r.startContainer, r.startOffset, 'ini') : j.vista.ini
    let z = el.contains(r.endContainer) ? pontoDe(j.vivos, r.endContainer, r.endOffset, 'fim') : j.vista.fim
    if (!a || !z) continue
    // atrás da janela está o capítulo inteiro: só vale o que se vê
    if (antesDe(a, j.vista.ini)) a = j.vista.ini
    if (antesDe(j.vista.fim, z)) z = j.vista.fim
    if (antesDe(a, z)) partes.push({ j, a, z })
  }
  if (!partes.length) return null
  const um = partes[0], outro = partes[partes.length - 1]
  if (um.j.cap !== outro.j.cap) return 'misto'
  const trecho = aparar(um.j.vivos.map(v => v.bloco), um.a, outro.z)
  if (!trecho) return null
  const c = um.j.vivos[um.a.b] && faixasDe(um.j.vivos[um.a.b], um.a.o, um.a.o + 1)[0]?.getBoundingClientRect()
  return { cap: um.j.cap, trecho, lugar: { x: c?.left ?? innerWidth / 2, y: c?.top ?? 100 } }
}

interface PropsDaFolha { obra: ObraAberta; p: number; k: number; perto: boolean; marcas: MarcaNaObra[]; vez: number; aoTocar?(ids: string[]): void; aoComentar?(cap: string, bloco: number): void; aoApontar?(cap: string, bloco: number): void; refazer(): void }
const Folha = memo(function Folha({ obra, p, k, perto, marcas, vez, aoTocar, aoComentar, aoApontar, refazer }: PropsDaFolha) {
  const g = geoDe(obra.pagina), vivo = useRef<HTMLDivElement>(null)
  const [js, setJs] = useState<Janela[]>([]), [erro, setErro] = useState(''), [sobre, setSobre] = useState('')
  useEffect(() => {
    if (!perto) {
      // a página em que começa uma seleção longa fica, mesmo fora da tela: sem ela a seleção se perderia
      const s = getSelection()
      if (s && !s.isCollapsed && vivo.current && s.containsNode(vivo.current, true)) return
      vivo.current?.replaceChildren(); setJs([]); return
    }
    let vale = true
    setErro('')
    obra.com(obra.capsDaPagina(p)).then(livro => {
      if (!vale || !vivo.current) return
      const el = desenharPagina(livro, obra.medida, p, false), novas: Janela[] = []
      vivo.current.replaceChildren(el)
      const o = el.getBoundingClientRect(), esc = o.width / g.W || 1
      for (const j of el.querySelectorAll<HTMLElement>('.previa-janela[data-capitulo]')) {
        const folha = j.querySelector('.ProseMirror')
        if (!folha) continue
        const r = j.getBoundingClientRect(), vivos = mapear(folha), vista = aVista(vivos, r.top, r.bottom), paragrafos: Janela['paragrafos'] = []
        if (vista) for (let b = vista.ini.b; b <= vista.fim.b; b++) {
          const rs = faixasDe(vivos[b], b === vista.ini.b ? vista.ini.o : 0, b === vista.fim.b ? vista.fim.o : tamanhoDe(vivos[b])).flatMap(f => [...f.getClientRects()])
          if (!rs.length) continue
          const y = Math.min(...rs.map(x => x.top)), z = Math.max(...rs.map(x => x.bottom))
          paragrafos.push({ b, y: (y - o.top) / esc, h: (z - y) / esc })
        }
        const x: Janela = { cap: j.dataset.capitulo!, el: j, vivos, vista, paragrafos }
        janelas.set(j, x); novas.push(x)
      }
      setJs(novas)
    }).catch(e => { if (vale) setErro((e as Error).message) })
    return () => { vale = false }
  }, [obra, p, perto, vez])

  // os riscos do marca-texto, na medida da página: o zoom os leva junto
  const riscos = useMemo(() => {
    const o = vivo.current?.getBoundingClientRect(), out: Risco[] = [], esc = o ? o.width / g.W : 1
    if (!o?.width) return out
    for (const j of js) for (const m of marcas) {
      if (m.cap !== j.cap || !j.vista) continue
      const a = antesDe({ b: m.bloco, o: m.ini }, j.vista.ini) ? j.vista.ini : { b: m.bloco, o: m.ini }, z = antesDe(j.vista.fim, { b: m.blocoFim, o: m.fim }) ? j.vista.fim : { b: m.blocoFim, o: m.fim }
      for (let b = a.b; b <= z.b && antesDe(a, z); b++) {
        const v = j.vivos[b]
        if (!v) break
        // o texto em arco não tem linha para riscar: marca-se o elemento inteiro
        const curva = v.fios[0]?.no.parentElement?.closest('.curvada')
        for (const r of curva ? [curva.getBoundingClientRect()] : faixasDe(v, b === a.b ? a.o : 0, b === z.b ? z.o : tamanhoDe(v)).flatMap(f => [...f.getClientRects()]))
          if (r.width > .5 && r.height) out.push({ id: m.id, x: (r.left - o.left) / esc, y: (r.top - o.top) / esc, w: r.width / esc, h: r.height / esc, classe: m.classe ?? '' })
      }
    }
    return out
  }, [js, marcas])
  /** Ao lado da página, onde cada comentário começa. Os que caem na mesma altura dividem um botão. */
  const bandeiras = useMemo(() => {
    const out: { y: number; ids: string[] }[] = []
    for (const j of js) for (const m of marcas) {
      const c = { b: m.bloco, o: m.ini }
      if (m.cap !== j.cap || m.classe === 'novo' || !j.vista || antesDe(c, j.vista.ini) || !antesDe(c, j.vista.fim)) continue
      const y = riscos.find(r => r.id === m.id)?.y
      if (y === undefined) continue
      const junto = out.find(b => Math.abs(b.y - y) * k < 30)
      if (junto) junto.ids.push(m.id); else out.push({ y, ids: [m.id] })
    }
    return out
  }, [js, marcas, riscos, k])

  const em = (e: { clientX: number; clientY: number }) => { const o = vivo.current!.getBoundingClientRect(); return { x: (e.clientX - o.left) / k, y: (e.clientY - o.top) / k } }
  const paragrafoEm = (y: number) => { for (const j of js) { const q = j.paragrafos.find(q => y >= q.y - 3 && y <= q.y + q.h + 3); if (q) return { cap: j.cap, b: q.b } } return null }
  const tocar = (e: React.MouseEvent) => {
    if (getSelection()?.isCollapsed === false) return
    const { x, y } = em(e), ids = [...new Set(riscos.filter(r => r.classe !== 'novo' && x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h).map(r => r.id))]
    if (ids.length) return aoTocar?.(ids)
    const q = paragrafoEm(y)
    if (q && (e.nativeEvent as PointerEvent).pointerType !== 'mouse') aoApontar?.(q.cap, q.b)
  }
  return (
    <div className="pg-fila" data-p={p} style={{ height: g.H * k }} onPointerMove={aoComentar && (e => { if (e.pointerType === 'mouse') { const q = paragrafoEm(em(e).y); setSobre(q ? q.cap + ':' + q.b : '') } })} onPointerLeave={() => setSobre('')}>
      <div className="pg-caixa" style={{ width: g.W * k, height: g.H * k }} onClick={tocar}>
        <div className="pg-escala" style={{ width: g.W, height: g.H, transform: `scale(${k})` }}>
          <div ref={vivo} className="pg-vivo" aria-hidden="true" />
          {!!riscos.length && <div className="pg-riscos" aria-hidden="true">{riscos.map((r, i) => <i key={i} className={r.classe} style={{ left: r.x, top: r.y, width: r.w, height: r.h }} />)}</div>}
        </div>
        {erro ? <div className="pg-aviso" role="alert"><p>{erro}</p><button onClick={refazer}>Tentar de novo</button></div> : perto && !js.length && !!obra.capsDaPagina(p).length && !vivo.current?.childElementCount && <div className="pg-aviso" role="status">Abrindo a página…</div>}
        {aoComentar && js.flatMap(j => j.paragrafos.map(q => <button key={j.cap + q.b} className={'pg-mais' + (sobre === j.cap + ':' + q.b ? ' perto' : '')} style={{ top: q.y * k }} title="Comentar este parágrafo" aria-label={`Comentar o parágrafo “${textoDoBloco(j.vivos[q.b].bloco).slice(0, 40)}”`} onClick={e => { e.stopPropagation(); aoComentar(j.cap, q.b) }}>+</button>))}
        {aoTocar && bandeiras.map(b => <button key={b.ids.join()} className={'pg-bandeira' + (b.ids.some(id => marcas.find(m => m.id === id)?.classe?.includes('aceso')) ? ' aceso' : '')} style={{ top: b.y * k }} aria-label={b.ids.length > 1 ? `Abrir ${b.ids.length} comentários deste ponto` : 'Abrir o comentário deste trecho'} onClick={e => { e.stopPropagation(); aoTocar(b.ids) }}>{b.ids.length}</button>)}
      </div>
    </div>
  )
})

const GAVETA = 'entretramas:beta:zoom'
type Zoom = 'auto' | 'largura' | number
const lerZoom = (): Zoom => { try { const v = localStorage.getItem(GAVETA); return v === 'largura' ? v : Number(v) >= .3 && Number(v) <= 4 ? Number(v) : 'auto' } catch { return 'auto' } }

export default function Paginas({ obra, marcas, mao, aoTocar, aoComentar, aoApontar, aoMudarCap, aoRolar, antes, depois, rotulo }: {
  obra: ObraAberta; marcas: MarcaNaObra[]; mao?: Ref<MaoDasPaginas>; aoTocar?(ids: string[]): void; aoComentar?(cap: string, bloco: number): void; aoApontar?(cap: string, bloco: number): void
  aoMudarCap?(cap: string): void; aoRolar?(): void; antes?: ReactNode; depois?: ReactNode; rotulo: string
}) {
  const g = geoDe(obra.pagina), rolo = useRef<HTMLDivElement>(null)
  const [largura, setLargura] = useState(0), [zoom, setZoom] = useState<Zoom>(lerZoom), [perto, setPerto] = useState<Set<number>>(() => new Set()), [vez, setVez] = useState(0), [aqui, setAqui] = useState(0)
  useLayoutEffect(() => {
    const r = rolo.current!, ler = () => setLargura(r.clientWidth), o = new ResizeObserver(ler)
    ler(); o.observe(r)
    return () => o.disconnect()
  }, [])
  const estreita = innerWidth <= 720, // a mesma medida do estilo: é a tela que não tem margem para os botões, e não o painel aberto
    cabe = Math.max(.2, (largura - (estreita ? 44 : 112)) / g.W)
  const k = !largura ? 0 : zoom === 'auto' ? Math.min(1.35, cabe) : zoom === 'largura' ? cabe : zoom
  const mudarZoom = (z: Zoom) => { setZoom(z); try { localStorage.setItem(GAVETA, String(z)) } catch { /* vale só para esta visita */ } }

  // só as páginas perto da tela existem de verdade; as outras guardam o lugar
  useEffect(() => {
    if (!k) return
    const o = new IntersectionObserver(es => setPerto(s => { const n = new Set(s); for (const e of es) { const p = Number((e.target as HTMLElement).dataset.p); if (e.isIntersecting) n.add(p); else n.delete(p) } return n }), { root: rolo.current, rootMargin: '900px 0px' })
    rolo.current!.querySelectorAll('.pg-fila').forEach(f => o.observe(f))
    return () => o.disconnect()
  }, [obra, !k])

  const filaDe = (p: number) => rolo.current?.querySelector<HTMLElement>(`.pg-fila[data-p="${p}"]`) ?? null
  /** a página no alto da tela e o ponto dela, em pontos da própria página: é o que se conserva quando o zoom muda */
  const alto = useRef<{ p: number; y: number }>({ p: 0, y: 0 })
  const lugar = useCallback(() => {
    const r = rolo.current
    if (!r || !k) return null
    const topo = r.getBoundingClientRect().top, fs = [...r.querySelectorAll<HTMLElement>('.pg-fila')]
    // as filas têm todas a mesma altura: a busca pode saltar pela metade
    let lo = 0, hi = fs.length - 1
    while (lo < hi) { const m = (lo + hi) >> 1; if (fs[m].getBoundingClientRect().bottom > topo + 24) hi = m; else lo = m + 1 }
    return { i: lo, y: (topo - (fs[lo]?.getBoundingClientRect().top ?? topo)) / k, alturaTela: r.clientHeight / k }
  }, [k])
  const medir = useCallback((): NaTela[] => {
    const l = lugar()
    if (!l) return []
    const base = (() => { // até onde a tela já mostrou, contado em páginas
      let i = l.i, y = l.y + l.alturaTela
      while (y > g.H + 28 / k && i < obra.paginas.length - 1) { y -= g.H + 28 / k; i++ }
      return obra.paginas[i] + Math.min(1, Math.max(0, y / g.H))
    })()
    const pTopo = obra.paginas[l.i], out: NaTela[] = []
    for (const m of obra.medidas) {
      if (m.pagina + m.paginas <= pTopo || m.pagina > base) continue
      out.push({ cap: m.id, bloco: 0, fracao: Math.min(1, Math.max(0, Math.round((base - m.pagina) / m.paginas * 1000) / 1000)) })
    }
    // o que está no alto da tela: o parágrafo mais baixo que já começou acima da borda
    const f = filaDe(pTopo)
    for (const el of f?.querySelectorAll<HTMLElement>('.previa-janela[data-capitulo]') ?? []) {
      const j = janelas.get(el), q = j?.paragrafos.find(q => q.y + q.h > l.y + 20)
      const i = j && q ? out.findIndex(x => x.cap === j.cap) : -1
      if (i >= 0) { out.push({ ...out.splice(i, 1)[0], bloco: q!.b }); break }
    }
    return out
  }, [obra, lugar, k])

  const guardado = useRef('')
  const rolou = useCallback(() => {
    const l = lugar()
    if (!l) return
    alto.current = { p: obra.paginas[l.i], y: l.y }; setAqui(l.i)
    const pTopo = obra.paginas[l.i], meio = l.y + l.alturaTela * .35 > g.H ? pTopo + 1 : pTopo
    const m = [...obra.medidas].reverse().find(m => m.pagina <= meio)
    if (m && m.id !== guardado.current) { guardado.current = m.id; aoMudarCap?.(m.id) }
    aoRolar?.()
  }, [obra, lugar, aoMudarCap, aoRolar])
  useEffect(() => {
    const r = rolo.current!
    let q = 0
    const f = () => { cancelAnimationFrame(q); q = requestAnimationFrame(rolou) }
    r.addEventListener('scroll', f, { passive: true })
    return () => { cancelAnimationFrame(q); r.removeEventListener('scroll', f) }
  }, [rolou])
  const rolarPara = (p: number, y: number) => { const r = rolo.current, f = filaDe(p); if (r && f) r.scrollTop += f.getBoundingClientRect().top - r.getBoundingClientRect().top + y }
  // o zoom e a largura mudam o tamanho das páginas, não o lugar da leitura
  useLayoutEffect(() => { if (k && alto.current.p) rolarPara(alto.current.p, alto.current.y * k) }, [k])

  const ir = useCallback(async (cap: string, bloco = 0, letra = 0) => {
    const o = await obra.ondeEsta(cap, bloco, letra)
    if (!o) return
    const r = rolo.current
    rolarPara(o.pagina, bloco || letra ? o.y * k - Math.min(160, (r?.clientHeight ?? 600) * .22) : -14)
    rolou()
  }, [obra, k, rolou])
  // o primeiro pedido pode chegar antes de a tela ter medida
  const espera = useRef<[string, number, number] | null>(null)
  useEffect(() => { if (k && espera.current) { const e = espera.current; espera.current = null; void ir(...e).catch(() => {}) } }, [k, ir])
  useImperativeHandle(mao, () => ({ ir: async (c, b = 0, l = 0) => { if (!k) espera.current = [c, b, l]; else await ir(c, b, l) }, medir, get raiz() { return rolo.current } }), [k, ir, medir])

  const refazer = useCallback(() => setVez(v => v + 1), [])
  const passar = (d: number) => { const p = obra.paginas[Math.min(obra.paginas.length - 1, Math.max(0, aqui + d))]; rolarPara(p, -14) }
  const ajustar = (f: number) => mudarZoom(Math.min(4, Math.max(.3, Math.round(k * f * 20) / 20)))
  // cada folha recebe só as marcas dos seus capítulos: um comentário novo não redesenha o livro
  const vazias = useMemo((): MarcaNaObra[] => [], [])
  const porPagina = useMemo(() => new Map(obra.paginas.map(p => { const caps = obra.capsDaPagina(p), ms = marcas.filter(m => caps.includes(m.cap)); return [p, ms.length ? ms : vazias] })), [obra, marcas])
  return (
    <div className="pg-quadro">
      <div className="pg-rolo" ref={rolo} tabIndex={0} role="region" aria-label={rotulo}>
        {antes}
        {!!k && <div className="pg-livro" style={{ minWidth: g.W * k + (estreita ? 44 : 112) }}>{obra.paginas.map(p => <Folha key={p} p={p} perto={perto.has(p)} marcas={porPagina.get(p)!} {...{ obra, k, vez, aoTocar, aoComentar, aoApontar, refazer }} />)}</div>}
        {depois}
      </div>
      <div className="pg-barra" role="group" aria-label="Páginas e tamanho">
        <button aria-label="Página anterior" title="Página anterior" disabled={aqui <= 0} onClick={() => passar(-1)}>‹</button>
        <span>{aqui + 1} de {obra.paginas.length}</span>
        <button aria-label="Próxima página" title="Próxima página" disabled={aqui >= obra.paginas.length - 1} onClick={() => passar(1)}>›</button>
        <i />
        <button aria-label="Diminuir a página" title="Diminuir" onClick={() => ajustar(1 / 1.15)}>−</button>
        <span>{Math.round(k * 100)}%</span>
        <button aria-label="Aumentar a página" title="Aumentar" onClick={() => ajustar(1.15)}>+</button>
        <button aria-pressed={zoom === 'largura'} title="A página ocupa a largura da tela" onClick={() => mudarZoom(zoom === 'largura' ? 'auto' : 'largura')}>Ajustar</button>
      </div>
    </div>
  )
}

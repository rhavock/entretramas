import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import type { Livro, Mapa } from './types'
import { uid, useApp } from './store'
import { arquivoSeguro, baixar, confirmar } from './ui'

type Ponto = [number, number]
type Ferramenta = 'mover' | 'terra' | 'rio' | 'estrada' | 'simbolo' | 'texto'
type Sel = { tipo: 'terra' | 'rio' | 'estrada' | 'simbolo' | 'texto'; id: string } | null

const W = 1600, H = 1100
/** Símbolos de mapa, desenhados em uma caixa de 40 × 40 centrada na origem. O conteúdo é fixo (não vem do autor). */
const SIMBOLOS: Record<string, { nome: string; svg: string; cor: string }> = {
  cidade: { nome: 'Cidade', cor: '#d9b98a', svg: '<path d="M-16 12V0l6-6 6 6v12Z M-4 12V-6l7-8 7 8v18Z M10 12V2l4-4 4 4v10Z"/><path d="M-19 12H20" fill="none"/>' },
  vila: { nome: 'Vila', cor: '#d9b98a', svg: '<path d="M-9 10V-1l9-9 9 9v11Z"/><path d="M-3 10V3h6v7" fill="none"/>' },
  castelo: { nome: 'Castelo', cor: '#c9c2b4', svg: '<path d="M-14 12V-8h3v3h3v-3h3v3h4v-9h3v3h3v-3h3v24Z"/><path d="M-4 12V5a3 3 0 0 1 6 0V12" fill="none"/>' },
  torre: { nome: 'Torre', cor: '#c9c2b4', svg: '<path d="M-5 12V-8H-7V-13H-4V-10H-1.5V-13H1.5V-10H4V-13H7V-8H5V12Z"/><path d="M-1.5 12V6H1.5V12" fill="none"/>' },
  montanha: { nome: 'Montanhas', cor: '#b9ad9a', svg: '<path d="M-20 12L-6 -12L2 0L7 -7L20 12Z"/><path d="M-6 -12L-3 0L-7 5 M7 -7L9 2" fill="none"/>' },
  colinas: { nome: 'Colinas', cor: '#c7cf9a', svg: '<path d="M-20 10Q-12 -6 -3 10Z M-6 10Q3 -10 13 10Z M8 10Q14 0 20 10Z"/>' },
  floresta: { nome: 'Floresta', cor: '#8fae6b', svg: '<path d="M-10 12V5M2 12V3M13 12V6" fill="none"/><ellipse cx="-10" cy="-2" rx="6" ry="7"/><ellipse cx="2" cy="-5" rx="7" ry="8"/><ellipse cx="13" cy="0" rx="5" ry="6"/>' },
  pinheiros: { nome: 'Pinheiros', cor: '#6f9463', svg: '<path d="M-8 12V8M8 12V9" fill="none"/><path d="M-14 8L-8 -10L-2 8Z M3 9L8 -5L13 9Z"/>' },
  porto: { nome: 'Porto', cor: '#9fc3d6', svg: '<circle cx="0" cy="-10" r="3"/><path d="M0 -7V12 M-7 -2H7 M-11 4Q-10 12 0 12Q10 12 11 4" fill="none"/>' },
  ruina: { nome: 'Ruínas', cor: '#c9c2b4', svg: '<path d="M-12 12V-6L-6 -10V12 M4 12V-2 M10 12V2 M-16 12H16" fill="none"/>' },
  caverna: { nome: 'Caverna', cor: '#a8998a', svg: '<path d="M-14 12Q-14 -10 0 -10Q14 -10 14 12Z"/><path d="M-6 12Q-6 0 0 0Q6 0 6 12Z" fill="#3a2f28"/>' },
  acampamento: { nome: 'Acampamento', cor: '#e0c9a0', svg: '<path d="M-12 12L0 -10L12 12Z"/><path d="M0 -10V-14 M-3 12L0 2L3 12" fill="none"/>' },
  marco: { nome: 'Marco (X)', cor: '#b8402e', svg: '<path d="M-7 -7L7 7 M7 -7L-7 7" fill="none" stroke-width="3"/>' },
}
const ESTILOS = {
  pena: { nome: 'À pena', mar: '#efe3c8', terra: '#f7eeda', tinta: '#3a2f28', costa: '#3a2f28', rio: '#3a2f28', estrada: '#6b5a4a', agua: '#4a5a66' },
  colorido: { nome: 'Colorido', mar: '#bcd9e6', terra: '#d5e2ae', tinta: '#3a2f28', costa: '#6c8f9e', rio: '#4f8fb3', estrada: '#8a5a2b', agua: '#2f6f8f' },
}

const novoMapa = (nome: string): Mapa => ({ id: uid(), nome, estilo: 'pena', rosa: true, terras: [], rios: [], estradas: [], simbolos: [], textos: [] })
/** Traço à mão livre suavizado: passa pelos pontos médios, com cada ponto como controle. */
function caminho(p: Ponto[], fechado: boolean) {
  if (p.length < 2) return ''
  const m = (a: Ponto, b: Ponto) => `${((a[0] + b[0]) / 2).toFixed(1)} ${((a[1] + b[1]) / 2).toFixed(1)}`
  if (!fechado) return `M${p[0][0]} ${p[0][1]}` + p.slice(1, -1).map((q, i) => `Q${q[0]} ${q[1]} ${m(q, p[i + 2])}`).join('') + `L${p[p.length - 1][0]} ${p[p.length - 1][1]}`
  return `M${m(p[p.length - 1], p[0])}` + p.map((q, i) => `Q${q[0]} ${q[1]} ${m(q, p[(i + 1) % p.length])}`).join('') + 'Z'
}

/** Regras @font-face da fonte dos rótulos com os arquivos embutidos, para o PNG sair com a mesma letra da tela. */
async function fontesEmbutidas(familia: string) {
  const regras: CSSFontFaceRule[] = []
  for (const folha of document.styleSheets) {
    let lista: CSSRuleList
    try { lista = folha.cssRules } catch { continue }
    for (const r of lista) if (r instanceof CSSFontFaceRule && r.style.getPropertyValue('font-family').includes(familia) && /^(500|600)$/.test(r.style.getPropertyValue('font-weight')) && /^U\+0{0,3}0-(?:00)?FF|^U\+0?100-/i.test(r.style.getPropertyValue('unicode-range').trim())) regras.push(r)
  }
  const partes = await Promise.all(regras.map(async r => {
    const url = r.style.getPropertyValue('src').match(/url\(["']?([^"')]+\.woff2)["']?\)/)?.[1]
    if (!url) return ''
    try {
      const bytes = new Uint8Array(await (await fetch(new URL(url, r.parentStyleSheet?.href ?? location.href))).arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return `@font-face{font-family:"${familia}";font-style:${r.style.getPropertyValue('font-style')};font-weight:${r.style.getPropertyValue('font-weight')};src:url(data:font/woff2;base64,${btoa(bin)}) format("woff2");unicode-range:${r.style.getPropertyValue('unicode-range')}}`
    } catch { return '' }
  }))
  return partes.join('')
}

export default function Mapas({ livro, editavel, abrirFicha }: { livro: Livro; editavel: boolean; abrirFicha(id: string): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const mapas = livro.mapas ?? []
  const [atual, setAtual] = useState<string | null>(mapas[0]?.id ?? null)
  const mapa = mapas.find(m => m.id === atual) ?? mapas[0]
  const [ferr, setFerr] = useState<Ferramenta>('mover')
  const [simbolo, setSimbolo] = useState('cidade')
  const [sel, setSel] = useState<Sel>(null)
  const [traco, setTraco] = useState<Ponto[] | null>(null)
  const [arrasto, setArrasto] = useState<{ de: Ponto; dx: number; dy: number } | null>(null)
  const [historia, setHistoria] = useState<Mapa[]>([])
  const [msg, setMsg] = useState('')
  const svg = useRef<SVGSVGElement>(null)
  const est = ESTILOS[mapa?.estilo ?? 'pena']

  /** Altera o mapa aberto, guardando o estado anterior para o Desfazer. */
  const mudar = (fn: (m: Mapa) => void, guardar = true) => {
    if (!mapa) return
    if (guardar) setHistoria(h => [...h.slice(-40), structuredClone(mapa)])
    editarLivro(livro.id, l => { const m = l.mapas?.find(x => x.id === mapa.id); if (m) fn(m) })
  }
  const desfazer = () => { const ant = historia[historia.length - 1]; if (!ant) return; setHistoria(h => h.slice(0, -1)); setSel(null); editarLivro(livro.id, l => { l.mapas = l.mapas?.map(m => (m.id === ant.id ? ant : m)) }) }
  const criar = () => { const m = novoMapa(mapas.length ? `Mapa ${mapas.length + 1}` : 'Mapa do mundo'); editarLivro(livro.id, l => { l.mapas = [...(l.mapas ?? []), m] }); setAtual(m.id); setHistoria([]); setSel(null) }
  const apagarSel = () => {
    if (!sel) return
    mudar(m => {
      if (sel.tipo === 'simbolo') m.simbolos = m.simbolos.filter(x => x.id !== sel.id)
      else if (sel.tipo === 'texto') m.textos = m.textos.filter(x => x.id !== sel.id)
      else { const k = sel.tipo === 'terra' ? 'terras' : sel.tipo === 'rio' ? 'rios' : 'estradas'; m[k] = m[k].filter(x => x.id !== sel.id) }
    })
    setSel(null)
  }
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel && editavel) { e.preventDefault(); apagarSel() }
      if (e.key.toLowerCase() === 'z' && (e.ctrlKey || e.metaKey) && editavel) { e.preventDefault(); desfazer() }
      if (e.key === 'Escape') { setTraco(null); setSel(null); setFerr('mover') }
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  })

  const ponto = (e: PE): Ponto => {
    const m = svg.current!.getScreenCTM()!.inverse()
    return [Math.round(e.clientX * m.a + e.clientY * m.c + m.e), Math.round(e.clientX * m.b + e.clientY * m.d + m.f)]
  }
  const capturar = (e: PE) => { try { svg.current!.setPointerCapture(e.pointerId) } catch { /* ponteiro que o navegador não deixa capturar: o traço segue enquanto estiver sobre o mapa */ } }
  function aoBaixar(e: PE<SVGSVGElement>) {
    if (!editavel || !mapa || e.button !== 0) return
    const p = ponto(e)
    if (ferr === 'terra' || ferr === 'rio' || ferr === 'estrada') { capturar(e); setTraco([p]); setSel(null); return }
    if (ferr === 'simbolo') {
      const id = uid()
      mudar(m => { m.simbolos.push({ id, tipo: simbolo, x: p[0], y: p[1], rotulo: '', tam: 1.4 }) })
      setSel({ tipo: 'simbolo', id })
      return
    }
    if (ferr === 'texto') {
      const id = uid()
      mudar(m => { m.textos.push({ id, x: p[0], y: p[1], texto: 'Nome da região', tam: 34, agua: false }) })
      setSel({ tipo: 'texto', id })
      setFerr('mover')
      return
    }
    // mover: o que está sob o ponteiro fica selecionado e pode ser arrastado
    const alvo = (e.target as Element).closest<SVGElement>('[data-id]')
    if (!alvo) return setSel(null)
    setSel({ tipo: alvo.dataset.tipo as NonNullable<Sel>['tipo'], id: alvo.dataset.id! })
    capturar(e)
    setArrasto({ de: p, dx: 0, dy: 0 })
  }
  function aoMover(e: PE<SVGSVGElement>) {
    if (traco) { const p = ponto(e), u = traco[traco.length - 1]; if (Math.hypot(p[0] - u[0], p[1] - u[1]) >= 9) setTraco([...traco, p]) }
    else if (arrasto) { const p = ponto(e); setArrasto({ ...arrasto, dx: p[0] - arrasto.de[0], dy: p[1] - arrasto.de[1] }) }
  }
  function aoSoltar() {
    if (traco) {
      const pts = traco
      setTraco(null)
      if (ferr === 'terra' ? pts.length >= 6 : pts.length >= 3) {
        const id = uid()
        mudar(m => { m[ferr === 'terra' ? 'terras' : ferr === 'rio' ? 'rios' : 'estradas'].push({ id, pontos: pts }) })
      }
    } else if (arrasto && sel) {
      const { dx, dy } = arrasto
      setArrasto(null)
      if (Math.hypot(dx, dy) < 3) return
      mudar(m => {
        if (sel.tipo === 'simbolo') { const s = m.simbolos.find(x => x.id === sel.id); if (s) { s.x += dx; s.y += dy } }
        else if (sel.tipo === 'texto') { const t = m.textos.find(x => x.id === sel.id); if (t) { t.x += dx; t.y += dy } }
        else { const f = m[sel.tipo === 'terra' ? 'terras' : sel.tipo === 'rio' ? 'rios' : 'estradas'].find(x => x.id === sel.id); if (f) f.pontos = f.pontos.map(([x, y]) => [x + dx, y + dy]) }
      })
    }
  }
  /** deslocamento visual do item que está sendo arrastado */
  const desl = (tipo: string, id: string) => (arrasto && sel?.tipo === tipo && sel.id === id ? `translate(${arrasto.dx} ${arrasto.dy})` : undefined)

  async function exportar() {
    if (!svg.current || !mapa) return
    setMsg('Gerando a imagem…')
    try {
      const copia = svg.current.cloneNode(true) as SVGSVGElement
      copia.querySelectorAll('[data-ui]').forEach(n => n.remove())
      copia.setAttribute('width', String(W))
      copia.setAttribute('height', String(H))
      const estilo = document.createElementNS('http://www.w3.org/2000/svg', 'style')
      estilo.textContent = await fontesEmbutidas('Cormorant Garamond')
      copia.prepend(estilo)
      const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(copia)], { type: 'image/svg+xml' }))
      const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('o navegador não conseguiu desenhar o mapa')); i.src = url })
      const k = 3, cv = document.createElement('canvas')
      cv.width = W * k
      cv.height = H * k
      cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
      URL.revokeObjectURL(url)
      baixar(await new Promise<Blob>(ok => cv.toBlob(b => ok(b!), 'image/png')), `${arquivoSeguro(livro.titulo)}_${arquivoSeguro(mapa.nome)}.png`)
      setMsg(`Mapa exportado em PNG de ${(W * k).toLocaleString('pt-BR')} × ${(H * k).toLocaleString('pt-BR')} px.`)
    } catch (e) { setMsg('Falha ao exportar: ' + (e as Error).message) }
  }

  const simSel = sel?.tipo === 'simbolo' ? mapa?.simbolos.find(s => s.id === sel.id) : undefined
  const txtSel = sel?.tipo === 'texto' ? mapa?.textos.find(t => t.id === sel.id) : undefined
  const fonte = '"Cormorant Garamond", Georgia, serif'

  return (
    <div className="universo mapas">
      <aside className="capitulos">
        <h4>Mapas {editavel && <button className="mini-mais" onClick={criar} title="Novo mapa">+</button>}</h4>
        <ol>{mapas.map(m => <li key={m.id} className={m.id === mapa?.id ? 'ativo' : ''}><button className="nome" onClick={() => { setAtual(m.id); setSel(null); setHistoria([]) }}>{m.nome || 'Sem nome'}</button></li>)}</ol>
        {mapa && (
          <div className="mapa-painel">
            {simSel && (
              <>
                <h4>Símbolo</h4>
                <label>Tipo<select value={simSel.tipo} disabled={!editavel} onChange={e => mudar(m => { m.simbolos.find(s => s.id === simSel.id)!.tipo = e.target.value })}>{Object.entries(SIMBOLOS).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}</select></label>
                <label>Ficha ligada
                  <select value={simSel.fichaId ?? ''} disabled={!editavel} onChange={e => mudar(m => { const s = m.simbolos.find(x => x.id === simSel.id)!; s.fichaId = e.target.value || undefined; const f = livro.fichas.find(x => x.id === s.fichaId); if (f && !s.rotulo.trim()) s.rotulo = f.nome })}>
                    <option value="">Nenhuma</option>
                    {(['lugar', 'objeto', 'personagem'] as const).map(t => <optgroup key={t} label={t === 'lugar' ? 'Lugares' : t === 'objeto' ? 'Objetos' : 'Personagens'}>{livro.fichas.filter(f => f.tipo === t).map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</optgroup>)}
                  </select>
                </label>
                <label>Nome no mapa<input value={simSel.rotulo} disabled={!editavel} placeholder="Sem rótulo" onChange={e => mudar(m => { m.simbolos.find(s => s.id === simSel.id)!.rotulo = e.target.value }, false)} /></label>
                <label>Tamanho<input type="range" min={0.6} max={3} step={0.1} value={simSel.tam} disabled={!editavel} onChange={e => mudar(m => { m.simbolos.find(s => s.id === simSel.id)!.tam = Number(e.target.value) }, false)} /></label>
                {simSel.fichaId && livro.fichas.some(f => f.id === simSel.fichaId) && <button className="link" onClick={() => abrirFicha(simSel.fichaId!)}>Abrir a ficha →</button>}
              </>
            )}
            {txtSel && (
              <>
                <h4>Texto</h4>
                <label>Texto<input value={txtSel.texto} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.texto = e.target.value }, false)} /></label>
                <label>Tamanho<input type="range" min={16} max={90} step={2} value={txtSel.tam} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.tam = Number(e.target.value) }, false)} /></label>
                <label className="check"><input type="checkbox" checked={txtSel.agua} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.agua = e.target.checked })} /> Nome de mar, lago ou rio (itálico)</label>
              </>
            )}
            {sel && editavel && <button className="link perigo" onClick={apagarSel}>Apagar o item selecionado</button>}
            {!sel && (
              <>
                <h4>Este mapa</h4>
                <label>Nome<input value={mapa.nome} disabled={!editavel} onChange={e => mudar(m => { m.nome = e.target.value }, false)} /></label>
                <label>Estilo<select value={mapa.estilo} disabled={!editavel} onChange={e => mudar(m => { m.estilo = e.target.value as Mapa['estilo'] })}>{Object.entries(ESTILOS).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={mapa.rosa} disabled={!editavel} onChange={e => mudar(m => { m.rosa = e.target.checked })} /> Rosa dos ventos e título</label>
                {editavel && <button className="link perigo" onClick={async () => { if (await confirmar(`Excluir o mapa “${mapa.nome}”? Isso não pode ser desfeito.`)) { editarLivro(livro.id, l => { l.mapas = l.mapas?.filter(m => m.id !== mapa.id) }); setAtual(null); setSel(null) } }}>Excluir este mapa</button>}
              </>
            )}
          </div>
        )}
      </aside>
      <div className="conteudo mapa-area">
        {!mapa ? (
          <div className="mapa-vazio">
            <h2>Mapas</h2>
            <p className="dica">Desenhe o mundo da sua história: contorne as terras à mão livre, trace rios e estradas, marque cidades, castelos e florestas e ligue cada símbolo à ficha do lugar.</p>
            {editavel && <button className="primario" onClick={criar}>Criar o primeiro mapa</button>}
          </div>
        ) : (
          <>
            <div className="mapa-barra">
              {editavel && (
                <>
                  <div className="capa-modelos">
                    {([['mover', 'Selecionar', 'Clique em um item para selecionar; arraste para mover'], ['terra', 'Terra', 'Contorne um continente ou ilha à mão livre; o contorno se fecha sozinho'], ['rio', 'Rio', 'Trace o curso do rio'], ['estrada', 'Estrada', 'Trace uma estrada ou rota'], ['simbolo', 'Símbolo', 'Clique no mapa para colocar o símbolo escolhido'], ['texto', 'Texto', 'Clique no mapa para escrever o nome de uma região ou mar']] as const).map(([k, n, t]) => <button key={k} className={ferr === k ? 'ativo' : ''} aria-pressed={ferr === k} title={t} onClick={() => { setFerr(k); setTraco(null) }}>{n}</button>)}
                  </div>
                  {ferr === 'simbolo' && <select value={simbolo} aria-label="Símbolo a colocar" onChange={e => setSimbolo(e.target.value)}>{Object.entries(SIMBOLOS).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}</select>}
                  <button onClick={desfazer} disabled={!historia.length} title="Desfazer (Ctrl+Z)">↶ Desfazer</button>
                </>
              )}
              <span className="direita"><button className="primario" onClick={exportar}>Exportar PNG em alta resolução</button></span>
            </div>
            {msg && <div className="aviso">{msg}</div>}
            <svg ref={svg} className={'mapa-tela ' + ferr} viewBox={`0 0 ${W} ${H}`} xmlns="http://www.w3.org/2000/svg" onPointerDown={aoBaixar} onPointerMove={aoMover} onPointerUp={aoSoltar} onPointerCancel={aoSoltar}>
              <rect width={W} height={H} fill={est.mar} />
              {mapa.estilo === 'pena' && <g stroke={est.tinta} strokeWidth="1" opacity=".13">{Array.from({ length: 27 }, (_, i) => <path key={i} d={`M0 ${40 + i * 40}H${W}`} strokeDasharray="14 22" strokeDashoffset={i * 9} />)}</g>}
              {/* costa: um halo em volta das terras, depois as terras por cima */}
              <g fill="none" stroke={est.costa} strokeLinejoin="round">
                {mapa.terras.map(t => <g key={t.id} transform={desl('terra', t.id)}><path d={caminho(t.pontos, true)} strokeWidth="26" opacity=".1" /><path d={caminho(t.pontos, true)} strokeWidth="13" opacity=".16" /></g>)}
              </g>
              {mapa.terras.map(t => <path key={t.id} data-tipo="terra" data-id={t.id} transform={desl('terra', t.id)} d={caminho(t.pontos, true)} fill={est.terra} stroke={est.tinta} strokeWidth="2.6" strokeLinejoin="round" />)}
              {mapa.rios.map(r => <g key={r.id} data-tipo="rio" data-id={r.id} transform={desl('rio', r.id)}><path d={caminho(r.pontos, false)} fill="none" stroke="transparent" strokeWidth="18" /><path d={caminho(r.pontos, false)} fill="none" stroke={est.rio} strokeWidth={mapa.estilo === 'pena' ? 2.2 : 4} strokeLinecap="round" /></g>)}
              {mapa.estradas.map(r => <g key={r.id} data-tipo="estrada" data-id={r.id} transform={desl('estrada', r.id)}><path d={caminho(r.pontos, false)} fill="none" stroke="transparent" strokeWidth="18" /><path d={caminho(r.pontos, false)} fill="none" stroke={est.estrada} strokeWidth="2.4" strokeDasharray="9 7" strokeLinecap="round" /></g>)}
              {mapa.simbolos.map(s => {
                const def = SIMBOLOS[s.tipo] ?? SIMBOLOS.marco
                return (
                  <g key={s.id} data-tipo="simbolo" data-id={s.id} transform={`${desl('simbolo', s.id) ?? ''} translate(${s.x} ${s.y})`}>
                    <rect x={-22 * s.tam} y={-22 * s.tam} width={44 * s.tam} height={44 * s.tam} fill="transparent" />
                    <g transform={`scale(${s.tam * 1.25})`} fill={mapa.estilo === 'pena' ? est.terra : def.cor} stroke={s.tipo === 'marco' ? def.cor : est.tinta} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" dangerouslySetInnerHTML={{ __html: def.svg }} />
                    {s.rotulo.trim() && <text y={24 * s.tam * 1.25 + 14} textAnchor="middle" fontFamily={fonte} fontWeight="600" fontSize={Math.round(17 + s.tam * 5)} fill={est.tinta} stroke="#fffaf0" strokeOpacity=".7" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">{s.rotulo}</text>}
                  </g>
                )
              })}
              {mapa.textos.map(t => <text key={t.id} data-tipo="texto" data-id={t.id} transform={desl('texto', t.id)} x={t.x} y={t.y} textAnchor="middle" fontFamily={fonte} fontWeight={t.agua ? 500 : 600} fontStyle={t.agua ? 'italic' : 'normal'} fontSize={t.tam} letterSpacing={t.agua ? t.tam * 0.06 : t.tam * 0.16} fill={t.agua ? est.agua : est.tinta} opacity=".88">{t.agua ? t.texto : t.texto.toUpperCase()}</text>)}
              {mapa.rosa && (
                <>
                  <g transform={`translate(${W - 130} 135)`} stroke={est.tinta} strokeWidth="1.6" fill={est.terra}>
                    <circle r="46" fill="none" /><circle r="38" fill="none" strokeWidth=".8" />
                    <path d="M0 -70L9 -9L70 0L9 9L0 70L-9 9L-70 0L-9 -9Z" />
                    <path d="M0 -70L0 0L9 -9Z M70 0L0 0L9 9Z M0 70L0 0L-9 9Z M-70 0L0 0L-9 -9Z" fill={est.tinta} />
                    <text y="-78" textAnchor="middle" fontFamily={fonte} fontWeight="600" fontSize="26" fill={est.tinta} stroke="none">N</text>
                  </g>
                  {mapa.nome.trim() && <text x={W / 2} y={H - 46} textAnchor="middle" fontFamily={fonte} fontWeight="600" fontSize="40" letterSpacing="6" fill={est.tinta} stroke={est.mar} strokeWidth="8" strokeLinejoin="round" paintOrder="stroke">{mapa.nome.toUpperCase()}</text>}
                </>
              )}
              <rect x="14" y="14" width={W - 28} height={H - 28} fill="none" stroke={est.tinta} strokeWidth="3" />
              <rect x="24" y="24" width={W - 48} height={H - 48} fill="none" stroke={est.tinta} strokeWidth="1" />
              <g data-ui="">
                {traco && <path d={caminho(traco, false)} fill="none" stroke="#b8402e" strokeWidth="3" strokeLinecap="round" strokeDasharray={ferr === 'terra' ? undefined : '10 6'} />}
                {sel && (() => {
                  const el = svg.current?.querySelector<SVGGraphicsElement>(`[data-id="${sel.id}"]`)
                  if (!el || arrasto) return null
                  const b = el.getBBox(), s = sel.tipo === 'simbolo' ? mapa.simbolos.find(x => x.id === sel.id) : undefined
                  return <rect x={b.x + (s?.x ?? 0) - 6} y={b.y + (s?.y ?? 0) - 6} width={b.width + 12} height={b.height + 12} fill="none" stroke="#b8402e" strokeWidth="2" strokeDasharray="8 6" pointerEvents="none" />
                })()}
              </g>
            </svg>
            {editavel && <p className="dica">{ferr === 'terra' ? 'Arraste para contornar a terra; ao soltar, o contorno se fecha.' : ferr === 'rio' || ferr === 'estrada' ? 'Arraste para traçar; solte para terminar.' : ferr === 'simbolo' ? 'Clique no mapa para colocar o símbolo. Depois ligue-o a uma ficha no painel à esquerda.' : ferr === 'texto' ? 'Clique onde o nome deve ficar.' : 'Clique em um item para selecionar, arraste para mover' + (matchMedia('(pointer: coarse)').matches ? '. Para apagar, use “Apagar o item selecionado”.' : ', Delete para apagar, Ctrl+Z para desfazer.')}</p>}
          </>
        )}
      </div>
    </div>
  )
}

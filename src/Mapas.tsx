import { useEffect, useRef, useState, type PointerEvent as PE } from 'react'
import type { Livro, Mapa } from './types'
import { caminho, ESTILOS_MAPA as ESTILOS, FONTE_MAPA as fonte, fontesEmbutidas, MAPA_H as H, MAPA_W as W, SIMBOLOS, type Ponto } from './mapaPagina'
import { uid, useApp } from './store'
import { arquivoSeguro, baixar, confirmar } from './ui'

type Ferramenta = 'mover' | 'terra' | 'rio' | 'estrada' | 'simbolo' | 'texto'
type Sel = { tipo: 'terra' | 'rio' | 'estrada' | 'simbolo' | 'texto'; id: string } | null

const novoMapa = (nome: string): Mapa => ({ id: uid(), nome, estilo: 'pena', rosa: true, terras: [], rios: [], estradas: [], simbolos: [], textos: [] })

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
      copia.querySelectorAll('[data-ui], [data-privado]').forEach(n => n.remove())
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
                <label className="check" title="Continua à vista aqui, mais claro, e fica fora do livro e da imagem exportada"><input type="checkbox" checked={!!simSel.privado} disabled={!editavel} onChange={e => mudar(m => { const s = m.simbolos.find(x => x.id === simSel.id)!; if (e.target.checked) s.privado = true; else delete s.privado })} /> Só para mim: não sai no livro</label>
                {simSel.fichaId && livro.fichas.some(f => f.id === simSel.fichaId) && <button className="link" onClick={() => abrirFicha(simSel.fichaId!)}>Abrir a ficha →</button>}
              </>
            )}
            {txtSel && (
              <>
                <h4>Texto</h4>
                <label>Texto<input value={txtSel.texto} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.texto = e.target.value }, false)} /></label>
                <label>Tamanho<input type="range" min={16} max={90} step={2} value={txtSel.tam} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.tam = Number(e.target.value) }, false)} /></label>
                <label className="check"><input type="checkbox" checked={txtSel.agua} disabled={!editavel} onChange={e => mudar(m => { m.textos.find(t => t.id === txtSel.id)!.agua = e.target.checked })} /> Nome de mar, lago ou rio (itálico)</label>
                <label className="check" title="Continua à vista aqui, mais claro, e fica fora do livro e da imagem exportada"><input type="checkbox" checked={!!txtSel.privado} disabled={!editavel} onChange={e => mudar(m => { const t = m.textos.find(x => x.id === txtSel.id)!; if (e.target.checked) t.privado = true; else delete t.privado })} /> Só para mim: não sai no livro</label>
              </>
            )}
            {sel && editavel && <button className="link perigo" onClick={apagarSel}>Apagar o item selecionado</button>}
            {!sel && (
              <>
                <h4>Este mapa</h4>
                <label>Nome<input value={mapa.nome} disabled={!editavel} onChange={e => mudar(m => { m.nome = e.target.value }, false)} /></label>
                <label>Estilo<select value={mapa.estilo} disabled={!editavel} onChange={e => mudar(m => { m.estilo = e.target.value as Mapa['estilo'] })}>{Object.entries(ESTILOS).map(([k, s]) => <option key={k} value={k}>{s.nome}</option>)}</select></label>
                <label className="check"><input type="checkbox" checked={mapa.rosa} disabled={!editavel} onChange={e => mudar(m => { m.rosa = e.target.checked })} /> Rosa dos ventos e título</label>
                {editavel && <button className="link perigo" onClick={async () => { if (await confirmar(`Excluir o mapa “${mapa.nome}”? Isso não pode ser desfeito.${livro.capitulos.some(c => c.mapa?.de === mapa.id) ? ' As páginas do manuscrito que o usam continuam como estão.' : ''}`)) { editarLivro(livro.id, l => { l.mapas = l.mapas?.filter(m => m.id !== mapa.id) }); setAtual(null); setSel(null) } }}>Excluir este mapa</button>}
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
                  <g key={s.id} data-privado={s.privado ? '' : undefined} opacity={s.privado ? 0.45 : undefined} data-tipo="simbolo" data-id={s.id} transform={`${desl('simbolo', s.id) ?? ''} translate(${s.x} ${s.y})`}>
                    <rect x={-22 * s.tam} y={-22 * s.tam} width={44 * s.tam} height={44 * s.tam} fill="transparent" />
                    <g transform={`scale(${s.tam * 1.25})`} fill={mapa.estilo === 'pena' ? est.terra : def.cor} stroke={s.tipo === 'marco' ? def.cor : est.tinta} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" dangerouslySetInnerHTML={{ __html: def.svg }} />
                    {s.rotulo.trim() && <text y={24 * s.tam * 1.25 + 14} textAnchor="middle" fontFamily={fonte} fontWeight="600" fontSize={Math.round(17 + s.tam * 5)} fill={est.tinta} stroke="#fffaf0" strokeOpacity=".7" strokeWidth="5" strokeLinejoin="round" paintOrder="stroke">{s.rotulo}</text>}
                  </g>
                )
              })}
              {mapa.textos.map(t => <text key={t.id} data-privado={t.privado ? '' : undefined} data-tipo="texto" data-id={t.id} transform={desl('texto', t.id)} x={t.x} y={t.y} textAnchor="middle" fontFamily={fonte} fontWeight={t.agua ? 500 : 600} fontStyle={t.agua ? 'italic' : 'normal'} fontSize={t.tam} letterSpacing={t.agua ? t.tam * 0.06 : t.tam * 0.16} fill={t.agua ? est.agua : est.tinta} opacity={t.privado ? 0.4 : 0.88}>{t.agua ? t.texto : t.texto.toUpperCase()}</text>)}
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

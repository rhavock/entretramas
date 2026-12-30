// A página cartográfica no Manuscrito: a folha como ela sai no livro e a janela em que o autor escolhe o mapa, o modelo e
// o que aparece. Nada é gravado antes de confirmar, e o mapa original nunca é mexido por aqui.
import { useEffect, useMemo, useRef, useState } from 'react'
import { CAMADAS_MAPA, doModelo, ESTILOS_MAPA, imagemUnica, letraDoMapa, LETRA_MINIMA, descricaoDoMapa, itensDaLegenda, margemDoMapa, menorLetra, miniatura, MODELOS_MAPA, novaPaginaMapa, originalDe, paginasDoMapa, publicavel, temAtualizacao } from './mapaPagina'
import { desenharPagina } from './medir'
import { geoDe, paginaDe } from './pagina'
import { perfilDe } from './perfisImpressao'
import { useApp } from './store'
import type { CamadaMapa, Capitulo, Livro, PaginaMapa } from './types'
import { Modal } from './ui'

/** As páginas do mapa, desenhadas pelo mesmo motor da prévia e do PDF. `pagina`: a física em que ele começa. */
function Folhas({ livro, cap, pagina, guias, className, vao }: { livro: Livro; cap: Capitulo; pagina: number; guias?: boolean; className: string; vao?: number }) {
  const alvo = useRef<HTMLDivElement>(null), chave = JSON.stringify([cap.mapa, livro.pagina, livro.cores, livro.diagrama?.perfil, livro.diagrama?.destino, pagina, guias])
  const [pronta, setPronta] = useState(false)
  useEffect(() => { void letraDoMapa().then(() => setPronta(true)) }, [])
  useEffect(() => {
    if (!pronta || !cap.mapa) return
    const n = paginasDoMapa(cap.mapa), so = { ...livro, capitulos: [cap] }, medida = { caps: [{ pagina, paginas: n, inicio: 0, branca: false }], total: pagina + n }
    alvo.current?.replaceChildren(...Array.from({ length: n }, (_, k) => desenharPagina(so, medida, pagina + k, !!guias)))
  }, [chave, pronta])
  return <div ref={alvo} className={className} style={vao === undefined ? undefined : { gap: vao }} />
}

/** A página do mapa na fila do Manuscrito. */
export function FolhaMapa({ livro, cap, pagina, zoom, vao, corrido, editavel, aoEditar, aoAtualizar, aoFoco }: { livro: Livro; cap: Capitulo; pagina: number; zoom: number; vao: number; corrido?: boolean; editavel: boolean; aoEditar(): void; aoAtualizar(mp: PaginaMapa): void; aoFoco(): void }) {
  const livros = useApp(s => s.livros), mp = cap.mapa!, pg = paginaDe(livro), g = geoDe(pg)
  const original = useMemo(() => originalDe(mp, livro, livros), [livros, livro.mapas, mp.de]), nova = useMemo(() => temAtualizacao(mp, original), [original, mp])
  const [pronta, setPronta] = useState(false)
  useEffect(() => { void letraDoMapa().then(() => setPronta(true)) }, [])
  const una = useMemo(() => (corrido && pronta ? imagemUnica(mp, pg, livro, 1400) : undefined), [corrido, pronta, JSON.stringify([mp, livro.pagina, livro.diagrama?.perfil])])
  const atualizar = () => original && aoAtualizar({ ...mp, mapa: structuredClone(publicavel(original)) })
  return (
    <div onPointerDown={aoFoco} onFocusCapture={aoFoco}>
      <div className="mapa-acoes">
        {nova ? <span role="status">O mapa original mudou. <strong>Há uma atualização disponível.</strong></span> : !original && <span>O mapa original não existe mais; a página continua com a última versão dele.</span>}
        {editavel && nova && <button className="primario" onClick={atualizar} title="Traz para esta página o mapa como ele está agora. As escolhas de apresentação ficam.">Atualizar</button>}
        {editavel && <button onClick={aoEditar}>Personalizar o mapa</button>}
      </div>
      {corrido ? <div className="folha folha-mapa corrida">{una && <img src={una} alt={descricaoDoMapa(mp)} />}</div>
        : <div className="folha folha-mapa" style={{ width: g.W, zoom, minHeight: paginasDoMapa(mp) * g.H + (paginasDoMapa(mp) - 1) * vao }}><Folhas livro={livro} cap={cap} pagina={pagina} className="mapa-pilha" vao={vao} /></div>}
    </div>
  )
}

const CORES: [PaginaMapa['cor'], string][] = [['cor', 'Colorida'], ['pb', 'Preto e branco'], ['sepia', 'Sépia']]
/** Escolher o mapa e montar a página. Sem `cap`, é uma página nova. `pagina`: onde ela vai cair. */
export default function MapaCartografico({ livro, cap, pagina, onClose, aoConfirmar }: { livro: Livro; cap?: Capitulo; pagina: number; onClose(): void; aoConfirmar(mp: PaginaMapa): void }) {
  const livros = useApp(s => s.livros), pg = paginaDe(livro), g = geoDe(pg), perfil = perfilDe(livro)
  // os mapas do escritor: primeiro os deste livro, depois os dos outros
  const grupos = useMemo(() => [livro, ...livros.filter(l => l.id !== livro.id)].filter(l => l.mapas?.length).map(l => ({ id: l.id, nome: l.id === livro.id ? 'Deste livro' : l.titulo || 'Sem título', mapas: l.mapas! })), [livros, livro])
  const todos = grupos.flatMap(x => x.mapas)
  const [mp, setMp] = useState<PaginaMapa | null>(() => (cap?.mapa ? structuredClone(cap.mapa) : todos.length === 1 ? novaPaginaMapa(todos[0], livro) : null))
  const [pronta, setPronta] = useState(false)
  useEffect(() => { void letraDoMapa().then(() => setPronta(true)) }, [])
  const minis = useMemo(() => new Map(pronta ? todos.map(m => [m.id, miniatura(m)] as const) : []), [pronta, livros])
  const previa = useRef<HTMLDivElement>(null), [k, setK] = useState(0.5)
  const n = mp ? paginasDoMapa(mp) : 1, inicio = mp?.modelo === 'dupla' && pagina % 2 ? pagina + 1 : pagina
  useEffect(() => {
    const el = previa.current
    if (!el) return
    const medir = () => { const c = getComputedStyle(el), w = el.clientWidth - parseFloat(c.paddingLeft) - parseFloat(c.paddingRight), h = matchMedia('(max-width: 900px)').matches ? innerHeight * 0.32 : el.clientHeight - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom); setK(Math.max(0.1, Math.min(1, w / (g.W * n), h / g.H))) }
    medir()
    const o = new ResizeObserver(medir)
    o.observe(el)
    return () => o.disconnect()
  }, [n, g.W, g.H, !mp])
  const mudar = (v: Partial<PaginaMapa>) => setMp(a => a && { ...a, ...v })
  /** Trocar de mapa mantém as escolhas de apresentação. */
  const escolher = (id: string) => { const m = todos.find(x => x.id === id); if (m) setMp(a => (a ? { ...a, de: m.id, mapa: structuredClone(publicavel(m)) } : novaPaginaMapa(m, livro))) }
  const camada = (c: CamadaMapa, ver: boolean) => mp && mudar({ ocultas: ver ? mp.ocultas.filter(x => x !== c) : [...mp.ocultas, c] })
  const pt = mp && menorLetra(mp, pg, livro), margem = mp && margemDoMapa(mp, livro), semBorda = perfil?.p.sangria === null

  if (!todos.length && !mp) return (
    <Modal titulo="Mapa cartográfico" onClose={onClose}>
      <p>Você ainda não desenhou nenhum mapa. Crie o primeiro na aba Mapas deste livro; depois ele aparece aqui, pronto para virar uma página.</p>
      <div className="rodape"><button onClick={onClose}>Agora não</button><button className="primario" onClick={() => { location.hash = `#/livro/${encodeURIComponent(livro.id)}/mapas` }}>Ir para Mapas</button></div>
    </Modal>
  )
  return (
    <Modal titulo={cap ? 'Página de mapa' : 'Nova página de mapa'} onClose={onClose} largo>
      <div className="estilos-tela mapa-tela-pagina">
        <div className="estilos-lado">
          <fieldset className="ilus-onde"><legend>Mapa</legend>
            {grupos.map(x => (
              <div key={x.id}>
                {(grupos.length > 1 || x.id !== livro.id) && <h4>{x.nome}</h4>}
                <div className="mapa-escolha">{x.mapas.map(m => <button key={m.id} type="button" className={mp?.de === m.id ? 'ativo' : ''} aria-pressed={mp?.de === m.id} onClick={() => escolher(m.id)}>{minis.has(m.id) && <img src={minis.get(m.id)} alt="" loading="lazy" />}<span>{m.nome || 'Sem nome'}</span></button>)}</div>
              </div>
            ))}
            {cap && mp && !todos.some(m => m.id === mp.de) && <p className="dica">O mapa original não existe mais. A página usa a última versão dele; escolher outro mapa a substitui.</p>}
          </fieldset>
          {mp && <>
            <fieldset className="ilus-onde"><legend>Modelo da página</legend>
              {(Object.keys(MODELOS_MAPA) as PaginaMapa['modelo'][]).map(m => <label key={m} className="check mapa-modelo"><input type="radio" name="modelo-mapa" checked={mp.modelo === m} onChange={() => mudar(doModelo(m))} /> <span><strong>{MODELOS_MAPA[m].nome}</strong><small>{MODELOS_MAPA[m].texto}</small></span></label>)}
            </fieldset>
            <fieldset className="ilus-onde mapa-campos"><legend>Apresentação</legend>
              <label>Estilo cartográfico <select value={mp.estilo ?? ''} onChange={e => mudar({ estilo: (e.target.value || undefined) as PaginaMapa['estilo'] })}><option value="">Como no mapa ({ESTILOS_MAPA[mp.mapa.estilo].nome.toLowerCase()})</option>{Object.entries(ESTILOS_MAPA).map(([v, s]) => <option key={v} value={v}>{s.nome}</option>)}</select></label>
              <label>Cores <select value={mp.cor} onChange={e => mudar({ cor: e.target.value as PaginaMapa['cor'] })}>{CORES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
              <label>Orientação <select value={mp.giro ? 'h' : 'v'} onChange={e => mudar({ giro: e.target.value === 'h' })}><option value="v">Vertical: em pé, como o texto</option><option value="h">Horizontal: deitado, o leitor vira o livro</option></select></label>
              <label>Margens <select value={mp.margem ?? ''} onChange={e => mudar({ margem: e.target.value === '' ? undefined : Number(e.target.value) })}>
                <option value="">{mp.modelo === 'inteira' ? (semBorda ? 'Padrão: 5 mm' : 'Padrão: até a borda') : 'As do livro'}</option>
                {mp.modelo !== 'simples' && !semBorda && <option value="0">Até a borda da folha</option>}
                {[5, 10, 15, 20, 25, 30, 40].map(v => <option key={v} value={v}>{v} mm</option>)}
                {mp.margem !== undefined && ![0, 5, 10, 15, 20, 25, 30, 40].includes(mp.margem) && <option value={mp.margem}>{mp.margem} mm</option>}
              </select></label>
              <div className="mapa-checks">
                {([['titulo', 'Título'], ['legenda', 'Legenda'], ['rosa', 'Rosa dos ventos'], ['numero', 'Número da página']] as const).map(([c, t]) => <label key={c} className="check"><input type="checkbox" checked={mp[c]} disabled={c === 'numero' && !pg.num.ativa} onChange={e => mudar({ [c]: e.target.checked })} /> {t}</label>)}
              </div>
              {mp.legenda && !itensDaLegenda(mp).length && <p className="dica">Não há símbolos, rios nem estradas à vista: a legenda fica vazia e não aparece.</p>}
              {mp.numero && !pg.num.ativa && <p className="dica">A numeração do livro está desligada em Página.</p>}
            </fieldset>
            <fieldset className="ilus-onde"><legend>Camadas visíveis</legend>
              {(Object.keys(CAMADAS_MAPA) as CamadaMapa[]).map(c => <label key={c} className="check"><input type="checkbox" checked={!mp.ocultas.includes(c)} onChange={e => camada(c, e.target.checked)} /> {CAMADAS_MAPA[c]}</label>)}
            </fieldset>
            <fieldset className="ilus-onde mapa-campos"><legend>Enquadramento e escala</legend>
              <label>Escala <output>{Math.round(mp.escala * 100)}%</output><input type="range" min={1} max={4} step={0.05} value={mp.escala} onChange={e => mudar({ escala: Number(e.target.value) })} /></label>
              <label>Para os lados<input type="range" min={0} max={1} step={0.01} value={mp.fx} onChange={e => mudar({ fx: Number(e.target.value) })} /></label>
              <label>Para cima ou para baixo<input type="range" min={0} max={1} step={0.01} value={mp.fy} onChange={e => mudar({ fy: Number(e.target.value) })} /></label>
              <button type="button" className="link" onClick={() => mudar({ escala: 1, fx: 0.5, fy: 0.5 })}>Mostrar o mapa inteiro</button>
            </fieldset>
          </>}
        </div>
        <div className="estilos-lado">
          <div className="estilos-previa mapa-previa" ref={previa} aria-label="Como a página fica no livro">
            {mp ? <div style={{ zoom: k }}><Folhas livro={livro} cap={{ id: cap?.id ?? 'mapa', titulo: '', html: '', avulsa: true, peca: 'mapa', mapa: mp }} pagina={inicio} className="mapa-livro" /></div> : <p className="dica">Escolha um mapa para ver a página.</p>}
          </div>
          {mp && <div className="mapa-recados" aria-live="polite">
            {mp.modelo === 'dupla' && <p className="dica">As duas páginas ficam lado a lado com o livro aberto. Se for preciso, entra uma página em branco antes, para o mapa começar à esquerda. Evite nomes bem no meio: eles ficam divididos.</p>}
            {margem === 0 && <p className="dica">Vai até a borda: no PDF para a gráfica, use a sangria{perfil ? `. Para ${perfil.p.o}, ela entra sozinha` : ''}.</p>}
            {semBorda && mp.modelo === 'inteira' && <p className="dica">{perfil!.p.nome} não publica regra de sangria: a página inteira para a 5 mm do corte.</p>}
            {perfil?.u.cor === 'pb' && mp.cor !== 'pb' && <p className="dica">O miolo está em preto e branco: na impressão, o mapa sai em cinza.</p>}
            {pt !== null && pt !== undefined && pt < LETRA_MINIMA && <p className="aviso">Os menores nomes saem com {pt.toFixed(1).replace('.', ',')} pt, difíceis de ler no papel. Deite o mapa, use a página dupla ou aumente a escala.</p>}
          </div>}
          <div className="estilos-acoes"><span className="fim"><button onClick={onClose}>Cancelar</button><button className="primario" disabled={!mp} onClick={() => mp && aoConfirmar(mp)}>{cap ? 'Salvar a página' : 'Inserir no manuscrito'}</button></span></div>
        </div>
      </div>
    </Modal>
  )
}

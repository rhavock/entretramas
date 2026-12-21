import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useApp } from './store'
import { completo } from './planos'
import { Cenario, PINTADAS, type Cena } from './Cenario'
import { AMBIENTES, CATEGORIAS, ambienteAtual, ambientePorId, buscarAmbientes, type Ambiente as Amb, type Categoria } from './ambientes'
import { ESTACOES, tocar, type Estacao } from './radio'
import { Modal, avisar } from './ui'

export const SKINS: { id: string; nome: string; basica: boolean; cores: string[]; cena: Cena; escura?: boolean }[] = [
  { id: 'pergaminho', nome: 'Pena e ouro', basica: true, cores: ['#f6f1e6', '#1d4a35', '#a8873f'], cena: 'colinas' },
  { id: 'esmeralda', nome: 'Esmeralda e ouro', basica: true, cores: ['#081c14', '#1f6b48', '#c9a24a'], cena: 'biblioteca', escura: true },
  { id: 'nevoa', nome: 'Névoa', basica: true, cores: ['#eef0f2', '#2f4f6f', '#7d8ea0'], cena: 'mar' },
  { id: 'bosque', nome: 'Bosque', basica: false, cores: ['#eef1e6', '#3d5a34', '#8a8f3f'], cena: 'colinas' },
  { id: 'rosa', nome: 'Rosa antigo', basica: false, cores: ['#f6ecea', '#8a3d56', '#b08968'], cena: 'vila' },
  { id: 'bordo', nome: 'Bordô', basica: false, cores: ['#f5efe3', '#6e2a34', '#a8843f'], cena: 'vila' },
  { id: 'oceano', nome: 'Oceano', basica: false, cores: ['#eaf3f3', '#0f5b66', '#c08a3e'], cena: 'mar' },
  { id: 'lavanda', nome: 'Lavanda', basica: false, cores: ['#f1eef7', '#5b3f8c', '#a58a5a'], cena: 'noite' },
  { id: 'terracota', nome: 'Terracota', basica: false, cores: ['#f8efe6', '#a2482b', '#b58a3c'], cena: 'vila' },
  { id: 'ambar', nome: 'Âmbar', basica: false, cores: ['#f8f2e2', '#8a5a12', '#3f6b5a'], cena: 'colinas' },
  { id: 'grafite', nome: 'Grafite', basica: false, cores: ['#f1f1f0', '#3a3f45', '#8c8f94'], cena: 'noite' },
  { id: 'aurora', nome: 'Aurora boreal', basica: true, cores: ['#06131f', '#1f7f86', '#7fdcc0'], cena: 'aurora', escura: true },
  { id: 'deserto', nome: 'Crepúsculo no deserto', basica: true, cores: ['#1a0f1c', '#a4472c', '#f0a65a'], cena: 'deserto', escura: true },
  { id: 'cosmos', nome: 'Céu profundo', basica: true, cores: ['#070b1c', '#3557b0', '#e8b860'], cena: 'cosmos', escura: true },
  { id: 'cidade', nome: 'Cidade ao anoitecer', basica: true, cores: ['#100e1a', '#7648a0', '#f2c14e'], cena: 'cidade', escura: true },
  { id: 'alvorada', nome: 'Alvorada na serra', basica: true, cores: ['#f6efe9', '#3d5f8a', '#d9794a'], cena: 'alvorada' },
]
const NIVEIS = [['sem', 'Sem'], ['leve', 'Leve'], ['forte', 'Forte']] as const
const DESFOQUE = { sem: 'none', leve: 'blur(7px) saturate(1.1)', forte: 'blur(18px) saturate(1.25)' }
/** A skin que vale agora: fora do Premium, uma escolha que não é da seleção básica volta ao padrão. */
export const skinAtual = (id: string, tudo: boolean) => SKINS.find(s => s.id === id && (tudo || s.basica)) ?? SKINS[0]
/** valores de fábrica dos controles de aparência, para o botão que restaura tudo (RN05) */
export const TRANSP_PADRAO = 44, ESCURECER_PADRAO = 0, LUZ_PADRAO = 100

// A prévia não é salva em lugar nenhum: vive só enquanto a janela está aberta, e some ao cancelar (RN12).
let emPrevia: string | null = null
const ouvintes = new Set<() => void>()
const assinarPrevia = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
const verPrevia = (id: string | null) => { emPrevia = id; ouvintes.forEach(f => f()) }
const usarPrevia = () => useSyncExternalStore(assinarPrevia, () => emPrevia)

/** O cenário do ambiente de escrita, atrás de toda a oficina. O do manuscrito aberto vence o geral. */
export function CenarioFundo({ livroId }: { livroId?: string }) {
  const config = useApp(s => s.config)
  const livro = useApp(s => s.livros.find(l => l.id === livroId))
  const previa = usarPrevia()
  const amb = previa ? ambientePorId(previa) : ambienteAtual(config, livro)
  if (!amb || !amb.cena) return null
  const luz = Math.min(100, Math.max(10, config.luzCenario ?? LUZ_PADRAO)), escuro = Math.min(80, Math.max(0, config.escurecer ?? ESCURECER_PADRAO))
  const cores = SKINS.find(s => s.id === amb.paleta)?.cores ?? SKINS[0].cores
  return (
    <div className={'cenario-fundo ' + (config.blurCenario ?? 'sem') + (amb.escura ? ' escura' : '') + (PINTADAS.has(amb.cena) ? ' pintada' : '')} style={{ '--luz-cenario': luz / 100, '--escurecer': escuro / 100 } as React.CSSProperties}>
      <Cenario cena={amb.cena} cores={cores} />
    </div>
  )
}

/** Uma miniatura do ambiente, do tamanho que o lugar pedir. */
function Miniatura({ amb }: { amb: Amb }) {
  const cores = SKINS.find(s => s.id === amb.paleta)?.cores ?? SKINS[0].cores
  if (!amb.cena) return <span className="amb-lisa" aria-hidden="true"><i /></span>
  return <Cenario cena={amb.cena} cores={cores} />
}

/** Botão do topo: os ambientes de escrita, a aparência da oficina e a rádio Ecos. */
export default function Ambiente({ livroId }: { livroId?: string }) {
  const { config, setConfig, sub, editarLivro } = useApp()
  const livro = useApp(s => s.livros.find(l => l.id === livroId))
  const tudo = completo(sub)
  const skin = skinAtual(config.skin, tudo).id
  const [aberto, setAberto] = useState(false)
  const [aba, setAba] = useState<'ambientes' | 'aparencia' | 'sons' | 'colecao'>('ambientes')
  const [termo, setTermo] = useState('')
  const [categoria, setCategoria] = useState<Categoria | ''>('')
  const [previa, setPrevia] = useState<Amb | null>(null)
  const [comPaleta, setComPaleta] = useState(true)
  const [estacao, setEstacao] = useState<Estacao | null>(null)
  const [volume, setVolume] = useState(0.5)
  const som = useRef<ReturnType<typeof tocar> | null>(null)

  const transp = Math.min(90, Math.max(0, config.transparencia ?? TRANSP_PADRAO))
  const escurecer = Math.min(80, Math.max(0, config.escurecer ?? ESCURECER_PADRAO))
  const luzCenario = Math.min(100, Math.max(10, config.luzCenario ?? LUZ_PADRAO))
  const favoritos = config.favoritos ?? []
  const valendo = ambienteAtual(config, livro)
  const geral = ambientePorId(config.ambiente ?? (config.cenario ? undefined : 'pagina-limpa'))

  useEffect(() => { document.documentElement.dataset.skin = skin; document.documentElement.dataset.tom = SKINS.find(s => s.id === skin)?.escura ? 'escuro' : 'claro'; document.documentElement.dataset.fundo = 'liso' }, [skin])
  useEffect(() => { document.documentElement.style.setProperty('--transp', String(transp / 100)) }, [transp])
  const blurPainel = config.blurPainel ?? 'forte', blurCenario = config.blurCenario ?? 'sem'
  useEffect(() => { document.documentElement.style.setProperty('--desfoque', DESFOQUE[blurPainel]) }, [blurPainel])
  useEffect(() => () => som.current?.parar(), [])
  // quem aplicou um cenário quando os pares ainda estavam errados abriu a oficina com paleta clara sobre o breu: endireita ao entrar
  const conferido = useRef(false)
  useEffect(() => {
    if (conferido.current || !valendo?.cena) return
    conferido.current = true
    if (!!valendo.escura !== !SKINS.find(s => s.id === skin)?.escura) return
    if (tudo || SKINS.find(s => s.id === valendo.paleta)?.basica) setConfig({ skin: valendo.paleta })
  }, [valendo])
  // a prévia vive enquanto a janela está aberta; fechar por qualquer caminho devolve o ambiente salvo (CA16)
  useEffect(() => { verPrevia(previa?.id ?? null) }, [previa])
  useEffect(() => () => verPrevia(null), [])

  function sintonizar(e: Estacao | null) {
    som.current?.parar()
    som.current = e ? tocar(e, volume) : null
    setEstacao(e)
  }

  const skinEscura = !!SKINS.find(s => s.id === skin)?.escura
  /** Cenário escuro com paleta clara (ou o contrário) deixa o texto ilegível: aí a paleta vai junto, sem escolha. */
  const paletaObrigatoria = !!previa?.cena && !!previa.escura !== skinEscura

  /** Aplicar guarda na hora (RN03). `onde` diz se o cenário vale só para este manuscrito ou para a oficina toda. */
  function aplicar(onde: 'livro' | 'geral') {
    const amb = previa
    if (!amb) return
    if (onde === 'livro' && livro) editarLivro(livro.id, l => { l.ambiente = amb.id })
    else setConfig({ ambiente: amb.id, cenario: !!amb.cena })
    if ((comPaleta || paletaObrigatoria) && amb.paleta && (tudo || SKINS.find(s => s.id === amb.paleta)?.basica)) setConfig({ skin: amb.paleta })
    setPrevia(null)
    void avisar(onde === 'livro' ? `${amb.nome} agora é o ambiente de “${livro?.titulo}”.` : `${amb.nome} agora é o seu ambiente de escrita.`)
  }

  const guardar = (amb: Amb) => setConfig({ favoritos: favoritos.includes(amb.id) ? favoritos.filter(f => f !== amb.id) : [...favoritos, amb.id] })
  const lista = buscarAmbientes(termo, categoria)
  const daColecao = AMBIENTES.filter(a => favoritos.includes(a.id))
  const porManuscrito = useApp(s => s.livros).filter(l => l.ambiente)

  const cartao = (amb: Amb) => {
    const escolhido = (previa ?? valendo ?? { id: 'pagina-limpa' }).id === amb.id
    return (
      <div key={amb.id} className={'amb-card' + (escolhido ? ' ativo' : '')}>
        <button className="amb-ver" aria-pressed={escolhido} title={`Ver ${amb.nome} atrás da oficina`} onClick={() => setPrevia(previa?.id === amb.id ? null : amb)}>
          <span className="amb-mini"><Miniatura amb={amb} /></span>
          <span className="amb-nome">{amb.nome}</span>
          <span className="amb-cat">{CATEGORIAS.find(c => c.id === amb.categoria)?.nome}</span>
        </button>
        <button className={'amb-guardar' + (favoritos.includes(amb.id) ? ' marcado' : '')} title={favoritos.includes(amb.id) ? 'Tirar da minha coleção' : 'Guardar na minha coleção'} aria-pressed={favoritos.includes(amb.id)} onClick={() => guardar(amb)}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 15.6l-4.6 2.6 1-5.2L2.6 9.2l5.3-.7L10 3.6l2.1 4.9 5.3.7-3.8 3.8 1 5.2z" fill={favoritos.includes(amb.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </button>
      </div>
    )
  }

  return (
    <div className="ambiente">
      <button onClick={() => setAberto(true)} aria-expanded={aberto} title="Ambientes de escrita, aparência da oficina e rádio Ecos">{estacao ? '♪ ' : ''}Ambiente</button>
      {aberto && (
        <Modal titulo="Ambientes de escrita" largo onClose={() => { setPrevia(null); setAberto(false) }}>
          <div className="amb-abas" role="tablist" aria-label="Seções do ambiente">
            {([['ambientes', 'Ambientes'], ['aparencia', 'Aparência'], ['sons', 'Sons ambientes'], ['colecao', 'Minha coleção']] as const).map(([id, n]) =>
              <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'ativo' : ''} onClick={() => setAba(id)}>{n}</button>)}
          </div>

          {aba === 'ambientes' && <>
            <div className="amb-busca">
              <input type="search" value={termo} placeholder="Buscar: floresta, castelo, biblioteca antiga…" aria-label="Buscar ambientes" onChange={e => setTermo(e.target.value)} />
              <select value={categoria} aria-label="Categoria" onChange={e => setCategoria(e.target.value as Categoria | '')}>
                <option value="">Todas as categorias</option>
                {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            {lista.length === 0
              ? <p className="dica">Nenhum ambiente com esse nome. Tente outra palavra ou veja todas as categorias.</p>
              : <div className="amb-grade">{lista.map(cartao)}</div>}
            <p className="dica">A galeria é desenhada aqui dentro, cenário por cenário — nada vem de fora e nada é baixado. As fotografias dos bancos de imagens, o envio de cenários seus e os cenários conquistados chegam nas próximas etapas.</p>
          </>}

          {aba === 'aparencia' && <>
            <h4>Paleta de cores <button className="sortear" title="Trocar para uma paleta sorteada" onClick={() => { const outras = SKINS.filter(s => s.id !== skin && (tudo || s.basica) && !(valendo?.cena && !!valendo.escura === !s.escura)); if (outras.length) setConfig({ skin: outras[Math.floor(Math.random() * outras.length)].id }) }}>Sortear</button></h4>
            <div className="paletas">{SKINS.map(s => { const fechada = !tudo && !s.basica, briga = !!valendo?.cena && !!valendo.escura === !s.escura; return (
              <button key={s.id} disabled={fechada || briga} title={fechada ? 'Disponível no Premium' : briga ? `${s.escura ? 'Escura' : 'Clara'} demais para o cenário ${valendo!.nome}: o texto ficaria ilegível. Troque de ambiente para usá-la.` : undefined} className={skin === s.id ? 'ativo' : ''} aria-pressed={skin === s.id} onClick={() => setConfig({ skin: s.id })}>
                <span className="miniatura"><Cenario cena={s.cena} cores={s.cores} /></span>
                <span className="nome">{s.nome}</span>
              </button>) })}</div>
            <div className="ajuste"><div><strong>Blur do painel</strong><small>O vidro dos painéis: mais desfocado ou mais limpo.</small></div><div className="segmentos" role="group" aria-label="Blur do painel">{NIVEIS.map(([id, n]) => <button key={id} className={blurPainel === id ? 'ativo' : ''} aria-pressed={blurPainel === id} onClick={() => setConfig({ blurPainel: id })}>{n}</button>)}</div></div>
            <div className="ajuste"><div><strong>Blur do cenário</strong><small>O cenário atrás: nítido ou desfocado.</small></div><div className="segmentos" role="group" aria-label="Blur do cenário">{NIVEIS.map(([id, n]) => <button key={id} disabled={!valendo} className={blurCenario === id ? 'ativo' : ''} aria-pressed={blurCenario === id} onClick={() => setConfig({ blurCenario: id })}>{n}</button>)}</div></div>
            <label>Transparência dos painéis<input type="range" min={0} max={90} step={2} value={transp} aria-valuetext={transp + '%'} onChange={e => setConfig({ transparencia: +e.target.value })} /></label>
            <label>Luminosidade do cenário<input type="range" min={10} max={100} step={5} disabled={!valendo} value={luzCenario} aria-valuetext={luzCenario + '%'} onChange={e => setConfig({ luzCenario: +e.target.value })} /></label>
            <label>Escurecimento<input type="range" min={0} max={80} step={5} disabled={!valendo} value={escurecer} aria-valuetext={escurecer + '%'} onChange={e => setConfig({ escurecer: +e.target.value })} /></label>
            <p className="amb-restaurar"><button className="link" onClick={() => setConfig({ transparencia: TRANSP_PADRAO, escurecer: ESCURECER_PADRAO, luzCenario: LUZ_PADRAO, blurPainel: 'forte', blurCenario: 'sem' })}>Restaurar a aparência padrão</button></p>
            <p className="dica">A folha do manuscrito continua igual à do livro impresso em qualquer cor, e nada disso entra no PDF, no Word ou em qualquer arquivo exportado.</p>
          </>}

          {aba === 'sons' && <>
            <h4>Rádio Ecos</h4>
            <div className="opcoes">
              {ESTACOES.map(e => <button key={e.id} className={estacao === e.id ? 'ativo' : ''} aria-pressed={estacao === e.id} onClick={() => sintonizar(estacao === e.id ? null : e.id)}>{e.nome}</button>)}
            </div>
            <label>Volume<input type="range" min={0} max={1} step={0.05} value={volume} aria-label="Volume" onChange={e => { const v = +e.target.value; setVolume(v); som.current?.volume(v) }} /></label>
            <p className="dica">{estacao ? 'Tocando. Clique de novo na estação para desligar.' : 'Sons de ambiente e um lo-fi para escrever, feitos na hora pelo próprio navegador — nada é baixado, e nada começa sozinho.'} O som é independente do cenário: dá para ter um sem o outro.</p>
          </>}

          {aba === 'colecao' && <>
            <h4>Guardados por você</h4>
            {daColecao.length === 0
              ? <p className="dica">Sua coleção está vazia. Na galeria, a estrela de cada cenário o guarda aqui.</p>
              : <div className="amb-grade">{daColecao.map(cartao)}</div>}
            <h4>O ambiente de cada manuscrito</h4>
            {porManuscrito.length === 0
              ? <p className="dica">Nenhum manuscrito tem ambiente próprio ainda. Abra um e escolha “Só neste manuscrito”: ao voltar a ele, o cenário volta junto.</p>
              : <ul className="amb-livros">{porManuscrito.map(l => (
                <li key={l.id}><strong>{l.titulo}</strong><span>{ambientePorId(l.ambiente)?.nome ?? 'Página limpa'}</span><button className="link" onClick={() => editarLivro(l.id, x => { delete x.ambiente })}>voltar ao geral</button></li>))}</ul>}
            <p className="dica">O ambiente geral agora é <strong>{geral?.nome ?? valendo?.nome ?? 'Página limpa'}</strong>. Um manuscrito com ambiente próprio manda nele enquanto está aberto.</p>
          </>}

          {previa && (
            <div className="amb-aplicar">
              <p><strong>{previa.nome}</strong> está só de prévia atrás da janela. Onde quer deixá-lo?</p>
              <label className="amb-paleta-junto"><input type="checkbox" checked={comPaleta || paletaObrigatoria} disabled={paletaObrigatoria} onChange={e => setComPaleta(e.target.checked)} /> usar também a paleta {SKINS.find(s => s.id === previa.paleta)?.nome}{paletaObrigatoria && <em> — a paleta de agora é {skinEscura ? 'escura' : 'clara'} demais para este cenário e deixaria o texto ilegível</em>}</label>
              <div className="amb-botoes">
                {livro && <button className="primario" onClick={() => aplicar('livro')}>Só neste manuscrito</button>}
                <button className={livro ? '' : 'primario'} onClick={() => aplicar('geral')}>Em toda a oficina</button>
                <button onClick={() => { guardar(previa); setPrevia(null) }}>Guardar na coleção</button>
                <button onClick={() => setPrevia(null)}>Cancelar</button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}

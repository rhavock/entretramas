import { useEffect, useRef, useState } from 'react'
import { useApp } from './store'
import { completo } from './planos'

export const SKINS = [
  { id: 'pergaminho', nome: 'Pena e ouro', basica: true, cores: ['#f6f1e6', '#1d4a35', '#a8873f'] },
  { id: 'nevoa', nome: 'Névoa', basica: true, cores: ['#eef0f2', '#2f4f6f', '#7d8ea0'] },
  { id: 'bosque', nome: 'Bosque', basica: false, cores: ['#eef1e6', '#3d5a34', '#8a8f3f'] },
  { id: 'rosa', nome: 'Rosa antigo', basica: false, cores: ['#f6ecea', '#8a3d56', '#b08968'] },
  { id: 'bordo', nome: 'Bordô', basica: false, cores: ['#f5efe3', '#6e2a34', '#a8843f'] },
  { id: 'oceano', nome: 'Oceano', basica: false, cores: ['#eaf3f3', '#0f5b66', '#c08a3e'] },
  { id: 'lavanda', nome: 'Lavanda', basica: false, cores: ['#f1eef7', '#5b3f8c', '#a58a5a'] },
  { id: 'terracota', nome: 'Terracota', basica: false, cores: ['#f8efe6', '#a2482b', '#b58a3c'] },
  { id: 'ambar', nome: 'Âmbar', basica: false, cores: ['#f8f2e2', '#8a5a12', '#3f6b5a'] },
  { id: 'grafite', nome: 'Grafite', basica: false, cores: ['#f1f1f0', '#3a3f45', '#8c8f94'] },
]
/** transparência dos painéis, em %: 0 é opaco; o padrão é o vidro de sempre */
export const TRANSP_PADRAO = 44
export const FUNDOS = [{ id: 'liso', nome: 'Liso', basica: true }, { id: 'linho', nome: 'Linho', basica: true }, { id: 'pontos', nome: 'Pontilhado', basica: false }, { id: 'pautado', nome: 'Pautado', basica: false }]

// ---------- Rádio Ecos: sons de ambiente feitos na hora pelo navegador, sem baixar nem enviar nada ----------
const ESTACOES = [{ id: 'chuva', nome: 'Chuva' }, { id: 'lareira', nome: 'Lareira' }, { id: 'mar', nome: 'Mar' }, { id: 'vento', nome: 'Vento' }] as const
type Estacao = (typeof ESTACOES)[number]['id']

function ruido(ctx: AudioContext, marrom: boolean) {
  const buf = ctx.createBuffer(1, ctx.sampleRate * 5, ctx.sampleRate), d = buf.getChannelData(0)
  let b0 = 0, b1 = 0, b2 = 0, ult = 0
  for (let i = 0; i < d.length; i++) {
    const w = Math.random() * 2 - 1
    if (marrom) { ult = (ult + 0.02 * w) / 1.02; d[i] = ult * 3.5 }
    else { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2 }
  }
  const n = ctx.createBufferSource()
  n.buffer = buf
  n.loop = true
  n.start()
  return n
}
/** Oscilador lento que balança um parâmetro (volume ou frequência) em torno do valor dele. */
function balanco(ctx: AudioContext, alvo: AudioParam, hz: number, quanto: number) {
  const o = ctx.createOscillator(), g = ctx.createGain()
  o.frequency.value = hz
  g.gain.value = quanto
  o.connect(g).connect(alvo)
  o.start()
}
function tocar(estacao: Estacao, volume: number) {
  const ctx = new AudioContext(), saida = ctx.createGain()
  saida.gain.value = volume
  saida.connect(ctx.destination)
  const filtro = (tipo: BiquadFilterType, f: number, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; b.Q.value = q; return b }
  let relogio: ReturnType<typeof setInterval> | undefined
  if (estacao === 'chuva') {
    const g = ctx.createGain(); g.gain.value = 0.7
    ruido(ctx, false).connect(filtro('highpass', 500)).connect(filtro('lowpass', 7000)).connect(g).connect(saida)
    const fundo = ctx.createGain(); fundo.gain.value = 0.35
    ruido(ctx, true).connect(filtro('lowpass', 300)).connect(fundo).connect(saida)
  } else if (estacao === 'mar') {
    const g = ctx.createGain(); g.gain.value = 0.55
    const f = filtro('lowpass', 600)
    ruido(ctx, false).connect(f).connect(g).connect(saida)
    balanco(ctx, g.gain, 0.09, 0.4)
    balanco(ctx, f.frequency, 0.09, 350)
  } else if (estacao === 'vento') {
    const g = ctx.createGain(); g.gain.value = 0.5
    const f = filtro('bandpass', 420, 1.4)
    ruido(ctx, false).connect(f).connect(g).connect(saida)
    balanco(ctx, f.frequency, 0.06, 220)
    balanco(ctx, g.gain, 0.11, 0.3)
  } else {
    const g = ctx.createGain(); g.gain.value = 0.6
    ruido(ctx, true).connect(filtro('lowpass', 420)).connect(g).connect(saida)
    balanco(ctx, g.gain, 0.3, 0.15)
    const base = ruido(ctx, false)
    // estalos: rajadas curtíssimas de ruído agudo, em intervalos irregulares
    relogio = setInterval(() => {
      if (Math.random() > 0.55) return
      const e = ctx.createGain(), t = ctx.currentTime + Math.random() * 0.2
      e.gain.setValueAtTime(0, t)
      e.gain.linearRampToValueAtTime(0.15 + Math.random() * 0.5, t + 0.004)
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.03 + Math.random() * 0.06)
      const f = filtro('bandpass', 1500 + Math.random() * 3500, 2)
      base.connect(f).connect(e).connect(saida)
      setTimeout(() => { try { base.disconnect(f); e.disconnect() } catch { /* já desligado */ } }, 500)
    }, 180)
  }
  return { volume: (v: number) => { saida.gain.value = v }, parar: () => { clearInterval(relogio); void ctx.close() } }
}

/** Botão do topo: aparência da oficina (cores e papel de parede) e a rádio Ecos. */
export default function Ambiente() {
  const { config, setConfig, sub } = useApp()
  const tudo = completo(sub)
  // fora do Premium, uma escolha que não é da seleção básica volta ao padrão (a preferência fica guardada)
  const skin = SKINS.find(s => s.id === config.skin && (tudo || s.basica))?.id ?? 'pergaminho'
  const fundo = FUNDOS.find(f => f.id === config.fundo && (tudo || f.basica))?.id ?? 'liso'
  const [aberto, setAberto] = useState(false)
  const [estacao, setEstacao] = useState<Estacao | null>(null)
  const [volume, setVolume] = useState(0.5)
  const som = useRef<ReturnType<typeof tocar> | null>(null)
  const caixa = useRef<HTMLDivElement>(null)

  const transp = Math.min(90, Math.max(0, config.transparencia ?? TRANSP_PADRAO))
  useEffect(() => { document.documentElement.dataset.skin = skin; document.documentElement.dataset.fundo = fundo }, [skin, fundo])
  useEffect(() => { document.documentElement.style.setProperty('--transp', String(transp / 100)) }, [transp])
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])
  useEffect(() => () => som.current?.parar(), [])

  function sintonizar(e: Estacao | null) {
    som.current?.parar()
    som.current = e ? tocar(e, volume) : null
    setEstacao(e)
  }

  return (
    <div className="ambiente" ref={caixa}>
      <button onClick={() => setAberto(!aberto)} aria-expanded={aberto} title="Aparência da oficina e rádio Ecos">{estacao ? '♪ ' : ''}Ambiente</button>
      {aberto && (
        <div className="ambiente-caixa" role="dialog" aria-label="Ambiente">
          <h4>Cores da oficina</h4>
          <div className="skins">{SKINS.map(s => <button key={s.id} disabled={!tudo && !s.basica} title={!tudo && !s.basica ? 'Disponível no Premium' : undefined} className={skin === s.id ? 'ativo' : ''} aria-pressed={skin === s.id} onClick={() => setConfig({ skin: s.id })}><i style={{ background: `linear-gradient(135deg, ${s.cores[0]} 50%, ${s.cores[1]} 50%, ${s.cores[1]} 80%, ${s.cores[2]} 80%)` }} />{s.nome}</button>)}</div>
          <label>Transparência dos painéis<input type="range" min={0} max={90} step={2} value={transp} aria-valuetext={transp + '%'} onChange={e => setConfig({ transparencia: +e.target.value })} /></label>
          <div className="transp-pontas"><span>opaco</span>{transp !== TRANSP_PADRAO && <button className="link" onClick={() => setConfig({ transparencia: TRANSP_PADRAO })}>voltar ao padrão</button>}<span>bem transparente</span></div>
          <h4>Papel de parede</h4>
          <div className="opcoes">{FUNDOS.map(f => <button key={f.id} disabled={!tudo && !f.basica} title={!tudo && !f.basica ? 'Disponível no Premium' : undefined} className={fundo === f.id ? 'ativo' : ''} aria-pressed={fundo === f.id} onClick={() => setConfig({ fundo: f.id })}>{f.nome}</button>)}</div>
          <h4>Rádio Ecos</h4>
          <div className="opcoes">
            {ESTACOES.map(e => <button key={e.id} className={estacao === e.id ? 'ativo' : ''} aria-pressed={estacao === e.id} onClick={() => sintonizar(estacao === e.id ? null : e.id)}>{e.nome}</button>)}
          </div>
          <label>Volume<input type="range" min={0} max={1} step={0.05} value={volume} onChange={e => { const v = +e.target.value; setVolume(v); som.current?.volume(v) }} /></label>
          <p className="dica">{estacao ? 'Tocando. Clique de novo na estação para desligar.' : 'Sons de ambiente para escrever, feitos pelo próprio navegador.'} A folha do manuscrito continua igual à do livro impresso em qualquer cor.{!tudo && ' No Essencial ficam disponíveis duas cores e dois papéis de parede; o Premium libera todos.'}</p>
        </div>
      )}
    </div>
  )
}

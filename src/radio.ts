/**
 * Rádio Ecos: sons de ambiente e um lo-fi feitos na hora pelo próprio navegador.
 * Nada é baixado e nada sai daqui — cada estação é um desenho de ruído, filtros e osciladores.
 */

export const ESTACOES = [
  { id: 'chuva', nome: 'Chuva' },
  { id: 'tempestade', nome: 'Tempestade' },
  { id: 'lareira', nome: 'Lareira' },
  { id: 'mar', nome: 'Mar' },
  { id: 'vento', nome: 'Vento' },
  { id: 'floresta', nome: 'Floresta' },
  { id: 'grilos', nome: 'Noite de grilos' },
  { id: 'cafe', nome: 'Café' },
  { id: 'biblioteca', nome: 'Biblioteca silenciosa' },
  { id: 'telhado', nome: 'Chuva no telhado' },
  { id: 'trovoada', nome: 'Trovoada distante' },
  { id: 'maquina', nome: 'Máquina de escrever' },
  { id: 'pendulo', nome: 'Relógio de pêndulo' },
  { id: 'trem', nome: 'Trem noturno' },
  { id: 'cigarras', nome: 'Cigarras de verão' },
  { id: 'lofi', nome: 'Lo-fi' },
] as const
export type Estacao = (typeof ESTACOES)[number]['id']

/** Cada estação tem o seu volume de fábrica, para que a troca não dê susto. */
const NIVEL: Record<Estacao, number> = {
  chuva: 0.62, tempestade: 0.5, lareira: 1, mar: 1.5, vento: 1.15,
  floresta: 2.1, grilos: 3, cafe: 2.1, biblioteca: 2.6, lofi: 0.45,
  telhado: 1.15, trovoada: 0.7, maquina: 3.6, pendulo: 3.2, trem: 1.35, cigarras: 4.2,
}

type Tipo = 'branco' | 'rosa' | 'marrom'
const guardados = new WeakMap<AudioContext, Map<Tipo, AudioBuffer>>()

/** Oito segundos de ruído, em dois canais independentes — é o que dá largura ao som. Feito uma vez só. */
function ruidoBuffer(ctx: AudioContext, tipo: Tipo) {
  let m = guardados.get(ctx)
  if (!m) { m = new Map(); guardados.set(ctx, m) }
  const pronto = m.get(tipo)
  if (pronto) return pronto
  const buf = ctx.createBuffer(2, ctx.sampleRate * 8, ctx.sampleRate)
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c)
    let b0 = 0, b1 = 0, b2 = 0, ult = 0
    for (let i = 0; i < d.length; i++) {
      const w = Math.random() * 2 - 1
      if (tipo === 'marrom') { ult = (ult + 0.02 * w) / 1.02; d[i] = ult * 3.5 }
      else if (tipo === 'rosa') { b0 = 0.99765 * b0 + w * 0.099046; b1 = 0.963 * b1 + w * 0.2965164; b2 = 0.57 * b2 + w * 1.0526913; d[i] = (b0 + b1 + b2 + w * 0.1848) * 0.2 }
      else d[i] = w * 0.5
    }
  }
  m.set(tipo, buf)
  return buf
}

const sorte = (a: number, b: number) => a + Math.random() * (b - a)

export function criarAjudas(ctx: AudioContext) {
  const ganho = (v: number) => { const g = ctx.createGain(); g.gain.value = v; return g }
  const filtro = (tipo: BiquadFilterType, f: number, q = 0.7) => { const b = ctx.createBiquadFilter(); b.type = tipo; b.frequency.value = f; b.Q.value = q; return b }
  const lado = (p: number) => { const s = ctx.createStereoPanner(); s.pan.value = p; return s }
  /** Ruído rodando em laço, começando num ponto qualquer para nunca soar igual. */
  const ruido = (tipo: Tipo) => { const n = ctx.createBufferSource(); n.buffer = ruidoBuffer(ctx, tipo); n.loop = true; n.start(ctx.currentTime, Math.random() * 7); return n }
  /** Oscilador lento que balança um parâmetro em torno do valor dele (respiração, ondulação). */
  const balanco = (alvo: AudioParam, hz: number, quanto: number) => { const o = ctx.createOscillator(), g = ganho(quanto); o.frequency.value = hz; o.connect(g).connect(alvo); o.start(); return o }
  /** Passeio ao acaso: o parâmetro vai para um valor novo a cada tantos segundos, sem repetir padrão. */
  const deriva = (alvo: AudioParam, min: number, max: number, seg: number) => setInterval(() => alvo.linearRampToValueAtTime(sorte(min, max), ctx.currentTime + seg), seg * 1000)
  return { ganho, filtro, lado, ruido, balanco, deriva }
}

type Peca = { parar?: () => void }

/** Monta a estação pedida e devolve o que precisa ser desligado junto com ela. */
function montar(estacao: Estacao, ctx: AudioContext, saida: AudioNode): Peca {
  const { ganho, filtro, lado, ruido, balanco, deriva } = criarAjudas(ctx)
  const relogios: ReturnType<typeof setInterval>[] = []
  const espera: ReturnType<typeof setTimeout>[] = []
  const cada = (ms: number, f: () => void) => relogios.push(setInterval(f, ms))
  const daqui = (ms: number, f: () => void) => espera.push(setTimeout(f, ms))
  const parar = () => { relogios.forEach(clearInterval); espera.forEach(clearTimeout) }

  /**
   * Chuva em três camadas: o corpo do aguaceiro, o grave do telhado e, bem por baixo, um fio de
   * chiado. O agudo é o que soa como estática, então ele entra baixo e com o topo cortado.
   */
  const chuva = (forte: boolean) => {
    const fino = ganho(forte ? 0.17 : 0.12)
    ruido('branco').connect(filtro('highpass', 700)).connect(filtro('lowpass', forte ? 5200 : 4200)).connect(fino).connect(saida)
    const corpo = ganho(forte ? 0.5 : 0.4)
    ruido('rosa').connect(filtro('lowpass', 1400, 0.9)).connect(filtro('highpass', 260)).connect(corpo).connect(saida)
    const grave = ganho(forte ? 0.6 : 0.42)
    ruido('marrom').connect(filtro('lowpass', forte ? 320 : 260)).connect(grave).connect(saida)
    // a chuva aperta e afrouxa, nunca fica na mesma intensidade
    balanco(fino.gain, 0.045, 0.1)
    balanco(corpo.gain, 0.031, 0.08)
    // pingos soltos no parapeito
    const pingos = ruido('branco')
    cada(130, () => {
      if (Math.random() > (forte ? 0.5 : 0.33)) return
      const t = ctx.currentTime + Math.random() * 0.1
      const e = ganho(0), f = filtro('bandpass', sorte(900, 2600), 7)
      e.gain.setValueAtTime(0, t)
      e.gain.linearRampToValueAtTime(sorte(0.03, 0.1), t + 0.003)
      e.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.03, 0.09))
      pingos.connect(f).connect(e).connect(lado(sorte(-0.8, 0.8))).connect(saida)
      daqui(400, () => { try { pingos.disconnect(f); e.disconnect() } catch { /* já saiu */ } })
    })
  }

  /** Um trovão: estrondo grave que rola por alguns segundos e vai sumindo. */
  const trovao = () => {
    const t = ctx.currentTime + 0.1
    const corpo = ruido('marrom'), e = ganho(0)
    const f = filtro('lowpass', 500, 1.2)
    const dur = sorte(2.6, 5.5)
    e.gain.setValueAtTime(0, t)
    e.gain.linearRampToValueAtTime(sorte(0.5, 1), t + sorte(0.04, 0.5))
    e.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    f.frequency.setValueAtTime(sorte(300, 700), t)
    f.frequency.exponentialRampToValueAtTime(90, t + dur)
    corpo.connect(f).connect(e).connect(lado(sorte(-0.5, 0.5))).connect(saida)
    daqui((dur + 0.5) * 1000, () => { try { corpo.stop() } catch { /* já parou */ } e.disconnect() })
  }

  if (estacao === 'chuva') chuva(false)

  else if (estacao === 'tempestade') {
    chuva(true)
    const vento = ganho(0.25)
    const fv = filtro('bandpass', 380, 1.1)
    ruido('rosa').connect(fv).connect(vento).connect(saida)
    relogios.push(deriva(fv.frequency, 220, 700, 6))
    relogios.push(deriva(vento.gain, 0.12, 0.4, 5))
    const proximo = () => daqui(sorte(9000, 26000), () => { trovao(); proximo() })
    daqui(sorte(2000, 6000), () => { trovao(); proximo() })
  }

  else if (estacao === 'lareira') {
    const brasa = ganho(0.5)
    ruido('marrom').connect(filtro('lowpass', 380)).connect(brasa).connect(saida)
    balanco(brasa.gain, 0.17, 0.12)
    const sopro = ganho(0.12)
    ruido('rosa').connect(filtro('bandpass', 700, 0.8)).connect(sopro).connect(saida)
    relogios.push(deriva(sopro.gain, 0.05, 0.2, 4))
    const lenha = ruido('branco')
    // estalos: a maioria miúda, de vez em quando um estouro
    cada(90, () => {
      if (Math.random() > 0.45) return
      const estouro = Math.random() > 0.93
      const t = ctx.currentTime + Math.random() * 0.07
      const e = ganho(0), f = filtro('bandpass', estouro ? sorte(400, 1200) : sorte(1600, 5200), estouro ? 1.6 : 3)
      e.gain.setValueAtTime(0, t)
      e.gain.linearRampToValueAtTime(estouro ? sorte(0.3, 0.8) : sorte(0.05, 0.3), t + 0.003)
      e.gain.exponentialRampToValueAtTime(0.0001, t + (estouro ? sorte(0.12, 0.35) : sorte(0.02, 0.07)))
      lenha.connect(f).connect(e).connect(lado(sorte(-0.7, 0.7))).connect(saida)
      daqui(600, () => { try { lenha.disconnect(f); e.disconnect() } catch { /* já saiu */ } })
    })
  }

  else if (estacao === 'mar') {
    const fundo = ganho(0.22)
    ruido('marrom').connect(filtro('lowpass', 260)).connect(fundo).connect(saida)
    const maresia = ganho(0.1)
    ruido('rosa').connect(filtro('lowpass', 900)).connect(maresia).connect(saida)
    // cada onda sobe, quebra e escorre; o intervalo muda sempre, como no mar de verdade
    const onda = () => {
      const t = ctx.currentTime + 0.05
      const sobe = sorte(2, 3.6), cai = sorte(3.5, 6)
      const e = ganho(0), f = filtro('lowpass', 400, 0.9)
      const agua = ruido('branco')
      e.gain.setValueAtTime(0.0001, t)
      e.gain.linearRampToValueAtTime(sorte(0.22, 0.45), t + sobe)
      e.gain.exponentialRampToValueAtTime(0.0001, t + sobe + cai)
      f.frequency.setValueAtTime(350, t)
      f.frequency.linearRampToValueAtTime(sorte(1800, 3200), t + sobe)
      f.frequency.exponentialRampToValueAtTime(300, t + sobe + cai)
      agua.connect(f).connect(e).connect(lado(sorte(-0.35, 0.35))).connect(saida)
      daqui((sobe + cai + 0.6) * 1000, () => { try { agua.stop() } catch { /* já parou */ } e.disconnect() })
      daqui((sobe + cai * sorte(0.5, 0.8)) * 1000, onda)
    }
    onda()
  }

  else if (estacao === 'vento') {
    // três faixas que derivam em velocidades diferentes: é o que tira o som de "chiado parado"
    for (const [f0, q, v, seg, p] of [[240, 1.1, 0.34, 7, -0.5], [560, 1.6, 0.2, 5, 0.4], [1300, 2.6, 0.05, 4, 0]] as const) {
      const g = ganho(v), f = filtro('bandpass', f0, q)
      ruido('rosa').connect(f).connect(g).connect(lado(p)).connect(saida)
      relogios.push(deriva(f.frequency, f0 * 0.5, f0 * 1.9, seg))
      relogios.push(deriva(g.gain, v * 0.35, v * 1.3, seg * 0.8))
    }
    const grave = ganho(0.2)
    ruido('marrom').connect(filtro('lowpass', 200)).connect(grave).connect(saida)
    // rajadas: o vento cresce de repente e passa
    const rajada = () => {
      const t = ctx.currentTime, dur = sorte(3, 7)
      const g = ganho(0), f = filtro('bandpass', sorte(380, 820), 1.3)
      const ar = ruido('rosa')
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.15, 0.4), t + dur * 0.4)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      f.frequency.linearRampToValueAtTime(sorte(900, 2200), t + dur * 0.5)
      ar.connect(f).connect(g).connect(lado(sorte(-0.8, 0.8))).connect(saida)
      daqui((dur + 0.4) * 1000, () => { try { ar.stop() } catch { /* já parou */ } g.disconnect() })
      daqui(sorte(5000, 14000), rajada)
    }
    daqui(sorte(1000, 4000), rajada)
  }

  else if (estacao === 'floresta') {
    const folhas = ganho(0.1)
    const ff = filtro('bandpass', 1500, 0.9)
    ruido('rosa').connect(ff).connect(folhas).connect(saida)
    relogios.push(deriva(folhas.gain, 0.04, 0.16, 5))
    relogios.push(deriva(ff.frequency, 1000, 2300, 6))
    const ar = ganho(0.18)
    ruido('marrom').connect(filtro('lowpass', 320)).connect(ar).connect(saida)
    /** Um canto: três a seis notinhas que sobem e descem, cada pássaro no seu canto do estéreo. */
    const passaro = () => {
      const p = lado(sorte(-0.9, 0.9)), base = sorte(1800, 3600)
      const notas = Math.round(sorte(2, 6))
      for (let i = 0; i < notas; i++) {
        const t = ctx.currentTime + 0.05 + i * sorte(0.07, 0.16)
        const o = ctx.createOscillator(), g = ganho(0)
        o.type = 'sine'
        const f1 = base * sorte(0.8, 1.3), f2 = f1 * sorte(0.75, 1.5)
        o.frequency.setValueAtTime(f1, t)
        o.frequency.exponentialRampToValueAtTime(f2, t + 0.09)
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(sorte(0.03, 0.09), t + 0.012)
        g.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.08, 0.17))
        o.connect(g).connect(p)
        o.start(t); o.stop(t + 0.25)
      }
      p.connect(saida)
      daqui(3000, () => p.disconnect())
      daqui(sorte(1500, 7000), passaro)
    }
    daqui(sorte(500, 2500), passaro)
  }

  else if (estacao === 'grilos') {
    const noite = ganho(0.14)
    ruido('marrom').connect(filtro('lowpass', 260)).connect(noite).connect(saida)
    const mato = ganho(0.05)
    ruido('rosa').connect(filtro('bandpass', 1800, 0.8)).connect(mato).connect(saida)
    // três grilos, cada um com o seu tom e o seu compasso
    for (const [tom, p, ritmo] of [[4300, -0.6, 1.9], [4800, 0.5, 2.3], [3900, 0.05, 1.5]] as const) {
      const canto = () => {
        const inicio = ctx.currentTime + 0.05, pulsos = Math.round(sorte(3, 6))
        for (let i = 0; i < pulsos; i++) {
          const t = inicio + i * 0.055
          const o = ctx.createOscillator(), g = ganho(0)
          o.type = 'square'
          o.frequency.value = tom * sorte(0.98, 1.02)
          g.gain.setValueAtTime(0.0001, t)
          g.gain.linearRampToValueAtTime(sorte(0.012, 0.03), t + 0.004)
          g.gain.exponentialRampToValueAtTime(0.0001, t + 0.03)
          o.connect(filtro('bandpass', tom, 12)).connect(g).connect(lado(p)).connect(saida)
          o.start(t); o.stop(t + 0.06)
        }
        daqui(ritmo * sorte(0.8, 1.25) * 1000, canto)
      }
      daqui(sorte(100, 1500), canto)
    }
  }

  else if (estacao === 'cafe') {
    // o murmúrio é ruído na faixa da voz, com o volume sempre mudando: ninguém entende o que dizem
    const vozes = ganho(0.3)
    const fv = filtro('bandpass', 520, 0.9)
    ruido('rosa').connect(fv).connect(vozes).connect(saida)
    relogios.push(deriva(fv.frequency, 320, 900, 2.5))
    relogios.push(deriva(vozes.gain, 0.16, 0.42, 2))
    balanco(vozes.gain, 0.7, 0.05)
    const sala = ganho(0.16)
    ruido('marrom').connect(filtro('lowpass', 300)).connect(sala).connect(saida)
    const louca = ruido('branco')
    // xícaras, colheres e pires, de longe
    cada(1700, () => {
      if (Math.random() > 0.55) return
      const t = ctx.currentTime + Math.random() * 0.4, p = lado(sorte(-0.8, 0.8))
      const toques = Math.random() > 0.6 ? Math.round(sorte(2, 4)) : 1
      for (let i = 0; i < toques; i++) {
        const ti = t + i * sorte(0.09, 0.2)
        const o = ctx.createOscillator(), g = ganho(0)
        o.type = 'triangle'
        o.frequency.value = sorte(1800, 3800)
        g.gain.setValueAtTime(0.0001, ti)
        g.gain.linearRampToValueAtTime(sorte(0.02, 0.07), ti + 0.004)
        g.gain.exponentialRampToValueAtTime(0.0001, ti + sorte(0.15, 0.45))
        o.connect(g).connect(p)
        o.start(ti); o.stop(ti + 0.6)
      }
      p.connect(saida)
      daqui(2500, () => p.disconnect())
    })
    // o vapor da máquina, de vez em quando
    const vapor = () => {
      const t = ctx.currentTime, dur = sorte(1.2, 3)
      const g = ganho(0), f = filtro('bandpass', sorte(2800, 5000), 1.2)
      const jato = ruido('branco')
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.05, 0.12), t + 0.15)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      jato.connect(f).connect(g).connect(lado(sorte(-0.6, 0.6))).connect(saida)
      daqui((dur + 0.4) * 1000, () => { try { jato.stop() } catch { /* já parou */ } g.disconnect() })
      daqui(sorte(14000, 40000), vapor)
    }
    daqui(sorte(5000, 15000), vapor)
  }

  else if (estacao === 'biblioteca') {
    // ---- Biblioteca silenciosa: quase nada. O ar parado de uma sala grande, e de longe em longe
    // uma página virando ou a madeira se ajeitando. O silêncio é o som; o resto é só lembrete de que há mundo ----
    const ar = ganho(0.09)
    ruido('marrom').connect(filtro('lowpass', 190)).connect(ar).connect(saida)
    balanco(ar.gain, 0.06, 0.02)
    // o zumbido mínimo de uma sala alta, no limiar de se ouvir
    const sala = ctx.createOscillator(), gs = ganho(0.006)
    sala.type = 'sine'
    sala.frequency.value = 58
    sala.connect(gs).connect(saida)
    sala.start()
    relogios.push(deriva(gs.gain, 0.003, 0.009, 7))

    // uma página virando: um sopro curto de ruído agudo, com a dobra no fim
    const pagina = () => {
      const t = ctx.currentTime, p = lado(sorte(-0.5, 0.5)), f = filtro('bandpass', sorte(2200, 4200), 0.9)
      const n = ruido('branco'), g = ganho(0)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.03, 0.08), t + 0.05)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.34)
      n.connect(f).connect(g).connect(p).connect(saida)
      daqui(600, () => { try { n.stop() } catch { /* já parou */ } g.disconnect() })
      daqui(sorte(9000, 26000), pagina)
    }
    daqui(sorte(4000, 12000), pagina)

    // a madeira de uma estante velha se ajeitando: um estalo grave e sozinho
    const madeira = () => {
      const t = ctx.currentTime, o = ctx.createOscillator(), g = ganho(0)
      o.type = 'triangle'
      o.frequency.setValueAtTime(sorte(150, 280), t)
      o.frequency.exponentialRampToValueAtTime(sorte(70, 120), t + 0.18)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.02, 0.05), t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      o.connect(g).connect(lado(sorte(-0.7, 0.7))).connect(saida)
      o.start(t); o.stop(t + 0.4)
      daqui(sorte(20000, 60000), madeira)
    }
    daqui(sorte(12000, 30000), madeira)
  }

  else if (estacao === 'telhado') {
    // ---- Chuva no telhado: a mesma água da chuva, mas batendo em chapa. O que muda é a ressonância do metal
    // e as gotas soltas que caem da beirada, mais graves e mais espaçadas ----
    const agua = ganho(0.4)
    ruido('rosa').connect(filtro('bandpass', 1700, 0.5)).connect(agua).connect(saida)
    relogios.push(deriva(agua.gain, 0.3, 0.52, 5))
    // a chapa ressoa numa nota só, que o toque da água faz vibrar
    const chapa = filtro('bandpass', 420, 7)
    const corpo = ganho(0.3)
    ruido('marrom').connect(chapa).connect(corpo).connect(saida)
    balanco(corpo.gain, 0.09, 0.09)
    const pingo = ruido('branco')
    // as gotas da beirada: cada uma um toque curto e afinado, caindo sem compasso
    cada(170, () => {
      if (Math.random() > 0.5) return
      const t = ctx.currentTime + Math.random() * 0.12
      const g = ganho(0), f = filtro('bandpass', sorte(900, 2600), 5)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(sorte(0.08, 0.3), t + 0.002)
      g.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.03, 0.1))
      pingo.connect(f).connect(g).connect(lado(sorte(-0.8, 0.8))).connect(saida)
      daqui(500, () => { try { pingo.disconnect(f); g.disconnect() } catch { /* já saiu */ } })
    })
  }

  else if (estacao === 'trovoada') {
    // ---- Trovoada distante: a tempestade que não chegou aqui. Chuva fininha ao longe e, de tempos em tempos,
    // um ronco grave que rola pelo céu e demora a acabar ----
    const longe = ganho(0.2)
    ruido('rosa').connect(filtro('lowpass', 1100)).connect(longe).connect(saida)
    relogios.push(deriva(longe.gain, 0.14, 0.26, 6))
    const trovao = () => {
      const t = ctx.currentTime
      const dur = sorte(2.4, 5.5)
      const g = ganho(0), f = filtro('lowpass', sorte(110, 260), 0.9)
      // o ronco é ruído grave que cresce devagar e escorre: trovão de perto estala, o de longe rola
      const n = ruido('marrom')
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.5, 1.1), t + sorte(0.5, 1.4))
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      f.frequency.linearRampToValueAtTime(sorte(60, 110), t + dur)
      n.connect(f).connect(g).connect(lado(sorte(-0.5, 0.5))).connect(saida)
      daqui((dur + 0.5) * 1000, () => { try { n.stop() } catch { /* já parou */ } g.disconnect() })
      daqui(sorte(11000, 34000), trovao)
    }
    daqui(sorte(2500, 9000), trovao)
  }

  else if (estacao === 'maquina') {
    // ---- Máquina de escrever: alguém escrevendo na sala ao lado. Rajadas de teclas com pausas de quem pensa,
    // o retorno do carro ao fim da linha e o sino que o anuncia ----
    const sala = ganho(0.05)
    ruido('marrom').connect(filtro('lowpass', 240)).connect(sala).connect(saida)

    const tecla = (t: number, forte: boolean) => {
      const n = ruido('branco'), g = ganho(0), f = filtro('bandpass', sorte(1800, 4200), 2.2)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(forte ? sorte(0.22, 0.4) : sorte(0.1, 0.24), t + 0.002)
      g.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.02, 0.05))
      n.connect(f).connect(g).connect(lado(sorte(-0.3, 0.3))).connect(saida)
      // o martelo batendo no rolo: um toque grave junto do estalo agudo
      const o = ctx.createOscillator(), go = ganho(0)
      o.type = 'triangle'
      o.frequency.setValueAtTime(sorte(160, 260), t)
      go.gain.setValueAtTime(0, t)
      go.gain.linearRampToValueAtTime(0.06, t + 0.002)
      go.gain.exponentialRampToValueAtTime(0.0001, t + 0.05)
      o.connect(go).connect(saida)
      o.start(t); o.stop(t + 0.08)
      daqui(400, () => { try { n.stop() } catch { /* já parou */ } g.disconnect(); go.disconnect() })
    }
    const sino = (t: number) => {
      const o = ctx.createOscillator(), g = ganho(0)
      o.type = 'sine'
      o.frequency.value = sorte(1750, 1900)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.09, t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.9)
      o.connect(g).connect(saida)
      o.start(t); o.stop(t + 1)
      daqui(1400, () => g.disconnect())
    }
    const carro = (t: number) => {
      const n = ruido('branco'), g = ganho(0), f = filtro('bandpass', 1400, 1.1)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(0.16, t + 0.03)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      n.connect(f).connect(g).connect(lado(-0.4)).connect(saida)
      daqui(700, () => { try { n.stop() } catch { /* já parou */ } g.disconnect() })
    }
    // uma rajada é uma frase sendo escrita; depois dela, a pausa de quem procura a palavra seguinte
    const rajada = () => {
      const quantas = Math.round(sorte(4, 22))
      let t = ctx.currentTime
      for (let i = 0; i < quantas; i++) { tecla(t, Math.random() > 0.84); t += sorte(0.085, 0.19) }
      if (Math.random() > 0.45) { sino(t + 0.1); carro(t + 0.35) }
      daqui((t - ctx.currentTime) * 1000 + sorte(900, 5200), rajada)
    }
    daqui(sorte(700, 2500), rajada)
  }

  else if (estacao === 'pendulo') {
    // ---- Relógio de pêndulo: o tique e o taque não são iguais, e é essa diferença que faz o passo soar vivo.
    // De hora em hora, a badalada ----
    const sala = ganho(0.04)
    ruido('marrom').connect(filtro('lowpass', 200)).connect(sala).connect(saida)
    const toque = (t: number, agudo: boolean) => {
      const n = ruido('branco'), g = ganho(0), f = filtro('bandpass', agudo ? 2600 : 1700, 4)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(agudo ? 0.22 : 0.17, t + 0.001)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.035)
      n.connect(f).connect(g).connect(lado(agudo ? -0.18 : 0.18)).connect(saida)
      // a madeira da caixa responde a cada toque, surda
      const o = ctx.createOscillator(), go = ganho(0)
      o.type = 'sine'
      o.frequency.value = agudo ? 330 : 280
      go.gain.setValueAtTime(0, t)
      go.gain.linearRampToValueAtTime(0.035, t + 0.002)
      go.gain.exponentialRampToValueAtTime(0.0001, t + 0.12)
      o.connect(go).connect(saida)
      o.start(t); o.stop(t + 0.15)
      daqui(400, () => { try { n.stop() } catch { /* já parou */ } g.disconnect(); go.disconnect() })
    }
    let par = true
    cada(1000, () => { toque(ctx.currentTime + 0.02, par); par = !par })
    // a badalada: notas graves que demoram a morrer, de longe em longe
    const badalar = () => {
      const quantas = Math.round(sorte(1, 4))
      for (let i = 0; i < quantas; i++) {
        const t = ctx.currentTime + i * 1.9
        const o = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ganho(0)
        o.type = 'sine'; o2.type = 'sine'
        o.frequency.value = 196; o2.frequency.value = 294
        g.gain.setValueAtTime(0, t)
        g.gain.linearRampToValueAtTime(0.1, t + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, t + 2.6)
        o.connect(g); o2.connect(ganho(0.4)).connect(g)
        g.connect(saida)
        o.start(t); o.stop(t + 2.8); o2.start(t); o2.stop(t + 2.8)
        daqui((i * 1900) + 3200, () => g.disconnect())
      }
      daqui(sorte(100000, 240000), badalar)
    }
    daqui(sorte(20000, 70000), badalar)
  }

  else if (estacao === 'trem') {
    // ---- Trem noturno: o vagão balançando sobre os trilhos. O compasso das junções, o rolar contínuo das rodas,
    // e o apito ao longe quando se aproxima de alguma coisa ----
    const rolar = ganho(0.3)
    ruido('marrom').connect(filtro('lowpass', 320)).connect(rolar).connect(saida)
    balanco(rolar.gain, 0.8, 0.06)
    const ar = ganho(0.08)
    ruido('rosa').connect(filtro('bandpass', 1400, 0.6)).connect(ar).connect(saida)

    const junta = (t: number, lad: number) => {
      const n = ruido('branco'), g = ganho(0), f = filtro('bandpass', sorte(220, 480), 2.4)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(sorte(0.14, 0.26), t + 0.004)
      g.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.06, 0.13))
      n.connect(f).connect(g).connect(lado(lad)).connect(saida)
      daqui(500, () => { try { n.stop() } catch { /* já parou */ } g.disconnect() })
    }
    // taca-TAC ... taca-TAC: os dois truques do vagão passando pela mesma junção
    let passo = 0
    cada(640, () => {
      const t = ctx.currentTime + 0.02
      junta(t, -0.35); junta(t + 0.085, -0.35)
      junta(t + 0.3, 0.35); junta(t + 0.385, 0.35)
      if (++passo % 7 === 0) rolar.gain.linearRampToValueAtTime(sorte(0.24, 0.36), ctx.currentTime + 2)
    })
    const apito = () => {
      const t = ctx.currentTime, dur = sorte(1.2, 2.4)
      const g = ganho(0)
      // um apito é um acorde desafinado de tubos; são as batidas entre eles que dão o lamento
      for (const hz of [262, 311, 392, 466]) {
        const o = ctx.createOscillator(), go = ganho(0.25)
        o.type = 'sawtooth'
        o.frequency.value = hz * sorte(0.995, 1.005)
        o.connect(filtro('lowpass', 1200)).connect(go).connect(g)
        o.start(t); o.stop(t + dur + 0.2)
      }
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(sorte(0.06, 0.13), t + 0.35)
      g.gain.setValueAtTime(g.gain.value, t + dur * 0.6)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
      g.connect(lado(sorte(-0.3, 0.3))).connect(saida)
      daqui((dur + 0.5) * 1000, () => g.disconnect())
      daqui(sorte(26000, 75000), apito)
    }
    daqui(sorte(8000, 25000), apito)
  }

  else if (estacao === 'cigarras') {
    // ---- Cigarras de verão: o coro que sobe e desce junto, sem ninguém reger. Cada cigarra é um ruído agudo
    // batido depressa; muitas delas, ligeiramente fora de passo, viram aquela parede de som do meio da tarde ----
    const calor = ganho(0.05)
    ruido('rosa').connect(filtro('highpass', 2000)).connect(calor).connect(saida)
    const coro = ganho(0.5)
    coro.connect(saida)
    relogios.push(deriva(coro.gain, 0.3, 0.72, 5.5))
    for (let i = 0; i < 5; i++) {
      const voz = ganho(0.2)
      const f = filtro('bandpass', sorte(3800, 6400), 9)
      ruido('branco').connect(f).connect(voz).connect(lado(sorte(-0.85, 0.85))).connect(coro)
      // o tremor rápido é o que faz soar cigarra e não chiado; cada uma no seu ritmo
      balanco(voz.gain, sorte(42, 62), 0.19)
      relogios.push(deriva(voz.gain, 0.06, 0.26, sorte(3, 8)))
      relogios.push(deriva(f.frequency, 3600, 6600, sorte(5, 11)))
    }
  }

  else {
    // ---- Lo-fi: acordes macios, uma melodia esparsa, bateria arrastada e o chiado do vinil ----
    const bpm = 72, colcheia = 60 / bpm / 2
    const nota = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12)
    // tudo passa por um filtro quente e por um atraso curto modulado: é o embalo da fita velha
    const calor = filtro('lowpass', 2400, 0.7)
    calor.connect(saida)
    const musica = ganho(0.9)
    musica.connect(calor)
    const fita = ctx.createDelay(0.1)
    fita.delayTime.value = 0.011
    balanco(fita.delayTime, 0.55, 0.0025)
    const mistura = ganho(0.4)
    musica.connect(fita).connect(mistura).connect(calor)
    // eco pontilhado, só para a melodia
    const eco = ctx.createDelay(1)
    eco.delayTime.value = colcheia * 3
    const realim = ganho(0.32)
    const ecoSaida = ganho(0.3)
    eco.connect(realim).connect(eco)
    eco.connect(filtro('lowpass', 1800)).connect(ecoSaida).connect(musica)

    // chiado e estalos do disco
    const vinil = ganho(0.055)
    ruido('rosa').connect(filtro('highpass', 1800)).connect(vinil).connect(saida)
    const disco = ruido('branco')
    cada(140, () => {
      if (Math.random() > 0.5) return
      const t = ctx.currentTime + Math.random() * 0.12
      const e = ganho(0), f = filtro('bandpass', sorte(1200, 5000), 4)
      e.gain.setValueAtTime(0, t)
      e.gain.linearRampToValueAtTime(sorte(0.02, 0.09), t + 0.002)
      e.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.01, 0.04))
      disco.connect(f).connect(e).connect(lado(sorte(-0.6, 0.6))).connect(saida)
      daqui(400, () => { try { disco.disconnect(f); e.disconnect() } catch { /* já saiu */ } })
    })

    // Dm7 · G7 · Cmaj7 · Am7, um compasso cada
    const ACORDES = [[50, 65, 69, 72], [43, 65, 71, 74], [48, 64, 67, 71], [45, 64, 67, 72]]
    const PENTA = [72, 74, 76, 79, 81, 84]
    const bateria = ruido('branco')

    const pad = (midis: number[], t: number, dur: number) => {
      const g = ganho(0)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.12, t + 0.7)
      g.gain.setValueAtTime(0.12, t + dur * 0.75)
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.5)
      g.connect(filtro('lowpass', 1500, 0.6)).connect(musica)
      midis.slice(1).forEach((m, i) => {
        for (const desafina of [-4, 4]) {
          const o = ctx.createOscillator()
          o.type = i % 2 ? 'sine' : 'triangle'
          o.frequency.value = nota(m)
          o.detune.value = desafina
          o.connect(g)
          o.start(t); o.stop(t + dur + 0.8)
        }
      })
      // o baixo, redondo, uma oitava abaixo
      const b = ctx.createOscillator(), bg = ganho(0)
      b.type = 'sine'
      b.frequency.value = nota(midis[0] - 12)
      bg.gain.setValueAtTime(0.0001, t)
      bg.gain.linearRampToValueAtTime(0.22, t + 0.08)
      bg.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.9)
      b.connect(bg).connect(musica)
      b.start(t); b.stop(t + dur)
      daqui((dur + 1.5) * 1000, () => { g.disconnect(); bg.disconnect() })
    }

    const pluck = (midi: number, t: number, forca: number) => {
      const o = ctx.createOscillator(), g = ganho(0), f = filtro('lowpass', 2600, 1.2)
      o.type = 'triangle'
      o.frequency.value = nota(midi)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(forca, t + 0.012)
      g.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.5, 1.1))
      f.frequency.setValueAtTime(3200, t)
      f.frequency.exponentialRampToValueAtTime(900, t + 0.6)
      o.connect(f).connect(g)
      g.connect(musica); g.connect(eco)
      o.start(t); o.stop(t + 1.3)
      daqui(2000, () => g.disconnect())
    }

    const bumbo = (t: number) => {
      const o = ctx.createOscillator(), g = ganho(0)
      o.type = 'sine'
      o.frequency.setValueAtTime(130, t)
      o.frequency.exponentialRampToValueAtTime(46, t + 0.12)
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.5, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3)
      o.connect(g).connect(musica)
      o.start(t); o.stop(t + 0.35)
      daqui(900, () => g.disconnect())
    }
    const caixa = (t: number) => {
      const e = ganho(0), f = filtro('bandpass', 1700, 0.9)
      e.gain.setValueAtTime(0.0001, t)
      e.gain.linearRampToValueAtTime(0.16, t + 0.005)
      e.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
      bateria.connect(f).connect(e).connect(musica)
      daqui(900, () => { try { bateria.disconnect(f); e.disconnect() } catch { /* já saiu */ } })
    }
    const chimbau = (t: number, forca: number) => {
      const e = ganho(0), f = filtro('highpass', 7000)
      e.gain.setValueAtTime(0.0001, t)
      e.gain.linearRampToValueAtTime(forca, t + 0.003)
      e.gain.exponentialRampToValueAtTime(0.0001, t + sorte(0.03, 0.07))
      bateria.connect(f).connect(e).connect(lado(sorte(-0.3, 0.3))).connect(musica)
      daqui(600, () => { try { bateria.disconnect(f); e.disconnect() } catch { /* já saiu */ } })
    }

    // relógio adiantado: agenda sempre um pouco à frente, para o compasso não tropeçar
    let passo = 0, quando = ctx.currentTime + 0.15
    cada(40, () => {
      while (quando < ctx.currentTime + 0.4) {
        const noCompasso = passo % 8
        // o suingue atrasa as colcheias de contratempo
        const t = quando + (noCompasso % 2 ? colcheia * 0.18 : 0)
        if (noCompasso === 0) pad(ACORDES[Math.floor(passo / 8) % 4], t, colcheia * 8)
        if (noCompasso === 0 || noCompasso === 3 || (noCompasso === 6 && Math.random() > 0.5)) bumbo(t)
        if (noCompasso === 2 || noCompasso === 6) caixa(t)
        if (Math.random() > 0.2) chimbau(t, noCompasso % 2 ? sorte(0.02, 0.05) : sorte(0.05, 0.1))
        if (Math.random() > 0.62) pluck(PENTA[Math.floor(Math.random() * PENTA.length)], t, sorte(0.06, 0.14))
        quando += colcheia
        passo++
      }
    })
  }

  return { parar }
}

/**
 * A mesa: várias estações tocando juntas, cada uma com o seu próprio volume (RF09). Um contexto de áudio só,
 * um limitador no fim para a soma não estourar, e cada estação entra e sai com um fade para não estalar.
 * Nada toca sozinho — quem liga é sempre um gesto de quem está escrevendo.
 */
export function abrirMesa(geral: number) {
  const ctx = new AudioContext()
  const mestre = ctx.createGain()
  mestre.gain.value = geral
  const limite = ctx.createDynamicsCompressor()
  limite.threshold.value = -14
  limite.ratio.value = 8
  mestre.connect(limite).connect(ctx.destination)
  const tocando = new Map<Estacao, { bus: GainNode; peca: Peca }>()

  const ligar = (e: Estacao, v: number) => {
    if (tocando.has(e)) { volumeDe(e, v); return }
    const bus = ctx.createGain()
    bus.gain.value = 0
    bus.connect(mestre)
    const peca = montar(e, ctx, bus)
    bus.gain.linearRampToValueAtTime(v * NIVEL[e], ctx.currentTime + 0.8)
    tocando.set(e, { bus, peca })
  }
  const desligar = (e: Estacao) => {
    const t = tocando.get(e)
    if (!t) return
    tocando.delete(e)
    t.peca.parar?.()
    try {
      t.bus.gain.cancelScheduledValues(ctx.currentTime)
      t.bus.gain.setValueAtTime(t.bus.gain.value, ctx.currentTime)
      t.bus.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.35)
    } catch { /* o contexto já estava indo embora */ }
    setTimeout(() => { try { t.bus.disconnect() } catch { /* já foi */ } }, 450)
  }
  const volumeDe = (e: Estacao, v: number) => {
    const t = tocando.get(e)
    if (!t) return
    t.bus.gain.cancelScheduledValues(ctx.currentTime)
    t.bus.gain.linearRampToValueAtTime(v * NIVEL[e], ctx.currentTime + 0.08)
  }
  return {
    ligar, desligar, volumeDe,
    /** o volume de tudo junto, que é o que a barra geral mexe */
    volumeGeral: (v: number) => { mestre.gain.cancelScheduledValues(ctx.currentTime); mestre.gain.linearRampToValueAtTime(v, ctx.currentTime + 0.08) },
    /** o navegador só deixa o som começar depois de um gesto; isto acorda o contexto quando ele vem */
    acordar: () => { if (ctx.state === 'suspended') void ctx.resume() },
    quaisTocam: () => [...tocando.keys()],
    fechar: () => {
      tocando.forEach((t, e) => { t.peca.parar?.(); desligar(e) })
      try {
        mestre.gain.cancelScheduledValues(ctx.currentTime)
        mestre.gain.linearRampToValueAtTime(0, ctx.currentTime + 0.3)
      } catch { /* já estava fechando */ }
      setTimeout(() => void ctx.close(), 420)
    },
  }
}
export type Mesa = ReturnType<typeof abrirMesa>

/**
 * Os controles de mídia do sistema (RF09): a tecla do teclado, o botão do fone, a tela de bloqueio do celular.
 * Para o sistema reconhecer o Entretramas como algo que toca, é preciso haver um elemento de áudio de verdade
 * tocando — então mantemos um silêncio em laço, que não se ouve e só serve de âncora para esses controles.
 */
export function ancorar(titulo: string, tocar: () => void, parar: () => void) {
  if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return null
  const el = document.createElement('audio')
  el.loop = true
  // um segundo de silêncio em WAV, pequeno o bastante para caber aqui dentro
  el.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAAAA'
  el.volume = 0.0001
  void el.play().catch(() => { /* sem gesto ainda; os controles aparecem na próxima vez */ })
  const ms = navigator.mediaSession
  ms.metadata = new MediaMetadata({ title: titulo, artist: 'Rádio Ecos', album: 'Entretramas' })
  ms.playbackState = 'playing'
  ms.setActionHandler('play', () => { tocar(); ms.playbackState = 'playing'; void el.play().catch(() => {}) })
  ms.setActionHandler('pause', () => { parar(); ms.playbackState = 'paused' })
  ms.setActionHandler('stop', () => { parar(); ms.playbackState = 'paused' })
  return {
    nome: (t: string) => { ms.metadata = new MediaMetadata({ title: t, artist: 'Rádio Ecos', album: 'Entretramas' }) },
    estado: (tocandoAgora: boolean) => { ms.playbackState = tocandoAgora ? 'playing' : 'paused'; if (tocandoAgora) void el.play().catch(() => {}) },
    soltar: () => {
      el.pause(); el.src = ''
      ms.playbackState = 'none'
      ms.metadata = null
      for (const a of ['play', 'pause', 'stop'] as const) { try { ms.setActionHandler(a, null) } catch { /* o navegador não conhece esta ação */ } }
    },
  }
}
export type Ancora = ReturnType<typeof ancorar>

/**
 * O que cada cenário pede de som, quando pede (RF09). É um convite e nunca uma imposição: som e cenário seguem
 * independentes, e quem escolhe a Noite chuvosa em silêncio continua em silêncio se quiser (RN06).
 */
export const SOM_DO_CENARIO: Record<string, Estacao> = {
  chuva: 'telhado', mansao: 'trovoada', refugio: 'lareira', mar: 'mar',
  aurora: 'vento', floresta: 'floresta', florestalunar: 'floresta', noite: 'grilos',
  cafe: 'cafe', biblioteca: 'biblioteca', mestres: 'pendulo',
  colinas: 'cigarras', vila: 'pendulo', cidade: 'trem', santuario: 'vento',
}

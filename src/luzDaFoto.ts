// A fotografia atrás da oficina e o texto na frente dela. Uma foto escura esconde a letra escura da paleta clara, e
// uma foto clara esconde a letra clara da paleta escura. Aqui se mede a luz da foto e se decide se a paleta que o
// escritor escolheu aguenta; quando não aguenta, a oficina veste o par dela, claro ou escuro, só enquanto aquela
// foto estiver no fundo. A escolha guardada não muda: trocou a foto, a paleta volta.
import { useEffect, useState } from 'react'
import { contraste, deHex, luz, pixelsDaImagem, type PaletaPropria } from './paletaAuto'
import type { Ambiente } from './ambientes'

/** Quanto da foto cai em cada uma das dezesseis faixas de claridade, do preto ao branco. */
type Faixas = number[]
const CHAVE = 'entretramas:luz-fotos', LEMBRADAS = 60

const lidas: Map<string, Faixas> = (() => {
  try {
    const v = JSON.parse(localStorage.getItem(CHAVE) ?? '[]')
    return new Map(Array.isArray(v) ? v.filter(x => Array.isArray(x) && typeof x[0] === 'string' && Array.isArray(x[1]) && x[1].length === 16) : [])
  } catch { return new Map() }
})()
const pedidas = new Map<string, Promise<Faixas | null>>()

/** O cinza (0 a 255) que tem a mesma luz da cor: é nele que os véus por cima da foto se misturam. */
function cinzaDe(cor: [number, number, number]) {
  const l = luz(cor)
  return 255 * (l <= 0.0031308 ? l * 12.92 : 1.055 * l ** (1 / 2.4) - 0.055)
}

function medir(chave: string, url: string) {
  const ja = pedidas.get(chave)
  if (ja) return ja
  const p = pixelsDaImagem(url).then(d => {
    const f: Faixas = Array(16).fill(0)
    for (let i = 0; i < d.length; i += 4) {
      f[Math.min(15, Math.floor(cinzaDe([d[i], d[i + 1], d[i + 2]]) / 16))]++
    }
    const faixas = f.map(n => Math.round(n / (d.length / 4) * 1000) / 1000)
    lidas.set(chave, faixas)
    // lembrada entre visitas, para a oficina já abrir com a paleta certa em vez de trocar diante dos olhos
    try { localStorage.setItem(CHAVE, JSON.stringify([...lidas].slice(-LEMBRADAS))) } catch { /* sem espaço: mede de novo na próxima */ }
    return faixas
  }).catch(() => { pedidas.delete(chave); return null })
  pedidas.set(chave, p)
  return p
}

/** A luz da foto do ambiente, ou nulo: não é foto, ainda não foi lida, ou o acervo não deixa ler. */
export function useLuzDaFoto(amb: Ambiente | null): Faixas | null {
  const url = amb?.foto?.miniatura ?? amb?.proprio?.dados
  // a imagem enviada pode ser trocada sem mudar de nome: o tamanho e a data entram na chave
  const chave = amb && url ? `${amb.id}:${amb.proprio?.em ?? ''}:${url.length}` : ''
  const [, chegou] = useState('')
  useEffect(() => {
    if (!chave || !url || lidas.has(chave)) return
    let vivo = true
    void medir(chave, url).then(f => { if (vivo && f) chegou(chave) })
    return () => { vivo = false }
  }, [chave, url])
  return lidas.get(chave) ?? null
}

/** Os controles de Aparência que mudam a foto na tela, os dois de 0 a 1. */
export interface Ajustes { luz: number; escurecer: number }
/** As cores de uma paleta que decidem a leitura: o texto, o secundário e o fundo que aparece quando a foto perde luz. */
type Cores = readonly [texto: string, suave: string, fundo: string]

/**
 * A parte da foto em que se lê o texto corrido (4,5:1) e o secundário (3:1). A conta refaz as camadas da folha de
 * estilo, na mesma ordem: a foto perde luz sobre o fundo da paleta, recebe o escurecimento e, por fim, o véu do tom.
 */
function legivel(f: Faixas, escura: boolean, [texto, suave, fundo]: Cores, a: Ajustes) {
  const t = deHex(texto), s = deHex(suave), base = cinzaDe(deHex(fundo))
  return f.reduce((soma, parte, i) => {
    const g = ((i * 16 + 8) * a.luz + base * (1 - a.luz)) * (1 - a.escurecer), v = escura ? g * 0.58 : g * 0.72 + 255 * 0.28
    return contraste(t, [v, v, v]) >= 4.5 && contraste(s, [v, v, v]) >= 3 ? soma + parte : soma
  }, 0)
}
const CLARA: Cores = ['#2a211c', '#675a4c', '#f0ebe0'], ESCURA: Cores = ['#dfe3f2', '#a3abc6', '#0c1424']

/** O par de cada paleta no outro tom, o mais parecido em cor. Só paletas abertas a todos. */
const PAR: Record<string, string> = {
  pergaminho: 'esmeralda', bosque: 'esmeralda', nevoa: 'cosmos', grafite: 'cosmos', alvorada: 'cosmos', oceano: 'aurora',
  rosa: 'cidade', lavanda: 'cidade', bordo: 'deserto', terracota: 'deserto', ambar: 'deserto',
  esmeralda: 'pergaminho', aurora: 'nevoa', cosmos: 'nevoa', cidade: 'nevoa', deserto: 'alvorada',
}

export interface PaletaEmUso { skin: string; propria: PaletaPropria | null; escura: boolean; /** a foto pediu outra paleta que não a escolhida */ ajustada: boolean; /** falso quando não há foto lida, e nada foi decidido */ medida: boolean }

export function paletaSobreFoto(f: Faixas | null, skin: string, skinEscura: boolean, propria: PaletaPropria | null, ajustes: Ajustes): PaletaEmUso {
  const escura = propria ? propria.escura : skinEscura
  const fica: PaletaEmUso = { skin, propria, escura, ajustada: false, medida: !!f }
  if (!f) return fica
  const minhas: Cores = propria ? [propria.vars['--texto'], propria.vars['--suave'], propria.vars['--fundo']] : escura ? ESCURA : CLARA
  const agora = legivel(f, escura, minhas, ajustes)
  // só troca quando o texto se perde mesmo, e quando o outro tom de fato resolve melhor
  if (agora >= 0.85 || legivel(f, !escura, escura ? CLARA : ESCURA, ajustes) <= agora) return fica
  // a paleta própria pode ter tom diferente da pronta que está por baixo: aí a pronta já serve
  return { skin: skinEscura === escura ? PAR[skin] ?? (escura ? 'pergaminho' : 'esmeralda') : skin, propria: null, escura: !escura, ajustada: true, medida: true }
}

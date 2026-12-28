import { useEffect, useRef } from 'react'
import { useApp } from './store'
import { identidade, STRELLA } from './extracao'
import type { Config, FotoCenario } from './types'

/**
 * As preferências que são do escritor, e não do navegador (RF04, RN02, CA02). Quem entra de outro computador
 * encontra a biblioteca como a deixou: a mesma vista, a mesma ordem, a mesma atmosfera.
 *
 * O que NÃO vem para cá, de propósito: as autorizações da Strella e da validação, que são consentimento e se dão
 * em cada aparelho; o endereço e o modelo do provedor, que são configuração de máquina; e o manuscrito, que viaja
 * cifrado por outro caminho. Preferência é só o jeito de olhar.
 */
const GUARDADAS = [
  'vistaEstante', 'ordemEstante', 'ordemSentido',
  'skin', 'cenario', 'ambiente', 'escurecer', 'luzCenario', 'favoritos', 'animacao',
  'blurPainel', 'blurCenario', 'transparencia', 'paletaPropria', 'fotos', 'metaDia', 'somConquistas', 'avisosPenas',
] as const satisfies readonly (keyof Config)[]

type Guardada = (typeof GUARDADAS)[number]
export type Preferencias = Partial<Pick<Config, Guardada>>

/**
 * As fotografias que vão para a conta. Cada uma é só o endereço e o crédito, mas sessenta delas podem passar do que a
 * conta guarda: entram primeiro a que está em uso e as da coleção, depois as mais novas, até encher.
 */
const LETRAS_DE_FOTOS = 40_000
function queCabem(config: Config) {
  const usa = (id: string) => (config.ambiente === 'foto:' + id ? 2 : config.favoritos?.includes('foto:' + id) ? 1 : 0)
  let sobra = LETRAS_DE_FOTOS
  const ficam = new Set([...(config.fotos ?? [])].sort((a, b) => usa(b.id) - usa(a.id)).filter(f => (sobra -= JSON.stringify(f).length) >= 0).map(f => f.id))
  return config.fotos!.filter(f => ficam.has(f.id))
}
/** Junta as fotografias deste aparelho às da conta, sem repetir. */
const juntarFotos = (a: FotoCenario[], b: FotoCenario[]) => [...a, ...b.filter(f => !a.some(x => x.id === f.id))].slice(0, 60)

/** Só o que é preferência, e só o que existe: enviar `undefined` apagaria do outro aparelho o que nunca foi mexido. */
export function sodasPreferencias(config: Config): Preferencias {
  const saida: Record<string, unknown> = {}
  for (const k of GUARDADAS) if (config[k] !== undefined) saida[k] = config[k]
  if (config.fotos) saida.fotos = queCabem(config)
  return saida as Preferencias
}

async function pedir(rota: string, corpo: Record<string, unknown> = {}) {
  const r = await fetch(`${STRELLA}/preferencias/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.erro || 'As preferências não responderam agora.')
  return j
}

/**
 * Liga as preferências deste navegador às da conta. Ao entrar, o que está guardado na conta vence o que está
 * aqui — é ele que atravessou os aparelhos. Depois, toda mudança volta para lá.
 *
 * Sem rede, sem conta ou com o serviço fora do ar, nada quebra: a cópia local continua valendo e ninguém perde
 * a oficina que montou (RN09). O que não vai acontecer é o silêncio da primeira resposta apagar o que já existia
 * na conta — enquanto ela não chega, este navegador não escreve nada lá.
 */
export function usePreferenciasDaConta() {
  const conta = useApp(s => s.sub.conta)
  const config = useApp(s => s.config)
  const setConfig = useApp(s => s.setConfig)
  /** o que a conta já sabe; nulo enquanto a primeira resposta não chega, e é esse nulo que trava a escrita */
  const sabido = useRef<string | null>(null)

  useEffect(() => {
    sabido.current = null
    if (!conta) return
    let vivo = true
    void pedir('ler').then(r => {
      if (!vivo) return
      const prefs = (r.prefs ?? null) as Preferencias | null
      // conta sem preferência nenhuma: as deste navegador é que viram as da conta, na primeira gravação
      sabido.current = JSON.stringify(prefs ?? {})
      // as fotos guardadas antes de elas viajarem existem só aqui: na primeira vez somam-se às da conta, em vez de sumir
      const aqui = useApp.getState().config, email = useApp.getState().sub.conta?.email
      const fotos = !aqui.fotosDaConta ? juntarFotos(prefs?.fotos ?? [], aqui.fotos ?? []) : aqui.fotosDaConta === email ? prefs?.fotos : prefs?.fotos ?? []
      setConfig({ ...(prefs ?? {}), ...(fotos ? { fotos } : {}), fotosDaConta: email })
    }).catch(() => { /* sem rede; a cópia local continua valendo (RN09) */ })
    return () => { vivo = false }
  }, [conta])

  const agora = JSON.stringify(sodasPreferencias(config))
  useEffect(() => {
    if (!conta || sabido.current === null || sabido.current === agora) return
    sabido.current = agora
    void pedir('guardar', { prefs: JSON.parse(agora) }).catch(() => { /* sem rede; volta a tentar na próxima mudança */ })
  }, [conta, agora])
}

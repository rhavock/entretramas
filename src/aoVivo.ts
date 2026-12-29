// A tela aberta acompanha a sala sem recarregar: um pedido fica esperando no serviço e volta quando algo muda, já com o
// estado confirmado. Só roda com a página à vista; quem volta de outra aba ou de uma queda pergunta na hora o que perdeu.
import { useEffect, useRef, useState } from 'react'

const ESPERAS = [1000, 2000, 5000, 10_000]
export type Ligacao = 'ligada' | 'reconectando'
export interface ComRev { rev: number }

/**
 * `perguntar` recebe a revisão que a tela já tem e devolve o estado novo, ou `igual` se nada mudou no tempo de espera.
 * `aplicar` só recebe o que não é mais velho que o que está na tela. `recusou` trata acesso perdido, e a espera termina.
 */
export function useAoVivo<T extends ComRev>(chave: string, rev: number | null, perguntar: (rev: number, signal: AbortSignal) => Promise<T | { igual: true; rev: number }>, aplicar: (r: T) => void, recusou: (e: Error & { status?: number }) => void): Ligacao {
  const [estado, setEstado] = useState<Ligacao>('ligada')
  const agora = useRef({ rev, perguntar, aplicar, recusou })
  agora.current = { rev, perguntar, aplicar, recusou }
  const ligado = rev !== null
  useEffect(() => {
    if (!ligado) return
    let vez = 0, parar = () => {}
    const rodar = async () => {
      parar()
      const minha = ++vez, corte = new AbortController()
      parar = () => corte.abort()
      let falhas = 0
      while (minha === vez && document.visibilityState === 'visible') {
        const antes = agora.current.rev ?? 0, t0 = Date.now()
        try {
          // depois de uma falha pede-se tudo, que responde na hora: a tela sabe logo que a ligação voltou, e nada se perde
          const r = await agora.current.perguntar(falhas ? 0 : antes, corte.signal)
          if (minha !== vez) return
          falhas = 0; setEstado('ligada')
          if (!('igual' in r) && r.rev >= (agora.current.rev ?? 0)) agora.current.aplicar(r)
          // o estado novo precisa chegar à tela antes da próxima pergunta; e um serviço que responda na hora não vira um laço sem freio
          await new Promise(ok => setTimeout(ok, Date.now() - t0 < 200 ? 400 : 30))
        } catch (e) {
          if (minha !== vez || corte.signal.aborted) return
          const s = (e as { status?: number }).status
          if (s === 401 || s === 403 || s === 404) return agora.current.recusou(e as Error)
          if (falhas) setEstado('reconectando') // uma falha só, que passa na tentativa seguinte, não vira aviso
          const pausa = ESPERAS[Math.min(falhas++, ESPERAS.length - 1)]
          await new Promise<void>(ok => { const t = setTimeout(ok, pausa); corte.signal.addEventListener('abort', () => { clearTimeout(t); ok() }) })
        }
      }
    }
    const voltou = () => { if (document.visibilityState === 'visible') void rodar(); else { vez++; parar() } }
    document.addEventListener('visibilitychange', voltou); window.addEventListener('online', voltou); window.addEventListener('pageshow', voltou)
    void rodar()
    return () => { vez++; parar(); document.removeEventListener('visibilitychange', voltou); window.removeEventListener('online', voltou); window.removeEventListener('pageshow', voltou) }
  }, [chave, ligado])
  return estado
}

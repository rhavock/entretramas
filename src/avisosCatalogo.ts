// Os avisos do catálogo: o que a moderação decidiu sobre a obra de alguém e, para quem modera, o quanto há na fila.
//
// O serviço não manda e-mail nem empurra nada: o app pergunta ao abrir, ao voltar para a janela depois de um tempo e
// sempre que a página do catálogo se abre. Os avisos da pessoa saem no sino do topo, junto
// com os da Comunidade; o tamanho da fila, no menu de quem modera.
import { useEffect } from 'react'
import { create } from 'zustand'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'
import { useApp } from './store'

export interface Aviso { id: string; livro: string; titulo: string; tipo: string; motivo: string; em: number; lido: boolean }
export interface FilaCatalogo { cadastros: number; reenvios: number; autorias: number; correcoes: number; denuncias: number }
interface Estado { avisos: Aviso[]; novos: number; fila: FilaCatalogo | null }

const VAZIO: Estado = { avisos: [], novos: 0, fila: null }
const FOLGA = 5 * 60_000
export const useAvisosCatalogo = create<Estado>(() => VAZIO)
/** O que cada aviso diz a quem o recebe, depois do título da obra. */
export const FRASE_CATALOGO: Record<string, string> = {
  aprovacao: 'foi aprovada e está no catálogo', recusa: 'teve o cadastro recusado; dá para corrigir e reenviar',
  'autoria-aceita': 'agora tem a sua autoria confirmada', 'autoria-recusada': 'teve o pedido de autoria recusado',
  'correcao-aceita': 'recebeu a correção que você pediu', 'correcao-recusada': 'teve o pedido de correção recusado',
}
export const naFila = (f: FilaCatalogo | null) => (f ? f.cadastros + f.autorias + f.correcoes + f.denuncias : 0)

let ultima = 0
/** Pergunta ao serviço. Sem resposta, fica o que já se sabia: aviso não é coisa que mereça mensagem de erro. */
export async function buscarAvisos(rota: 'avisos' | 'avisos-lidos' = 'avisos', corpo: Record<string, unknown> = {}) {
  const sessao = useApp.getState().sub.conta?.sessao
  if (!STRELLA || !EXIGE_CONVITE || !sessao) return void useAvisosCatalogo.setState(VAZIO)
  ultima = Date.now()
  try {
    const r = await fetch(`${STRELLA}/catalogo/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
    const v = r.ok ? (await r.json()) as Estado : null
    // a conta pode ter saído, ou trocado, enquanto a resposta vinha
    if (v && Array.isArray(v.avisos) && useApp.getState().sub.conta?.sessao === sessao) useAvisosCatalogo.setState({ avisos: v.avisos, novos: v.novos, fila: v.fila })
  } catch { /* sem internet: tenta na próxima volta */ }
}

/** A fila por extenso: "2 cadastros (1 reenviado), 1 correção". */
export function filaPorExtenso(f: FilaCatalogo) {
  const q = (n: number, um: string, varios: string) => (n ? [`${n} ${n === 1 ? um : varios}`] : [])
  return [...q(f.cadastros, 'cadastro', 'cadastros').map(x => x + (f.reenvios ? ` (${f.reenvios} ${f.reenvios === 1 ? 'reenviado' : 'reenviados'})` : '')),
    ...q(f.autorias, 'autoria', 'autorias'), ...q(f.correcoes, 'correção', 'correções'), ...q(f.denuncias, 'denúncia', 'denúncias')].join(', ')
}

/** Mantém os avisos em dia enquanto o app está aberto. */
export function useVigiaDeAvisos() {
  const sessao = useApp(s => s.sub.conta?.sessao)
  useEffect(() => {
    useAvisosCatalogo.setState(VAZIO)
    void buscarAvisos()
    const voltou = () => { if (document.visibilityState === 'visible' && Date.now() - ultima > FOLGA) void buscarAvisos() }
    document.addEventListener('visibilitychange', voltou)
    const id = setInterval(voltou, FOLGA)
    return () => { document.removeEventListener('visibilitychange', voltou); clearInterval(id) }
  }, [sessao])
}

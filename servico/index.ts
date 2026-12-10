// Serviço da Strella publicado (Cloudflare Worker): recebe o pedido do site, chama o Gemini com a chave guardada aqui
// e devolve o resultado. A chave (GEMINI_API_KEY) é um segredo do Worker; o navegador do autor nunca a vê.
import { tratar } from './gemini'
import { portal, ehRecusa, type Banco } from './portal'
import { nuvem } from './nuvem'

interface Env {
  GEMINI_API_KEY: string
  /** Sites que podem usar o serviço, separados por vírgula. */
  ORIGENS: string
  /** Convites do teste fechado: JSON { "CODIGO": "nome de quem recebeu" }. Segredo do Worker; sem ele, o serviço fica aberto aos sites autorizados. */
  CONVITES?: string
  /** Banco do Portal do Escritor (D1). */
  PORTAL?: Banco
  LIMITE?: { limit(o: { key: string }): Promise<{ success: boolean }> }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origem = req.headers.get('Origin') ?? ''
    const permitida = env.ORIGENS.split(',').map(s => s.trim()).includes(origem)
    const cors = { 'Access-Control-Allow-Origin': permitida ? origem : 'null', 'Access-Control-Allow-Headers': 'Content-Type, X-Convite', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (!permitida) return new Response(null, { status: 403, headers: cors })

    // freio de abuso: poucos pedidos por minuto para cada endereço
    const caminho = new URL(req.url).pathname
    const noPortal = caminho.startsWith('/portal/') // o Portal não gasta IA e já exige convite: fica fora do freio
    const naNuvem = caminho.startsWith('/nuvem/') // a cópia na nuvem também: só convidados, com tamanho limitado por pessoa
    const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip'
    if (req.method === 'POST' && !noPortal && !naNuvem && env.LIMITE && !(await env.LIMITE.limit({ key: ip })).success)
      return new Response(JSON.stringify({ erro: 'Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.' }), { status: 429, headers: { ...cors, 'Content-Type': 'application/json' } })

    // teste fechado: a IA só atende quem tem convite; a rota /convite confere um código
    const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
    if (env.CONVITES && req.method === 'POST') {
      let convites: Record<string, string> = {}
      try { convites = JSON.parse(env.CONVITES) } catch { return json(500, { erro: 'A lista de convites do serviço está mal formada.' }) }
      const limpar = (c: unknown) => String(c ?? '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '')
      const nomeDe = (c: unknown) => { const alvo = limpar(c); return alvo ? Object.entries(convites).find(([k]) => limpar(k) === alvo)?.[1] : undefined }
      if (caminho === '/convite') {
        const corpo = (await req.json().catch(() => null)) as { codigo?: string } | null
        const nome = nomeDe(corpo?.codigo)
        return nome === undefined ? json(401, { erro: 'Este código de convite não foi reconhecido. Confira se digitou como recebeu.' }) : json(200, { ok: true, nome })
      }
      const eu = nomeDe(req.headers.get('X-Convite'))
      if (eu === undefined) return json(401, { erro: 'Esta área é só para convidados do teste fechado. Entre de novo com o seu código de convite.' })
      if (naNuvem) {
        if (!env.PORTAL) return json(503, { erro: 'A nuvem ainda não foi ligada neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await nuvem(env.PORTAL, caminho.slice(7), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A nuvem não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noPortal) {
        if (!env.PORTAL) return json(503, { erro: 'O Portal ainda não foi ligado neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await portal(env.PORTAL, caminho.slice(8), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O Portal não respondeu agora. Tente de novo em instantes.' })
        }
      }
    }
    if (noPortal || naNuvem) return json(404, { erro: 'O Portal e a nuvem só funcionam com convites.' })

    return tratar(req, caminho, env.GEMINI_API_KEY, cors)
  },
}

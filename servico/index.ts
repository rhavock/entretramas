// Serviço da Strella publicado (Cloudflare Worker): recebe o pedido do site, chama o Gemini com a chave guardada aqui
// e devolve o resultado. A chave (GEMINI_API_KEY) é um segredo do Worker; o navegador do autor nunca a vê.
import { tratar } from './gemini'

interface Env {
  GEMINI_API_KEY: string
  /** Sites que podem usar o serviço, separados por vírgula. */
  ORIGENS: string
  /** Convites do teste fechado: JSON { "CODIGO": "nome de quem recebeu" }. Segredo do Worker; sem ele, o serviço fica aberto aos sites autorizados. */
  CONVITES?: string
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
    const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip'
    if (req.method === 'POST' && env.LIMITE && !(await env.LIMITE.limit({ key: ip })).success)
      return new Response(JSON.stringify({ erro: 'Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.' }), { status: 429, headers: { ...cors, 'Content-Type': 'application/json' } })

    // teste fechado: a IA só atende quem tem convite; a rota /convite confere um código
    const caminho = new URL(req.url).pathname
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
      if (nomeDe(req.headers.get('X-Convite')) === undefined) return json(401, { erro: 'A Strella está disponível só para convidados do teste fechado. Entre de novo com o seu código de convite.' })
    }

    return tratar(req, caminho, env.GEMINI_API_KEY, cors)
  },
}

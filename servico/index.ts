// Serviço da Strella publicado (Cloudflare Worker): recebe o pedido do site, chama o Gemini com a chave guardada aqui
// e devolve o resultado. A chave (GEMINI_API_KEY) é um segredo do Worker; o navegador do autor nunca a vê.
import { tratar } from './gemini'
import { portal, ehRecusa, type Banco } from './portal'
import { nuvem } from './nuvem'
import { conta, contarIA, quemE } from './conta'
import { sinc } from './sinc'
import { penas, marcarAnalise } from './penas'
import { Falha } from './gemini'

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
    const cors = { 'Access-Control-Allow-Origin': permitida ? origem : 'null', 'Access-Control-Allow-Headers': 'Content-Type, X-Convite, X-Sessao', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', Vary: 'Origin' }
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors })
    if (!permitida) return new Response(null, { status: 403, headers: cors })

    // freio de abuso: poucos pedidos por minuto para cada endereço
    const caminho = new URL(req.url).pathname
    const noPortal = caminho.startsWith('/portal/') // o Portal não gasta IA e já exige convite: fica fora do freio
    const naSinc = caminho.startsWith('/sinc/') // a sincronização também: só quem entrou, com tamanho limitado por livro
    const nasPenas = caminho.startsWith('/penas/') // as penas também: só quem entrou na conta, com limite próprio de validações por dia
    const naNuvem = caminho.startsWith('/nuvem/') // a cópia na nuvem também: só convidados, com tamanho limitado por pessoa
    const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip'
    if (req.method === 'POST' && !noPortal && !naNuvem && !naSinc && !nasPenas && env.LIMITE && !(await env.LIMITE.limit({ key: ip })).success)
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
      // contas: cadastro, entrada, sessão e exclusão
      if (caminho.startsWith('/conta/')) {
        if (!env.PORTAL) return json(503, { erro: 'As contas ainda não foram ligadas neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await conta(env.PORTAL, caminho.slice(7), req.headers.get('X-Sessao'), corpo, nomeDe)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O serviço de contas não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // quem pede: a conta em que a pessoa entrou ou, para quem ainda não criou conta, o convite
      const sessao = env.PORTAL ? await quemE(env.PORTAL, req.headers.get('X-Sessao')).catch(() => null) : null
      const eu = sessao?.dono ?? nomeDe(req.headers.get('X-Convite'))
      if (eu === undefined) return json(401, { erro: 'Entre na sua conta para usar esta área.' })
      // convite que já virou conta deixa de valer sozinho: o que é da conta só abre com e-mail e senha
      if (!sessao && env.PORTAL && (await env.PORTAL.prepare('SELECT 1 AS x FROM contas WHERE dono = ?').bind(eu).first().catch(() => null)))
        return json(401, { erro: 'Este convite já está ligado a uma conta. Entre com o e-mail e a senha dela, em Conta e planos.' })
      if (nasPenas) {
        if (!env.PORTAL) return json(503, { erro: 'As penas ainda não foram ligadas neste serviço.' })
        if (!sessao) return json(401, { erro: 'Entre na sua conta para acumular penas.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const banco = env.PORTAL
        try { return json(200, await penas(banco, caminho.slice(7), sessao.dono, corpo, env.GEMINI_API_KEY, async () => { if (!sessao.convidado) await contarIA(banco, sessao.dono) })) } catch (e) {
          if (e instanceof Falha) return json(e.status, { erro: e.message === 'sem-cota' ? 'O serviço de IA está sem cota no momento.' : e.message })
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'As penas não responderam agora. Tente de novo em instantes.' })
        }
      }
      if (naSinc) {
        if (!env.PORTAL) return json(503, { erro: 'A sincronização ainda não foi ligada neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await sinc(env.PORTAL, caminho.slice(6), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A sincronização não respondeu agora. Tente de novo em instantes.' })
        }
      }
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
      // a IA atende qualquer conta, mas quem não veio por convite tem um limite de pedidos por dia
      if (sessao && !sessao.convidado && env.PORTAL) {
        try { await contarIA(env.PORTAL, sessao.dono) } catch (e) { if (ehRecusa(e)) return json(e.status, { erro: e.message }) }
      }
    }
    if (noPortal || naNuvem || naSinc || nasPenas) return json(404, { erro: 'O Portal e a nuvem só funcionam com o serviço de contas ligado.' })

    const resp = await tratar(req, caminho, env.GEMINI_API_KEY, cors)
    // conquista "Entre Estrelas": a primeira análise com a Strella feita por uma conta
    if (resp.ok && req.method === 'POST' && (caminho === '/extrair' || caminho === '/revisar') && env.PORTAL && env.CONVITES) {
      const s = await quemE(env.PORTAL, req.headers.get('X-Sessao')).catch(() => null)
      if (s) await marcarAnalise(env.PORTAL, s.dono).catch(() => {})
    }
    return resp
  },
}

// Serviço da Strella publicado (Cloudflare Worker): recebe o pedido do site, chama o Gemini com a chave guardada aqui
// e devolve o resultado. A chave (GEMINI_API_KEY) é um segredo do Worker; o navegador do autor nunca a vê.
import { tratar } from './gemini'
import { portal, ehRecusa, type Banco } from './portal'
import { nuvem } from './nuvem'
import { comunidade } from './comunidade'
import { catalogo } from './catalogo'
import { conta, contarIA, contarPalavra, quemE, TERMOS_VERSAO } from './conta'
import { admin, conviteLivre, ehAdmin, limparCodigo } from './admin'
import { sinc } from './sinc'
import { privacidade, verificarCertificado } from './privacidade'
import { penas, marcarAnalise } from './penas'
import { perfil } from './perfil'
import { feed } from './feed'
import { beta, leitura } from './beta'
import { cenarios } from './cenarios'
import { preferencias } from './preferencias'
import { Falha } from './gemini'
import { antesDaIA, fimDe, gastarImagem, uso } from './uso'

interface Env {
  GEMINI_API_KEY: string
  /** Sites que podem usar o serviço, separados por vírgula. */
  ORIGENS: string
  /** Convites do teste fechado: JSON { "CODIGO": "nome de quem recebeu" }. Segredo do Worker; sem ele, o serviço fica aberto aos sites autorizados. */
  CONVITES?: string
  /** E-mails das contas que abrem o painel de administração, separados por vírgula. Segredo do Worker. */
  ADMINS?: string
  /** Credencial do Openverse para a busca de cenários. Segredo do Worker; sem ela a busca funciona, mas com a cota
      minguada de quem chega sem se identificar — o cache do serviço é o que faz ela render. Nunca vai ao navegador. */
  OPENVERSE?: string
  /** Chave do Google Books, guardada com `wrangler secret put GOOGLE_BOOKS`. Sem ela a fonte simplesmente não
   *  entra na busca; com ela, o catálogo passa a achar livro brasileiro por título. Nunca vai ao navegador. */
  GOOGLE_BOOKS?: string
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
    const naComunidade = caminho.startsWith('/comunidade/') // a Comunidade também: só quem entrou na conta, com limites próprios de publicação
    const naSinc = caminho.startsWith('/sinc/') // a sincronização também: só quem entrou, com tamanho limitado por livro
    const noCatalogo = caminho.startsWith('/catalogo/') // o catálogo literário: leitura e avaliação de quem entrou na conta
    const noAdmin = caminho.startsWith('/admin/') // o painel só abre para administradores
    const nasPenas = caminho.startsWith('/penas/') // as penas também: só quem entrou na conta, com limite próprio de validações por dia
    const noUso = caminho.startsWith('/uso/') // preferências e saldo da conta: não gastam IA
    const naPrivacidade = caminho.startsWith('/privacidade/') // a Central de Privacidade: leitura e ajustes da própria conta
    const naNuvem = caminho.startsWith('/nuvem/') // a cópia na nuvem também: só convidados, com tamanho limitado por pessoa
    const noPerfil = caminho.startsWith('/perfil/') // o perfil literário: leitura do que já é público nos outros módulos
    const noFeed = caminho.startsWith('/feed/') // o Feed: só quem entrou na conta, com limite próprio de publicações por dia
    const noBeta = caminho.startsWith('/beta/') // as salas de leitores beta: só quem entrou na conta, com limites próprios
    const naLeitura = caminho.startsWith('/leitura/') // a leitura de um convite: o código é longo, e o e-mail errado tem freio por convite
    const nosCenarios = caminho.startsWith('/cenarios/') // a busca de cenários em bancos de imagens: fala com fora, mas não gasta IA
    const nasPrefs = caminho.startsWith('/preferencias/') // a vista da biblioteca e a atmosfera da oficina: coisa de conta, não de aparelho
    const naPalavra = caminho === '/palavra' // a consulta de uma palavra: várias por minuto é o uso normal; o limite dela é por conta e por dia
    const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip'
    if (req.method === 'POST' && !noPortal && !naComunidade && !noCatalogo && !naNuvem && !naSinc && !nasPenas && !noAdmin && !noUso && !naPrivacidade && !noPerfil && !noFeed && !noBeta && !naLeitura && !nosCenarios && !nasPrefs && !naPalavra && env.LIMITE && !(await env.LIMITE.limit({ key: ip })).success)
      return new Response(JSON.stringify({ erro: 'Muitos pedidos em pouco tempo. Aguarde um minuto e tente de novo.' }), { status: 429, headers: { ...cors, 'Content-Type': 'application/json' } })

    // teste fechado: a IA só atende quem tem convite; a rota /convite confere um código
    const json = (status: number, corpo: unknown) => new Response(JSON.stringify(corpo), { status, headers: { ...cors, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } })
    if (env.PORTAL && req.method === 'POST') {
      let convites: Record<string, string> = {}
      try { convites = JSON.parse(env.CONVITES || '{}') } catch { return json(500, { erro: 'A lista de convites do serviço está mal formada.' }) }
      const nomeDe = (c: unknown) => { const alvo = limparCodigo(c); return alvo ? Object.entries(convites).find(([k]) => limparCodigo(k) === alvo)?.[1] : undefined }
      // a tela de cadastro confere o código antes de pedir o resto
      if (caminho === '/convite') {
        const corpo = (await req.json().catch(() => null)) as { codigo?: string } | null
        const livre = await conviteLivre(env.PORTAL, nomeDe, corpo?.codigo).catch(() => false)
        return livre ? json(200, { ok: true }) : json(401, { erro: 'Este código de convite não vale: não foi reconhecido, já foi usado ou foi cancelado. Confira se digitou como recebeu.' })
      }
      // CA08: qualquer pessoa confere um certificado pelo código impresso nele, sem conta e sem ver a obra
      if (caminho === '/verificar') {
        const corpo = (await req.json().catch(() => null)) as { chave?: unknown } | null
        try { return json(200, await verificarCertificado(env.PORTAL, corpo?.chave)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A verificação não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // contas: cadastro, entrada, sessão e exclusão
      if (caminho.startsWith('/conta/')) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await conta(env.PORTAL, caminho.slice(7), req.headers.get('X-Sessao'), corpo, nomeDe, env.ADMINS, req.headers.get('User-Agent'))) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O serviço de contas não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // a leitura beta abre para quem não tem conta: o convite e a identidade são conferidos lá dentro, a cada pedido
      if (naLeitura) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await leitura(env.PORTAL, caminho.slice(9), await quemE(env.PORTAL, req.headers.get('X-Sessao')), corpo, req.headers.get('User-Agent') ?? '')) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A sala de leitura não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // daqui em diante, só quem entrou na conta
      const sessao = await quemE(env.PORTAL, req.headers.get('X-Sessao')).catch(() => null)
      if (!sessao) return json(401, { erro: 'Entre na sua conta para usar esta área.' })
      const eu = sessao.dono
      if (caminho.startsWith('/admin/')) {
        if (!ehAdmin(env.ADMINS, sessao.email)) return json(403, { erro: 'Esta área é só da administração.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await admin(env.PORTAL, caminho.slice(7), sessao.email, corpo, convites, TERMOS_VERSAO)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O painel não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (nasPenas) {
        if (!env.PORTAL) return json(503, { erro: 'As penas ainda não foram ligadas neste serviço.' })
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
      if (naPrivacidade) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        const hashSessao = [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(req.headers.get('X-Sessao') ?? '')))].map(x => x.toString(16).padStart(2, '0')).join('')
        try { return json(200, await privacidade(env.PORTAL, caminho.slice(13), eu, ehAdmin(env.ADMINS, sessao.email), corpo, { conta: sessao.conta, hashSessao, agente: req.headers.get('User-Agent') })) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A Central de Privacidade não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noUso) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await uso(env.PORTAL, caminho.slice(5), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'As preferências da conta não responderam agora. Tente de novo em instantes.' })
        }
      }
      if (naNuvem) {
        if (!env.PORTAL) return json(503, { erro: 'A nuvem ainda não foi ligada neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await nuvem(env.PORTAL, caminho.slice(7), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A nuvem não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (naComunidade) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await comunidade(env.PORTAL, caminho.slice(12), eu, ehAdmin(env.ADMINS, sessao.email), corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A Comunidade não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noCatalogo) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await catalogo(env.PORTAL, caminho.slice(10), eu, ehAdmin(env.ADMINS, sessao.email), corpo, env.GOOGLE_BOOKS, env.GEMINI_API_KEY)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O catálogo não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // os cenários conversam com um acervo de fora; a cota de lá é pequena, então o cache do próprio serviço é quem
      // segura o tranco, e a falha do acervo nunca derruba o editor (CA11, RN09)
      if (nosCenarios) {
        if (!env.PORTAL) return json(503, { erro: 'A busca de cenários ainda não foi ligada neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await cenarios(env.PORTAL, caminho.slice(10), corpo, env.OPENVERSE, eu)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A busca de cenários não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // as preferências são pequenas e sem conteúdo; se o serviço não responder, a cópia local continua valendo (RN09)
      if (nasPrefs) {
        if (!env.PORTAL) return json(503, { erro: 'As preferências ainda não foram ligadas neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await preferencias(env.PORTAL, caminho.slice(14), corpo, eu)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'As preferências não responderam agora. Tente de novo em instantes.' })
        }
      }
      if (noPerfil) {
        if (!env.PORTAL) return json(503, { erro: 'O perfil ainda não foi ligado neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await perfil(env.PORTAL, caminho.slice(8), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O perfil não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noFeed) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await feed(env.PORTAL, caminho.slice(6), eu, ehAdmin(env.ADMINS, sessao.email), corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O Feed não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noBeta) {
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await beta(env.PORTAL, caminho.slice(6), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'A sala de leitores beta não respondeu agora. Tente de novo em instantes.' })
        }
      }
      if (noPortal) {
        if (!env.PORTAL) return json(503, { erro: 'O Portal ainda não foi ligado neste serviço.' })
        const corpo = ((await req.json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { return json(200, await portal(env.PORTAL, caminho.slice(8), eu, corpo)) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'O Portal não respondeu agora. Tente de novo em instantes.' })
        }
      }
      // a conta decide: Strella desligada, pedido sem autorização ou sem crédito de imagem não passam daqui
      const fim = fimDe(caminho)
      if (fim) {
        const corpo = ((await req.clone().json().catch(() => null)) ?? {}) as Record<string, unknown>
        try { await antesDaIA(env.PORTAL, eu, fim, corpo) } catch (e) {
          return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'Não foi possível conferir a sua conta agora. Tente de novo em instantes.' })
        }
      }
      // a IA atende qualquer conta, mas quem não veio por convite tem um limite de pedidos por dia
      if (naPalavra) {
        try { await contarPalavra(env.PORTAL, sessao.dono) } catch (e) { return ehRecusa(e) ? json(e.status, { erro: e.message }) : json(500, { erro: 'Não foi possível conferir a sua conta agora. Tente de novo em instantes.' }) }
      } else if (!sessao.convidado) {
        try { await contarIA(env.PORTAL, sessao.dono) } catch (e) { if (ehRecusa(e)) return json(e.status, { erro: e.message }) }
      }
    }
    if (noUso || noPortal || noPerfil || noFeed || noBeta || naLeitura || naComunidade || noCatalogo || naNuvem || naSinc || nasPenas || naPrivacidade || caminho.startsWith('/admin/') || caminho.startsWith('/conta/')) return json(404, { erro: 'O Portal e a nuvem só funcionam com o serviço de contas ligado.' })

    const resp = await tratar(req, caminho, env.GEMINI_API_KEY, cors)
    // conquista "Entre Estrelas": a primeira análise com a Strella feita por uma conta
    if (resp.ok && req.method === 'POST' && (caminho === '/extrair' || caminho === '/revisar') && env.PORTAL) {
      const s = await quemE(env.PORTAL, req.headers.get('X-Sessao')).catch(() => null)
      if (s) await marcarAnalise(env.PORTAL, s.dono).catch(() => {})
    }
    // imagem entregue: o crédito é descontado aqui, na conta, e o saldo novo volta junto
    if (resp.ok && req.method === 'POST' && caminho === '/imagem' && env.PORTAL) {
      const s = await quemE(env.PORTAL, req.headers.get('X-Sessao')).catch(() => null)
      // só a imagem de verdade gasta crédito: a ilustração de reserva (sem cota de imagem no serviço de IA) é grátis
      const dados = (await resp.json()) as { tipo?: string }
      const creditos = s && dados.tipo === 'imagem' ? await gastarImagem(env.PORTAL, s.dono).catch(() => null) : null
      return json(200, creditos ? { ...dados, creditos } : dados)
    }
    return resp
  },
}

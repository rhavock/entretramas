// Serviço da Strella: recebe o texto do livro, chama o modelo com a chave guardada aqui e devolve as fichas.
// A chave (ANTHROPIC_API_KEY) é um segredo do Worker; o navegador do autor nunca a vê.
import Anthropic from '@anthropic-ai/sdk'
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod'
import { Esquema, SISTEMA } from '../src/esquema'

interface Env {
  ANTHROPIC_API_KEY: string
  /** Sites que podem usar o serviço, separados por vírgula. */
  ORIGENS: string
  MODELO?: string
  LIMITE?: { limit(o: { key: string }): Promise<{ success: boolean }> }
}

const MAX_TEXTO = 900_000 // caracteres; um romance de 120 mil palavras tem perto de 750 mil
const MARCA_ERRO = '\u0000ERRO:'

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const origem = req.headers.get('Origin') ?? ''
    const permitida = env.ORIGENS.split(',').map(s => s.trim()).includes(origem)
    const cors = { 'Access-Control-Allow-Origin': permitida ? origem : 'null', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Allow-Methods': 'POST, OPTIONS', Vary: 'Origin' }
    const resposta = (status: number, texto = '') => new Response(texto, { status, headers: cors })

    if (req.method === 'OPTIONS') return resposta(204)
    if (!permitida) return resposta(403)
    if (req.method !== 'POST' || new URL(req.url).pathname !== '/extrair') return resposta(404)

    // freio de abuso: poucas análises por minuto para cada endereço
    const ip = req.headers.get('CF-Connecting-IP') ?? 'sem-ip'
    if (env.LIMITE && !(await env.LIMITE.limit({ key: ip })).success) return resposta(429)

    let titulo = '', texto = ''
    try {
      const corpo = (await req.json()) as { titulo?: unknown; texto?: unknown }
      titulo = String(corpo.titulo ?? '').slice(0, 200)
      texto = String(corpo.texto ?? '')
    } catch {
      return resposta(400)
    }
    if (!texto.trim()) return resposta(400)
    if (texto.length > MAX_TEXTO) return resposta(413)

    const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY })
    const { readable, writable } = new TransformStream()
    const saida = writable.getWriter()
    const enc = new TextEncoder()

    // a resposta vai sendo repassada enquanto o modelo escreve, para a conexão não cair em livros longos
    ;(async () => {
      try {
        const stream = client.beta.messages.stream({
          model: env.MODELO || 'claude-opus-5-5',
          max_tokens: 64000,
          betas: ['server-side-fallback-2026-07-01'],
          fallbacks: 'default',
          system: SISTEMA,
          output_config: { effort: 'medium', format: betaZodOutputFormat(Esquema) },
          messages: [{ role: 'user', content: `<manuscrito titulo="${titulo.replace(/"/g, "'")}">\n${texto}\n</manuscrito>\n\nExtraia o universo deste manuscrito.` }],
        })
        stream.on('text', t => { void saida.write(enc.encode(t)) })
        const msg = await stream.finalMessage()
        if (msg.stop_reason === 'refusal') await saida.write(enc.encode(MARCA_ERRO + 'A Strella não pôde analisar este texto. Nada foi alterado no livro.'))
        else if (msg.stop_reason === 'max_tokens') await saida.write(enc.encode(MARCA_ERRO + 'O livro rendeu fichas demais para uma análise só. Tente com menos capítulos.'))
      } catch (e) {
        console.error('falha na análise', e instanceof Anthropic.APIError ? e.status : e)
        const msg = e instanceof Anthropic.RateLimitError ? 'A Strella está muito ocupada agora. Tente de novo em alguns minutos.'
          : e instanceof Anthropic.BadRequestError ? 'Este manuscrito é grande demais para uma análise só.'
          : 'A Strella não conseguiu concluir a análise. Tente de novo em instantes.'
        await saida.write(enc.encode(MARCA_ERRO + msg)).catch(() => {})
      } finally {
        await saida.close().catch(() => {})
      }
    })()

    return new Response(readable, { headers: { ...cors, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' } })
  },
}

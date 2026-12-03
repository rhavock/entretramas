import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { tratar } from './servico/gemini'

/** No computador do autor, o próprio servidor de desenvolvimento faz o papel do serviço da Strella em /strella.
 *  A chave vem de .env.local (GEMINI_API_KEY), fica só no servidor e não entra no pacote do site. */
function strellaLocal(chave: string | undefined): Plugin {
  return {
    name: 'strella-local',
    configureServer(server) {
      server.middlewares.use('/strella', async (req, res) => {
        try {
          const partes: Buffer[] = []
          for await (const p of req) partes.push(p as Buffer)
          const pedido = new Request('http://localhost' + (req.url ?? '/'), { method: req.method, headers: { 'Content-Type': 'application/json' }, body: req.method === 'POST' ? Buffer.concat(partes) : undefined })
          const r = await tratar(pedido, (req.url ?? '/').split('?')[0], chave)
          res.statusCode = r.status
          r.headers.forEach((v, k) => res.setHeader(k, v))
          res.end(Buffer.from(await r.arrayBuffer()))
        } catch {
          res.statusCode = 500
          res.end('{"erro":"Falha no serviço local da Strella."}')
        }
      })
    },
  }
}

export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), strellaLocal(loadEnv(mode, process.cwd(), '').GEMINI_API_KEY)],
  server: { port: 5173, strictPort: true },
}))

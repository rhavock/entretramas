import { defineConfig, loadEnv, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { tratar } from './servico/gemini'
import { execSync } from 'node:child_process'

/** Versão mostrada no rodapé: o número sobe sozinho a cada alteração publicada (é a contagem de commits),
 *  seguido do código do commit e da data em que o pacote foi montado. */
function versao(local: boolean) {
  const git = (c: string) => { try { return execSync('git ' + c, { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim() } catch { return '' } }
  const data = new Date().toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })
  return { numero: git('rev-list --count HEAD') || '0', commit: git('rev-parse --short HEAD') || 'sem-git', data, local }
}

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

export default defineConfig(({ mode, command }) => ({
  base: './',
  define: { __VERSAO__: JSON.stringify(versao(command === 'serve')) },
  plugins: [react(), strellaLocal(loadEnv(mode, process.cwd(), '').GEMINI_API_KEY)],
  server: { port: 5173, strictPort: true },
}))

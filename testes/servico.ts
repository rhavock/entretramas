// O serviço inteiro dentro do teste: o mesmo index.ts que vai para a Cloudflare, empacotado na hora, com um banco SQLite
// em memória no lugar do D1. Nenhuma rede e nenhuma instalação: o SQLite é o do próprio Node.
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { pathToFileURL } from 'node:url'
import { build } from 'vite'

const ORIGEM = 'http://teste.local'
export interface Resposta { s: number; erro?: string; [k: string]: any }
export interface Servico {
  db: DatabaseSync
  /** um pedido como chega à rede; a origem é sempre a do teste */
  tratar(caminho: string, corpo: string, cabecalhos?: Record<string, string>): Promise<Response>
  pedir(rota: string, corpo?: object, sessao?: string): Promise<Resposta>
  /** cria uma conta e devolve a sessão dela */
  conta(nome: string, senha?: string): Promise<string>
}

function comoD1(db: DatabaseSync) {
  const consulta = (sql: string, args: SQLInputValue[] = []) => ({
    sql, args,
    bind: (...v: SQLInputValue[]) => consulta(sql, v),
    all: async () => ({ results: db.prepare(sql).all(...args) }),
    first: async () => db.prepare(sql).get(...args) ?? null,
    run: async () => db.prepare(sql).run(...args),
  })
  return {
    prepare: (sql: string) => consulta(sql),
    batch: async (cs: { sql: string; args: SQLInputValue[] }[]) => {
      db.exec('BEGIN')
      try { const r = cs.map(c => ({ results: db.prepare(c.sql).all(...c.args) })); db.exec('COMMIT'); return r } catch (e) { db.exec('ROLLBACK'); throw e }
    },
  }
}

export async function subirServico(): Promise<Servico> {
  const pasta = mkdtempSync(join(tmpdir(), 'entretramas-servico-'))
  const r = await build({ configFile: false, logLevel: 'error', build: { ssr: 'servico/index.ts', write: false, target: 'es2022' }, ssr: { noExternal: true } }) as { output: { code?: string; fileName: string }[] }
  for (const o of r.output) if (o.code) writeFileSync(join(pasta, o.fileName.replace(/[\\/]/g, '-').replace(/\.js$/, '.mjs')), o.code)
  const servico = (await import(pathToFileURL(join(pasta, 'index.mjs')).href)).default
  rmSync(pasta, { recursive: true, force: true })
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('servico/portal.sql', 'utf8'))
  const convites: Record<string, string> = {}
  const env = () => ({ ORIGENS: ORIGEM, CONVITES: JSON.stringify(convites), PORTAL: comoD1(db), GEMINI_API_KEY: '' })
  const tratar: Servico['tratar'] = (caminho, corpo, cabecalhos = {}) =>
    servico.fetch(new Request(ORIGEM + '/' + caminho, { method: 'POST', headers: { 'Content-Type': 'application/json', 'User-Agent': 'Chrome/1 Windows', ...cabecalhos, Origin: ORIGEM }, body: corpo }), env())
  const pedir: Servico['pedir'] = async (rota, corpo = {}, sessao = '') => {
    const x = await tratar(rota, JSON.stringify(corpo), sessao ? { 'X-Sessao': sessao } : {})
    return { s: x.status, ...(await x.json() as object) }
  }
  const termos = /TERMOS_VERSAO = '([^']+)'/.exec(readFileSync('servico/conta.ts', 'utf8'))![1]
  return {
    db, pedir, tratar,
    async conta(nome, senha = crypto.randomUUID()) {
      const codigo = ('PROVA' + nome).toUpperCase().padEnd(12, 'X')
      convites[codigo] = 'd-' + nome
      const c = await pedir('conta/criar', { nome, email: nome + '@teste.local', senha, convite: codigo, termos })
      if (!c.sessao) throw new Error(JSON.stringify(c))
      return c.sessao
    },
  }
}

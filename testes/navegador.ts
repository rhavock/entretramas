// Um navegador de verdade para os testes, sem instalar nada: o Chrome (ou o Edge) da máquina, sem janela, dirigido
// pelo protocolo de depuração dele. A exportação mede a página desenhada, e só um navegador sabe desenhar a página.
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { createServer } from 'vite'

const CANDIDATOS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
  '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
]

export interface Pagina {
  /** roda uma função da página de testes (testes/naPagina.ts) e devolve o que ela devolver */
  chamar<T>(nome: string, ...args: unknown[]): Promise<T>
  fechar(): Promise<void>
}

export async function abrirPagina(raiz = process.cwd()): Promise<Pagina> {
  const exe = CANDIDATOS.find(c => c && existsSync(c))
  if (!exe) throw new Error('Os testes de exportação precisam do Chrome ou do Edge. Se ele está noutro lugar, diga onde em CHROME_PATH.')
  // porta livre, e um cache para cada arquivo de teste: eles rodam ao mesmo tempo, e o servidor de desenvolvimento pode estar aberto ao lado
  const vite = await createServer({ root: raiz, logLevel: 'error', cacheDir: join(tmpdir(), 'entretramas-testes-vite', basename(process.argv[1] ?? 'solto')), server: { host: '127.0.0.1', port: 5290, strictPort: false, hmr: false } })
  await vite.listen()
  const endereco = vite.resolvedUrls!.local[0]
  const perfil = mkdtempSync(join(tmpdir(), 'entretramas-chrome-'))
  const chrome = spawn(exe, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${perfil}`, '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--window-size=1400,1000', 'about:blank'], { stdio: ['ignore', 'ignore', 'pipe'] })
  const fechar = async () => {
    const fim = new Promise(r => chrome.once('exit', r))
    chrome.kill()
    await Promise.race([fim, new Promise(r => setTimeout(r, 3000))])
    await vite.close()
    try { rmSync(perfil, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }) } catch { /* o sistema limpa a pasta temporária depois */ }
  }
  try {
    const porta = await new Promise<string>((ok, erro) => {
      let s = ''
      const t = setTimeout(() => erro(new Error('O navegador não abriu a tempo.')), 20000)
      chrome.stderr!.on('data', d => { s += d; const m = /ws:\/\/[^:]+:(\d+)\//.exec(s); if (m) { clearTimeout(t); ok(m[1]) } })
      chrome.once('exit', () => { clearTimeout(t); erro(new Error('O navegador fechou ao abrir.\n' + s)) })
    })
    const alvo = (await (await fetch(`http://127.0.0.1:${porta}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[]).find(a => a.type === 'page')!
    const ws = new WebSocket(alvo.webSocketDebuggerUrl)
    await new Promise((ok, erro) => { ws.onopen = ok; ws.onerror = erro })
    let n = 0
    const espera = new Map<number, { ok(v: any): void; erro(e: Error): void }>()
    const queixas: string[] = []
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data))
      if (m.method === 'Runtime.exceptionThrown') queixas.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text)
      const p = m.id && espera.get(m.id)
      if (p) { espera.delete(m.id); if (m.error) p.erro(new Error(m.error.message)); else p.ok(m.result) }
    }
    const pedir = (method: string, params: object = {}) => new Promise<any>((ok, erro) => { const id = ++n; espera.set(id, { ok, erro }); ws.send(JSON.stringify({ id, method, params })) })
    const avaliar = async (expression: string) => {
      const r = await pedir('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text)
      return r.result.value
    }
    await pedir('Runtime.enable'); await pedir('Page.enable'); await pedir('Emulation.setFocusEmulationEnabled', { enabled: true }) // sem janela, a página não teria o foco
    await pedir('Page.navigate', { url: endereco + 'testes/pagina.html' })
    // na primeira vez o Vite ainda prepara as bibliotecas e recarrega a página: espera-se até as provas estarem de pé
    for (const fim = Date.now() + 60000; ;) {
      if (await avaliar('!!window.provas').catch(() => false)) { await new Promise(r => setTimeout(r, 300)); if (await avaliar('!!window.provas').catch(() => false)) break }
      if (Date.now() > fim) throw new Error('A página de testes não abriu.\n' + queixas.join('\n'))
      await new Promise(r => setTimeout(r, 150))
    }
    return { chamar: (nome, ...args) => avaliar(`window.provas[${JSON.stringify(nome)}](...${JSON.stringify(args)})`), fechar: async () => { ws.close(); await fechar() } }
  } catch (e) { await fechar(); throw e }
}

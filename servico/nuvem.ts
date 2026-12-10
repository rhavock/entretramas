// Cópia da estante na nuvem. O arquivo chega já cifrado pelo navegador do autor (AES-GCM, chave derivada da senha dele):
// aqui ficam só os bytes cifrados, em pedaços, e o mínimo para devolvê-los. Nem o serviço nem quem o administra lê o texto.
// Cada convidado tem uma cópia só: a nova substitui a anterior quando termina de chegar inteira.
import { Recusa, type Banco } from './portal'

/** cada pedaço vai numa linha do D1, que aceita até 2 MB por valor */
const MAX_PARTE = 1_400_000
/** ~45 MB de arquivo cifrado por pessoa */
const MAX_PARTES = 50
const B64 = /^[A-Za-z0-9+/]+={0,2}$/
const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : -1)
const curto = (v: unknown, n: number) => (typeof v === 'string' && v.length <= n && B64.test(v) ? v : '')

interface Copia { envio: string; partes: number; tamanho: number; livros: number; sal: string; iv: string; criadoEm: number }

/** Trata um pedido da nuvem. `eu` é o rótulo do convite de quem pede (já conferido). */
export async function nuvem(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const atual = () => db.prepare('SELECT envio, partes, tamanho, livros, sal, iv, criadoEm FROM nuvem_copias WHERE dono = ?').bind(eu).first<Copia>()
  const resumo = (c: Copia | null) => ({ copia: c ? { partes: c.partes, tamanho: c.tamanho, livros: c.livros, sal: c.sal, iv: c.iv, criadoEm: c.criadoEm } : null })

  if (rota === 'estado') return resumo(await atual())

  if (rota === 'enviar') {
    const envio = String(corpo.envio ?? ''), n = inteiro(corpo.n), total = inteiro(corpo.total), dados = String(corpo.dados ?? '')
    if (!/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || n < 0 || n >= total) throw new Recusa(400, 'Pedido de envio mal formado.')
    if (total > MAX_PARTES) throw new Recusa(413, 'A estante passa do tamanho que a nuvem guarda (cerca de 45 MB). Use o backup em arquivo.')
    if (!dados || dados.length > MAX_PARTE || !B64.test(dados)) throw new Recusa(400, 'Pedaço do envio mal formado.')
    // ao começar um envio, some o que sobrou de envios que não terminaram (a cópia valendo fica)
    if (n === 0) { const c = await atual(); await db.prepare('DELETE FROM nuvem_partes WHERE dono = ? AND envio <> ?').bind(eu, c?.envio ?? '').run() }
    await db.prepare('INSERT OR REPLACE INTO nuvem_partes (dono, envio, n, dados) VALUES (?, ?, ?, ?)').bind(eu, envio, n, dados).run()
    return { ok: true }
  }

  if (rota === 'concluir') {
    const envio = String(corpo.envio ?? ''), total = inteiro(corpo.total), tamanho = inteiro(corpo.tamanho), livros = inteiro(corpo.livros)
    const sal = curto(corpo.sal, 64), iv = curto(corpo.iv, 64)
    if (!/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || total > MAX_PARTES || tamanho < 1 || livros < 0 || !sal || !iv) throw new Recusa(400, 'Pedido de conclusão mal formado.')
    const tenho = await db.prepare('SELECT COUNT(*) AS n FROM nuvem_partes WHERE dono = ? AND envio = ?').bind(eu, envio).first<{ n: number }>()
    if ((tenho?.n ?? 0) !== total) throw new Recusa(409, 'O envio não chegou inteiro. Tente guardar de novo.')
    // só agora a cópia nova passa a valer e a anterior sai
    await db.batch([
      db.prepare('INSERT INTO nuvem_copias (dono, envio, partes, tamanho, livros, sal, iv, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET envio = excluded.envio, partes = excluded.partes, tamanho = excluded.tamanho, livros = excluded.livros, sal = excluded.sal, iv = excluded.iv, criadoEm = excluded.criadoEm').bind(eu, envio, total, tamanho, livros, sal, iv, Date.now()),
      db.prepare('DELETE FROM nuvem_partes WHERE dono = ? AND envio <> ?').bind(eu, envio),
    ])
    return resumo(await atual())
  }

  if (rota === 'baixar') {
    const c = await atual(), n = inteiro(corpo.n)
    if (!c) throw new Recusa(404, 'Não há cópia sua na nuvem.')
    const p = n >= 0 && n < c.partes ? await db.prepare('SELECT dados FROM nuvem_partes WHERE dono = ? AND envio = ? AND n = ?').bind(eu, c.envio, n).first<{ dados: string }>() : null
    if (!p) throw new Recusa(404, 'Este pedaço da cópia não foi encontrado.')
    return { dados: p.dados }
  }

  if (rota === 'apagar') {
    await db.batch([db.prepare('DELETE FROM nuvem_partes WHERE dono = ?').bind(eu), db.prepare('DELETE FROM nuvem_copias WHERE dono = ?').bind(eu)])
    return resumo(null)
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

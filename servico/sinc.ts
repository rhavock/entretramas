// Sincronização entre aparelhos: cada livro sobe cifrado pelo navegador do autor (AES-GCM, chave derivada da senha da
// sincronização) e ganha um número de revisão. Um aparelho só grava por cima da revisão que ele conhece: se outro gravou
// antes, o pedido é recusado (409) e o aparelho junta as mudanças antes de tentar de novo. O serviço não lê o texto.
import { Recusa, type Banco } from './portal'
import { registrar } from './privacidade'

const MAX_PARTE = 1_400_000 // cada pedaço cabe numa linha do D1 (2 MB por valor)
const MAX_PARTES = 20 // ~28 MB cifrados por livro
const MAX_LIVROS = 300
/** imagens e DOCX originais: ~100 MB cifrados por conta */
const MAX_ARQUIVOS = 100_000_000
const MAX_N_ARQUIVOS = 3000
const ARQ = (id: string) => 'arq:' + id // os pedaços dos arquivos ficam na mesma tabela dos livros, com outra chave
const B64 = /^[A-Za-z0-9+/]+={0,2}$/
const ID = /^[a-z0-9]{6,40}$/
const inteiro = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : -1)
const curto = (v: unknown, n: number) => (typeof v === 'string' && v.length > 0 && v.length <= n && B64.test(v) ? v : '')

interface Livro { id: string; rev: number; envio: string; partes: number; iv: string; apagado: number; atualizadoEm: number }

/** Trata um pedido da sincronização. `eu` é o dono (conta ou convite) de quem pede, já conferido. */
export async function sinc(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()
  const um = (id: string) => db.prepare('SELECT id, rev, envio, partes, iv, apagado, atualizadoEm FROM sinc_livros WHERE dono = ? AND id = ?').bind(eu, id).first<Livro>()
  const estado = async () => {
    const [chave, livros] = await Promise.all([
      db.prepare('SELECT sal, iv, conferir FROM sinc_chaves WHERE dono = ?').bind(eu).first<{ sal: string; iv: string; conferir: string }>(),
      db.prepare('SELECT id, rev, partes, iv, apagado, atualizadoEm FROM sinc_livros WHERE dono = ?').bind(eu).all<Omit<Livro, 'envio'>>(),
    ])
    const arquivos = await db.prepare('SELECT id, livro, partes, iv FROM sinc_arquivos WHERE dono = ?').bind(eu).all<{ id: string; livro: string; partes: number; iv: string }>()
    return { chave, livros: livros.results.map(l => ({ ...l, apagado: !!l.apagado })), arquivos: arquivos.results }
  }

  if (rota === 'estado') return estado()

  // a chave dos livros é guardada pelo serviço: quem entra na conta a recebe e sincroniza sem segunda senha.
  // Contas que sincronizavam com senha própria (sal sem a marca) passam para a chave do serviço em "migrar".
  const segredo = () => db.prepare('SELECT chave FROM sinc_segredos WHERE dono = ?').bind(eu).first<{ chave: string }>()
  const criar = () => {
    const b = crypto.getRandomValues(new Uint8Array(32)); let t = ''; for (const x of b) t += String.fromCharCode(x)
    return [
      db.prepare('INSERT INTO sinc_segredos (dono, chave, criadoEm) VALUES (?, ?, ?) ON CONFLICT(dono) DO NOTHING').bind(eu, btoa(t), agora),
      db.prepare("INSERT INTO sinc_chaves (dono, sal, iv, conferir, criadoEm) VALUES (?, ?, '-', '-', ?) ON CONFLICT(dono) DO NOTHING").bind(eu, 'servico:' + crypto.randomUUID(), agora),
    ]
  }
  if (rota === 'abrir' || rota === 'migrar') {
    let c = await db.prepare('SELECT sal FROM sinc_chaves WHERE dono = ?').bind(eu).first<{ sal: string }>()
    if (c && !c.sal.startsWith('servico:')) {
      if (rota === 'abrir') return { antiga: true, sal: c.sal }
      await db.batch([...apagarSinc(db, eu), ...criar()])
    } else if (!c) await db.batch(criar())
    c = await db.prepare('SELECT sal FROM sinc_chaves WHERE dono = ?').bind(eu).first<{ sal: string }>()
    const s = await segredo()
    if (!c || !s) throw new Recusa(500, 'A nuvem não conseguiu preparar a chave desta conta. Tente de novo.')
    return { chave: s.chave, sal: c.sal }
  }

  // a primeira vez: guarda o sal da senha e um texto cifrado que os outros aparelhos usam para conferir a senha
  if (rota === 'chave') {
    const sal = curto(corpo.sal, 64), iv = curto(corpo.iv, 64), conferir = curto(corpo.conferir, 400)
    if (!sal || !iv || !conferir) throw new Recusa(400, 'Pedido mal formado.')
    const feito = await db.prepare('INSERT INTO sinc_chaves (dono, sal, iv, conferir, criadoEm) VALUES (?, ?, ?, ?, ?) ON CONFLICT(dono) DO NOTHING RETURNING dono').bind(eu, sal, iv, conferir, agora).first()
    if (!feito) throw new Recusa(409, 'A sincronização já foi ligada em outro aparelho. Use a mesma senha aqui.')
    return estado()
  }

  if (rota === 'enviar') {
    const id = String(corpo.id ?? ''), envio = String(corpo.envio ?? ''), n = inteiro(corpo.n), total = inteiro(corpo.total), dados = String(corpo.dados ?? '')
    if (!ID.test(id) || !/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || n < 0 || n >= total) throw new Recusa(400, 'Pedido de envio mal formado.')
    if (total > MAX_PARTES) throw new Recusa(413, 'Este livro passa do tamanho que a sincronização aceita.')
    if (!dados || dados.length > MAX_PARTE || !B64.test(dados)) throw new Recusa(400, 'Pedaço do envio mal formado.')
    if (n === 0) {
      const atual = await um(id)
      if (!atual) { const q = await db.prepare('SELECT COUNT(*) AS n FROM sinc_livros WHERE dono = ?').bind(eu).first<{ n: number }>(); if ((q?.n ?? 0) >= MAX_LIVROS) throw new Recusa(413, 'Você chegou ao número de livros que a sincronização guarda.') }
      // some o que sobrou de envios deste livro que não terminaram (a revisão valendo fica)
      await db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ? AND envio <> ?').bind(eu, id, atual?.envio ?? '').run()
    }
    await db.prepare('INSERT OR REPLACE INTO sinc_partes (dono, livro, envio, n, dados) VALUES (?, ?, ?, ?, ?)').bind(eu, id, envio, n, dados).run()
    return { ok: true }
  }

  // o envio só passa a valer se a revisão que o aparelho conhecia ainda é a atual
  if (rota === 'concluir') {
    const id = String(corpo.id ?? ''), envio = String(corpo.envio ?? ''), total = inteiro(corpo.total), base = inteiro(corpo.base), iv = curto(corpo.iv, 64)
    if (!ID.test(id) || !/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || total > MAX_PARTES || base < 0 || !iv) throw new Recusa(400, 'Pedido de conclusão mal formado.')
    const tenho = await db.prepare('SELECT COUNT(*) AS n FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ?').bind(eu, id, envio).first<{ n: number }>()
    if ((tenho?.n ?? 0) !== total) throw new Recusa(409, 'O envio não chegou inteiro.')
    const feito = base === 0
      ? await db.prepare('INSERT INTO sinc_livros (dono, id, rev, envio, partes, iv, apagado, atualizadoEm) VALUES (?, ?, 1, ?, ?, ?, 0, ?) ON CONFLICT(dono, id) DO NOTHING RETURNING rev').bind(eu, id, envio, total, iv, agora).first<{ rev: number }>()
      : await db.prepare('UPDATE sinc_livros SET rev = rev + 1, envio = ?, partes = ?, iv = ?, apagado = 0, atualizadoEm = ? WHERE dono = ? AND id = ? AND rev = ? RETURNING rev').bind(envio, total, iv, agora, eu, id, base).first<{ rev: number }>()
    if (!feito) {
      await db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ?').bind(eu, id, envio).run()
      return { ok: false, rev: (await um(id))?.rev ?? 0 }
    }
    await db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ? AND envio <> ?').bind(eu, id, envio).run()
    // o histórico guarda que houve escrita, não o que foi escrito; o salvamento automático entra uma vez por hora
    await registrar(db, eu, base === 0 ? 'manuscrito-novo' : 'manuscrito-atualizado', { alvo: id, detalhe: base === 0 ? 'Manuscrito criado ou importado' : `Salvamento automático · revisão ${feito.rev}`, juntarMs: base === 0 ? 0 : 3_600_000 })
    return { ok: true, rev: feito.rev }
  }

  if (rota === 'baixar') {
    const id = String(corpo.id ?? ''), n = inteiro(corpo.n), rev = inteiro(corpo.rev)
    const l = ID.test(id) ? await um(id) : null
    if (!l || l.apagado) throw new Recusa(404, 'Este livro não está na sincronização.')
    // se o livro mudou no meio da descida, o aparelho recomeça
    if (l.rev !== rev) throw new Recusa(409, 'O livro mudou durante a descida.')
    const p = n >= 0 && n < l.partes ? await db.prepare('SELECT dados FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ? AND n = ?').bind(eu, id, l.envio, n).first<{ dados: string }>() : null
    if (!p) throw new Recusa(404, 'Este pedaço do livro não foi encontrado.')
    return { dados: p.dados }
  }

  // livro excluído num aparelho: o texto sai da nuvem e fica só a marca, para os outros aparelhos saberem
  if (rota === 'apagar') {
    const id = String(corpo.id ?? '')
    if (!ID.test(id)) throw new Recusa(400, 'Pedido mal formado.')
    await db.batch([
      db.prepare("UPDATE sinc_livros SET rev = rev + 1, apagado = 1, partes = 0, envio = '', atualizadoEm = ? WHERE dono = ? AND id = ?").bind(agora, eu, id),
      db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ?').bind(eu, id),
      db.prepare("DELETE FROM sinc_partes WHERE dono = ? AND livro IN (SELECT 'arq:' || id FROM sinc_arquivos WHERE dono = ? AND livro = ?)").bind(eu, eu, id),
      db.prepare('DELETE FROM sinc_arquivos WHERE dono = ? AND livro = ?').bind(eu, id),
    ])
    await registrar(db, eu, 'manuscrito-apagado', { alvo: id, detalhe: 'Excluído num aparelho; saiu da nuvem' })
    return { ok: true }
  }

  // ---- arquivos dos livros (imagens e o DOCX original): cifrados, guardados uma vez, nunca alterados ----
  if (rota === 'arq-enviar') {
    const id = String(corpo.id ?? ''), envio = String(corpo.envio ?? ''), n = inteiro(corpo.n), total = inteiro(corpo.total), dados = String(corpo.dados ?? '')
    if (!ID.test(id) || !/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || n < 0 || n >= total) throw new Recusa(400, 'Pedido de envio mal formado.')
    if (total > MAX_PARTES) throw new Recusa(413, 'Este arquivo passa do tamanho que a sincronização aceita.')
    if (!dados || dados.length > MAX_PARTE || !B64.test(dados)) throw new Recusa(400, 'Pedaço do envio mal formado.')
    if (n === 0) {
      const uso = await db.prepare('SELECT COALESCE(SUM(tamanho), 0) AS t, COUNT(*) AS n FROM sinc_arquivos WHERE dono = ?').bind(eu).first<{ t: number; n: number }>()
      if ((uso?.t ?? 0) + total * MAX_PARTE * 0.6 > MAX_ARQUIVOS || (uso?.n ?? 0) >= MAX_N_ARQUIVOS) throw new Recusa(413, 'O espaço da sincronização para imagens acabou (cerca de 100 MB por conta). Os textos continuam sincronizando.')
      const atual = await db.prepare('SELECT envio FROM sinc_arquivos WHERE dono = ? AND id = ?').bind(eu, id).first<{ envio: string }>()
      await db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ? AND envio <> ?').bind(eu, ARQ(id), atual?.envio ?? '').run()
    }
    await db.prepare('INSERT OR REPLACE INTO sinc_partes (dono, livro, envio, n, dados) VALUES (?, ?, ?, ?, ?)').bind(eu, ARQ(id), envio, n, dados).run()
    return { ok: true }
  }
  if (rota === 'arq-concluir') {
    const id = String(corpo.id ?? ''), livro = String(corpo.livro ?? ''), envio = String(corpo.envio ?? ''), total = inteiro(corpo.total), tamanho = inteiro(corpo.tamanho), iv = curto(corpo.iv, 64)
    if (!ID.test(id) || !ID.test(livro) || !/^[a-z0-9]{8,40}$/.test(envio) || total < 1 || total > MAX_PARTES || tamanho < 1 || !iv) throw new Recusa(400, 'Pedido de conclusão mal formado.')
    const tenho = await db.prepare('SELECT COUNT(*) AS n FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ?').bind(eu, ARQ(id), envio).first<{ n: number }>()
    if ((tenho?.n ?? 0) !== total) throw new Recusa(409, 'O envio não chegou inteiro.')
    // se outro aparelho já guardou este arquivo, vale o que chegou primeiro
    const feito = await db.prepare('INSERT INTO sinc_arquivos (dono, id, livro, envio, partes, iv, tamanho, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dono, id) DO NOTHING RETURNING id').bind(eu, id, livro, envio, total, iv, tamanho, agora).first()
    if (!feito) await db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ?').bind(eu, ARQ(id), envio).run()
    return { ok: true }
  }
  if (rota === 'arq-baixar') {
    const id = String(corpo.id ?? ''), n = inteiro(corpo.n)
    const a = ID.test(id) ? await db.prepare('SELECT envio, partes FROM sinc_arquivos WHERE dono = ? AND id = ?').bind(eu, id).first<{ envio: string; partes: number }>() : null
    const p = a && n >= 0 && n < a.partes ? await db.prepare('SELECT dados FROM sinc_partes WHERE dono = ? AND livro = ? AND envio = ? AND n = ?').bind(eu, ARQ(id), a.envio, n).first<{ dados: string }>() : null
    if (!p) throw new Recusa(404, 'Este arquivo não foi encontrado na sincronização.')
    return { dados: p.dados }
  }
  // arquivos que nenhum livro usa mais
  if (rota === 'arq-apagar') {
    const ids = (Array.isArray(corpo.ids) ? corpo.ids : []).filter((x): x is string => typeof x === 'string' && ID.test(x)).slice(0, 40)
    if (ids.length) await db.batch(ids.flatMap(id => [db.prepare('DELETE FROM sinc_partes WHERE dono = ? AND livro = ?').bind(eu, ARQ(id)), db.prepare('DELETE FROM sinc_arquivos WHERE dono = ? AND id = ?').bind(eu, id)]))
    return { ok: true }
  }

  // desliga a sincronização da conta: tudo o que estava na nuvem some (os livros dos aparelhos ficam)
  if (rota === 'desligar') {
    await db.batch(apagarSinc(db, eu))
    return estado()
  }

  throw new Recusa(404, 'Pedido desconhecido.')
}

export const apagarSinc = (db: Banco, dono: string) => [
  db.prepare('DELETE FROM sinc_partes WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM sinc_livros WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM sinc_arquivos WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM sinc_chaves WHERE dono = ?').bind(dono),
  db.prepare('DELETE FROM sinc_segredos WHERE dono = ?').bind(dono),
]

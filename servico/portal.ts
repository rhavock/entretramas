// Portal do Escritor, compartilhado entre os convidados do teste fechado. Guarda só o que o autor decide publicar
// (trechos, comentários, brilhos e o nome de autor) num banco D1 da Cloudflare. O código de convite nunca sai daqui:
// cada pessoa é identificada pelo rótulo do convite (ex.: "Acesso 1"), e os outros veem apenas o nome de autor.
import { registrar } from './privacidade'

interface Linha { [k: string]: unknown }
interface Consulta { bind(...v: unknown[]): Consulta; all<T = Linha>(): Promise<{ results: T[] }>; first<T = Linha>(): Promise<T | null>; run(): Promise<unknown> }
export interface Banco { prepare(sql: string): Consulta; batch(c: Consulta[]): Promise<unknown> }

const MAX_PALAVRAS = 1500
const MAX_TRECHOS = 60 // por pessoa
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()

export class Recusa extends Error { constructor(public status: number, msg: string) { super(msg) } }


async function ler(db: Banco, eu: string) {
  const [perfis, trechos, comentarios, brilhos, pessoas] = await Promise.all([
    db.prepare('SELECT dono, pseudonimo, bio FROM perfis').all<{ dono: string; pseudonimo: string; bio: string }>(),
    db.prepare('SELECT id, dono, titulo, texto, livro, capitulo, criadoEm FROM trechos ORDER BY criadoEm DESC LIMIT 200').all<{ id: string; dono: string; titulo: string; texto: string; livro: string; capitulo: string; criadoEm: number }>(),
    db.prepare('SELECT id, trecho, dono, texto, criadoEm FROM comentarios ORDER BY criadoEm').all<{ id: string; trecho: string; dono: string; texto: string; criadoEm: number }>(),
    db.prepare('SELECT trecho, dono FROM brilhos').all<{ trecho: string; dono: string }>(),
    db.prepare('SELECT dono, pid FROM com_pessoas').all<{ dono: string; pid: string }>(),
  ])
  // o código público de quem publicou: é por ele que o nome no Portal leva ao perfil literário (RN04)
  const pids = new Map(pessoas.results.map(p => [p.dono, p.pid]))
  const pid = (dono: string) => pids.get(dono) ?? ''
  const perfil = new Map(perfis.results.map(p => [p.dono, p]))
  const nome = (dono: string) => perfil.get(dono)?.pseudonimo || 'Autor(a) convidado(a)'
  return {
    pseudonimo: perfil.get(eu)?.pseudonimo ?? '',
    bio: perfil.get(eu)?.bio ?? '',
    trechos: trechos.results.map(t => {
      const b = brilhos.results.filter(x => x.trecho === t.id)
      return {
        id: t.id, titulo: t.titulo, texto: t.texto, livro: t.livro, capitulo: t.capitulo, criadoEm: t.criadoEm,
        autor: nome(t.dono), pid: pid(t.dono), sobre: perfil.get(t.dono)?.bio ?? '', meu: t.dono === eu,
        brilhos: b.length, brilhei: b.some(x => x.dono === eu),
        comentarios: comentarios.results.filter(c => c.trecho === t.id).map(c => ({ id: c.id, autor: nome(c.dono), pid: pid(c.dono), texto: c.texto, criadoEm: c.criadoEm, meu: c.dono === eu })),
      }
    }),
  }
}

/** Trata um pedido do Portal. `eu` é o rótulo do convite de quem pede (já conferido). Toda resposta devolve o Portal atualizado. */
export async function portal(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()
  if (rota === 'perfil') {
    await db.prepare('INSERT INTO perfis (dono, pseudonimo, bio) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET pseudonimo = excluded.pseudonimo, bio = excluded.bio').bind(eu, cortar(corpo.pseudonimo, 60), cortar(corpo.bio, 160)).run()
  } else if (rota === 'publicar') {
    const texto = cortar(corpo.texto, 20_000)
    if (!texto) throw new Recusa(400, 'O trecho está vazio.')
    if (texto.split(/\s+/).filter(Boolean).length > MAX_PALAVRAS) throw new Recusa(413, `O trecho passa de ${MAX_PALAVRAS} palavras.`)
    const tenho = await db.prepare('SELECT COUNT(*) AS n FROM trechos WHERE dono = ?').bind(eu).first<{ n: number }>()
    if ((tenho?.n ?? 0) >= MAX_TRECHOS) throw new Recusa(409, `Você já tem ${MAX_TRECHOS} trechos no Portal. Retire algum para publicar outro.`)
    await db.prepare('INSERT INTO trechos (id, dono, titulo, texto, livro, capitulo, criadoEm) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(id(), eu, cortar(corpo.titulo, 120) || 'Sem título', texto, cortar(corpo.livro, 160), cortar(corpo.capitulo, 160), agora).run()
    await registrar(db, eu, 'publicacao', { alvo: cortar(corpo.titulo, 80) || 'Sem título', detalhe: 'Trecho publicado no Portal do Escritor' })
  } else if (rota === 'retirar') {
    const alvo = cortar(corpo.id, 60)
    const t = await db.prepare('SELECT dono FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (t && t.dono !== eu) throw new Recusa(403, 'Só quem publicou pode retirar o trecho.')
    if (t) {
      await db.batch([db.prepare('DELETE FROM comentarios WHERE trecho = ?').bind(alvo), db.prepare('DELETE FROM brilhos WHERE trecho = ?').bind(alvo), db.prepare('DELETE FROM trechos WHERE id = ?').bind(alvo)])
      await registrar(db, eu, 'publicacao', { detalhe: 'Trecho retirado do Portal do Escritor' })
    }
  } else if (rota === 'comentar') {
    const texto = cortar(corpo.texto, 600), alvo = cortar(corpo.trecho, 60)
    if (!texto) throw new Recusa(400, 'O comentário está vazio.')
    if (!(await db.prepare('SELECT id FROM trechos WHERE id = ?').bind(alvo).first())) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    const n = await db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE trecho = ?').bind(alvo).first<{ n: number }>()
    if ((n?.n ?? 0) >= 200) throw new Recusa(409, 'Este trecho já chegou ao limite de comentários.')
    await db.prepare('INSERT INTO comentarios (id, trecho, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?)').bind(id(), alvo, eu, texto, agora).run()
  } else if (rota === 'descomentar') {
    await db.prepare('DELETE FROM comentarios WHERE id = ? AND dono = ?').bind(cortar(corpo.id, 60), eu).run()
  } else if (rota === 'brilho') {
    const alvo = cortar(corpo.trecho, 60)
    const t = await db.prepare('SELECT dono FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (!t) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    if (t.dono === eu) throw new Recusa(400, 'O brilho é dos leitores: não dá para brilhar o próprio trecho.')
    const ja = await db.prepare('SELECT 1 AS x FROM brilhos WHERE trecho = ? AND dono = ?').bind(alvo, eu).first()
    await db.prepare(ja ? 'DELETE FROM brilhos WHERE trecho = ? AND dono = ?' : 'INSERT INTO brilhos (trecho, dono) VALUES (?, ?)').bind(alvo, eu).run()
  } else if (rota !== 'ler') throw new Recusa(404, 'Pedido desconhecido.')
  return ler(db, eu)
}

export const ehRecusa = (e: unknown): e is Recusa => e instanceof Recusa

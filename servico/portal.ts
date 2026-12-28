// Portal do Escritor, compartilhado entre os convidados do teste fechado. Guarda só o que o autor decide publicar
// (trechos, comentários, brilhos e o nome de autor) num banco D1 da Cloudflare. O código de convite nunca sai daqui:
// cada pessoa é identificada pelo rótulo do convite (ex.: "Acesso 1"), e os outros veem apenas o nome de autor.
import { registrar } from './privacidade'
import { denunciar, estaAVista, estaOculto, estaSuspenso, exigirVoz, ocultos, suspensos } from './moderacao'
import { anotarFeed } from './feed'
import { muros, queSigo } from './social'

interface Linha { [k: string]: unknown }
interface Consulta { bind(...v: unknown[]): Consulta; all<T = Linha>(): Promise<{ results: T[] }>; first<T = Linha>(): Promise<T | null>; run(): Promise<unknown> }
export interface Banco { prepare(sql: string): Consulta; batch(c: Consulta[]): Promise<unknown> }

const MAX_PALAVRAS = 1500
const MAX_TRECHOS = 60 // por pessoa
const cortar = (v: unknown, n: number) => String(v ?? '').replace(/\u0000/g, '').trim().slice(0, n)
const id = () => crypto.randomUUID()

export class Recusa extends Error { constructor(public status: number, msg: string) { super(msg) } }

const contarPalavras = (t: string) => t.split(/\s+/).filter(Boolean).length
/** Quem pode ler o trecho: todo mundo, ou só quem segue o autor. Sem seguidores ainda, 'seguidores' guarda o trecho para o dono. */
const visibilidadeDe = (v: unknown) => (String(v ?? '') === 'seguidores' ? 'seguidores' : 'todos')
/** A imagem de divulgação, quando o autor põe uma: só PNG, JPEG ou WebP embutidos, e pequena. */
function imagemDe(v: unknown) {
  const d = String(v ?? '').trim()
  if (!d) return ''
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(d)) throw new Recusa(400, 'A imagem de divulgação precisa ser PNG, JPEG ou WebP.')
  if (d.length > 700_000) throw new Recusa(413, 'A imagem de divulgação passa de 500 KB. Escolha uma menor.')
  return d
}
/** Os campos que o autor controla em cada publicação (US do perfil, 6.5). */
const opcoesDe = (c: Record<string, unknown>) => ({
  imagem: imagemDe(c.imagem), visibilidade: visibilidadeDe(c.visibilidade),
  comentar: c.comentar === false ? 0 : 1, spoiler: c.spoiler === true ? 1 : 0,
})


interface LinhaTrecho { id: string; dono: string; titulo: string; texto: string; livro: string; capitulo: string; criadoEm: number; imagem: string; visibilidade: string; comentar: number; spoiler: number; fixado: number; palavras: number; editadoEm: number }

async function ler(db: Banco, eu: string) {
  const [perfis, trechos, comentarios, brilhos, pessoas, salvos, trechosOcultos, falasOcultas, calados, sigo, muro, projetos] = await Promise.all([
    db.prepare('SELECT dono, pseudonimo, bio FROM perfis').all<{ dono: string; pseudonimo: string; bio: string }>(),
    db.prepare('SELECT id, dono, titulo, texto, livro, capitulo, criadoEm, imagem, visibilidade, comentar, spoiler, fixado, palavras, editadoEm FROM trechos ORDER BY fixado DESC, criadoEm DESC LIMIT 200').all<LinhaTrecho>(),
    db.prepare('SELECT id, trecho, dono, texto, criadoEm FROM comentarios ORDER BY criadoEm').all<{ id: string; trecho: string; dono: string; texto: string; criadoEm: number }>(),
    db.prepare('SELECT trecho, dono FROM brilhos').all<{ trecho: string; dono: string }>(),
    db.prepare('SELECT dono, pid FROM com_pessoas').all<{ dono: string; pid: string }>(),
    db.prepare('SELECT trecho FROM trechos_salvos WHERE dono = ?').bind(eu).all<{ trecho: string }>(),
    ocultos(db, 'trecho'), ocultos(db, 'comentario'), suspensos(db), queSigo(db, eu), muros(db, eu),
    // o gênero do trecho vem da obra em desenvolvimento de mesmo nome, que é o único lugar onde o autor o escreveu
    db.prepare("SELECT dono, titulo, genero FROM perfil_projetos WHERE genero != ''").all<{ dono: string; titulo: string; genero: string }>(),
  ])
  const generos = new Map(projetos.results.map(x => [x.dono + '\u0000' + x.titulo, x.genero]))
  // o código público de quem publicou: é por ele que o nome no Portal leva ao perfil literário (RN04)
  const pids = new Map(pessoas.results.map(p => [p.dono, p.pid]))
  const pid = (dono: string) => pids.get(dono) ?? ''
  const perfil = new Map(perfis.results.map(p => [p.dono, p]))
  const nome = (dono: string) => perfil.get(dono)?.pseudonimo || 'Autor(a) convidado(a)'
  return {
    pseudonimo: perfil.get(eu)?.pseudonimo ?? '',
    bio: perfil.get(eu)?.bio ?? '',
    // o que a moderação ocultou e o que é de perfil suspenso não aparece para ninguém, nem para quem publicou:
    // a medida só vale se ela vale em todos os pontos de exibição (8.2)
    trechos: trechos.results.filter(t => !trechosOcultos.has(t.id) && !calados.has(t.dono) && !muro.has(t.dono) && (t.dono === eu || t.visibilidade === 'todos' || (t.visibilidade === 'seguidores' && sigo.has(t.dono)))).map(t => {
      const b = brilhos.results.filter(x => x.trecho === t.id)
      return {
        id: t.id, titulo: t.titulo, texto: t.texto, livro: t.livro, capitulo: t.capitulo, criadoEm: t.criadoEm,
        imagem: t.imagem, visibilidade: t.visibilidade, comentar: !!t.comentar, spoiler: !!t.spoiler, fixado: !!t.fixado,
        palavras: t.palavras || contarPalavras(t.texto), editadoEm: t.editadoEm, guardei: salvos.results.some(x => x.trecho === t.id),
        autor: nome(t.dono), pid: pid(t.dono), sobre: perfil.get(t.dono)?.bio ?? '', meu: t.dono === eu,
        sigo: sigo.has(t.dono), genero: generos.get(t.dono + '\u0000' + t.livro) ?? '',
        brilhos: b.length, brilhei: b.some(x => x.dono === eu),
        comentarios: comentarios.results.filter(c => c.trecho === t.id && !falasOcultas.has(c.id) && !calados.has(c.dono) && !muro.has(c.dono)).map(c => ({ id: c.id, autor: nome(c.dono), pid: pid(c.dono), texto: c.texto, criadoEm: c.criadoEm, meu: c.dono === eu })),
      }
    }),
  }
}

/** Quem pode ler pode guardar, comentar e brilhar: a mesma regra da leitura, para uma porta não desmentir a outra (RF04). */
async function exigirLeitura(db: Banco, eu: string, t: { dono: string; visibilidade: string }) {
  if (t.dono === eu) return
  const aberto = t.visibilidade === 'todos' || (t.visibilidade === 'seguidores' && (await queSigo(db, eu)).has(t.dono))
  if (!aberto || !(await estaAVista(db, eu, t.dono))) throw new Recusa(403, 'Este trecho não está aberto para você.')
}

/** Trata um pedido do Portal. `eu` é o rótulo do convite de quem pede (já conferido). Toda resposta devolve o Portal atualizado. */
export async function portal(db: Banco, rota: string, eu: string, corpo: Record<string, unknown>) {
  const agora = Date.now()
  if (rota === 'perfil') {
    await db.prepare('INSERT INTO perfis (dono, pseudonimo, bio) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET pseudonimo = excluded.pseudonimo, bio = excluded.bio').bind(eu, cortar(corpo.pseudonimo, 60), cortar(corpo.bio, 160)).run()
  } else if (rota === 'denunciar') {
    return { ...(await denunciar(db, eu, corpo)), ...(await ler(db, eu)) }
  } else if (rota === 'publicar') {
    if (await estaSuspenso(db, eu)) throw new Recusa(403, 'Seu perfil está suspenso da área social. Sua biblioteca continua inteira e só sua.')
    const texto = cortar(corpo.texto, 20_000)
    if (!texto) throw new Recusa(400, 'O trecho está vazio.')
    if (texto.split(/\s+/).filter(Boolean).length > MAX_PALAVRAS) throw new Recusa(413, `O trecho passa de ${MAX_PALAVRAS} palavras.`)
    const tenho = await db.prepare('SELECT COUNT(*) AS n FROM trechos WHERE dono = ?').bind(eu).first<{ n: number }>()
    if ((tenho?.n ?? 0) >= MAX_TRECHOS) throw new Recusa(409, `Você já tem ${MAX_TRECHOS} trechos no Portal. Retire algum para publicar outro.`)
    const o = opcoesDe(corpo), novo = id()
    await db.prepare('INSERT INTO trechos (id, dono, titulo, texto, livro, capitulo, criadoEm, imagem, visibilidade, comentar, spoiler, palavras) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)')
      .bind(novo, eu, cortar(corpo.titulo, 120) || 'Sem título', texto, cortar(corpo.livro, 160), cortar(corpo.capitulo, 160), agora, o.imagem, o.visibilidade, o.comentar, o.spoiler, contarPalavras(texto)).run()
    await registrar(db, eu, 'publicacao', { alvo: cortar(corpo.titulo, 80) || 'Sem título', detalhe: 'Trecho publicado no Portal do Escritor' })
    await anotarFeed(db, eu, 'trecho', novo)
  } else if (rota === 'editar') {
    // o trecho publicado é uma cópia parada no tempo: editar aqui não toca no manuscrito, e mudar o manuscrito não toca aqui (6.5)
    const alvo = cortar(corpo.id, 60)
    const t = await db.prepare('SELECT dono FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (!t) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    if (t.dono !== eu) throw new Recusa(403, 'Só quem publicou pode editar o trecho.')
    const texto = cortar(corpo.texto, 20_000)
    if (!texto) throw new Recusa(400, 'O trecho está vazio.')
    if (contarPalavras(texto) > MAX_PALAVRAS) throw new Recusa(413, `O trecho passa de ${MAX_PALAVRAS} palavras.`)
    const o = opcoesDe(corpo)
    await db.prepare('UPDATE trechos SET titulo = ?, texto = ?, livro = ?, capitulo = ?, imagem = ?, visibilidade = ?, comentar = ?, spoiler = ?, palavras = ?, editadoEm = ? WHERE id = ? AND dono = ?')
      .bind(cortar(corpo.titulo, 120) || 'Sem título', texto, cortar(corpo.livro, 160), cortar(corpo.capitulo, 160), o.imagem, o.visibilidade, o.comentar, o.spoiler, contarPalavras(texto), agora, alvo, eu).run()
  } else if (rota === 'fixar') {
    // um trecho de cada vez no topo do perfil: fixar outro solta o anterior
    const alvo = cortar(corpo.id, 60)
    const t = await db.prepare('SELECT dono, fixado FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string; fixado: number }>()
    if (!t) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    if (t.dono !== eu) throw new Recusa(403, 'Só quem publicou pode fixar o trecho.')
    await db.batch([
      db.prepare('UPDATE trechos SET fixado = 0 WHERE dono = ?').bind(eu),
      db.prepare('UPDATE trechos SET fixado = ? WHERE id = ? AND dono = ?').bind(t.fixado ? 0 : 1, alvo, eu),
    ])
  } else if (rota === 'guardar') {
    // guardar é do leitor, e não aparece para o autor: só muda o que a pessoa vê marcado
    const alvo = cortar(corpo.id, 60)
    const t = await db.prepare('SELECT dono, visibilidade FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string; visibilidade: string }>()
    if (!t) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    const ja = await db.prepare('SELECT 1 AS x FROM trechos_salvos WHERE dono = ? AND trecho = ?').bind(eu, alvo).first()
    if (!ja) await exigirLeitura(db, eu, t)
    await db.prepare(ja ? 'DELETE FROM trechos_salvos WHERE dono = ? AND trecho = ?' : 'INSERT INTO trechos_salvos (dono, trecho, em) VALUES (?, ?, ?)')
      .bind(...(ja ? [eu, alvo] : [eu, alvo, agora])).run()
  } else if (rota === 'retirar') {
    const alvo = cortar(corpo.id, 60)
    const t = await db.prepare('SELECT dono FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string }>()
    if (t && t.dono !== eu) throw new Recusa(403, 'Só quem publicou pode retirar o trecho.')
    if (t) {
      await db.batch([db.prepare('DELETE FROM comentarios WHERE trecho = ?').bind(alvo), db.prepare('DELETE FROM brilhos WHERE trecho = ?').bind(alvo), db.prepare('DELETE FROM trechos_salvos WHERE trecho = ?').bind(alvo), db.prepare('DELETE FROM trechos WHERE id = ?').bind(alvo)])
      await registrar(db, eu, 'publicacao', { detalhe: 'Trecho retirado do Portal do Escritor' })
    }
  } else if (rota === 'comentar') {
    const texto = cortar(corpo.texto, 600), alvo = cortar(corpo.trecho, 60)
    if (!texto) throw new Recusa(400, 'O comentário está vazio.')
    if (await estaSuspenso(db, eu)) throw new Recusa(403, 'Seu perfil está suspenso da área social.')
    const dele = await db.prepare('SELECT dono, comentar, visibilidade FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string; comentar: number; visibilidade: string }>()
    if (!dele) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    if (await estaOculto(db, 'trecho', alvo)) throw new Recusa(403, 'Este trecho está fora de exibição por decisão da moderação.')
    await exigirLeitura(db, eu, dele)
    if (!dele.comentar) throw new Recusa(403, 'Quem publicou este trecho preferiu não receber comentários.')
    const n = await db.prepare('SELECT COUNT(*) AS n FROM comentarios WHERE trecho = ?').bind(alvo).first<{ n: number }>()
    if ((n?.n ?? 0) >= 200) throw new Recusa(409, 'Este trecho já chegou ao limite de comentários.')
    await db.prepare('INSERT INTO comentarios (id, trecho, dono, texto, criadoEm) VALUES (?, ?, ?, ?, ?)').bind(id(), alvo, eu, texto, agora).run()
  } else if (rota === 'descomentar') {
    await db.prepare('DELETE FROM comentarios WHERE id = ? AND dono = ?').bind(cortar(corpo.id, 60), eu).run()
  } else if (rota === 'brilho') {
    const alvo = cortar(corpo.trecho, 60)
    const t = await db.prepare('SELECT dono, visibilidade FROM trechos WHERE id = ?').bind(alvo).first<{ dono: string; visibilidade: string }>()
    if (!t) throw new Recusa(404, 'Este trecho foi retirado do Portal.')
    if (t.dono === eu) throw new Recusa(400, 'O brilho é dos leitores: não dá para brilhar o próprio trecho.')
    await exigirVoz(db, eu)
    await exigirLeitura(db, eu, t)
    if (await estaOculto(db, 'trecho', alvo)) throw new Recusa(403, 'Este trecho está fora de exibição por decisão da moderação.')
    const ja = await db.prepare('SELECT 1 AS x FROM brilhos WHERE trecho = ? AND dono = ?').bind(alvo, eu).first()
    await db.prepare(ja ? 'DELETE FROM brilhos WHERE trecho = ? AND dono = ?' : 'INSERT INTO brilhos (trecho, dono) VALUES (?, ?)').bind(alvo, eu).run()
  } else if (rota !== 'ler') throw new Recusa(404, 'Pedido desconhecido.')
  return ler(db, eu)
}

export const ehRecusa = (e: unknown): e is Recusa => e instanceof Recusa

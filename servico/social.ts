// O laço entre as pessoas: seguir, que é de mão única, e bloquear, que vale dos dois lados. Mora à parte do perfil
// e do Portal porque os dois precisam dele para decidir o que mostrar, e um módulo não pode depender do outro.
import type { Banco } from './portal'

/** De quem eu sou leitor: é o que decide o que um trecho "só para seguidores" mostra a quem (RF04). */
export async function queSigo(db: Banco, eu: string) {
  const r = await db.prepare('SELECT segue FROM com_seguidores WHERE quem = ?').bind(eu).all<{ segue: string }>()
  return new Set(r.results.map(x => x.segue))
}

/** Quem me bloqueou ou quem eu bloqueei: nos dois casos o conteúdo de um some para o outro (RN14). */
export async function muros(db: Banco, eu: string) {
  const r = await db.prepare('SELECT dono, bloqueado FROM com_bloqueios WHERE dono = ? OR bloqueado = ?').bind(eu, eu).all<{ dono: string; bloqueado: string }>()
  return new Set(r.results.map(x => x.dono === eu ? x.bloqueado : x.dono))
}

/** Há muro entre estes dois? A pergunta não distingue quem levantou: o impedimento é o mesmo nos dois sentidos. */
export async function haMuro(db: Banco, a: string, b: string) {
  if (a === b) return false
  return !!(await db.prepare('SELECT 1 AS x FROM com_bloqueios WHERE (dono = ? AND bloqueado = ?) OR (dono = ? AND bloqueado = ?)').bind(a, b, b, a).first())
}

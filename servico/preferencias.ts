import { Recusa, type Banco } from './portal'

/**
 * As preferências do escritor: como a biblioteca mostra as obras, em que ordem, e a atmosfera da oficina
 * (RF04, RN02, CA02). Moram na conta, e não no navegador, porque são dele e não do aparelho: quem entra de
 * outro computador encontra a mesma biblioteca que deixou.
 *
 * Nada aqui é conteúdo nem consentimento: o manuscrito segue na sincronização cifrada, e as autorizações da
 * Strella continuam sendo dadas em cada aparelho, de propósito.
 */

/** O tamanho que cabe: favoritos, uma paleta tirada de um cenário e a lista das fotografias de ambiente (só endereço e crédito). */
const TETO = 60_000

export async function preferencias(db: Banco, rota: string, corpo: Record<string, unknown>, eu: string) {
  if (rota === 'ler') {
    const r = await db.prepare('SELECT dados FROM prefs_conta WHERE dono = ?').bind(eu).first<{ dados: string }>()
    try { return { prefs: r ? JSON.parse(r.dados) : null } } catch { return { prefs: null } }
  }

  // chegam inteiras e saem inteiras: é preferência, não acervo, e não vale a pena remendar campo a campo
  if (rota === 'guardar') {
    const dados = JSON.stringify(corpo.prefs ?? {})
    if (dados.length > TETO) throw new Recusa(400, 'São preferências demais para guardar de uma vez.')
    await db.prepare('INSERT INTO prefs_conta (dono, dados, em) VALUES (?, ?, ?) ON CONFLICT(dono) DO UPDATE SET dados = excluded.dados, em = excluded.em')
      .bind(eu, dados, Date.now()).run()
    return { guardado: true }
  }

  throw new Recusa(404, 'Não conhecemos este pedido.')
}

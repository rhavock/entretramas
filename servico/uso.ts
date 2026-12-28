// Preferências e uso da IA guardados por conta: o interruptor da Strella, a data em que o autor autorizou cada tipo de envio
// e os créditos de imagem. O site mostra esses dados; quem decide é o serviço.
import { Recusa, type Banco } from './portal'
import { permiteIA, registrar } from './privacidade'

export const IMAGENS_PERIODO = 50
const DIA = 86_400_000, PERIODO = 30 * DIA
export type Fim = 'universo' | 'revisao' | 'imagem' | 'lexico'
const FINS: Fim[] = ['universo', 'revisao', 'imagem', 'lexico']
export const fimDe = (caminho: string): Fim | null => (caminho === '/extrair' ? 'universo' : caminho === '/revisar' ? 'revisao' : caminho === '/imagem' ? 'imagem' : caminho === '/palavra' ? 'lexico' : null)

interface Linha { desligada: number; autorizou: string; imgInicio: number; imgUsados: number; bonusGastos: number }
const ler = async (db: Banco, dono: string): Promise<Linha> =>
  (await db.prepare('SELECT desligada, autorizou, imgInicio, imgUsados, bonusGastos FROM uso_ia WHERE dono = ?').bind(dono).first<Linha>()) ?? { desligada: 0, autorizou: '{}', imgInicio: 0, imgUsados: 0, bonusGastos: 0 }
const gravar = (db: Banco, dono: string, l: Linha) =>
  db.prepare('INSERT INTO uso_ia (dono, desligada, autorizou, imgInicio, imgUsados, bonusGastos, atualizadoEm) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(dono) DO UPDATE SET desligada = excluded.desligada, autorizou = excluded.autorizou, imgInicio = excluded.imgInicio, imgUsados = excluded.imgUsados, bonusGastos = excluded.bonusGastos, atualizadoEm = excluded.atualizadoEm')
    .bind(dono, l.desligada, l.autorizou, l.imgInicio, l.imgUsados, l.bonusGastos, Date.now()).run()
const datas = (l: Linha): Partial<Record<Fim, number>> => { try { return JSON.parse(l.autorizou) as Partial<Record<Fim, number>> } catch { return {} } }

/** Créditos de imagem: a cota de cada 30 dias, contados da primeira imagem, mais os créditos de recompensa ainda não gastos. */
async function saldo(db: Banco, dono: string, l: Linha, agora = Date.now()) {
  const ganhos = (await db.prepare('SELECT COALESCE(SUM(creditos), 0) AS n FROM penas_recompensas WHERE dono = ? AND resgatadaEm > 0').bind(dono).first<{ n: number }>().catch(() => null))?.n ?? 0
  const inicio = l.imgInicio || agora, vez = 0, usados = l.imgUsados
  const bonus = Math.max(0, ganhos - l.bonusGastos)
  return { limite: IMAGENS_PERIODO + bonus, usados: Math.min(usados, IMAGENS_PERIODO), bonus, saldo: Math.max(0, IMAGENS_PERIODO - usados) + bonus, renova: inicio + (vez + 1) * PERIODO, vez, inicio }
}
/** Traz o período para o atual: passados 30 dias, a contagem recomeça dali. */
function emDia(l: Linha, agora: number): Linha {
  if (!l.imgInicio) return { ...l, imgInicio: agora, imgUsados: 0 }
  const vez = Math.floor((agora - l.imgInicio) / PERIODO)
  return vez > 0 ? { ...l, imgInicio: l.imgInicio + vez * PERIODO, imgUsados: 0 } : l
}

const estado = async (db: Banco, dono: string, l: Linha) => { const e = emDia(l, Date.now()), s = await saldo(db, dono, e); return { desligada: !!l.desligada, autorizou: datas(l), creditos: { limite: s.limite, usados: s.usados, bonus: s.bonus, saldo: s.saldo, renova: s.renova } } }

/** Rotas /uso/…: o que o site lê e o que o autor muda. */
export async function uso(db: Banco, rota: string, dono: string, corpo: Record<string, unknown>) {
  const l = await ler(db, dono)
  if (rota === 'estado') return estado(db, dono, l)
  if (rota === 'desligar') { const n = { ...l, desligada: corpo.desligada ? 1 : 0 }; await gravar(db, dono, n); return estado(db, dono, n) }
  throw new Recusa(404, 'Rota desconhecida.')
}

/**
 * Porteiro dos pedidos de IA. Recusa quando a Strella está desligada na conta, quando o pedido não traz a autorização do autor
 * e, para imagens, quando não há crédito. A primeira autorização de cada tipo de envio fica registrada com a data.
 */
export async function antesDaIA(db: Banco, dono: string, fim: Fim, corpo: Record<string, unknown>) {
  let l = await ler(db, dono)
  if (l.desligada) throw new Recusa(403, 'A Strella está desligada na sua conta. Para usar, ligue de novo em Minha conta.')
  if (corpo.autorizo !== true) throw new Recusa(400, 'Este pedido chegou sem a sua autorização de envio. Recarregue a página (Ctrl+F5) e tente de novo.')
  // e, antes de tudo, as permissões daquele manuscrito (Central de Privacidade)
  await permiteIA(db, dono, corpo.livro, fim)
  const d = datas(l)
  if (!d[fim]) { d[fim] = Date.now(); l = { ...l, autorizou: JSON.stringify(Object.fromEntries(FINS.filter(f => d[f]).map(f => [f, d[f]]))) }; await gravar(db, dono, l) }
  if (fim === 'imagem') {
    const s = await saldo(db, dono, emDia(l, Date.now()))
    if (s.saldo < 1) throw new Recusa(402, 'Você não tem créditos de imagem neste período. Nada foi gerado.')
  }
  await registrar(db, dono, 'analise', { alvo: typeof corpo.titulo === 'string' ? corpo.titulo : '', detalhe: fim === 'universo' ? 'Montagem do universo pela Strella' : fim === 'revisao' ? 'Revisão de texto pela Strella' : fim === 'lexico' ? 'Consulta de palavras à Strella' : 'Geração de imagem pela Strella', ...(fim === 'lexico' ? { juntarMs: 6 * 3_600_000 } : {}) })
}

/** Depois de a imagem chegar: desconta um crédito (primeiro da cota do período, depois dos de recompensa) e devolve o saldo. */
export async function gastarImagem(db: Banco, dono: string) {
  const l = emDia(await ler(db, dono), Date.now())
  const n = l.imgUsados < IMAGENS_PERIODO ? { ...l, imgUsados: l.imgUsados + 1 } : { ...l, bonusGastos: l.bonusGastos + 1 }
  await gravar(db, dono, n)
  return (await estado(db, dono, n)).creditos
}

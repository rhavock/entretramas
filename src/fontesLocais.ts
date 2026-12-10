// Fontes do computador do autor (Times New Roman, Arial…) guardadas neste aparelho para irem dentro do PDF.
// O Entretramas não distribui essas fontes: o autor aponta os arquivos que já tem, e eles ficam só neste navegador
// (não entram na sincronização nem nos backups).
import { del, get, keys, set } from 'idb-keyval'

export type Variante = 'n' | 'b' | 'i' | 'bi'
export const NOME_VARIANTE: Record<Variante, string> = { n: 'regular', b: 'negrito', i: 'itálico', bi: 'negrito itálico' }
const chave = (familia: string, v: Variante) => `fonte:${familia.trim().toLowerCase()}|${v}`

export interface DadosFonte { familia: string; variante: Variante; podeEmbutir: boolean }

/** Lê o nome da família, o estilo e a licença de embutir de um arquivo TrueType ou OpenType. Devolve null se não for uma fonte só. */
export function lerFonte(bytes: Uint8Array): DadosFonte | null {
  try {
    const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), assin = v.getUint32(0)
    if (assin !== 0x00010000 && assin !== 0x4f54544f && assin !== 0x74727565) return null
    const tabelas: Record<string, number> = {}
    for (let t = 0, n = v.getUint16(4); t < n; t++) { const o = 12 + t * 16; tabelas[String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3])] = v.getUint32(o + 8) }
    const nm = tabelas.name
    if (nm === undefined) return null
    const qtd = v.getUint16(nm + 2), textos = nm + v.getUint16(nm + 4)
    let familia = '', peso = -1
    for (let r = 0; r < qtd; r++) {
      const o = nm + 6 + r * 12, plat = v.getUint16(o), id = v.getUint16(o + 6), tam = v.getUint16(o + 8), ini = textos + v.getUint16(o + 10)
      if (id !== 1 && id !== 16) continue
      let s = ''
      if (plat === 3 || plat === 0) for (let k = 0; k + 1 < tam; k += 2) s += String.fromCharCode(v.getUint16(ini + k))
      else for (let k = 0; k < tam; k++) s += String.fromCharCode(bytes[ini + k])
      // prefere o nome do Windows (plataforma 3) e o nome de família simples (1), que é o que os programas mostram
      const p = (plat === 3 ? 2 : 0) + (id === 1 ? 1 : 0)
      if (s && p > peso) { familia = s; peso = p }
    }
    if (!familia) return null
    const os2 = tabelas['OS/2']
    const sel = os2 !== undefined ? v.getUint16(os2 + 62) : 0, mac = tabelas.head !== undefined ? v.getUint16(tabelas.head + 44) : 0
    const negrito = !!(sel & 0x20) || !!(mac & 1), italico = !!(sel & 0x01) || !!(mac & 2)
    const tipo = os2 !== undefined ? v.getUint16(os2 + 8) : 0
    return { familia, variante: negrito && italico ? 'bi' : negrito ? 'b' : italico ? 'i' : 'n', podeEmbutir: !(tipo & 0x0002) }
  } catch { return null }
}

/** Guarda os arquivos escolhidos. Devolve o que entrou e o que foi recusado, com o motivo. */
export async function guardarFontes(arquivos: File[], familiaPedida: string): Promise<{ guardadas: Variante[]; recusadas: string[] }> {
  const guardadas: Variante[] = [], recusadas: string[] = []
  for (const a of arquivos) {
    if (a.size > 20 * 1024 * 1024) { recusadas.push(`${a.name}: arquivo grande demais`); continue }
    const bytes = new Uint8Array(await a.arrayBuffer()), d = lerFonte(bytes)
    if (!d) { recusadas.push(`${a.name}: não é um arquivo de fonte TrueType ou OpenType (.ttf ou .otf)`); continue }
    if (d.familia.trim().toLowerCase() !== familiaPedida.trim().toLowerCase()) { recusadas.push(`${a.name}: é a fonte ${d.familia}, não ${familiaPedida}`); continue }
    if (!d.podeEmbutir) { recusadas.push(`${a.name}: a licença gravada na fonte não permite embuti-la em documentos`); continue }
    await set(chave(d.familia, d.variante), bytes)
    guardadas.push(d.variante)
  }
  return { guardadas, recusadas }
}

export const fonteGuardada = async (familia: string, v: Variante) => (await get<Uint8Array>(chave(familia, v))) ?? null
export async function variantesGuardadas(familia: string): Promise<Variante[]> {
  const pre = `fonte:${familia.trim().toLowerCase()}|`
  return (await keys()).filter((k): k is string => typeof k === 'string' && k.startsWith(pre)).map(k => k.slice(pre.length) as Variante)
}
export async function esquecerFonte(familia: string) { for (const v of await variantesGuardadas(familia)) await del(chave(familia, v)) }

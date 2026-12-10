// Cópia da estante na nuvem. O ZIP do backup é cifrado aqui, no navegador, com uma chave derivada da senha do autor
// (PBKDF2 + AES-GCM); só os bytes cifrados sobem. A senha não é guardada nem enviada: sem ela, a cópia não abre.
import { STRELLA } from './extracao'
import { useApp } from './store'

export interface CopiaNuvem { partes: number; tamanho: number; livros: number; sal: string; iv: string; criadoEm: number }

/** A nuvem existe para quem entrou com convite, no site ligado ao serviço. */
export const nuvemLigada = () => !!STRELLA && !!useApp.getState().sub.convite

const PARTE = 900_000
const VOLTAS = 600_000
const b64 = (v: Uint8Array) => { let s = ''; for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
const deB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  const codigo = useApp.getState().sub.convite?.codigo
  if (!STRELLA || !codigo) throw new Error('A cópia na nuvem é para quem entrou com convite.')
  let resp: Response
  try { resp = await fetch(`${STRELLA}/nuvem/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Convite': codigo }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com a nuvem. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'A nuvem não respondeu agora. Tente de novo em instantes.')
  return j as T
}

async function chaveDe(senha: string, sal: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal as BufferSource, iterations: VOLTAS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}

export const estadoNuvem = async () => (await pedir<{ copia: CopiaNuvem | null }>('estado')).copia

/** Cifra o backup com a senha e o envia em pedaços. A cópia anterior só é trocada quando a nova chega inteira. */
export async function guardarNaNuvem(backup: Blob, senha: string, livros: number, andar: (feito: number) => void = () => {}): Promise<CopiaNuvem | null> {
  const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, await chaveDe(senha, sal), await backup.arrayBuffer()))
  const total = Math.max(1, Math.ceil(cifrado.length / PARTE))
  const envio = Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')
  for (let n = 0; n < total; n++) {
    await pedir('enviar', { envio, n, total, dados: b64(cifrado.subarray(n * PARTE, (n + 1) * PARTE)) })
    andar((n + 1) / total)
  }
  return (await pedir<{ copia: CopiaNuvem | null }>('concluir', { envio, total, tamanho: cifrado.length, livros, sal: b64(sal), iv: b64(iv) })).copia
}

/** Baixa a cópia e a abre com a senha. Devolve o ZIP do backup da estante. */
export async function trazerDaNuvem(copia: CopiaNuvem, senha: string, andar: (feito: number) => void = () => {}): Promise<File> {
  const partes: Uint8Array[] = []
  for (let n = 0; n < copia.partes; n++) {
    partes.push(deB64((await pedir<{ dados: string }>('baixar', { n })).dados))
    andar((n + 1) / copia.partes)
  }
  const cifrado = new Uint8Array(partes.reduce((s, p) => s + p.length, 0))
  let pos = 0
  for (const p of partes) { cifrado.set(p, pos); pos += p.length }
  let aberto: ArrayBuffer
  try { aberto = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(copia.iv) as BufferSource }, await chaveDe(senha, deB64(copia.sal)), cifrado) }
  catch { throw new Error('A senha não abre esta cópia. Confira se é a mesma usada ao guardar.') }
  return new File([aberto], 'estante_da_nuvem.zip', { type: 'application/zip' })
}

export const apagarDaNuvem = () => pedir('apagar')

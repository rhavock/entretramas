// Sincronização entre aparelhos da mesma conta. Cada livro (sem os arquivos de imagem) sobe cifrado com uma chave
// derivada da senha da sincronização, que o autor digita uma vez em cada aparelho; o navegador guarda a chave de um
// jeito que não permite copiá-la. O serviço só vê bytes cifrados e um número de revisão por livro.
//
// Há uma cópia só de cada livro. Quando dois aparelhos mexeram no mesmo livro, as mudanças são juntadas: capítulo a
// capítulo e campo a campo, fica o que mudou desde a última sincronização; se os dois mudaram o mesmo capítulo, fica o
// mais recente e o outro texto vai para o histórico de versões. Nenhum texto é descartado sem ficar no histórico.
import { del, get, keys, set } from 'idb-keyval'
import { create } from 'zustand'
import { identidade, STRELLA } from './extracao'
import { guardarVersao } from './historico'
import { aoExcluirLivro, carregarDocx, carregarImagem, salvarDocx, salvarImagem, ultimaEdicao, useApp } from './store'
import type { Capitulo, Livro } from './types'

/** o que este aparelho sabe da última vez em que um livro ficou igual ao da nuvem */
interface Base { rev: number; em: number; caps: Record<string, string>; ordem: string[]; campos: Record<string, string>; solto?: boolean }
interface Guardado { chave?: CryptoKey; sal?: string; livros: Record<string, Base>; apagar: string[] }
interface Remoto { id: string; rev: number; partes: number; iv: string; apagado: boolean }
interface ArqRemoto { id: string; livro: string; partes: number; iv: string }
interface EstadoRemoto { chave: { sal: string; iv: string; conferir: string } | null; livros: Remoto[]; arquivos?: ArqRemoto[] }

interface Painel {
  /** este aparelho tem a chave e está sincronizando */
  ligada: boolean
  /** a conta já tem sincronização ligada em algum aparelho (indefinido enquanto não consultou) */
  naNuvem?: boolean
  andando: boolean
  ultima: number | null
  erro: string | null
  avisos: string[]
}
export const useSinc = create<Painel>(() => ({ ligada: false, andando: false, ultima: null, erro: null, avisos: [] }))

const PARTE = 900_000
const VOLTAS = 600_000
const PROVA = 'entretramas-sinc'
export const SENHA_SINC_MIN = 8
const b64 = (v: Uint8Array) => { let s = ''; for (let i = 0; i < v.length; i += 0x8000) s += String.fromCharCode(...v.subarray(i, i + 0x8000)); return btoa(s) }
const deB64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const sorteio = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => b.toString(16).padStart(2, '0')).join('')

const conta = () => useApp.getState().sub.conta
/** A sincronização é da conta: precisa do serviço, de uma conta aberta e de a estante aberta ser a dela. */
export const sincDisponivel = () => !!STRELLA && !!conta()
const estanteDaConta = () => { const s = useApp.getState(); return s.pronto && !!s.sub.conta && s.donoLocal === s.sub.conta.email }
const CHAVE = (email: string) => 'entretramas:sinc:' + email
const ler = async (email: string): Promise<Guardado> => (await get<Guardado>(CHAVE(email))) ?? { livros: {}, apagar: [] }

class Falha extends Error { constructor(msg: string, public status = 0) { super(msg) } }
async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/sinc/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Falha('Sem conexão com a nuvem. A sincronização volta sozinha quando a internet voltar.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Falha(j?.erro || 'A sincronização não respondeu agora.', resp.status)
  return j as T
}

// ---------- cifra ----------
async function derivar(senha: string, sal: Uint8Array) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(senha), 'PBKDF2', false, ['deriveKey'])
  // a chave não é extraível: fica guardada no navegador, mas nem o próprio site consegue lê-la ou copiá-la
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: sal as BufferSource, iterations: VOLTAS, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
const fluxo = async (dados: Uint8Array, t: CompressionStream | DecompressionStream) => { const w = t.writable.getWriter(); void w.write(dados as BufferSource).catch(() => {}); void w.close().catch(() => {}); return new Uint8Array(await new Response(t.readable).arrayBuffer()) }
async function cifrar(chave: CryptoKey, valor: unknown) {
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const claro = await fluxo(new TextEncoder().encode(JSON.stringify(valor)), new CompressionStream('gzip'))
  return { iv: b64(iv), dados: new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, chave, claro as BufferSource)) }
}
async function abrir<T = Livro>(chave: CryptoKey, iv: string, dados: Uint8Array): Promise<T> {
  let claro: ArrayBuffer
  try { claro = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(iv) as BufferSource }, chave, dados as BufferSource) }
  catch { throw new Falha('Este aparelho não conseguiu abrir um livro da nuvem com a chave guardada. Desligue e ligue a sincronização de novo, com a senha atual.') }
  return JSON.parse(new TextDecoder().decode(await fluxo(new Uint8Array(claro), new DecompressionStream('gzip'))))
}

// ---------- comparar e juntar ----------
/** resumo curto de um valor, para saber se mudou sem guardar o valor inteiro */
function resumo(v: unknown) {
  const s = JSON.stringify(v) ?? ''
  let a = 0xdeadbeef, b = 0x41c6ce57
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677) }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909)
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909)
  return s.length.toString(36) + ':' + (4294967296 * (2097151 & b) + (a >>> 0)).toString(36)
}
const FORA = new Set(['id', 'capitulos', 'atualizadoEm'])
const rCap = (c: Capitulo) => resumo([c.titulo, c.sub ?? '', c.html, !!c.avulsa, c.peca ?? '', c.o ?? null, ...(c.tit ? [c.tit] : [])])
const rCampos = (l: Livro) => { const o: Record<string, string> = {}; for (const [k, v] of Object.entries(l)) if (!FORA.has(k) && v !== undefined) o[k] = resumo(v); return o }
const baseDe = (l: Livro, rev: number): Base => ({ rev, em: l.atualizadoEm, caps: Object.fromEntries(l.capitulos.map(c => [c.id, rCap(c)])), ordem: l.capitulos.map(c => c.id), campos: rCampos(l) })
const mesmaLista = (a: string[], b: string[]) => a.length === b.length && a.every((x, i) => x === b[i])
const igualBase = (l: Livro, b: Base) => { const n = baseDe(l, b.rev); return mesmaLista(n.ordem, b.ordem) && n.ordem.every(id => n.caps[id] === b.caps[id]) && Object.keys({ ...n.campos, ...b.campos }).every(k => n.campos[k] === b.campos[k]) }
/** dois livros têm o mesmo conteúdo (datas de edição à parte)? */
function iguais(a: Livro, b: Livro) {
  if (!mesmaLista(a.capitulos.map(c => c.id), b.capitulos.map(c => c.id)) || a.capitulos.some((c, i) => rCap(c) !== rCap(b.capitulos[i]))) return false
  const ca = rCampos(a), cb = rCampos(b), ks = new Set([...Object.keys(ca), ...Object.keys(cb)])
  for (const k of ks) if (ca[k] !== cb[k]) return false
  return true
}

/** Junta o livro deste aparelho (L) com o da nuvem (R), sabendo como ele estava na última sincronização (base). */
export function juntar(L: Livro, R: Livro, base?: Base): Livro {
  const novoR = R.atualizadoEm > L.atualizadoEm
  const A = novoR ? R : L
  const res = { ...A } as Livro & Record<string, unknown>
  const eL = L as unknown as Record<string, unknown>, eR = R as unknown as Record<string, unknown>
  // campos fora dos capítulos (fichas, enredo, página, capa…): vale o lado que mudou; se os dois mudaram, o mais recente
  if (base) for (const k of new Set([...Object.keys(L), ...Object.keys(R)])) {
    if (FORA.has(k)) continue
    const hl = eL[k] === undefined ? undefined : resumo(eL[k]), hr = eR[k] === undefined ? undefined : resumo(eR[k]), hb = base.campos[k]
    if (hl === hr) continue
    const v = hl === hb ? eR[k] : hr === hb ? eL[k] : (A as unknown as Record<string, unknown>)[k]
    if (v === undefined) delete res[k]; else res[k] = v
  }
  // diário de escrita: os dias dos dois aparelhos
  if (L.diario || R.diario) res.diario = { ...(novoR ? L : R).diario, ...A.diario }

  const bc = base?.caps ?? {}
  const mL = new Map(L.capitulos.map(c => [c.id, c])), mR = new Map(R.capitulos.map(c => [c.id, c]))
  const fica = new Map<string, Capitulo>()
  for (const id of new Set([...mL.keys(), ...mR.keys()])) {
    const l = mL.get(id), r = mR.get(id), b = bc[id]
    if (l && r) {
      const hl = rCap(l), hr = rCap(r)
      const v = hl === hr ? l : hl === b ? r : hr === b ? l : (r.em ?? 0) > (l.em ?? 0) || ((r.em ?? 0) === (l.em ?? 0) && novoR) ? r : l
      // o texto que não ficou entra no histórico de versões do capítulo
      if (l.html !== r.html) void guardarVersao(L.id, v === l ? r : l, { forcar: true })
      fica.set(id, v)
    } else {
      const so = (l ?? r)!
      // estava nos dois e um lado excluiu: sai, a não ser que o outro lado tenha mexido nele depois
      if (b !== undefined && rCap(so) === b) void guardarVersao(L.id, so, { forcar: true, excluido: true })
      else fica.set(id, so)
    }
  }
  // ordem dos capítulos: a do lado que a mudou; os capítulos novos do outro lado entram depois do vizinho que tinham
  const oL = L.capitulos.map(c => c.id), oR = R.capitulos.map(c => c.id)
  const usaR = base ? (mesmaLista(oL, base.ordem) ? true : mesmaLista(oR, base.ordem) ? false : novoR) : novoR
  const primeira = usaR ? oR : oL, segunda = usaR ? oL : oR
  const ordem = primeira.filter(id => fica.has(id))
  segunda.forEach((id, i) => {
    if (!fica.has(id) || ordem.includes(id)) return
    const p = i > 0 ? ordem.indexOf(segunda[i - 1]) : -1
    ordem.splice(p >= 0 ? p + 1 : i === 0 ? 0 : ordem.length, 0, id)
  })
  res.capitulos = ordem.map(id => fica.get(id)!)
  res.atualizadoEm = Math.max(L.atualizadoEm, R.atualizadoEm)
  return res
}

// ---------- subir e descer ----------
async function baixar(chave: CryptoKey, r: Remoto) {
  const partes: Uint8Array[] = []
  for (let n = 0; n < r.partes; n++) partes.push(deB64((await pedir<{ dados: string }>('baixar', { id: r.id, n, rev: r.rev })).dados))
  const tudo = new Uint8Array(partes.reduce((s, p) => s + p.length, 0))
  let pos = 0
  for (const p of partes) { tudo.set(p, pos); pos += p.length }
  return abrir(chave, r.iv, tudo)
}
/** Envia o livro por cima da revisão `base`. Devolve a revisão nova, ou null se outro aparelho gravou antes. */
async function subir(chave: CryptoKey, livro: Livro, base: number) {
  const { iv, dados } = await cifrar(chave, livro)
  const total = Math.max(1, Math.ceil(dados.length / PARTE)), envio = sorteio()
  for (let n = 0; n < total; n++) await pedir('enviar', { id: livro.id, envio, n, total, dados: b64(dados.subarray(n * PARTE, (n + 1) * PARTE)) })
  const r = await pedir<{ ok: boolean; rev: number }>('concluir', { id: livro.id, envio, total, base, iv })
  return r.ok ? r.rev : null
}

// ---------- arquivos dos livros: imagens (fichas, capa) e o DOCX original ----------
// Cada arquivo tem um nome que nunca é reaproveitado, então sobe uma vez só e nunca muda.
const DOCX = (livroId: string) => 'docx' + livroId
/** os arquivos que um livro usa */
const arquivosDe = (l: Livro) => new Set([...l.imagens.map(i => i.id), l.capa?.imagemId, ...(l.capaVersoes ?? []).map(v => v.capa.imagemId), l.docx ? DOCX(l.id) : undefined].filter((x): x is string => !!x && /^[a-z0-9]{6,40}$/.test(x)))
/** arquivos que o serviço recusou nesta sessão (sem espaço, grande demais): não insiste a cada rodada */
const recusados = new Set<string>()

async function subirArquivo(chave: CryptoKey, id: string, livro: string) {
  let valor: unknown
  if (id === DOCX(livro)) { const o = await carregarDocx<{ bytes?: ArrayBuffer }>(livro); if (!o?.bytes) return; valor = { docx: { ...o, bytes: b64(new Uint8Array(o.bytes)) } } }
  else { const d = await carregarImagem(id); if (!d) return; valor = { img: d } }
  const { iv, dados } = await cifrar(chave, valor)
  const total = Math.max(1, Math.ceil(dados.length / PARTE)), envio = sorteio()
  for (let n = 0; n < total; n++) await pedir('arq-enviar', { id, envio, n, total, dados: b64(dados.subarray(n * PARTE, (n + 1) * PARTE)) })
  await pedir('arq-concluir', { id, livro, envio, total, tamanho: dados.length, iv })
}
async function baixarArquivo(chave: CryptoKey, a: ArqRemoto) {
  const partes: Uint8Array[] = []
  for (let n = 0; n < a.partes; n++) partes.push(deB64((await pedir<{ dados: string }>('arq-baixar', { id: a.id, n })).dados))
  const tudo = new Uint8Array(partes.reduce((s, p) => s + p.length, 0))
  let pos = 0
  for (const p of partes) { tudo.set(p, pos); pos += p.length }
  const v = await abrir<{ img?: string; docx?: { bytes: string } }>(chave, a.iv, tudo)
  if (v.img) await salvarImagem(a.id, v.img)
  else if (v.docx) await salvarDocx(a.livro, { ...v.docx, bytes: deB64(v.docx.bytes).buffer })
}
/** Depois dos livros: envia os arquivos que a nuvem não tem, traz os que faltam aqui e tira os que nenhum livro usa mais. */
async function arquivos(chave: CryptoKey, remotos: ArqRemoto[], emDia: Set<string>, avisos: string[]) {
  const livros = useApp.getState().livros.filter(l => emDia.has(l.id))
  const tenho = new Set((await keys()).filter((k): k is string => typeof k === 'string'))
  const aqui = (id: string, livro: string) => tenho.has(id === DOCX(livro) ? 'docx:' + livro : 'img:' + id)
  const la = new Map(remotos.map(a => [a.id, a]))
  let cheio = false
  for (const l of livros) {
    const usa = arquivosDe(l)
    for (const id of usa) {
      if (!estanteDaConta()) return
      const r = la.get(id)
      try {
        if (r && !aqui(id, l.id)) await baixarArquivo(chave, r)
        else if (!r && aqui(id, l.id) && !recusados.has(id)) await subirArquivo(chave, id, l.id)
      } catch (e) {
        const f = e as Falha
        if (f.status === 413) { recusados.add(id); cheio = cheio || /espaço/.test(f.message) } else if (f.status !== 404) throw e
      }
    }
    // arquivos deste livro que ele deixou de usar (imagem excluída, arte da capa trocada)
    const sobra = remotos.filter(a => a.livro === l.id && !usa.has(a.id)).map(a => a.id)
    if (sobra.length) await pedir('arq-apagar', { ids: sobra.slice(0, 40) })
  }
  if (cheio) avisos.push('O espaço da sincronização para imagens acabou (cerca de 100 MB por conta). Os textos continuam sincronizando; as imagens que não couberam ficam só neste aparelho.')
  else if (recusados.size) avisos.push('Há arquivos grandes demais para a sincronização: eles ficam só neste aparelho.')
}

let rodando: Promise<void> | null = null
let deNovo = false
let relogio: ReturnType<typeof setTimeout> | undefined
/** Pede uma sincronização daqui a pouco (pedidos seguidos viram um só). */
export function agendarSinc(ms = 4000) { clearTimeout(relogio); relogio = setTimeout(() => void sincronizar(), ms) }

/** Uma rodada: confere a nuvem, traz o que mudou lá, junta com o que mudou aqui e envia. */
export function sincronizar(): Promise<void> {
  if (rodando) { deNovo = true; return rodando }
  rodando = rodada().finally(() => { rodando = null; if (deNovo) { deNovo = false; agendarSinc(1500) } })
  return rodando
}

async function rodada() {
  const eu = conta()
  if (!STRELLA || !eu || !estanteDaConta()) return
  const g = await ler(eu.email)
  if (!g.chave) { useSinc.setState({ ligada: false }); return }
  const gravar = () => set(CHAVE(eu.email), g)
  const avisos: string[] = []
  useSinc.setState({ ligada: true, andando: true })
  try {
    const est = await pedir<EstadoRemoto>('estado')
    // a sincronização foi desligada (ou religada com outra senha) em outro aparelho: este para e avisa
    if (!est.chave || est.chave.sal !== g.sal) {
      await set(CHAVE(eu.email), { livros: {}, apagar: [] } satisfies Guardado)
      useSinc.setState({ ligada: false, naNuvem: !!est.chave, andando: false, erro: null, avisos: [est.chave ? 'A sincronização foi religada em outro aparelho com outra senha. Ligue de novo aqui, com a senha nova.' : 'A sincronização foi desligada em outro aparelho. Os livros deste aparelho continuam aqui.'] })
      return
    }
    const remotos = new Map(est.livros.map(r => [r.id, r]))
    /** livros que terminam esta rodada iguais aos da nuvem: só deles os arquivos são conferidos */
    const emDia = new Set<string>()

    // livros excluídos aqui: a nuvem guarda só a marca, para os outros aparelhos saberem
    for (const id of [...g.apagar]) {
      if (!useApp.getState().livros.some(l => l.id === id) && remotos.get(id) && !remotos.get(id)!.apagado) await pedir('apagar', { id })
      g.apagar = g.apagar.filter(x => x !== id); delete g.livros[id]
      remotos.delete(id)
      await gravar()
    }

    for (const id of new Set([...remotos.keys(), ...useApp.getState().livros.map(l => l.id)])) {
      if (!estanteDaConta() || conta()?.email !== eu.email) return
      const r = remotos.get(id)
      let base = g.livros[id]
      const local = () => useApp.getState().livros.find(l => l.id === id)
      if (r?.apagado) {
        // excluído em outro aparelho: aqui o livro fica, fora da sincronização (nunca se apaga manuscrito sozinho)
        if (local()) { if (!base?.solto) { g.livros[id] = { ...(base ?? baseDe(local()!, r.rev)), solto: true }; await gravar() } avisos.push(`“${local()!.titulo}” foi excluído em outro aparelho. Ele continua neste, fora da sincronização.`) }
        else if (base) { delete g.livros[id]; await gravar() }
        continue
      }
      if (base?.solto) { if (local()) avisos.push(`“${local()!.titulo}” foi excluído em outro aparelho. Ele continua neste, fora da sincronização.`); continue }

      // 1. a nuvem tem revisão que este aparelho não viu: traz e junta
      if (r && r.rev > (base?.rev ?? 0)) {
        const R = await baixar(g.chave, r)
        const L = local()
        if (!L) { useApp.getState().inserirLivro(R); base = baseDe(R, r.rev) }
        else {
          const M = juntar(L, R, base)
          if (!iguais(M, L)) {
            // o autor está digitando neste livro agora: deixa para a próxima rodada, para não trocar o texto sob o cursor
            if (ultimaEdicao.id === id && Date.now() - ultimaEdicao.t < 1500) { deNovo = true; continue }
            const mudouTexto = M.capitulos.some(c => { const l = L.capitulos.find(x => x.id === c.id); return !!l && l.html !== c.html })
            useApp.getState().aplicarSinc(M, mudouTexto)
          }
          base = { ...baseDe(R, r.rev), em: iguais(M, R) ? (local() ?? M).atualizadoEm : -1 }
        }
        g.livros[id] = base; await gravar()
      }
      // 2. este aparelho tem algo que a nuvem não tem: envia por cima da revisão conhecida
      const L = local()
      if (L && (!base || base.em !== L.atualizadoEm)) {
        // a data mudou mas o conteúdo é o mesmo da nuvem (o editor regravou o mesmo texto): não há o que enviar
        if (base && r && base.em !== -1 && igualBase(L, base)) { base.em = L.atualizadoEm; await gravar(); continue }
        const rev = await subir(g.chave, L, r ? base?.rev ?? 0 : 0)
        if (rev === null) { deNovo = true; continue } // outro aparelho gravou antes: a próxima rodada junta
        g.livros[id] = baseDe(L, rev); await gravar()
      }
      if (local() && g.livros[id] && !g.livros[id].solto) emDia.add(id)
    }
    if (!deNovo) await arquivos(g.chave, est.arquivos ?? [], emDia, avisos)
    useSinc.setState({ andando: false, ultima: Date.now(), erro: null, avisos, naNuvem: true })
  } catch (e) {
    const f = e as Falha
    // sessão vencida ou conta trocada: não é erro da sincronização
    useSinc.setState({ andando: false, erro: f.status === 401 ? null : f.message || 'A sincronização falhou agora; ela tenta de novo sozinha.', avisos })
  }
}

// ---------- ligar e desligar ----------
/** Consulta se a conta já tem sincronização e se este aparelho já tem a chave. */
export async function estadoSinc() {
  const eu = conta()
  if (!eu) return
  const g = await ler(eu.email)
  useSinc.setState({ ligada: !!g.chave })
  const est = await pedir<EstadoRemoto>('estado')
  useSinc.setState({ naNuvem: !!est.chave })
}

/** Liga a sincronização neste aparelho. Na primeira vez da conta, a senha é criada; depois, é conferida. */
export async function ligarSinc(senha: string) {
  const eu = conta()
  if (!eu || !estanteDaConta()) throw new Error('Entre na sua conta para ligar a sincronização.')
  let est = await pedir<EstadoRemoto>('estado')
  let chave: CryptoKey
  if (!est.chave) {
    const sal = crypto.getRandomValues(new Uint8Array(16)), iv = crypto.getRandomValues(new Uint8Array(12))
    chave = await derivar(senha, sal)
    const conferir = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: iv as BufferSource }, chave, new TextEncoder().encode(PROVA)))
    try { est = await pedir<EstadoRemoto>('chave', { sal: b64(sal), iv: b64(iv), conferir: b64(conferir) }) }
    catch (e) { if ((e as Falha).status !== 409) throw e; est = await pedir<EstadoRemoto>('estado') }
  }
  if (!est.chave) throw new Error('A sincronização não respondeu agora. Tente de novo.')
  chave = await derivar(senha, deB64(est.chave.sal))
  try { await crypto.subtle.decrypt({ name: 'AES-GCM', iv: deB64(est.chave.iv) as BufferSource }, chave, deB64(est.chave.conferir) as BufferSource) }
  catch { throw new Error('A senha não confere com a que foi usada ao ligar a sincronização em outro aparelho.') }
  const g = await ler(eu.email)
  // chave nova (outra senha): o que este aparelho sabia das revisões deixa de valer
  await set(CHAVE(eu.email), { chave, sal: est.chave.sal, livros: g.sal === est.chave.sal ? g.livros : {}, apagar: g.sal === est.chave.sal ? g.apagar : [] } satisfies Guardado)
  useSinc.setState({ ligada: true, naNuvem: true, erro: null, avisos: [] })
  await sincronizar()
}

/** Tira a chave deste aparelho: ele para de sincronizar. Os livros ficam aqui e na nuvem. */
export async function desligarSincAqui(email = conta()?.email) {
  if (!email) return
  const g = await ler(email)
  delete g.chave
  await set(CHAVE(email), g)
  useSinc.setState({ ligada: false, andando: false, erro: null, avisos: [] })
}
/** Apaga da nuvem tudo o que a sincronização guardou e desliga em todos os aparelhos. Os livros dos aparelhos ficam. */
export async function desligarSincTudo() {
  const eu = conta()
  if (!eu) return
  await pedir('desligar')
  await del(CHAVE(eu.email))
  useSinc.setState({ ligada: false, naNuvem: false, andando: false, erro: null, avisos: [], ultima: null })
}
/** A conta foi excluída: some também o que este aparelho guardava da sincronização dela. */
export const esquecerSinc = (email: string) => { useSinc.setState({ ligada: false, naNuvem: undefined, andando: false, erro: null, avisos: [], ultima: null }); return del(CHAVE(email)) }

// ---------- motor ----------
let armado = false
/** Liga o motor uma vez: sincroniza ao abrir, quando a janela volta, a cada meio minuto e pouco depois de cada edição. */
export function armarSinc() {
  if (armado || !STRELLA) return
  armado = true
  aoExcluirLivro.push(id => {
    const eu = conta()
    if (!eu || !estanteDaConta()) return
    void ler(eu.email).then(g => { if (g.chave && g.livros[id] && !g.apagar.includes(id)) { g.apagar.push(id); return set(CHAVE(eu.email), g).then(() => agendarSinc(1000)) } })
  })
  useApp.subscribe((s, p) => { if (s.livros !== p.livros && useSinc.getState().ligada) agendarSinc() })
  const voltar = () => { if (document.visibilityState === 'visible' && useSinc.getState().ligada) agendarSinc(400) }
  document.addEventListener('visibilitychange', voltar)
  window.addEventListener('focus', voltar)
  window.addEventListener('online', voltar)
  setInterval(() => { if (document.visibilityState === 'visible' && useSinc.getState().ligada && navigator.onLine) void sincronizar() }, 30_000)
}
/** A conta entrou (ou o app abriu): vê se este aparelho tem a chave dela e, tendo, sincroniza. */
export async function retomarSinc() {
  const eu = conta()
  useSinc.setState({ ligada: false, naNuvem: undefined, erro: null, avisos: [], ultima: null })
  if (!eu || !STRELLA) return
  armarSinc()
  if ((await ler(eu.email)).chave) { useSinc.setState({ ligada: true }); agendarSinc(600) }
}

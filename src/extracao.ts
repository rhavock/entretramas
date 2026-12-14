import { z } from 'zod'
import type { Ficha, Livro } from './types'
import { textoDe } from './analise'
import { categoriaDoRotulo } from './vinculos'
import { uid, useApp } from './store'
import { Esquema, Revisao, SISTEMA, SISTEMA_REVISAO, type Extracao } from './esquema'
import { juntarCertas } from './juntar'

export type { Extracao }

export const textoDoLivro = (l: Livro) => l.capitulos.map((c, i) => `=== Capítulo ${i + 1}: ${c.titulo} ===\n${textoDe(c.html)}`).join('\n\n')

// ---------- Serviço da Strella: a chave do modelo fica no servidor, nunca no navegador ----------

/** Endereço do serviço (pasta servico/). No site publicado vem da configuração; neste computador, o servidor de desenvolvimento atende em /strella. */
export const STRELLA = ((import.meta.env.VITE_STRELLA_URL as string | undefined) ?? '').replace(/\/+$/, '') || (import.meta.env.DEV ? '/strella' : '')

let pronta: Promise<boolean> | undefined
/** O serviço existe e tem a chave do modelo configurada? */
export const strellaPronta = () => useApp.getState().config.strellaDesligada ? Promise.resolve(false) : (pronta ??= STRELLA ? fetch(STRELLA + '/estado').then(r => (r.ok ? r.json() : { pronta: false })).then(j => !!j.pronta).catch(() => false) : Promise.resolve(false))

/** Teste fechado: no site publicado, o app só abre para quem tem convite. No computador de desenvolvimento não há porteiro. */
export const EXIGE_CONVITE = !!STRELLA && !import.meta.env.DEV
/** Como o navegador se apresenta ao serviço: a sessão da conta em que a pessoa entrou. */
export const identidade = (): Record<string, string> => { const s = useApp.getState().sub; return s.conta ? { 'X-Sessao': s.conta.sessao } : {} }
export async function pedir<T>(rota: string, corpo: unknown): Promise<T> {
  if (useApp.getState().config.strellaDesligada) throw new Error('A Strella está desligada nas preferências (Minha conta).')
  let resp: Response
  try {
    // todo pedido de IA sai daqui depois de o autor autorizar o envio na tela; o serviço recusa o que chega sem essa marca
    resp = await fetch(STRELLA + rota, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ ...(corpo as object), autorizo: true }) })
  } catch {
    throw new Error('Não foi possível falar com a Strella. Verifique a internet e tente de novo.')
  }
  const j = await resp.json().catch(() => null)
  if (!resp.ok) throw new Error(j?.erro || 'A Strella está indisponível no momento. Tente de novo em instantes.')
  return j as T
}

type Creditos = NonNullable<ReturnType<typeof useApp.getState>['sub']['creditosConta']>
async function uso(rota: string, corpo: unknown = {}): Promise<{ desligada: boolean; creditos: Creditos } | null> {
  if (!STRELLA || !useApp.getState().sub.conta) return null
  try {
    const resp = await fetch(`${STRELLA}/uso/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
    return resp.ok ? await resp.json() : null
  } catch { return null }
}
/** Guarda o saldo de imagens que o serviço informou. */
export const guardarCreditos = (c?: Creditos | null) => { if (c && typeof c.saldo === 'number') useApp.getState().setSub(s => ({ ...s, creditosConta: c })) }
/**
 * Ao entrar: traz da conta o saldo de imagens e o interruptor da Strella. Desligada vence dos dois lados (aqui ou na conta);
 * ligar de novo só acontece quando o autor liga, em Minha conta.
 */
export async function trazerUso() {
  const r = await uso('estado')
  if (!r) return
  guardarCreditos(r.creditos)
  const aqui = !!useApp.getState().config.strellaDesligada
  if (r.desligada && !aqui) useApp.getState().setConfig({ strellaDesligada: true })
  else if (aqui && !r.desligada) await uso('desligar', { desligada: true })
}
/** O autor ligou ou desligou a Strella: a conta guarda a escolha, e o serviço passa a recusar os pedidos quando desligada. */
export const gravarDesligada = (desligada: boolean) => uso('desligar', { desligada })

export async function extrairNuvem(livro: Livro): Promise<Extracao> {
  try {
    return Esquema.parse(await pedir('/extrair', { titulo: livro.titulo, texto: textoDoLivro(livro) }))
  } catch (e) {
    throw e instanceof z.ZodError ? new Error('A análise veio incompleta. Tente de novo.') : e
  }
}

/** A ficha técnica que a IA devolveu, no formato dos campos da ficha (chave: "tipo|nome"). */
export function camposDaIA(ex: Extracao) {
  const out: Record<string, { rotulo: string; valor: string }[]> = {}
  const monta = (chave: string, pares: [string, string][]) => { out[chave] = pares.filter(([, v]) => v?.trim()).map(([rotulo, valor]) => ({ rotulo, valor: valor.trim() })) }
  for (const p of ex.personagens) monta('personagem|' + p.nome, [['Ocupação ou título', p.ocupacao], ['Personalidade', p.personalidade], ['Objetivo na história', p.objetivo], ['Origem', p.origem]])
  for (const x of ex.lugares) monta('lugar|' + x.nome, [['Tipo', x.tipo], ['Localização', x.localizacao], ['Aparência e atmosfera', x.atmosfera], ['Importância na história', x.importancia]])
  for (const x of ex.objetos) monta('objeto|' + x.nome, [['Tipo', x.tipo], ['Dono ou portador', x.dono], ['Aparência', x.aparencia], ['Importância na história', x.importancia]])
  return out
}

// ---------- IA local (Ollama): o texto não sai do computador ----------

export const OLLAMA = 'http://localhost:11434'
const MAX_PEDACO = 24000 // caracteres por pedido (~8 mil tokens), para caber no contexto de modelos locais
const CONTEXTO = 16384

export async function modelosLocais(): Promise<string[]> {
  const r = await fetch(OLLAMA + '/api/tags')
  if (!r.ok) throw new Error('O Ollama respondeu com erro ' + r.status)
  return ((await r.json()).models ?? []).map((m: { name: string }) => m.name)
}

/** Divide o livro em pedidos por capítulo; capítulos longos são quebrados em parágrafos inteiros, sem cortar texto. */
function pedacos(l: Livro) {
  const out: { cap: number; titulo: string; texto: string }[] = []
  l.capitulos.forEach((c, i) => {
    let atual = ''
    for (const par of textoDe(c.html).split('\n')) {
      if (atual && atual.length + par.length > MAX_PEDACO) { out.push({ cap: i + 1, titulo: c.titulo, texto: atual }); atual = '' }
      atual += (atual ? '\n' : '') + par
    }
    if (atual.trim()) out.push({ cap: i + 1, titulo: c.titulo, texto: atual })
  })
  return out
}

/** Mesmo nome, ou um deles é só a primeira palavra do outro ("Helena" e "Helena Duarte"). */
export function mesmoNome(a: string, b: string) {
  const x = a.trim().toLowerCase(), y = b.trim().toLowerCase()
  if (x === y) return true
  const [curto, longo] = x.length < y.length ? [x, y] : [y, x]
  return curto.length > 2 && !curto.includes(' ') && longo.startsWith(curto + ' ')
}

const LOCAL = `

Você recebe um trecho do livro por vez. Responda somente com o JSON pedido, usando listas vazias quando o trecho não tiver nada daquele tipo.

Cada característica física dita no texto (idade, cabelo, olhos, pele, porte, marcas, vestimenta) vira uma entrada própria em "tracos", com a citação; ela não vai na descrição. Por exemplo, a frase "Bia, de olhos castanhos, tinha vinte anos" gera dois traços para Bia: olhos "castanhos" e idade "vinte anos", ambos com o trecho "Bia, de olhos castanhos, tinha vinte anos".

A descrição do personagem e o resumo de cada cena são escritos com as suas palavras, em uma ou duas frases, sem copiar parágrafos do texto. Registre de uma a três cenas por trecho, só os acontecimentos que movem a história. Cada personagem, lugar e objeto aparece uma única vez na resposta.`

/** Diz ao modelo quem já foi fichado nos trechos anteriores, para ele reutilizar os mesmos nomes. */
function conhecidos(partes: Extracao[]) {
  const nomes = mesclar(partes).personagens.map(p => p.nome)
  return nomes.length ? `Personagens já fichados em trechos anteriores: ${nomes.join(', ')}. Quando um deles reaparecer, use exatamente esse nome.\n\n` : ''
}

function mesclar(partes: Extracao[]): Extracao {
  const r: Extracao = { genero: partes.find(p => p.genero)?.genero ?? '', personagens: [], lugares: [], objetos: [], relacoes: [], cenas: [] }
  for (const p of partes) {
    for (const x of p.personagens) {
      const nomes = [x.nome, ...x.apelidos]
      const ja = r.personagens.find(y => [y.nome, ...y.apelidos].some(a => nomes.some(b => mesmoNome(a, b))))
      if (!ja) { r.personagens.push(structuredClone(x)); continue }
      // fica como nome principal o mais completo; os demais viram apelidos
      if (mesmoNome(ja.nome, x.nome) && x.nome.length > ja.nome.length) { ja.apelidos.push(ja.nome); ja.nome = x.nome }
      for (const a of nomes) if (![ja.nome, ...ja.apelidos].some(b => igual(a, b))) ja.apelidos.push(a)
      if (!ja.descricao) ja.descricao = x.descricao
      if (!ja.papel) ja.papel = x.papel
      for (const t of x.tracos) if (!ja.tracos.some(z => z.chave === t.chave)) ja.tracos.push(t)
    }
    for (const grupo of ['lugares', 'objetos'] as const) for (const x of p[grupo]) {
      const ja = r[grupo].find(y => mesmoNome(y.nome, x.nome))
      if (!ja) r[grupo].push({ ...x } as never)
      else { if (x.nome.length > ja.nome.length) ja.nome = x.nome; if (!ja.descricao) ja.descricao = x.descricao }
    }
    // o mesmo par pode ter vínculos de naturezas diferentes; o que se repete é o mesmo par com a mesma natureza
    for (const x of p.relacoes) if (!r.relacoes.some(y => y.tipo === x.tipo && ((igual(y.a, x.a) && igual(y.b, x.b)) || (igual(y.a, x.b) && igual(y.b, x.a))))) r.relacoes.push(x)
    r.cenas.push(...p.cenas)
  }
  return r
}

/** Extrai o universo com um modelo rodando no Ollama deste computador, um trecho por vez. */
export async function extrairLocal(livro: Livro, modelo: string, aoAvancar?: (feito: number, total: number) => void): Promise<Extracao> {
  const lista = pedacos(livro)
  const formato = z.toJSONSchema(Esquema)
  const partes: Extracao[] = []
  for (const [i, p] of lista.entries()) {
    aoAvancar?.(i, lista.length)
    let ok: Extracao | null = null
    for (let tentativa = 0; tentativa < 2 && !ok; tentativa++) {
      let resp: Response
      try {
        resp = await fetch(OLLAMA + '/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: modelo, stream: false, think: false, format: formato, options: { temperature: 0, num_ctx: CONTEXTO },
            messages: [
              { role: 'system', content: SISTEMA + LOCAL },
              { role: 'user', content: `${conhecidos(partes)}<trecho capitulo="${p.cap}" titulo="${p.titulo}">\n${p.texto}\n</trecho>\n\nExtraia o universo deste trecho. Todas as cenas pertencem ao capítulo ${p.cap}.` },
            ],
          }),
        })
      } catch {
        throw new Error('A conexão com o Ollama caiu durante a análise. Confira se ele continua aberto.')
      }
      if (!resp.ok) throw new Error(`O Ollama recusou o pedido (erro ${resp.status}). Confira se o modelo “${modelo}” está instalado.`)
      try {
        const lido = Esquema.safeParse(JSON.parse((await resp.json())?.message?.content ?? ''))
        if (lido.success) ok = lido.data
      } catch { /* resposta fora do formato: tenta mais uma vez */ }
    }
    if (!ok) throw new Error(`O modelo local não devolveu fichas válidas para o capítulo ${p.cap}. Modelos maiores costumam seguir melhor o formato.`)
    ok.cenas.forEach(c => { c.capitulo = p.cap })
    partes.push(ok)
  }
  aoAvancar?.(lista.length, lista.length)
  return mesclar(partes)
}

/** Revisa um trecho com um modelo do Ollama deste computador: o texto não sai daqui. Devolve o mesmo formato da revisão da Strella. */
export async function revisarLocal(modelo: string, texto: string): Promise<unknown> {
  for (let tentativa = 0; tentativa < 2; tentativa++) {
    let resp: Response
    try {
      resp = await fetch(OLLAMA + '/api/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: modelo, stream: false, think: false, format: z.toJSONSchema(Revisao), options: { temperature: 0.1, num_ctx: CONTEXTO }, messages: [{ role: 'system', content: SISTEMA_REVISAO }, { role: 'user', content: `<capitulo>\n${texto}\n</capitulo>\n\nRevise este capítulo.` }] }),
      })
    } catch { throw new Error('A conexão com o Ollama caiu durante a revisão. Confira se ele continua aberto.') }
    if (!resp.ok) throw new Error(`O Ollama recusou o pedido (erro ${resp.status}). Confira se o modelo “${modelo}” está instalado.`)
    try { const lido = Revisao.safeParse(JSON.parse((await resp.json())?.message?.content ?? '')); if (lido.success) return lido.data } catch { /* fora do formato: tenta mais uma vez */ }
  }
  throw new Error('O modelo local não devolveu uma revisão válida. Modelos maiores costumam seguir melhor o formato.')
}

export interface Selecao { personagens: boolean[]; lugares: boolean[]; objetos: boolean[]; relacoes: boolean; cenas: boolean }

const igual = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

/** Grava no livro o que o autor aprovou. Nunca sobrescreve o que ele já tinha escrito nas fichas. */
type Campo = { rotulo: string; valor: string }
// campos que são contagem do texto: atualizam a cada varredura. Os demais só entram onde o autor ainda não escreveu.
const CONTAGENS = ['Aparece em', 'Menções no texto', 'Contracena com', 'Quem aparece aqui', 'Aparece com']
const AUTOMATICA = /^(?:\d+ menç(?:ão|ões) em |Primeira aparição em “)/
function completar(f: Ficha, lista: Campo[] = []) {
  for (const c of lista) {
    const atual = f.campos.find(x => igual(x.rotulo, c.rotulo))
    if (!atual) f.campos.push({ ...c })
    else if (CONTAGENS.some(r => igual(r, c.rotulo)) || !atual.valor.trim()) atual.valor = c.valor
  }
}

export function aplicar(l: Livro, ex: Extracao, sel: Selecao, campos: Record<string, Campo[]> = {}) {
  // ficha criada pela varredura e que o autor não tocou: pode mudar de gaveta se a leitura melhorar ("Capão Redondo" é lugar)
  const intocada = (f: Ficha) => (!f.descricao || AUTOMATICA.test(f.descricao)) && !f.retratoId && !Object.keys(f.tracos).length && !l.imagens.some(i => i.fichaId === f.id)
  const mudarTipo = (f: Ficha, tipo: Ficha['tipo']) => {
    if (f.tipo === 'personagem') { l.relacoes = l.relacoes.filter(r => r.a !== f.id && r.b !== f.id); l.cenas.forEach(c => { c.personagens = c.personagens.filter(p => p !== f.id) }) }
    f.tipo = tipo
    f.campos = f.campos.filter(c => !['Papel na história', 'Ocupação ou título', 'Vínculos', 'Tipo', ...CONTAGENS].some(r => igual(r, c.rotulo)))
  }
  const resumo = { fichas: 0, completadas: 0, relacoes: 0, cenas: 0, juntadas: 0 }
  const textos = l.capitulos.map(c => ({ id: c.id, t: textoDe(c.html) }))
  const achar = (nome: string) => l.fichas.find(f => f.tipo === 'personagem' && [f.nome, ...f.apelidos.split(',')].some(n => igual(n, nome)))
    ?? l.fichas.find(f => f.tipo === 'personagem' && mesmoNome(f.nome, nome))

  ex.personagens.forEach((p, i) => {
    if (!sel.personagens[i]) return
    let f = achar(p.nome) ?? p.apelidos.filter(n => !ex.personagens.some(q => q !== p && igual(q.nome, n))).map(achar).find(Boolean)
    const deOutroTipo = f ? undefined : l.fichas.find(x => x.tipo !== 'personagem' && igual(x.nome, p.nome) && intocada(x))
    if (deOutroTipo) { mudarTipo(deOutroTipo, 'personagem'); f = deOutroTipo }
    if (f) resumo.completadas++
    else {
      f = { id: uid(), tipo: 'personagem', nome: p.nome, apelidos: '', descricao: '', campos: [], tracos: {} }
      l.fichas.push(f)
      resumo.fichas++
    }
    const ficha = f
    // a leitura às vezes lista como "apelido" o nome de outra pessoa: nome que já é de outra ficha, ou de outro personagem lido agora, não entra
    const alheio = (n: string) => l.fichas.some(x => x !== ficha && x.tipo === 'personagem' && igual(x.nome, n)) || ex.personagens.some(q => q !== p && igual(q.nome, n))
    const nomes = new Set([...ficha.apelidos.split(','), ...[p.nome, ...p.apelidos].filter(n => !alheio(n))].map(s => s.trim()).filter(s => s && !igual(s, ficha.nome)))
    ficha.apelidos = [...nomes].join(', ')
    if (!ficha.descricao || (AUTOMATICA.test(ficha.descricao) && p.descricao)) ficha.descricao = p.descricao
    completar(ficha, campos['personagem|' + p.nome])
    if (p.papel && !ficha.campos.some(c => igual(c.rotulo, 'Papel na história'))) ficha.campos.push({ rotulo: 'Papel na história', valor: p.papel })
    for (const t of p.tracos) {
      if (ficha.tracos[t.chave] || !t.valor.trim()) continue
      // só vale como "do manuscrito" se a citação existir mesmo no texto
      const origem = textos.find(c => t.trecho.trim().length > 3 && c.t.includes(t.trecho.trim()))
      if (origem) { ficha.tracos[t.chave] = { valor: t.valor, origem: 'manuscrito', trecho: t.trecho.trim(), capituloId: origem.id }; continue }
      // citação inexata: procura a frase do manuscrito que contém a própria característica
      const alvo = t.valor.trim().toLowerCase()
      let achado: { trecho: string; capituloId: string } | undefined
      for (const c of textos) {
        const frase = c.t.split(/(?<=[.!?…])\s+|\n+/).find(fr => fr.toLowerCase().includes(alvo))
        if (frase) { achado = { trecho: frase.trim(), capituloId: c.id }; break }
      }
      ficha.tracos[t.chave] = achado && alvo.length > 3 ? { valor: t.valor, origem: 'manuscrito', ...achado } : { valor: t.valor, origem: 'criativa' }
    }
  })

  for (const [tipo, lista, marcados] of [['lugar', ex.lugares, sel.lugares], ['objeto', ex.objetos, sel.objetos]] as const) {
    lista.forEach((x, i) => {
      if (!marcados[i]) return
      let f = l.fichas.find(y => y.tipo === tipo && igual(y.nome, x.nome)) ?? l.fichas.find(y => y.tipo === tipo && mesmoNome(y.nome, x.nome))
      const deOutroTipo = f ? undefined : l.fichas.find(y => igual(y.nome, x.nome) && intocada(y))
      if (deOutroTipo) { mudarTipo(deOutroTipo, tipo); f = deOutroTipo }
      if (f) { if (!f.descricao || AUTOMATICA.test(f.descricao)) f.descricao = x.descricao; resumo.completadas++ }
      else { f = { id: uid(), tipo, nome: x.nome, apelidos: '', descricao: x.descricao, campos: [], tracos: {} }; l.fichas.push(f); resumo.fichas++ }
      completar(f, campos[tipo + '|' + x.nome])
      if (!igual(f.nome, x.nome) && !f.apelidos.split(',').some(a => igual(a, x.nome))) f.apelidos = [f.apelidos, x.nome].filter(s => s.trim()).join(', ')
    })
  }

  if (sel.relacoes) for (const r of ex.relacoes) {
    const a = achar(r.a), b = achar(r.b)
    if (!a || !b || a.id === b.id) continue
    const categoria = r.tipo && r.tipo !== 'indefinida' ? r.tipo : categoriaDoRotulo(r.rotulo)
    // o que já está no painel não volta: nem o que o autor confirmou ou corrigiu, nem o que ele rejeitou
    const doPar = l.relacoes.filter(x => (x.a === a.id && x.b === b.id) || (x.a === b.id && x.b === a.id))
    if (doPar.some(x => igual(x.rotulo, r.rotulo) || (x.categoria ?? categoriaDoRotulo(x.rotulo)) === categoria || categoria === 'indefinida')) continue
    const trecho = (r.trecho ?? '').trim()
    const literal = trecho.length > 3 ? textos.find(c => c.t.includes(trecho)) : undefined
    const capituloId = literal?.id ?? l.capitulos[Math.round(r.capitulo ?? 0) - 1]?.id
    l.relacoes.push({
      id: uid(), a: a.id, b: b.id, rotulo: r.rotulo, categoria, estado: 'sugerida',
      ...(/^contracena/i.test(r.rotulo) ? { direcao: 'sem' as const } : {}),
      ...(trecho || capituloId ? { evidencia: { capituloId, trecho, literal: !!literal } } : {}),
    })
    resumo.relacoes++
  }

  if (sel.cenas) for (const c of ex.cenas) {
    if (l.cenas.some(x => igual(x.titulo, c.titulo))) continue
    l.cenas.push({
      id: uid(), titulo: c.titulo, resumo: c.resumo, tipo: c.virada ? 'virada' : 'cena', quando: c.quando,
      capituloId: l.capitulos[Math.round(c.capitulo) - 1]?.id,
      personagens: [...new Set(c.personagens.map(n => achar(n)?.id).filter((x): x is string => !!x))],
    })
    resumo.cenas++
  }
  if (!l.genero && ex.genero) l.genero = ex.genero
  resumo.juntadas += juntarCertas(l)
  return resumo
}

// O lado do site na sala de leitores beta: os pedidos ao serviço e a passagem do manuscrito para a versão de leitura.
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'
import { palavrasDosBlocos, type Bloco, type CapituloBeta, type EstadoComentario, type Pedaco, type Situacao } from './betaRegras'
import { levaRotulo, numeroCap } from './secoes'
import type { Capitulo, Livro } from './types'

export interface ComentarioBeta {
  id: string; versao: number; cap: string; capTitulo: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string
  categoria: string; texto: string; estado: EstadoComentario; resposta: string; respostaEm: number; criadoEm: number
}
export interface CapInfo { id: string; titulo: string; sub: string; palavras: number }
export interface LeitorBeta {
  id: string; codigo: string; nome: string; email: string; membro: boolean; caps: string[] | null; comentar: boolean; geral: boolean; outros: boolean; prazo: number
  criadoEm: number; aceitoEm: number; ultimoEm: number; cap: string; pct: number; concluidos: number; total: number; situacao: Situacao; comentarios: number
}
export interface SalaAberta {
  sala: { id: string; livro: string; titulo: string; autor: string; nome: string; mensagem: string; termo: string; prazo: number; comentarios: boolean; versao: number; encerradaEm: number; criadaEm: number }
  capitulos: CapInfo[]; versoes: { n: number; nota: string; criadaEm: number }[]; acessos: { leitor: string; tipo: string; aparelho: string; em: number }[]
  leitores: LeitorBeta[]; comentarios: (ComentarioBeta & { leitor: string })[]; convite?: string
}
export interface SalaNaLista { id: string; livro: string; titulo: string; nome: string; versao: number; prazo: number; encerradaEm: number; capitulos: number; convidados: number; aceitos: number; concluidas: number; progresso: number; comentarios: number; pendentes: number }
export interface ListaDeSalas { salas: SalaNaLista[]; recebidas: { codigo: string; aceito: boolean; prazo: number; nome: string; titulo: string; autor: string }[] }

export interface ConviteAberto { estado: 'convite'; nome: string; titulo: string; autor: string; mensagem: string; termo: string; prazo: number; voltando: boolean; soConta: boolean; comConta: boolean; minha: boolean }
export type FalaDaLeitura = ComentarioBeta & { meu: boolean; de: string }
export interface LeituraAberta {
  estado: 'sala'; nome: string; titulo: string; autor: string; mensagem: string; versao: number; nota: string; versaoEm: number; prazo: number
  leitor: { nome: string; marca: string; membro: boolean; comentar: boolean; geral: boolean }; podeVincular: boolean
  capitulos: (CapInfo & { lido: number })[]; pct: number; concluidos: number; total: number; posicao: { cap: string; bloco: number } | null; comentarios: FalaDaLeitura[]
}
export interface CapituloLido { id: string; versao: number; titulo: string; sub: string; blocos: Bloco[] }

export const betaLigada = () => !!STRELLA && EXIGE_CONVITE

async function pedir<T>(rota: string, corpo: object, fica = false): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo), ...(fica ? { keepalive: true } : {}) }) }
  catch { throw new Error('Não foi possível falar com o Entretramas. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw Object.assign(new Error(j?.erro || 'A sala não respondeu agora. Tente de novo em instantes.'), { status: resp.status })
  return j as T
}
export const pedirBeta = <T = SalaAberta>(rota: string, corpo: object = {}) => pedir<T>('beta/' + rota, corpo)

/** A chave de quem lê sem conta, guardada só neste aparelho. Navegador que não guarda nada pede o e-mail a cada visita. */
const gaveta = (codigo: string) => 'entretramas:beta:' + codigo
const naMao = new Map<string, string>()
const chaveDe = (codigo: string) => { try { return localStorage.getItem(gaveta(codigo)) ?? naMao.get(codigo) } catch { return naMao.get(codigo) } }
export function guardarChave(codigo: string, chave: string) { naMao.set(codigo, chave); try { localStorage.setItem(gaveta(codigo), chave) } catch { /* fica só enquanto a página estiver aberta */ } }
export const pedirLeitura = <T>(codigo: string, rota: string, corpo: object = {}, fica = false) => pedir<T>('leitura/' + rota, { ...corpo, codigo, chave: chaveDe(codigo) }, fica)

export const linkDoConvite = (codigo: string) => `${location.origin}${location.pathname}#/leitura/${codigo}`

// ---------- do manuscrito para a versão de leitura ----------
const SEPARADOR = /^(\*\s*){1,5}$|^✦$/
/** O texto de um capítulo em parágrafos simples: só palavras, negrito e itálico. Imagens e diagramação ficam no manuscrito. */
export function blocosDe(html: string): Bloco[] {
  const d = new DOMParser().parseFromString(html, 'text/html'), out: Bloco[] = [], notas: string[] = []
  const temVerso = !!d.querySelector('p[data-verso]')
  const pedacos = (el: Element): Pedaco[] => {
    const ps: Pedaco[] = []
    const por = (t: string, m: number) => { const u = ps[ps.length - 1]; if (!t) return; if (u && (u[1] ?? 0) === m) u[0] += t; else ps.push(m ? [t, m] : [t]) }
    const desce = (no: Node, m: number) => {
      if (no.nodeType === 3) return por((no.textContent ?? '').replace(/\u00a0/g, ' '), m)
      if (no.nodeType !== 1) return
      const e = no as Element
      if (e.tagName === 'BR') return por('\n', m)
      if (e.tagName === 'IMG') return
      if (e.hasAttribute('data-nota')) { notas.push((e.getAttribute('data-nota') ?? '').replace(/\*+/g, '')); return por(`[${notas.length}]`, m) }
      const n = m | (/^(STRONG|B)$/.test(e.tagName) ? 1 : 0) | (/^(EM|I)$/.test(e.tagName) ? 2 : 0)
      for (const f of e.childNodes) desce(f, n)
    }
    for (const f of el.childNodes) desce(f, 0)
    return ps
  }
  const por = (t: Bloco['t'], x: Pedaco[]) => {
    const texto = x.map(p => p[0]).join('')
    if (t === 'p' && SEPARADOR.test(texto.trim())) return void out.push({ t: 's', x: [] })
    if (texto.trim()) out.push({ t, x })
    // a linha em branco separa estrofes; na prosa, o espaço entre parágrafos já é da leitura
    else if (temVerso && out.length && out[out.length - 1].x.length) out.push({ t: 'p', x: [] })
  }
  const bloco = (el: Element, t: Bloco['t'] = 'p') => {
    if (el.tagName === 'HR') { if (!el.hasAttribute('data-quebra')) out.push({ t: 's', x: [] }) }
    else if (/^H\d$/.test(el.tagName)) por('h', pedacos(el))
    else if (el.tagName === 'BLOCKQUOTE') [...el.children].forEach(f => bloco(f, 'c'))
    else if (/^[UO]L$/.test(el.tagName)) [...el.children].forEach((li, i) => por(t, [[el.tagName === 'OL' ? `${i + 1}. ` : '• '], ...pedacos(li)]))
    else if (el.hasAttribute('data-tabela')) for (const tr of el.querySelectorAll('tr')) por(t, [...tr.children].flatMap((c, i): Pedaco[] => [...(i ? [[' · '] as Pedaco] : []), ...pedacos(c)]))
    else if (el.tagName === 'DIV') [...el.children].forEach(f => bloco(f, t))
    else por(el.hasAttribute('data-epigrafe') ? 'c' : t, pedacos(el))
  }
  ;[...d.body.children].forEach(e => bloco(e))
  notas.forEach((n, i) => out.push({ t: 'c', x: [[`[${i + 1}] ${n}`]] }))
  while (out.length && !out[out.length - 1].x.length) out.pop()
  return out
}

export const tituloNaSala = (l: Livro, c: Capitulo) => (levaRotulo(c) ? `${numeroCap(l, c.id)}. ${c.titulo}` : c.titulo) || 'Sem título'
/** As partes do livro que têm texto para ler: sem o sumário e o índice, que são feitos de números de página. */
export const partesDaObra = (l: Livro) => l.capitulos.filter(c => !c.peca).map(c => ({ cap: c, titulo: tituloNaSala(l, c), blocos: blocosDe(c.html) })).map(p => ({ ...p, palavras: palavrasDosBlocos(p.blocos) })).filter(p => p.palavras)
export type ParteDaObra = ReturnType<typeof partesDaObra>[number]
export const paraASala = (ps: ParteDaObra[]): CapituloBeta[] => ps.map(p => ({ id: p.cap.id, titulo: p.titulo, sub: p.cap.sub ?? '', blocos: p.blocos }))

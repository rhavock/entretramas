// O lado do site na sala de leitores beta: os pedidos ao serviço e a passagem do manuscrito para a versão de leitura.
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'
import { palavrasDosBlocos, type Pergunta, type Respostas, type AlvoComentario, type Bloco, type CapituloBeta, type DesenhoBeta, type EstadoComentario, type FolhaBeta, type MedidaBeta, type Situacao } from './betaRegras'
import { automatica } from './medir'
import { comNotas } from './notas'
import { mapear } from './textoDoDom'
import { levaRotulo, numeroCap } from './secoes'
import type { Capitulo, Livro } from './types'

export interface ComentarioBeta {
  id: string; versao: number; cap: string; capTitulo: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string
  categoria: string; texto: string; estado: EstadoComentario; resposta: string; respostaEm: number; criadoEm: number; /** trecho, parágrafo inteiro ou geral */ alvo: AlvoComentario
}
export interface CapInfo { id: string; titulo: string; sub: string; palavras: number; /** papel da página de apoio; vazio num capítulo comum */ peca: string }
export interface NotaBeta { versao: number; cap: string; capTitulo: string; nota: number; em: number }
export interface QuestionarioBeta { id: string; cap: string; capTitulo: string; titulo: string; perguntas: Pergunta[]; aberto: boolean; criadoEm: number }
export interface RespondidoBeta { questionario: string; leitor: string; versao: number; respostas: Respostas; em: number }
/** O questionário como o leitor o recebe: antes de terminar o capítulo, só que existe e quantas perguntas tem. */
export interface QuestionarioDoLeitor { id: string; cap: string; titulo: string; quantas: number; aberto: boolean; liberado: boolean; perguntas: Pergunta[]; minha: Respostas | null; em: number }
export interface LeitorBeta {
  id: string; codigo: string; nome: string; email: string; membro: boolean; caps: string[] | null; comentar: boolean; geral: boolean; outros: boolean; prazo: number
  criadoEm: number; aceitoEm: number; ultimoEm: number; cap: string; pct: number; concluidos: number; total: number; situacao: Situacao; comentarios: number
  avaliar: boolean; respondidos: number; /** a nota que deu à obra; zero é sem nota */ nota: number; /** capítulos que terminou */ lidos: string[]
}
export interface SalaAberta {
  /** o pulso da sala: a tela aberta pergunta o que mudou desde ele */
  rev: number; totais: { comentarios: number; pendentes: number }
  sala: { id: string; livro: string; titulo: string; autor: string; nome: string; mensagem: string; termo: string; prazo: number; comentarios: boolean; versao: number; encerradaEm: number; criadaEm: number }
  capitulos: CapInfo[]; versoes: { n: number; nota: string; criadaEm: number; /** falso nas salas de antes da diagramação */ diagramada: boolean }[]; acessos: { leitor: string; tipo: string; aparelho: string; em: number }[]
  leitores: LeitorBeta[]; comentarios: (ComentarioBeta & { leitor: string })[]; convite?: string
  questionarios: QuestionarioBeta[]; respostas: RespondidoBeta[]; notas: (NotaBeta & { leitor: string })[]
}
export interface SalaNaLista { id: string; livro: string; titulo: string; nome: string; versao: number; prazo: number; encerradaEm: number; capitulos: number; convidados: number; aceitos: number; concluidas: number; progresso: number; comentarios: number; pendentes: number }
export interface ListaDeSalas { salas: SalaNaLista[]; recebidas: { codigo: string; aceito: boolean; prazo: number; nome: string; titulo: string; autor: string }[] }

export interface ConviteAberto { estado: 'convite'; nome: string; titulo: string; autor: string; mensagem: string; termo: string; prazo: number; voltando: boolean; soConta: boolean; comConta: boolean; minha: boolean }
export type FalaDaLeitura = ComentarioBeta & { meu: boolean; de: string }
export interface LeituraAberta {
  estado: 'sala'; rev: number; nome: string; titulo: string; autor: string; mensagem: string; versao: number; nota: string; versaoEm: number; prazo: number
  leitor: { nome: string; marca: string; membro: boolean; comentar: boolean; geral: boolean; avaliar: boolean }; podeVincular: boolean
  capitulos: (CapInfo & { lido: number })[]; pct: number; concluidos: number; total: number; posicao: { cap: string; bloco: number } | null; comentarios: FalaDaLeitura[]
  questionarios: QuestionarioDoLeitor[]; notas: NotaBeta[]
}
export interface CapituloLido { id: string; versao: number; titulo: string; sub: string; blocos: Bloco[]; folha: FolhaBeta | null }
export interface DesenhoLido { desenho: DesenhoBeta | null; medidas: MedidaBeta[] }
export interface PassoDoHistorico { tipo: 'editou' | 'estado' | 'resposta'; valor: string; em: number }

export const betaLigada = () => !!STRELLA && EXIGE_CONVITE

async function pedir<T>(rota: string, corpo: object, fica = false, signal?: AbortSignal): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo), ...(fica ? { keepalive: true } : {}), signal }) }
  catch { throw new Error('Não foi possível falar com o Entretramas. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw Object.assign(new Error(j?.erro || 'A sala não respondeu agora. Tente de novo em instantes.'), { status: resp.status })
  return j as T
}
export const pedirBeta = <T = SalaAberta>(rota: string, corpo: object = {}, signal?: AbortSignal) => pedir<T>('beta/' + rota, corpo, false, signal)

/** A chave de quem lê sem conta, guardada só neste aparelho. Navegador que não guarda nada pede o e-mail a cada visita. */
const gaveta = (codigo: string) => 'entretramas:beta:' + codigo
const naMao = new Map<string, string>()
const chaveDe = (codigo: string) => { try { return localStorage.getItem(gaveta(codigo)) ?? naMao.get(codigo) } catch { return naMao.get(codigo) } }
export function guardarChave(codigo: string, chave: string) { naMao.set(codigo, chave); try { localStorage.setItem(gaveta(codigo), chave) } catch { /* fica só enquanto a página estiver aberta */ } }
export const pedirLeitura = <T>(codigo: string, rota: string, corpo: object = {}, fica = false, signal?: AbortSignal) => pedir<T>('leitura/' + rota, { ...corpo, codigo, chave: chaveDe(codigo) }, fica, signal)

export const linkDoConvite = (codigo: string) => `${location.origin}${location.pathname}#/leitura/${codigo}`

// ---------- do manuscrito para a versão de leitura ----------
/** O texto de um capítulo em parágrafos simples: só palavras, negrito e itálico. */
export const blocosDe = (html: string): Bloco[] => mapear(new DOMParser().parseFromString(comNotas(html), 'text/html').body).map(v => v.bloco)

export const tituloNaSala = (l: Livro, c: Capitulo) => (levaRotulo(c) ? `${numeroCap(l, c.id)}. ${c.titulo}` : c.titulo) || 'Sem título'
/** As partes do livro que os leitores podem receber: tudo o que tem texto ou figura. As que o Entretramas escreve sozinho não contam palavras. */
export const partesDaObra = (l: Livro) => l.capitulos.map(c => ({ cap: c, titulo: tituloNaSala(l, c), palavras: automatica(c) ? 0 : palavrasDosBlocos(blocosDe(c.html)) })).filter(p => p.palavras || automatica(p.cap) || /<img\b/i.test(p.cap.html))
export type ParteDaObra = ReturnType<typeof partesDaObra>[number]

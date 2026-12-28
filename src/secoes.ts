// O que cada parte do manuscrito é: um capítulo, que tem número, ou um prólogo, um interlúdio, um epílogo, que não têm.
// A diagramação só lê isto. O rótulo "CAPÍTULO N" sai daqui, igual na folha, no PDF, no Word e no EPUB (US05).
import type { Capitulo, Livro, TipoSecao } from './types'

export const SECOES: Record<TipoSecao, string> = {
  capitulo: 'Capítulo', prologo: 'Prólogo', prefacio: 'Prefácio', introducao: 'Introdução', interludio: 'Interlúdio',
  epilogo: 'Epílogo', posfacio: 'Posfácio', dedicatoria: 'Dedicatória', agradecimentos: 'Agradecimentos', outra: 'Seção sem número',
}
type Parte = Pick<Capitulo, 'titulo'> & Partial<Pick<Capitulo, 'sub' | 'html' | 'avulsa' | 'secao'>>

const semAcento = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim()
const PELO_NOME = Object.entries(SECOES).filter(([k]) => k !== 'capitulo' && k !== 'outra').map(([k, n]) => [k as TipoSecao, semAcento(n)] as const)

/**
 * O tipo que o título já diz. Os livros de antes não guardavam o tipo, e "Prólogo" no título basta para saber. Só vale
 * o nome sozinho, numerado ("Interlúdio II") ou seguido de pontuação ("Prólogo: a ilha"): "Epílogo de um amor" pode
 * muito bem ser um capítulo, e na dúvida ele continua sendo.
 */
export function tipoPeloTitulo(titulo: string): TipoSecao {
  const t = semAcento(titulo)
  for (const [tipo, nome] of PELO_NOME) if (t.startsWith(nome) && /^(?:\s+(?:\d+|[ivxlc]+))?\s*(?:$|[:.,|–—-])/.test(t.slice(nome.length))) return tipo
  return 'capitulo'
}
/** O tipo de uma parte do manuscrito: o que o autor escolheu ou, sem escolha, o que o título diz. */
export const tipoDaSecao = (c: Parte): TipoSecao => c.secao ?? tipoPeloTitulo(c.titulo)
/** É capítulo de verdade, dos que entram na contagem? (RN02, RN03) */
export const contaComoCapitulo = (c: Parte) => !c.avulsa && tipoDaSecao(c) === 'capitulo'

/** Número do capítulo, contando só os capítulos de verdade: nem páginas avulsas, nem prólogo, nem interlúdio. */
export const numeroCap = (l: Livro, capId: string) => { let n = 0; for (const c of l.capitulos) { if (contaComoCapitulo(c)) n++; if (c.id === capId) return n } return n }

const EXTENSO = 'um|dois|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|catorze|quinze|dezesseis|dezessete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|primeiro|segundo|terceiro|quarto|quinto|sexto|setimo|oitavo|nono|decimo'
const ROTULO = new RegExp(`^cap(?:itulo|\\.)?\\s*(?:\\d+|(?:[ivxlc]+|${EXTENSO})(?![a-z]))`)
const jaDiz = (t?: string) => !!t && ROTULO.test(semAcento(t))
/** A primeira linha do texto é, ela mesma, o rótulo ("CAPÍTULO 1", sozinho no parágrafo)? */
function comecaComRotulo(html?: string) {
  const p = html && /^\s*<(p|h[1-6])\b[^>]*>(.*?)<\/\1>/is.exec(html.slice(0, 600))
  const t = p ? p[2].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim() : ''
  return t.length < 40 && jaDiz(t)
}
/** Leva "CAPÍTULO N" acima do título? Só capítulo, e só se o autor já não escreveu o mesmo rótulo (RN04). */
export const levaRotulo = (c: Parte) => contaComoCapitulo(c) && !jaDiz(c.titulo) && !jaDiz(c.sub) && !comecaComRotulo(c.html)

/** Onde uma seção nova entra: o que abre vai antes do primeiro capítulo, o que fecha vai depois do último, o interlúdio depois de onde se está. */
export function lugarDaSecao(l: Livro, tipo: TipoSecao, aqui: number) {
  const corpo = l.capitulos.map((c, i) => (c.avulsa ? -1 : i)).filter(i => i >= 0)
  if (!corpo.length) return l.capitulos.length
  if (tipo === 'epilogo' || tipo === 'posfacio') return corpo[corpo.length - 1] + 1
  if (tipo === 'prologo' || tipo === 'introducao' || tipo === 'prefacio') return corpo[0]
  return aqui >= 0 ? aqui + 1 : corpo[corpo.length - 1] + 1
}

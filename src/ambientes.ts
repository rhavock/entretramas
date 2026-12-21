// O catálogo dos ambientes de escrita: cada um é um cenário com nome, categoria e a paleta que combina com ele.
// O cenário (o que se vê atrás) e a paleta (as cores da oficina) são coisas separadas: o ambiente só sugere a paleta.
import type { Cena } from './Cenario'
import type { CenarioProprio, Config, FotoCenario, Livro } from './types'
import { contagem, ESPECIAIS, PENAS, type TipoPena } from './penasRegras'

export type Categoria = 'terror' | 'fantasia' | 'romance' | 'ficcao' | 'suspense' | 'relaxamento' | 'historico' | 'minimalista' | 'espacial'

export const CATEGORIAS: { id: Categoria; nome: string }[] = [
  { id: 'terror', nome: 'Terror' },
  { id: 'suspense', nome: 'Suspense' },
  { id: 'fantasia', nome: 'Fantasia' },
  { id: 'ficcao', nome: 'Ficção científica' },
  { id: 'espacial', nome: 'Espacial' },
  { id: 'romance', nome: 'Romance' },
  { id: 'historico', nome: 'Histórico' },
  { id: 'relaxamento', nome: 'Relaxamento' },
  { id: 'minimalista', nome: 'Minimalista' },
]

/** Um ambiente escuro só combina com paleta escura: a clara deixa texto escuro em cima do breu. */
export interface Ambiente {
  id: string
  nome: string
  categoria: Categoria
  /** o desenho de fundo; vazio é a página limpa, sem cenário nenhum */
  cena: Cena | ''
  /** a paleta que o cenário pede emprestado; aplicar o ambiente oferece trocar para ela */
  paleta: string
  /** o desenho já é escuro por si: a oficina escurece o véu em vez de clarear */
  escura?: boolean
  /** palavras que a busca encontra além do nome e da categoria */
  busca?: string
  /** ambiente de recompensa (RF10): só se aplica depois de a pena deste tipo ser alcançada */
  exigePena?: TipoPena
  /** ou depois de uma conquista especial, pelo identificador que a gamificação já usa */
  exigeConquista?: string
  /** quando o cenário é uma fotografia de banco de imagens, em vez de um desenho feito aqui */
  foto?: FotoCenario
  /** quando o cenário é uma imagem que o próprio escritor enviou (RF04) */
  proprio?: CenarioProprio
}

/** Uma fotografia guardada, vista como ambiente: o resto da oficina não precisa saber de onde o cenário veio. */
export const fotoComoAmbiente = (f: FotoCenario | undefined): Ambiente | null => f ? {
  // os acervos às vezes usam a legenda inteira como título; aqui ele é o nome de um cenário, e nome é curto
  id: 'foto:' + f.id, nome: f.titulo.length > 36 ? f.titulo.slice(0, 34).trimEnd().replace(/[,;:.]$/, '') + '…' : f.titulo,
  categoria: 'relaxamento', cena: '', paleta: 'cosmos', escura: true, foto: f,
} : null

/** O catálogo. A ordem é a que a galeria mostra quando nenhuma categoria está escolhida. */
export const AMBIENTES: Ambiente[] = [
  { id: 'biblioteca-classica', nome: 'Biblioteca clássica', categoria: 'historico', cena: 'biblioteca', paleta: 'esmeralda', escura: true, busca: 'livros estante leitura antiga sala' },
  { id: 'noite-chuvosa', nome: 'Noite chuvosa', categoria: 'suspense', cena: 'chuva', paleta: 'cosmos', escura: true, busca: 'janela chuva vidro cidade inverno' },
  { id: 'floresta-sombria', nome: 'Floresta sombria', categoria: 'terror', cena: 'floresta', paleta: 'esmeralda', escura: true, busca: 'mata arvores neblina lua escuro' },
  { id: 'mansao-abandonada', nome: 'Mansão abandonada', categoria: 'terror', cena: 'mansao', paleta: 'cosmos', escura: true, busca: 'casa assombrada ruina gotico' },
  { id: 'reino-esquecido', nome: 'Reino esquecido', categoria: 'fantasia', cena: 'reino', paleta: 'cidade', escura: true, busca: 'castelo medieval torre penhasco' },
  { id: 'metropole-futurista', nome: 'Metrópole futurista', categoria: 'ficcao', cena: 'cidade', paleta: 'cidade', escura: true, busca: 'cidade neon noite predios' },
  { id: 'alem-do-universo', nome: 'Além do universo', categoria: 'espacial', cena: 'cosmos', paleta: 'cosmos', escura: true, busca: 'espaco planeta estrelas galaxia' },
  { id: 'cafe-em-paris', nome: 'Café em Paris', categoria: 'romance', cena: 'cafe', paleta: 'cidade', escura: true, busca: 'cafeteria rua lampiao entardecer' },
  { id: 'refugio-oriental', nome: 'Refúgio oriental', categoria: 'relaxamento', cena: 'oriente', paleta: 'deserto', escura: true, busca: 'japao templo lanternas bordo agua' },
  { id: 'aurora-boreal', nome: 'Aurora boreal', categoria: 'relaxamento', cena: 'aurora', paleta: 'aurora', escura: true, busca: 'norte gelo luzes ceu' },
  { id: 'crepusculo-no-deserto', nome: 'Crepúsculo no deserto', categoria: 'fantasia', cena: 'deserto', paleta: 'deserto', escura: true, busca: 'dunas areia sol poente' },
  { id: 'alvorada-na-serra', nome: 'Alvorada na serra', categoria: 'relaxamento', cena: 'alvorada', paleta: 'alvorada', busca: 'montanhas amanhecer neblina manha' },
  { id: 'vila-ao-entardecer', nome: 'Vila ao entardecer', categoria: 'historico', cena: 'vila', paleta: 'bordo', busca: 'aldeia igreja campo interior' },
  { id: 'colinas-ao-sol', nome: 'Colinas ao sol', categoria: 'relaxamento', cena: 'colinas', paleta: 'pergaminho', busca: 'campo verde nuvens dia' },
  { id: 'mar-aberto', nome: 'Mar aberto', categoria: 'relaxamento', cena: 'mar', paleta: 'oceano', busca: 'praia oceano barco horizonte' },
  { id: 'noite-serena', nome: 'Noite serena', categoria: 'suspense', cena: 'noite', paleta: 'cosmos', escura: true, busca: 'lua montanha silencio escuro' },
  { id: 'pagina-limpa', nome: 'Página limpa', categoria: 'minimalista', cena: '', paleta: 'pergaminho', busca: 'sem cenario nada vazio branco liso' },
  // Os quatro degraus da recompensa (RF10). A pena é recorrente, mas o ambiente é um só: a segunda pena de bronze
  // não abre um segundo refúgio. Quem passa de um degrau fica com ele para sempre, porque páginas não voltam atrás.
  { id: 'refugio-do-escritor', nome: 'Refúgio do Escritor', categoria: 'relaxamento', cena: 'refugio', paleta: 'deserto', escura: true, exigePena: 'bronze', busca: 'escrivaninha janela luminaria canto quarto noite recompensa' },
  { id: 'floresta-lunar', nome: 'Floresta Lunar', categoria: 'fantasia', cena: 'florestalunar', paleta: 'aurora', escura: true, exigePena: 'prata', busca: 'mata lua prata neblina vagalumes recompensa' },
  { id: 'biblioteca-dos-mestres', nome: 'Biblioteca dos Mestres', categoria: 'historico', cena: 'mestres', paleta: 'esmeralda', escura: true, exigePena: 'ouro', busca: 'salao livros ouro domo estantes recompensa' },
  { id: 'santuario-dos-imortais', nome: 'Santuário dos Imortais', categoria: 'espacial', cena: 'santuario', paleta: 'cosmos', escura: true, exigePena: 'diamante', busca: 'templo cristal colunas luz eternidade recompensa' },
]

/** O que um ambiente pede para ser aplicado, em palavras: vazio quer dizer que não pede nada. */
export function exigenciaDe(a: Ambiente): string {
  if (a.exigePena) { const p = PENAS.find(x => x.tipo === a.exigePena)!; return `${p.nome}, às ${p.paginas.toLocaleString('pt-BR')} páginas validadas` }
  if (a.exigeConquista) return ESPECIAIS.find(e => e.id === a.exigeConquista)?.nome ?? a.exigeConquista
  return ''
}

/**
 * Se a conta já conquistou este ambiente. O que vale é o que a Estrela validou: as páginas que ela aprovou e as
 * conquistas que ela gravou. Sem notícia da gamificação ainda, o que é de recompensa fica fechado — e fechado só
 * impede aplicar, nunca espiar (RN11, CA08).
 */
export function liberado(a: Ambiente, penas: { paginas: number; conquistas: { id: string }[] } | null): boolean {
  if (!a.exigePena && !a.exigeConquista) return true
  if (!penas) return false
  if (a.exigePena) return contagem(penas.paginas)[a.exigePena] >= 1
  return penas.conquistas.some(c => c.id === a.exigeConquista)
}


/** Um cenário enviado, visto como ambiente: o resto da oficina não precisa saber de onde o cenário veio. */
export const proprioComoAmbiente = (c: CenarioProprio | undefined): Ambiente | null => c ? {
  id: 'proprio:' + c.id, nome: c.nome, categoria: 'relaxamento', cena: '', paleta: 'cosmos', escura: true, proprio: c,
} : null

export const ambientePorId = (id?: string | null, fotos: FotoCenario[] = [], proprios: CenarioProprio[] = []): Ambiente | null => {
  const pronto = AMBIENTES.find(a => a.id === id)
  if (pronto) return pronto
  if (id?.startsWith('foto:')) return fotoComoAmbiente(fotos.find(f => 'foto:' + f.id === id))
  if (id?.startsWith('proprio:')) return proprioComoAmbiente(proprios.find(c => 'proprio:' + c.id === id))
  return null
}

/** Sem acento e em minúsculas: a busca encontra "cafe" escrevendo "café" e ao contrário. */
export const achatar = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function buscarAmbientes(termo: string, categoria: Categoria | '' = ''): Ambiente[] {
  const t = achatar(termo.trim())
  return AMBIENTES.filter(a => (!categoria || a.categoria === categoria) && (!t || achatar(a.nome + ' ' + (a.busca ?? '') + ' ' + (CATEGORIAS.find(c => c.id === a.categoria)?.nome ?? '')).includes(t)))
}

/** O que foi guardado antes de existirem ambientes: a skin trazia um cenário junto, e a chave `cenario` o ligava. */
const HERANCA: Record<string, string> = {
  pergaminho: 'colinas-ao-sol', esmeralda: 'biblioteca-classica', nevoa: 'mar-aberto', bosque: 'colinas-ao-sol',
  rosa: 'vila-ao-entardecer', bordo: 'vila-ao-entardecer', oceano: 'mar-aberto', lavanda: 'noite-serena',
  terracota: 'vila-ao-entardecer', ambar: 'colinas-ao-sol', grafite: 'noite-serena', aurora: 'aurora-boreal',
  deserto: 'crepusculo-no-deserto', cosmos: 'alem-do-universo', cidade: 'metropole-futurista', alvorada: 'alvorada-na-serra',
}

/**
 * O ambiente que vale agora. O do manuscrito aberto vence o geral (RN02); quem nunca escolheu um ambiente
 * continua vendo o cenário que a skin trazia, e quem tinha os cenários desligados continua sem nenhum (RN14).
 */
export function ambienteAtual(config: Config, livro?: Livro | null): Ambiente | null {
  const escolha = livro?.ambiente ?? config.ambiente ?? (config.cenario ? HERANCA[config.skin] : 'pagina-limpa')
  const a = ambientePorId(escolha, config.fotos ?? [], config.proprios ?? [])
  return a && (a.cena || a.foto || a.proprio) ? a : null
}

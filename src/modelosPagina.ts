// Modelos de página ilustrada: arranjos prontos, para quem não quer começar de uma folha em branco.
//
// Um modelo não é um tema nem um estilo — é uma página montada. Entra como conteúdo de verdade no
// manuscrito: uma imagem com o ajuste certo, uma caixa de texto com a largura certa, as duas no mesmo
// grupo. Depois de entrar, nada nele é especial: a pessoa move, redimensiona e apaga as peças como
// moveria qualquer outra. Um modelo que continuasse sendo modelo depois de posto seria uma gaiola.
//
// Os que sobrepõem texto à ilustração não trazem o y escrito. Y é pixel desde o alto da folha, e a
// folha só existe depois que o conteúdo entrou: escrever um número aqui seria adivinhar onde a página
// vai estar. Então o modelo diz a proporção — "o texto fica a dois terços da altura da figura" — e quem
// insere mede a figura já desenhada e converte. A regra viaja no modelo; a medida, na tela.
import { novoGrupo } from './elementos'

type At = Record<string, any>

export interface Modelo {
  id: string
  nome: string
  resumo: string
  /** pede uma ilustração antes de montar */
  imagem: boolean
  /** o conteúdo a inserir, já com o grupo que amarra as peças */
  conteudo(src: string, grupo: string): any[]
  /**
   * Para os arranjos em que as peças saem do fluxo: a figura é fixada onde caiu, e a caixa vai para
   * `x` por cento da largura da folha, na fração dada da altura da figura. As peças entram no fluxo e
   * só depois são fixadas, porque é a tela que sabe onde elas caíram — e a tela só sabe depois.
   */
  sobreposto?: { x: number; fracao: number }
}

const par = (texto = '') => ({ type: 'paragraph', ...(texto ? { content: [{ type: 'text', text: texto }] } : {}) })
const caixa = (at: At, texto: string) => ({ type: 'caixaTexto', attrs: at, content: [par(texto)] })
const img = (src: string, at: At) => ({ type: 'image', attrs: { src, alt: '', ...at } })

export const MODELOS: Modelo[] = [
  {
    id: 'topo',
    nome: 'Ilustração em cima, texto embaixo',
    resumo: 'A figura ocupa a largura inteira do papel, passando as margens, e o texto se organiza abaixo dela. É o arranjo dos livros infantis ilustrados.',
    imagem: true,
    conteudo: (src, g) => [img(src, { ajuste: 'pagina', grupo: g }), par()],
  },
  {
    id: 'legenda',
    nome: 'Ilustração com legenda',
    resumo: 'A figura na largura do texto e, logo abaixo, uma caixa estreita para a legenda — centrada, em corpo menor que o do livro.',
    imagem: true,
    conteudo: (src, g) => [img(src, { ajuste: 'coluna', grupo: g }), caixa({ alinhamento: 'centro', largura: 80, recheio: 6, grupo: g }, 'Legenda da ilustração'), par()],
  },
  {
    id: 'sobre',
    nome: 'Texto sobre a ilustração',
    resumo: 'A figura toma a página inteira e fica atrás; uma caixa clara, à frente, carrega o texto. Dá a página de abertura dos livros ilustrados.',
    imagem: true,
    sobreposto: { x: 14, fracao: 0.52 },
    conteudo: (src, g) => [
      img(src, { ajuste: 'inteira', camada: 'atras', grupo: g }),
      caixa({ camada: 'frente', largura: 72, fundo: '#f4ece0', recheio: 18, grupo: g }, 'Era uma vez'),
      par(),
    ],
  },
  {
    id: 'lado',
    nome: 'Ilustração ao lado do texto',
    resumo: 'A figura ocupa pouco menos de metade da coluna, à esquerda, e uma caixa de texto da mesma altura fica à direita.',
    imagem: true,
    sobreposto: { x: 52, fracao: 0 },
    conteudo: (src, g) => [
      img(src, { largura: 46, alinhamento: 'esquerda', grupo: g }),
      caixa({ largura: 46, grupo: g }, 'Texto ao lado da ilustração'),
      par(),
    ],
  },
  {
    id: 'destaque',
    nome: 'Destaque no meio do texto',
    resumo: 'Uma caixa com fundo e traço, na largura do texto, para uma citação, um bilhete ou um quadro à parte. Não pede ilustração.',
    imagem: false,
    conteudo: (_src, g) => [caixa({ fundo: '#f4ece0', borda: '#1d1814', espessura: 1, recheio: 16, afastamento: 12, grupo: g }, 'Um trecho em destaque'), par()],
  },
]

export { novoGrupo }

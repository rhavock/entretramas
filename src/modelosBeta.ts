// Pontos de partida para os questionários da leitura beta. O autor muda o que quiser antes de abrir aos leitores.
import type { Pergunta } from './betaRegras'

type Molde = Omit<Pergunta, 'id'>
export interface ModeloDeQuestionario { id: string; nome: string; titulo: string; /** pensado para o fim da obra ou para depois de um capítulo */ onde: 'obra' | 'capitulo'; perguntas: Molde[] }

const escolha = (texto: string, ...opcoes: string[]): Molde => ({ tipo: 'escolha', texto, opcoes })
const varias = (texto: string, ...opcoes: string[]): Molde => ({ tipo: 'escolha', texto, opcoes, varias: true })
const estrelas = (texto: string): Molde => ({ tipo: 'estrelas', texto }), escala = (texto: string): Molde => ({ tipo: 'escala', texto }), simnao = (texto: string): Molde => ({ tipo: 'simnao', texto })
const aberta = (texto: string): Molde => ({ tipo: 'aberta', texto, opcional: true })
const RITMO = escolha('Como você achou o ritmo da narrativa?', 'Muito lento', 'Adequado', 'Muito acelerado')

export const MODELOS_DE_QUESTIONARIO: ModeloDeQuestionario[] = [
  { id: 'final', nome: 'Final da obra', titulo: 'Final da obra', onde: 'obra', perguntas: [
    estrelas('Qual é a sua avaliação geral do livro?'), RITMO, escolha('O final surpreendeu você?', 'Sim', 'Parcialmente', 'Não'), aberta('O que você mudaria nesta obra?'),
  ] },
  { id: 'capitulo', nome: 'Depois de um capítulo', titulo: 'Sobre o capítulo', onde: 'capitulo', perguntas: [
    escala('De 0 a 10, quanta vontade você tem de ler o próximo?'), RITMO, simnao('Algum trecho deixou você confuso?'), aberta('O que mais marcou você neste capítulo?'),
  ] },
  { id: 'terror', nome: 'Terror', titulo: 'Leitura de terror', onde: 'obra', perguntas: [
    escala('De 0 a 10, quanto medo ou tensão a história provocou?'), varias('O que mais assustou você?', 'A atmosfera', 'A ameaça ou a criatura', 'O que ficou sugerido', 'A violência', 'Nada me assustou'),
    escolha('A ameaça apareceu na hora certa?', 'Cedo demais', 'Na hora certa', 'Tarde demais'), simnao('As decisões dos personagens diante do perigo convenceram você?'), aberta('Em que momento a tensão caiu?'),
  ] },
  { id: 'suspense', nome: 'Suspense', titulo: 'Leitura de suspense', onde: 'obra', perguntas: [
    escala('De 0 a 10, quanto a história prendeu você?'), escolha('Você descobriu a verdade antes da revelação?', 'Sim, cedo', 'Pouco antes', 'Não'),
    escolha('As pistas foram suficientes?', 'Faltaram pistas', 'Na medida', 'Entregaram demais'), simnao('A solução fez sentido para você?'), aberta('Ficou alguma pergunta sem resposta? Qual?'),
  ] },
  { id: 'fantasia', nome: 'Fantasia', titulo: 'Leitura de fantasia', onde: 'obra', perguntas: [
    estrelas('Como você avalia o mundo criado?'), escolha('As explicações sobre o mundo foram…', 'Poucas', 'Na medida', 'Excessivas'),
    simnao('As regras da magia, ou do que é fantástico, ficaram claras?'), simnao('Os nomes e os lugares foram fáceis de acompanhar?'), aberta('O que deste mundo você gostaria de conhecer melhor?'),
  ] },
  { id: 'romance', nome: 'Romance', titulo: 'Leitura de romance', onde: 'obra', perguntas: [
    escala('De 0 a 10, quanto você torceu pelo casal?'), escolha('A aproximação dos dois aconteceu…', 'Depressa demais', 'No tempo certo', 'Devagar demais'),
    simnao('Os obstáculos entre eles convenceram você?'), escolha('O desfecho deixou você…', 'Satisfeito', 'Em dúvida', 'Frustrado'), aberta('Qual cena entre os dois mais marcou você?'),
  ] },
  { id: 'ficcao', nome: 'Ficção científica', titulo: 'Leitura de ficção científica', onde: 'obra', perguntas: [
    estrelas('Como você avalia a ideia central da obra?'), escolha('As explicações de ciência e tecnologia foram…', 'Poucas', 'Na medida', 'Excessivas'),
    simnao('O futuro, ou a tecnologia, pareceu coerente do começo ao fim?'), simnao('Os personagens importaram tanto quanto as ideias?'), aberta('Alguma coisa contrariou as regras deste mundo?'),
  ] },
]
export const novaPergunta = (m: Molde): Pergunta => ({ ...m, ...(m.opcoes ? { opcoes: [...m.opcoes] } : {}), id: crypto.randomUUID().slice(0, 8) })

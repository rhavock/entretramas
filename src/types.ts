export type OrigemTraco = 'manuscrito' | 'autor' | 'criativa'

export interface Traco {
  valor: string
  origem: OrigemTraco
  trecho?: string
  capituloId?: string
}

export interface Ficha {
  id: string
  tipo: 'personagem' | 'lugar' | 'objeto'
  /** a gaveta foi escolhida pelo autor: a Strella não troca mais o tipo desta ficha */
  tipoManual?: boolean
  nome: string
  apelidos: string
  descricao: string
  campos: { rotulo: string; valor: string }[]
  tracos: Record<string, Traco>
  retratoId?: string
}

export interface Imagem {
  id: string
  fichaId: string
  origem: 'gerada' | 'importada'
  estilo?: string
  enquadramento?: string
  expressao?: string
  prompt?: string
  seed?: number
  refId?: string
  capituloId?: string
  cenaId?: string
  fase?: string
  criadaEm: number
}

/** Um trecho colorido de uma linha: da letra `de` até antes da letra `ate`, em #rrggbb. */
export interface FaixaCor { de: number; ate: number; cor: string }

/** A ilustração acima do título de um capítulo. É só do layout: o texto e o título não sabem dela. */
export interface IlusAbertura {
  /** 'b:' e o nome na biblioteca, ou 'm:' e a impressão digital de uma imagem do autor */
  arte: string
  /** largura, em % da coluna de texto */
  largura: number
  alinha: 'esq' | 'centro' | 'dir'
  /** distância até o título, em milímetros */
  espaco: number
  /** altura dividida pela largura: a página é medida sem precisar abrir a imagem */
  prop: number
}
/** Uma imagem de abertura enviada pelo autor. O id é a impressão digital do conteúdo: a mesma imagem não entra duas vezes. */
export interface ArteDoAutor { id: string; nome: string; src: string; w: number; h: number }

export interface Capitulo {
  id: string
  titulo: string
  /** ilustração de abertura só deste capítulo; nulo = sem ilustração; ausente = a do livro */
  ilus?: IlusAbertura | null
  /** formatação própria do título deste capítulo; o que faltar segue o título padrão da página */
  tit?: { fonte?: string; tam?: number; b?: boolean; i?: boolean; alinha?: 'left' | 'center' | 'right' }
  /** linha abaixo do título, na abertura do capítulo: o autor do conto, um subtítulo */
  sub?: string
  /** trechos do título e da linha abaixo dele com cor aplicada à mão; o texto deles continua sendo só texto,
   *  e por isso o sumário, a numeração e a hierarquia não percebem a cor (US04, RF03) */
  coresTit?: FaixaCor[]
  coresSub?: FaixaCor[]
  html: string
  /** página avulsa (capa, dedicatória, epígrafe…): sem título de capítulo na folha nem nas exportações */
  avulsa?: boolean
  /** o que esta parte é, quando o autor escolheu; sem escolha, o título diz ("Prólogo"), e o resto é capítulo */
  secao?: TipoSecao
  /** posição do título deste capítulo no DOCX original, quando o livro foi importado */
  o?: number
  /** peça pronta do livro (folha de rosto, sumário, agradecimentos…): uma página avulsa com papel conhecido */
  peca?: Peca
  /** a página cartográfica (peca = 'mapa'): a cópia publicável do mapa e como ela sai */
  mapa?: PaginaMapa
  /** quando o capítulo foi mexido pela última vez (a sincronização usa para saber qual versão é a mais recente) */
  em?: number
}

/** Tipos editoriais das partes do manuscrito (US05). Só 'capitulo' recebe número. */
export type TipoSecao = 'capitulo' | 'prologo' | 'prefacio' | 'introducao' | 'interludio' | 'epilogo' | 'posfacio' | 'dedicatoria' | 'agradecimentos' | 'outra'

export type Peca = 'rosto' | 'creditos' | 'dedicatoria' | 'epigrafe' | 'sumario' | 'prefacio' | 'agradecimentos' | 'glossario' | 'bibliografia' | 'autor' | 'indice' | 'mapa'
/** o que vai escrito no cabeçalho corrente de uma página */
export type TextoCabecalho = '' | 'titulo' | 'autor' | 'capitulo'
export type ModeloMiolo = 'romance' | 'contos' | 'poesia' | 'naoficcao' | 'edital'
export type DestinoMiolo = 'impresso' | 'digital' | 'ambos'

/** A plataforma de impressão escolhida para o livro, com a versão das regras em vigor quando ele foi preparado. O tamanho e as margens ficam em `pagina`. */
export interface PerfilUsado { id: 'uiclap' | 'clube'; versao: number; /** vazio enquanto o autor não escolhe um que sirva */ papel: string; cor: 'pb' | 'cor' }

/** Uma diagramação guardada: só o layout. O texto do manuscrito não é copiado nem alterado. */
export interface VersaoDiagrama {
  id: string
  nome: string
  criadaEm: number
  pagina: Pagina
  modelo?: ModeloMiolo
  destino: DestinoMiolo
  /** o perfil de impressão em uso quando a versão foi guardada */
  perfil?: PerfilUsado
  /** o estilo editorial em uso quando a versão foi guardada */
  estilo?: MarcaEstilo
  /** páginas do miolo quando a versão foi guardada */
  paginas: number
}

/** O visual de uma página, sem o que é só de um livro. */
export type VisualPagina = Omit<Partial<Pagina>, 'abertura' | 'num' | 'cabecalho'> & { abertura?: Partial<Pagina['abertura']>; num?: Partial<Pagina['num']>; cabecalho?: Partial<Pagina['cabecalho']> }
/** Qual estilo editorial foi aplicado. `feito` é a marca do visual no momento em que ele entrou. */
export interface MarcaEstilo { id: string; versao: number; nome: string; feito: string }
/** O layout de antes de um estilo, para voltar atrás sem mexer no que se escreveu depois. */
export interface EstiloAntes {
  pagina: Pagina
  estilo?: MarcaEstilo
  titulos: Record<string, NonNullable<Capitulo['tit']>>
  /** por capítulo, os parágrafos mudados: assinatura do texto, atributos e, quando a letra mudou, o que havia dentro */
  paragrafos: Record<string, { t: string; a: Record<string, string>; d?: string }[]>
}
/** Estilo guardado pelo autor. Só o visual: nenhum texto, imagem ou dado do livro de origem. */
export interface MeuEstilo { id: string; versao: number; nome: string; criadoEm: number; pagina: VisualPagina }

/** Página do livro e tipografia padrão do manuscrito. */
import type { CorPagina } from './coresPagina'

export interface Pagina {
  /** tamanho e margens, em milímetros */
  largura: number
  altura: number
  sup: number
  inf: number
  esq: number
  dir: number
  fonte: string
  /** corpo do texto, em pontos */
  tamanho: number
  /** entrelinha, como múltiplo do corpo */
  entre: number
  /** recuo da primeira linha, em centímetros */
  recuo: number
  /** o recuo vale também para o primeiro parágrafo do capítulo e para o que vem depois de um subtítulo (o comum em trabalhos e editais) */
  recuoTodos?: boolean
  /**
   * recuo automático: cada parágrafo de corpo dos capítulos abre com o recuo daqui, e não com o que está gravado nele.
   * O texto e a formatação de origem não mudam; desligado, voltam a valer `recuo`, `antes`, `depois` e o de cada parágrafo.
   */
  corpoAuto: boolean
  /** recuo da primeira linha no automático, em centímetros (0 a 1,5) */
  corpoRecuo: number
  /** espaço a mais depois de cada parágrafo no automático, em pontos (0, 3, 6 ou 12) */
  corpoEspaco: number
  corpoAlinha: 'justify' | 'left'
  /** no automático, o primeiro parágrafo de cada capítulo abre sem recuo */
  corpoSemPrimeiro: boolean
  /** fonte do título do capítulo: vazio = a fonte de títulos do Entretramas; 'texto' = a mesma do texto; ou o nome de uma fonte */
  tituloFonte?: string
  /** tamanho do título do capítulo, em pontos (sem valor, 19,5) */
  tituloTamanho?: number
  /** false = título do capítulo sem negrito */
  tituloNegrito?: boolean
  /** espaço antes e depois de cada parágrafo, em pontos */
  antes: number
  depois: number
  /** cada capítulo começa em uma página nova */
  capNova: boolean
  /** margens espelhadas: "esq" passa a ser a margem interna (medianiz) e "dir" a externa */
  espelhadas: boolean
  /** capítulos abrem sempre em página ímpar (à direita); a página par anterior fica em branco */
  impar: boolean
  /** parte as palavras no fim da linha (hifenização automática), para as linhas justificadas não abrirem vãos */
  hifenizar: boolean
  /** evita linha sozinha no pé (órfã) ou no alto (viúva) de uma página */
  viuvas: boolean
  /** livro de poesia: cada parágrafo dos capítulos é um verso, e a estrofe que cabe em uma página não se parte. Parágrafo justificado à mão continua prosa */
  versos: boolean
  /** na poesia, espaço a mais depois de cada estrofe escrita em um só parágrafo, em pontos; não entra entre os versos */
  estrofe: number
  /** cabeçalho corrente: um texto nas páginas pares e outro nas ímpares */
  cabecalho: { ativo: boolean; par: TextoCabecalho; impar: TextoCabecalho }
  /** como cada capítulo abre */
  abertura: {
    /** o título fica no alto da página ou desce para perto de um terço dela */
    altura: 'alto' | 'terco'
    /** capitular: a primeira letra do capítulo ocupa 2 ou 3 linhas (0 = sem capitular) */
    capitular: 0 | 2 | 3
    /** mostra "Capítulo N" acima do título */
    numero: boolean
    /** ornamento sob o título */
    ornamento: string
    /** emblema importado pelo autor (imagem PNG guardada no próprio livro); vale quando `ornamento` é 'proprio' */
    emblema?: string
    /** separador de cena: 'asteriscos' ou um ornamento */
    separador: string
    /** ilustração acima do título, a padrão do livro; o capítulo pode ter a sua */
    ilus?: IlusAbertura
  }
  num: {
    ativa: boolean
    onde: 'cabecalho' | 'rodape'
    /** 'fora' = na margem externa: à direita nas páginas ímpares, à esquerda nas pares */
    alinha: 'esq' | 'centro' | 'dir' | 'fora'
    /** número mostrado na primeira página contada */
    inicio: number
    /** quantas páginas iniciais (capa, dedicatória…) ficam sem número */
    ocultas: number
    /** as páginas sem número entram na contagem */
    contar: boolean
    /** as páginas iniciais levam algarismos romanos (i, ii, iii…) em vez de ficarem sem número */
    romanos: boolean
    /** outras páginas do arquivo que ficam sem número, escolhidas pelo autor: "5, 9-12" */
    semNumero?: string
    /** tamanho do número, em pontos (sem valor, 9) */
    tamanho?: number
  }
}

export interface Cena {
  id: string
  titulo: string
  resumo: string
  tipo: 'cena' | 'virada'
  quando: string
  capituloId?: string
  personagens: string[]
  /** roteiro: em que pé a cena está */
  estado?: EstadoCena
  /** roteiro: personagem pelo olhar de quem a cena é contada (id da ficha) */
  pov?: string
  /** roteiro: onde acontece (id da ficha de lugar) */
  lugarId?: string
  /** roteiro: o que o personagem quer, o que atrapalha e como a cena termina */
  objetivo?: string
  conflito?: string
  desfecho?: string
  /** cartões conectados: as cenas a que esta leva (causa e consequência), pelo id */
  leva?: string[]
}
export type EstadoCena = 'ideia' | 'planejada' | 'escrita' | 'revisada'

export type CategoriaVinculo = 'familiar' | 'romantica' | 'profissional' | 'conflito' | 'amizade' | 'misteriosa' | 'indefinida'

export interface Relacao {
  id: string
  /** capítulo a partir do qual o vínculo existe, para a visão "até o capítulo"; sem isso, vale o capítulo da evidência */
  desde?: string
  /** origem e destino: ids de fichas de personagem */
  a: string
  b: string
  rotulo: string
  categoria?: CategoriaVinculo
  /** 'ida' (de A para B, o padrão), 'dupla' ou 'sem' direção */
  direcao?: 'ida' | 'dupla' | 'sem'
  curva?: boolean
  /** estilo da linha escolhido pelo autor; sem isso, vale o da categoria */
  traco?: 'solida' | 'tracejada' | 'pontilhada'
  cor?: string
  /** sem estado = confirmada (o que o autor criou). A análise só cria 'sugerida'; 'rejeitada' fica guardada para não voltar. */
  estado?: 'confirmada' | 'sugerida' | 'rejeitada'
  /** de onde a análise tirou o vínculo; `literal` diz se o trecho foi achado letra por letra no capítulo */
  evidencia?: { capituloId?: string; trecho: string; literal?: boolean }
}

/**
 * Item solto do quadro: anotação (o padrão), grupo nomeado (uma área que leva junto o que está dentro), imagem de referência
 * ou card de capítulo. O card de capítulo é uma referência (`capitulo` guarda o id): título, páginas e palavras vêm sempre do
 * manuscrito; `texto` são as anotações do autor sobre ele.
 */
export interface NotaPainel { id: string; titulo: string; texto: string; cor: string; x: number; y: number; w: number; h: number; tipo?: 'grupo' | 'imagem' | 'capitulo'; imagem?: string; capitulo?: string }

/**
 * Fio do mural investigativo: liga dois cards quaisquer do quadro — anotação, capítulo, imagem, personagem, lugar ou
 * objeto. `de` e `para` são chaves de card ('f:<ficha>' ou 'n:<nota>'); `nota`/`alvo` são a forma antiga (anotação →
 * card) e continuam valendo nos quadros já salvos. O fio é arrumação visual: não mexe no manuscrito nem no Universo.
 */
export interface FioPainel {
  id: string
  de?: string
  para?: string
  /** forma antiga: id da anotação de onde o fio sai */
  nota?: string
  /** forma antiga: chave do card onde o fio chega */
  alvo?: string
  rotulo?: string
  cor?: string
  traco?: 'solida' | 'tracejada' | 'pontilhada'
  /** 'sem' direção é o padrão de um fio; 'ida' aponta para `para` e 'dupla' aponta para os dois lados */
  direcao?: 'ida' | 'dupla' | 'sem'
  /** o que o fio afirma: fato confirmado (o padrão), hipótese, pista, conflito, aliança, mistério ou nada decidido */
  natureza?: 'confirmada' | 'hipotese' | 'pista' | 'conflito' | 'alianca' | 'misterio' | 'indefinida'
  /** alfinetes por onde o barbante passa, na ordem: o fio deixa de ser uma reta e vira caminho */
  por?: string[]
  /** espessura do barbante, de 1 a 5; sem ela, a do modo */
  grossura?: number
  /** feitio do barbante: reto, curvado ou com a barriga frouxa de quem foi esticado à mão */
  feitio?: 'reta' | 'curva' | 'frouxa'
}

/**
 * Alfinete do mural: ou está espetado num card (`em` é a chave do card e x/y vão de 0 a 1, dentro dele, para
 * acompanhá-lo quando ele se move), ou está fincado na superfície do mural (x/y em coordenadas do quadro).
 * Serve de ponto de partida, de chegada ou de passagem dos barbantes.
 */
export interface Alfinete { id: string; em?: string; x: number; y: number; cor?: string }

/** Painel narrativo: onde cada card está, as anotações e os fios que as ligam a personagens ou a outras anotações. */
export interface Painel {
  /** só nos quadros extras (livro.quadros): nome e quem participa. O quadro principal mostra todos os personagens. */
  id?: string
  nome?: string
  membros?: string[]
  pos: Record<string, { x: number; y: number }>
  /** fichas tiradas deste quadro à mão: ficam no Universo e nos outros quadros, só não aparecem aqui */
  fora?: string[]
  notas: NotaPainel[]
  fios: FioPainel[]
  /** tamanho dos cards de personagem neste quadro; sem ele, o padrão */
  cards?: 'compacto' | 'padrao' | 'expandido'
  /** modo mural investigativo: os cards ganham alfinetes e os fios viram barbante, sem mudar posição nem conteúdo */
  investigativo?: boolean
  /** superfície deste quadro: cada um tem a sua, independente dos outros */
  fundo?: 'lousa' | 'cortica' | 'papel' | 'madeira' | 'parede' | 'quadro'
  /** alfinetes espetados nos cards e na superfície */
  alfinetes?: Alfinete[]
  /** inclinação de cada card, em graus: o mural investigativo aceita cards tortos, como os de verdade */
  giro?: Record<string, number>
  /** ordem das camadas: as chaves de card que vão por cima, da mais ao fundo para a mais à frente */
  ordem?: string[]
  /** nomes que o autor deu a cada tipo de conexão neste quadro, no lugar dos nomes sugeridos */
  legendas?: Record<string, string>
}

export interface Mapa {
  id: string
  nome: string
  estilo: 'pena' | 'colorido'
  /** rosa dos ventos e título no mapa */
  rosa: boolean
  /** contornos à mão livre, em coordenadas do mapa (1600 × 1100) */
  terras: { id: string; pontos: [number, number][] }[]
  rios: { id: string; pontos: [number, number][] }[]
  estradas: { id: string; pontos: [number, number][] }[]
  simbolos: { id: string; tipo: string; x: number; y: number; rotulo: string; tam: number; fichaId?: string; /** só para o autor: não sai no livro nem na imagem exportada */ privado?: boolean }[]
  textos: { id: string; x: number; y: number; texto: string; tam: number; agua: boolean; privado?: boolean }[]
}
export type CamadaMapa = 'terras' | 'rios' | 'estradas' | 'simbolos' | 'nomes' | 'textos'
/** Uma página de mapa no manuscrito (RF15). */
export interface PaginaMapa {
  /** o mapa original, para saber se ele mudou; pode ser de outro livro do escritor, ou já ter sido excluído */
  de: string
  /** a cópia publicável, de quando a página foi feita ou atualizada */
  mapa: Mapa
  modelo: 'simples' | 'dupla' | 'inteira'
  /** ausente = o estilo do próprio mapa */
  estilo?: Mapa['estilo']
  /** horizontal: o mapa sai deitado, e o leitor vira o livro */
  giro: boolean
  titulo: boolean
  legenda: boolean
  rosa: boolean
  /** mostra o número da página */
  numero: boolean
  ocultas: CamadaMapa[]
  /** em mm, dos quatro lados; ausente = o padrão do modelo */
  margem?: number
  /** 1 = o mapa inteiro à vista */
  escala: number
  /** o ponto do mapa que fica à vista, de 0 a 1 */
  fx: number
  fy: number
  cor: 'cor' | 'pb' | 'sepia'
}

export interface MarcaPagina {
  /** tamanho final, em mm */
  larg: number
  alt: number
  /** frase do verso: uma citação do livro, uma chamada */
  frase: string
  /** linha do pé do verso: site, rede social, onde comprar */
  rodape: string
  /** usar a arte da capa na frente */
  arte: boolean
}

/**
 * Como uma imagem é encaixada na sua área da capa. É só uma receita de desenho: o arquivo original nunca é alterado.
 * Uma capa sem enquadre usa o encaixe antigo (cobre a área, cortando por igual dos dois lados).
 */
export interface Enquadre {
  /** ajustar: a imagem inteira, sem corte; preencher: cobre a área toda, cortando o que sobra; manual: o autor decide */
  modo: 'ajustar' | 'preencher' | 'manual'
  /** manual: escala (1 = a imagem inteira cabendo na área) */
  escala?: number
  /** manual, com a proporção destravada: escala própria da altura */
  escalaY?: number
  /** preencher: qual parte fica, de -100 a 100 (0 = centro); manual: deslocamento do centro, em % da área */
  x?: number
  y?: number
  /** manual: giro em graus */
  giro?: number
  /** manual: proporção travada (é o padrão) */
  travar?: boolean
  /** cor das áreas que a imagem não cobre; sem ela, o fundo da capa */
  cor?: string
}
/** Imagem própria da contracapa ou da lombada, com o seu enquadramento. */
export interface ArteExtra { imagemId: string; nome?: string; enquadre?: Enquadre; /** véu escuro sobre a imagem, em % */ escurecer?: number }

/** Degradê: sai da cor de fundo (ou da cor da forma) e chega a `cor`. */
export interface DegradeCapa {
  tipo: 'reto' | 'redondo'
  cor: string
  /** direção em graus: 0 = de cima para baixo, 90 = da esquerda para a direita */
  giro?: number
  /** em que altura do caminho as duas cores se encontram, em % (padrão 50) */
  meio?: number
  /** um degradê só, contínuo pela capa aberta; sem isto, cada face tem o seu */
  aberta?: boolean
}
/** Textura do fundo, desenhada pelo Entretramas (ver fundoCapa.ts). */
export interface TexturaCapa {
  id: 'papel' | 'linho' | 'granulado' | 'gasta' | 'listras' | 'pontos' | 'losangos' | 'leques'
  /** de 5 a 100; 50 é a do desenho original */
  forca?: number
  /** tamanho do desenho, em % */
  tamanho?: number
  /** cor do enfeite; sem ela, a de destaque da capa */
  cor?: string
  /** passa também por cima da arte (só quando ela é uma ilustração, e não uma capa pronta) */
  naArte?: boolean
}

export interface Capa {
  /** desenho da frente; 'branco' não escreve nada: o autor monta com textos livres */
  modelo: 'classica' | 'faixa' | 'moderna' | 'branco'
  fundo: string
  degrade?: DegradeCapa
  textura?: TexturaCapa
  tinta: string
  destaque: string
  fonte: string
  subtitulo: string
  /** texto da contracapa */
  sinopse: string
  sobre: string
  editora: string
  /** arte: imagem enviada pelo autor ou escolhida na galeria do livro */
  imagemId?: string
  /** a arte cobre a primeira capa, a capa aberta inteira, ou fica em uma janela */
  imagemEm: 'capa' | 'aberta' | 'janela'
  /** enquadramento da arte principal */
  enquadre?: Enquadre
  /** imagens próprias da contracapa e da lombada (quando a arte principal não cobre a capa aberta inteira) */
  arteVerso?: ArteExtra
  arteLombada?: ArteExtra
  /** véu escuro sobre a arte, em %, para o título ler bem */
  escurecer: number
  papel: string
  /** espessura do papel por página, em mm */
  mmPorPagina: number
  /** número de páginas informado pelo autor; 0 = usar a contagem do miolo */
  paginas: number
  /** reservar a área branca do código de barras na contracapa */
  barras: boolean
  /** encadernação do livro impresso */
  formato: 'brochura' | 'orelhas' | 'dura' | 'sobrecapa'
  /** largura de cada orelha, em mm */
  orelhaMm: number
  orelhaFrente: string
  orelhaTras: string
  /** capa dura: sobra do cartão além do miolo em cada borda, acréscimo na lombada e virada (dobra para dentro), em mm */
  duraFolga: number
  duraLombada: number
  duraVirada: number
  /** margem de segurança: distância mínima entre textos e o corte ou as dobras, em mm */
  seguranca: number
  /** arte de capista: 'frente' já traz título e autor da capa; 'tudo' é a capa aberta inteira, pronta */
  artePronta: 'nao' | 'frente' | 'tudo'
  /** nome e tipo do arquivo enviado, guardado sem alterações */
  arteNome?: string
  arteTipo?: string
  creditoArte: string
  licencaArte: string
  /** imprimir "Capa: fulano" na contracapa */
  creditoNaCapa: boolean
  isbn: string
  /** textos acrescentados pelo autor por cima do modelo ou da arte */
  textos: TextoCapa[]
  /** a lombada não leva título, autor e editora: só o que o autor puser nela */
  lombadaLivre?: boolean
  /** unidade em que as medidas são mostradas */
  unidade: 'mm' | 'cm' | 'pol' | 'px'
}

export interface TextoCapa {
  id: string
  texto: string
  face: 'frente' | 'contracapa' | 'lombada'
  /** na lombada, o texto acompanha o comprimento dela; com isto, é escrito de lado a lado (um “2”, um símbolo) */
  horizontal?: boolean
  /** posição do centro do texto, em % da face */
  x: number
  y: number
  /** altura da letra, em mm */
  tam: number
  cor: string
  negrito: boolean
  italico: boolean
  /** camada de forma em vez de texto: `larg` e `alt` em % da face */
  forma?: 'retangulo' | 'elipse'
  /** a forma vai da sua cor a outra */
  degrade?: DegradeCapa
  larg?: number
  alt?: number
  /** fonte própria da camada; sem ela, vale a fonte da capa */
  fonte?: string
  /** giro em graus, opacidade em % (100 = cheia) */
  giro?: number
  opacidade?: number
  sombra?: boolean
  /** contorno: cor e espessura em mm */
  contorno?: string
  contornoMm?: number
}

/** Uma versão guardada da capa. A versão oficial de um formato não muda sozinha quando o miolo muda. */
export interface VersaoCapa {
  id: string
  nome: string
  criadaEm: number
  capa: Capa
  /** páginas do miolo e lombada (mm) com que a versão foi salva */
  paginas: number
  lombada: number
}

/** Língua inventada do universo: notas, vocabulário e alfabeto (letra do português → símbolo). */
export interface Lingua {
  id: string
  nome: string
  notas: string
  palavras: { id: string; termo: string; pronuncia: string; significado: string }[]
  alfabeto: { letra: string; simbolo: string }[]
}

/** Um ponto do texto reconhecível depois que o texto muda: qual parágrafo, qual letra dele e um resumo das pontas do parágrafo. */
export interface Marca { b: number; d: number; ini: string; fim: string }
/**
 * Onde o autor estava: a passagem no alto da tela (`cap`, `m`, a `folga` até o alto, em px sem zoom) e o cursor.
 * `cap` e `pos` sozinhos são a anotação de antes, e continuam valendo.
 */
export interface Lugar {
  cap: string; pos: number; em: number
  /** o lugar do capítulo na lista, para o caso de ele ser excluído */
  n?: number
  /** sem marca, a passagem é a abertura do capítulo */
  m?: Marca; folga?: number
  cursor?: { cap: string; m: Marca }
}

/** O vocabulário desta obra, dito pelo autor na Biblioteca Lexical. São lemas (“gelado”, não “geladas”). */
export interface Vocabulario { /** vêm primeiro nas listas */ prefere?: string[]; /** não são oferecidas */ evita?: string[]; /** repetidas de propósito: a análise não as aponta */ proposital?: string[] }
export interface Livro {
  vocab?: Vocabulario
  /** onde o autor estava, para a volta cair no mesmo ponto e não na capa (RF05, CA03) */
  onde?: Lugar
  id: string
  titulo: string
  autor: string
  genero: string
  cor: string
  meta: number
  criadoEm: number
  atualizadoEm: number
  capitulos: Capitulo[]
  fichas: Ficha[]
  cenas: Cena[]
  relacoes: Relacao[]
  painel?: Painel
  /** quadros além do principal: reaproveitam os personagens e os vínculos do livro, cada um com a sua arrumação */
  quadros?: Painel[]
  imagens: Imagem[]
  pagina?: Pagina
  /** cores próprias das páginas, por chave de abrangência (ver coresPagina.ts); ausente nos livros que não usam o recurso */
  cores?: Record<string, CorPagina>
  /** o editor visual: a coluna do texto à vista e o imã do arrasto. Só a tela; nada disto sai no PDF. */
  diagramacao?: { livre?: boolean; semIma?: boolean }
  capa?: Capa
  /** marca-página do livro, desenhado com as cores, a fonte e a arte da capa */
  marcaPagina?: MarcaPagina
  /** títulos no padrão "Capítulo N": 'auto' (padrão) refaz os números quando a ordem muda; 'manual' não mexe em título nenhum */
  numeracaoCaps?: 'auto' | 'manual'
  /** modo leitura: o autor travou o livro para ler e consultar sem mudar nada por engano */
  somenteLeitura?: boolean
  /** o ambiente de escrita deste manuscrito; sem valor, vale o ambiente geral (RN02) */
  ambiente?: string
  /** a mistura de sons deste manuscrito; sem valor, vale a mistura geral (RF09, RN02) */
  sons?: Record<string, number>
  capaVersoes?: VersaoCapa[]
  /** versão oficial por formato de publicação */
  capaOficial?: { impressa?: string; digital?: string }
  /** diagramações guardadas e as escolhas da tela Diagramar */
  diagramas?: VersaoDiagrama[]
  /** o estilo editorial aplicado e o que havia antes dele; os valores em uso estão em `pagina` */
  estilo?: MarcaEstilo & { antes?: EstiloAntes }
  /** estilos pessoais criados a partir deste livro; valem para todos os livros do autor */
  estilos?: MeuEstilo[]
  /** imagens de abertura enviadas pelo autor; a galeria mostra as de todos os livros dele */
  artes?: ArteDoAutor[]
  diagrama?: { destino: DestinoMiolo; modelo?: ModeloMiolo; modo: 'auto' | 'avancado'; /** o livro impresso vai para a Amazon KDP: a conferência usa as regras dela */ kdp?: boolean; /** sem perfil: outra gráfica, com o PDF comum */ perfil?: PerfilUsado }
  mapas?: Mapa[]
  /** pares de fichas ("idA|idB") que o autor disse serem coisas diferentes, apesar do nome parecido */
  distintas?: string[]
  linguas?: Lingua[]
  /** cronograma Norte: prazo (aaaa-mm-dd) e dias da semana em que o autor escreve (0 = domingo) */
  norte?: { prazo: string; dias: number[] }
  /** diário de escrita: por dia (aaaa-mm-dd), total de palavras do livro no começo e no fim do dia */
  diario?: Record<string, [number, number]>
  /** nome do DOCX de origem; o arquivo fica guardado à parte, intacto */
  docx?: string
}

export type PlanoId = 'essencial' | 'premium'
export type Ciclo = 'mensal' | 'anual'

export interface Assinatura {
  testeInicio: number
  testeImagens: number
  plano: PlanoId | null
  ciclo: Ciclo
  inicio: number
  canceladoFim: number | null
  usoMes: { chave: number; usados: number }
  editaveis: string[] | null
  /** créditos de imagem ganhos como recompensa: somam à cota e não vencem */
  bonusImagens?: number
  /** créditos de imagem como o serviço os conta para esta conta; quando existem, valem no lugar da contagem deste navegador */
  creditosConta?: { limite: number; usados: number; bonus: number; saldo: number; renova: number }
  /** desconto do pódio na próxima mensalidade (contratação simulada); `ate` é a renovação em que ele vale, para quem já tem plano */
  desconto?: { pct: number; mes: string; ate?: number }
  /** teste fechado: convite conferido pelo serviço; dá acesso completo enquanto não há pagamento */
  convite?: { codigo: string; nome: string }
  /** conta em que o autor entrou neste navegador; `sessao` é o código que o serviço confere a cada pedido */
  conta?: { sessao: string; email: string; nome: string; convidado: boolean; admin?: boolean; /** falso quando o serviço diz que a conta ainda não aceitou a versão em vigor dos Termos */ aceite?: boolean }
}

/** Meu Perfil (prévia local): trechos publicados pelo autor, com comentários e brilhos. */
export interface Trecho {
  id: string
  titulo: string
  texto: string
  livro: string
  capitulo: string
  autor: string
  criadoEm: number
  brilho: boolean
  comentarios: { id: string; autor: string; texto: string; criadoEm: number }[]
  /** Escolhas do autor sobre a publicação (US do perfil literário, 6.5); ausentes nos trechos antigos. */
  imagem?: string
  visibilidade?: string
  comentar?: boolean
  spoiler?: boolean
  fixado?: boolean
  editadoEm?: number
}
/** Frase, imagem mental ou referência que o autor guarda na estante para voltar a ela. */
export interface Inspiracao { id: string; texto: string; fonte: string }
export interface Portal { pseudonimo: string; bio: string; trechos: Trecho[] }

/** Uma fotografia de banco de imagens guardada como cenário. Guarda o crédito inteiro: a licença exige (RN07). */
export interface FotoCenario {
  id: string; fornecedor: string; titulo: string; autor: string; autorUrl: string
  licenca: string; licencaUrl: string; origem: string; url: string; miniatura: string; atribuicao: string
  /** quando entrou na coleção, para a lista ter ordem */
  em: number
}

/** Um cenário que o próprio escritor enviou. Guardado na conta dele e em mais lugar nenhum (RF04, RN08). */
export interface CenarioProprio { id: string; nome: string; dados: string; em: number }

/** Uma combinação de sons guardada com nome: “Noite de tempestade”, “Cabana no inverno”. */
export interface MisturaSalva { nome: string; sons: Record<string, number> }

export interface Config {
  /** como a estante mostra os livros: as capas lado a lado ou os livros em pé, como numa estante de verdade */
  vistaEstante?: 'capas' | 'estante'
  /** em que ordem a estante enfileira os livros; vale nas duas visualizações */
  ordemEstante?: 'edicao' | 'alfabetica' | 'criacao' | 'palavras'
  /** o sentido dessa ordem: 'padrao' é o natural de cada critério (mais recente, A-Z, mais palavras) e 'invertida' o contrário */
  ordemSentido?: 'padrao' | 'invertida'
  provedor: 'demo' | 'externo'
  endpoint: string
  modelo: string
  iaModelo: string
  /** nomes com ficha aparecem como links no manuscrito */
  links: boolean
  /** o autor já autorizou o envio do manuscrito à Strella */
  iaAutorizada: boolean
  /** o autor já autorizou o envio do texto para a validação das penas */
  penasAutorizada?: boolean
  /** toca um som ao desbloquear uma conquista (ligado, se não disser) */
  somConquistas?: boolean
  /** meta de palavras por dia, somando todos os livros */
  metaDia?: number
  /** desligado, as penas não abrem aviso na tela (as conquistas especiais sempre avisam) */
  avisosPenas?: boolean
  /** o autor já autorizou o envio de capítulos à Strella para revisão */
  revisaoAutorizada: boolean
  /** o autor já autorizou o envio da frase à Strella ao consultar uma palavra */
  lexicoAutorizada?: boolean
  /** Biblioteca Lexical: gírias e palavras coloquiais também entram nas listas (o padrão é o contexto literário, sem elas) */
  lexicoSolto?: boolean
  /** aparência: cores da oficina e papel de parede */
  skin: string
  /** cenário ilustrado da skin atrás da oficina (desligado, se não disser) — herança de antes dos ambientes */
  cenario?: boolean
  /** o ambiente de escrita geral: o id do cenário no catálogo de ambientes ('pagina-limpa' é escrever sem cenário) */
  ambiente?: string
  /** quanto o cenário é escurecido atrás da oficina, em % (0 deixa o desenho como é) */
  escurecer?: number
  /** quanto do cenário se vê, em % (100 é o desenho cheio) */
  luzCenario?: number
  /** ambientes que o autor guardou na coleção */
  favoritos?: string[]
  /** a mistura de sons ambientes: estação -> volume de 0 a 1 (RF09). Vazio quer dizer silêncio, e silêncio é o padrão */
  sons?: Record<string, number>
  /** o volume de tudo junto, por cima dos volumes de cada estação */
  volumeSom?: number
  /** misturas guardadas com nome, para voltar a uma atmosfera inteira num clique */
  misturas?: MisturaSalva[]
  /** movimento nos cenários (RF08): 'auto' respeita o aparelho e a preferência de movimento reduzido */
  animacao?: 'auto' | 'sim' | 'nao'
  /** cenários de fotografia guardados da busca (RF02): só a referência e o crédito, nunca a imagem copiada */
  fotos?: FotoCenario[]
  /** de qual conta são as fotos daqui, depois de juntadas às dela: a partir daí, vale o que a conta diz */
  fotosDaConta?: string
  /** cópia local dos cenários que o escritor enviou (RF04); o original mora na conta, isto é só para pintar na hora */
  proprios?: CenarioProprio[]
  /** a paleta tirada das cores de um cenário (RF06); vestida por cima da skin enquanto estiver aqui */
  paletaPropria?: { de: string; nome: string; escura: boolean; vars: Record<string, string>; achadas: string[] }
  /** desfoque do vidro dos painéis e do cenário atrás deles */
  blurPainel?: 'sem' | 'leve' | 'forte'
  blurCenario?: 'sem' | 'leve' | 'forte'
  /** transparência dos painéis da oficina, em % (0 = opaco); sem valor, vale o padrão */
  transparencia?: number
  /** o autor desligou a Strella: nada é enviado a serviços de IA */
  strellaDesligada?: boolean
  fundo: string
}

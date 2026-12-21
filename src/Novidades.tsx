// Avisos de novidade: quando uma função nova chega, um balão aponta para ela na primeira vez que a pessoa passa por ali.
// Para anunciar algo novo, basta acrescentar um item no começo de NOVIDADES; o `alvo` é o seletor do ponto da tela a destacar.
// O que já foi visto fica guardado neste aparelho. Quem começa a usar agora não recebe os avisos antigos: para essa pessoa tudo é novo.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Modal } from './ui'

export interface Novidade { id: string; /** data em que chegou (AAAA-MM-DD) */ em: string; titulo: string; texto: string; /** seletor do ponto da tela que o balão destaca; sem ele, a novidade aparece só na lista */ alvo?: string }

/** As mais recentes primeiro. */
export const NOVIDADES: Novidade[] = [
  { id: 'cenarios-vivos-e-sons-somados', em: '2026-12-21', titulo: 'A chuva cai, e os sons se somam', alvo: '.amb-abas',
    texto: 'Os cenários ganharam movimento: a chuva cai de verdade na Noite chuvosa, a aurora ondula, a chama do Refúgio respira e a névoa passa pela Mansão e pelas florestas. Devagar, sem nada piscando, e parado para quem pediu menos movimento ou escreve num aparelho de pouca força. No Rádio Ecos, as estações agora se somam: chuva com lareira, mar com vento, cada uma no seu volume. A mistura fica guardada — e um manuscrito pode ter a sua, que manda enquanto ele estiver aberto. Entrou também a Biblioteca silenciosa, que é quase só o ar parado de uma sala grande e uma página virando de longe em longe.' },
  { id: 'cenarios-de-fotografia', em: '2026-12-21', titulo: 'Cenários de fotografia, do mundo inteiro', alvo: '.amb-abas',
    texto: 'A aba Explorar procura fotografias de licença aberta em acervos do mundo todo e põe a que você escolher atrás da oficina. O crédito de quem fez vem junto e fica à vista — guardamos só o endereço e a autoria, nunca uma cópia da imagem. E a paleta automática também lê as cores de uma fotografia: a oficina se veste do lugar que você escolheu.' },
  {
    id: 'ambientes-conquistaveis',
    em: '2026-12-21',
    titulo: 'Quatro cenários que se conquistam, e a paleta que sai do cenário',
    texto: 'A galeria de ambientes ganhou quatro cenários que não se escolhem: se alcançam. O Refúgio do Escritor abre com a Pena de Bronze, a Floresta Lunar com a de Prata, a Biblioteca dos Mestres com a de Ouro e o Santuário dos Imortais com a de Diamante. Enquanto não chegam, ficam com cadeado — mas espiar é livre: clique e o cenário aparece atrás da oficina, inteiro, do mesmo jeito que apareceria se fosse seu. Quem já tem a pena vê o cenário marcado como conquistado, e ele fica para sempre, sem gastar pena nenhuma e sem a segunda pena do mesmo tipo abrir um cenário repetido. Na aba de Aparência há agora a paleta do cenário: o Entretramas olha a imagem, separa as cores que mais aparecem nela e monta com elas as cores da oficina inteira — fundo, botões, títulos e bordas. Antes de propor, confere o contraste do texto e clareia ou escurece o que estiver escondendo a leitura; a prova de leitura mostra o número. Nada é aplicado sem você mandar, e um clique em qualquer paleta pronta desfaz tudo.',
    alvo: '.amb-abas',
  },

  {
    id: 'vitrine-do-perfil',
    em: '2026-12-21',
    titulo: 'O perfil ganha vitrine, capa e obra em destaque',
    texto: 'O perfil tem agora uma aba de Conquistas: as penas que você ganhou escrevendo, as conquistas especiais e as de leitura, cada uma com a data em que chegou, e no alto as páginas validadas e o seu PenScore. Nada disso é prêmio novo — é o que a tela de Conquistas já contava, agora numa página que pode ser mostrada a quem visita. E é você que decide o que mostrar: cada medalha traz um botão de À vista, e o que você esconder some para quem visita, continuando inteiro para você. O bloco de páginas e PenScore também se esconde, por ser o único que diz quanto manuscrito existe. Fora isso, o alto da página aceita uma imagem de capa sua, e qualquer obra sua — publicada no Catálogo ou em desenvolvimento — pode ser posta em destaque, com capa e sinopse, logo acima da visão geral. Uma obra em desenvolvimento que você guardou continua guardada: em destaque ou não, só você a vê.',
    alvo: '.perfil-abas',
  },

  {
    id: 'seguidores-e-busca',
    em: '2026-12-21',
    titulo: 'Dá para acompanhar quem escreve',
    texto: 'Todo perfil agora tem um botão de Seguir, e o laço é de mão única: você acompanha alguém sem que essa pessoa precise acompanhar você de volta. No cabeçalho aparecem quantas pessoas seguem aquele perfil e quantas ele segue, e cada número abre a lista, de onde se chega ao perfil de qualquer uma delas. Quando alguém passa a seguir você, um aviso avisa. No Portal do Escritor há agora filtros para achar o que ler: Explorar, Seguindo, Meus trechos, Salvos, Recentes e um por gênero, montado a partir das obras em desenvolvimento que as pessoas divulgaram. Ao lado deles, uma busca dentro dos trechos e o botão Procurar pessoas, que acha por nome, pseudônimo, @usuario ou pelo nome de quem assina um livro no Catálogo — com parte do nome e sem precisar de acento. Com isso, o trecho publicado só para seguidores finalmente tem seguidores de verdade: ele aparece para quem acompanha o autor e para mais ninguém. E existe bloquear: o muro vale dos dois lados, desfaz os laços que havia e some com um perfil para o outro, sem apagar nada.',
    alvo: '.perfil-laco',
  },

  {
    id: 'obras-autorais',
    em: '2026-12-21',
    titulo: 'As obras do escritor ganharam lugar próprio',
    texto: 'O perfil literário agora tem uma aba de Obras, em dois grupos. Em cima, as obras publicadas: as que já estão no Catálogo e cuja autoria foi validada, cada uma com a sinopse, o gênero, a média das estrelas, quantas resenhas recebeu e, quando houver, os links de onde comprar. Embaixo, as obras em desenvolvimento, que são divulgação sua e voluntária: você escreve o título, mesmo provisório, uma apresentação, o gênero e em que pé a obra está, põe uma capa se já tiver, e escolhe se ela aparece ou fica só para você. Nada disso é lido do manuscrito, que continua privado; os trechos que você publicar com o mesmo nome de obra aparecem contados ao lado dela. E vale lembrar o que sustenta a aba de cima: cadastrar um livro no Catálogo não faz de ninguém o autor dele, porque o vínculo é conferido pela moderação com uma prova de autoria.',
    alvo: '.perfil-abas',
  },

  { id: 'perfil-permissoes', em: '2026-12-21', titulo: 'Quem pode o quê, dito com todas as letras', texto: 'A Central de Privacidade ganhou uma carta sobre o perfil literário e a área social, com a tabela de permissões inteira: o que você pode, o que as outras pessoas podem e o que a administração pode — incluindo as duas linhas que mais importam, a de que ninguém abre manuscrito alheio e a de que moderar não é reescrever. Junto com ela, cinco garantias: a biblioteca privada não passa por aquela porta, nenhuma publicação acontece sozinha, retirar vale em todos os lugares, as permissões são conferidas no serviço e não na tela, e os seus dados cadastrais não aparecem. Agora é possível denunciar um trecho, um comentário do Portal ou um perfil, e a administração tem uma fila para responder: ocultar o conteúdo — que some de todos os lugares sem que o texto ou a autoria mudem — ou suspender um perfil da área social, sem tocar na biblioteca privada da pessoa. Toda medida dessas aparece no histórico de quem publicou. E ao retirar uma publicação, a tela passa a dizer o que a plataforma não alcança: as cópias e capturas que alguém já tenha feito.', alvo: '.priv-permissoes' },
  { id: 'perfil-trechos', em: '2026-12-21', titulo: 'Os trechos autorais ganharam escolhas', texto: 'Publicar um trecho agora é uma decisão com várias linhas. Você escolhe quem poderá ler, se aceita comentários, se o trecho leva aviso de spoiler e se quer uma imagem de divulgação ao lado dele; antes de enviar, dá para pré-visualizar como a publicação vai aparecer. Depois de publicado, o trecho pode ser editado, fixado no topo do perfil ou retirado, e um leitor pode guardá-lo para voltar depois. Tudo isso tem uma aba própria no perfil literário, ao lado da Estante e das Resenhas — e é o mesmo registro do Portal do Escritor: os brilhos e os comentários são os mesmos, venha você por uma porta ou pela outra. E há uma terceira porta: no editor, selecione o texto que quiser e a barra que aparece sobre ele traz Publicar trecho, que leva o recorte pronto ao Portal. Vai só o que você selecionou; o manuscrito continua privado, e mudá-lo depois não altera o que já foi publicado.', alvo: '.perfil-abas' },
  { id: 'perfil-estante-resenhas', em: '2026-12-21', titulo: 'A estante e as resenhas chegaram ao perfil', texto: 'O perfil literário ganhou abas. Em Estante estão os livros que você guardou no Catálogo, separados por prateleira — lidos, lendo, quero ler, relendo, pausados, abandonados —, com busca por título, autoria ou gênero e quatro ordenações; cada capa abre a página do livro no Catálogo. Em Resenhas estão todas as suas resenhas, com a capa, as estrelas que você deu, a data, os brilhos e os comentários que receberam, mais as avaliações que você deixou sem escrever nada. Resenha com aviso de spoiler chega fechada, e só abre se você pedir. Nada disso é cópia: é o mesmo registro do Catálogo, então corrigir uma resenha lá muda aqui na mesma hora. E favorito deixou de ser prateleira: virou uma estrela que anda ao lado do status de leitura, de modo que um livro pode ser lido e favorito ao mesmo tempo. Quem tinha livros na antiga prateleira de favoritos não perdeu nenhum — eles continuam marcados, agora à parte.', alvo: '.perfil-abas' },
  { id: 'ambientes-escrita', em: '2026-12-18', titulo: 'Cada história ganhou o seu universo', texto: 'O botão Ambiente virou uma janela com quatro seções. Em Ambientes há uma galeria de dezessete cenários desenhados aqui dentro — biblioteca clássica, noite chuvosa, floresta sombria, mansão abandonada, reino esquecido, metrópole futurista, café em Paris, refúgio oriental, além do universo e mais —, organizados por categoria e com busca por palavra: escreva “castelo” ou “floresta” e ache o seu. Escolher um cenário só mostra a prévia atrás da janela; nada muda até você dizer onde quer deixá-lo, e cancelar devolve o que estava. E você pode deixá-lo só num manuscrito: cada obra passa a abrir no seu próprio ambiente, e o geral continua valendo para o resto. Em Aparência, as paletas de sempre ganharam companhia — luminosidade do cenário, escurecimento e um botão que devolve tudo ao padrão. Os sons da rádio Ecos ficam em Sons ambientes, independentes do cenário, e a estrela de cada cartão guarda o cenário em Minha coleção. A folha do manuscrito não muda de cor, e nada disso entra no PDF, no Word ou em qualquer arquivo exportado.', alvo: '.ambiente > button' },
  { id: 'perfil-literario', em: '2026-12-18', titulo: 'Cada pessoa ganhou uma página', texto: 'O Entretramas tinha catálogo, portal, comunidade e conquistas, mas nada que ligasse tudo a uma pessoa. Agora tem: o perfil literário. É a sua página — foto, nome, @usuario, apresentação, os gêneros que você lê e escreve, os seus links, e os números do que já tornou público: estante, resenhas, trechos, obras e conquistas, com as últimas resenhas e os últimos trechos logo abaixo. A página tem endereço próprio, que você copia num clique e compartilha onde quiser; se trocar o @usuario depois, o endereço antigo continua levando até você. E o nome de quem escreveu uma resenha no Catálogo, publicou um trecho no Portal ou falou na Comunidade virou uma porta: um clique abre o perfil dessa pessoa. O que a página não mostra, e nunca vai mostrar, é a sua biblioteca privada — manuscrito, capítulo, ficha, mapa e rascunho ficam onde sempre estiveram.', alvo: '.perfil-capa' },
  { id: 'gaveta-inspiracoes', em: '2026-12-18', titulo: 'A gaveta das inspirações', texto: 'O painel de Inspirações no pé da estante deixou de ser uma lista corrida. Agora abre com uma faísca, o número do que você guardou e uma seta que gira; dentro, cada frase é um cartão com aspas douradas, a fonte embaixo e, na que está no alto da estante hoje, uma borda de ouro e o aviso. Os cartões se acomodam em quantas colunas couberem, e no telefone viram uma coluna só. Tirar uma frase é um clique — e por isso a gaveta avisa qual saiu e oferece trazê-la de volta, no mesmo lugar em que estava. Sem nenhuma guardada, a gaveta convida: a primeira frase já aparece no alto da estante.', alvo: '.inspiracoes' },
  { id: 'estante-madeira-ambientes', em: '2026-12-18', titulo: 'A madeira da estante veste cada ambiente', texto: 'O fundo da estante agora é madeira de verdade em qualquer ambiente, e não um véu sobre a página: mel no Pergaminho, pedra no Névoa, nogueira arroxeada na Cidade, com as beiradas escurecendo para dentro, como num móvel fundo. O convite “Novo livro” passou a usar a tinta do tema, legível em fundo claro ou escuro, e se acende em dourado quando você aponta. O contorno da obra escolhida ganhou corpo para se ler também na madeira clara. E no tablet a retomada voltou a ficar lado a lado — capa, título e botão na mesma linha —, deixando a coluna só para o telefone.', alvo: '.estante3d' },
  { id: 'estante-lombadas', em: '2026-12-18', titulo: 'A estante virou móvel: travessa, laterais e prateleira', texto: 'A vista por lombadas ganhou a estante inteira — travessa em cima, laterais com veio de madeira, tábua sob cada fileira e o fundo recuado, com a luz entrando por cima. A madeira veste o ambiente escolhido: escura na Cidade, clara no Pergaminho. Os livros se apoiam na prateleira a partir da esquerda, com lombada de largura e altura de livro de verdade — a espessura vem do tamanho do manuscrito, nunca fina demais para se ler —, canto arredondado e dois filetes dourados. Quando a fileira enche, nasce outra prateleira embaixo, e o convite “Novo livro” se muda para o vão que sobrar. Ao apontar, focar ou escolher uma obra, ela se destaca com um contorno de luz e abre ao lado um card com o título inteiro, as palavras e os capítulos e o botão Abrir obra — o card aponta para o livro, vira de lado quando falta espaço e, no telefone, vira um painel rente ao pé da tela. Esc ou um clique fora fecham a prévia; escolher um livro nunca abre o editor por engano.', alvo: '.estante3d' },
  { id: 'vista-capas', em: '2026-12-18', titulo: 'As capas em três colunas, como numa mesa de livraria', texto: 'A vista por capas foi refeita. Agora são três obras por linha no computador, duas no tablet e uma no telefone, com os livros maiores, centrados na sua coluna e apoiados todos na mesma linha de base — sem caixa nem fundo em volta, para o ambiente aparecer entre eles. Debaixo de cada livro ficou só o que importa: o título, em até duas linhas, e “14.682 palavras · 7 capítulos” por extenso, com o menu de ações na ponta. O seletor Capas | Lombadas ganhou ícones e veste a cor do ambiente, e “Ordenar por” virou um botão com menu: os quatro critérios de sempre, agora com o sentido à mostra e um “Inverter a ordem” que vira a fila de cabeça para baixo. A escolha fica guardada na sua conta. E, se a imagem de uma capa falhar, o livro aparece com a capa gerada — o arquivo que você cadastrou continua intacto.', alvo: '.estante' },
  { id: 'painel-superior', em: '2026-12-18', titulo: 'O alto da estante virou painel', texto: 'O cabeçalho, a barra de ações e os indicadores foram redesenhados numa composição só. Em cima, “Sua estante” com a contagem das suas obras; embaixo, Novo livro, Importar DOCX com ícone de documento, o menu de três pontos com backup, restauração e lixeira, e, na ponta direita, o estado real da nuvem. O painel se fecha com três cartões: a retomada da escrita, com a capa, o título, os capítulos e o botão Continuar escrevendo, e, ao lado, o PenScore com o rumo da próxima pena e a Meta de hoje com a sua barra — a retomada tem exatamente a altura dos dois juntos. Sem obra nenhuma, o cartão da esquerda convida a escrever a primeira, sem número inventado. Em tela estreita, os três se empilham.', alvo: '.biblioteca-topo' },
  { id: 'estante-atmosfera', em: '2026-12-18', titulo: 'A estante ganhou o ar de uma folha de rosto', texto: 'O alto da tela virou duas colunas: de um lado “Onde você parou”, do outro os seus números — o PenScore e a meta do dia, agora em cartões do mesmo vidro, e não em tarjas. Entre esse alto e as obras passou a haver uma soleira com uma pena ao centro, e cada título puxa uma régua dourada até a margem, como o filete de uma folha de rosto. “Capas | Lombadas” e “Ordenar por” saíram da barra de cima e foram para o lado de “Minhas obras”, onde o olho já está quando procura um livro; a barra de cima ficou só com o que cria, importa e guarda. E, na vista de capas, o livro quase não se inclina mais: fica de frente, com um fio de lombada à vista, para a fileira inteira se ler de uma vez.', alvo: '.secao-obras' },
  { id: 'biblioteca-redesenho', em: '2026-12-18', titulo: 'A sua biblioteca ganhou espaço, prateleira e retomada', texto: 'A estante foi redesenhada de cabo a rabo. No alto, “Onde você parou” traz a obra editada por último com a capa, os números e o botão Continuar escrevendo, que devolve você ao capitúlo em que a escrita parou. O seletor Capas | Lombadas ficou permanente e a escolha continua guardada; ao lado, “Ordenar por” enfileira as mesmas obras por última edição, ordem alfabética, data de criação ou quantidade de palavras, nas duas vistas. As capas aparecem maiores e inteiras, na proporção da página em que o livro é escrito, com título, palavras, capítulos e um menu de ações logo abaixo. Nas lombadas, a prateleira tem profundidade e veste a madeira do ambiente escolhido — clara e dourada em Pena e ouro, escura em Bordô, azulada em Céu profundo —, e o livro apontado levanta-se mostrando um card com Abrir obra. No vão que sobra, um atalho para começar o próximo livro. Novo livro e Importar DOCX ficaram à frente; backup, restauração e lixeira foram para o menu Opções, sem perder nada.', alvo: '.retomar' },
  { id: 'central-privacidade', em: '2026-12-18', titulo: 'A Central de Privacidade chegou', texto: 'Em Minha conta abriu-se uma central para a proteção das suas obras: o que cada manuscrito permite à Strella (ou não permite, um tipo de análise por vez), o histórico de segurança da conta — acessos, salvamentos, exportações, análises e tentativas recusadas, numa corrente de selos em que mexer num registro quebra os seguintes —, os aparelhos em que você entrou, com encerramento de longe, o pedido de acesso técnico que só você autoriza, com prazo, e a cópia de tudo o que o serviço guarda sobre você. Cada obra ganhou também o certificado de integridade: um PDF com a impressão digital SHA-256 daquela versão, QR Code e verificação pública que mostra a data sem jamais mostrar o texto. No alto de cada livro, o cadeado 🔒 Privado abre o mesmo painel só daquele manuscrito.', alvo: '.selo' },
  { id: 'revalidar-obra', em: '2026-12-18', titulo: 'Uma obra recusada agora volta à fila', texto: 'A recusa deixou de ser ponto final. Quando a moderação recusa um cadastro do Catálogo, ela precisa dizer o motivo — e o motivo aparece para quem cadastrou, na própria página da obra, junto do botão “Corrigir cadastro”. Ali dá para ajustar tudo: capa, título, autoria, editora, ISBN, ASIN, gênero, páginas, ano, sinopse, links de compra e a evidência de publicação. Guarde a correção para continuar depois ou reenvie de uma vez para validação: o cadastro volta à fila da moderação sem virar um registro novo, quantas vezes for preciso. E “Histórico do cadastro” mostra a linha do tempo inteira — cada análise, cada correção, com data, hora, quem fez e o que mudou.', alvo: '.cat-recusa' },
  { id: 'buscar-colecao', em: '2026-12-18', titulo: 'Achar a saga inteira de uma vez', texto: 'Os filtros do catálogo ganharam Coleção: escreva o nome da série e a busca devolve só os livros que pertencem a alguma — os volumes de “As Crônicas de Gelo e Fogo”, e não tudo o que fala de gelo. Nos resultados, cada capa agora diz embaixo a que coleção o livro pertence, quando pertence a uma.', alvo: '.cat-filtros' },
  { id: 'corrigir-ficha', em: '2026-12-18', titulo: 'A moderação conserta a ficha da obra', texto: 'Na fila de validação e na página de qualquer obra já publicada, a moderação tem agora “Corrigir dados”: título, subtítulo, autoria, editora, coleção, gênero, ISBN, ano, páginas e sinopse, tudo num quadro só. Serve para o que vem torto das bases bibliográficas — uma coleção com nome de caixa alemã, uma editora trocada —, e a correção vale para aquela edição, sem mexer na obra nem nas avaliações.' },
  { id: 'parecidas', em: '2026-12-18', titulo: 'Ao pé da obra, o próximo livro', texto: 'A página de cada livro do catálogo termina agora com “Quem leu este, leu também”: obras da mesma coleção, do mesmo autor, da mesma editora e do mesmo gênero, poucas e escolhidas pelas mais lidas e mais bem avaliadas do acervo. A coleção é um campo novo do cadastro — o nome da série a que o livro pertence —, aparece na ficha ao lado da editora e vem preenchida sozinha quando a obra é importada da Open Library. Outras edições do mesmo livro continuam onde sempre estiveram, na lista de edições: aqui só entram obras diferentes, cada uma a um clique.', alvo: '.cat-parecidas' },
  { id: 'quando-li', em: '2026-12-18', titulo: 'A meta do ano conta pelo dia em que você terminou', texto: 'Na página da obra, a prateleira “Já li” agora vem com o campo “Terminei de ler em”. É esse ano que diz a que ano o livro pertence na sua meta — útil para quem marca hoje um livro lido no ano passado, ou o contrário. Em branco, vale o ano em que você o marcou. E as leituras, notas e resenhas que você já tinha antes de o PenScore de leitura existir entraram na conta: cada uma rende os seus pontos, com a data em que aconteceu.', alvo: '.cat-quando-li' },
  { id: 'mural-imersivo', em: '2026-12-18', titulo: 'O mural ganhou alfinetes, barbantes e superfície', texto: 'O Modo Investigação agora é um quadro de verdade: escolha a superfície de cada quadro — cortiça, lousa antiga, papel envelhecido, madeira, parede escura ou quadro branco —, espete alfinetes nos cards e no próprio mural com a ferramenta Alfinete, e puxe barbantes de um alfinete a outro. O barbante aceita cor, grossura, feitio (esticado, curvado ou frouxo) e passagem por quantos alfinetes você quiser. As conexões ganharam as sete cores do quadro policial, e você renomeia cada uma. Os cards podem ser inclinados e empilhados, como papel pregado de verdade.', alvo: '.pn-ferramentas' },
  { id: 'capa-catalogo', em: '2026-12-18', titulo: 'A capa da obra, sem depender de outro site', texto: 'No cadastro do Catálogo, a capa agora entra por três caminhos: um arquivo do seu computador (arraste até o quadro ou escolha, JPG, PNG ou WEBP até 10 MB), a capa de um livro da sua própria biblioteca do Entretramas, ou o endereço de uma imagem, como antes. A prévia mostra a capa inteira, sem esticar nem cortar, e você pode enquadrar, trocar ou remover. A imagem fica guardada aqui dentro e só aparece no catálogo público depois que a obra é aprovada.', alvo: '[data-novo="catalogo"]' },
  { id: 'painel-direto', em: '2026-12-18', titulo: 'Escreva no card, apague pela lixeira', texto: 'Duplo clique numa anotação e escreva nela mesma. Todo card ganhou lixeira no canto — ou tecle Delete, que Ctrl+Z devolve. E a ficha agora abre só pela imagem: o resto do card é seu, para selecionar e arrastar.', alvo: '.pn-barra' },
  { id: 'mural-investigativo', em: '2026-12-18', titulo: 'O mural virou quadro de investigação', texto: 'O Painel ganhou + Lugar e + Objeto: traga do Universo as fichas que não são de gente e arrume-as no quadro como qualquer card — a imagem abre a ficha, o corpo move. O botão 🔎 Modo investigativo troca a lousa por uma cortiça com alfinetes e barbante, e agora qualquer par de cards pode ser conectado: a conexão aceita rótulo, cor, linha, direção e diz se é algo confirmado, uma hipótese ou uma pista a investigar. O quadro não tem beirada — arraste até a borda e ele cresce — e ⤢ Expandir dá a janela inteira ao mural. Tudo isso é arrumação do quadro: o manuscrito e o Universo não mudam.', alvo: '.pn-barra' },
  { id: 'leitor', em: '2026-12-18', titulo: 'Ler também rende PenScore', texto: 'A leitura no catálogo agora conta: cada livro marcado como lido vale 50 pontos, cada resenha 80 e cada avaliação 10, tudo somando ao mesmo PenScore da escrita. Há oito conquistas de leitura — da Primeira Leitura ao Maratonista —, uma meta de livros para o ano com barra de progresso na sua estante, e uma aba Ranking com as obras mais lidas, mais avaliadas e mais resenhadas do acervo, ao lado do ranking de leitores, em que você aparece só se quiser. As penas continuam sendo da escrita validada pela Strella.', alvo: '[data-novo="catalogo"]' },
  { id: 'catalogo', em: '2026-12-17', titulo: 'O catálogo literário chegou', texto: 'A aba Catálogo é a biblioteca pública do Entretramas: busque por título, autor ou ISBN, importe obras das bases bibliográficas quando elas ainda não estiverem aqui, avalie de 1 a 5 estrelas, escreva resenhas e arrume a sua estante em “Quero ler”, “Estou lendo”, “Já li” e outras prateleiras. Quem publicou um livro pode cadastrá-lo — inclusive sem ISBN, se for independente — e pedir a vinculação ao próprio perfil. O catálogo é só para obras já publicadas: o que está no editor continua sendo seu, aqui na oficina.', alvo: '[data-novo="catalogo"]' },
  { id: 'convites', em: '2026-12-16', titulo: 'Convide quem você quiser', texto: 'O envelope ao lado do sininho guarda os seus cinco convites para o Entretramas. Crie um quando quiser e entregue do jeito que preferir: a mensagem já sai pronta para copiar, para o WhatsApp ou para o e-mail — quem envia é você, pelo seu próprio aplicativo. Cada convite vale para uma conta só, e a lista mostra quem entrou com cada um.', alvo: '[data-novo="convites"]' },
  { id: 'estante-3d', em: '2026-12-16', titulo: 'Os seus livros em pé na estante', texto: 'Em “Lombadas”, a sua biblioteca vira uma prateleira de verdade: os livros ficam em pé, de lombada para fora. A altura vem do formato da página e a espessura, do tamanho do texto — quanto mais você escreve, mais grossa a lombada. Passe o mouse para levantar um livro e ver o nome, as palavras e os capítulos; clique para abrir. O seletor volta para as capas quando você quiser, e a escolha fica guardada.', alvo: '.vista-seletor' },
  { id: 'mural-ficha', em: '2026-12-16', titulo: 'A ficha do personagem no mural', texto: 'Os cards do Painel ficaram maiores, com a foto em destaque e o nome inteiro, e vêm em três tamanhos, à escolha de cada quadro. Um clique abre a ficha completa sobre o mural: dá para editar tudo ali mesmo, ver os vínculos e os capítulos em que o personagem aparece, e fechar sem perder o zoom.', alvo: '.pn-quadro' },
  { id: 'mural-capitulos', em: '2026-12-16', titulo: 'O mural ganhou os capítulos', texto: 'No Painel, “+ Capítulos” traz os capítulos do manuscrito para o mural: cada card mostra o tamanho e os personagens presentes, e abre o capítulo no editor. As ferramentas Cursor e Mão separam editar de navegar.', alvo: '.pn-barra' },
  { id: 'comunidade-avisos', em: '2026-12-15', titulo: 'Avisos e marcações', texto: 'O sininho mostra quem curtiu, comentou ou marcou você na Comunidade. Para marcar alguém, digite @ e escolha a pessoa na lista.', alvo: '[data-novo="avisos"]' },
  { id: 'comunidade', em: '2026-12-15', titulo: 'Comunidade', texto: 'Um mural para trocar ideias com outros escritores: publique, curta, comente e busque por assunto, autor ou hashtag.', alvo: '[data-novo="comunidade"]' },
  { id: 'capitulos-organizar', em: '2026-12-15', titulo: 'Organize os capítulos', texto: 'Arraste um capítulo para mudar a ordem ou use o botão ··· para inserir acima ou abaixo, renomear, duplicar e excluir. As setas ↶ ↷ desfazem e refazem a organização.', alvo: '.capitulos h4' },
  { id: 'capitulos-dividir', em: '2026-12-15', titulo: 'Novo capítulo a partir do texto', texto: 'Divida o capítulo onde está o cursor ou transforme a página atual em um capítulo novo, sem perder a formatação.', alvo: '[data-novo="dividir"]' },
  { id: 'capa-enquadre', em: '2026-12-15', titulo: 'Enquadramento da capa', texto: 'A arte enviada entra inteira, sem cortes. Escolha Ajustar, Preencher ou Manual e arraste a imagem na prévia para posicioná-la.', alvo: '.enquadre h4' },
]

const CHAVE = 'entretramas:novidades'
interface Guardado { desde: number; vistas: string[] }
function ler(veterano: boolean): Guardado {
  try {
    const g = JSON.parse(localStorage.getItem(CHAVE) ?? 'null') as Guardado | null
    if (g && typeof g.desde === 'number' && Array.isArray(g.vistas)) return g
  } catch { /* guardado ilegível: começa de novo */ }
  // primeira vez neste aparelho: quem já tinha livros vê o que chegou; quem está começando não recebe avisos antigos
  const novo = { desde: veterano ? 0 : Date.now(), vistas: [] }
  gravar(novo)
  return novo
}
function gravar(g: Guardado) { try { localStorage.setItem(CHAVE, JSON.stringify(g)) } catch { /* sem armazenamento: os avisos voltam na próxima visita */ } }
const dia = (em: string) => new Date(em + 'T12:00:00').getTime()
const dataPorExtenso = (em: string) => new Date(em + 'T12:00:00').toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })

/** Mostra, um de cada vez, o balão das novidades ainda não vistas cujo ponto da tela está visível agora. */
export function AvisosDeNovidade({ veterano }: { veterano: boolean }) {
  const [g, setG] = useState(() => ler(veterano))
  const [atual, setAtual] = useState<{ n: Novidade; r: DOMRect } | null>(null)
  const candidato = useRef('')
  const pendentes = NOVIDADES.filter(n => n.alvo && dia(n.em) + 86_400_000 > g.desde && !g.vistas.includes(n.id))
  const ids = pendentes.map(n => n.id).join(',')

  useEffect(() => {
    if (!pendentes.length) { setAtual(null); return }
    const olhar = () => {
      // com uma janela aberta por cima, o aviso espera
      if (document.querySelector('.modal')) { candidato.current = ''; setAtual(null); return }
      for (const n of pendentes) {
        const el = document.querySelector<HTMLElement>(n.alvo!)
        if (!el || el.offsetParent === null) continue
        const r = el.getBoundingClientRect()
        // o botão fica inteiro na tela (os do alto do cabeçalho inclusive, que quase encostam no topo)
        if (r.width < 2 || r.bottom < 24 || r.top > innerHeight - 40 || r.right < 0 || r.left > innerWidth) continue
        // só aparece depois que o ponto ficou parado na tela por um instante
        if (candidato.current !== n.id) { candidato.current = n.id; setAtual(null); return }
        setAtual(a => a && a.n.id === n.id && a.r.top === r.top && a.r.left === r.left && a.r.width === r.width ? a : { n, r })
        return
      }
      candidato.current = ''; setAtual(null)
    }
    const t = setInterval(olhar, 700)
    addEventListener('scroll', olhar, true); addEventListener('resize', olhar)
    return () => { clearInterval(t); removeEventListener('scroll', olhar, true); removeEventListener('resize', olhar) }
  }, [ids]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!atual) return null
  const marcar = (quais: string[]) => { const novo = { ...g, vistas: [...new Set([...g.vistas, ...quais])] }; gravar(novo); setG(novo); setAtual(null); candidato.current = '' }
  const { n, r } = atual
  const larg = Math.min(320, innerWidth - 24)
  const esq = Math.max(12, Math.min(innerWidth - larg - 12, r.left + r.width / 2 - larg / 2))
  const embaixo = r.bottom + 190 < innerHeight || r.top < 200
  const seta = Math.max(18, Math.min(larg - 18, r.left + r.width / 2 - esq))
  return createPortal(
    <>
      <div className="novo-anel" aria-hidden="true" style={{ left: r.left - 5, top: r.top - 5, width: r.width + 10, height: r.height + 10 }} />
      <aside className={'novo-balao ' + (embaixo ? 'embaixo' : 'emcima')} role="status" aria-label={`Novidade: ${n.titulo}`} style={{ left: esq, width: larg, ...(embaixo ? { top: r.bottom + 14 } : { bottom: innerHeight - r.top + 14 }), ['--seta' as string]: seta + 'px' }}>
        <span className="novo-selo">Novidade{pendentes.length > 1 ? ` · mais ${pendentes.length - 1} por ver` : ''}</span>
        <strong>{n.titulo}</strong>
        <p>{n.texto}</p>
        <div className="acoes">
          {pendentes.length > 1 && <button className="link" onClick={() => marcar(pendentes.map(p => p.id))} title="Você pode rever todas em Novidades, no rodapé">Não mostrar as outras</button>}
          <button className="primario" onClick={() => marcar([n.id])}>Entendi</button>
        </div>
      </aside>
    </>, document.body)
}

/** A lista de tudo o que chegou, aberta pelo rodapé. */
export function LinkNovidades({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button className="link" onClick={() => setAberto(true)}>{children}</button>
      {aberto && (
        <Modal titulo="Novidades do Entretramas" onClose={() => setAberto(false)}>
          <ul className="novo-lista">
            {NOVIDADES.map(n => <li key={n.id}><span className="dica">{dataPorExtenso(n.em)}</span><strong>{n.titulo}</strong><p>{n.texto}</p></li>)}
          </ul>
          <div className="acoes"><button className="primario" onClick={() => setAberto(false)}>Fechar</button></div>
        </Modal>
      )}
    </>
  )
}

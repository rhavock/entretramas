-- Banco do Portal do Escritor (Cloudflare D1). Aplicar com:
--   npx wrangler d1 execute entretramas-portal --remote --file servico/portal.sql --config servico/wrangler.toml
CREATE TABLE IF NOT EXISTS perfis (dono TEXT PRIMARY KEY, pseudonimo TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS trechos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL, livro TEXT NOT NULL DEFAULT '', capitulo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL, imagem TEXT NOT NULL DEFAULT '', visibilidade TEXT NOT NULL DEFAULT 'todos', comentar INTEGER NOT NULL DEFAULT 1, spoiler INTEGER NOT NULL DEFAULT 0, fixado INTEGER NOT NULL DEFAULT 0, palavras INTEGER NOT NULL DEFAULT 0, editadoEm INTEGER NOT NULL DEFAULT 0);
-- Cache das buscas em bancos de imagens. O Openverse deixa poucas buscas por dia para quem chega sem credencial,
-- então cada pergunta já feita fica guardada: a mesma palavra não gasta a cota duas vezes.
CREATE TABLE IF NOT EXISTS cen_busca (chave TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);

-- Cenários que o próprio escritor enviou (RF04). São dele e de mais ninguém: nenhuma rota pública lê esta tabela,
-- e a imagem não aparece no catálogo nem na comunidade (RN08). Mora aqui para atravessar aparelhos (RN04).
CREATE TABLE IF NOT EXISTS cen_proprios (dono TEXT NOT NULL, id TEXT NOT NULL, nome TEXT NOT NULL, dados TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, id));

-- As preferências do Rádio Ecos: a mistura em cartaz, o volume e as combinações guardadas com nome. Ficam na conta
-- para que a atmosfera de escrever seja a mesma em qualquer aparelho (RN04). Uma linha por pessoa, e só ela a lê.
CREATE TABLE IF NOT EXISTS cen_radio (dono TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);

-- As preferências do escritor: a vista da biblioteca, a ordem das obras e a atmosfera da oficina. Moram na conta
-- porque são dele e não do aparelho (RF04, RN02, CA02). Conteúdo nenhum passa por aqui.
CREATE TABLE IF NOT EXISTS prefs_conta (dono TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);

-- O que o perfil mostra de si (6.6 e 6.1): o dono escolhe quais conquistas ficam à vista, põe uma imagem de capa
-- e elege uma obra para o alto da página. Guardar só o que ele escondeu deixa toda conquista nova já visível.
CREATE TABLE IF NOT EXISTS perfil_ocultas (dono TEXT NOT NULL, id TEXT NOT NULL, PRIMARY KEY (dono, id));
CREATE TABLE IF NOT EXISTS perfil_capas (dono TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS perfil_destaque (dono TEXT PRIMARY KEY, tipo TEXT NOT NULL, alvo TEXT NOT NULL, em INTEGER NOT NULL);

-- Seguir é de mão única: um leitor acompanha um escritor sem que ele precise seguir de volta (RF04).
CREATE TABLE IF NOT EXISTS com_seguidores (quem TEXT NOT NULL, segue TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (quem, segue));
CREATE INDEX IF NOT EXISTS com_seguidores_segue ON com_seguidores (segue, em DESC);
-- Bloqueio: quem foi bloqueado não segue nem interage com quem o bloqueou (RN14). Também é de mão única.
CREATE TABLE IF NOT EXISTS com_bloqueios (dono TEXT NOT NULL, bloqueado TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, bloqueado));
CREATE INDEX IF NOT EXISTS com_bloqueios_alvo ON com_bloqueios (bloqueado);

-- Obras em desenvolvimento do escritor (US do perfil literário, 6.3). Divulgação voluntária: nada aqui vem do
-- manuscrito nem aparece sozinho — é o autor que escreve o que quer mostrar e escolhe se mostra.
CREATE TABLE IF NOT EXISTS perfil_projetos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, titulo TEXT NOT NULL, provisorio INTEGER NOT NULL DEFAULT 0,
  capa TEXT NOT NULL DEFAULT '', sinopse TEXT NOT NULL DEFAULT '', genero TEXT NOT NULL DEFAULT '', situacao TEXT NOT NULL DEFAULT 'desenvolvimento',
  visivel INTEGER NOT NULL DEFAULT 1, criadoEm INTEGER NOT NULL, editadoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS perfil_projetos_dono ON perfil_projetos (dono, criadoEm DESC);

-- Denúncia e moderação da área social fora do Catálogo (US do perfil literário, seções 8.2 e 9).
-- Ocultar não apaga nem reescreve: o texto e a autoria ficam intactos, o conteúdo só deixa de ser exibido.
CREATE TABLE IF NOT EXISTS mod_denuncias (id TEXT PRIMARY KEY, tipo TEXT NOT NULL, alvo TEXT NOT NULL, dono TEXT NOT NULL, motivo TEXT NOT NULL, criadoEm INTEGER NOT NULL, decididoEm INTEGER NOT NULL DEFAULT 0, decisao TEXT NOT NULL DEFAULT '', porQuem TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS mod_denuncias_fila ON mod_denuncias (decididoEm, criadoEm);
CREATE TABLE IF NOT EXISTS mod_ocultos (tipo TEXT NOT NULL, alvo TEXT NOT NULL, motivo TEXT NOT NULL, porQuem TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (tipo, alvo));
-- Perfil suspenso: a área social fecha, a biblioteca privada continua inteira e só da pessoa (nota 3 da seção 9)
CREATE TABLE IF NOT EXISTS mod_suspensos (dono TEXT PRIMARY KEY, motivo TEXT NOT NULL, porQuem TEXT NOT NULL, em INTEGER NOT NULL);

-- Guardar o trecho de outra pessoa é só um marcador: o trecho continua sendo um registro só (US do perfil, 6.5)
CREATE TABLE IF NOT EXISTS trechos_salvos (dono TEXT NOT NULL, trecho TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, trecho));
CREATE INDEX IF NOT EXISTS trechos_salvos_dono ON trechos_salvos (dono, em DESC);
CREATE TABLE IF NOT EXISTS comentarios (id TEXT PRIMARY KEY, trecho TEXT NOT NULL, dono TEXT NOT NULL, texto TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS brilhos (trecho TEXT NOT NULL, dono TEXT NOT NULL, PRIMARY KEY (trecho, dono));
CREATE INDEX IF NOT EXISTS comentarios_trecho ON comentarios (trecho);
-- Cópia da estante na nuvem: arquivo cifrado no navegador do autor, guardado em pedaços (uma cópia por convidado)
CREATE TABLE IF NOT EXISTS nuvem_copias (dono TEXT PRIMARY KEY, envio TEXT NOT NULL, partes INTEGER NOT NULL, tamanho INTEGER NOT NULL, livros INTEGER NOT NULL, sal TEXT NOT NULL, iv TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS nuvem_partes (dono TEXT NOT NULL, envio TEXT NOT NULL, n INTEGER NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (dono, envio, n));
-- Contas dos autores (e-mail e senha), sessões, freio de tentativas de entrada e contagem diária de pedidos de IA
CREATE TABLE IF NOT EXISTS contas (id TEXT PRIMARY KEY, email TEXT NOT NULL UNIQUE, nome TEXT NOT NULL, dono TEXT NOT NULL UNIQUE, sal TEXT NOT NULL, hash TEXT NOT NULL, voltas INTEGER NOT NULL, criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessoes (hash TEXT PRIMARY KEY, conta TEXT NOT NULL, criadoEm INTEGER NOT NULL, expira INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessoes_conta ON sessoes (conta);
CREATE TABLE IF NOT EXISTS tentativas (chave TEXT PRIMARY KEY, n INTEGER NOT NULL, ate INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS uso (dono TEXT NOT NULL, dia TEXT NOT NULL, n INTEGER NOT NULL, PRIMARY KEY (dono, dia));

-- Sincronização entre aparelhos: a chave conferível, os livros (revisão atual) e os pedaços cifrados de cada um
CREATE TABLE IF NOT EXISTS sinc_chaves (dono TEXT PRIMARY KEY, sal TEXT NOT NULL, iv TEXT NOT NULL, conferir TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sinc_livros (dono TEXT NOT NULL, id TEXT NOT NULL, rev INTEGER NOT NULL, envio TEXT NOT NULL, partes INTEGER NOT NULL, iv TEXT NOT NULL, apagado INTEGER NOT NULL DEFAULT 0, atualizadoEm INTEGER NOT NULL, PRIMARY KEY (dono, id));
CREATE TABLE IF NOT EXISTS sinc_partes (dono TEXT NOT NULL, livro TEXT NOT NULL, envio TEXT NOT NULL, n INTEGER NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (dono, livro, envio, n));
CREATE TABLE IF NOT EXISTS sinc_arquivos (dono TEXT NOT NULL, id TEXT NOT NULL, livro TEXT NOT NULL, envio TEXT NOT NULL, partes INTEGER NOT NULL, iv TEXT NOT NULL, tamanho INTEGER NOT NULL, criadoEm INTEGER NOT NULL, PRIMARY KEY (dono, id));

-- Penas (gamificação): total de palavras validadas, impressão digital dos parágrafos já contados (o texto não é guardado),
-- o que cada capítulo já rendeu, manuscritos finalizados, dias com página nova e conquistas
CREATE TABLE IF NOT EXISTS penas_resumo (dono TEXT PRIMARY KEY, palavras INTEGER NOT NULL DEFAULT 0, analises INTEGER NOT NULL DEFAULT 0, atualizadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS penas_trechos (dono TEXT NOT NULL, hash TEXT NOT NULL, PRIMARY KEY (dono, hash)) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS penas_caps (dono TEXT NOT NULL, livro TEXT NOT NULL, cap TEXT NOT NULL, palavras INTEGER NOT NULL, PRIMARY KEY (dono, livro, cap));
CREATE TABLE IF NOT EXISTS penas_livros (dono TEXT NOT NULL, livro TEXT NOT NULL, finalizadoEm INTEGER NOT NULL, PRIMARY KEY (dono, livro));
CREATE TABLE IF NOT EXISTS penas_dias (dono TEXT NOT NULL, dia TEXT NOT NULL, PRIMARY KEY (dono, dia));
CREATE TABLE IF NOT EXISTS penas_conquistas (dono TEXT NOT NULL, id TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, id));
-- Ranking de escritores: palavras validadas por período ('2026-12', '2026' ou 'tudo') e quem escolheu aparecer, com o nome público
CREATE TABLE IF NOT EXISTS penas_periodos (dono TEXT NOT NULL, periodo TEXT NOT NULL, palavras INTEGER NOT NULL, atingiuEm INTEGER NOT NULL, PRIMARY KEY (dono, periodo));
CREATE INDEX IF NOT EXISTS penas_periodos_periodo ON penas_periodos (periodo, palavras);
CREATE TABLE IF NOT EXISTS penas_ranking (dono TEXT PRIMARY KEY, nome TEXT NOT NULL, desde INTEGER NOT NULL);
-- Pódio de cada mês fechado (lugar 0 = mês já conferido) e a recompensa de cada lugar, com a data do resgate
CREATE TABLE IF NOT EXISTS penas_podios (mes TEXT NOT NULL, lugar INTEGER NOT NULL, dono TEXT NOT NULL, paginas INTEGER NOT NULL, PRIMARY KEY (mes, lugar));
CREATE TABLE IF NOT EXISTS penas_recompensas (dono TEXT NOT NULL, mes TEXT NOT NULL, lugar INTEGER NOT NULL, desconto INTEGER NOT NULL, creditos INTEGER NOT NULL, resgatadaEm INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (dono, mes));

-- convites criados no painel de administração: cada código vira uma conta só
CREATE TABLE IF NOT EXISTS convites (codigo TEXT PRIMARY KEY, rotulo TEXT NOT NULL UNIQUE, nota TEXT NOT NULL DEFAULT '', criadoPor TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL, revogadoEm INTEGER NOT NULL DEFAULT 0, usadoEm INTEGER NOT NULL DEFAULT 0, conta TEXT NOT NULL DEFAULT '');
-- chave dos livros na nuvem, guardada pelo serviço: a sincronização não pede segunda senha
CREATE TABLE IF NOT EXISTS sinc_segredos (dono TEXT PRIMARY KEY, chave TEXT NOT NULL, criadoEm INTEGER NOT NULL);
-- IA por conta: interruptor da Strella, data da autorização de cada tipo de envio e créditos de imagem (período de 30 dias)
CREATE TABLE IF NOT EXISTS uso_ia (dono TEXT PRIMARY KEY, desligada INTEGER NOT NULL DEFAULT 0, autorizou TEXT NOT NULL DEFAULT '{}', imgInicio INTEGER NOT NULL DEFAULT 0, imgUsados INTEGER NOT NULL DEFAULT 0, bonusGastos INTEGER NOT NULL DEFAULT 0, atualizadoEm INTEGER NOT NULL DEFAULT 0);
-- aceite dos Termos e condições: que versão cada conta aceitou e quando
CREATE TABLE IF NOT EXISTS aceites (conta TEXT NOT NULL, versao TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (conta, versao));

-- Comunidade: publicações (o texto e a versão sem acentos usada na busca), a imagem de cada uma, curtidas (uma por pessoa),
-- comentários e respostas (pai = comentário respondido), denúncias para a moderação e a contagem diária de buscas
CREATE TABLE IF NOT EXISTS com_posts (id TEXT PRIMARY KEY, dono TEXT NOT NULL, texto TEXT NOT NULL, busca TEXT NOT NULL, imagem INTEGER NOT NULL DEFAULT 0, criadoEm INTEGER NOT NULL, editadoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS com_posts_recentes ON com_posts (criadoEm DESC);
CREATE INDEX IF NOT EXISTS com_posts_dono ON com_posts (dono, criadoEm DESC);
CREATE TABLE IF NOT EXISTS com_imagens (post TEXT PRIMARY KEY, dados TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS com_curtidas (post TEXT NOT NULL, dono TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (post, dono));
CREATE TABLE IF NOT EXISTS com_comentarios (id TEXT PRIMARY KEY, post TEXT NOT NULL, pai TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL, texto TEXT NOT NULL, criadoEm INTEGER NOT NULL, editadoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS com_comentarios_post ON com_comentarios (post, criadoEm);
CREATE TABLE IF NOT EXISTS com_denuncias (id TEXT PRIMARY KEY, post TEXT NOT NULL, comentario TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS com_buscas (dia TEXT PRIMARY KEY, n INTEGER NOT NULL DEFAULT 0);
-- foto de perfil de cada pessoa na Comunidade (pequena, já reduzida pelo navegador)
CREATE TABLE IF NOT EXISTS com_fotos (dono TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);
-- curtidas em comentários da Comunidade (uma por pessoa; guarda a publicação para sair junto com ela)
CREATE TABLE IF NOT EXISTS com_curtidas_c (comentario TEXT NOT NULL, post TEXT NOT NULL, dono TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (comentario, dono));
CREATE INDEX IF NOT EXISTS com_curtidas_c_post ON com_curtidas_c (post);
-- Comunidade: código público de cada pessoa (usado nas marcações e no perfil), pessoas marcadas em cada texto
-- e avisos de curtidas, comentários, respostas e marcações (o mesmo aviso não se repete)
CREATE TABLE IF NOT EXISTS com_pessoas (dono TEXT PRIMARY KEY, pid TEXT NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS com_marcados (post TEXT NOT NULL, comentario TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL, nome TEXT NOT NULL, PRIMARY KEY (post, comentario, dono));
CREATE TABLE IF NOT EXISTS com_avisos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, tipo TEXT NOT NULL, de TEXT NOT NULL, post TEXT NOT NULL, comentario TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL, lidoEm INTEGER NOT NULL DEFAULT 0, UNIQUE (dono, tipo, de, post, comentario));
CREATE INDEX IF NOT EXISTS com_avisos_dono ON com_avisos (dono, criadoEm DESC);

-- ---------- Catálogo literário ----------
-- Só livros já publicados entram aqui (RN01): manuscritos do editor nunca sobem sozinhos (RN02).
-- A obra agrupa as edições de um mesmo livro; a nota e as resenhas são da obra, e as edições as compartilham (RN09).
CREATE TABLE IF NOT EXISTS cat_obras (id TEXT PRIMARY KEY, titulo TEXT NOT NULL, autores TEXT NOT NULL DEFAULT '', chave TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cat_obras_chave ON cat_obras (chave);
-- Cada edição: os dados bibliográficos, de onde vieram e em que pé está a validação. Os estados do cadastro (RF06):
-- 'pendente' (aguardando validação), 'recusado', 'corrigindo' (em correção pelo responsável), 'revalidar'
-- (correções encaminhadas para nova análise) e 'publicado' (aprovado, visível no catálogo público).
CREATE TABLE IF NOT EXISTS cat_livros (
  id TEXT PRIMARY KEY, obra TEXT NOT NULL, titulo TEXT NOT NULL, subtitulo TEXT NOT NULL DEFAULT '', autores TEXT NOT NULL DEFAULT '',
  editora TEXT NOT NULL DEFAULT '', colecao TEXT NOT NULL DEFAULT '', isbn TEXT NOT NULL DEFAULT '', asin TEXT NOT NULL DEFAULT '', sinopse TEXT NOT NULL DEFAULT '',
  genero TEXT NOT NULL DEFAULT '', idioma TEXT NOT NULL DEFAULT '', paginas INTEGER NOT NULL DEFAULT 0, ano INTEGER NOT NULL DEFAULT 0,
  capa TEXT NOT NULL DEFAULT '', formato TEXT NOT NULL DEFAULT 'fisico', independente INTEGER NOT NULL DEFAULT 0, nacional INTEGER NOT NULL DEFAULT 1,
  fonte TEXT NOT NULL DEFAULT 'manual', externo TEXT NOT NULL DEFAULT '', compra TEXT NOT NULL DEFAULT '', evidencia TEXT NOT NULL DEFAULT '',
  dono TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'publicado', motivo TEXT NOT NULL DEFAULT '', busca TEXT NOT NULL DEFAULT '',
  criadoEm INTEGER NOT NULL, decididoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS cat_livros_obra ON cat_livros (obra);
CREATE INDEX IF NOT EXISTS cat_livros_estado ON cat_livros (estado, criadoEm DESC);
CREATE UNIQUE INDEX IF NOT EXISTS cat_livros_externo ON cat_livros (externo) WHERE externo != '';
-- Avaliação por estrelas: uma por pessoa e obra (RN05), nunca importada de outras plataformas (RN06)
CREATE TABLE IF NOT EXISTS cat_notas (obra TEXT NOT NULL, dono TEXT NOT NULL, nota INTEGER NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (obra, dono));
CREATE INDEX IF NOT EXISTS cat_notas_obra ON cat_notas (obra);
-- Resenhas, com marca de spoiler (RN12), curtidas e comentários
CREATE TABLE IF NOT EXISTS cat_resenhas (id TEXT PRIMARY KEY, obra TEXT NOT NULL, dono TEXT NOT NULL, texto TEXT NOT NULL, spoiler INTEGER NOT NULL DEFAULT 0, criadoEm INTEGER NOT NULL, editadoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS cat_resenhas_obra ON cat_resenhas (obra, criadoEm DESC);
CREATE TABLE IF NOT EXISTS cat_curtidas (resenha TEXT NOT NULL, dono TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (resenha, dono));
CREATE TABLE IF NOT EXISTS cat_comentarios (id TEXT PRIMARY KEY, resenha TEXT NOT NULL, dono TEXT NOT NULL, texto TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cat_comentarios_resenha ON cat_comentarios (resenha, criadoEm);
CREATE TABLE IF NOT EXISTS cat_denuncias (id TEXT PRIMARY KEY, resenha TEXT NOT NULL DEFAULT '', comentario TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL, motivo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL);
-- Estante virtual: 'quero', 'lendo', 'li', 'favorito', 'abandonei', 'pausado'
CREATE TABLE IF NOT EXISTS cat_estante (dono TEXT NOT NULL, livro TEXT NOT NULL, obra TEXT NOT NULL, estado TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, livro));
CREATE INDEX IF NOT EXISTS cat_estante_dono ON cat_estante (dono, em DESC);
-- Favorito é independente do status de leitura: um livro pode ser lido e favorito ao mesmo tempo (US do perfil, 6.2)
CREATE TABLE IF NOT EXISTS cat_favoritos (dono TEXT NOT NULL, livro TEXT NOT NULL, obra TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, livro));
CREATE INDEX IF NOT EXISTS cat_favoritos_dono ON cat_favoritos (dono, em DESC);
-- Quando a leitura terminou, se a pessoa disser: é por esta data que a meta do ano conta o livro.
-- Sem linha aqui, vale a data em que o livro foi posto na prateleira (cat_estante.em).
CREATE TABLE IF NOT EXISTS cat_lidos (dono TEXT NOT NULL, livro TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, livro));
-- Vinculação de autoria: o pedido passa por validação (RN07) e, depois de aceito, bloqueia a autoavaliação (RN08)
CREATE TABLE IF NOT EXISTS cat_autorias (id TEXT PRIMARY KEY, livro TEXT NOT NULL, dono TEXT NOT NULL, nome TEXT NOT NULL DEFAULT '', evidencia TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'pendente', criadoEm INTEGER NOT NULL, decididoEm INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS cat_autorias_pedido ON cat_autorias (livro, dono);
-- Buscas sem resultado: alimenta os indicadores do catálogo
CREATE TABLE IF NOT EXISTS cat_buscas (dia TEXT NOT NULL, achou INTEGER NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY (dia, achou));

-- Gamificação de leitores: ler, avaliar e resenhar rendem pontos que somam ao PenScore da conta. Cada alvo paga uma
-- vez só (a chave primária garante), então desmarcar e marcar de novo não rende de novo.
CREATE TABLE IF NOT EXISTS cat_pontos (dono TEXT NOT NULL, acao TEXT NOT NULL, alvo TEXT NOT NULL, pontos INTEGER NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, acao, alvo));
CREATE INDEX IF NOT EXISTS cat_pontos_dono ON cat_pontos (dono, em DESC);
-- Meta de leitura do ano: quantos livros a pessoa quer ler
CREATE TABLE IF NOT EXISTS cat_metas (dono TEXT NOT NULL, ano TEXT NOT NULL, alvo INTEGER NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (dono, ano));
-- Ranking de leitores: quem escolheu aparecer, com o nome público, e os pontos de cada período ('2026-12', '2026' ou 'tudo')
CREATE TABLE IF NOT EXISTS cat_ranking (dono TEXT PRIMARY KEY, nome TEXT NOT NULL, desde INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS cat_leitor_periodos (dono TEXT NOT NULL, periodo TEXT NOT NULL, pontos INTEGER NOT NULL, atingiuEm INTEGER NOT NULL, PRIMARY KEY (dono, periodo));
CREATE INDEX IF NOT EXISTS cat_leitor_periodos_periodo ON cat_leitor_periodos (periodo, pontos);

-- Capa enviada pelo autor (ou trazida da biblioteca dele): fica guardada aqui, já reduzida pelo navegador.
-- Só vai ao catálogo público depois que a obra é aprovada; antes disso, só o dono e a moderação a veem.
CREATE TABLE IF NOT EXISTS cat_capas (livro TEXT PRIMARY KEY, dados TEXT NOT NULL, em INTEGER NOT NULL);

-- Histórico de validações de cada cadastro (RF07): a recusa não é ponto final, e o autor precisa saber o que já foi
-- analisado. Guarda a ação ('cadastro', 'recusa', 'correcao', 'reenvio', 'aprovacao'), quem a fez e em que papel,
-- o estado anterior e o novo, o motivo da recusa e os campos que a correção tocou. Os reenvios se contam por aqui.
CREATE TABLE IF NOT EXISTS cat_historico (id TEXT PRIMARY KEY, livro TEXT NOT NULL, quem TEXT NOT NULL DEFAULT '', papel TEXT NOT NULL DEFAULT 'autor', acao TEXT NOT NULL, de TEXT NOT NULL DEFAULT '', para TEXT NOT NULL DEFAULT '', motivo TEXT NOT NULL DEFAULT '', campos TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS cat_historico_livro ON cat_historico (livro, em);
-- Correção pedida depois que a obra já está no catálogo (US do catálogo, RF06): o autor propõe, a moderação aplica.
-- `campos` é um JSON só com o que muda ({"editora": "..."}). Um pedido em aberto por pessoa e livro: o novo substitui o antigo.
CREATE TABLE IF NOT EXISTS cat_correcoes (id TEXT PRIMARY KEY, livro TEXT NOT NULL, dono TEXT NOT NULL, campos TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '', estado TEXT NOT NULL DEFAULT 'pendente', motivo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL, decididoEm INTEGER NOT NULL DEFAULT 0);
CREATE UNIQUE INDEX IF NOT EXISTS cat_correcoes_aberta ON cat_correcoes (livro, dono) WHERE estado = 'pendente';
CREATE INDEX IF NOT EXISTS cat_correcoes_estado ON cat_correcoes (estado, criadoEm);
-- Avisos do catálogo a uma pessoa: o que a moderação decidiu sobre o cadastro, a autoria ou a correção dela.
-- `texto` é o motivo, quando há. A moderação não recebe linhas aqui: o aviso dela é o tamanho da própria fila.
CREATE TABLE IF NOT EXISTS cat_avisos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, livro TEXT NOT NULL, tipo TEXT NOT NULL, texto TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL, lidoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS cat_avisos_dono ON cat_avisos (dono, em DESC);
-- ---------- Central de Privacidade e proteção autoral ----------
-- Permissões da Estrela manuscrito a manuscrito: o serviço recusa o envio que o autor não autorizou (RNF04).
CREATE TABLE IF NOT EXISTS priv_obras (dono TEXT NOT NULL, livro TEXT NOT NULL, bloqueada INTEGER NOT NULL DEFAULT 0, fins TEXT NOT NULL DEFAULT '{}', atualizadoEm INTEGER NOT NULL, PRIMARY KEY (dono, livro));
-- Histórico de segurança: cada registro leva o selo do anterior, de modo que apagar ou trocar um deles quebra a corrente.
CREATE TABLE IF NOT EXISTS priv_auditoria (id TEXT PRIMARY KEY, dono TEXT NOT NULL, em INTEGER NOT NULL, tipo TEXT NOT NULL, alvo TEXT NOT NULL DEFAULT '', detalhe TEXT NOT NULL DEFAULT '', anterior TEXT NOT NULL DEFAULT '', selo TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS priv_auditoria_dono ON priv_auditoria (dono, em DESC);
-- Um elo por antecessor: dois registros ao mesmo tempo não podem pendurar-se no mesmo selo e bifurcar a corrente.
CREATE UNIQUE INDEX IF NOT EXISTS priv_auditoria_elo ON priv_auditoria (dono, anterior);
-- Certificados de integridade: um registro por certificação, nunca sobrescrito (RN08, RN09). O serviço guarda só o hash da versão.
CREATE TABLE IF NOT EXISTS priv_certificados (num INTEGER PRIMARY KEY AUTOINCREMENT, chave TEXT NOT NULL UNIQUE, dono TEXT NOT NULL, livro TEXT NOT NULL, titulo TEXT NOT NULL, autor TEXT NOT NULL DEFAULT '', versao TEXT NOT NULL, hash TEXT NOT NULL, palavras INTEGER NOT NULL DEFAULT 0, capitulos INTEGER NOT NULL DEFAULT 0, obraEm INTEGER NOT NULL DEFAULT 0, selo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS priv_certificados_dono ON priv_certificados (dono, criadoEm DESC);
CREATE INDEX IF NOT EXISTS priv_certificados_livro ON priv_certificados (dono, livro, criadoEm DESC);
-- Chave com que o serviço assina os certificados: sorteada na primeira emissão e trocável.
CREATE TABLE IF NOT EXISTS priv_chaves (id TEXT PRIMARY KEY, chave TEXT NOT NULL, criadoEm INTEGER NOT NULL);
-- Aparelhos em que a conta entrou: um por sessão aberta, para o autor reconhecer e encerrar de longe.
CREATE TABLE IF NOT EXISTS priv_aparelhos (hash TEXT PRIMARY KEY, dono TEXT NOT NULL, conta TEXT NOT NULL, apelido TEXT NOT NULL DEFAULT '', agente TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL, vistoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS priv_aparelhos_dono ON priv_aparelhos (dono, vistoEm DESC);
-- Acesso administrativo excepcional: pedido com justificativa e prazo, autorizado ou negado pelo dono da obra (RF06).
CREATE TABLE IF NOT EXISTS priv_acessos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, livro TEXT NOT NULL DEFAULT '', titulo TEXT NOT NULL DEFAULT '', admin TEXT NOT NULL, justificativa TEXT NOT NULL DEFAULT '', horas INTEGER NOT NULL DEFAULT 24, estado TEXT NOT NULL DEFAULT 'pendente', criadoEm INTEGER NOT NULL, decididoEm INTEGER NOT NULL DEFAULT 0, expiraEm INTEGER NOT NULL DEFAULT 0, revogadoEm INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS priv_acessos_dono ON priv_acessos (dono, criadoEm DESC);
-- Pedido de exclusão definitiva da conta, com o prazo em que passa a valer (RF08).
CREATE TABLE IF NOT EXISTS priv_exclusoes (dono TEXT PRIMARY KEY, conta TEXT NOT NULL, pedidoEm INTEGER NOT NULL, efetivaEm INTEGER NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente', fechadoEm INTEGER NOT NULL DEFAULT 0);

-- ---------- Perfil literário (entrega 1: perfil, endereço próprio e pessoas clicáveis) ----------
-- O identificador permanente de cada pessoa continua sendo o pid de com_pessoas (RN02): nunca muda e nunca é reusado.
-- O @usuario é um apelido de endereço, e cada um que já valeu fica guardado aqui para os links antigos não quebrarem
-- (RF03): a linha do apelido trocado continua apontando para o mesmo dono, com atual = 0.
CREATE TABLE IF NOT EXISTS perfil_nomes (usuario TEXT PRIMARY KEY, dono TEXT NOT NULL, atual INTEGER NOT NULL DEFAULT 1, em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS perfil_nomes_dono ON perfil_nomes (dono, atual DESC, em DESC);
-- O que a pessoa escolhe mostrar: se é leitora, escritora ou as duas coisas, os gêneros que lê e escreve e os links
-- autorais. Nada daqui vem do manuscrito: é tudo digitado por ela.
CREATE TABLE IF NOT EXISTS perfil_dados (dono TEXT PRIMARY KEY, tipo TEXT NOT NULL DEFAULT 'ambos', leio TEXT NOT NULL DEFAULT '', escrevo TEXT NOT NULL DEFAULT '', links TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL);

-- ---------- Busca pelo sentido (fase 2 da Busca Inteligente) ----------
-- O índice semântico do catálogo: dois vetores por edição publicada, guardados em texto (inteiros de um byte em
-- base64, 256 dimensões). `ficha` é a bibliografia em palavras e `enredo` é a sinopse, separados para que o mais
-- próximo dos dois diga também por que a obra apareceu. `assina` é a marca do texto que foi ao vetor: quando a
-- obra é corrigida, a marca deixa de bater e a linha é refeita. Nada aqui vem de manuscrito (RN04).
CREATE TABLE IF NOT EXISTS cat_vetores (livro TEXT PRIMARY KEY, obra TEXT NOT NULL, ficha TEXT NOT NULL DEFAULT '', enredo TEXT NOT NULL DEFAULT '', assina TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS cat_vetores_obra ON cat_vetores (obra);

-- ---------- Feed ----------
-- As grandes ações de cada pessoa, como publicações. `feed_ajustes` é o consentimento: sem linha ali, ou com ligado = 0,
-- nada é gravado. `titulos` diz se o título e a capa dos manuscritos podem aparecer. Em `feed_eventos`, a mesma ação no
-- mesmo alvo existe uma vez só; a que a pessoa apagou fica como marca vazia (apagado = 1), para não voltar sozinha.
CREATE TABLE IF NOT EXISTS feed_ajustes (dono TEXT PRIMARY KEY, ligado INTEGER NOT NULL DEFAULT 0, publico TEXT NOT NULL DEFAULT 'todos', titulos INTEGER NOT NULL DEFAULT 0, grupos TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS feed_eventos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, tipo TEXT NOT NULL, chave TEXT NOT NULL DEFAULT '', detalhe TEXT NOT NULL DEFAULT '', titulo TEXT NOT NULL DEFAULT '', imagem TEXT NOT NULL DEFAULT '', apagado INTEGER NOT NULL DEFAULT 0, em INTEGER NOT NULL);
CREATE UNIQUE INDEX IF NOT EXISTS feed_eventos_unico ON feed_eventos (dono, tipo, chave);
CREATE INDEX IF NOT EXISTS feed_eventos_recentes ON feed_eventos (em DESC, id DESC);
CREATE TABLE IF NOT EXISTS feed_curtidas (evento TEXT NOT NULL, dono TEXT NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (evento, dono));
-- Comentários do Feed (pai = comentário respondido). As curtidas e os comentários avisam pelo mesmo sino da Comunidade:
-- em com_avisos, os tipos que começam por "feed-" trazem a publicação do Feed no campo post.
CREATE TABLE IF NOT EXISTS feed_comentarios (id TEXT PRIMARY KEY, evento TEXT NOT NULL, pai TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL, texto TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS feed_comentarios_evento ON feed_comentarios (evento, criadoEm);
CREATE INDEX IF NOT EXISTS feed_comentarios_dono ON feed_comentarios (dono, criadoEm);

-- ---------- Sala de leitores beta ----------
-- A leitura privada de uma obra antes da publicação. A versão de leitura (beta_versoes e beta_capitulos) é uma cópia do
-- texto feita quando o autor pede: mudar o manuscrito não a altera, e cada comentário fica preso à versão em que nasceu.
-- Este texto fica legível no serviço, porque é ele que decide, capítulo a capítulo, quem pode ler. Nenhuma rota pública o lê.
CREATE TABLE IF NOT EXISTS beta_salas (id TEXT PRIMARY KEY, dono TEXT NOT NULL, livro TEXT NOT NULL, titulo TEXT NOT NULL, autor TEXT NOT NULL DEFAULT '', nome TEXT NOT NULL, mensagem TEXT NOT NULL DEFAULT '', termo TEXT NOT NULL, prazo INTEGER NOT NULL DEFAULT 0, comentarios INTEGER NOT NULL DEFAULT 1, versao INTEGER NOT NULL DEFAULT 1, encerradaEm INTEGER NOT NULL DEFAULT 0, criadaEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS beta_salas_dono ON beta_salas (dono, criadaEm DESC);
CREATE TABLE IF NOT EXISTS beta_versoes (sala TEXT NOT NULL, n INTEGER NOT NULL, nota TEXT NOT NULL DEFAULT '', criadaEm INTEGER NOT NULL, PRIMARY KEY (sala, n));
CREATE TABLE IF NOT EXISTS beta_capitulos (sala TEXT NOT NULL, versao INTEGER NOT NULL, id TEXT NOT NULL, ordem INTEGER NOT NULL, titulo TEXT NOT NULL, sub TEXT NOT NULL DEFAULT '', palavras INTEGER NOT NULL, blocos TEXT NOT NULL, peca TEXT NOT NULL DEFAULT '', PRIMARY KEY (sala, versao, id));
-- Um convite é uma pessoa (RN04). `dono` é a conta, quando ela tem uma; `caps` vazio é a sala inteira; `lidos` é o quanto de
-- cada capítulo passou pela tela. O código abre o convite, mas não a leitura: para ler é preciso a conta ou o e-mail dele.
CREATE TABLE IF NOT EXISTS beta_leitores (id TEXT PRIMARY KEY, sala TEXT NOT NULL, codigo TEXT NOT NULL UNIQUE, nome TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', dono TEXT NOT NULL DEFAULT '', mensagem TEXT NOT NULL DEFAULT '', caps TEXT NOT NULL DEFAULT '', comentar INTEGER NOT NULL DEFAULT 1, geral INTEGER NOT NULL DEFAULT 1, outros INTEGER NOT NULL DEFAULT 0, prazo INTEGER NOT NULL DEFAULT 0, criadoEm INTEGER NOT NULL, aceitoEm INTEGER NOT NULL DEFAULT 0, ultimoEm INTEGER NOT NULL DEFAULT 0, revogadoEm INTEGER NOT NULL DEFAULT 0, cap TEXT NOT NULL DEFAULT '', bloco INTEGER NOT NULL DEFAULT 0, lidos TEXT NOT NULL DEFAULT '{}', avaliar INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS beta_leitores_sala ON beta_leitores (sala, criadoEm);
CREATE INDEX IF NOT EXISTS beta_leitores_dono ON beta_leitores (dono);
-- A identidade simplificada de quem não tem conta: uma chave por aparelho, e aqui só o SHA-256 dela.
CREATE TABLE IF NOT EXISTS beta_chaves (hash TEXT PRIMARY KEY, leitor TEXT NOT NULL, em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS beta_chaves_leitor ON beta_chaves (leitor);
-- `bloco` é o parágrafo onde o trecho começa; -1 é um comentário geral, sobre o capítulo ou (sem capítulo) sobre a obra.
CREATE TABLE IF NOT EXISTS beta_comentarios (id TEXT PRIMARY KEY, sala TEXT NOT NULL, versao INTEGER NOT NULL, leitor TEXT NOT NULL, cap TEXT NOT NULL DEFAULT '', capTitulo TEXT NOT NULL DEFAULT '', bloco INTEGER NOT NULL DEFAULT -1, ini INTEGER NOT NULL DEFAULT 0, blocoFim INTEGER NOT NULL DEFAULT -1, fim INTEGER NOT NULL DEFAULT 0, trecho TEXT NOT NULL DEFAULT '', categoria TEXT NOT NULL, texto TEXT NOT NULL, estado TEXT NOT NULL DEFAULT 'pendente', resposta TEXT NOT NULL DEFAULT '', respostaEm INTEGER NOT NULL DEFAULT 0, criadoEm INTEGER NOT NULL, alvo TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS beta_comentarios_sala ON beta_comentarios (sala, versao, cap);
CREATE INDEX IF NOT EXISTS beta_comentarios_leitor ON beta_comentarios (leitor);
CREATE TABLE IF NOT EXISTS beta_acessos (sala TEXT NOT NULL, leitor TEXT NOT NULL, tipo TEXT NOT NULL, aparelho TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS beta_acessos_sala ON beta_acessos (sala, em DESC);
-- A diagramação que o autor aprovou, congelada com a versão: a página do livro inteiro em beta_desenhos, cada parte em
-- beta_folhas e as figuras em beta_imagens (em pedaços, pelo limite de tamanho de uma linha; `id` é o SHA-256 da figura).
CREATE TABLE IF NOT EXISTS beta_desenhos (sala TEXT NOT NULL, versao INTEGER NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (sala, versao));
CREATE TABLE IF NOT EXISTS beta_folhas (sala TEXT NOT NULL, versao INTEGER NOT NULL, id TEXT NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (sala, versao, id));
CREATE TABLE IF NOT EXISTS beta_imagens (sala TEXT NOT NULL, id TEXT NOT NULL, parte INTEGER NOT NULL, dados TEXT NOT NULL, PRIMARY KEY (sala, id, parte));
-- O pulso da sala: sobe a cada mudança confirmada. As telas abertas esperam por ele em vez de recarregar tudo.
CREATE TABLE IF NOT EXISTS beta_pulsos (sala TEXT PRIMARY KEY, rev INTEGER NOT NULL);
-- O que aconteceu com cada comentário: edição, situação e resposta, na ordem.
CREATE TABLE IF NOT EXISTS beta_historico (sala TEXT NOT NULL, comentario TEXT NOT NULL, tipo TEXT NOT NULL, valor TEXT NOT NULL DEFAULT '', em INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS beta_historico_comentario ON beta_historico (comentario, em);
CREATE INDEX IF NOT EXISTS beta_historico_sala ON beta_historico (sala);
-- Avaliação da leitura. `cap` vazio é a obra inteira. A nota é da versão que a pessoa leu; o questionário guarda uma resposta
-- por leitor, que ele pode mudar enquanto o autor não o fechar. Depois da primeira resposta as perguntas não mudam mais.
CREATE TABLE IF NOT EXISTS beta_notas (sala TEXT NOT NULL, leitor TEXT NOT NULL, versao INTEGER NOT NULL, cap TEXT NOT NULL DEFAULT '', capTitulo TEXT NOT NULL DEFAULT '', nota INTEGER NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (sala, leitor, versao, cap));
CREATE INDEX IF NOT EXISTS beta_notas_leitor ON beta_notas (leitor);
CREATE TABLE IF NOT EXISTS beta_questionarios (id TEXT PRIMARY KEY, sala TEXT NOT NULL, cap TEXT NOT NULL DEFAULT '', capTitulo TEXT NOT NULL DEFAULT '', titulo TEXT NOT NULL, perguntas TEXT NOT NULL, aberto INTEGER NOT NULL DEFAULT 1, criadoEm INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS beta_questionarios_sala ON beta_questionarios (sala, criadoEm);
CREATE TABLE IF NOT EXISTS beta_respostas (questionario TEXT NOT NULL, leitor TEXT NOT NULL, sala TEXT NOT NULL, versao INTEGER NOT NULL, respostas TEXT NOT NULL, criadoEm INTEGER NOT NULL, em INTEGER NOT NULL, PRIMARY KEY (questionario, leitor));
CREATE INDEX IF NOT EXISTS beta_respostas_sala ON beta_respostas (sala);
CREATE INDEX IF NOT EXISTS beta_respostas_leitor ON beta_respostas (leitor);

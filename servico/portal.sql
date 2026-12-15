-- Banco do Portal do Escritor (Cloudflare D1). Aplicar com:
--   npx wrangler d1 execute entretramas-portal --remote --file servico/portal.sql --config servico/wrangler.toml
CREATE TABLE IF NOT EXISTS perfis (dono TEXT PRIMARY KEY, pseudonimo TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS trechos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL, livro TEXT NOT NULL DEFAULT '', capitulo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL);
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

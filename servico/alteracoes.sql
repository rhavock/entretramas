-- Mudanças de esquema que o portal.sql não sabe fazer: ele só cria o que ainda não existe, e nunca altera uma
-- tabela já de pé. Cada linha daqui vale uma vez só, no banco que já está em uso, e falha se for repetida:
--   npx wrangler d1 execute entretramas-portal --remote --command "<a linha>" --config servico/wrangler.toml
-- Em banco novo não é preciso nada: o portal.sql já cria as tabelas com estas colunas.

-- 2026-12-18 · a coleção da obra, ao lado da editora, no catálogo literário
ALTER TABLE cat_livros ADD COLUMN colecao TEXT NOT NULL DEFAULT '';

-- 2026-12-21 · favorito deixou de ser prateleira e virou marca própria (US do perfil literário, 6.2).
-- O que estava guardado como 'favorito' passa para a tabela nova e sai da estante: a marca se mantém,
-- e o status de leitura fica em branco, porque a prateleira antiga não dizia se o livro tinha sido lido.
INSERT OR IGNORE INTO cat_favoritos (dono, livro, obra, em) SELECT dono, livro, obra, em FROM cat_estante WHERE estado = 'favorito';
DELETE FROM cat_estante WHERE estado = 'favorito';

-- 2026-12-21 · o trecho publicado ganhou o que a estória do perfil literário pede (6.5): imagem de divulgação,
-- visibilidade, permissão de comentário, aviso de spoiler, fixar no topo, contagem de palavras e data de edição.
-- Uma linha de cada vez; o banco novo já nasce com elas, estas são para o que já existia.
ALTER TABLE trechos ADD COLUMN imagem TEXT NOT NULL DEFAULT '';
ALTER TABLE trechos ADD COLUMN visibilidade TEXT NOT NULL DEFAULT 'todos';
ALTER TABLE trechos ADD COLUMN comentar INTEGER NOT NULL DEFAULT 1;
ALTER TABLE trechos ADD COLUMN spoiler INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trechos ADD COLUMN fixado INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trechos ADD COLUMN palavras INTEGER NOT NULL DEFAULT 0;
ALTER TABLE trechos ADD COLUMN editadoEm INTEGER NOT NULL DEFAULT 0;

-- 2026-12-29 · o comentário da leitura beta diz se é de um trecho, de um parágrafo inteiro ou geral
ALTER TABLE beta_comentarios ADD COLUMN alvo TEXT NOT NULL DEFAULT '';

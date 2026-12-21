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

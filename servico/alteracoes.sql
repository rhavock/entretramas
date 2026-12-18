-- Mudanças de esquema que o portal.sql não sabe fazer: ele só cria o que ainda não existe, e nunca altera uma
-- tabela já de pé. Cada linha daqui vale uma vez só, no banco que já está em uso, e falha se for repetida:
--   npx wrangler d1 execute entretramas-portal --remote --command "<a linha>" --config servico/wrangler.toml
-- Em banco novo não é preciso nada: o portal.sql já cria as tabelas com estas colunas.

-- 2026-12-18 · a coleção da obra, ao lado da editora, no catálogo literário
ALTER TABLE cat_livros ADD COLUMN colecao TEXT NOT NULL DEFAULT '';

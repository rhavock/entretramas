-- Banco do Portal do Escritor (Cloudflare D1). Aplicar com:
--   npx wrangler d1 execute entretramas-portal --remote --file servico/portal.sql --config servico/wrangler.toml
CREATE TABLE IF NOT EXISTS perfis (dono TEXT PRIMARY KEY, pseudonimo TEXT NOT NULL DEFAULT '', bio TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS trechos (id TEXT PRIMARY KEY, dono TEXT NOT NULL, titulo TEXT NOT NULL, texto TEXT NOT NULL, livro TEXT NOT NULL DEFAULT '', capitulo TEXT NOT NULL DEFAULT '', criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS comentarios (id TEXT PRIMARY KEY, trecho TEXT NOT NULL, dono TEXT NOT NULL, texto TEXT NOT NULL, criadoEm INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS brilhos (trecho TEXT NOT NULL, dono TEXT NOT NULL, PRIMARY KEY (trecho, dono));
CREATE INDEX IF NOT EXISTS comentarios_trecho ON comentarios (trecho);

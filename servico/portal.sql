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

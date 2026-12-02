import { z } from 'zod'

// Este arquivo é compartilhado entre o app e o serviço da Strella (pasta servico/): não use APIs do navegador aqui.
const CHAVES = ['idade', 'cabelo', 'olhos', 'pele', 'porte', 'marcas', 'vestimenta'] as const

export const Esquema = z.object({
  genero: z.string().describe('Gênero literário provável, em poucas palavras. Vazio se não der para dizer.'),
  personagens: z.array(z.object({
    nome: z.string().describe('Nome principal, como aparece no texto.'),
    apelidos: z.array(z.string()).describe('Outros nomes, apelidos e títulos usados para o mesmo personagem.'),
    papel: z.string().describe('Papel na história: protagonista, antagonista, mentor, coadjuvante…'),
    descricao: z.string().describe('Quem é, em uma ou duas frases, só com o que o texto sustenta.'),
    tracos: z.array(z.object({
      chave: z.enum(CHAVES),
      valor: z.string().describe('A característica, curta. Ex.: "ruivos e longos".'),
      trecho: z.string().describe('Citação literal e curta do manuscrito que sustenta a característica.'),
    })).describe('Somente características físicas ditas no texto. Não invente nem deduza.'),
  })),
  lugares: z.array(z.object({ nome: z.string(), descricao: z.string() })),
  objetos: z.array(z.object({ nome: z.string(), descricao: z.string() })).describe('Objetos com importância narrativa, não adereços de passagem.'),
  relacoes: z.array(z.object({
    a: z.string().describe('Nome principal de um personagem da lista.'),
    b: z.string().describe('Nome principal de outro personagem da lista.'),
    rotulo: z.string().describe('Relação de A para B, curta. Ex.: "irmã de", "mentor de".'),
  })),
  cenas: z.array(z.object({
    titulo: z.string(),
    resumo: z.string().describe('O que acontece, em uma ou duas frases.'),
    virada: z.boolean().describe('Verdadeiro se for um ponto de virada do enredo.'),
    quando: z.string().describe('Marcação de tempo dada pelo texto, se houver. Vazio se não houver.'),
    capitulo: z.number().describe('Número do capítulo (como nos marcadores do manuscrito) em que a cena acontece.'),
    personagens: z.array(z.string()).describe('Nomes principais dos personagens presentes.'),
  })).describe('As cenas principais na ordem em que acontecem; de uma a quatro por capítulo.'),
})

export type Extracao = z.infer<typeof Esquema>

export const SISTEMA = `Você ajuda um autor de ficção a organizar o próprio livro no EntreTramas, uma oficina de escrita. A partir do manuscrito, você preenche as fichas do universo da história: personagens, lugares, objetos, relações e as cenas principais.

O autor vai revisar tudo antes de gravar, e depois vai confiar nessas fichas para manter a coerência enquanto escreve. Por isso, registre apenas o que está no texto. Uma ficha com campo vazio é útil; uma ficha com um detalhe inventado engana o autor mais tarde. Características físicas só entram quando o manuscrito as afirma, sempre com a citação literal que as sustenta, copiada exatamente como está escrita.

Quando o mesmo personagem aparece com nomes diferentes, reúna-os em uma ficha só, com os demais nomes como apelidos. Deixe de fora figurantes sem nome e sem papel na história. Escreva em português do Brasil, no registro do próprio autor.`


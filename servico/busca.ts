// O que as buscas de texto têm em comum: como o que se digita vira palavras, e como o banco compara sem acento.
// Sugestões, resultados e Explorar usam as mesmas palavras; se cada um as cortasse do seu jeito, a sugestão
// prometeria o que o Enter não encontra.

/** Sem acentos e em minúsculas. */
export const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

/** O LIKE lê `%` e `_` como curingas: digitados por alguém, são só caracteres. Vai sempre com ESCAPE '\'. */
export const escaparLike = (t: string) => t.replace(/[\\%_]/g, c => '\\' + c)

/**
 * As palavras do que foi digitado, na forma em que se procuram: sem acento, sem a pontuação das pontas (a vírgula de
 * "king, iluminado" não pertence a palavra nenhuma) e sem as de uma letra só. Quando nada sobra, vale o termo
 * inteiro, porque uma lista vazia de condições traria o acervo todo.
 */
export function palavrasDe(termo: string, teto = 6): string[] {
  const limpo = sem(termo).trim()
  const p = limpo.split(/\s+/).map(x => x.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, '')).filter(x => x.length > 1)
  return p.length ? [...new Set(p)].slice(0, teto) : limpo ? [limpo] : []
}

const COM_ACENTO = 'áàâãäéèêëíìîïóòôõöúùûüçñ'
/**
 * A mesma troca, feita pelo banco. O lower() do SQLite só conhece o alfabeto sem acento: "José" vira "josé", que não
 * casa com "jose", e "Ágata" nem minúscula fica. Os nomes de pessoas são guardados como foram escritos, então é
 * preciso tirar o acento aqui. Só entram letras desta lista fixa, nunca nada que alguém tenha digitado. As marcas
 * soltas no fim cobrem o nome colado de um sistema que separa a letra do acento.
 */
export function semAcentoSql(expr: string): string {
  let s = expr
  for (const c of COM_ACENTO + COM_ACENTO.toUpperCase()) s = `replace(${s},'${c}','${sem(c)}')`
  for (const m of [0x300, 0x301, 0x302, 0x303, 0x308, 0x327]) s = `replace(${s},char(${m}),'')`
  return `lower(${s})`
}

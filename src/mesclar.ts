// Juntar extrações de trechos diferentes do mesmo livro em uma só.
// Usado nos dois lados: no navegador (leitura por trechos com um modelo local) e no serviço da Strella,
// que divide o livro grande em trechos e os lê ao mesmo tempo.
import type { Extracao } from './esquema'

/** Sem acento, sem maiúscula, sem pontuação: "Glória" e "Gloria" são a mesma pessoa. */
const semAcento = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[.,;:'"()]/g, ' ').replace(/\s+/g, ' ').trim()

export const igual = (a: string, b: string) => semAcento(a) === semAcento(b)

// tratamentos e palavrinhas de ligação não distinguem ninguém: "Casa de Pádua" e "Casa do Pádua",
// "Igreja de S. Antônio" e "Igreja de Santo Antônio", "D. Glória" e "Glória" são o mesmo item.
const VAZIAS = new Set(['de', 'do', 'da', 'dos', 'das', 'e', 'd', 'dom', 'dona', 'sr', 'sra', 'srta', 's', 'sao', 'santo', 'santa'])
const palavras = (s: string) => semAcento(s).split(' ').filter(p => p && !VAZIAS.has(p))

/** Mesmo nome, ou um deles é só a primeira palavra do outro ("Helena" e "Helena Duarte"). */
export function mesmoNome(a: string, b: string) {
  const x = palavras(a), y = palavras(b)
  if (!x.length || !y.length) return semAcento(a) === semAcento(b)
  if (x.join(' ') === y.join(' ')) return true
  const [curto, longo] = x.length < y.length ? [x, y] : [y, x]
  return curto.length === 1 && curto[0].length > 2 && longo.length > 1 && longo[0] === curto[0]
}

/** Uma extração só a partir das de cada trecho: quem aparece em mais de um trecho entra uma vez, com o que cada um soube. */
export function mesclar(partes: Extracao[]): Extracao {
  const r: Extracao = { genero: partes.find(p => p.genero)?.genero ?? '', personagens: [], lugares: [], objetos: [], relacoes: [], cenas: [] }
  for (const p of partes) {
    for (const x of p.personagens) {
      const nomes = [x.nome, ...x.apelidos]
      const ja = r.personagens.find(y => [y.nome, ...y.apelidos].some(a => nomes.some(b => mesmoNome(a, b))))
      if (!ja) { r.personagens.push(structuredClone(x)); continue }
      // fica como nome principal o mais completo; os demais viram apelidos
      if (mesmoNome(ja.nome, x.nome) && x.nome.length > ja.nome.length) { ja.apelidos.push(ja.nome); ja.nome = x.nome }
      for (const a of nomes) if (![ja.nome, ...ja.apelidos].some(b => igual(a, b))) ja.apelidos.push(a)
      if (!ja.descricao) ja.descricao = x.descricao
      if (!ja.papel) ja.papel = x.papel
      for (const c of ['ocupacao', 'personalidade', 'objetivo', 'origem'] as const) if (!ja[c] && x[c]) ja[c] = x[c]
      for (const t of x.tracos) if (!ja.tracos.some(z => z.chave === t.chave)) ja.tracos.push(t)
    }
    for (const grupo of ['lugares', 'objetos'] as const) for (const x of p[grupo]) {
      const ja = r[grupo].find(y => mesmoNome(y.nome, x.nome))
      if (!ja) r[grupo].push(structuredClone(x) as never)
      else { if (x.nome.length > ja.nome.length) ja.nome = x.nome; if (!ja.descricao) ja.descricao = x.descricao }
    }
    // o mesmo par pode ter vínculos de naturezas diferentes; o que se repete é o mesmo par com a mesma natureza
    for (const x of p.relacoes) if (!r.relacoes.some(y => y.tipo === x.tipo && ((igual(y.a, x.a) && igual(y.b, x.b)) || (igual(y.a, x.b) && igual(y.b, x.a))))) r.relacoes.push(x)
    r.cenas.push(...p.cenas)
  }
  return r
}

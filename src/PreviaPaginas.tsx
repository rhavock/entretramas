// A prévia de duas páginas com o texto do autor, desenhada pelo mesmo motor do PDF: serve aos estilos e à ilustração de abertura.
import { useEffect, useRef, useState } from 'react'
import { desenharPagina, medirLivro } from './medir'
import { geoDe, numeroCap, paginaDe } from './pagina'
import type { Capitulo, Livro } from './types'

/** Texto de mostra, escrito para isto: aparece, com aviso, quando o livro ainda não tem o que mostrar. */
export const MOSTRA: Capitulo = { id: 'mostra', titulo: 'A casa da ladeira', html: ['A chuva começou antes do anoitecer e, quando a última lamparina da rua se apagou, já não havia quem jurasse ter visto o homem subir a ladeira.', '— Ele vem todo ano — disse a velha, sem tirar os olhos da janela. — Sempre na mesma noite.', 'O menino encostou a testa no vidro. Lá fora, só o barulho da água descendo entre as pedras e, muito longe, um cão que latia para ninguém.', '— E o que ele quer?', 'Ela demorou a responder. Juntou as linhas do bordado, guardou a tesoura na caixa e fechou a tampa com cuidado, como quem encerra uma conversa antiga.'].concat(Array.from({ length: 4 }, () => 'Na manhã seguinte, a porta da casa vazia estava aberta. Havia marcas de barro no assoalho, uma cadeira voltada para o jardim e, sobre a mesa, uma chave que ninguém da família reconheceu.')).map(t => `<p>${t}</p>`).join('') }
export const temTexto = (c: Capitulo) => !c.avulsa && c.html.replace(/<[^>]*>/g, '').trim().length > 40

/** A abertura e a página seguinte do capítulo, desenhadas pelo mesmo motor do PDF. */
async function duasPaginas(livro: Livro, cap: Capitulo, vivo: () => boolean) {
  const pg = paginaDe(livro), so: Livro = { ...livro, pagina: { ...pg, num: { ...pg.num, ocultas: 0, semNumero: undefined } }, capitulos: [livro.capitulos.find(c => c.id === cap.id) ?? cap] }
  const m = await medirLivro(so, vivo)
  if (!m || !vivo()) return null
  m.caps[0].numero = cap.id === 'mostra' ? 1 : numeroCap(livro, cap.id)
  return { folhas: [1, 2].filter(p => p <= m.total).map(p => desenharPagina(so, m, p, false)), larg: geoDe(pg).W }
}
export function Folhas({ titulo, livro, cap }: { titulo: string; livro: Livro; cap: Capitulo }) {
  const alvo = useRef<HTMLDivElement>(null)
  const [erro, setErro] = useState(''), [vez, setVez] = useState(0), chave = JSON.stringify(livro.pagina)
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => {
      setErro('')
      duasPaginas(livro, cap, () => vivo).then(r => {
        const el = alvo.current
        if (!r || !el) return
        const larg = el.parentElement!.clientWidth - 8, k = Math.min(0.75, larg < 420 ? larg * 0.9 / r.larg : larg / (r.larg * 2 + 8)) // na tela estreita, uma página por vez e a outra ao deslizar
        el.style.setProperty('zoom', String(k))
        el.replaceChildren(...r.folhas)
      }).catch(e => { if (vivo) setErro((e as Error).message || 'A prévia não pôde ser desenhada.') })
    }, 120)
    return () => { vivo = false; clearTimeout(t) }
  }, [chave, livro.capitulos, cap, vez])
  return (
    <figure className="estilos-par">
      <figcaption>{titulo}</figcaption>
      {erro ? <p className="aviso" role="alert">{erro} <button onClick={() => setVez(v => v + 1)}>Tentar de novo</button></p> : <div className="estilos-folhas" ref={alvo} />}
    </figure>
  )
}

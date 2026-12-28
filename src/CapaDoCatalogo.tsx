import { useEffect, useState, type ReactNode } from 'react'
import { identidade, STRELLA } from './extracao'

/**
 * A capa que o autor enviou não tem endereço: o livro guarda só uma marca, e a imagem é pedida ao serviço quando
 * aparece na tela. Toda tela que mostra livro do catálogo passa por aqui, para nenhuma tratar a marca como endereço.
 */
export const CAPA_PROPRIA = 'propria'
const ehPropria = (capa: string) => capa === CAPA_PROPRIA || capa.startsWith(CAPA_PROPRIA + ':')

/** As imagens já pedidas nesta visita: a mesma capa aparece no perfil, na busca e no ranking, e vem uma vez só. */
const guardadas = new Map<string, Promise<string>>()
function buscar(livro: string) {
  let p = guardadas.get(livro)
  if (!p) {
    p = fetch(`${STRELLA}/catalogo/capa`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify({ livro }) })
      .then(async r => { if (!r.ok) throw new Error('sem capa'); return String((await r.json()).dados ?? '') })
    p.catch(() => guardadas.delete(livro)) // sem rede agora não é sem capa para sempre
    if (guardadas.size > 80) guardadas.delete(guardadas.keys().next().value!)
    guardadas.set(livro, p)
  }
  return p
}

/** O endereço de uma capa do catálogo. A marca pode trazer junto a edição de que veio ("propria:<id>"). */
export function useCapa(capa: string, livro = '', versao = 0): { src: string; falhou: boolean; aoFalhar(): void } {
  const propria = ehPropria(capa), id = propria ? capa.slice(CAPA_PROPRIA.length + 1) || livro : ''
  const chave = [capa, livro, versao].join('|')
  const [achada, setAchada] = useState({ chave: '', src: '', falhou: false })
  useEffect(() => {
    if (!propria) return
    if (versao) guardadas.delete(id) // a capa acabou de ser trocada: a de antes não serve mais
    let vivo = true
    const fim = (src: string) => { if (vivo) setAchada({ chave, src, falhou: !src }) }
    if (id) buscar(id).then(fim, () => fim('')); else fim('')
    return () => { vivo = false }
  }, [chave])
  const minha = achada.chave === chave
  return { src: propria ? (minha ? achada.src : '') : capa, falhou: !capa || (minha && achada.falhou), aoFalhar: () => setAchada({ chave, src: '', falhou: true }) }
}

/** Uma capa pequena, com o que mostrar no lugar quando não há imagem. */
export function CapaPequena({ capa, livro, classe, semCapa }: { capa: string; livro?: string; classe?: string; semCapa: ReactNode }) {
  const { src, falhou, aoFalhar } = useCapa(capa, livro)
  return src && !falhou ? <img src={src} alt="" className={classe} loading="lazy" onError={aoFalhar} /> : <>{semCapa}</>
}

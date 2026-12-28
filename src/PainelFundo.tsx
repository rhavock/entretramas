import { useEffect, useMemo, useState } from 'react'
import { capaDe } from './capa'
import { amostra, ehEnfeite, parDoFundo, TEXTURAS } from './fundoCapa'
import type { Capa, DegradeCapa, Livro, TexturaCapa } from './types'

const TIPOS = [[undefined, 'Lisa'], ['reto', 'Degradê reto'], ['redondo', 'Degradê redondo']] as const

/** As duas cores de um degradê e o jeito como uma vira a outra; serve ao fundo da capa e às formas. */
export function CamposDegrade({ de, valor, rotulo, mudar }: { de: string; valor?: DegradeCapa; rotulo: string; mudar(d: DegradeCapa | undefined, de?: string): void }) {
  const por = (p: Partial<DegradeCapa>) => valor && mudar({ ...valor, ...p })
  return (
    <>
      <div className="capa-modelos" role="radiogroup" aria-label={rotulo}>
        {TIPOS.map(([t, nome]) => <button key={nome} role="radio" aria-checked={valor?.tipo === t} className={valor?.tipo === t ? 'ativo' : ''} onClick={() => mudar(t && { ...(valor ?? { cor: parDoFundo(de) }), tipo: t })}>{nome}</button>)}
      </div>
      {valor && (
        <div className="capa-linha">
          <label>Vai até<input type="color" value={valor.cor} onChange={e => por({ cor: e.target.value })} /></label>
          {valor.tipo === 'reto' && <label className="cresce">Direção ({valor.giro ?? 0}°)<input type="range" min={0} max={355} step={5} value={valor.giro ?? 0} onChange={e => por({ giro: Number(e.target.value) })} /></label>}
          <label className="cresce">Encontro das cores ({valor.meio ?? 50}%)<input type="range" min={10} max={90} step={5} value={valor.meio ?? 50} onChange={e => por({ meio: Number(e.target.value) })} /></label>
          <button onClick={() => mudar({ ...valor, cor: de }, valor.cor)} title="Troca a cor de saída pela de chegada">Inverter</button>
        </div>
      )}
    </>
  )
}

/** Degradê e textura do fundo da capa. */
export default function PainelFundo({ livro, coberto, mudar }: { livro: Livro; /** a arte tapa o fundo da frente */ coberto: boolean; mudar(p: Partial<Capa>): void }) {
  const c = capaDe(livro), x = c.textura
  const [pronta, setPronta] = useState(false)
  useEffect(() => { setPronta(true) }, [])
  // a força entra na amostra da textura escolhida; as outras mostram o desenho original
  const amostras = useMemo(() => (pronta ? TEXTURAS.map(t => amostra(c, t.id)) : []), [pronta, c.fundo, c.destaque, JSON.stringify(x)])
  const por = (p: Partial<TexturaCapa>) => x && mudar({ textura: { ...x, ...p } })
  return (
    <div className="capa-fundo" data-novo="capa-fundo">
      <h4>Cor do fundo</h4>
      <CamposDegrade de={c.fundo} valor={c.degrade} rotulo="Cor do fundo" mudar={(d, de) => mudar({ degrade: d, ...(de ? { fundo: de } : {}) })} />
      {c.degrade && <label className="check" title="Desligado, a capa, a lombada e a contracapa têm cada uma o seu degradê"><input type="checkbox" checked={!!c.degrade.aberta} onChange={e => mudar({ degrade: { ...c.degrade!, aberta: e.target.checked || undefined } })} /> Um degradê só, atravessando a capa aberta</label>}
      <h4>Textura</h4>
      <div className="capa-texturas" role="radiogroup" aria-label="Textura do fundo">
        <button role="radio" aria-checked={!x} className={!x ? 'ativo' : ''} onClick={() => mudar({ textura: undefined })}><i style={{ background: c.fundo }} />Nenhuma</button>
        {TEXTURAS.map((t, i) => <button key={t.id} role="radio" aria-checked={x?.id === t.id} className={x?.id === t.id ? 'ativo' : ''} onClick={() => mudar({ textura: { ...x, id: t.id } })}><i style={{ background: amostras[i] ? `url(${amostras[i]}) center / cover` : c.fundo }} />{t.nome}</button>)}
      </div>
      {x && (
        <>
          <div className="capa-linha">
            <label className="cresce">Força ({x.forca ?? 50}%)<input type="range" min={5} max={100} step={5} value={x.forca ?? 50} onChange={e => por({ forca: Number(e.target.value) })} /></label>
            <label className="cresce">Tamanho ({x.tamanho ?? 100}%)<input type="range" min={50} max={300} step={10} value={x.tamanho ?? 100} onChange={e => por({ tamanho: Number(e.target.value) })} /></label>
            {ehEnfeite(x.id) && <label>Cor<input type="color" value={x.cor ?? c.destaque} onChange={e => por({ cor: e.target.value })} /></label>}
            {ehEnfeite(x.id) && x.cor && <button className="link" onClick={() => por({ cor: undefined })}>Usar a de destaque</button>}
          </div>
          {c.imagemId && c.artePronta === 'nao' && <label className="check"><input type="checkbox" checked={!!x.naArte} onChange={e => por({ naArte: e.target.checked || undefined })} /> Passar a textura também por cima da arte</label>}
        </>
      )}
      {coberto && (c.degrade || (x && !x.naArte)) && <p className="dica">Na frente, a arte cobre o fundo: o degradê e a textura aparecem na lombada, na contracapa e onde a arte não chega.</p>}
    </div>
  )
}

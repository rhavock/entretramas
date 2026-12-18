import { META_DIA_PADRAO, meioDia, ritmoDe } from './ritmoRegras'
import { palavrasLivro, useApp } from './store'

const num = (v: number) => Math.round(v).toLocaleString('pt-BR')
const dias = (n: number) => (n === 1 ? '1 dia seguido' : `${num(n)} dias seguidos`)
const useRitmo = () => { const livros = useApp(s => s.livros), meta = useApp(s => s.config.metaDia) ?? META_DIA_PADRAO; return { livros, r: ritmoDe(livros, meta) } }

/** Anel com o quanto da meta do dia já foi escrito. */
function Anel({ feito, meta, tam = 96 }: { feito: number; meta: number; tam?: number }) {
  const raio = 42, volta = 2 * Math.PI * raio, parte = Math.min(1, meta ? feito / meta : 0)
  return (
    <svg className={'anel-meta' + (parte >= 1 ? ' batida' : '')} width={tam} height={tam} viewBox="0 0 100 100" role="img" aria-label={`${num(feito)} de ${num(meta)} palavras hoje`}>
      <circle cx="50" cy="50" r={raio} className="trilha" />
      <circle cx="50" cy="50" r={raio} className="feito" strokeDasharray={`${volta * parte} ${volta}`} transform="rotate(-90 50 50)" />
      <text x="50" y="49" textAnchor="middle" className="valor">{num(feito)}</text>
      <text x="50" y="64" textAnchor="middle" className="de">de {num(meta)}</text>
    </svg>
  )
}

/** O ritmo de escrita em Minhas conquistas: meta do dia, sequência, gráfico dos últimos 30 dias e a meta de cada livro. */
export function BlocoRitmo({ abrirLivro }: { abrirLivro(id: string): void }) {
  const { livros, r } = useRitmo(), setConfig = useApp(s => s.setConfig)
  const teto = Math.max(r.meta, r.melhorDia, 1)
  const comMeta = [...livros].sort((a, b) => b.atualizadoEm - a.atualizadoEm).slice(0, 6)
  return (
    <div className="bloco ritmo">
      <div className="secao-topo">
        <h3>Ritmo de escrita</h3>
        <label className="meta-dia">Meta do dia <input type="number" min={50} max={20000} step={50} value={r.meta} onChange={e => setConfig({ metaDia: Math.min(20000, Math.max(1, Math.round(+e.target.value || 0))) })} /> palavras</label>
      </div>
      <div className="ritmo-corpo">
        <div className="ritmo-hoje">
          <Anel feito={r.hoje} meta={r.meta} />
          <div>
            <strong>{r.bateu ? 'Meta de hoje batida' : r.hoje ? `Faltam ${num(r.meta - r.hoje)} palavras hoje` : 'Você ainda não escreveu hoje'}</strong>
            <span>{r.sequencia ? `Escrevendo há ${dias(r.sequencia)}` : 'Escreva hoje para começar uma sequência'}{r.sequenciaMeta > 1 ? ` · meta batida há ${dias(r.sequenciaMeta)}` : ''}</span>
            <small>{num(r.semana)} palavras nos últimos 7 dias{r.recorde > 1 ? ` · maior sequência: ${num(r.recorde)} dias` : ''}</small>
          </div>
        </div>
        <div className="ritmo-grafico">
          <div className="diario" role="img" aria-label="Palavras escritas em cada um dos últimos 30 dias, em todos os livros">
            <i className="linha-meta" style={{ bottom: (r.meta / teto) * 100 + '%' }} aria-hidden="true" />
            {r.dias.map((d, i) => <span key={d.dia} className={'dia' + (i === r.dias.length - 1 ? ' hoje' : '')} title={`${new Date(meioDia(d.dia)).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}: ${num(d.palavras)} palavras`}><i className={d.palavras >= r.meta ? 'batida' : ''} style={{ height: Math.max(d.palavras ? 3 : 0, (d.palavras / teto) * 100) + '%' }} /></span>)}
          </div>
          <small>Últimos 30 dias, hoje à direita, somando todos os livros. A linha tracejada é a meta do dia; as barras douradas são os dias em que ela foi batida.</small>
        </div>
      </div>
      {comMeta.length > 0 && <ul className="metas-livros">
        {comMeta.map(l => { const t = palavrasLivro(l), p = Math.min(100, l.meta ? (t / l.meta) * 100 : 0); return (
          <li key={l.id}><button className="link" onClick={() => abrirLivro(l.id)} title="Abrir o Norte deste livro para mudar a meta e o prazo">{l.titulo}</button><div className="trilho" role="progressbar" aria-label={`Meta de ${l.titulo}`} aria-valuemin={0} aria-valuemax={l.meta} aria-valuenow={Math.min(t, l.meta)}><i style={{ width: p + '%' }} /></div><span>{num(t)} de {num(l.meta)} · {Math.floor(p)}%</span></li>) })}
      </ul>}
      <p className="dica">Contam as palavras que você escreve aqui, em qualquer livro, a partir do momento em que o livro é editado no dia. Importar um arquivo não conta como escrita do dia. A meta e o prazo de cada livro ficam na aba Norte.</p>
    </div>
  )
}

/** Versão curta, para a estante e para a barra do livro: quanto da meta do dia já foi e a sequência. */
/** O alvo da meta do dia (RF06), no mesmo traço fino dos outros ícones do painel da estante. */
const IconeAlvo = () => (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.6} strokeLinecap="round">
    <circle cx="12" cy="12" r="8" /><circle cx="12" cy="12" r="3.4" /><path d="M12 1.8v2.6M12 19.6v2.6M1.8 12h2.6M19.6 12h2.6" />
  </svg>
)

export function RitmoCurto({ abrir, barra, painel }: { abrir?(): void; barra?: boolean; painel?: boolean }) {
  const { r } = useRitmo()
  const feito = Math.min(100, (r.hoje / r.meta) * 100) + '%'
  // no painel da estante a meta é um cartão: o alvo, o nome, os números e a barra, na mesma linha
  if (painel) return (
    <button className={'ritmo-curto meta-hoje' + (r.bateu ? ' batida' : '')} onClick={abrir} title="Abrir o ritmo de escrita em Minhas conquistas">
      <span className="cartao-marca"><IconeAlvo /></span>
      <span className="cartao-nome">Meta de hoje</span>
      <strong className="cartao-numeros">{num(r.hoje)} / {num(r.meta)} palavras</strong>
      <i className="trilho"><i style={{ width: feito }} /></i>
      {r.sequencia > 0 && <span className="seq">{dias(r.sequencia)}</span>}
    </button>
  )
  const texto = <><i className="trilho"><i style={{ width: feito }} /></i><span><strong>Hoje: {num(r.hoje)}</strong> de {num(r.meta)} palavras{r.bateu ? ' · meta batida' : ''}</span>{r.sequencia > 0 && <span className="seq">{dias(r.sequencia)}</span>}</>
  return abrir ? <button className={'ritmo-curto' + (r.bateu ? ' batida' : '')} onClick={abrir} title="Abrir o ritmo de escrita em Minhas conquistas">{texto}</button> : <span className={'ritmo-curto' + (barra ? ' na-barra' : '') + (r.bateu ? ' batida' : '')} title={`Meta do dia: ${num(r.hoje)} de ${num(r.meta)} palavras`}>{texto}</span>
}

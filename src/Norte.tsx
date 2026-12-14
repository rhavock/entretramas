import type { Livro } from './types'
import { diaDe, palavrasLivro, useApp } from './store'

const DIA = 86_400_000
const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']
const n = (v: number) => Math.round(v).toLocaleString('pt-BR')
const meioDia = (dia: string) => new Date(dia + 'T12:00:00').getTime()
const porExtenso = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: 'numeric', month: 'long', year: 'numeric' })

/** Cronograma Norte: meta, prazo e ritmo, com o diário do que foi escrito a cada dia. */
export default function Norte({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const { editarLivro } = useApp()
  const total = palavrasLivro(livro), faltam = Math.max(0, livro.meta - total)
  const norte = livro.norte ?? { prazo: '', dias: [0, 1, 2, 3, 4, 5, 6] }
  const mudar = (p: Partial<typeof norte>) => editarLivro(livro.id, l => { l.norte = { ...norte, ...p } })
  const hoje = diaDe(), diario = livro.diario ?? {}
  const escritas = (dia: string) => { const d = diario[dia]; return d ? d[1] - d[0] : 0 }

  // dias de escrita de hoje até o prazo, contando só os dias da semana marcados
  let restantes = 0
  const fim = norte.prazo ? meioDia(norte.prazo) : 0
  if (fim) for (let t = meioDia(hoje); t <= fim && restantes < 5000; t += DIA) if (norte.dias.includes(new Date(t).getDay())) restantes++
  const vencido = !!fim && fim < meioDia(hoje)
  // o que foi escrito hoje não entra no "faltam" do dia: a cota de hoje é calculada sobre o começo do dia
  const cota = restantes ? Math.ceil((faltam + Math.max(0, escritas(hoje))) / restantes) : 0

  const ultimos = Array.from({ length: 30 }, (_, i) => diaDe(meioDia(hoje) - (29 - i) * DIA))
  const maior = Math.max(1, cota, ...ultimos.map(d => Math.abs(escritas(d))))
  const produtivos = ultimos.slice(-14).map(escritas).filter(v => v > 0)
  const media = produtivos.length ? produtivos.reduce((a, b) => a + b, 0) / produtivos.length : 0
  let sequencia = 0
  for (let t = meioDia(hoje); ; t -= DIA) { const v = escritas(diaDe(t)); if (v > 0) sequencia++; else if (t !== meioDia(hoje)) break; if (sequencia > 3650) break }
  // previsão: no ritmo médio dos dias em que escreveu, avançando só pelos dias marcados
  let previsao = 0
  if (media > 0 && faltam > 0 && norte.dias.length) { let resto = faltam; for (let t = meioDia(hoje) + DIA, i = 0; i < 5000; t += DIA, i++) if (norte.dias.includes(new Date(t).getDay())) { resto -= media; if (resto <= 0) { previsao = t; break } } }

  return (
    <div className="conteudo solto estreito norte">
      <h2>Norte</h2>
      <p className="sub">O cronograma do livro: aonde você quer chegar, até quando, e quanto escrever por dia para chegar lá.</p>
      <section className="bloco">
        <div className="tres">
          <label>Meta do livro (palavras)<input type="number" min={1000} step={1000} value={livro.meta} disabled={!editavel} onChange={e => editarLivro(livro.id, l => { l.meta = Math.max(1, Math.round(+e.target.value || 0)) })} /></label>
          <label>Prazo para terminar<input type="date" value={norte.prazo} min={hoje} disabled={!editavel} onChange={e => mudar({ prazo: e.target.value })} /></label>
          <div className="rotulo">Dias em que você escreve
            <div className="dias-semana">{SEMANA.map((d, i) => <button key={d} type="button" disabled={!editavel} aria-pressed={norte.dias.includes(i)} className={norte.dias.includes(i) ? 'ativo' : ''} onClick={() => mudar({ dias: norte.dias.includes(i) ? norte.dias.filter(x => x !== i) : [...norte.dias, i].sort() })}>{d}</button>)}</div>
          </div>
        </div>
        <div className="progresso grande" title={`${n(total)} de ${n(livro.meta)} palavras`}><i style={{ width: Math.min(100, (total / livro.meta) * 100) + '%' }} /></div>
        <p><strong>{n(total)}</strong> de {n(livro.meta)} palavras ({Math.min(100, Math.floor((total / livro.meta) * 100))}%). {faltam ? `Faltam ${n(faltam)}.` : 'Meta alcançada.'}</p>
      </section>

      <section className="bloco">
        <h3>Hoje</h3>
        {!faltam ? <p>O livro já chegou à meta. Se quiser ir além, aumente a meta acima.</p>
          : !norte.prazo ? <p className="dica">Escolha um prazo para ver quantas palavras escrever por dia.</p>
          : vencido ? <div className="aviso">O prazo passou em {porExtenso(fim)}. Escolha uma nova data para recalcular o ritmo.</div>
          : !restantes ? <div className="aviso">Não há nenhum dia de escrita marcado entre hoje e o prazo.</div>
          : (
            <>
              <div className="progresso grande"><i style={{ width: Math.min(100, (Math.max(0, escritas(hoje)) / cota) * 100) + '%' }} /></div>
              <p><strong>{n(Math.max(0, escritas(hoje)))}</strong> de {n(cota)} palavras hoje{escritas(hoje) >= cota ? ' — cota do dia cumprida.' : '.'}</p>
              <p className="dica">{restantes} {restantes === 1 ? 'dia de escrita' : 'dias de escrita'} até {porExtenso(fim)}. Para chegar lá, {n(cota)} palavras por dia de escrita.{!norte.dias.includes(new Date().getDay()) && ' Hoje não é um dos seus dias de escrita.'}</p>
            </>
          )}
        {previsao > 0 && <p className="dica">No seu ritmo recente (média de {n(media)} palavras nos dias em que escreveu), o livro chega à meta por volta de {porExtenso(previsao)}{fim && !vencido ? (previsao <= fim ? ', dentro do prazo.' : ', depois do prazo.') : '.'}</p>}
      </section>

      <section className="bloco">
        <h3>Diário de escrita</h3>
        <div className="diario" role="img" aria-label="Palavras escritas em cada um dos últimos 30 dias">
          {ultimos.map(d => { const v = escritas(d); return <span key={d} className={'dia' + (d === hoje ? ' hoje' : '')} title={`${new Date(meioDia(d)).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })}: ${v > 0 ? '+' : ''}${n(v)} palavras`}><i className={v < 0 ? 'menos' : ''} style={{ height: Math.max(v ? 3 : 0, (Math.abs(v) / maior) * 100) + '%' }} /></span> })}
        </div>
        <p className="dica">Últimos 30 dias, hoje à direita. {sequencia > 1 ? `Você está escrevendo neste livro há ${sequencia} dias seguidos. ` : ''}{Object.keys(diario).length ? 'Barras claras são dias em que o texto encolheu (cortes também são trabalho).' : 'O diário começa a ser anotado a partir da primeira edição que você fizer neste livro.'}</p>
      </section>
    </div>
  )
}

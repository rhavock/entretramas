import { useEffect, useState } from 'react'
import { useApp } from './store'
import type { Livro } from './types'
import { CICLO, contagem, ESPECIAIS, nomeConquista, PALAVRAS_PAGINA, PENAS, penScore, proxima, type TipoPena } from './penasRegras'
import { carregarPenas, finalizarLivro, palavrasDoLivro, tocarConquista, usePenas, validarLivro, type Resultado } from './penas'
import { avisar, confirmar, Progresso } from './ui'
import { data } from './planos'
import { strellaPronta } from './extracao'

const num = (n: number) => n.toLocaleString('pt-BR')

/** A pena, símbolo do Entretramas, na cor da conquista. */
export function Pena({ tipo, tam = 44, apagada }: { tipo?: TipoPena; tam?: number; apagada?: boolean }) {
  const cor = apagada ? '#b9b2a6' : PENAS.find(p => p.tipo === tipo)?.cor ?? '#7a4b12'
  return (
    <svg className="pena" width={tam} height={tam} viewBox="0 0 48 48" aria-hidden="true">
      <circle cx="24" cy="24" r="23" fill={cor} opacity=".16" />
      <path d="M36 9c1.5 9-2 17-9 21-4 2.3-8 2.5-11 5l-3 4c1-9 4-17 10-23 4-4 8-6 13-7z" fill={cor} stroke="rgba(0,0,0,.25)" strokeWidth=".8" />
      <path d="M11 40 34 12M19 30h8M22 26l1-7" fill="none" stroke="#fff" strokeWidth="1.6" strokeLinecap="round" opacity=".85" />
      {tipo === 'diamante' && !apagada && <path d="M9 9l1.5 4 4 1.5-4 1.5L9 20l-1.5-4-4-1.5 4-1.5z" fill={cor} />}
    </svg>
  )
}

/** O aviso de conquista desbloqueada: aparece sobre qualquer tela, um por vez. */
export function AvisoConquista() {
  const id = usePenas(s => s.fila[0]), tirar = usePenas(s => s.tirar)
  const som = useApp(s => s.config.somConquistas !== false)
  useEffect(() => {
    if (!id) return
    if (som) tocarConquista()
    const t = setTimeout(tirar, 6000)
    return () => clearTimeout(t)
  }, [id, som, tirar])
  if (!id) return null
  const c = nomeConquista(id)
  return (
    <div className="aviso-conquista" role="status" aria-live="polite">
      <Pena tipo={c.tipo} tam={56} />
      <div>
        <small>Conquista desbloqueada</small>
        <strong>{c.nome}</strong>
        <span>{c.detalhe}{c.pontos > 0 && ` +${num(c.pontos)} PenScore`}</span>
      </div>
      <button className="link" onClick={tirar} aria-label="Fechar o aviso">Fechar</button>
    </div>
  )
}

export default function Conquistas({ irConta }: { irConta(): void }) {
  const conta = useApp(s => s.sub.conta), livros = useApp(s => s.livros), config = useApp(s => s.config), setConfig = useApp(s => s.setConfig)
  const { estado, erro } = usePenas()
  const [andando, setAndando] = useState<{ id: string; fracao: number } | null>(null)
  const [ultimo, setUltimo] = useState<{ titulo: string; r: Resultado } | null>(null)
  const [falha, setFalha] = useState('')
  useEffect(() => { if (conta) void carregarPenas() }, [conta])

  if (!conta) return (
    <section className="pagina conquistas">
      <h1>Minhas conquistas</h1>
      <div className="bloco">
        <p>As penas ficam guardadas na sua conta, para valerem em qualquer aparelho. <button className="link" onClick={irConta}>Entre ou crie sua conta</button> para começar a acumular.</p>
        <TabelaPenas />
      </div>
    </section>
  )

  async function validar(l: Livro) {
    setFalha(''); setUltimo(null)
    if (!(await strellaPronta())) return void avisar('A Strella está desligada ou indisponível agora. A validação das páginas depende dela.')
    if (!config.penasAutorizada) {
      if (!(await confirmar('Para validar as páginas, o texto dos capítulos deste livro é enviado ao serviço do Entretramas e à Strella (IA do Google Gemini), que só confere se ele é texto de verdade. O texto não fica guardado: o serviço mantém apenas uma marca de cada parágrafo, para não contar o mesmo conteúdo duas vezes. Enviar?', 'Enviar e validar', false))) return
      setConfig({ penasAutorizada: true })
    }
    setAndando({ id: l.id, fracao: 0 })
    try { setUltimo({ titulo: l.titulo, r: await validarLivro(l, f => setAndando({ id: l.id, fracao: f })) }) } catch (e) { setFalha((e as Error).message) }
    setAndando(null)
  }
  async function finalizar(l: Livro) {
    if (!(await confirmar(`Marcar "${l.titulo}" como manuscrito finalizado? A marca vale para as conquistas e não pode ser desfeita. O livro continua editável.`, 'Marcar como finalizado', false))) return
    setFalha('')
    try { await finalizarLivro(l) } catch (e) { setFalha((e as Error).message) }
  }

  const paginas = estado?.paginas ?? 0
  const c = contagem(paginas), prox = proxima(paginas)
  const datas = new Map(estado?.conquistas.map(x => [x.id, x.em]))
  const doLivro = new Map(estado?.livros.map(x => [x.livro, x]))
  return (
    <section className="pagina conquistas">
      <h1>Minhas conquistas</h1>
      {(erro || falha) && <div className="aviso erro">{falha || erro}</div>}
      <div className="bloco placar">
        <div><small>PenScore</small><strong>{num(penScore(paginas))}</strong></div>
        <div><small>Páginas validadas</small><strong>{num(paginas)}</strong></div>
        <div><small>Dias seguidos</small><strong>{estado?.seguidos ?? 0}</strong></div>
        <div className="rumo">
          <b>Próxima conquista{prox.inedita ? ' inédita' : ''}: {prox.pena.nome.replace('Pena de ', '')}</b>
          <div className="trilho" role="progressbar" aria-valuemin={0} aria-valuemax={prox.pena.paginas} aria-valuenow={prox.feitas}><i style={{ width: `${(prox.feitas / prox.pena.paginas) * 100}%`, background: prox.pena.cor }} /></div>
          <small>{num(prox.feitas)} de {num(prox.pena.paginas)} páginas{paginas >= CICLO ? ' neste ciclo' : ''}. {prox.faltam === 1 ? 'Falta 1 página.' : `Faltam ${num(prox.faltam)} páginas.`} Uma página são {PALAVRAS_PAGINA} palavras validadas ({num(estado?.palavras ?? 0)} até agora).</small>
        </div>
      </div>

      <div className="bloco">
        <h3>Penas</h3>
        <div className="penas">
          {PENAS.map(p => (
            <div key={p.tipo} className={'pena-cartao' + (c[p.tipo] ? '' : ' falta')}>
              <Pena tipo={p.tipo} apagada={!c[p.tipo]} />
              <div>
                <strong>{p.nome}{c[p.tipo] > 1 && ` × ${c[p.tipo]}`}</strong>
                <span>{num(p.paginas)} páginas validadas · {num(p.pontos)} pontos</span>
                <small>{c[p.tipo] ? `Conquistada em ${data(datas.get(`${p.tipo}:${c[p.tipo]}`) ?? Date.now())}` : 'Ainda não conquistada'}</small>
              </div>
            </div>
          ))}
        </div>
        <p className="dica">As páginas somam entre todos os seus manuscritos: contos e romances contam do mesmo jeito. A cada {CICLO} páginas começa um novo ciclo, e as quatro penas podem ser conquistadas de novo.</p>
      </div>

      <div className="bloco">
        <h3>Validar páginas</h3>
        <p className="dica">A validação confere se o texto é produção de verdade (sem repetições para fazer volume, sem enchimento, sem conteúdo já contado). Ela não avalia a qualidade: erros de ortografia, linguagem coloquial e texto sem revisão contam normalmente. Mudar fonte, margens ou espaçamento não altera a contagem.</p>
        {livros.length === 0 && <p>Você ainda não tem livros na estante.</p>}
        <ul className="lista-validar">
          {livros.map(l => {
            const tem = palavrasDoLivro(l), ja = doLivro.get(l.id), aqui = andando?.id === l.id
            return (
              <li key={l.id}>
                <div><strong>{l.titulo || 'Sem título'}</strong><small>{num(tem)} palavras no texto · {num(ja?.palavras ?? 0)} já validadas{ja?.finalizadoEm ? ` · finalizado em ${data(ja.finalizadoEm)}` : ''}</small></div>
                {aqui ? <Progresso rotulo="A Strella está conferindo o texto" fracao={andando.fracao} estimativa={30} /> : <>
                  <button className="primario" disabled={!!andando || tem === 0} onClick={() => validar(l)}>Validar páginas</button>
                  {!ja?.finalizadoEm && <button disabled={!!andando || !ja || ja.palavras < PALAVRAS_PAGINA} title={!ja || ja.palavras < PALAVRAS_PAGINA ? 'Valide pelo menos uma página deste livro antes' : 'Conta para as conquistas de manuscrito finalizado'} onClick={() => finalizar(l)}>Marcar como finalizado</button>}
                </>}
              </li>
            )
          })}
        </ul>
        {ultimo && (
          <div className="resultado-validar" role="status">
            <strong>{ultimo.titulo}: {ultimo.r.contadas ? `${num(ultimo.r.contadas)} palavras novas validadas.` : 'nenhuma palavra nova para contar.'}</strong>
            {ultimo.r.repetidas > 0 && <p>{num(ultimo.r.repetidas)} palavras já tinham sido validadas antes e não contam de novo.</p>}
            {ultimo.r.contadas === 0 && ultimo.r.repetidas === 0 && ultimo.r.recusadas === 0 && <p>Este capítulo já rendeu tudo o que o tamanho dele permite: reescrever um trecho não gera páginas novas.</p>}
            {ultimo.r.recusadas > 0 && <>
              <p>{num(ultimo.r.recusadas)} palavras não foram contadas. Se a recusa estiver errada, peça uma nova análise com o botão "Validar páginas": só os trechos recusados são conferidos outra vez.</p>
              <ul>{ultimo.r.recusas.map((x, i) => <li key={i}><em>{x.capitulo && x.capitulo + ': '}"{x.trecho}{x.trecho.length >= 90 ? '…' : ''}"</em><br />{x.motivo}</li>)}</ul>
            </>}
          </div>
        )}
      </div>

      <div className="bloco">
        <h3>Conquistas especiais</h3>
        <ul className="especiais">
          {ESPECIAIS.map(e => {
            const em = datas.get(e.id)
            return <li key={e.id} className={em ? 'feita' : ''}><Pena tam={30} apagada={!em} /><div><strong>{e.nome}</strong><span>{e.como}</span><small>{em ? `Conquistada em ${data(em)}` : e.depois ? 'Chega junto com o ranking de escritores.' : 'Ainda não conquistada'}</small></div></li>
          })}
        </ul>
      </div>

      {estado && estado.conquistas.length > 0 && (
        <div className="bloco">
          <h3>Histórico</h3>
          <ul className="historico-penas">{estado.conquistas.map(x => { const n = nomeConquista(x.id); return <li key={x.id}><span>{data(x.em)}</span><strong>{n.nome}</strong>{n.pontos > 0 && <em>+{num(n.pontos)} PenScore</em>}</li> })}</ul>
        </div>
      )}
      <label className="som-conquista"><input type="checkbox" checked={config.somConquistas !== false} onChange={e => setConfig({ somConquistas: e.target.checked })} /> Tocar um som ao desbloquear uma conquista</label>
    </section>
  )
}

function TabelaPenas() {
  return <div className="penas">{PENAS.map(p => <div key={p.tipo} className="pena-cartao"><Pena tipo={p.tipo} /><div><strong>{p.nome}</strong><span>{num(p.paginas)} páginas validadas · {num(p.pontos)} pontos</span></div></div>)}</div>
}

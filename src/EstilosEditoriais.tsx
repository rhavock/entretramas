// A escolha do estilo editorial: catálogo com filtro, prévia com o texto do autor, comparação e os estilos pessoais.
// Nada é gravado no livro até "Aplicar estilo"; os estilos pessoais, sim, são guardados na hora em que o autor os salva.
import { useEffect, useMemo, useRef, useState } from 'react'
import { ajustesLocais, combina, comEstilo, ESTILOS, meusEstilos, mudancas, sugeridos, visualDe, type Escolhido, type EstiloEditorial, type OpcoesEstilo } from './estilos'
import { desenharPagina, medirLivro, palavrasPartidas } from './medir'
import { completar, familia, fonteTitulo, FONTES, geoDe, numeroCap, ORNAMENTOS, paginaDe, temFonte } from './pagina'
import { EMBUTIDAS, EQUIVALENTES } from './pdf'
import { perfilDe } from './perfisImpressao'
import { uid, useApp } from './store'
import type { Capitulo, Livro, MeuEstilo, VisualPagina } from './types'
import { confirmar, Modal } from './ui'

/** Texto de mostra, escrito para isto: aparece, com aviso, quando o livro ainda não tem o que mostrar. */
const MOSTRA: Capitulo = { id: 'mostra', titulo: 'A casa da ladeira', html: ['A chuva começou antes do anoitecer e, quando a última lamparina da rua se apagou, já não havia quem jurasse ter visto o homem subir a ladeira.', '— Ele vem todo ano — disse a velha, sem tirar os olhos da janela. — Sempre na mesma noite.', 'O menino encostou a testa no vidro. Lá fora, só o barulho da água descendo entre as pedras e, muito longe, um cão que latia para ninguém.', '— E o que ele quer?', 'Ela demorou a responder. Juntou as linhas do bordado, guardou a tesoura na caixa e fechou a tampa com cuidado, como quem encerra uma conversa antiga.'].concat(Array.from({ length: 4 }, () => 'Na manhã seguinte, a porta da casa vazia estava aberta. Havia marcas de barro no assoalho, uma cadeira voltada para o jardim e, sobre a mesa, uma chave que ninguém da família reconheceu.')).map(t => `<p>${t}</p>`).join('') }

const nomeOrn = (id: string) => ORNAMENTOS[id]?.nome.toLowerCase()
const virgula = (v: number) => String(Math.round(v * 100) / 100).replace('.', ',')
const temTexto = (c: Capitulo) => !c.avulsa && c.html.replace(/<[^>]*>/g, '').trim().length > 40
const semPagina = (f: string) => !EMBUTIDAS[f.toLowerCase()] && !EQUIVALENTES[f.toLowerCase()]

/** A página em miniatura: o título, o emblema e as linhas com as proporções do estilo. */
function Mini({ v }: { v: VisualPagina }) {
  const p = completar(v as never), k = 92 / p.largura, solto = p.versos ? [0, 0, 1, 0, 0, 1, 0, 0] : [0, 0, 0, 1, 0, 0, 1, 0]
  const esp = p.corpoEspaco || p.versos ? 3 : 0
  return (
    <span className="mini-pg" aria-hidden="true" style={{ height: Math.round(p.altura * k), fontFamily: familia(p.fonte) }}>
      <b style={{ fontFamily: familia(fonteTitulo(p) || 'Cormorant Garamond'), fontSize: (p.tituloTamanho ?? 19.5) * 0.52, fontWeight: p.tituloNegrito === false ? 400 : 700, marginTop: p.abertura.altura === 'terco' ? 16 : 2 }}>{p.versos ? 'Entre versos' : 'Capítulo'}</b>
      {ORNAMENTOS[p.abertura.ornamento] && <svg viewBox="0 0 120 16"><path d={ORNAMENTOS[p.abertura.ornamento].d} fill="currentColor" /></svg>}
      <span className="corpo-mini" style={{ display: 'block', marginTop: 9 }}>
        {!!p.abertura.capitular && <strong style={{ fontSize: 17 }}>A</strong>}
        {solto.map((s, i) => <i key={i} style={{ marginBottom: p.tamanho * p.entre * 0.22, marginTop: s ? esp : 0, marginLeft: s && !p.versos && p.corpoRecuo ? 8 : 0, width: p.versos ? [70, 55, 62, 48, 66, 58, 44, 60][i] + '%' : p.corpoAlinha === 'left' ? [96, 90, 60, 97, 88, 70, 94, 80][i] + '%' : s ? 'auto' : undefined, overflow: 'hidden' }} />)}
      </span>
    </span>
  )
}

/** A abertura e a página seguinte do capítulo, desenhadas pelo mesmo motor do PDF. */
async function duasPaginas(livro: Livro, cap: Capitulo, vivo: () => boolean) {
  const pg = paginaDe(livro), so: Livro = { ...livro, pagina: { ...pg, num: { ...pg.num, ocultas: 0, semNumero: undefined } }, capitulos: [livro.capitulos.find(c => c.id === cap.id) ?? cap] }
  const m = await medirLivro(so, vivo)
  if (!m || !vivo()) return null
  m.caps[0].numero = cap.id === 'mostra' ? 1 : numeroCap(livro, cap.id)
  return { folhas: [1, 2].filter(p => p <= m.total).map(p => desenharPagina(so, m, p, false)), larg: geoDe(pg).W }
}
function Folhas({ titulo, livro, cap }: { titulo: string; livro: Livro; cap: Capitulo }) {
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

type Filtro = 'todos' | 'ficcao' | 'naoficcao' | 'meus'
export default function EstilosEditoriais({ livro, capInicial, aoAplicar, onClose }: { livro: Livro; capInicial?: string; aoAplicar(e: Escolhido, o: OpcoesEstilo): Promise<void>; onClose(): void }) {
  const livros = useApp(s => s.livros), editarLivro = useApp(s => s.editarLivro)
  const [filtro, setFiltro] = useState<Filtro>('todos'), [termo, setTermo] = useState('')
  const [escolha, setEscolha] = useState<Escolhido | null>(null)
  const [comparar, setComparar] = useState(false), [manter, setManter] = useState<OpcoesEstilo>({ tamanho: true, ajustes: true })
  const [nome, setNome] = useState<{ id?: string; valor: string } | null>(null)
  const [trocaFonte, setTrocaFonte] = useState(''), [ocupado, setOcupado] = useState(false), [erro, setErro] = useState(''), [msg, setMsg] = useState('')
  const comTexto = useMemo(() => livro.capitulos.filter(temTexto), [livro.capitulos])
  const [capId, setCapId] = useState(() => (comTexto.find(c => c.id === capInicial) ?? comTexto[0])?.id)
  const cap = comTexto.find(c => c.id === capId) ?? MOSTRA
  const meus = useMemo(() => meusEstilos(livros), [livros]), dicas = useMemo(() => sugeridos(livro.genero), [livro.genero])
  const locais = useMemo(() => ajustesLocais(livro), [livro.capitulos, livro.pagina])

  // a letra que este livro não teria como mostrar nem levar para o arquivo: o autor escolhe a que entra no lugar
  const pedida = escolha?.pagina.fonte ?? '', falta = !!pedida && semPagina(pedida) && !temFonte(pedida)
  const efetivo = useMemo<Escolhido | null>(() => (escolha && falta && trocaFonte ? { ...escolha, pagina: { ...escolha.pagina, fonte: trocaFonte } } : escolha), [escolha, falta, trocaFonte])
  const teste = useMemo(() => (efetivo ? comEstilo(livro, efetivo, manter) : null), [livro, efetivo, manter])
  // uma palavra que cabia e deixa de caber com a letra do estilo: o autor sabe antes de aplicar
  // na tela estreita a prévia fica abaixo do catálogo: escolheu, vai até ela
  const lado = useRef<HTMLDivElement>(null), escolhido = escolha?.id
  useEffect(() => { if (escolhido && window.matchMedia('(max-width: 900px)').matches) lado.current?.scrollIntoView({ block: 'start' }) }, [escolhido])
  const [partidas, setPartidas] = useState<{ onde: string; palavra: string }[]>([])
  useEffect(() => {
    let vivo = true
    setPartidas([])
    const t = teste && setTimeout(() => { void Promise.all([palavrasPartidas(teste), palavrasPartidas(livro)]).then(([a, b]) => { if (vivo) setPartidas(a.filter(x => !b.some(y => y.onde === x.onde && y.palavra === x.palavra))) }).catch(() => {}) }, 400)
    return () => { vivo = false; if (t) clearTimeout(t) }
  }, [teste, livro])
  const linhas = teste ? mudancas(paginaDe(livro), paginaDe(teste), nomeOrn) : []

  const lista: (EstiloEditorial | MeuEstilo)[] = filtro === 'meus' ? meus.filter(e => combina(termo, e.nome)) : ESTILOS.filter(e => (filtro === 'todos' || e.tipo === filtro) && combina(termo, e.nome, e.para, e.resumo)).sort((a, b) => ordem(a.id) - ordem(b.id))
  function ordem(id: string) { const i = dicas.indexOf(id); return i < 0 ? 99 : i }
  const outros = livros.filter(l => l.id !== livro.id && l.pagina)

  const guardar = () => {
    const valor = nome?.valor.trim()
    if (!nome || !valor) return
    if (nome.id) { const id = nome.id; for (const l of livros) if (l.estilos?.some(e => e.id === id)) editarLivro(l.id, x => { x.estilos = x.estilos!.map(e => (e.id === id ? { ...e, nome: valor, versao: e.versao + 1 } : e)) }) }
    else {
      const novo: MeuEstilo = { id: uid(), versao: 1, nome: valor, criadoEm: Date.now(), pagina: visualDe(paginaDe(teste ?? livro)) }
      editarLivro(livro.id, l => { l.estilos = [novo, ...l.estilos ?? []] })
      setFiltro('meus'); setTermo('')
    }
    setMsg(nome.id ? 'Nome trocado.' : `“${valor}” guardado em Meus estilos. Ele vale para todos os seus livros.`); setNome(null)
  }
  const duplicar = (e: MeuEstilo) => editarLivro(livro.id, l => { l.estilos = [{ ...structuredClone(e), id: uid(), versao: 1, nome: e.nome + ' (cópia)', criadoEm: Date.now() }, ...l.estilos ?? []] })
  const excluir = async (e: MeuEstilo) => {
    if (!(await confirmar(`Excluir o estilo “${e.nome}”? Os livros que já o usam continuam como estão.`))) return
    for (const l of livros) if (l.estilos?.some(x => x.id === e.id)) editarLivro(l.id, x => { x.estilos = x.estilos!.filter(y => y.id !== e.id) })
    if (escolha?.id === e.id) setEscolha(null)
  }
  const aplicar = async () => {
    if (!efetivo) return
    const partes = [locais.letras && `${locais.letras} ${locais.letras === 1 ? 'trecho com letra própria' : 'trechos com letra própria'}`, locais.entrelinhas && `${locais.entrelinhas} ${locais.entrelinhas === 1 ? 'parágrafo com entrelinha própria' : 'parágrafos com entrelinha própria'}`, locais.titulos && `${locais.titulos} ${locais.titulos === 1 ? 'título formatado à parte' : 'títulos formatados à parte'}`, locais.emblema && 'o seu emblema, que sai da abertura (a imagem continua guardada)'].filter(Boolean)
    const fica = manter.ajustes ? 'O tamanho dos trechos, os títulos e o emblema que você ajustou à parte ficam.' : partes.length ? `Passam a seguir o estilo: ${partes.join('; ')}.` : 'Não há ajustes seus a perder.'
    if (!(await confirmar(`Aplicar “${efetivo.nome}” ao livro inteiro? ${manter.tamanho ? 'O tamanho da página e as margens ficam como estão.' : `A página passa a ${virgula(paginaDe(teste!).largura / 10)} × ${virgula(paginaDe(teste!).altura / 10)} cm.`} ${fica} Nenhuma palavra muda, e dá para desfazer.`, 'Aplicar', false))) return
    setOcupado(true); setErro('')
    try { await aoAplicar(efetivo, manter) } catch (e) { setErro('O estilo não foi aplicado, e o livro está como antes: ' + ((e as Error).message || 'algo falhou') + '. Tente de novo.'); setOcupado(false) }
  }

  return (
    <Modal titulo="Estilos editoriais" onClose={onClose} largo>
      <div className="estilos-tela">
        <div className="estilos-lista">
          <div className="estilos-filtros">
            {([['todos', 'Todos'], ['ficcao', 'Ficção'], ['naoficcao', 'Não ficção'], ['meus', 'Meus estilos']] as const).map(([k, r]) => <button key={k} className={filtro === k ? 'ativo' : ''} aria-pressed={filtro === k} onClick={() => setFiltro(k)}>{r}</button>)}
            <input type="search" value={termo} onChange={e => setTermo(e.target.value)} placeholder="Buscar estilo" aria-label="Buscar estilo por nome ou gênero" />
          </div>
          <div className="estilos-grade">
            {lista.map(e => {
              const p = completar(e.pagina as never), pronto = 'resumo' in e
              return (
                <div key={e.id} className={'estilo-cartao' + (escolha?.id === e.id ? ' ativo' : '')}>
                  <button aria-pressed={escolha?.id === e.id} onClick={() => { setEscolha({ id: e.id, versao: e.versao, nome: e.nome, pagina: e.pagina }); setTrocaFonte(''); setErro('') }}>
                    <Mini v={e.pagina} />
                    <strong>{e.nome}</strong>
                    {pronto && dicas[0] === e.id && <span className="selo">Sugerido para o seu gênero</span>}
                    {livro.estilo?.id === e.id && <span className="selo">Em uso</span>}
                    {pronto && <small>{e.para}. {e.resumo}</small>}
                    <em>{virgula(p.largura / 10)} × {virgula(p.altura / 10)} cm · {p.fonte} {virgula(p.tamanho)} / {virgula(p.entre)} · {p.versos ? 'versos' : p.corpoAuto ? `recuo ${virgula(p.corpoRecuo)} cm, ${virgula(p.corpoEspaco)} pt, ${p.corpoAlinha === 'left' ? 'à esquerda' : 'justificado'}` : 'recuo de cada parágrafo'}</em>
                  </button>
                  {!pronto && <span className="mini"><button onClick={() => setNome({ id: e.id, valor: e.nome })}>Renomear</button><button onClick={() => duplicar(e)}>Duplicar</button><button onClick={() => excluir(e)} aria-label={`Excluir o estilo ${e.nome}`}>Excluir</button></span>}
                </div>
              )
            })}
            {!lista.length && <p className="dica">{filtro === 'meus' && !termo ? 'Você ainda não guardou estilos. Ajuste o livro como gosta e use “Salvar como meu estilo”: ele aparece aqui para todos os seus livros.' : 'Nenhum estilo com esse nome.'}</p>}
          </div>
          {!!outros.length && <label className="dica">Usar o visual de outro livro seu <select value="" onChange={e => { const l = outros.find(x => x.id === e.target.value); if (l) { setEscolha({ id: 'livro:' + l.id, versao: 1, nome: `Visual de ${l.titulo}`, pagina: visualDe(paginaDe(l)) }); setTrocaFonte(''); setErro('') } }}>
            <option value="">Escolha…</option>{outros.map(l => <option key={l.id} value={l.id}>{l.titulo}</option>)}
          </select></label>}
        </div>

        <div className="estilos-lado" ref={lado}>
          <div className="estilos-filtros">
            <span>Prévia com {cap === MOSTRA ? 'texto de demonstração' : 'o seu texto:'}</span>
            {cap !== MOSTRA && <select aria-label="Capítulo da prévia" value={cap.id} onChange={e => setCapId(e.target.value)}>{comTexto.map(c => <option key={c.id} value={c.id}>{c.titulo || 'Sem título'}</option>)}</select>}
            <label className="check"><input type="checkbox" checked={comparar} disabled={!escolha} onChange={e => setComparar(e.target.checked)} /> Comparar com o atual</label>
          </div>
          {cap === MOSTRA && <p className="dica">O livro ainda não tem texto suficiente. O trecho abaixo é só uma demonstração e não entra no livro.</p>}
          <div className="estilos-previa">
            {teste && <Folhas key="novo" titulo={efetivo!.nome} livro={teste} cap={cap} />}
            {(!teste || comparar) && <Folhas key="atual" titulo="Como está agora" livro={livro} cap={cap} />}
          </div>
          {falta && <p className="aviso" role="status">A letra {pedida} não vem com o Entretramas nem está neste aparelho. Escolha a que entra no lugar: <select aria-label="Letra que entra no lugar" value={trocaFonte} onChange={e => setTrocaFonte(e.target.value)}><option value="">Escolha…</option>{FONTES.map(f => <option key={f}>{f}</option>)}</select></p>}
          {escolha && <>
            <div className="estilos-opcoes">
              <label className="check"><input type="checkbox" checked={manter.tamanho} disabled={!!perfilDe(livro)} onChange={e => setManter({ ...manter, tamanho: e.target.checked })} /> Manter o tamanho da página e as margens {perfilDe(livro) ? `do perfil ${perfilDe(livro)!.p.nome}` : 'atuais'}</label>
              <label className="check" title="Letra e entrelinha de trechos, títulos formatados à parte e o seu emblema"><input type="checkbox" checked={manter.ajustes} onChange={e => setManter({ ...manter, ajustes: e.target.checked })} /> Preservar os meus ajustes{manter.ajustes ? '' : ': desmarcado, a letra e a entrelinha de trechos, os títulos e o emblema passam a seguir o estilo'}</label>
            </div>
            <details className="estilos-resumo"><summary>{linhas.length ? `O que muda (${linhas.length})` : 'O livro já está com este visual'}</summary><ul>{linhas.map(([r, a, b]) => <li key={r}><strong>{r}:</strong> <s>{a}</s> → {b}</li>)}</ul></details>
          </>}
          {!!partidas.length && <p className="aviso" role="status">Com a letra deste estilo, {partidas.slice(0, 3).map(x => `“${x.palavra}” (${x.onde || 'página sem título'})`).join(', ')}{partidas.length > 3 ? ` e mais ${partidas.length - 3}` : ''} não {partidas.length > 1 ? 'cabem' : 'cabe'} na linha e {partidas.length > 1 ? 'quebram' : 'quebra'} no meio. Se aplicar, diminua a letra desse trecho no manuscrito.</p>}
          {(erro || msg) && <p className="aviso" role={erro ? 'alert' : 'status'}>{erro || msg}</p>}
          {nome
            ? <form className="estilos-acoes" onSubmit={e => { e.preventDefault(); guardar() }}><input autoFocus value={nome.valor} maxLength={60} onChange={e => setNome({ ...nome, valor: e.target.value })} placeholder="Nome do estilo" aria-label="Nome do estilo" /><button className="primario" disabled={!nome.valor.trim()}>Guardar</button><button type="button" onClick={() => setNome(null)}>Voltar</button></form>
            : <div className="estilos-acoes">
                <button onClick={() => { setNome({ valor: '' }); setMsg('') }} title="Guarda só o visual que está na prévia: nenhum texto, imagem ou dado do livro">Salvar como meu estilo</button>
                <span className="fim"><button onClick={onClose}>Cancelar</button><button className="primario" disabled={!escolha || ocupado || (falta && !trocaFonte)} onClick={aplicar}>{ocupado ? 'Aplicando…' : 'Aplicar estilo'}</button></span>
              </div>}
        </div>
      </div>
    </Modal>
  )
}

// A sala vista por quem lê: o convite, a leitura e os comentários. Abre pelo link, com ou sem conta no Entretramas, e por
// isso não usa nada da oficina. O serviço confere o acesso a cada pedido; aqui só se desenha o que ele entregou.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useAoVivo } from './aoVivo'
import PainelAvaliacao, { DarNota, paraResponder, podeNotar, type RascunhosDeQuestionario } from './AvaliacaoBeta'
import { guardarChave, pedirLeitura, type CapituloLido, type ConviteAberto, type FalaDaLeitura, type LeituraAberta } from './beta'
import { ALVOS, CATEGORIAS, escritaSozinha, ESTADOS_COMENTARIO, LIDO, MAX_COMENTARIO, textoDoBloco, trechoDe, type Bloco, type Categoria } from './betaRegras'
import Entrada from './Entrada'
import { fonteDoLeitor, ObraAberta } from './obraBeta'
import Paginas, { selecaoNasPaginas, type Escolha, type MaoDasPaginas } from './PaginasBeta'
import { LinkPrivacidade } from './Privacidade'
import { useApp } from './store'
import { selecaoEm, TextoBeta } from './TextoBeta'
import { aparar } from './textoDoDom'
import { confirmar, Dialogos } from './ui'
import logo from './logo.png'

const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
const GAVETA = 'entretramas:beta:leitura'
interface Gosto { tam: number; entre: number; tema: 'claro' | 'escuro'; /** as páginas do autor, ou o texto corrido com a letra de quem lê */ modo: 'paginas' | 'adaptado' }
function lerGosto(): Gosto {
  const padrao: Gosto = { tam: 19, entre: 1.7, tema: matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro', modo: 'paginas' }
  try { const g = JSON.parse(localStorage.getItem(GAVETA) ?? '{}'); return { tam: g.tam >= 14 && g.tam <= 32 ? g.tam : padrao.tam, entre: g.entre >= 1.3 && g.entre <= 2.4 ? g.entre : padrao.entre, tema: g.tema === 'claro' || g.tema === 'escuro' ? g.tema : padrao.tema, modo: g.modo === 'adaptado' ? 'adaptado' : 'paginas' } } catch { return padrao }
}
type Alvo = { cap: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string } | { cap: string; bloco: -1 }
/** O comentário que está sendo escrito. Mora na sala, e não no painel: fechar o painel, mudar de capítulo ou chegar novidade não o apaga. */
interface Rascunho { alvo: Alvo; /** a versão em que o trecho foi escolhido */ versao: number; texto: string; categoria: Categoria; /** o número do envio: repetir o mesmo não duplica o comentário */ envio: string; /** comentário que já existe e está sendo mudado */ editando?: string }
const dataHora = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
/** Uma sala que chega do serviço só vale se não for mais velha que a da tela. */
type Aplicar = (r: Partial<LeituraAberta> & { rev: number }) => void
type Falha = Error & { status?: number }

export default function LeituraBeta({ codigo, sair }: { codigo: string; sair(): void }) {
  const [r, setR] = useState<ConviteAberto | LeituraAberta | null>(null)
  const [erro, setErro] = useState('')
  const sessao = useApp(s => s.sub.conta?.sessao)
  const abrir = useCallback(async () => {
    try { setR(await pedirLeitura<ConviteAberto | LeituraAberta>(codigo, 'abrir')); setErro('') } catch (e) { setR(null); setErro((e as Error).message) }
  }, [codigo])
  useEffect(() => { void abrir() }, [abrir, sessao])
  // sempre a mesma função: se mudasse a cada desenho, o capítulo seria pedido de novo e a leitura voltaria ao começo
  const fechou = useCallback((m: string) => { setR(null); setErro(m) }, [])
  const aplicar = useCallback<Aplicar>(x => setR(a => (a?.estado === 'sala' && x.rev >= a.rev ? { ...a, ...x } : a)), [])
  const recusou = (e: Falha) => { if (e.status === 401) void abrir(); else fechou(e.message) }
  const ligacao = useAoVivo<LeituraAberta>(codigo, r?.estado === 'sala' ? r.rev : null, (rev, signal) => pedirLeitura(codigo, 'novidades', { rev }, false, signal), aplicar, recusou)
  useEffect(() => {
    const antes = document.title, m = document.createElement('meta')
    m.name = 'robots'; m.content = 'noindex, nofollow, noarchive'
    document.head.append(m); document.title = 'Leitura reservada · Entretramas'
    return () => { m.remove(); document.title = antes }
  }, [])
  if (r?.estado === 'sala') return <><Sala codigo={codigo} sala={r} aplicar={aplicar} abrir={abrir} fechou={fechou} sair={sair} caiu={ligacao === 'reconectando'} /><Dialogos /></>
  if (r?.estado === 'convite') return <Convite codigo={codigo} c={r} abrir={abrir} sair={sair} />
  return (
    <div className="beta-porta">
      <img src={logo} alt="Entretramas" />
      {erro ? <><h1>Esta leitura não está aberta</h1><p role="alert">{erro}</p><div className="acoes"><button onClick={() => { setErro(''); void abrir() }}>Tentar de novo</button><button className="link" onClick={sair}>Ir para o Entretramas</button></div></> : <p role="status">Abrindo o convite…</p>}
    </div>
  )
}

function Convite({ codigo, c, abrir, sair }: { codigo: string; c: ConviteAberto; abrir(): Promise<void>; sair(): void }) {
  const conta = useApp(s => s.sub.conta)
  const [f, setF] = useState({ nome: '', email: '', termo: false })
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [entrar, setEntrar] = useState(false)
  if (entrar && !conta) return <><Entrada /><button className="beta-voltar" onClick={() => setEntrar(false)}>Voltar ao convite</button></>
  const aceitar = async (comConta: boolean) => {
    setErro('')
    if (!f.termo) return setErro('Para ler, marque que concorda com o termo de confidencialidade.')
    setOcupado(true)
    try {
      const x = await pedirLeitura<{ chave?: string }>(codigo, 'aceitar', comConta ? { conta: true, termo: true } : { ...f })
      if (x.chave) guardarChave(codigo, x.chave)
      await abrir()
    } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <div className="beta-porta">
      <img src={logo} alt="Entretramas" />
      <p className="beta-sobre">Convite para uma leitura reservada</p>
      <h1>{c.titulo}</h1>
      {c.autor && <p className="beta-autor">de {c.autor}</p>}
      {c.mensagem && <blockquote>{c.mensagem}</blockquote>}
      {c.minha ? <><p>Esta sala é sua. O link é de quem você convidou, e só essa pessoa pode aceitá-lo.</p><button className="primario" onClick={() => { location.hash = '#/beta' }}>Ver as minhas salas</button></> : (
        <form onSubmit={(e: FormEvent) => { e.preventDefault(); void aceitar(c.comConta) }}>
          {!!c.prazo && <p>A leitura fica aberta até {dia(c.prazo)}.</p>}
          {c.voltando && !c.soConta && <p>Você já aceitou este convite. Confirme o seu e-mail para continuar neste aparelho.</p>}
          {c.soConta && !c.comConta && <p>Este convite foi feito para uma conta do Entretramas{conta ? <>, e não é a de {conta.nome}</> : null}. {conta ? 'Entre com a conta convidada para ler.' : 'Entre nela para ler.'}</p>}
          {!(c.soConta && !c.comConta) && <>
            {!c.comConta && <>
              {!c.voltando && <label>Seu nome<input value={f.nome} autoComplete="name" maxLength={80} required onChange={e => setF({ ...f, nome: e.target.value })} /></label>}
              <label>Seu e-mail<input type="email" value={f.email} autoComplete="email" maxLength={200} required onChange={e => setF({ ...f, email: e.target.value })} /></label>
              <p className="dica">Use o e-mail em que você foi convidado. Ele só serve para reconhecer você: não é preciso criar conta nem senha. O autor vê o seu nome, o seu e-mail, o seu progresso e os seus comentários. <LinkPrivacidade>Privacidade</LinkPrivacidade></p>
            </>}
            <div className="beta-termo"><strong>Termo de confidencialidade</strong><p>{c.termo}</p></div>
            <label className="check"><input type="checkbox" checked={f.termo} onChange={e => setF({ ...f, termo: e.target.checked })} /> Li e concordo com o termo</label>
            {erro && <p className="aviso erro" role="alert">{erro}</p>}
            <button className="primario" disabled={ocupado}>{ocupado ? 'Abrindo…' : c.comConta ? `Ler como ${conta?.nome || 'a minha conta'}` : c.voltando ? 'Continuar a leitura' : 'Começar a leitura'}</button>
          </>}
          {!conta && <button type="button" className="link" onClick={() => setEntrar(true)}>Já tenho conta no Entretramas</button>}
          {conta && c.soConta && !c.comConta && <button type="button" className="link" onClick={sair}>Ir para o Entretramas</button>}
        </form>
      )}
    </div>
  )
}

function Sala({ codigo, sala, aplicar, abrir, fechou, sair, caiu }: { codigo: string; sala: LeituraAberta; aplicar: Aplicar; abrir(): Promise<void>; fechou(m: string): void; sair(): void; caiu: boolean }) {
  const [gosto, setGosto] = useState(lerGosto)
  useEffect(() => { try { localStorage.setItem(GAVETA, JSON.stringify(gosto)) } catch { /* vale só para esta visita */ } }, [gosto])
  // quem está lendo continua na versão que abriu: a nova espera o convite ser aceito, e não troca o texto no meio de uma frase
  const [versao, setVersao] = useState(sala.versao)
  const [capId, setCapId] = useState(sala.posicao?.cap ?? sala.capitulos[0]?.id ?? '')
  const [obra, setObra] = useState<ObraAberta | null | undefined>(undefined)
  const [falhou, setFalhou] = useState(''), [vez, setVez] = useState(0)
  const [cap, setCap] = useState<CapituloLido | null>(null)
  const [erro, setErro] = useState('')
  const [andou, setAndou] = useState({ pct: sala.pct, concluidos: sala.concluidos, total: sala.total })
  const [lidos, setLidos] = useState<Record<string, number>>(() => Object.fromEntries(sala.capitulos.map(c => [c.id, c.lido])))
  const falas = sala.comentarios
  const [painel, setPainel] = useState<'' | 'capitulos' | 'comentarios' | 'letra' | 'avaliar'>('')
  const [rascunho, setRascunho] = useState<Rascunho | null>(null)
  const [sel, setSel] = useState<(Escolha & { paragrafo?: boolean }) | 'misto' | null>(null)
  const [aceso, setAceso] = useState('')
  const rolo = useRef<HTMLElement>(null), folha = useRef<HTMLDivElement>(null), mao = useRef<MaoDasPaginas>(null)
  /** o ponto a que a tela volta quando o texto chegar */
  const voltarA = useRef<{ bloco: number; letra: number } | null>({ bloco: sala.posicao?.bloco ?? 0, letra: 0 })
  const tratar = useCallback((e: unknown) => {
    const f = e as Falha
    // acesso revogado, vencido ou encerrado: o texto sai da tela na hora
    if (f.status === 403 || f.status === 404) fechou(f.message); else if (f.status === 401) void abrir(); else setErro(f.message)
  }, [abrir, fechou])

  useEffect(() => { setAndou({ pct: sala.pct, concluidos: sala.concluidos, total: sala.total }); setLidos(Object.fromEntries(sala.capitulos.map(c => [c.id, c.lido]))) }, [sala.pct, sala.concluidos, sala.total, sala.capitulos])
  const liberados = sala.capitulos.map(c => c.id).join(), fonte = useMemo(() => fonteDoLeitor(codigo, versao), [codigo, versao])
  // a mudança de permissão refaz a obra: o que saiu da lista sai da tela, o que entrou aparece
  const recuperar = useRef(false)
  useEffect(() => {
    let vivo = true
    if (recuperar.current) { const l = mao.current?.medir().pop(); if (l) voltarA.current = { bloco: l.bloco, letra: 0 } }
    recuperar.current = true
    setObra(undefined); setFalhou('')
    ObraAberta.abrir(fonte).then(o => vivo && setObra(o)).catch(e => { if (!vivo) return; const s = (e as Falha).status; if (s === 401 || s === 403 || s === 404) tratar(e); else setFalhou((e as Error).message) })
    return () => { vivo = false }
  }, [fonte, liberados, vez, tratar])
  const nasPaginas = !!obra && gosto.modo === 'paginas'
  const lista = useMemo(() => (obra ? obra.medidas.map(m => sala.capitulos.find(c => c.id === m.id)).filter(c => !!c) : sala.capitulos), [obra, sala.capitulos])
  const atual = lista.some(c => c.id === capId) ? capId : lista[0]?.id ?? ''

  // ---------- o texto corrido (modo adaptado): um capítulo por vez ----------
  useEffect(() => {
    if (!atual || obra === undefined || nasPaginas) return
    let vivo = true
    setCap(null); setErro(''); setSel(null)
    ;(obra ? obra.texto(atual) : fonte.capitulo(atual)).then(c => vivo && setCap(c)).catch(e => vivo && tratar(e))
    return () => { vivo = false }
  }, [fonte, obra, atual, nasPaginas, tratar])
  const rolarAte = (bloco: number, alto = 24) => {
    const el = folha.current?.querySelector<HTMLElement>(`[data-b="${bloco}"]`), r = rolo.current
    if (r) r.scrollTop = bloco > 0 && el ? r.scrollTop + el.getBoundingClientRect().top - r.getBoundingClientRect().top - alto : 0
  }
  useEffect(() => { if (cap && !nasPaginas) { rolarAte(voltarA.current?.bloco ?? 0); voltarA.current = null } }, [cap, nasPaginas])
  useEffect(() => { if (nasPaginas) { const v = voltarA.current; voltarA.current = null; if (v && (v.bloco || atual !== lista[0]?.id)) void mao.current?.ir(atual, v.bloco, v.letra).catch(tratar) } }, [nasPaginas, obra])

  const irPara = (id: string, bloco = 0, letra = 0) => {
    setSel(null)
    if (matchMedia('(max-width: 900px)').matches && painel === 'capitulos') setPainel('')
    setCapId(id)
    if (nasPaginas) return void mao.current?.ir(id, bloco, letra).catch(tratar)
    if (id === atual) return rolarAte(bloco, 90)
    voltarA.current = { bloco, letra }
  }
  const trocarModo = (modo: Gosto['modo']) => {
    const l = modo === gosto.modo ? undefined : nasPaginas ? mao.current?.medir().pop() : naTelaCorrida().pop()
    if (l) { voltarA.current = { bloco: l.bloco, letra: 0 }; setCapId(l.cap) }
    setCap(null); setGosto(g => ({ ...g, modo }))
  }

  // ---------- progresso: o parágrafo do alto da tela e quanto de cada capítulo já passou por ela ----------
  const naTelaCorrida = useCallback(() => {
    const r = rolo.current, t = folha.current?.querySelector('.beta-texto')
    if (!r || !t || !cap || t.getBoundingClientRect().height === 0) return []
    const alto = r.getBoundingClientRect().top, tr = t.getBoundingClientRect()
    const fracao = Math.min(1, Math.max(0, (r.getBoundingClientRect().bottom - tr.top) / tr.height))
    const b = [...t.querySelectorAll<HTMLElement>('[data-b]')].find(x => x.getBoundingClientRect().bottom > alto + 20)
    return [{ cap: cap.id, bloco: Number(b?.dataset.b ?? 0), fracao: Math.round(fracao * 1000) / 1000 }]
  }, [cap])
  const enviado = useRef(''), anterior = useRef<{ cap: string; fracao: number }[]>([])
  const salvar = useCallback(async (saindo = false) => {
    const tela = (nasPaginas ? mao.current?.medir() ?? [] : naTelaCorrida()).map(m => ({ ...m, fracao: m.fracao >= LIDO ? 1 : m.fracao }))
    const marca = JSON.stringify(tela)
    if (!tela.length || marca === enviado.current) return
    // rolando sem parar, o fim de um capítulo passa entre duas medidas: se o seguinte já está na tela, ele foi até o fim
    const ultimo = anterior.current[anterior.current.length - 1], i = obra?.medidas.findIndex(m => m.id === ultimo?.cap) ?? -1
    const passou = nasPaginas && ultimo && ultimo.fracao > .5 && !tela.some(m => m.cap === ultimo.cap) && tela.some(m => m.cap === obra!.medidas[i + 1]?.id) ? [{ cap: ultimo.cap, bloco: 0, fracao: 1 }] : []
    enviado.current = marca; anterior.current = tela
    try {
      for (const m of [...passou, ...tela]) {
        const p = await pedirLeitura<{ pct: number; concluidos: number; total: number }>(codigo, 'progresso', { ...m, versao }, saindo)
        setAndou(p); setLidos(l => ({ ...l, [m.cap]: Math.max(l[m.cap] ?? 0, m.fracao) }))
      }
    } catch (e) { enviado.current = ''; if ((e as Falha).status === 403) tratar(e) /* sem internet: a próxima parada tenta de novo */ }
  }, [codigo, versao, obra, nasPaginas, naTelaCorrida, tratar])
  const relogio = useRef(0)
  const rolou = useCallback(() => { clearTimeout(relogio.current); relogio.current = window.setTimeout(() => void salvar(), 1200) }, [salvar])
  useEffect(() => {
    if (!nasPaginas && !cap) return
    // um capítulo que só passou pela tela não conta: é preciso ficar um pouco nele
    relogio.current = window.setTimeout(() => void salvar(), 4000)
    const saiu = () => { if (document.visibilityState === 'hidden') void salvar(true) }
    document.addEventListener('visibilitychange', saiu)
    return () => { clearTimeout(relogio.current); document.removeEventListener('visibilitychange', saiu) }
  }, [cap, nasPaginas, salvar])

  // ---------- comentar ----------
  const podeTrecho = sala.leitor.comentar
  useEffect(() => {
    if (!podeTrecho) return setSel(null)
    let t = 0
    const ler = () => {
      if (nasPaginas) return setSel(s => selecaoNasPaginas(mao.current?.raiz ?? null) ?? (s && s !== 'misto' && s.paragrafo ? s : null))
      const e = cap && selecaoEm(folha.current), trecho = e && aparar(cap.blocos, { b: e.bloco, o: e.ini }, { b: e.blocoFim, o: e.fim })
      setSel(e && trecho ? { cap: cap.id, trecho, lugar: { x: e.lugar.left + e.lugar.width / 2, y: e.lugar.top } } : null)
    }
    const mudou = () => { clearTimeout(t); t = window.setTimeout(ler, 180) }
    document.addEventListener('selectionchange', mudou)
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', mudou) }
  }, [podeTrecho, nasPaginas, cap])
  /** Escolher outro ponto com um comentário começado troca o trecho e guarda o que já foi escrito. */
  const comecar = useCallback((alvo: Alvo) => {
    setRascunho(r => {
      const base = r && !r.editando ? r : { texto: '', categoria: 'duvida' as Categoria }
      return { alvo, versao, texto: base.texto, categoria: alvo.bloco < 0 ? 'geral' : base.categoria === 'geral' ? 'duvida' : base.categoria, envio: crypto.randomUUID() }
    })
    setAceso(''); setPainel('comentarios'); setSel(null)
  }, [versao])
  const comentarEm = async (id: string, faixa: (b: Bloco[]) => { bloco: number; ini: number; blocoFim: number; fim: number }) => {
    try {
      const c = cap?.id === id ? cap : await (obra ? obra.texto(id) : fonte.capitulo(id))
      if (escritaSozinha(c.folha?.peca)) return setErro('Esta página é escrita pelo próprio Entretramas. Para falar dela, use “Comentar o capítulo”.')
      const b = c.blocos, t = faixa(b), trecho = trechoDe(b, t.bloco, t.ini, t.blocoFim, t.fim)
      if (trecho) { setErro(''); comecar({ cap: id, ...t, trecho }) }
    } catch (e) { tratar(e) }
  }
  const comentarSelecao = () => { if (sel && sel !== 'misto') { const s = sel; void comentarEm(s.cap, () => s.trecho); getSelection()?.removeAllRanges() } }
  const refEm = useRef(comentarEm); refEm.current = comentarEm
  const comentarParagrafo = useCallback((id: string, b: number) => void refEm.current(id, bs => ({ bloco: b, ini: 0, blocoFim: b, fim: textoDoBloco(bs[b]).length })), [])
  const doCap = cap?.id ?? '', noCorrido = useCallback((b: number) => comentarParagrafo(doCap, b), [doCap, comentarParagrafo])
  // no telefone não há onde pôr o +: um toque no parágrafo oferece comentá-lo inteiro
  const apontar = useCallback((id: string, b: number) => { void (async () => { try { const bs = await obra!.texto(id); setSel({ cap: id, trecho: { bloco: b, ini: 0, blocoFim: b, fim: textoDoBloco(bs.blocos[b]).length }, lugar: { x: 0, y: 0 }, paragrafo: true }) } catch { /* a página ainda está chegando */ } })() }, [obra])
  const mostrarFala = (id: string) => setTimeout(() => document.getElementById('fala-' + id)?.scrollIntoView({ block: 'nearest' }), 60)
  // onde há mais de um comentário, cada toque passa ao seguinte
  const refAceso = useRef(aceso); refAceso.current = aceso
  const tocar = useCallback((todos: string[]) => { const ids = todos.filter(i => i !== 'novo'); if (!ids.length) return; const id = ids[(ids.indexOf(refAceso.current) + 1) % ids.length]; setPainel('comentarios'); setSel(null); setAceso(id); mostrarFala(id) }, [])
  const irAoTrecho = (f: FalaDaLeitura) => { setAceso(f.id); irPara(f.cap, f.bloco, f.ini) }
  const marcas = useMemo(() => {
    const m = falas.filter(f => f.versao === versao && f.bloco >= 0).map(f => ({ id: f.id, cap: f.cap, bloco: f.bloco, ini: f.ini, blocoFim: f.blocoFim, fim: f.fim, classe: (f.meu ? 'meu' : 'outro') + (f.id === aceso ? ' aceso' : '') }))
    // o trecho que está sendo comentado fica à vista enquanto a pessoa escreve
    const a = rascunho?.versao === versao && !rascunho.editando && rascunho.alvo
    return a && 'trecho' in a ? [...m, { id: 'novo', cap: a.cap, bloco: a.bloco, ini: a.ini, blocoFim: a.blocoFim, fim: a.fim, classe: 'novo' }] : m
  }, [falas, versao, aceso, rascunho])
  const doTexto = useMemo(() => marcas.filter(m => m.cap === cap?.id), [marcas, cap])

  // ---------- o que chegou enquanto a pessoa lia ----------
  const vistas = useRef(new Map(falas.map(f => [f.id, f.resposta + f.estado])))
  const [novas, setNovas] = useState<string[]>([])
  useEffect(() => {
    const chegou = falas.filter(f => { const v = vistas.current.get(f.id), a = f.resposta + f.estado; return f.meu ? v !== undefined && v !== a : v === undefined }).map(f => f.id)
    vistas.current = new Map(falas.map(f => [f.id, f.resposta + f.estado]))
    setNovas(n => { const x = [...new Set([...n.filter(id => vistas.current.has(id)), ...chegou])]; return x.length === n.length && !chegou.length ? n : x })
  }, [falas])
  // ---------- avaliar: as respostas começadas moram na sala e nesta aba, para fechar o painel ou recarregar não as perder ----------
  const gavetaQ = 'entretramas:beta:respostas:' + codigo
  const [rascunhosQ, setRascunhosQ] = useState<RascunhosDeQuestionario>(() => { try { return JSON.parse(sessionStorage.getItem(gavetaQ) ?? '{}') ?? {} } catch { return {} } })
  useEffect(() => { try { if (Object.keys(rascunhosQ).length) sessionStorage.setItem(gavetaQ, JSON.stringify(rascunhosQ)); else sessionStorage.removeItem(gavetaQ) } catch { /* fica só enquanto a página estiver aberta */ } }, [rascunhosQ, gavetaQ])
  const [questionario, setQuestionario] = useState(''), [dispensados, setDispensados] = useState<string[]>([])
  const aResponder = paraResponder(sala), chamar = aResponder.find(q => !dispensados.includes(q.id))
  const avaliar = (id = '') => { setQuestionario(id); setPainel('avaliar'); setSel(null) }
  const mao5 = { codigo, sala, versao, aplicar, tratar }
  const fecharPainel = () => { if (painel === 'comentarios') { setNovas([]); setAceso('') } setPainel('') }

  // a marca d'água leva o nome de quem lê: uma foto da tela diz de quem era
  const agua = useMemo(() => marcaDagua(sala.leitor.marca, !nasPaginas && gosto.tema === 'escuro'), [sala.leitor.marca, gosto.tema, nasPaginas])
  const [ligado, setLigado] = useState('')
  const vincular = async () => {
    if (!(await confirmar('Levar para a sua conta o que você já leu e comentou aqui? A partir daí, esta leitura abre com a conta, em qualquer aparelho.', 'Levar para a conta', false))) return
    try { await pedirLeitura(codigo, 'aceitar', { conta: true, termo: true }); await abrir(); setLigado('Pronto: esta leitura agora está na sua conta.') } catch (e) { setErro((e as Error).message) }
  }

  const n = lista.findIndex(c => c.id === atual), antes = lista[n - 1], depois = lista[n + 1], nomeDo = (id: string) => sala.capitulos.find(c => c.id === id)?.titulo ?? ''
  const barrar = (e: { preventDefault(): void }) => e.preventDefault()
  const abre = (p: typeof painel) => { if (painel === p) fecharPainel(); else setPainel(p) }
  const protegido = { onCopy: barrar, onCut: barrar, onDragStart: barrar, onContextMenu: (e: React.MouseEvent) => { if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') e.preventDefault() } }
  const recados = <>
    {!!sala.prazo && sala.prazo - Date.now() < 7 * 86_400_000 && <p className="b-recado">Esta leitura fica aberta até {dia(sala.prazo)}.</p>}
    {versao === sala.versao && versao > 1 && (nasPaginas || n === 0) && <p className="b-recado">Versão {versao}, de {dia(sala.versaoEm)}.{sala.nota && ` ${sala.nota}`}</p>}
    {sala.podeVincular && <p className="b-recado">Você está na sua conta do Entretramas. <button className="link" onClick={vincular}>Guardar esta leitura nela</button></p>}
    {ligado && <p className="b-recado" role="status">{ligado}</p>}
    {!sala.capitulos.length && <p className="b-recado">O autor ainda não liberou nenhum capítulo desta versão para você.</p>}
  </>
  const fim = <div className="b-fim">
    {!nasPaginas && podeNotar(sala, atual) && <DarNota {...mao5} cap={atual} titulo="O que você achou deste capítulo?" />}
    {sala.leitor.avaliar && (nasPaginas || !depois) && <DarNota {...mao5} cap="" titulo="O que você achou da obra?" />}
    {aResponder.filter(q => (q.cap ? q.cap === atual && !nasPaginas : nasPaginas || !depois)).map(q => <button key={q.id} className="primario" onClick={() => avaliar(q.id)}>Responder: {q.titulo}</button>)}
    {sala.leitor.geral && !!atual && <button onClick={() => comecar({ cap: atual, bloco: -1 })}>Comentar o capítulo</button>}
    {sala.leitor.geral && <button onClick={() => comecar({ cap: '', bloco: -1 })}>Comentar a obra</button>}
    {!nasPaginas && antes && <button onClick={() => { void salvar(); irPara(antes.id) }}>← Anterior</button>}
    {!nasPaginas && depois ? <button className="primario" onClick={() => { void salvar(); irPara(depois.id) }}>Próximo: {depois.titulo} →</button>
      : <p>{andou.pct >= 100 ? 'Você chegou ao fim. Obrigado pela leitura!' : nasPaginas ? 'Fim das páginas liberadas para você.' : 'Este é o último capítulo liberado para você.'}</p>}
  </div>
  return (
    <div className={'beta-leitura' + (painel === 'comentarios' || painel === 'avaliar' ? ' com-falas' : '')} data-tema={gosto.tema} style={{ '--b-tam': gosto.tam + 'px', '--b-entre': gosto.entre } as React.CSSProperties}>
      <header>
        <button className="b-caps" aria-expanded={painel === 'capitulos'} onClick={() => abre('capitulos')}><span aria-hidden="true">☰</span> <span className="nome">{nomeDo(atual) || sala.titulo}</span></button>
        {caiu && <span className="b-caiu" role="status">Reconectando…</span>}
        <span className="b-pct" title={`${andou.concluidos} de ${andou.total} capítulos`}>{andou.pct}%</span>
        <button aria-expanded={painel === 'letra'} aria-label="Modo de leitura, letra e cor" title="Modo de leitura, letra e cor" onClick={() => abre('letra')}>Aa</button>
        {sala.leitor.avaliar && <button aria-expanded={painel === 'avaliar'} aria-label={`Avaliar${aResponder.length ? ` (${aResponder.length} ${aResponder.length === 1 ? 'questionário' : 'questionários'} para responder)` : ''}`} title="Avaliar" onClick={() => (painel === 'avaliar' ? fecharPainel() : avaliar())}><span aria-hidden="true">☆</span>{!!aResponder.length && <i className="b-ponto" />}</button>}
        <button aria-expanded={painel === 'comentarios'} aria-label={`Comentários (${falas.length})${novas.length ? `, ${novas.length} com novidade` : ''}`} title="Comentários" onClick={() => abre('comentarios')}><span aria-hidden="true">✎</span> {falas.length || ''}{!!novas.length && <i className="b-ponto" />}</button>
        <i className="b-barra" style={{ width: andou.pct + '%' }} role="progressbar" aria-label="Progresso estimado da leitura" aria-valuemin={0} aria-valuemax={100} aria-valuenow={andou.pct} />
      </header>
      {painel === 'letra' && (
        <div className="b-letra" role="group" aria-label="Modo de leitura, letra e cor">
          <div className="acoes"><button aria-pressed={nasPaginas} disabled={!obra} onClick={() => trocarModo('paginas')}>Páginas do autor</button><button aria-pressed={!nasPaginas} onClick={() => trocarModo('adaptado')}>Modo adaptado</button></div>
          {nasPaginas ? <p className="b-dica">As páginas são as que o autor diagramou. Para mudar a letra, ou para usar um leitor de tela, passe ao modo adaptado.</p> : <>
            <label>Tamanho da letra<input type="range" min={14} max={32} value={gosto.tam} onChange={e => setGosto({ ...gosto, tam: +e.target.value })} /></label>
            <label>Espaço entre linhas<input type="range" min={1.3} max={2.4} step={.1} value={gosto.entre} onChange={e => setGosto({ ...gosto, entre: +e.target.value })} /></label>
          </>}
          <div className="acoes">{(['claro', 'escuro'] as const).map(t => <button key={t} aria-pressed={gosto.tema === t} onClick={() => setGosto({ ...gosto, tema: t })}>{t === 'claro' ? 'Claro' : 'Escuro'}</button>)}</div>
        </div>
      )}
      {sala.versao > versao && <p className="b-aviso" role="status">O autor enviou a versão {sala.versao}.{sala.nota && ` ${sala.nota}`} <button className="link" onClick={() => { const l = nasPaginas ? mao.current?.medir().pop() : naTelaCorrida().pop(); voltarA.current = { bloco: 0, letra: 0 }; if (l) setCapId(l.cap); setCap(null); setSel(null); recuperar.current = false; setVersao(sala.versao) }}>Ver agora</button></p>}
      {chamar && painel !== 'avaliar' && <p className="b-aviso" role="status">O autor quer saber a sua opinião{chamar.cap ? ` sobre “${nomeDo(chamar.cap)}”` : ' sobre a obra'}. <button className="link" onClick={() => avaliar(chamar.id)}>Responder</button> <button className="link" onClick={() => setDispensados(d => [...d, chamar.id])}>Depois</button></p>}
      {erro && <p className="b-aviso" role="alert">{erro} <button className="link" onClick={() => { setErro(''); if (!cap && !nasPaginas) setVez(v => v + 1) }}>{!cap && !nasPaginas ? 'Tentar de novo' : 'Fechar'}</button></p>}
      <div className="b-corpo">
        {painel === 'capitulos' && (
          <nav className="b-lado" aria-label="Capítulos">
            <strong>{sala.titulo}</strong>{sala.autor && <small>de {sala.autor}</small>}
            <ol>{lista.map(c => <li key={c.id}><button aria-current={c.id === atual ? 'page' : undefined} onClick={() => irPara(c.id)}><span>{c.titulo}</span><small>{(lidos[c.id] ?? 0) >= LIDO ? '✓ lido' : lidos[c.id] ? Math.round(lidos[c.id] * 100) + '%' : ''}</small></button></li>)}</ol>
            <button className="link" onClick={sair}>Sair da leitura</button>
          </nav>
        )}
        {obra === undefined ? <main><div className="b-folha"><p role={falhou ? 'alert' : 'status'}>{falhou ? <>{falhou} <button className="link" onClick={() => setVez(v => v + 1)}>Tentar de novo</button></> : 'Abrindo as páginas…'}</p></div></main>
          : nasPaginas ? <main {...protegido}>
            <Paginas obra={obra} marcas={marcas} mao={mao} rotulo={`Páginas de ${sala.titulo}`} aoTocar={tocar} aoComentar={podeTrecho ? comentarParagrafo : undefined} aoApontar={podeTrecho ? apontar : undefined} aoMudarCap={setCapId} aoRolar={rolou} antes={<div className="b-recados">{recados}</div>} depois={fim} />
          </main>
          : <main ref={rolo} tabIndex={-1} onScroll={rolou} {...protegido}>
            <div className="b-folha" ref={folha}>
              {recados}
              <p className="b-recado"><strong>Modo adaptado.</strong> {obra ? <>A letra e as cores são as suas, sem a diagramação nem as imagens. <button className="link" onClick={() => trocarModo('paginas')}>Voltar às páginas do autor</button></> : 'O autor ainda não enviou as páginas diagramadas desta versão; aqui está o texto dela.'}</p>
              {!cap && !erro && !!atual && <p role="status">Abrindo o capítulo…</p>}
              {cap && <>
                <h1>{cap.titulo}</h1>
                {cap.sub && <p className="b-sub">{cap.sub}</p>}
                {cap.folha?.peca === 'mapa' && <p>Esta parte é um mapa. Para vê-lo, volte às páginas do autor.</p>}
                <TextoBeta blocos={cap.blocos} marcas={doTexto} aoTocar={tocar} aoComentar={podeTrecho && !escritaSozinha(cap.folha?.peca) ? noCorrido : undefined} />
                {fim}
              </>}
            </div>
          </main>}
        <div className="b-agua" aria-hidden="true" style={{ backgroundImage: agua }} />
        {painel === 'avaliar' && sala.leitor.avaliar && <PainelAvaliacao {...mao5} {...{ atual, nomeDo }} aberto={questionario} abrir={setQuestionario} rascunhos={rascunhosQ} setRascunhos={setRascunhosQ} fechar={fecharPainel} />}
        {painel === 'comentarios' && <Falas {...{ codigo, sala, aplicar, rascunho, setRascunho, atual, aceso, novas, irAoTrecho, comecar, tratar, versao, nomeDo }} fechar={fecharPainel} />}
      </div>
      {sel && (sel === 'misto' ? <p className="b-comentar b-misto" role="status">Um comentário fica em um capítulo só. Selecione dentro dele.</p>
        : <button className="b-comentar primario" data-embaixo={sel.paragrafo || undefined} style={{ '--x': Math.min(innerWidth - 90, Math.max(90, sel.lugar.x)) + 'px', '--y': Math.max(60, sel.lugar.y - 46) + 'px' } as React.CSSProperties} onMouseDown={barrar} onClick={comentarSelecao}>{rascunho && !rascunho.editando ? 'Usar este trecho' : sel.paragrafo ? 'Comentar o parágrafo' : 'Comentar o trecho'}</button>)}
      <p className="b-impresso">Esta leitura é reservada e não pode ser impressa.</p>
    </div>
  )
}

/** O desenho de fundo que repete um texto na diagonal: o nome de quem lê ou, na prévia do autor, um exemplo. */
export function marcaDagua(quem: string, clara = false) {
  const t = `${quem} · ${new Date().toLocaleDateString('pt-BR')}`.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`), w = Math.max(320, t.length * 10)
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="210"><text x="50%" y="50%" text-anchor="middle" transform="rotate(-24 ${w / 2} 105)" font-family="sans-serif" font-size="15" fill="${clara ? '#fff' : '#000'}">${t}</text></svg>`)}")`
}

interface PropsFalas { codigo: string; sala: LeituraAberta; aplicar: Aplicar; rascunho: Rascunho | null; setRascunho(r: Rascunho | null): void; atual: string; aceso: string; novas: string[]; irAoTrecho(f: FalaDaLeitura): void; comecar(a: Alvo): void; tratar(e: unknown): void; versao: number; nomeDo(cap: string): string; fechar(): void }
function Falas({ codigo, sala, aplicar, rascunho, setRascunho, atual, aceso, novas, irAoTrecho, comecar, tratar, versao, nomeDo, fechar }: PropsFalas) {
  const falas = sala.comentarios
  const [todos, setTodos] = useState(false)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const campo = useRef<HTMLTextAreaElement>(null)
  const alvo = rascunho?.alvo, deQual = rascunho?.editando ?? rascunho?.envio
  // só quando começa um comentário: uma novidade que chega não puxa o cursor
  useEffect(() => { if (deQual) campo.current?.focus({ preventScroll: true }) }, [deQual])
  useEffect(() => { const f = falas.find(x => x.id === aceso); if (f && f.cap !== atual && !todos) setTodos(true) }, [aceso])
  const pedir = async (rota: string, corpo: object) => { aplicar(await pedirLeitura<{ rev: number; comentarios: FalaDaLeitura[] }>(codigo, rota, corpo)) }
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!rascunho || !alvo || ocupado) return
    setOcupado(true); setErro('')
    try {
      const { texto, categoria, envio, editando, versao } = rascunho
      await pedir(editando ? 'editar-comentario' : 'comentar', editando ? { comentario: editando, texto, categoria } : { ...alvo, versao, categoria, texto, envio })
      setRascunho(null)
    } catch (x) { if ((x as Falha).status === 401) tratar(x); else setErro(`${(x as Error).message} O que você escreveu continua aqui.`) } finally { setOcupado(false) }
  }
  const apagar = async (id: string) => {
    if (!(await confirmar('Apagar este comentário?', 'Apagar'))) return
    try { await pedir('apagar-comentario', { comentario: id }) } catch (x) { setErro((x as Error).message) }
  }
  const lista = falas.filter(f => todos || f.cap === atual).sort((a, b) => Number(b.versao === versao) - Number(a.versao === versao) || a.bloco - b.bloco || a.ini - b.ini || a.criadoEm - b.criadoEm)
  return (
    <aside className="b-lado b-falas" aria-label="Comentários">
      <div className="b-topo"><strong>Comentários</strong><button aria-label="Fechar os comentários" onClick={fechar}>×</button></div>
      {rascunho && alvo && (
        <form onSubmit={enviar}>
          <p className="b-dica">{rascunho.editando ? 'Mudando o seu comentário' : 'trecho' in alvo ? nomeDo(alvo.cap) : alvo.cap ? `Sobre o capítulo inteiro: ${nomeDo(alvo.cap)}` : 'Sobre a obra inteira'}</p>
          {'trecho' in alvo && <><blockquote>{alvo.trecho}</blockquote>{!rascunho.editando && <p className="b-dica">Para trocar o trecho, selecione outro no texto.</p>}</>}
          <label>Categoria<select value={rascunho.categoria} onChange={e => setRascunho({ ...rascunho, categoria: e.target.value as Categoria })}>{Object.entries(CATEGORIAS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</select></label>
          <label>Comentário<textarea ref={campo} rows={4} maxLength={MAX_COMENTARIO} value={rascunho.texto} placeholder={rascunho.categoria === 'favorito' ? 'Opcional: o que fez este trecho ser seu favorito' : ''} onChange={e => setRascunho({ ...rascunho, texto: e.target.value })} /></label>
          <div className="acoes"><button type="button" onClick={() => { setRascunho(null); setErro('') }}>Cancelar</button><button className="primario" disabled={ocupado || (!rascunho.texto.trim() && !(rascunho.categoria === 'favorito' && alvo.bloco >= 0))}>{ocupado ? 'Enviando…' : rascunho.editando ? 'Salvar' : 'Enviar'}</button></div>
        </form>
      )}
      {erro && <p className="b-recado" role="alert">{erro}</p>}
      {!alvo && <>
        <p className="b-dica">{sala.leitor.comentar ? 'Selecione um trecho do texto para comentar, ou toque num parágrafo para comentá-lo inteiro (no computador, use o + ao lado dele).' : sala.leitor.geral ? '' : 'O autor não abriu os comentários nesta leitura.'}</p>
        {sala.leitor.geral && <button onClick={() => comecar({ cap: '', bloco: -1 })}>Comentar a obra</button>}
      </>}
      <div className="acoes b-filtro"><button aria-pressed={!todos} onClick={() => setTodos(false)}>Neste capítulo</button><button aria-pressed={todos} onClick={() => setTodos(true)}>Todos ({falas.length})</button></div>
      {!lista.length && <p className="b-dica">Nenhum comentário {todos ? 'ainda' : 'neste capítulo'}.</p>}
      <ul>{lista.map(f => (
        <li key={f.id} id={'fala-' + f.id} className={f.id === aceso ? 'aceso' : ''}>
          <small>{novas.includes(f.id) && <b className="selo-novo">NOVO</b>} {f.meu ? 'Você' : f.de} · {CATEGORIAS[f.categoria as Categoria] ?? f.categoria} · {ALVOS[f.alvo]}{todos && f.cap && ` · ${f.capTitulo}`}{f.versao !== versao && ` · versão ${f.versao}`} · {dataHora(f.criadoEm)}{f.meu && f.estado !== 'pendente' && ` · ${ESTADOS_COMENTARIO[f.estado]}`}</small>
          {f.trecho && <blockquote>{f.trecho}</blockquote>}
          {!f.trecho && !todos && <small>{f.cap ? 'Sobre o capítulo' : 'Sobre a obra'}</small>}
          {f.texto && <p>{f.texto}</p>}
          {f.resposta && <div className="b-resposta"><small>Resposta do autor</small><p>{f.resposta}</p></div>}
          <div className="acoes">
            {f.bloco >= 0 && f.versao === versao && <button className="link" onClick={() => irAoTrecho(f)}>Ir para o trecho</button>}
            {f.meu && f.estado === 'pendente' && !f.resposta && !rascunho && <><button className="link" onClick={() => { setErro(''); setRascunho({ editando: f.id, envio: '', versao: f.versao, texto: f.texto, categoria: f.categoria as Categoria, alvo: f.bloco >= 0 ? { cap: f.cap, bloco: f.bloco, ini: f.ini, blocoFim: f.blocoFim, fim: f.fim, trecho: f.trecho } : { cap: f.cap, bloco: -1 } }) }}>Editar</button><button className="link" onClick={() => void apagar(f.id)}>Apagar</button></>}
          </div>
        </li>
      ))}</ul>
    </aside>
  )
}

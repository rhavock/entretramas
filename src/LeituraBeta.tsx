// A sala vista por quem lê: o convite, a leitura e os comentários. Abre pelo link, com ou sem conta no Entretramas, e por
// isso não usa nada da oficina. O serviço confere o acesso a cada pedido; aqui só se desenha o que ele entregou.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { guardarChave, pedirLeitura, type CapituloLido, type ConviteAberto, type FalaDaLeitura, type LeituraAberta } from './beta'
import { CATEGORIAS, ESTADOS_COMENTARIO, LIDO, MAX_COMENTARIO, textoDoBloco, trechoDe, type Categoria } from './betaRegras'
import Entrada from './Entrada'
import { LinkPrivacidade } from './Privacidade'
import { useApp } from './store'
import { selecaoEm, TextoBeta } from './TextoBeta'
import { confirmar, Dialogos } from './ui'
import logo from './logo.png'

const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long' })
const GAVETA = 'entretramas:beta:leitura'
interface Gosto { tam: number; entre: number; tema: 'claro' | 'escuro' }
function lerGosto(): Gosto {
  const padrao: Gosto = { tam: 19, entre: 1.7, tema: matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro' }
  try { const g = JSON.parse(localStorage.getItem(GAVETA) ?? '{}'); return { tam: g.tam >= 14 && g.tam <= 32 ? g.tam : padrao.tam, entre: g.entre >= 1.3 && g.entre <= 2.4 ? g.entre : padrao.entre, tema: g.tema === 'claro' || g.tema === 'escuro' ? g.tema : padrao.tema } } catch { return padrao }
}
type Alvo = { cap: string; bloco: number; ini: number; blocoFim: number; fim: number; trecho: string } | { cap: string; bloco: -1 }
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
  useEffect(() => {
    const antes = document.title, m = document.createElement('meta')
    m.name = 'robots'; m.content = 'noindex, nofollow, noarchive'
    document.head.append(m); document.title = 'Leitura reservada · Entretramas'
    return () => { m.remove(); document.title = antes }
  }, [])
  if (r?.estado === 'sala') return <><Sala codigo={codigo} sala={r} abrir={abrir} fechou={fechou} sair={sair} /><Dialogos /></>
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

function Sala({ codigo, sala, abrir, fechou, sair }: { codigo: string; sala: LeituraAberta; abrir(): Promise<void>; fechou(m: string): void; sair(): void }) {
  const [gosto, setGosto] = useState(lerGosto)
  useEffect(() => { try { localStorage.setItem(GAVETA, JSON.stringify(gosto)) } catch { /* vale só para esta visita */ } }, [gosto])
  const [capId, setCapId] = useState(sala.posicao?.cap ?? sala.capitulos[0]?.id ?? '')
  const [cap, setCap] = useState<CapituloLido | null>(null)
  const [erro, setErro] = useState('')
  const [andou, setAndou] = useState({ pct: sala.pct, concluidos: sala.concluidos, total: sala.total })
  const [lidos, setLidos] = useState<Record<string, number>>(() => Object.fromEntries(sala.capitulos.map(c => [c.id, c.lido])))
  const [falas, setFalas] = useState<FalaDaLeitura[]>(sala.comentarios)
  const [painel, setPainel] = useState<'' | 'capitulos' | 'comentarios' | 'letra'>('')
  const [alvo, setAlvo] = useState<Alvo | null>(null)
  const [sel, setSel] = useState<ReturnType<typeof selecaoEm>>(null)
  const [aceso, setAceso] = useState('')
  const rolo = useRef<HTMLElement>(null), folha = useRef<HTMLDivElement>(null)
  /** o parágrafo a que a tela volta quando o capítulo chegar */
  const voltarA = useRef(sala.posicao?.bloco ?? 0)
  const tratar = useCallback((e: unknown) => {
    const f = e as Falha
    // acesso revogado, vencido ou encerrado: o texto sai da tela na hora
    if (f.status === 403 || f.status === 404) fechou(f.message); else if (f.status === 401) void abrir(); else setErro(f.message)
  }, [abrir, fechou])

  // a versão nova chega quando a sala é reaberta: o que estava na tela dá lugar a ela
  useEffect(() => { setFalas(sala.comentarios); setAndou({ pct: sala.pct, concluidos: sala.concluidos, total: sala.total }); setLidos(Object.fromEntries(sala.capitulos.map(c => [c.id, c.lido]))) }, [sala])
  const existe = sala.capitulos.some(c => c.id === capId), atual = existe ? capId : sala.capitulos[0]?.id ?? ''
  useEffect(() => {
    if (!atual) return
    let vivo = true
    setCap(null); setErro(''); setSel(null)
    pedirLeitura<CapituloLido>(codigo, 'capitulo', { cap: atual }).then(c => { if (!vivo) return; setCap(c); if (c.versao !== sala.versao) void abrir() }).catch(e => vivo && tratar(e))
    return () => { vivo = false }
  }, [codigo, atual, sala.versao, abrir, tratar])

  const irPara = (id: string, bloco = 0) => {
    setPainel(''); setAlvo(null)
    if (id === atual) return rolarAte(bloco)
    voltarA.current = bloco; setCapId(id)
  }
  const rolarAte = (bloco: number) => {
    const el = folha.current?.querySelector<HTMLElement>(`[data-b="${bloco}"]`), r = rolo.current
    if (r) r.scrollTop = bloco > 0 && el ? r.scrollTop + el.getBoundingClientRect().top - r.getBoundingClientRect().top - 24 : 0
  }
  useEffect(() => { if (cap) { rolarAte(voltarA.current); voltarA.current = 0 } }, [cap])

  // ---------- progresso: o parágrafo do alto da tela e quanto do capítulo já passou por ela ----------
  const enviado = useRef('')
  const medir = useCallback(() => {
    const r = rolo.current, t = folha.current?.querySelector('.beta-texto')
    if (!r || !t || !cap || t.getBoundingClientRect().height === 0) return null
    const alto = r.getBoundingClientRect().top, tr = t.getBoundingClientRect()
    const fracao = Math.min(1, Math.max(0, (r.getBoundingClientRect().bottom - tr.top) / tr.height))
    const b = [...t.querySelectorAll<HTMLElement>('[data-b]')].find(x => x.getBoundingClientRect().bottom > alto + 20)
    return { cap: cap.id, bloco: Number(b?.dataset.b ?? 0), fracao: fracao >= LIDO ? 1 : Math.round(fracao * 1000) / 1000 }
  }, [cap])
  const salvar = useCallback(async (saindo = false) => {
    const m = medir(), marca = JSON.stringify(m)
    if (!m || marca === enviado.current) return
    enviado.current = marca
    try {
      const p = await pedirLeitura<{ pct: number; concluidos: number; total: number }>(codigo, 'progresso', m, saindo)
      setAndou(p); setLidos(l => ({ ...l, [m.cap]: Math.max(l[m.cap] ?? 0, m.fracao) }))
    } catch (e) { enviado.current = ''; if ((e as Falha).status === 403) tratar(e) /* sem internet: a próxima parada tenta de novo */ }
  }, [codigo, medir, tratar])
  useEffect(() => {
    if (!cap) return
    const r = rolo.current!
    // um capítulo que só passou pela tela não conta: é preciso ficar um pouco nele
    let t = setTimeout(() => void salvar(), 4000)
    const rolou = () => { clearTimeout(t); t = setTimeout(() => void salvar(), 1200) }
    const saiu = () => { if (document.visibilityState === 'hidden') void salvar(true) }
    r.addEventListener('scroll', rolou, { passive: true }); document.addEventListener('visibilitychange', saiu)
    return () => { clearTimeout(t); r.removeEventListener('scroll', rolou); document.removeEventListener('visibilitychange', saiu) }
  }, [cap, salvar])

  // ---------- comentar ----------
  const podeTrecho = sala.leitor.comentar
  useEffect(() => {
    if (!podeTrecho) return
    let t = 0
    const mudou = () => { clearTimeout(t); t = window.setTimeout(() => setSel(selecaoEm(folha.current)), 180) }
    document.addEventListener('selectionchange', mudou)
    return () => { clearTimeout(t); document.removeEventListener('selectionchange', mudou) }
  }, [podeTrecho])
  const comentarSelecao = () => {
    if (!sel || !cap) return
    setAlvo({ cap: cap.id, bloco: sel.bloco, ini: sel.ini, blocoFim: sel.blocoFim, fim: sel.fim, trecho: trechoDe(cap.blocos, sel.bloco, sel.ini, sel.blocoFim, sel.fim) })
    setPainel('comentarios'); setSel(null); getSelection()?.removeAllRanges()
  }
  const comentarParagrafo = useCallback((b: number) => {
    if (!cap) return
    const t = textoDoBloco(cap.blocos[b])
    setAlvo({ cap: cap.id, bloco: b, ini: 0, blocoFim: b, fim: t.length, trecho: trechoDe(cap.blocos, b, 0, b, t.length) }); setPainel('comentarios')
  }, [cap])
  const tocar = useCallback((id: string) => { setPainel('comentarios'); setAlvo(null); setAceso(id); setTimeout(() => document.getElementById('fala-' + id)?.scrollIntoView({ block: 'center' }), 60) }, [])
  const marcas = useMemo(() => cap ? falas.filter(f => f.cap === cap.id && f.versao === cap.versao && f.bloco >= 0).map(f => ({ id: f.id, bloco: f.bloco, ini: f.ini, blocoFim: f.blocoFim, fim: f.fim, classe: (f.meu ? 'meu' : 'outro') + (f.id === aceso ? ' aceso' : '') })) : [], [falas, cap, aceso])
  // a marca d'água leva o nome de quem lê: uma foto da tela diz de quem era
  const agua = useMemo(() => {
    const t = `${sala.leitor.marca} · ${new Date().toLocaleDateString('pt-BR')}`.replace(/[<>&"]/g, c => `&#${c.charCodeAt(0)};`)
    const w = Math.max(320, t.length * 10)
    return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="210"><text x="50%" y="50%" text-anchor="middle" transform="rotate(-24 ${w / 2} 105)" font-family="sans-serif" font-size="15" fill="${gosto.tema === 'escuro' ? '#fff' : '#000'}">${t}</text></svg>`)}")`
  }, [sala.leitor.marca, gosto.tema])
  const [ligado, setLigado] = useState('')
  const vincular = async () => {
    if (!(await confirmar('Levar para a sua conta o que você já leu e comentou aqui? A partir daí, esta leitura abre com a conta, em qualquer aparelho.', 'Levar para a conta', false))) return
    try { await pedirLeitura(codigo, 'aceitar', { conta: true, termo: true }); await abrir(); setLigado('Pronto: esta leitura agora está na sua conta.') } catch (e) { setErro((e as Error).message) }
  }

  const n = sala.capitulos.findIndex(c => c.id === atual), antes = sala.capitulos[n - 1], depois = sala.capitulos[n + 1]
  const barrar = (e: { preventDefault(): void }) => e.preventDefault()
  const abre = (p: typeof painel) => { setPainel(x => (x === p ? '' : p)); setAlvo(null) }
  return (
    <div className="beta-leitura" data-tema={gosto.tema} style={{ '--b-tam': gosto.tam + 'px', '--b-entre': gosto.entre } as React.CSSProperties}>
      <header>
        <button className="b-caps" aria-expanded={painel === 'capitulos'} onClick={() => abre('capitulos')}><span aria-hidden="true">☰</span> <span className="nome">{sala.capitulos[n]?.titulo ?? sala.titulo}</span></button>
        <span className="b-pct" title={`${andou.concluidos} de ${andou.total} capítulos`}>{andou.pct}%</span>
        <button aria-expanded={painel === 'letra'} aria-label="Letra e cor da página" title="Letra e cor da página" onClick={() => abre('letra')}>Aa</button>
        <button aria-expanded={painel === 'comentarios'} aria-label={`Comentários (${falas.length})`} title="Comentários" onClick={() => abre('comentarios')}><span aria-hidden="true">✎</span> {falas.length || ''}</button>
        <i className="b-barra" style={{ width: andou.pct + '%' }} role="progressbar" aria-label="Progresso estimado da leitura" aria-valuemin={0} aria-valuemax={100} aria-valuenow={andou.pct} />
      </header>
      {painel === 'letra' && (
        <div className="b-letra" role="group" aria-label="Letra e cor da página">
          <label>Tamanho da letra<input type="range" min={14} max={32} value={gosto.tam} onChange={e => setGosto({ ...gosto, tam: +e.target.value })} /></label>
          <label>Espaço entre linhas<input type="range" min={1.3} max={2.4} step={.1} value={gosto.entre} onChange={e => setGosto({ ...gosto, entre: +e.target.value })} /></label>
          <div className="acoes">{(['claro', 'escuro'] as const).map(t => <button key={t} aria-pressed={gosto.tema === t} onClick={() => setGosto({ ...gosto, tema: t })}>{t === 'claro' ? 'Claro' : 'Escuro'}</button>)}</div>
        </div>
      )}
      <div className="b-corpo">
        {painel === 'capitulos' && (
          <nav className="b-lado" aria-label="Capítulos">
            <strong>{sala.titulo}</strong>{sala.autor && <small>de {sala.autor}</small>}
            <ol>{sala.capitulos.map(c => <li key={c.id}><button aria-current={c.id === atual ? 'page' : undefined} onClick={() => irPara(c.id)}><span>{c.titulo}</span><small>{(lidos[c.id] ?? 0) >= LIDO ? '✓ lido' : lidos[c.id] ? Math.round(lidos[c.id] * 100) + '%' : ''}</small></button></li>)}</ol>
            <button className="link" onClick={sair}>Sair da leitura</button>
          </nav>
        )}
        <main ref={rolo} tabIndex={-1} onCopy={barrar} onCut={barrar} onDragStart={barrar} onContextMenu={e => { if ((e.nativeEvent as PointerEvent).pointerType === 'mouse') e.preventDefault() }}>
          <div className="b-folha" ref={folha}>
            {!!sala.prazo && sala.prazo - Date.now() < 7 * 86_400_000 && <p className="b-recado">Esta leitura fica aberta até {dia(sala.prazo)}.</p>}
            {sala.versao > 1 && n === 0 && <p className="b-recado">Versão {sala.versao}, de {dia(sala.versaoEm)}.{sala.nota && ` ${sala.nota}`}</p>}
            {sala.podeVincular && <p className="b-recado">Você está na sua conta do Entretramas. <button className="link" onClick={vincular}>Guardar esta leitura nela</button></p>}
            {ligado && <p className="b-recado" role="status">{ligado}</p>}
            {erro && <p className="b-recado" role="alert">{erro} {!cap && <button className="link" onClick={() => void abrir()}>Tentar de novo</button>}</p>}
            {!sala.capitulos.length && <p>O autor ainda não liberou nenhum capítulo desta versão para você.</p>}
            {!cap && !erro && !!atual && <p role="status">Abrindo o capítulo…</p>}
            {cap && <>
              <h1>{cap.titulo}</h1>
              {cap.sub && <p className="b-sub">{cap.sub}</p>}
              <TextoBeta blocos={cap.blocos} marcas={marcas} aoTocar={tocar} aoComentar={podeTrecho ? comentarParagrafo : undefined} />
              <div className="b-fim">
                {sala.leitor.geral && <button onClick={() => { setAlvo({ cap: cap.id, bloco: -1 }); setPainel('comentarios') }}>Comentar o capítulo</button>}
                {antes && <button onClick={() => { void salvar(); irPara(antes.id) }}>← Anterior</button>}
                {depois ? <button className="primario" onClick={() => { void salvar(); irPara(depois.id) }}>Próximo: {depois.titulo} →</button>
                  : <p>{andou.pct >= 100 ? 'Você chegou ao fim. Obrigado pela leitura!' : 'Este é o último capítulo liberado para você.'}</p>}
              </div>
            </>}
          </div>
        </main>
        <div className="b-agua" aria-hidden="true" style={{ backgroundImage: agua }} />
        {painel === 'comentarios' && <Falas {...{ codigo, sala, falas, setFalas, alvo, setAlvo, atual, aceso, irPara, tratar }} versao={cap?.versao ?? sala.versao} fechar={() => { setPainel(''); setAlvo(null) }} />}
      </div>
      {sel && !alvo && <button className="b-comentar primario" style={{ '--x': Math.min(innerWidth - 90, Math.max(90, sel.lugar.left + sel.lugar.width / 2)) + 'px', '--y': Math.max(60, sel.lugar.top - 46) + 'px' } as React.CSSProperties} onMouseDown={barrar} onClick={comentarSelecao}>Comentar o trecho</button>}
      <p className="b-impresso">Esta leitura é reservada e não pode ser impressa.</p>
    </div>
  )
}

function Falas({ codigo, sala, falas, setFalas, alvo, setAlvo, atual, aceso, irPara, tratar, versao, fechar }: { codigo: string; sala: LeituraAberta; falas: FalaDaLeitura[]; setFalas(f: FalaDaLeitura[]): void; alvo: Alvo | null; setAlvo(a: Alvo | null): void; atual: string; aceso: string; irPara(cap: string, bloco?: number): void; tratar(e: unknown): void; versao: number; fechar(): void }) {
  const [texto, setTexto] = useState('')
  const [categoria, setCategoria] = useState<Categoria>('duvida')
  const [todos, setTodos] = useState(false)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const campo = useRef<HTMLTextAreaElement>(null)
  useEffect(() => { if (alvo) { campo.current?.focus(); setCategoria(c => (alvo.bloco < 0 ? 'geral' : c === 'geral' ? 'duvida' : c)) } }, [alvo])
  const enviar = async (e: FormEvent) => {
    e.preventDefault()
    if (!alvo) return
    setOcupado(true); setErro('')
    try {
      const { trecho: _t, ...onde } = { trecho: '', ...alvo }
      const r = await pedirLeitura<{ comentarios: FalaDaLeitura[] }>(codigo, 'comentar', { ...onde, versao, categoria, texto })
      setFalas(r.comentarios); setTexto(''); setAlvo(null)
    } catch (x) { if ((x as Falha).status === 401) tratar(x); else setErro((x as Error).message) } finally { setOcupado(false) }
  }
  const apagar = async (id: string) => {
    if (!(await confirmar('Apagar este comentário?', 'Apagar'))) return
    try { setFalas((await pedirLeitura<{ comentarios: FalaDaLeitura[] }>(codigo, 'apagar-comentario', { comentario: id })).comentarios) } catch (x) { setErro((x as Error).message) }
  }
  const lista = falas.filter(f => todos || f.cap === atual).sort((a, b) => Number(b.versao === versao) - Number(a.versao === versao) || a.bloco - b.bloco || a.criadoEm - b.criadoEm)
  return (
    <aside className="b-lado b-falas" aria-label="Comentários">
      <div className="b-topo"><strong>Comentários</strong><button aria-label="Fechar os comentários" onClick={fechar}>×</button></div>
      {alvo && (
        <form onSubmit={enviar}>
          {alvo.bloco >= 0 && 'trecho' in alvo ? <blockquote>{alvo.trecho}</blockquote> : <p className="b-dica">{alvo.cap ? 'Sobre o capítulo inteiro' : 'Sobre a obra inteira'}</p>}
          <label>Tipo<select value={categoria} onChange={e => setCategoria(e.target.value as Categoria)}>{Object.entries(CATEGORIAS).map(([id, nome]) => <option key={id} value={id}>{nome}</option>)}</select></label>
          <label>Comentário<textarea ref={campo} rows={4} maxLength={MAX_COMENTARIO} value={texto} placeholder={categoria === 'favorito' ? 'Opcional: o que fez este trecho ser seu favorito' : ''} onChange={e => setTexto(e.target.value)} /></label>
          <div className="acoes"><button type="button" onClick={() => setAlvo(null)}>Cancelar</button><button className="primario" disabled={ocupado || (!texto.trim() && !(categoria === 'favorito' && alvo.bloco >= 0))}>Enviar</button></div>
        </form>
      )}
      {erro && <p className="b-recado" role="alert">{erro}</p>}
      {!alvo && <>
        <p className="b-dica">{sala.leitor.comentar ? 'Selecione um trecho do texto, ou use o + ao lado do parágrafo, para comentar.' : sala.leitor.geral ? '' : 'O autor não abriu os comentários nesta leitura.'}</p>
        {sala.leitor.geral && <button onClick={() => setAlvo({ cap: '', bloco: -1 })}>Comentar a obra</button>}
      </>}
      <div className="acoes b-filtro"><button aria-pressed={!todos} onClick={() => setTodos(false)}>Neste capítulo</button><button aria-pressed={todos} onClick={() => setTodos(true)}>Todos ({falas.length})</button></div>
      {!lista.length && <p className="b-dica">Nenhum comentário {todos ? 'ainda' : 'neste capítulo'}.</p>}
      <ul>{lista.map(f => (
        <li key={f.id} id={'fala-' + f.id} className={f.id === aceso ? 'aceso' : ''}>
          <small>{f.meu ? 'Você' : f.de} · {CATEGORIAS[f.categoria as Categoria] ?? f.categoria}{f.versao !== versao && ` · versão ${f.versao}`}{f.meu && f.estado !== 'pendente' && ` · ${ESTADOS_COMENTARIO[f.estado]}`}</small>
          {f.trecho && (f.versao === versao ? <button className="b-trecho" title="Ir ao trecho" onClick={() => irPara(f.cap, f.bloco)}>{f.trecho}</button> : <blockquote>{f.trecho}</blockquote>)}
          {!f.trecho && <small>{f.cap ? 'Sobre ' + f.capTitulo : 'Sobre a obra'}</small>}
          {f.texto && <p>{f.texto}</p>}
          {f.resposta && <div className="b-resposta"><small>Resposta do autor</small><p>{f.resposta}</p></div>}
          {f.meu && f.estado === 'pendente' && !f.resposta && <button className="link" onClick={() => void apagar(f.id)}>Apagar</button>}
        </li>
      ))}</ul>
    </aside>
  )
}

// Comunidade: o mural onde quem tem conta compartilha ideias, dúvidas e experiências de escrita.
// As publicações ficam no serviço; a busca e a paginação são feitas lá, e esta tela recebe só a página pedida.
// Curtir, comentar e publicar aqui não rendem penas.
import { type Aviso as AvisoCatalogo, buscarAvisos, filaPorExtenso, FRASE_CATALOGO, naFila as naFilaDoCatalogo, useAvisosCatalogo } from './avisosCatalogo'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from './store'
import { Esperando, Modal, avisar, confirmar } from './ui'
import { irParaPerfil } from './Perfil'
import { EXIGE_CONVITE, identidade, STRELLA } from './extracao'

interface Marcado { nome: string; pid: string }
interface Aviso { id: string; tipo: 'curtiu' | 'comentou' | 'respondeu' | 'curtiu-c' | 'marcou' | 'seguidor' | 'feed-curtiu' | 'feed-comentou' | 'feed-respondeu' | 'beta-convite' | 'beta-versao' | 'beta-respondeu' | 'beta-aceitou' | 'beta-concluiu' | 'beta-comentou' | 'beta-questionario' | 'beta-avaliou'; /** para onde o aviso de leitura beta leva */ destino?: string; de: string; foto: number; pid?: string; post: string; comentario: string; trecho: string; criadoEm: number; novo: boolean }
interface Post { marcados: Marcado[]; id: string; texto: string; autor: string; sobre: string; meu: boolean; foto: number; imagem: boolean; criadoEm: number; editadoEm: number; curtidas: number; comentarios: number; curti: boolean }
interface Visao { fotos: string[]; eu: { nome: string; bio: string; foto: number; admin: boolean; denuncias: number; avisos: number }; total: number; pagina: number; paginas: number; porPagina: number; filtro?: { autor: string }; posts: Post[] }
interface Comentario { marcados: Marcado[]; id: string; pai: string; foto: number; curtidas: number; curti: boolean; autor: string; meu: boolean; texto: string; criadoEm: number; editadoEm: number }
interface Denuncia { id: string; post: string; comentario: string; motivo: string; criadoEm: number; por: string; texto: string; autor: string; imagem: boolean }
interface Moderacao { denuncias: Denuncia[]; numeros: { publicacoes: number; publicacoesSemana: number; ativosSemana: number; interacoesPorPublicacao: number; buscasSemana: number } }
interface Autor { pid: string; nome: string; sobre: string; foto: string; publicacoes: number; desde: number; eu: boolean }

const MAX_TEXTO = 5000, MAX_COMENTARIO = 1000

async function pedir<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/comunidade/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com a Comunidade. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'A Comunidade não respondeu agora. Tente de novo em instantes.')
  return j as T
}

/** "Há 15 minutos", "Há 3 horas", "Ontem" ou a data */
/** Uma publicação marcada para sair depois: enquanto a hora não chega, ela só existe para quem a escreveu. */
export const naFila = (em: number) => em > Date.now()
const quandoSai = (em: number) => new Date(em).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })
/** O momento mais próximo que o campo de data aceita, escrito na hora local, que é como ele lê e escreve. */
const horaNoCampo = (adiante = 60_000) => new Date(Date.now() + adiante - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 16)

export function haQuanto(em: number, agora = Date.now()) {
  const min = Math.floor((agora - em) / 60000)
  if (min < 1) return 'Agora há pouco'
  if (min < 60) return `Há ${min} ${min === 1 ? 'minuto' : 'minutos'}`
  const h = Math.floor(min / 60)
  if (h < 24) return `Há ${h} ${h === 1 ? 'hora' : 'horas'}`
  const d = Math.floor(h / 24)
  if (d === 1) return 'Ontem'
  if (d < 7) return `Há ${d} dias`
  return new Date(em).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
}
const iniciais = (nome: string) => nome.replace(/\([^)]*\)/g, ' ').trim().split(/\s+/).filter(Boolean).map(p => p[0]).filter((_, i, a) => i === 0 || i === a.length - 1).join('').toUpperCase() || '✦'
const plural = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`

/** Reduz a imagem escolhida antes de enviar: a Comunidade guarda uma versão leve, nunca o arquivo original. */
async function reduzir(arq: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.')
  const url = URL.createObjectURL(arq)
  try {
    const img = new Image()
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('Não foi possível abrir esta imagem.')); img.src = url })
    for (const [lado, q] of [[1200, 0.84], [1000, 0.78], [800, 0.72], [640, 0.65]] as const) {
      const k = Math.min(1, lado / Math.max(img.naturalWidth, img.naturalHeight))
      const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(img.naturalWidth * k)); cv.height = Math.max(1, Math.round(img.naturalHeight * k))
      const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height); g.drawImage(img, 0, 0, cv.width, cv.height)
      const dados = cv.toDataURL('image/jpeg', q)
      if (dados.length <= 600_000) return dados
    }
    throw new Error('A imagem é grande demais para a Comunidade. Tente uma menor.')
  } finally { URL.revokeObjectURL(url) }
}

/** A foto de perfil vai pequena e quadrada: o centro da imagem escolhida, com 160 px de lado. */
async function reduzirFoto(arq: File): Promise<string> {
  if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) throw new Error('Escolha uma imagem JPG, PNG ou WebP.')
  const url = URL.createObjectURL(arq)
  try {
    const img = new Image()
    await new Promise<void>((ok, falha) => { img.onload = () => ok(); img.onerror = () => falha(new Error('Não foi possível abrir esta imagem.')); img.src = url })
    const lado = Math.min(img.naturalWidth, img.naturalHeight), cv = document.createElement('canvas')
    cv.width = cv.height = 160
    const g = cv.getContext('2d')!; g.fillStyle = '#fff'; g.fillRect(0, 0, 160, 160); g.imageSmoothingQuality = 'high'
    g.drawImage(img, (img.naturalWidth - lado) / 2, (img.naturalHeight - lado) / 2, lado, lado, 0, 0, 160, 160)
    return cv.toDataURL('image/jpeg', 0.85)
  } finally { URL.revokeObjectURL(url) }
}

/** O texto de uma publicação, com as hashtags clicáveis (buscam pela hashtag). */
function Texto({ texto, buscar, marcados = [], verPessoa }: { texto: string; buscar?(t: string): void; marcados?: Marcado[]; verPessoa?(pid: string): void }) {
  const nomes = [...marcados].sort((a, b) => b.nome.length - a.nome.length).map(m => '@' + m.nome.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
  const partes = texto.split(new RegExp(`(#[\\p{L}\\p{N}_]{2,50}${nomes.length ? '|' + nomes.join('|') : ''})`, 'u'))
  return <p className="com-texto">{partes.map((p, i) => {
    if (i % 2 === 0) return p
    if (p.startsWith('#')) return buscar ? <button key={i} className="com-tag" title={`Buscar ${p}`} onClick={() => buscar(p)}>{p}</button> : p
    const m = marcados.find(x => '@' + x.nome === p)
    return m && verPessoa ? <button key={i} className="com-tag pessoa" title={`Ver o perfil de ${m.nome}`} onClick={() => verPessoa(m.pid)}>{p}</button> : <strong key={i}>{p}</strong>
  })}</p>
}

/** os códigos das pessoas marcadas que continuam no texto, para enviar junto */
const marcadosEm = (texto: string, lista: Marcado[]) => lista.filter(m => texto.includes('@' + m.nome)).map(m => m.pid)

/** Caixa de texto que sugere pessoas quando se digita @: escolher uma delas marca a pessoa, que é avisada. */
function AreaMarcavel({ value, onChange, marcados, setMarcados, ...resto }: { value: string; onChange(v: string): void; marcados: Marcado[]; setMarcados(m: Marcado[]): void; rows?: number; maxLength?: number; placeholder?: string; 'aria-label'?: string; autoFocus?: boolean }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const [sug, setSug] = useState<{ termo: string; pessoas: (Marcado & { foto?: string })[]; i: number } | null>(null)
  const vez = useRef(0)
  const olhar = (texto: string, cursor: number) => {
    const m = /(?:^|\s)@([^\s@][^@\n]{0,29})$/.exec(texto.slice(0, cursor))
    const n = ++vez.current
    if (!m) { setSug(null); return }
    const termo = m[1]
    setTimeout(async () => {
      if (n !== vez.current) return
      try {
        const r = await pedir<{ pessoas: (Marcado & { foto: number })[]; fotos: string[] }>('pessoas', { termo })
        if (n === vez.current) setSug(r.pessoas.length ? { termo, pessoas: r.pessoas.map(x => ({ nome: x.nome, pid: x.pid, foto: r.fotos[x.foto] })), i: 0 } : null)
      } catch { if (n === vez.current) setSug(null) }
    }, 180)
  }
  const escolher = (m: Marcado) => {
    const el = area.current!, antes = value.slice(0, el.selectionStart), ini = antes.length - sug!.termo.length - 1
    const novo = value.slice(0, ini) + '@' + m.nome + ' ' + value.slice(el.selectionStart)
    onChange(novo); if (!marcados.some(x => x.pid === m.pid)) setMarcados([...marcados, { nome: m.nome, pid: m.pid }])
    setSug(null); vez.current++
    const pos = ini + m.nome.length + 2
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(pos, pos) })
  }
  return (
    <div className="com-area">
      <textarea ref={area} {...resto} value={value} aria-autocomplete="list" aria-expanded={!!sug}
        onChange={e => { onChange(e.target.value); olhar(e.target.value, e.target.selectionStart) }}
        onBlur={() => setTimeout(() => setSug(null), 150)}
        onKeyDown={e => {
          if (!sug) return
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); setSug({ ...sug, i: (sug.i + (e.key === 'ArrowDown' ? 1 : sug.pessoas.length - 1)) % sug.pessoas.length }) }
          else if (e.key === 'Enter' || e.key === 'Tab') { e.preventDefault(); escolher(sug.pessoas[sug.i]) }
          else if (e.key === 'Escape') { e.stopPropagation(); setSug(null) }
        }} />
      {sug && (
        <ul className="com-sugestoes" role="listbox" aria-label="Pessoas para marcar">
          {sug.pessoas.map((x, i) => <li key={x.pid} role="option" aria-selected={i === sug.i} className={i === sug.i ? 'ativo' : ''} onMouseDown={e => { e.preventDefault(); escolher(x) }}><Avatar nome={x.nome} foto={x.foto} /> {x.nome}</li>)}
        </ul>
      )}
    </div>
  )
}

function Avatar({ nome, foto }: { nome: string; foto?: string }) { return foto ? <img className="com-avatar" src={foto} alt="" /> : <span className="com-avatar" aria-hidden="true">{iniciais(nome)}</span> }

function ImagemDoPost({ post }: { post: string }) {
  const [dados, setDados] = useState('')
  const [aberta, setAberta] = useState(false)
  useEffect(() => { let vivo = true; pedir<{ dados: string }>('imagem', { post }).then(r => { if (vivo) setDados(r.dados) }).catch(() => {}); return () => { vivo = false } }, [post])
  if (!dados) return <div className="com-imagem vazia" aria-label="Carregando a imagem" />
  return (
    <>
      <button className="com-imagem" onClick={() => setAberta(true)} title="Ampliar a imagem"><img src={dados} alt="Imagem da publicação" /></button>
      {aberta && <Modal titulo="Imagem da publicação" onClose={() => setAberta(false)} largo><img className="com-imagem-grande" src={dados} alt="Imagem da publicação" /></Modal>}
    </>
  )
}

function Denunciar({ alvo, onClose }: { alvo: { post: string; comentario?: string }; onClose(): void }) {
  const [motivo, setMotivo] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const enviar = async () => {
    setOcupado(true)
    try { await pedir('denunciar', { ...alvo, motivo }); onClose(); void avisar('Denúncia enviada. A moderação vai analisar o conteúdo. Obrigado por ajudar a cuidar da Comunidade.') }
    catch (e) { void avisar((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <Modal titulo={alvo.comentario ? 'Denunciar comentário' : 'Denunciar publicação'} onClose={onClose}>
      <p className="dica">A denúncia vai para a moderação do Entretramas. Quem publicou não fica sabendo quem denunciou.</p>
      <label>O que há de errado? (opcional)
        <textarea rows={3} maxLength={400} value={motivo} onChange={e => setMotivo(e.target.value)} placeholder="Ex.: ofensa, plágio, propaganda, conteúdo impróprio…" autoFocus />
      </label>
      <div className="acoes"><button onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado} onClick={enviar}>Enviar denúncia</button></div>
    </Modal>
  )
}

function Comentarios({ post, admin, aoContar, verPessoa, destaque }: { post: string; admin: boolean; aoContar(n: number): void; verPessoa(pid: string): void; destaque?: string }) {
  const [lista, setLista] = useState<Comentario[] | null>(null)
  const [fotos, setFotos] = useState<string[]>([])
  const [erro, setErro] = useState('')
  const [texto, setTexto] = useState('')
  const [marc, setMarc] = useState<Marcado[]>([])
  const [resposta, setResposta] = useState<{ pai: string; texto: string; marcados: Marcado[] } | null>(null)
  const [edicao, setEdicao] = useState<{ id: string; texto: string; marcados: Marcado[] } | null>(null)
  const [denuncia, setDenuncia] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const receber = (r: { comentarios: Comentario[]; fotos?: string[] }) => { setFotos(r.fotos ?? []); setLista(r.comentarios); aoContar(r.comentarios.length); setErro('') }
  const agir = async (rota: string, corpo: Record<string, unknown>) => {
    setOcupado(true)
    try { receber(await pedir(rota, corpo)); return true } catch (e) { setErro((e as Error).message); return false } finally { setOcupado(false) }
  }
  useEffect(() => { void agir('comentarios', { post }) }, [post]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!lista) return <p className="dica">{erro || 'Carregando os comentários…'}</p>
  const um = (c: Comentario, filho = false) => (
    <li key={c.id} className={(filho ? 'resposta' : '') + (destaque === c.id ? ' destaque' : '')}>
      <Avatar nome={c.autor} foto={fotos[c.foto]} />
      <div className="com-balao">
        <div className="com-quem"><strong>{c.autor}</strong> <span className="dica">{haQuanto(c.criadoEm)}{c.editadoEm ? ' · editado' : ''}</span></div>
        {edicao?.id === c.id ? (
          <div className="com-linha">
            <AreaMarcavel rows={2} maxLength={MAX_COMENTARIO} value={edicao.texto} onChange={t => setEdicao(e => e && { ...e, texto: t })} marcados={edicao.marcados} setMarcados={m => setEdicao(e => e && { ...e, marcados: m })} aria-label="Editar comentário" autoFocus />
            <button className="primario" disabled={ocupado || !edicao.texto.trim()} onClick={async () => { if (await agir('editar-comentario', { id: c.id, texto: edicao.texto, marcados: marcadosEm(edicao.texto, edicao.marcados) })) setEdicao(null) }}>Salvar</button>
            <button onClick={() => setEdicao(null)}>Cancelar</button>
          </div>
        ) : <Texto texto={c.texto} marcados={c.marcados} verPessoa={verPessoa} />}
        <div className="com-mini">
          <button className={'com-curtir' + (c.curti ? ' ativo' : '')} aria-pressed={c.curti} disabled={ocupado} onClick={() => agir('curtir-comentario', { id: c.id })} title={c.curti ? 'Tirar a curtida' : 'Curtir este comentário'}>{c.curti ? '♥' : '♡'} {c.curtidas ? plural(c.curtidas, 'curtida', 'curtidas') : 'Curtir'}</button>
          <button className="link" onClick={() => setResposta({ pai: c.pai || c.id, texto: '', marcados: [] })}>Responder</button>
          {c.meu && <button className="link" onClick={() => setEdicao({ id: c.id, texto: c.texto, marcados: c.marcados })}>Editar</button>}
          {(c.meu || admin) && <button className="link perigo" onClick={async () => { if (await confirmar(c.meu ? 'Excluir este comentário? As respostas a ele saem junto.' : 'Remover este comentário da Comunidade? As respostas a ele saem junto.', c.meu ? 'Excluir' : 'Remover')) void agir('excluir-comentario', { id: c.id }) }}>{c.meu ? 'Excluir' : 'Remover'}</button>}
          {!c.meu && <button className="link" onClick={() => setDenuncia(c.id)}>Denunciar</button>}
        </div>
      </div>
    </li>
  )
  return (
    <div className="com-comentarios">
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <ul>
        {lista.filter(c => !c.pai).map(c => (
          <li key={c.id} className="com-fio">
            <ul>
              {um(c)}
              {lista.filter(r => r.pai === c.id).map(r => um(r, true))}
              {resposta?.pai === c.id && (
                <li className="resposta com-linha">
                  <AreaMarcavel rows={2} maxLength={MAX_COMENTARIO} value={resposta.texto} onChange={t => setResposta(r => r && { ...r, texto: t })} marcados={resposta.marcados} setMarcados={m => setResposta(r => r && { ...r, marcados: m })} placeholder={`Responder a ${c.autor}…`} aria-label="Escrever resposta" autoFocus />
                  <button className="primario" disabled={ocupado || !resposta.texto.trim()} onClick={async () => { if (await agir('comentar', { post, pai: c.id, texto: resposta.texto, marcados: marcadosEm(resposta.texto, resposta.marcados) })) setResposta(null) }}>Responder</button>
                  <button onClick={() => setResposta(null)}>Cancelar</button>
                </li>
              )}
            </ul>
          </li>
        ))}
      </ul>
      {!lista.length && <p className="dica">Ninguém comentou ainda. Comece a conversa.</p>}
      <div className="com-linha">
        <AreaMarcavel rows={2} maxLength={MAX_COMENTARIO} value={texto} onChange={setTexto} marcados={marc} setMarcados={setMarc} placeholder="Escreva um comentário… Use @ para marcar alguém." aria-label="Escrever comentário" />
        <button className="primario" disabled={ocupado || !texto.trim()} onClick={async () => { if (await agir('comentar', { post, texto, marcados: marcadosEm(texto, marc) })) { setTexto(''); setMarc([]) } }}>Comentar</button>
      </div>
      {denuncia && <Denunciar alvo={{ post, comentario: denuncia }} onClose={() => setDenuncia('')} />}
    </div>
  )
}

function Cartao({ p, foto, admin, buscar, verAutor, recarregar, mudar, destaque }: { p: Post; foto?: string; admin: boolean; buscar(t: string): void; verAutor(alvo: { post?: string; pid?: string }): void; recarregar(): void; mudar(p: Post): void; /** comentário a destacar: a publicação já abre com os comentários à mostra */ destaque?: string }) {
  const [aberto, setAberto] = useState(destaque !== undefined)
  const [edicao, setEdicao] = useState<{ texto: string; tirarImagem: boolean; marcados: Marcado[] } | null>(null)
  const [denuncia, setDenuncia] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const curtir = async () => {
    setOcupado(true)
    try { const r = await pedir<{ curtidas: number; curti: boolean }>('curtir', { post: p.id }); mudar({ ...p, ...r }); setErro('') }
    catch (e) { setErro((e as Error).message); recarregar() } finally { setOcupado(false) }
  }
  const salvar = async () => {
    if (!edicao) return
    setOcupado(true)
    try { await pedir('editar', { id: p.id, texto: edicao.texto, tirarImagem: edicao.tirarImagem, marcados: marcadosEm(edicao.texto, edicao.marcados) }); setEdicao(null); setErro(''); recarregar() }
    catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  const excluir = async () => {
    if (!(await confirmar(p.meu ? 'Excluir esta publicação? Os comentários e as curtidas saem junto, e não dá para desfazer.' : 'Remover esta publicação da Comunidade? Os comentários e as curtidas saem junto, e não dá para desfazer.', p.meu ? 'Excluir' : 'Remover'))) return
    try { await pedir('excluir', { id: p.id }); recarregar() } catch (e) { setErro((e as Error).message); recarregar() }
  }
  return (
    <article className="com-post">
      <header>
        <Avatar nome={p.autor} foto={foto} />
        <div className="com-quem">
          <button className="com-autor" onClick={() => verAutor({ post: p.id })} title="Ver o perfil de quem publicou">{p.autor}</button>
          <span className="dica">{naFila(p.criadoEm) ? <span className="com-fila">Na fila · sai {quandoSai(p.criadoEm)}</span> : <>{haQuanto(p.criadoEm)}{p.editadoEm ? ' · editado' : ''}</>}</span>
        </div>
        <div className="com-mini">
          {p.meu && !edicao && <button className="link" onClick={() => setEdicao({ texto: p.texto, tirarImagem: false, marcados: p.marcados })}>Editar</button>}
          {(p.meu || admin) && <button className="link perigo" onClick={excluir}>{p.meu ? 'Excluir' : 'Remover'}</button>}
          {!p.meu && <button className="link" onClick={() => setDenuncia(true)}>Denunciar</button>}
        </div>
      </header>
      {edicao ? (
        <div className="com-edicao">
          <AreaMarcavel rows={4} maxLength={MAX_TEXTO} value={edicao.texto} onChange={t => setEdicao(e => e && { ...e, texto: t })} marcados={edicao.marcados} setMarcados={m => setEdicao(e => e && { ...e, marcados: m })} aria-label="Editar publicação" autoFocus />
          {p.imagem && <label className="check"><input type="checkbox" checked={edicao.tirarImagem} onChange={e => setEdicao({ ...edicao, tirarImagem: e.target.checked })} /> Tirar a imagem desta publicação</label>}
          <div className="acoes"><button onClick={() => setEdicao(null)}>Cancelar</button><button className="primario" disabled={ocupado || (!edicao.texto.trim() && (!p.imagem || edicao.tirarImagem))} onClick={salvar}>Salvar</button></div>
        </div>
      ) : p.texto && <Texto texto={p.texto} buscar={buscar} marcados={p.marcados} verPessoa={pid => verAutor({ pid })} />}
      {p.imagem && !edicao?.tirarImagem && <ImagemDoPost post={p.id} />}
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      <footer>
        <button className={'com-acao' + (p.curti ? ' ativo' : '')} aria-pressed={p.curti} disabled={ocupado} onClick={curtir} title={p.curti ? 'Tirar a curtida' : 'Curtir'}>{p.curti ? '♥' : '♡'} {plural(p.curtidas, 'curtida', 'curtidas')}</button>
        <button className={'com-acao' + (aberto ? ' ativo' : '')} aria-expanded={aberto} onClick={() => setAberto(!aberto)}>✎ {plural(p.comentarios, 'comentário', 'comentários')}</button>
      </footer>
      {aberto && <Comentarios post={p.id} admin={admin} verPessoa={pid => verAutor({ pid })} destaque={destaque} aoContar={n => { if (n !== p.comentarios) mudar({ ...p, comentarios: n }) }} />}
      {denuncia && <Denunciar alvo={{ post: p.id }} onClose={() => setDenuncia(false)} />}
    </article>
  )
}

const FRASE: Record<Aviso['tipo'], (a: Aviso) => string> = {
  curtiu: () => 'curtiu a sua publicação', comentou: () => 'comentou a sua publicação', respondeu: () => 'respondeu ao seu comentário',
  'curtiu-c': () => 'curtiu o seu comentário', marcou: a => (a.comentario ? 'marcou você em um comentário' : 'marcou você em uma publicação'),
  seguidor: () => 'passou a acompanhar você',
  'feed-curtiu': () => 'curtiu a sua publicação no Feed', 'feed-comentou': () => 'comentou a sua publicação no Feed', 'feed-respondeu': () => 'respondeu ao seu comentário no Feed',
  'beta-convite': () => 'convidou você para uma leitura beta', 'beta-versao': () => 'enviou uma versão nova da leitura beta', 'beta-respondeu': () => 'respondeu a um comentário seu na leitura beta',
  'beta-aceitou': () => 'aceitou o seu convite de leitura beta', 'beta-concluiu': () => 'concluiu a leitura beta', 'beta-comentou': () => 'comentou na sua sala de leitura beta',
  'beta-questionario': () => 'abriu um questionário na leitura beta', 'beta-avaliou': () => 'respondeu a um questionário da sua leitura beta',
}
function PainelAvisos({ onClose, ir }: { onClose(): void; ir(a: Aviso): void }) {
  const [r, setR] = useState<{ avisos: Aviso[]; fotos: string[] } | null>(null)
  const [erro, setErro] = useState('')
  // abrir a lista já marca tudo como visto
  useEffect(() => { pedir<{ avisos: Aviso[]; fotos: string[] }>('avisos', { lidos: true }).then(x => { setR(x); dispatchEvent(new Event(EVENTO_AVISOS)) }).catch(e => setErro((e as Error).message)) }, [])
  // os do catálogo entram na mesma lista. Ficam como estavam ao abrir, para o destaque de novo não sumir assim que viram lidos
  const [doCatalogo, setDoCatalogo] = useState<AvisoCatalogo[]>([])
  const fila = useAvisosCatalogo(s => s.fila)
  useEffect(() => {
    let vivo = true
    void buscarAvisos().then(() => {
      const { avisos, novos } = useAvisosCatalogo.getState()
      if (!vivo) return
      setDoCatalogo(avisos)
      if (novos) void buscarAvisos('avisos-lidos', { ate: avisos[0].em })
    })
    return () => { vivo = false }
  }, [])
  // fecha com Esc ou com um clique fora; a tela de trás continua livre
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose() }
    const fora = (e: MouseEvent) => { if (!caixa.current?.parentElement?.contains(e.target as Node)) onClose() }
    addEventListener('keydown', tecla); addEventListener('mousedown', fora)
    return () => { removeEventListener('keydown', tecla); removeEventListener('mousedown', fora) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div ref={caixa} className="avisos-balao" role="dialog" aria-label="Avisos">
      <h3>Avisos</h3>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {!r && !erro && <p className="dica">Carregando…</p>}
      {r && !r.avisos.length && !doCatalogo.length && !naFilaDoCatalogo(fila) && <p className="dica">Nenhum aviso por enquanto. Quando alguém curtir, comentar, marcar ou passar a acompanhar você, ou quando a moderação decidir sobre uma obra sua, aparece aqui.</p>}
      <ul className="com-avisos">
        {!!naFilaDoCatalogo(fila) && (
          <li><button className="novo" onClick={() => { onClose(); location.hash = '#/admin/catalogo' }} title="Abrir a moderação do catálogo">
            <i className="icone-catalogo" aria-hidden="true">⚖</i>
            <span><strong>Moderação do catálogo</strong> À espera de decisão: {filaPorExtenso(fila!)}</span>
          </button></li>
        )}
        {[...(r?.avisos ?? []).map(a => ({ em: a.criadoEm, item: (
          <li key={a.id}>
            <button className={a.novo ? 'novo' : ''} onClick={() => { if (a.tipo === 'seguidor') location.hash = '#/perfil/' + (a.pid ?? ''); else if (a.destino) { onClose(); location.hash = a.destino } else if (a.tipo.startsWith('feed-')) { onClose(); location.hash = `#/feed/${encodeURIComponent(a.post)}${a.comentario && '/' + encodeURIComponent(a.comentario)}` } else ir(a) }} title={a.tipo === 'seguidor' ? 'Ver o perfil' : a.destino ? 'Abrir a leitura beta' : 'Abrir a publicação'}>
              <Avatar nome={a.de} foto={r?.fotos[a.foto]} />
              <span><strong>{a.de}</strong> {FRASE[a.tipo]?.(a) ?? 'interagiu com você'}{a.trecho && <em>“{a.trecho}{a.trecho.length >= 140 ? '…' : ''}”</em>}<small>{haQuanto(a.criadoEm)}</small></span>
            </button>
          </li>
        ) })), ...doCatalogo.map(a => ({ em: a.em, item: (
          <li key={'cat-' + a.id}>
            <button className={a.lido ? '' : 'novo'} onClick={() => { onClose(); location.hash = '#/catalogo/obra/' + encodeURIComponent(a.livro) }} title="Abrir a obra no catálogo">
              <i className="icone-catalogo" aria-hidden="true">❧</i>
              <span><strong>{a.titulo}</strong> {FRASE_CATALOGO[a.tipo] ?? 'tem novidade no catálogo'}{a.motivo && <em>Motivo: {a.motivo}</em>}<small>{haQuanto(a.em)}</small></span>
            </button>
          </li>
        ) }))].sort((x, y) => y.em - x.em).map(x => x.item)}
      </ul>
    </div>
  )
}

const EVENTO_PERFIL = 'entretramas:perfil'
interface MeuPerfil { pseudonimo: string; bio: string; foto: string }
/** O perfil de quem está na conta (nome de autor, apresentação e foto): usado no selo do topo e em Minha conta. */
export function useMeuPerfil() {
  const sessao = useApp(s => s.sub.conta?.sessao)
  const ligado = !!STRELLA && EXIGE_CONVITE && !!sessao
  const [perfil, setPerfil] = useState<MeuPerfil | null>(null)
  useEffect(() => {
    if (!ligado) { setPerfil(null); return }
    let vivo = true
    const ver = () => { pedir<MeuPerfil>('meu-perfil').then(r => { if (vivo) setPerfil(r) }).catch(() => {}) }
    ver()
    addEventListener(EVENTO_PERFIL, ver)
    return () => { vivo = false; removeEventListener(EVENTO_PERFIL, ver) }
  }, [ligado])
  return perfil
}

/** A janela de edição do perfil. Sem `inicial`, busca o perfil atual no serviço. */
export function EditarPerfil({ inicial, onClose, aoSalvar }: { inicial?: MeuPerfil; onClose(): void; aoSalvar?(): void }) {
  const [perfil, setPerfil] = useState<MeuPerfil | null>(inicial ?? null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const arquivoFoto = useRef<HTMLInputElement>(null)
  useEffect(() => { if (!inicial) pedir<MeuPerfil>('meu-perfil').then(setPerfil).catch(e => setErro((e as Error).message)) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const salvar = async () => {
    if (!perfil) return
    setOcupado(true)
    try { await pedir('perfil', { ...perfil }); dispatchEvent(new Event(EVENTO_PERFIL)); aoSalvar?.(); onClose() } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <Modal titulo="Editar perfil" onClose={onClose}>
      <p className="dica">É como você aparece em Meu Perfil e na Comunidade. O seu e-mail nunca aparece para as outras pessoas.</p>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {!perfil ? (!erro && <p className="dica">Carregando…</p>) : (
        <>
          <div className="com-foto">
            <Avatar nome={perfil.pseudonimo || 'Autor(a) convidado(a)'} foto={perfil.foto} />
            <div className="acoes">
              <button onClick={() => arquivoFoto.current?.click()}>{perfil.foto ? 'Trocar a foto' : 'Escolher uma foto'}</button>
              {perfil.foto && <button className="link perigo" onClick={() => setPerfil({ ...perfil, foto: '' })}>Tirar a foto</button>}
              <input ref={arquivoFoto} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async e => { const a = e.target.files?.[0]; e.target.value = ''; if (!a) return; try { setPerfil({ ...perfil, foto: await reduzirFoto(a) }) } catch (er) { setErro((er as Error).message) } }} />
            </div>
            <p className="dica">Opcional. A foto aparece ao lado do seu nome na Comunidade e no topo do site. Sem ela, ficam as suas iniciais.</p>
          </div>
          <label>Nome de autor(a)<input value={perfil.pseudonimo} maxLength={60} onChange={e => setPerfil({ ...perfil, pseudonimo: e.target.value })} /></label>
          <label>Apresentação (opcional)<textarea rows={2} maxLength={160} value={perfil.bio} onChange={e => setPerfil({ ...perfil, bio: e.target.value })} /></label>
          <div className="acoes"><button onClick={onClose}>Cancelar</button><button className="primario" disabled={ocupado} onClick={salvar}>Salvar</button></div>
        </>
      )}
    </Modal>
  )
}
/** A foto (ou as iniciais) de alguém, para usar fora da Comunidade. */
export function FotoDePerfil({ nome, foto }: { nome: string; foto?: string }) { return <Avatar nome={nome} foto={foto} /> }

const EVENTO_AVISOS = 'entretramas:avisos', EVENTO_IR = 'entretramas:ir-ao-aviso'
/** o aviso em que a pessoa clicou no sininho, à espera de a Comunidade abrir */
let avisoEscolhido: Aviso | null = null

/** O sininho do topo do site: mostra quantos avisos novos há e abre a lista; escolher um aviso leva à publicação, na Comunidade. */
export function SinoDeAvisos({ irComunidade }: { irComunidade(): void }) {
  const n = useAvisosDaComunidade() + useAvisosCatalogo(s => s.novos)
  const sessao = useApp(s => s.sub.conta?.sessao)
  const [aberto, setAberto] = useState(false)
  if (!STRELLA || !EXIGE_CONVITE || !sessao) return null
  return (
    <span className="sino-caixa">
      <button data-novo="avisos" aria-expanded={aberto} className={'sino' + (n ? ' novo' : '')} onClick={() => setAberto(a => !a)} title="Avisos: curtidas, comentários, marcações e as decisões do catálogo" aria-label={n ? `Avisos: ${n} ${n === 1 ? 'novo' : 'novos'}` : 'Avisos'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9a6 6 0 0 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" /><path d="M10 19a2 2 0 0 0 4 0" /></svg>
        {n > 0 && <span className="nav-conta">{n > 99 ? '99+' : n}</span>}
      </button>
      {aberto && <PainelAvisos onClose={() => setAberto(false)} ir={a => { setAberto(false); avisoEscolhido = a; irComunidade(); dispatchEvent(new Event(EVENTO_IR)) }} />}
    </span>
  )
}
/** Quantos avisos da Comunidade ainda não foram vistos: usado no menu principal. Confere ao abrir, de tempos em tempos e ao voltar para a aba. */
export function useAvisosDaComunidade() {
  const sessao = useApp(s => s.sub.conta?.sessao)
  const ligado = !!STRELLA && EXIGE_CONVITE && !!sessao
  const [n, setN] = useState(0)
  useEffect(() => {
    if (!ligado) { setN(0); return }
    let vivo = true
    const ver = () => { if (document.visibilityState === 'visible') pedir<{ n: number }>('avisos-n').then(r => { if (vivo) setN(r.n) }).catch(() => {}) }
    ver()
    const t = setInterval(ver, 120_000)
    addEventListener('focus', ver); addEventListener(EVENTO_AVISOS, ver)
    return () => { vivo = false; clearInterval(t); removeEventListener('focus', ver); removeEventListener(EVENTO_AVISOS, ver) }
  }, [ligado])
  return n
}

function PainelModeracao({ onClose, mudou }: { onClose(): void; mudou(): void }) {
  const [m, setM] = useState<Moderacao | null>(null)
  const [erro, setErro] = useState('')
  const agir = async (rota: string, corpo: Record<string, unknown> = {}) => { try { setM(await pedir<Moderacao>(rota, corpo)); setErro('') } catch (e) { setErro((e as Error).message) } }
  useEffect(() => { void agir('moderacao') }, [])
  const remover = async (d: Denuncia) => {
    if (!(await confirmar(d.comentario ? 'Remover este comentário da Comunidade?' : 'Remover esta publicação da Comunidade? Os comentários e as curtidas saem junto.', 'Remover'))) return
    try { await pedir(d.comentario ? 'excluir-comentario' : 'excluir', { id: d.comentario || d.post }) } catch (e) { setErro((e as Error).message) }
    await agir('moderacao'); mudou()
  }
  return (
    <Modal titulo="Moderação da Comunidade" onClose={onClose} largo>
      {erro && <p className="aviso erro" role="alert">{erro}</p>}
      {!m ? <p className="dica">Carregando…</p> : (
        <>
          <ul className="com-numeros">
            <li><strong>{m.numeros.publicacoes}</strong> publicações no total</li>
            <li><strong>{m.numeros.publicacoesSemana}</strong> nos últimos 7 dias</li>
            <li><strong>{m.numeros.ativosSemana}</strong> pessoas ativas em 7 dias</li>
            <li><strong>{String(m.numeros.interacoesPorPublicacao).replace('.', ',')}</strong> interações por publicação</li>
            <li><strong>{m.numeros.buscasSemana}</strong> buscas em 7 dias</li>
          </ul>
          <h4>Denúncias ({m.denuncias.length})</h4>
          {!m.denuncias.length && <p className="dica">Nenhuma denúncia aguardando análise.</p>}
          <ul className="com-denuncias">
            {m.denuncias.map(d => (
              <li key={d.id}>
                <div className="com-quem"><strong>{d.comentario ? 'Comentário' : 'Publicação'} de {d.autor}</strong> <span className="dica">denunciado por {d.por} · {haQuanto(d.criadoEm)}</span></div>
                {d.texto ? <Texto texto={d.texto.length > 600 ? d.texto.slice(0, 600) + '…' : d.texto} /> : <p className="dica">{d.imagem ? '(publicação só com imagem)' : '(o conteúdo já foi removido)'}</p>}
                {d.imagem && <ImagemDoPost post={d.post} />}
                {d.motivo && <p className="dica">Motivo informado: {d.motivo}</p>}
                <div className="acoes"><button onClick={() => agir('arquivar', { id: d.id })} title="O conteúdo fica no ar e a denúncia sai da lista">Manter o conteúdo</button><button className="perigo" onClick={() => remover(d)}>Remover o conteúdo</button></div>
              </li>
            ))}
          </ul>
        </>
      )}
    </Modal>
  )
}

interface Filtro { busca: string; pessoa: string; post: string; comentario?: string; pagina: number }
const TUDO: Filtro = { busca: '', pessoa: '', post: '', pagina: 1 }

export default function Comunidade() {
  const sessao = useApp(s => s.sub.conta?.sessao)
  const ligado = !!STRELLA && EXIGE_CONVITE && !!sessao
  const [visao, setVisao] = useState<Visao | null>(null)
  const [erro, setErro] = useState('')
  const [campo, setCampo] = useState('')
  const [filtro, setFiltro] = useState<Filtro>(TUDO)
  const [carregando, setCarregando] = useState(false)
  const [texto, setTexto] = useState('')
  const [marc, setMarc] = useState<Marcado[]>([])
  const [imagem, setImagem] = useState('')
  const [publicando, setPublicando] = useState(false)
  /** a hora marcada para a publicação sair; vazia quer dizer agora */
  const [quando, setQuando] = useState('')
  const [autor, setAutor] = useState<Autor | null>(null)
  const [perfil, setPerfil] = useState<{ pseudonimo: string; bio: string; foto: string } | null>(null)
  const [moderando, setModerando] = useState(false)
  const arquivo = useRef<HTMLInputElement>(null)
  const topo = useRef<HTMLDivElement>(null)
  const vez = useRef(0)

  const carregar = async (f = filtro) => {
    if (!ligado) return
    const n = ++vez.current
    setCarregando(true)
    try { const v = await pedir<Visao>('ler', { busca: f.busca, pessoa: f.pessoa, post: f.post, pagina: f.pagina }); if (n === vez.current) { setVisao(v); setErro(''); if (v.pagina !== f.pagina) setFiltro({ ...f, pagina: v.pagina }) } }
    catch (e) { if (n === vez.current) setErro((e as Error).message) } finally { if (n === vez.current) setCarregando(false) }
  }
  useEffect(() => { void carregar(filtro) }, [filtro.busca, filtro.pessoa, filtro.post, filtro.pagina, ligado]) // eslint-disable-line react-hooks/exhaustive-deps

  // um aviso escolhido no sininho do topo leva à publicação dele
  useEffect(() => {
    const ir = () => { const a = avisoEscolhido; if (!a) return; avisoEscolhido = null; setCampo(''); setFiltro({ ...TUDO, post: a.post, comentario: a.comentario }) }
    ir()
    addEventListener(EVENTO_IR, ir)
    return () => removeEventListener(EVENTO_IR, ir)
  }, [])

  /** uma busca nova sempre volta à primeira página */
  const buscar = (t: string) => { const b = t.trim(); setCampo(b); setFiltro({ ...TUDO, busca: b }) }
  const irPagina = (n: number) => { setFiltro({ ...filtro, pagina: n }); topo.current?.scrollIntoView({ block: 'start' }) }

  if (!ligado) return (
    <div className="comunidade">
      <h1>Comunidade</h1>
      <p className="dica">Um espaço para escritores compartilharem ideias.</p>
      <p className="aviso">A Comunidade funciona com a sua conta do Entretramas. Entre na conta para ler e publicar.</p>
    </div>
  )

  const publicar = async () => {
    if (!texto.trim() && !imagem) return
    setPublicando(true)
    try {
      await pedir('publicar', { texto, imagem, marcados: marcadosEm(texto, marc), quando: quando ? new Date(quando).getTime() : 0 })
      setTexto(''); setImagem(''); setCampo(''); setMarc([]); setQuando('')
      if (filtro.busca || filtro.pessoa || filtro.post || filtro.pagina !== 1) setFiltro(TUDO); else await carregar()
    } catch (e) { void avisar((e as Error).message) } finally { setPublicando(false) }
  }
  const verAutor = async (alvo: { post?: string; pid?: string }) => { try { setAutor(await pedir<Autor>('autor', alvo)) } catch (e) { void avisar((e as Error).message) } }

  const v = visao
  const de = v ? (v.pagina - 1) * v.porPagina : 0
  const paginas: ReactNode[] = []
  if (v && v.paginas > 1) {
    const mostra = new Set([1, v.paginas, v.pagina - 1, v.pagina, v.pagina + 1].filter(n => n >= 1 && n <= v.paginas))
    let anterior = 0
    for (const n of [...mostra].sort((a, b) => a - b)) {
      if (n - anterior > 1) paginas.push(<span key={'r' + n} className="dica">…</span>)
      paginas.push(<button key={n} className={n === v.pagina ? 'ativo' : ''} aria-current={n === v.pagina ? 'page' : undefined} aria-label={`Página ${n}`} onClick={() => irPagina(n)}>{n}</button>)
      anterior = n
    }
  }

  return (
    <div className="comunidade" ref={topo}>
      <header className="com-topo">
        <div>
          <h1>Comunidade</h1>
          <p className="dica">Um espaço para escritores compartilharem ideias.</p>
        </div>
        <div className="acoes">
        {v && <button className="com-meu" onClick={() => setPerfil({ pseudonimo: v.eu.nome, bio: v.eu.bio, foto: v.fotos[v.eu.foto] ?? '' })} title="Mudar o nome de autor(a), a apresentação e a foto"><Avatar nome={v.eu.nome || 'Autor(a) convidado(a)'} foto={v.fotos[v.eu.foto]} /> Editar perfil</button>}
        {v?.eu.admin && <button onClick={() => setModerando(true)}>Moderação{v.eu.denuncias ? ` (${v.eu.denuncias})` : ''}</button>}
        </div>
      </header>

      <form className="com-busca" role="search" onSubmit={e => { e.preventDefault(); buscar(campo) }}>
        <input type="search" value={campo} onChange={e => { setCampo(e.target.value); if (!e.target.value && filtro.busca) buscar('') }} placeholder="Buscar por palavra-chave ou autor..." aria-label="Buscar publicações por palavra-chave, autor ou hashtag" maxLength={80} />
        <button type="submit">Buscar</button>
        {(filtro.busca || filtro.pessoa) && <button type="button" className="link" onClick={() => buscar('')}>Limpar</button>}
      </form>

      {v && !filtro.busca && !filtro.pessoa && !filtro.post && (
        <section className="com-compor" aria-label="Nova publicação">
          <AreaMarcavel rows={3} maxLength={MAX_TEXTO} value={texto} onChange={setTexto} marcados={marc} setMarcados={setMarc} placeholder="O que você gostaria de compartilhar? Use @ para marcar alguém." aria-label="O que você gostaria de compartilhar?" />
          {imagem && <div className="com-previa"><img src={imagem} alt="Imagem escolhida para a publicação" /><button className="link perigo" onClick={() => setImagem('')}>Tirar a imagem</button></div>}
          <div className="com-linha">
            <span className="dica cresce">
              Você aparece como <strong>{v.eu.nome || 'Autor(a) convidado(a)'}</strong>. <button className="link" onClick={() => setPerfil({ pseudonimo: v.eu.nome, bio: v.eu.bio, foto: v.fotos[v.eu.foto] ?? '' })}>{v.eu.nome ? 'Mudar nome ou foto' : 'Escolher um nome de autor(a) e uma foto'}</button>
              {texto.length > MAX_TEXTO - 300 && <> · {MAX_TEXTO - texto.length} caracteres restantes</>}
            </span>
            <label className="com-hora">Sair em <input type="datetime-local" value={quando} min={horaNoCampo()} onChange={e => setQuando(e.target.value)} aria-label="Hora marcada para esta publicação sair" /></label>
            {quando && <button className="link" onClick={() => setQuando('')}>Publicar agora</button>}
            <button onClick={() => arquivo.current?.click()}>{imagem ? 'Trocar a imagem' : 'Imagem'}</button>
            <input ref={arquivo} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={async e => { const a = e.target.files?.[0]; e.target.value = ''; if (!a) return; try { setImagem(await reduzir(a)) } catch (er) { void avisar((er as Error).message) } }} />
            <button className="primario" disabled={publicando || (!texto.trim() && !imagem)} onClick={publicar}>{quando ? 'Pôr na fila' : 'Publicar'}</button>
          </div>
          {quando && <p className="dica">Esta publicação fica na sua fila e sai sozinha na hora marcada. Até lá, só você a vê — e quem você marcar só é avisado quando ela sair.</p>}
        </section>
      )}

      {erro && <p className="aviso erro" role="alert">{erro} <button className="link" onClick={() => carregar()}>Tentar de novo</button></p>}
      {!v && !erro && <Esperando rotulo="Carregando a Comunidade…" forma="linha" quantos={4} />}

      {v && (
        <>
          {filtro.pessoa && v.filtro && <p className="com-filtro">Publicações de <strong>{v.filtro.autor}</strong></p>}
          {filtro.post && <p className="com-filtro">Publicação do aviso · <button className="link" onClick={() => buscar('')}>Ver todas as publicações</button></p>}
          {filtro.busca && !erro && !carregando && <p className="com-filtro" role="status">{v.total ? <>{plural(v.total, 'publicação encontrada', 'publicações encontradas')} para <strong>“{filtro.busca}”</strong></> : null}</p>}
          <div className={'com-lista' + (carregando ? ' com-esperando' : '')} aria-busy={carregando}>
            {v.posts.map(p => <Cartao key={p.id + (filtro.post ? ':' + (filtro.comentario ?? '') : '')} destaque={filtro.post ? filtro.comentario ?? '' : undefined} p={p} foto={v.fotos[p.foto]} admin={v.eu.admin} buscar={buscar} verAutor={verAutor} recarregar={() => carregar()} mudar={n => setVisao(x => x && { ...x, posts: x.posts.map(y => y.id === n.id ? n : y) })} />)}
          </div>
          {!v.posts.length && <p className="com-vazio" role="status">{filtro.post ? 'Esta publicação não existe mais.' : filtro.busca || filtro.pessoa ? 'Nenhuma publicação encontrada.' : 'Ainda não há publicações. Que tal escrever a primeira?'}</p>}
          {v.total > 0 && !filtro.post && (
            <nav className="com-paginas" aria-label="Páginas da Comunidade">
              <span className="dica">Mostrando {v.posts.length === v.total ? v.total : `${de + 1}–${de + v.posts.length}`} de {plural(v.total, 'publicação', 'publicações')}</span>
              {v.paginas > 1 && (
                <span className="com-botoes">
                  <button disabled={v.pagina <= 1} onClick={() => irPagina(v.pagina - 1)}>‹ Anterior</button>
                  {paginas}
                  <button disabled={v.pagina >= v.paginas} onClick={() => irPagina(v.pagina + 1)}>Próxima ›</button>
                </span>
              )}
            </nav>
          )}
        </>
      )}

      {autor && (
        <Modal titulo="Perfil" onClose={() => setAutor(null)}>
          <div className="com-perfil">
            <Avatar nome={autor.nome} foto={autor.foto} />
            <div>
              <h3>{autor.nome}{autor.eu ? ' (você)' : ''}</h3>
              {autor.sobre ? <p>{autor.sobre}</p> : <p className="dica">Sem apresentação.</p>}
              <p className="dica">{plural(autor.publicacoes, 'publicação', 'publicações')} na Comunidade{autor.desde ? ` · desde ${new Date(autor.desde).toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })}` : ''}</p>
            </div>
          </div>
          <div className="acoes">
            {autor.eu && <button onClick={() => { setPerfil({ pseudonimo: v?.eu.nome ?? '', bio: v?.eu.bio ?? '', foto: v?.fotos[v.eu.foto] ?? '' }); setAutor(null) }}>Editar meu perfil</button>}
            {v?.eu.admin && !autor.eu && autor.foto && <button className="link perigo" onClick={async () => { if (!(await confirmar('Remover a foto de perfil desta pessoa?', 'Remover'))) return; try { await pedir('tirar-foto', { pid: autor.pid }); setAutor({ ...autor, foto: '' }); await carregar() } catch (e) { void avisar((e as Error).message) } }}>Remover a foto</button>}
            <button onClick={() => { setCampo(''); setFiltro({ ...TUDO, pessoa: autor.pid }); setAutor(null) }}>Ver as publicações</button>
            <button className="primario" onClick={() => { setAutor(null); irParaPerfil(autor.pid) }}>Abrir o perfil literário</button>
          </div>
        </Modal>
      )}
      {perfil && <EditarPerfil inicial={perfil} onClose={() => setPerfil(null)} aoSalvar={() => carregar()} />}
      {moderando && <PainelModeracao onClose={() => { setModerando(false); void carregar() }} mudou={() => carregar()} />}
    </div>
  )
}

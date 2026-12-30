// A ilustração acima do título do capítulo: a galeria (biblioteca e imagens do autor), a prévia com o texto dele, os
// ajustes e a escolha de onde aplicar. Só o layout muda; nada entra no texto do manuscrito, e nada é gravado antes de "Aplicar".
import { useEffect, useMemo, useRef, useState } from 'react'
import { ARTES, buscarArtes, CATEGORIAS, svgDaArte, type Categoria } from './ilustracoes'
import { arteDaBiblioteca, arteDoAutor, caixaIlus, conhecerArtes, ilusDe, impressaoDigital, paginaDe } from './pagina'
import { Folhas } from './PreviaPaginas'
import { useApp } from './store'
import type { ArteDoAutor, Capitulo, IlusAbertura, Livro, Pagina } from './types'
import { avisar, confirmar, Modal } from './ui'

/** A escolha própria de cada capítulo antes de uma mudança: serve para desfazer sem mexer no resto. */
export type IlusDosCaps = Record<string, IlusAbertura | null | undefined>
export const ilusDosCaps = (l: Livro): IlusDosCaps => Object.fromEntries(l.capitulos.map(c => [c.id, c.ilus]))
export const porIlus = (l: Livro, v: IlusDosCaps) => { for (const c of l.capitulos) if (c.id in v) { if (v[c.id] === undefined) delete c.ilus; else c.ilus = v[c.id] } }

const MAX_MB = 10, LADO = 2000
/** O tipo pelo conteúdo do arquivo, e não pela extensão. */
export function tipoDaImagem(b: Uint8Array): 'png' | 'jpeg' | 'webp' | null {
  const txt = (de: number, s: string) => [...s].every((c, i) => b[de + i] === c.charCodeAt(0))
  return b[0] === 0x89 && txt(1, 'PNG') ? 'png' : b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff ? 'jpeg' : txt(0, 'RIFF') && txt(8, 'WEBP') ? 'webp' : null
}
/** Confere e prepara a imagem enviada: tipo, peso e conteúdo, e só então a guarda, com até 2000 pontos no lado maior. */
export async function lerArte(arq: File): Promise<ArteDoAutor> {
  if (arq.size > MAX_MB * 1024 * 1024) throw new Error(`“${arq.name}” tem ${(arq.size / 1048576).toFixed(1).replace('.', ',')} MB, e o limite é de ${MAX_MB} MB.`)
  if (!tipoDaImagem(new Uint8Array(await arq.slice(0, 16).arrayBuffer()))) throw new Error(`“${arq.name}” não é uma imagem PNG, JPG ou WebP.`)
  const url = URL.createObjectURL(arq)
  try {
    const im = new Image()
    im.src = url
    try { await im.decode() } catch { throw new Error(`“${arq.name}” está com defeito e não abre como imagem. Salve-a de novo e tente outra vez.`) }
    const k = Math.min(1, LADO / Math.max(im.naturalWidth, im.naturalHeight)), c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k))
    const g = c.getContext('2d', { willReadFrequently: true })
    if (!g) throw new Error('Este navegador não conseguiu preparar a imagem.')
    g.imageSmoothingQuality = 'high'
    g.drawImage(im, 0, 0, c.width, c.height)
    const px = g.getImageData(0, 0, c.width, c.height).data
    let transparente = false
    for (let i = 3; i < px.length; i += 4) if (px[i] < 250) { transparente = true; break }
    // a transparência se mantém; sem ela, o JPEG pesa bem menos
    let src = c.toDataURL(transparente ? 'image/png' : 'image/jpeg', 0.92)
    if (transparente && src.length > 2_000_000) { const w = c.toDataURL('image/webp', 0.92); if (w.startsWith('data:image/webp') && w.length < src.length) src = w }
    return { id: impressaoDigital(src), nome: arq.name.replace(/\.\w+$/, '').slice(0, 80) || 'Minha imagem', src, w: c.width, h: c.height }
  } finally { URL.revokeObjectURL(url) }
}
/** As imagens de abertura de todos os livros do autor, sem repetir. */
export const minhasArtes = (livros: Livro[]) => [...new Map(livros.flatMap(l => l.artes ?? []).map(a => [a.id, a])).values()]
/** Os livros em que uma imagem está em uso, também nas versões guardadas da diagramação. */
const ondeSeUsa = (livros: Livro[], id: string) => { const m = 'm:' + id; return livros.filter(l => l.capitulos.some(c => c.ilus?.arte === m) || [l.pagina, l.estilo?.antes?.pagina, ...(l.diagramas ?? []).map(d => d.pagina)].some(p => p?.abertura?.ilus?.arte === m)) }
const nomeDaArte = (i: IlusAbertura | null) => (i ? arteDaBiblioteca(i.arte)?.nome ?? arteDoAutor(i.arte)?.nome ?? 'Imagem' : 'Sem ilustração')
const Desenho = ({ i }: { i: IlusAbertura }) => { const b = arteDaBiblioteca(i.arte), m = arteDoAutor(i.arte); return b ? <span className="desenho" dangerouslySetInnerHTML={{ __html: svgDaArte(b) }} /> : <span className="desenho">{m && <img src={m.src} alt="" />}</span> }
const comAbertura = (l: Livro) => l.capitulos.filter(c => !c.avulsa)
const NOVA = { largura: 60, alinha: 'centro' as const, espaco: 4 }

/** O livro com a ilustração aplicada. `alvo`: os capítulos escolhidos, ou nulo para o padrão do livro inteiro. */
export function comIlustracao(l: Livro, i: IlusAbertura | null, alvo: string[] | null, trocarProprias = false) {
  const sua = i && arteDoAutor(i.arte)
  // a imagem acompanha o livro que a usa, para ir com ele à nuvem, ao backup e aos arquivos
  if (sua && !l.artes?.some(a => a.id === sua.id)) l.artes = [...l.artes ?? [], { ...sua }]
  if (alvo) { for (const c of l.capitulos) if (!c.avulsa && alvo.includes(c.id)) c.ilus = i && { ...i }; return }
  const pg = paginaDe(l), ab = { ...pg.abertura }
  if (i) ab.ilus = { ...i }; else delete ab.ilus
  l.pagina = { ...pg, abertura: ab }
  if (trocarProprias) for (const c of l.capitulos) delete c.ilus
}

/** O resumo na janela Página e no Diagramar: a ilustração do livro e o caminho para a galeria. */
export function CampoIlustracao({ livro, capInicial, aoMudar }: { livro: Livro; capInicial?: string; aoMudar?(antes: Pagina, caps: IlusDosCaps): void }) {
  const [aberta, setAberta] = useState(false)
  const pg = paginaDe(livro), i = ilusDe(pg, {}), proprias = comAbertura(livro).filter(c => c.ilus !== undefined).length
  return (
    <div className="campo-ilus" data-novo="ilustracoes-abertura">
      {i ? <Desenho i={i} /> : <span className="desenho vazio" aria-hidden="true" />}
      <span><strong>Ilustração de abertura</strong><small>{nomeDaArte(i)}{proprias ? ` · ${proprias} ${proprias === 1 ? 'capítulo com escolha própria' : 'capítulos com escolha própria'}` : ''}</small></span>
      <button type="button" disabled={!comAbertura(livro).length} onClick={() => setAberta(true)}>{i || proprias ? 'Trocar ou ajustar…' : 'Escolher…'}</button>
      {aberta && <IlustracaoAbertura livro={livro} capInicial={capInicial} aoMudar={aoMudar} onClose={() => setAberta(false)} />}
    </div>
  )
}

export default function IlustracaoAbertura({ livro, capInicial, aoMudar, onClose }: { livro: Livro; capInicial?: string; aoMudar?(antes: Pagina, caps: IlusDosCaps): void; onClose(): void }) {
  const livros = useApp(s => s.livros), editarLivro = useApp(s => s.editarLivro)
  const pg = paginaDe(livro), caps = useMemo(() => comAbertura(livro), [livro.capitulos])
  const [capId, setCapId] = useState(() => (caps.find(c => c.id === capInicial) ?? caps[0])?.id)
  const cap = caps.find(c => c.id === capId) ?? caps[0]
  const atual = cap ? ilusDe(pg, cap) : null
  const [escolha, setEscolha] = useState<IlusAbertura | null>(atual)
  const [aba, setAba] = useState<'biblioteca' | 'minhas'>(atual?.arte.startsWith('m:') ? 'minhas' : 'biblioteca')
  const [termo, setTermo] = useState(''), [cat, setCat] = useState<Categoria | ''>('')
  const [onde, setOnde] = useState<'este' | 'alguns' | 'livro'>('este'), [marcados, setMarcados] = useState<string[]>(cap ? [cap.id] : []), [trocar, setTrocar] = useState(false)
  const [msg, setMsg] = useState<{ t: string; erro?: boolean } | null>(null), [lendo, setLendo] = useState(false)
  const [antes, setAntes] = useState<{ pagina: Pagina; caps: IlusDosCaps } | null>(null)
  const campo = useRef<HTMLInputElement>(null), lado = useRef<HTMLDivElement>(null)
  const minhas = useMemo(() => { const v = minhasArtes(livros); conhecerArtes(v); return v }, [livros])
  const lista = useMemo(() => buscarArtes(termo, cat), [termo, cat])
  const proprias = caps.filter(c => c.ilus !== undefined)
  const igual = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

  /** muda de capítulo na prévia: a escolha em curso continua; sem nada mexido, mostra a do capítulo novo */
  const irPara = (id: string) => {
    const novo = caps.find(c => c.id === id)
    if (!novo) return
    if (igual(escolha, atual)) setEscolha(ilusDe(pg, novo))
    setMarcados(m => (m.length === 1 && m[0] === cap?.id ? [id] : m)); setCapId(id)
  }
  const pegar = (arte: string, prop: number) => {
    setEscolha(e => ({ ...(e ?? pg.abertura.ilus ?? NOVA), arte, prop })); setMsg(null)
    // na tela estreita a prévia fica abaixo da galeria: escolheu, vai até ela
    if (window.matchMedia('(max-width: 900px)').matches) requestAnimationFrame(() => lado.current?.scrollIntoView({ block: 'start' }))
  }
  const enviar = async (arqs: FileList | null) => {
    if (!arqs?.length) return
    setLendo(true); setMsg(null)
    const erros: string[] = []
    let ultima: ArteDoAutor | null = null
    for (const f of [...arqs]) try {
      const a = await lerArte(f)
      conhecerArtes([a])
      if (!minhas.some(m => m.id === a.id)) editarLivro(livro.id, l => { l.artes = [...(l.artes ?? []).filter(x => x.id !== a.id), a] })
      ultima = a
    } catch (e) { erros.push((e as Error).message) }
    setLendo(false)
    if (campo.current) campo.current.value = ''
    if (ultima) { setAba('minhas'); pegar('m:' + ultima.id, ultima.h / ultima.w) }
    if (erros.length) setMsg({ t: erros.join(' '), erro: true })
  }
  const excluir = async (a: ArteDoAutor) => {
    const usa = ondeSeUsa(livros, a.id)
    if (usa.length) return void avisar(`“${a.nome}” está em uso em ${usa.map(l => `“${l.titulo}”`).join(', ')}, na abertura ou em uma versão guardada da diagramação. Troque-a lá antes de excluir.`)
    if (!(await confirmar(`Excluir “${a.nome}” das suas imagens?`))) return
    for (const l of livros) if (l.artes?.some(x => x.id === a.id)) editarLivro(l.id, x => { x.artes = x.artes!.filter(y => y.id !== a.id); if (!x.artes.length) delete x.artes })
    if (escolha?.arte === 'm:' + a.id) setEscolha(atual?.arte === 'm:' + a.id ? null : atual)
  }

  const mudar = (fn: (l: Livro) => void, t: string) => {
    const era = { pagina: pg, caps: ilusDosCaps(livro) }
    aoMudar?.(era.pagina, era.caps)
    editarLivro(livro.id, fn)
    setAntes(era); setMsg({ t })
  }
  const alvo = onde === 'livro' ? null : onde === 'este' ? (cap ? [cap.id] : []) : marcados.filter(id => caps.some(c => c.id === id))
  const aplicar = async () => {
    const nome = escolha ? `“${nomeDaArte(escolha)}”` : 'nenhuma ilustração'
    if (onde === 'livro') {
      const p = !proprias.length ? 'Todos os capítulos passam a seguir esta escolha.' : trocar ? `A escolha própria de ${proprias.length} ${proprias.length === 1 ? 'capítulo' : 'capítulos'} será substituída: ${nomes(proprias)}.` : `${proprias.length === 1 ? 'Um capítulo tem' : `${proprias.length} capítulos têm`} escolha própria e não ${proprias.length === 1 ? 'muda' : 'mudam'}: ${nomes(proprias)}.`
      if (!(await confirmar(`Usar ${nome} como padrão do livro inteiro? ${p} O texto não muda, e dá para desfazer.`, 'Aplicar', false))) return
    }
    const n = alvo?.length
    mudar(l => comIlustracao(l, escolha, alvo, trocar), n === undefined ? 'Aplicada ao livro inteiro.' : n === 1 ? `Aplicada a “${caps.find(c => c.id === alvo![0])?.titulo || 'Sem título'}”.` : `Aplicada a ${n} capítulos.`)
  }
  const aoPadrao = () => {
    if (!cap) return
    mudar(l => { delete l.capitulos.find(c => c.id === cap.id)!.ilus }, `“${cap.titulo || 'Sem título'}” voltou a seguir o padrão do livro.`)
    setEscolha(ilusDe(pg, {}))
  }
  const desfazer = () => {
    if (!antes) return
    aoMudar?.(pg, ilusDosCaps(livro))
    // só a ilustração volta: o resto da página pode ter mudado desde então
    editarLivro(livro.id, l => { const q = paginaDe(l), ab = { ...q.abertura }; if (antes.pagina.abertura.ilus) ab.ilus = antes.pagina.abertura.ilus; else delete ab.ilus; l.pagina = { ...q, abertura: ab }; porIlus(l, antes.caps) })
    if (cap) setEscolha(ilusDe(antes.pagina, { ...cap, ilus: antes.caps[cap.id] }))
    setAntes(null); setMsg({ t: 'Desfeito.' })
  }

  const teste = useMemo<Livro>(() => ({ ...livro, capitulos: livro.capitulos.map(c => (c.id === cap?.id ? { ...c, ilus: escolha } : c)) }), [livro, escolha, cap?.id])
  const visto = teste.capitulos.find(c => c.id === cap?.id)
  const caixa = visto ? caixaIlus(pg, visto) : null, sua = escolha && arteDoAutor(escolha.arte)
  const col = pg.largura - pg.esq - pg.dir, reduzida = !!caixa && !!escolha && caixa.w < col * 96 / 25.4 * escolha.largura / 100 - 2
  const ppi = caixa && sua ? Math.round(sua.w / (caixa.w / 96)) : 0
  const ajustar = (p: Partial<IlusAbertura>) => setEscolha(e => e && { ...e, ...p })
  const nada = onde === 'este' ? !!cap && cap.ilus !== undefined && igual(cap.ilus, escolha) || (cap?.ilus === undefined && igual(atual, escolha)) : onde === 'alguns' ? !alvo?.length : igual(pg.abertura.ilus, escolha) && !(trocar && proprias.length)

  // fechar não aplica: com uma escolha feita e não aplicada, avisa antes
  const fechar = async () => { if (igual(escolha, atual) || antes || await confirmar('A ilustração escolhida ainda não foi aplicada. Fechar assim mesmo?', 'Fechar', false)) onClose() }
  useEffect(() => { if (!proprias.length) setTrocar(false) }, [proprias.length])
  if (!cap) return <Modal titulo="Ilustração de abertura" onClose={onClose}><p>O livro ainda não tem capítulos com título.</p></Modal>

  const tile = (arte: string, nome: string, prop: number, dentro: React.ReactNode, extra?: React.ReactNode) => (
    <div key={arte} className={'ilus-cartao' + (escolha?.arte === arte ? ' ativo' : '')}>
      <button type="button" aria-pressed={escolha?.arte === arte} title={nome} onClick={() => pegar(arte, prop)}>{dentro}<small>{nome}</small></button>
      {extra}
    </div>
  )
  return (
    <Modal titulo="Ilustração de abertura" onClose={fechar} largo>
      <div className="estilos-tela ilus-tela">
        <div className="estilos-lista">
          <div className="diag-abas" role="tablist">
            <button role="tab" aria-selected={aba === 'biblioteca'} className={aba === 'biblioteca' ? 'ativo' : ''} onClick={() => setAba('biblioteca')}>Biblioteca</button>
            <button role="tab" aria-selected={aba === 'minhas'} className={aba === 'minhas' ? 'ativo' : ''} onClick={() => setAba('minhas')}>Minhas imagens{minhas.length ? ` (${minhas.length})` : ''}</button>
          </div>
          {aba === 'biblioteca' ? <>
            <div className="estilos-filtros">
              <input type="search" value={termo} onChange={e => setTermo(e.target.value)} placeholder="Buscar por nome, tema ou palavra" aria-label="Buscar ilustração por nome, tema ou palavra-chave" />
              <select value={cat} onChange={e => setCat(e.target.value as Categoria | '')} aria-label="Categoria"><option value="">Todos os temas ({ARTES.length})</option>{Object.entries(CATEGORIAS).map(([k, r]) => <option key={k} value={k}>{r}</option>)}</select>
            </div>
            <div className="ilus-grade">
              {lista.map(a => tile('b:' + a.id, a.nome, a.caixa[3] / a.caixa[2], <span className="desenho" dangerouslySetInnerHTML={{ __html: svgDaArte(a) }} />))}
              {!lista.length && <p className="dica">Nenhuma ilustração com “{termo}”{cat ? ` em ${CATEGORIAS[cat]}` : ''}. {cat && buscarArtes(termo).length ? <button className="link" onClick={() => setCat('')}>Buscar em todos os temas</button> : 'Tente outra palavra.'}</p>}
            </div>
          </> : <>
            <div className="estilos-filtros"><button type="button" className="primario" disabled={lendo} onClick={() => campo.current?.click()}>{lendo ? 'Preparando…' : 'Enviar imagem…'}</button><input ref={campo} type="file" hidden multiple accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp" onChange={e => enviar(e.target.files)} /></div>
            <p className="dica">PNG (com ou sem fundo transparente), JPG ou WebP, até {MAX_MB} MB. Para o papel, prefira 300 ppi no tamanho final: cerca de {Math.round(col / 25.4 * 300 * (escolha?.largura ?? 60) / 100).toLocaleString('pt-BR')} pontos de largura na página deste livro. Envie só imagens suas ou que você tenha direito de publicar. Elas ficam nos seus livros, e nenhum outro autor as vê.</p>
            <div className="ilus-grade">
              {minhas.map(a => tile('m:' + a.id, a.nome, a.h / a.w, <span className="desenho"><img src={a.src} alt="" loading="lazy" /></span>, <button type="button" className="tirar" onClick={() => excluir(a)} aria-label={`Excluir a imagem ${a.nome}`} title="Excluir esta imagem">×</button>))}
              {!minhas.length && <p className="dica">Você ainda não enviou imagens. As que enviar aparecem aqui em todos os seus livros.</p>}
            </div>
          </>}
        </div>

        <div className="estilos-lado" ref={lado}>
          <div className="estilos-filtros">
            <label>Capítulo <select value={cap.id} onChange={e => irPara(e.target.value)}>{caps.map(c => <option key={c.id} value={c.id}>{c.titulo || 'Sem título'}{c.ilus !== undefined ? ' •' : ''}</option>)}</select></label>
            <span className="dica">{cap.ilus !== undefined ? `Escolha própria: ${nomeDaArte(cap.ilus && atual)}` : `Segue o livro: ${nomeDaArte(atual)}`}</span>
            {cap.ilus !== undefined && <button type="button" onClick={aoPadrao}>Voltar ao padrão do livro</button>}
          </div>
          <div className="estilos-previa"><Folhas titulo={escolha ? nomeDaArte(escolha) : 'Sem ilustração'} livro={teste} cap={visto!} /></div>
          {escolha && <div className="ilus-ajustes">
            <label>Largura <output>{Math.round(escolha.largura)}%</output><input type="range" min={20} max={100} step={5} value={escolha.largura} onChange={e => ajustar({ largura: Number(e.target.value) })} /></label>
            <label>Distância até o título <output>{String(escolha.espaco).replace('.', ',')} mm</output><input type="range" min={0} max={30} step={1} value={escolha.espaco} onChange={e => ajustar({ espaco: Number(e.target.value) })} /></label>
            <span role="group" aria-label="Alinhamento">{([['esq', 'Esquerda'], ['centro', 'Centro'], ['dir', 'Direita']] as const).map(([k, r]) => <button type="button" key={k} className={escolha.alinha === k ? 'ativo' : ''} aria-pressed={escolha.alinha === k} onClick={() => ajustar({ alinha: k })}>{r}</button>)}</span>
            <button type="button" onClick={() => { setEscolha(null); setMsg(null) }}>Sem ilustração</button>
          </div>}
          {reduzida && <p className="dica">Ela sai um pouco menor que o pedido, para o título e o começo do texto caberem na mesma página.</p>}
          {!!ppi && ppi < 200 && <p className="aviso" role="status">Neste tamanho a imagem sai com {ppi} ppi, e pode perder nitidez no papel. O ideal é 300: diminua a largura ou envie uma imagem maior.</p>}
          <fieldset className="ilus-onde">
            <legend>Aplicar em</legend>
            {([['este', 'Neste capítulo'], ['alguns', 'Em capítulos escolhidos'], ['livro', 'No livro inteiro']] as const).map(([k, r]) => <label key={k} className="check"><input type="radio" name="ilus-onde" checked={onde === k} onChange={() => setOnde(k)} /> {r}</label>)}
            {onde === 'alguns' && <div className="ilus-caps">
              <button type="button" className="link" onClick={() => setMarcados(marcados.length === caps.length ? [] : caps.map(c => c.id))}>{marcados.length === caps.length ? 'Desmarcar todos' : 'Marcar todos'}</button>
              {caps.map(c => <label key={c.id} className="check"><input type="checkbox" checked={marcados.includes(c.id)} onChange={e => setMarcados(e.target.checked ? [...marcados, c.id] : marcados.filter(x => x !== c.id))} /> <span>{c.titulo || 'Sem título'}{c.ilus !== undefined ? <small> (escolha própria)</small> : ''}</span></label>)}
            </div>}
            {onde === 'livro' && !!proprias.length && <label className="check"><input type="checkbox" checked={trocar} onChange={e => setTrocar(e.target.checked)} /> Trocar também {proprias.length === 1 ? 'no capítulo que tem' : `nos ${proprias.length} capítulos que têm`} escolha própria</label>}
          </fieldset>
          {msg && <p className="aviso" role={msg.erro ? 'alert' : 'status'}>{msg.t}</p>}
          <div className="estilos-acoes">
            <button type="button" disabled={!antes} onClick={desfazer}>↶ Desfazer</button>
            <span className="fim"><button type="button" onClick={fechar}>{antes ? 'Pronto' : 'Cancelar'}</button><button type="button" className="primario" disabled={nada} onClick={aplicar}>{escolha ? 'Aplicar' : 'Aplicar sem ilustração'}</button></span>
          </div>
        </div>
      </div>
    </Modal>
  )
}
const nomes = (v: Capitulo[]) => v.slice(0, 4).map(c => `“${c.titulo || 'Sem título'}”`).join(', ') + (v.length > 4 ? ` e mais ${v.length - 4}` : '')

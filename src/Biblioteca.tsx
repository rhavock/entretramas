import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DIAS_LIXEIRA, palavrasLivro, salvarDocx, useApp } from './store'
import { data } from './planos'
import { lugarDe } from './posicao'
import { PAGINA_PADRAO } from './pagina'
import { abrirBackupTotal, gerarBackupTotal, lerBackup } from './exportar'
import { registrarEvento } from './central'
import { importarDocx } from './docx'
import { baixar, Modal } from './ui'
import { EstadoNuvem, Nuvem } from './TelaNuvem'
import { nuvemLigada } from './nuvem'
import { betaLigada } from './beta'
import { diaDe } from './store'
import { capaMiniatura } from './capa'
import { contarNoFeed, livroAgora } from './feed'
import type { Inspiracao, Livro } from './types'
import type { Tela } from './App'
import { ResumoPenas } from './Conquistas'
import { RitmoCurto } from './Ritmo'
import { publicarNoCatalogo } from './Catalogo'
import { FaixaPrivacidade } from './FaixaPrivacidade'

/* Os ícones do painel superior (RF02/RF04): traço fino, sem preenchimento, herdando a cor de quem os abriga. */
const traco = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }
const IconeDocumento = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...traco}><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /></svg>
)
const IconeLivroAberto = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...traco}><path d="M12 7c-1.8-1.3-4-2-6.5-2H3v13h2.5c2.5 0 4.7.7 6.5 2 1.8-1.3 4-2 6.5-2H21V5h-2.5C16 5 13.8 5.7 12 7z" /><path d="M12 7v13" /></svg>
)
const IconeCapas = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...traco}><rect x="3" y="4" width="7" height="7" rx="1" /><rect x="14" y="4" width="7" height="7" rx="1" /><rect x="3" y="13" width="7" height="7" rx="1" /><rect x="14" y="13" width="7" height="7" rx="1" /></svg>
)
const IconeLombadas = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...traco}><rect x="3.5" y="4" width="4" height="16" rx="1" /><rect x="10" y="4" width="4" height="16" rx="1" /><path d="m17.4 4.6 3.1.8-3 15-3.1-.8z" /></svg>
)
const IconeOrdem = () => (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true" {...traco}><path d="M7 4v16M7 20l-3-3M7 20l3-3" /><path d="M17 20V4M17 4l-3 3M17 4l3 3" /></svg>
)
const IconeFaisca = () => (
  <svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true" {...traco}><path d="M12 3.5 13.6 9 19 10.6 13.6 12.2 12 17.6 10.4 12.2 5 10.6 10.4 9Z" /><path d="M18.4 15.6 19 17.8l2.2.6-2.2.6-.6 2.2-.6-2.2-2.2-.6 2.2-.6Z" /></svg>
)
const IconeChave = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...traco}><path d="m7 10 5 5 5-5" /></svg>
)
const IconeSeta = () => (
  <svg viewBox="0 0 24 24" width="15" height="15" aria-hidden="true" {...traco}><path d="M5 12h13" /><path d="m12 6 6 6-6 6" /></svg>
)

const miniaturas = new Map<string, string>()

/** A miniatura da capa, quando o livro tem arte: a mesma para a capa e para a estante em 3D. */
function useMiniatura(livro: Livro) {
  const chave = livro.capa ? JSON.stringify([livro.id, livro.capa, livro.titulo, livro.autor, livro.pagina?.largura, livro.pagina?.altura]) : ''
  const [src, setSrc] = useState(miniaturas.get(chave))
  useEffect(() => {
    if (!chave || miniaturas.has(chave)) return setSrc(miniaturas.get(chave))
    let vivo = true
    void capaMiniatura(livro).then(d => { miniaturas.set(chave, d); if (vivo) setSrc(d) }).catch(() => {})
    return () => { vivo = false }
  }, [chave])
  return chave ? src : undefined
}

/** Altura da lombada (do formato da página) e espessura (do tamanho do texto), como num livro impresso. */
export function medidasDoLivro(livro: Livro, palavras: number) {
  const altMm = livro.pagina?.altura || PAGINA_PADRAO.altura
  // 1 mm da página vale 1,15 px na prateleira: um A5 fica baixinho ao lado de um A4
  const altura = Math.round(Math.min(286, Math.max(150, altMm * 1.15)))
  // 320 palavras por página e 14 páginas por milímetro de lombada, como num livro de bolso; a escala da
  // espessura é exagerada ao lado da altura, para o nome caber na lombada mesmo num livro fininho
  const espessura = Math.round(Math.min(96, Math.max(22, 9 + palavras / 320 / 14 * 4)))
  return { altura, espessura }
}

/** A proporção do livro é a da página em que ele é escrito: a capa cabe inteira, sem corte nem deformação (RN03). */
const proporcaoDo = (livro: Livro) => `${livro.pagina?.largura || PAGINA_PADRAO.largura} / ${livro.pagina?.altura || PAGINA_PADRAO.altura}`

const numero = (n: number) => n.toLocaleString('pt-BR')
/** Palavras e capítulos: a mesma linha de números em todo canto da biblioteca. */
const numerosDo = (livro: Livro) => {
  const p = palavrasLivro(livro), c = livro.capitulos.length
  return `${numero(p)} ${p === 1 ? 'palavra' : 'palavras'} · ${numero(c)} ${c === 1 ? 'capítulo' : 'capítulos'}`
}

/** As ordens em que a estante pode enfileirar as obras (RF08); valem igual nas capas e nas lombadas. */
const ORDENS = [['edicao', 'Última edição'], ['alfabetica', 'Ordem alfabética'], ['criacao', 'Data de criação'], ['palavras', 'Quantidade de palavras']] as const
type Ordem = (typeof ORDENS)[number][0]
/** O que cada ordem diz quando vai no sentido natural e quando é invertida (RF03). */
const SENTIDOS: Record<Ordem, [string, string]> = {
  edicao: ['Mais recente primeiro', 'Mais antiga primeiro'],
  alfabetica: ['De A a Z', 'De Z a A'],
  criacao: ['Mais recente primeiro', 'Mais antiga primeiro'],
  palavras: ['Mais palavras primeiro', 'Menos palavras primeiro'],
}
/**
 * A mesma base de obras, só em outra ordem: nada é duplicado nem some ao trocar de vista ou de ordem (RN01/RN03).
 * O desempate é sempre pelo identificador, para que duas obras iguais no critério não dancem de lugar a cada desenho.
 */
function ordenar(livros: Livro[], ordem: Ordem, invertida: boolean) {
  const sinal = invertida ? -1 : 1
  const peso = (l: Livro) => (ordem === 'criacao' ? l.criadoEm : ordem === 'palavras' ? palavrasLivro(l) : l.atualizadoEm)
  return [...livros].sort((a, b) => {
    const d = ordem === 'alfabetica' ? a.titulo.localeCompare(b.titulo, 'pt-BR') : peso(b) - peso(a)
    return (d || a.id.localeCompare(b.id)) * (d ? sinal : 1)
  })
}

/**
 * Onde o editor reabre quando o autor retoma a escrita (RF05/CA03): o ponto em que a escrita parou, se houver
 * memória dele, e só na falta disso o capítulo mexido por último. O lugar exato dentro do capítulo quem devolve
 * é o editor, que é quem sabe onde o cursor cabe.
 */
const ultimoCapitulo = (livro: Livro) => {
  if (lugarDe(livro)) return undefined // há memória do lugar: o manuscrito abre nele, e apontar o capítulo o levaria ao começo
  return [...livro.capitulos].sort((a, b) => (b.em ?? 0) - (a.em ?? 0))[0]?.id
}

/**
 * Menu de ações secundárias (RF07): nada deixa de existir, só para de disputar espaço com Novo manuscrito e
 * Importar DOCX. Fecha no Esc, ao clicar fora e assim que uma ação é escolhida.
 */
function Menu({ rotulo, titulo, classe, children }: { rotulo: ReactNode; titulo?: string; classe?: string; children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  const caixa = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setAberto(false) }
    document.addEventListener('mousedown', fora)
    document.addEventListener('keydown', tecla)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla) }
  }, [aberto])
  return (
    <div className={'menu-acoes' + (classe ? ' ' + classe : '')} ref={caixa}>
      <button className="menu-abre" title={titulo} aria-expanded={aberto} aria-haspopup="menu" onClick={() => setAberto(a => !a)}>{rotulo}</button>
      {aberto && <div className="menu-caixa" role="menu" onClick={() => setAberto(false)}>{children}</div>}
    </div>
  )
}

/** Um livro em pé na prateleira: a lombada de frente, que se levanta ao ser apontada, focada ou escolhida (RF03). */
function LivroEmPe({ livro, aberto, escolher, abrir, ficha, excluir }: { livro: Livro; aberto: boolean; escolher(): void; abrir(): void; ficha(): void; excluir(): void }) {
  const palavras = palavrasLivro(livro)
  const m = medidasDoLivro(livro, palavras)
  // na prateleira a lombada tem largura e altura de livro de verdade: faixas estáveis, nunca um filete ilegível (RF09)
  const espessura = Math.min(90, Math.max(44, m.espessura))
  const altura = Math.round(244 + ((Math.min(286, m.altura) - 150) / 136) * 56)
  const caixa = useRef<HTMLDivElement>(null)
  // o card sai à direita da lombada; só vira para a esquerda quando não há prateleira que o comporte (CA10)
  const [paraEsquerda, setParaEsquerda] = useState(false)
  useEffect(() => {
    const livro3d = caixa.current
    if (!aberto || !livro3d) return
    // o card cabe à direita? senão vai para o lado que tiver mais folga, sempre dentro da tela (CA10)
    const l = livro3d.getBoundingClientRect(), precisa = 300
    const direita = window.innerWidth - l.right, esquerda = l.left
    setParaEsquerda(direita < precisa && esquerda > direita)
  }, [aberto])
  return (
    <div className={'livro3d' + (aberto ? ' aberto' : '') + (paraEsquerda ? ' card-esquerda' : '')} ref={caixa}
      style={{ '--alt': altura + 'px', '--esp': espessura + 'px', '--cor': livro.cor || '#2f4f43' } as React.CSSProperties}>
      <button className="lombada" aria-expanded={aberto} onClick={escolher}
        title={`${livro.titulo}${livro.autor ? ', de ' + livro.autor : ''} — ${numerosDo(livro)}`}>
        <span className="lombada-tit">{livro.titulo}</span>
        {livro.autor && espessura >= 30 && <span className="lombada-autor">{livro.autor}</span>}
      </button>
      {/* o card da obra apontada: o título inteiro, os números e o caminho para dentro dela, sem sair da estante (RF11) */}
      <span className="etiqueta3d">
        <strong>{livro.titulo}</strong>
        <small>{numerosDo(livro)}</small>
        <span className="etiqueta-risco" aria-hidden="true" />
        <span className="etiqueta-acoes">
          <button className="primario" onClick={abrir}><IconeLivroAberto /> Abrir obra <IconeSeta /></button>
          <Menu rotulo="⋯" classe="etiqueta-menu" titulo={`Mais ações de ${livro.titulo}`}>
            <button onClick={ficha}>Ficha da obra</button>
            <button className="perigo" onClick={excluir}>Excluir obra</button>
          </Menu>
        </span>
      </span>
    </div>
  )
}

/**
 * O livro como objeto: a capa inteira, de frente, com a sombra que a apoia. Sem lombada nem corte de folhas à
 * vista — o que se quer ver aqui é a arte da capa, e qualquer faixa ao lado dela disputava a atenção.
 * Serve na estante e, maior, na janela de informações.
 */
export function LivroTridimensional({ livro, altura }: { livro: Livro; altura: number }) {
  const src = useMiniatura(livro)
  // se a imagem da capa falhar, o livro aparece com a capa gerada: o arquivo cadastrado não é tocado (RF06/CA07)
  const [falhou, setFalhou] = useState('')
  const { espessura } = medidasDoLivro(livro, palavrasLivro(livro))
  // a espessura da lombada acompanha o tamanho em que o livro aparece na tela
  const esp = Math.max(12, Math.round((espessura * 0.42 * altura) / 300))
  return (
    <span className="l3d" style={{ '--alt': altura + 'px', '--esp': esp + 'px', '--cor': livro.cor || '#2f4f43', '--prop': proporcaoDo(livro) } as React.CSSProperties}>
      <span className="l3d-corpo">
        <span className="l3d-frente">
          {src && falhou !== src
            ? <img src={src} alt="" loading="lazy" onError={() => setFalhou(src)} />
            : <span className="l3d-lisa"><strong>{livro.titulo}</strong><em>{livro.autor}</em></span>}
        </span>
      </span>
    </span>
  )
}

/** Livro com capa criada mostra a capa de verdade; os outros, a capa lisa com título e autor (RN04). */
function CapaEstante({ livro, abrir }: { livro: Livro; abrir(): void }) {
  return (
    <button className="capa-livro" onClick={abrir} aria-label={`Abrir ${livro.titulo}${livro.autor ? ', de ' + livro.autor : ''}`}>
      <LivroTridimensional livro={livro} altura={300} />
    </button>
  )
}

/**
 * Retomada da escrita (RF05): a obra editada por último, com a capa, os números e o botão que devolve o autor
 * ao capítulo em que parou. Sem obras, o lugar dele é do convite a começar a primeira.
 */
function Retomar({ livro, continuar }: { livro: Livro; continuar(): void }) {
  const caps = livro.capitulos.length
  return (
    <section className="retomar">
      <button className="retomar-capa" onClick={continuar} aria-label={`Continuar escrevendo ${livro.titulo}`}><LivroTridimensional livro={livro} altura={112} /></button>
      <div className="retomar-dados">
        <h2>Continuar escrevendo</h2>
        <strong className="retomar-tit">{livro.titulo}</strong>
        <p className="meta retomar-caps"><IconeLivroAberto /> {caps} {caps === 1 ? 'capítulo' : 'capítulos'}</p>
      </div>
      <button className="primario retomar-botao" onClick={continuar}>Continuar escrevendo <IconeSeta /></button>
    </section>
  )
}

/** CA04: sem obras, o lugar da retomada é do convite a escrever a primeira — e nunca de números inventados. */
function RetomarVazio({ criar }: { criar(): void }) {
  return (
    <section className="retomar retomar-vazio">
      <div className="retomar-dados">
        <h2>Comece por aqui</h2>
        <strong className="retomar-tit">A sua primeira obra</strong>
        <p className="meta">Comece uma página em branco ou traga um manuscrito que já existe.</p>
      </div>
      <button className="primario retomar-botao" onClick={criar}>Criar o primeiro manuscrito <IconeSeta /></button>
    </section>
  )
}

/** A janela do livro: o livro em 3D, os números e por onde continuar. */
function FichaDoLivro({ livro, onClose, ir }: { livro: Livro; onClose(): void; ir(t: Tela): void }) {
  /** o autor pediu para pôr este livro no catálogo público: o catálogo é só de obra já publicada */
  const [catalogo, setCatalogo] = useState(false)
  const palavras = palavrasLivro(livro)
  const cenas = livro.cenas.length, mundo = livro.fichas.length
  const comMeta = livro.meta > 0
  return (
    <Modal titulo={livro.titulo} onClose={onClose}>
      <div className="ficha-livro">
        <LivroTridimensional livro={livro} altura={230} />
        <div className="ficha-livro-dados">
          <p className="autoria">{livro.autor || <em>sem nome de autor(a)</em>}</p>
          {livro.genero && <p className="dica">{livro.genero}</p>}
          <dl className="numeros-livro">
            <div><b>{numero(palavras)}</b><span>palavras</span></div>
            <div><b>{numero(livro.capitulos.length)}</b><span>{livro.capitulos.length === 1 ? 'capítulo' : 'capítulos'}</span></div>
            <div><b>{cenas || '—'}</b><span>{cenas === 1 ? 'cena' : 'cenas'}</span></div>
            <div><b>{mundo || '—'}</b><span>mundo</span></div>
          </dl>
          <div className="progresso" role="progressbar" aria-label="Progresso em relação à meta de palavras" aria-valuemin={0} aria-valuemax={livro.meta} aria-valuenow={Math.min(palavras, livro.meta)}>
            <i style={{ width: comMeta ? Math.min(100, (palavras / livro.meta) * 100) + '%' : 0 }} />
          </div>
          <p className="dica">{comMeta ? `${numero(palavras)} de ${numero(livro.meta)} palavras` : 'sem meta'} · editado em {data(livro.atualizadoEm)} · começado em {data(livro.criadoEm)}</p>
        </div>
      </div>
      <div className="rodape">
        <button title="O catálogo literário do Entretramas é exclusivo para livros já publicados" onClick={() => setCatalogo(true)}>Publicar no catálogo</button>
        {betaLigada() && <button onClick={() => ir({ nome: 'beta', livro: livro.id })}>Leitores beta</button>}
        <button onClick={() => { location.hash = `#/livro/${encodeURIComponent(livro.id)}/exportar`; ir({ nome: 'livro', id: livro.id }) }}>Exportar</button>
        <button className="primario" onClick={() => ir({ nome: 'livro', id: livro.id, cap: ultimoCapitulo(livro) })}>Continuar escrevendo</button>
      </div>
      {catalogo && (
        <Modal titulo="Publicar no catálogo" onClose={() => setCatalogo(false)}>
          <p>O catálogo literário é exclusivo para <strong>livros já publicados</strong>. O que está no editor — manuscritos, rascunhos e obras em desenvolvimento — fica aqui na sua oficina e nunca vai para o catálogo público sozinho.</p>
          <p className="dica">Se <strong>{livro.titulo}</strong> já saiu por uma editora ou em publicação independente, cadastre a obra no catálogo com o link oficial que comprova a publicação. A moderação confere antes de ela aparecer para os leitores.</p>
          <div className="rodape">
            <button onClick={() => setCatalogo(false)}>Entendi</button>
            <button className="primario" onClick={() => { onClose(); publicarNoCatalogo({ titulo: livro.titulo, autores: livro.autor, genero: livro.genero }) }}>Minha obra já foi publicada</button>
          </div>
        </Modal>
      )}
    </Modal>
  )
}

export default function Biblioteca({ ir }: { ir(t: Tela): void }) {
  const { livros, criarLivro, inserirLivro, excluirLivro, restaurarLivro, apagarDaLixeira, inspiracoes, setInspiracoes, config, setConfig } = useApp()
  const emPe = config.vistaEstante === 'estante'
  const ordem: Ordem = config.ordemEstante ?? 'edicao'
  const invertida = config.ordemSentido === 'invertida'
  const donoLocal = useApp(s => s.donoLocal), lixeira = useApp(s => s.lixeira).filter(x => x.dono === donoLocal)
  const [verLixeira, setVerLixeira] = useState(false)
  /** o livro cuja janela de informações está aberta */
  const [ficha, setFicha] = useState<string | null>(null)
  /** a lombada escolhida na prateleira: o card dela fica aberto até o autor escolher outra (RF03/CA04) */
  const [escolhido, setEscolhido] = useState<string | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const [insp, setInsp] = useState({ texto: '', fonte: '' })
  // a inspiração recém-tirada fica à mão por um instante: tirar uma frase é um clique, e um clique não deve custar uma lembrança
  const [tirada, setTirada] = useState<{ insp: Inspiracao; onde: number } | null>(null)
  // uma inspiração por dia, em rodízio
  const doDia = inspiracoes.length ? inspiracoes[Math.floor(Date.now() / 86_400_000) % inspiracoes.length] : null
  const [novo, setNovo] = useState(false)
  const [form, setForm] = useState({ titulo: '', autor: '', genero: '' })
  const [msg, setMsg] = useState('')
  const [excluir, setExcluir] = useState<string | null>(null)
  const docx = useRef<HTMLInputElement>(null)
  const backup = useRef<HTMLInputElement>(null)
  const [nuvem, setNuvem] = useState(false)
  const exigirVaga = (fn: () => void) => fn
  /** abrir a obra é sempre voltar ao capítulo em que ela parou (RF05/CA03) */
  const abrirLivro = (l: Livro) => ir({ nome: 'livro', id: l.id, cap: ultimoCapitulo(l) })

  async function aoImportarDocx(f?: File) {
    if (!f) return
    setMsg('Importando manuscrito…')
    try {
      const { capitulos, pagina, original, artes } = await importarDocx(f, f.name)
      const id = criarLivro({ titulo: f.name.replace(/\.docx$/i, ''), capitulos, pagina: { ...PAGINA_PADRAO, ...pagina }, docx: f.name, ...(artes ? { artes } : {}) })
      await salvarDocx(id, original)
      void contarNoFeed('manuscrito', livroAgora(id))
      setMsg('')
      ir({ nome: 'livro', id, extrair: true })
    } catch (e) { setMsg('Não foi possível importar: ' + (e as Error).message) }
  }
  async function aoRestaurar(f?: File) {
    if (!f) return
    try {
      if (!/\.zip$/i.test(f.name)) { inserirLivro(await lerBackup(f)); return setMsg('Backup restaurado.') }
      setMsg(await restaurarEstante(f))
    } catch (e) { setMsg((e as Error).message) }
  }
  /** Backup da estante inteira (ZIP): restaura livro a livro, até onde o plano comporta. Os livros entram como novos. */
  async function restaurarEstante(f: File) {
    const arquivos = await abrirBackupTotal(f)
    let n = 0
    for (const a of arquivos) { inserirLivro(await lerBackup(a)); n++ }
    return `${n} de ${arquivos.length} ${arquivos.length === 1 ? 'livro restaurado' : 'livros restaurados'}.${n < arquivos.length ? ' Os demais não couberam no limite de livros do seu plano.' : ''}`
  }
  async function backupDeTudo() {
    setMsg('Preparando o backup da estante…')
    try {
      baixar(await gerarBackupTotal(livros), `entretramas_estante_${diaDe()}.zip`)
      void registrarEvento('exportacao', '', `Backup da estante inteira: ${livros.length} ${livros.length === 1 ? 'livro' : 'livros'}`)
      setMsg('Backup da estante baixado. Guarde o arquivo fora deste computador também.')
    } catch (e) { setMsg('Não foi possível gerar o backup: ' + (e as Error).message) }
  }

  // a prévia fica presa à obra escolhida até o Esc, outra escolha ou um clique fora dela (RF10)
  useEffect(() => {
    if (!escolhido) return
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setEscolhido(null) }
    const fora = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest?.('.livro3d')) setEscolhido(null) }
    document.addEventListener('keydown', tecla)
    document.addEventListener('mousedown', fora)
    return () => { document.removeEventListener('keydown', tecla); document.removeEventListener('mousedown', fora) }
  }, [escolhido])
  useEffect(() => { if (!emPe) setEscolhido(null) }, [emPe])

  const alvo = livros.find(l => l.id === excluir)
  const naOrdem = ordenar(livros, ordem, invertida)
  // a obra em destaque é sempre a editada por último, não a primeira da ordem escolhida
  const retomar = livros.length ? [...livros].sort((a, b) => b.atualizadoEm - a.atualizadoEm)[0] : null
  return (
    <section className="pagina biblioteca">
      <div className="cabecalho">
        <div>
          <h1 className="titulo-regua">Minhas Obras</h1>
          <p className="sub">{livros.length ? `${livros.length} ${livros.length === 1 ? 'obra' : 'obras'} em seu universo literário` : 'Comece criando um livro ou importando um manuscrito do Word.'}</p>
        </div>
        <div className="acoes">
          <button className="primario" onClick={exigirVaga(() => setNovo(true))}>Novo manuscrito</button>
          <button onClick={exigirVaga(() => docx.current?.click())}><IconeDocumento /> Importar DOCX</button>
          {betaLigada() && <button data-novo="leitores-beta" title="Salas privadas para mostrar a obra a leitores de confiança antes de publicar" onClick={() => ir({ nome: 'beta' })}>Leitores beta</button>}
          <Menu rotulo="⋯" titulo="Backup, restauração e lixeira">
            {livros.length > 0 && <button title="Baixa um ZIP com o backup de cada livro: capítulos, fichas, enredo, mapas, capa e imagens" onClick={backupDeTudo}>Backup de tudo</button>}
            <button onClick={exigirVaga(() => backup.current?.click())}>Restaurar backup</button>
            {lixeira.length > 0 && <button title="Livros excluídos nos últimos 30 dias, para restaurar" onClick={() => setVerLixeira(true)}>Lixeira ({lixeira.length})</button>}
          </Menu>
          {nuvemLigada() && <button className="botao-nuvem" title="Seus livros ficam guardados na nuvem da conta e se atualizam sozinhos" onClick={() => setNuvem(true)}><EstadoNuvem /></button>}
          <input ref={docx} type="file" accept=".docx" hidden onChange={e => { aoImportarDocx(e.target.files?.[0]); e.target.value = '' }} />
          <input ref={backup} type="file" accept=".json,.autor,.zip" hidden onChange={e => { aoRestaurar(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>

      {msg && <div className="aviso">{msg}</div>}

      {/* o alto da estante: a retomada da escrita e, ao lado, o progresso do autor (RF06) */}
      <div className="biblioteca-topo">
        {retomar
          ? <Retomar livro={retomar} continuar={() => abrirLivro(retomar)} />
          : <RetomarVazio criar={exigirVaga(() => setNovo(true))} />}
        <div className="biblioteca-progresso">
          <ResumoPenas abrir={() => ir({ nome: 'conquistas' })} />
          <RitmoCurto painel abrir={() => ir({ nome: 'conquistas' })} />
        </div>
      </div>

      {!livros.length && (
        <div className="estante-vazia">
          <blockquote className="epigrafe">“Escrever é reescrever.”<cite>Comece pelo primeiro capítulo — ou traga o manuscrito que já existe.</cite></blockquote>
        </div>
      )}
      {livros.length > 0 && doDia && <blockquote className="epigrafe pequena">“{doDia.texto}”{doDia.fonte && <cite>{doDia.fonte}</cite>}</blockquote>}

      {livros.length > 0 && (
        <>
          <div className="divisor-pena" aria-hidden="true">✦</div>
          <div className="secao-obras">
            <h2 className="titulo-regua">Todas as obras</h2>
            <div className="secao-obras-ferramentas">
              {/* seletor permanente das duas visualizações (RF04): as mesmas obras, sem recarregar a página */}
              <div className="vista-seletor" role="group" aria-label="Visualização das obras">
                <button className={emPe ? '' : 'ativo'} aria-pressed={!emPe} title="Ver as capas lado a lado" onClick={() => setConfig({ vistaEstante: 'capas' })}><IconeCapas /> Capas</button>
                <button className={emPe ? 'ativo' : ''} aria-pressed={emPe} title="Ver os livros em pé, como numa estante de verdade" onClick={() => setConfig({ vistaEstante: 'estante' })}><IconeLombadas /> Lombadas</button>
              </div>
              {livros.length > 1 && (
                <Menu rotulo={<IconeOrdem />} classe="ordem-botao" titulo={`Ordenar as obras — ${ORDENS.find(([id]) => id === ordem)![1]}, ${SENTIDOS[ordem][invertida ? 1 : 0].toLowerCase()}`}>
                  {ORDENS.map(([id, nome]) => (
                    <button key={id} className={id === ordem ? 'escolhido' : ''} aria-checked={id === ordem} role="menuitemradio" onClick={() => setConfig({ ordemEstante: id })}>
                      {id === ordem ? '✓ ' : ''}{nome}
                    </button>
                  ))}
                  <button role="menuitem" className="menu-risco" title="Inverter a ordem das obras" onClick={() => setConfig({ ordemSentido: invertida ? 'padrao' : 'invertida' })}>
                    ⇅ Inverter a ordem<small>{SENTIDOS[ordem][invertida ? 1 : 0]}</small>
                  </button>
                </Menu>
              )}
            </div>
          </div>
        </>
      )}

      {livros.length > 0 && (emPe ? (
        <div className="estante3d">
          {naOrdem.map(l => (
            <LivroEmPe key={l.id} livro={l} aberto={escolhido === l.id} escolher={() => setEscolhido(e => (e === l.id ? null : l.id))}
              abrir={() => abrirLivro(l)} ficha={() => setFicha(l.id)} excluir={() => setExcluir(l.id)} />
          ))}
          {/* o vão que sobra na prateleira é um convite, não um buraco (RF12) */}
          <button className="livro3d vago" onClick={exigirVaga(() => setNovo(true))} title="Começar um manuscrito novo nesta prateleira">
            <span><b aria-hidden="true">+</b>Novo manuscrito</span>
          </button>
        </div>
      ) : (
        <div className="estante">
          {naOrdem.map(l => (
            <article key={l.id} className="livro">
              <CapaEstante livro={l} abrir={() => abrirLivro(l)} />
              <div className="livro-pe">
                <div className="livro-dados">
                  <h3 className="livro-tit"><button className="link" onClick={() => abrirLivro(l)} title={l.titulo}>{l.titulo}</button></h3>
                  <p className="meta">{numerosDo(l)}</p>
                </div>
                <Menu rotulo="⋯" titulo={`Ações de ${l.titulo}`}>
                  <button onClick={() => abrirLivro(l)}>Continuar escrevendo</button>
                  <button onClick={() => setFicha(l.id)}>Ficha da obra</button>
                  {betaLigada() && <button onClick={() => ir({ nome: 'beta', livro: l.id })}>Criar sala de leitores beta</button>}
                  <button className="perigo" onClick={() => setExcluir(l.id)}>Excluir obra</button>
                </Menu>
              </div>
            </article>
          ))}
        </div>
      ))}

      {ficha && livros.some(l => l.id === ficha) && <FichaDoLivro livro={livros.find(l => l.id === ficha)!} onClose={() => setFicha(null)} ir={ir} />}

      <details className="bloco inspiracoes">
        <summary>
          <span className="insp-marca" aria-hidden="true"><IconeFaisca /></span>
          <span className="insp-nome">Inspirações</span>
          {inspiracoes.length > 0 && <span className="insp-conta">{inspiracoes.length}</span>}
          <span className="insp-chave" aria-hidden="true"><IconeChave /></span>
        </summary>
        <p className="dica">Frases, imagens e ideias que você quer ter por perto. Uma delas aparece por dia no alto da estante. Ficam guardadas só neste navegador.</p>
        {tirada && (
          <p className="insp-desfazer">
            <span>Tirada da gaveta: “{tirada.insp.texto.length > 60 ? tirada.insp.texto.slice(0, 60) + '…' : tirada.insp.texto}”</span>
            <button className="link" onClick={() => { const volta = [...inspiracoes]; volta.splice(tirada.onde, 0, tirada.insp); setInspiracoes(volta); setTirada(null) }}>Trazer de volta</button>
          </p>
        )}
        {inspiracoes.length === 0
          ? <p className="insp-vazio">Nenhuma ainda. A primeira frase que você guardar já aparece no alto da estante.</p>
          : (
            <div className="insp-grade">
              {inspiracoes.map(i => (
                <figure key={i.id} className={'insp-card' + (doDia && doDia.id === i.id ? ' hoje' : '')}>
                  <blockquote>{i.texto}</blockquote>
                  {i.fonte && <figcaption>{i.fonte}</figcaption>}
                  {doDia && doDia.id === i.id && <span className="insp-hoje">No alto da estante hoje</span>}
                  <button className="insp-tirar" title={`Tirar esta inspiração da gaveta`} aria-label={`Tirar a inspiração “${i.texto.slice(0, 40)}”`} onClick={() => { setInspiracoes(inspiracoes.filter(x => x.id !== i.id)); setTirada({ insp: i, onde: inspiracoes.indexOf(i) }) }}>×</button>
                </figure>
              ))}
            </div>
          )}
        <form className="insp-form" onSubmit={e => { e.preventDefault(); if (!insp.texto.trim()) return; setInspiracoes([...inspiracoes, { id: Date.now().toString(36), texto: insp.texto.trim(), fonte: insp.fonte.trim() }]); setInsp({ texto: '', fonte: '' }); setTirada(null) }}>
          <input value={insp.texto} placeholder="A frase ou ideia" aria-label="Inspiração" maxLength={400} onChange={e => setInsp({ ...insp, texto: e.target.value })} />
          <input className="insp-fonte" value={insp.fonte} placeholder="De onde vem (opcional)" aria-label="Fonte" maxLength={120} onChange={e => setInsp({ ...insp, fonte: e.target.value })} />
          <button className="primario" disabled={!insp.texto.trim()}>Guardar</button>
        </form>
      </details>

      {/* a faixa institucional vem depois das Inspirações, no fluxo da página, nas duas vistas e com ou sem obras (US03 RF01) */}
      <FaixaPrivacidade ir={ir} />

      {novo && (
        <Modal titulo="Novo manuscrito" onClose={() => setNovo(false)}>
          <form onSubmit={e => { e.preventDefault(); const id = criarLivro({ ...form, titulo: form.titulo.trim() || 'Livro sem título' }); void contarNoFeed('manuscrito', livroAgora(id)); setNovo(false); setForm({ titulo: '', autor: '', genero: '' }); ir({ nome: 'livro', id }) }}>
            <label>Título<input autoFocus value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} /></label>
            <label>Autor(a)<input value={form.autor} onChange={e => setForm({ ...form, autor: e.target.value })} /></label>
            <label>Gênero<input value={form.genero} onChange={e => setForm({ ...form, genero: e.target.value })} placeholder="Fantasia, romance, suspense…" /></label>
            <div className="rodape"><button type="button" onClick={() => setNovo(false)}>Cancelar</button><button className="primario">Criar manuscrito</button></div>
          </form>
        </Modal>
      )}
      {nuvem && <Nuvem livros={livros} restaurar={restaurarEstante} onClose={() => setNuvem(false)} />}
      {alvo && (
        <Modal titulo="Excluir livro" onClose={() => setExcluir(null)}>
          <p>Mandar <strong>{alvo.titulo}</strong> para a lixeira, com todos os capítulos, fichas e imagens? Ele fica guardado neste aparelho por {DIAS_LIXEIRA} dias e pode ser restaurado nesse prazo. Na nuvem e nos outros aparelhos ele deixa de aparecer.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { excluirLivro(alvo.id); setExcluir(null); setEscolhido(null) }}>Mandar para a lixeira</button></div>
        </Modal>
      )}
      {verLixeira && (
        <Modal titulo="Lixeira" onClose={() => { setVerLixeira(false); setApagar(null) }}>
          <p className="dica">Livros excluídos ficam guardados neste aparelho por {DIAS_LIXEIRA} dias. Restaurar devolve o livro à estante, com texto, fichas, imagens e histórico, e ele volta para a nuvem da conta.</p>
          {lixeira.length === 0 ? <p>A lixeira está vazia.</p> : <ul className="lixeira">{lixeira.map(x => { const resta = Math.max(0, DIAS_LIXEIRA - Math.floor((Date.now() - x.em) / 86_400_000)); return (
            <li key={x.livro.id}>
              <div><strong>{x.livro.titulo}</strong><span>{numero(palavrasLivro(x.livro))} palavras · {x.livro.capitulos.length} cap. · excluído em {data(x.em)} · {resta <= 1 ? 'último dia' : `some em ${resta} dias`}</span></div>
              {apagar === x.livro.id
                ? <span className="confirma">Apagar de vez? Não tem volta. <button className="perigo" onClick={() => { apagarDaLixeira(x.livro.id); setApagar(null) }}>Apagar</button><button onClick={() => setApagar(null)}>Cancelar</button></span>
                : <span className="acoes"><button className="primario" onClick={() => restaurarLivro(x.livro.id)}>Restaurar</button><button className="link perigo" onClick={() => setApagar(x.livro.id)}>Apagar de vez</button></span>}
            </li>) })}</ul>}
        </Modal>
      )}
    </section>
  )
}

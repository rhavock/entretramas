import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useApp } from './store'
import { completo } from './planos'
import { Cenario, PINTADAS, type Cena } from './Cenario'
import { AMBIENTES, CATEGORIAS, ambienteAtual, ambientePorId, buscarAmbientes, exigenciaDe, fotoComoAmbiente, liberado, proprioComoAmbiente, type Ambiente as Amb, type Categoria } from './ambientes'
import { ESTACOES, SOM_DO_CENARIO, abrirMesa, ancorar, type Ancora, type Estacao, type Mesa } from './radio'
import { Modal, avisar, confirmar } from './ui'
import { carregarPenas, usePenas } from './penas'
import { identidade, STRELLA } from './extracao'
import { Enquadrar } from './CenarioProprio'
import type { CenarioProprio, Config, FotoCenario, MisturaSalva } from './types'

/** O que a conta guarda do rádio: a mistura em cartaz, o volume e as combinações com nome. */
interface RadioGuardado { sons?: Record<string, number>; volumeSom?: number; misturas?: MisturaSalva[] }
import { paletaSobreFoto, useLuzDaFoto } from './luzDaFoto'
import { contrasteDe, coresDaImagem, coresDoSvg, montarPaleta, vestir, type PaletaPropria } from './paletaAuto'

export const SKINS: { id: string; nome: string; basica: boolean; cores: string[]; cena: Cena; escura?: boolean }[] = [
  { id: 'pergaminho', nome: 'Pena e ouro', basica: true, cores: ['#f6f1e6', '#1d4a35', '#a8873f'], cena: 'colinas' },
  { id: 'esmeralda', nome: 'Esmeralda e ouro', basica: true, cores: ['#081c14', '#1f6b48', '#c9a24a'], cena: 'biblioteca', escura: true },
  { id: 'nevoa', nome: 'Névoa', basica: true, cores: ['#eef0f2', '#2f4f6f', '#7d8ea0'], cena: 'mar' },
  { id: 'bosque', nome: 'Bosque', basica: false, cores: ['#eef1e6', '#3d5a34', '#8a8f3f'], cena: 'colinas' },
  { id: 'rosa', nome: 'Rosa antigo', basica: false, cores: ['#f6ecea', '#8a3d56', '#b08968'], cena: 'vila' },
  { id: 'bordo', nome: 'Bordô', basica: false, cores: ['#f5efe3', '#6e2a34', '#a8843f'], cena: 'vila' },
  { id: 'oceano', nome: 'Oceano', basica: false, cores: ['#eaf3f3', '#0f5b66', '#c08a3e'], cena: 'mar' },
  { id: 'lavanda', nome: 'Lavanda', basica: false, cores: ['#f1eef7', '#5b3f8c', '#a58a5a'], cena: 'noite' },
  { id: 'terracota', nome: 'Terracota', basica: false, cores: ['#f8efe6', '#a2482b', '#b58a3c'], cena: 'vila' },
  { id: 'ambar', nome: 'Âmbar', basica: false, cores: ['#f8f2e2', '#8a5a12', '#3f6b5a'], cena: 'colinas' },
  { id: 'grafite', nome: 'Grafite', basica: false, cores: ['#f1f1f0', '#3a3f45', '#8c8f94'], cena: 'noite' },
  { id: 'aurora', nome: 'Aurora boreal', basica: true, cores: ['#06131f', '#1f7f86', '#7fdcc0'], cena: 'aurora', escura: true },
  { id: 'deserto', nome: 'Crepúsculo no deserto', basica: true, cores: ['#1a0f1c', '#a4472c', '#f0a65a'], cena: 'deserto', escura: true },
  { id: 'cosmos', nome: 'Céu profundo', basica: true, cores: ['#070b1c', '#3557b0', '#e8b860'], cena: 'cosmos', escura: true },
  { id: 'cidade', nome: 'Cidade ao anoitecer', basica: true, cores: ['#100e1a', '#7648a0', '#f2c14e'], cena: 'cidade', escura: true },
  { id: 'alvorada', nome: 'Alvorada na serra', basica: true, cores: ['#f6efe9', '#3d5f8a', '#d9794a'], cena: 'alvorada' },
]
const NIVEIS = [['sem', 'Sem'], ['leve', 'Leve'], ['forte', 'Forte']] as const

/** Cenas que têm movimento desenhado (RF08); nas outras, ligar a animação não muda nada. */
const ANIMADAS = new Set(['chuva', 'aurora', 'refugio', 'mansao', 'floresta', 'florestalunar'])

/**
 * O movimento anda por padrão, menos onde não deve: quem pede movimento reduzido no sistema operacional e
 * aparelhos de pouca força recebem o cenário parado sem precisar pedir. 'sim' e 'nao' são a palavra final de
 * quem escreve, e valem sobre o palpite (CA13).
 */
export function animar(escolha: 'auto' | 'sim' | 'nao' | undefined): boolean {
  if (escolha === 'sim') return true
  if (escolha === 'nao') return false
  if (typeof window === 'undefined') return false
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false
  const nucleos = navigator.hardwareConcurrency ?? 8
  const memoria = (navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8
  return nucleos > 4 && memoria > 4
}

/** Um resultado da busca em bancos de imagens, como o serviço o devolve, com o crédito já junto. */
interface Achado { id: string; fornecedor: string; titulo: string; autor: string; autorUrl: string; licenca: string; licencaUrl: string; origem: string; url: string; miniatura: string; largura: number; altura: number; atribuicao: string }

/** A busca mora no serviço: a credencial do acervo fica lá, e o cache de lá é que segura a cota (RF02). */
async function pedirCenarios(rota: string, corpo: Record<string, unknown> = {}) {
  const r = await fetch(`${STRELLA}/cenarios/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.erro || 'A busca de cenários não respondeu agora. Tente de novo em instantes.')
  return j
}

async function buscarFora(corpo: Record<string, unknown>) {
  const r = await fetch(`${STRELLA}/cenarios/buscar`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) })
  const j = await r.json().catch(() => null)
  if (!r.ok) throw new Error(j?.erro || 'A busca de cenários não respondeu agora. Tente de novo em instantes.')
  return j as { achados: Achado[]; total: number; paginas: number; fonte: string; doCache?: boolean }
}
const DESFOQUE = { sem: 'none', leve: 'blur(7px) saturate(1.1)', forte: 'blur(18px) saturate(1.25)' }
/** A skin que vale agora: fora do Premium, uma escolha que não é da seleção básica volta ao padrão. */
export const skinAtual = (id: string, tudo: boolean) => SKINS.find(s => s.id === id && (tudo || s.basica)) ?? SKINS[0]
/** valores de fábrica dos controles de aparência, para o botão que restaura tudo (RN05) */
export const TRANSP_PADRAO = 44, ESCURECER_PADRAO = 0, LUZ_PADRAO = 100

// A prévia não é salva em lugar nenhum: vive só enquanto a janela está aberta, e some ao cancelar (RN12).
let emPrevia: string | null = null
const ouvintes = new Set<() => void>()
const assinarPrevia = (f: () => void) => { ouvintes.add(f); return () => { ouvintes.delete(f) } }
const verPrevia = (id: string | null) => { emPrevia = id; ouvintes.forEach(f => f()) }
const usarPrevia = () => useSyncExternalStore(assinarPrevia, () => emPrevia)

/** A luz e o escurecimento do cenário, já dentro dos limites dos controles. */
const luzEscolhida = (config: Config) => Math.min(100, Math.max(10, config.luzCenario ?? LUZ_PADRAO))
const escuroEscolhido = (config: Config) => Math.min(80, Math.max(0, config.escurecer ?? ESCURECER_PADRAO))

/** A paleta que a oficina veste com este fundo: a escolhida, ou o par dela quando a foto esconderia o texto. */
function usePaletaEmUso(amb: Amb | null) {
  const config = useApp(s => s.config), sub = useApp(s => s.sub)
  const luz = useLuzDaFoto(amb), skin = skinAtual(config.skin, completo(sub))
  return paletaSobreFoto(luz, skin.id, !!skin.escura, config.paletaPropria ?? null, { luz: luzEscolhida(config) / 100, escurecer: escuroEscolhido(config) / 100 })
}

/** O cenário do ambiente de escrita, atrás de toda a oficina. O do manuscrito aberto vence o geral. */
export function CenarioFundo({ livroId }: { livroId?: string }) {
  const config = useApp(s => s.config)
  const livro = useApp(s => s.livros.find(l => l.id === livroId))
  const previa = usarPrevia()
  const amb = previa ? ambientePorId(previa, config.fotos ?? [], config.proprios ?? []) : ambienteAtual(config, livro)
  const emUso = usePaletaEmUso(amb)
  if (!amb || (!amb.cena && !amb.foto && !amb.proprio)) return null
  const luz = luzEscolhida(config), escuro = escuroEscolhido(config)
  const cores = SKINS.find(s => s.id === amb.paleta)?.cores ?? SKINS[0].cores
  return (
    <div className={'cenario-fundo ' + (config.blurCenario ?? 'sem') + (amb.foto || amb.proprio ? ' fotografia' : '') + ((emUso.medida ? emUso.escura : amb.escura) ? ' escura' : '') + (amb.foto || amb.proprio || PINTADAS.has(amb.cena as Cena) ? ' pintada' : '') + (animar(config.animacao) ? ' animado' : '')} style={{ '--luz-cenario': luz / 100, '--escurecer': escuro / 100 } as React.CSSProperties}>
      {amb.foto || amb.proprio ? <img className="cenario-foto" src={amb.foto?.url ?? amb.proprio!.dados} alt="" /> : <Cenario cena={amb.cena as Cena} cores={cores} />}
    </div>
  )
}

/** Uma miniatura do ambiente, do tamanho que o lugar pedir. */
function Miniatura({ amb }: { amb: Amb }) {
  const cores = SKINS.find(s => s.id === amb.paleta)?.cores ?? SKINS[0].cores
  if (amb.foto || amb.proprio) return <img className="amb-foto" src={amb.foto?.miniatura ?? amb.proprio!.dados} alt="" loading="lazy" />
  if (!amb.cena) return <span className="amb-lisa" aria-hidden="true"><i /></span>
  return <Cenario cena={amb.cena as Cena} cores={cores} />
}

/** Botão do topo: os ambientes de escrita, a aparência da oficina e a rádio Ecos. */
export default function Ambiente({ livroId }: { livroId?: string }) {
  const { config, setConfig, sub, editarLivro } = useApp()
  const livro = useApp(s => s.livros.find(l => l.id === livroId))
  const tudo = completo(sub)
  const skin = skinAtual(config.skin, tudo).id
  const [aberto, setAberto] = useState(false)
  const [aba, setAba] = useState<'ambientes' | 'explorar' | 'aparencia' | 'sons' | 'colecao'>('ambientes')
  const [fora, setFora] = useState('')
  const [achados, setAchados] = useState<Achado[] | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [falha, setFalha] = useState('')
  const [soPaisagem, setSoPaisagem] = useState(true)
  const [enquadrando, setEnquadrando] = useState<File | null>(null)
  /** quando o envio vai por cima de um cenário que já existe, em vez de criar outro (RF04) */
  const [trocando, setTrocando] = useState<string | null>(null)
  const escolher = useRef<HTMLInputElement | null>(null)
  const [termo, setTermo] = useState('')
  const [categoria, setCategoria] = useState<Categoria | ''>('')
  const [previa, setPrevia] = useState<Amb | null>(null)
  const [comPaleta, setComPaleta] = useState(true)

  const [tirando, setTirando] = useState(false)
  const [proposta, setProposta] = useState<PaletaPropria | null>(null)
  const penas = usePenas(s => s.estado)
  const forno = useRef<HTMLDivElement | null>(null)
  const mesa = useRef<Mesa | null>(null)
  /** o temporizador: quantos minutos foram pedidos e a que horas o som se cala. Não sobrevive ao recarregamento, de propósito */
  const [adormecer, setAdormecer] = useState<{ min: number; quando: number } | null>(null)
  const [faltam, setFaltam] = useState(0)
  /** pausado: a mistura continua montada e guardada, mas nada sai pelos alto-falantes */
  const [pausado, setPausado] = useState(false)
  /** a âncora dos controles de mídia do sistema; nasce com a mesa e morre com ela */
  const ancora = useRef<Ancora>(null)

  const transp = Math.min(90, Math.max(0, config.transparencia ?? TRANSP_PADRAO))
  const escurecer = escuroEscolhido(config)
  const luzCenario = luzEscolhida(config)
  const favoritos = config.favoritos ?? []
  const valendo = ambienteAtual(config, livro)
  const geral = ambientePorId(config.ambiente ?? (config.cenario ? undefined : 'pagina-limpa'))

  const emUso = usePaletaEmUso(previa ?? valendo), vestida = emUso.skin
  const nomeDaSkin = (id: string) => SKINS.find(s => s.id === id)?.nome ?? ''
  useEffect(() => { document.documentElement.dataset.skin = vestida; document.documentElement.dataset.tom = SKINS.find(s => s.id === vestida)?.escura ? 'escuro' : 'claro'; document.documentElement.dataset.fundo = 'liso' }, [vestida])
  useEffect(() => { document.documentElement.style.setProperty('--transp', String(transp / 100)) }, [transp])
  const blurPainel = config.blurPainel ?? 'forte', blurCenario = config.blurCenario ?? 'sem'
  useEffect(() => { document.documentElement.style.setProperty('--desfoque', DESFOQUE[blurPainel]) }, [blurPainel])
  useEffect(() => () => { mesa.current?.fechar(); mesa.current = null; ancora.current?.soltar(); ancora.current = null }, [])
  // a galeria precisa saber o que a Estrela já validou para dizer o que está aberto e o que ainda tem cadeado (CA09)
  useEffect(() => { if (aberto && !penas) void carregarPenas() }, [aberto])
  // a paleta própria é vestida enquanto estiver guardada, e some inteira quando o escritor volta a uma skin (RN05)
  const propria = config.paletaPropria ?? null
  useEffect(() => { vestir(emUso.propria) }, [emUso.propria])
  // quem aplicou um cenário quando os pares ainda estavam errados abriu a oficina com paleta clara sobre o breu: endireita ao entrar
  const conferido = useRef(false)
  useEffect(() => {
    if (conferido.current || !valendo?.cena) return
    conferido.current = true
    if (!!valendo.escura !== !SKINS.find(s => s.id === skin)?.escura) return
    if (tudo || SKINS.find(s => s.id === valendo.paleta)?.basica) setConfig({ skin: valendo.paleta })
  }, [valendo])
  // a prévia vive enquanto a janela está aberta; fechar por qualquer caminho devolve o ambiente salvo (CA16)
  useEffect(() => { verPrevia(previa?.id ?? null) }, [previa])
  useEffect(() => () => verPrevia(null), [])

  // ---- Sons ambientes (RF09) ----
  // A mistura do manuscrito manda sobre a geral, como o cenário (RN02). Silêncio é o padrão: nada toca sozinho.
  const mistura = livro?.sons ?? config.sons ?? {}
  const volumeSom = config.volumeSom ?? 0.5
  const tocando = Object.keys(mistura)

  /** Põe a mesa de pé na primeira vez que alguém liga um som — e nunca antes disso. */
  function pegarMesa() {
    if (!mesa.current) {
      mesa.current = abrirMesa(volumeSom)
      // a tecla de mídia, o botão do fone e a tela de bloqueio passam a mexer no rádio, sem abrir esta janela
      ancora.current = ancorar(nomeDaMistura(mistura), () => pausar(false), () => pausar(true))
    }
    mesa.current.acordar()
    return mesa.current
  }
  /** O que o sistema mostra como “faixa”: o nome da mistura guardada, se for uma delas, ou as estações em cartaz. */
  function nomeDaMistura(m: Record<string, number>) {
    const chaves = Object.keys(m)
    if (!chaves.length) return 'Silêncio'
    const igual = (config.misturas ?? []).find(x => Object.keys(x.sons).length === chaves.length && chaves.every(c => c in x.sons))
    return igual?.nome ?? ESTACOES.filter(e => e.id in m).map(e => e.nome).join(' · ')
  }
  /**
   * Guarda a mistura onde ela vale: no manuscrito se ele já tem a sua, senão na oficina toda (RN03).
   * Num manuscrito com som próprio, mistura vazia quer dizer silêncio aqui — e não “volte a usar a geral”:
   * quem desfaz a mistura própria é a caixa de seleção, nunca o ato de desligar a última estação.
   */
  const guardarMistura = (nova: Record<string, number>) => {
    if (livro && livro.sons) editarLivro(livro.id, x => { x.sons = nova })
    else setConfig({ sons: Object.keys(nova).length ? nova : undefined })
  }
  function alternarSom(e: Estacao) {
    pegarMesa()
    const nova = { ...mistura }
    if (e in nova) delete nova[e]
    else nova[e] = 0.7
    guardarMistura(nova)
  }
  const volumeDaEstacao = (e: Estacao, v: number) => guardarMistura({ ...mistura, [e]: v })
  // ---- Misturas guardadas (RF09) ----
  const misturas = config.misturas ?? []
  /** o nome que está sendo escrito para a mistura de agora; nulo quer dizer que ninguém está batizando nada */
  const [batizando, setBatizando] = useState<string | null>(null)
  /** Abre o campo do nome já com um palpite: os nomes das estações que estão tocando. */
  const batizar = () => {
    if (!tocando.length) return
    const nomes = ESTACOES.filter(e => e.id in mistura).map(e => e.nome)
    // "Chuva, Lareira e Café" — e não "Chuva e Lareira e Café", que ninguém diz
    setBatizando((nomes.length > 1 ? `${nomes.slice(0, -1).join(', ')} e ${nomes[nomes.length - 1]}` : nomes[0]).slice(0, 40))
  }
  function confirmarNome(nome: string) {
    const limpo = nome.trim().slice(0, 40)
    if (!limpo) return
    setConfig({ misturas: [{ nome: limpo, sons: { ...mistura } }, ...misturas.filter(m => m.nome !== limpo)].slice(0, 12) })
    setBatizando(null)
  }
  const vestirMistura = (m: MisturaSalva) => { pegarMesa(); guardarMistura({ ...m.sons }) }
  const esquecerMistura = (nome: string) => setConfig({ misturas: misturas.filter(m => m.nome !== nome) })

  // ---- Temporizador (RF09) ----
  // O som desce devagar no fim e se cala sozinho: quem escreve até dormir não acorda com um corte seco.
  useEffect(() => {
    if (!adormecer) { setFaltam(0); return }
    const passo = () => {
      const resta = adormecer.quando - Date.now()
      setFaltam(Math.max(0, resta))
      if (resta <= 0) { calarTudo(); setAdormecer(null); return }
      // nos últimos dois minutos o volume desce sozinho até o silêncio
      const descida = Math.min(1, resta / 120_000)
      mesa.current?.volumeGeral(volumeSom * descida)
    }
    passo()
    const t = setInterval(passo, 1000)
    return () => clearInterval(t)
  }, [adormecer, volumeSom])
  useEffect(() => { if (!tocando.length) setAdormecer(null) }, [tocando.length])

  /** Calar tudo de uma vez, que é o pedido de quem precisa de silêncio agora (RF09). */
  function calarTudo() {
    tocando.forEach(e => mesa.current?.desligar(e as Estacao))
    mesa.current?.fechar()
    mesa.current = null
    ancora.current?.soltar()
    ancora.current = null
    setPausado(false)
    guardarMistura({})
  }
  /** A mistura deste manuscrito começa como cópia da geral, e daí segue a vida dela (RN02). */
  function misturaPropria(propria: boolean) {
    if (!livro) return
    editarLivro(livro.id, x => { x.sons = propria ? { ...(config.sons ?? {}) } : undefined })
  }
  /** Põe a mesa no estado que a mistura pede, acendendo o que falta, apagando o que sobra e ajustando o resto. */
  function acertarMesa(m: Mesa) {
    const tocam = new Set<string>(m.quaisTocam())
    for (const [e, v] of Object.entries(mistura)) { if (tocam.has(e)) m.volumeDe(e as Estacao, v); else m.ligar(e as Estacao, v) }
    for (const e of tocam) if (!(e in mistura)) m.desligar(e as Estacao)
  }

  // o navegador não deixa o som começar sem um gesto; abrir a janela é o gesto que traz de volta o que estava
  // guardado — e trazer de volta é voltar a tocar, não só mostrar as estações acesas
  useEffect(() => { if (aberto && tocando.length && !pausado) acertarMesa(pegarMesa()) }, [aberto])

  /**
   * A mesa segue a mistura que vale agora, e aplica só a diferença entre uma e outra. É por isto que trocar de
   * ambiente, de paleta, de tela ou de manuscrito não corta o som: nada aqui para e recomeça, só entra e sai o que
   * mudou (RN15). Mesa que ninguém abriu continua fechada — som nenhum nasce sem um gesto.
   */
  const assinatura = JSON.stringify(mistura)
  useEffect(() => {
    const m = mesa.current
    if (!m || pausado) return
    acertarMesa(m)
  }, [assinatura, pausado])
  // o sistema precisa saber o que está no ar e se está tocando, para mostrar certo onde quer que mostre
  useEffect(() => { ancora.current?.nome(nomeDaMistura(mistura)) }, [assinatura, config.misturas])
  useEffect(() => { ancora.current?.estado(!!tocando.length && !pausado) }, [pausado, tocando.length])

  /**
   * Pausar não é calar: a mistura continua montada e guardada, e o que para é só o som. É para o telefone que
   * toca no meio de uma frase — ao voltar, a mesma atmosfera está esperando, sem ter de remontá-la.
   */
  function pausar(sim: boolean) {
    const m = sim ? mesa.current : pegarMesa()
    setPausado(sim)
    if (!m) return
    if (sim) m.quaisTocam().forEach(e => m.desligar(e))
    else acertarMesa(m)
  }
  useEffect(() => { if (!tocando.length) setPausado(false) }, [tocando.length])
  useEffect(() => { mesa.current?.volumeGeral(volumeSom) }, [volumeSom])

  const animando = animar(config.animacao)
  const temMovimento = ANIMADAS.has((previa ?? valendo)?.cena ?? '')

  const skinEscura = !!SKINS.find(s => s.id === skin)?.escura
  /** Cenário escuro com paleta clara (ou o contrário) deixa o texto ilegível: aí a paleta vai junto, sem escolha. */
  const paletaObrigatoria = !!previa?.cena && !previa.foto && !previa.proprio && !!previa.escura !== skinEscura

  /** Aplicar guarda na hora (RN03). `onde` diz se o cenário vale só para este manuscrito ou para a oficina toda. */
  /**
   * Alguns cenários têm um som que é deles: a Noite chuvosa tem a chuva, o Café tem o burburinho. Ao vestir um
   * desses, a oficina oferece o som — e só oferece. Quem quer o cenário calado continua calado (RN06).
   */
  async function oferecerSom(amb: Amb) {
    const e = SOM_DO_CENARIO[amb.cena]
    if (!e || e in mistura) return
    const nome = ESTACOES.find(x => x.id === e)?.nome ?? e
    if (!(await confirmar(`${amb.nome} tem um som que é dele. Quer ${nome.toLowerCase()} tocando junto?`, 'Quero esse som', false))) return
    pegarMesa()
    guardarMistura({ ...mistura, [e]: 0.7 })
  }

  function aplicar(onde: 'livro' | 'geral') {
    const amb = previa
    if (!amb) return
    // espiar é livre; vestir não, enquanto a conquista não chegar (RN11, CA08)
    if (!liberado(amb, penas)) { void avisar(`${amb.nome} ainda está fechado. Ele abre com a ${exigenciaDe(amb)}.`); return }
    if (onde === 'livro' && livro) editarLivro(livro.id, l => { l.ambiente = amb.id })
    else setConfig({ ambiente: amb.id, cenario: !!amb.cena })
    if (!amb.foto && !amb.proprio && (comPaleta || paletaObrigatoria) && amb.paleta && (tudo || SKINS.find(s => s.id === amb.paleta)?.basica)) setConfig({ skin: amb.paleta })
    setPrevia(null)
    void avisar(onde === 'livro' ? `${amb.nome} agora é o ambiente de “${livro?.titulo}”.` : `${amb.nome} agora é o seu ambiente de escrita.`).then(() => oferecerSom(amb))
  }

  /**
   * Tira a paleta de um cenário (RF06). O cenário é desenhado fora da tela, num canto escondido, e lido dali: assim
   * dá para olhar qualquer ambiente da galeria, não só o que está vestido. A proposta não é aplicada sozinha.
   */
  async function tirarPaleta(amb: Amb) {
    if (!amb.cena && !amb.foto && !amb.proprio) { void avisar('A página limpa não tem cenário de onde tirar cores.'); return }
    setTirando(true)
    try {
      const imagem = amb.foto?.miniatura ?? amb.proprio?.dados
      if (imagem) { setProposta(montarPaleta(await coresDaImagem(imagem), amb.id, amb.nome)); return }
      const svg = forno.current?.querySelector('svg')
      if (!svg) throw new Error('O cenário ainda não está pronto. Tente de novo em um instante.')
      setProposta(montarPaleta(await coresDoSvg(svg as SVGSVGElement), amb.id, amb.nome))
    } catch (e) { void avisar((e as Error).message) }
    finally { setTirando(false) }
  }

  const fotos = config.fotos ?? []
  // ---- As preferências do rádio moram na conta (RN04) ----
  // A atmosfera de escrever é a mesma em qualquer aparelho: a mistura em cartaz, o volume e as combinações com
  // nome vêm da conta ao abrir a janela e voltam para lá a cada mudança. Som nenhum começa por causa disto: o que
  // chega é preferência guardada, e continua precisando do gesto de sempre para virar som.
  const sincronizado = useRef<string | null>(null)
  function receberRadio(r: RadioGuardado | null) {
    if (!r) { sincronizado.current = sincronizado.current ?? '' ; return }
    sincronizado.current = JSON.stringify(r)
    setConfig({
      sons: r.sons && Object.keys(r.sons).length ? r.sons : undefined,
      volumeSom: r.volumeSom ?? config.volumeSom,
      misturas: r.misturas?.length ? r.misturas : undefined,
    })
  }
  const paraGuardar = JSON.stringify({ sons: config.sons ?? {}, volumeSom, misturas: config.misturas ?? [] })
  useEffect(() => {
    // antes da primeira resposta do serviço não há o que comparar, e escrever ali apagaria o que está guardado
    if (sincronizado.current === null || sincronizado.current === paraGuardar) return
    sincronizado.current = paraGuardar
    void pedirCenarios('radio', { radio: JSON.parse(paraGuardar) }).catch(() => { /* sem rede; a cópia local continua valendo */ })
  }, [paraGuardar])

  // ---- Cenários enviados pelo escritor (RF04) ----
  // Moram na conta, para atravessar aparelhos (RN04); a cópia daqui é só para pintar sem esperar o serviço.
  const proprios = config.proprios ?? []
  const guardarProprios = (lista: CenarioProprio[]) => setConfig({ proprios: lista.length ? lista : undefined })
  useEffect(() => {
    if (!aberto) return
    void pedirCenarios('meus').then(r => {
      guardarProprios(r.proprios ?? [])
      receberRadio(r.radio as RadioGuardado | null)
    }).catch(() => { /* sem rede, vale a cópia local (RN09) */ })
  }, [aberto])

  // O ambiente em uso pode ser uma imagem enviada de outro aparelho: ela é buscada na hora, sem esperar a janela abrir
  const conta = useApp(s => s.sub.conta?.email)
  const doLivro = useApp(s => s.livros.find(l => l.id === livroId)?.ambiente)
  const falta = [doLivro, config.ambiente].find(a => a?.startsWith('proprio:') && !proprios.some(c => 'proprio:' + c.id === a))
  useEffect(() => {
    if (!conta || !falta) return
    let vivo = true
    void pedirCenarios('meus').then(r => { if (vivo) guardarProprios(r.proprios ?? []) }).catch(() => { /* sem rede, fica o fundo liso */ })
    return () => { vivo = false }
  }, [conta, falta])

  async function enviarProprio(nome: string, dados: string) {
    try {
      const r = await pedirCenarios('guardar', { nome, dados, ...(trocando ? { id: trocando } : {}) })
      guardarProprios(r.proprios ?? [])
      setEnquadrando(null); setTrocando(null)
      const novo = (r.proprios ?? []).find((c: CenarioProprio) => c.id === r.id)
      if (novo) { setPrevia(proprioComoAmbiente(novo)); setAba('ambientes') }
    } catch (e) { void avisar((e as Error).message) }
  }
  async function esquecerProprio(c: CenarioProprio) {
    if (!(await confirmar(`Esquecer “${c.nome}”? A imagem sai da sua conta e não há como trazê-la de volta.`))) return
    try {
      const r = await pedirCenarios('esquecer', { id: c.id })
      guardarProprios(r.proprios ?? [])
      if (config.ambiente === 'proprio:' + c.id) setConfig({ ambiente: 'pagina-limpa', cenario: false })
      if (previa?.id === 'proprio:' + c.id) setPrevia(null)
    } catch (e) { void avisar((e as Error).message) }
  }

  async function procurarFora(termo = fora) {
    const t = termo.trim()
    if (t.length < 2) { setFalha('Escreva ao menos duas letras.'); return }
    setBuscando(true); setFalha(''); setAchados(null)
    try { setAchados((await buscarFora({ termo: t, orientacao: soPaisagem ? 'paisagem' : 'qualquer' })).achados) }
    catch (e) { setFalha((e as Error).message) }
    finally { setBuscando(false) }
  }
  /** Guardar uma fotografia é guardar a referência e o crédito — a imagem fica no acervo de onde veio (RF02). */
  function guardarFoto(a: Achado) {
    if (fotos.some(f => f.id === a.id)) return fotoComoAmbiente(fotos.find(f => f.id === a.id))
    const nova: FotoCenario = { id: a.id, fornecedor: a.fornecedor, titulo: a.titulo, autor: a.autor, autorUrl: a.autorUrl, licenca: a.licenca, licencaUrl: a.licencaUrl, origem: a.origem, url: a.url, miniatura: a.miniatura, atribuicao: a.atribuicao, em: Date.now() }
    setConfig({ fotos: [nova, ...fotos].slice(0, 60) })
    return fotoComoAmbiente(nova)
  }
  const esquecerFoto = (id: string) => setConfig({
    fotos: fotos.filter(f => f.id !== id),
    ...(config.ambiente === 'foto:' + id ? { ambiente: 'pagina-limpa', cenario: false } : {}),
    favoritos: favoritos.filter(x => x !== 'foto:' + id),
  })

  const guardar = (amb: Amb) => setConfig({ favoritos: favoritos.includes(amb.id) ? favoritos.filter(f => f !== amb.id) : [...favoritos, amb.id] })
  // de que cenário as cores saem: o que está em prévia, senão o que vale agora
  const alvoPaleta = previa ?? valendo
  const lista = buscarAmbientes(termo, categoria)
  const daColecao = [...AMBIENTES, ...fotos.map(f => fotoComoAmbiente(f)!), ...proprios.map(c => proprioComoAmbiente(c)!)].filter(a => favoritos.includes(a.id))
  const porManuscrito = useApp(s => s.livros).filter(l => l.ambiente)

  const cartao = (amb: Amb) => {
    const escolhido = (previa ?? valendo ?? { id: 'pagina-limpa' }).id === amb.id
    const aberto = liberado(amb, penas)
    const exige = exigenciaDe(amb)
    return (
      <div key={amb.id} className={'amb-card' + (escolhido ? ' ativo' : '') + (exige && !aberto ? ' fechado' : '') + (exige && aberto ? ' conquistado' : '')}>
        <button className="amb-ver" aria-pressed={escolhido} title={aberto ? `Ver ${amb.nome} atrás da oficina` : `Espiar ${amb.nome} — abre com a ${exige}`} onClick={() => setPrevia(previa?.id === amb.id ? null : amb)}>
          <span className="amb-mini"><Miniatura amb={amb} />{exige && !aberto && (
            <span className="amb-cadeado" aria-hidden="true"><svg viewBox="0 0 20 20" width="15" height="15"><path d="M6 9V6.5a4 4 0 018 0V9" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" /><rect x="3.6" y="9" width="12.8" height="8.4" rx="2" fill="currentColor" /></svg></span>)}</span>
          <span className="amb-nome">{amb.nome}</span>
          <span className="amb-cat">{exige ? (aberto ? `Conquistado · ${exige}` : `Fechado · abre com a ${exige}`) : CATEGORIAS.find(c => c.id === amb.categoria)?.nome}{ANIMADAS.has(amb.cena) && <span className="amb-move" title="Este cenário tem movimento">· em movimento</span>}</span>
        </button>
        <button className={'amb-guardar' + (favoritos.includes(amb.id) ? ' marcado' : '')} title={favoritos.includes(amb.id) ? 'Tirar da minha coleção' : 'Guardar na minha coleção'} aria-pressed={favoritos.includes(amb.id)} onClick={() => guardar(amb)}>
          <svg viewBox="0 0 20 20" width="15" height="15" aria-hidden="true"><path d="M10 15.6l-4.6 2.6 1-5.2L2.6 9.2l5.3-.7L10 3.6l2.1 4.9 5.3.7-3.8 3.8 1 5.2z" fill={favoritos.includes(amb.id) ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="1.4" strokeLinejoin="round" /></svg>
        </button>
      </div>
    )
  }

  return (
    <div className="ambiente">
      <button onClick={() => setAberto(true)} aria-expanded={aberto} title="Ambientes de escrita, aparência da oficina e rádio Ecos">{tocando.length ? (pausado ? '❙❙ ' : '♪ ') : ''}Ambiente</button>
      {aberto && (
        <Modal titulo="Ambientes de escrita" largo onClose={() => { setPrevia(null); setAberto(false) }}>
          <div className="amb-abas" role="tablist" aria-label="Seções do ambiente">
            {([['ambientes', 'Ambientes'], ['explorar', 'Explorar'], ['aparencia', 'Aparência'], ['sons', 'Sons ambientes'], ['colecao', 'Minha coleção']] as const).map(([id, n]) =>
              <button key={id} role="tab" aria-selected={aba === id} className={aba === id ? 'ativo' : ''} onClick={() => setAba(id)}>{n}</button>)}
          </div>

          {aba === 'ambientes' && <>
            <div className="amb-busca">
              <input type="search" value={termo} placeholder="Buscar: floresta, castelo, biblioteca antiga…" aria-label="Buscar ambientes" onChange={e => setTermo(e.target.value)} />
              <select value={categoria} aria-label="Categoria" onChange={e => setCategoria(e.target.value as Categoria | '')}>
                <option value="">Todas as categorias</option>
                {CATEGORIAS.map(c => <option key={c.id} value={c.id}>{c.nome}</option>)}
              </select>
            </div>
            {lista.length === 0
              ? <p className="dica">Nenhum ambiente com esse nome. Tente outra palavra ou veja todas as categorias.</p>
              : <div className="amb-grade">{lista.map(cartao)}</div>}
            <p className="dica">A galeria é desenhada aqui dentro, cenário por cenário — nada vem de fora e nada é baixado. Os quatro cenários de recompensa abrem sozinhos quando a pena correspondente chega, e ficam seus para sempre. As fotografias dos bancos de imagens ficam em <strong>Explorar</strong>, e as imagens suas, em <strong>Minha coleção</strong>.</p>
          </>}

          {aba === 'explorar' && <>
            <form className="amb-busca" onSubmit={e => { e.preventDefault(); void procurarFora() }}>
              <input type="search" value={fora} placeholder="floresta amaldiçoada, castelo medieval, estrada deserta…" aria-label="Buscar fotografias" onChange={e => setFora(e.target.value)} />
              <button className="primario" disabled={buscando}>{buscando ? 'Procurando…' : 'Procurar'}</button>
            </form>
            <label className="amb-opcao"><input type="checkbox" checked={soPaisagem} onChange={e => setSoPaisagem(e.target.checked)} /> só imagens deitadas, que é o formato que serve de cenário</label>

            {buscando && <p className="dica">Procurando nos acervos de licença aberta…</p>}
            {falha && <div className="aviso atencao" role="alert">{falha} A galeria desenhada continua inteira, e o editor nunca para por causa disto.</div>}
            {achados && !buscando && achados.length === 0 && <p className="dica">Nada com essa palavra. Tente outro termo, em português ou em inglês — muitos acervos catalogam em inglês.</p>}

            {achados && achados.length > 0 && (
              <div className="amb-grade">
                {achados.map(a => {
                  const jaTenho = fotos.some(f => f.id === a.id)
                  return (
                    <div key={a.id} className={'amb-card' + (previa?.id === 'foto:' + a.id ? ' ativo' : '')}>
                      <button className="amb-ver" title={`Ver ${a.titulo} atrás da oficina`} onClick={() => setPrevia(previa?.id === 'foto:' + a.id ? null : guardarFoto(a))}>
                        <span className="amb-mini"><img className="amb-foto" src={a.miniatura} alt="" loading="lazy" /></span>
                        <span className="amb-nome">{a.titulo}</span>
                        <span className="amb-cat">{[a.autor, a.licenca].filter(Boolean).join(' · ')}</span>
                      </button>
                      <a className="amb-origem" href={a.origem} target="_blank" rel="noreferrer noopener" title={`Abrir a página de origem em ${a.fornecedor}`}>origem</a>
                      {jaTenho && <span className="amb-tenho" title="Já está na sua coleção">na coleção</span>}
                    </div>
                  )
                })}
              </div>
            )}
            {!achados && !buscando && !falha && <p className="dica">Escreva o que você quer ver atrás da oficina. A busca vai a acervos de licença aberta pelo Openverse, e o que volta já vem com autor e licença — o crédito aparece na tela e acompanha o cenário.</p>}
            <p className="dica">Nada do seu manuscrito sai daqui: o que viaja até o acervo é a palavra que você digitou, e mais nada. Guardar um cenário guarda só o endereço e o crédito da imagem, nunca uma cópia dela.</p>
          </>}

          {aba === 'aparencia' && <>
            <h4>Paleta de cores <button className="sortear" title="Trocar para uma paleta sorteada" onClick={() => { const outras = SKINS.filter(s => s.id !== skin && (tudo || s.basica) && !(valendo?.cena && !!valendo.escura === !s.escura) && !(emUso.ajustada && !!s.escura !== emUso.escura)); if (outras.length) setConfig({ skin: outras[Math.floor(Math.random() * outras.length)].id }) }}>Sortear</button></h4>
            {emUso.ajustada && <p className="dica">Com esta foto no fundo, {propria ? <>as cores de <strong>{propria.nome}</strong></> : <>a paleta <strong>{nomeDaSkin(skin)}</strong></>} esconderia{propria ? 'm' : ''} o texto: a oficina está com <strong>{nomeDaSkin(vestida)}</strong>. A sua escolha volta quando você trocar o fundo.</p>}
            <div className="paletas">{SKINS.map(s => { const fechada = !tudo && !s.basica, briga = (!!valendo?.cena && !!valendo.escura === !s.escura) || (emUso.ajustada && !!s.escura !== emUso.escura), usada = vestida === s.id && !emUso.propria; return (
              <button key={s.id} disabled={fechada || briga} title={fechada ? 'Disponível no Premium' : briga ? `${s.escura ? 'Escura' : 'Clara'} demais para o cenário ${(previa ?? valendo)!.nome}: o texto ficaria ilegível. Troque de ambiente para usá-la.` : undefined} className={usada ? 'ativo' : ''} aria-pressed={usada} onClick={() => setConfig({ skin: s.id, paletaPropria: undefined })}>
                <span className="miniatura"><Cenario cena={s.cena} cores={s.cores} /></span>
                <span className="nome">{s.nome}</span>
              </button>) })}</div>
            <div className="amb-paleta-auto">
              <h4>Paleta do cenário</h4>
              {propria && !emUso.ajustada
                ? <p className="dica">A oficina está vestindo as cores de <strong>{propria.nome}</strong>. As paletas prontas acima continuam ali: escolher uma delas desfaz esta.</p>
                : <p className="dica">Dá para tirar as cores da própria imagem do cenário e vestir a oficina com elas. O contraste do texto é conferido antes: se uma cor esconder a leitura, ela é clareada ou escurecida até parar de esconder.</p>}
              <p className="amb-botoes">
                <button disabled={tirando || !(alvoPaleta?.cena || alvoPaleta?.foto || alvoPaleta?.proprio)} onClick={() => alvoPaleta && void tirarPaleta(alvoPaleta)}>
                  {tirando ? 'Olhando o cenário…' : `Tirar as cores de ${alvoPaleta?.nome ?? 'um cenário'}`}
                </button>
                {propria && <button className="link" onClick={() => { setConfig({ paletaPropria: undefined }); setProposta(null) }}>Voltar às paletas prontas</button>}
              </p>
              {proposta && (
                <div className="amb-proposta">
                  <p className="amb-achadas" aria-label="Cores encontradas no cenário">
                    {proposta.achadas.map((c, i) => <span key={i} style={{ background: c }} title={c} />)}
                  </p>
                  <p className="amb-prova" style={{ background: proposta.vars['--fundo'], color: proposta.vars['--texto'] }}>
                    <strong style={{ color: proposta.vars['--tinta'] }}>Assim ficaria a leitura</strong>
                    <span>Texto corrido, com o contraste de {contrasteDe(proposta)}:1 — a norma pede 4,5:1.</span>
                    <span className="amb-prova-cores"><i style={{ background: proposta.vars['--vinho'] }} /><i style={{ background: proposta.vars['--ouro'] }} /><i style={{ background: proposta.vars['--cartao'] }} /></span>
                  </p>
                  <p className="amb-botoes">
                    <button className="primario" onClick={() => { setConfig({ paletaPropria: proposta }); setProposta(null); void avisar(`A oficina está com as cores de ${proposta.nome}.`) }}>Usar esta paleta</button>
                    <button onClick={() => setProposta(null)}>Descartar</button>
                  </p>
                </div>
              )}
            </div>
            <div className="ajuste"><div><strong>Blur do painel</strong><small>O vidro dos painéis: mais desfocado ou mais limpo.</small></div><div className="segmentos" role="group" aria-label="Blur do painel">{NIVEIS.map(([id, n]) => <button key={id} className={blurPainel === id ? 'ativo' : ''} aria-pressed={blurPainel === id} onClick={() => setConfig({ blurPainel: id })}>{n}</button>)}</div></div>
            <div className="ajuste"><div><strong>Blur do cenário</strong><small>O cenário atrás: nítido ou desfocado.</small></div><div className="segmentos" role="group" aria-label="Blur do cenário">{NIVEIS.map(([id, n]) => <button key={id} disabled={!valendo} className={blurCenario === id ? 'ativo' : ''} aria-pressed={blurCenario === id} onClick={() => setConfig({ blurCenario: id })}>{n}</button>)}</div></div>
            <label>Transparência dos painéis<input type="range" min={0} max={90} step={2} value={transp} aria-valuetext={transp + '%'} onChange={e => setConfig({ transparencia: +e.target.value })} /></label>
            <label>Luminosidade do cenário<input type="range" min={10} max={100} step={5} disabled={!valendo} value={luzCenario} aria-valuetext={luzCenario + '%'} onChange={e => setConfig({ luzCenario: +e.target.value })} /></label>
            <label>Escurecimento<input type="range" min={0} max={80} step={5} disabled={!valendo} value={escurecer} aria-valuetext={escurecer + '%'} onChange={e => setConfig({ escurecer: +e.target.value })} /></label>
            <div className="ajuste"><div><strong>Movimento no cenário</strong><small>{temMovimento
              ? (animando ? 'A chuva cai, a aurora ondula, a chama respira e a névoa passa — devagar, sem nada piscando.' : 'Este cenário tem movimento, mas ele está parado agora.')
              : 'Este cenário é parado de nascença: a escolha vale para os que têm movimento — chuva, aurora, refúgio, mansão e as florestas.'}</small></div>
              <div className="segmentos" role="group" aria-label="Movimento no cenário">{([['auto', 'Automático'], ['sim', 'Sempre'], ['nao', 'Nunca']] as const).map(([id, n]) =>
                <button key={id} className={(config.animacao ?? 'auto') === id ? 'ativo' : ''} aria-pressed={(config.animacao ?? 'auto') === id} onClick={() => setConfig({ animacao: id })}>{n}</button>)}</div></div>
            <p className="dica">No automático, o movimento para sozinho em aparelhos de pouca força e para quem pediu movimento reduzido no sistema — sem precisar vir aqui dizer.</p>

            <p className="amb-restaurar"><button className="link" onClick={() => setConfig({ transparencia: TRANSP_PADRAO, escurecer: ESCURECER_PADRAO, luzCenario: LUZ_PADRAO, blurPainel: 'forte', blurCenario: 'sem', animacao: 'auto' })}>Restaurar a aparência padrão</button></p>
            <p className="dica">A folha do manuscrito continua igual à do livro impresso em qualquer cor, e nada disso entra no PDF, no Word ou em qualquer arquivo exportado.</p>
          </>}

          {aba === 'sons' && <>
            <h4>Rádio Ecos</h4>
            <div className="opcoes">
              {ESTACOES.map(e => <button key={e.id} className={e.id in mistura ? 'ativo' : ''} aria-pressed={e.id in mistura} onClick={() => alternarSom(e.id)}>{e.nome}</button>)}
            </div>
            <p className="dica">Dá para somar quantos quiser: chuva com lareira, mar com vento. Cada um guarda o seu próprio volume.</p>

            {tocando.length > 0 && <ul className="amb-mesa">
              {ESTACOES.filter(e => e.id in mistura).map(e => (
                <li key={e.id}>
                  <span>{e.nome}</span>
                  <input type="range" min={0.05} max={1} step={0.05} value={mistura[e.id]} aria-label={`Volume de ${e.nome}`} onChange={ev => volumeDaEstacao(e.id, +ev.target.value)} />
                  <button className="link" aria-label={`Desligar ${e.nome}`} onClick={() => alternarSom(e.id)}>desligar</button>
                </li>))}
            </ul>}

            <label>Volume de tudo<input type="range" min={0} max={1} step={0.05} value={volumeSom} aria-label="Volume geral" onChange={e => setConfig({ volumeSom: +e.target.value })} /></label>

            <h4>Minhas misturas</h4>
            {misturas.length === 0
              ? <p className="dica">Nenhuma guardada. Monte uma combinação que você goste e dê um nome a ela: volta inteira num clique, em qualquer dia.</p>
              : <ul className="amb-misturas">{misturas.map(m => (
                <li key={m.nome}>
                  <button className="amb-mistura-ver" onClick={() => vestirMistura(m)} title={`Tocar ${m.nome}`}>
                    <strong>{m.nome}</strong>
                    <small>{ESTACOES.filter(e => e.id in m.sons).map(e => e.nome).join(' · ')}</small>
                  </button>
                  <button className="link perigo" aria-label={`Esquecer ${m.nome}`} onClick={() => esquecerMistura(m.nome)}>esquecer</button>
                </li>))}</ul>}
            {batizando === null
              ? <p><button disabled={!tocando.length} onClick={batizar}>Guardar a mistura de agora</button>{!tocando.length && <small className="dica"> — ligue alguma estação primeiro.</small>}</p>
              : <form className="amb-batismo" onSubmit={e => { e.preventDefault(); confirmarNome(batizando) }}>
                <input type="text" value={batizando} maxLength={40} autoFocus aria-label="Nome da mistura" placeholder="Noite de tempestade" onChange={e => setBatizando(e.target.value)} />
                <button className="primario">Guardar</button>
                <button type="button" onClick={() => setBatizando(null)}>Cancelar</button>
              </form>}

            <h4>Desligar sozinho</h4>
            <div className="segmentos" role="group" aria-label="Desligar o som sozinho">
              {([[0, 'Não desligar'], [30, '30 min'], [45, '45 min'], [60, '1 h']] as const).map(([min, n]) =>
                <button key={min} disabled={!tocando.length && min > 0} className={(adormecer?.min ?? 0) === min ? 'ativo' : ''} aria-pressed={(adormecer?.min ?? 0) === min}
                  onClick={() => setAdormecer(min ? { min, quando: Date.now() + min * 60_000 } : null)}>{n}</button>)}
            </div>
            <p className="dica">{adormecer
              ? (faltam < 120_000
                ? `Faltam ${Math.ceil(faltam / 1000)} s, e o volume já está descendo.`
                : `Faltam ${Math.ceil(faltam / 60_000)} min. O volume desce sozinho nos últimos dois, para o silêncio não chegar de repente.`)
              : 'Para quem escreve até dormir, ou trabalha em blocos de tempo. O som some devagar no fim, nunca de uma vez.'}</p>

            {tocando.length > 0 && <p className="amb-parar">
              <button className="primario" onClick={() => pausar(!pausado)}>{pausado ? 'Voltar ao som' : 'Pausar'}</button>
              <button onClick={calarTudo}>Silêncio total</button>
              {pausado && <small className="dica">Pausado. A mistura continua montada, esperando.</small>}
            </p>}

            {livro && <label className="amb-opcao">
              <input type="checkbox" checked={!!livro.sons} onChange={e => misturaPropria(e.target.checked)} />
              som próprio de <strong>{livro.titulo}</strong> — enquanto ele estiver aberto, manda esta mistura e não a geral
            </label>}

            <p className="dica">{tocando.length
              ? `Tocando ${tocando.length === 1 ? 'uma estação' : `${tocando.length} estações juntas`}. A mistura fica guardada e volta quando você abrir esta janela de novo.`
              : 'Sons de ambiente e um lo-fi para escrever, feitos na hora pelo próprio navegador — nada é baixado, e nada começa sozinho.'} O som é independente do cenário: dá para ter um sem o outro (RN06).</p>
          </>}

          {aba === 'colecao' && <>
            <h4>Guardados por você</h4>
            {daColecao.length === 0
              ? <p className="dica">Sua coleção está vazia. Na galeria, a estrela de cada cenário o guarda aqui.</p>
              : <div className="amb-grade">{daColecao.map(cartao)}</div>}
            <h4>Cenários seus</h4>
            <input ref={escolher} type="file" accept="image/jpeg,image/png,image/webp" hidden onChange={e => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setEnquadrando(f) }} />
            <p><button className="primario" onClick={() => { setTrocando(null); escolher.current?.click() }}>Enviar uma imagem minha</button></p>
            {proprios.length === 0
              ? <p className="dica">Nenhuma ainda. Traga uma fotografia sua, uma ilustração que você encomendou, o mapa do seu mundo — JPG, PNG ou WebP. Você escolhe o enquadramento, e ela vira cenário.</p>
              : <ul className="amb-fotos">{proprios.map(c => (
                <li key={c.id}>
                  <button className="amb-foto-ver" onClick={() => { setPrevia(proprioComoAmbiente(c)); setAba('ambientes') }} title={`Ver ${c.nome} atrás da oficina`}>
                    <img src={c.dados} alt="" loading="lazy" />
                  </button>
                  <div>
                    <strong>{c.nome}</strong>
                    <small>enviada por você{c.em ? ` em ${new Date(c.em).toLocaleDateString('pt-BR')}` : ''}</small>
                  </div>
                  <button className="link" onClick={() => { setTrocando(c.id); escolher.current?.click() }}>trocar a imagem</button>
                  <button className="link perigo" onClick={() => void esquecerProprio(c)}>Esquecer</button>
                </li>))}</ul>}
            <p className="dica">Cabem oito. Elas ficam na sua conta e voltam em qualquer aparelho onde você entrar (RN04) — e em lugar nenhum além disso: não entram no catálogo nem na comunidade, e ninguém mais as vê (RN08).</p>

            <h4>Cenários de fotografia</h4>
            {fotos.length === 0
              ? <p className="dica">Nenhum ainda. Na aba Explorar, ver uma fotografia atrás da oficina já a guarda aqui.</p>
              : <ul className="amb-fotos">{fotos.map(f => (
                <li key={f.id}>
                  <button className="amb-foto-ver" onClick={() => { setPrevia(fotoComoAmbiente(f)); setAba('ambientes') }} title={`Ver ${f.titulo} atrás da oficina`}>
                    <img src={f.miniatura} alt="" loading="lazy" />
                  </button>
                  <div>
                    <strong title={f.titulo}>{fotoComoAmbiente(f)!.nome}</strong>
                    <small className="amb-credito">{f.atribuicao || [f.autor && `de ${f.autor}`, f.licenca].filter(Boolean).join(', ')}</small>
                    <small>
                      {f.origem && <a href={f.origem} target="_blank" rel="noreferrer noopener">página de origem</a>}
                      {f.licencaUrl && <> · <a href={f.licencaUrl} target="_blank" rel="noreferrer noopener">licença</a></>}
                      {f.fornecedor && <> · {f.fornecedor}</>}
                    </small>
                  </div>
                  <button className="link perigo" onClick={() => esquecerFoto(f.id)}>Esquecer</button>
                </li>))}</ul>}
            <p className="dica">Guardamos só o endereço e o crédito de cada fotografia — a imagem continua no acervo de onde veio, e o crédito vai junto para onde o cenário for (RN07).</p>

            <h4>O ambiente de cada manuscrito</h4>
            {porManuscrito.length === 0
              ? <p className="dica">Nenhum manuscrito tem ambiente próprio ainda. Abra um e escolha “Só neste manuscrito”: ao voltar a ele, o cenário volta junto.</p>
              : <ul className="amb-livros">{porManuscrito.map(l => (
                <li key={l.id}><strong>{l.titulo}</strong><span>{ambientePorId(l.ambiente)?.nome ?? 'Página limpa'}</span><button className="link" onClick={() => editarLivro(l.id, x => { delete x.ambiente })}>voltar ao geral</button></li>))}</ul>}
            <p className="dica">O ambiente geral agora é <strong>{geral?.nome ?? valendo?.nome ?? 'Página limpa'}</strong>. Um manuscrito com ambiente próprio manda nele enquanto está aberto.</p>
          </>}

          {/* o cenário a ser lido pela paleta, desenhado fora da vista: é dele que as cores saem */}
          <div className="amb-forno" ref={forno} aria-hidden="true">{alvoPaleta?.cena && <Cenario cena={alvoPaleta.cena} cores={SKINS.find(x => x.id === alvoPaleta.paleta)?.cores ?? SKINS[0].cores} />}</div>

          {previa && !liberado(previa, penas) && (
            <div className="amb-aplicar fechado">
              <p><strong>{previa.nome}</strong> está só de prévia atrás da janela — e ainda fechado. Ele abre com a <strong>{exigenciaDe(previa)}</strong>, e aí fica seu para sempre, sem gastar pena nenhuma.</p>
              <div className="amb-botoes">
                <button onClick={() => { guardar(previa); setPrevia(null) }}>Guardar na coleção</button>
                <button onClick={() => setPrevia(null)}>Cancelar</button>
              </div>
            </div>
          )}

          {previa && liberado(previa, penas) && (
            <div className="amb-aplicar">
              <p><strong>{previa.nome}</strong> está só de prévia atrás da janela. Onde quer deixá-lo?</p>
              {previa.foto && <p className="amb-credito">{previa.foto.atribuicao || [previa.foto.autor && `de ${previa.foto.autor}`, previa.foto.licenca].filter(Boolean).join(', ')}{previa.foto.origem && <> · <a href={previa.foto.origem} target="_blank" rel="noreferrer noopener">página de origem</a></>}</p>}
              {previa.foto || previa.proprio
                ? <p className="dica">Uma imagem não traz paleta pronta: em <strong>Aparência</strong>, “Tirar as cores de {previa.nome}” monta uma a partir dela, já com o contraste conferido.{emUso.ajustada && <> Enquanto ela estiver no fundo, a oficina usa a paleta <strong>{nomeDaSkin(vestida)}</strong>, porque com a sua o texto ficaria escondido.</>}</p>
                : <label className="amb-paleta-junto"><input type="checkbox" checked={comPaleta || paletaObrigatoria} disabled={paletaObrigatoria} onChange={e => setComPaleta(e.target.checked)} /> usar também a paleta {SKINS.find(s => s.id === previa.paleta)?.nome}{paletaObrigatoria && <em> — a paleta de agora é {skinEscura ? 'escura' : 'clara'} demais para este cenário e deixaria o texto ilegível</em>}</label>}
              <div className="amb-botoes">
                {livro && <button className="primario" onClick={() => aplicar('livro')}>Só neste manuscrito</button>}
                <button className={livro ? '' : 'primario'} onClick={() => aplicar('geral')}>Em toda a oficina</button>
                <button onClick={() => { guardar(previa); setPrevia(null) }}>Guardar na coleção</button>
                <button onClick={() => setPrevia(null)}>Cancelar</button>
              </div>
            </div>
          )}
        </Modal>
      )}
      {enquadrando && <Enquadrar arq={enquadrando} aoGuardar={enviarProprio} aoSair={() => { setEnquadrando(null); setTrocando(null) }} />}
    </div>
  )
}

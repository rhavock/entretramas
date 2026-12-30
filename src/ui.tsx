import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { createPortal } from 'react-dom'
import { carregarImagem } from './store'

const FOCAVEIS = 'button:not(:disabled), [href], input:not(:disabled):not([type=hidden]), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])'

/** A largura em que o celular ganha a sua própria arrumação. A folha de estilo usa a mesma. */
export const CELULAR = '(max-width: 720px)'

/** Acompanha uma consulta de tela: girar o aparelho ou estreitar a janela muda a resposta na hora. */
export function useTela(consulta: string) {
  const [sim, setSim] = useState(() => matchMedia(consulta).matches)
  useEffect(() => {
    const m = matchMedia(consulta), ver = () => setSim(m.matches)
    ver()
    m.addEventListener('change', ver)
    return () => m.removeEventListener('change', ver)
  }, [consulta])
  return sim
}

/**
 * Um menu que rola de lado: traz o item aceso à vista e avisa, apagando a ponta, que há mais para aquele lado.
 * Mexe no scrollLeft do próprio menu, e não em scrollIntoView, que arrastaria a página junto. A conta é por
 * retângulo porque o offsetLeft do botão é medido a partir de quem o contém, não do menu. E a rolagem é instantânea:
 * isto é posicionar o menu antes de a pessoa olhar, não uma animação para ela ver.
 */
export function useFaixaRolavel(faixa: RefObject<HTMLElement | null>, aceso: unknown, pronto: unknown = true) {
  useEffect(() => {
    const el = faixa.current, b = el?.querySelector<HTMLElement>('.ativo')
    if (!el || !b) return
    const f = el.getBoundingClientRect(), item = b.getBoundingClientRect()
    el.scrollLeft += (item.left - f.left) - (f.width - item.width) / 2
  }, [pronto, aceso])
  // A barra de rolagem é escondida de propósito: sem outro sinal, os itens da direita não existem para quem olha.
  // A máscara apaga a ponta onde ainda há caminho, e some sozinha quando se chega ao fim.
  useEffect(() => {
    const el = faixa.current
    if (!el) return
    const ver = () => {
      el.dataset.cortaInicio = el.scrollLeft > 4 ? 'sim' : ''
      el.dataset.cortaFim = el.scrollLeft + el.clientWidth < el.scrollWidth - 4 ? 'sim' : ''
    }
    ver()
    el.addEventListener('scroll', ver, { passive: true })
    addEventListener('resize', ver)
    return () => { el.removeEventListener('scroll', ver); removeEventListener('resize', ver) }
  }, [pronto])
}

/** Janela do app: recebe o foco ao abrir, prende o Tab dentro dela, fecha com Esc e devolve o foco a quem a abriu. */
export function Modal({ titulo, onClose, children, largo, classe }: { titulo: string; onClose(): void; children: ReactNode; largo?: boolean; classe?: string }) {
  const caixa = useRef<HTMLDivElement>(null)
  const fechar = useRef(onClose)
  fechar.current = onClose
  useEffect(() => {
    const antes = document.activeElement as HTMLElement | null
    const el = caixa.current!
    if (!el.contains(document.activeElement)) (el.querySelector<HTMLElement>('.modal-corpo ' + FOCAVEIS.split(', ').join(', .modal-corpo ')) ?? el).focus()
    const tecla = (e: KeyboardEvent) => {
      // só a janela de cima responde
      const todas = document.querySelectorAll('.modal')
      if (todas[todas.length - 1] !== el) return
      if (e.key === 'Escape') { e.stopPropagation(); fechar.current(); return }
      // a Biblioteca Lexical abre por cima desta janela e cuida do próprio Tab
      if (e.key !== 'Tab' || document.activeElement?.closest('.lex-janela, .lex-barra')) return
      const itens = [...el.querySelectorAll<HTMLElement>(FOCAVEIS)].filter(x => x.offsetParent !== null)
      if (!itens.length) return e.preventDefault()
      const primeiro = itens[0], ultimo = itens[itens.length - 1]
      if (!el.contains(document.activeElement)) { e.preventDefault(); primeiro.focus() }
      else if (e.shiftKey && document.activeElement === primeiro) { e.preventDefault(); ultimo.focus() }
      else if (!e.shiftKey && document.activeElement === ultimo) { e.preventDefault(); primeiro.focus() }
    }
    document.addEventListener('keydown', tecla, true)
    return () => { document.removeEventListener('keydown', tecla, true); antes?.focus?.() }
  }, [])
  // a janela é desenhada direto no corpo da página: fica acima de tudo, não importa de que painel tenha sido aberta
  return createPortal(
    <div className="veu" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className={'modal' + (largo ? ' largo' : '') + (classe ? ' ' + classe : '')} role="dialog" aria-modal="true" aria-label={titulo} tabIndex={-1} ref={caixa}>
        <header>
          <h3>{titulo}</h3>
          <button className="icone" onClick={onClose} aria-label="Fechar">×</button>
        </header>
        <div className="modal-corpo">{children}</div>
      </div>
    </div>, document.body)
}

// ---------- Confirmações e avisos: sempre na janela do app, nunca na caixa do navegador ----------
interface Pergunta { texto: string; acao: string; perigo: boolean; aviso: boolean; responder(ok: boolean): void }
let ouvinte: ((p: Pergunta | null) => void) | undefined
/** Pede uma confirmação ao autor. Resolve com true se ele confirmar. */
export const confirmar = (texto: string, acao = 'Excluir', perigo = true) => new Promise<boolean>(ok => { if (!ouvinte) return ok(window.confirm(texto)); ouvinte({ texto, acao, perigo, aviso: false, responder: ok }) })
/** Mostra um aviso com um único botão. */
export const avisar = (texto: string) => new Promise<void>(ok => { if (!ouvinte) { window.alert(texto); return ok() } ouvinte({ texto, acao: 'Entendi', perigo: false, aviso: true, responder: () => ok() }) })
/** Fica uma vez no App e mostra as perguntas feitas com `confirmar` e `avisar`. */
export function Dialogos() {
  const [p, setP] = useState<Pergunta | null>(null)
  useEffect(() => { ouvinte = setP; return () => { ouvinte = undefined } }, [])
  if (!p) return null
  const fim = (ok: boolean) => { setP(null); p.responder(ok) }
  return (
    <Modal titulo={p.aviso ? 'Aviso' : 'Confirmar'} onClose={() => fim(false)}>
      <p>{p.texto}</p>
      <div className="rodape">{!p.aviso && <button onClick={() => fim(false)}>Cancelar</button>}<button className={p.perigo ? 'perigo' : 'primario'} onClick={() => fim(true)}>{p.acao}</button></div>
    </Modal>
  )
}

export function useImagem(id?: string) {
  const [src, setSrc] = useState<string>()
  useEffect(() => {
    let vivo = true
    setSrc(undefined)
    if (id) carregarImagem(id).then(s => vivo && setSrc(s))
    return () => { vivo = false }
  }, [id])
  return src
}

export function Retrato({ id, nome, tam = 48, larg }: { id?: string; nome: string; tam?: number; /** largura, quando o retrato nao e quadrado */ larg?: number }) {
  const src = useImagem(id)
  const estilo = { width: larg ?? tam, height: tam, fontSize: tam * 0.4 }
  return src ? <img className="retrato" style={estilo} src={src} alt={nome} /> : <span className="retrato vazio" style={estilo}>{nome.trim()[0]?.toUpperCase() ?? '?'}</span>
}

export function baixar(blob: Blob, nome: string) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = nome
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 2000)
}

export const arquivoSeguro = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w-]+/g, '_').replace(/^_+|_+$/g, '') || 'livro'

const relogio = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`

/**
 * Andamento de um trabalho da Strella. Com `fracao` (0 a 1) a barra mostra o que já foi feito; `passo` é o tamanho da etapa em curso,
 * e a barra avança devagar dentro dela. Sem `fracao`, o serviço não informa o andamento: a barra é uma estimativa pelo tempo
 * que o trabalho costuma levar (`estimativa`, em segundos) e nunca chega ao fim antes de a resposta chegar.
 */
export function Progresso({ rotulo, fracao, passo, estimativa = 60 }: { rotulo: string; fracao?: number; passo?: number; estimativa?: number }) {
  const inicio = useRef(Date.now())
  const etapa = useRef({ fracao, desde: Date.now() })
  if (etapa.current.fracao !== fracao) etapa.current = { fracao, desde: Date.now() }
  const [agora, setAgora] = useState(Date.now())
  useEffect(() => { const t = setInterval(() => setAgora(Date.now()), 500); return () => clearInterval(t) }, [])
  const total = (agora - inicio.current) / 1000, naEtapa = (agora - etapa.current.desde) / 1000
  // sobe depressa no começo e cada vez mais devagar: cerca de 80% no tempo estimado, no máximo 95%
  const pelo = (t: number) => Math.min(0.95, 1 - Math.exp((-1.6 * t) / estimativa))
  const valor = fracao === undefined ? pelo(total) : Math.min(0.99, fracao + (passo ?? 0) * pelo(naEtapa))
  const demorando = total > estimativa * (fracao === undefined ? 1.6 : 1) && fracao === undefined
  return (
    <div className="andamento" role="progressbar" aria-label={rotulo} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(valor * 100)} aria-valuetext={`${rotulo} ${Math.round(valor * 100)}%, ${relogio(total)} decorridos`}>
      <div className="andamento-topo"><span>{rotulo}</span><span className="tempo">{relogio(total)}</span></div>
      <div className="progresso grande"><i style={{ width: valor * 100 + '%' }} /></div>
      <p className="dica">{demorando ? 'Está levando mais que o normal; a Strella continua trabalhando.' : fracao === undefined ? `Costuma levar ${estimativa < 50 ? 'menos de um minuto' : estimativa < 100 ? 'cerca de um minuto' : `cerca de ${Math.round(estimativa / 60)} minutos`}. A barra é uma estimativa pelo tempo.` : `${Math.round(valor * 100)}% concluído.`}</p>
    </div>
  )
}

/**
 * O lugar do conteúdo enquanto ele não chega.
 *
 * Não é enfeite. Sem ele a área fica vazia, a linha "Carregando…" ocupa uma altura que o conteúdo não vai ter, e
 * quando a lista chega a página inteira pula — e é o pulo que faz a pessoa perder de vista o ponto onde estava
 * olhando. Por isso o que entra aqui tem a forma e a quantidade do que vem: cartões do tamanho de um cartão,
 * linhas da altura de uma linha, e não um girador no meio do nada.
 *
 * Para quem usa leitor de tela os retângulos não existem, porque desenho não se lê: o que existe é o aviso em
 * palavras, que é o que serve. É por isso que o rótulo é obrigatório.
 */
export function Esperando({ rotulo, quantos = 6, forma = 'cartao' }: { rotulo: string; quantos?: number; forma?: 'cartao' | 'linha' }) {
  return (
    <>
      <p className="so-leitores" role="status">{rotulo}</p>
      <div className={'esperando esperando-' + forma} aria-hidden="true">
        {Array.from({ length: quantos }, (_, i) => <span key={i} />)}
      </div>
    </>
  )
}

// A busca pública do Entretramas — do catálogo e das pessoas. O nome do arquivo a separa de `busca.ts`, que é
// outra coisa inteira: aquela procura uma palavra dentro do manuscrito aberto.
//
// A busca do cabeçalho: a porta de entrada da descoberta, aberta em qualquer tela (RF01). Até aqui, procurar um
// livro exigia ir a Explorar e procurar gente exigia abrir Meu Perfil → Procurar pessoas; eram duas buscas em dois
// lugares, e nenhuma delas estava onde a pessoa olha primeiro.
//
// Quatro decisões sustentam este arquivo.
//
// 1. As sugestões não chamam a IA. A US é explícita — "não invocar IA generativa a cada caractere" —, e a rota
//    `perfil/sugerir` que as alimenta é só texto: um LIKE por obra, um por pessoa, teto de seis cada. O sentido
//    entra depois, quando se aperta Enter e a busca inteira acontece, com a fase semântica do Catálogo (RF11).
//    Sugerir é adivinhar o que já se está escrevendo; buscar é entender o que se quis dizer. São coisas diferentes.
//
// 2. As buscas recentes ficam neste navegador, não na conta (RF10). Uma lista do que alguém procurou é um retrato
//    do que anda lendo e de quem anda olhando — o tipo de rastro que a US de privacidade do Entretramas evita
//    guardar no servidor. Aqui elas servem para repetir uma busca, somem com um clique, e não acompanham ninguém.
//
// 3. O filtro Todos/Livros/Autores (RF03) fica junto do campo, e não só na tela de resultados, porque ele já muda
//    o que se sugere: quem marcou "Autores" e digita "opala" não quer ver o livro aparecer e sumir ao apertar Enter.
//
// 4. Enter abre uma tela própria em vez de cair em Explorar. "Todos" mistura obra e gente, e Explorar só conhece
//    obra. A tela nova não refaz nada: pede ao Catálogo e à busca de pessoas que já existiam, e desenha o resultado
//    com os mesmos cartões das outras telas (RF11).
import { flushSync } from 'react-dom'
import { useEffect, useRef, useState } from 'react'
import { AlemDaLista, CardLivro, type DeFora, Paginas, type Resultado } from './Catalogo'
import { CartaoPessoa, type Pessoa } from './Perfil'
import { identidade, STRELLA } from './extracao'
import { CapaPequena } from './CapaDoCatalogo'

/**
 * A partir de quantas letras vale perguntar, e quanto esperar antes. Os dois números vêm dos requisitos não
 * funcionais da US, e existem pelo mesmo motivo: com uma ou duas letras quase tudo casa, de modo que a consulta
 * custaria caro para devolver uma lista que não ajuda ninguém a escolher.
 */
const LETRAS_PARA_SUGERIR = 3, ESPERA_MS = 300

export type Filtro = 'todos' | 'livros' | 'autores'
export const FILTROS: { id: Filtro; nome: string }[] = [{ id: 'todos', nome: 'Todos' }, { id: 'livros', nome: 'Livros' }, { id: 'autores', nome: 'Autores' }]

type SugLivro = { id: string; titulo: string; autores: string; capa: string }
type SugPessoa = { pid: string; usuario: string; nome: string; foto: string }
/** `porque` separa o que foi escolhido a partir do que a pessoa mostrou gostar do que é só o mais querido do acervo. */
type Descoberta = { livros: SugLivro[]; gente: SugPessoa[]; porque: 'interesses' | 'catalogo' }

const CHAVE = 'entretramas:buscas'
const MAX_RECENTES = 8

/** O que já se procurou neste navegador, do mais recente ao mais antigo. */
export function recentes(): string[] {
  try { const v = JSON.parse(localStorage.getItem(CHAVE) ?? '[]'); return Array.isArray(v) ? v.filter(x => typeof x === 'string').slice(0, MAX_RECENTES) : [] }
  catch { return [] }
}
const guardarRecentes = (lista: string[]) => { try { localStorage.setItem(CHAVE, JSON.stringify(lista.slice(0, MAX_RECENTES))) } catch { /* navegador sem espaço: a busca funciona igual, só não lembra */ } }
/** Entra na frente e sem repetir, comparando sem acento e sem caixa: "Opala" e "opala" são a mesma busca. */
const lembrar = (t: string) => {
  const limpo = t.trim()
  if (limpo.length < 2) return
  const chave = sem(limpo)
  guardarRecentes([limpo, ...recentes().filter(x => sem(x) !== chave)])
}
const sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

const pedirBusca = async <T,>(caminho: string, corpo: Record<string, unknown>): Promise<T> => {
  let resp: Response
  try { resp = await fetch(`${STRELLA}${caminho}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Não foi possível falar com a busca. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'A busca não respondeu agora. Tente de novo em instantes.')
  return j as T
}

/** A barra no cabeçalho. `ir` leva à tela de resultados; a abertura de uma sugestão vai direto ao destino (RF09). */
export function BuscaNoTopo({ abrirResultados }: { abrirResultados(termo: string, filtro: Filtro): void }) {
  const [campo, setCampo] = useState('')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [aberto, setAberto] = useState(false)
  const [sug, setSug] = useState<{ livros: SugLivro[]; gente: SugPessoa[] } | null>(null)
  const [indo, setIndo] = useState(false)
  const [marcado, setMarcado] = useState(-1)
  const [lista, setLista] = useState<string[]>(recentes)
  const [achar, setAchar] = useState<Descoberta | null>(null)
  const caixa = useRef<HTMLDivElement>(null)
  const entrada = useRef<HTMLInputElement>(null)
  const vez = useRef(0)

  // A descoberta é pedida uma vez por sessão de página, na primeira abertura da caixa: ela não muda a cada tecla
  // nem a cada vez que o campo ganha foco, e pedi-la antes de alguém abrir a busca seria gastar uma consulta por
  // visita em quem talvez nunca procure nada.
  useEffect(() => {
    if (!aberto || achar) return
    let vivo = true
    pedirBusca<Descoberta>('/perfil/descobrir', {})
      // sem descoberta a caixa continua inteira: ela é um acréscimo, não a razão de a busca existir
      .then(r => { if (vivo) setAchar({ livros: r.livros ?? [], gente: r.gente ?? [], porque: r.porque === 'interesses' ? 'interesses' : 'catalogo' }) })
      .catch(() => { if (vivo) setAchar({ livros: [], gente: [], porque: 'catalogo' }) })
    return () => { vivo = false }
  }, [aberto, achar])

  // fechar ao clicar fora é o que separa uma caixa que ajuda de uma que atrapalha
  useEffect(() => {
    if (!aberto) return
    const fora = (e: MouseEvent) => { if (!caixa.current?.contains(e.target as Node)) setAberto(false) }
    document.addEventListener('mousedown', fora)
    return () => document.removeEventListener('mousedown', fora)
  }, [aberto])

  // as sugestões esperam a pessoa parar de digitar: sem esta pausa seria uma consulta por tecla, que é o que a US proíbe
  useEffect(() => {
    const t = campo.trim()
    if (t.length < LETRAS_PARA_SUGERIR) { setSug(null); setIndo(false); return }
    const n = ++vez.current
    const tempo = setTimeout(() => {
      setIndo(true)
      pedirBusca<{ livros: SugLivro[]; gente: SugPessoa[] }>('/perfil/sugerir', { termo: t, filtro })
        .then(r => { if (n === vez.current) setSug({ livros: r.livros ?? [], gente: r.gente ?? [] }) })
        // a sugestão que falha não merece um alarme: quem está digitando ainda pode apertar Enter e buscar
        .catch(() => { if (n === vez.current) setSug(null) })
        .finally(() => { if (n === vez.current) setIndo(false) })
    }, ESPERA_MS)
    return () => clearTimeout(tempo)
  }, [campo, filtro])

  // O limiar de três letras é das sugestões, não da busca: procurar por “GR” é um pedido legítimo, e quem apertou
  // Enter já disse o que quer. Negar isso seria transformar um requisito de custo numa porta trancada.
  const buscar = (t: string) => {
    const limpo = t.trim()
    if (limpo.length < 2) return
    lembrar(limpo)
    setLista(recentes())
    setAberto(false)
    entrada.current?.blur()
    abrirResultados(limpo, filtro)
  }
  const irA = (destino: string) => { setAberto(false); entrada.current?.blur(); location.hash = destino }

  const mostrandoRecentes = !campo.trim()
  /** Uma ou duas letras: não há sugestão a dar ainda, e mostrar as buscas recentes de volta pareceria um erro. */
  const curtoDemais = !mostrandoRecentes && campo.trim().length < LETRAS_PARA_SUGERIR
  // uma lista achatada é o que o teclado percorre: a caixa desenha em grupos, mas ↑ e ↓ não sabem de grupos
  const opcoes: { chave: string; fazer(): void }[] = mostrandoRecentes
    ? [
      ...lista.map(t => ({ chave: 'r:' + t, fazer: () => { setCampo(t); buscar(t) } })),
      ...(achar?.livros ?? []).map(l => ({ chave: 'd:' + l.id, fazer: () => irA('#/catalogo/obra/' + encodeURIComponent(l.id)) })),
      ...(achar?.gente ?? []).map(p => ({ chave: 'da:' + (p.usuario || p.pid), fazer: () => irA('#/perfil/' + encodeURIComponent(p.usuario || p.pid)) })),
    ]
    : [
      ...(sug?.livros ?? []).map(l => ({ chave: 'l:' + l.id, fazer: () => irA('#/catalogo/obra/' + encodeURIComponent(l.id)) })),
      ...(sug?.gente ?? []).map(p => ({ chave: 'p:' + (p.usuario || p.pid), fazer: () => irA('#/perfil/' + encodeURIComponent(p.usuario || p.pid)) })),
      { chave: 'tudo', fazer: () => buscar(campo) },
    ]
  useEffect(() => { setMarcado(-1) }, [campo, filtro, aberto])

  const tecla = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { setAberto(false); return }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (!aberto) { setAberto(true); return }
      e.preventDefault()
      const d = e.key === 'ArrowDown' ? 1 : -1
      setMarcado(i => opcoes.length ? (i + d + opcoes.length + (i < 0 && d < 0 ? 1 : 0)) % opcoes.length : -1)
      return
    }
    if (e.key === 'Enter') { e.preventDefault(); if (marcado >= 0 && opcoes[marcado]) opcoes[marcado].fazer(); else buscar(campo) }
  }

  const apagarRecente = (t: string) => { const nova = recentes().filter(x => x !== t); guardarRecentes(nova); setLista(nova) }
  const vazio = !indo && !mostrandoRecentes && sug && !sug.livros.length && !sug.gente.length

  return (
    <div className={'busca-topo' + (aberto ? ' aberta' : '')} ref={caixa}>
      {/* no celular a busca é uma lupa ao lado do menu, e só toma a linha inteira quando alguém a toca */}
      <button type="button" className="busca-abrir" aria-label="Buscar livros e autores" title="Buscar livros e autores" onClick={() => { flushSync(() => setAberto(true)); entrada.current?.focus() }}>⌕</button>
      <div className="busca-campo">
        <span className="busca-lupa" aria-hidden="true">⌕</span>
        <input ref={entrada} type="search" value={campo} maxLength={120} placeholder="Buscar livros e autores"
          aria-label="Buscar livros e autores" role="combobox" aria-expanded={aberto} aria-controls="busca-caixa" autoComplete="off"
          onChange={e => { setCampo(e.target.value); setAberto(true) }} onFocus={() => { setLista(recentes()); setAberto(true) }} onKeyDown={tecla} />
        {!!campo && <button type="button" className="busca-limpar" title="Limpar a busca" aria-label="Limpar a busca" onClick={() => { setCampo(''); setSug(null); entrada.current?.focus() }}>×</button>}
      </div>
      {aberto && (
        <div className="busca-caixa" id="busca-caixa" role="listbox">
          <div className="busca-filtros" role="group" aria-label="O que procurar">
            {FILTROS.map(f => (
              <button key={f.id} type="button" className={'busca-chip' + (filtro === f.id ? ' marcado' : '')} aria-pressed={filtro === f.id} onClick={() => setFiltro(f.id)}>{f.nome}</button>
            ))}
          </div>
          {mostrandoRecentes && lista.length ? (
              <>
                <div className="busca-grupo"><span>Buscas recentes</span><button type="button" className="busca-apagar-tudo" onClick={() => { guardarRecentes([]); setLista([]) }}>Limpar</button></div>
                <ul className="busca-lista" role="presentation">
                  {lista.map((t, i) => (
                    <li key={t} role="presentation" className={'busca-item busca-recente' + (marcado === i ? ' marcado' : '')}>
                      <button type="button" role="option" aria-selected={marcado === i} onClick={() => { setCampo(t); buscar(t) }}><span className="busca-relogio" aria-hidden="true">↺</span>{t}</button>
                      <button type="button" className="busca-x" title={`Esquecer “${t}”`} aria-label={`Esquecer ${t}`} onClick={() => apagarRecente(t)}>×</button>
                    </li>
                  ))}
                </ul>
              </>
          ) : null}
          {mostrandoRecentes && !!achar && (achar.livros.length || achar.gente.length) ? (() => {
            const base = lista.length
            return (
              <>
                {/* a tela diz de onde veio a escolha: “para você” só quando houve algo seu em que se basear */}
                <div className="busca-grupo"><span>{achar.porque === 'interesses' ? 'Para você' : 'No catálogo'}</span></div>
                {achar.porque === 'catalogo' && <p className="busca-dica miuda">Ainda não sei o que você gosta. Guarde obras na estante ou diga os gêneros que lê em Meu Perfil, e isto aqui passa a ser seu.</p>}
                <ul className="busca-lista" role="presentation">
                  {achar.livros.map((l, i) => (
                    <li key={'d' + l.id} role="presentation" className={'busca-item' + (marcado === base + i ? ' marcado' : '')}>
                      <button type="button" role="option" aria-selected={marcado === base + i} onClick={() => irA('#/catalogo/obra/' + encodeURIComponent(l.id))}>
                        <CapaPequena capa={l.capa} livro={l.id} classe="busca-capa" semCapa={<span className="busca-capa vazia" aria-hidden="true" />} />
                        <span className="busca-texto"><strong>{l.titulo}</strong><em>{l.autores || 'autoria não informada'}</em></span>
                      </button>
                    </li>
                  ))}
                  {achar.gente.map((p, i) => {
                    const pos = base + achar.livros.length + i
                    return (
                      <li key={'da' + (p.usuario || p.pid)} role="presentation" className={'busca-item' + (marcado === pos ? ' marcado' : '')}>
                        <button type="button" role="option" aria-selected={marcado === pos} onClick={() => irA('#/perfil/' + encodeURIComponent(p.usuario || p.pid))}>
                          {p.foto ? <img src={p.foto} alt="" className="busca-rosto" /> : <span className="busca-rosto vazia" aria-hidden="true">{(p.nome[0] ?? '?').toUpperCase()}</span>}
                          <span className="busca-texto"><strong>{p.nome}</strong><em>{achar.porque === 'interesses' ? 'escreve o que você lê' : 'autor(a) do catálogo'}</em></span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
              </>
            )
          })() : mostrandoRecentes && !lista.length ? (
            <p className="busca-dica">Procure um livro pelo título, pelo autor ou pelo ISBN — ou uma pessoa pelo nome, pelo pseudônimo ou pelo @usuario.</p>
          ) : null}
          {mostrandoRecentes ? null : (
            <>
              {curtoDemais && <p className="busca-dica">Escreva ao menos {LETRAS_PARA_SUGERIR} letras para ver sugestões — ou aperte Enter para buscar assim mesmo.</p>}
              {!curtoDemais && indo && !sug && <p className="busca-dica">Procurando…</p>}
              {!!sug?.livros.length && <div className="busca-grupo"><span>Livros</span></div>}
              <ul className="busca-lista" role="presentation">
                {(sug?.livros ?? []).map((l, i) => (
                  <li key={l.id} role="presentation" className={'busca-item' + (marcado === i ? ' marcado' : '')}>
                    <button type="button" role="option" aria-selected={marcado === i} onClick={() => irA('#/catalogo/obra/' + encodeURIComponent(l.id))}>
                      <CapaPequena capa={l.capa} livro={l.id} classe="busca-capa" semCapa={<span className="busca-capa vazia" aria-hidden="true" />} />
                      <span className="busca-texto"><strong>{l.titulo}</strong><em>{l.autores || 'autoria não informada'}</em></span>
                    </button>
                  </li>
                ))}
              </ul>
              {!!sug?.gente.length && <div className="busca-grupo"><span>Autores e leitores</span></div>}
              <ul className="busca-lista" role="presentation">
                {(sug?.gente ?? []).map((p, i) => {
                  const pos = (sug?.livros.length ?? 0) + i
                  return (
                    // a chave é o endereço da pessoa, que o serviço garante existir: chaves repetidas (o pid pode
                    // faltar) faziam a lista reaproveitar a linha anterior e mostrar gente que não foi achada
                    <li key={p.usuario || p.pid} role="presentation" className={'busca-item' + (marcado === pos ? ' marcado' : '')}>
                      <button type="button" role="option" aria-selected={marcado === pos} onClick={() => irA('#/perfil/' + encodeURIComponent(p.usuario || p.pid))}>
                        {p.foto ? <img src={p.foto} alt="" className="busca-rosto" /> : <span className="busca-rosto vazia" aria-hidden="true">{(p.nome[0] ?? '?').toUpperCase()}</span>}
                        <span className="busca-texto"><strong>{p.nome}</strong>{!!p.usuario && <em>@{p.usuario}</em>}</span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {vazio && <p className="busca-dica">Nada com esse nome nas sugestões. Aperte Enter para procurar também nomes parecidos e outras bases.</p>}
              <button type="button" className={'busca-tudo' + (marcado === opcoes.length - 1 ? ' marcado' : '')} role="option" aria-selected={marcado === opcoes.length - 1} onClick={() => buscar(campo)}>
                Ver todos os resultados de <strong>{campo.trim()}</strong>
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

/**
 * A tela de resultados. Não tem busca própria: pede ao Catálogo (que já sabe ordenar por relevância e procurar pelo
 * sentido) e à busca de pessoas, e desenha com as peças que as outras telas usam. É o que a RF11 pede — integrar,
 * não duplicar.
 *
 * Livros e pessoas são dois pedidos separados, cada um com a sua espera e o seu erro. Juntos, a falha de um apagava
 * a resposta do outro, e virar a página dos livros procuraria as pessoas de novo.
 */
export function Resultados({ termo, filtro, aoFiltro }: { termo: string; filtro: Filtro; aoFiltro(f: Filtro): void }) {
  const busca = termo.trim(), curta = busca.length < 2
  const querLivros = filtro !== 'autores' && !curta, querGente = filtro !== 'livros' && !curta
  const [pagina, setPagina] = useState(1)
  const livros = usePedido<Resultado>(querLivros, '/catalogo/explorar', { busca, filtros: {}, ordem: 'relevancia', pagina, parte: 'catalogo' })
  const gente = usePedido<{ gente: Pessoa[] }>(querGente, '/perfil/buscar', { termo: busca })
  const [erroImportar, setErroImportar] = useState('')
  const [fora, setFora] = useState<DeFora>('procurando')
  const topo = useRef<HTMLHeadingElement>(null)

  const r = querLivros ? livros.dados : null, pessoas = (querGente && gente.dados?.gente) || []
  const abrir = (id: string) => { location.hash = '#/catalogo/obra/' + encodeURIComponent(id) }
  const indo = livros.indo || gente.indo
  // só se diz que não há nada quando tudo o que foi perguntado respondeu: uma falha não é uma resposta vazia
  const nada = !indo && (!querLivros || !!r) && (!querGente || !!gente.dados) && !livros.erro && !gente.erro
    && !r?.total && !r?.sugestoes.length && !pessoas.length
  // as bases de fora demoram alguns segundos: dizer "nada encontrado" antes delas manda embora quem ia achar
  const beco = nada && !curta && (!querLivros || fora === 'nada')
  return (
    <section className="pagina larga busca-pagina">
      <div className="cabecalho">
        <div>
          <h1>Resultados para “{termo}”</h1>
          <p className="sub">Obras publicadas no catálogo e pessoas do Entretramas.</p>
        </div>
      </div>
      <div className="busca-filtros grandes" role="group" aria-label="O que procurar">
        {FILTROS.map(f => (
          <button key={f.id} type="button" className={'busca-chip' + (filtro === f.id ? ' marcado' : '')} aria-pressed={filtro === f.id} onClick={() => aoFiltro(f.id)}>{f.nome}</button>
        ))}
      </div>
      {/* a busca que falha não some em silêncio: diz o que houve e oferece a mesma pergunta de novo */}
      {livros.erro && <div className="aviso erro" role="alert">Livros: {livros.erro} <button type="button" className="ligacao" onClick={livros.deNovo}>Tentar de novo</button></div>}
      {gente.erro && <div className="aviso erro" role="alert">Pessoas: {gente.erro} <button type="button" className="ligacao" onClick={gente.deNovo}>Tentar de novo</button></div>}
      {erroImportar && <div className="aviso erro" role="alert">{erroImportar}</div>}
      {curta && <p className="dica">Escreva ao menos duas letras para buscar.</p>}
      {indo && <p className="dica" role="status">Procurando…</p>}
      {nada && querLivros && fora === 'achou' && <p className="dica">Nenhuma obra do catálogo responde por esse nome, mas as bases bibliográficas trouxeram estas:</p>}
      {beco && (
        // sem resultado, a US pede caminho e não beco: outro termo, ou cadastrar a obra que falta (RN10)
        <div className="bloco busca-vazio">
          <p><strong>Nada encontrado para “{termo}”.</strong></p>
          <p className="dica">Tente escrever menos — parte do título ou do nome já basta, e acento não faz diferença.{querLivros && ' Se o livro que você procura ainda não está no catálogo, você pode cadastrá-lo.'}</p>
          {querLivros && <p><button type="button" className="botao" onClick={() => { location.hash = '#/catalogo/cadastrar' }}>Cadastrar uma obra</button></p>}
        </div>
      )}
      {!!r?.livros.length && (
        <>
          <h2 className="busca-secao" ref={topo}>Livros <small>{r.total.toLocaleString('pt-BR')} {r.total === 1 ? 'obra encontrada' : 'obras encontradas'}</small></h2>
          <div className="cat-grade">{r.livros.map(l => <CardLivro key={l.id} livro={l} abrir={() => abrir(l.id)} />)}</div>
          <Paginas r={r} carregando={livros.indo} ir={p => { setPagina(p); topo.current?.scrollIntoView({ block: 'center' }) }} />
        </>
      )}
      {!!pessoas.length && (
        <>
          <h2 className="busca-secao">Autores e leitores</h2>
          <ul className="pessoa-lista">
            {pessoas.map(p => <CartaoPessoa key={p.pid} p={p} aoIr={() => { location.hash = '#/perfil/' + encodeURIComponent(p.usuario || p.pid) }} />)}
          </ul>
        </>
      )}
      {querLivros && <AlemDaLista busca={busca} r={r} pagina={pagina} carregando={livros.indo} abrir={abrir} aoErro={setErroImportar} aoFora={setFora} />}
    </section>
  )
}

/** Um pedido à busca, refeito quando a pergunta muda. A resposta anterior fica na tela enquanto a nova não chega. */
function usePedido<T>(ligado: boolean, caminho: string, corpo: Record<string, unknown>) {
  const [dados, setDados] = useState<T | null>(null)
  const [erro, setErro] = useState('')
  const [indo, setIndo] = useState(ligado)
  const [vez, setVez] = useState(0)
  const pergunta = JSON.stringify(corpo)
  useEffect(() => {
    setErro('')
    if (!ligado) { setIndo(false); return }
    let vivo = true
    setIndo(true)
    pedirBusca<T>(caminho, JSON.parse(pergunta))
      .then(v => { if (vivo) setDados(v) })
      .catch(e => { if (vivo) setErro((e as Error).message) })
      .finally(() => { if (vivo) setIndo(false) })
    return () => { vivo = false }
  }, [ligado, caminho, pergunta, vez])
  return { dados, erro, indo, deNovo: () => setVez(v => v + 1) }
}

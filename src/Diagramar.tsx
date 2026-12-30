// Diagramar livro: destino, modelo editorial, modo automático ou avançado, prévia página a página,
// versões guardadas, conferência e exportação. Na visualização só o layout muda; no modo "Editar texto" (EdicaoDireta.tsx),
// o que se escreve na página vai para o manuscrito.
import { contarNoFeed, livroAgora } from './feed'
import { FontesPdf } from './FontesPdf'
import { useEffect, useRef, useState } from 'react'
import type { DestinoMiolo, Livro, ModeloMiolo, Pagina, Peca, PerfilUsado, VersaoDiagrama } from './types'
import { relerTextos, salvarJa, uid, ultimaEdicao, useApp } from './store'
import { chavePagina, completar, geoDe, paginaDe } from './pagina'
import { desenharPagina, lugarDaPeca, medirLivro, PECAS, textoPeca, type Medida } from './medir'
import { conferir, DESTINOS, MODELOS, paginaDoModelo, recuoComum, soltarMedidas, soltarNoLivro, soltarParaVersos, voltarSoltos, type Achado, type Soltos } from './diagramacao'
import EdicaoDireta, { type MaoDaEdicao } from './EdicaoDireta'
import { CamposCorpo, CamposPagina } from './CamposPagina'
import EstilosEditoriais from './EstilosEditoriais'
import { CampoIlustracao, porIlus, type IlusDosCaps } from './IlustracaoAbertura'
import PerfilImpressao, { ListaConferencia } from './PerfilImpressao'
import { comFolha, perfilDe, PERFIS, type Item } from './perfisImpressao'
import { ajustadoDepois, comEstilo, semEstilo, sugeridos, ESTILOS, type Escolhido, type OpcoesEstilo } from './estilos'
import { SANGRIA_MM } from './pdf'
import { limitesDe, preparar } from './fidelidade'
import { baixar, confirmar, Modal } from './ui'

const igual = (a: Pagina, b: Pagina) => JSON.stringify(completar(a)) === JSON.stringify(completar(b))
const data = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function Diagramar({ livro, onClose: aoFechar }: { livro: Livro; onClose(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const pg = paginaDe(livro), geo = geoDe(pg)
  const destino: DestinoMiolo = livro.diagrama?.destino ?? 'impresso'
  const modelo: ModeloMiolo = livro.diagrama?.modelo ?? 'romance'
  const modo = livro.diagrama?.modo ?? 'auto'
  const escolher = (d: Partial<NonNullable<Livro['diagrama']>>) => editarLivro(livro.id, l => { l.diagrama = { ...l.diagrama, destino, modelo, modo, ...d } })
  const perfil = perfilDe(livro)

  const [medida, setMedida] = useState<Medida | null>(null)
  const [p, setP] = useState(1)
  const [dupla, setDupla] = useState(() => window.innerWidth > 1100)
  const [guias, setGuias] = useState(false)
  const [zoom, setZoom] = useState(0) // 0 = ajustar à janela
  const [pecas, setPecas] = useState<Peca[]>(MODELOS[modelo].pecas)
  const [msg, setMsg] = useState('')
  const [achados, setAchados] = useState<Achado[] | null>(null)
  const [itens, setItens] = useState<{ v: Item[]; resumo: string } | null>(null)
  const [sangria, setSangria] = useState(livro.diagrama?.modelo !== 'edital')
  const [comCapa, setComCapa] = useState(livro.diagrama?.modelo !== 'edital')
  const [grafica, setGrafica] = useState(false)
  const [nomeVersao, setNomeVersao] = useState('')
  const [ocupado, setOcupado] = useState('')
  const desfazer = useRef<{ pagina: Pagina; textos?: Soltos; /** a ilustração de cada capítulo, quando foi ela que mudou */ ilus?: IlusDosCaps; /** foi um estilo que entrou: ele guarda sozinho o que havia antes */ estilo?: true; /** as escolhas de impressão de antes */ perfil?: PerfilUsado; kdp?: boolean }[]>([])
  const [estilos, setEstilos] = useState(false)
  const [, redesenhar] = useState(0)
  const palco = useRef<HTMLDivElement>(null)
  /** modo "Editar texto": o texto da página é o do manuscrito */
  const [querEditar, setEditando] = useState(false)
  const editando = querEditar && !livro.somenteLeitura
  const [esperando, setEsperando] = useState(false)
  /** a página em que o cursor está, que pode ter acabado de nascer e ainda não estar na medida */
  const [pagViva, setPagViva] = useState(0)
  const mao = useRef<MaoDaEdicao>(null)
  const [formato, setFormato] = useState({ negrito: false, italico: false })
  const [avisos, setAvisos] = useState<HTMLElement | null>(null)
  const salvoEm = useApp(s => s.salvoEm), erroSalvar = useApp(s => s.erro)
  const [escala, setEscala] = useState(1)
  const chave = chavePagina(pg)
  const tudo = JSON.stringify(pg)

  // páginas do livro com o layout de agora
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => { medirLivro(livro, () => vivo).then(r => { if (vivo && r) setMedida(r) }).catch(() => {}) }, editando ? 40 : 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [livro.capitulos, chave, pg.capNova, tudo])
  useEffect(() => { setAchados(null); setItens(null) }, [livro.capitulos, livro.cores, tudo, destino, livro.diagrama?.kdp, livro.diagrama?.perfil, comCapa])
  useEffect(() => { setPecas(MODELOS[modelo].pecas); setSangria(modelo !== 'edital'); setComCapa(modelo !== 'edital') }, [modelo])

  const total = Math.max(medida?.total ?? 1, editando ? pagViva : 0)
  const atual = Math.min(p, total)
  /** as páginas à vista: na dupla, a par fica à esquerda e a ímpar à direita, como no livro aberto */
  const vista: (number | null)[] = !dupla ? [atual] : atual === 1 ? [null, 1] : [atual - (atual % 2), atual - (atual % 2) + 1 <= total ? atual - (atual % 2) + 1 : null]
  const par = atual - (atual % 2) // a página par da dupla à vista
  const anterior = !dupla ? atual - 1 : Math.max(1, par - 1)
  const seguinte = !dupla ? atual + 1 : atual === 1 ? 2 : par + 2
  const capAtual = medida ? medida.caps.reduce((r, c, i) => (c.pagina <= atual ? i : r), 0) : 0
  const ir = (n: number) => { setPagViva(0); setP(Math.min(Math.max(1, n), total)) }

  // ---------- editar o texto na página ----------
  /** entrega o que foi digitado e grava; devolve o livro como está agora, ou nulo se a pessoa preferir parar porque não deu para gravar */
  async function emDia(paraQue: string): Promise<Livro | null> {
    try { await salvarJa() } catch { if (!(await confirmar(`As últimas alterações ainda não foram salvas neste navegador. Elas continuam nesta janela, mas se perdem se a página for fechada. ${paraQue}`, 'Continuar', false))) return null }
    return livroAgora(livro.id) ?? livro
  }
  const concluir = () => { setEditando(false); setEsperando(false); setPagViva(0); setMsg(''); void salvarJa().catch(() => {}) }
  const onClose = async () => { if (!editando && !erroSalvar) return aoFechar(); if (await emDia('Fechar assim mesmo?')) aoFechar() }
  useEffect(() => {
    if (!editando) return
    // Esc sai da edição, e não da janela; vem antes do Modal, que ouve no documento
    const tecla = (e: KeyboardEvent) => { if (e.key !== 'Escape' || e.isComposing || document.querySelector('.lex-barra, .lex-janela') /* o Esc é dela primeiro */ || [...document.querySelectorAll('.modal')].at(-1) !== palco.current?.closest('.modal')) return; e.stopPropagation(); e.preventDefault(); concluir() }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [editando])

  // a prévia: as páginas desenhadas como saem no PDF
  useEffect(() => {
    const el = palco.current
    if (!el || !medida) return
    const caixa = el.parentElement!.parentElement!.getBoundingClientRect()
    const k = zoom || Math.min(1.4, (caixa.width - 40) / (geo.W * vista.length + (vista.length - 1) * 2), (caixa.height - 30) / geo.H)
    setEscala(k)
    el.replaceChildren(...vista.map(n => {
      if (n === null) { const v = document.createElement('div'); v.className = 'pagina-previa vazia'; v.style.cssText = `width:${geo.W}px;height:${geo.H}px`; return v }
      try { return desenharPagina(livro, medida, n, guias) } catch { const v = document.createElement('div'); v.className = 'pagina-previa'; v.style.cssText = `width:${geo.W}px;height:${geo.H}px`; return v }
    }))
    mao.current?.marcar()
  }, [medida, atual, dupla, guias, zoom, tudo, perfil?.p.id, total, editando])

  /** o padrão do Entretramas, com o recuo automático ligado ou não, como está */
  const padrao = completar({ corpoAuto: pg.corpoAuto })
  const lembrar = (pagina: Pagina, textos?: Soltos, ilus?: IlusDosCaps) => { desfazer.current.push({ pagina, textos, ilus, perfil: livro.diagrama?.perfil, kdp: livro.diagrama?.kdp }); if (desfazer.current.length > 60) desfazer.current.shift() }
  const anotar = (antes: Pagina, textos?: Soltos, ilus?: IlusDosCaps) => { const u = desfazer.current.at(-1); if (textos || ilus || !u || u.textos || u.ilus || u.estilo || u.perfil !== livro.diagrama?.perfil || !igual(u.pagina, antes)) { lembrar(antes, textos, ilus); redesenhar(n => n + 1) } }
  const mudarPagina = (nova: Pagina, extra?: (l: Livro) => void) => {
    lembrar(pg)
    editarLivro(livro.id, l => { l.pagina = nova; extra?.(l) })
    redesenhar(n => n + 1)
  }

  /** grava o perfil de impressão no livro; sem ele, é "outra gráfica" */
  const porPerfil = (l: Livro, u?: PerfilUsado) => {
    const { perfil: _p, kdp, ...r } = l.diagrama ?? { destino, modo }
    l.diagrama = { ...r, ...(u ? { perfil: u } : kdp ? { kdp } : {}) }
  }
  /** Aplica o perfil de uma vez: se não couber ou não der para gravar, tudo volta. A prévia continua no mesmo ponto da leitura. */
  async function aplicarPerfil(u: PerfilUsado, nova: Pagina) {
    setOcupado('Aplicando o perfil…'); setMsg('')
    const capId = livro.capitulos[capAtual]?.id, c = medida?.caps[capAtual], onde = c ? (atual - c.pagina) / Math.max(1, c.paginas) : 0
    const era = livro.diagrama, eraPg = pg
    try {
      const m = await medirLivro({ ...livro, pagina: nova })
      if (!m) throw new Error('o livro mudou enquanto era medido')
      mudarPagina(nova, l => porPerfil(l, u))
      try { await salvarJa() } catch (e) { desfazer.current.pop(); editarLivro(livro.id, l => { l.pagina = eraPg; if (era) l.diagrama = era; else delete l.diagrama }); throw e }
      const i = useApp.getState().livros.find(l => l.id === livro.id)!.capitulos.findIndex(x => x.id === capId)
      setMedida(m); if (i >= 0 && m.caps[i]) setP(m.caps[i].pagina + Math.floor(onde * m.caps[i].paginas))
      setMsg(`Perfil ${PERFIS[u.id].nome} aplicado: ${m.total} páginas. O texto e o estilo não mudaram. Para voltar, use Desfazer.`)
    } catch (e) { setMsg('O perfil não foi aplicado, e o livro continua como estava: ' + (e as Error).message) } finally { setOcupado('') }
  }
  const sairDoPerfil = () => { mudarPagina(pg, l => porPerfil(l)); setMsg('Outra gráfica: o tamanho e as margens ficam como estão, e agora você os define no modo avançado. O PDF sai comum, sem a conferência de uma plataforma. Para voltar, use Desfazer.') }

  /** Aplica o estilo ao livro inteiro, de uma vez: se algo falhar antes, nada mudou. */
  async function aplicarEstilo(e: Escolhido, o: OpcoesEstilo) {
    const capId = livro.capitulos[capAtual]?.id
    const teste = comEstilo(useApp.getState().livros.find(l => l.id === livro.id)!, e, o)
    if (!(await medirLivro(teste))) throw new Error('O livro mudou enquanto era medido.')
    let mexeu = false
    editarLivro(livro.id, l => { const novo = comEstilo(l, e, o); mexeu = novo.capitulos.some((c, i) => c.html !== l.capitulos[i].html); Object.assign(l, novo) })
    if (mexeu) relerTextos()
    // não coube ou não deu para gravar: o layout de antes volta, e a janela diz o que houve
    try { await salvarJa() } catch (x) { tirarEstilo(false); throw x }
    desfazer.current.push({ pagina: pg, estilo: true, perfil: livro.diagrama?.perfil })
    setEstilos(false)
    // a prévia continua no capítulo em que estava, mesmo que ele agora caia em outra página
    const novo = useApp.getState().livros.find(l => l.id === livro.id)!, m = await medirLivro(novo).catch(() => null), i = novo.capitulos.findIndex(c => c.id === capId)
    if (m) { setMedida(m); if (i >= 0) setP(m.caps[i].pagina) }
    setMsg(`Estilo “${e.nome}” aplicado ao livro inteiro${m ? `: ${m.total} páginas` : ''}. O texto não mudou. Para voltar, use Desfazer estilo, agora ou outro dia.`)
  }
  const tirarEstilo = (avisa = true) => {
    let mexeu = false
    editarLivro(livro.id, l => { const era = semEstilo(l); mexeu = era.capitulos.some((c, i) => c.html !== l.capitulos[i].html); const { estilo, ...r } = era; delete l.estilo; Object.assign(l, r, estilo ? { estilo } : {}) })
    if (mexeu) relerTextos()
    if (!avisa) return
    desfazer.current = []; redesenhar(n => n + 1)
    setMsg('O layout voltou ao que era antes do estilo. O que você escreveu depois continua aqui.')
  }

  /** Modo automático: aplica o modelo, acrescenta as páginas prontas que faltam e acerta a numeração para começar junto com o texto. */
  async function diagramarAuto() {
    setOcupado('Diagramando…'); setMsg('')
    try {
      const { recuo: recuoAntigo, versos: jaVersos, corpoAuto } = paginaDe(livro)
      const doModelo = paginaDoModelo(livro, modelo)
      mudarPagina(perfil ? comFolha(doModelo, pg) : doModelo, l => { // com um perfil de impressão, o tamanho e as margens são os dele
        l.diagrama = { ...l.diagrama, destino, modelo, modo: 'auto' }
        delete l.estilo // o modelo tem o seu próprio visual
        // no edital sem folha de rosto, a folha de rosto pronta sai, desde que o autor não a tenha editado
        if (modelo === 'edital' && !pecas.includes('rosto')) { const so = (h: string) => (new DOMParser().parseFromString(h, 'text/html').body.textContent ?? '').replace(/\s+/g, ' ').trim(); const pronto = so(textoPeca(l, 'rosto')); l.capitulos = l.capitulos.filter(c => !(c.peca === 'rosto' && so(c.html) === pronto)) }
        // As medidas gravadas parágrafo a parágrafo voltam a seguir a página: o espaço e a entrelinha, sempre (menos na poesia,
        // em que o espaço pode ser o da estrofe). Com o recuo automático basta a entrelinha: o resto ele já não
        // leva em conta, e fica guardado para quando for desligado. Sem ele, o recuo, só o que era padrão do livro ou do arquivo do Word (no edital, todos).
        const comum = recuoComum(l), recuos = modelo === 'edital' ? true : comum === null ? [recuoAntigo] : [recuoAntigo, comum]
        const textos = soltarNoLivro(l, html => { const h = corpoAuto && modelo !== 'poesia' ? soltarMedidas(html, [], 'entre') : soltarMedidas(html, recuos, modelo !== 'poesia'); return modelo === 'poesia' && !jaVersos ? soltarParaVersos(h) : h })
        if (textos.size) desfazer.current.at(-1)!.textos = textos
        for (const peca of pecas) if (!l.capitulos.some(c => c.peca === peca) && !(peca === 'rosto' && l.capitulos[0]?.avulsa && !l.capitulos[0].peca))
          l.capitulos.splice(lugarDaPeca(l, peca), 0, { id: uid(), titulo: PECAS[peca].nome, html: textoPeca(l, peca), avulsa: true, peca })
      })
      if (desfazer.current.at(-1)?.textos) relerTextos()
      const novo = useApp.getState().livros.find(l => l.id === livro.id)!
      const m = await medirLivro(novo)
      const primeiro = novo.capitulos.findIndex(c => !c.avulsa)
      if (m && primeiro >= 0) {
        const antes = m.caps[primeiro].pagina - 1
        editarLivro(livro.id, l => { const q = paginaDe(l); l.pagina = { ...q, num: { ...q.num, ocultas: antes } } })
        setP(m.caps[primeiro].pagina)
      }
      void contarNoFeed('diagramou', livroAgora(livro.id), modelo)
      const sobra = modelo === 'edital' && novo.capitulos.some(c => c.peca === 'rosto' || (c.avulsa && !c.peca))
      setMsg(`Livro diagramado no modelo “${MODELOS[modelo].nome}”. Folheie a prévia ao lado; para ajustar qualquer detalhe, use o modo avançado.${modelo === 'edital' ? ' Para o envio, exporte sem sangria e sem o padrão para gráfica; no DOCX, desmarque a folha de rosto.' : ''}${modelo === 'poesia' ? ' Cada linha dos capítulos sai como verso; para um trecho em prosa, use Justificar no Manuscrito.' : ''}${sobra ? ' Atenção: o livro tem folha de rosto ou página avulsa; se o edital pede o texto sem capa nem identificação, exclua-a na lista de capítulos.' : ''}`)
    } catch (e) { setMsg('Não foi possível diagramar: ' + (e as Error).message) } finally { setOcupado('') }
  }

  const versoes = livro.diagramas ?? []
  const emUso = versoes.find(v => igual(v.pagina, pg) && v.perfil?.id === livro.diagrama?.perfil?.id)
  const guardar = () => {
    const nome = nomeVersao.trim() || `${MODELOS[modelo].nome} · ${pg.largura / 10} × ${pg.altura / 10} cm`
    editarLivro(livro.id, l => { (l.diagramas ??= []).unshift({ id: uid(), nome, criadaEm: Date.now(), pagina: pg, modelo, destino, paginas: medida?.total ?? 0, ...(perfil ? { perfil: { ...perfil.u } } : {}), ...(l.estilo ? { estilo: { id: l.estilo.id, versao: l.estilo.versao, nome: l.estilo.nome, feito: l.estilo.feito } } : {}) }) })
    setNomeVersao(''); setMsg(`Versão “${nome}” guardada.`)
  }
  const abrir = async (v: VersaoDiagrama) => {
    if (!emUso && !(await confirmar(`A diagramação que está na tela não foi guardada como versão. Abrir “${v.nome}” no lugar dela? (Dá para voltar com Desfazer enquanto esta janela estiver aberta.)`, 'Abrir', false))) return
    mudarPagina(completar(v.pagina), l => { l.diagrama = { ...l.diagrama, destino: v.destino, modelo: v.modelo ?? modelo, modo }; porPerfil(l, v.perfil && { ...v.perfil }); if (v.estilo) l.estilo = { ...v.estilo }; else delete l.estilo })
    setMsg(`Versão “${v.nome}” aberta. O texto do manuscrito é o mesmo; só o layout mudou.`)
  }
  const duplicar = (v: VersaoDiagrama) => editarLivro(livro.id, l => { l.diagramas!.splice(l.diagramas!.findIndex(x => x.id === v.id) + 1, 0, { ...v, id: uid(), nome: v.nome + ' (cópia)', criadaEm: Date.now() }) })
  const excluir = async (v: VersaoDiagrama) => { if (await confirmar(`Excluir a versão “${v.nome}”? O manuscrito não é afetado.`)) editarLivro(livro.id, l => { l.diagramas = l.diagramas!.filter(x => x.id !== v.id) }) }

  async function rodarConferencia() {
    setOcupado('Conferindo…')
    try { const l = await emDia('Conferir assim mesmo?'); if (l) setAchados(await conferir(l, await medirLivro(l), destino)) } finally { setOcupado('') }
  }
  /** gera o miolo e mostra a conferência, sem baixar nada */
  async function validar() {
    setOcupado('Gerando e conferindo o PDF…'); setMsg('')
    await new Promise(r => setTimeout(r, 30))
    try { const l = await emDia('Validar assim mesmo?'); if (!l) return; const r = await preparar('pdf', l, { capa: comCapa, sangria: false, grafica: false, modo: 'novo' }); setItens({ v: r.itens ?? [], resumo: r.resumo }) } catch (e) { setMsg('Não foi possível validar: ' + (e as Error).message) } finally { setOcupado('') }
  }
  async function exportar(tipo: 'pdf' | 'epub') {
    setOcupado(tipo === 'pdf' ? 'Gerando o PDF…' : 'Gerando o EPUB…'); setMsg('')
    try {
      const l = await emDia('Exportar com elas assim mesmo?')
      if (!l) return
      const r = await preparar(tipo, l, { capa: comCapa, sangria, grafica, modo: 'novo' })
      if (r.itens) setItens({ v: r.itens, resumo: r.resumo })
      if (r.erros.length && r.itens) { setMsg('O miolo não foi baixado: há correções obrigatórias na lista da conferência.'); return }
      if (r.erros.length) { setMsg('O arquivo não passou na conferência e não foi baixado: ' + r.erros.slice(0, 4).join('; ') + '.'); return }
      if (r.avisos.length && !(await confirmar(r.avisos.join(' '), 'Baixar assim mesmo', false))) return
      baixar(r.blob, r.nome)
      setMsg(`${tipo.toUpperCase()} exportado. ${r.resumo}`)
    } catch (e) { setMsg('Falha ao exportar: ' + (e as Error).message) } finally { setOcupado('') }
  }

  const sugestao = ESTILOS.find(e => e.id === sugeridos(livro.genero)[0])?.nome
  const erros = achados?.filter(a => a.nivel === 'erro').length ?? 0
  return (
    <Modal titulo="Diagramar livro" onClose={onClose} largo>
      {estilos && <EstilosEditoriais livro={livro} capInicial={livro.capitulos[capAtual]?.id} aoAplicar={aplicarEstilo} onClose={() => setEstilos(false)} />}
      <div className="diagramar-tela">
        <div className="diag-controles">
          <p className="dica">Na visualização, os ajustes de layout não alteram o manuscrito: guarde quantas versões quiser e troque entre elas. No modo Editar texto, as alterações são sincronizadas com o manuscrito.</p>
          <div className="estilo-atual">
            <button className="primario" disabled={!!ocupado} onClick={() => setEstilos(true)} data-novo="estilos-editoriais">Estilos editoriais</button>
            {livro.estilo
              ? <span>Em uso: <strong>{livro.estilo.nome}</strong>{ajustadoDepois(livro) ? ', com ajustes seus' : ''}{livro.estilo.antes && <button className="link" onClick={async () => { if (await confirmar('Voltar o layout ao que era antes deste estilo, com os ajustes de layout feitos depois dele? O texto não muda, nem o que você escreveu desde então.', 'Desfazer estilo', false)) tirarEstilo() }}>Desfazer estilo</button>}</span>
              : <span>{sugestao ? <>Para {livro.genero.trim().toLowerCase()}, experimente o <strong>{sugestao}</strong>.</> : 'Nove visuais prontos, com prévia do seu texto.'}</span>}
          </div>
          <h4>1. Para onde vai o livro</h4>
          <div className="diag-opcoes" role="radiogroup" aria-label="Destino do livro">
            {(Object.keys(DESTINOS) as DestinoMiolo[]).map(d => (
              <button key={d} role="radio" aria-checked={destino === d} className={destino === d ? 'ativo' : ''} onClick={() => escolher({ destino: d })}><strong>{DESTINOS[d].nome}</strong><small>{DESTINOS[d].dica}</small></button>
            ))}
          </div>
          {destino !== 'digital' && <PerfilImpressao livro={livro} total={medida?.total ?? null} ocupado={!!ocupado} aoAplicar={aplicarPerfil} aoSair={sairDoPerfil}
            aoMudarPagina={(x, u) => { anotar(pg); editarLivro(livro.id, l => { l.pagina = { ...paginaDe(l), ...x }; if (u) porPerfil(l, u) }) }}
            aoMudarPerfil={u => mudarPagina(pg, l => porPerfil(l, u))} />}
          <h4>2. Modelo editorial</h4>
          <div className="diag-opcoes coluna" role="radiogroup" aria-label="Modelo editorial">
            {(Object.keys(MODELOS) as ModeloMiolo[]).map(m => (
              <button key={m} role="radio" aria-checked={modelo === m} className={modelo === m ? 'ativo' : ''} onClick={() => escolher({ modelo: m })}><strong>{MODELOS[m].nome}</strong><small>{MODELOS[m].para}</small></button>
            ))}
          </div>
          <h4>3. Como diagramar</h4>
          <div className="diag-abas" role="tablist">
            <button role="tab" aria-selected={modo === 'auto'} className={modo === 'auto' ? 'ativo' : ''} onClick={() => escolher({ modo: 'auto' })}>Automático</button>
            <button role="tab" aria-selected={modo === 'avancado'} className={modo === 'avancado' ? 'ativo' : ''} onClick={() => escolher({ modo: 'avancado' })}>Avançado</button>
          </div>
          {modo === 'auto' ? (
            <div className="diag-auto">
              <p>{MODELOS[modelo].resumo}</p>
              {perfil && <p className="dica">O tamanho e as margens continuam os do perfil {perfil.p.nome}.</p>}
              <div className="rotulo-grupo">Páginas prontas a incluir, se o livro ainda não as tem</div>
              {(['rosto', 'sumario'] as Peca[]).map(peca => (
                <label key={peca} className="check"><input type="checkbox" checked={pecas.includes(peca)} onChange={e => setPecas(e.target.checked ? [...pecas, peca] : pecas.filter(x => x !== peca))} /> {PECAS[peca].nome}{peca === 'sumario' ? ' automático, com os números das páginas' : ', com título e autor'}</label>
              ))}
              {!MODELOS[modelo].pagina.versos && <CamposCorpo livro={livro} aoMudar={anotar} />}
              <CampoIlustracao livro={livro} capInicial={livro.capitulos[capAtual]?.id} aoMudar={(antes, ilus) => anotar(antes, undefined, ilus)} />
              <button className="primario" disabled={!!ocupado} onClick={diagramarAuto}>Diagramar automaticamente</button>
              <p className="dica">Seu emblema de capítulo e o separador de cena são mantidos. A numeração é acertada para começar junto com o primeiro capítulo.</p>
            </div>
          ) : (
            <CamposPagina livro={livro} aoMudar={anotar} />
          )}
          <div className="diag-linha">
            <button disabled={!desfazer.current.length} onClick={() => { const a = desfazer.current.pop(); if (a?.estilo) return tirarEstilo(); if (a) { editarLivro(livro.id, l => { l.pagina = a.pagina; porPerfil(l, a.perfil); if (a.kdp) l.diagrama!.kdp = true; if (a.textos) voltarSoltos(l, a.textos); if (a.ilus) porIlus(l, a.ilus) }); if (a.textos) relerTextos(); redesenhar(n => n + 1); setMsg('Alteração de layout desfeita.') } }} title="Volta o layout ao que era antes da última alteração feita nesta janela">↶ Desfazer</button>
            <button disabled={igual(pg, padrao)} onClick={async () => { if (await confirmar('Voltar a página, as margens, o texto padrão, os cabeçalhos e a numeração ao padrão do Entretramas? O texto do livro não muda.', 'Restaurar', false)) { mudarPagina(perfil ? comFolha(padrao, pg) : padrao, l => { delete l.estilo }); setMsg('Layout restaurado ao padrão.') } }}>Restaurar o padrão</button>
          </div>

          <h4>4. Versões diagramadas</h4>
          <div className="diag-linha">
            <input value={nomeVersao} onChange={e => setNomeVersao(e.target.value)} placeholder="Nome da versão (ex.: Impressa 14 × 21)" aria-label="Nome da versão" />
            <button onClick={guardar} disabled={!!emUso} title={emUso ? `Este layout já está guardado como “${emUso.nome}”` : 'Guarda o layout de agora como uma versão'}>Guardar versão</button>
          </div>
          {!versoes.length && <p className="dica">Nenhuma versão guardada. Guarde uma para a gráfica e outra para o KDP, por exemplo: as duas usam o mesmo manuscrito.</p>}
          <ul className="diag-versoes">
            {versoes.map(v => (
              <li key={v.id} className={emUso?.id === v.id ? 'ativo' : ''}>
                <span><strong>{v.nome}</strong><small>{String(v.pagina.largura / 10).replace('.', ',')} × {String(v.pagina.altura / 10).replace('.', ',')} cm · {v.pagina.fonte} {String(v.pagina.tamanho).replace('.', ',')} · {v.paginas ? v.paginas + ' páginas · ' : ''}{data(v.criadaEm)}{emUso?.id === v.id ? ' · em uso' : ''}</small></span>
                <span className="mini">
                  <button disabled={emUso?.id === v.id} onClick={() => abrir(v)}>Abrir</button>
                  <button onClick={() => duplicar(v)}>Duplicar</button>
                  <button onClick={() => excluir(v)} aria-label={`Excluir a versão ${v.nome}`}>×</button>
                </span>
              </li>
            ))}
          </ul>

          <h4>5. Conferir e exportar</h4>
          <div className="diag-linha">
            <button onClick={rodarConferencia} disabled={!!ocupado || !medida}>Conferir o miolo</button>
            {destino !== 'digital' && !perfil && <label className="check" title="A conferência passa a aplicar as regras da Amazon KDP para livros de capa comum: tamanho, número de páginas e margens"><input type="checkbox" checked={!!livro.diagrama?.kdp} onChange={e => editarLivro(livro.id, l => { l.diagrama = { destino, modo: l.diagrama?.modo ?? 'auto', ...l.diagrama, kdp: e.target.checked || undefined } })} /> Vou imprimir pela Amazon KDP</label>}
            {achados && <span className={erros ? 'diag-selo erro' : 'diag-selo ok'}>{erros ? `${erros} ${erros === 1 ? 'problema' : 'problemas'} a resolver` : achados.some(a => a.nivel === 'aviso') ? 'Sem erros; há avisos' : 'Tudo em ordem'}</span>}
          </div>
          {achados && (
            <ul className="diag-achados">
              {achados.map((a, i) => <li key={i} className={a.nivel}><b>{a.nivel === 'erro' ? 'Erro' : a.nivel === 'aviso' ? 'Aviso' : 'Nota'}</b> {a.texto}</li>)}
            </ul>
          )}
          {destino !== 'digital' && <FontesPdf livro={livro} />}
          {perfil && (
            <div className="diag-linha">
              <button disabled={!!ocupado} onClick={validar}>Validar PDF</button>
              <button className="primario" disabled={!!ocupado} onClick={() => exportar('pdf')}>Exportar miolo</button>
              <label className="check" title="Desmarque para o arquivo sair sem a folha de rosto. A capa do livro nunca vai no miolo."><input type="checkbox" checked={comCapa} onChange={e => setComCapa(e.target.checked)} /> Incluir a folha de rosto</label>
            </div>
          )}
          {perfil && itens && <ListaConferencia itens={itens.v} resumo={itens.resumo} />}
          {destino !== 'digital' && !perfil && (
            <div className="diag-linha">
              <button className="primario" disabled={!!ocupado} onClick={() => exportar('pdf')}>Exportar PDF do miolo</button>
              <label className="check" title="Desmarque para o arquivo sair sem a folha de rosto nem a página de capa do começo do livro, como pedem editais e concursos. O livro guardado não muda."><input type="checkbox" checked={comCapa} onChange={e => setComCapa(e.target.checked)} /> Incluir a capa (folha de rosto)</label>
              <label className="check"><input type="checkbox" checked={sangria} onChange={e => setSangria(e.target.checked)} /> Sangria de {SANGRIA_MM} mm e marcas de corte</label>
              <label className="check" title="Prepara o arquivo no padrão PDF/X-4: texto preto só na tinta preta, todas as fontes embutidas, caixas de corte e de sangria e perfil de impressão para papel não revestido (offset, pólen). Peça à gráfica para conferir no preflight dela."><input type="checkbox" checked={grafica} onChange={e => setGrafica(e.target.checked)} /> Padrão para gráfica (PDF/X-4)</label>
            </div>
          )}
          {destino !== 'impresso' && <details className="diag-limites"><summary>O que muda no e-book</summary><ul className="diag-achados">{limitesDe('epub', livro, { modo: 'novo' }).map(l => <li key={l.titulo} className="aviso"><b>{l.titulo}</b> {l.texto}{l.saida ? ' ' + l.saida : ''}</li>)}</ul></details>}
          {destino !== 'impresso' && <div className="diag-linha"><button className="primario" disabled={!!ocupado} onClick={() => exportar('epub')}>Exportar EPUB</button><span className="dica">O arquivo é conferido antes de baixar.</span></div>}
          <p className="dica">A capa é exportada à parte, na aba Capa, que já usa o número de páginas do miolo para calcular a lombada. O DOCX editável está na aba Exportar.</p>
        </div>

        <div className="diag-previa">
          <div className="diag-barra">
            <button disabled={atual <= 1} onClick={() => ir(anterior)} aria-label="Página anterior" title="Página anterior">‹</button>
            <span>Página <input aria-label="Ir para a página" inputMode="numeric" value={atual} onChange={e => { const n = Number(e.target.value.replace(/\D/g, '')); if (n) ir(n) }} onFocus={e => e.target.select()} /> de {medida ? total : '…'}</span>
            <button disabled={seguinte > total} onClick={() => ir(seguinte)} aria-label="Próxima página" title="Próxima página">›</button>
            <select aria-label="Ir para o capítulo" value={capAtual} onChange={e => medida && ir(medida.caps[Number(e.target.value)].pagina)}>
              {livro.capitulos.map((c, i) => <option key={c.id} value={i}>{c.titulo || 'Sem título'}</option>)}
            </select>
            <span className="diag-grupo">
              <button className={!dupla ? 'ativo' : ''} aria-pressed={!dupla} onClick={() => setDupla(false)}>Uma página</button>
              <button className={dupla ? 'ativo' : ''} aria-pressed={dupla} onClick={() => setDupla(true)}>Página dupla</button>
            </span>
            <select aria-label="Zoom da prévia" value={zoom} onChange={e => setZoom(Number(e.target.value))}>
              <option value={0}>Ajustar</option>{[0.5, 0.75, 1, 1.25, 1.5].map(z => <option key={z} value={z}>{z * 100}%</option>)}
            </select>
            <label className="check"><input type="checkbox" checked={guias} onChange={e => setGuias(e.target.checked)} /> Margens</label>
            {!livro.somenteLeitura && <span className="diag-grupo" data-novo="edicao-direta" role="group" aria-label="Modo da prévia">
              <button className={!editando ? 'ativo' : ''} aria-pressed={!editando} onClick={() => editando && concluir()}>Visualização</button>
              <button className={editando ? 'ativo' : ''} aria-pressed={editando} disabled={!medida || !!ocupado} onClick={() => { setMsg(''); setEditando(true) }}>Editar texto</button>
            </span>}
          </div>
          {editando && (
            <div className="diag-edicao">
              <button onMouseDown={e => e.preventDefault()} onClick={() => mao.current?.desfazer()} title="Desfazer no texto (Ctrl+Z)" aria-label="Desfazer no texto">↶</button>
              <button onMouseDown={e => e.preventDefault()} onClick={() => mao.current?.refazer()} title="Refazer no texto (Ctrl+Y)" aria-label="Refazer no texto">↷</button>
              <button className={formato.negrito ? 'ativo' : ''} aria-pressed={formato.negrito} onMouseDown={e => e.preventDefault()} onClick={() => mao.current?.negrito()} title="Negrito (Ctrl+B)" aria-label="Negrito"><b>N</b></button>
              <button className={formato.italico ? 'ativo' : ''} aria-pressed={formato.italico} onMouseDown={e => e.preventDefault()} onClick={() => mao.current?.italico()} title="Itálico (Ctrl+I)" aria-label="Itálico"><i>I</i></button>
              <button data-novo="formato-na-pagina" onMouseDown={e => e.preventDefault()} onClick={() => mao.current?.nota()} title="Nota do autor: um número no texto, com a nota no fim do capítulo">Nota</button>
              <span className={'diag-estado' + (erroSalvar ? ' erro' : '')} role="status">{erroSalvar ? <>Falha ao salvar. O que você escreveu continua aqui. <button className="link" onClick={() => void salvarJa().catch(() => {})}>Tentar de novo</button></> : esperando || (ultimaEdicao.id === livro.id && ultimaEdicao.t > (salvoEm ?? 0)) ? 'Salvando…' : salvoEm ? 'Alterações salvas no manuscrito' : 'Clique no texto da página e escreva'}</span>
              <button className="primario" onClick={concluir} title="Volta à visualização (Esc)">Concluir edição</button>
            </div>
          )}
          {(msg || ocupado) && <div className="aviso" role="status">{ocupado || msg}</div>}
          <div ref={setAvisos} />
          <div className="diag-mesa">
            {!medida && <p className="dica">Medindo o livro…</p>}
            <div className={'diag-palco' + (guias ? ' com-guias' : '') + (editando ? ' editando' : '')} style={{ zoom: escala }}>
              <div className="diag-folhas" ref={palco} />
              {editando && medida && medida.caps.length === livro.capitulos.length && <EdicaoDireta ref={mao} livro={livro} pg={pg} medida={medida} vista={vista} inicial={atual} escala={escala} avisos={avisos} folhas={() => palco.current} aoAvisar={setMsg} aoEsperar={setEsperando} aoFormato={f => setFormato(a => (a.negrito === f.negrito && a.italico === f.italico ? a : f))} aoMostrar={n => { setPagViva(n); setP(n) }} />}
            </div>
          </div>
          {guias && perfil && <p className="dica diag-nota"><span className="leg-texto" /> área do texto <span className="leg-seg" /> margem de segurança, 5 mm <span className="leg-corte" /> linha de corte</p>}
          <p className="dica diag-nota">{editando ? 'O texto que você muda aqui é o do manuscrito. Tamanho, fonte, margens e recuo continuam nas configurações ao lado; imagens, cores e o resto da formatação, no Manuscrito. Clique no número de uma nota para mudá-la. Selecione uma palavra para ver sinônimos, significado e antônimos.' : destino === 'digital' ? 'O e-book é fluido e não tem páginas fixas; a prévia mostra como o livro ficaria impresso com este layout.' : 'A prévia mostra cada página como sai no PDF: margens do lado certo, quebras, cabeçalho e numeração.'}{!editando && ' Para ler o livro em rolagem contínua, feche esta janela: o Manuscrito usa o mesmo layout.'}</p>
        </div>
      </div>
    </Modal>
  )
}

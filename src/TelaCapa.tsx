import { contarNoFeed, livroAgora } from './feed'
import { useEffect, useRef, useState } from 'react'
import type { ArteExtra, Capa as TCapa, Enquadre, Livro, TextoCapa, VersaoCapa } from './types'
import { artesDaCapa } from './artes'
import { carregarImagem, descartarImagem, salvarImagem, uid, useApp } from './store'
import { parDoFundo } from './fundoCapa'
import { HistoricoCapa } from './historicoCapa'
import PainelFundo, { CamposDegrade } from './PainelFundo'
import { arteInteira, encaixe, foraDe, capaDe, capaJpeg, capaPartes, capaPdf, capaPng, capaSvg, capaTiff, DESTINOS, FONTES_CAPA, FORMATOS, GENEROS, larguraAberta, LOMBADA_MINIMA, lombadaMm, medida, medidasDe, medidasFrente, MODELOS, PALETAS, PAPEIS, renderizar, validar, type Achado, type Destino, type Nota } from './capa'
import { medirLivro } from './medir'
import { paginaDe } from './pagina'
import { arquivoSeguro, baixar, confirmar, Modal, Progresso } from './ui'
import { gerar, motorDe, ESTILOS, type Motor } from './imagens'
import { consumirCredito, creditos } from './planos'
import Livro3D from './Livro3D'
import MarcaPaginaTela from './MarcaPagina'

const NOMES_PALETAS = ['Azul-marinho e ouro', 'Preto e vermelho', 'Vinho e dourado', 'Creme e vinho', 'Verde-petróleo e âmbar', 'Verde-musgo e ouro']
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })
const quando = (t: number) => new Date(t).toLocaleString('pt-BR', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
const peso = (bytes: number) => bytes > 1048576 ? `${num(bytes / 1048576)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
const ROTULO_DESTINO: Record<Destino, string> = { grafica: 'Gráfica', kdp: 'Amazon KDP', digital: 'Digital (e-book e lojas)' }
const ACEITOS = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']
const MAX_ARTE = 40 * 1048576

const abrirImagem = (src: string) => new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('O navegador não conseguiu abrir esta imagem.')); i.src = src })

/**
 * Arte da capa: o arquivo é guardado exatamente como veio (os mesmos bytes), para poder ser devolvido sem perda.
 * Nada é reduzido nem regravado; a capa é desenhada a partir do original.
 */
async function lerArte(f: File): Promise<string> {
  const ext = f.name.split('.').pop()?.toLowerCase() ?? ''
  if (['tif', 'tiff', 'pdf', 'psd', 'ai', 'eps', 'indd'].includes(ext) || /tiff|pdf|photoshop|postscript/.test(f.type))
    throw new Error(`Arquivos ${ext.toUpperCase() || 'deste tipo'} ainda não são lidos aqui. Peça ao capista a mesma arte em PNG ou JPG, em alta resolução (300 dpi no tamanho final), e envie esse arquivo.`)
  if (!ACEITOS.includes(f.type)) throw new Error('Envie a arte em PNG, JPG, WebP ou SVG.')
  if (f.size > MAX_ARTE) throw new Error(`Este arquivo tem ${peso(f.size)}; o limite é ${peso(MAX_ARTE)}.`)
  const dados = await new Promise<string>((ok, erro) => { const r = new FileReader(); r.onload = () => ok(String(r.result)); r.onerror = () => erro(new Error('Não foi possível ler o arquivo.')); r.readAsDataURL(f) })
  await abrirImagem(dados)
  return dados
}
/** Tamanho, em bytes, do arquivo guardado como data URL. */
const bytesDe = (dados: string) => { const b = dados.slice(dados.indexOf(',') + 1); return dados.includes(';base64,') ? Math.floor(b.length * 3 / 4) - (b.endsWith('==') ? 2 : b.endsWith('=') ? 1 : 0) : b.length }

/** Um histórico por livro: trocar de aba e voltar não o perde. */
const historicos = new Map<string, HistoricoCapa>()
function historicoDe(id: string) {
  let h = historicos.get(id)
  if (!h) historicos.set(id, h = new HistoricoCapa(
    () => useApp.getState().livros.find(l => l.id === id)?.capa,
    c => useApp.getState().editarLivro(id, l => { if (c) l.capa = c; else delete l.capa }),
  ))
  return h
}

export default function Capa({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const { editarLivro, portal, sub, setSub, config } = useApp()
  const c = capaDe(livro), pg = paginaDe(livro)
  const [miolo, setMiolo] = useState<number | null>(null)
  const [pdfx, setPdfx] = useState(false)
  const [vista, setVista] = useState<'frente' | 'aberta' | 'loja'>('aberta')
  const [previa, setPrevia] = useState('')
  const [notas, setNotas] = useState<Nota[]>([])
  const [msg, setMsg] = useState('')
  const [em3d, setEm3d] = useState(false)
  const [marca, setMarca] = useState(false)
  const [arte, setArte] = useState<{ w: number; h: number; bytes: number } | null>(null)
  const [guias, setGuias] = useState(true)
  /** face cujo enquadramento está sendo ajustado */
  const [face, setFace] = useState<'frente' | 'contracapa' | 'lombada'>('frente')
  const [dimExtra, setDimExtra] = useState<{ contracapa?: { w: number; h: number }; lombada?: { w: number; h: number } }>({})
  const arquivoExtra = useRef<HTMLInputElement>(null)
  const [nomeVersao, setNomeVersao] = useState('')
  const arquivo = useRef<HTMLInputElement>(null)
  const historia = historicoDe(livro.id), passo = useRef(0)
  /**
   * Toda mudança da capa passa por aqui e entra no desfazer. Deslizar um controle, escolher uma cor ou escrever são muitos
   * avisos do mesmo campo, e contam como um passo; um clique é sempre um passo dele.
   */
  const mudar = (p: Partial<TCapa>, grupo = window.event?.type === 'input' ? Object.keys(p).join() : `clique ${++passo.current}`) =>
    historia.mudar({ ...capaDe(livroAgora(livro.id) ?? livro), ...p }, grupo)
  const u = (mm: number) => medida(mm, c.unidade)

  // número de páginas do miolo, o mesmo da prévia do Manuscrito e do PDF
  useEffect(() => {
    let vivo = true
    void medirLivro(livro, () => vivo).then(r => { if (r && vivo) setMiolo(r.total) })
    return () => { vivo = false }
  }, [livro.capitulos, livro.pagina])

  const paginas = c.paginas || miolo || 0
  const m = medidasDe(livro, paginas, 5)
  const chave = JSON.stringify([livro.capa, livro.titulo, livro.autor, pg.largura, pg.altura, paginas, vista, guias])
  useEffect(() => {
    let vivo = true
    const t = setTimeout(async () => {
      // a capa aberta é sempre desenhada: é dela que saem as observações da validação
      const ns: Nota[] = []
      const aberta = await renderizar(livro, m, 'aberta', 1500 / larguraAberta(m), true, ns)
      const cv = vista === 'aberta' ? (guias ? aberta : await renderizar(livro, m, 'aberta', 1500 / larguraAberta(m))) : await renderizar(livro, medidasFrente(livro), 'frente', 800 / pg.largura, guias && vista === 'frente')
      if (vivo) { setPrevia(cv.toDataURL('image/jpeg', 0.9)); setNotas(ns) }
    }, 90)
    return () => { vivo = false; clearTimeout(t) }
  }, [chave])
  useEffect(() => {
    setArte(null)
    if (c.imagemId) void carregarImagem(c.imagemId).then(async d => { if (!d) return; const i = await abrirImagem(d).catch(() => null); if (i) setArte({ w: i.naturalWidth || i.width, h: i.naturalHeight || i.height, bytes: bytesDe(d) }) })
  }, [c.imagemId])

  const idVerso = c.arteVerso?.imagemId, idLombada = c.arteLombada?.imagemId
  useEffect(() => {
    let vivo = true
    setDimExtra({})
    for (const [k, id] of [['contracapa', idVerso], ['lombada', idLombada]] as const)
      if (id) void carregarImagem(id).then(async d => { const i = d ? await abrirImagem(d).catch(() => null) : null; if (i && vivo) setDimExtra(x => ({ ...x, [k]: { w: i.naturalWidth || i.width, h: i.naturalHeight || i.height } })) })
    return () => { vivo = false }
  }, [idVerso, idLombada])

  /** `inteira`: arquivo enviado pelo autor (entra sem corte, em Ajustar); ilustrações da galeria e da Strella entram preenchendo a capa. */
  async function trocarArte(dados: string, nome: string, tipo: string, inteira = false, mais: Partial<TCapa> = {}) {
    const id = uid()
    await salvarImagem(id, dados)
    descartarImagem(c.imagemId)
    mudar({ ...mais, imagemId: id, arteNome: nome, arteTipo: tipo, enquadre: { modo: inteira ? 'ajustar' : 'preencher' } })
    setFace('frente')
  }

  // ----- enquadramento: a arte principal e, quando existem, as imagens da contracapa e da lombada -----
  const unica = !!c.imagemId && arteInteira(c) // a arte principal cobre a capa aberta: não há imagens por face
  const comJanela = c.imagemEm === 'janela' && c.artePronta === 'nao'
  const faceAtiva = unica ? 'frente' : face
  const extra = (f: 'contracapa' | 'lombada') => (f === 'contracapa' ? c.arteVerso : c.arteLombada)
  const enquadreDe = (f: typeof face): Enquadre => (f === 'frente' ? c.enquadre : extra(f)?.enquadre) ?? { modo: 'preencher' }
  const dimDe = (f: typeof face) => (f === 'frente' ? arte : dimExtra[f]) ?? null
  /** área de corte da face, em mm, e quanto a imagem avança na sangria */
  const areaDe = (f: typeof face) => {
    const tudo = f === 'frente' && unica
    return { w: tudo ? larguraAberta({ ...m, sangria: 0 }) : f === 'lombada' ? m.lombada : m.larg, h: m.alt, fora: foraDe(c, tudo ? 'tudo' : f) }
  }
  function enquadrar(f: typeof face, p: Partial<Enquadre>, grupo?: string) {
    const novo = { ...enquadreDe(f), ...p }
    if (f === 'frente') mudar({ enquadre: novo }, grupo)
    else { const a = extra(f); if (a) mudar({ [f === 'contracapa' ? 'arteVerso' : 'arteLombada']: { ...a, enquadre: novo } }, grupo) }
  }
  /** Troca o modo mantendo o que está na tela: ao passar para Manual, a imagem fica onde estava. */
  function trocarModo(f: typeof face, modo: Enquadre['modo']) {
    const e = enquadreDe(f), d = dimDe(f), a = areaDe(f)
    const cor = e.cor ? { cor: e.cor } : {}
    if (modo !== 'manual' || !d) return enquadrar(f, modo === 'manual' ? { modo, escala: 1, x: 0, y: 0, giro: 0, travar: true } : { modo, x: 0, y: 0, escala: undefined, escalaY: undefined, giro: undefined, travar: undefined, ...cor })
    const q = encaixe(e, d.w, d.h, a.w, a.h, a.fora), cabe = Math.min(a.w / d.w, a.h / d.h)
    enquadrar(f, { modo, escala: Math.round(q.kx / cabe * 1000) / 1000, escalaY: undefined, x: Math.round(q.dx / a.w * 1000) / 10, y: Math.round(q.dy / a.h * 1000) / 10, giro: 0, travar: true })
  }
  async function enviarExtra(f: 'contracapa' | 'lombada', arq: File) {
    const dados = await lerArte(arq), id = uid()
    await salvarImagem(id, dados)
    descartarImagem(extra(f)?.imagemId)
    mudar({ [f === 'contracapa' ? 'arteVerso' : 'arteLombada']: { imagemId: id, nome: arq.name, enquadre: { modo: 'ajustar' } } satisfies ArteExtra })
  }
  // arrastar a arte na prévia: move a imagem (Manual) ou escolhe a parte que fica (Preencher)
  const pega = useRef<{ x: number; y: number; f: typeof face; e: Enquadre; pxMm: number; gesto: string } | null>(null)
  function pegar(ev: React.PointerEvent<HTMLImageElement>) {
    if (!editavel || vista === 'loja' || comJanela) return
    const r = ev.currentTarget.getBoundingClientRect(), pxMm = r.width / (vista === 'aberta' ? larguraAberta(m) : pg.largura)
    let f: typeof face = 'frente'
    if (vista === 'aberta' && !unica) { const x = (ev.clientX - r.left) / pxMm - m.sangria - m.orelha; f = x < m.larg ? 'contracapa' : x < m.larg + m.lombada ? 'lombada' : 'frente' }
    if (!(f === 'frente' ? c.imagemId : extra(f))) return
    setFace(f)
    const e = enquadreDe(f)
    if (e.modo === 'ajustar') { setMsg('Em Ajustar a arte fica inteira e centralizada. Para movê-la, escolha Preencher ou Manual em Enquadramento.'); return }
    ev.preventDefault()
    try { ev.currentTarget.setPointerCapture(ev.pointerId) } catch { /* sem captura */ }
    pega.current = { x: ev.clientX, y: ev.clientY, f, e, pxMm, gesto: `gesto ${++passo.current}` }
  }
  function arrastar(ev: React.PointerEvent<HTMLImageElement>) {
    const p = pega.current, d = p && dimDe(p.f)
    if (!p || !d) return
    const a = areaDe(p.f), mx = (ev.clientX - p.x) / p.pxMm, my = (ev.clientY - p.y) / p.pxMm
    const r1 = (v: number) => Math.round(v * 10) / 10
    if (p.e.modo === 'manual') enquadrar(p.f, { x: r1((p.e.x ?? 0) + mx / a.w * 100), y: r1((p.e.y ?? 0) + my / a.h * 100) }, p.gesto)
    else {
      const q = encaixe(p.e, d.w, d.h, a.w, a.h, a.fora), lim = (v: number) => Math.max(-100, Math.min(100, r1(v)))
      enquadrar(p.f, { x: q.ex > 0.1 ? lim((p.e.x ?? 0) + mx / (q.ex / 2) * 100) : 0, y: q.ey > 0.1 ? lim((p.e.y ?? 0) + my / (q.ey / 2) * 100) : 0 }, p.gesto)
    }
  }
  // ----- arte criada pela Strella a partir da descrição do autor -----
  const [ia, setIa] = useState<{ descricao: string; estilo: string; previa?: string; ilustracao?: boolean; ocupado?: boolean; erro?: string } | null>(null)
  const [motor, setMotor] = useState<Motor | null>(null)
  useEffect(() => { if (ia && !motor) void motorDe(config).then(setMotor) }, [!!ia])
  const emVoo = useRef(false)
  const saldo = creditos(sub).saldo
  const pedidoIa = ia ? `Ilustração para a capa de um livro de ficção, estilo ${ia.estilo.toLowerCase()}, em formato vertical: ${ia.descricao.trim().replace(/[.\s]+$/, '')}. Composição com espaço livre para o título; sem nenhum texto, letra, logotipo ou marca-d’água na imagem.` : ''
  async function gerarArte() {
    if (!ia || emVoo.current || ia.descricao.trim().length < 8) return
    if (saldo < 1) return setIa({ ...ia, erro: 'Você não tem créditos de imagem disponíveis. Nada foi enviado.' })
    emVoo.current = true
    setIa({ ...ia, ocupado: true, erro: '' })
    try {
      const r = await gerar(config, pedidoIa, true, undefined, undefined, { id: livro.id, titulo: livro.titulo })
      if (!r.gratis && !r.contado) setSub(s => consumirCredito(s)) // só desconta depois que a imagem chegou; com conta, quem desconta é o serviço
      setIa(a => a && { ...a, previa: r.dataUrl, ilustracao: r.ilustracao, ocupado: false })
    } catch (e) { setIa(a => a && { ...a, ocupado: false, erro: (e as Error).message + ' Nenhum crédito foi descontado.' }) } finally { emVoo.current = false }
  }
  async function usarArteIa() {
    if (!ia?.previa) return
    await trocarArte(ia.previa, 'arte gerada pela Strella.png', ia.previa.slice(5, ia.previa.indexOf(';')), false,
      // arte sem título: entra como ilustração de um modelo, nunca como "arte pronta de capista"
      { artePronta: 'nao', creditoArte: c.creditoArte || 'Imagem gerada por IA (Strella)' })
    setIa(null)
  }

  async function rodar(rotulo: string, fn: () => Promise<string>) {
    setMsg(`Gerando ${rotulo}…`)
    try { setMsg(await fn()) } catch (e) { setMsg(`Falha ao gerar ${rotulo}: ${(e as Error).message}`) }
  }
  const nome = arquivoSeguro(livro.titulo)
  const papel = PAPEIS.find(p => p.id === c.papel) ?? PAPEIS[0]
  const modo = c.artePronta !== 'nao' ? 'capista' : c.modelo === 'branco' ? 'branco' : 'modelo'
  const orelhas = c.formato === 'orelhas' || c.formato === 'sobrecapa', dura = c.formato === 'dura' || c.formato === 'sobrecapa'
  const prontaTudo = c.artePronta === 'tudo' && !!c.imagemId

  // ----- validação por destino -----
  const dimArte = arte && { w: arte.w, h: arte.h }
  const achados: Record<Destino, Achado[]> = { grafica: validar(livro, paginas, 'grafica', dimArte, notas), kdp: validar(livro, paginas, 'kdp', dimArte, notas), digital: validar(livro, paginas, 'digital', dimArte, notas) }
  const impede = (d: Destino) => achados[d].some(a => a.nivel === 'erro')

  // ----- versões e capa oficial -----
  const versoes = livro.capaVersoes ?? []
  const oficial = livro.capaOficial ?? {}
  const igual = (a: TCapa, b: TCapa) => JSON.stringify({ ...a, paginas: 0 }) === JSON.stringify({ ...capaDe({ ...livro, capa: b }), paginas: 0 })
  const pares = paginas + (paginas % 2)
  /** a versão que está na tela: mesmo desenho e mesma lombada */
  const atual = versoes.find(v => igual(c, v.capa) && v.paginas === pares)
  const vImpressa = versoes.find(v => v.id === oficial.impressa)
  const desatualizada = !!vImpressa && !!miolo && lombadaMm(vImpressa.paginas, vImpressa.capa.mmPorPagina) !== lombadaMm(miolo, vImpressa.capa.mmPorPagina)
  function guardar(rotulo: string, marcar?: 'impressa' | 'digital') {
    const id = uid()
    // a versão guarda o número de páginas com que foi salva: a lombada dela não muda mais sozinha
    const v: VersaoCapa = { id, nome: rotulo.trim() || `Versão ${versoes.length + 1}`, criadaEm: Date.now(), capa: { ...c, paginas: paginas + (paginas % 2) }, paginas: paginas + (paginas % 2), lombada: m.lombada }
    editarLivro(livro.id, l => { l.capaVersoes = [v, ...(l.capaVersoes ?? [])]; if (marcar) l.capaOficial = { ...l.capaOficial, [marcar]: id } })
    void contarNoFeed('capa', livroAgora(livro.id))
    setNomeVersao('')
  }
  async function abrirVersao(v: VersaoCapa, comMioloAtual = false) {
    const aviso = comMioloAtual
      ? `Abrir a capa oficial para revisão com o miolo atual? A lombada passa de ${u(v.lombada)} (${v.paginas} páginas) para ${u(medidasDe({ ...livro, capa: { ...v.capa, paginas: 0 } }, miolo ?? 0, 5).lombada)} (${miolo} páginas). A versão oficial continua guardada: ela só é trocada quando você aprovar a nova.`
      : `Abrir “${v.nome}” para edição? ${atual ? '' : 'A capa que está na tela ainda não foi guardada como versão e será substituída (dá para desfazer). '}As versões guardadas não mudam.`
    if (!(await confirmar(aviso, comMioloAtual ? 'Rever' : 'Abrir', false))) return
    artesDaCapa(c).forEach(descartarImagem)
    historia.mudar({ ...v.capa, paginas: comMioloAtual ? 0 : v.capa.paginas }, `versao ${++passo.current}`)
  }
  async function excluirVersao(v: VersaoCapa) {
    if (!(await confirmar(`Excluir a versão “${v.nome}”? ${v.id === oficial.impressa || v.id === oficial.digital ? 'Ela é a capa oficial: o livro fica sem oficial nesse formato. ' : ''}A capa que está na tela não muda.`))) return
    const resto = versoes.filter(x => x.id !== v.id)
    artesDaCapa(v.capa).forEach(descartarImagem)
    editarLivro(livro.id, l => {
      l.capaVersoes = resto
      const o = { ...l.capaOficial }
      if (o.impressa === v.id) delete o.impressa
      if (o.digital === v.id) delete o.digital
      l.capaOficial = o
    })
  }

  const texto = (id: string, p: Partial<TextoCapa>) => mudar({ textos: c.textos.map(t => (t.id === id ? { ...t, ...p } : t)) }, window.event?.type === 'input' ? `${id} ${Object.keys(p)}` : undefined)
  /** a maior letra que ainda deixa 1 mm até cada dobra da lombada */
  const letraNaLombada = (tam: number) => Math.min(tam, Math.max(2, Math.floor((m.lombada - 2) / 0.8 * 2) / 2))
  const levarPara = (t: TextoCapa, onde: TextoCapa['face']) => texto(t.id, onde === 'lombada' && !t.forma ? { face: onde, x: 50, tam: m.lombada >= LOMBADA_MINIMA ? letraNaLombada(t.tam) : t.tam } : { face: onde })
  /** uma combinação pronta traz as três cores; o degradê, quando existe, acompanha o fundo novo */
  const combinar = (fundo: string, mais: Partial<TCapa>) => mudar({ ...mais, fundo, ...(c.degrade ? { degrade: { ...c.degrade, cor: parDoFundo(fundo) } } : {}) })

  // ----- desfazer e refazer: os botões e o Ctrl+Z em qualquer ponto desta tela -----
  const voltar = (refazer: boolean) => { if (historia.voltar(refazer)) setMsg('') }
  const aoVoltar = useRef(voltar)
  aoVoltar.current = editavel && !em3d && !marca && !ia ? voltar : () => {}
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      const t = ev.key.toLowerCase()
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || (t !== 'z' && t !== 'y')) return
      // o título do livro, o nome da versão e as janelas não são da capa: ali o Ctrl+Z é o do próprio campo
      const el = document.activeElement
      if (el?.matches('input:not([type=range], [type=color], [type=checkbox], [type=radio]), textarea') && (!el.closest('.capa-controles') || el.hasAttribute('data-proprio'))) return
      if (document.querySelector('dialog[open], [role=dialog]')) return
      ev.preventDefault()
      aoVoltar.current(t === 'y' || ev.shiftKey)
    }
    window.addEventListener('keydown', tecla)
    return () => window.removeEventListener('keydown', tecla)
  }, [])
  const ordem = (i: number, d: number) => { const l = [...c.textos]; [l[i], l[i + d]] = [l[i + d], l[i]]; mudar({ textos: l }) }

  return (
    <div className="conteudo solto capa-tela">
      <div className="capa-controles">
        <h2>Capa</h2>
        {desatualizada && vImpressa && (
          <div className="aviso" role="status">
            <strong>Capa oficial desatualizada.</strong> “{vImpressa.nome}” foi aprovada com {vImpressa.paginas} páginas (lombada de {u(vImpressa.lombada)}); o miolo agora tem {miolo}. Nada foi alterado na capa aprovada.
            {editavel && <> <button className="link" onClick={() => void abrirVersao(vImpressa, true)}>Rever com o miolo atual</button></>}
          </div>
        )}
        <fieldset disabled={!editavel}>
          <section className="bloco">
            <h3>Como fazer a capa</h3>
            <div className="capa-modelos" role="radiogroup" aria-label="Modo de criação">
              <button role="radio" aria-checked={modo === 'modelo'} className={modo === 'modelo' ? 'ativo' : ''} onClick={() => mudar({ artePronta: 'nao', modelo: c.modelo === 'branco' ? 'classica' : c.modelo })}>A partir de um modelo</button>
              <button role="radio" aria-checked={modo === 'capista'} className={modo === 'capista' ? 'ativo' : ''} onClick={() => mudar({ artePronta: c.artePronta === 'nao' ? 'frente' : c.artePronta })}>Arte de capista</button>
              <button role="radio" aria-checked={modo === 'branco'} className={modo === 'branco' ? 'ativo' : ''} onClick={() => mudar({ artePronta: 'nao', modelo: 'branco' })}>Em branco</button>
            </div>
            <p className="dica">
              {modo === 'modelo' && 'O modelo escreve título, autor, lombada e contracapa. Você escolhe o estilo, as cores e, se quiser, uma ilustração de fundo.'}
              {modo === 'capista' && 'Use a arte pronta de um profissional. Ela entra como uma peça única, guardada sem alterações; o que você acrescentar aqui continua editável.'}
              {modo === 'branco' && 'A frente começa vazia: monte com a cor de fundo, uma imagem e textos livres. A lombada e a contracapa seguem os campos de texto.'}
            </p>
            <div className="capa-linha">
              <label className="cresce">Formato do livro impresso
                <select value={c.formato} onChange={e => mudar({ formato: e.target.value as TCapa['formato'] })}>{FORMATOS.map(f => <option key={f.id} value={f.id}>{f.nome}</option>)}</select>
              </label>
              <label>Medidas em
                <select value={c.unidade} onChange={e => mudar({ unidade: e.target.value as TCapa['unidade'] })}><option value="mm">mm</option><option value="cm">cm</option><option value="pol">polegadas</option><option value="px">pixels (300 dpi)</option></select>
              </label>
            </div>
            <p className="dica">A capa digital (e-book e lojas) usa sempre a frente, no tamanho da página: {u(pg.largura)} × {u(pg.altura)}.</p>
          </section>

          {modo === 'capista' && (
            <section className="bloco">
              <h3>O que a arte traz</h3>
              <label className="check"><input type="radio" name="pronta" checked={c.artePronta === 'frente'} onChange={() => mudar({ artePronta: 'frente' })} /> Só a frente, já com título e autor</label>
              <label className="check"><input type="radio" name="pronta" checked={c.artePronta === 'tudo'} onChange={() => mudar({ artePronta: 'tudo' })} /> A capa aberta inteira (contracapa, lombada e capa{orelhas ? ', com as orelhas' : ''})</label>
              <p className="dica">
                {c.artePronta === 'frente' ? 'O Entretramas monta a lombada e a contracapa em volta da arte, com as cores e os textos abaixo.' : `A arte ocupa a capa aberta toda, que neste formato mede ${u(larguraAberta(m))} × ${u(m.alt + m.sangria * 2)} com a sangria. Nenhum texto do modelo é escrito por cima.`}
                {' '}Se o capista entregou só uma ilustração, sem título, escolha “A partir de um modelo” e envie a ilustração em Arte.
              </p>
            </section>
          )}

          {!prontaTudo && (
            <section className="bloco">
              <h3>{modo === 'modelo' ? 'Modelo e cores' : 'Cores e fonte'}</h3>
              {modo === 'modelo' && (
                <>
                  <div className="capa-generos" aria-label="Modelos por gênero">{GENEROS.map(g => <button key={g.id} title={`Aplicar o ponto de partida de ${g.nome}: desenho, cores e fonte`} style={{ background: g.fundo, color: g.tinta, borderColor: g.destaque }} onClick={() => combinar(g.fundo, { modelo: g.modelo, tinta: g.tinta, destaque: g.destaque, fonte: g.fonte })}>{g.nome}</button>)}</div>
                  <p className="dica">Um gênero aplica desenho, cores e fonte de uma vez. Depois, mude o que quiser.</p>
                  <div className="capa-modelos">{MODELOS.map(mo => <button key={mo.id} className={c.modelo === mo.id ? 'ativo' : ''} aria-pressed={c.modelo === mo.id} onClick={() => mudar({ modelo: mo.id })}>{mo.nome}</button>)}</div>
                </>
              )}
              <div className="capa-paletas">{PALETAS.map(([f, t, d], i) => <button key={f + d} title={NOMES_PALETAS[i]} aria-label={`Usar a combinação ${NOMES_PALETAS[i]}`} style={{ background: `linear-gradient(135deg, ${f} 0 60%, ${d} 60% 80%, ${t} 80%)` }} onClick={() => combinar(f, { tinta: t, destaque: d })} />)}</div>
              <div className="capa-linha">
                <label>Fundo<input type="color" value={c.fundo} onChange={e => (c.degrade?.cor === parDoFundo(c.fundo) ? mudar({ fundo: e.target.value, degrade: { ...c.degrade, cor: parDoFundo(e.target.value) } }) : mudar({ fundo: e.target.value }))} /></label>
                <label>Texto<input type="color" value={c.tinta} onChange={e => mudar({ tinta: e.target.value })} /></label>
                <label>Destaque<input type="color" value={c.destaque} onChange={e => mudar({ destaque: e.target.value })} /></label>
                <label className="cresce">Fonte<select value={c.fonte} onChange={e => mudar({ fonte: e.target.value })}>{FONTES_CAPA.map(f => <option key={f}>{f}</option>)}</select></label>
              </div>
              <PainelFundo livro={livro} coberto={!!c.imagemId && !comJanela} mudar={mudar} />
              {modo === 'modelo' && <p className="dica">O título e o nome do autor vêm do topo da oficina.</p>}
            </section>
          )}

          <section className="bloco">
            <h3>Arte</h3>
            <div className="capa-linha">
              <button onClick={() => arquivo.current?.click()}>{c.imagemId ? 'Trocar o arquivo' : 'Enviar a arte'}</button>
              {livro.imagens.length > 0 && modo !== 'capista' && (
                <select value="" aria-label="Usar imagem da galeria" onChange={async e => { const d = await carregarImagem(e.target.value); if (d) await trocarArte(d, 'imagem do Universo', d.slice(5, d.indexOf(';'))) }}>
                  <option value="">Usar da galeria do livro…</option>
                  {livro.imagens.map(i => <option key={i.id} value={i.id}>{livro.fichas.find(f => f.id === i.fichaId)?.nome ?? 'Imagem'}{i.fase ? ` · ${i.fase}` : ''}</option>)}
                </select>
              )}
              {modo !== 'capista' && <button className="ia" onClick={() => setIa({ descricao: '', estilo: ESTILOS[1] })} title="A Strella cria uma ilustração a partir da sua descrição. Usa 1 crédito de imagem.">✦ Gerar com a Strella</button>}
              {c.imagemId && <button className="link perigo" onClick={async () => { if (await confirmar('Tirar a arte desta capa? As versões guardadas que usam a arte continuam com ela.', 'Tirar')) { descartarImagem(c.imagemId); mudar({ imagemId: undefined, arteNome: undefined, arteTipo: undefined, enquadre: undefined }) } }}>Remover</button>}
              <input ref={arquivo} type="file" accept=".png,.jpg,.jpeg,.webp,.svg,.tif,.tiff,.pdf,.psd,.ai,image/*" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { await trocarArte(await lerArte(f), f.name, f.type, true); setMsg('') } catch (er) { setMsg((er as Error).message) } }} />
            </div>
            {c.imagemId && arte && (
              <p className="dica">
                <strong>{c.arteNome || 'Arte'}</strong> · {arte.w.toLocaleString('pt-BR')} × {arte.h.toLocaleString('pt-BR')} px · {peso(arte.bytes)}. O arquivo está guardado como veio, sem redução nem nova compressão.{' '}
                <button className="link" onClick={async () => { const d = await carregarImagem(c.imagemId!); if (d) baixar(await (await fetch(d)).blob(), c.arteNome && /\.\w+$/.test(c.arteNome) ? c.arteNome : `${nome}_arte_original.${(c.arteTipo ?? 'image/png').split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg')}`) }}>Baixar o original</button>
              </p>
            )}
            {c.imagemId && c.artePronta === 'nao' && (
              <div className="capa-linha">
                <label className="cresce">Onde a arte aparece
                  <select value={c.imagemEm} onChange={e => mudar({ imagemEm: e.target.value as TCapa['imagemEm'] })}>
                    <option value="capa">Cobre a capa</option>
                    <option value="aberta">Cobre a capa aberta inteira</option>
                    {modo === 'modelo' && <option value="janela">Em uma janela, sobre a cor de fundo</option>}
                  </select>
                </label>
                {c.imagemEm !== 'janela' && <label className="cresce">Escurecer ({c.escurecer}%)<input type="range" min={0} max={85} step={5} value={c.escurecer} onChange={e => mudar({ escurecer: Number(e.target.value) })} /></label>}
              </div>
            )}
            {(c.imagemId || c.arteVerso || c.arteLombada) && !comJanela && (() => {
              const f = faceAtiva, e = enquadreDe(f), tem = f === 'frente' ? !!c.imagemId : !!extra(f), d = dimDe(f), a = areaDe(f)
              const q = tem && d ? encaixe(e, d.w, d.h, a.w, a.h, a.fora) : null
              const nomeFace = f === 'frente' ? (unica ? 'capa aberta' : 'capa') : f
              const pct = (v: number | undefined, padrao = 0) => Math.round(v ?? padrao)
              return (
                <div className="enquadre">
                  <h4>Enquadramento</h4>
                  {!unica && (
                    <div className="capa-modelos" role="tablist" aria-label="Face da capa">
                      {(['frente', 'contracapa', 'lombada'] as const).map(x => <button key={x} role="tab" aria-selected={f === x} className={f === x ? 'ativo' : ''} onClick={() => setFace(x)}>{x === 'frente' ? 'Capa' : x === 'contracapa' ? 'Contracapa' : 'Lombada'}</button>)}
                    </div>
                  )}
                  {f !== 'frente' && (
                    <div className="capa-linha">
                      <button onClick={() => arquivoExtra.current?.click()}>{tem ? 'Trocar a imagem' : `Enviar imagem da ${f}`}</button>
                      {tem && <button className="link perigo" onClick={() => { descartarImagem(extra(f)?.imagemId); mudar({ [f === 'contracapa' ? 'arteVerso' : 'arteLombada']: undefined }) }}>Remover</button>}
                      <input ref={arquivoExtra} type="file" accept=".png,.jpg,.jpeg,.webp,.svg,image/*" hidden onChange={async ev => { const arq = ev.target.files?.[0]; ev.target.value = ''; if (!arq) return; try { await enviarExtra(f, arq); setMsg('') } catch (er) { setMsg((er as Error).message) } }} />
                    </div>
                  )}
                  {f !== 'frente' && !tem && <p className="dica">Opcional: uma imagem só para a {f}, com enquadramento próprio. Sem ela, a {f} usa a cor de fundo{f === 'contracapa' ? ' e os textos' : ', o título e o autor'}.</p>}
                  {tem && (
                    <>
                      <div className="capa-modelos" role="radiogroup" aria-label={`Modo de enquadramento da ${nomeFace}`}>
                        {([['ajustar', 'Ajustar'], ['preencher', 'Preencher'], ['manual', 'Manual']] as const).map(([v, r]) => <button key={v} role="radio" aria-checked={e.modo === v} className={e.modo === v ? 'ativo' : ''} onClick={() => trocarModo(f, v)}>{r}</button>)}
                      </div>
                      <p className="dica">
                        {e.modo === 'ajustar' && 'A imagem aparece inteira, centralizada e sem distorção. Nada é cortado; o que sobrar da área fica na cor escolhida abaixo.'}
                        {e.modo === 'preencher' && `A imagem cobre a ${nomeFace} toda, sem distorção. ${q && (q.ex > 0.5 || q.ey > 0.5) ? 'O que não cabe é cortado: arraste a imagem na prévia para escolher a parte que fica.' : 'Nesta proporção, nada é cortado.'}`}
                        {e.modo === 'manual' && 'Você controla o tamanho, a posição e o giro. Arraste a imagem na prévia para movê-la.'}
                        {f === 'frente' && !c.enquadre && ' Esta capa ainda usa o encaixe de antes; ele só muda quando você escolher um modo.'}
                      </p>
                      {e.modo === 'preencher' && q && (q.ex > 0.5 || q.ey > 0.5) && (
                        <div className="capa-linha">
                          {q.ex > 0.5 && <label className="cresce">Horizontal ({pct(e.x)})<input type="range" min={-100} max={100} value={e.x ?? 0} onChange={ev => enquadrar(f, { x: Number(ev.target.value) })} /></label>}
                          {q.ey > 0.5 && <label className="cresce">Vertical ({pct(e.y)})<input type="range" min={-100} max={100} value={e.y ?? 0} onChange={ev => enquadrar(f, { y: Number(ev.target.value) })} /></label>}
                        </div>
                      )}
                      {e.modo === 'manual' && (
                        <>
                          <div className="capa-linha">
                            <label className="cresce">{e.travar === false ? 'Largura' : 'Tamanho'} ({Math.round((e.escala ?? 1) * 100)}%)<input type="range" min={10} max={400} value={Math.round((e.escala ?? 1) * 100)} onChange={ev => enquadrar(f, { escala: Number(ev.target.value) / 100 })} /></label>
                            {e.travar === false && <label className="cresce">Altura ({Math.round((e.escalaY ?? e.escala ?? 1) * 100)}%)<input type="range" min={10} max={400} value={Math.round((e.escalaY ?? e.escala ?? 1) * 100)} onChange={ev => enquadrar(f, { escalaY: Number(ev.target.value) / 100 })} /></label>}
                          </div>
                          <div className="capa-linha">
                            <label className="cresce">Horizontal ({pct(e.x)}%)<input type="range" min={-100} max={100} value={e.x ?? 0} onChange={ev => enquadrar(f, { x: Number(ev.target.value) })} /></label>
                            <label className="cresce">Vertical ({pct(e.y)}%)<input type="range" min={-100} max={100} value={e.y ?? 0} onChange={ev => enquadrar(f, { y: Number(ev.target.value) })} /></label>
                          </div>
                          <div className="capa-linha">
                            <label className="cresce">Giro ({pct(e.giro)}°)<input type="range" min={-180} max={180} value={e.giro ?? 0} onChange={ev => enquadrar(f, { giro: Number(ev.target.value) })} /></label>
                            <button onClick={() => enquadrar(f, { x: 0, y: 0 })} title="Leva a imagem de volta ao centro da área">Centralizar</button>
                          </div>
                          <label className="check" title="Travada, a imagem aumenta e diminui sem deformar"><input type="checkbox" checked={e.travar !== false} onChange={ev => enquadrar(f, ev.target.checked ? { travar: true, escalaY: undefined } : { travar: false, escalaY: e.escala ?? 1 })} /> Manter a proporção da imagem</label>
                          {e.travar === false && <p className="dica">Com a proporção destravada, a imagem pode ficar esticada ou achatada.</p>}
                        </>
                      )}
                      <div className="capa-linha">
                        {e.modo !== 'preencher' && <label title="Cor das áreas que a imagem não cobre">Cor das sobras<input type="color" value={e.cor ?? c.fundo} onChange={ev => enquadrar(f, { cor: ev.target.value })} /></label>}
                        {e.modo !== 'preencher' && e.cor && <button className="link" onClick={() => enquadrar(f, { cor: undefined })}>Usar o fundo da capa</button>}
                        {f !== 'frente' && <label className="cresce">Escurecer ({extra(f)?.escurecer ?? 0}%)<input type="range" min={0} max={85} step={5} value={extra(f)?.escurecer ?? 0} onChange={ev => mudar({ [f === 'contracapa' ? 'arteVerso' : 'arteLombada']: { ...extra(f)!, escurecer: Number(ev.target.value) } })} /></label>}
                      </div>
                      {q && d && <p className="dica">Nesta escala a imagem fica com {Math.round(25.4 / Math.max(q.kx, q.ky))} dpi{Math.round(25.4 / Math.max(q.kx, q.ky)) < 250 ? ' (para imprimir, o ideal é 300)' : ''}. O arquivo original não é alterado: o enquadramento é só a forma de desenhá-lo, na prévia e em todos os arquivos exportados.</p>}
                    </>
                  )}
                  <div className="capa-linha">
                    {tem && <button disabled={e.modo === 'ajustar' && !e.cor} onClick={() => { if (f === 'frente') mudar({ enquadre: { modo: 'ajustar' } }); else mudar({ [f === 'contracapa' ? 'arteVerso' : 'arteLombada']: { ...extra(f)!, enquadre: { modo: 'ajustar' } } }) }} title="Volta ao enquadramento inicial (a imagem inteira, centralizada), sem enviar o arquivo de novo">Restaurar imagem</button>}
                  </div>
                </div>
              )
            })()}
            {c.imagemId && (
              <>
                <div className="capa-linha">
                  <label className="cresce">Crédito da arte<input value={c.creditoArte} placeholder="Quem fez a capa ou a ilustração" onChange={e => mudar({ creditoArte: e.target.value })} /></label>
                  <label className="cresce">Licença de uso<input value={c.licencaArte} placeholder="Ex.: uso exclusivo, contrato de 03/2026" onChange={e => mudar({ licencaArte: e.target.value })} /></label>
                </div>
                {!prontaTudo && <label className="check"><input type="checkbox" checked={c.creditoNaCapa} onChange={e => mudar({ creditoNaCapa: e.target.checked })} /> Imprimir o crédito na contracapa (“Capa: {c.creditoArte.trim() || 'nome'}”)</label>}
                <p className="dica">O crédito e a licença ficam registrados com o livro e vão junto no backup. As permissões de uso da arte e das fontes são responsabilidade de quem publica.</p>
              </>
            )}
            {!c.imagemId && <p className="dica">{modo === 'capista' ? 'Envie a arte em PNG, JPG, WebP ou SVG. Para imprimir, peça o arquivo em 300 dpi no tamanho final, já com a sangria.' : 'Sem imagem, a capa usa só a cor de fundo e a tipografia. Envie uma foto ou ilustração, ou aproveite uma imagem criada no Universo.'}</p>}
          </section>

          <section className="bloco">
            <h3>Textos</h3>
            {prontaTudo && <p className="dica">A arte pronta já traz os textos da capa aberta. Os campos abaixo ficam guardados com o livro, mas não são escritos por cima dela.</p>}
            {c.artePronta === 'nao' && modo === 'modelo' && <label>Subtítulo<input value={c.subtitulo} placeholder="Opcional" onChange={e => mudar({ subtitulo: e.target.value })} /></label>}
            <label>Texto da contracapa<textarea rows={6} value={c.sinopse} placeholder="A sinopse que convida à leitura." onChange={e => mudar({ sinopse: e.target.value })} /></label>
            <label>Sobre o autor<textarea rows={3} value={c.sobre} placeholder="Opcional: duas ou três linhas." onChange={e => mudar({ sobre: e.target.value })} /></label>
            {portal.bio.trim() && !c.sobre.trim() && <button className="link" onClick={() => mudar({ sobre: portal.bio.trim() })}>Usar o texto do meu perfil no Portal</button>}
            {!prontaTudo && <label className="check" title="Desligue para montar a lombada inteira com os textos e formas das Camadas"><input type="checkbox" checked={!c.lombadaLivre} onChange={e => mudar({ lombadaLivre: e.target.checked ? undefined : true })} /> Escrever o autor, o título e a editora na lombada</label>}
            {orelhas && (
              <>
                <label>Orelha da frente<textarea rows={4} value={c.orelhaFrente} placeholder="Costuma trazer um trecho do livro ou a continuação da sinopse." onChange={e => mudar({ orelhaFrente: e.target.value })} /></label>
                <label>Orelha de trás<textarea rows={4} value={c.orelhaTras} placeholder="Costuma trazer a biografia do autor." onChange={e => mudar({ orelhaTras: e.target.value })} /></label>
              </>
            )}
            <div className="capa-linha">
              <label className="cresce">Editora ou selo<input value={c.editora} placeholder="Opcional" onChange={e => mudar({ editora: e.target.value })} /></label>
              <label className="cresce">ISBN<input value={c.isbn} placeholder="978-65-00-00000-0" inputMode="numeric" onChange={e => mudar({ isbn: e.target.value.replace(/[^0-9Xx-]/g, '').slice(0, 17) })} /></label>
            </div>
            <label className="check"><input type="checkbox" checked={c.barras} onChange={e => mudar({ barras: e.target.checked })} /> Reservar na contracapa a área branca do código de barras (o ISBN é escrito acima dela)</label>
          </section>

          <section className="bloco">
            <h3>Camadas: textos e formas</h3>
            <p className="dica">O que você acrescenta por cima do modelo ou da arte: uma chamada, um selo, “Livro 2”, uma faixa atrás do título. A de baixo na lista fica por cima no desenho.</p>
            {c.textos.map((t, i) => (
              <div key={t.id} className="capa-texto">
                <div className="capa-linha capa-camada">
                  <strong>{t.forma ? (t.forma === 'elipse' ? 'Elipse' : 'Retângulo') : 'Texto'}</strong>
                  <button className="icone" disabled={!i} aria-label="Levar para trás" title="Levar para trás" onClick={() => ordem(i, -1)}>↑</button>
                  <button className="icone" disabled={i === c.textos.length - 1} aria-label="Trazer para a frente" title="Trazer para a frente" onClick={() => ordem(i, 1)}>↓</button>
                  <button className="link" onClick={() => mudar({ textos: [...c.textos.slice(0, i + 1), { ...t, id: uid(), x: t.face === 'lombada' ? t.x : Math.min(100, t.x + 4), y: Math.min(100, t.y + (t.face === 'lombada' ? 12 : 4)) }, ...c.textos.slice(i + 1)] })}>Duplicar</button>
                </div>
                {t.forma
                  ? <div className="capa-linha"><label className="cresce">Largura ({t.larg ?? 40}%)<input type="range" min={2} max={100} value={t.larg ?? 40} onChange={e => texto(t.id, { larg: Number(e.target.value) })} /></label><label className="cresce">Altura ({t.alt ?? 10}%)<input type="range" min={1} max={100} value={t.alt ?? 10} onChange={e => texto(t.id, { alt: Number(e.target.value) })} /></label></div>
                  : <textarea rows={2} value={t.texto} aria-label="Texto livre" placeholder="Escreva o texto" onChange={e => texto(t.id, { texto: e.target.value })} />}
                <div className="capa-linha">
                  <label>Onde<select value={t.face} onChange={e => levarPara(t, e.target.value as TextoCapa['face'])}><option value="frente">Capa</option><option value="contracapa">Contracapa</option><option value="lombada">Lombada</option></select></label>
                  <label className="cresce">Horizontal ({t.x}%)<input type="range" min={0} max={100} value={t.x} onChange={e => texto(t.id, { x: Number(e.target.value) })} /></label>
                  <label className="cresce">Vertical ({t.y}%)<input type="range" min={0} max={100} value={t.y} onChange={e => texto(t.id, { y: Number(e.target.value) })} /></label>
                </div>
                {t.face === 'lombada' && !t.forma && <label className="check" title="Bom para um número de volume ou um símbolo"><input type="checkbox" checked={!!t.horizontal} onChange={e => texto(t.id, { horizontal: e.target.checked || undefined })} /> Escrever de lado a lado, sem deitar o texto</label>}
                <div className="capa-linha">
                  {!t.forma && <label>Letra (mm)<input type="number" min={2} max={60} step={0.5} value={t.tam} onChange={e => texto(t.id, { tam: Math.min(60, Math.max(2, Number(e.target.value) || 5)) })} /></label>}
                  <label>Cor<input type="color" value={t.cor} onChange={e => texto(t.id, { cor: e.target.value })} /></label>
                  {!t.forma && <button className={t.negrito ? 'ativo' : ''} aria-pressed={t.negrito} aria-label="Negrito" onClick={() => texto(t.id, { negrito: !t.negrito })}><b>N</b></button>}
                  {!t.forma && <button className={t.italico ? 'ativo' : ''} aria-pressed={t.italico} aria-label="Itálico" onClick={() => texto(t.id, { italico: !t.italico })}><i>I</i></button>}
                  {!t.forma && <label className="cresce">Fonte<select value={t.fonte ?? ''} onChange={e => texto(t.id, { fonte: e.target.value || undefined })}><option value="">A da capa</option>{FONTES_CAPA.map(f => <option key={f}>{f}</option>)}</select></label>}
                </div>
                {t.forma && <CamposDegrade de={t.cor} valor={t.degrade} rotulo="Cor da forma" mudar={(d, de) => texto(t.id, { degrade: d, ...(de ? { cor: de } : {}) })} />}
                <details className="capa-efeitos" open={!!(t.giro || t.sombra || t.contornoMm || (t.opacidade ?? 100) < 100)}>
                  <summary>Efeitos</summary>
                  <div className="capa-linha">
                    <label className="cresce">Giro ({t.giro ?? 0}°)<input type="range" min={-90} max={90} value={t.giro ?? 0} onChange={e => texto(t.id, { giro: Number(e.target.value) || undefined })} /></label>
                    <label className="cresce">Opacidade ({t.opacidade ?? 100}%)<input type="range" min={10} max={100} step={5} value={t.opacidade ?? 100} onChange={e => texto(t.id, { opacidade: Number(e.target.value) })} /></label>
                  </div>
                  <div className="capa-linha">
                    <label className="check"><input type="checkbox" checked={!!t.sombra} onChange={e => texto(t.id, { sombra: e.target.checked || undefined })} /> Sombra</label>
                    <label>Contorno (mm)<input type="number" min={0} max={3} step={0.1} value={t.contornoMm ?? 0} onChange={e => texto(t.id, { contornoMm: Math.min(3, Math.max(0, Number(e.target.value) || 0)), contorno: t.contorno ?? '#000000' })} /></label>
                    <label>Cor do contorno<input type="color" value={t.contorno ?? '#000000'} onChange={e => texto(t.id, { contorno: e.target.value })} /></label>
                  </div>
                </details>
                <p><button className="link perigo" onClick={() => mudar({ textos: c.textos.filter(x => x.id !== t.id) })}>Remover</button></p>
              </div>
            ))}
            <div className="capa-linha">
              <button onClick={() => mudar({ textos: [...c.textos, { id: uid(), texto: '', face: 'frente', x: 50, y: 50, tam: 6, cor: c.tinta, negrito: false, italico: false }] })}>+ Texto</button>
              <button onClick={() => mudar({ textos: [...c.textos, { id: uid(), texto: '', face: 'lombada', x: 50, y: c.lombadaLivre ? 50 : 82, tam: letraNaLombada(5), cor: c.tinta, negrito: false, italico: false }] })} title="Um texto que acompanha a lombada: “Livro 2”, o nome da série, um subtítulo">+ Texto na lombada</button>
              <button onClick={() => mudar({ textos: [...c.textos, { id: uid(), forma: 'retangulo', larg: 100, alt: 12, texto: '', face: 'frente', x: 50, y: 50, tam: 6, cor: c.destaque, negrito: false, italico: false }] })} title="Uma faixa ou um bloco de cor; coloque-o antes do texto na lista para ficar atrás dele">+ Retângulo</button>
              <button onClick={() => mudar({ textos: [...c.textos, { id: uid(), forma: 'elipse', larg: 28, alt: 18, texto: '', face: 'frente', x: 78, y: 16, tam: 6, cor: c.destaque, negrito: false, italico: false }] })} title="Um selo redondo ou oval">+ Elipse</button>
            </div>
          </section>

          <section className="bloco">
            <h3>Formato e lombada</h3>
            <div className="capa-linha">
              <label className="cresce">Papel do miolo
                <select value={c.papel} onChange={e => { const p = PAPEIS.find(x => x.id === e.target.value)!; mudar({ papel: p.id, mmPorPagina: p.id === 'outro' ? c.mmPorPagina : p.mm }) }}>{PAPEIS.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
              </label>
              <label>mm por página<input type="number" step={0.0005} min={0.03} max={0.2} value={c.mmPorPagina} disabled={c.papel !== 'outro'} onChange={e => mudar({ mmPorPagina: Math.min(0.2, Math.max(0.03, Number(e.target.value) || papel.mm)) })} /></label>
              <label>Páginas<input type="number" min={0} step={2} value={c.paginas || ''} placeholder={miolo ? String(miolo) : '…'} onChange={e => mudar({ paginas: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
            </div>
            {(orelhas || dura) && (
              <div className="capa-linha">
                {orelhas && <label>Largura de cada orelha (mm)<input type="number" min={40} max={pg.largura} step={1} value={c.orelhaMm} onChange={e => mudar({ orelhaMm: Math.min(pg.largura, Math.max(40, Number(e.target.value) || 80)) })} /></label>}
                {dura && <label title="Quanto o cartão da capa passa do miolo em cada borda">Sobra do cartão (mm)<input type="number" min={0} max={10} step={0.5} value={c.duraFolga} onChange={e => mudar({ duraFolga: Math.min(10, Math.max(0, Number(e.target.value) || 0)) })} /></label>}
                {dura && <label title="Espessura dos dois cartões, somada à lombada do miolo">Acréscimo na lombada (mm)<input type="number" min={0} max={12} step={0.5} value={c.duraLombada} onChange={e => mudar({ duraLombada: Math.min(12, Math.max(0, Number(e.target.value) || 0)) })} /></label>}
                {c.formato === 'dura' && <label title="Papel que dobra para dentro do cartão; ocupa o lugar da sangria">Virada (mm)<input type="number" min={10} max={25} step={1} value={c.duraVirada} onChange={e => mudar({ duraVirada: Math.min(25, Math.max(10, Number(e.target.value) || 15)) })} /></label>}
              </div>
            )}
            <div className="capa-linha">
              <label title="Distância mínima entre textos e o corte ou as dobras">Área segura (mm)<input type="number" min={3} max={15} step={0.5} value={c.seguranca} onChange={e => mudar({ seguranca: Math.min(15, Math.max(3, Number(e.target.value) || 5)) })} /></label>
            </div>
            <p className="capa-conta"><strong>Lombada: {u(m.lombada)}</strong> · {paginas + (paginas % 2)} páginas × {num(c.mmPorPagina, 4)} mm{dura && ` + ${num(c.duraLombada)} mm dos cartões`}{paginas % 2 === 1 && ' (o total é arredondado para número par: cada folha tem duas páginas)'}</p>
            <p className="dica">
              {c.paginas ? `Você informou ${c.paginas} páginas${miolo ? ` (o miolo diagramado aqui tem ${miolo})` : ''}; deixe o campo vazio para acompanhar o miolo.` : miolo ? `O miolo diagramado tem ${miolo} ${miolo === 1 ? 'página' : 'páginas'}; a capa em edição acompanha o texto conforme ele cresce. Uma versão guardada não muda.` : 'Contando as páginas do miolo…'}
              {' '}Capa aberta: {u(larguraAberta({ ...m, sangria: 0 }))} × {u(m.alt)}, sem contar a {c.formato === 'dura' ? 'virada' : 'sangria'}.
            </p>
            <p className="dica">A espessura do papel{dura ? ' e as medidas da capa dura são valores' : ' é um valor'} de referência: cada gráfica tem a sua regra. Antes de imprimir, confirme a lombada com a gráfica ou use o gabarito dela.</p>
          </section>

          <section className="bloco">
            <h3>Versões e capa oficial</h3>
            <p className="dica">A capa em edição é salva sozinha. Guarde uma versão quando chegar a um resultado de que gosta, e marque qual é a oficial de cada formato: a oficial só muda quando você decide.</p>
            <p className="dica" role="status">{atual ? <>Na tela: <strong>{atual.nome}</strong>, sem alterações.</> : versoes.length ? 'Na tela: uma capa diferente das versões guardadas.' : 'Nenhuma versão guardada ainda.'}</p>
            <div className="capa-linha">
              <label className="cresce">Nome da versão<input data-proprio value={nomeVersao} placeholder={`Versão ${versoes.length + 1}`} maxLength={60} onChange={e => setNomeVersao(e.target.value)} /></label>
              <button onClick={() => guardar(nomeVersao)}>Guardar versão</button>
              <button className="primario" disabled={!paginas} title="Guarda esta capa como versão e a define como a oficial do livro impresso" onClick={() => guardar(nomeVersao || 'Capa aprovada', 'impressa')}>Guardar e aprovar</button>
            </div>
            {versoes.length > 0 && (
              <ul className="capa-versoes">
                {versoes.map(v => (
                  <li key={v.id}>
                    <div>
                      <strong>{v.nome}</strong>
                      {v.id === oficial.impressa && <span className="etiqueta manuscrito">Oficial impressa</span>}
                      {v.id === oficial.digital && <span className="etiqueta autor">Oficial digital</span>}
                      <small>{quando(v.criadaEm)} · {FORMATOS.find(f => f.id === v.capa.formato)?.nome ?? 'Capa comum'} · {v.paginas} páginas, lombada de {u(v.lombada)}</small>
                    </div>
                    <div className="acoes">
                      <button className="link" disabled={v === atual} onClick={() => void abrirVersao(v)}>Abrir</button>
                      <button className="link" onClick={() => editarLivro(livro.id, l => { l.capaVersoes = [{ ...v, id: uid(), nome: `Cópia de ${v.nome}`.slice(0, 60), criadaEm: Date.now(), capa: { ...v.capa } }, ...(l.capaVersoes ?? [])] })}>Duplicar</button>
                      <button className="link" disabled={v.id === oficial.impressa} onClick={() => editarLivro(livro.id, l => { l.capaOficial = { ...l.capaOficial, impressa: v.id } })}>Oficial impressa</button>
                      <button className="link" disabled={v.id === oficial.digital} onClick={() => editarLivro(livro.id, l => { l.capaOficial = { ...l.capaOficial, digital: v.id } })}>Oficial digital</button>
                      <button className="link perigo" onClick={() => void excluirVersao(v)}>Excluir</button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </fieldset>
      </div>

      <div className="capa-previa">
        <div className="capa-barra">
          <div className="capa-modelos">
            <button className={vista === 'aberta' ? 'ativo' : ''} aria-pressed={vista === 'aberta'} onClick={() => setVista('aberta')}>Capa aberta</button>
            <button className={vista === 'frente' ? 'ativo' : ''} aria-pressed={vista === 'frente'} onClick={() => setVista('frente')}>Só a capa</button>
            <button className={vista === 'loja' ? 'ativo' : ''} aria-pressed={vista === 'loja'} onClick={() => setVista('loja')} title="Como a capa aparece pequena, nas lojas e no leitor digital">Miniatura</button>
            <button disabled={!paginas} onClick={() => setEm3d(true)} title="Ver o livro fechado, com capa, lombada e contracapa">Ver em 3D</button>
            <button onClick={() => setMarca(true)} title="Criar um marca-página com as cores, a fonte e a arte desta capa">Marca-página</button>
          </div>
          {vista !== 'loja' && <label className="check" title="Linhas de corte, dobra e área segura. Aparecem só nesta prévia: nenhum arquivo exportado leva as guias."><input type="checkbox" checked={guias} onChange={e => setGuias(e.target.checked)} /> Guias</label>}
          {vista === 'frente' && guias && <span className="dica"><i className="guia segura" /> área segura</span>}
          {vista === 'aberta' && guias && <span className="dica"><i className="guia corte" /> {c.formato === 'dura' ? 'borda do cartão' : 'corte'} <i className="guia dobra" /> dobras <i className="guia segura" /> área segura · a faixa de fora é a {c.formato === 'dura' ? 'virada' : 'sangria'}</span>}
        </div>
        {editavel && (
          <div className="capa-desfazer" role="group" aria-label="Desfazer e refazer">
            <button aria-label="Desfazer" disabled={!historia.podeDesfazer} onClick={() => voltar(false)} title="Desfazer a última mudança da capa (Ctrl+Z)">↶ <span>Desfazer</span></button>
            <button aria-label="Refazer" disabled={!historia.podeRefazer} onClick={() => voltar(true)} title="Refazer o que foi desfeito (Ctrl+Y)">↷ <span>Refazer</span></button>
          </div>
        )}
        {!previa ? <p className="dica">Desenhando a capa…</p>
          : vista === 'loja' ? (
            <div className="capa-loja">
              {[220, 120, 64].map(w => <figure key={w}><img src={previa} width={w} alt="" /><figcaption>{w} px</figcaption></figure>)}
              <p className="dica">Nas lojas a capa aparece assim, pequena. O título precisa continuar legível no tamanho do meio.</p>
            </div>
          ) : <img className={'capa-img ' + vista + (editavel && !comJanela && (c.imagemId || c.arteVerso || c.arteLombada) ? ' movel' : '')} draggable={false} onPointerDown={pegar} onPointerMove={arrastar} onPointerUp={() => { pega.current = null }} onPointerCancel={() => { pega.current = null }} src={previa} alt={vista === 'aberta' ? 'Prévia da capa aberta, com as guias de corte, dobra e área segura' : 'Prévia da capa'} />}
        {msg && <div className="aviso" role="status">{msg}</div>}
        {em3d && <Livro3D livro={livro} paginas={paginas} onClose={() => setEm3d(false)} />}
        {marca && <MarcaPaginaTela livro={livro} editavel={editavel} onClose={() => setMarca(false)} />}
        {ia && (
          <Modal titulo="Gerar a arte da capa com a Strella" onClose={() => !ia.ocupado && setIa(null)} largo>
            {ia.previa ? (
              <div className="capa-ia">
                <img src={ia.previa} alt="Arte gerada" />
                <div>
                  {ia.ilustracao && <p className="dica">Esta é uma ilustração desenhada pela Strella, e não gastou crédito. Imagens realistas dependem de o serviço de IA ter cota de geração de imagens.</p>}
                  <p className="dica">A imagem entra como arte da capa, por baixo do título e do autor do modelo. O crédito “Imagem gerada por IA” fica registrado na capa; você decide se ele é impresso.</p>
                  <div className="rodape"><button onClick={() => setIa({ ...ia, previa: undefined })}>Tentar de novo</button><button className="primario" onClick={usarArteIa}>Usar como arte da capa</button></div>
                </div>
              </div>
            ) : (
              <>
                <label>Descreva a imagem<textarea rows={4} autoFocus value={ia.descricao} placeholder="Ex.: um farol em um penhasco à noite, mar revolto, luz dourada cortando a neblina" onChange={e => setIa({ ...ia, descricao: e.target.value })} /></label>
                <label>Estilo<select value={ia.estilo} onChange={e => setIa({ ...ia, estilo: e.target.value })}>{ESTILOS.map(s => <option key={s}>{s}</option>)}</select></label>
                {motor === 'demo'
                  ? <div className="aviso">A arte da capa é criada pela Strella, que não está disponível agora. Nada será enviado.</div>
                  : <p className="dica">Só o texto abaixo é enviado ao serviço de IA; nada do manuscrito vai junto. Custa 1 crédito de imagem (você tem {saldo}), descontado apenas se a imagem chegar.</p>}
                {ia.descricao.trim().length >= 8 && motor !== 'demo' && <p className="capa-ia-pedido"><q>{pedidoIa}</q></p>}
                {ia.erro && <div className="aviso">{ia.erro}</div>}
                {ia.ocupado && <Progresso rotulo="Criando a arte da capa" estimativa={60} />}
                <div className="rodape"><button onClick={() => setIa(null)} disabled={ia.ocupado}>Cancelar</button><button className="primario" disabled={ia.ocupado || motor === 'demo' || !motor || ia.descricao.trim().length < 8 || saldo < 1} onClick={gerarArte}>{ia.ocupado ? 'Gerando…' : 'Gerar (1 crédito)'}</button></div>
              </>
            )}
          </Modal>
        )}

        <section className="capa-validacao" aria-label="Conferência antes de exportar">
          <h3>Conferência</h3>
          {(Object.keys(achados) as Destino[]).map(d => (
            <details key={d} open={achados[d].length > 0 && (impede(d) || d !== 'kdp')}>
              <summary><strong>{ROTULO_DESTINO[d]}</strong> · {impede(d) ? <span className="perigo">{achados[d].filter(a => a.nivel === 'erro').length} impedimento(s)</span> : achados[d].length ? `${achados[d].length} alerta(s), pode exportar` : 'tudo certo'}</summary>
              {achados[d].map((a, i) => <div key={i} className={'achado ' + a.nivel}><strong>{a.nivel === 'erro' ? 'Impede a exportação' : 'Alerta'} · {a.onde}</strong><span>{a.texto}</span><em>{a.correcao}</em></div>)}
            </details>
          ))}
        </section>

        <div className="capa-saidas">
          <button className="primario" disabled={!editavel || impede('grafica')} title={impede('grafica') ? 'Resolva os impedimentos da conferência para gráfica' : undefined} onClick={() => rodar('a capa para gráfica', async () => { const r = await capaPdf(livro, paginas, 'grafica', pdfx); baixar(r.blob, `${nome}_capa_grafica.pdf`); return `Capa para gráfica gerada: ${u(r.largura)} × ${u(r.altura)} com ${c.formato === 'dura' ? 'a virada' : 'a sangria'}, lombada de ${u(r.m.lombada)}, 300 dpi, com marcas de corte e dobra${pdfx ? ', preparada no padrão PDF/X-4 para papel revestido' : ''}.` })}>PDF para gráfica</button>
          <label className="check" title="Prepara o PDF para gráfica no padrão PDF/X-4: perfil de impressão para papel revestido (couché, cartão), caixas de corte e de sangria e a arte marcada como sRGB. Peça à gráfica para conferir no preflight dela."><input type="checkbox" checked={pdfx} onChange={e => setPdfx(e.target.checked)} /> Padrão PDF/X-4</label>
          <button disabled={!editavel || impede('kdp')} title={impede('kdp') ? 'Resolva os impedimentos da conferência para a Amazon KDP' : undefined} onClick={() => rodar('a capa para o KDP', async () => { const r = await capaPdf(livro, paginas, 'kdp'); baixar(r.blob, `${nome}_capa_kdp.pdf`); return `Capa para o KDP gerada: ${u(r.largura)} × ${u(r.altura)}, lombada de ${u(r.m.lombada)}.` })}>PDF para Amazon KDP</button>
          <button disabled={!editavel || impede('grafica')} title="Capa aberta em imagem TIFF de 300 dpi, com a sangria e sem marcas de corte, para a gráfica ou o capista que não quer PDF" onClick={() => rodar('a capa em TIFF', async () => { const r = await capaTiff(livro, paginas); baixar(r.blob, `${nome}_capa_aberta.tif`); return `Capa aberta gerada em TIFF: ${u(r.largura)} × ${u(r.altura)} com ${c.formato === 'dura' ? 'a virada' : 'a sangria'}, ${r.px[0]} × ${r.px[1]} px a 300 dpi, RGB, sem marcas.` })}>TIFF para gráfica</button>
          <button disabled={!editavel || impede('grafica')} title="Capa aberta em desenho vetorial, com a sangria e sem marcas de corte: textos e formas continuam editáveis no Illustrator, no Inkscape ou no Affinity" onClick={() => rodar('a capa em SVG', async () => { const r = await capaSvg(livro, paginas); baixar(r.blob, `${nome}_capa_aberta.svg`); return `Capa aberta gerada em SVG vetorial: ${u(r.largura)} × ${u(r.altura)} com ${c.formato === 'dura' ? 'a virada' : 'a sangria'}, ${r.textos} ${r.textos === 1 ? 'texto editável' : 'textos editáveis'}${r.imagens ? ' e a arte como imagem' : ''}. Para editar em um programa de desenho, tenha instaladas as fontes: ${r.fontes.join(', ')}.` })}>SVG vetorial</button>
          <button disabled={!editavel || impede('digital')} onClick={() => rodar('a capa do e-book', async () => { baixar(await capaJpeg(livro), `${nome}_capa.jpg`); return 'Capa digital gerada (JPEG, 1.600 px de largura).' })}>Capa digital (JPEG)</button>
          <button disabled={!editavel || impede('digital')} onClick={() => rodar('a capa em PNG', async () => { baixar(await capaPng(livro), `${nome}_capa.png`); return 'Capa digital gerada (PNG, 2.560 px no lado maior).' })}>Capa digital (PNG)</button>
          <button disabled={!editavel || impede('grafica')} title="Capa, contracapa, lombada e orelhas em arquivos separados, sem sangria nem guias" onClick={() => rodar('as partes da capa', async () => { baixar(await capaPartes(livro, paginas), `${nome}_capa_partes.zip`); return 'Partes da capa geradas: um PNG de 300 dpi para cada face, em um ZIP.' })}>Partes separadas (ZIP)</button>
        </div>
        <p className="dica">
          {DESTINOS.grafica.nome}. {DESTINOS.kdp.nome}. Os arquivos saem em RGB, sem as guias coloridas da prévia; o PDF para gráfica pode ser preparado no padrão PDF/X-4, e a conversão para CMYK, se exigida, é feita pela gráfica ou pelo capista. Formas que encostam na borda de fora seguem até o fim da sangria.
          {vImpressa && vImpressa !== atual && ' Atenção: os botões exportam a capa que está na tela, que é diferente da oficial impressa. Para exportar a oficial, abra-a em Versões.'}
          {' '}A capa também entra no EPUB e aparece na estante.
        </p>
        {m.lombada < LOMBADA_MINIMA && paginas > 0 && <p className="dica">Lombada de {u(m.lombada)}: fina demais para levar texto.</p>}
      </div>
    </div>
  )
}

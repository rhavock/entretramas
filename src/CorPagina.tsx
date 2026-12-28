// Painel "Cores da página": fundo, títulos, subtítulos e corpo do texto, cada um com a sua cor (US04). Decide onde a
// escolha vale e mostra o resultado na própria folha antes de valer.
//
// A pré-visualização não é uma miniatura: o painel entrega um mapa de cores provisório, o manuscrito
// o usa no lugar do guardado, e o que a pessoa vê é o livro dela. Cancelar devolve o mapa verdadeiro,
// e nada foi gravado no caminho.
//
// O painel guarda só o que foi mexido, e não as quatro cores: é isso que deixa trocar a cor dos títulos do livro
// inteiro sem levar junto o fundo desta página para todas as outras.
import { useEffect, useMemo, useState } from 'react'
import { aplicarCor, CHAVE_LIVRO, chaveDaPagina, chaveDoCapitulo, contraste, CONTRASTE_MINIMO, corDaPagina, corDoPapel, corLegivel, emHex, guardarRecente, lerCor, PALETA_FUNDO, PALETA_TEXTO, PAPEL, recentes, textoSugerido, TINTA_PADRAO, type Abrangencia, type CorPagina, type MudancaCor, type PapelCor, type PapelTexto } from './coresPagina'
import { coresNoTexto, tirarCores } from './coresManuais'
import type { HistoricoCores } from './historicoCores'
import { lugaresDe, type Medida } from './medir'
import { comRotulo, emblemaProprio, numeroCap, paginaDe, rotuloCap } from './pagina'
import { desenhoEmblema } from './CamposPagina'
import type { Livro } from './types'
import { confirmar } from './ui'

const ABRANGENCIAS: { v: Abrangencia; nome: string; dica: string }[] = [
  { v: 'pagina', nome: 'Página atual', dica: 'Altera somente a página em que o cursor está.' },
  { v: 'capitulo', nome: 'Capítulo atual', dica: 'Altera todas as páginas do capítulo, e ele leva a cor junto quando cresce.' },
  { v: 'intervalo', nome: 'Intervalo de páginas', dica: 'Altera as páginas numeradas de um ponto a outro do livro.' },
  { v: 'livro', nome: 'Documento inteiro', dica: 'Vira a cor padrão da obra; páginas e capítulos com cor própria continuam valendo acima dela.' },
]

/** Uma amostra de cor da paleta: um botão que é a própria cor. */
function Amostra({ cor, nome, ativa, aoEscolher }: { cor: string | null; nome: string; ativa: boolean; aoEscolher(): void }) {
  return <button type="button" className={(ativa ? 'ativa' : '') + (cor ? '' : ' nenhuma')} style={cor ? { background: cor } : undefined}
    aria-pressed={ativa} title={nome} aria-label={nome} onClick={aoEscolher} />
}

const TEXTOS: { v: PapelTexto; nome: string; restaurar: string; dica: string; aviso: string }[] = [
  { v: 'titulo', nome: 'Cor dos títulos', restaurar: 'Restaurar a cor dos títulos', dica: 'O título do capítulo, com o número e o ornamento, e os títulos dentro do texto.', aviso: 'Títulos' },
  { v: 'subtitulo', nome: 'Cor dos subtítulos', restaurar: 'Restaurar a cor dos subtítulos', dica: 'A linha abaixo do título do capítulo e os subtítulos dentro do texto.', aviso: 'Subtítulos' },
  { v: 'texto', nome: 'Cor do corpo do texto', restaurar: 'Restaurar a cor do corpo', dica: 'Os parágrafos, as citações, o cabeçalho e o número da página.', aviso: 'Corpo do texto' },
]

/** O código da cor, digitado: só vale quando está completo, e enquanto não está o campo não perde o que se escreveu. */
function CampoHex({ rotulo, valor, aoMudar }: { rotulo: string; valor: string | undefined; aoMudar(v: string | null): void }) {
  const [rascunho, setRascunho] = useState<string | null>(null)
  return <input type="text" aria-label={rotulo} placeholder="#RRGGBB" spellCheck={false} value={rascunho ?? valor ?? ''} onBlur={() => setRascunho(null)}
    onChange={e => { const v = e.target.value.trim(); setRascunho(v); if (!v) return aoMudar(null); if (!/^#?([\da-f]{3}|[\da-f]{6})$/i.test(v)) return; const c = lerCor(v.startsWith('#') ? v : '#' + v); if (c) aoMudar(emHex(c)) }} />
}

/** Um trecho com cor aplicada à mão, no texto (`i`, na ordem dele) ou na abertura do capítulo (`campo`). */
interface Manual { cap: string; papel: PapelTexto; cor: string; fundo?: string; k?: number; i?: number; campo?: 'coresTit' | 'coresSub' }

export default function CorPaginaPainel({ livro, cores, capId, pagina, medida, aoPrevia, historico }: {
  livro: Livro
  /** as cores guardadas do livro (nunca a pré-visualização: o painel é quem a produz) */
  cores: Record<string, CorPagina>
  /** o capítulo em que o cursor está */
  capId: string | undefined
  /** a página do cursor dentro desse capítulo (0 = a primeira dele) */
  pagina: number
  medida: Medida | undefined
  aoPrevia(mapa: Record<string, CorPagina> | null): void
  /** por onde as cores são gravadas, desfeitas e refeitas */
  historico: HistoricoCores
}) {
  const cap = livro.capitulos.find(c => c.id === capId)
  const i = livro.capitulos.findIndex(c => c.id === capId)
  const med = i >= 0 ? medida?.caps[i] : undefined
  const total = medida?.total ?? 0
  const numeroAtual = (med?.pagina ?? 1) + pagina
  const pg = paginaDe(livro)

  const [onde, setOnde] = useState<Abrangencia>('pagina') // a página atual é sempre o começo (RN01)
  const [de, setDe] = useState(String(numeroAtual))
  const [ate, setAte] = useState(String(numeroAtual))
  /** só o que foi mexido desde a última vez que se aplicou; nulo é "volta ao padrão" */
  const [muda, setMuda] = useState<MudancaCor>({})
  const [trocarManuais, setTrocarManuais] = useState(false)
  const [recent, setRecent] = useState(recentes())
  const tocou = Object.keys(muda).length > 0
  useEffect(() => { setDe(String(numeroAtual)); setAte(String(numeroAtual)) }, [numeroAtual])

  const nDe = Number(de), nAte = Number(ate)
  const intervaloRuim = onde === 'intervalo' && (!Number.isInteger(nDe) || !Number.isInteger(nAte) || nDe < 1 || nAte < nDe || (total > 0 && nAte > total))

  /** As chaves que a escolha atinge. */
  const chaves = useMemo(() => {
    if (!capId || intervaloRuim) return []
    if (onde === 'pagina') return [chaveDaPagina(capId, pagina)]
    if (onde === 'capitulo') return [chaveDoCapitulo(capId)]
    if (onde === 'livro') return [CHAVE_LIVRO]
    const ks: string[] = []
    livro.capitulos.forEach((c, j) => {
      const m = medida?.caps[j]
      if (!m) return
      for (let k = 0; k < m.paginas; k++) { const n = m.pagina + k; if (n >= nDe && n <= nAte) ks.push(chaveDaPagina(c.id, k)) }
    })
    return ks
  }, [onde, capId, pagina, livro.capitulos, medida, nDe, nAte, intervaloRuim])

  const mapa = useMemo(() => (tocou ? aplicarCor(cores, chaves, muda) : cores), [cores, chaves, muda, tocou])

  // a folha mostra o resultado enquanto se escolhe, e volta ao verdadeiro quando o painel sai (RF08)
  useEffect(() => { aoPrevia(tocou ? mapa : null) }, [mapa, tocou, aoPrevia])
  useEffect(() => () => aoPrevia(null), [aoPrevia])

  // o que o painel mostra: o que já vale na página do cursor, com o que foi mexido por cima
  const atual = capId ? corDaPagina(cores, capId, pagina) : null
  const valor = (p: PapelCor) => (muda[p] !== undefined ? muda[p] ?? undefined : p === 'fundo' ? atual?.fundo : corDoPapel(atual, p))
  const fundo = valor('fundo'), papel = fundo ?? PAPEL
  const mudar = (m: MudancaCor) => setMuda(x => ({ ...x, ...m }))
  const rgb = lerCor(fundo) ?? [255, 255, 255]
  const porCanal = (k: 0 | 1 | 2, v: string) => { const c = [...rgb] as [number, number, number]; c[k] = Math.max(0, Math.min(255, Number(v) || 0)); mudar({ fundo: emHex(c) }) }

  // As cores aplicadas à mão que ficam dentro da abrangência. Elas ganham da cor da página (RF05), então o painel precisa
  // dizer que existem; e em que página cada uma está só a medição sabe.
  const [manuais, setManuais] = useState<Manual[]>([])
  useEffect(() => {
    let vivo = true
    const t = setTimeout(async () => {
      const alvo = new Set(chaves), out: Manual[] = []
      for (const [j, c] of livro.capitulos.entries()) {
        const inteiro = alvo.has(CHAVE_LIVRO) || alvo.has(chaveDoCapitulo(c.id))
        if (!inteiro && ![...alvo].some(k => k.startsWith(`p:${c.id}:`))) continue
        const dentro = (k?: number) => inteiro || (k !== undefined && alvo.has(chaveDaPagina(c.id, k)))
        if (!c.avulsa && dentro(0)) for (const [campo, p] of [['coresTit', 'titulo'], ['coresSub', 'subtitulo']] as const) for (const f of c[campo] ?? []) out.push({ cap: c.id, papel: p, cor: f.cor, k: 0, campo })
        const cs = coresNoTexto(c.html), m = medida?.caps[j]
        if (!cs.some(Boolean)) continue
        const paginas = !inteiro && m ? (await lugaresDe(livro, pg, c, m)).cores : []
        if (!vivo) return
        cs.forEach((x, n) => { if (x && dentro(paginas[n])) out.push({ cap: c.id, ...x, k: paginas[n], i: n }) })
      }
      if (vivo) setManuais(out)
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [chaves, livro.capitulos, medida])
  const mexidos = TEXTOS.filter(t => muda[t.v] !== undefined).map(t => t.v)
  const substituiveis = manuais.filter(m => mexidos.includes(m.papel))
  const ficam = trocarManuais ? manuais.filter(m => !mexidos.includes(m.papel)) : manuais
  const manuaisRuins = ficam.filter(m => (contraste(m.cor, m.fundo ?? corDaPagina(mapa, m.cap, m.k ?? -1)?.fundo ?? PAPEL) ?? 21) < CONTRASTE_MINIMO)

  // O contraste se mede contra a tinta que vai valer, e não só contra a que a pessoa escolheu: o caso
  // perigoso é justamente escolher um fundo preto e não mexer no texto — aí ele sai preto sobre preto,
  // e um aviso que só olhasse a escolha ficaria calado na hora em que mais precisava falar.
  const avisos = TEXTOS.flatMap(t => {
    const cor = valor(t.v), tinta = cor ?? TINTA_PADRAO, r = contraste(papel, tinta)
    return r !== null && r < CONTRASTE_MINIMO ? [{ ...t, cor, tinta, r, sugerida: cor ? corLegivel(cor, papel) : textoSugerido(papel) }] : []
  })
  /** outros lugares da abrangência, com fundo próprio, em que a escolha não se lê: esta página pode estar bem e eles não */
  const foraDaqui = useMemo(() => {
    if (!tocou || (onde !== 'livro' && onde !== 'capitulo' && onde !== 'intervalo')) return []
    const daqui = capId ? corDaPagina(mapa, capId, pagina) : null
    return TEXTOS.filter(t => muda.fundo !== undefined || muda[t.v] !== undefined).filter(t => Object.entries(mapa).some(([ch, c]) => c !== daqui && c !== cores[ch] && (contraste(c.fundo ?? PAPEL, corDoPapel(c, t.v) ?? TINTA_PADRAO) ?? 21) < CONTRASTE_MINIMO)).filter(t => !avisos.some(a => a.v === t.v))
  }, [tocou, muda, onde, mapa, cores, capId, pagina, avisos.map(a => a.v).join()])

  const aplicar = async () => {
    const proprias = Object.keys(cores).filter(k => k !== CHAVE_LIVRO).length
    // só o documento inteiro pede confirmação, e só quando houver o que substituir (RN09, CA07)
    if (onde === 'livro' && proprias && !(await confirmar(`${proprias} ${proprias === 1 ? 'página ou capítulo tem' : 'páginas ou capítulos têm'} cores próprias. O que você mudou aqui passa a valer também ${proprias === 1 ? 'nele' : 'neles'}; as outras cores ${proprias === 1 ? 'dele' : 'deles'} ficam.`, 'Aplicar ao livro', false))) return
    if (muda.fundo) { guardarRecente(muda.fundo); setRecent(recentes()) }
    const tirar = trocarManuais ? substituiveis : []
    historico.fazer(l => {
      if (Object.keys(mapa).length) l.cores = mapa; else delete l.cores
      for (const c of l.capitulos) {
        const seus = tirar.filter(m => m.cap === c.id)
        for (const m of seus) if (m.campo) delete c[m.campo]
        const n = new Set(seus.flatMap(m => (m.i === undefined ? [] : [m.i])))
        if (n.size) c.html = tirarCores(c.html, n)
      }
    })
    setMuda({}); setTrocarManuais(false)
  }
  const cancelar = () => { setMuda({}); setTrocarManuais(false) }

  if (!cap) return <div className="prop-imagem"><h2>Cores da página</h2><p className="dica">Ponha o cursor em um capítulo para escolher as cores das páginas dele.</p></div>

  const tinta = (p: PapelTexto) => valor(p) ?? TINTA_PADRAO
  const razaoTexto = (r: number) => r.toFixed(1).replace('.', ',')
  return (
    <div className="prop-imagem cor-painel" data-mexendo={tocou ? '' : undefined}>
      <h2>Cores da página</h2>

      <div className="prop-grupo">
        <h3>Cor do fundo {fundo && <button type="button" className="cor-voltar" title="Restaurar a cor do fundo" onClick={() => mudar({ fundo: null })}>Restaurar</button>}</h3>
        <div className="cor-paleta">
          <Amostra cor={null} nome="Sem cor própria: segue o papel do livro" ativa={!fundo} aoEscolher={() => mudar({ fundo: null })} />
          {PALETA_FUNDO.map(c => <Amostra key={c.v} cor={c.v} nome={c.nome} ativa={fundo?.toLowerCase() === c.v} aoEscolher={() => mudar({ fundo: c.v })} />)}
        </div>
        <div className="cor-linha">
          <input type="color" aria-label="Escolher uma cor de fundo" value={fundo ?? '#ffffff'} onChange={e => mudar({ fundo: e.target.value })} />
          <CampoHex rotulo="Código HEX do fundo" valor={fundo} aoMudar={v => mudar({ fundo: v })} />
        </div>
        <div className="cor-linha">
          <span className="rgb">
            {([0, 1, 2] as const).map(k => <input key={k} type="number" min={0} max={255} aria-label={['Vermelho', 'Verde', 'Azul'][k]} title={['Vermelho (0–255)', 'Verde (0–255)', 'Azul (0–255)'][k]} value={rgb[k]} onChange={e => porCanal(k, e.target.value)} />)}
          </span>
        </div>
        {!!recent.length && <>
          <h3>Usadas há pouco</h3>
          <div className="cor-paleta">{recent.map(c => <Amostra key={c} cor={c} nome={c} ativa={fundo?.toLowerCase() === c.toLowerCase()} aoEscolher={() => mudar({ fundo: c })} />)}</div>
        </>}
      </div>

      {TEXTOS.map(t => {
        const v = valor(t.v), a = avisos.find(x => x.v === t.v)
        return (
          <div className="prop-grupo" key={t.v}>
            <h3 title={t.dica}>{t.nome} {v && <button type="button" className="cor-voltar" title={t.restaurar} aria-label={t.restaurar} onClick={() => mudar({ [t.v]: null })}>Restaurar</button>}</h3>
            <div className="cor-paleta">
              <Amostra cor={null} nome="Cor padrão do documento" ativa={!v} aoEscolher={() => mudar({ [t.v]: null })} />
              {PALETA_TEXTO.map(c => <Amostra key={c.v} cor={c.v} nome={c.nome} ativa={v?.toLowerCase() === c.v} aoEscolher={() => mudar({ [t.v]: c.v })} />)}
            </div>
            <div className="cor-linha">
              <input type="color" aria-label={t.nome} value={v ?? TINTA_PADRAO} onChange={e => mudar({ [t.v]: e.target.value })} />
              <CampoHex rotulo={`Código HEX: ${t.nome.toLowerCase()}`} valor={v} aoMudar={x => mudar({ [t.v]: x })} />
            </div>
            {/* a sugestão fica num botão: o sistema nunca troca uma cor sozinho (RF06) */}
            {a && <div className="aviso-contraste" role="status"><b>{t.aviso}: contraste insuficiente.</b> {a.cor ? 'Esta cor' : 'A cor padrão'} alcança {razaoTexto(a.r)} para 1 sobre {fundo ? 'este fundo' : 'o papel branco'}, e a leitura confortável pede {razaoTexto(CONTRASTE_MINIMO)}. A escolha é sua.
              <button type="button" onClick={() => mudar({ [t.v]: a.sugerida })}><span className="cor-amostra" style={{ color: a.sugerida, background: papel }}>Aa</span> Usar {a.sugerida}</button></div>}
          </div>
        )
      })}

      {!!foraDaqui.length && <p className="aviso-contraste"><b>{foraDaqui.map(t => t.aviso).join(', ')}: contraste insuficiente em outras páginas.</b> Há páginas ou capítulos com fundo próprio em que esta cor se lê mal.</p>}
      {!!manuaisRuins.length && <p className="aviso-contraste"><b>{manuaisRuins.length} {manuaisRuins.length === 1 ? 'trecho com cor aplicada à mão tem' : 'trechos com cor aplicada à mão têm'} contraste insuficiente</b> ({TEXTOS.filter(t => manuaisRuins.some(m => m.papel === t.v)).map(t => t.aviso.toLowerCase()).join(', ')}). {manuaisRuins.length === 1 ? 'Ele não muda' : 'Eles não mudam'} com a cor da página: selecione o trecho e ajuste a cor, ou escolha acima a cor desse elemento e marque a substituição.</p>}

      <div className="prop-grupo">
        <h3>Pré-visualização</h3>
        <div className="cor-previa" style={{ background: papel }}>
          {comRotulo(pg, cap) && <div className="rotulo" style={{ color: tinta('titulo') }}>{rotuloCap(numeroCap(livro, cap.id))}</div>}
          <div className="tit" style={{ color: tinta('titulo') }}>{cap.titulo || 'O início de tudo'}</div>
          <div className="sub" style={{ color: tinta('subtitulo') }}>{cap.sub?.trim() || 'Um subtítulo'}</div>
          <div className="orn" style={{ color: tinta('titulo') }}>{(!emblemaProprio(pg) && desenhoEmblema(pg)) || <hr />}</div>
          <div className="corpo" style={{ color: tinta('texto') }}>Naquela noite, algo despertou entre as sombras.</div>
        </div>
      </div>

      <div className="prop-grupo">
        <h3>Aplicar em</h3>
        <div className="prop-radios">
          {ABRANGENCIAS.map(a => <div key={a.v}>
            <label className="check" title={a.dica}>
              <input type="radio" name="cor-onde" checked={onde === a.v} onChange={() => setOnde(a.v)} />
              <span>{a.nome}{a.v === 'pagina' && med ? ` (página ${numeroAtual})` : ''}{a.v === 'capitulo' && med ? ` (${med.paginas} ${med.paginas === 1 ? 'página' : 'páginas'})` : ''}</span>
            </label>
            {a.v === 'intervalo' && onde === 'intervalo' && <>
              <div className="cor-intervalo">
                <label>De <input type="number" min={1} max={total || undefined} value={de} onChange={e => setDe(e.target.value)} /></label>
                <label>até <input type="number" min={1} max={total || undefined} value={ate} onChange={e => setAte(e.target.value)} /></label>
                {!!total && <span className="dica" style={{ margin: 0 }}>de {total}</span>}
              </div>
              {intervaloRuim && <p className="aviso-contraste">Intervalo inválido. A primeira página precisa vir antes da última{total ? `, e ambas entre 1 e ${total}` : ''}.</p>}
            </>}
          </div>)}
        </div>
      </div>

      {!!substituiveis.length && <label className="check cor-manuais">
        <input type="checkbox" checked={trocarManuais} onChange={e => setTrocarManuais(e.target.checked)} />
        <span>Substituir também {substituiveis.length === 1 ? 'a cor aplicada à mão em 1 trecho' : `as cores aplicadas à mão em ${substituiveis.length} trechos`}. Sem marcar, {substituiveis.length === 1 ? 'ela fica como está' : 'elas ficam como estão'}.</span>
      </label>}

      <p className="dica">O modo escuro da oficina muda a tela, não o manuscrito: as cores escolhidas aqui são as que saem no PDF, e uma página sem cor própria continua saindo branca.</p>

      <div className="prop-fim">
        <button className="primario" disabled={!tocou || intervaloRuim || !chaves.length} onClick={aplicar}>Aplicar</button>
        <button disabled={!tocou} onClick={cancelar}>Cancelar</button>
        <button disabled={!fundo && !TEXTOS.some(t => valor(t.v))} onClick={() => mudar({ fundo: null, titulo: null, subtitulo: null, texto: null })}>Restaurar cores padrão</button>
        <button disabled={tocou || !historico.podeDesfazer} title="Desfaz a última cor aplicada (Ctrl+Z)" onClick={() => historico.voltar(false)}>Desfazer</button>
        <button disabled={tocou || !historico.podeRefazer} title="Refaz a cor desfeita (Ctrl+Shift+Z)" onClick={() => historico.voltar(true)}>Refazer</button>
      </div>
    </div>
  )
}

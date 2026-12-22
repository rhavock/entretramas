// Painel "Cor da página": escolhe o fundo e a cor do texto, decide onde a escolha vale e mostra o
// resultado na própria folha antes de valer.
//
// A pré-visualização não é uma miniatura: o painel entrega um mapa de cores provisório, o manuscrito
// o usa no lugar do guardado, e o que a pessoa vê é o livro dela. Cancelar devolve o mapa verdadeiro,
// e nada foi gravado no caminho.
import { useEffect, useMemo, useRef, useState } from 'react'
import { CHAVE_LIVRO, chaveDaPagina, chaveDoCapitulo, contraste, CONTRASTE_MINIMO, emHex, guardarRecente, lerCor, PALETA_FUNDO, PALETA_TEXTO, recentes, textoSugerido, TINTA_PADRAO, type Abrangencia, type CorPagina } from './coresPagina'
import type { Medida } from './medir'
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

export default function CorPaginaPainel({ livro, cores, capId, pagina, medida, aoPrevia, aoAplicar }: {
  livro: Livro
  /** as cores guardadas do livro (nunca a pré-visualização: o painel é quem a produz) */
  cores: Record<string, CorPagina>
  /** o capítulo em que o cursor está */
  capId: string | undefined
  /** a página do cursor dentro desse capítulo (0 = a primeira dele) */
  pagina: number
  medida: Medida | undefined
  aoPrevia(mapa: Record<string, CorPagina> | null): void
  aoAplicar(mapa: Record<string, CorPagina>): void
}) {
  const cap = livro.capitulos.find(c => c.id === capId)
  const i = livro.capitulos.findIndex(c => c.id === capId)
  const med = i >= 0 ? medida?.caps[i] : undefined
  const total = medida?.total ?? 0
  const numeroAtual = (med?.pagina ?? 1) + pagina

  const [onde, setOnde] = useState<Abrangencia>('pagina') // a página atual é sempre o começo (RN01)
  const [de, setDe] = useState(String(numeroAtual))
  const [ate, setAte] = useState(String(numeroAtual))
  const [fundo, setFundo] = useState<string | null>(null)
  const [texto, setTexto] = useState<string | null>(null)
  const [tocou, setTocou] = useState(false)
  const [recent, setRecent] = useState(recentes())
  // Desfazer e refazer das cores (RN04, CA10). A cor mora no livro, não no texto, então o histórico do
  // editor não a alcança: este é o dela. Só vale com o foco dentro do painel — quem está escrevendo
  // na folha continua tendo o Ctrl+Z do texto, que é o que espera ter.
  const feitos = useRef<{ antes: Record<string, CorPagina>; depois: Record<string, CorPagina> }[]>([])
  const [vez, setVez] = useState(-1)
  const teclas = (ev: React.KeyboardEvent) => {
    const z = ev.key.toLowerCase() === 'z'
    if (!(ev.ctrlKey || ev.metaKey) || (!z && ev.key.toLowerCase() !== 'y')) return
    const refazer = (z && ev.shiftKey) || ev.key.toLowerCase() === 'y'
    if (refazer) { if (vez + 1 >= feitos.current.length) return; ev.preventDefault(); aoAplicar(feitos.current[vez + 1].depois); setVez(vez + 1) }
    else { if (vez < 0) return; ev.preventDefault(); aoAplicar(feitos.current[vez].antes); setVez(vez - 1) }
    setTocou(false)
  }

  // começa com o que já vale para a página do cursor: o painel abre mostrando a verdade, não um vazio
  const atual = (capId && (cores[chaveDaPagina(capId, pagina)] ?? cores[chaveDoCapitulo(capId)])) || cores[CHAVE_LIVRO] || null
  useEffect(() => { if (!tocou) { setFundo(atual?.fundo ?? null); setTexto(atual?.texto ?? null) } }, [capId, pagina, atual?.fundo, atual?.texto, tocou])
  useEffect(() => { setDe(String(numeroAtual)); setAte(String(numeroAtual)) }, [numeroAtual])

  const nDe = Number(de), nAte = Number(ate)
  const intervaloRuim = onde === 'intervalo' && (!Number.isInteger(nDe) || !Number.isInteger(nAte) || nDe < 1 || nAte < nDe || (total > 0 && nAte > total))

  /** As chaves que a escolha atinge, e as que ela apaga por ficarem debaixo dela. */
  const alvo = useMemo(() => {
    if (!capId) return { chaves: [] as string[], limpar: [] as string[] }
    if (onde === 'pagina') return { chaves: [chaveDaPagina(capId, pagina)], limpar: [] }
    // uma cor de capítulo não apareceria nas páginas que já têm cor própria, porque a mais específica
    // ganha: aplicá-la no capítulo é dizer "o capítulo todo assim", então as de página saem do caminho
    if (onde === 'capitulo') return { chaves: [chaveDoCapitulo(capId)], limpar: Object.keys(cores).filter(k => k.startsWith(`p:${capId}:`)) }
    if (onde === 'livro') return { chaves: [CHAVE_LIVRO], limpar: Object.keys(cores).filter(k => k !== CHAVE_LIVRO) }
    if (intervaloRuim) return { chaves: [], limpar: [] }
    const ks: string[] = []
    livro.capitulos.forEach((c, j) => {
      const m = medida?.caps[j]
      if (!m) return
      for (let k = 0; k < m.paginas; k++) { const n = m.pagina + k; if (n >= nDe && n <= nAte) ks.push(chaveDaPagina(c.id, k)) }
    })
    return { chaves: ks, limpar: [] }
  }, [onde, capId, pagina, cores, livro.capitulos, medida, nDe, nAte, intervaloRuim])

  const mapa = useMemo(() => {
    const m: Record<string, CorPagina> = {}
    for (const [k, v] of Object.entries(cores)) if (!alvo.limpar.includes(k)) m[k] = v
    const cor: CorPagina = { ...(fundo ? { fundo } : {}), ...(texto ? { texto } : {}) }
    for (const k of alvo.chaves) { if (cor.fundo || cor.texto) m[k] = cor; else delete m[k] }
    return m
  }, [cores, alvo, fundo, texto])

  // a folha mostra o resultado enquanto se escolhe, e volta ao verdadeiro quando o painel sai (RF08)
  useEffect(() => { aoPrevia(tocou ? mapa : null) }, [mapa, tocou, aoPrevia])
  useEffect(() => () => aoPrevia(null), [aoPrevia])

  const mudar = (p: { fundo?: string | null; texto?: string | null }) => {
    setTocou(true)
    if (p.fundo !== undefined) setFundo(p.fundo)
    if (p.texto !== undefined) setTexto(p.texto)
  }

  // O contraste se mede contra a tinta que vai valer, e não só contra a que a pessoa escolheu: o caso
  // perigoso é justamente escolher um fundo preto e não mexer no texto — aí ele sai preto sobre preto,
  // e um aviso que só olhasse a escolha ficaria calado na hora em que mais precisava falar.
  const tintaEfetiva = texto ?? TINTA_PADRAO
  const razao = fundo ? contraste(fundo, tintaEfetiva) : null
  const sugerida = fundo ? textoSugerido(fundo) : null
  const rgb = lerCor(fundo) ?? [255, 255, 255]
  const porCanal = (k: 0 | 1 | 2, v: string) => { const c = [...rgb] as [number, number, number]; c[k] = Math.max(0, Math.min(255, Number(v) || 0)); mudar({ fundo: emHex(c) }) }

  const aplicar = async () => {
    // só o documento inteiro pede confirmação, e só quando houver o que substituir (RN09, CA07)
    if (onde === 'livro' && alvo.limpar.length && !(await confirmar(`Isto vai substituir a cor de ${alvo.limpar.length} ${alvo.limpar.length === 1 ? 'página ou capítulo que tem' : 'páginas ou capítulos que têm'} cor própria. Depois disso o livro inteiro fica com a mesma cor.`, 'Aplicar ao livro', false))) return
    if (fundo) { guardarRecente(fundo); setRecent(recentes()) }
    feitos.current = [...feitos.current.slice(0, vez + 1), { antes: cores, depois: mapa }]
    setVez(feitos.current.length - 1)
    aoAplicar(mapa)
    setTocou(false)
  }
  const cancelar = () => { setTocou(false); setFundo(atual?.fundo ?? null); setTexto(atual?.texto ?? null) }

  if (!cap) return <div className="prop-imagem"><h2>Cor da página</h2><p className="dica">Ponha o cursor em um capítulo para escolher a cor das páginas dele.</p></div>

  return (
    <div className="prop-imagem cor-painel" onKeyDown={teclas}>
      <h2>Cor da página</h2>

      <div className="prop-grupo">
        <h3>Cor de fundo</h3>
        <div className="cor-paleta">
          <Amostra cor={null} nome="Sem cor própria: segue o papel do livro" ativa={!fundo} aoEscolher={() => mudar({ fundo: null })} />
          {PALETA_FUNDO.map(c => <Amostra key={c.v} cor={c.v} nome={c.nome} ativa={fundo?.toLowerCase() === c.v} aoEscolher={() => mudar({ fundo: c.v })} />)}
        </div>
        <div className="cor-linha">
          <input type="color" aria-label="Escolher uma cor de fundo" value={fundo ?? '#ffffff'} onChange={e => mudar({ fundo: e.target.value })} />
          <input type="text" aria-label="Código HEX do fundo" placeholder="#RRGGBB" value={fundo ?? ''} onChange={e => { const v = e.target.value.trim(); if (!v) return mudar({ fundo: null }); const c = lerCor(v.startsWith('#') ? v : '#' + v); if (c) mudar({ fundo: emHex(c) }) }} />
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

      <div className="prop-grupo">
        <h3>Cor do texto</h3>
        <div className="cor-paleta">
          <Amostra cor={null} nome="Sem cor própria: o texto sai como sempre saiu" ativa={!texto} aoEscolher={() => mudar({ texto: null })} />
          {PALETA_TEXTO.map(c => <Amostra key={c.v} cor={c.v} nome={c.nome} ativa={texto?.toLowerCase() === c.v} aoEscolher={() => mudar({ texto: c.v })} />)}
        </div>
        <div className="cor-linha">
          <input type="color" aria-label="Escolher uma cor de texto" value={texto ?? '#1d1814'} onChange={e => mudar({ texto: e.target.value })} />
          <input type="text" aria-label="Código HEX do texto" placeholder="#RRGGBB" value={texto ?? ''} onChange={e => { const v = e.target.value.trim(); if (!v) return mudar({ texto: null }); const c = lerCor(v.startsWith('#') ? v : '#' + v); if (c) mudar({ texto: emHex(c) }) }} />
        </div>
        {/* a sugestão fica num botão: o sistema nunca troca a cor do texto sozinho (RF05) */}
        {sugerida && texto?.toLowerCase() !== sugerida && <button type="button" onClick={() => mudar({ texto: sugerida })}>Usar <span style={{ color: sugerida, background: fundo ?? undefined, padding: '0 6px', borderRadius: 3 }}>a cor que combina</span></button>}
      </div>

      {razao !== null && razao < CONTRASTE_MINIMO && (
        <p className="aviso-contraste"><b>Atenção: contraste insuficiente.</b> {texto ? 'Esta combinação alcança' : 'Com esta cor de fundo, o texto — que ainda sai na tinta de sempre — alcança'} {razao.toFixed(1).replace('.', ',')} para 1, e a leitura confortável pede {String(CONTRASTE_MINIMO).replace('.', ',')}. Pode dificultar a leitura, sobretudo no papel. A escolha é sua: o aviso não impede nada.</p>
      )}

      <div className="prop-grupo">
        <h3>Pré-visualização</h3>
        <div className="cor-previa" style={{ background: fundo ?? 'var(--papel)', color: texto ?? 'inherit' }}>
          <div className="rotulo">Capítulo {Math.max(1, i + 1)}</div>
          <div className="tit">{cap.titulo || 'O início de tudo'}</div>
          <div className="corpo">Naquela noite, algo despertou entre as sombras.</div>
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

      <p className="dica">O modo escuro da oficina muda a tela, não o manuscrito: a cor escolhida aqui é a que sai no PDF, e uma página sem cor própria continua saindo branca.</p>

      {(vez >= 0 || vez + 1 < feitos.current.length) && <p className="dica">Com o foco aqui no painel, Ctrl+Z desfaz a última cor aplicada e Ctrl+Shift+Z refaz. Na folha, o Ctrl+Z continua sendo o do texto.</p>}

      <div className="prop-fim">
        <button className="primario" disabled={!tocou || intervaloRuim || !alvo.chaves.length} onClick={aplicar}>Aplicar</button>
        <button disabled={!tocou} onClick={cancelar}>Cancelar</button>
        <button disabled={!fundo && !texto} onClick={() => mudar({ fundo: null, texto: null })}>Restaurar padrão</button>
      </div>
    </div>
  )
}

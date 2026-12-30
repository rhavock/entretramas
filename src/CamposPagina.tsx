// Os controles da página do livro: tamanho, margens, texto padrão, abertura dos capítulos, cabeçalhos e numeração.
// Usados na janela "Página" do Manuscrito e no modo avançado da tela Diagramar.
import type { Livro, Pagina, TextoCabecalho } from './types'
import { relerTextos, useApp } from './store'
import { useMemo, useRef } from 'react'
import { EMB_H, entreDoWord, entreNoWord, NUM_PT, TITULO_PT, emblemaProprio, FONTES, ORNAMENTOS, ORN_H, ORN_W, paginaDe, TAMANHOS } from './pagina'
import { foraDaPagina, soltarMedidas, soltarNoLivro, type Soltos } from './diagramacao'
import { ESPACOS_CORPO, RECUO_MAX } from './corpo'
import { CampoIlustracao, type IlusDosCaps } from './IlustracaoAbertura'
import { avisar, confirmar, Modal } from './ui'

export const numOuNulo = (v: string) => (v.trim() === '' || isNaN(Number(v.replace(',', '.'))) ? null : Number(v.replace(',', '.')))

const svgEmblema = (id: string) => <svg viewBox={`0 0 ${ORN_W} ${ORN_H}`} width={ORN_W} height={ORN_H} aria-hidden="true"><path d={ORNAMENTOS[id].d} fill="currentColor" /></svg>
/** O emblema da abertura como aparece na folha: um dos desenhos, a imagem do autor, ou nada. */
export const desenhoEmblema = (pg: Pagina) => (emblemaProprio(pg) ? <img src={emblemaProprio(pg)} alt="" /> : ORNAMENTOS[pg.abertura.ornamento] ? svgEmblema(pg.abertura.ornamento) : null)

/** Lê a imagem escolhida pelo autor e a guarda como PNG pequeno (até 4× o tamanho em que aparece, para sair nítida no PDF). */
async function lerEmblema(arq: File): Promise<string> {
  const url = URL.createObjectURL(arq)
  try {
    const im = new Image()
    im.src = url
    await im.decode()
    const w0 = im.naturalWidth || 480, h0 = im.naturalHeight || 192
    const k = Math.min(1, (ORN_W * 4) / w0, (EMB_H * 4) / h0)
    const c = document.createElement('canvas')
    c.width = Math.max(1, Math.round(w0 * k)); c.height = Math.max(1, Math.round(h0 * k))
    c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height)
    return c.toDataURL('image/png')
  } finally { URL.revokeObjectURL(url) }
}

/** Emblemas disponíveis para a abertura dos capítulos, mostrados como são, o emblema importado pelo autor e a opção de não usar nenhum. */
export function EscolhaEmblema({ ab, aoMudar }: { ab: Pagina['abertura']; aoMudar(ab: Pagina['abertura']): void }) {
  const proprio = ab.ornamento === 'proprio' && !!ab.emblema
  const atual = proprio ? 'proprio' : ORNAMENTOS[ab.ornamento] ? ab.ornamento : 'nenhum'
  const campo = useRef<HTMLInputElement>(null)
  const importar = async (arq: File | undefined) => {
    if (!arq) return
    try { aoMudar({ ...ab, ornamento: 'proprio', emblema: await lerEmblema(arq) }) }
    catch { void avisar('Não consegui ler essa imagem. Use um arquivo PNG, JPG ou SVG.') }
  }
  return (
    <>
      <div className="emblemas" role="radiogroup" aria-label="Emblema sob o título do capítulo">
        {[...Object.keys(ORNAMENTOS), 'nenhum'].map(k => (
          <button key={k} type="button" role="radio" aria-checked={atual === k} className={atual === k ? 'ativo' : ''} onClick={() => aoMudar({ ...ab, ornamento: k })}>
            <span className="desenho">{k === 'nenhum' ? '' : svgEmblema(k)}</span>
            <small>{k === 'nenhum' ? 'Sem emblema' : ORNAMENTOS[k].nome}</small>
          </button>
        ))}
        {ab.emblema && (
          <button type="button" role="radio" aria-checked={proprio} className={'meu' + (proprio ? ' ativo' : '')} onClick={() => aoMudar({ ...ab, ornamento: 'proprio' })}>
            <span className="desenho"><img src={ab.emblema} alt="" /></span>
            <small>Meu emblema</small>
          </button>
        )}
      </div>
      <p className="importar-emblema">
        <button type="button" onClick={() => campo.current?.click()}>{ab.emblema ? 'Trocar a minha imagem…' : 'Importar o meu emblema…'}</button>
        {ab.emblema && <button type="button" onClick={() => aoMudar({ ...ab, ornamento: proprio ? 'nenhum' : ab.ornamento, separador: ab.separador === 'proprio' ? 'asteriscos' : ab.separador, emblema: undefined })}>Remover a minha imagem</button>}
        <small>PNG, JPG ou SVG. Aparece com até 3,2 cm de largura e 1,3 cm de altura; fundo transparente e desenho escuro ficam melhores no papel. Depois de importar, a imagem também pode ser o separador de cena (janela Página).</small>
        <input ref={campo} type="file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden onChange={e => { void importar(e.target.files?.[0]); e.target.value = '' }} />
      </p>
    </>
  )
}

const CABECALHOS: [TextoCabecalho, string][] = [['titulo', 'Título do livro'], ['autor', 'Nome do autor'], ['capitulo', 'Título do capítulo'], ['', 'Nada']]

/** Recuo automático dos parágrafos: liga, desliga e ajusta. Usado aqui e no modo automático de Diagramar. */
export function CamposCorpo({ livro, aoMudar }: { livro: Livro; aoMudar?(antes: Pagina): void }) {
  const editarLivro = useApp(s => s.editarLivro), pg = paginaDe(livro)
  const mudar = (p: Partial<Pagina>) => { aoMudar?.(pg); editarLivro(livro.id, l => { l.pagina = { ...paginaDe(l), ...p } }) }
  return (
    <fieldset className="campos-corpo" disabled={pg.versos}>
      <label className="check"><input type="checkbox" checked={pg.corpoAuto && !pg.versos} onChange={e => mudar({ corpoAuto: e.target.checked })} /> <span><strong>Recuo automático dos parágrafos</strong></span></label>
      {pg.corpoAuto && !pg.versos ? (
        <>
          <div className="grade">
            <label>Recuo da 1ª linha (cm)
              <input type="number" step={0.1} min={0} max={RECUO_MAX} value={pg.corpoRecuo} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0 && v <= RECUO_MAX) mudar({ corpoRecuo: v }) }} />
            </label>
            <label>Espaço entre parágrafos
              <select value={pg.corpoEspaco} onChange={e => mudar({ corpoEspaco: Number(e.target.value) })}>{[...new Set([...ESPACOS_CORPO, pg.corpoEspaco])].sort((a, b) => a - b).map(v => <option key={v} value={v}>{v ? v + ' pt' : 'Nenhum'}</option>)}</select>
            </label>
            <label>Alinhamento
              <select value={pg.corpoAlinha} onChange={e => mudar({ corpoAlinha: e.target.value as Pagina['corpoAlinha'] })}><option value="justify">Justificado</option><option value="left">À esquerda</option></select>
            </label>
          </div>
          <label className="check"><input type="checkbox" checked={pg.corpoSemPrimeiro} onChange={e => mudar({ corpoSemPrimeiro: e.target.checked })} /> Primeiro parágrafo do capítulo sem recuo</label>
          <p className="dica">Vale para todos os parágrafos dos capítulos, também os diálogos. Títulos, separadores de cena, versos, epígrafes, o que está centralizado ou à direita e as páginas avulsas ficam como estão. O texto não muda: desligue e cada parágrafo volta à formatação que tinha.</p>
        </>
      ) : <p className="dica">{pg.versos ? 'Em um livro de poesia, os versos não levam recuo.' : 'Desligado: cada parágrafo usa o recuo gravado nele ou o da página. Ligue para que todos abram iguais; o texto não muda, e dá para voltar.'}</p>}
    </fieldset>
  )
}

/** Todos os campos da página. `aoMudar` recebe a página como estava antes de cada alteração (para o desfazer de quem chama). */
export function CamposPagina({ livro, aoMudar }: { livro: Livro; aoMudar?(antes: Pagina, textos?: Soltos, ilus?: IlusDosCaps): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const pg = paginaDe(livro)
  const mudar = (p: Partial<Pagina>) => { aoMudar?.(pg); editarLivro(livro.id, l => { l.pagina = { ...paginaDe(l), ...p } }) }
  const mudarNum = (n: Partial<Pagina['num']>) => mudar({ num: { ...pg.num, ...n } })
  const mudarCab = (c: Partial<Pagina['cabecalho']>) => {
    const cabecalho = { ...pg.cabecalho, ...c }
    // o cabeçalho ocupa o centro do alto da página: o número, se estava ali, desce para o rodapé
    mudar(cabecalho.ativo && pg.num.onde === 'cabecalho' && pg.num.alinha === 'centro' ? { cabecalho, num: { ...pg.num, onde: 'rodape' } } : { cabecalho })
  }
  const auto = pg.corpoAuto && !pg.versos
  const fora = useMemo(() => foraDaPagina(livro), [livro.capitulos, pg.recuo, pg.antes, pg.depois, pg.entre, auto])

  const seguir = async () => {
    if (!(await confirmar((auto ? 'Tirar a entrelinha própria dos parágrafos, para seguirem a da página? ' : 'Tirar o recuo, a entrelinha e o espaço próprios dos parágrafos, para seguirem os campos da página? ') + 'Versos, epígrafes e o que está centralizado ou à direita ficam como estão. O texto não muda.', 'Seguir a página', false))) return
    let textos: Soltos = new Map()
    editarLivro(livro.id, l => { textos = soltarNoLivro(l, h => (auto ? soltarMedidas(h, [], 'entre') : soltarMedidas(h, true, true))) })
    if (textos.size) relerTextos()
    aoMudar?.(pg, textos)
  }
  const formato = Object.entries(TAMANHOS).find(([, t]) => t.w === pg.largura && t.h === pg.altura)?.[0] ?? 'outro'
  /** campo numérico em centímetros para uma medida guardada em milímetros */
  const cm = (rotulo: string, k: 'largura' | 'altura' | 'sup' | 'inf' | 'esq' | 'dir', min: number, max: number) => (
    <label>{rotulo}
      <input type="number" step={0.1} min={min} max={max} value={pg[k] / 10} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= min && v <= max) mudar({ [k]: Math.round(v * 100) / 10 }) }} />
    </label>
  )
  const num = (rotulo: string, k: 'tamanho' | 'entre' | 'recuo' | 'antes' | 'depois' | 'estrofe', passo: number, min: number, max: number) => (
    <label>{rotulo}
      <input type="number" step={passo} min={min} max={max} value={pg[k]} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= min && v <= max) mudar({ [k]: v }) }} />
    </label>
  )
  const fontes = FONTES.includes(pg.fonte) ? FONTES : [...FONTES, pg.fonte]
  return (
    <div className="config-pagina">
      <h4>Tamanho da página</h4>
      <div className="grade">
        <label className="largo">Formato
          <select value={formato} onChange={e => { const t = TAMANHOS[e.target.value]; if (t) mudar({ largura: t.w, altura: t.h }) }}>
            {Object.entries(TAMANHOS).map(([k, t]) => <option key={k} value={k}>{t.nome}</option>)}
            <option value="outro">Personalizado</option>
          </select>
        </label>
        {cm('Largura (cm)', 'largura', 7, 35)}
        {cm('Altura (cm)', 'altura', 10, 45)}
      </div>
      <h4>Margens (cm)</h4>
      <label className="check"><input type="checkbox" checked={pg.espelhadas} onChange={e => mudar({ espelhadas: e.target.checked })} /> Margens espelhadas, para livro impresso: a margem interna (do lado da lombada) e a externa trocam de lado nas páginas pares</label>
      <div className="grade quatro">
        {cm('Superior', 'sup', 0.5, 8)}{cm('Inferior', 'inf', 0.5, 8)}{cm(pg.espelhadas ? 'Interna (lombada)' : 'Esquerda', 'esq', 0.5, 8)}{cm(pg.espelhadas ? 'Externa' : 'Direita', 'dir', 0.5, 8)}
      </div>
      {pg.espelhadas && <p className="dica">A margem interna inclui a medianiz, a parte que a encadernação esconde: em livros com mais de 200 páginas, use pelo menos 2 cm. No Manuscrito, todas as páginas aparecem com a margem das ímpares; a Prévia e o PDF mostram cada lado como sai impresso.</p>}
      <h4>Texto padrão do livro</h4>
      <div className="grade">
        <label className="largo">Fonte
          <select value={pg.fonte} onChange={e => mudar({ fonte: e.target.value })}>{fontes.map(f => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        {num('Tamanho (pt)', 'tamanho', 0.5, 6, 30)}
        <label title="Espaçamento entre linhas, com o mesmo número que o Word mostra no arquivo exportado">Entrelinha (como no Word)
          <input type="number" step={0.05} min={0.8} max={2.6} value={entreNoWord(pg.entre)} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0.8 && v <= 2.6) mudar({ entre: entreDoWord(v) }) }} />
        </label>
        {!auto && <>
          {num('Recuo da 1ª linha (cm)', 'recuo', 0.25, 0, 5)}
          {num('Espaço antes (pt)', 'antes', 1, 0, 60)}
          {num('Espaço depois (pt)', 'depois', 1, 0, 60)}
        </>}
      </div>
      <CamposCorpo livro={livro} aoMudar={aoMudar} />
      <p className="dica">Vale para todo o texto que não tem formatação própria. O que você formatar pela barra, em um trecho ou parágrafo, prevalece sobre o padrão.</p>
      {!pg.versos && fora > 0 && (
        <div className="aviso solta-medidas" role="status">
          <span>{fora === 1 ? 'Um parágrafo tem' : `${fora.toLocaleString('pt-BR')} parágrafos têm`} {auto ? 'entrelinha própria, feita' : 'recuo, entrelinha ou espaço próprios, feitos'} à mão ou {auto ? 'vinda' : 'vindos'} do Word, e não {fora === 1 ? 'segue' : 'seguem'} os campos acima.</span>
          <button type="button" onClick={seguir}>Fazer {fora === 1 ? 'seguir' : 'todos seguirem'} a página</button>
        </div>
      )}
      {!auto && <label className="check" title="Em livros, o primeiro parágrafo do capítulo costuma abrir sem recuo. Em trabalhos e editais, pede-se o recuo em todos."><input type="checkbox" checked={!!pg.recuoTodos} onChange={e => mudar({ recuoTodos: e.target.checked })} /> Recuar também o primeiro parágrafo do capítulo e o que vem depois de um subtítulo</label>}
      <label className="check" title="Para livros de poesia. O texto guardado não muda: desligue e os parágrafos voltam ao normal."><input type="checkbox" checked={pg.versos} onChange={e => mudar({ versos: e.target.checked })} /> Poesia: tratar cada linha dos capítulos como verso, à esquerda e sem recuo; a estrofe que cabe em uma página não se parte. Para um trecho em prosa, justifique o parágrafo</label>
      {pg.versos && <div className="grade">{num('Espaço entre estrofes (pt)', 'estrofe', 1, 0, 60)}</div>}
      <h4>Título do capítulo</h4>
      <div className="grade">
        <label className="largo">Fonte
          <select value={pg.tituloFonte ?? ''} onChange={e => mudar({ tituloFonte: e.target.value || undefined })}>
            <option value="">Padrão (Cormorant Garamond)</option>
            <option value="texto">A mesma do texto</option>
            {fontes.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <label>Tamanho (pt)
          <input type="number" step={0.5} min={8} max={24} value={pg.tituloTamanho ?? TITULO_PT} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 8 && v <= 24) mudar({ tituloTamanho: v === TITULO_PT ? undefined : v }) }} />
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={pg.tituloNegrito !== false} onChange={e => mudar({ tituloNegrito: e.target.checked ? undefined : false })} /> Título em negrito</label>
      <h4>Quebras de página</h4>
      <label className="check"><input type="checkbox" checked={pg.capNova} onChange={e => mudar({ capNova: e.target.checked })} /> Cada capítulo começa em uma página nova</label>
      <label className="check"><input type="checkbox" checked={pg.impar} disabled={!pg.capNova} onChange={e => mudar({ impar: e.target.checked })} /> Capítulos abrem sempre em página ímpar (à direita); quando preciso, a página anterior fica em branco</label>
      <label className="check"><input type="checkbox" checked={pg.viuvas} onChange={e => mudar({ viuvas: e.target.checked })} /> Evitar linhas sozinhas no pé ou no alto da página (órfãs e viúvas)</label>
      <label className="check"><input type="checkbox" checked={pg.hifenizar} onChange={e => mudar({ hifenizar: e.target.checked })} /> Hifenizar: partir palavras no fim da linha, para o texto justificado não abrir vãos (depende do navegador; vale para a tela e o PDF)</label>
      <h4>Abertura dos capítulos</h4>
      <div className="grade">
        <label>Posição do título
          <select value={pg.abertura.altura} onChange={e => mudar({ abertura: { ...pg.abertura, altura: e.target.value as Pagina['abertura']['altura'] } })}><option value="alto">No alto da página</option><option value="terco">Mais abaixo, com respiro</option></select>
        </label>
        <label>Capitular (primeira letra grande)
          <select disabled={pg.versos} title={pg.versos ? 'Poemas não levam capitular' : undefined} value={pg.versos ? 0 : pg.abertura.capitular} onChange={e => mudar({ abertura: { ...pg.abertura, capitular: Number(e.target.value) as Pagina['abertura']['capitular'] } })}><option value={0}>Sem capitular</option><option value={2}>2 linhas</option><option value={3}>3 linhas</option></select>
        </label>
        <label>Separador de cena
          <select value={pg.abertura.separador === 'proprio' && pg.abertura.emblema ? 'proprio' : ORNAMENTOS[pg.abertura.separador] ? pg.abertura.separador : 'asteriscos'} onChange={e => mudar({ abertura: { ...pg.abertura, separador: e.target.value } })}><option value="asteriscos">* * *</option>{pg.abertura.emblema && <option value="proprio">Meu emblema</option>}{Object.entries(ORNAMENTOS).map(([k, o]) => <option key={k} value={k}>{o.nome}</option>)}</select>
        </label>
      </div>
      <label className="check"><input type="checkbox" checked={pg.abertura.numero} onChange={e => mudar({ abertura: { ...pg.abertura, numero: e.target.checked } })} /> Mostrar “Capítulo 1, 2, 3…” acima do título (prólogo, interlúdio, epílogo e páginas avulsas não levam número)</label>
      <div className="rotulo-grupo">Emblema sob o título do capítulo</div>
      <CampoIlustracao livro={livro} aoMudar={(antes, ilus) => aoMudar?.(antes, undefined, ilus)} />
      <EscolhaEmblema ab={pg.abertura} aoMudar={ab => mudar({ abertura: ab })} />
      <p className="dica">A abertura sai igual na prévia e no PDF. O separador de cena é inserido pelo botão * * * da barra.</p>
      <h4>Cabeçalho das páginas</h4>
      <label className="check"><input type="checkbox" checked={pg.cabecalho.ativo} onChange={e => mudarCab({ ativo: e.target.checked })} /> Mostrar um cabeçalho no alto das páginas</label>
      {pg.cabecalho.ativo && (
        <>
          <div className="grade">
            <label>Nas páginas pares (à esquerda)
              <select value={pg.cabecalho.par} onChange={e => mudarCab({ par: e.target.value as TextoCabecalho })}>{CABECALHOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
            </label>
            <label>Nas páginas ímpares (à direita)
              <select value={pg.cabecalho.impar} onChange={e => mudarCab({ impar: e.target.value as TextoCabecalho })}>{CABECALHOS.map(([v, r]) => <option key={v} value={v}>{r}</option>)}</select>
            </label>
          </div>
          <p className="dica">O cabeçalho não aparece na página que abre um capítulo, nas páginas avulsas, nas páginas em branco nem nas páginas iniciais sem número.</p>
        </>
      )}
      <h4>Numeração das páginas</h4>
      <label className="check"><input type="checkbox" checked={pg.num.ativa} onChange={e => mudarNum({ ativa: e.target.checked })} /> Numerar as páginas</label>
      {pg.num.ativa && (
        <>
          <div className="grade">
            <label>Posição
              <select value={pg.num.onde} onChange={e => mudarNum({ onde: e.target.value as Pagina['num']['onde'], ...(e.target.value === 'cabecalho' && pg.cabecalho.ativo && pg.num.alinha === 'centro' ? { alinha: 'fora' as const } : {}) })}><option value="rodape">Rodapé</option><option value="cabecalho">Cabeçalho</option></select>
            </label>
            <label>Alinhamento
              <select value={pg.num.alinha} onChange={e => mudarNum({ alinha: e.target.value as Pagina['num']['alinha'] })}><option value="esq">Esquerda</option>{!(pg.num.onde === 'cabecalho' && pg.cabecalho.ativo) && <option value="centro">Centro</option>}<option value="dir">Direita</option><option value="fora">Lado de fora (ímpares à direita, pares à esquerda)</option></select>
            </label>
            <label>Páginas iniciais {pg.num.romanos ? 'em romanos' : 'sem número'}
              <input type="number" min={0} max={50} value={pg.num.ocultas} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0) mudarNum({ ocultas: Math.round(v) }) }} />
            </label>
            <label title="Páginas do arquivo, contando a primeira folha como 1. Exemplo: 5, 9-12">Outras páginas sem número
              <input value={pg.num.semNumero ?? ''} placeholder="ex.: 5, 9-12" maxLength={120} onChange={e => mudarNum({ semNumero: e.target.value.replace(/[^\d,;\s–-]/g, '') || undefined })} />
            </label>
            <label>Tamanho do número (pt)
              <input type="number" step={0.5} min={6} max={14} value={pg.num.tamanho ?? NUM_PT} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 6 && v <= 14) mudarNum({ tamanho: v === NUM_PT ? undefined : v }) }} />
            </label>
            <label>Começar a numeração em
              <input type="number" min={0} max={9999} value={pg.num.inicio} onChange={e => { const v = numOuNulo(e.target.value); if (v !== null && v >= 0) mudarNum({ inicio: Math.round(v) }) }} />
            </label>
          </div>
          <label className="check"><input type="checkbox" checked={pg.num.romanos} onChange={e => mudarNum({ romanos: e.target.checked })} /> Páginas iniciais com algarismos romanos (i, ii, iii…)</label>
          <label className="check"><input type="checkbox" checked={pg.num.contar} onChange={e => mudarNum({ contar: e.target.checked })} /> As páginas iniciais entram na contagem</label>
          <p className="dica">As páginas iniciais são as que vêm antes do texto: rosto, créditos, dedicatória, sumário. A folha de rosto, os créditos, a dedicatória, a epígrafe e as páginas em branco nunca levam número. Com a contagem desligada, a primeira página numerada recebe o número inicial.</p>
        </>
      )}
    </div>
  )
}

export function ConfigPagina({ livro, onClose }: { livro: Livro; onClose(): void }) {
  return (
    <Modal titulo="Página e numeração" onClose={onClose}>
      <CamposPagina livro={livro} />
      <div className="rodape"><button className="primario" onClick={onClose}>Concluir</button></div>
    </Modal>
  )
}

import Linguas from './Linguas'
import { useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { Ficha, Imagem, Livro } from './types'
import { apagarImagem, carregarImagem, salvarImagem, uid, useApp } from './store'
import { analisar, chaveTexto, FICHA_TECNICA, TRACOS } from './analise'
import { converter, desenhar, ESTILOS, EXPRESSOES, gerar, importarArquivo, montarPrompt, montarPromptItem, motorDe, type Motor, type Opcoes } from './imagens'
import { consumirCredito, creditos, data } from './planos'
import { arquivoSeguro, baixar, confirmar, Modal, Progresso, Retrato, useImagem } from './ui'
import { chavePar, juntar, suspeitas } from './juntar'
import { desreclassificar, mover, PARA_TIPO, reclassificar, TIPOS, UM_TIPO } from './fichas'
const ORIGEM = { manuscrito: 'Do manuscrito', autor: 'Definido pelo autor', criativa: 'Escolha criativa' }

export default function Universo({ livro, editavel, inicial }: { livro: Livro; editavel: boolean; inicial?: string }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [sel, setSel] = useState<string | null>((livro.fichas.find(f => f.id === inicial) ?? livro.fichas[0])?.id ?? null)
  const [galeria, setGaleria] = useState(false)
  const [linguas, setLinguas] = useState(false)
  /** menu "···" aberto, troca de gaveta à espera de confirmação e a última troca, para desfazer */
  const [menu, setMenu] = useState<{ id: string; x: number; y: number } | null>(null)
  const [troca, setTroca] = useState<{ ficha: Ficha; para: Ficha['tipo'] } | null>(null)
  const [voltar, setVoltar] = useState<{ id: string; nome: string; de: Ficha['tipo']; para: Ficha['tipo']; eraManual: boolean } | null>(null)
  useEffect(() => {
    if (!menu) return
    const fora = (e: MouseEvent) => { if (!(e.target as HTMLElement).closest('.menu-ficha, .mais-ficha')) setMenu(null) }
    const tecla = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null) }
    // o menu fica preso à tela, então sai de cena quando a página rola — menos no instante em que abriu
    const abriu = Date.now()
    const rolou = () => { if (Date.now() - abriu > 400) setMenu(null) }
    document.addEventListener('mousedown', fora); document.addEventListener('keydown', tecla); document.addEventListener('scroll', rolou, true)
    return () => { document.removeEventListener('mousedown', fora); document.removeEventListener('keydown', tecla); document.removeEventListener('scroll', rolou, true) }
  }, [menu])
  const ficha = livro.fichas.find(f => f.id === sel)
  const parecidas = useMemo(() => (editavel ? suspeitas(livro) : []), [livro.fichas, livro.distintas, editavel])

  function nova(tipo: Ficha['tipo']) {
    const id = uid()
    editarLivro(livro.id, l => { l.fichas.push({ id, tipo, nome: tipo === 'personagem' ? 'Novo personagem' : tipo === 'lugar' ? 'Novo lugar' : 'Novo objeto', apelidos: '', descricao: '', campos: [], tracos: {} }) })
    setSel(id)
    setGaleria(false); setLinguas(false)
  }

  return (
    <div className="universo">
      <aside className="capitulos">
        {(Object.keys(TIPOS) as Ficha['tipo'][]).map(tipo => (
          <Gaveta key={tipo} livro={livro} tipo={tipo} editavel={editavel} sel={!galeria && !linguas ? sel : null} menu={menu} setMenu={setMenu}
            nova={() => nova(tipo)} abrir={id => { setSel(id); setGaleria(false); setLinguas(false) }}
            pedirTroca={(ficha, para) => setTroca({ ficha, para })} />
        ))}
        <button className={'navegar' + (linguas ? ' ativo' : '')} aria-pressed={linguas} onClick={() => { setLinguas(true); setGaleria(false) }}>Línguas e alfabetos ({livro.linguas?.length ?? 0})</button>
        <button className={'navegar' + (galeria && !linguas ? ' ativo' : '')} aria-pressed={galeria && !linguas} onClick={() => { setGaleria(true); setLinguas(false) }}>Galeria do livro ({livro.imagens.length})</button>
      </aside>
      <div className="conteudo">
        {voltar && (
          <div className="aviso">
            <span><strong>{voltar.nome}</strong> agora está em {PARA_TIPO[voltar.para]}. Nada foi apagado.</span>
            <span className="acoes">
              <button className="link" onClick={() => { editarLivro(livro.id, l => desreclassificar(l, voltar.id, voltar.de, voltar.eraManual)); setVoltar(null) }}>Desfazer</button>
              <button className="icone" title="Fechar" onClick={() => setVoltar(null)}>×</button>
            </span>
          </div>
        )}
        {troca && (
          <Modal titulo="Alterar classificação da ficha?" onClose={() => setTroca(null)}>
            <p>A ficha <strong>{troca.ficha.nome}</strong> será transferida para <strong>{PARA_TIPO[troca.para]}</strong>. Tudo o que está preenchido continua na ficha: retrato, descrição, campos, características, imagens, relações e cenas.</p>
            <p className="troca-gaveta">{UM_TIPO[troca.ficha.tipo]} <span aria-hidden="true">→</span> {UM_TIPO[troca.para]}</p>
            <div className="rodape">
              <button onClick={() => setTroca(null)}>Cancelar</button>
              <button className="primario" onClick={() => {
                const { ficha, para } = troca
                editarLivro(livro.id, l => reclassificar(l, ficha.id, para))
                setVoltar({ id: ficha.id, nome: ficha.nome, de: ficha.tipo, para, eraManual: !!ficha.tipoManual })
                setTroca(null); setSel(ficha.id); setGaleria(false); setLinguas(false)
              }}>Confirmar</button>
            </div>
          </Modal>
        )}
        {parecidas.length > 0 && !galeria && !linguas && (
          <details className="bloco repetidas">
            <summary>Fichas que parecem repetidas ({parecidas.length})</summary>
            <p className="dica">Ao juntar, a primeira ficha fica e recebe tudo da segunda: nomes (como apelidos), campos, características, imagens, relações e cenas. Nada é apagado.</p>
            <ul>
              {parecidas.map(s => (
                <li key={chavePar(s.a.id, s.b.id)}>
                  <span><button className="link" onClick={() => setSel(s.a.id)}>{s.a.nome}</button> e <button className="link" onClick={() => setSel(s.b.id)}>{s.b.nome}</button> <small>{TIPOS[s.a.tipo]}{s.a.tipo !== s.b.tipo && ` / ${TIPOS[s.b.tipo]}`} · {s.motivo}</small></span>
                  <span>
                    <button onClick={() => { editarLivro(livro.id, l => juntar(l, s.a.id, s.b.id)); if (sel === s.b.id) setSel(s.a.id) }}>Juntar</button>
                    <button onClick={() => editarLivro(livro.id, l => { l.distintas = [...(l.distintas ?? []), chavePar(s.a.id, s.b.id)] })}>São diferentes</button>
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {linguas ? <Linguas livro={livro} editavel={editavel} /> : galeria ? (
          <>
            <h2>Galeria do livro</h2>
            {!livro.imagens.length && <p className="dica">Ainda não há imagens. Abra a ficha de um personagem para gerar ou importar referências.</p>}
            <div className="grade">
              {livro.imagens.map(i => { const f = livro.fichas.find(x => x.id === i.fichaId); return (
                <figure key={i.id} className={'cartao-img' + (f?.retratoId === i.id ? ' oficial' : '')}>
                  <Miniatura id={i.id} />
                  <figcaption>
                    {f ? <button className="link" title="Abrir a ficha" onClick={() => { setGaleria(false); setSel(f.id) }}>{f.nome}</button> : '—'}
                    {editavel ? <input value={i.fase ?? ''} placeholder="Legenda (ex.: epílogo, envelhecido)" aria-label="Legenda da imagem" onChange={e => editarLivro(livro.id, l => { l.imagens.find(x => x.id === i.id)!.fase = e.target.value || undefined })} /> : i.fase && <small>{i.fase}</small>}
                    {editavel && <select value={i.capituloId ?? ''} aria-label="Capítulo" onChange={e => editarLivro(livro.id, l => { l.imagens.find(x => x.id === i.id)!.capituloId = e.target.value || undefined })}><option value="">Sem capítulo</option>{livro.capitulos.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select>}
                    <span className="botoes">
                      {editavel && f && f.retratoId !== i.id && <button onClick={() => editarLivro(livro.id, l => { l.fichas.find(x => x.id === f.id)!.retratoId = i.id })}>Tornar oficial</button>}
                      {editavel && <button className="perigo" onClick={async () => { if (!(await confirmar('Excluir esta imagem da galeria?'))) return; editarLivro(livro.id, l => { l.imagens = l.imagens.filter(x => x.id !== i.id); l.imagens.forEach(x => { if (x.refId === i.id) delete x.refId }); l.fichas.forEach(x => { if (x.retratoId === i.id) delete x.retratoId }) }); apagarImagem(i.id) }}>Excluir</button>}
                    </span>
                  </figcaption>
                </figure>
              ) })}
            </div>
          </>
        ) : ficha ? <FichaView key={ficha.id} livro={livro} ficha={ficha} editavel={editavel} aoExcluir={() => setSel(null)} /> : (
          <div>
            <p className="dica">Crie uma ficha de personagem, lugar ou objeto para organizar o seu universo, ou use “✦ Montar universo” para tirá-las do manuscrito.</p>
            {editavel && <div className="vazio-acoes"><button className="primario" onClick={() => nova('personagem')}>Novo personagem</button><button onClick={() => nova('lugar')}>Novo lugar</button><button onClick={() => nova('objeto')}>Novo objeto</button></div>}
          </div>
        )}
      </div>
    </div>
  )
}

/**
 * Uma gaveta da barra lateral (Personagens, Lugares ou Objetos): a lista na ordem que o autor
 * quiser — arrastando pelo pegador, ou com as setas quando ele está no teclado — e o menu "···"
 * de cada ficha, que leva à troca de gaveta.
 */
function Gaveta({ livro, tipo, sel, editavel, menu, setMenu, nova, abrir, pedirTroca }: {
  livro: Livro; tipo: Ficha['tipo']; sel: string | null; editavel: boolean
  menu: { id: string; x: number; y: number } | null; setMenu(m: { id: string; x: number; y: number } | null): void
  nova(): void; abrir(id: string): void; pedirTroca(f: Ficha, para: Ficha['tipo']): void
}) {
  const editarLivro = useApp(s => s.editarLivro)
  const lista = livro.fichas.filter(f => f.tipo === tipo)
  const ol = useRef<HTMLOListElement>(null)
  const [pega, setPega] = useState<string | null>(null)
  const levar = (id: string, destino: number) => editarLivro(livro.id, l => mover(l, id, destino))
  const aoArrastar = (e: React.PointerEvent) => {
    if (!pega) return
    const itens = [...(ol.current?.children ?? [])] as HTMLElement[]
    const atual = itens.findIndex(li => li.dataset.id === pega)
    let destino = atual
    itens.forEach((li, i) => { const r = li.getBoundingClientRect(); if (e.clientY >= r.top && e.clientY <= r.bottom) destino = i })
    if (atual >= 0 && destino !== atual) levar(pega, destino)
  }
  return (
    <div className={'gaveta' + (pega ? ' arrastando' : '')}>
      <h4>{TIPOS[tipo]} {editavel && <button className="mini-mais" onClick={nova} title={`Nova ficha em ${TIPOS[tipo]}`} aria-label={`Nova ficha em ${TIPOS[tipo]}`}>+</button>}</h4>
      <ol ref={ol}>
        {lista.map((f, i) => (
          <li key={f.id} data-id={f.id} className={(f.id === sel ? 'ativo' : '') + (f.id === pega ? ' pega' : '')}>
            {editavel && lista.length > 1 && (
              <button className="pegador" title="Arrastar para mudar a ordem (ou use as setas)" aria-label={`Mudar a ordem de ${f.nome}`}
                onPointerDown={e => { e.preventDefault(); try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* ponteiro que o navegador não captura */ } setPega(f.id) }}
                onPointerMove={aoArrastar}
                onPointerUp={() => setPega(null)} onPointerCancel={() => setPega(null)}
                onKeyDown={e => { if (e.key === 'ArrowUp') { e.preventDefault(); levar(f.id, i - 1) } if (e.key === 'ArrowDown') { e.preventDefault(); levar(f.id, i + 1) } }}>⠿</button>
            )}
            <button className="nome linha" onClick={() => abrir(f.id)}><Retrato id={f.retratoId} nome={f.nome} tam={28} /> {f.nome}</button>
            {editavel && (
              <button className="mais-ficha" title="Opções da ficha" aria-label={`Opções de ${f.nome}`} aria-haspopup="menu" aria-expanded={menu?.id === f.id}
                onClick={e => { const r = e.currentTarget.getBoundingClientRect(); setMenu(menu?.id === f.id ? null : { id: f.id, x: r.right, y: r.bottom }) }}>···</button>
            )}
            {menu?.id === f.id && createPortal(
              <div className="menu-ficha" role="menu" style={{ top: Math.min(menu.y + 4, innerHeight - 170), left: Math.max(8, Math.min(menu.x - 200, innerWidth - 208)) }}>
                <p>Alterar classificação para</p>
                {(Object.keys(TIPOS) as Ficha['tipo'][]).map(t => (
                  <button key={t} role="menuitem" disabled={t === f.tipo} onClick={() => { setMenu(null); pedirTroca(f, t) }}>
                    {UM_TIPO[t]}{t === f.tipo && <small>(atual)</small>}
                  </button>
                ))}
              </div>, document.body)}
          </li>
        ))}
      </ol>
    </div>
  )
}

function Miniatura({ id }: { id: string }) {
  const src = useImagem(id)
  return src ? <img src={src} alt="" /> : <div className="img-vazia" />
}

/** A ficha inteira, como se vê e se edita no Universo. O Painel narrativo usa a mesma, na janela sobre o mural. */
export function FichaView({ livro, ficha, editavel, aoExcluir }: { livro: Livro; ficha: Ficha; editavel: boolean; aoExcluir(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [gerando, setGerando] = useState<{ refId?: string; base?: Imagem } | null>(null)
  const [erro, setErro] = useState('')
  const arquivo = useRef<HTMLInputElement>(null)
  const mudar = (fn: (f: Ficha) => void) => editarLivro(livro.id, l => { const f = l.fichas.find(x => x.id === ficha.id); if (f) fn(f) })
  const personagem = ficha.tipo === 'personagem'
  const imagens = livro.imagens.filter(i => i.fichaId === ficha.id)
  // o que o manuscrito diz sobre a aparência: lido sozinho, sem o autor pedir
  const outros = livro.fichas.filter(f => f.tipo === 'personagem' && f.id !== ficha.id).map(f => f.nome + f.apelidos).join('|')
  const pistas = useMemo(() => (personagem ? analisar(livro, ficha) : []), [ficha.id, ficha.nome, ficha.apelidos, outros, chaveTexto(livro)])
  const preenchidos = TRACOS.filter(t => ficha.tracos[t.chave]?.valor).length
  const certas = TRACOS.flatMap(t => (ficha.tracos[t.chave] ? [] : pistas.filter(p => p.chave === t.chave && p.forca === 'forte').slice(0, 1)))
  const tecnica = FICHA_TECNICA[ficha.tipo]
  const faltam = tecnica.filter(t => !ficha.campos.some(c => c.rotulo.trim().toLowerCase() === t.rotulo.toLowerCase()))

  async function aoEnviar(f?: File) {
    if (!f) return
    try {
      const id = uid()
      await salvarImagem(id, await importarArquivo(f))
      editarLivro(livro.id, l => { l.imagens.push({ id, fichaId: ficha.id, origem: 'importada', criadaEm: Date.now() }); const fx = l.fichas.find(x => x.id === ficha.id)!; if (!fx.retratoId) fx.retratoId = id })
      setErro('')
    } catch (e) { setErro((e as Error).message) }
  }
  async function excluirImagem(id: string) {
    if (!(await confirmar('Excluir esta imagem da galeria?'))) return
    editarLivro(livro.id, l => {
      l.imagens = l.imagens.filter(i => i.id !== id)
      l.imagens.forEach(i => { if (i.refId === id) delete i.refId })
      l.fichas.forEach(f => { if (f.retratoId === id) delete f.retratoId })
    })
    apagarImagem(id)
  }
  async function download(img: Imagem, tipo: 'png' | 'jpeg') {
    const d = await carregarImagem(img.id)
    if (d) baixar(await converter(d, tipo), `${arquivoSeguro(ficha.nome)}.${tipo === 'jpeg' ? 'jpg' : 'png'}`)
  }

  return (
    <>
      <div className="ficha-topo">
        <Retrato id={ficha.retratoId} nome={ficha.nome} tam={120} />
        <div className="campos">
          <input className="nome-ficha" value={ficha.nome} disabled={!editavel} aria-label="Nome" onChange={e => mudar(f => { f.nome = e.target.value })} />
          <label>Apelidos e outros nomes (separados por vírgula)<input value={ficha.apelidos} disabled={!editavel} onChange={e => mudar(f => { f.apelidos = e.target.value })} /></label>
          <label>Descrição<textarea rows={3} value={ficha.descricao} disabled={!editavel} onChange={e => mudar(f => { f.descricao = e.target.value })} /></label>
        </div>
      </div>

      {personagem && (
        <section>
          <div className="secao-topo">
            <h3>Características físicas</h3>
            {editavel && certas.length > 0 && <button className="primario" onClick={() => mudar(f => { for (const s of certas) if (!f.tracos[s.chave]) f.tracos[s.chave] = { valor: s.valor, origem: 'manuscrito', trecho: s.trecho, capituloId: s.capituloId } })}>Preencher com o manuscrito ({certas.length})</button>}
          </div>
          <p className="dica">{preenchidos} de {TRACOS.length} preenchidas.{preenchidos < TRACOS.length && ' Onde o manuscrito descreve o personagem, a citação aparece abaixo do campo; onde ele não diz nada, a escolha é sua.'}</p>
          <table className="tracos">
            <tbody>
              {TRACOS.map(t => {
                const tr = ficha.tracos[t.chave]
                const achadas = tr ? [] : pistas.filter(p => p.chave === t.chave).slice(0, 2)
                return (
                  <tr key={t.chave}>
                    <th>{t.rotulo}</th>
                    <td>
                      <input value={tr?.valor ?? ''} disabled={!editavel} placeholder={`ex.: ${t.exemplo}`} aria-label={t.rotulo}
                        onChange={e => mudar(f => { const v = e.target.value; if (!v) delete f.tracos[t.chave]; else f.tracos[t.chave] = { valor: v, origem: f.tracos[t.chave]?.origem === 'criativa' ? 'criativa' : 'autor' } })} />
                      {tr?.trecho && <q className="trecho">{tr.trecho}</q>}
                      {achadas.map((s, i) => (
                        <div key={i} className="pista">
                          <div><strong>{s.forca === 'forte' ? 'O manuscrito diz:' : 'Pode ser (confira):'}</strong> {s.valor} <small>({s.capitulo})</small><q className="trecho">{s.trecho}</q></div>
                          {editavel && <button onClick={() => mudar(f => { f.tracos[s.chave] = { valor: s.valor, origem: 'manuscrito', trecho: s.trecho, capituloId: s.capituloId } })}>Usar na ficha</button>}
                        </div>
                      ))}
                    </td>
                    <td className="origem">
                      {tr ? <span className={'etiqueta ' + tr.origem}>{ORIGEM[tr.origem]}</span> : <span className="etiqueta ausente">{achadas.length ? 'Sugestão disponível' : 'Falta preencher'}</span>}
                      {tr && tr.origem !== 'manuscrito' && editavel && (
                        <label className="check"><input type="checkbox" checked={tr.origem === 'criativa'} onChange={e => mudar(f => { f.tracos[t.chave].origem = e.target.checked ? 'criativa' : 'autor' })} /> escolha criativa</label>
                      )}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </section>
      )}

      {!personagem && preenchidos > 0 && (
        <details className="bloco guardados">
          <summary>Características físicas guardadas ({preenchidos})</summary>
          <p className="dica">Ficaram de quando esta ficha era um personagem. Nada foi apagado: se ela voltar para Personagens, voltam para o lugar de sempre.</p>
          <ul>{TRACOS.filter(t => ficha.tracos[t.chave]?.valor).map(t => <li key={t.chave}><strong>{t.rotulo}:</strong> {ficha.tracos[t.chave].valor}</li>)}</ul>
        </details>
      )}

      <section>
        <div className="secao-topo">
          <h3>Ficha técnica</h3>
          {editavel && <button onClick={() => mudar(f => { f.campos.push({ rotulo: 'Novo campo', valor: '' }) })}>+ Campo</button>}
        </div>
        {ficha.campos.map((c, i) => (
          <div key={i} className="campo-livre">
            <input value={c.rotulo} disabled={!editavel} aria-label="Nome do campo" onChange={e => mudar(f => { f.campos[i].rotulo = e.target.value })} />
            <input value={c.valor} disabled={!editavel} aria-label="Valor" placeholder={`Falta preencher${tecnica.find(t => t.rotulo.toLowerCase() === c.rotulo.trim().toLowerCase()) ? ' — ex.: ' + tecnica.find(t => t.rotulo.toLowerCase() === c.rotulo.trim().toLowerCase())!.exemplo : ''}`} onChange={e => mudar(f => { f.campos[i].valor = e.target.value })} />
            {editavel && <button className="icone" title="Remover campo" onClick={() => mudar(f => { f.campos.splice(i, 1) })}>×</button>}
          </div>
        ))}
        {editavel && faltam.length > 0 && (
          <div className="faltam">
            <p className="dica">O manuscrito não trouxe estes dados. Sugestão de preenchimento:</p>
            <div className="chips">{faltam.map(t => <button key={t.rotulo} title={`Ex.: ${t.exemplo}`} onClick={() => mudar(f => { f.campos.push({ rotulo: t.rotulo, valor: '' }) })}>+ {t.rotulo}</button>)}</div>
          </div>
        )}
      </section>

      <section>
        <div className="secao-topo">
          <h3>Galeria {imagens.length > 0 && `(${imagens.length})`}</h3>
          {editavel && (
            <span className="acoes">
              <button className="primario" onClick={() => setGerando({})}>Gerar imagem</button>
              <button onClick={() => arquivo.current?.click()}>Importar imagem</button>
              <input ref={arquivo} type="file" accept="image/*" hidden onChange={e => { aoEnviar(e.target.files?.[0]); e.target.value = '' }} />
            </span>
          )}
        </div>
        {erro && <div className="aviso erro">{erro}</div>}
        {!imagens.length && <p className="dica">Nenhuma imagem ainda. As referências visuais ficam guardadas aqui, sem alterar a ficha nem o texto.</p>}
        <div className="grade">
          {imagens.map(img => (
            <figure key={img.id} className={'cartao-img' + (ficha.retratoId === img.id ? ' oficial' : '')}>
              <Miniatura id={img.id} />
              <figcaption>
                {ficha.retratoId === img.id && <span className="etiqueta manuscrito">{personagem ? 'Retrato oficial' : 'Imagem de perfil'}</span>}
                <small>{img.origem === 'gerada' ? `${img.estilo} · ${img.enquadramento}` : 'Importada'} · {data(img.criadaEm)}</small>
                {editavel ? (
                  <>
                    <input value={img.fase ?? ''} placeholder="Fase (ex.: após a batalha)" aria-label="Fase narrativa" onChange={e => editarLivro(livro.id, l => { l.imagens.find(i => i.id === img.id)!.fase = e.target.value })} />
                    <select value={img.capituloId ?? ''} aria-label="Capítulo" onChange={e => editarLivro(livro.id, l => { l.imagens.find(i => i.id === img.id)!.capituloId = e.target.value || undefined })}>
                      <option value="">Sem capítulo</option>{livro.capitulos.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                    </select>
                    <select value={img.cenaId ?? ''} aria-label="Cena" onChange={e => editarLivro(livro.id, l => { l.imagens.find(i => i.id === img.id)!.cenaId = e.target.value || undefined })}>
                      <option value="">Sem cena</option>{livro.cenas.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}
                    </select>
                  </>
                ) : img.fase && <small>{img.fase}</small>}
                <span className="botoes">
                  {editavel && ficha.retratoId !== img.id && <button onClick={() => mudar(f => { f.retratoId = img.id })}>Tornar oficial</button>}
                  <button onClick={() => download(img, 'png')}>PNG</button>
                  <button onClick={() => download(img, 'jpeg')}>JPEG</button>
                  {editavel && <button onClick={() => setGerando({ refId: img.id, base: img })} title="Gerar nova versão usando esta como referência">Nova versão</button>}
                  {editavel && <button className="perigo" onClick={() => excluirImagem(img.id)}>Excluir</button>}
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
      </section>

      {editavel && livro.fichas.length > 1 && (
        <p className="juntar-com">
          <select value="" aria-label="Juntar outra ficha a esta" onChange={async e => { const o = livro.fichas.find(f => f.id === e.target.value); if (o && await confirmar(`Juntar “${o.nome}” a “${ficha.nome}”? A ficha “${o.nome}” deixa de existir e tudo o que ela tem passa para esta.`, 'Juntar', false)) editarLivro(livro.id, l => juntar(l, ficha.id, o.id)) }}>
            <option value="">Juntar outra ficha a esta…</option>
            {livro.fichas.filter(f => f.id !== ficha.id).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')).map(f => <option key={f.id} value={f.id}>{f.nome} ({TIPOS[f.tipo]})</option>)}
          </select>
        </p>
      )}
      {editavel && (
        <p><button className="link perigo" onClick={async () => { if (await confirmar(`Excluir a ficha “${ficha.nome}” e as imagens dela?`)) { imagens.forEach(i => apagarImagem(i.id)); editarLivro(livro.id, l => { l.fichas = l.fichas.filter(f => f.id !== ficha.id); l.imagens = l.imagens.filter(i => i.fichaId !== ficha.id); l.relacoes = l.relacoes.filter(r => r.a !== ficha.id && r.b !== ficha.id); l.cenas.forEach(c => { c.personagens = c.personagens.filter(p => p !== ficha.id) }) }); aoExcluir() } }}>Excluir ficha</button></p>
      )}
      {gerando && <Gerador livro={livro} ficha={ficha} inicial={gerando} onClose={() => setGerando(null)} />}
    </>
  )
}

function Gerador({ livro, ficha, inicial, onClose }: { livro: Livro; ficha: Ficha; inicial: { refId?: string; base?: Imagem }; onClose(): void }) {
  const { sub, setSub, config, editarLivro } = useApp()
  const [tracos, setTracos] = useState<Record<string, string>>(() => Object.fromEntries(TRACOS.map(t => [t.chave, ficha.tracos[t.chave]?.valor ?? ''])))
  const [op, setOp] = useState<Opcoes>({ estilo: inicial.base?.estilo ?? 'Realista', enquadramento: (inicial.base?.enquadramento as Opcoes['enquadramento']) ?? 'Retrato', expressao: 'Neutra', vestimenta: '', contexto: '' })
  const [refId, setRefId] = useState(inicial.refId ?? '')
  const [fase, setFase] = useState('')
  const [capituloId, setCapituloId] = useState('')
  const [cenaId, setCenaId] = useState('')
  const [atualizarFicha, setAtualizarFicha] = useState(false)
  const [autorizo, setAutorizo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const [previa, setPrevia] = useState<{ dataUrl: string; seed: number; prompt: string; ilustracao: boolean; gratis?: boolean } | null>(null)
  const [motor, setMotor] = useState<Motor | null>(null)
  useEffect(() => { void motorDe(config).then(setMotor) }, [config.provedor])
  const personagem = ficha.tipo === 'personagem'
  // lugar e objeto: a descrição visual parte do que a ficha já sabe
  const campo = (r: string) => ficha.campos.find(c => c.rotulo.trim().toLowerCase() === r.toLowerCase())?.valor.trim() ?? ''
  const [visual, setVisual] = useState(() => [ficha.nome, campo('Tipo') && `(${campo('Tipo').toLowerCase()})`, campo('Aparência') || campo('Aparência e atmosfera'), /^Primeira aparição em “/.test(ficha.descricao) ? '' : ficha.descricao].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim())
  const emVoo = useRef(false)

  const cr = creditos(sub)
  const externo = motor === 'externo' || motor === 'strella'
  const prompt = personagem ? montarPrompt(tracos, op) : montarPromptItem(ficha.tipo as 'lugar' | 'objeto', visual, op.estilo, op.contexto)
  const alto = personagem && op.enquadramento === 'Corpo inteiro'
  const ref = livro.imagens.find(i => i.id === refId)
  const refs = livro.imagens.filter(i => i.fichaId === ficha.id)
  let servico = ''
  try { servico = new URL(config.endpoint).host } catch { servico = config.endpoint }

  async function gerarAgora() {
    if (emVoo.current) return // evita cobrança duplicada em cliques repetidos
    if (cr.saldo < 1) { setErro('Você não tem créditos de imagem disponíveis. Nada foi enviado.'); return }
    emVoo.current = true
    setOcupado(true)
    setErro('')
    try {
      // usar a mesma semente da referência mantém a identidade visual no gerador de demonstração
      const seed = ref?.seed !== undefined ? ref.seed : Math.floor(Math.random() * 1e9)
      // a imagem de referência vai junto para a Strella, para a nova versão manter o mesmo rosto
      const base = ref ? await carregarImagem(ref.id).catch(() => undefined) : undefined
      const r = await gerar(config, prompt, alto, personagem ? () => desenhar(tracos, op, seed) : undefined, base, { id: livro.id, titulo: livro.titulo })
      if (!r.gratis && !r.contado) setSub(s => consumirCredito(s)) // só desconta depois que a imagem chegou; a ilustração de demonstração não gasta
      setPrevia({ ...r, seed, prompt })
    } catch (e) {
      setErro((e as Error).message + ' Nenhum crédito foi descontado.')
    } finally {
      emVoo.current = false
      setOcupado(false)
    }
  }

  async function salvar(oficial: boolean) {
    if (!previa) return
    const id = uid()
    await salvarImagem(id, previa.dataUrl)
    editarLivro(livro.id, l => {
      l.imagens.push({ id, fichaId: ficha.id, origem: 'gerada', estilo: op.estilo, enquadramento: op.enquadramento, expressao: op.expressao, prompt: previa.prompt, seed: previa.seed, refId: refId || undefined, capituloId: capituloId || undefined, cenaId: cenaId || undefined, fase: fase || undefined, criadaEm: Date.now() })
      const f = l.fichas.find(x => x.id === ficha.id)!
      if (oficial || !f.retratoId) f.retratoId = id
      // a ficha só muda se o autor pedir; a imagem em si nunca altera características
      if (atualizarFicha) for (const t of TRACOS) {
        const v = tracos[t.chave].trim(), atual = f.tracos[t.chave]
        if (!v) delete f.tracos[t.chave]
        else if (v !== atual?.valor) f.tracos[t.chave] = { valor: v, origem: 'autor' }
      }
    })
    onClose()
  }

  /** A nova versão toma o lugar da imagem de referência: mesma posição na galeria, mesmos vínculos, e continua retrato se já era. */
  async function substituir() {
    if (!previa || !ref) return
    if (!(await confirmar('A imagem de referência será trocada pela nova versão. A anterior deixa de existir neste livro.', 'Substituir'))) return
    await salvarImagem(ref.id, previa.dataUrl)
    editarLivro(livro.id, l => {
      const i = l.imagens.find(x => x.id === ref.id)
      if (i) Object.assign(i, { origem: 'gerada', estilo: op.estilo, enquadramento: op.enquadramento, expressao: op.expressao, prompt: previa.prompt, seed: previa.seed, criadaEm: Date.now() })
    })
    onClose()
  }

  return (
    <Modal titulo={`Gerar imagem · ${ficha.nome}`} onClose={onClose} largo>
      {previa ? (
        <div className="previa">
          <img src={previa.dataUrl} alt={`Prévia de ${ficha.nome}`} />
          <div>
            <p><strong>Prévia gerada.</strong> {previa.gratis ? 'É uma ilustração: nenhum crédito foi usado.' : '1 crédito foi usado.'} Saldo: {cr.saldo}.</p>
            {previa.ilustracao && motor === 'strella' && <p className="dica">Esta é uma ilustração desenhada pela Strella. Imagens realistas dependem de o serviço de IA ter cota de geração de imagens.</p>}
            <p className="dica">A imagem é uma referência de apoio: não altera a ficha nem o manuscrito. Semelhança entre versões é um objetivo, não uma garantia.</p>
            <div className="coluna">
              <button className="primario" onClick={() => salvar(false)}>Salvar na galeria</button>
              <button onClick={() => salvar(true)}>{personagem ? 'Salvar como retrato oficial' : 'Salvar como imagem de perfil'}</button>
              {ref && <button onClick={substituir} title="A nova versão toma o lugar da imagem de referência na galeria">Substituir a imagem de referência</button>}
              <button onClick={() => setPrevia(null)}>Descartar e ajustar</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="gerador">
          <div>
            <h4>1. Confirme a aparência</h4>
            {!personagem && <label>O que deve aparecer<textarea rows={6} value={visual} onChange={e => setVisual(e.target.value)} placeholder={ficha.tipo === 'lugar' ? 'Ex.: bairro de periferia à noite, ruas estreitas, postes de luz amarela' : 'Ex.: Opala preto dos anos 70, lataria gasta, faróis redondos'} /></label>}
            {personagem && TRACOS.map(t => {
              const tr = ficha.tracos[t.chave]
              return (
                <label key={t.chave} className="traco-linha">
                  <span>{t.rotulo} {!tracos[t.chave].trim() ? <em className="etiqueta ausente">Ausente</em> : tr && tracos[t.chave] === tr.valor ? <em className={'etiqueta ' + tr.origem}>{ORIGEM[tr.origem]}</em> : <em className="etiqueta autor">Ajuste desta geração</em>}</span>
                  <input value={tracos[t.chave]} onChange={e => setTracos({ ...tracos, [t.chave]: e.target.value })} placeholder="Deixe em branco para o gerador escolher" />
                  {tr?.trecho && tracos[t.chave] === tr.valor && <q className="trecho">{tr.trecho}</q>}
                </label>
              )
            })}
            {personagem && <label className="check"><input type="checkbox" checked={atualizarFicha} onChange={e => setAtualizarFicha(e.target.checked)} /> Gravar estes ajustes também na ficha</label>}
          </div>
          <div>
            <h4>2. Escolha o estilo</h4>
            <div className="chips">{ESTILOS.map(e => <button key={e} className={op.estilo === e ? 'ativo' : ''} onClick={() => setOp({ ...op, estilo: e })}>{e}</button>)}</div>
            {personagem && <div className="duas">
              <label>Enquadramento<select value={op.enquadramento} onChange={e => setOp({ ...op, enquadramento: e.target.value as Opcoes['enquadramento'] })}><option>Retrato</option><option>Corpo inteiro</option></select></label>
              <label>Expressão<select value={op.expressao} onChange={e => setOp({ ...op, expressao: e.target.value })}>{EXPRESSOES.map(x => <option key={x}>{x}</option>)}</select></label>
            </div>}
            {personagem && <label>Vestimenta<input value={op.vestimenta} onChange={e => setOp({ ...op, vestimenta: e.target.value })} placeholder="Ex.: capa de viagem verde" /></label>}
            <label>Contexto<input value={op.contexto} onChange={e => setOp({ ...op, contexto: e.target.value })} placeholder="Ex.: taverna à noite" /></label>
            {refs.length > 0 && <label>Imagem de referência<select value={refId} onChange={e => setRefId(e.target.value)}><option value="">Nenhuma</option>{refs.map((i, n) => <option key={i.id} value={i.id}>{i.fase || `Imagem ${n + 1}`} ({i.origem})</option>)}</select></label>}
            {ref && motor === 'strella' && <p className="dica">A imagem de referência escolhida é enviada à Strella junto com a descrição, para a nova versão manter a aparência. Ela não é guardada pelo serviço.</p>}
            {ref && motor === 'externo' && <p className="dica">O serviço externo recebe só a descrição: a imagem de referência não é enviada a ele.</p>}
            <h4>3. Vincule à história (opcional)</h4>
            <label>Fase narrativa<input value={fase} onChange={e => setFase(e.target.value)} placeholder="Ex.: epílogo, envelhecido" /></label>
            <div className="duas">
              <label>Capítulo<select value={capituloId} onChange={e => setCapituloId(e.target.value)}><option value="">—</option>{livro.capitulos.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
              <label>Cena<select value={cenaId} onChange={e => setCenaId(e.target.value)}><option value="">—</option>{livro.cenas.map(c => <option key={c.id} value={c.id}>{c.titulo}</option>)}</select></label>
            </div>
          </div>
          <div className="envio">
            <h4>4. Revise e gere</h4>
            <p className="prompt">{prompt}</p>
            <p>Custo: <strong>1 crédito</strong> · Saldo: <strong>{cr.saldo} de {cr.limite}</strong>{` · renova em ${data(cr.renova)}`}</p>
            {externo ? (
              <label className="check autorizacao">
                <input type="checkbox" checked={autorizo} onChange={e => setAutorizo(e.target.checked)} />
                <span>Autorizo o envio <strong>somente da descrição acima</strong> {motor === 'strella' ? <>ao serviço de IA da <strong>Strella (Google Gemini)</strong></> : <>ao serviço externo <strong>{servico}</strong></>} para gerar esta imagem. O manuscrito {personagem && 'e o nome do personagem '}não {personagem ? 'são enviados' : 'é enviado'}{ref ? '; a imagem de referência também não é enviada' : ''}. O uso da imagem segue os termos desse serviço.</span>
              </label>
            ) : personagem ? <p className="dica">Gerador de demonstração: ilustração simples feita neste computador, sem envio de dados. A Strella não está disponível agora.</p> : <div className="aviso">A imagem de lugares e objetos é criada pela Strella, que não está disponível agora.</div>}
            {cr.saldo < 1 && <div className="aviso">Sem créditos de imagem neste período{cr.renova ? ` (renovam em ${data(cr.renova)})` : ''}. A solicitação não será enviada.</div>}
            {erro && <div className="aviso erro">{erro}</div>}
            {ocupado && motor !== 'demo' && <Progresso rotulo="Criando a imagem" estimativa={60} />}
            <div className="rodape">
              <button onClick={onClose}>Cancelar</button>
              <button className="primario" disabled={ocupado || motor === null || cr.saldo < 1 || (externo && !autorizo) || (!personagem && !visual.trim())} onClick={gerarAgora}>{ocupado ? 'Gerando…' : 'Gerar imagem (1 crédito)'}</button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  )
}

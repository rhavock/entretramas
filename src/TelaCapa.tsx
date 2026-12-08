import { useEffect, useRef, useState } from 'react'
import type { Capa as TCapa, Livro } from './types'
import { apagarImagem, carregarImagem, salvarImagem, uid, useApp } from './store'
import { capaDe, capaJpeg, capaPdf, DESTINOS, FONTES_CAPA, LOMBADA_MINIMA, medidasDe, MODELOS, PALETAS, PAPEIS, renderizar } from './capa'
import { medirLivro } from './medir'
import { paginaDe } from './pagina'
import { arquivoSeguro, baixar } from './ui'
import Livro3D from './Livro3D'

const NOMES_PALETAS = ['Azul-marinho e ouro', 'Preto e vermelho', 'Vinho e dourado', 'Creme e vinho', 'Verde-petróleo e âmbar', 'Verde-musgo e ouro']
const num = (n: number, casas = 1) => n.toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: casas })

/** Arte da capa: guarda em boa resolução (até 3.000 px), porque vai para a gráfica a 300 dpi. */
async function lerArte(f: File): Promise<string> {
  const url = URL.createObjectURL(f)
  try {
    const img = await new Promise<HTMLImageElement>((ok, erro) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => erro(new Error('Este arquivo não é uma imagem que o navegador consiga abrir.')); i.src = url })
    const k = Math.min(1, 3000 / Math.max(img.width, img.height))
    const c = document.createElement('canvas')
    c.width = Math.round(img.width * k)
    c.height = Math.round(img.height * k)
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
    return c.toDataURL('image/jpeg', 0.92)
  } finally { URL.revokeObjectURL(url) }
}

export default function Capa({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const { editarLivro } = useApp()
  const c = capaDe(livro), pg = paginaDe(livro)
  const [miolo, setMiolo] = useState<number | null>(null)
  const [vista, setVista] = useState<'frente' | 'aberta'>('aberta')
  const [previa, setPrevia] = useState('')
  const [msg, setMsg] = useState('')
  const [em3d, setEm3d] = useState(false)
  const [arteLarg, setArteLarg] = useState(0)
  const arquivo = useRef<HTMLInputElement>(null)
  const mudar = (p: Partial<TCapa>) => editarLivro(livro.id, l => { l.capa = { ...capaDe(l), ...p } })

  // número de páginas do miolo, o mesmo da prévia do Manuscrito e do PDF
  useEffect(() => {
    let vivo = true
    void medirLivro(livro, () => vivo).then(r => { if (r && vivo) setMiolo(r.total) })
    return () => { vivo = false }
  }, [livro.capitulos, livro.pagina])

  const paginas = c.paginas || miolo || 0
  const m = medidasDe(livro, paginas, 5)
  const chave = JSON.stringify([livro.capa, livro.titulo, livro.autor, pg.largura, pg.altura, paginas, vista])
  useEffect(() => {
    let vivo = true
    const t = setTimeout(async () => {
      const total = vista === 'aberta' ? m.larg * 2 + m.lombada + 10 : m.larg
      const cv = await renderizar(livro, m, vista, (vista === 'aberta' ? 1500 : 800) / total, true)
      if (vivo) setPrevia(cv.toDataURL('image/jpeg', 0.9))
    }, 160)
    return () => { vivo = false; clearTimeout(t) }
  }, [chave])
  useEffect(() => {
    setArteLarg(0)
    if (c.imagemId) void carregarImagem(c.imagemId).then(d => { if (!d) return; const i = new Image(); i.onload = () => setArteLarg(i.width); i.src = d })
  }, [c.imagemId])

  async function trocarArte(dados: string) {
    const id = uid()
    await salvarImagem(id, dados)
    if (c.imagemId) void apagarImagem(c.imagemId)
    mudar({ imagemId: id })
  }
  async function rodar(rotulo: string, fn: () => Promise<string>) {
    setMsg(`Gerando ${rotulo}…`)
    try { setMsg(await fn()) } catch (e) { setMsg(`Falha ao gerar ${rotulo}: ${(e as Error).message}`) }
  }
  const nome = arquivoSeguro(livro.titulo)
  // a arte precisa de uns 300 pontos por polegada na largura que ocupa
  const precisa = Math.round((c.imagemEm === 'aberta' ? m.larg * 2 + m.lombada + 10 : c.imagemEm === 'janela' ? m.larg * 0.6 : m.larg + 5) / 25.4 * 300)
  const papel = PAPEIS.find(p => p.id === c.papel) ?? PAPEIS[0]

  return (
    <div className="conteudo solto capa-tela">
      <div className="capa-controles">
        <h2>Capa</h2>
        <fieldset disabled={!editavel}>
          <section className="bloco">
            <h3>Modelo e cores</h3>
            <div className="capa-modelos">{MODELOS.map(mo => <button key={mo.id} className={c.modelo === mo.id ? 'ativo' : ''} onClick={() => mudar({ modelo: mo.id })}>{mo.nome}</button>)}</div>
            <div className="capa-paletas">{PALETAS.map(([f, t, d], i) => <button key={f + d} title={NOMES_PALETAS[i]} aria-label={`Usar a combinação ${NOMES_PALETAS[i]}`} style={{ background: `linear-gradient(135deg, ${f} 0 60%, ${d} 60% 80%, ${t} 80%)` }} onClick={() => mudar({ fundo: f, tinta: t, destaque: d })} />)}</div>
            <div className="capa-linha">
              <label>Fundo<input type="color" value={c.fundo} onChange={e => mudar({ fundo: e.target.value })} /></label>
              <label>Texto<input type="color" value={c.tinta} onChange={e => mudar({ tinta: e.target.value })} /></label>
              <label>Destaque<input type="color" value={c.destaque} onChange={e => mudar({ destaque: e.target.value })} /></label>
              <label className="cresce">Fonte<select value={c.fonte} onChange={e => mudar({ fonte: e.target.value })}>{FONTES_CAPA.map(f => <option key={f}>{f}</option>)}</select></label>
            </div>
            <p className="dica">O título e o nome do autor vêm do topo da oficina.</p>
          </section>

          <section className="bloco">
            <h3>Arte</h3>
            <div className="capa-linha">
              <button onClick={() => arquivo.current?.click()}>{c.imagemId ? 'Trocar imagem' : 'Enviar imagem'}</button>
              {livro.imagens.length > 0 && (
                <select value="" aria-label="Usar imagem da galeria" onChange={async e => { const d = await carregarImagem(e.target.value); if (d) await trocarArte(d) }}>
                  <option value="">Usar da galeria do livro…</option>
                  {livro.imagens.map(i => <option key={i.id} value={i.id}>{livro.fichas.find(f => f.id === i.fichaId)?.nome ?? 'Imagem'}{i.fase ? ` · ${i.fase}` : ''}</option>)}
                </select>
              )}
              {c.imagemId && <button className="link perigo" onClick={() => { void apagarImagem(c.imagemId!); mudar({ imagemId: undefined }) }}>Remover</button>}
              <input ref={arquivo} type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { await trocarArte(await lerArte(f)); setMsg('') } catch (er) { setMsg((er as Error).message) } }} />
            </div>
            {c.imagemId && (
              <>
                <div className="capa-linha">
                  <label className="cresce">Onde a arte aparece
                    <select value={c.imagemEm} onChange={e => mudar({ imagemEm: e.target.value as TCapa['imagemEm'] })}>
                      <option value="capa">Cobre a capa</option>
                      <option value="aberta">Cobre capa, lombada e contracapa</option>
                      <option value="janela">Em uma janela, sobre a cor de fundo</option>
                    </select>
                  </label>
                  {c.imagemEm !== 'janela' && <label className="cresce">Escurecer ({c.escurecer}%)<input type="range" min={0} max={85} step={5} value={c.escurecer} onChange={e => mudar({ escurecer: Number(e.target.value) })} /></label>}
                </div>
                {arteLarg > 0 && arteLarg < precisa * 0.8 && <div className="aviso">Esta imagem tem {arteLarg.toLocaleString('pt-BR')} px de largura; para imprimir nítida neste tamanho o ideal é perto de {precisa.toLocaleString('pt-BR')} px. Na tela e no e-book ela serve.</div>}
              </>
            )}
            {!c.imagemId && <p className="dica">Sem imagem, a capa usa só a cor de fundo e a tipografia. Envie uma foto ou ilustração sua, ou aproveite uma imagem criada no Universo.</p>}
          </section>

          <section className="bloco">
            <h3>Textos</h3>
            <label>Subtítulo<input value={c.subtitulo} placeholder="Opcional" onChange={e => mudar({ subtitulo: e.target.value })} /></label>
            <label>Texto da contracapa<textarea rows={6} value={c.sinopse} placeholder="A sinopse que convida à leitura." onChange={e => mudar({ sinopse: e.target.value })} /></label>
            <label>Sobre o autor<textarea rows={3} value={c.sobre} placeholder="Opcional: duas ou três linhas." onChange={e => mudar({ sobre: e.target.value })} /></label>
            <label>Editora ou selo<input value={c.editora} placeholder="Opcional" onChange={e => mudar({ editora: e.target.value })} /></label>
            <label className="check"><input type="checkbox" checked={c.barras} onChange={e => mudar({ barras: e.target.checked })} /> Reservar na contracapa a área branca do código de barras (ISBN)</label>
          </section>

          <section className="bloco">
            <h3>Lombada</h3>
            <div className="capa-linha">
              <label className="cresce">Papel do miolo
                <select value={c.papel} onChange={e => { const p = PAPEIS.find(x => x.id === e.target.value)!; mudar({ papel: p.id, mmPorPagina: p.id === 'outro' ? c.mmPorPagina : p.mm }) }}>{PAPEIS.map(p => <option key={p.id} value={p.id}>{p.nome}</option>)}</select>
              </label>
              <label>mm por página<input type="number" step={0.0005} min={0.03} max={0.2} value={c.mmPorPagina} disabled={c.papel !== 'outro'} onChange={e => mudar({ mmPorPagina: Math.min(0.2, Math.max(0.03, Number(e.target.value) || papel.mm)) })} /></label>
              <label>Páginas<input type="number" min={0} step={2} value={c.paginas || ''} placeholder={miolo ? String(miolo) : '…'} onChange={e => mudar({ paginas: Math.max(0, Math.round(Number(e.target.value) || 0)) })} /></label>
            </div>
            <p className="capa-conta"><strong>Lombada: {num(m.lombada)} mm</strong> · {paginas + (paginas % 2)} páginas × {num(c.mmPorPagina, 4)} mm{paginas % 2 === 1 && ' (o total é arredondado para número par: cada folha tem duas páginas)'}</p>
            <p className="dica">
              {c.paginas ? `Você informou ${c.paginas} páginas${miolo ? ` (o miolo diagramado aqui tem ${miolo})` : ''}; deixe o campo vazio para acompanhar o miolo.` : miolo ? `O miolo diagramado tem ${miolo} ${miolo === 1 ? 'página' : 'páginas'}; a lombada acompanha o texto conforme ele cresce.` : 'Contando as páginas do miolo…'}
              {' '}Capa aberta: {num(m.larg * 2 + m.lombada)} × {num(m.alt)} mm, sem contar a sangria.
            </p>
            {m.lombada < LOMBADA_MINIMA && <div className="aviso">Com menos de {LOMBADA_MINIMA} mm a lombada fica sem texto: não há espaço seguro para o título.</div>}
            <p className="dica">A espessura do papel é um valor de referência. Antes de imprimir, confirme com a gráfica a medida da lombada para o papel dela.</p>
          </section>
        </fieldset>
      </div>

      <div className="capa-previa">
        <div className="capa-barra">
          <div className="capa-modelos">
            <button className={vista === 'aberta' ? 'ativo' : ''} onClick={() => setVista('aberta')}>Capa aberta</button>
            <button className={vista === 'frente' ? 'ativo' : ''} onClick={() => setVista('frente')}>Só a capa</button>
            <button disabled={!paginas} onClick={() => setEm3d(true)} title="Ver o livro fechado, com capa, lombada e contracapa">Ver em 3D</button>
          </div>
          {vista === 'aberta' && <span className="dica"><i className="guia corte" /> corte <i className="guia dobra" /> dobras da lombada · a área de fora é a sangria</span>}
        </div>
        {previa ? <img className={'capa-img ' + vista} src={previa} alt={vista === 'aberta' ? 'Prévia da capa aberta: contracapa, lombada e capa' : 'Prévia da capa'} /> : <p className="dica">Desenhando a capa…</p>}
        {msg && <div className="aviso">{msg}</div>}
        {em3d && <Livro3D livro={livro} paginas={paginas} onClose={() => setEm3d(false)} />}
        <div className="capa-saidas">
          <button className="primario" disabled={!editavel || !paginas} onClick={() => rodar('a capa para gráfica', async () => { const r = await capaPdf(livro, paginas, 'grafica'); baixar(r.blob, `${nome}_capa_grafica.pdf`); return `Capa para gráfica gerada: ${num(r.largura)} × ${num(r.altura)} mm com sangria, lombada de ${num(r.m.lombada)} mm, 300 dpi.` })}>PDF para gráfica</button>
          <button disabled={!editavel || !paginas} onClick={() => rodar('a capa para o KDP', async () => { const r = await capaPdf(livro, paginas, 'kdp'); baixar(r.blob, `${nome}_capa_kdp.pdf`); return `Capa para o KDP gerada: ${num(r.largura, 2)} × ${num(r.altura, 2)} mm, lombada de ${num(r.m.lombada)} mm.` })}>PDF para Amazon KDP</button>
          <button disabled={!editavel} onClick={() => rodar('a capa do e-book', async () => { baixar(await capaJpeg(livro), `${nome}_capa.jpg`); return 'Capa do e-book gerada (JPEG, 1.600 px de largura).' })}>Capa do e-book (JPEG)</button>
        </div>
        <p className="dica">{DESTINOS.grafica.nome}. {DESTINOS.kdp.nome}. A capa também entra no EPUB e aparece na estante.</p>
      </div>
    </div>
  )
}

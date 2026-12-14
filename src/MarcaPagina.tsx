// Janela do marca-página, aberta pela aba Capa: opções à esquerda, frente e verso à direita.
import { useEffect, useState } from 'react'
import type { Livro, MarcaPagina } from './types'
import { useApp } from './store'
import { capaDe } from './capa'
import { marcaDe, marcaFolhaA4, marcaImagens, marcaPdf, porFolha, previaMarca, SANGRIA_MARCA, TAMANHOS_MARCA } from './marcador'
import { arquivoSeguro, baixar, Modal } from './ui'

export default function MarcaPaginaTela({ livro, editavel, onClose }: { livro: Livro; editavel: boolean; onClose(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const mp = marcaDe(livro), c = capaDe(livro)
  const [previa, setPrevia] = useState<{ frente: string; verso: string } | null>(null)
  const [msg, setMsg] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const mudar = (p: Partial<MarcaPagina>) => editarLivro(livro.id, l => { l.marcaPagina = { ...marcaDe(l), ...p } })
  const chave = JSON.stringify([mp, livro.titulo, livro.autor, c.fundo, c.tinta, c.destaque, c.fonte, c.subtitulo, c.editora, c.imagemId])
  useEffect(() => {
    let vivo = true
    const t = setTimeout(() => { void previaMarca(livro).then(p => { if (vivo) setPrevia(p) }).catch(() => {}) }, 200)
    return () => { vivo = false; clearTimeout(t) }
  }, [chave])
  const nome = arquivoSeguro(livro.titulo)
  async function rodar(o: string, fn: () => Promise<string>) {
    setOcupado(true); setMsg(`Gerando ${o}…`)
    try { setMsg(await fn()) } catch (e) { setMsg('Não foi possível gerar: ' + (e as Error).message) } finally { setOcupado(false) }
  }
  const cm = (v: number) => String(v / 10).replace('.', ',')
  return (
    <Modal titulo="Marca-página" onClose={onClose} largo>
      <div className="marca-tela">
        <div className="marca-campos">
          <p className="dica">O marca-página usa as cores, a fonte, o título, o autor e a arte da capa. Para mudar esses itens, altere a capa; aqui ficam só o tamanho e os textos do verso.</p>
          <label>Tamanho
            <select value={`${mp.larg}x${mp.alt}`} disabled={!editavel} onChange={e => { const [larg, alt] = e.target.value.split('x').map(Number); mudar({ larg, alt }) }}>
              {TAMANHOS_MARCA.map(t => <option key={t.nome} value={`${t.larg}x${t.alt}`}>{t.nome}</option>)}
            </select>
          </label>
          <label className="check" title={c.imagemId ? undefined : 'A capa ainda não tem arte: a frente sai com moldura e ornamento'}><input type="checkbox" checked={mp.arte && !!c.imagemId} disabled={!editavel || !c.imagemId} onChange={e => mudar({ arte: e.target.checked })} /> Usar a arte da capa na frente</label>
          <label>Frase do verso
            <textarea rows={4} value={mp.frase} disabled={!editavel} maxLength={220} placeholder="Uma citação do livro ou uma chamada para a leitura" onChange={e => mudar({ frase: e.target.value })} />
          </label>
          <label>Linha do pé do verso
            <input value={mp.rodape} disabled={!editavel} maxLength={60} placeholder="Site, rede social ou onde comprar" onChange={e => mudar({ rodape: e.target.value })} />
          </label>
          <div className="marca-saidas">
            <button className="primario" disabled={ocupado} onClick={() => rodar('o PDF para gráfica', async () => { baixar(await marcaPdf(livro), `${nome}_marca-pagina_grafica.pdf`); return `PDF para gráfica gerado: frente e verso em ${cm(mp.larg)} × ${cm(mp.alt)} cm, com sangria de ${SANGRIA_MARCA} mm e marcas de corte, a 300 dpi.` })}>PDF para gráfica</button>
            <button disabled={ocupado} title="Folha A4 deitada, com as frentes na página 1 e os versos na 2" onClick={() => rodar('a folha A4', async () => { const r = await marcaFolhaA4(livro); baixar(r.blob, `${nome}_marca-paginas_A4.pdf`); return `Folha A4 gerada com ${r.quantos} marca-páginas. Imprima frente e verso em papel deitado, virando pela borda comprida, sem “ajustar à página”, e corte pelos riscos.` })}>Folha A4 para imprimir em casa ({porFolha(mp)} por folha)</button>
            <button disabled={ocupado} onClick={() => rodar('as imagens', async () => { baixar(await marcaImagens(livro), `${nome}_marca-pagina_imagens.zip`); return 'Frente e verso gerados em PNG de 300 dpi, sem sangria, em um ZIP.' })}>Imagens PNG (ZIP)</button>
          </div>
          <p className="dica">Para gráfica, peça papel de 250 a 300 g/m². O arquivo sai em RGB; se a gráfica exigir CMYK, peça a conversão a ela. Mantenha os textos longe da borda: o corte pode variar até 2 mm.</p>
          {msg && <div className="aviso" role="status">{msg}</div>}
        </div>
        <div className="marca-previa" aria-label="Prévia do marca-página">
          {!previa ? <p className="dica">Desenhando o marca-página…</p> : <>
            <figure><img src={previa.frente} alt="Frente do marca-página" /><figcaption>Frente</figcaption></figure>
            <figure><img src={previa.verso} alt="Verso do marca-página" /><figcaption>Verso</figcaption></figure>
          </>}
        </div>
      </div>
    </Modal>
  )
}

import { useState } from 'react'
import type { Livro } from './types'
import { FORMATOS, gerarBackup, gerarDocx, gerarEpub, gerarPdf, SANGRIA_MM } from './exportar'
import { arquivoSeguro, baixar } from './ui'

export default function Exportar({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const [formato, setFormato] = useState('14x21')
  const [sangria, setSangria] = useState(true)
  const [msg, setMsg] = useState('')
  const nome = arquivoSeguro(livro.titulo)

  async function rodar(rotulo: string, fn: () => Promise<string | void>) {
    setMsg(`Gerando ${rotulo}…`)
    try { setMsg((await fn()) || `${rotulo} gerado.`) } catch (e) { setMsg(`Falha ao gerar ${rotulo}: ${(e as Error).message}`) }
  }

  return (
    <div className="conteudo solto estreito">
      <h2>Exportar</h2>
      {msg && <div className="aviso">{msg}</div>}
      <section className="bloco">
        <h3>Miolo em PDF para gráfica</h3>
        <div className="duas">
          <label>Formato<select value={formato} onChange={e => setFormato(e.target.value)}>{Object.entries(FORMATOS).map(([k, f]) => <option key={k} value={k}>{f.nome}</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={sangria} onChange={e => setSangria(e.target.checked)} /> Sangria de {SANGRIA_MM} mm e marcas de corte</label>
        </div>
        <p className="dica">Margens espelhadas, texto justificado e numeração. Confira as exigências da sua gráfica ou do KDP antes de enviar o arquivo.</p>
        <button className="primario" disabled={!editavel} onClick={() => rodar('PDF', async () => { const r = await gerarPdf(livro, formato, sangria); baixar(new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), `${nome}_miolo.pdf`); return `PDF gerado com ${r.paginas} páginas.` })}>Gerar PDF</button>
      </section>
      <section className="bloco">
        <h3>E-book (EPUB)</h3>
        <p className="dica">EPUB 3 com sumário, para leitores digitais e envio ao Kindle.</p>
        <button className="primario" disabled={!editavel} onClick={() => rodar('EPUB', async () => baixar(await gerarEpub(livro), `${nome}.epub`))}>Gerar EPUB</button>
      </section>
      <section className="bloco">
        <h3>Word (DOCX)</h3>
        <p className="dica">Sempre disponível, mesmo em modo leitura: o seu texto é seu.</p>
        <button className="primario" onClick={() => rodar('DOCX', async () => baixar(await gerarDocx(livro), `${nome}.docx`))}>Exportar DOCX</button>
      </section>
      <section className="bloco">
        <h3>Backup local</h3>
        <p className="dica">Um único arquivo com capítulos, fichas, enredo e imagens. Restaure pela Biblioteca.</p>
        <button onClick={() => rodar('Backup', async () => baixar(await gerarBackup(livro), `${nome}.autor.json`))}>Baixar backup</button>
      </section>
      {!editavel && <p className="dica">PDF e EPUB voltam a ficar disponíveis com um plano ativo.</p>}
    </div>
  )
}

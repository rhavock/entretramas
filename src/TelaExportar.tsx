import { FontesPdf } from './FontesPdf'
import { semCapa, temCapa } from './diagramacao'
import { useState } from 'react'
import type { Livro } from './types'
import { avisosEpub, gerarBackup, gerarDocx, gerarEpub } from './exportar'
import { avisoFontes, gerarPdf, SANGRIA_MM } from './pdf'
import { paginaDe } from './pagina'
import { arquivoSeguro, baixar } from './ui'
import { registrarEvento } from './central'

export default function Exportar({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const pg = paginaDe(livro)
  const [sangria, setSangria] = useState(livro.diagrama?.modelo !== 'edital')
  const [grafica, setGrafica] = useState(false)
  const [rosto, setRosto] = useState(livro.diagrama?.modelo !== 'edital')
  const [msg, setMsg] = useState('')
  const nome = arquivoSeguro(livro.titulo)

  async function rodar(rotulo: string, fn: () => Promise<string | void>) {
    setMsg(`Gerando ${rotulo}…`)
    try {
      setMsg((await fn()) || `${rotulo} gerado.`)
      // a exportação entra no histórico de segurança da conta: o que saiu e quando, nunca o conteúdo
      void registrarEvento('exportacao', livro.titulo, `Exportação em ${rotulo}, feita pelo proprietário`)
    } catch (e) { setMsg(`Falha ao gerar ${rotulo}: ${(e as Error).message}`) }
  }

  return (
    <div className="conteudo solto estreito">
      <h2>Exportar</h2>
      {msg && <div className="aviso">{msg}</div>}
      <section className="bloco">
        <h3>Miolo em PDF para gráfica</h3>
        <div className="duas">
          <p>Página de {String(pg.largura).replace('.', ',')} × {String(pg.altura).replace('.', ',')} mm, fonte {pg.fonte} {String(pg.tamanho).replace('.', ',')} pt.</p>
          <label className="check" title="Desmarque para o arquivo sair sem a folha de rosto nem a página de capa do começo do livro, como pedem editais e concursos. O livro guardado não muda."><input type="checkbox" checked={rosto} onChange={e => setRosto(e.target.checked)} /> Incluir a capa (folha de rosto)</label>
          <label className="check"><input type="checkbox" checked={sangria} onChange={e => setSangria(e.target.checked)} /> Sangria de {SANGRIA_MM} mm e marcas de corte</label>
          <label className="check" title="Prepara o arquivo no padrão PDF/X-4: texto preto só na tinta preta, todas as fontes embutidas, caixas de corte e de sangria e perfil de impressão para papel não revestido (offset, pólen). Peça à gráfica para conferir no preflight dela."><input type="checkbox" checked={grafica} onChange={e => setGrafica(e.target.checked)} /> Padrão para gráfica (PDF/X-4)</label>
        </div>
        <FontesPdf livro={livro} />
        <p className="dica">O PDF sai com as mesmas páginas, margens, quebras e numeração da prévia do Manuscrito; para mudar o layout, ver a prévia página a página e conferir o miolo antes de exportar, use o botão Diagramar livro de lá. Confira as exigências da sua gráfica ou do KDP antes de enviar o arquivo.</p>
        <button className="primario" disabled={!editavel} onClick={() => rodar('PDF', async () => { const r = await gerarPdf(rosto ? livro : await semCapa(livro), sangria, grafica); baixar(new Blob([r.bytes as BlobPart], { type: 'application/pdf' }), `${nome}_miolo${grafica ? '_grafica' : ''}.pdf`); return `PDF gerado com ${r.paginas} páginas${!rosto && temCapa(livro) ? ', sem a capa' : ''}${grafica ? ', preparado no padrão PDF/X-4 para papel não revestido' : ''}${avisoFontes(r.substituidas, grafica)}.` })}>Gerar PDF</button>
      </section>
      <section className="bloco">
        <h3>E-book (EPUB)</h3>
        <p className="dica">EPUB 3 com sumário, para leitores digitais e envio ao Kindle. O texto é fluido: a paginação fica por conta do aparelho de leitura. A sinopse e a editora da aba Capa e o gênero do livro vão junto, para a vitrine das lojas.</p>
        <label className="check" title="Desmarque para o e-book sair sem a imagem de capa e sem a folha de rosto. O livro guardado não muda."><input type="checkbox" checked={rosto} onChange={e => setRosto(e.target.checked)} /> Incluir a capa (imagem de capa e folha de rosto)</label>
        <button className="primario" disabled={!editavel} onClick={() => rodar('EPUB', async () => { baixar(await gerarEpub(rosto ? livro : await semCapa(livro), rosto), `${nome}.epub`); return ['EPUB gerado.', ...avisosEpub(livro)].join(' ') })}>Gerar EPUB</button>
      </section>
      <section className="bloco">
        <h3>Word (DOCX)</h3>
        <p className="dica">Sempre disponível, mesmo em modo leitura: o seu texto é seu.{livro.docx ? ` Este livro veio de “${livro.docx}”: sem edições, você recebe o arquivo original, idêntico; com edições, elas são aplicadas sobre ele e o restante fica como estava.` : ''}</p>
        {!livro.docx && <label className="check" title="Desmarque para o arquivo sair sem a folha de rosto nem a página de capa do começo do livro, como pedem editais e concursos. O livro guardado não muda."><input type="checkbox" checked={rosto} onChange={e => setRosto(e.target.checked)} /> Incluir a capa (folha de rosto)</label>}
        <button className="primario" onClick={() => rodar('DOCX', async () => { const r = await gerarDocx(rosto || livro.docx ? livro : await semCapa(livro), rosto); baixar(r.blob, `${nome}.docx`); const base = r.intacto ? 'DOCX exportado: é o arquivo original, sem nenhuma alteração.' : livro.docx ? 'DOCX exportado com as suas edições sobre o arquivo original.' : 'DOCX gerado.'; return [base, ...r.avisos].join(' ') })}>Exportar DOCX</button>
      </section>
      <section className="bloco">
        <h3>Backup local</h3>
        <p className="dica">Um único arquivo com capítulos, fichas, enredo e imagens. Restaure por Minhas Obras.</p>
        <button onClick={() => rodar('Backup', async () => baixar(await gerarBackup(livro), `${nome}.autor.json`))}>Baixar backup</button>
      </section>
      {!editavel && <p className="dica">PDF e EPUB voltam a ficar disponíveis com um plano ativo.</p>}
    </div>
  )
}

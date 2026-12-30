// Exportar obra: um formato por vez. Antes do download o autor lê o que aquele formato muda na obra dele, vê o arquivo
// que vai receber — o próprio, já gerado e conferido, e não um desenho parecido — e decide.
import { useEffect, useRef, useState } from 'react'
import { FontesPdf } from './FontesPdf'
import type { Livro } from './types'
import { gerarBackup } from './exportar'
import { limitesDe, modoDocx, preparar, type Formato, type ModoDocx, type Opcoes, type Pronto } from './fidelidade'
import { desenharPagina, medirLivro } from './medir'
import { semCapa } from './diagramacao'
import { SANGRIA_MM } from './pdf'
import { geoDe, numeroDe, paginaDe } from './pagina'
import { ListaConferencia } from './PerfilImpressao'
import { perfilDe } from './perfisImpressao'
import { arquivoSeguro, baixar } from './ui'
import { registrarEvento } from './central'
import { contarNoFeed } from './feed'

const FORMATOS: { id: Formato; nome: string; para: string }[] = [
  { id: 'docx', nome: 'DOCX', para: 'Para editar no Word ou no Google Docs, e para enviar a editoras e revisores. Sempre disponível, mesmo em modo leitura: o seu texto é seu.' },
  { id: 'epub', nome: 'EPUB', para: 'E-book para leitores digitais, lojas e Kindle (pelo KDP ou pelo Send to Kindle). A sinopse, a editora e o gênero vão junto.' },
  { id: 'pdf', nome: 'PDF', para: 'As páginas exatamente como estão na tela. Para gráfica, KDP impresso ou para mandar a quem só vai ler.' },
]

export default function Exportar({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const edital = livro.diagrama?.modelo === 'edital', pg = paginaDe(livro), perfil = perfilDe(livro)
  const [f, setF] = useState<Formato>('docx')
  const [o, setO] = useState<Opcoes>({ capa: !edital, sangria: !edital, grafica: false, modo: 'novo' })
  const [pronto, setPronto] = useState<Pronto | null>(null)
  const [ocupado, setOcupado] = useState('')
  const [msg, setMsg] = useState<{ t: string; erro?: boolean } | null>(null)
  const vez = useRef(0)
  const muda = (x: Partial<Opcoes>) => setO(v => ({ ...v, ...x }))
  useEffect(() => { let vivo = true; if (livro.docx) void modoDocx(livro).then(m => { if (vivo) muda({ modo: m }) }).catch(() => {}); return () => { vivo = false } }, [livro.id])
  // outra escolha ou outro texto: o arquivo pronto já não é o que o autor está pedindo
  useEffect(() => { vez.current++; setPronto(null); setOcupado(''); setMsg(null) }, [f, o, livro.capitulos, livro.pagina, livro.cores, livro.titulo, livro.autor, livro.diagrama])

  const limites = limitesDe(f, livro, o), nome = f.toUpperCase(), naPlataforma = f === 'pdf' && !!perfil && o.perfil !== false, travado = f !== 'docx' && !editavel
  const gerar = async (): Promise<Pronto | null> => {
    if (pronto) return pronto
    const v = ++vez.current
    setOcupado(`Gerando e conferindo o ${nome}…`); setMsg(null)
    // deixa o aviso aparecer antes de a medição ocupar o navegador
    await new Promise(r => setTimeout(r, 30))
    try {
      const r = await preparar(f, livro, o)
      if (v !== vez.current) return null
      setPronto(r)
      return r
    } catch (e) { if (v === vez.current) setMsg({ t: `Não foi possível gerar o ${nome}: ${(e as Error).message}`, erro: true }); return null } finally { if (v === vez.current) setOcupado('') }
  }
  const salvar = (r: Pronto) => {
    baixar(r.blob, r.nome)
    setMsg({ t: `${nome} exportado. ${r.resumo}` })
    // a exportação entra no histórico de segurança da conta: o que saiu e quando, nunca o conteúdo
    void registrarEvento('exportacao', livro.titulo, `Exportação em ${nome}, feita pelo proprietário`)
    void contarNoFeed('exportou', livro, f)
  }
  const exportar = async () => {
    const jaVisto = !!pronto, r = await gerar()
    // o que só se descobre gerando (uma letra que a fonte não tem) é mostrado antes de baixar, e o botão espera outro clique
    if (r && !r.erros.length && (jaVisto || !r.avisos.length)) salvar(r)
  }

  return (
    <div className="conteudo solto exp">
      <h2>Exportar obra</h2>
      <div className="exp-abas" role="tablist" aria-label="Formato do arquivo">
        {FORMATOS.map(x => <button key={x.id} role="tab" id={'exp-' + x.id} aria-selected={f === x.id} aria-controls="exp-painel" className={f === x.id ? 'ativo' : ''} onClick={() => setF(x.id)}>{x.nome}</button>)}
      </div>
      <div className="exp-corpo" id="exp-painel" role="tabpanel" aria-labelledby={'exp-' + f}>
        <div className="exp-lado">
          <p className="dica">{FORMATOS.find(x => x.id === f)!.para}</p>
          {f === 'docx' && livro.docx && (
            <fieldset className="exp-modo">
              <legend>Este livro veio de “{livro.docx}”</legend>
              <label className="check"><input type="radio" name="modo" checked={o.modo === 'novo'} onChange={() => muda({ modo: 'novo' as ModoDocx })} /> <span><strong>Versão diagramada</strong><small>Documento novo, com cores, imagens e páginas como estão aqui.</small></span></label>
              <label className="check"><input type="radio" name="modo" checked={o.modo === 'original'} onChange={() => muda({ modo: 'original' as ModoDocx })} /> <span><strong>Sobre o arquivo original</strong><small>O DOCX que você trouxe, com as suas edições de texto. Sem edições, sai idêntico.</small></span></label>
            </fieldset>
          )}
          {!(f === 'docx' && o.modo === 'original' && livro.docx) && <label className="check" title="Desmarque para o arquivo sair sem a folha de rosto nem a página de capa do começo do livro, como pedem editais e concursos. O livro guardado não muda."><input type="checkbox" checked={o.capa} onChange={e => muda({ capa: e.target.checked })} /> Incluir a capa e a folha de rosto</label>}
          {f === 'pdf' && <>
            {perfil && <label className="check"><input type="checkbox" checked={naPlataforma} onChange={e => muda({ perfil: e.target.checked })} /> Seguir o perfil {perfil.p.nome}: medidas, sangria e conferência dele</label>}
            {!naPlataforma && <><label className="check"><input type="checkbox" checked={o.sangria} onChange={e => muda({ sangria: e.target.checked })} /> Sangria de {SANGRIA_MM} mm e marcas de corte</label>
            <label className="check" title="Prepara o arquivo no padrão PDF/X-4: texto preto só na tinta preta, todas as fontes embutidas, caixas de corte e de sangria e perfil de impressão para papel não revestido (offset, pólen). Peça à gráfica para conferir no preflight dela."><input type="checkbox" checked={o.grafica} onChange={e => muda({ grafica: e.target.checked })} /> Padrão para gráfica (PDF/X-4)</label></>}
            <p className="dica">Página de {String(pg.largura).replace('.', ',')} × {String(pg.altura).replace('.', ',')} mm. Para mudar o layout, use Diagramar livro, no Manuscrito.</p>
            <FontesPdf livro={livro} />
          </>}

          {limites.length > 0 ? (
            <section className="exp-limites" aria-label={`O que muda no ${nome}`}>
              <h3>O que muda no {nome}</h3>
              <ul>{limites.map(l => <li key={l.titulo}><strong>{l.titulo}</strong> {l.texto}{l.saida && <em> {l.saida}</em>}</li>)}</ul>
            </section>
          ) : <p className="exp-ok">{f === 'pdf' ? 'Nada muda: as páginas saem como na prévia do Manuscrito.' : 'Nada desta obra se perde neste formato.'}</p>}

          {pronto?.itens && <ListaConferencia itens={pronto.itens} resumo={pronto.resumo} />}
          {pronto && !pronto.itens && pronto.erros.length > 0 && <div className="exp-erro" role="alert"><strong>O arquivo não passou na conferência e não será baixado.</strong><ul>{pronto.erros.slice(0, 6).map(e => <li key={e}>{e}</li>)}</ul></div>}
          {pronto && !pronto.itens && !pronto.erros.length && pronto.avisos.length > 0 && <div className="exp-aviso" role="alert"><strong>Antes de baixar:</strong><ul>{pronto.avisos.map(a => <li key={a}>{a}</li>)}</ul></div>}
          {msg && <p className={msg.erro ? 'exp-erro' : 'aviso'} role="status">{msg.t}</p>}
          {travado && <p className="dica">PDF e EPUB voltam a ficar disponíveis com um plano ativo.</p>}
          <div className="exp-acoes">
            <button className="primario" disabled={travado || !!ocupado || !!pronto?.erros.length} onClick={exportar}>{pronto?.avisos.length && !pronto.erros.length ? `Baixar ${nome} assim mesmo` : `Exportar ${nome}`}</button>
            {pronto && <button onClick={() => setPronto(null)}>Cancelar</button>}
          </div>
        </div>
        <div className="exp-previa" aria-label="Prévia do arquivo">
          {ocupado ? <p className="exp-vazia" role="status">{ocupado}</p>
            : pronto && !pronto.erros.length ? <Previa f={f} livro={livro} capa={o.capa} pronto={pronto} />
            : <div className="exp-vazia"><p>Veja o arquivo antes de baixar.</p><button disabled={travado} onClick={() => void gerar()}>Gerar prévia</button></div>}
        </div>
      </div>
      <section className="bloco exp-backup">
        <h3>Backup local</h3>
        <p className="dica">Um único arquivo com capítulos, fichas, enredo e imagens. Restaure por Minhas Obras.</p>
        <button onClick={async () => { try { baixar(await gerarBackup(livro), `${arquivoSeguro(livro.titulo)}.autor.json`); setMsg({ t: 'Backup baixado.' }) } catch (e) { setMsg({ t: 'Não foi possível gerar o backup: ' + (e as Error).message, erro: true }) } }}>Baixar backup</button>
      </section>
    </div>
  )
}

function Previa({ f, livro, capa, pronto }: { f: Formato; livro: Livro; capa: boolean; pronto: Pronto }) {
  if (f === 'docx') return <PreviaDocx blob={pronto.blob} livro={livro} />
  if (f === 'epub') return <PreviaEpub blob={pronto.blob} />
  return <PreviaPdf livro={livro} capa={capa} />
}
function Folhear({ n, total, ir, rotulo }: { n: number; total: number; ir(n: number): void; rotulo: string }) {
  return <div className="exp-folhear"><button aria-label={`${rotulo} anterior`} disabled={n <= 1} onClick={() => ir(n - 1)}>‹</button><span>{rotulo} {n} de {total}</span><button aria-label={`Próximo: ${rotulo.toLowerCase()}`} disabled={n >= total} onClick={() => ir(n + 1)}>›</button></div>
}

/** O PDF é desenhado da mesma medição que gera o arquivo: a página da prévia é a página do PDF. */
function PreviaPdf({ livro, capa }: { livro: Livro; capa: boolean }) {
  const palco = useRef<HTMLDivElement>(null), [n, setN] = useState(1), [total, setTotal] = useState(1)
  useEffect(() => {
    let vivo = true
    void (async () => {
      const l = capa ? livro : await semCapa(livro), m = await medirLivro(l, () => vivo)
      const el = palco.current
      if (!vivo || !m || !el) return
      setTotal(m.total)
      const g = geoDe(paginaDe(l)), k = Math.min(1, (el.parentElement!.clientWidth - 32) / g.W)
      el.style.zoom = String(k)
      el.replaceChildren(desenharPagina(l, m, Math.min(n, m.total), false))
    })()
    return () => { vivo = false }
  }, [n])
  return <><Folhear n={n} total={total} ir={setN} rotulo="Página" /><div className="exp-rolo"><div ref={palco} /></div></>
}

/** O e-book aberto de verdade: as páginas, as figuras e as fontes vêm de dentro do arquivo gerado. */
function PreviaEpub({ blob }: { blob: Blob }) {
  const [paginas, setPaginas] = useState<string[]>([]), [n, setN] = useState(1), [erro, setErro] = useState(false)
  useEffect(() => {
    let vivo = true
    void (async () => {
      const { default: JSZip } = await import('jszip')
      const zip = await JSZip.loadAsync(blob), opf = new DOMParser().parseFromString(await zip.file('OEBPS/content.opf')!.async('string'), 'application/xml')
      const itens = new Map([...opf.querySelectorAll('manifest > item')].map(i => [i.getAttribute('id'), { href: i.getAttribute('href')!, tipo: i.getAttribute('media-type')! }]))
      const dados = new Map<string, string>()
      for (const { href, tipo } of itens.values()) if (/^(image|font)\//.test(tipo)) dados.set(href, `data:${tipo};base64,${await zip.file('OEBPS/' + href)!.async('base64')}`)
      const css = (await zip.file('OEBPS/estilo.css')!.async('string')).replace(/url\(([^)]+)\)/g, (t, h) => (dados.has(h) ? `url(${dados.get(h)})` : t))
      const out: string[] = []
      for (const r of opf.querySelectorAll('spine > itemref')) {
        const d = new DOMParser().parseFromString(await zip.file('OEBPS/' + itens.get(r.getAttribute('idref'))!.href)!.async('string'), 'application/xhtml+xml')
        d.querySelectorAll('img').forEach(i => { const s = dados.get(i.getAttribute('src') ?? ''); if (s) i.setAttribute('src', s) })
        d.querySelectorAll('a').forEach(a => a.removeAttribute('href'))
        out.push(`<!doctype html><html lang="pt-BR"><meta charset="utf-8"><style>html{background:#fff;color:#1d1814}body{margin:0;padding:22px 26px;min-height:100vh;box-sizing:border-box}${css}</style><body style="${(d.querySelector('body')?.getAttribute('style') ?? '').replace(/"/g, '&quot;')}">${d.querySelector('body')?.innerHTML ?? ''}</body></html>`)
      }
      if (vivo) setPaginas(out)
    })().catch(() => { if (vivo) setErro(true) })
    return () => { vivo = false }
  }, [blob])
  if (erro) return <p className="exp-vazia">A prévia não pôde ser desenhada. O arquivo passou na conferência e pode ser baixado.</p>
  if (!paginas.length) return <p className="exp-vazia">Abrindo o e-book…</p>
  return <><Folhear n={n} total={paginas.length} ir={setN} rotulo="Parte" /><iframe className="exp-leitor" title="Prévia do e-book" sandbox="" srcDoc={paginas[n - 1]} /></>
}

/** O DOCX lido do próprio arquivo. O leitor é outro que não o Word: serve para conferir o conteúdo, não a quebra de linha. */
function PreviaDocx({ blob, livro }: { blob: Blob; livro: Livro }) {
  const alvo = useRef<HTMLIFrameElement>(null), [estado, setEstado] = useState<'lendo' | 'ok' | 'erro'>('lendo')
  useEffect(() => {
    let vivo = true
    void (async () => {
      const { renderAsync } = await import('docx-preview')
      const doc = alvo.current?.contentDocument
      if (!vivo || !doc) return
      // num quadro à parte: os estilos do Word não se misturam aos da tela
      doc.body.replaceChildren(); doc.head.querySelectorAll('style').forEach(s => s.remove())
      const st = doc.createElement('style'); st.textContent = 'body{margin:0;background:transparent}.docx-wrapper{background:none!important;padding:12px!important}.docx-wrapper>section.docx{isolation:isolate;box-shadow:0 2px 14px rgba(0,0,0,.25)!important;margin-bottom:14px!important;overflow:hidden;position:relative}'
      // o arquivo diz onde a página virou aqui; só nesta cópia, a de olhar, a marca vira quebra de verdade
      const { default: JSZip } = await import('jszip'), zip = await JSZip.loadAsync(blob), xml = await zip.file('word/document.xml')!.async('string')
      zip.file('word/document.xml', xml.replace(/<w:p>(?:(?!<\/?w:p>)[\s\S])*?<w:lastRenderedPageBreak\/>/g, t => '<w:p><w:pPr><w:spacing w:before="0" w:after="0" w:line="20" w:lineRule="exact"/></w:pPr><w:r><w:br w:type="page"/></w:r></w:p>' + t))
      await renderAsync(await zip.generateAsync({ type: 'blob' }), doc.body, doc.head, { inWrapper: true, breakPages: true, ignoreLastRenderedPageBreak: true, experimental: true, renderFootnotes: true, useBase64URL: true })
      if (!vivo) return
      doc.head.append(st) // depois: o leitor limpa os estilos antes de pôr os dele
      doc.querySelectorAll<HTMLElement>('section.docx').forEach((sec, i) => {
        // o leitor conta a posição a partir do parágrafo; o que é preso à folha vai para o lugar dele nela
        sec.querySelectorAll<HTMLElement>('img').forEach(im => {
          const e = im.parentElement!
          if (e.style.width !== '0px') return
          im.style.position = 'absolute'; im.style.left = e.style.left; im.style.top = e.style.top; im.style.zIndex = '-1'; im.style.maxWidth = 'none'
          for (let x: HTMLElement | null = e; x && x !== sec; x = x.parentElement) x.style.position = 'static'
        })
        // o número da página é um campo que só o Word calcula
        sec.querySelectorAll<HTMLElement>('header span, footer span').forEach(sp => { if (!sp.children.length && sp.textContent === '1') sp.textContent = paginaDe(livro).impar ? '' : numeroDe(i + 1, paginaDe(livro)) })
      })
      // o leitor mede as tabulações do sumário meio segundo depois de desenhar, e a medida só sai certa sem redução
      doc.body.style.opacity = '0'
      await new Promise(ok => setTimeout(ok, 620))
      if (!vivo) return
      doc.body.style.opacity = ''
      const s = doc.querySelector<HTMLElement>('section.docx'), larg = alvo.current!.clientWidth
      if (s) (doc.body.style as CSSStyleDeclaration & { zoom: string }).zoom = String(Math.min(1, (larg - 20) / (s.offsetWidth + 24)))
      setEstado('ok')
    })().catch(() => { if (vivo) setEstado('erro') })
    return () => { vivo = false }
  }, [blob])
  return <>
    <p className="exp-folhear">{estado === 'lendo' ? 'Abrindo o documento…' : estado === 'erro' ? 'A prévia não pôde ser desenhada. O arquivo passou na conferência e pode ser baixado.' : 'Leitura do arquivo gerado. No Word, as quebras podem variar.'}</p>
    <iframe ref={alvo} className="exp-leitor" title="Prévia do documento" />
  </>
}

import { useEffect, useRef, useState } from 'react'
import { DIAS_LIXEIRA, palavrasLivro, salvarDocx, useApp } from './store'
import { data } from './planos'
import { PAGINA_PADRAO } from './pagina'
import { abrirBackupTotal, gerarBackupTotal, lerBackup } from './exportar'
import { registrarEvento } from './central'
import { importarDocx } from './docx'
import { baixar, Modal } from './ui'
import { EstadoNuvem, Nuvem } from './TelaNuvem'
import { nuvemLigada } from './nuvem'
import { diaDe, useApp as estado } from './store'
import { capaMiniatura } from './capa'
import type { Livro } from './types'
import type { Tela } from './App'
import { ResumoPenas } from './Conquistas'
import { RitmoCurto } from './Ritmo'
import { publicarNoCatalogo } from './Catalogo'

const miniaturas = new Map<string, string>()

/** A miniatura da capa, quando o livro tem arte: a mesma para a capa e para a estante em 3D. */
function useMiniatura(livro: Livro) {
  const chave = livro.capa ? JSON.stringify([livro.id, livro.capa, livro.titulo, livro.autor, livro.pagina?.largura, livro.pagina?.altura]) : ''
  const [src, setSrc] = useState(miniaturas.get(chave))
  useEffect(() => {
    if (!chave || miniaturas.has(chave)) return setSrc(miniaturas.get(chave))
    let vivo = true
    void capaMiniatura(livro).then(d => { miniaturas.set(chave, d); if (vivo) setSrc(d) }).catch(() => {})
    return () => { vivo = false }
  }, [chave])
  return chave ? src : undefined
}

/** Altura da lombada (do formato da página) e espessura (do tamanho do texto), como num livro impresso. */
export function medidasDoLivro(livro: Livro, palavras: number) {
  const altMm = livro.pagina?.altura || PAGINA_PADRAO.altura
  // 1 mm da página vale 1,15 px na prateleira: um A5 fica baixinho ao lado de um A4
  const altura = Math.round(Math.min(286, Math.max(150, altMm * 1.15)))
  // 320 palavras por página e 14 páginas por milímetro de lombada, como num livro de bolso; a escala da
  // espessura é exagerada ao lado da altura, para o nome caber na lombada mesmo num livro fininho
  const espessura = Math.round(Math.min(96, Math.max(22, 9 + palavras / 320 / 14 * 4)))
  return { altura, espessura }
}

/** Um livro em pé na prateleira: a lombada de frente, que se levanta um pouco ao passar o mouse. */
function LivroEmPe({ livro, abrir }: { livro: Livro; abrir(): void }) {
  const palavras = palavrasLivro(livro)
  const { altura, espessura } = medidasDoLivro(livro, palavras)
  const dados = `${palavras.toLocaleString('pt-BR')} palavras · ${livro.capitulos.length} cap.`
  return (
    <button className="livro3d" onClick={abrir} title={`${livro.titulo}${livro.autor ? ', de ' + livro.autor : ''} — ${dados}`}
      style={{ '--alt': altura + 'px', '--esp': espessura + 'px', '--cor': livro.cor || '#2f4f43' } as React.CSSProperties}>
      <span className="lombada">
        <span className="lombada-tit">{livro.titulo}</span>
        {livro.autor && espessura >= 30 && <span className="lombada-autor">{livro.autor}</span>}
      </span>
      <span className="etiqueta3d">{livro.titulo}<small>{dados}</small></span>
    </button>
  )
}
/**
 * O livro como objeto: a capa de frente, a lombada à esquerda e o corte das folhas à direita, de leve
 * perfil. Serve na estante e, maior, na janela de informações.
 */
export function LivroTridimensional({ livro, altura }: { livro: Livro; altura: number }) {
  const src = useMiniatura(livro)
  const { espessura } = medidasDoLivro(livro, palavrasLivro(livro))
  // a espessura da lombada acompanha o tamanho em que o livro aparece na tela
  const esp = Math.max(12, Math.round((espessura * 0.42 * altura) / 300))
  return (
    <span className="l3d" style={{ '--alt': altura + 'px', '--esp': esp + 'px', '--cor': livro.cor || '#2f4f43' } as React.CSSProperties}>
      <span className="l3d-corpo">
        <span className="l3d-folhas" />
        <span className="l3d-lombada"><span className="l3d-lomb-tit">{livro.titulo}</span></span>
        <span className="l3d-frente">
          {src ? <img src={src} alt="" /> : <span className="l3d-lisa"><strong>{livro.titulo}</strong><em>{livro.autor}</em></span>}
        </span>
      </span>
    </span>
  )
}

/** Livro com capa criada mostra a capa de verdade; os outros, a capa lisa com título e autor. */
function CapaEstante({ livro, abrir }: { livro: Livro; abrir(): void }) {
  return (
    <button className="capa-livro" onClick={abrir} aria-label={`${livro.titulo}${livro.autor ? ', de ' + livro.autor : ''}`}>
      <LivroTridimensional livro={livro} altura={300} />
    </button>
  )
}

/** A janela do livro: o livro em 3D, os números e por onde continuar. */
function FichaDoLivro({ livro, onClose, ir }: { livro: Livro; onClose(): void; ir(t: Tela): void }) {
  /** o autor pediu para pôr este livro no catálogo público: o catálogo é só de obra já publicada */
  const [catalogo, setCatalogo] = useState(false)
  const palavras = palavrasLivro(livro)
  const cenas = livro.cenas.length, mundo = livro.fichas.length
  const numero = (n: number) => n.toLocaleString('pt-BR')
  const comMeta = livro.meta > 0
  return (
    <Modal titulo={livro.titulo} onClose={onClose}>
      <div className="ficha-livro">
        <LivroTridimensional livro={livro} altura={230} />
        <div className="ficha-livro-dados">
          <p className="autoria">{livro.autor || <em>sem nome de autor(a)</em>}</p>
          {livro.genero && <p className="dica">{livro.genero}</p>}
          <dl className="numeros-livro">
            <div><b>{numero(palavras)}</b><span>palavras</span></div>
            <div><b>{numero(livro.capitulos.length)}</b><span>{livro.capitulos.length === 1 ? 'capítulo' : 'capítulos'}</span></div>
            <div><b>{cenas || '—'}</b><span>{cenas === 1 ? 'cena' : 'cenas'}</span></div>
            <div><b>{mundo || '—'}</b><span>mundo</span></div>
          </dl>
          <div className="progresso" role="progressbar" aria-label="Progresso em relação à meta de palavras" aria-valuemin={0} aria-valuemax={livro.meta} aria-valuenow={Math.min(palavras, livro.meta)}>
            <i style={{ width: comMeta ? Math.min(100, (palavras / livro.meta) * 100) + '%' : 0 }} />
          </div>
          <p className="dica">{comMeta ? `${numero(palavras)} de ${numero(livro.meta)} palavras` : 'sem meta'} · editado em {data(livro.atualizadoEm)} · começado em {data(livro.criadoEm)}</p>
        </div>
      </div>
      <div className="rodape">
        <button title="O catálogo literário do Entretramas é exclusivo para livros já publicados" onClick={() => setCatalogo(true)}>Publicar no catálogo</button>
        <button onClick={() => { location.hash = `#/livro/${encodeURIComponent(livro.id)}/exportar`; ir({ nome: 'livro', id: livro.id }) }}>Exportar</button>
        <button className="primario" onClick={() => ir({ nome: 'livro', id: livro.id })}>Continuar escrevendo</button>
      </div>
      {catalogo && (
        <Modal titulo="Publicar no catálogo" onClose={() => setCatalogo(false)}>
          <p>O catálogo literário é exclusivo para <strong>livros já publicados</strong>. O que está no editor — manuscritos, rascunhos e obras em desenvolvimento — fica aqui na sua oficina e nunca vai para o catálogo público sozinho.</p>
          <p className="dica">Se <strong>{livro.titulo}</strong> já saiu por uma editora ou em publicação independente, cadastre a obra no catálogo com o link oficial que comprova a publicação. A moderação confere antes de ela aparecer para os leitores.</p>
          <div className="rodape">
            <button onClick={() => setCatalogo(false)}>Entendi</button>
            <button className="primario" onClick={() => { onClose(); publicarNoCatalogo({ titulo: livro.titulo, autores: livro.autor, genero: livro.genero }) }}>Minha obra já foi publicada</button>
          </div>
        </Modal>
      )}
    </Modal>
  )
}

export default function Biblioteca({ ir }: { ir(t: Tela): void }) {
  const { livros, sub, criarLivro, inserirLivro, excluirLivro, restaurarLivro, apagarDaLixeira, inspiracoes, setInspiracoes, config, setConfig } = useApp()
  const emPe = config.vistaEstante === 'estante'
  const donoLocal = useApp(s => s.donoLocal), lixeira = useApp(s => s.lixeira).filter(x => x.dono === donoLocal)
  const [verLixeira, setVerLixeira] = useState(false)
  /** o livro cuja janela de informações está aberta */
  const [ficha, setFicha] = useState<string | null>(null)
  const [apagar, setApagar] = useState<string | null>(null)
  const [insp, setInsp] = useState({ texto: '', fonte: '' })
  // uma inspiração por dia, em rodízio
  const doDia = inspiracoes.length ? inspiracoes[Math.floor(Date.now() / 86_400_000) % inspiracoes.length] : null
  const [novo, setNovo] = useState(false)
  const [form, setForm] = useState({ titulo: '', autor: '', genero: '' })
  const [msg, setMsg] = useState('')
  const [excluir, setExcluir] = useState<string | null>(null)
  const docx = useRef<HTMLInputElement>(null)
  const backup = useRef<HTMLInputElement>(null)
  const [nuvem, setNuvem] = useState(false)
  const exigirVaga = (fn: () => void) => fn

  async function aoImportarDocx(f?: File) {
    if (!f) return
    setMsg('Importando manuscrito…')
    try {
      const { capitulos, pagina, original } = await importarDocx(f, f.name)
      const id = criarLivro({ titulo: f.name.replace(/\.docx$/i, ''), capitulos, pagina: { ...PAGINA_PADRAO, ...pagina }, docx: f.name })
      await salvarDocx(id, original)
      setMsg('')
      ir({ nome: 'livro', id, extrair: true })
    } catch (e) { setMsg('Não foi possível importar: ' + (e as Error).message) }
  }
  async function aoRestaurar(f?: File) {
    if (!f) return
    try {
      if (!/\.zip$/i.test(f.name)) { inserirLivro(await lerBackup(f)); return setMsg('Backup restaurado.') }
      setMsg(await restaurarEstante(f))
    } catch (e) { setMsg((e as Error).message) }
  }
  /** Backup da estante inteira (ZIP): restaura livro a livro, até onde o plano comporta. Os livros entram como novos. */
  async function restaurarEstante(f: File) {
    const arquivos = await abrirBackupTotal(f)
    let n = 0
    for (const a of arquivos) { inserirLivro(await lerBackup(a)); n++ }
    return `${n} de ${arquivos.length} ${arquivos.length === 1 ? 'livro restaurado' : 'livros restaurados'}.${n < arquivos.length ? ' Os demais não couberam no limite de livros do seu plano.' : ''}`
  }

  const alvo = livros.find(l => l.id === excluir)
  return (
    <section className="pagina">
      <div className="cabecalho">
        <div>
          <h1>Sua estante</h1>
          <p className="sub">{livros.length ? `${livros.length} ${livros.length === 1 ? 'livro guardado' : 'livros guardados'} neste aparelho${nuvemLigada() ? ' e na nuvem da sua conta' : ''}` : 'Comece criando um livro ou importando um manuscrito do Word.'}</p>
        </div>
        <div className="acoes">
          <button className="primario" onClick={exigirVaga(() => setNovo(true))}>Novo livro</button>
          <button onClick={exigirVaga(() => docx.current?.click())}>Importar DOCX</button>
          <button onClick={exigirVaga(() => backup.current?.click())}>Restaurar backup</button>
          {lixeira.length > 0 && <button title="Livros excluídos nos últimos 30 dias, para restaurar" onClick={() => setVerLixeira(true)}>Lixeira ({lixeira.length})</button>}
          {livros.length > 0 && <button title="Baixa um ZIP com o backup de cada livro: capítulos, fichas, enredo, mapas, capa e imagens" onClick={async () => { setMsg('Preparando o backup da estante…'); try { baixar(await gerarBackupTotal(livros), `entretramas_estante_${diaDe()}.zip`); void registrarEvento('exportacao', '', `Backup da estante inteira: ${livros.length} ${livros.length === 1 ? 'livro' : 'livros'}`); setMsg('Backup da estante baixado. Guarde o arquivo fora deste computador também.') } catch (e) { setMsg('Não foi possível gerar o backup: ' + (e as Error).message) } }}>Backup de tudo</button>}
          {livros.length > 0 && <button className="vista-estante" title={emPe ? 'Ver as capas lado a lado' : 'Ver os livros em pé, como numa estante de verdade'} aria-pressed={emPe} onClick={() => setConfig({ vistaEstante: emPe ? 'capas' : 'estante' })}>{emPe ? 'Ver as capas' : 'Ver na estante'}</button>}
          {nuvemLigada() && <button className="botao-nuvem" title="Seus livros ficam guardados na nuvem da conta e se atualizam sozinhos" onClick={() => setNuvem(true)}><EstadoNuvem /></button>}
          <input ref={docx} type="file" accept=".docx" hidden onChange={e => { aoImportarDocx(e.target.files?.[0]); e.target.value = '' }} />
          <input ref={backup} type="file" accept=".json,.autor,.zip" hidden onChange={e => { aoRestaurar(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>
      <ResumoPenas abrir={() => ir({ nome: 'conquistas' })} />
      {livros.length > 0 && <RitmoCurto abrir={() => ir({ nome: 'conquistas' })} />}
      {msg && <div className="aviso">{msg}</div>}

      {!livros.length && <blockquote className="epigrafe">“Escrever é reescrever.”<cite>Comece pelo primeiro capítulo — ou traga o manuscrito que já existe.</cite></blockquote>}
      {livros.length > 0 && doDia && <blockquote className="epigrafe pequena">“{doDia.texto}”{doDia.fonte && <cite>{doDia.fonte}</cite>}</blockquote>}
      {emPe ? (
        <div className="estante3d">
          {livros.map(l => <LivroEmPe key={l.id} livro={l} abrir={() => setFicha(l.id)} />)}
        </div>
      ) : (
      <div className="estante">
        {livros.map(l => {
          const n = palavrasLivro(l)
          const editavel = true
          return (
            <article key={l.id} className="livro">
              <CapaEstante livro={l} abrir={() => ir({ nome: 'livro', id: l.id })} />
              <div className="progresso" role="progressbar" aria-label="Progresso em relação à meta de palavras" aria-valuemin={0} aria-valuemax={l.meta} aria-valuenow={Math.min(n, l.meta)} title={`${n} de ${l.meta} palavras`}><i style={{ width: Math.min(100, (n / l.meta) * 100) + '%' }} /></div>
              <p className="meta">
                {n.toLocaleString('pt-BR')} palavras · {l.capitulos.length} cap. <button className="link" onClick={() => setFicha(l.id)}>Ficha</button>
                {!editavel && <span className="etiqueta">Leitura</span>}
              </p>
              <p className="meta">Editado em {new Date(l.atualizadoEm).toLocaleDateString('pt-BR')} <button className="link perigo" onClick={() => setExcluir(l.id)}>Excluir</button></p>
            </article>
          )
        })}
      </div>
      )}

      {ficha && livros.some(l => l.id === ficha) && <FichaDoLivro livro={livros.find(l => l.id === ficha)!} onClose={() => setFicha(null)} ir={ir} />}

      <details className="bloco inspiracoes">
        <summary>Inspirações ({inspiracoes.length})</summary>
        <p className="dica">Frases, imagens e ideias que você quer ter por perto. Uma delas aparece por dia no alto da estante. Ficam guardadas só neste navegador.</p>
        {inspiracoes.map(i => <p key={i.id} className="inspiracao"><span>“{i.texto}”{i.fonte && <small> — {i.fonte}</small>}</span><button className="icone" title="Remover inspiração" onClick={() => setInspiracoes(inspiracoes.filter(x => x.id !== i.id))}>×</button></p>)}
        <form className="comentar" onSubmit={e => { e.preventDefault(); if (!insp.texto.trim()) return; setInspiracoes([...inspiracoes, { id: Date.now().toString(36), texto: insp.texto.trim(), fonte: insp.fonte.trim() }]); setInsp({ texto: '', fonte: '' }) }}>
          <input value={insp.texto} placeholder="A frase ou ideia" aria-label="Inspiração" maxLength={400} onChange={e => setInsp({ ...insp, texto: e.target.value })} />
          <input value={insp.fonte} placeholder="De onde vem (opcional)" aria-label="Fonte" maxLength={120} style={{ maxWidth: 220 }} onChange={e => setInsp({ ...insp, fonte: e.target.value })} />
          <button disabled={!insp.texto.trim()}>Guardar</button>
        </form>
      </details>

      {novo && (
        <Modal titulo="Novo livro" onClose={() => setNovo(false)}>
          <form onSubmit={e => { e.preventDefault(); const id = criarLivro({ ...form, titulo: form.titulo.trim() || 'Livro sem título' }); setNovo(false); setForm({ titulo: '', autor: '', genero: '' }); ir({ nome: 'livro', id }) }}>
            <label>Título<input autoFocus value={form.titulo} onChange={e => setForm({ ...form, titulo: e.target.value })} /></label>
            <label>Autor(a)<input value={form.autor} onChange={e => setForm({ ...form, autor: e.target.value })} /></label>
            <label>Gênero<input value={form.genero} onChange={e => setForm({ ...form, genero: e.target.value })} placeholder="Fantasia, romance, suspense…" /></label>
            <div className="rodape"><button type="button" onClick={() => setNovo(false)}>Cancelar</button><button className="primario">Criar livro</button></div>
          </form>
        </Modal>
      )}
      {nuvem && <Nuvem livros={livros} restaurar={restaurarEstante} onClose={() => setNuvem(false)} />}
      {alvo && (
        <Modal titulo="Excluir livro" onClose={() => setExcluir(null)}>
          <p>Mandar <strong>{alvo.titulo}</strong> para a lixeira, com todos os capítulos, fichas e imagens? Ele fica guardado neste aparelho por {DIAS_LIXEIRA} dias e pode ser restaurado nesse prazo. Na nuvem e nos outros aparelhos ele deixa de aparecer.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { excluirLivro(alvo.id); setExcluir(null) }}>Mandar para a lixeira</button></div>
        </Modal>
      )}
      {verLixeira && (
        <Modal titulo="Lixeira" onClose={() => { setVerLixeira(false); setApagar(null) }}>
          <p className="dica">Livros excluídos ficam guardados neste aparelho por {DIAS_LIXEIRA} dias. Restaurar devolve o livro à estante, com texto, fichas, imagens e histórico, e ele volta para a nuvem da conta.</p>
          {lixeira.length === 0 ? <p>A lixeira está vazia.</p> : <ul className="lixeira">{lixeira.map(x => { const resta = Math.max(0, DIAS_LIXEIRA - Math.floor((Date.now() - x.em) / 86_400_000)); return (
            <li key={x.livro.id}>
              <div><strong>{x.livro.titulo}</strong><span>{palavrasLivro(x.livro).toLocaleString('pt-BR')} palavras · {x.livro.capitulos.length} cap. · excluído em {data(x.em)} · {resta <= 1 ? 'último dia' : `some em ${resta} dias`}</span></div>
              {apagar === x.livro.id
                ? <span className="confirma">Apagar de vez? Não tem volta. <button className="perigo" onClick={() => { apagarDaLixeira(x.livro.id); setApagar(null) }}>Apagar</button><button onClick={() => setApagar(null)}>Cancelar</button></span>
                : <span className="acoes"><button className="primario" onClick={() => restaurarLivro(x.livro.id)}>Restaurar</button><button className="link perigo" onClick={() => setApagar(x.livro.id)}>Apagar de vez</button></span>}
            </li>) })}</ul>}
        </Modal>
      )}
    </section>
  )
}

import { useEffect, useRef, useState } from 'react'
import { palavrasLivro, salvarDocx, useApp } from './store'
import { PAGINA_PADRAO } from './pagina'
import { acesso, PLANOS, podeCriarLivro, podeEditar } from './planos'
import { abrirBackupTotal, gerarBackupTotal, lerBackup } from './exportar'
import { importarDocx } from './docx'
import { baixar, Modal } from './ui'
import { Nuvem } from './TelaNuvem'
import { nuvemLigada } from './nuvem'
import { diaDe, useApp as estado } from './store'
import { capaMiniatura } from './capa'
import type { Livro } from './types'
import type { Tela } from './App'
import { ResumoPenas } from './Conquistas'

const miniaturas = new Map<string, string>()
/** Livro com capa criada mostra a capa de verdade; os outros, a capa lisa com título e autor. */
function CapaEstante({ livro, abrir }: { livro: Livro; abrir(): void }) {
  const chave = livro.capa ? JSON.stringify([livro.id, livro.capa, livro.titulo, livro.autor, livro.pagina?.largura, livro.pagina?.altura]) : ''
  const [src, setSrc] = useState(miniaturas.get(chave))
  useEffect(() => {
    if (!chave || miniaturas.has(chave)) return setSrc(miniaturas.get(chave))
    let vivo = true
    void capaMiniatura(livro).then(d => { miniaturas.set(chave, d); if (vivo) setSrc(d) }).catch(() => {})
    return () => { vivo = false }
  }, [chave])
  if (src) return <button className="capa com-arte" onClick={abrir} aria-label={`${livro.titulo}, de ${livro.autor}`}><img src={src} alt="" /></button>
  return (
    <button className="capa" style={{ background: livro.cor }} onClick={abrir}>
      <strong>{livro.titulo}</strong>
      <span>{livro.autor}</span>
    </button>
  )
}

export default function Biblioteca({ ir }: { ir(t: Tela): void }) {
  const { livros, sub, criarLivro, inserirLivro, excluirLivro, inspiracoes, setInspiracoes } = useApp()
  const [insp, setInsp] = useState({ texto: '', fonte: '' })
  // uma inspiração por dia, em rodízio
  const doDia = inspiracoes.length ? inspiracoes[Math.floor(Date.now() / 86_400_000) % inspiracoes.length] : null
  const [limite, setLimite] = useState(false)
  const [novo, setNovo] = useState(false)
  const [form, setForm] = useState({ titulo: '', autor: '', genero: '' })
  const [msg, setMsg] = useState('')
  const [excluir, setExcluir] = useState<string | null>(null)
  const docx = useRef<HTMLInputElement>(null)
  const backup = useRef<HTMLInputElement>(null)
  const [nuvem, setNuvem] = useState(false)
  const ac = acesso(sub)

  const exigirVaga = (fn: () => void) => () => (podeCriarLivro(sub, livros) ? fn() : setLimite(true))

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
    for (const a of arquivos) { if (!podeCriarLivro(estado.getState().sub, estado.getState().livros)) break; inserirLivro(await lerBackup(a)); n++ }
    return `${n} de ${arquivos.length} ${arquivos.length === 1 ? 'livro restaurado' : 'livros restaurados'}.${n < arquivos.length ? ' Os demais não couberam no limite de livros do seu plano.' : ''}`
  }

  const alvo = livros.find(l => l.id === excluir)
  return (
    <section className="pagina">
      <div className="cabecalho">
        <div>
          <h1>Sua estante</h1>
          <p className="sub">{livros.length ? `${livros.length} ${livros.length === 1 ? 'livro guardado' : 'livros guardados'} neste navegador` : 'Comece criando um livro ou importando um manuscrito do Word.'}</p>
        </div>
        <div className="acoes">
          <button className="primario" onClick={exigirVaga(() => setNovo(true))}>Novo livro</button>
          <button onClick={exigirVaga(() => docx.current?.click())}>Importar DOCX</button>
          <button onClick={exigirVaga(() => backup.current?.click())}>Restaurar backup</button>
          {livros.length > 0 && <button title="Baixa um ZIP com o backup de cada livro: capítulos, fichas, enredo, mapas, capa e imagens" onClick={async () => { setMsg('Preparando o backup da estante…'); try { baixar(await gerarBackupTotal(livros), `entretramas_estante_${diaDe()}.zip`); setMsg('Backup da estante baixado. Guarde o arquivo fora deste computador também.') } catch (e) { setMsg('Não foi possível gerar o backup: ' + (e as Error).message) } }}>Backup de tudo</button>}
          {nuvemLigada() && <button title="Guarda a estante na nuvem, cifrada com a sua senha, e a traz para outro aparelho" onClick={() => setNuvem(true)}>Nuvem</button>}
          <input ref={docx} type="file" accept=".docx" hidden onChange={e => { aoImportarDocx(e.target.files?.[0]); e.target.value = '' }} />
          <input ref={backup} type="file" accept=".json,.autor,.zip" hidden onChange={e => { aoRestaurar(e.target.files?.[0]); e.target.value = '' }} />
        </div>
      </div>
      <ResumoPenas abrir={() => ir({ nome: 'conquistas' })} />
      {msg && <div className="aviso">{msg}</div>}

      {!livros.length && <blockquote className="epigrafe">“Escrever é reescrever.”<cite>Comece pelo primeiro capítulo — ou traga o manuscrito que já existe.</cite></blockquote>}
      {livros.length > 0 && doDia && <blockquote className="epigrafe pequena">“{doDia.texto}”{doDia.fonte && <cite>{doDia.fonte}</cite>}</blockquote>}
      <div className="estante">
        {livros.map(l => {
          const n = palavrasLivro(l)
          const editavel = podeEditar(sub, livros, l.id)
          return (
            <article key={l.id} className="livro">
              <CapaEstante livro={l} abrir={() => ir({ nome: 'livro', id: l.id })} />
              <div className="progresso" role="progressbar" aria-label="Progresso em relação à meta de palavras" aria-valuemin={0} aria-valuemax={l.meta} aria-valuenow={Math.min(n, l.meta)} title={`${n} de ${l.meta} palavras`}><i style={{ width: Math.min(100, (n / l.meta) * 100) + '%' }} /></div>
              <p className="meta">
                {n.toLocaleString('pt-BR')} palavras · {l.capitulos.length} cap.
                {!editavel && <span className="etiqueta">Leitura</span>}
              </p>
              <p className="meta">Editado em {new Date(l.atualizadoEm).toLocaleDateString('pt-BR')} <button className="link perigo" onClick={() => setExcluir(l.id)}>Excluir</button></p>
            </article>
          )
        })}
      </div>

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
      {limite && (
        <Modal titulo={ac.tipo === 'expirado' ? 'Acesso encerrado' : 'Limite de livros do Essencial'} onClose={() => setLimite(false)}>
          {ac.tipo === 'expirado'
            ? <p>Para criar ou importar livros é preciso um plano ativo. Seus livros atuais continuam disponíveis para leitura e exportação em DOCX.</p>
            : <p>O plano Essencial comporta até {PLANOS.essencial.livros} livros. Seus livros atuais continuam acessíveis normalmente. No Premium os livros são ilimitados.</p>}
          <div className="rodape"><button onClick={() => setLimite(false)}>Agora não</button><button className="primario" onClick={() => ir({ nome: 'conta' })}>Ver planos</button></div>
        </Modal>
      )}
      {nuvem && <Nuvem livros={livros} restaurar={restaurarEstante} onClose={() => setNuvem(false)} />}
      {alvo && (
        <Modal titulo="Excluir livro" onClose={() => setExcluir(null)}>
          <p>Excluir <strong>{alvo.titulo}</strong> com todos os capítulos, fichas e imagens? Isso não pode ser desfeito. Se quiser guardar uma cópia, faça antes o backup na aba Exportar.</p>
          <div className="rodape"><button onClick={() => setExcluir(null)}>Cancelar</button><button className="perigo" onClick={() => { excluirLivro(alvo.id); setExcluir(null) }}>Excluir definitivamente</button></div>
        </Modal>
      )}
    </section>
  )
}

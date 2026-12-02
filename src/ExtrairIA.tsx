import { useEffect, useState } from 'react'
import type { Livro } from './types'
import { palavrasLivro, useApp } from './store'
import { TRACOS } from './analise'
import { aplicar, extrairLocal, extrairUniverso, gravarChaveClaude, lerChaveClaude, modelosLocais, type Extracao, type Selecao } from './extracao'
import { Modal } from './ui'

export default function ExtrairIA({ livro, onClose }: { livro: Livro; onClose(): void }) {
  const { editarLivro, config, setConfig } = useApp()
  const local = config.ia !== 'claude'
  const [modelos, setModelos] = useState<string[] | null | 'erro'>(null)
  const [chave, setChave] = useState(lerChaveClaude())
  const [autorizo, setAutorizo] = useState(false)
  const [ocupado, setOcupado] = useState(false)
  const [progresso, setProgresso] = useState('')
  const [erro, setErro] = useState('')
  const [ex, setEx] = useState<Extracao | null>(null)
  const [sel, setSel] = useState<Selecao | null>(null)
  const [feito, setFeito] = useState<ReturnType<typeof aplicar> | null>(null)
  const n = palavrasLivro(livro)

  function procurarOllama() {
    setModelos(null)
    modelosLocais().then(m => { setModelos(m); if (m.length && !m.includes(useApp.getState().config.iaModelo)) setConfig({ iaModelo: m[0] }) }).catch(() => setModelos('erro'))
  }
  useEffect(() => { if (local) procurarOllama() }, [local])
  const prontoLocal = Array.isArray(modelos) && modelos.length > 0 && !!config.iaModelo

  async function rodar() {
    setOcupado(true)
    setErro('')
    setProgresso('')
    try {
      const r = local
        ? await extrairLocal(livro, config.iaModelo, (f, t) => setProgresso(`Trecho ${Math.min(f + 1, t)} de ${t}.`))
        : await extrairUniverso(livro, chave.trim(), c => setProgresso(`${c.toLocaleString('pt-BR')} caracteres de fichas recebidos.`))
      setEx(r)
      setSel({ personagens: r.personagens.map(() => true), lugares: r.lugares.map(() => true), objetos: r.objetos.map(() => true), relacoes: true, cenas: true })
    } catch (e) {
      setErro((e as Error).message)
    } finally {
      setOcupado(false)
    }
  }

  function gravar() {
    if (!ex || !sel) return
    let r: ReturnType<typeof aplicar> | null = null
    editarLivro(livro.id, l => { r = aplicar(l, ex, sel) })
    setFeito(r)
  }

  const alternar = (grupo: 'personagens' | 'lugares' | 'objetos', i: number) => sel && setSel({ ...sel, [grupo]: sel[grupo].map((v, k) => (k === i ? !v : v)) })
  const existe = (tipo: string, nome: string) => livro.fichas.some(f => f.tipo === tipo && [f.nome, ...f.apelidos.split(',')].some(x => x.trim().toLowerCase() === nome.trim().toLowerCase()))
  const vazio = ex && !ex.personagens.length && !ex.lugares.length && !ex.objetos.length && !ex.cenas.length

  return (
    <Modal titulo="Montar o universo com IA" onClose={onClose} largo={!!ex && !feito}>
      {feito ? (
        <>
          <p><strong>Universo atualizado.</strong> {feito.fichas} {feito.fichas === 1 ? 'ficha criada' : 'fichas criadas'}, {feito.completadas} {feito.completadas === 1 ? 'ficha existente completada' : 'fichas existentes completadas'}, {feito.relacoes} {feito.relacoes === 1 ? 'relação' : 'relações'} e {feito.cenas} {feito.cenas === 1 ? 'cena' : 'cenas'} no enredo.</p>
          <p className="dica">Nada do que você já tinha escrito nas fichas foi substituído. Confira o resultado nas abas Universo e Enredo.</p>
          <div className="rodape"><button className="primario" onClick={onClose}>Concluir</button></div>
        </>
      ) : ex && sel ? (
        <>
          <p className="dica">Revise o que a IA encontrou e desmarque o que não quiser. Características físicas trazem a citação do manuscrito; as que a IA não conseguiu citar literalmente entram como “escolha criativa” para você conferir.</p>
          {vazio && <div className="aviso">A IA não encontrou personagens, lugares ou cenas neste texto.</div>}
          <div className="extracao">
            <section>
              <h4>Personagens ({ex.personagens.length})</h4>
              {ex.personagens.map((p, i) => (
                <label key={i} className="item-ex">
                  <input type="checkbox" checked={sel.personagens[i]} onChange={() => alternar('personagens', i)} />
                  <span>
                    <strong>{p.nome}</strong>{p.papel && <em className="etiqueta">{p.papel}</em>}{existe('personagem', p.nome) && <em className="etiqueta autor">completa ficha existente</em>}
                    {p.apelidos.length > 0 && <small>Também: {p.apelidos.join(', ')}</small>}
                    <small>{p.descricao}</small>
                    {p.tracos.map((t, k) => <small key={k}><b>{TRACOS.find(x => x.chave === t.chave)?.rotulo}:</b> {t.valor} <q>{t.trecho}</q></small>)}
                  </span>
                </label>
              ))}
            </section>
            <section>
              <h4>Lugares ({ex.lugares.length})</h4>
              {ex.lugares.map((x, i) => (
                <label key={i} className="item-ex"><input type="checkbox" checked={sel.lugares[i]} disabled={existe('lugar', x.nome)} onChange={() => alternar('lugares', i)} /><span><strong>{x.nome}</strong>{existe('lugar', x.nome) && <em className="etiqueta">já existe</em>}<small>{x.descricao}</small></span></label>
              ))}
              <h4>Objetos ({ex.objetos.length})</h4>
              {ex.objetos.map((x, i) => (
                <label key={i} className="item-ex"><input type="checkbox" checked={sel.objetos[i]} disabled={existe('objeto', x.nome)} onChange={() => alternar('objetos', i)} /><span><strong>{x.nome}</strong>{existe('objeto', x.nome) && <em className="etiqueta">já existe</em>}<small>{x.descricao}</small></span></label>
              ))}
            </section>
            <section>
              <label className="item-ex"><input type="checkbox" checked={sel.relacoes} onChange={() => setSel({ ...sel, relacoes: !sel.relacoes })} /><span><strong>Relações ({ex.relacoes.length})</strong>{ex.relacoes.map((r, i) => <small key={i}>{r.a} — <i>{r.rotulo}</i> — {r.b}</small>)}</span></label>
              <label className="item-ex"><input type="checkbox" checked={sel.cenas} onChange={() => setSel({ ...sel, cenas: !sel.cenas })} /><span><strong>Cenas do enredo ({ex.cenas.length})</strong>{ex.cenas.map((c, i) => <small key={i}><b>Cap. {c.capitulo}{c.virada ? ' · virada' : ''}:</b> {c.titulo}</small>)}</span></label>
              {ex.genero && !livro.genero && <p className="dica">Gênero sugerido: {ex.genero}</p>}
            </section>
          </div>
          <div className="rodape"><button onClick={onClose}>Descartar</button><button className="primario" disabled={!!vazio} onClick={gravar}>Gravar no livro</button></div>
        </>
      ) : (
        <>
          <p>A IA lê o manuscrito e propõe as fichas de <strong>personagens</strong> (com aparência e a citação de origem), <strong>lugares</strong>, <strong>objetos</strong>, as <strong>relações</strong> entre personagens e as <strong>cenas</strong> principais. Você revisa tudo antes de gravar.</p>
          <div className="chips">
            <button className={local ? 'ativo' : ''} disabled={ocupado} onClick={() => setConfig({ ia: 'local' })}>Strella local (neste computador)</button>
            <button className={!local ? 'ativo' : ''} disabled={ocupado} onClick={() => setConfig({ ia: 'claude' })}>Claude, com chave própria</button>
          </div>
          {local ? (
            <>
              {modelos === null && <p className="dica">Procurando o Ollama neste computador…</p>}
              {modelos === 'erro' && (
                <div className="aviso">
                  <strong>Ollama não encontrado.</strong> A IA local usa o Ollama, um programa gratuito que roda os modelos no seu computador. Instale-o em ollama.com, abra-o e baixe um modelo (por exemplo, no terminal: <code>ollama pull llama3.1:8b</code>). Depois clique em <button className="link" onClick={procurarOllama}>procurar de novo</button>.
                  {!/^(localhost|127.0.0.1)$/.test(location.hostname) && <> Como você está usando o app pela internet, o Ollama também precisa autorizar este site: defina a variável de ambiente <code>OLLAMA_ORIGINS</code> com o valor <code>{location.origin}</code> e reinicie o Ollama.</>}
                </div>
              )}
              {Array.isArray(modelos) && !modelos.length && <div className="aviso">O Ollama está aberto, mas sem nenhum modelo instalado. Baixe um (por exemplo: <code>ollama pull llama3.1:8b</code>) e clique em <button className="link" onClick={procurarOllama}>procurar de novo</button>.</div>}
              {Array.isArray(modelos) && modelos.length > 0 && (
                <label>Modelo instalado
                  <select value={config.iaModelo} disabled={ocupado} onChange={e => setConfig({ iaModelo: e.target.value })}>{modelos.map(m => <option key={m}>{m}</option>)}</select>
                </label>
              )}
              <p className="dica">O manuscrito é analisado capítulo por capítulo e <strong>não sai deste computador</strong>. Funciona sem internet. Modelos pequenos são mais rápidos, mas erram mais; revise com atenção.</p>
            </>
          ) : (
            <>
              <label>Sua chave da API da Anthropic (Claude)
                <input type="password" value={chave} autoComplete="off" placeholder="sk-ant-…" onChange={e => { setChave(e.target.value); gravarChaveClaude(e.target.value) }} />
              </label>
              <p className="dica">A chave fica só nesta aba do navegador e é usada apenas para este pedido. O uso é cobrado na sua conta da Anthropic.</p>
              <label className="check autorizacao">
                <input type="checkbox" checked={autorizo} onChange={e => setAutorizo(e.target.checked)} />
                <span>Autorizo o envio do <strong>texto completo deste livro</strong> ({n.toLocaleString('pt-BR')} palavras, {livro.capitulos.length} {livro.capitulos.length === 1 ? 'capítulo' : 'capítulos'}) à API da Anthropic, somente para extrair estas informações. O tratamento do texto segue os termos da sua conta na Anthropic.</span>
              </label>
            </>
          )}
          {n === 0 && <div className="aviso">Este livro ainda não tem texto para analisar.</div>}
          {erro && <div className="aviso erro">{erro}</div>}
          {ocupado && <p className="dica">Lendo o manuscrito… {progresso || 'livros longos podem levar alguns minutos.'}</p>}
          <div className="rodape">
            <button onClick={onClose}>{ocupado ? 'Fechar' : 'Agora não'}</button>
            <button className="primario" disabled={ocupado || n === 0 || (local ? !prontoLocal : !autorizo || !chave.trim())} onClick={rodar}>{ocupado ? 'Analisando…' : 'Analisar manuscrito'}</button>
          </div>
        </>
      )}
    </Modal>
  )
}

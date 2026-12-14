// Janela da nuvem: o estado da nuvem da conta (automática) e a cópia extra da estante, cifrada com uma senha do autor.
import { useEffect, useState } from 'react'
import { apagarDaNuvem, estadoNuvem, guardarNaNuvem, trazerDaNuvem, type CopiaNuvem } from './nuvem'
import { gerarBackupTotal } from './exportar'
import { confirmar, Modal, Progresso } from './ui'
import { abrirSincAntiga, recomecarNuvem, retomarSinc, sincDisponivel, sincronizar, useSinc } from './sinc'
import type { Livro } from './types'

const mb = (n: number) => (n < 1_000_000 ? `${Math.max(1, Math.round(n / 1000))} KB` : `${(n / 1_000_000).toFixed(1).replace('.', ',')} MB`)
const quando = (t: number) => new Date(t).toLocaleString('pt-BR', { dateStyle: 'long', timeStyle: 'short' })
const SENHA_MIN = 8

export function Nuvem({ livros, restaurar, onClose }: { livros: Livro[]; restaurar(zip: File): Promise<string>; onClose(): void }) {
  const [copia, setCopia] = useState<CopiaNuvem | null | undefined>(undefined)
  const [modo, setModo] = useState<'guardar' | 'trazer' | null>(null)
  const [senha, setSenha] = useState('')
  const [deNovo, setDeNovo] = useState('')
  const [andando, setAndando] = useState<{ rotulo: string; fracao?: number } | null>(null)
  const [msg, setMsg] = useState<{ texto: string; erro?: boolean } | null>(null)

  useEffect(() => { estadoNuvem().then(setCopia).catch(e => { setCopia(null); setMsg({ texto: (e as Error).message, erro: true }) }) }, [])
  const abrir = (m: 'guardar' | 'trazer') => { setModo(m); setSenha(''); setDeNovo(''); setMsg(null) }

  async function guardar() {
    if (copia && !(await confirmar(`A cópia guardada em ${quando(copia.criadoEm)} será substituída pela estante deste aparelho. Continuar?`, 'Substituir a cópia', false))) return
    setMsg(null)
    try {
      setAndando({ rotulo: 'Preparando e cifrando a estante…' })
      const zip = await gerarBackupTotal(livros)
      const nova = await guardarNaNuvem(zip, senha, livros.length, f => setAndando({ rotulo: 'Enviando a cópia cifrada…', fracao: f }))
      setCopia(nova); setModo(null)
      setMsg({ texto: 'Estante guardada na nuvem. Para abri-la em outro aparelho, entre na mesma conta e use esta mesma senha da cópia.' })
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }) } finally { setAndando(null); setSenha(''); setDeNovo('') }
  }
  async function trazer() {
    if (!copia) return
    setMsg(null)
    try {
      setAndando({ rotulo: 'Baixando a cópia…', fracao: 0 })
      const zip = await trazerDaNuvem(copia, senha, f => setAndando({ rotulo: f < 1 ? 'Baixando a cópia…' : 'Abrindo com a senha…', fracao: f }))
      setAndando({ rotulo: 'Colocando os livros na estante…' })
      const feito = await restaurar(zip)
      setModo(null)
      setMsg({ texto: feito + ' Os livros que já estavam neste aparelho continuam como estavam.' })
    } catch (e) { setMsg({ texto: (e as Error).message, erro: true }) } finally { setAndando(null); setSenha('') }
  }
  async function apagar() {
    if (!(await confirmar('Apagar a cópia guardada na nuvem? Os livros deste aparelho não são tocados. Isso não pode ser desfeito.', 'Apagar a cópia'))) return
    try { await apagarDaNuvem(); setCopia(null); setModo(null); setMsg({ texto: 'A cópia da nuvem foi apagada.' }) } catch (e) { setMsg({ texto: (e as Error).message, erro: true }) }
  }

  const senhaOk = senha.length >= SENHA_MIN && (modo !== 'guardar' || senha === deNovo)
  return (
    <Modal titulo="Nuvem" onClose={andando ? () => {} : onClose}>
      {sincDisponivel() && <Sincronizacao />}
      <h4>Cópia extra, com senha só sua</h4>
      {copia === undefined ? <p className="dica">Consultando a nuvem…</p>
        : copia ? <p>Há uma cópia guardada em <strong>{quando(copia.criadoEm)}</strong>, com {copia.livros} {copia.livros === 1 ? 'livro' : 'livros'} ({mb(copia.tamanho)}).</p>
          : <p>Você ainda não tem cópia na nuvem.</p>}
      <p className="dica">A estante é cifrada neste aparelho, com a sua senha, antes de subir: ninguém além de você consegue ler o texto. A senha não fica guardada em lugar nenhum. <strong>Se você a esquecer, a cópia da nuvem não abre mais</strong> (os livros deste aparelho continuam aqui).</p>
      {msg && <div className={'aviso' + (msg.erro ? ' erro' : '')}>{msg.texto}</div>}
      {andando && <Progresso rotulo={andando.rotulo} fracao={andando.fracao} />}

      {!andando && !modo && copia !== undefined && (
        <div className="rodape">
          {copia && <button className="link perigo" onClick={apagar}>Apagar a cópia</button>}
          {copia && <button onClick={() => abrir('trazer')}>Trazer para este aparelho</button>}
          <button className="primario" disabled={!livros.length} title={livros.length ? '' : 'Não há livros neste aparelho para guardar'} onClick={() => abrir('guardar')}>Guardar a estante na nuvem</button>
        </div>
      )}
      {!andando && modo && (
        <form onSubmit={e => { e.preventDefault(); if (senhaOk) void (modo === 'guardar' ? guardar() : trazer()) }}>
          <label>{modo === 'guardar' ? `Senha da cópia (mínimo de ${SENHA_MIN} caracteres)` : 'Senha usada ao guardar a cópia'}
            <input type="password" autoFocus autoComplete={modo === 'guardar' ? 'new-password' : 'current-password'} value={senha} onChange={e => setSenha(e.target.value)} /></label>
          {modo === 'guardar' && <label>Repita a senha
            <input type="password" autoComplete="new-password" value={deNovo} onChange={e => setDeNovo(e.target.value)} /></label>}
          {modo === 'guardar' && deNovo.length > 0 && senha !== deNovo && <p className="dica">As duas senhas ainda não são iguais.</p>}
          {modo === 'guardar' && <p className="dica">Sobem os {livros.length === 1 ? 'dados do livro' : `${livros.length} livros`} deste aparelho: capítulos, fichas, enredo, mapas, capas e imagens.</p>}
          {modo === 'trazer' && <p className="dica">Os livros da cópia entram na estante como livros novos. Nada do que está neste aparelho é substituído ou apagado.</p>}
          <div className="rodape"><button type="button" onClick={() => setModo(null)}>Cancelar</button><button type="submit" className="primario" disabled={!senhaOk}>{modo === 'guardar' ? 'Cifrar e guardar' : 'Baixar e abrir'}</button></div>
        </form>
      )}
    </Modal>
  )
}

const hora = (t: number) => new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })

/** Como a nuvem está agora, em poucas palavras. */
export function rotuloNuvem(s: ReturnType<typeof useSinc.getState>) {
  if (s.antiga) return { texto: 'Nuvem: falta um passo', tom: 'erro' }
  if (!s.ligada) return s.erro ? { texto: 'Sem conexão com a nuvem', tom: 'erro' } : { texto: 'Conectando à nuvem…', tom: 'andando' }
  if (s.erro) return { texto: 'Guardado neste aparelho; a nuvem volta já', tom: 'erro' }
  if (s.andando || s.pendente) return { texto: 'Salvando na nuvem…', tom: 'andando' }
  return { texto: s.ultima ? `Salvo na nuvem às ${hora(s.ultima)}` : 'Ligado à nuvem', tom: '' }
}
/** A luz e o texto do estado da nuvem, para a estante e a oficina. */
export function EstadoNuvem() {
  const r = rotuloNuvem(useSinc())
  return <span className="estado-nuvem"><span className={'sinc-luz ' + r.tom} aria-hidden="true" /> {r.texto}</span>
}

/** A nuvem da conta: os livros sobem e se atualizam sozinhos. Aqui se vê o estado e se resolve o que pedir atenção. */
function Sincronizacao() {
  const s = useSinc()
  const [senha, setSenha] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [erro, setErro] = useState('')
  const r = rotuloNuvem(s)
  const tentar = async (fn: () => Promise<unknown>) => { setErro(''); setOcupado(true); try { await fn() } catch (e) { setErro((e as Error).message) } finally { setOcupado(false); setSenha('') } }
  async function recomecar() {
    if (await confirmar('Recomeçar a nuvem com os livros deste aparelho? O que estava guardado na nuvem com a senha antiga da sincronização será apagado, porque sem a senha não dá para abri-lo. Os livros deste aparelho não são tocados. Isso não pode ser desfeito.', 'Recomeçar a nuvem')) void tentar(recomecarNuvem)
  }

  return (
    <section className="sinc">
      <h4>Nuvem da conta</h4>
      <p><span className={'sinc-luz ' + r.tom} aria-hidden="true" /> {r.texto}</p>
      {s.erro && <div className="aviso erro">{s.erro}</div>}
      {erro && <div className="aviso erro">{erro}</div>}
      {s.avisos.map(a => <div key={a} className="aviso">{a}</div>)}
      {s.antiga ? <>
        <p>Esta conta sincronizava com uma <strong>senha da sincronização</strong>. Agora a nuvem é automática e não pede mais essa senha, mas este aparelho precisa dela uma última vez para trazer os livros que já estavam guardados.</p>
        {ocupado ? <Progresso rotulo="Trazendo os livros e preparando a nuvem…" /> : (
          <form onSubmit={e => { e.preventDefault(); if (senha) void tentar(() => abrirSincAntiga(senha)) }}>
            <label>Senha antiga da sincronização<input type="password" autoFocus autoComplete="current-password" value={senha} onChange={e => setSenha(e.target.value)} /></label>
            <div className="rodape"><button type="button" className="link perigo" onClick={recomecar}>Não lembro: recomeçar com os livros deste aparelho</button><button type="submit" className="primario" disabled={!senha}>Trazer meus livros</button></div>
          </form>)}
      </> : <>
        <p className="dica">Todo livro que você cria ou importa fica guardado na nuvem da sua conta e se atualiza sozinho, como num editor on-line: entre na conta em outro aparelho e os livros estarão lá. Sem internet você continua escrevendo; as mudanças sobem quando a conexão voltar. Se dois aparelhos mexerem no mesmo capítulo, fica o mais recente e o outro texto vai para o histórico de versões. As imagens, a arte da capa e o arquivo original do Word vão junto.</p>
        <div className="rodape"><button className="primario" disabled={s.andando} onClick={() => void (s.ligada ? sincronizar() : retomarSinc())}>{s.ligada ? 'Sincronizar agora' : 'Tentar de novo'}</button></div>
      </>}
    </section>
  )
}

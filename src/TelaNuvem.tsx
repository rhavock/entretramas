// Janela da cópia na nuvem: guardar a estante (cifrada com a senha do autor), trazê-la para este aparelho ou apagá-la.
import { useEffect, useState } from 'react'
import { apagarDaNuvem, estadoNuvem, guardarNaNuvem, trazerDaNuvem, type CopiaNuvem } from './nuvem'
import { gerarBackupTotal } from './exportar'
import { confirmar, Modal, Progresso } from './ui'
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
    <Modal titulo="Cópia na nuvem" onClose={andando ? () => {} : onClose}>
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

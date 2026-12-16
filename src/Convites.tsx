// Convites: cada pessoa pode chamar outras cinco para a oficina. O serviço sorteia o código e guarda quem o usou;
// a entrega é de quem convida — esta tela deixa a mensagem pronta para copiar, mandar no WhatsApp ou por e-mail.
import { useEffect, useState } from 'react'
import { EXIGE_CONVITE, STRELLA } from './extracao'
import { pedirConta } from './sessao'
import { useApp } from './store'
import { Modal } from './ui'

interface Convite { codigo: string; criadoEm: number; usadoEm: number; quem: string | null }
interface Resposta { convites: Convite[]; limite: number }

const formatar = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c
const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR')
/** o endereço desta cópia do Entretramas, para a pessoa convidada entrar no mesmo lugar */
const endereco = () => location.origin + location.pathname.replace(/index\.html$/, '')

export function mensagemDeConvite(nome: string, codigo: string) {
  return `Oi! Eu escrevo no Entretramas, uma oficina para quem está fazendo um livro, e tenho um convite para você.\n\n`
    + `Entre em ${endereco()}, clique em "Criar conta" e use este convite:\n${formatar(codigo)}\n\n— ${nome}`
}

/** O botão ao lado do sininho. Só aparece para quem está com a conta aberta no serviço. */
export function BotaoConvites() {
  const conta = useApp(s => s.sub.conta)
  const sessao = conta?.sessao
  const [aberto, setAberto] = useState(false)
  /** quantos convites ainda dá para criar: vai no número sobre o envelope */
  const [restam, setRestam] = useState<number | null>(null)
  const ligado = !!STRELLA && EXIGE_CONVITE && !!sessao
  useEffect(() => {
    if (!ligado) { setRestam(null); return }
    let vivo = true
    pedirConta<Resposta>('convites').then(r => { if (vivo) setRestam(r.limite - r.convites.length) }).catch(() => {})
    return () => { vivo = false }
  }, [ligado, sessao, aberto])
  if (!ligado || !conta) return null
  return (
    <>
      <button data-novo="convites" className={'sino' + (restam ? ' novo' : '')} onClick={() => setAberto(true)} title={restam === null ? 'Convidar alguém para a oficina' : restam ? `Convidar alguém para a oficina · ${restam} ${restam === 1 ? 'convite' : 'convites'} para dar` : 'Convites: os seus acabaram'} aria-label={restam ? `Convites: ${restam} para dar` : 'Convites'}>
        <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 7 8.5 6 8.5-6" /></svg>
        {!!restam && <span className="nav-conta">{restam}</span>}
      </button>
      {aberto && <PainelConvites nome={conta.nome} onClose={() => setAberto(false)} />}
    </>
  )
}

function PainelConvites({ nome, onClose }: { nome: string; onClose(): void }) {
  const [dados, setDados] = useState<Resposta | null>(null)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')

  useEffect(() => { pedirConta<Resposta>('convites').then(setDados).catch(e => setErro((e as Error).message)) }, [])

  async function criar() {
    setOcupado(true); setErro('')
    try { setDados(await pedirConta<Resposta>('convidar')) } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }

  const livres = dados ? dados.convites.filter(c => !c.usadoEm) : []
  const restam = dados ? dados.limite - dados.convites.length : 0

  return (
    <Modal titulo="Convidar para a oficina" onClose={onClose}>
      <p className="dica">O Entretramas é só por convite. Você tem {dados ? dados.limite : 5} convites para dar a quem quiser: crie um aqui e entregue o código à pessoa do jeito que preferir. Cada convite vale para uma conta só.</p>
      {erro && <div className="aviso">{erro}</div>}
      {!dados && !erro && <p className="dica">Carregando…</p>}
      {dados && (
        <>
          {!dados.convites.length && <p className="dica">Você ainda não criou nenhum convite.</p>}
          <ul className="convites-meus">
            {dados.convites.map(c => (
              <li key={c.codigo} className={c.usadoEm ? 'usado' : ''}>
                <code>{formatar(c.codigo)}</code>
                {c.usadoEm
                  ? <span className="dica">{c.quem ? `${c.quem} entrou` : 'Usado'} em {dia(c.usadoEm)}</span>
                  : (
                    <span className="acoes-convite">
                      <button onClick={() => { void navigator.clipboard.writeText(mensagemDeConvite(nome, c.codigo)).then(() => setCopiado(c.codigo)).catch(() => setErro('Não consegui copiar aqui. Selecione o código e copie à mão.')) }}>{copiado === c.codigo ? 'Copiada' : 'Copiar convite'}</button>
                      <a href={'https://wa.me/?text=' + encodeURIComponent(mensagemDeConvite(nome, c.codigo))} target="_blank" rel="noreferrer">WhatsApp</a>
                      <a href={'mailto:?subject=' + encodeURIComponent('Um convite para o Entretramas') + '&body=' + encodeURIComponent(mensagemDeConvite(nome, c.codigo))}>E-mail</a>
                    </span>
                  )}
              </li>
            ))}
          </ul>
          <p className="dica">{restam > 0
            ? `${restam === 1 ? 'Resta 1 convite' : `Restam ${restam} convites`} para criar. ${livres.length ? `${livres.length === 1 ? '1 já criado ainda espera' : `${livres.length} já criados ainda esperam`} por alguém.` : ''}`
            : 'Os seus convites acabaram. Quando alguém devolver um (ou a administração liberar mais), eles aparecem aqui.'}</p>
          <div className="rodape">
            {restam > 0 && <button className="primario" disabled={ocupado} onClick={criar}>{ocupado ? 'Criando…' : 'Criar um convite'}</button>}
            <button onClick={onClose}>Fechar</button>
          </div>
        </>
      )}
    </Modal>
  )
}

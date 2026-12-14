// Painel de administração: criar convites, acompanhar quem usou cada um e ver as contas. Só abre para as contas
// que o serviço reconhece como administradoras; o próprio serviço recusa os pedidos de qualquer outra.
import { useEffect, useState } from 'react'
import { identidade, STRELLA } from './extracao'
import { useApp } from './store'
import { confirmar } from './ui'

interface Convite { codigo: string; rotulo: string; nota: string; criadoPor: string; criadoEm: number; revogadoEm: number; usadoEm: number; nome: string | null; email: string | null }
interface Antigo { rotulo: string; nome: string | null; email: string | null; usadoEm: number }
interface ContaAdm { nome: string; email: string; dono: string; origem: string; criadoEm: number; entrada: number | null; livros: number; nuvem: number | null; palavras: number | null }
interface Dados { convites: Convite[]; antigos: Antigo[]; contas: ContaAdm[] }

async function pedir(rota: string, corpo: Record<string, unknown> = {}): Promise<Dados> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/admin/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Sem conexão com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O painel não respondeu agora.')
  return j as Dados
}

const dia = (t: number | null) => (t ? new Date(t).toLocaleDateString('pt-BR') : '—')
const formatar = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c
const situacao = (c: Convite) => (c.usadoEm ? 'usado' : c.revogadoEm ? 'cancelado' : 'pendente')
const ROTULO = { usado: 'Usado', cancelado: 'Cancelado', pendente: 'Aguardando' }

export default function Admin() {
  const admin = useApp(s => s.sub.conta?.admin)
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState('')
  const [nota, setNota] = useState('')
  const [quantos, setQuantos] = useState(1)
  const [filtro, setFiltro] = useState<'todos' | 'pendente' | 'usado' | 'cancelado'>('todos')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')

  const fazer = async (rota: string, corpo: Record<string, unknown> = {}) => { setOcupado(true); setErro(''); try { setDados(await pedir(rota, corpo)); return true } catch (e) { setErro((e as Error).message); return false } finally { setOcupado(false) } }
  useEffect(() => { if (admin) void fazer('ver') }, [admin])
  if (!admin) return <section className="pagina"><h1>Administração</h1><div className="aviso">Esta área é só da administração do Entretramas.</div></section>

  const site = location.origin + location.pathname
  async function copiar(c: Convite, completo: boolean) {
    const codigo = formatar(c.codigo)
    const texto = completo ? `Você recebeu um convite para o Entretramas, a oficina de escrita.\n\n1. Abra ${site}\n2. Escolha "Criar conta"\n3. Informe o código de convite: ${codigo}\n\nO código vale para uma conta só.` : codigo
    try { await navigator.clipboard.writeText(texto); setCopiado(c.codigo + (completo ? ':m' : '')); setTimeout(() => setCopiado(''), 1800) } catch { setErro('O navegador não deixou copiar. Selecione o código e copie à mão.') }
  }
  async function cancelar(c: Convite) {
    if (await confirmar(`Cancelar o convite ${formatar(c.codigo)}${c.nota ? ` (${c.nota})` : ''}? Ninguém mais consegue se cadastrar com ele. Você pode reativá-lo depois.`, 'Cancelar o convite', false)) void fazer('revogar', { codigo: c.codigo })
  }

  const cs = dados?.convites ?? []
  const n = { pendente: cs.filter(c => situacao(c) === 'pendente').length, usado: cs.filter(c => situacao(c) === 'usado').length + (dados?.antigos.filter(a => a.usadoEm).length ?? 0), cancelado: cs.filter(c => situacao(c) === 'cancelado').length }
  const lista = cs.filter(c => filtro === 'todos' || situacao(c) === filtro)

  return (
    <section className="pagina larga admin">
      <h1>Administração</h1>
      <p className="sub">Convites e contas do Entretramas. O cadastro só acontece com um convite, e cada código vale para uma conta.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}

      <div className="bloco placar-admin">
        <div><strong>{dados ? dados.contas.length : '…'}</strong><small>contas</small></div>
        <div><strong>{dados ? n.pendente : '…'}</strong><small>convites aguardando</small></div>
        <div><strong>{dados ? n.usado : '…'}</strong><small>convites usados</small></div>
        <div><strong>{dados ? n.cancelado : '…'}</strong><small>cancelados</small></div>
      </div>

      <div className="bloco">
        <h3>Novo convite</h3>
        <form className="novo-convite" onSubmit={async e => { e.preventDefault(); if (await fazer('criar', { nota: nota.trim(), quantos })) { setNota(''); setQuantos(1); setFiltro('pendente') } }}>
          <label>Para quem é (anotação sua)<input value={nota} maxLength={120} placeholder="ex.: Marina, do grupo de escrita" onChange={e => setNota(e.target.value)} /></label>
          <label>Quantos<input type="number" min={1} max={20} value={quantos} onChange={e => setQuantos(Math.min(20, Math.max(1, Math.round(+e.target.value) || 1)))} /></label>
          <button className="primario" disabled={ocupado}>{quantos > 1 ? `Criar ${quantos} convites` : 'Criar convite'}</button>
        </form>
        <p className="dica">A anotação só aparece aqui. Depois de criar, copie o código (ou a mensagem pronta) e envie à pessoa por onde preferir: o Entretramas não envia e-mails.</p>
      </div>

      <div className="bloco">
        <div className="secao-topo">
          <h3>Convites</h3>
          <div className="chips">{(['todos', 'pendente', 'usado', 'cancelado'] as const).map(f => <button key={f} className={filtro === f ? 'ativo' : ''} onClick={() => setFiltro(f)}>{f === 'todos' ? `Todos (${cs.length})` : `${ROTULO[f]} (${cs.filter(c => situacao(c) === f).length})`}</button>)}</div>
        </div>
        {!dados ? <p className="dica">Carregando…</p> : !lista.length ? <p className="dica">{cs.length ? 'Nenhum convite nesta situação.' : 'Nenhum convite criado ainda.'}</p> : (
          <div className="rolagem"><table className="tabela-admin">
            <thead><tr><th>Código</th><th>Para quem</th><th>Situação</th><th>Criado em</th><th></th></tr></thead>
            <tbody>{lista.map(c => { const s = situacao(c); return (
              <tr key={c.codigo} className={s}>
                <td><code>{formatar(c.codigo)}</code></td>
                <td>{c.nota || <span className="vazio">sem anotação</span>}</td>
                <td><span className={'situacao ' + s}>{ROTULO[s]}</span>{s === 'usado' && <small>{c.nome ? `${c.nome} · ${c.email}` : 'conta excluída'} · {dia(c.usadoEm)}</small>}{s === 'cancelado' && <small>{dia(c.revogadoEm)}</small>}</td>
                <td>{dia(c.criadoEm)}<small>{c.criadoPor}</small></td>
                <td className="acoes-linha">
                  {s === 'pendente' && <><button onClick={() => copiar(c, false)}>{copiado === c.codigo ? 'Copiado' : 'Copiar código'}</button><button onClick={() => copiar(c, true)}>{copiado === c.codigo + ':m' ? 'Copiada' : 'Copiar mensagem'}</button><button className="link perigo" disabled={ocupado} onClick={() => cancelar(c)}>Cancelar</button></>}
                  {s === 'cancelado' && <button disabled={ocupado} onClick={() => fazer('reativar', { codigo: c.codigo })}>Reativar</button>}
                </td>
              </tr>) })}</tbody>
          </table></div>)}
        {!!dados?.antigos.length && <details className="antigos">
          <summary>Convites do começo do teste fechado ({dados.antigos.length})</summary>
          <p className="dica">Foram criados antes do painel e continuam valendo. O código deles fica guardado só no serviço; aqui aparece o rótulo e quem usou.</p>
          <ul>{dados.antigos.map(a => <li key={a.rotulo}><strong>{a.rotulo}</strong> {a.usadoEm ? <>· usado por {a.nome} · {a.email} · {dia(a.usadoEm)}</> : <>· aguardando</>}</li>)}</ul>
        </details>}
      </div>

      <div className="bloco">
        <h3>Contas</h3>
        {!dados ? <p className="dica">Carregando…</p> : (
          <div className="rolagem"><table className="tabela-admin">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Convite</th><th>Criada em</th><th>Última entrada</th><th>Livros na nuvem</th><th>Última gravação</th><th>Páginas validadas</th></tr></thead>
            <tbody>{dados.contas.map(c => (
              <tr key={c.email}>
                <td>{c.nome}</td><td>{c.email}</td><td>{dados.convites.find(v => v.rotulo === c.dono)?.nota || c.origem}</td><td>{dia(c.criadoEm)}</td><td>{dia(c.entrada)}</td><td>{c.livros}</td><td>{dia(c.nuvem)}</td><td>{Math.floor((c.palavras ?? 0) / 250)}</td>
              </tr>))}</tbody>
          </table></div>)}
        <p className="dica">"Última entrada" é a última vez em que a pessoa digitou e-mail e senha (as sessões duram 90 dias). O painel mostra só números: o texto dos livros não aparece aqui.</p>
        <div className="rodape"><button disabled={ocupado} onClick={() => fazer('ver')}>Atualizar</button></div>
      </div>
    </section>
  )
}

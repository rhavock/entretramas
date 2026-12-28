// Painel de administração: criar convites, acompanhar quem usou cada um e ver as contas. Só abre para as contas
// que o serviço reconhece como administradoras; o próprio serviço recusa os pedidos de qualquer outra.
import { naFila, useAvisosCatalogo } from './avisosCatalogo'
import { useEffect, useState } from 'react'
import { identidade, STRELLA } from './extracao'
import { useApp } from './store'
import { confirmar, Modal } from './ui'
import { ModeracaoCatalogo } from './Catalogo'

interface Convite { codigo: string; rotulo: string; nota: string; criadoPor: string; criadoEm: number; revogadoEm: number; usadoEm: number; nome: string | null; email: string | null }
interface Antigo { rotulo: string; nome: string | null; email: string | null; usadoEm: number }
interface ContaAdm { autor: string | null; publicacoes: number; comentarios: number; trechos: number; aceite: number | null; strellaDesligada: number | null; voce?: boolean; nome: string; email: string; dono: string; origem: string; criadoEm: number; entrada: number | null; livros: number; nuvem: number | null; palavras: number | null }
interface Dados { convites: Convite[]; antigos: Antigo[]; contas: ContaAdm[]; moderacao?: Moderacao }
/** Fila da moderação social (US do perfil literário, seção 9): trechos, comentários do Portal e perfis denunciados. */
interface Denuncia { id: string; tipo: string; alvo: string; motivo: string; criadoEm: number; quantas: number; oculto: boolean; titulo: string; texto: string; /** a capa que a publicação do Feed mostra */ imagem?: string; usuario: string; dono: string }
interface Moderacao { denuncias: Denuncia[]; decididas: number; ocultos: { tipo: string; alvo: string; motivo: string; em: number }[]; suspensos: { dono: string; motivo: string; em: number; nome: string | null; pid: string | null }[] }
/** RF06: pedido de acesso técnico a uma obra, que só o dono dela autoriza, com justificativa e prazo. */
interface PedidoAcesso { id: string; titulo: string; admin: string; justificativa: string; horas: number; estado: string; criadoEm: number; decididoEm: number; expiraEm: number; revogadoEm: number; email: string | null; nome: string | null }

async function pedir(rota: string, corpo: Record<string, unknown> = {}): Promise<Dados> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/admin/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Sem conexão com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O painel não respondeu agora.')
  return j as Dados
}

/** Pedido ao painel cuja resposta não é a tela inteira (a senha provisória, por exemplo). */
async function pedirOutro<T>(rota: string, corpo: Record<string, unknown> = {}): Promise<T> {
  let resp: Response
  try { resp = await fetch(`${STRELLA}/admin/${rota}`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...identidade() }, body: JSON.stringify(corpo) }) }
  catch { throw new Error('Sem conexão com o serviço. Verifique a internet e tente de novo.') }
  const j = await resp.json().catch(() => null)
  if (!resp.ok || !j) throw new Error(j?.erro || 'O painel não respondeu agora.')
  return j as T
}

const dia = (t: number | null) => (t ? new Date(t).toLocaleDateString('pt-BR') : '—')
const formatar = (c: string) => c.match(/.{1,4}/g)?.join('-') ?? c
const situacao = (c: Convite) => (c.usadoEm ? 'usado' : c.revogadoEm ? 'cancelado' : 'pendente')
const ROTULO = { usado: 'Usado', cancelado: 'Cancelado', pendente: 'Aguardando' }

export default function Admin() {
  const admin = useApp(s => s.sub.conta?.admin)
  const filaCatalogo = useAvisosCatalogo(s => naFila(s.fila))
  const [dados, setDados] = useState<Dados | null>(null)
  const [erro, setErro] = useState('')
  const [nota, setNota] = useState('')
  const [quantos, setQuantos] = useState(1)
  const [filtro, setFiltro] = useState<'todos' | 'pendente' | 'usado' | 'cancelado'>('todos')
  const [ocupado, setOcupado] = useState(false)
  const [copiado, setCopiado] = useState('')
  const [aba, setAba] = useState<'usuarios' | 'convites' | 'catalogo' | 'moderacao'>(location.hash === '#/admin/catalogo' ? 'catalogo' : 'usuarios')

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
      <p className="sub">Usuários e convites do Entretramas. O cadastro só acontece com um convite, e cada código vale para uma conta.</p>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}

      <div className="capa-modelos abas-admin" role="tablist" aria-label="Áreas da administração">
        <button role="tab" aria-selected={aba === 'usuarios'} className={aba === 'usuarios' ? 'ativo' : ''} onClick={() => setAba('usuarios')}>Usuários</button>
        <button role="tab" aria-selected={aba === 'convites'} className={aba === 'convites' ? 'ativo' : ''} onClick={() => setAba('convites')}>Convites</button>
        <button role="tab" aria-selected={aba === 'catalogo'} className={aba === 'catalogo' ? 'ativo' : ''} onClick={() => setAba('catalogo')}>Catálogo{filaCatalogo ? ` (${filaCatalogo})` : ''}</button>
        <button role="tab" aria-selected={aba === 'moderacao'} className={aba === 'moderacao' ? 'ativo' : ''} onClick={() => setAba('moderacao')}>Moderação{dados?.moderacao?.denuncias.length ? ` (${dados.moderacao.denuncias.length})` : ''}</button>
      </div>

      {aba === 'convites' && <>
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

      </>}

      {aba === 'catalogo' && <ModeracaoCatalogo />}

      {aba === 'moderacao' && <ModeracaoSocial m={dados?.moderacao} ocupado={ocupado} fazer={fazer} />}

      {aba === 'usuarios' && <Usuarios dados={dados} ocupado={ocupado} atualizar={() => fazer('ver')} />}
    </section>
  )
}

const DIA = 86_400_000
type Ordem = 'recentes' | 'entrada' | 'nome' | 'paginas' | 'comunidade'
/** A tela de usuários: quem tem conta, quando entrou pela última vez e o que já fez. Só números e dados de cadastro; nenhum texto de livro. */
function Usuarios({ dados, ocupado, atualizar }: { dados: Dados | null; ocupado: boolean; atualizar(): void }) {
  const [busca, setBusca] = useState('')
  const [ordem, setOrdem] = useState<Ordem>('recentes')
  const [so, setSo] = useState<'todos' | 'ativos' | 'parados' | 'sem-aceite'>('todos')
  const [aberta, setAberta] = useState<ContaAdm | null>(null)
  /** pedido de acesso técnico: a conta escolhida, e depois a lista de pedidos já feitos */
  const [pedirA, setPedirA] = useState<ContaAdm | null>(null)
  const [justificativa, setJustificativa] = useState('')
  const [horas, setHoras] = useState(24)
  const [obra, setObra] = useState('')
  const [pedindo, setPedindo] = useState(false)
  const [erroAcesso, setErroAcesso] = useState('')
  const [acessos, setAcessos] = useState<PedidoAcesso[] | null>(null)
  /** troca de senha pelo painel: a conta escolhida, e depois a senha provisória, que aparece uma vez só */
  const [resetar, setResetar] = useState<ContaAdm | null>(null)
  const [provisoria, setProvisoria] = useState<{ nome: string; email: string; senha: string } | null>(null)
  const [trocando, setTrocando] = useState(false)
  const [copiada, setCopiada] = useState(false)
  const [erroSenha, setErroSenha] = useState('')
  if (!dados) return <div className="bloco"><p className="dica">Carregando…</p></div>
  const agora = Date.now(), sem = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const paginas = (c: ContaAdm) => Math.floor((c.palavras ?? 0) / 250)
  const convite = (c: ContaAdm) => dados.convites.find(v => v.rotulo === c.dono)?.nota || c.origem
  const ativa = (c: ContaAdm, dias: number) => Math.max(c.entrada ?? 0, c.nuvem ?? 0) > agora - dias * DIA
  const t = sem(busca.trim())
  const lista = dados.contas
    .filter(c => !t || sem(`${c.nome} ${c.email} ${c.autor ?? ''} ${convite(c)}`).includes(t))
    .filter(c => so === 'todos' || (so === 'ativos' ? ativa(c, 30) : so === 'parados' ? !ativa(c, 30) : !c.aceite))
    .sort((a, b) => ordem === 'nome' ? a.nome.localeCompare(b.nome) : ordem === 'entrada' ? (b.entrada ?? 0) - (a.entrada ?? 0) : ordem === 'paginas' ? paginas(b) - paginas(a) : ordem === 'comunidade' ? b.publicacoes + b.comentarios - a.publicacoes - a.comentarios : b.criadoEm - a.criadoEm)
  const total = dados.contas.length
  return (
    <>
      <div className="bloco placar-admin placar-usuarios">
        <div><strong>{total}</strong><small>usuários</small></div>
        <div><strong>{dados.contas.filter(c => ativa(c, 7)).length}</strong><small>ativos em 7 dias</small></div>
        <div><strong>{dados.contas.filter(c => ativa(c, 30)).length}</strong><small>ativos em 30 dias</small></div>
        <div><strong>{dados.contas.filter(c => c.criadoEm > agora - 30 * DIA).length}</strong><small>novos em 30 dias</small></div>
        <div><strong>{dados.contas.filter(c => !c.aceite).length}</strong><small>sem aceite dos Termos atuais</small></div>
      </div>
      <div className="bloco">
        <h3>Usuários</h3>
        <div className="linha filtros-usuarios">
          <input type="search" value={busca} onChange={e => setBusca(e.target.value)} placeholder="Buscar por nome, e-mail, nome de autor ou convite" aria-label="Buscar usuários" />
          <label>Mostrar <select value={so} onChange={e => setSo(e.target.value as typeof so)}><option value="todos">todos</option><option value="ativos">ativos em 30 dias</option><option value="parados">parados há mais de 30 dias</option><option value="sem-aceite">sem aceite dos Termos atuais</option></select></label>
          <label>Ordenar por <select value={ordem} onChange={e => setOrdem(e.target.value as Ordem)}><option value="recentes">cadastro mais recente</option><option value="entrada">última entrada</option><option value="nome">nome</option><option value="paginas">páginas validadas</option><option value="comunidade">participação na Comunidade</option></select></label>
        </div>
        <p className="dica" role="status">{lista.length === total ? `${total} ${total === 1 ? 'usuário' : 'usuários'}` : `${lista.length} de ${total} usuários`}</p>
        <div className="rolagem"><table className="tabela-admin">
          <thead><tr><th>Nome</th><th>E-mail</th><th>Criada em</th><th>Última entrada</th><th>Livros na nuvem</th><th>Páginas validadas</th><th>Comunidade</th><th>Termos</th><th></th></tr></thead>
          <tbody>{lista.map(c => (
            <tr key={c.email}>
              <td>{c.nome}{c.voce ? ' (você)' : ''}{c.autor && c.autor !== c.nome ? <small className="dica"> · {c.autor}</small> : null}</td><td>{c.email}</td><td>{dia(c.criadoEm)}</td><td>{dia(c.entrada)}</td><td>{c.livros}</td><td>{paginas(c)}</td><td>{c.publicacoes + c.comentarios || '—'}</td><td>{c.aceite ? 'aceitos' : 'pendente'}</td>
              <td><button className="link" onClick={() => setAberta(c)}>Detalhes</button></td>
            </tr>))}</tbody>
        </table></div>
        {!lista.length && <p className="dica">Nenhum usuário encontrado.</p>}
        <p className="dica">"Ativo" é quem entrou com e-mail e senha ou gravou um livro na nuvem no período (as sessões duram 90 dias, então a última entrada pode ser antiga mesmo para quem usa todo dia). A tela mostra só números e dados de cadastro: o texto dos livros não aparece aqui.</p>
        <div className="rodape"><button disabled={ocupado} onClick={atualizar}>Atualizar</button></div>
      </div>
      <div className="bloco">
        <h3>Acesso técnico às obras</h3>
        <p className="dica">A administração não tem leitor de manuscrito: nenhuma tela deste painel mostra o texto de uma obra. Quando um atendimento precisa de acesso, o pedido vai ao dono da obra, com justificativa e prazo, e só vale se ele autorizar. O prazo vence sozinho, e tudo fica no histórico de segurança da pessoa.</p>
        <div className="acoes"><button disabled={ocupado} onClick={() => void pedirOutro<{ acessos: PedidoAcesso[] }>('acessos').then(r => setAcessos(r.acessos)).catch(e => setErroAcesso((e as Error).message))}>Ver os pedidos de acesso</button></div>
        {erroAcesso && <div className="aviso erro" role="alert">{erroAcesso}</div>}
        {acessos && (acessos.length ? (
          <div className="rolagem"><table className="tabela-admin">
            <thead><tr><th>Pessoa</th><th>Obra</th><th>Quem pediu</th><th>Justificativa</th><th>Prazo</th><th>Situação</th></tr></thead>
            <tbody>{acessos.map(a => (
              <tr key={a.id}><td>{a.nome ?? '—'}<small className="dica"> {a.email ?? ''}</small></td><td>{a.titulo}</td><td>{a.admin}</td><td>{a.justificativa}</td><td>{a.horas} h</td>
                <td>{a.estado === 'pendente' ? `aguardando desde ${dia(a.criadoEm)}` : a.estado === 'autorizado' ? (a.expiraEm > Date.now() ? `autorizado até ${dia(a.expiraEm)}` : 'autorização vencida') : a.estado === 'negado' ? `negado em ${dia(a.decididoEm)}` : `revogado em ${dia(a.revogadoEm)}`}</td></tr>))}</tbody>
          </table></div>
        ) : <p className="dica">Nunca houve pedido de acesso técnico a obra nenhuma.</p>)}
      </div>
      {aberta && (
        <Modal titulo={aberta.nome} onClose={() => setAberta(null)}>
          <dl className="ficha-usuario">
            <dt>E-mail</dt><dd>{aberta.email}</dd>
            <dt>Nome de autor(a)</dt><dd>{aberta.autor || 'não escolheu'}</dd>
            <dt>Convite</dt><dd>{convite(aberta)}</dd>
            <dt>Conta criada em</dt><dd>{dia(aberta.criadoEm)}</dd>
            <dt>Última entrada</dt><dd>{dia(aberta.entrada)}</dd>
            <dt>Termos atuais</dt><dd>{aberta.aceite ? `aceitos em ${dia(aberta.aceite)}` : 'ainda não aceitou (verá a tela de aceite ao entrar)'}</dd>
            <dt>Livros na nuvem</dt><dd>{aberta.livros}{aberta.nuvem ? ` · última gravação em ${dia(aberta.nuvem)}` : ''}</dd>
            <dt>Páginas validadas</dt><dd>{paginas(aberta)}</dd>
            <dt>Trechos publicados</dt><dd>{aberta.trechos} {aberta.trechos === 1 ? 'trecho publicado' : 'trechos publicados'}</dd>
            <dt>Comunidade</dt><dd>{aberta.publicacoes} {aberta.publicacoes === 1 ? 'publicação' : 'publicações'} · {aberta.comentarios} {aberta.comentarios === 1 ? 'comentário' : 'comentários'}</dd>
            <dt>Strella</dt><dd>{aberta.strellaDesligada ? 'desligada pela pessoa' : 'ligada'}</dd>
          </dl>
          <div className="acoes">
            <a href={'mailto:' + aberta.email}>Escrever para a pessoa</a>
            {!aberta.voce && <button onClick={() => { setPedirA(aberta); setJustificativa(''); setObra(''); setHoras(24); setErroAcesso(''); setAberta(null) }}>Pedir acesso técnico a uma obra</button>}
            {aberta.voce
              ? <button disabled title="A sua própria senha se troca em Minha conta, com a senha atual">Resetar a senha</button>
              : <button className="perigo" onClick={() => { setResetar(aberta); setAberta(null) }}>Resetar a senha</button>}
            <button className="primario" onClick={() => setAberta(null)}>Fechar</button>
          </div>
        </Modal>
      )}
      {pedirA && (
        <Modal titulo="Pedir acesso técnico" onClose={() => setPedirA(null)}>
          <p>O pedido vai para <strong>{pedirA.nome}</strong> ({pedirA.email}), na Central de Privacidade dela. Nada é acessado enquanto ela não autorizar, e a autorização vence sozinha no fim do prazo.</p>
          <label>Obra (deixe em branco para pedir sobre as obras da conta)<input value={obra} onChange={e => setObra(e.target.value)} placeholder="título da obra, como a pessoa o vê" /></label>
          <label>Justificativa do atendimento<textarea rows={3} value={justificativa} onChange={e => setJustificativa(e.target.value)} placeholder="Por que o acesso é necessário e o que será feito" /></label>
          <label>Prazo<select value={horas} onChange={e => setHoras(Number(e.target.value))}><option value={4}>4 horas</option><option value={24}>24 horas</option><option value={48}>48 horas</option><option value={72}>72 horas</option></select></label>
          {erroAcesso && <div className="aviso erro" role="alert">{erroAcesso}</div>}
          <p className="dica">A pessoa vê o seu e-mail, a justificativa e o prazo, e pode negar ou revogar quando quiser. O pedido, a resposta e a revogação ficam no histórico de segurança dela.</p>
          <div className="rodape">
            <button onClick={() => setPedirA(null)}>Cancelar</button>
            <button className="primario" disabled={pedindo || justificativa.trim().length < 15} onClick={async () => {
              setPedindo(true); setErroAcesso('')
              try { await pedirOutro('acesso-pedir', { email: pedirA.email, titulo: obra.trim(), justificativa, horas }); setPedirA(null); setAcessos((await pedirOutro<{ acessos: PedidoAcesso[] }>('acessos')).acessos) }
              catch (e) { setErroAcesso((e as Error).message) } finally { setPedindo(false) }
            }}>{pedindo ? 'Enviando…' : 'Enviar o pedido'}</button>
          </div>
        </Modal>
      )}
      {resetar && (
        <Modal titulo="Resetar a senha" onClose={() => setResetar(null)}>
          <p>Pôr uma senha provisória na conta de <strong>{resetar.nome}</strong> ({resetar.email})?</p>
          <p className="dica">A senha provisória aparece aqui <strong>uma vez só</strong>, para você entregar à pessoa por um caminho seguro. Todas as sessões dessa conta caem na hora, em todos os aparelhos: ela entra com a senha provisória e troca por uma sua em Minha conta. Os livros, as fichas e o que está na nuvem não são tocados.</p>
          {erroSenha && <div className="aviso">{erroSenha}</div>}
          <div className="rodape">
            <button onClick={() => setResetar(null)}>Cancelar</button>
            <button className="perigo" disabled={trocando} onClick={async () => {
              setTrocando(true); setErroSenha('')
              try {
                const r = await pedirOutro<{ nome: string; email: string; senha: string }>('senha', { email: resetar.email })
                setProvisoria(r); setResetar(null); setCopiada(false)
                atualizar()
              } catch (e) { setErroSenha((e as Error).message) } finally { setTrocando(false) }
            }}>{trocando ? 'Trocando…' : 'Pôr senha provisória'}</button>
          </div>
        </Modal>
      )}
      {provisoria && (
        <Modal titulo="Senha provisória" onClose={() => setProvisoria(null)}>
          <p>A conta de <strong>{provisoria.nome}</strong> ({provisoria.email}) está com esta senha:</p>
          <p className="senha-provisoria"><code>{provisoria.senha}</code><button onClick={() => { void navigator.clipboard.writeText(provisoria.senha).then(() => setCopiada(true)).catch(() => {}) }}>{copiada ? 'Copiada' : 'Copiar'}</button></p>
          <p className="dica">Ela não aparece de novo: se sair desta janela sem anotar, é só resetar outra vez. Entregue à pessoa por um caminho seguro e peça que troque em <strong>Minha conta → Senha</strong> assim que entrar.</p>
          <div className="rodape"><button className="primario" onClick={() => setProvisoria(null)}>Pronto</button></div>
        </Modal>
      )}
    </>
  )
}

const TIPO_ROTULO: Record<string, string> = { trecho: 'Trecho do Portal', comentario: 'Comentário do Portal', perfil: 'Perfil literário', feed: 'Publicação do Feed', 'feed-comentario': 'Comentário do Feed' }

/** Moderação da área social: ocultar uma publicação, suspender um perfil ou arquivar o relato sem medida.
    Nenhuma destas ações muda o texto ou a autoria do que foi publicado, e nenhuma abre a biblioteca privada de
    ninguém: a tabela de permissões da estória é explícita nos dois pontos (notas 1 e 3 da seção 9). */
function ModeracaoSocial({ m, ocupado, fazer }: { m: Moderacao | undefined; ocupado: boolean; fazer(rota: string, corpo?: Record<string, unknown>): Promise<boolean> }) {
  const [motivo, setMotivo] = useState<Record<string, string>>({})
  if (!m) return <p className="dica">Abrindo a fila…</p>
  const porQue = (d: Denuncia) => (motivo[d.id] ?? '').trim()
  return (
    <div className="mod-social">
      <p className="dica">
        A fila reúne o que foi denunciado nos trechos publicados, no Feed e nos perfis literários. As resenhas do Catálogo têm fila própria, na aba ao lado.
        Ocultar tira o conteúdo de todos os pontos de exibição sem apagá-lo: o texto e a autoria continuam no banco, e a medida pode ser desfeita.
        {m.decididas > 0 && ` Já decididos: ${m.decididas}.`}
      </p>
      {!m.denuncias.length && <p className="dica">Nenhuma denúncia esperando resposta.</p>}
      {m.denuncias.map(d => (
        <article key={d.id} className="mod-caso">
          <header>
            <strong>{TIPO_ROTULO[d.tipo] ?? d.tipo}</strong>
            <small>{dia(d.criadoEm)}{d.quantas > 1 && ` · ${d.quantas} denúncias sobre o mesmo alvo`}{d.oculto && ' · já oculto'}{d.usuario && ` · @${d.usuario}`}</small>
          </header>
          <p className="mod-motivo">“{d.motivo}”</p>
          {d.tipo !== 'perfil' && <div className="mod-conteudo">{d.titulo && <strong>{d.titulo}</strong>}<p>{d.texto.slice(0, 1200) || '(conteúdo já retirado por quem publicou)'}</p>{d.imagem && <img className="feed-imagem" src={d.imagem} alt="Imagem da publicação denunciada" />}</div>}
          <label>Motivo da medida, para o registro<input value={motivo[d.id] ?? ''} maxLength={600} placeholder="Fica no histórico de quem publicou" onChange={e => setMotivo({ ...motivo, [d.id]: e.target.value })} /></label>
          <div className="mod-acoes">
            {d.tipo !== 'perfil' && !d.oculto && <button disabled={ocupado} onClick={async () => { if (await confirmar(`Ocultar ${d.tipo === 'feed' ? 'esta publicação do Feed' : d.tipo === 'feed-comentario' ? 'este comentário do Feed' : 'este ' + d.tipo}? O conteúdo some de todos os lugares em que aparecia; o texto e a autoria não mudam.`)) void fazer('ocultar', { tipo: d.tipo, alvo: d.alvo, motivo: porQue(d) }) }}>Ocultar</button>}
            {d.tipo !== 'perfil' && d.oculto && <button disabled={ocupado} onClick={() => void fazer('mostrar', { tipo: d.tipo, alvo: d.alvo })}>Devolver à vista</button>}
            <button className="perigo" disabled={ocupado || !d.dono} onClick={async () => { if (await confirmar('Suspender este perfil da área social? A biblioteca privada da pessoa continua inteira e intocada.')) void fazer('suspender', { dono: d.dono, tipo: d.tipo, alvo: d.alvo, motivo: porQue(d) }) }}>Suspender o perfil</button>
            <button disabled={ocupado} onClick={() => void fazer('arquivar', { tipo: d.tipo, alvo: d.alvo })}>Arquivar sem medida</button>
          </div>
        </article>
      ))}

      {!!m.suspensos.length && (
        <section className="bloco">
          <h3>Perfis suspensos</h3>
          <ul className="priv-lista">
            {m.suspensos.map(x => (
              <li key={x.dono}>
                <div><strong>{x.nome || x.dono}</strong><small>{dia(x.em)}{x.motivo && ` · ${x.motivo}`}</small></div>
                <div className="acoes"><button disabled={ocupado} onClick={() => void fazer('liberar', { dono: x.dono })}>Retirar a suspensão</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {!!m.ocultos.length && (
        <section className="bloco">
          <h3>Conteúdo fora de exibição</h3>
          <ul className="priv-lista">
            {m.ocultos.map(x => (
              <li key={x.tipo + x.alvo}>
                <div><strong>{TIPO_ROTULO[x.tipo] ?? x.tipo}</strong><small>{dia(x.em)}{x.motivo && ` · ${x.motivo}`}</small></div>
                <div className="acoes"><button disabled={ocupado} onClick={() => void fazer('mostrar', { tipo: x.tipo, alvo: x.alvo })}>Devolver à vista</button></div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}

// Central de Privacidade: a tela em que o autor acompanha a proteção das obras, decide o que a Strella pode ler em cada
// manuscrito, lê o histórico de segurança, emite certificados de integridade, encerra aparelhos, leva os seus dados e
// pede a exclusão da conta. Nenhum indicador aparece ativo aqui sem que a proteção correspondente exista de verdade.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { useApp } from './store'
import { arquivoSeguro, avisar, baixar, confirmar, Modal } from './ui'
import { LinkPrivacidade } from './Privacidade'
import { LinkTermos } from './Termos'
import { sincDisponivel } from './sinc'
import {
  apagarDerivados, baixarMeusDados, cancelarExclusao, carregarCentral, centralLigada, emitirCertificado, encerrarAparelho, encerrarOutros,
  enderecoDeVerificacao, EXCLUSAO_DIAS, FINS, gravarPermissao, hashDaVersao, NOME_DO_FIM, pedirExclusao, permissaoDe, responderAcesso,
  revogarAcesso, useCentral, verHistorico, type Certificado, type Fim, type Historico,
} from './central'
import { pdfDoCertificado } from './certificado'
import { betaLigada, pedirBeta, type ListaDeSalas, type SalaNaLista } from './beta'
import type { Livro } from './types'

const dia = (t: number) => new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
const diaHora = (t: number) => `${dia(t)}, ${new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`

/** Como cada tipo de registro do histórico aparece para o autor. */
/** A tabela de permissões da estória do perfil literário (seção 9), dita na língua de quem a lê. */
const PERMISSOES: [string, string, string, string][] = [
  ['Editar o perfil', 'Sim', 'Não', 'Não'],
  ['Ver o conteúdo autorizado', 'Sim', 'Sim', 'Sim'],
  ['Mexer na estante', 'Sim', 'Não', 'Não'],
  ['Publicar trechos autorais', 'Sim', 'Não', 'Não'],
  ['Editar os seus trechos', 'Sim', 'Não', 'Não'],
  ['Retirar os seus trechos', 'Sim', 'Não', 'Não'],
  ['Comentar e dar brilhos', 'Sim, conforme a publicação', 'Sim, conforme a publicação', 'Sim, conforme a publicação'],
  ['Denunciar conteúdo', 'Sim', 'Sim', 'Sim'],
  ['Moderar o que foi denunciado', 'Não', 'Não', 'Sim'],
  ['Abrir manuscritos privados', 'Sim', 'Não', 'Não'],
]

const EVENTOS: Record<string, { rotulo: string; sinal: string }> = {
  'conta-criada': { rotulo: 'Conta criada', sinal: '✶' },
  moderacao: { rotulo: 'Medida da moderação', sinal: '!' },
  acesso: { rotulo: 'Acesso autorizado', sinal: '✓' },
  'acesso-negado': { rotulo: 'Tentativa de acesso recusada', sinal: '!' },
  'senha-trocada': { rotulo: 'Senha trocada', sinal: '✓' },
  'senha-provisoria': { rotulo: 'Senha trocada pela administração', sinal: '!' },
  'aparelho-encerrado': { rotulo: 'Aparelho desconectado', sinal: '✓' },
  'manuscrito-novo': { rotulo: 'Manuscrito criado ou importado', sinal: '✎' },
  'manuscrito-atualizado': { rotulo: 'Manuscrito atualizado', sinal: '✎' },
  'manuscrito-apagado': { rotulo: 'Manuscrito excluído', sinal: '✎' },
  exportacao: { rotulo: 'Exportação', sinal: '↓' },
  analise: { rotulo: 'Análise pela Strella', sinal: '✦' },
  permissao: { rotulo: 'Permissões alteradas', sinal: '⚙' },
  'derivados-apagados': { rotulo: 'Informações derivadas apagadas', sinal: '⚙' },
  certificado: { rotulo: 'Certificado emitido', sinal: '◆' },
  publicacao: { rotulo: 'Publicação no Portal', sinal: '☍' },
  catalogo: { rotulo: 'Cadastro no catálogo', sinal: '☍' },
  'acesso-admin': { rotulo: 'Acesso administrativo', sinal: '!' },
  'dados-exportados': { rotulo: 'Cópia dos dados baixada', sinal: '↓' },
  'exclusao-pedida': { rotulo: 'Exclusão da conta pedida', sinal: '!' },
  'exclusao-cancelada': { rotulo: 'Exclusão da conta cancelada', sinal: '✓' },
}

/** Cartão recolhível da Central: o título, a linha de resumo e o conteúdo quando aberto. */
function Cartao({ titulo, resumo, selo, chave, aberto, abrir, children }: { titulo: string; resumo: string; selo?: string; chave?: string; aberto: boolean; abrir(): void; children: ReactNode }) {
  return (
    <div className={'priv-cartao' + (aberto ? ' aberto' : '')} data-secao={chave}>
      <button className="priv-cabeca" aria-expanded={aberto} onClick={abrir}>
        <span><strong>{titulo}</strong><small>{resumo}</small></span>
        {selo && <em className="priv-selo">{selo}</em>}
        <i aria-hidden="true">{aberto ? '▾' : '▸'}</i>
      </button>
      {aberto && <div className="priv-corpo">{children}</div>}
    </div>
  )
}

/** Linha de uma proteção ou de um compromisso, com o estado que ele tem de verdade hoje (RN14). */
function Garantia({ titulo, texto, estado }: { titulo: string; texto: string; estado: 'ativa' | 'parcial' | 'ausente' }) {
  return (
    <div className={'priv-garantia ' + estado}>
      <i aria-hidden="true">{estado === 'ativa' ? '✓' : estado === 'parcial' ? '◐' : '○'}</i>
      <div><strong>{titulo}</strong><p>{texto}</p></div>
      <em>{estado === 'ativa' ? 'Em vigor' : estado === 'parcial' ? 'Em parte' : 'Ainda não'}</em>
    </div>
  )
}

/** Permissões da Strella de um manuscrito: o interruptor do manuscrito inteiro e o de cada tipo de análise. */
function PermissoesDaObra({ livro }: { livro: Livro }) {
  const obras = useCentral(s => s.estado?.obras)
  const p = permissaoDe(obras, livro.id)
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const mudar = async (bloqueada: boolean, fins: Partial<Record<Fim, boolean>>) => {
    setOcupado(true); setErro('')
    try { await gravarPermissao(livro, bloqueada, fins) } catch (e) { setErro((e as Error).message) } finally { setOcupado(false) }
  }
  return (
    <div className="priv-permissoes">
      <label className="check"><input type="checkbox" disabled={ocupado} checked={!p.bloqueada} onChange={e => void mudar(!e.target.checked, p.fins)} /> <span><strong>Permitir que a Strella leia este manuscrito.</strong> Desligada aqui, nenhum trecho deste livro é enviado a serviço de IA nenhum — e o editor, a diagramação e as exportações continuam inteiros.</span></label>
      <ul className="priv-fins">
        {FINS.map(f => (
          <li key={f}>
            <label className="check"><input type="checkbox" disabled={ocupado || p.bloqueada} checked={!p.bloqueada && p.fins[f] !== false} onChange={e => void mudar(p.bloqueada, { ...p.fins, [f]: e.target.checked })} /> <span><strong>{NOME_DO_FIM[f].titulo}</strong><small>{NOME_DO_FIM[f].texto}</small></span></label>
          </li>
        ))}
        <li className="priv-travado">
          <span aria-hidden="true">⛔</span> <span><strong>Treinamento de modelos de IA</strong><small>Não autorizado pela plataforma, em nenhum manuscrito e para nenhuma conta. Não há interruptor porque não há a opção.</small></span>
        </li>
      </ul>
      {p.bloqueada && <p className="dica">Com a Strella desligada neste manuscrito, a validação de páginas novas fica suspensa: as penas já conquistadas continuam suas.</p>}
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
    </div>
  )
}

/** Certificados de um manuscrito: emitir um novo e baixar os que já existem. */
function CertificadosDaObra({ livro }: { livro: Livro }) {
  const certificados = useCentral(s => s.estado?.certificados)?.filter(c => c.livro === livro.id) ?? []
  const [hash, setHash] = useState('')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState('')
  useEffect(() => { let vivo = true; void hashDaVersao(livro).then(h => vivo && setHash(h)); return () => { vivo = false } }, [livro])
  const ultimo = certificados[0]
  const igual = !!ultimo && !!hash && ultimo.hash === hash

  const baixarPdf = async (c: Certificado) => {
    setOcupado(c.codigo)
    try { baixar(new Blob([(await pdfDoCertificado(c)) as BlobPart], { type: 'application/pdf' }), `certificado_${c.codigo}_${arquivoSeguro(c.titulo)}.pdf`) }
    catch (e) { setErro((e as Error).message) } finally { setOcupado('') }
  }
  const emitir = async () => {
    setOcupado('emitir'); setErro('')
    try { const c = await emitirCertificado(livro); await baixarPdf(c) } catch (e) { setErro((e as Error).message); setOcupado('') }
  }

  return (
    <div className="priv-certificados">
      <p className="dica">O certificado atesta que esta versão existia na data da emissão, pela impressão digital do texto. A obra não sobe: sobe o hash, do qual não se recupera uma palavra sequer.</p>
      {ultimo && <p className={'aviso' + (igual ? '' : ' atencao')}>{igual ? `A versão que está aberta é exatamente a certificada em ${ultimo.codigo}.` : `O manuscrito mudou depois do último certificado (${ultimo.codigo}, de ${dia(ultimo.criadoEm)}). Aquele certificado continua valendo para a versão original; emita outro para certificar a versão de agora.`}</p>}
      <div className="acoes"><button className="primario" disabled={!!ocupado || igual} onClick={() => void emitir()}>{ocupado === 'emitir' ? 'Emitindo…' : igual ? 'Esta versão já está certificada' : 'Emitir certificado desta versão'}</button></div>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {!!certificados.length && (
        <ul className="priv-lista">
          {certificados.map(c => (
            <li key={c.codigo}>
              <div><strong>{c.codigo}</strong> · versão {c.versao}<small>{diaHora(c.criadoEm)} · {c.capitulos} cap. · {c.palavras.toLocaleString('pt-BR')} palavras</small><code>{c.hash}</code></div>
              <div className="acoes">
                <button disabled={!!ocupado} onClick={() => void baixarPdf(c)}>{ocupado === c.codigo ? 'Gerando…' : 'Baixar PDF'}</button>
                <button className="link" onClick={() => void navigator.clipboard.writeText(enderecoDeVerificacao(c.chave)).then(() => avisar('O endereço de verificação foi copiado. Quem o abrir vê o título, o autor, a versão e a data — nunca a obra.'), () => avisar(enderecoDeVerificacao(c.chave)))}>Copiar link de verificação</button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/** Painel de privacidade de um manuscrito, aberto da própria oficina do livro. */
/** Quem alcança a obra. Uma sala de leitores beta aberta é uma exceção que o autor criou, e ela precisa aparecer aqui. */
function VisibilidadeDaObra({ livro }: { livro: Livro }) {
  const [salas, setSalas] = useState<SalaNaLista[] | null>(betaLigada() ? null : [])
  const [falhou, setFalhou] = useState(false)
  useEffect(() => { if (betaLigada()) pedirBeta<ListaDeSalas>('salas').then(r => setSalas(r.salas.filter(s => s.livro === livro.id))).catch(() => setFalhou(true)) }, [livro.id])
  if (falhou) return <Garantia titulo="Visibilidade da obra" texto="O manuscrito só é entregue a quem entra na sua conta. Não consegui conferir agora se há salas de leitores beta com uma cópia dele: veja em Minhas Obras, Leitores beta." estado="parcial" />
  if (!salas) return <p className="dica">Conferindo quem alcança a obra…</p>
  if (!salas.length) return <Garantia titulo="Visibilidade da obra" texto="Acesso restrito à sua conta. Não há link público, nem indexação, nem leitura por outras contas: a nuvem só entrega este livro a quem entrou na sua conta." estado="ativa" />
  const abertas = salas.filter(s => !s.encerradaEm), gente = abertas.reduce((n, s) => n + s.convidados, 0)
  return <>
    <Garantia titulo="Visibilidade da obra" texto={`O manuscrito continua restrito à sua conta, mas ${salas.length === 1 ? 'uma sala de leitores beta guarda' : `${salas.length} salas de leitores beta guardam`} uma cópia do texto. ${abertas.length && !gente ? 'Ninguém foi convidado ainda.' : abertas.length ? `${gente === 1 ? 'Uma pessoa convidada' : `${gente} pessoas convidadas`} por você ${gente === 1 ? 'pode' : 'podem'} lê-la, nos capítulos e no prazo que você definiu.` : 'Nenhuma está aberta para leitura agora.'} Não há link público nem indexação.`} estado={abertas.length ? 'parcial' : 'ativa'} />
    <p><a href="#/beta">Ver as salas de leitores beta</a></p>
  </>
}

export function PainelDaObra({ livro, onClose }: { livro: Livro; onClose(): void }) {
  const editarLivro = useApp(s => s.editarLivro)
  const [erro, setErro] = useState('')
  const [carregando, setCarregando] = useState(true)
  useEffect(() => { carregarCentral().catch(e => setErro((e as Error).message)).finally(() => setCarregando(false)) }, [])
  const criativos = livro.fichas.reduce((n, f) => n + Object.values(f.tracos).filter(t => t.origem === 'criativa').length, 0)

  async function limparDerivados() {
    if (!(await confirmar(`Apagar o que a Strella deixou neste manuscrito: ${criativos} ${criativos === 1 ? 'traço inventado' : 'traços inventados'} por ela nas fichas. Saem também as datas de autorização de envio guardadas no serviço, que valem para a conta inteira: o próximo envio de qualquer livro vai pedir a sua autorização de novo. O que você escreveu e o que veio do próprio manuscrito não é tocado. Isto não pode ser desfeito.`, 'Apagar', true))) return
    editarLivro(livro.id, l => { for (const f of l.fichas) for (const k of Object.keys(f.tracos)) if (f.tracos[k].origem === 'criativa') delete f.tracos[k] })
    // as fichas daqui já foram limpas; se o serviço recusar, o autor precisa saber que a metade dele ficou por fazer
    try { await apagarDerivados(livro); await carregarCentral() } catch (e) { setErro((e as Error).message); return await avisar('As fichas deste aparelho foram limpas, mas o serviço não respondeu: as datas de autorização de envio continuam lá. Tente de novo mais tarde.') }
    await avisar('Pronto. As fichas ficaram só com o que você escreveu e com o que foi tirado do próprio manuscrito.')
  }

  return (
    <Modal titulo="Privacidade deste manuscrito" largo onClose={onClose}>
      <div className="priv-obra">
        <header className="priv-obra-topo">
          <div><strong>{livro.titulo}</strong><small>{livro.autor || 'Autoria não informada'} · manuscrito em desenvolvimento</small></div>
          <em className="priv-selo">Privado</em>
        </header>
        <VisibilidadeDaObra livro={livro} />
        <Garantia titulo="Proteção do manuscrito" texto="O texto trafega por conexão cifrada (TLS) e fica guardado cifrado na nuvem da conta (AES-GCM). A chave é guardada pelo próprio serviço, para você não precisar de uma segunda senha — então não é criptografia ponta a ponta: quem administra o serviço tem meios técnicos de abrir o conteúdo." estado="parcial" />
        {carregando ? <p className="dica">Abrindo as permissões…</p> : <>
          <h4>Permissões da Strella neste manuscrito</h4>
          <PermissoesDaObra livro={livro} />
          <h4>Certificados de integridade</h4>
          <CertificadosDaObra livro={livro} />
          <h4>Informações derivadas das análises</h4>
          <p className="dica">A Strella não guarda o seu texto: ele passa pelo serviço e vai ao Gemini, do Google, sem ficar gravado. O que sobra das análises são as fichas e os traços que ela propôs, aqui no seu aparelho, e as datas em que você autorizou cada tipo de envio, no serviço.</p>
          <div className="acoes"><button className="perigo" disabled={!criativos} onClick={() => void limparDerivados()}>{criativos ? `Apagar ${criativos} ${criativos === 1 ? 'traço' : 'traços'} inventados pela Strella` : 'Nada inventado pela Strella neste manuscrito'}</button></div>
        </>}
        {erro && <div className="aviso erro" role="alert">{erro}</div>}
      </div>
    </Modal>
  )
}

/** A Central inteira, mostrada dentro de Minha conta. */
/**
 * A seção que a Central deve abrir ao chegar: quem vem de fora — a faixa do pé da biblioteca, por exemplo —
 * pede por aqui (US03 RF08). Pedido só abre um cartão que já existe; não altera nada na conta.
 */
let pedida = ''
export function pedirSecaoCentral(secao: string) { pedida = secao }
const tomarPedida = () => { const p = pedida; pedida = ''; return p }

export default function CentralPrivacidade() {
  const livros = useApp(s => s.livros)
  const conta = useApp(s => s.sub.conta)
  const estado = useCentral(s => s.estado)
  const [pedida] = useState(() => tomarPedida())
  const [aberto, setAberto] = useState(pedida || 'obras')
  const [erro, setErro] = useState('')
  const [ocupado, setOcupado] = useState('')
  const [historico, setHistorico] = useState<Historico | null>(null)
  const [obraAberta, setObraAberta] = useState('')
  const [codigo, setCodigo] = useState('')
  const carregou = useRef(false)

  // chegou pedindo uma seção: a Central abre nela e rola até lá, para o escritor ver onde caiu (RF09)
  useEffect(() => {
    if (!pedida) return // sem pedido, Minha conta abre do começo
    const alvo = document.querySelector<HTMLElement>(`.priv-cartao[data-secao="${pedida}"]`)
    if (alvo) setTimeout(() => alvo.scrollIntoView({ block: 'center', behavior: 'smooth' }), 60)
  }, [])

  useEffect(() => {
    if (carregou.current || !centralLigada()) return
    carregou.current = true
    carregarCentral().then(e => setHistorico(e.historico)).catch(e => setErro((e as Error).message))
  }, [])

  if (!centralLigada()) return (
    <div className="bloco">
      <h2>Central de Privacidade</h2>
      <p>A Central abre quando você entra na sua conta: é lá que ficam as permissões, o histórico e os certificados. <LinkPrivacidade>Veja o que o Entretramas guarda sobre você</LinkPrivacidade>.</p>
    </div>
  )

  const titulos = new Map(livros.map(l => [l.id, l.titulo]))
  const nomeDoAlvo = (alvo: string) => titulos.get(alvo) ?? alvo
  const pendentes = estado?.acessos.filter(a => a.estado === 'pendente') ?? []
  const valendo = estado?.acessos.filter(a => a.estado === 'autorizado' && (!a.expiraEm || a.expiraEm > Date.now())) ?? []
  const bloqueados = estado?.obras.filter(o => o.bloqueada).length ?? 0
  const exclusao = estado?.exclusao?.estado === 'pendente' ? estado.exclusao : null
  const emitidos = estado?.certificados.length ?? 0
  const aparelhos = estado?.aparelhos ?? []

  const tentar = async (nome: string, fn: () => Promise<unknown>) => { setOcupado(nome); setErro(''); try { await fn() } catch (e) { setErro((e as Error).message) } finally { setOcupado('') } }

  const baixarDados = () => tentar('dados', async () => {
    const dados = await baixarMeusDados()
    baixar(new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' }), `entretramas_meus_dados_${new Date().toISOString().slice(0, 10)}.json`)
    setHistorico((await carregarCentral()).historico)
  })

  async function pedirAExclusao() {
    const quando = new Date(Date.now() + EXCLUSAO_DIAS * 86_400_000).toLocaleDateString('pt-BR')
    if (!(await confirmar(`Pedir a exclusão definitiva da conta. A partir de ${quando} (${EXCLUSAO_DIAS} dias), no seu primeiro contato com o serviço, serão apagados o cadastro, as sessões, o que você publicou no Portal e na Comunidade, os livros guardados na nuvem, a cópia extra da estante, as penas e conquistas, os certificados e o histórico de segurança. Os livros guardados neste navegador não são tocados. Até essa data você pode cancelar o pedido aqui mesmo; depois dela, não há como desfazer.`, 'Pedir a exclusão', true))) return
    await tentar('excluir', () => pedirExclusao())
  }

  return (
    <div className="bloco priv-central">
      <header className="priv-topo">
        <div><h2>Central de Privacidade</h2><p className="dica">Gerencie a segurança das suas obras. Tudo o que está aqui vale para qualquer conta, em qualquer plano.</p></div>
        <em className="priv-selo">Privado</em>
      </header>
      {erro && <div className="aviso erro" role="alert">{erro}</div>}
      {!!pendentes.length && <div className="aviso atencao" role="alert">{pendentes.length === 1 ? 'Há um pedido de acesso técnico esperando a sua resposta.' : `Há ${pendentes.length} pedidos de acesso técnico esperando a sua resposta.`} <button className="link" onClick={() => setAberto('admin')}>Ver o pedido</button></div>}
      {exclusao && <div className="aviso atencao" role="alert">Você pediu a exclusão definitiva da conta em {dia(exclusao.pedidoEm)}. Ela passa a valer em {dia(exclusao.efetivaEm)}. <button className="link" onClick={() => void tentar('cancelar', () => cancelarExclusao())}>Cancelar o pedido</button></div>}

      <Cartao titulo="Privacidade dos manuscritos" resumo="Controle de visibilidade e compartilhamento" selo={livros.length ? `${livros.length} ${livros.length === 1 ? 'obra privada' : 'obras privadas'}` : 'nenhuma obra'} chave="obras" aberto={aberto === 'obras'} abrir={() => setAberto(aberto === 'obras' ? '' : 'obras')}>
        <Garantia titulo="Privado por padrão" texto="Todo manuscrito nasce privado, criado ou importado. Não existe no Entretramas link público de manuscrito, nem página indexável, nem leitura por outra conta." estado="ativa" />
        <Garantia titulo="Compartilhamento só por decisão sua" texto="O que as outras pessoas veem é apenas o que você publica: um trecho em Meu Perfil, uma publicação na Comunidade, uma obra já lançada no catálogo. Cada um desses é retirável a qualquer momento, e nenhum leva o manuscrito inteiro." estado="ativa" />
        <Garantia titulo="Cadastro no catálogo não muda a privacidade" texto="O catálogo literário é de obras já publicadas e guarda só os dados bibliográficos: título, autoria, editora, ISBN, sinopse e capa. O manuscrito da oficina continua privado, sem ligação com o registro público." estado="ativa" />
        <Garantia titulo="Isolamento entre contas" texto="Cada conta só alcança os próprios dados: o serviço filtra por dono em toda consulta, e o pedido pela obra de outra pessoa é recusado sem revelar se ela existe." estado="ativa" />
        <Garantia titulo="Criptografia ponta a ponta" texto="Os livros vão cifrados para a nuvem, mas a chave é guardada pelo serviço, para você entrar em outro aparelho só com a senha da conta. Quem administra tem meios técnicos de abrir o conteúdo, como em qualquer editor de texto on-line." estado="parcial" />
        <h3>Suas obras</h3>
        {livros.length ? (
          <ul className="priv-lista">
            {livros.map(l => {
              const p = permissaoDe(estado?.obras, l.id)
              const quantos = (estado?.certificados ?? []).filter(c => c.livro === l.id).length
              return (
                <li key={l.id}>
                  <div><strong>{l.titulo}</strong><small>{l.autor || 'Autoria não informada'} · {p.bloqueada ? 'Strella desligada' : Object.keys(p.fins).length ? 'algumas análises desligadas' : 'todas as análises autorizadas'} · {quantos ? `${quantos} ${quantos === 1 ? 'certificado' : 'certificados'}` : 'sem certificado'}</small></div>
                  <div className="acoes"><em className="priv-selo">Privado</em><button onClick={() => setObraAberta(l.id)}>Privacidade e certificados</button></div>
                </li>
              )
            })}
          </ul>
        ) : <p className="dica">Você ainda não tem obras nesta estante.</p>}
      </Cartao>

      <Cartao titulo="Perfil literário e área social" resumo="O que o seu perfil mostra, e quem pode o quê" selo="você decide" aberto={aberto === 'social'} abrir={() => setAberto(aberto === 'social' ? '' : 'social')}>
        <Garantia titulo="A biblioteca privada não passa por esta porta" texto="O perfil literário reúne só o que você já tornou público nos outros ambientes: estante e resenhas do Catálogo, trechos do Portal, publicações da Comunidade, conquistas. Manuscritos, capítulos, fichas, mapas e rascunhos não aparecem ali — nem para quem acompanha, nem para a administração." estado="ativa" />
        <Garantia titulo="Nenhuma publicação acontece sozinha" texto="Nada vai do manuscrito para a área social sem você mandar, trecho a trecho. Antes de enviar, a pré-visualização mostra exatamente o que será compartilhado, e o trecho publicado é uma cópia parada no tempo: mudar o manuscrito depois não altera o que está no ar." estado="ativa" />
        <Garantia titulo="Retirar vale em todos os lugares" texto="Ao retirar uma publicação, ela sai do Portal, do perfil e de onde mais aparecia, com os comentários dela. O que a plataforma não alcança são as cópias: quem leu enquanto estava no ar pode ter guardado o texto ou uma captura, e isso não volta atrás." estado="parcial" />
        <Garantia titulo="As permissões são conferidas no serviço" texto="Quem pode o quê não é decidido pela tela: o serviço confere a cada pedido, inclusive quando alguém digita o endereço direto de um conteúdo restrito. Um trecho só de seguidores, um perfil suspenso ou uma publicação oculta são recusados pelo serviço, não escondidos pela página." estado="ativa" />
        <Garantia titulo="Seus dados cadastrais não aparecem" texto="E-mail, senha e dados de cadastro não são exibidos no perfil nem em nenhum ambiente social. O que identifica você por lá é o nome, o @usuario e o que você escreveu na sua biografia." estado="ativa" />
        <h3>Quem pode o quê</h3>
        <div className="priv-rolagem"><table className="priv-permissoes">
          <thead><tr><th>Ação</th><th>Você</th><th>Outras pessoas</th><th>Administração</th></tr></thead>
          <tbody>
            {PERMISSOES.map(([acao, dono, outros, adm]) => <tr key={acao}><th scope="row">{acao}</th><td>{dono}</td><td>{outros}</td><td>{adm}</td></tr>)}
          </tbody>
        </table></div>
        <p className="dica">A moderação pode ocultar um conteúdo denunciado ou suspender um perfil da área social, sem mudar o texto nem a autoria do que foi publicado — e sem que isso lhe dê acesso a manuscrito nenhum. Toda medida dessas aparece no seu histórico de atividades, logo abaixo.</p>
      </Cartao>

      <Cartao titulo="Inteligência artificial · Strella" resumo="Gerenciamento de permissões de análise" selo={bloqueados ? `${bloqueados} ${bloqueados === 1 ? 'obra fora' : 'obras fora'}` : 'por manuscrito'} aberto={aberto === 'ia'} abrir={() => setAberto(aberto === 'ia' ? '' : 'ia')}>
        <p>A Strella só recebe texto quando você pede e autoriza, pedido a pedido. Além disso, você escolhe manuscrito a manuscrito o que ela pode ler — e o serviço recusa qualquer envio que contrarie essa escolha, não apenas a tela.</p>
        <h3>Finalidades, fornecedores e retenção</h3>
        <ul className="priv-fichas">
          <li><strong>Para que serve</strong><p>Montar o universo (fichas de personagens, lugares e objetos), revisar o texto, sugerir palavras (só com a frase em que a palavra está), criar retratos e imagens, e conferir se as páginas enviadas às penas são escrita de verdade.</p></li>
          <li><strong>Quem processa</strong><p>O pedido sai do seu navegador para o serviço do Entretramas, na Cloudflare, e de lá para o Gemini, do Google, que produz a resposta sob os termos dele. Nenhum outro fornecedor recebe o seu texto.</p></li>
          <li><strong>Quanto tempo fica</strong><p>O serviço do Entretramas não guarda o texto enviado: ele existe durante o pedido e some com a resposta. Do lado das penas, fica apenas uma marca de cada parágrafo já contado, da qual não se recupera o texto.</p></li>
          <li><strong>Treinamento de modelos</strong><p>Não autorizado pela plataforma. A proteção é contratual — os termos do fornecedor — e não há como o Entretramas auditá-la por fora. É a única garantia desta lista que não depende só de nós.</p></li>
        </ul>
        <h3>Permissões de cada manuscrito</h3>
        {livros.length ? (
          <ul className="priv-lista">
            {livros.map(l => {
              const p = permissaoDe(estado?.obras, l.id)
              return <li key={l.id}><div><strong>{l.titulo}</strong><small>{p.bloqueada ? 'A Strella não lê este manuscrito' : Object.keys(p.fins).length ? 'Algumas análises desligadas' : 'Todas as análises autorizadas'}</small></div><div className="acoes"><button onClick={() => setObraAberta(l.id)}>Mudar</button></div></li>
            })}
          </ul>
        ) : <p className="dica">As permissões aparecem aqui quando houver obras na estante.</p>}
        <p className="dica">Desligar a Strella não impede escrever, editar, diagramar nem exportar. Só a validação de páginas novas fica suspensa enquanto ela estiver desligada no manuscrito. Para desligá-la na conta inteira, use o interruptor em Minha conta, logo acima.</p>
      </Cartao>

      <Cartao titulo="Histórico de atividades" resumo="Acessos, alterações e exportações" selo={historico ? `${historico.total} ${historico.total === 1 ? 'registro' : 'registros'}` : '…'} aberto={aberto === 'historico'} abrir={() => setAberto(aberto === 'historico' ? '' : 'historico')}>
        <p className="dica">Cada registro leva o selo do anterior: trocar ou apagar um deles quebra a corrente, e esta tela avisa. Os registros guardam o que aconteceu, nunca trechos do manuscrito.</p>
        {historico && <p className={'aviso' + (historico.intacto ? '' : ' erro')}>{historico.intacto ? 'A corrente de selos está intacta nos registros desta página.' : 'A corrente de selos está quebrada nesta página: algum registro foi alterado ou removido. Fale com a administração.'}</p>}
        {historico?.registros.length ? <>
          <ul className="priv-historico">
            {historico.registros.map(r => {
              const e = EVENTOS[r.tipo] ?? { rotulo: r.tipo, sinal: '·' }
              return <li key={r.id}><span className="priv-hora">{diaHora(r.em)}</span><span className={'priv-sinal' + (e.sinal === '!' ? ' alerta' : '')} aria-hidden="true">{e.sinal}</span><div><strong>{e.rotulo}</strong><small>{[r.alvo && nomeDoAlvo(r.alvo), r.detalhe].filter(Boolean).join(' · ')}</small></div></li>
            })}
          </ul>
          <div className="acoes">
            <button disabled={!historico.pagina || !!ocupado} onClick={() => void tentar('hist', async () => setHistorico(await verHistorico(historico.pagina - 1)))}>Mais recentes</button>
            <button disabled={!historico.mais || !!ocupado} onClick={() => void tentar('hist', async () => setHistorico(await verHistorico(historico.pagina + 1)))}>Mais antigos</button>
          </div>
        </> : <p className="dica">{historico ? 'Ainda não há registros nesta conta.' : 'Abrindo o histórico…'}</p>}
      </Cartao>

      <Cartao titulo="Certificados de integridade" resumo="Comprovantes de existência das obras" selo={`${emitidos} ${emitidos === 1 ? 'emitido' : 'emitidos'}`} aberto={aberto === 'certificados'} abrir={() => setAberto(aberto === 'certificados' ? '' : 'certificados')}>
        <p>Cada certificado prende uma versão da obra a uma data, pela impressão digital SHA-256 do texto. O documento sai em PDF, com QR Code e código de verificação; quem o recebe confere a autenticidade sem nunca alcançar o manuscrito.</p>
        <p className="aviso">O certificado não substitui o registro oficial de direitos autorais nem comprova sozinho a autoria. Serve como evidência complementar de que aquela versão existia naquela data.</p>
        {emitidos ? (
          <ul className="priv-lista">
            {estado!.certificados.map(c => (
              <li key={c.codigo}><div><strong>{c.codigo}</strong> · {c.titulo}<small>versão {c.versao} · {diaHora(c.criadoEm)}</small><code>{c.hash}</code></div><div className="acoes">{livros.some(l => l.id === c.livro) && <button onClick={() => setObraAberta(c.livro)}>Abrir a obra</button>}</div></li>
            ))}
          </ul>
        ) : <p className="dica">Nenhum certificado emitido ainda. Abra uma obra, em “Privacidade dos manuscritos”, para emitir o primeiro.</p>}
        <h3>Verificar um certificado</h3>
        <form onSubmit={e => { e.preventDefault(); if (codigo.trim()) location.hash = '#/verificar/' + encodeURIComponent(codigo.trim().replace(/\s+/g, '')) }}>
          <label>Código de verificação impresso no documento<input value={codigo} onChange={e => setCodigo(e.target.value)} placeholder="por exemplo, a1b2c3d4e5f60718293a4b5c" /></label>
          <div className="acoes"><button className="primario" disabled={!codigo.trim()}>Verificar</button></div>
        </form>
      </Cartao>

      <Cartao titulo="Dispositivos conectados" resumo="Gerenciamento de sessões" selo={`${aparelhos.length} ${aparelhos.length === 1 ? 'aparelho' : 'aparelhos'}`} aberto={aberto === 'aparelhos'} abrir={() => setAberto(aberto === 'aparelhos' ? '' : 'aparelhos')}>
        <p className="dica">Cada aparelho em que você entrou tem a sua própria sessão, válida por até 90 dias. Encerrar uma sessão de longe faz aquele aparelho pedir a senha de novo. O Entretramas não guarda o endereço IP de nenhuma sessão.</p>
        <ul className="priv-lista">
          {aparelhos.map(a => (
            <li key={a.id}>
              <div><strong>{a.agente}</strong>{a.atual && <em className="priv-selo"> este aparelho</em>}<small>Entrou em {diaHora(a.criadoEm)} · visto em {diaHora(a.vistoEm)} · a sessão vence em {dia(a.expira)}</small></div>
              <div className="acoes">{a.atual ? <span className="dica">Em uso agora</span> : <button className="perigo" disabled={!!ocupado} onClick={() => void tentar('ap', async () => { if (await confirmar(`Encerrar a sessão de ${a.agente}? Quem estiver nesse aparelho vai precisar entrar de novo com e-mail e senha. Os livros guardados lá continuam lá.`, 'Encerrar', true)) await encerrarAparelho(a.id) })}>Encerrar</button>}</div>
            </li>
          ))}
        </ul>
        <div className="acoes"><button className="perigo" disabled={!!ocupado || aparelhos.length < 2} onClick={() => void tentar('ap', async () => { if (await confirmar('Encerrar todos os outros aparelhos? Só esta sessão continua aberta.', 'Encerrar os outros', true)) await encerrarOutros() })}>Encerrar os outros aparelhos</button></div>
        <h3>O que já protege a entrada, e o que ainda falta</h3>
        <Garantia titulo="Proteção contra tentativas repetidas" texto="Depois de oito senhas erradas para o mesmo e-mail, a entrada fica suspensa por quinze minutos. As tentativas recusadas entram no histórico de segurança." estado="ativa" />
        <Garantia titulo="Aviso de acesso novo" texto="Toda entrada na conta fica registrada no histórico de atividades, com o aparelho. Ainda não há aviso por e-mail no momento do acesso." estado="parcial" />
        <Garantia titulo="Autenticação em dois fatores" texto="Ainda não existe. Está na fase 2 do roteiro, junto com a recuperação de senha por e-mail — que também não existe: quem esquece a senha da conta perde o acesso a ela." estado="ausente" />
      </Cartao>

      <Cartao titulo="Acesso administrativo" resumo="Atendimento técnico com justificativa e prazo" selo={pendentes.length ? `${pendentes.length} à sua espera` : valendo.length ? `${valendo.length} valendo` : 'nenhum'} aberto={aberto === 'admin'} abrir={() => setAberto(aberto === 'admin' ? '' : 'admin')}>
        <Garantia titulo="Sem acesso solto ao conteúdo" texto="Quem administra o Entretramas vê, num painel, o nome e o e-mail de cada conta, o convite usado, as datas e quantos livros a conta tem na nuvem. O painel não tem leitor de manuscrito: não há tela, botão nem rota por onde o texto de uma obra sua apareça para a administração." estado="ativa" />
        <Garantia titulo="Pedido com justificativa e prazo" texto="Quando um atendimento técnico precisa olhar uma obra, o pedido chega aqui com o nome de quem pediu, a justificativa e o prazo. Sem a sua autorização ele não avança; autorizado, vence sozinho no fim do prazo e fica registrado no histórico." estado="ativa" />
        <Garantia titulo="Acessos por obrigação legal" texto="Um pedido de autoridade judicial ou um incidente de segurança seguiriam procedimento formal e também seriam registrados aqui. Nunca houve nenhum até agora." estado="ativa" />
        {estado?.acessos.length ? (
          <ul className="priv-lista">
            {estado.acessos.map(a => (
              <li key={a.id}>
                <div><strong>{a.titulo}</strong><small>{a.admin} · pedido em {diaHora(a.criadoEm)} · por {a.horas} h · {a.estado === 'pendente' ? 'à espera da sua resposta' : a.estado === 'autorizado' ? (a.expiraEm > Date.now() ? `autorizado até ${diaHora(a.expiraEm)}` : 'autorização vencida') : a.estado === 'negado' ? 'negado por você' : 'revogado'}</small><p className="dica">{a.justificativa}</p></div>
                <div className="acoes">
                  {a.estado === 'pendente' && <>
                    <button className="primario" disabled={!!ocupado} onClick={() => void tentar('ac', async () => { if (await confirmar(`Autorizar ${a.admin} a acessar “${a.titulo}” por ${a.horas} horas? A autorização vence sozinha no fim do prazo, e você pode revogá-la antes disso.`, 'Autorizar', false)) await responderAcesso(a.id, true) })}>Autorizar</button>
                    <button className="perigo" disabled={!!ocupado} onClick={() => void tentar('ac', () => responderAcesso(a.id, false))}>Negar</button>
                  </>}
                  {a.estado === 'autorizado' && a.expiraEm > Date.now() && <button className="perigo" disabled={!!ocupado} onClick={() => void tentar('ac', () => revogarAcesso(a.id))}>Revogar agora</button>}
                </div>
              </li>
            ))}
          </ul>
        ) : <p className="dica">Nunca houve pedido de acesso técnico a nenhuma obra desta conta.</p>}
      </Cartao>

      <Cartao titulo="Meus dados" resumo="Exportação e exclusão de informações" selo={exclusao ? 'exclusão pedida' : 'em dia'} chave="dados" aberto={aberto === 'dados'} abrir={() => setAberto(aberto === 'dados' ? '' : 'dados')}>
        <h3>Levar os seus dados</h3>
        <p>As obras saem inteiras pelo backup da estante, um ZIP com todos os livros, fichas, enredo, mapas, capas e imagens — e, livro a livro, pelas exportações em DOCX, PDF e EPUB, na aba Exportar de cada obra. Aqui você baixa a outra metade: tudo o que o <strong>serviço</strong> guarda sobre a sua conta.</p>
        <div className="acoes">
          <button className="primario" disabled={!!ocupado} onClick={() => void baixarDados()}>{ocupado === 'dados' ? 'Reunindo…' : 'Baixar os meus dados do serviço (JSON)'}</button>
          {sincDisponivel() && <span className="dica">O backup da estante fica em Minhas Obras, em “Backup da estante”.</span>}
        </div>
        <p className="dica">O arquivo traz o cadastro, o aceite dos termos, o perfil, o que você publicou no Portal e na Comunidade, a sua estante e avaliações do catálogo, as penas e conquistas, os certificados, as permissões da Strella, os aparelhos, os pedidos de acesso e o histórico de segurança. Não traz o texto das obras, que vai no backup da estante.</p>
        <h3>Excluir obras, uma a uma</h3>
        <p className="dica">Em Minhas Obras, cada livro tem “Excluir”: ele vai para a lixeira deste aparelho por 30 dias e sai da nuvem da conta na mesma hora. Esvaziar a lixeira apaga de vez o livro, as imagens, o arquivo original e o histórico de versões.</p>
        <h3>Excluir a conta</h3>
        {exclusao ? <>
          <p className="aviso atencao">Pedido feito em {dia(exclusao.pedidoEm)}. A exclusão passa a valer em <strong>{dia(exclusao.efetivaEm)}</strong> e acontece no seu primeiro contato com o serviço a partir dessa data. Até lá nada foi apagado, e você pode desistir.</p>
          <div className="acoes"><button className="primario" disabled={!!ocupado} onClick={() => void tentar('cancelar', () => cancelarExclusao())}>Cancelar o pedido de exclusão</button></div>
        </> : <>
          <p>O pedido fica aberto por {EXCLUSAO_DIAS} dias antes de valer — tempo para mudar de ideia e para exportar o que quiser levar. Passado o prazo, a conta é apagada no primeiro contato dela com o serviço.</p>
          <div className="acoes"><button className="perigo" disabled={!!ocupado} onClick={() => void pedirAExclusao()}>Pedir a exclusão definitiva da conta</button></div>
          <p className="dica">Se preferir que tudo saia agora, sem espera, use “Excluir a conta” em Sua conta, logo acima: ali a exclusão é imediata e pede a sua senha.</p>
        </>}
        <h3>Prazos, backups e retenções</h3>
        <ul className="priv-fichas">
          <li><strong>Quando acontece</strong><p>A exclusão imediata apaga tudo no mesmo pedido. A pedida com prazo vale a partir de {EXCLUSAO_DIAS} dias e se cumpre no primeiro contato da conta com o serviço depois dessa data — o serviço não roda sozinho fora dos pedidos.</p></li>
          <li><strong>Backups</strong><p>O banco do serviço fica na Cloudflare, que mantém cópias próprias de recuperação por um período definido por ela. Um dado apagado some das consultas na hora e deixa de existir nas cópias quando elas se renovam.</p></li>
          <li><strong>O que fica</strong><p>O código de convite com que você se cadastrou continua marcado como usado, para não voltar a circular, mas sem ligação com os seus dados. Não há retenção de conteúdo por obrigação legal no Entretramas de hoje.</p></li>
          <li><strong>O que não é tocado</strong><p>Os livros guardados neste navegador. Eles ficam na estante deste aparelho, e você continua podendo exportá-los.</p></li>
        </ul>
      </Cartao>

      <Cartao titulo="Compromisso com o autor" resumo="Termos e políticas de privacidade" selo="sua história pertence a você" chave="compromisso" aberto={aberto === 'compromisso'} abrir={() => setAberto(aberto === 'compromisso' ? '' : 'compromisso')}>
        <blockquote className="priv-lema"><strong>Sua história pertence a você.</strong><span>Nosso papel é ajudar a escrevê-la, não tomar posse dela.</span></blockquote>
        <Garantia titulo="Direitos autorais" texto="Permanecem com os seus titulares. Tudo o que você escreve, importa ou cria continua seu; o Entretramas não se torna dono nem coautor de nada. Está nos Termos, seção 3." estado="ativa" />
        <Garantia titulo="Manuscritos privados por padrão" texto="Nenhuma publicação sem a sua autorização. Não existe no app caminho que torne um manuscrito público — nem por link, nem por engano, nem pelo fim de um plano." estado="ativa" />
        <Garantia titulo="Não comercialização dos manuscritos" texto="O Entretramas não vende, não licencia e não publica os seus textos por conta própria. Está nos Termos, seção 3." estado="ativa" />
        <Garantia titulo="Não treinamento de IA" texto="Os seus manuscritos não são usados para treinar modelos. Do lado do Entretramas isso é certo: nada é guardado nem enviado para esse fim. Do lado do fornecedor da IA a garantia é contratual, pelos termos dele, e não auditada por nós." estado="parcial" />
        <Garantia titulo="Portabilidade" texto="Você exporta as suas obras quando quiser, em DOCX, PDF, EPUB e no backup completo da estante, e baixa aqui tudo o que o serviço guarda sobre você." estado="ativa" />
        <p className="dica">Texto completo: <LinkPrivacidade>Privacidade</LinkPrivacidade> · <LinkTermos>Termos e condições</LinkTermos>.{conta ? ` Conta de ${conta.email}.` : ''}</p>
      </Cartao>

      {obraAberta && livros.some(l => l.id === obraAberta) && <PainelDaObra livro={livros.find(l => l.id === obraAberta)!} onClose={() => { setObraAberta(''); void carregarCentral().then(e => setHistorico(e.historico)).catch(() => {}) }} />}
    </div>
  )
}

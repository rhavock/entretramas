import { useState } from 'react'
import { useApp } from './store'
import { acesso, brl, COMPARATIVO, creditos, data, DIA, novaAssinatura, PLANOS, TESTE_DIAS, TESTE_IMAGENS } from './planos'
import type { Ciclo, PlanoId } from './types'
import { gravarChave, lerChave } from './imagens'
import { Modal } from './ui'
import { nomeMes } from './penasRegras'
import { MinhaConta } from './MinhaConta'

export default function Conta() {
  const { sub, setSub, livros, config, setConfig } = useApp()
  const [ciclo, setCiclo] = useState<Ciclo>('mensal')
  const [escolha, setEscolha] = useState<PlanoId | null>(null)
  const [manter, setManter] = useState<string[]>([])
  const [cancelar, setCancelar] = useState(false)
  const [chave, setChave] = useState(lerChave())
  const ac = acesso(sub)
  const cr = creditos(sub)
  const excedente = escolha === 'essencial' && livros.length > PLANOS.essencial.livros

  function abrir(p: PlanoId) {
    setEscolha(p)
    setManter([...livros].sort((a, b) => b.atualizadoEm - a.atualizadoEm).slice(0, PLANOS.essencial.livros).map(l => l.id))
  }
  function confirmar() {
    if (!escolha) return
    setSub(s => ({ ...s, plano: escolha, ciclo, inicio: Date.now(), canceladoFim: null, usoMes: { chave: 0, usados: 0 }, editaveis: excedente ? manter : null, desconto: undefined }))
    setEscolha(null)
  }
  const atual = ac.tipo === 'plano' ? ac.plano : null
  const descontoVale = !!sub.desconto && (!sub.desconto.ate || Date.now() < sub.desconto.ate)

  return (
    <section className="pagina">
      <h1>Conta e planos</h1>
      <div className="aviso">Protótipo: a contratação é simulada. Nenhum pagamento é processado e nenhum dado de cobrança é pedido.</div>

      <MinhaConta />
      <div className="bloco assinatura">
        <h3>Sua assinatura</h3>
        {descontoVale && <p className="desconto-podio"><strong>Desconto do pódio: {sub.desconto!.pct}% na próxima mensalidade</strong> ({nomeMes(sub.desconto!.mes)}). {sub.desconto!.ate ? `Vale na renovação de ${data(sub.desconto!.ate)}.` : 'Vale na contratação de um plano mensal.'} A contratação é simulada: nenhuma cobrança é feita.</p>}
        {(cr.bonus ?? 0) > 0 && <p>Você tem <strong>{cr.bonus} {cr.bonus === 1 ? 'crédito de imagem' : 'créditos de imagem'} de recompensa</strong>, além da cota do período. Eles não vencem e só são gastos quando a cota acaba.</p>}
        {ac.tipo === 'convidado' && <><p><strong>Convidado do teste fechado{ac.nome && ` (${ac.nome})`}.</strong> Acesso completo, com os recursos do Premium, sem cobrança e sem prazo enquanto o teste durar. Os planos abaixo ainda não podem ser contratados: o pagamento entra depois do teste.</p>{!sub.conta && <button className="link" onClick={() => setSub(s => { const { convite: _, ...resto } = s; return resto })}>Sair deste convite neste navegador</button>}</>}
        {ac.tipo === 'teste' && <p><strong>Teste gratuito</strong> com recursos Premium até {data(ac.fim)} ({ac.dias} {ac.dias === 1 ? 'dia restante' : 'dias restantes'}). Sem cartão e sem cobrança automática.</p>}
        {ac.tipo === 'plano' && <p><strong>Plano {PLANOS[ac.plano].nome}</strong> ({ac.ciclo}), {brl(PLANOS[ac.plano][ac.ciclo])}. Vigente desde {data(sub.inicio)}. {ac.cancelado ? `Cancelado: acesso até ${data(ac.renovacao)}.` : `Próxima renovação em ${data(ac.renovacao)}.`}</p>}
        {ac.tipo === 'expirado' && <p><strong>Sem plano ativo.</strong> Seus livros e imagens estão preservados em modo leitura, com exportação em DOCX.</p>}
        {ac.tipo !== 'expirado' && <p>Créditos de imagem: <strong>{cr.saldo} de {cr.limite}</strong> disponíveis{cr.renova ? ` · renovam em ${data(cr.renova)}` : ' · válidos durante o teste'}.</p>}
        {ac.tipo === 'plano' && !ac.cancelado && <button className="link perigo" onClick={() => setCancelar(true)}>Cancelar assinatura</button>}
        {ac.tipo === 'plano' && ac.cancelado && <button onClick={() => setSub(s => ({ ...s, canceladoFim: null }))}>Reativar assinatura</button>}
      </div>

      <div className="secao-topo">
        <h2>Planos</h2>
        <div className="chips">
          <button className={ciclo === 'mensal' ? 'ativo' : ''} onClick={() => setCiclo('mensal')}>Mensal</button>
          <button className={ciclo === 'anual' ? 'ativo' : ''} onClick={() => setCiclo('anual')}>Anual · 12 meses pelo preço de 10</button>
        </div>
      </div>
      <div className="planos">
        {(Object.keys(PLANOS) as PlanoId[]).map(id => {
          const p = PLANOS[id]
          const vigente = atual === id && ac.tipo === 'plano' && ac.ciclo === ciclo && !ac.cancelado
          return (
            <article key={id} className={'plano' + (atual === id ? ' atual' : '')}>
              <h3>{p.nome}</h3>
              <p className="preco">{brl(p[ciclo])}<small>/{ciclo === 'mensal' ? 'mês' : 'ano'}</small></p>
              {ciclo === 'anual' && <p className="dica">Equivale a {brl(p.anual / 12)} por mês · economia de {brl(p.mensal * 12 - p.anual)}</p>}
              <ul>
                <li>{id === 'essencial' ? 'Até 4 livros' : 'Livros ilimitados e acesso total'}</li>
                <li>{p.imagens} imagens por mês</li>
                <li>{id === 'essencial' ? 'Revisão básica' : 'Revisão avançada, nuvem e sincronização'}</li>
              </ul>
              <button className="primario" disabled={vigente || ac.tipo === 'convidado'} onClick={() => abrir(id)}>{vigente ? 'Plano atual' : atual ? (id === 'premium' && atual === 'essencial' ? 'Fazer upgrade' : atual === id ? 'Trocar ciclo' : 'Mudar para este') : 'Assinar'}</button>
            </article>
          )
        })}
      </div>
      <table className="comparativo">
        <thead><tr><th>Funcionalidade</th><th>Essencial</th><th>Premium</th></tr></thead>
        <tbody>{COMPARATIVO.map(l => <tr key={l[0]}><td>{l[0]}</td><td>{l[1]}</td><td>{l[2]}</td></tr>)}</tbody>
      </table>
      <p className="dica">Teste gratuito: {TESTE_DIAS} dias com até {TESTE_IMAGENS} imagens. O Portal do Escritor permanece gratuito. Acesso total não significa consumo ilimitado de serviços de IA. Itens da tabela ainda não construídos nesta versão: backup em nuvem, sincronização e suporte prioritário.</p>

      <div className="bloco">
        <h3>Strella · inteligência artificial</h3>
        <label className="check"><input type="checkbox" checked={!config.strellaDesligada} onChange={e => setConfig({ strellaDesligada: !e.target.checked })} /> <span>Strella ligada. Desligada, nada é enviado a serviços de IA: o universo é montado pela varredura que roda neste aparelho, a revisão com IA fica indisponível e as imagens saem em modo de demonstração.</span></label>
      </div>

      <div className="bloco">
        <h3>Strella · geração de imagens</h3>
        <label>Serviço
          <select value={config.provedor} onChange={e => setConfig({ provedor: e.target.value as 'demo' | 'externo' })}>
            <option value="demo">Strella (IA do Entretramas; sem ela, demonstração local)</option>
            <option value="externo">Serviço externo com chave própria</option>
          </select>
        </label>
        {config.provedor === 'externo' && (
          <>
            <div className="duas">
              <label>Endereço da API (compatível com OpenAI Images)<input value={config.endpoint} onChange={e => setConfig({ endpoint: e.target.value })} /></label>
              <label>Modelo<input value={config.modelo} onChange={e => setConfig({ modelo: e.target.value })} /></label>
            </div>
            <label>Chave de API<input type="password" value={chave} autoComplete="off" onChange={e => { setChave(e.target.value); gravarChave(e.target.value) }} /></label>
            <p className="dica">A chave fica apenas nesta aba do navegador: não é gravada em disco nem entra nos backups, e precisa ser informada de novo a cada sessão. A cada geração o app mostra exatamente o que será enviado e pede sua autorização. Esta integração ainda não foi testada com um fornecedor real.</p>
          </>
        )}
      </div>

      {ac.tipo !== 'convidado' && <details className="bloco">
        <summary>Ferramentas de demonstração</summary>
        <p className="dica">Para testar as regras de negócio sem esperar os prazos reais. Nenhuma delas apaga livros.</p>
        <div className="acoes">
          <button onClick={() => setSub(s => ({ ...s, plano: null, canceladoFim: null, testeInicio: Date.now() - (TESTE_DIAS + 1) * DIA }))}>Simular fim do acesso</button>
          <button onClick={() => setSub(() => novaAssinatura())}>Reiniciar teste gratuito</button>
          {ac.tipo === 'plano' && <button onClick={() => setSub(s => ({ ...s, inicio: s.inicio - 30 * DIA }))}>Avançar 30 dias</button>}
        </div>
      </details>}

      {escolha && (
        <Modal titulo={`Confirmar plano ${PLANOS[escolha].nome}`} onClose={() => setEscolha(null)}>
          <p>Valor: <strong>{brl(PLANOS[escolha][ciclo])}</strong> por {ciclo === 'mensal' ? 'mês' : 'ano'}, com renovação {ciclo === 'mensal' ? 'mensal' : 'anual'} até você cancelar.</p>
          {descontoVale && ciclo === 'mensal' && <p className="desconto-podio">Com o desconto do pódio ({sub.desconto!.pct}%), a primeira mensalidade sai por <strong>{brl(PLANOS[escolha].mensal * (1 - sub.desconto!.pct / 100))}</strong>.</p>}
          {descontoVale && ciclo === 'anual' && <p className="dica">O desconto do pódio vale para a mensalidade do plano mensal; no anual ele não se aplica.</p>}
          <ul>
            <li>{escolha === 'essencial' ? 'Até 4 livros editáveis.' : 'Livros ilimitados.'}</li>
            <li>{PLANOS[escolha].imagens} créditos de imagem a cada 30 dias{ciclo === 'anual' ? ', também no plano anual' : ''}. A contagem de créditos recomeça agora.</li>
            <li>O novo período começa hoje. Regras de reembolso e formas de pagamento ainda serão definidas.</li>
          </ul>
          {excedente && (
            <div>
              <p>Você tem {livros.length} livros. Escolha os <strong>{PLANOS.essencial.livros}</strong> que continuam editáveis; os demais ficam em modo leitura, sem perder nada.</p>
              {livros.map(l => (
                <label key={l.id} className="check">
                  <input type="checkbox" checked={manter.includes(l.id)} disabled={!manter.includes(l.id) && manter.length >= PLANOS.essencial.livros}
                    onChange={e => setManter(e.target.checked ? [...manter, l.id] : manter.filter(x => x !== l.id))} /> {l.titulo}
                </label>
              ))}
            </div>
          )}
          <div className="rodape"><button onClick={() => setEscolha(null)}>Voltar</button><button className="primario" disabled={excedente && manter.length !== PLANOS.essencial.livros} onClick={confirmar}>Confirmar (simulação)</button></div>
        </Modal>
      )}
      {cancelar && ac.tipo === 'plano' && (
        <Modal titulo="Cancelar assinatura" onClose={() => setCancelar(false)}>
          <p>Seu acesso continua até <strong>{data(ac.renovacao)}</strong>. Depois disso, nenhum livro ou imagem é apagado: tudo fica em modo leitura, com exportação em DOCX.</p>
          <div className="rodape"><button onClick={() => setCancelar(false)}>Manter assinatura</button><button className="perigo" onClick={() => { setSub(s => ({ ...s, canceladoFim: ac.renovacao })); setCancelar(false) }}>Cancelar assinatura</button></div>
        </Modal>
      )}
    </section>
  )
}

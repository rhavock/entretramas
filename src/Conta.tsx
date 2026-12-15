// Minha conta: os dados de quem entrou, os créditos de imagem e as preferências da Strella.
import { gravarDesligada } from './extracao'
import { useState } from 'react'
import { useApp } from './store'
import { creditos, data, IMAGENS_MES } from './planos'
import { gravarChave, lerChave } from './imagens'
import { MinhaConta } from './MinhaConta'
import { EditarPerfil, FotoDePerfil, useMeuPerfil } from './Comunidade'

export default function Conta() {
  const { sub, config, setConfig } = useApp()
  const [chave, setChave] = useState(lerChave())
  const cr = creditos(sub)
  const perfil = useMeuPerfil()
  const [editando, setEditando] = useState(false)

  return (
    <section className="pagina">
      <h1>Minha conta</h1>
      {sub.conta && (
        <div className="bloco perfil-conta">
          <FotoDePerfil nome={perfil?.pseudonimo || sub.conta.nome} foto={perfil?.foto} />
          <div>
            <h3>{perfil?.pseudonimo || 'Sem nome de autor(a)'}</h3>
            <p className="dica">{perfil?.bio || 'É assim que você aparece no Portal do Escritor e na Comunidade. Escolha um nome de autor(a), uma apresentação e uma foto.'}</p>
          </div>
          <button onClick={() => setEditando(true)}>Editar perfil</button>
          {editando && <EditarPerfil onClose={() => setEditando(false)} />}
        </div>
      )}
      <MinhaConta />
      <div className="bloco">
        <h3>Créditos de imagem</h3>
        <p><strong>{cr.saldo} de {cr.limite}</strong> disponíveis. São {IMAGENS_MES} a cada 30 dias; a contagem recomeça em {data(cr.renova)}.</p>
        {cr.bonus > 0 && <p>{cr.bonus} {cr.bonus === 1 ? 'deles é crédito' : 'deles são créditos'} de recompensa: não vencem e só são gastos quando a cota do período acaba.</p>}
        <p className="dica">O acesso ao Entretramas é por convite e não há planos nem cobrança: todos os recursos estão liberados.</p>
      </div>

      <div className="bloco">
        <h3>Strella · inteligência artificial</h3>
        <label className="check"><input type="checkbox" checked={!config.strellaDesligada} onChange={e => { setConfig({ strellaDesligada: !e.target.checked }); void gravarDesligada(!e.target.checked) }} /> <span>Strella ligada. Desligada, nada é enviado a serviços de IA: o universo é montado pela varredura que roda neste aparelho, a revisão com IA fica indisponível e as imagens saem em modo de demonstração.</span></label>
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
    </section>
  )
}

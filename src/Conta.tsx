// Minha conta: os dados de quem entrou, as preferências da Strella e a Central de Privacidade. O perfil
// de autor(a) não mora aqui — ele é um só, e fica em Meu Perfil, junto dos trechos publicados e dos selos.
import { gravarDesligada } from './extracao'
import { useState } from 'react'
import { useApp } from './store'
import { gravarChave, lerChave } from './imagens'
import { MinhaConta } from './MinhaConta'
import { FotoDePerfil, useMeuPerfil } from './Comunidade'
import CentralPrivacidade from './CentralPrivacidade'
import type { Tela } from './App'

export default function Conta({ ir }: { ir(t: Tela): void }) {
  const { sub, config, setConfig } = useApp()
  const [chave, setChave] = useState(lerChave())
  const perfil = useMeuPerfil()

  return (
    <section className="pagina conta">
      <h1>Minha conta</h1>
      {/* o perfil de autor(a) deixou de morar aqui: ele é um só, e mora em Meu Perfil, junto dos trechos e dos selos */}
      {sub.conta && (
        <div className="bloco perfil-conta">
          <FotoDePerfil nome={perfil?.pseudonimo || sub.conta.nome} foto={perfil?.foto} />
          <div>
            <h2>{perfil?.pseudonimo || 'Sem nome de autor(a)'}</h2>
            <p className="dica">{perfil?.bio || 'Você ainda não escolheu um nome de autor(a).'} É assim que você aparece para as outras pessoas; para mudar, vá a <strong>Meu Perfil</strong>.</p>
          </div>
          <button onClick={() => ir({ nome: 'portal' })}>Abrir Meu Perfil</button>
        </div>
      )}
      <MinhaConta />
      <div className="bloco">
        <h2>Strella · inteligência artificial</h2>
        <label className="check"><input type="checkbox" checked={!config.strellaDesligada} onChange={e => { setConfig({ strellaDesligada: !e.target.checked }); void gravarDesligada(!e.target.checked) }} /> <span>Strella ligada. Desligada, nada é enviado a serviços de IA: o universo é montado pela varredura que roda neste aparelho, a revisão com IA fica indisponível e as imagens saem em modo de demonstração.</span></label>
      </div>

      <div className="bloco">
        <h2>Strella · geração de imagens</h2>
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

      <CentralPrivacidade />
    </section>
  )
}

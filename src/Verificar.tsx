// Verificação pública de um certificado de integridade: abre pelo endereço impresso no documento (ou pelo QR Code),
// sem conta e sem convite, e mostra apenas o que o próprio certificado já traz. Nunca dá acesso ao manuscrito (RN12).
import { useEffect, useState } from 'react'
import { verificarCertificado, type Verificacao } from './central'
import { LinkPrivacidade } from './Privacidade'
import { LinkTermos } from './Termos'
import { RESPONSAVEL } from './Termos'
import logo from './logo.png'

const diaHora = (t: number) => `${new Date(t).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}, às ${new Date(t).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`

export default function Verificar({ chave, sair }: { chave: string; sair(): void }) {
  const [r, setR] = useState<Verificacao | null>(null)
  const [erro, setErro] = useState('')
  useEffect(() => {
    let vivo = true
    setR(null); setErro('')
    verificarCertificado(chave).then(v => vivo && setR(v)).catch(e => vivo && setErro((e as Error).message))
    return () => { vivo = false }
  }, [chave])

  const c = r?.certificado
  return (
    <div className="app verificacao">
      <header className="topo"><button className="marca" title="Entretramas" onClick={sair}><img src={logo} alt="Entretramas" /></button><span className="dica">Verificação de certificado de integridade</span></header>
      <main>
        <section className="pagina">
          <div className="bloco">
            {erro ? <>
              <h1>Certificado não encontrado</h1>
              <div className="aviso erro" role="alert">{erro}</div>
              <p className="dica">O código fica impresso no rodapé do certificado, na linha “Código de verificação”, e também dentro do QR Code.</p>
            </> : !c ? <p className="carregando">Conferindo o certificado…</p> : <>
              <h1>{r!.autentico ? 'Certificado autêntico' : 'Certificado não confere'}</h1>
              <p className={'aviso' + (r!.autentico ? '' : ' erro')}>
                {r!.autentico
                  ? 'A assinatura do emissor confere com os dados abaixo: este certificado foi emitido pelo Entretramas e não foi alterado desde então.'
                  : 'O registro existe, mas a assinatura do emissor não confere com os dados. Não confie neste documento e fale com a administração.'}
              </p>
              <dl className="priv-ficha-cert">
                <dt>Identificador</dt><dd>{c.codigo}</dd>
                <dt>Obra</dt><dd><strong>{c.titulo}</strong></dd>
                <dt>Autoria declarada</dt><dd>{c.autor || 'não informada'}</dd>
                <dt>Versão certificada</dt><dd>{c.versao}</dd>
                <dt>Tamanho da versão</dt><dd>{c.capitulos} {c.capitulos === 1 ? 'capítulo' : 'capítulos'} · {c.palavras.toLocaleString('pt-BR')} palavras</dd>
                {!!c.obraEm && <><dt>Criada na plataforma em</dt><dd>{new Date(c.obraEm).toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}</dd></>}
                <dt>Certificada em</dt><dd>{diaHora(c.criadoEm)}</dd>
                <dt>Impressão digital (SHA-256)</dt><dd><code>{c.hash}</code></dd>
                <dt>Assinatura do emissor</dt><dd><code>{c.selo}</code></dd>
                <dt>Emissor</dt><dd>{RESPONSAVEL.nome} · CNPJ {RESPONSAVEL.cnpj}</dd>
              </dl>
              <p className="dica">Esta página mostra somente o que o certificado já traz impresso. O conteúdo da obra não é publicado aqui, não está guardado neste registro e não pode ser recuperado da impressão digital.</p>
              <p className="dica">O certificado não substitui o registro oficial de direitos autorais nem comprova sozinho a autoria: ele atesta que aquela versão do manuscrito existia, naquela forma, na data indicada.</p>
            </>}
            <div className="acoes"><button className="primario" onClick={sair}>Ir para o Entretramas</button></div>
          </div>
        </section>
      </main>
      <footer className="versao">Entretramas · <LinkPrivacidade>Privacidade</LinkPrivacidade> · <LinkTermos>Termos</LinkTermos></footer>
    </div>
  )
}

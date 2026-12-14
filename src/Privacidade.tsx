// Texto de privacidade: o que o Entretramas guarda, onde, e o que o autor pode fazer a respeito.
// Descreve o que o app faz de fato; quando o comportamento mudar, este texto muda junto.
import { useState, type ReactNode } from 'react'
import { Modal } from './ui'

export function LinkPrivacidade({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  return <>
    <button type="button" className="link" onClick={() => setAberto(true)}>{children}</button>
    {aberto && (
      <Modal titulo="Privacidade" largo onClose={() => setAberto(false)}>
        <div className="privacidade">
          <p>Em resumo: o que você escreve fica no seu aparelho. O serviço do Entretramas guarda só o necessário para a sua conta funcionar e aquilo que você decide enviar.</p>

          <h4>O que fica só no seu aparelho</h4>
          <p>Livros, capítulos, fichas, enredo, painel, mapas, capas, imagens, o histórico de versões e as preferências de aparência ficam guardados neste navegador. Eles não são enviados ao serviço, com as exceções descritas abaixo, que dependem sempre de uma ação sua. Esses dados não são cifrados no aparelho: quem tem acesso ao seu computador e ao seu navegador pode alcançá-los.</p>

          <h4>O que o serviço guarda</h4>
          <ul>
            <li><strong>Conta:</strong> o nome e o e-mail que você informou e a senha em forma embaralhada (um cálculo de mão única, com sal próprio), que não permite ler a senha.</li>
            <li><strong>Sessões:</strong> um código por aparelho em que você entrou, também embaralhado, válido por até 90 dias.</li>
            <li><strong>Portal do Escritor:</strong> o nome de autor, a apresentação, os trechos que você publicar, os comentários e os brilhos. Ficam visíveis para as outras pessoas com conta.</li>
            <li><strong>Cópia na nuvem:</strong> se você a usar, a estante sobe cifrada com a senha da cópia, que só você conhece. O serviço guarda os dados cifrados, a data, o tamanho e o número de livros; não consegue ler o conteúdo.</li>
            <li><strong>Penas e conquistas:</strong> quando você pede a validação das páginas de um livro, o texto dos capítulos é enviado ao serviço e à Strella (Google Gemini), que só confere se ele é texto de verdade. O texto não fica guardado: o serviço mantém o total de palavras validadas, as conquistas, os dias em que houve página nova e uma marca de cada parágrafo já contado, da qual não dá para recuperar o texto. O ranking de escritores é opcional: só se você entrar nele, os outros escritores veem o nome que você escolheu e o seu número de páginas validadas; sair do ranking apaga esse nome.</li>
            <li><strong>Sincronização entre aparelhos:</strong> se você a ligar, cada livro sobe cifrado com a senha da sincronização, que só você conhece, junto com as imagens e o arquivo original do Word. O serviço guarda os dados cifrados e um número de revisão por livro; não consegue ler o conteúdo. A chave fica guardada no navegador de cada aparelho em que você ligou, até você desligar ou sair da conta.</li>
            <li><strong>Uso:</strong> a contagem diária de pedidos à Strella e, por alguns minutos, a contagem de senhas erradas para um e-mail, para conter abuso.</li>
          </ul>

          <h4>Strella e geração de imagens</h4>
          <p>A Strella só recebe texto quando você pede e autoriza. O trecho passa pelo serviço do Entretramas e é enviado ao Gemini, do Google, para produzir a resposta; o serviço do Entretramas não guarda esse texto. O tratamento feito pelo Google segue os termos dele. Você pode desligar a Strella em Conta e planos. Se você usar uma chave própria para gerar imagens, ela fica apenas na aba aberta e o pedido vai direto do seu navegador ao provedor que você escolheu.</p>

          <h4>Dados técnicos</h4>
          <p>O serviço roda na Cloudflare e o site é entregue pelo GitHub Pages. Essas empresas podem registrar dados técnicos de acesso, como o endereço IP. O Entretramas usa o endereço IP apenas no momento do pedido, para limitar o número de pedidos por minuto. Não há anúncios, rastreadores nem venda de dados.</p>

          <h4>O que você pode fazer</h4>
          <ul>
            <li><strong>Excluir a conta</strong> em Conta e planos: apaga do serviço o cadastro, as sessões, o que você publicou no Portal, a cópia da nuvem, o que a sincronização guardou e as penas e conquistas. Não pode ser desfeito.</li>
            <li><strong>Retirar</strong> um trecho do Portal ou <strong>apagar</strong> a cópia da nuvem ou <strong>desligar</strong> a sincronização, apagando o que ela guardou, a qualquer momento.</li>
            <li><strong>Levar seus livros:</strong> o backup da estante e as exportações em DOCX, PDF e EPUB estão sempre disponíveis.</li>
          </ul>

          <h4>Limites que você deve conhecer</h4>
          <p>O e-mail do cadastro não é verificado e ainda não há recuperação de senha por e-mail: quem esquece a senha da conta perde o acesso a ela, e quem esquece a senha da cópia na nuvem não consegue mais abri-la. Os livros do aparelho não dependem de nenhuma das duas.</p>
        </div>
      </Modal>
    )}
  </>
}

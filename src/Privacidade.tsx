// Texto de privacidade: o que o Entretramas guarda, onde, e o que o autor pode fazer a respeito.
// Descreve o que o app faz de fato; quando o comportamento mudar, este texto muda junto.
import { useState, type ReactNode } from 'react'
import { Modal } from './ui'
import { RESPONSAVEL } from './Termos'

export function LinkPrivacidade({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  return <>
    <button type="button" className="link" onClick={() => setAberto(true)}>{children}</button>
    {aberto && (
      <Modal titulo="Privacidade" largo onClose={() => setAberto(false)}>
        <div className="privacidade">
          <p>Em resumo: os seus livros ficam no seu aparelho e na nuvem da sua conta, para abrirem em qualquer aparelho em que você entrar. O serviço do Entretramas guarda o necessário para isso e aquilo que você decide publicar ou enviar.</p>

          <h4>O que fica no seu aparelho</h4>
          <p>Livros, capítulos, fichas, enredo, painel, mapas, capas e imagens ficam guardados neste navegador e sobem sozinhos para a nuvem da conta (veja abaixo). O histórico de versões e as preferências de aparência ficam só no aparelho. Esses dados não são cifrados no aparelho: quem tem acesso ao seu computador e ao seu navegador pode alcançá-los.</p>

          <h4>O que o serviço guarda</h4>
          <ul>
            <li><strong>Conta:</strong> o nome e o e-mail que você informou, o convite com que se cadastrou, a data e a versão dos Termos e condições que você aceitou, e a senha em forma embaralhada (um cálculo de mão única, com sal próprio), que não permite ler a senha.</li>
            <li><strong>Sessões:</strong> um código por aparelho em que você entrou, também embaralhado, válido por até 90 dias.</li>
            <li><strong>Meu Perfil:</strong> o nome de autor, a apresentação, os trechos que você publicar, os comentários e os brilhos. Ficam visíveis para as outras pessoas com conta.</li>
            <li><strong>Comunidade:</strong> as publicações (o texto e a imagem, que o navegador reduz antes de enviar), os comentários, as respostas, as curtidas e a foto de perfil, se você escolher uma (enviada pequena, com 160 px). Ficam visíveis para as outras pessoas com conta, com o seu nome de autor e a sua apresentação; o e-mail não aparece. Quando alguém curte, comenta ou marca você com @, o serviço guarda um aviso para você (quem foi e em qual publicação), que some sozinho depois de 90 dias; qualquer pessoa com conta pode marcar outra pelo nome de autor. Enquanto você não escolher um nome de autor, as outras pessoas com conta podem encontrar e marcar você pelo nome que você informou no cadastro, que então aparece no texto de quem marcou; escolha um nome de autor em Minha conta se preferir não mostrar o nome do cadastro. As denúncias que você fizer ficam guardadas até a administração analisá-las e só ela as vê. O serviço também conta quantas buscas são feitas por dia, sem guardar o que foi buscado nem quem buscou.</li>
            <li><strong>Feed:</strong> só se você ligar. A partir daí, o serviço guarda as suas grandes ações (começar aqui, adicionar, terminar, diagramar ou exportar um manuscrito, criar a capa, publicar um trecho, ler, resenhar, ganhar uma conquista), com a data, e as mostra com o seu nome de autor e a sua foto a quem você escolher: todas as pessoas com conta ou só quem acompanha você. O título e a capa dos manuscritos só são enviados e mostrados se você permitir; o texto deles, nunca. As curtidas e os comentários que você faz no Feed também ficam guardados e aparecem para quem vê a publicação, mesmo com o seu Feed desligado; quem publicou recebe um aviso e pode apagar comentários da própria publicação. Você escolhe os tipos de ação, apaga o que quiser e desliga quando quiser: com o Feed desligado, nenhuma ação nova é registrada nele.</li>
            <li><strong>Leitores beta:</strong> só se você criar uma sala. O serviço guarda uma cópia dos capítulos escolhidos, com o texto, as imagens e a diagramação, em formato que ele consegue ler, porque é ele que mostra o texto a quem você convidou e barra os outros. Guarda também os convites (nome, e-mail e permissões), os comentários, as suas respostas e o histórico de cada comentário (edições e situações), os questionários que você criar, as respostas e as notas. Quem administra o serviço tem meios técnicos de abrir esse conteúdo e não o lê no uso normal. Nada da sala vai para a Comunidade, para o Feed ou para a Strella, nem é usado para treinar inteligência artificial. Excluir a sala apaga tudo isso.</li>
            <li><strong>Se você foi convidado para uma leitura beta:</strong> não é preciso ter conta. O serviço guarda o nome e o e-mail que você informou, a data do aceite do termo, os acessos (data, navegador e sistema), até onde você leu, os seus comentários, as notas que você der e as suas respostas aos questionários. O autor da obra vê esses dados. O e-mail é comparado com o do convite, mas ainda não é confirmado por mensagem. Os dados saem quando o autor exclui a sala; para pedir antes, escreva para o endereço no fim desta página.</li>
            <li><strong>Cópia extra da estante:</strong> se você a usar, a estante sobe cifrada com a senha da cópia, que só você conhece. O serviço guarda os dados cifrados, a data, o tamanho e o número de livros; não consegue ler o conteúdo.</li>
            <li><strong>Penas e conquistas:</strong> quando você pede a validação das páginas de um livro, o texto dos capítulos é enviado ao serviço e à Strella (Google Gemini), que só confere se ele é texto de verdade. O texto não fica guardado: o serviço mantém o total de palavras validadas, as conquistas, os dias em que houve página nova e uma marca de cada parágrafo já contado, da qual não dá para recuperar o texto. No ranking de escritores, quem tem conta aparece com o primeiro nome dela — dá para trocar o nome que os outros veem em Minhas conquistas. Os outros escritores veem esse nome e o seu número de páginas validadas; nada mais. Se quiser sair do ranking, é só pedir, e o nome é apagado.</li>
            <li><strong>Nuvem da conta:</strong> todo livro que você cria ou importa sobe sozinho para o serviço, junto com as imagens e o arquivo original do Word, e se atualiza nos aparelhos em que você entrar. Os livros trafegam e ficam guardados cifrados, mas a chave é guardada pelo próprio serviço, para que você não precise de uma segunda senha. Isso significa que <strong>quem administra o serviço tem meios técnicos de abrir o conteúdo</strong>, como acontece em editores de texto on-line. A administração não lê os livros no uso normal do serviço.</li>
            <li><strong>Uso:</strong> a contagem diária de pedidos à Strella e, por alguns minutos, a contagem de senhas erradas para um e-mail, para conter abuso.</li>
            <li><strong>Administração:</strong> quem administra o Entretramas vê, num painel, o nome e o e-mail de cada conta, o convite usado, as datas de cadastro e da última entrada, quantos livros a conta tem na nuvem e quantas páginas validou. O painel não mostra o texto dos livros.</li>
          </ul>

          <h4>Strella e geração de imagens</h4>
          <p>A Strella só recebe texto quando você pede e autoriza. Na consulta de uma palavra, vai apenas a frase em que ela está, e a tela mostra essa frase antes; os sinônimos, os antônimos e as definições da Biblioteca Lexical são consultados numa base do próprio site, sem enviar nada do manuscrito. O trecho passa pelo serviço do Entretramas e é enviado ao Gemini, do Google, para produzir a resposta; o serviço do Entretramas não guarda esse texto. O tratamento feito pelo Google segue os termos dele. Você pode desligar a Strella em Minha conta. Se você usar uma chave própria para gerar imagens, ela fica apenas na aba aberta e o pedido vai direto do seu navegador ao provedor que você escolheu.</p>

          <h4>Dados técnicos</h4>
          <p>O serviço roda na Cloudflare e o site é entregue pelo GitHub Pages. Essas empresas podem registrar dados técnicos de acesso, como o endereço IP. O Entretramas usa o endereço IP apenas no momento do pedido, para limitar o número de pedidos por minuto. Não há anúncios, rastreadores nem venda de dados.</p>

          <h4>O que você pode fazer</h4>
          <ul>
            <li><strong>Excluir a conta</strong> em Minha conta: apaga do serviço o cadastro, as sessões, o que você publicou no Portal, no Feed e na Comunidade (publicações, comentários, curtidas, denúncias e foto), os livros guardados na nuvem, as salas de leitores beta e a sua participação nas de outras pessoas, a cópia extra da estante e as penas e conquistas. Os livros que estão no seu aparelho continuam nele. Não pode ser desfeito.</li>
            <li><strong>Editar ou excluir</strong> as suas publicações e comentários da Comunidade e <strong>trocar ou tirar</strong> a foto de perfil a qualquer momento.</li>
            <li><strong>Retirar</strong> um trecho do Portal ou <strong>apagar</strong> a cópia extra da estante a qualquer momento. Um livro excluído da estante sai também da nuvem.</li>
            <li><strong>Levar seus livros:</strong> o backup da estante e as exportações em DOCX, PDF e EPUB estão sempre disponíveis.</li>
          </ul>

          <h4>Limites que você deve conhecer</h4>
          <p>O e-mail do cadastro não é verificado e ainda não há recuperação de senha por e-mail: quem esquece a senha da conta perde o acesso a ela, e quem esquece a senha da cópia extra não consegue mais abri-la. Os livros que estão no aparelho não dependem de nenhuma das duas. O cadastro só é possível com um código de convite.</p>

          <h4>Quem responde e como falar</h4>
          <p>O Entretramas é mantido por {RESPONSAVEL.nome}, CNPJ {RESPONSAVEL.cnpj}, em {RESPONSAVEL.cidade}. Para tirar dúvidas ou fazer um pedido sobre os seus dados, escreva para <a href={'mailto:' + RESPONSAVEL.email}>{RESPONSAVEL.email}</a>.</p>
        </div>
      </Modal>
    )}
  </>
}

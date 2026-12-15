// Termos e condições de uso do Entretramas. Como o texto de privacidade, descrevem o que o app faz de fato:
// quando uma regra mudar (planos, convite, Portal, Strella), este texto e a data abaixo mudam junto.
import { useState, type ReactNode } from 'react'
import { Modal } from './ui'
import { LinkPrivacidade } from './Privacidade'

/** quem responde pelo Entretramas e por onde falar com a administração */
export const RESPONSAVEL = { nome: 'Rodrigo Heleno da Silva', cnpj: '62.384.605/0001-80', email: 'rodrigo.heleno@hesatemarket4u.com', cidade: 'Santo André / SP' }

/** versão em vigor dos termos, como o serviço a registra no aceite: tem de ser igual à do serviço (servico/conta.ts) */
export const TERMOS_VERSAO = '2026-12-15b'
/** data da versão em vigor dos termos */
export const TERMOS_DE = '15 de dezembro de 2026'

export function LinkTermos({ children }: { children: ReactNode }) {
  const [aberto, setAberto] = useState(false)
  return <>
    <button type="button" className="link" onClick={() => setAberto(true)}>{children}</button>
    {aberto && (
      <Modal titulo="Termos e condições" largo onClose={() => setAberto(false)}>
        <div className="privacidade termos">
          <p><small>Versão de {TERMOS_DE}.</small></p>
          <p>Em resumo: os livros são seus, o Entretramas é a oficina onde você os escreve. Você cuida da sua conta e do que publica; o Entretramas cuida de manter o serviço funcionando o melhor que puder e de tratar os seus dados como descrito em <LinkPrivacidade>Privacidade</LinkPrivacidade>.</p>

          <h4>1. O que são estes termos</h4>
          <p>Estes termos valem para o uso do site e do serviço do Entretramas, uma oficina de escrita para autores independentes. Para criar uma conta e usar o Entretramas é preciso concordar com eles; o serviço guarda a data e a versão que você aceitou. Se não concordar, não use o serviço.</p>
          <p>O Entretramas está em desenvolvimento (versão 0) e, nesta fase, o cadastro só é possível com um código de convite. Recursos podem mudar, ser acrescentados ou retirados.</p>

          <p>O Entretramas é mantido por {RESPONSAVEL.nome}, CNPJ {RESPONSAVEL.cnpj}, em {RESPONSAVEL.cidade}. Nestes termos, “a administração” é essa pessoa. Para falar com ela, escreva para <a href={'mailto:' + RESPONSAVEL.email}>{RESPONSAVEL.email}</a>.</p>

          <h4>2. Sua conta</h4>
          <ul>
            <li>Informe um nome e um e-mail verdadeiros e use um convite que tenha sido dado a você.</li>
            <li>A conta é pessoal. Você responde pelo que for feito com ela e pela guarda da senha. Ainda não há recuperação de senha por e-mail: quem esquece a senha perde o acesso à conta.</li>
            <li>Para criar uma conta é preciso ter 18 anos ou mais, ou a autorização do responsável legal.</li>
            <li>Avise a administração, pelo e-mail acima, se perceber que outra pessoa usou a sua conta.</li>
          </ul>

          <h4>3. Os seus textos são seus</h4>
          <p>Tudo o que você escreve, importa ou cria no Entretramas continua sendo seu: manuscritos, fichas, enredo, mapas, capas e imagens. O Entretramas não se torna dono nem coautor de nada.</p>
          <p>Para o serviço funcionar, você autoriza o Entretramas a guardar esse material, copiá-lo entre os seus aparelhos e mostrar às outras pessoas com conta aquilo que você mesmo decidir publicar no Portal do Escritor e na Comunidade. Essa autorização serve só para operar o serviço e termina quando você apaga o material ou exclui a conta.</p>
          <p>O Entretramas não vende os seus textos, não os publica por conta própria e não os usa para treinar modelos de inteligência artificial.</p>
          <p>Você garante que tem o direito de usar o que traz para o Entretramas, incluindo textos, imagens e arquivos importados.</p>

          <h4>4. Portal do Escritor e Comunidade</h4>
          <p>No Portal, os trechos, comentários e brilhos que você publica ficam visíveis para as outras pessoas com conta. Na Comunidade, o mesmo vale para as publicações (texto e imagem), os comentários, as respostas, as curtidas e o seu perfil: o nome de autor(a), a apresentação e a foto, se você escolher uma. O seu e-mail não aparece. Ao participar, você concorda em:</p>
          <ul>
            <li>publicar só o que é seu ou o que você tem permissão para publicar, sem plágio;</li>
            <li>tratar os outros escritores com respeito, sem ofensas, assédio, discriminação ou ameaças;</li>
            <li>não publicar conteúdo ilegal, dados pessoais de terceiros, propaganda ou material enganoso;</li>
            <li>não copiar nem reutilizar os textos de outros escritores sem a autorização deles.</li>
          </ul>
          <p>Você pode retirar um trecho seu, editar ou excluir as suas publicações e comentários e trocar ou tirar a sua foto a qualquer momento. Qualquer pessoa com conta pode denunciar um conteúdo da Comunidade; a denúncia vai para a administração, e quem publicou não fica sabendo quem denunciou. A administração pode retirar conteúdo ou foto que descumpra estas regras e, em casos graves ou repetidos, suspender ou encerrar a conta.</p>
          <p>Publicar, curtir e comentar na Comunidade não rendem penas nem conquistas.</p>

          <h4>5. Strella e geração de imagens</h4>
          <ul>
            <li>A Strella é uma inteligência artificial. As sugestões, as revisões, as fichas propostas e as imagens que ela produz podem conter erros. Confira antes de aproveitar: as decisões sobre o livro são suas.</li>
            <li>A Strella só recebe texto quando você pede e autoriza. O trecho é processado pelo Gemini, do Google, segundo os termos dele. Você pode desligar a Strella em Minha conta.</li>
            <li>Você responde pelo que pede à Strella e pelo uso que faz dos resultados, inclusive das imagens geradas, em capas e publicações.</li>
            <li>O uso da Strella tem limites diários e as imagens consomem créditos. Esses limites podem mudar.</li>
            <li>Não use a Strella para produzir conteúdo ilegal, para se passar por outra pessoa ou para tentar burlar os limites do serviço.</li>
          </ul>

          <h4>6. Penas, conquistas e ranking</h4>
          <p>Penas, conquistas, pódios e o ranking de escritores são uma brincadeira de incentivo à escrita. Não têm valor em dinheiro e não podem ser trocados ou transferidos. Quando houver recompensas, valem as regras mostradas em Minhas conquistas. Páginas validadas com texto que não é escrita de verdade, ou com outro artifício, podem ser desconsideradas, e a participação no ranking pode ser encerrada.</p>

          <h4>7. Preço</h4>
          <p>Nesta fase, o uso do Entretramas não é cobrado. Se planos pagos forem oferecidos, o preço e as condições serão apresentados antes de qualquer cobrança, e nada será cobrado sem a sua concordância.</p>

          <h4>8. Disponibilidade e cópias de segurança</h4>
          <p>O Entretramas é oferecido como está. O serviço pode ficar fora do ar, ter falhas ou passar por manutenção, e não há garantia de funcionamento sem interrupções. Os livros ficam no seu aparelho e na nuvem da sua conta, mas nenhuma cópia é infalível: faça de tempos em tempos o backup da estante e exporte os livros importantes em DOCX, PDF ou EPUB.</p>

          <h4>9. Uso correto do serviço</h4>
          <p>Não tente acessar contas ou dados de outras pessoas, sobrecarregar o serviço, contornar os limites de uso, nem usar o Entretramas para atividades ilegais.</p>

          <h4>10. Responsabilidade</h4>
          <p>Até onde a lei permitir, o Entretramas não responde por perdas causadas por falhas do aparelho, do navegador ou da conexão, por esquecimento de senha, por conteúdo publicado por outros usuários no Portal, nem por decisões editoriais tomadas com base em sugestões da Strella. Nada nestes termos retira direitos que a lei garante a você, em especial os do consumidor.</p>

          <h4>11. Encerramento</h4>
          <p>Você pode parar de usar o Entretramas e excluir a conta a qualquer momento, em Minha conta. A exclusão apaga do serviço o cadastro, o que você publicou no Portal, os livros guardados na nuvem e as penas e conquistas, e não pode ser desfeita. Os livros que estão no seu aparelho continuam nele.</p>
          <p>A administração pode suspender ou encerrar contas que descumpram estes termos. Se o serviço for descontinuado, haverá aviso no site com antecedência razoável, para que você possa exportar os seus livros.</p>

          <h4>12. Mudanças nestes termos</h4>
          <p>Estes termos podem ser atualizados. A data da versão em vigor aparece no alto deste texto, e mudanças importantes serão avisadas no site. Quando a mudança for importante, o Entretramas pede de novo o seu aceite na entrada seguinte.</p>

          <h4>13. Lei aplicável</h4>
          <p>Estes termos seguem as leis do Brasil. Eventuais disputas serão resolvidas no foro do domicílio do usuário, como prevê a legislação de defesa do consumidor.</p>
        </div>
      </Modal>
    )}
  </>
}

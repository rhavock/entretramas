import { LinkPrivacidade } from './Privacidade'
import { pedirSecaoCentral } from './CentralPrivacidade'
import type { Tela } from './App'

/**
 * A faixa de proteção autoral e privacidade, no pé da biblioteca (US03). É institucional e informativa: diz onde
 * o escritor encontra como os manuscritos e os dados dele são tratados, e leva até lá.
 *
 * O que ela deliberadamente NÃO faz (RN02, RN04, RN05, CA12): não exibe selo, certificação, "100% seguro" nem
 * estado de segurança de obra nenhuma. Quem tem estado de verdade é a Central, que mostra cada garantia como ela
 * está hoje — ativa, parcial ou ausente. Aqui não há promessa, só caminho. E clicar não muda nada na conta (RN06).
 */

/* Os ícones são de traço, como os do resto da biblioteca, e herdam a cor de quem os abriga (RF04). */
const traco = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.7, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const }

/** O escudo com cadeado do bloco institucional: o tema da proteção, sem nenhum visto de certificação (RF03). */
const EscudoCadeado = () => (
  <svg viewBox="0 0 48 48" width="52" height="52" aria-hidden="true" {...traco} strokeWidth={1.8}>
    <path d="M24 4 7 10v14c0 11 7.4 17.8 17 20 9.6-2.2 17-9 17-20V10Z" />
    <rect x="17" y="23" width="14" height="11" rx="2.2" />
    <path d="M20 23v-3.5a4 4 0 0 1 8 0V23" />
  </svg>
)
const Cadeado = () => (
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" {...traco}>
    <rect x="7" y="14" width="18" height="13" rx="2.6" />
    <path d="M11 14V9.8a5 5 0 0 1 10 0V14" />
  </svg>
)
const EscudoPena = () => (
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" {...traco}>
    <path d="M16 3 4 7.2v9.4C4 24 9.2 28.6 16 30.4 22.8 28.6 28 24 28 16.6V7.2Z" />
    <path d="M20.6 11.4c-4 .5-7 3.2-7.6 7.2l-1.4 2.6" />
    <path d="M20.6 11.4c.6 3.6-1.4 6.6-4.6 7.6l-2.6.4" />
  </svg>
)
const PessoaEscudo = () => (
  <svg viewBox="0 0 32 32" width="30" height="30" aria-hidden="true" {...traco}>
    <path d="M16 3 4 7.2v9.4C4 24 9.2 28.6 16 30.4 22.8 28.6 28 24 28 16.6V7.2Z" />
    <circle cx="16" cy="14" r="3.4" />
    <path d="M10.4 23.6a6 6 0 0 1 11.2 0" />
  </svg>
)

/**
 * Os três atalhos, com os rótulos que a US pede e os destinos que existem de verdade no projeto (RF04, RF08,
 * RN03): cada um abre a Central na seção correspondente, que são cartões reais dela.
 */
const ATALHOS = [
  { secao: 'obras', nome: ['Privacidade dos', 'manuscritos'], Icone: Cadeado, onde: 'visibilidade, acesso e compartilhamento das suas obras' },
  { secao: 'compromisso', nome: ['Direitos', 'autorais'], Icone: EscudoPena, onde: 'o compromisso com o autor, os termos e a titularidade das obras' },
  { secao: 'dados', nome: ['Controle dos', 'seus dados'], Icone: PessoaEscudo, onde: 'exportação e exclusão dos seus dados' },
] as const

export function FaixaPrivacidade({ ir }: { ir(t: Tela): void }) {
  /** Ir à Central já na seção pedida. Abrir é só abrir: não mexe em permissão, visibilidade nem termo nenhum (RN06). */
  const abrir = (secao: string) => { pedirSecaoCentral(secao); ir({ nome: 'conta' }) }
  return (
    <section className="faixa-priv" aria-labelledby="faixa-priv-tit">
      <div className="faixa-priv-linha">
        <div className="faixa-priv-marca">
          <span className="faixa-priv-escudo" aria-hidden="true"><EscudoCadeado /></span>
          <span>
            <h3 id="faixa-priv-tit">Proteção autoral e privacidade</h3>
            <p>Conheça como seus manuscritos e dados são tratados.</p>
          </span>
        </div>
        <div className="faixa-priv-atalhos">
          {ATALHOS.map(({ secao, nome, Icone, onde }) => (
            <button key={secao} className="faixa-priv-atalho" onClick={() => abrir(secao)}
              aria-label={`${nome.join(' ')} — abre a Central de Privacidade em ${onde}`}>
              <Icone />
              {/* duas linhas no largo, uma frase só no estreito: as metades são irmãs, e o espaço entre elas sobrevive à junção */}
              <span><span>{nome[0]}</span> <span>{nome[1]}</span></span>
            </button>
          ))}
        </div>
      </div>
      <p className="faixa-priv-links">
        <button className="link" onClick={() => abrir('')}>Central de Privacidade</button>
        <span aria-hidden="true">|</span>
        <LinkPrivacidade>Política de Privacidade</LinkPrivacidade>
      </p>
    </section>
  )
}

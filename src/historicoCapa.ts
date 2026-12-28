// Desfazer e refazer de tudo o que se faz na capa: cores, fundo, textos, camadas, formato, arte e enquadramento.
//
// Cada passo guarda a capa inteira, que é só texto e números: as imagens moram à parte, pela chave. Por isso a arte trocada
// ou removida não é apagada na hora — sem o arquivo, desfazer traria de volta uma chave vazia. Ela entra numa lista de
// descarte (ver descartarImagem, em store.ts), e só some um dia depois, se nenhum livro ou versão a usa.
import type { Capa } from './types'

const LIMITE = 80, PAUSA = 700
interface Memoria { feitos: (Capa | undefined)[]; refeitos: (Capa | undefined)[]; grupo: string; em: number; vista: string }

export class HistoricoCapa {
  private m: Memoria = { feitos: [], refeitos: [], grupo: '', em: 0, vista: '' }
  private ler: () => Capa | undefined
  private gravar: (c: Capa | undefined) => void
  private relogio: () => number
  constructor(ler: () => Capa | undefined, gravar: (c: Capa | undefined) => void, relogio: () => number = Date.now) { this.ler = ler; this.gravar = gravar; this.relogio = relogio }

  /** A capa mudou por fora (outro aparelho, versão antiga restaurada)? Então os passos guardados já não valem. */
  private conferir() {
    if (this.m.vista && this.m.vista !== JSON.stringify(this.ler() ?? null)) this.m = { feitos: [], refeitos: [], grupo: '', em: 0, vista: '' }
  }
  /**
   * Troca a capa e guarda a de antes. Mudanças seguidas do mesmo `grupo` (deslizar um controle, escrever) são um passo só;
   * um grupo que começa com "gesto" junta tudo até o gesto acabar, por mais que a mão pare no caminho.
   */
  mudar(nova: Capa, grupo: string) {
    this.conferir()
    const antes = this.ler(), agora = this.relogio()
    if (JSON.stringify(antes) === JSON.stringify(nova)) return
    const junto = this.m.feitos.length > 0 && this.m.grupo === grupo && (grupo.startsWith('gesto') || agora - this.m.em < PAUSA)
    if (!junto) this.m.feitos = [...this.m.feitos.slice(1 - LIMITE), antes]
    this.m.refeitos = []; this.m.grupo = grupo; this.m.em = agora
    this.por(nova)
  }
  voltar(refazer: boolean): boolean {
    this.conferir()
    const de = refazer ? this.m.refeitos : this.m.feitos
    if (!de.length) return false
    const alvo = de.pop()
    ;(refazer ? this.m.feitos : this.m.refeitos).push(this.ler())
    this.m.grupo = ''
    this.por(alvo)
    return true
  }
  private por(c: Capa | undefined) { this.gravar(c); this.m.vista = JSON.stringify(this.ler() ?? null) }
  get podeDesfazer() { this.conferir(); return this.m.feitos.length > 0 }
  get podeRefazer() { this.conferir(); return this.m.refeitos.length > 0 }
}

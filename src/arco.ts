// A conta do texto curvo, e só a conta: entra a largura de cada letra, sai o lugar e o ângulo de cada uma.
//
// Ela não conhece tela, editor nem formato de arquivo. É de propósito: a tela, o PDF, o Word e o EPUB perguntam
// todos a esta função onde fica cada letra, e por isso não têm como discordar. Os testes também perguntam a ela.
//
// A letra nunca é deformada (RN03). Ela é posta inteira sobre a curva, girada para acompanhar a direção dela no
// ponto em que está o seu meio, que é como se compõe texto em arco desde o tipo de metal.
//
// A porcentagem é a abertura do arco: 100% é meia-volta, 50% é um quarto. O raio sai da largura do elemento, de
// modo que alargar a caixa abre a curva, e o arco, com a altura das letras, nunca passa das bordas dela.

export type Alinha = 'inicio' | 'centro' | 'fim'
/** Uma letra a compor. As medidas são em px da folha; `asc` e `desc` são o quanto a fonte sobe e desce da linha de base. */
export interface LetraArco { t: string; larg: number; asc: number; desc: number }
/** `passo` é a distância até a linha de base anterior; na primeira linha não conta. */
export interface LinhaArco { letras: LetraArco[]; alinha: Alinha; passo: number }
/** Uma letra composta: onde começa a linha de base dela e quanto ela gira, em graus, no sentido do relógio. */
export interface Posta { linha: number; letra: number; x: number; y: number; ang: number }
export interface Composto {
  postas: Posta[]
  largura: number
  altura: number
  /** o quanto a linha mais comprida ocupa da curva que tem: acima de 1, o texto passou do fim dela */
  uso: number
}

const larguraDe = (l: LinhaArco, espaco: number) => l.letras.reduce((s, x) => s + x.larg, 0) + espaco * Math.max(0, l.letras.length - 1)

/** Põe as linhas sobre um arco de `curva` por cento (positivo sobe no meio, negativo desce), numa caixa de `largura` px. */
export function comporArco(linhas: LinhaArco[], largura: number, curva: number, espaco = 0): Composto {
  const c = Math.max(-100, Math.min(100, curva)), sobe = c >= 0
  // zero é reta, e reta não tem raio: um arco de um milésimo é a mesma coisa para o olho e não divide por zero
  const abertura = Math.max(Math.abs(c) / 100, 0.001) * Math.PI
  const maior = (l: LinhaArco | undefined, k: 'asc' | 'desc') => Math.max(0, ...(l?.letras ?? []).map(x => x[k]))
  // o que passa por fora da linha de base externa: o alto das letras no arco que sobe, o pé delas no que desce
  const fora = sobe ? maior(linhas[0], 'asc') : maior(linhas.at(-1), 'desc')
  // cada linha acompanha a de fora em curva paralela, e por isso tem o seu próprio raio
  const desceu: number[] = []
  linhas.forEach((l, i) => desceu.push(i ? desceu[i - 1] + l.passo : 0))
  const total = desceu.at(-1) ?? 0
  const alto = Math.max(1, ...linhas.map(l => maior(l, 'asc')))
  const raio = Math.max(alto, largura / 2 / Math.sin(abertura / 2) - fora)

  const postas: Posta[] = []
  let uso = 0, de = Infinity, ate = -Infinity
  linhas.forEach((l, i) => {
    const r = Math.max(alto * 0.6, sobe ? raio - desceu[i] : raio - (total - desceu[i]))
    const larg = larguraDe(l, espaco), cabe = r * abertura
    if (l.letras.length) uso = Math.max(uso, larg / cabe)
    // o que não cabe passa por igual dos dois lados, e continua à vista: texto escondido é texto perdido
    const livre = larg > cabe ? 0 : l.alinha === 'inicio' ? -(cabe - larg) / 2 : l.alinha === 'fim' ? (cabe - larg) / 2 : 0
    let s = livre - larg / 2
    l.letras.forEach((x, j) => {
      const a = (s + x.larg / 2) / r, sen = Math.sin(a), cos = Math.cos(a), g = sobe ? a : -a
      // o meio da letra cai sobre a curva; o começo dela fica meia largura atrás, pela tangente
      const mx = largura / 2 + r * sen, my = (sobe ? -1 : 1) * r * cos
      const px = mx - (x.larg / 2) * Math.cos(g), py = my - (x.larg / 2) * Math.sin(g)
      postas.push({ linha: i, letra: j, x: px, y: py, ang: g * 180 / Math.PI })
      // os quatro cantos da letra girada dizem a altura que o conjunto ocupa
      for (const [u, v] of [[0, -x.asc], [x.larg, -x.asc], [0, x.desc], [x.larg, x.desc]]) { const y = py + u * Math.sin(g) + v * Math.cos(g); de = Math.min(de, y); ate = Math.max(ate, y) }
      s += x.larg + espaco
    })
  })
  if (!postas.length) return { postas, largura, altura: 0, uso: 0 }
  for (const p of postas) p.y -= de
  return { postas, largura, altura: ate - de, uso }
}

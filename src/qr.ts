// QR Code para a verificação pública dos certificados de integridade. Feito aqui, sem biblioteca, porque é a única
// imagem que o Entretramas precisa gerar por conta própria: modo byte, correção de erros nível M, versões 1 a 6
// (até 83 caracteres — o endereço de verificação cabe com folga). Devolve a matriz; quem desenha é o certificado.

/** codewords de correção por bloco, número de blocos e codewords de dados por bloco, no nível M */
const VERSOES = [
  { ec: 10, blocos: 1, dados: 16 },
  { ec: 16, blocos: 1, dados: 28 },
  { ec: 26, blocos: 1, dados: 44 },
  { ec: 18, blocos: 2, dados: 32 },
  { ec: 24, blocos: 2, dados: 43 },
  { ec: 16, blocos: 4, dados: 27 },
]
/** centros dos padrões de alinhamento de cada versão */
const ALINHAMENTO: number[][] = [[], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34]]

// ---------- corpo finito GF(256), com o polinômio 0x11d ----------
const EXP = new Uint8Array(512), LOG = new Uint8Array(256)
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 0x100) x ^= 0x11d }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255]
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0)

/** Resto da divisão da mensagem pelo polinômio gerador: são os codewords de correção de erros. */
function correcao(dados: Uint8Array, n: number) {
  let g = new Uint8Array([1])
  for (let i = 0; i < n; i++) {
    const novo = new Uint8Array(g.length + 1)
    for (let j = 0; j < g.length; j++) { novo[j] ^= g[j]; novo[j + 1] ^= mul(g[j], EXP[i]) }
    g = novo
  }
  const resto = new Uint8Array(dados.length + n)
  resto.set(dados)
  for (let i = 0; i < dados.length; i++) {
    const c = resto[i]
    if (!c) continue
    for (let j = 0; j < g.length; j++) resto[i + j] ^= mul(g[j], c)
  }
  return resto.subarray(dados.length)
}

/** 15 bits de informação de formato: nível M (00) e a máscara, com o BCH(15,5) e a máscara fixa da norma. */
function formato(mascara: number) {
  const dados = (0b00 << 3) | mascara
  let v = dados << 10
  for (let i = 4; i >= 0; i--) if (v & (1 << (i + 10))) v ^= 0b10100110111 << i
  return ((dados << 10) | v) ^ 0b101010000010010
}

const MASCARAS = [
  (l: number, c: number) => (l + c) % 2 === 0,
  (l: number) => l % 2 === 0,
  (_l: number, c: number) => c % 3 === 0,
  (l: number, c: number) => (l + c) % 3 === 0,
  (l: number, c: number) => (Math.floor(l / 2) + Math.floor(c / 3)) % 2 === 0,
  (l: number, c: number) => ((l * c) % 2) + ((l * c) % 3) === 0,
  (l: number, c: number) => (((l * c) % 2) + ((l * c) % 3)) % 2 === 0,
  (l: number, c: number) => (((l + c) % 2) + ((l * c) % 3)) % 2 === 0,
]

/** Penalidade de uma matriz já mascarada: a norma escolhe a máscara de menor penalidade. */
function penalidade(m: Uint8Array[], n: number) {
  let p = 0
  // 1. corridas de cinco ou mais módulos da mesma cor, nas linhas e nas colunas
  for (let i = 0; i < n; i++) {
    for (const linha of [true, false]) {
      let corrida = 1
      for (let j = 1; j < n; j++) {
        const a = linha ? m[i][j] : m[j][i], b = linha ? m[i][j - 1] : m[j - 1][i]
        if (a === b) corrida++
        else { if (corrida >= 5) p += 3 + (corrida - 5); corrida = 1 }
      }
      if (corrida >= 5) p += 3 + (corrida - 5)
    }
  }
  // 2. blocos de 2 por 2 da mesma cor
  for (let i = 0; i + 1 < n; i++) for (let j = 0; j + 1 < n; j++) if (m[i][j] === m[i][j + 1] && m[i][j] === m[i + 1][j] && m[i][j] === m[i + 1][j + 1]) p += 3
  // 3. o desenho 1:1:3:1:1 com quatro módulos claros de um dos lados, que imita o padrão de localização
  const alvo = [1, 0, 1, 1, 1, 0, 1], claro = [0, 0, 0, 0]
  const bate = (pegar: (k: number) => number, j: number, antes: boolean) => {
    for (let k = 0; k < 7; k++) if (pegar(j + k) !== alvo[k]) return false
    for (let k = 0; k < 4; k++) if (pegar(antes ? j - 1 - k : j + 7 + k) !== claro[k]) return false
    return true
  }
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const linha = (k: number) => (k < 0 || k >= n ? -1 : m[i][k]), coluna = (k: number) => (k < 0 || k >= n ? -1 : m[k][i])
    for (const pegar of [linha, coluna]) { if (bate(pegar, j, true)) p += 40; if (bate(pegar, j, false)) p += 40 }
  }
  // 4. desequilíbrio entre claros e escuros
  let escuros = 0
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) escuros += m[i][j]
  p += Math.floor(Math.abs((escuros * 100) / (n * n) - 50) / 5) * 10
  return p
}

/**
 * Monta o QR Code do texto. Devolve a matriz (1 = módulo escuro) e o tamanho, ou null quando o texto passa do que
 * a versão 6 comporta — nesse caso o certificado sai com o código escrito, sem a imagem.
 */
export function qrCode(texto: string): { matriz: Uint8Array[]; tam: number } | null {
  const bytes = new TextEncoder().encode(texto)
  const v = VERSOES.findIndex(x => x.blocos * x.dados >= bytes.length + 3)
  if (v < 0) return null
  const { ec, blocos, dados: porBloco } = VERSOES[v]
  const versao = v + 1, n = 17 + 4 * versao

  // 1. fluxo de bits: modo byte, quantidade, conteúdo, terminador e enchimento
  const bits: number[] = []
  const por = (valor: number, quantos: number) => { for (let i = quantos - 1; i >= 0; i--) bits.push((valor >> i) & 1) }
  por(0b0100, 4)
  por(bytes.length, 8)
  for (const b of bytes) por(b, 8)
  const capacidade = blocos * porBloco * 8
  for (let i = 0; i < 4 && bits.length < capacidade; i++) bits.push(0)
  while (bits.length % 8) bits.push(0)
  const fluxo: number[] = []
  for (let i = 0; i < bits.length; i += 8) fluxo.push(parseInt(bits.slice(i, i + 8).join(''), 2))
  for (let i = 0; fluxo.length < blocos * porBloco; i++) fluxo.push(i % 2 ? 0x11 : 0xec)

  // 2. blocos de dados e de correção, intercalados como a norma manda
  const grupos: Uint8Array[] = [], ecs: Uint8Array[] = []
  for (let b = 0; b < blocos; b++) { const d = new Uint8Array(fluxo.slice(b * porBloco, (b + 1) * porBloco)); grupos.push(d); ecs.push(correcao(d, ec)) }
  const final: number[] = []
  for (let i = 0; i < porBloco; i++) for (const g of grupos) final.push(g[i])
  for (let i = 0; i < ec; i++) for (const e of ecs) final.push(e[i])

  // 3. desenho dos padrões fixos
  const m = Array.from({ length: n }, () => new Uint8Array(n))
  const reservado = Array.from({ length: n }, () => new Uint8Array(n))
  const por1 = (l: number, c: number, valor: number) => { if (l >= 0 && l < n && c >= 0 && c < n) { m[l][c] = valor; reservado[l][c] = 1 } }
  const localizador = (l: number, c: number) => {
    for (let i = -1; i <= 7; i++) for (let j = -1; j <= 7; j++) {
      const dentro = i >= 0 && i <= 6 && j >= 0 && j <= 6
      por1(l + i, c + j, dentro && (i === 0 || i === 6 || j === 0 || j === 6 || (i >= 2 && i <= 4 && j >= 2 && j <= 4)) ? 1 : 0)
    }
  }
  localizador(0, 0); localizador(0, n - 7); localizador(n - 7, 0)
  for (let i = 8; i < n - 8; i++) { por1(6, i, i % 2 === 0 ? 1 : 0); por1(i, 6, i % 2 === 0 ? 1 : 0) }
  for (const l of ALINHAMENTO[v]) for (const c of ALINHAMENTO[v]) {
    if ((l <= 8 && c <= 8) || (l <= 8 && c >= n - 9) || (l >= n - 9 && c <= 8)) continue
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++) por1(l + i, c + j, Math.max(Math.abs(i), Math.abs(j)) !== 1 ? 1 : 0)
  }
  por1(n - 8, 8, 1) // módulo sempre escuro
  for (let i = 0; i < 9; i++) { if (!reservado[8][i]) por1(8, i, 0); if (!reservado[i][8]) por1(i, 8, 0) }
  for (let i = 0; i < 8; i++) { if (!reservado[8][n - 1 - i]) por1(8, n - 1 - i, 0); if (!reservado[n - 1 - i][8]) por1(n - 1 - i, 8, 0) }

  // 4. o fluxo entra em ziguezague, de baixo para cima, de dois em dois
  let bit = 0, subindo = true
  const todos: number[] = []
  for (const b of final) for (let i = 7; i >= 0; i--) todos.push((b >> i) & 1)
  for (let c = n - 1; c > 0; c -= 2) {
    if (c === 6) c--
    for (let k = 0; k < n; k++) {
      const l = subindo ? n - 1 - k : k
      for (const cc of [c, c - 1]) if (!reservado[l][cc]) { m[l][cc] = todos[bit++] ?? 0 }
    }
    subindo = !subindo
  }

  // 5. a máscara de menor penalidade, com a informação de formato gravada junto
  let melhor: { matriz: Uint8Array[]; p: number } | null = null
  for (let k = 0; k < 8; k++) {
    const mm = m.map((l, i) => Uint8Array.from(l, (x, j) => (reservado[i][j] ? x : x ^ (MASCARAS[k](i, j) ? 1 : 0))))
    const f = formato(k)
    for (let i = 0; i < 15; i++) {
      const b = (f >> i) & 1
      // cópia junto do localizador do canto superior esquerdo
      if (i < 6) mm[8][i] = b
      else if (i === 6) mm[8][7] = b
      else if (i === 7) mm[8][8] = b
      else if (i === 8) mm[7][8] = b
      else mm[14 - i][8] = b
      // e a segunda cópia, repartida entre os outros dois cantos (o módulo sempre escuro fica fora dela)
      if (i < 7) mm[n - 1 - i][8] = b
      else mm[8][n - 15 + i] = b
    }
    const p = penalidade(mm, n)
    if (!melhor || p < melhor.p) melhor = { matriz: mm, p }
  }
  return { matriz: melhor!.matriz, tam: n }
}

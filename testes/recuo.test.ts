// Recuo automático dos parágrafos: a mesma primeira linha para todos, na tela e nos três formatos, sem mexer no manuscrito.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import JSZip from 'jszip'
import { abrirPagina, type Pagina } from './navegador.ts'
import { lerPdf } from './pdfLido.ts'
import type { Provas } from './naPagina.ts'

let pagina: Pagina
before(async () => { pagina = await abrirPagina() }, { timeout: 120000 })
after(async () => { await pagina?.fechar() })
const chamar = <K extends keyof Provas>(nome: K, ...args: Parameters<Provas[K]>) => pagina.chamar<Awaited<ReturnType<Provas[K]>>>(nome, ...args)
const perto = (a: number, b: number, o: string, tol = 0.03) => assert.ok(Math.abs(a - b) <= tol, `${o}: ${a} devia ser ${b}`)

const longo = 'E seguiu em frente, carregando a filha nos braços, sem olhar para trás nem uma vez, enquanto a chuva apagava as pegadas que os dois deixavam na estrada de terra batida.'
// como chega do Word: uns com recuo, outros sem, outros com Tab ou espaços
const MISTO = [
  '<p data-alinha="left" data-recuo="1.25" data-depois="8">— Obrigada, Rick — disse ela.</p>', '<p data-recuo="0">Phill nem diminuiu o passo.</p>', '<p>\tEle respondeu com um sorriso.</p>',
  '<p>     <strong>Cinco</strong> espaços à mão.</p>', `<p data-recuo="1.25">\t— Não. Esse fardo é meu. ${longo}</p>`, `<p data-recuo="0">${longo}</p>`,
].join('')
const AUTO = { corpoAuto: true }

test('parágrafos com e sem recuo à mão abrem todos com o recuo do livro, sem somar, e só na primeira linha', async () => {
  const v = await chamar('recuos', MISTO, AUTO)
  assert.equal(v.length, 6)
  for (const p of v) { perto(p.recuo, 1, p.t); for (const x of p.demais) perto(x, 0, 'linha seguinte de ' + p.t); assert.equal(p.alinha, 'justify'); assert.equal(p.antes, 0); assert.equal(p.depois, 0) }
  assert.ok(v[4].demais.length && v[5].demais.length, 'os longos ocupam mais de uma linha')
})

test('título, separador, linha vazia, verso, epígrafe e o que está centralizado não ganham recuo; a quebra manual fica', async () => {
  const html = '<p data-epigrafe="1">Citação.</p><p>Um.</p><h2>Parte</h2><p>Dois<br>na outra linha.</p><p></p><p>* * *</p><p>—</p><hr><p data-alinha="center">Meio</p><p data-verso="1">Verso</p><p data-recuo="2" data-alinha="right">Direita</p><p>— Três?</p>'
  const saiu = await chamar('naPagina', html, AUTO)
  assert.deepEqual([...saiu.matchAll(/<p[^>]*data-corpo="1"[^>]*>(.*?)<\/p>/g)].map(m => m[1]), ['Um.', 'Dois<br>na outra linha.', '— Três?'])
  const nu = (h: string) => h.replace(/ (style|data-(corpo|recuo|alinha|antes|depois))="[^"]*"/g, '')
  assert.equal(nu(saiu), nu(html))
  assert.equal(await chamar('naPagina', html, AUTO, true), html, 'página avulsa'); assert.equal(await chamar('naPagina', html, {}), html, 'desligado')
  const v = await chamar('recuos', html, AUTO); perto(v[1].recuo, 1, 'depois da epígrafe'); perto(v[3].recuo, 1, 'depois do subtítulo'); assert.deepEqual(v[3].demais, [0])
})

test('recuo, espaço, alinhamento e primeiro parágrafo seguem o que o autor escolhe', async () => {
  const v = await chamar('recuos', MISTO, { ...AUTO, corpoRecuo: 1.5, corpoEspaco: 6, corpoAlinha: 'left', corpoSemPrimeiro: true })
  perto(v[0].recuo, 0, 'o primeiro'); for (const p of v.slice(1)) perto(p.recuo, 1.5, p.t)
  for (const p of v) { assert.equal(p.alinha, 'left'); perto(p.depois, 6, 'espaço') }
  // só o primeiro do capítulo: depois de um subtítulo o recuo continua
  const w = await chamar('recuos', '<p>Um.</p><h2>Parte</h2><p>Dois.</p>', { ...AUTO, corpoSemPrimeiro: true }); perto(w[0].recuo, 0, 'um'); perto(w[2].recuo, 1, 'dois')
})

test('no editor, ligar e desligar muda na hora, desligar devolve a formatação de antes e nada é gravado', async () => {
  const v = await chamar('recuoNoEditor', MISTO)
  for (const x of v.ligado) perto(x, 1, 'ligado', 0.05)
  assert.ok(new Set(v.antes).size > 2, 'antes, cada um de um jeito'); assert.deepEqual(v.depois, v.antes); assert.equal(v.igual, true)
  perto((await chamar('recuoNoEditor', MISTO, true)).ligado[0], 0, 'primeiro sem recuo', 0.05)
})

const capitulos = [{ id: 'c1', titulo: 'Um', html: MISTO + '<p>* * *</p><h2>Parte</h2><p>Fim.</p>' }]
const livro = { capitulos, pagina: AUTO } as never
test('PDF: as primeiras linhas caem no recuo, e a continuação na página seguinte não', async () => {
  const muitos = Array.from({ length: 9 }, () => `<p data-recuo="0">${(longo + ' ').repeat(5)}</p>`).join('')
  for (const pg of [{ ...AUTO }, { ...AUTO, largura: 110, altura: 170 }]) {
    const r = await chamar('exportar', 'pdf', '', { capitulos: [{ id: 'c1', titulo: 'Um', html: muitos }], pagina: pg } as never)
    assert.deepEqual(r.erros, [])
    const folhas = (await lerPdf(r.arquivo)).filter(f => f.tracos.some(t => t.tipo === 'letra' && t.t === 'chuva'))
    let recuadas = 0, atravessa = 0
    for (const f of folhas) {
      const linhas = new Map<number, { x: number; t: string }>()
      for (const t of f.tracos) if (t.tipo === 'letra' && Math.abs(t.px - 11) < 0.1) { const y = Math.round(t.y); const l = linhas.get(y); if (!l || t.x < l.x) linhas.set(y, { x: t.x, t: t.t }) }
      const ls = [...linhas].sort((a, b) => b[0] - a[0]).map(l => l[1]), margem = Math.min(...ls.map(l => l.x))
      for (const l of ls) { const cm = (l.x - margem) / 72 * 2.54; if (cm > 0.1) { perto(cm, 1, l.t); assert.equal(l.t, 'E'); recuadas++ } }
      if (ls[0].x - margem < 3 && f !== folhas[0]) atravessa++
    }
    assert.equal(recuadas, 9, 'uma linha recuada por parágrafo'); assert.ok(folhas.length > 1 && atravessa > 0, 'algum parágrafo atravessa a página')
  }
})
test('Word: recuo de estilo em cada parágrafo, sem Tab nem espaços', async () => {
  const r = await chamar('exportar', 'docx', '', livro); assert.deepEqual(r.erros, [])
  const doc = await (await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64'))).file('word/document.xml')!.async('string')
  const ps = [...doc.matchAll(/<w:p>.*?<\/w:p>/gs)].map(m => m[0]), de = (t: string) => ps.find(p => p.includes(t))!
  for (const t of ['Obrigada', 'Phill', 'sorriso', 'Cinco', 'Esse fardo', 'Fim.']) { assert.match(de(t), /w:firstLine="567"/, t); assert.match(de(t), /<w:jc w:val="both"\/>/, t); assert.match(de(t), /w:before="0" w:after="0"/, t); assert.ok(!/<w:tab\/>|<w:t[^>]*>\s+\S/.test(de(t).split('</w:t>')[0]), t) }
  assert.ok(!/firstLine="567"/.test(de('* * *'))); assert.ok(!/firstLine="567"/.test(de('Parte')))
})
test('EPUB: recuo em estilo relativo à letra, e nada escrito em cada parágrafo', async () => {
  const r = await chamar('exportar', 'epub', '', livro); assert.deepEqual(r.erros, [])
  const zip = await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64')), css = await zip.file('OEBPS/estilo.css')!.async('string')
  const nome = Object.keys(zip.files).filter(f => /cap\d+\.xhtml$/.test(f)), cap = (await Promise.all(nome.map(f => zip.file(f)!.async('string')))).find(t => t.includes('Obrigada'))!
  assert.match(css, /p\.corpo[^{]*\{[^}]*text-indent:2\.577em;text-align:justify/); assert.ok(!/text-indent:[\d.]+cm/.test(css + cap))
  const ps = [...cap.matchAll(/<p[^>]*class="corpo"[^>]*>(.*?)<\/p>/gs)]
  assert.equal(ps.length, 7); for (const p of ps) { assert.ok(!/style=/.test(p[0].split('>')[0])); assert.ok(!/^\s/.test(p[1]), p[1]) }
})
test('EPUB: capitular, primeiro parágrafo e epígrafe convivem com o recuo automático', async () => {
  const r = await chamar('exportar', 'epub', '', { capitulos: [{ id: 'c1', titulo: 'Um', html: '<p data-epigrafe="1">Citação.</p><p>Era uma vez.</p><p>Dois.</p>' }], pagina: { ...AUTO, abertura: { capitular: 2 } } } as never)
  const zip = await JSZip.loadAsync(Buffer.from(r.arquivo, 'base64')), t = (await Promise.all(Object.keys(zip.files).filter(f => /cap\d+\.xhtml$/.test(f)).map(f => zip.file(f)!.async('string')))).join('')
  assert.match(t.replace(/ xmlns="[^"]*"/g, ""), /<p class="corpo abre"><span class="capitular">E<\/span>ra uma vez\.<\/p><p class="corpo">Dois\.<\/p>/)
})

test('livro novo e importado nascem com o recuo automático; o que já existia não muda', async () => {
  const v = await chamar('importado', MISTO)
  assert.equal(v.novo.corpoAuto, true); assert.equal(v.novo.corpoRecuo, 1); assert.equal(v.imp.corpoAuto, true); assert.equal(v.antigo.corpoAuto, false); assert.equal(v.antigo.recuo, 0.8)
  assert.equal(v.modo, 'novo'); assert.equal((v.naPagina.join('').match(/data-corpo="1" /g) ?? v.naPagina.join('').match(/data-corpo="1"/g))?.length, 6)
  assert.match(v.html.join(''), /data-recuo="1\.25"/, 'a formatação de origem continua guardada')
})
test('trocar de modelo guarda a escolha de ligado ou desligado e toma o recuo do modelo', async () => {
  const a = await chamar('modelo', AUTO, 'edital'); assert.equal(a.corpoAuto, true); assert.equal(a.corpoRecuo, 1.25)
  const b = await chamar('modelo', AUTO, 'naoficcao'); assert.equal(b.corpoRecuo, 0); assert.equal(b.corpoEspaco, 6)
  assert.equal((await chamar('modelo', {}, 'romance')).corpoAuto, false); assert.equal((await chamar('modelo', AUTO, 'poesia')).corpoRecuo, 1)
  assert.ok(!/data-corpo/.test(await chamar('naPagina', '<p>Verso</p>', { ...AUTO, versos: true })))
})

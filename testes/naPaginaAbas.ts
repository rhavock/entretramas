// Duas abas do mesmo navegador no mesmo livro: o que se escreve numa chega à outra, e a parada nunca grava por cima.
import { clear, get } from 'idb-keyval'
import type { Livro } from '../src/types'
import type { Aba } from './naAba'

const espera = (ms: number) => new Promise(r => setTimeout(r, ms))
const ate = async (o: string, f: () => unknown) => { for (const fim = Date.now() + 5000; !(await f());) { if (Date.now() > fim) throw new Error('Não aconteceu: ' + o); await espera(20) } }
const livro = (id = 'livro1'): Livro => ({ id, titulo: 'Prova', autor: '', genero: '', cor: '#7a2e3b', meta: 0, criadoEm: 1, atualizadoEm: 1, fichas: [], cenas: [], relacoes: [], imagens: [], capitulos: ['c1', 'c2'].map(c => ({ id: c, titulo: c, html: `<p>${c} antigo</p>` })) })

/** A nuvem, de mentira: a mesma regra de revisões do serviço. */
function nuvem() {
  const livros = new Map<string, { rev: number; iv: string; dados: string }>(), envios = new Map<string, string>()
  const chave = btoa('0123456789abcdef0123456789abcdef')
  return {
    livros, chave,
    responder(rota: string, c: any): unknown {
      if (rota === 'abrir') return { chave, sal: 'servico:1' }
      if (rota === 'estado') return { chave: { sal: 'servico:1' }, livros: [...livros].map(([id, l]) => ({ id, rev: l.rev, partes: 1, iv: l.iv, apagado: false })), arquivos: [] }
      if (rota === 'enviar') { envios.set(c.envio, c.dados); return { ok: true } }
      if (rota === 'concluir') { const rev = livros.get(c.id)?.rev ?? 0; if (rev !== c.base) return { ok: false, rev }; livros.set(c.id, { rev: rev + 1, iv: c.iv, dados: envios.get(c.envio)! }); return { ok: true, rev: rev + 1 } }
      if (rota === 'baixar') return { dados: livros.get(c.id)!.dados }
      return { ok: true }
    },
  }
}
async function montar(quantas: number, o: { surda?: boolean; nuvem?: ReturnType<typeof nuvem> } = {}) {
  await clear()
  const quadros: HTMLIFrameElement[] = []
  const abrir = async () => {
    const q = document.createElement('iframe')
    q.src = 'aba.html' + (o.surda ? '?surda' : ''); document.body.append(q); quadros.push(q)
    await ate('a aba abrir', () => (q.contentWindow as unknown as { aba?: Aba })?.aba)
    const w = q.contentWindow as unknown as Window & { aba: Aba }
    if (o.nuvem) w.fetch = (async (u: string, i: RequestInit) => { await espera(5 + Math.random() * 25); const r = o.nuvem!.responder(String(u).split('/').pop()!, JSON.parse(String(i.body))); return new Response(JSON.stringify(r), { status: 200 }) }) as typeof fetch
    await w.aba.useApp.getState().iniciar()
    return w.aba
  }
  const a = await abrir()
  a.useApp.getState().inserirLivro(livro())
  if (o.nuvem) { a.useApp.getState().setSub(s => ({ ...s, conta: { sessao: 's', email: 'a@teste.local', nome: 'a', convidado: false } })); a.useApp.setState({ donoLocal: 'a@teste.local' }) }
  await a.salvarJa()
  const abas = [a]
  while (abas.length < quantas) abas.push(await abrir())
  return { abas, abrir, fim: () => quadros.forEach(q => q.remove()) }
}
const escrever = (a: Aba, c: string, t: string) => a.useApp.getState().editarLivro('livro1', l => { l.capitulos.find(x => x.id === c)!.html = `<p>${t}</p>` })
const textos = (a: Aba) => a.useApp.getState().livros.find(l => l.id === 'livro1')?.capitulos.map(c => c.html.replace(/<[^>]+>/g, '')) ?? []
const guardado = async () => ((await get('entretramas:estado')) as { livros: Livro[] }).livros.find(l => l.id === 'livro1')!.capitulos.map(c => c.html.replace(/<[^>]+>/g, ''))

export const provasAbas = {
  /** escreve numa, a outra recebe; cada uma num capítulo, e os dois textos ficam. `surda`: a aba não recebe o aviso da outra. */
  async abasJuntas(surda: boolean) {
    const { abas: [a, b], abrir, fim } = await montar(2, { surda })
    escrever(a, 'c1', 'novo de a'); await a.salvarJa()
    if (!surda) await ate('a outra aba receber', () => textos(b)[0] === 'novo de a')
    const trocas = { ...b.useApp.getState().trocas }
    escrever(b, 'c2', 'novo de b'); await b.salvarJa(); await a.salvarJa()
    const v = { a: textos(a), b: textos(b), guardado: await guardado(), trocas, recarregada: textos(await abrir()) }
    // sossegadas, as abas param de gravar: uma não fica respondendo à outra
    await espera(600)
    const antes = await get('entretramas:vez'); await espera(700)
    const r = { ...v, parou: antes === await get('entretramas:vez') }
    fim(); return r
  },
  /** o que ainda esperava a pausa da digitação não some quando chega o texto da outra aba */
  async abasDigitando() {
    const { abas: [a, b], fim } = await montar(2)
    const solta = () => { b.descargas.delete(solta); escrever(b, 'c2', 'digitando em b') }
    b.descargas.add(solta)
    escrever(a, 'c1', 'novo de a'); await a.salvarJa()
    await ate('as duas ficarem iguais', () => textos(a).join() === 'novo de a,digitando em b' && textos(b).join() === textos(a).join())
    const r = { trocas: b.useApp.getState().trocas, guardado: await guardado() }
    fim(); return r
  },
  /** o mesmo capítulo nas duas: vale o mais recente, e o outro vai para o histórico */
  async abasMesmoCapitulo() {
    const { abas: [a, b], fim } = await montar(2, { surda: true })
    escrever(a, 'c1', 'texto de a'); await a.salvarJa(); await espera(15)
    escrever(b, 'c1', 'texto de b'); await b.salvarJa(); await a.salvarJa(); await espera(100)
    const hist = ((await get('hist:livro1')) as { html: string }[]).map(v => v.html)
    const r = { a: textos(a)[0], b: textos(b)[0], noHistorico: hist.includes('<p>texto de a</p>') }
    fim(); return r
  },
  /** livro criado, excluído e restaurado numa aba */
  async abasEstante() {
    const { abas: [a, b], fim } = await montar(2, { surda: true })
    const ids = (x: Aba) => x.useApp.getState().livros.map(l => l.id).join(), lix = (x: Aba) => x.useApp.getState().lixeira.map(l => l.livro.id).join()
    const r: string[][] = [], passo = async () => { await a.salvarJa(); await b.salvarJa(); await a.salvarJa(); r.push([ids(a), ids(b), lix(a), lix(b)]) }
    a.useApp.getState().inserirLivro(livro('livro2')); await passo()
    a.useApp.getState().excluirLivro('livro1'); await passo()
    b.useApp.getState().restaurarLivro('livro1'); await passo()
    fim(); return r
  },
  /** com a nuvem: as duas abas sincronizam ao mesmo tempo, muitas vezes, e o texto novo nunca volta ao antigo */
  async abasNuvem() {
    const n = nuvem(), { abas: [a, b], fim } = await montar(2, { nuvem: n })
    await a.prepararSinc(); await b.prepararSinc(); await a.sincronizar()
    let voltou = 0
    for (let i = 0; i < 12; i++) {
      escrever(a, 'c1', 'versão ' + i)
      const s = [b.sincronizar(), a.sincronizar()]
      b.useApp.getState().anotarLugar('livro1', { cap: 'c1', n: 0, pos: i, em: Date.now() })
      await Promise.all(s); await Promise.all([a.sincronizar(), b.sincronizar()])
      if (textos(a)[0] !== 'versão ' + i) voltou++
    }
    await a.salvarJa(); await b.salvarJa(); await a.sincronizar()
    const r = { voltou, a: textos(a)[0], b: textos(b)[0], guardado: (await guardado())[0] }
    fim(); return r
  },
  /** o texto que veio da nuvem já está gravado quando a rodada termina: recarregar nesse instante não traz o antigo de volta */
  async nuvemGravada() {
    const n = nuvem(), um = await montar(1, { nuvem: n })
    await um.abas[0].prepararSinc(); await um.abas[0].sincronizar()
    const antiga = await get('entretramas:estado'), sinc = await get('entretramas:sinc:a@teste.local')
    escrever(um.abas[0], 'c1', 'do outro aparelho'); await um.abas[0].sincronizar(); um.fim()
    // este aparelho ficou como estava antes daquela mudança
    const dois = await montar(1, { nuvem: n })
    dois.fim()
    const { setMany, del } = await import('idb-keyval')
    await setMany([['entretramas:estado', antiga], ['entretramas:sinc:a@teste.local', sinc]]); await del('entretramas:vez')
    const x = await dois.abrir()
    const antes = textos(x)[0]
    await x.sincronizar()
    const r = { antes, depois: textos(x)[0], guardado: (await guardado())[0] }
    dois.fim(); return r
  },
}

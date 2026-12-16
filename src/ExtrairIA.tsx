import { useEffect, useRef, useState } from 'react'
import { ValidarAposUniverso } from './Conquistas'
import type { Livro } from './types'
import { palavrasLivro, useApp } from './store'
import { aplicar, camposDaIA, extrairLocal, extrairNuvem, modelosLocais, strellaPronta, type Extracao } from './extracao'
import { varrer } from './varredura'
import { Modal, Progresso } from './ui'

type Motor = 'nuvem' | 'local' | 'varredura'
type Campos = Record<string, { rotulo: string; valor: string }[]>
interface Feito { resumo: ReturnType<typeof aplicar>; ex: Extracao; motor: Motor; aviso: string }

// "Montar universo": lê o manuscrito, extrai personagens, lugares, objetos, relações e cenas e grava no livro.
// Com a Strella (IA) disponível e autorizada, a leitura é feita por ela; a varredura embutida completa as contagens
// e é o plano B, que roda aqui mesmo e nunca fica indisponível.
export default function ExtrairIA({ livro, onClose }: { livro: Livro; onClose(): void }) {
  const { editarLivro, config, setConfig } = useApp()
  const [autorizo, setAutorizo] = useState(false)
  const [progresso, setProgresso] = useState('')
  const [andamento, setAndamento] = useState<{ rotulo: string; fracao?: number; passo?: number; estimativa: number }>({ rotulo: 'Abrindo…', estimativa: 5 })
  const [ocupado, setOcupado] = useState(false)
  const [feito, setFeito] = useState<Feito | null>(null)
  const [nuvem, setNuvem] = useState<boolean | null>(null)
  const [modelos, setModelos] = useState<string[]>([])
  const n = palavrasLivro(livro)
  const partiu = useRef(false)
  const aberto = useRef(true)
  const atual = () => useApp.getState().livros.find(l => l.id === livro.id) ?? livro

  useEffect(() => {
    aberto.current = true
    void strellaPronta().then(ok => {
      if (!aberto.current) return
      setNuvem(ok)
      if (!ok) modelosLocais().then(setModelos).catch(() => {})
      // ao abrir já lê e grava: com a IA autorizada, por ela; sem IA, pela varredura. Só para na primeira vez, para pedir a autorização.
      if (partiu.current || n === 0 || (ok && !config.iaAutorizada)) return
      partiu.current = true
      void rodar(ok ? 'nuvem' : 'varredura')
    })
    return () => { aberto.current = false }
  }, [])

  function gravar(ex: Extracao, campos: Campos, motor: Motor, aviso = '', antes?: (l: Livro) => void) {
    if (!aberto.current) return // janela fechada no meio da leitura: não grava pelas costas
    const sel = { personagens: ex.personagens.map(() => true), lugares: ex.lugares.map(() => true), objetos: ex.objetos.map(() => true), relacoes: true, cenas: true }
    let resumo: ReturnType<typeof aplicar> | null = null
    editarLivro(livro.id, l => { antes?.(l); resumo = aplicar(l, ex, sel, campos) })
    if (resumo) setFeito({ resumo, ex, motor, aviso })
  }
  /** A IA dá o conteúdo; a varredura acrescenta o que é contagem (onde aparece, quantas menções, com quem). */
  function gravarIA(ex: Extracao, motor: Motor, aviso = '') {
    const campos = camposDaIA(ex), contagens = varrer(atual()).campos
    for (const [k, lista] of Object.entries(contagens)) if (campos[k]) campos[k] = [...campos[k], ...lista.filter(c => !campos[k].some(x => x.rotulo === c.rotulo))]
    // o que a varredura tinha deduzido sozinha (ex.: Tipo = "Cidade") cede lugar ao que a IA leu; o que o autor escreveu fica
    gravar(ex, campos, motor, aviso, l => {
      for (const f of l.fichas) {
        const maquina = contagens[f.tipo + '|' + f.nome], ia = campos[f.tipo + '|' + f.nome]
        if (!maquina || !ia) continue
        for (const c of f.campos) if (maquina.some(m => m.rotulo === c.rotulo && m.valor === c.valor) && ia.some(x => x.rotulo === c.rotulo && x.valor !== c.valor && !maquina.includes(x))) c.valor = ''
      }
    })
  }

  async function rodar(motor: Motor) {
    setOcupado(true)
    setFeito(null)
    setProgresso('')
    let aviso = ''
    try {
      if (motor === 'nuvem') {
        setConfig({ iaAutorizada: true })
        setProgresso('A Strella está lendo o livro inteiro; costuma levar de um a três minutos.')
        // a leitura é um pedido só, sem andamento informado: a estimativa cresce com o tamanho do livro
        setAndamento({ rotulo: 'A Strella está lendo o livro inteiro', estimativa: Math.round(Math.max(30, Math.min(180, 30 + n / 500))) })
        const lido = await extrairNuvem(atual())
        // o livro grande é lido em trechos ao mesmo tempo; se algum não voltou, o resto entra assim mesmo
        const faltou = lido.trechos && lido.trechos.lidos < lido.trechos.total ? lido.trechos.total - lido.trechos.lidos : 0
        return gravarIA(lido, 'nuvem', faltou ? `${faltou === 1 ? 'Um trecho do livro não foi lido' : `${faltou} trechos do livro não foram lidos`} (o serviço de IA estava ocupado). O que veio dos outros trechos já está aqui; ler de novo completa o que faltou.` : '')
      }
      if (motor === 'local') {
        const modelo = modelos.includes(config.iaModelo) ? config.iaModelo : modelos[0]
        if (modelo !== config.iaModelo) setConfig({ iaModelo: modelo })
        return gravarIA(await extrairLocal(atual(), modelo, (f, t) => { setProgresso(`Trecho ${Math.min(f + 1, t)} de ${t}.`); setAndamento({ rotulo: `Lendo o trecho ${Math.min(f + 1, t)} de ${t}`, fracao: f / t, passo: 1 / t, estimativa: 60 }) }), 'local')
      }
    } catch (e) {
      aviso = `A leitura com IA não terminou: ${(e as Error).message} O universo foi montado pela varredura do texto; tente a Strella de novo quando quiser.`
    } finally {
      if (motor !== 'varredura') setOcupado(false)
    }
    setOcupado(true)
    setProgresso('Varrendo o texto…')
    setAndamento({ rotulo: 'Varrendo o texto neste aparelho', estimativa: 4 })
    await new Promise(r => setTimeout(r, 30)) // deixa a tela mostrar o andamento antes da varredura
    try { const v = varrer(atual()); gravar(v, v.campos, 'varredura', aviso) } finally { setOcupado(false) }
  }

  const nomes = (lista: { nome: string }[]) => lista.slice(0, 40).map(x => x.nome).join(', ') + (lista.length > 40 ? '…' : '')

  return (
    <Modal titulo="Montar o universo" onClose={onClose}>
      {feito && !ocupado ? (
        <>
          <p><strong>{feito.resumo.fichas + feito.resumo.completadas + feito.resumo.relacoes + feito.resumo.cenas === 0 ? 'Nada novo para acrescentar ao universo.' : <>Universo montado e salvo{feito.motor !== 'varredura' && ' pela Strella'}.</>}</strong> {feito.resumo.fichas} {feito.resumo.fichas === 1 ? 'ficha criada' : 'fichas criadas'}, {feito.resumo.completadas} {feito.resumo.completadas === 1 ? 'ficha existente completada' : 'fichas existentes completadas'}, {feito.resumo.relacoes} {feito.resumo.relacoes === 1 ? 'vínculo sugerido no Painel' : 'vínculos sugeridos no Painel'} e {feito.resumo.cenas} {feito.resumo.cenas === 1 ? 'cena' : 'cenas'} no enredo.{feito.resumo.juntadas > 0 && ` ${feito.resumo.juntadas} ${feito.resumo.juntadas === 1 ? 'ficha repetida foi juntada' : 'fichas repetidas foram juntadas'} a outra.`}</p>
          {feito.aviso && <div className="aviso">{feito.aviso}</div>}
          {feito.motor === 'nuvem' && <ValidarAposUniverso livro={atual()} />}
          {feito.ex.personagens.length > 0 && <p className="dica"><strong>Personagens ({feito.ex.personagens.length}):</strong> {nomes(feito.ex.personagens)}</p>}
          {feito.ex.lugares.length > 0 && <p className="dica"><strong>Lugares ({feito.ex.lugares.length}):</strong> {nomes(feito.ex.lugares)}</p>}
          {feito.ex.objetos.length > 0 && <p className="dica"><strong>Objetos ({feito.ex.objetos.length}):</strong> {nomes(feito.ex.objetos)}</p>}
          {!feito.ex.personagens.length && !feito.ex.lugares.length && <div className="aviso">Não foram encontrados nomes de personagens ou lugares neste texto.</div>}
          <p className="dica">
            {feito.motor === 'varredura'
              ? 'A varredura lê o texto neste aparelho, sem enviar nada para fora: reconhece nomes próprios, monta a ficha técnica de cada um (onde aparece, com quem, ocupação, tipo) e só grava características físicas que o texto afirma, com a citação. '
              : 'A Strella escreveu descrições, papéis, personalidade e a ficha técnica de cada item a partir do texto; características físicas vêm com a citação do manuscrito. '}
            O que o manuscrito não diz fica marcado como “falta preencher” na ficha. Nada do que você já tinha escrito foi substituído. Os vínculos entram no Painel como sugestões: você aceita, corrige ou rejeita cada um, e o que já estava no quadro não muda.
          </p>
          <div className="rodape">
            {feito.motor !== 'varredura' && <button onClick={() => rodar('varredura')} title="Procura no texto nomes que a leitura por IA tenha deixado de fora. Roda neste aparelho, sem enviar nada.">Varrer o texto também</button>}
            {feito.motor === 'varredura' && nuvem && <button onClick={() => rodar('nuvem')}>Ler de novo com a Strella</button>}
            {feito.motor === 'varredura' && !nuvem && modelos.length > 0 && <button onClick={() => rodar('local')} title="Leitura capítulo por capítulo com a IA instalada neste computador. Pode levar vários minutos.">Aprofundar com a IA deste computador</button>}
            <button className="primario" onClick={onClose}>Concluir</button>
          </div>
        </>
      ) : n === 0 ? (
        <>
          <div className="aviso">Este livro ainda não tem texto para ler.</div>
          <div className="rodape"><button className="primario" onClick={onClose}>Fechar</button></div>
        </>
      ) : ocupado || nuvem === null ? (
        <>
          <p>Lendo o manuscrito ({n.toLocaleString('pt-BR')} palavras).</p>
          {ocupado ? <Progresso key={andamento.rotulo.replace(/\d+/g, '')} {...andamento} /> : <p className="dica">Verificando se a Strella está disponível…</p>}
          <p className="dica">As fichas são gravadas no livro assim que a leitura termina. Fechar esta janela interrompe a leitura.</p>
          <div className="rodape"><button onClick={onClose}>Interromper</button></div>
        </>
      ) : (
        <>
          <p>A Strella lê o manuscrito, extrai <strong>personagens</strong>, <strong>lugares</strong>, <strong>objetos</strong>, <strong>relações</strong> e <strong>cenas</strong>, preenche a ficha técnica de cada um e grava tudo no livro. Nada do que você já escreveu nas fichas é substituído.</p>
          <label className="check autorizacao">
            <input type="checkbox" checked={autorizo} onChange={e => setAutorizo(e.target.checked)} />
            <span>Autorizo o envio do texto deste livro ({n.toLocaleString('pt-BR')} palavras) ao serviço de IA da Strella (Google Gemini), somente para montar estas fichas. Não vou perguntar de novo.</span>
          </label>
          <div className="rodape">
            <button onClick={() => rodar('varredura')}>Varrer sem enviar o texto</button>
            <button className="primario" disabled={!autorizo} onClick={() => rodar('nuvem')}>Montar com a Strella</button>
          </div>
        </>
      )}
    </Modal>
  )
}

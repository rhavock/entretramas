import { useEffect, useRef, useState } from 'react'
import type { Livro } from './types'
import { palavrasLivro, useApp } from './store'
import { aplicar, extrairLocal, extrairNuvem, modelosLocais, STRELLA, type Extracao } from './extracao'
import { varrer } from './varredura'
import { Modal } from './ui'

type Motor = 'nuvem' | 'local' | 'varredura'
interface Feito { resumo: ReturnType<typeof aplicar>; ex: Extracao; motor: Motor; aviso: string }

// "Montar universo": varre o manuscrito, extrai personagens, lugares, objetos, relações e cenas e grava no livro.
// Usa o serviço da Strella quando existe (com autorização), a IA deste computador quando há uma, e,
// na falta das duas, a varredura embutida — que roda aqui mesmo e nunca fica indisponível.
export default function ExtrairIA({ livro, onClose }: { livro: Livro; onClose(): void }) {
  const { editarLivro, config, setConfig } = useApp()
  const [autorizo, setAutorizo] = useState(false)
  const [progresso, setProgresso] = useState('')
  const [ocupado, setOcupado] = useState(false)
  const [feito, setFeito] = useState<Feito | null>(null)
  const n = palavrasLivro(livro)
  const perguntar = !!STRELLA && !config.iaAutorizada
  const partiu = useRef(false)

  const aberto = useRef(true)
  const [modelos, setModelos] = useState<string[]>([])
  useEffect(() => {
    aberto.current = true
    if (!STRELLA) modelosLocais().then(setModelos).catch(() => {})
    return () => { aberto.current = false }
  }, [])

  function gravar(ex: Extracao & { campos?: Record<string, { rotulo: string; valor: string }[]> }, motor: Motor, aviso = '') {
    if (!aberto.current) return // janela fechada no meio da leitura: não grava pelas costas
    const sel = { personagens: ex.personagens.map(() => true), lugares: ex.lugares.map(() => true), objetos: ex.objetos.map(() => true), relacoes: true, cenas: true }
    let resumo: ReturnType<typeof aplicar> | null = null
    editarLivro(livro.id, l => { resumo = aplicar(l, ex, sel, ex.campos) })
    if (resumo) setFeito({ resumo, ex, motor, aviso })
  }

  async function rodar(motor: Motor) {
    setOcupado(true)
    setFeito(null)
    setProgresso('')
    let aviso = ''
    try {
      if (motor === 'nuvem') {
        setConfig({ iaAutorizada: true })
        return gravar(await extrairNuvem(livro, c => setProgresso(`${c.toLocaleString('pt-BR')} caracteres de fichas escritos.`)), 'nuvem')
      }
      if (motor === 'local') {
        const modelo = modelos.includes(config.iaModelo) ? config.iaModelo : modelos[0]
        if (modelo !== config.iaModelo) setConfig({ iaModelo: modelo })
        return gravar(await extrairLocal(livro, modelo, (f, t) => setProgresso(`Trecho ${Math.min(f + 1, t)} de ${t}.`)), 'local')
      }
    } catch (e) {
      aviso = `A análise com IA não terminou (${(e as Error).message}). O universo foi montado pela varredura do texto.`
    } finally {
      if (motor !== 'varredura') setOcupado(false)
    }
    setOcupado(true)
    setProgresso('Varrendo o texto…')
    await new Promise(r => setTimeout(r, 30)) // deixa a tela mostrar o andamento antes da varredura
    try { gravar(varrer(useApp.getState().livros.find(l => l.id === livro.id) ?? livro), 'varredura', aviso) } finally { setOcupado(false) }
  }

  // ao abrir já varre e grava; com o serviço da Strella autorizado, a leitura é feita por ele
  useEffect(() => {
    if (partiu.current || perguntar || n === 0) return
    partiu.current = true
    void rodar(STRELLA ? 'nuvem' : 'varredura')
  }, [])

  const nomes = (lista: { nome: string }[]) => lista.slice(0, 40).map(x => x.nome).join(', ') + (lista.length > 40 ? '…' : '')

  return (
    <Modal titulo="Montar o universo" onClose={onClose}>
      {feito && !ocupado ? (
        <>
          <p><strong>Universo montado e salvo.</strong> {feito.resumo.fichas} {feito.resumo.fichas === 1 ? 'ficha criada' : 'fichas criadas'}, {feito.resumo.completadas} {feito.resumo.completadas === 1 ? 'ficha existente completada' : 'fichas existentes completadas'}, {feito.resumo.relacoes} {feito.resumo.relacoes === 1 ? 'relação' : 'relações'} e {feito.resumo.cenas} {feito.resumo.cenas === 1 ? 'cena' : 'cenas'} no enredo.</p>
          {feito.aviso && <div className="aviso">{feito.aviso}</div>}
          {feito.ex.personagens.length > 0 && <p className="dica"><strong>Personagens ({feito.ex.personagens.length}):</strong> {nomes(feito.ex.personagens)}</p>}
          {feito.ex.lugares.length > 0 && <p className="dica"><strong>Lugares ({feito.ex.lugares.length}):</strong> {nomes(feito.ex.lugares)}</p>}
          {feito.ex.objetos.length > 0 && <p className="dica"><strong>Objetos ({feito.ex.objetos.length}):</strong> {nomes(feito.ex.objetos)}</p>}
          {!feito.ex.personagens.length && !feito.ex.lugares.length && <div className="aviso">A varredura não encontrou nomes de personagens ou lugares neste texto.</div>}
          <p className="dica">
            {feito.motor === 'varredura'
              ? 'A varredura lê o texto neste aparelho, sem enviar nada para fora: reconhece nomes próprios, monta a ficha técnica de cada um (onde aparece, com quem, ocupação, tipo) e só grava características físicas que o texto afirma, com a citação. O que o manuscrito não diz fica marcado como “falta preencher” na ficha, com sugestão do que completar. Pode trazer um nome a mais ou deixar passar algum — confira nas abas Universo e Enredo. '
              : 'Confira o resultado nas abas Universo e Enredo. '}
            Nada do que você já tinha escrito nas fichas foi substituído.
          </p>
          <div className="rodape">
            {feito.motor === 'varredura' && !ocupado && modelos.length > 0 && <button onClick={() => rodar('local')} title="Leitura capítulo por capítulo com a IA instalada neste computador. Pode levar vários minutos.">Aprofundar com a IA deste computador</button>}
            <button className="primario" onClick={onClose}>Concluir</button>
          </div>
        </>
      ) : n === 0 ? (
        <>
          <div className="aviso">Este livro ainda não tem texto para varrer.</div>
          <div className="rodape"><button className="primario" onClick={onClose}>Fechar</button></div>
        </>
      ) : ocupado ? (
        <>
          <p>Lendo o manuscrito ({n.toLocaleString('pt-BR')} palavras)… {progresso}</p>
          <p className="dica">As fichas são gravadas no livro assim que a leitura termina. Fechar esta janela interrompe a leitura.</p>
          <div className="rodape"><button onClick={onClose}>Interromper</button></div>
        </>
      ) : (
        <>
          <p>A Strella lê o manuscrito, extrai <strong>personagens</strong>, <strong>lugares</strong>, <strong>objetos</strong>, <strong>relações</strong> e <strong>cenas</strong> e grava tudo no livro. Nada do que você já escreveu nas fichas é substituído.</p>
          <label className="check autorizacao">
            <input type="checkbox" checked={autorizo} onChange={e => setAutorizo(e.target.checked)} />
            <span>Autorizo o envio do texto deste livro ({n.toLocaleString('pt-BR')} palavras) ao serviço de IA da Strella, somente para montar estas fichas. Não vou perguntar de novo.</span>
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

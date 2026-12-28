// O painel dos efeitos de texto (US03): curva, espaço entre letras e giro, com a letra do elemento inteiro ao lado.
// Tudo o que ele muda é atributo do elemento ou marca do texto dele; nenhum outro parágrafo é tocado (RN01, RN07).
import { useEffect, useState } from 'react'
import type { Editor } from '@tiptap/core'
import { alinharCaixa, caberNaCurva, caixaAtual, duplicarCaixa, escreverNaCaixa, letraDe, mudarCaixa, mudarLetra, restaurarTexto } from './efeitosTexto'
import { CORPOS, familia, FONTES, nomeFonte } from './pagina'
import { aceitaCurva } from './textoCurvo'
import type { Pagina } from './types'

const num = (v: number) => String(v).replace('.', ',')

export default function PainelEfeitos({ editor, pg, aoMudar }: { editor: Editor; pg: Pagina; /** o painel relê o elemento depois de cada gesto */ aoMudar(): void }) {
  // o desenho é refeito logo depois da transação; o painel pergunta a ele se o texto coube
  const [estado, setEstado] = useState({ uso: 0, aceita: true, fora: false })
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      const c = editor.isDestroyed ? null : caixaAtual(editor.state), dom = c && (editor.view.nodeDOM(c.pos) as HTMLElement | null)
      if (!dom) return
      const folha = dom.closest<HTMLElement>('.folha:not(.corrida)')?.getBoundingClientRect(), r = (dom.classList.contains('curvada') ? dom.querySelector('.cx-curva') ?? dom : dom).getBoundingClientRect()
      const novo = { uso: Number(dom.dataset.uso) || 0, aceita: aceitaCurva(dom), fora: !!folha && (r.left < folha.left - 1 || r.right > folha.right + 1) }
      setEstado(e => (e.uso === novo.uso && e.aceita === novo.aceita && e.fora === novo.fora ? e : novo))
    })
    return () => cancelAnimationFrame(id)
  })
  const c = caixaAtual(editor.state)
  if (!c) return null
  const at = c.no.attrs, curva: number = at.curva ?? 0, l = letraDe(c.no)
  const fazer = (f: () => void) => { f(); aoMudar() }
  const mudar = (m: Record<string, unknown>) => fazer(() => mudarCaixa(editor, m))
  const fonte = nomeFonte(l.fontFamily), corpo = l.fontSize ? parseFloat(l.fontSize) : null
  const fontes = fonte && !FONTES.includes(fonte) ? [...FONTES, fonte] : FONTES
  const corpos = corpo && !CORPOS.includes(corpo) ? [...CORPOS, corpo].sort((a, b) => a - b) : CORPOS
  const intenso = Math.abs(curva) || 40

  return (
    <div className="prop-grupo efeitos-texto">
      <h3>Efeitos de texto</h3>
      <div className="prop-botoes efeitos-arcos" role="group" aria-label="Formato da linha do texto">
        <button className={curva > 0 ? 'ativo' : ''} aria-pressed={curva > 0} disabled={!estado.aceita} title="O texto sobe no meio" onClick={() => mudar({ curva: intenso })}><b aria-hidden="true">⌒</b>Arco superior</button>
        <button className={!curva ? 'ativo' : ''} aria-pressed={!curva} title="O texto segue em linha reta" onClick={() => mudar({ curva: null })}><b aria-hidden="true">―</b>Linear</button>
        <button className={curva < 0 ? 'ativo' : ''} aria-pressed={curva < 0} disabled={!estado.aceita} title="O texto desce no meio" onClick={() => mudar({ curva: -intenso })}><b aria-hidden="true">⌣</b>Arco inferior</button>
      </div>
      {!estado.aceita && <p className="dica">Este elemento tem uma imagem, uma lista, uma nota ou uma tabela dentro, e isso não acompanha uma curva. Com só texto dentro dele, os arcos ficam disponíveis.</p>}
      <label className="prop-faixa" title="100% é meia-volta. À esquerda do zero o arco desce; à direita, sobe.">
        <span className="prop-rotulo">Curvatura</span>
        <input type="range" min={-100} max={100} step={1} value={curva} disabled={!estado.aceita} onChange={e => mudar({ curva: Number(e.target.value) || null })} />
        <output>{curva}%</output>
      </label>
      <label className="prop-faixa" title="A distância entre as letras, em pontos. As letras não mudam de forma.">
        <span className="prop-rotulo">Entre letras</span>
        <input type="range" min={-3} max={20} step={0.25} value={at.espaco ?? 0} onChange={e => mudar({ espaco: Number(e.target.value) || null })} />
        <output>{num(at.espaco ?? 0)} pt</output>
      </label>
      <label className="prop-faixa" title="Gira o elemento inteiro. Também dá para girar pela alça redonda acima dele.">
        <span className="prop-rotulo">Rotação</span>
        <input type="range" min={-180} max={180} step={1} value={at.giro ?? 0} onChange={e => mudar({ giro: Number(e.target.value) || null })} />
        <output>{at.giro ?? 0}°</output>
      </label>

      {estado.uso > 1.005 && (
        <div className="aviso-contraste" role="alert">
          O texto é {Math.max(1, Math.round((estado.uso - 1) * 100))}% maior do que a curva comporta. Diminua a letra ou o espaço entre elas, ou alargue o elemento.
          <button onClick={() => fazer(() => caberNaCurva(editor, pg.tamanho))}>Diminuir a letra até caber</button>
        </div>
      )}
      {estado.fora && <p className="aviso-contraste" role="status">Parte deste texto está fora da folha, e seria cortada na impressão.</p>}

      <div className="grade">
        <label>Fonte
          <select value={fonte} onChange={e => fazer(() => mudarLetra(editor, { fontFamily: e.target.value ? familia(e.target.value) : null }))}>
            <option value="">Padrão ({pg.fonte})</option>
            {fontes.map(f => <option key={f} value={f}>{f}</option>)}
          </select>
        </label>
        <label>Tamanho (pt)
          <select value={corpo ?? ''} onChange={e => fazer(() => mudarLetra(editor, { fontSize: e.target.value ? e.target.value + 'pt' : null }))}>
            <option value="">{num(pg.tamanho)}</option>
            {corpos.map(x => <option key={x} value={x}>{num(x)}</option>)}
          </select>
        </label>
      </div>
      <div className="prop-botoes">
        <button className={l.bold ? 'ativo' : ''} aria-pressed={l.bold} aria-label="Negrito" title="Negrito no texto inteiro" onClick={() => fazer(() => mudarLetra(editor, { bold: !l.bold }))}><b>N</b></button>
        <button className={l.italic ? 'ativo' : ''} aria-pressed={l.italic} aria-label="Itálico" title="Itálico no texto inteiro" onClick={() => fazer(() => mudarLetra(editor, { italic: !l.italic }))}><i>I</i></button>
        {([[null, 'Aa', 'Como foi escrito'], ['maiusculas', 'AA', 'Tudo em maiúsculas'], ['minusculas', 'aa', 'Tudo em minúsculas']] as const).map(([v, nome, t]) => (
          <button key={nome} className={(at.letras ?? null) === v ? 'ativo' : ''} aria-pressed={(at.letras ?? null) === v} aria-label={t} title={t + '. O que está escrito não muda.'} onClick={() => mudar({ letras: v })}>{nome}</button>
        ))}
      </div>
      <div className="cor-linha">
        <input type="color" value={/^#[0-9a-f]{6}$/i.test(l.color ?? '') ? l.color! : '#1d1814'} aria-label="Cor do texto" onChange={e => fazer(() => mudarLetra(editor, { color: e.target.value }))} />
        <span className="dica">Cor do texto</span>
        {l.color && <button onClick={() => fazer(() => mudarLetra(editor, { color: null }))} title="Volta à cor de texto da página">Cor da página</button>}
      </div>
      <div className="prop-botoes" role="group" aria-label={curva ? 'Lugar do texto ao longo da curva' : 'Alinhamento do texto'}>
        {([['left', 'Início'], ['center', 'Meio'], ['right', 'Fim']] as const).map(([v, nome]) => (
          <button key={v} className={l.alinha === v || (v === 'center' && !!curva && (!l.alinha || l.alinha === 'justify')) ? 'ativo' : ''} title={curva ? 'Lugar do texto ao longo da curva' : 'Alinhamento do texto'} onClick={() => fazer(() => alinharCaixa(editor, v))}>{nome}</button>
        ))}
      </div>
      <div className="prop-botoes efeitos-fim">
        <button onClick={() => fazer(() => escreverNaCaixa(editor))} title="Também com dois cliques sobre o texto">Editar o texto</button>
        <button onClick={() => fazer(() => duplicarCaixa(editor))} title="Uma cópia com tudo igual, independente desta">Duplicar</button>
        <button disabled={!curva} onClick={() => mudar({ curva: null })} title="O texto volta à linha reta e guarda a fonte, a cor, o espaço e a rotação">Remover curvatura</button>
        <button disabled={!at.origem} onClick={() => fazer(() => { restaurarTexto(editor) })}
          title={at.origem ? 'Tira os efeitos e devolve o texto à página, com o formato que ele tinha antes' : 'Este elemento foi criado já como elemento: não há um parágrafo anterior ao qual voltar'}>Restaurar texto original</button>
      </div>
    </div>
  )
}

// O painel da caixa de texto. O irmão do painel da imagem, e com as mesmas contas: a largura é
// porcentagem da coluna, porque é isso que sobrevive à troca de formato do livro, e o que a pessoa lê
// é centímetro, porque é a unidade do papel.
//
// O que ele não tem é tão decidido quanto o que tem. Não há rotação: girar texto na tela é fácil e
// levá-lo girado ao PDF, pelo caminho que o Entretramas usa, não é — o gerador mede o retângulo de cada
// palavra, e o de uma palavra girada chega como caixa envolvente. O texto sairia reto, no lugar errado.
// Entre oferecer e cumprir pela metade, não se oferece.
import type { ReactNode } from 'react'
import { PX_CM, geoDe } from './pagina'
import { PALETA_FUNDO, contraste } from './coresPagina'
import type { Pagina } from './types'

type At = Record<string, any>

export interface PropriedadesCaixaProps {
  at: At
  pg: Pagina
  mudar: (m: At) => void
  excluir: () => void
}

export default function PropriedadesCaixa({ at, pg, mudar, excluir }: PropriedadesCaixaProps) {
  const g = geoDe(pg)
  const coluna = g.W - g.esq - g.dir
  const larguraPx = at.largura != null ? (at.largura / 100) * coluna : coluna
  const emCm = (px: number | null) => (px == null ? '' : String(Math.round((px / PX_CM) * 100) / 100))
  const deCm = (v: string) => { const n = Number(v.replace(',', '.')); return isNaN(n) ? null : n * PX_CM }

  const grupo = (rotulo: string, filhos: ReactNode) => (
    <div className="prop-grupo"><h3>{rotulo}</h3>{filhos}</div>
  )

  // O fundo da caixa cobre o fundo da página, e a tinta do texto é a da página. Então o contraste que
  // interessa aqui é entre o fundo escolhido e a tinta — a mesma conta do painel de cores, pelo mesmo
  // motivo: o caso perigoso é pôr um fundo escuro e não perceber que o texto continua escuro.
  const razao = at.fundo ? contraste(at.fundo, '#1d1814') : null

  return (
    <div className="prop-imagem">
      <h2>Propriedades da caixa</h2>

      {grupo('Dimensões', <>
        <div className="grade">
          <label>Largura (cm)
            <input type="number" step={0.1} min={1} value={emCm(larguraPx)}
              onChange={e => { const px = deCm(e.target.value); if (px != null && px > 0) mudar({ largura: Math.max(5, Math.min(130, Math.round((px / coluna) * 100))) }) }} />
          </label>
          <label>Altura mínima (cm)
            <input type="number" step={0.1} min={0} value={emCm(at.altura ?? null)} placeholder="automática"
              onChange={e => { const px = deCm(e.target.value); mudar({ altura: px != null && px > 0 ? Math.round(px) : null }) }} />
          </label>
        </div>
        <p className="dica">A altura é mínima, e não fixa: a caixa cresce com o texto em vez de escondê-lo. Uma caixa que corta texto mente sobre o que o livro tem dentro.</p>
      </>)}

      {grupo('Alinhamento', (
        <div className="prop-botoes">
          {([['esquerda', 'Esquerda'], ['centro', 'Centro'], ['direita', 'Direita']] as const).map(([v, nome]) => (
            <button key={v} className={at.alinhamento === v ? 'ativo' : ''} aria-pressed={at.alinhamento === v}
              disabled={at.ancora === 'pagina'}
              onClick={() => mudar({ alinhamento: at.alinhamento === v ? null : v })}>{nome}</button>
          ))}
        </div>
      ))}
      {at.ancora === 'pagina' && <p className="dica">Fixada na página, a caixa fica onde foi posta: arraste-a pela borda de cima, ou use a posição abaixo.</p>}

      {grupo('Fundo e borda', <>
        <div className="cor-paleta">
          <button className={'nenhuma' + (at.fundo ? '' : ' ativa')} title="Sem fundo: a caixa deixa ver a página" aria-label="Sem fundo" onClick={() => mudar({ fundo: null })} />
          {PALETA_FUNDO.map(c => (
            <button key={c.v} className={at.fundo === c.v ? 'ativa' : ''} title={c.nome} aria-label={c.nome}
              style={{ background: c.v }} onClick={() => mudar({ fundo: c.v })} />
          ))}
        </div>
        <div className="cor-linha">
          <input type="color" value={at.fundo ?? '#ffffff'} aria-label="Outra cor de fundo" onChange={e => mudar({ fundo: e.target.value })} />
          <span className="dica">ou escolha outra cor</span>
        </div>
        {razao != null && razao < 4.5 && (
          <p className="aviso-contraste" role="status">
            Com este fundo, o texto da caixa — que sai na tinta da página — alcança {razao.toFixed(1).replace('.', ',')} para 1.
            A leitura confortável começa em 4,5. Dê outra cor ao texto pela barra de formatação, ou escolha um fundo mais claro.
          </p>
        )}
        <label className="check">
          <input type="checkbox" checked={!!at.borda} onChange={e => mudar({ borda: e.target.checked ? '#1d1814' : null })} />
          Contornar a caixa com um traço
        </label>
        {at.borda && (
          <label className="prop-faixa" title="Espessura do traço">
            <input type="range" min={1} max={6} step={1} value={at.espessura ?? 1} onChange={e => mudar({ espessura: Number(e.target.value) })} />
            <output>{at.espessura ?? 1} px</output>
          </label>
        )}
        <label className="prop-faixa" title="Espaço entre o traço da caixa e o texto dentro dela">
          <span className="prop-eixo">↹</span>
          <input type="range" min={0} max={48} step={2} value={at.recheio ?? 0} onChange={e => mudar({ recheio: Number(e.target.value) || null })} />
          <output>{at.recheio ?? 0} px</output>
        </label>
      </>)}

      {grupo('Camada e ancoragem', <>
        <div className="prop-radios">
          <label className="check" title="A caixa anda com o texto, como um parágrafo largo.">
            <input type="radio" name="ancora-cx" checked={(at.ancora ?? 'paragrafo') === 'paragrafo'}
              onChange={() => mudar({ ancora: null, camada: null, x: null, y: null })} />
            Correr com o texto
          </label>
          <label className="check" title="A caixa fica onde foi posta na página, mesmo que o texto acima cresça ou encolha.">
            <input type="radio" name="ancora-cx" checked={at.ancora === 'pagina'}
              onChange={() => mudar({ ancora: 'pagina', x: at.x ?? 0, y: at.y ?? 0, largura: at.largura ?? 50 })} />
            Fixar na página
          </label>
        </div>
        {at.ancora === 'pagina' && (
          <>
            <div className="prop-botoes">
              {([[null, 'Com o texto'], ['atras', 'Atrás do texto'], ['frente', 'À frente do texto']] as const).map(([v, nome]) => (
                <button key={nome} className={(at.camada ?? null) === v ? 'ativo' : ''} aria-pressed={(at.camada ?? null) === v}
                  onClick={() => mudar({ camada: v })}>{nome}</button>
              ))}
            </div>
            <div className="grade">
              <label>Posição ↔ (%)
                <input type="number" step={0.5} value={at.x ?? 0} onChange={e => mudar({ x: Number(e.target.value) })} />
              </label>
              <label>Posição ↕ (px da folha)
                <input type="number" step={1} value={at.y ?? 0} onChange={e => mudar({ y: Number(e.target.value) })} />
              </label>
            </div>
          </>
        )}
      </>)}

      {grupo('Distância do texto', (
        <label className="prop-faixa">
          <input type="range" min={0} max={48} step={2} value={at.afastamento ?? 0}
            onChange={e => mudar({ afastamento: Number(e.target.value) || null })} />
          <output>{at.afastamento ?? 0} px</output>
        </label>
      ))}

      <div className="prop-fim">
        <button onClick={() => mudar({ largura: null, altura: null, alinhamento: null, camada: null, ancora: null, x: null, y: null, ordem: null, afastamento: null, recheio: null, fundo: null, borda: null, espessura: null })}
          title="Devolve a caixa ao feitio de origem, sem tocar no texto que está dentro dela">Restaurar o feitio</button>
        <button className="perigo" onClick={excluir} title="Tira a caixa e o texto que está dentro dela">Excluir a caixa</button>
      </div>
    </div>
  )
}

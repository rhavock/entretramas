// O painel de propriedades da imagem: o que as alças não sabem dizer.
//
// As alças são boas para o gesto — puxar até parecer certo — e péssimas para a medida. Quem diagrama um
// livro que vai à gráfica precisa dizer "catorze centímetros", não "mais ou menos isso". Então aqui tudo
// é número, e em centímetros, que é a unidade do papel.
//
// A conversão mora neste arquivo por um motivo: a largura é guardada em porcentagem da coluna, e só quem
// conhece a página sabe quantos centímetros isso dá. A porcentagem é o que viaja bem quando o formato
// muda; o centímetro é o que a pessoa entende. Cada um no seu lugar, com a conta no meio.
import type { ReactNode } from 'react'
import { PX_CM, SANGRIA_MM, geoDe } from './pagina'
import { lerFoco } from './imagemDiagramada'
import type { Pagina } from './types'

type At = Record<string, any>

/**
 * Os modos de posicionamento que a RF03 nomeia: como a imagem e o texto convivem.
 *
 * Cada modo é uma combinação dos atributos que já existem, e o modo atual é lido deles em vez de ser
 * guardado à parte. Guardá-lo criaria duas verdades sobre a mesma imagem — a do seletor e a dos
 * controles finos logo abaixo —, e duas verdades sobre a mesma coisa acabam sempre se desencontrando.
 */
const MODOS: { v: string; nome: string; dica: string; attrs: (at: At) => At }[] = [
  { v: 'bloco', nome: 'Superior e inferior', dica: 'O texto fica acima e abaixo da imagem. É como as imagens sempre se comportaram.',
    attrs: () => ({ fluxo: null, camada: null, ancora: null, x: null, y: null }) },
  { v: 'contorno', nome: 'Contorno quadrado', dica: 'O texto corre ao redor da imagem. O lado é o do alinhamento: ao centro não há lado, e a figura vai para a esquerda.',
    attrs: at => ({ fluxo: 'contorno', ajuste: null, camada: null, ancora: null, x: null, y: null, alinhamento: at.alinhamento === 'direita' ? 'direita' : 'esquerda' }) },
  { v: 'linha', nome: 'Em linha', dica: 'A figura vira uma palavra entre palavras, na mesma linha do texto. Só muda alguma coisa quando há texto ao lado dela no mesmo parágrafo.',
    attrs: () => ({ fluxo: 'linha', ajuste: null, camada: null, ancora: null, x: null, y: null }) },
  { v: 'atras', nome: 'Atrás do texto', dica: 'A imagem vira fundo e o texto passa por cima dela. Exige fixá-la na página: só fora do fluxo há por onde o texto correr.',
    attrs: at => ({ fluxo: null, camada: 'atras', ancora: 'pagina', x: at.x ?? 0, y: at.y ?? 0 }) },
  { v: 'frente', nome: 'À frente do texto', dica: 'A imagem cobre o que estiver embaixo dela. Também exige fixá-la na página.',
    attrs: at => ({ fluxo: null, camada: 'frente', ancora: 'pagina', x: at.x ?? 0, y: at.y ?? 0 }) },
  { v: 'inteira', nome: 'Página inteira', dica: 'A imagem toma as duas medidas do papel. O texto daquela página sai de cima dela.',
    attrs: () => ({ fluxo: null, ajuste: 'inteira', largura: null, altura: null, camada: null }) },
]

/** O modo em que a imagem está, lido dos atributos. A ordem importa: o mais abrangente decide primeiro. */
const modoDe = (at: At) =>
  at.ajuste === 'inteira' || at.ajuste === 'sangria' ? 'inteira'
    : at.camada === 'atras' ? 'atras'
      : at.camada === 'frente' ? 'frente'
        : at.fluxo === 'contorno' ? 'contorno'
          : at.fluxo === 'linha' ? 'linha' : 'bloco'

/** Os quatro ajustes que a estória nomeia, do mais contido ao que passa da borda do papel. */
const AJUSTES: { v: string | null; nome: string; dica: string }[] = [
  { v: null, nome: 'Dentro das margens', dica: 'A imagem fica na coluna do texto, com a largura que você deu a ela.' },
  { v: 'coluna', nome: 'Largura do texto', dica: 'A imagem ocupa a coluna inteira, de margem a margem.' },
  { v: 'pagina', nome: 'Largura total da página', dica: 'A imagem passa as margens e vai de borda a borda do papel.' },
  { v: 'inteira', nome: 'Página inteira', dica: 'A imagem toma as duas medidas do papel. O que não couber na forma dela é cortado, sem deformar.' },
  { v: 'sangria', nome: 'Página inteira com sangria', dica: 'Como a anterior, e ainda avança para fora do papel, para a gráfica aparar sem deixar tira branca. Exige exportar o PDF com sangria, em Diagramar.' },
]

export interface PropriedadesImagemProps {
  at: At
  pg: Pagina
  /** largura natural da imagem, em pixels, quando já se sabe: é ela que diz se a resolução dá para imprimir */
  natural?: { w: number; h: number } | null
  mudar: (m: At) => void
  /** Troca o arquivo da imagem preservando tudo o que foi diagramado nela (RF04). */
  substituir: () => void
  excluir: () => void
}

export default function PropriedadesImagem({ at, pg, natural, mudar, substituir, excluir }: PropriedadesImagemProps) {
  const modo = modoDe(at)
  const g = geoDe(pg)
  const coluna = g.W - g.esq - g.dir
  // a largura em centímetros é a porcentagem da coluna convertida; sem porcentagem, a imagem está no
  // tamanho natural dela, e aí quem sabe a medida é a própria figura
  const larguraPx = at.largura != null ? (at.largura / 100) * coluna : natural?.w ?? null
  const alturaPx = at.altura != null ? at.altura : larguraPx != null && natural ? (larguraPx * natural.h) / natural.w : null
  const emCm = (px: number | null) => (px == null ? '' : String(Math.round((px / PX_CM) * 100) / 100).replace('.', ','))
  const deCm = (v: string) => { const n = Number(v.replace(',', '.')); return isNaN(n) ? null : n * PX_CM }

  const proporcaoSolta = at.altura != null && at.recorte == null
  const recortando = at.recorte != null

  // Resolução: a gráfica pede 300 pontos por polegada. Com a largura em centímetros já decidida, dá para
  // dizer quantos pontos por polegada a figura terá quando sair da impressora — e avisar antes, não depois.
  const dpi = natural && larguraPx ? Math.round(natural.w / (larguraPx / PX_CM / 2.54)) : null

  const grupo = (rotulo: string, filhos: ReactNode) => (
    <div className="prop-grupo"><h3>{rotulo}</h3>{filhos}</div>
  )

  return (
    <div className="prop-imagem">
      <h2>Propriedades da imagem</h2>

      {grupo('Posicionamento', (
        <div className="prop-radios">
          {MODOS.map(m => (
            <label key={m.v} className="check" title={m.dica}>
              <input type="radio" name="modo-img" checked={modo === m.v} onChange={() => mudar(m.attrs(at))} />
              {m.nome}
            </label>
          ))}
          <p className="dica">{MODOS.find(m => m.v === modo)?.dica}</p>
        </div>
      ))}

      {grupo('Dimensões', <>
        <div className="grade">
          <label>Largura (cm)
            <input type="number" step={0.1} min={0.5} value={emCm(larguraPx).replace(',', '.')} disabled={at.ajuste != null}
              onChange={e => { const px = deCm(e.target.value); if (px != null && px > 0) mudar({ largura: Math.max(5, Math.min(100, Math.round((px / coluna) * 100))) }) }} />
          </label>
          <label>Altura (cm)
            <input type="number" step={0.1} min={0.5} value={emCm(alturaPx).replace(',', '.')} disabled={at.ajuste != null}
              onChange={e => { const px = deCm(e.target.value); if (px != null && px > 0) mudar({ altura: Math.round(px) }) }} />
          </label>
        </div>
        <label className="check" title="Com a proporção presa, a altura acompanha a largura e a imagem nunca se deforma. Soltá-la é uma decisão, não um acidente.">
          <input type="checkbox" checked={!proporcaoSolta} onChange={e => mudar(e.target.checked ? { altura: null } : { altura: Math.round(alturaPx ?? 200) })} />
          Manter a proporção original
        </label>
        {at.ajuste != null && <p className="dica">As medidas vêm do ajuste à página escolhido abaixo. Volte a “Dentro das margens” para digitá-las.</p>}
        {dpi != null && dpi < 300 && (
          <p className="aviso-res" role="status">
            Nesta largura a imagem sai com <strong>{dpi} pontos por polegada</strong>. Gráfica pede 300: na tela fica bem, no papel pode sair embaçada.
            {natural && <> Para 300, ela caberia em até {String(Math.round((natural.w / 300) * 2.54 * 100) / 100).replace('.', ',')} cm de largura.</>}
          </p>
        )}
      </>)}

      {grupo('Alinhamento', (<>
        <div className="prop-botoes">
          {([['esquerda', 'Esquerda'], ['centro', 'Centro'], ['direita', 'Direita']] as const).map(([v, nome]) => (
            <button key={v} className={at.alinhamento === v ? 'ativo' : ''} aria-pressed={at.alinhamento === v}
              onClick={() => mudar({ alinhamento: at.alinhamento === v ? null : v })}>{nome}</button>
          ))}
        </div>
        {modo === 'contorno' && <p className="dica">Com o contorno, é o alinhamento que diz de que lado a figura fica e, portanto, por onde o texto desce. Ao centro não há lado: a figura vai para a esquerda.</p>}
      </>))}

      {grupo('Ajuste à página', (
        <div className="prop-radios">
          {AJUSTES.map(a => (
            <label key={a.v ?? 'nenhum'} className="check" title={a.dica}>
              <input type="radio" name="ajuste-img" checked={(at.ajuste ?? null) === a.v}
                onChange={() => mudar({ ajuste: a.v, ...(a.v ? { largura: null, altura: null } : {}) })} />
              {a.nome}
            </label>
          ))}
          {at.ajuste === 'sangria' && (
            <p className="dica">A figura avança {String(SANGRIA_MM).replace('.', ',')} mm para fora do papel, que é a sangria que o Entretramas usa. Para ela chegar assim ao arquivo, exporte o PDF com “Sangria e marcas de corte” marcado, em Diagramar; sem isso a gráfica recebe a página já aparada e a sobra se perde.</p>
          )}
        </div>
      ))}

      {grupo('Recorte', <>
        <div className="prop-botoes">
          <button className={recortando ? 'ativo' : ''} aria-pressed={recortando}
            title="Fixa uma moldura e deixa a figura correr por dentro dela: arraste a imagem para escolher que parte aparece. O arquivo original não é tocado."
            onClick={() => mudar(recortando ? { recorte: null, altura: null }
              // a largura também é fixada aqui, e não por capricho: sem ela a moldura se dimensiona pela
              // figura enquanto a figura se dimensiona pela moldura, e as duas desabam juntas
              : { recorte: '50,50', altura: Math.round(alturaPx ?? 200), largura: at.largura ?? Math.max(5, Math.min(100, Math.round(((larguraPx ?? coluna) / coluna) * 100))) })}>
            {recortando ? 'Desfazer o recorte' : 'Recortar'}
          </button>
        </div>
        {recortando && <>
          {/* Com a imagem fixada na página, arrastá-la move a imagem, não o foco — então aqui ficam os
              dois eixos por extenso, que servem aos dois casos e dizem o que estão fazendo. */}
          <label className="prop-faixa" title="Que parte da figura aparece, no sentido da largura">
            <span className="prop-eixo">↔</span>
            <input type="range" min={0} max={100} step={1} value={lerFoco(at.recorte).x}
              onChange={ev => mudar({ recorte: `${ev.target.value},${lerFoco(at.recorte).y}` })} />
            <output>{lerFoco(at.recorte).x}%</output>
          </label>
          <label className="prop-faixa" title="Que parte da figura aparece, no sentido da altura">
            <span className="prop-eixo">↕</span>
            <input type="range" min={0} max={100} step={1} value={lerFoco(at.recorte).y}
              onChange={ev => mudar({ recorte: `${lerFoco(at.recorte).x},${ev.target.value}` })} />
            <output>{lerFoco(at.recorte).y}%</output>
          </label>
          <p className="dica">Puxe as alças para mudar a forma da moldura. {at.ancora === 'pagina' ? 'Arrastar a imagem a leva para outro lugar da página; o que fica à mostra se escolhe nestas duas faixas.' : 'Arraste a imagem por dentro, ou use as faixas, para escolher o que fica à mostra.'} Nada do arquivo se perde: desfazer o recorte devolve a figura inteira.</p>
        </>}
      </>)}

      {grupo('Rotação', <>
        <label className="prop-faixa">
          <input type="range" min={-180} max={180} step={1} value={at.rotacao ?? 0}
            onChange={e => mudar({ rotacao: Number(e.target.value) || null })} />
          <output>{at.rotacao ?? 0}°</output>
        </label>
        <div className="prop-botoes">
          {[-90, -45, 0, 45, 90].map(v => (
            <button key={v} className={(at.rotacao ?? 0) === v ? 'ativo' : ''} onClick={() => mudar({ rotacao: v || null })}>{v}°</button>
          ))}
        </div>
      </>)}

      {grupo('Camada e ancoragem', <>
        <div className="prop-radios">
          <label className="check" title="A imagem anda com o parágrafo: escreva acima dela e ela desce junto. É como as imagens sempre se comportaram.">
            <input type="radio" name="ancora-img" checked={(at.ancora ?? 'paragrafo') === 'paragrafo'}
              onChange={() => mudar({ ancora: null, camada: null, x: null, y: null })} />
            Ancorar ao parágrafo
          </label>
          <label className="check" title="A imagem fica onde foi posta na página, mesmo que o texto acima cresça ou encolha. Arraste-a para escolher o lugar.">
            <input type="radio" name="ancora-img" checked={at.ancora === 'pagina'}
              onChange={() => mudar({ ancora: 'pagina', x: at.x ?? 0, y: at.y ?? 0 })} />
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
            <p className="dica">Arraste a imagem na folha para escolher o lugar; as linhas-guia avisam quando ela encosta numa margem ou no meio.</p>
          </>
        )}
        {at.ancora !== 'pagina' && <p className="dica">Para pôr a imagem atrás ou à frente do texto é preciso fixá-la na página: só fora do fluxo o texto pode correr por cima dela.</p>}
      </>)}

      {grupo('Distância do texto', (
        <label className="prop-faixa">
          <input type="range" min={0} max={48} step={2} value={at.afastamento ?? 0}
            onChange={e => mudar({ afastamento: Number(e.target.value) || null })} />
          <output>{at.afastamento ?? 0} px</output>
        </label>
      ))}

      <div className="prop-fim">
        <button onClick={substituir} title="Troca o arquivo da imagem e mantém tudo o que você diagramou nela: tamanho, posição, recorte, rotação e camada. A descrição também fica — se a figura nova mostra outra coisa, vale reescrevê-la.">Substituir a imagem</button>
        <button onClick={() => mudar({ largura: null, altura: null, alinhamento: null, ajuste: null, fluxo: null, recorte: null, rotacao: null, camada: null, ancora: null, x: null, y: null, afastamento: null })}
          title="Devolve a imagem ao tamanho, à posição e à forma de origem. O arquivo nunca mudou.">Restaurar o original</button>
        <button className="perigo" onClick={excluir} title="Tira a imagem do manuscrito">Excluir a imagem</button>
      </div>
    </div>
  )
}

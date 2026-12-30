// "Onde você vai publicar?", na tela Diagramar: escolher a plataforma mostra o que muda, confirma antes de repaginar e
// preenche tamanho, margens, papel e cor de uma vez.
import { useEffect, useState } from 'react'
import type { Livro, Pagina, PerfilUsado } from './types'
import { medirLivro } from './medir'
import { PAGINA_PADRAO, paginaDe } from './pagina'
import { aceitaTamanho, coresDe, fisicas, formatoDe, maiusc, paginaDoPerfil, papeisDe, papelValido, perfilDe, PERFIS, tamanhoSugerido, usar, type CorMiolo, type Item, type PerfilImpressao, type PlataformaId } from './perfisImpressao'

const cm = (mm: number) => String(Math.round(mm * 10) / 100).replace('.', ',')
const NOME_COR: Record<CorMiolo, string> = { pb: 'Preto e branco', cor: 'Colorido' }

/** Um campo em centímetros que só grava o que é número e cabe nos limites. */
function Cm({ rotulo, mm, min, max, dica, aoMudar }: { rotulo: string; mm: number; min: number; max: number; dica?: string; aoMudar(mm: number): void }) {
  const [t, setT] = useState<string | null>(null)
  return (
    <label>{rotulo}
      <input type="number" step={0.1} min={min / 10} max={max / 10} value={t ?? Math.round(mm * 10) / 100} onBlur={() => setT(null)}
        onChange={e => { setT(e.target.value); const v = Math.round(Number(e.target.value) * 100) / 10; if (e.target.value && v >= min && v <= max) aoMudar(v) }} />
      {dica && <small>{dica}</small>}
    </label>
  )
}

/** O formato: os da plataforma e, quando ela aceita, uma medida livre. */
function CampoFormato({ p, w, h, aoMudar }: { p: PerfilImpressao; w: number; h: number; aoMudar(w: number, h: number): void }) {
  const f = formatoDe(p, w, h), [livre, setLivre] = useState(!f)
  const outro = livre || !f
  return (
    <>
      <label className="largo">Formato
        <select value={outro ? 'livre' : f.id} onChange={e => { const x = p.formatos.find(y => y.id === e.target.value); setLivre(!x); if (x) aoMudar(x.w, x.h) }}>
          {p.formatos.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
          {p.livre ? <option value="livre">Personalizado</option> : !f && <option value="livre" disabled>{cm(w)} × {cm(h)} cm (não aceito)</option>}
        </select>
      </label>
      {p.livre && outro && <>
        <Cm rotulo="Largura (cm)" mm={w} min={p.livre.wMin} max={p.livre.wMax} aoMudar={v => aoMudar(v, h)} />
        <Cm rotulo="Altura (cm)" mm={h} min={p.livre.hMin} max={p.livre.hMax} aoMudar={v => aoMudar(w, v)} />
      </>}
    </>
  )
}
function CamposPapel({ p, w, h, papel, cor, aoMudar }: { p: PerfilImpressao; w: number; h: number; papel: string; cor: CorMiolo; aoMudar(papel: string, cor: CorMiolo): void }) {
  const cores = coresDe(p, w, h), papeis = papeisDe(p, w, h, cor)
  return (
    <>
      <label>Cor do miolo
        <select value={cores.includes(cor) ? cor : ''} onChange={e => { const c = e.target.value as CorMiolo; aoMudar(papelValido(p, w, h, c, papel), c) }}>
          {!cores.includes(cor) && <option value="" disabled>Escolha a cor</option>}
          {cores.map(c => <option key={c} value={c}>{NOME_COR[c]}</option>)}
        </select>
      </label>
      <label>Papel
        <select value={papeis.some(x => x.id === papel) ? papel : ''} aria-invalid={!papel} onChange={e => aoMudar(e.target.value, cor)}>
          {!papeis.some(x => x.id === papel) && <option value="" disabled>Escolha o papel</option>}
          {papeis.map(x => <option key={x.id} value={x.id}>{x.nome}</option>)}
        </select>
      </label>
    </>
  )
}

export default function PerfilImpressao({ livro, total, ocupado, aoAplicar, aoSair, aoMudarPagina, aoMudarPerfil }: {
  livro: Livro; total: number | null; ocupado: boolean
  aoAplicar(perfil: PerfilUsado, pagina: Pagina): Promise<void>
  aoSair(): void
  /** ajuste de margem ou de tamanho, com o perfil já em uso */
  aoMudarPagina(p: Partial<Pagina>, perfil?: PerfilUsado): void
  aoMudarPerfil(p: PerfilUsado): void
}) {
  const pg = paginaDe(livro), uso = perfilDe(livro)
  const [prop, setProp] = useState<{ id: PlataformaId; w: number; h: number; papel: string; cor: CorMiolo } | null>(null)
  const [conta, setConta] = useState<number | null>(null)

  // quantas páginas o livro terá: medido numa cópia, sem tocar no livro
  useEffect(() => {
    setConta(null)
    if (!prop) return
    let vivo = true
    const t = setTimeout(() => { medirLivro({ ...livro, pagina: paginaDoPerfil(pg, prop.w, prop.h) }, () => vivo).then(m => { if (vivo && m) setConta(m.total) }).catch(() => {}) }, 300)
    return () => { vivo = false; clearTimeout(t) }
  }, [prop?.w, prop?.h, livro.capitulos])

  const propor = (id: PlataformaId) => {
    if (uso?.p.id === id) { setProp(null); return }
    // página de fábrica: ninguém escolheu aquele tamanho, e vale a sugestão do perfil
    const f = PAGINA_PADRAO, fabrica = !livro.diagrama?.modelo && !livro.estilo && pg.largura === f.largura && pg.altura === f.altura && pg.esq === f.esq && pg.dir === f.dir
    const [w, h] = tamanhoSugerido(PERFIS[id], pg, fabrica), u = usar(id)
    setProp({ id, w, h, papel: papelValido(PERFIS[id], w, h, 'pb', u.papel), cor: 'pb' })
  }
  const p = prop && PERFIS[prop.id], cabe = p && aceitaTamanho(p, pg.largura, pg.altura)
  const escolhido = prop?.id ?? uso?.p.id ?? ''

  return (
    <section className="perfil-imp" data-novo="perfis-impressao">
      <div className="rotulo-grupo">Onde você vai publicar?</div>
      <div className="diag-opcoes" role="radiogroup" aria-label="Onde você vai publicar?">
        {(Object.keys(PERFIS) as PlataformaId[]).map(id => <button key={id} role="radio" aria-checked={escolhido === id} disabled={ocupado} className={escolhido === id ? 'ativo' : ''} onClick={() => propor(id)}><strong>{PERFIS[id].nome}</strong><small>Tamanho, margens e PDF nas regras dela</small></button>)}
        <button role="radio" aria-checked={!escolhido} disabled={ocupado} className={!escolhido ? 'ativo' : ''} onClick={() => { setProp(null); if (uso) aoSair() }}><strong>Outra gráfica</strong><small>Você define as medidas; PDF comum</small></button>
      </div>

      {prop && p && (
        <div className="perfil-prop" role="group" aria-label={`Aplicar o perfil ${p.nome}`}>
          {!cabe && <p className="aviso atencao" role="alert"><strong>{maiusc(p.o)} não imprime {cm(pg.largura)} × {cm(pg.altura)} cm.</strong> Escolha um dos tamanhos abaixo. Nada muda até você confirmar.</p>}
          <div className="grade">
            <CampoFormato key={prop.id} p={p} w={prop.w} h={prop.h} aoMudar={(w, h) => { const cor = coresDe(p, w, h).includes(prop.cor) ? prop.cor : 'pb'; setProp({ ...prop, w, h, cor, papel: papelValido(p, w, h, cor, prop.papel) }) }} />
            <CamposPapel p={p} w={prop.w} h={prop.h} papel={prop.papel} cor={prop.cor} aoMudar={(papel, cor) => setProp({ ...prop, papel, cor })} />
          </div>
          <ul className="perfil-muda">
            <li><b>Página</b> {prop.w === pg.largura && prop.h === pg.altura ? 'fica' : `de ${cm(pg.largura)} × ${cm(pg.altura)} para`} {cm(prop.w)} × {cm(prop.h)} cm</li>
            <li><b>Margens</b> interna 2,5, externa 2, em cima e embaixo 2 cm, espelhadas</li>
            <li><b>Páginas</b> {total ?? '…'} hoje, {conta ?? '…'} com o perfil</li>
          </ul>
          <p className="dica">O livro é repaginado. A letra, o estilo e o texto não mudam, e dá para voltar com Desfazer.</p>
          <div className="diag-linha">
            <button className="primario" disabled={ocupado || !prop.papel} onClick={async () => { await aoAplicar(usar(prop.id, prop.papel, prop.cor), paginaDoPerfil(pg, prop.w, prop.h)); setProp(null) }}>Aplicar perfil {p.nome}</button>
            <button disabled={ocupado} onClick={() => setProp(null)}>Cancelar</button>
          </div>
        </div>
      )}

      {!prop && uso && (
        <div className="perfil-uso">
          <p className="perfil-ok" role="status">Perfil aplicado automaticamente.</p>
          {uso.u.versao !== uso.p.versao && <p className="aviso">As regras {uso.p.de} mudaram desde que este livro foi preparado. Nada foi alterado. <button className="link" onClick={() => aoMudarPerfil({ ...uso.u, versao: uso.p.versao })}>Passar a conferir pelas novas</button></p>}
          <div className="grade">
            <CampoFormato key={uso.p.id} p={uso.p} w={pg.largura} h={pg.altura} aoMudar={(w, h) => { const cor = coresDe(uso.p, w, h).includes(uso.u.cor) ? uso.u.cor : 'pb'; aoMudarPagina({ largura: w, altura: h }, { ...uso.u, cor, papel: papelValido(uso.p, w, h, cor, uso.u.papel) }) }} />
            <CamposPapel p={uso.p} w={pg.largura} h={pg.altura} papel={uso.u.papel} cor={uso.u.cor} aoMudar={(papel, cor) => aoMudarPerfil({ ...uso.u, papel, cor })} />
          </div>
          <div className="grade quatro">
            <Cm rotulo="Interna" mm={pg.esq} min={5} max={80} dica={`recom. ${[...new Set(uso.p.interna)].map(cm).join(' a ')}`} aoMudar={esq => aoMudarPagina({ esq })} />
            <Cm rotulo="Externa" mm={pg.dir} min={5} max={80} dica={`recom. ${[...new Set(uso.p.externa)].map(cm).join(' a ')}`} aoMudar={dir => aoMudarPagina({ dir })} />
            <Cm rotulo="Superior" mm={pg.sup} min={5} max={80} aoMudar={sup => aoMudarPagina({ sup })} />
            <Cm rotulo="Inferior" mm={pg.inf} min={5} max={80} aoMudar={inf => aoMudarPagina({ inf })} />
          </div>
          <ul className="perfil-muda">
            <li><b>Sangria</b> {uso.p.sangria ? `nenhuma, ou ${uso.p.sangria} mm de cada lado se houver arte até a borda: entra sozinha` : 'nenhuma: arte até a borda da folha é barrada'}</li>
            {total !== null && <li><b>Páginas</b> {total}{fisicas(uso.p, total) !== total ? `, impressas como ${fisicas(uso.p, total)}` : ''}</li>}
            {formatoDe(uso.p, pg.largura, pg.altura)?.acabamento && <li><b>Acabamento</b> {formatoDe(uso.p, pg.largura, pg.altura)!.acabamento}, à escolha no portal</li>}
          </ul>
          <details className="perfil-fontes"><summary>De onde vêm estas regras</summary>
            <p className="dica">Lidas em {uso.p.verificado.split('-').reverse().join('/')}. {uso.p.homologado ? 'Já testadas com envio no portal.' : 'Ainda não testadas com um envio real no portal: confira a prova antes de publicar.'} As margens de cima e de baixo são sugestão do Entretramas.</p>
            <ul>{uso.p.fontes.map(f => <li key={f.url}><a href={f.url} target="_blank" rel="noreferrer">{f.nome}</a></li>)}</ul>
          </details>
        </div>
      )}
    </section>
  )
}

/** O resultado da conferência do PDF, item a item. */
export function ListaConferencia({ itens, resumo }: { itens: Item[]; resumo?: string }) {
  const e = itens.filter(i => i.estado === 'erro').length, a = itens.filter(i => i.estado === 'alerta').length
  const ordem = { erro: 0, alerta: 1, ok: 2 }
  return (
    <div className="perfil-lista" role="status">
      <p><span className={'diag-selo' + (e ? ' erro' : a ? ' alerta' : ' ok')}>{e ? `Correção obrigatória: ${e}` : a ? `Sem bloqueios, ${a} ${a === 1 ? 'alerta' : 'alertas'}` : 'Sem bloqueios'}</span></p>
      {!e && resumo && <p className="dica">{resumo}</p>}
      <ul className="diag-achados">
        {[...itens].sort((x, y) => ordem[x.estado] - ordem[y.estado]).map((i, k) => <li key={i.id + k} className={i.estado === 'alerta' ? 'aviso' : i.estado}><b>{i.estado === 'erro' ? 'Corrigir' : i.estado === 'alerta' ? 'Alerta' : 'Certo'}</b> <strong>{i.titulo}:</strong> {i.texto}</li>)}
      </ul>
    </div>
  )
}

import { useState } from 'react'
import type { Lingua, Livro } from './types'
import { uid, useApp } from './store'
import { Modal } from './ui'

/** Troca as letras do texto pelos símbolos do alfabeto da língua; combinações mais longas ("ch", "lh") valem antes das letras soltas. */
export function transliterar(texto: string, alfabeto: Lingua['alfabeto']) {
  const pares = alfabeto.filter(a => a.letra && a.simbolo).map(a => [a.letra.toLowerCase(), a.simbolo] as const).sort((a, b) => b[0].length - a[0].length)
  let out = ''
  for (let i = 0; i < texto.length;) {
    const resto = texto.slice(i).toLowerCase(), par = pares.find(p => resto.startsWith(p[0]))
    if (par) { out += par[1]; i += par[0].length } else { out += texto[i]; i++ }
  }
  return out
}

/** Línguas e alfabetos próprios do universo: notas, vocabulário, alfabeto e um transliterador. */
export default function Linguas({ livro, editavel }: { livro: Livro; editavel: boolean }) {
  const editarLivro = useApp(s => s.editarLivro)
  const linguas = livro.linguas ?? []
  const [sel, setSel] = useState(linguas[0]?.id ?? '')
  const [busca, setBusca] = useState('')
  const [amostra, setAmostra] = useState('')
  const [excluir, setExcluir] = useState(false)
  const lingua = linguas.find(l => l.id === sel) ?? linguas[0]
  const mudar = (fn: (l: Lingua) => void) => editarLivro(livro.id, l => { const x = l.linguas?.find(y => y.id === lingua?.id); if (x) fn(x) })
  function nova() {
    const id = uid()
    editarLivro(livro.id, l => { l.linguas = [...(l.linguas ?? []), { id, nome: 'Nova língua', notas: '', palavras: [], alfabeto: [] }] })
    setSel(id)
  }
  const q = busca.trim().toLowerCase()
  const palavras = lingua ? lingua.palavras.filter(p => !q || (p.termo + ' ' + p.significado).toLowerCase().includes(q)) : []

  return (
    <div className="linguas">
      <div className="secao-topo">
        <div><h2>Línguas e alfabetos</h2><p className="dica">Os idiomas inventados do seu universo: como soam, o que as palavras querem dizer e como se escrevem.</p></div>
        {editavel && <button className="primario" onClick={nova}>Nova língua</button>}
      </div>
      {!lingua ? <p className="dica">Nenhuma língua criada ainda.</p> : (
        <>
          {linguas.length > 1 && <div className="chips">{linguas.map(l => <button key={l.id} className={l.id === lingua.id ? 'ativo' : ''} onClick={() => setSel(l.id)}>{l.nome || 'Sem nome'}</button>)}</div>}
          <section className="bloco">
            <label>Nome da língua<input value={lingua.nome} disabled={!editavel} onChange={e => mudar(l => { l.nome = e.target.value })} /></label>
            <label>Notas (quem fala, sonoridade, gramática, regras de formação de nomes)<textarea rows={4} value={lingua.notas} disabled={!editavel} onChange={e => mudar(l => { l.notas = e.target.value })} /></label>
            {editavel && <button className="link perigo" onClick={() => setExcluir(true)}>Excluir esta língua</button>}
          </section>

          <section className="bloco">
            <div className="secao-topo"><h3>Vocabulário ({lingua.palavras.length})</h3>{lingua.palavras.length > 8 && <input className="busca" value={busca} placeholder="Procurar palavra ou significado" aria-label="Procurar no vocabulário" onChange={e => setBusca(e.target.value)} />}</div>
            {lingua.palavras.length > 0 && (
              <table className="vocabulario">
                <thead><tr><th>Palavra</th><th>Pronúncia</th><th>Significado</th><th /></tr></thead>
                <tbody>
                  {palavras.map(p => (
                    <tr key={p.id}>
                      <td><input value={p.termo} disabled={!editavel} aria-label="Palavra" onChange={e => mudar(l => { l.palavras.find(x => x.id === p.id)!.termo = e.target.value })} /></td>
                      <td><input value={p.pronuncia} disabled={!editavel} aria-label="Pronúncia" onChange={e => mudar(l => { l.palavras.find(x => x.id === p.id)!.pronuncia = e.target.value })} /></td>
                      <td><input value={p.significado} disabled={!editavel} aria-label="Significado" onChange={e => mudar(l => { l.palavras.find(x => x.id === p.id)!.significado = e.target.value })} /></td>
                      <td>{editavel && <button className="icone" title="Remover palavra" onClick={() => mudar(l => { l.palavras = l.palavras.filter(x => x.id !== p.id) })}>×</button>}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {editavel && <button onClick={() => { setBusca(''); mudar(l => { l.palavras.push({ id: uid(), termo: '', pronuncia: '', significado: '' }) }) }}>+ Palavra</button>}
          </section>

          <section className="bloco">
            <h3>Alfabeto</h3>
            <p className="dica">Para cada letra ou som do português, o símbolo correspondente na sua língua. Vale qualquer caractere que o teclado ou a área de transferência ofereçam (runas, grego, sinais), e também combinações como “ch” ou “lh”.</p>
            <div className="alfabeto">
              {lingua.alfabeto.map((a, i) => (
                <div key={i} className="letra">
                  <input value={a.letra} disabled={!editavel} placeholder="a" aria-label="Letra ou som" onChange={e => mudar(l => { l.alfabeto[i].letra = e.target.value })} />
                  <input className="simbolo" value={a.simbolo} disabled={!editavel} placeholder="ᚨ" aria-label={`Símbolo de ${a.letra || 'letra'}`} onChange={e => mudar(l => { l.alfabeto[i].simbolo = e.target.value })} />
                  {editavel && <button className="icone" title="Remover" onClick={() => mudar(l => { l.alfabeto.splice(i, 1) })}>×</button>}
                </div>
              ))}
            </div>
            {editavel && (
              <div className="acoes">
                <button onClick={() => mudar(l => { l.alfabeto.push({ letra: '', simbolo: '' }) })}>+ Letra</button>
                {!lingua.alfabeto.length && <button onClick={() => mudar(l => { l.alfabeto = 'abcdefghijklmnopqrstuvwxyz'.split('').map(letra => ({ letra, simbolo: '' })) })}>Começar pelas 26 letras</button>}
              </div>
            )}
            {lingua.alfabeto.some(a => a.letra && a.simbolo) && (
              <>
                <label>Experimente: escreva em português e veja no seu alfabeto<input value={amostra} placeholder="Um nome, uma inscrição, um feitiço…" onChange={e => setAmostra(e.target.value)} /></label>
                {amostra && <p className="transliterado" aria-label="Texto no alfabeto da língua">{transliterar(amostra, lingua.alfabeto)}</p>}
              </>
            )}
          </section>
        </>
      )}
      {excluir && lingua && (
        <Modal titulo="Excluir língua" onClose={() => setExcluir(false)}>
          <p>Excluir <strong>{lingua.nome}</strong>, com as {lingua.palavras.length} palavras e o alfabeto? Isso não pode ser desfeito.</p>
          <div className="rodape"><button onClick={() => setExcluir(false)}>Cancelar</button><button className="perigo" onClick={() => { editarLivro(livro.id, l => { l.linguas = l.linguas?.filter(x => x.id !== lingua.id) }); setSel(''); setExcluir(false) }}>Excluir</button></div>
        </Modal>
      )}
    </div>
  )
}

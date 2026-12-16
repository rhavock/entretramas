// Aviso da tela de exportação: quando o livro usa uma fonte que o Entretramas não traz (Times New Roman, Arial…),
// o autor pode apontar os arquivos dela para irem dentro do PDF.
import { useEffect, useRef, useState } from 'react'
import type { Livro } from './types'
import { fontesNoTexto } from './medir'
import { fonteTitulo, paginaDe } from './pagina'
import { EMBUTIDAS, EQUIVALENTES } from './pdf'
import { esquecerFonte, guardarFontes, NOME_VARIANTE, variantesGuardadas, type Variante } from './fontesLocais'

const ARQUIVOS: Record<string, string> = {
  'times new roman': 'times.ttf, timesbd.ttf, timesi.ttf e timesbi.ttf', arial: 'arial.ttf, arialbd.ttf, ariali.ttf e arialbi.ttf',
  georgia: 'georgia.ttf, georgiab.ttf, georgiai.ttf e georgiaz.ttf', 'courier new': 'cour.ttf, courbd.ttf, couri.ttf e courbi.ttf',
}

export function FontesPdf({ livro }: { livro: Livro }) {
  const pg = paginaDe(livro)
  const fora = [...new Set([pg.fonte, fonteTitulo(pg), ...livro.capitulos.map(c => c.tit?.fonte ?? ''), ...fontesNoTexto(livro)].filter(f => f && !EMBUTIDAS[f.toLowerCase()] && !EQUIVALENTES[f.toLowerCase()]))]
  const [tem, setTem] = useState<Record<string, Variante[]>>({})
  const [msg, setMsg] = useState('')
  const campo = useRef<HTMLInputElement>(null), alvo = useRef('')
  const ler = async () => { const r: Record<string, Variante[]> = {}; for (const f of fora) r[f] = await variantesGuardadas(f); setTem(r) }
  useEffect(() => { void ler() }, [fora.join('|')]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!fora.length) return null
  const ordem: Variante[] = ['n', 'b', 'i', 'bi']
  return (
    <div className="fontes-pdf">
      {fora.map(f => {
        const v = ordem.filter(x => tem[f]?.includes(x))
        return (
          <p className="dica" key={f}>
            <strong>{f}</strong> não vem com o Entretramas. {v.length
              ? <>Arquivos guardados neste aparelho: {v.map(x => NOME_VARIANTE[x]).join(', ')}. Eles vão dentro do PDF.{!v.includes('n') && ' Falta o regular, que é o do texto.'} </>
              : <>Para ela ir de verdade dentro do PDF, aponte os arquivos da fonte que estão no seu computador{ARQUIVOS[f.toLowerCase()] ? <> (no Windows, na pasta C:\Windows\Fonts: {ARQUIVOS[f.toLowerCase()]})</> : null}. Sem eles, o PDF usa a fonte padrão equivalente. </>}
            <button className="link" onClick={() => { alvo.current = f; campo.current?.click() }}>{v.length ? 'Trocar os arquivos' : 'Escolher os arquivos da fonte'}</button>
            {v.length > 0 && <> · <button className="link" onClick={async () => { await esquecerFonte(f); setMsg(''); await ler() }}>Esquecer</button></>}
          </p>
        )
      })}
      <input ref={campo} type="file" accept=".ttf,.otf,font/ttf,font/otf" multiple hidden onChange={async e => {
        const arqs = [...(e.target.files ?? [])]; e.target.value = ''
        if (!arqs.length) return
        const r = await guardarFontes(arqs, alvo.current)
        setMsg([r.guardadas.length ? `${alvo.current}: ${r.guardadas.map(x => NOME_VARIANTE[x]).join(', ')} ${r.guardadas.length > 1 ? 'guardados' : 'guardado'} neste aparelho.` : '', ...r.recusadas].filter(Boolean).join(' '))
        await ler()
      }} />
      {msg && <p className="dica" role="status">{msg}</p>}
    </div>
  )
}

// Desfazer e refazer das cores que não moram no texto do editor: as da página e as aplicadas no título (US04, CA10).
//
// O editor tem o histórico dele e não alcança estas mudanças. As duas histórias se alternam pela ordem em que as coisas
// aconteceram: enquanto a última mudança foi de cor, o Ctrl+Z é dela, em qualquer ponto da tela; assim que se escreve,
// volta a ser o do texto. No painel de cores, ele é sempre o das cores.
import { useEffect, useRef, useState } from 'react'
import { acompanhar } from './faixasCor'
import { useApp } from './store'
import type { Capitulo, Livro } from './types'
import { avisar } from './ui'

type Cap = Pick<Capitulo, 'id' | 'html' | 'titulo' | 'sub' | 'coresTit' | 'coresSub'>
interface Lado { cores: Livro['cores']; caps: Cap[] }
interface Passo { antes: Lado; depois: Lado; grupo?: string; em: number }

const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
const so = ({ id, html, titulo, sub, coresTit, coresSub }: Capitulo): Cap => ({ id, html, titulo, sub, coresTit, coresSub })

export interface HistoricoCores {
  /** muda o livro e guarda o passo; mudanças seguidas do mesmo grupo (arrastar o seletor de cor) viram um passo só */
  fazer(fn: (l: Livro) => void, grupo?: string): void
  /** devolve se havia o que desfazer ou refazer */
  voltar(refazer: boolean): boolean
  /** o mesmo, mas só quando a última mudança foi de cor: é o que o botão ↶ do texto pergunta antes de agir */
  voltarSeRecente(refazer: boolean): boolean
  /** o autor escreveu: o Ctrl+Z volta a ser o do texto */
  escreveu(): void
  podeDesfazer: boolean
  podeRefazer: boolean
}

export function useHistoricoCores(livroId: string, reabrir: () => void): HistoricoCores {
  const passos = useRef<Passo[]>([]), vez = useRef(-1), recente = useRef(false)
  const [, redesenhar] = useState(0)
  useEffect(() => { passos.current = []; vez.current = -1; recente.current = false }, [livroId])
  const agora = () => useApp.getState().livros.find(l => l.id === livroId)
  const editar = (fn: (l: Livro) => void) => useApp.getState().editarLivro(livroId, fn)

  const api = {
    fazer(fn: (l: Livro) => void, grupo?: string) {
      const a = agora()
      if (!a) return
      editar(fn)
      const b = agora()!
      const antes: Lado = { cores: a.cores, caps: [] }, depois: Lado = { cores: b.cores, caps: [] }
      for (const c of a.capitulos) {
        const n = b.capitulos.find(x => x.id === c.id)
        if (n && (n.html !== c.html || !igual(n.coresTit, c.coresTit) || !igual(n.coresSub, c.coresSub))) { antes.caps.push(so(c)); depois.caps.push(so(n)) }
      }
      if (!antes.caps.length && igual(a.cores, b.cores)) return
      const u = passos.current[vez.current]
      if (grupo && recente.current && u?.grupo === grupo && Date.now() - u.em < 1200) { u.depois = depois; u.em = Date.now() }
      else { passos.current = [...passos.current.slice(0, vez.current + 1), { antes, depois, grupo, em: Date.now() }].slice(-40); vez.current = passos.current.length - 1 }
      recente.current = true
      if (antes.caps.some((c, i) => c.html !== depois.caps[i].html)) reabrir()
      redesenhar(n => n + 1)
    },
    voltar(refazer: boolean) {
      const p = passos.current[refazer ? vez.current + 1 : vez.current]
      if (!p) return false
      const para = refazer ? p.depois : p.antes, de = refazer ? p.antes : p.depois
      let texto = false, preso = false
      editar(l => {
        if (para.cores) l.cores = structuredClone(para.cores); else delete l.cores
        para.caps.forEach((x, i) => {
          const c = l.capitulos.find(y => y.id === x.id)
          if (!c) return
          for (const [campo, linha] of [['coresTit', 'titulo'], ['coresSub', 'sub']] as const) {
            const fs = acompanhar(x[campo] ?? [], x[linha] ?? '', c[linha] ?? '')
            if (fs.length) c[campo] = fs; else delete c[campo]
          }
          if (x.html === de.caps[i].html) return
          if (c.html === de.caps[i].html) { c.html = x.html; texto = true } else preso = true
        })
      })
      vez.current += refazer ? 1 : -1
      recente.current = true
      if (texto) reabrir()
      if (preso) avisar('As cores da página voltaram. As que estavam aplicadas à mão não, porque o texto mudou depois disso.')
      redesenhar(n => n + 1)
      return true
    },
    voltarSeRecente: (refazer: boolean) => recente.current && api.voltar(refazer),
    escreveu() { recente.current = false },
  }
  const ref = useRef(api)
  ref.current = api
  useEffect(() => {
    const tecla = (ev: KeyboardEvent) => {
      const t = ev.key.toLowerCase()
      if (!(ev.ctrlKey || ev.metaKey) || ev.altKey || (t !== 'z' && t !== 'y')) return
      const el = document.activeElement, painel = el?.closest('.cor-painel')
      if (painel?.hasAttribute('data-mexendo')) return // há uma escolha ainda não aplicada: o campo cuida dele mesmo
      if (!painel && el?.matches('input, textarea, select') && !el.matches('.cabeca-cap input')) return
      const refazer = t === 'y' || ev.shiftKey
      if (painel ? ref.current.voltar(refazer) : ref.current.voltarSeRecente(refazer)) { ev.preventDefault(); ev.stopPropagation() }
    }
    window.addEventListener('keydown', tecla, true)
    return () => window.removeEventListener('keydown', tecla, true)
  }, [])
  return { ...api, podeDesfazer: vez.current >= 0, podeRefazer: vez.current + 1 < passos.current.length }
}

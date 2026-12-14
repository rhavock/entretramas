// Cenários ilustrados das skins: desenhos vetoriais feitos no próprio site, tingidos com as cores de cada paleta.
import type React from 'react'

export type Cena = 'colinas' | 'mar' | 'noite' | 'vila' | 'biblioteca'

/** Um cenário. As cores vêm de --c1 (fundo), --c2 (cor forte) e --c3 (detalhe), postas por quem o usa. */
export function Cenario({ cena, cores, className }: { cena: Cena; cores: string[]; className?: string }) {
  const estilo = { '--c1': cores[0], '--c2': cores[1], '--c3': cores[2] } as React.CSSProperties
  const f = (v: string, o = 1) => ({ fill: `var(${v})`, opacity: o })
  return (
    <svg className={'cenario-arte ' + (className ?? '')} style={estilo} viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <rect width="400" height="240" style={f('--c1')} />
      {cena === 'colinas' && <>
        <rect width="400" height="150" style={f('--c2', .1)} />
        <circle cx="318" cy="58" r="26" style={f('--c3', .55)} />
        <path d="M40 70c10-10 28-10 36 0 10-6 24-2 26 8H30c0-4 4-8 10-8zM190 44c8-8 22-8 30 0 8-4 18 0 20 8h-58c0-4 2-8 8-8z" fill="#fff" opacity=".7" />
        <path d="M0 170c60-40 120-46 190-18 70 26 140 10 210-22v110H0z" style={f('--c2', .22)} />
        <path d="M0 196c80-36 150-30 220-6 70 22 120 14 180-10v60H0z" style={f('--c2', .4)} />
        <path d="M0 220c90-24 190-22 400-4v24H0z" style={f('--c2', .62)} />
        <path d="M286 150h14v22h-14zM293 150l-16-14M293 150l16-14M293 150l-16 12M293 150l16 12" style={{ fill: 'var(--c3)', stroke: 'var(--c3)', strokeWidth: 2.4, opacity: .8 }} />
      </>}
      {cena === 'mar' && <>
        <rect width="400" height="140" style={f('--c3', .14)} />
        <circle cx="290" cy="128" r="34" style={f('--c3', .6)} />
        <rect y="138" width="400" height="102" style={f('--c2', .5)} />
        <path d="M0 160h90M130 172h120M280 158h110M40 196h150M230 208h140" style={{ stroke: '#fff', strokeWidth: 2, opacity: .35, strokeLinecap: 'round' }} />
        <path d="M0 138c30-20 70-26 110-10l20 10z" style={f('--c2', .75)} />
        <path d="M168 150h44l-8 12h-28zM190 104v44M192 108l20 38h-20z" style={{ fill: 'var(--c1)', stroke: 'var(--c2)', strokeWidth: 1.5 }} />
      </>}
      {cena === 'noite' && <>
        <rect width="400" height="240" style={f('--c2', .78)} />
        <circle cx="300" cy="56" r="22" style={f('--c1', .9)} />
        <circle cx="291" cy="50" r="19" style={f('--c2', .78)} />
        {[[40, 30], [90, 64], [150, 22], [210, 50], [250, 96], [350, 110], [120, 108], [30, 92], [370, 30], [190, 86]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i % 3 ? 1.4 : 2.2} fill="#fff" opacity={i % 2 ? .9 : .6} />)}
        <path d="M0 190l70-70 50 44 60-80 80 90 60-50 80 66v50H0z" style={f('--c2', .9)} />
        <path d="M0 216c100-20 220-22 400-6v30H0z" fill="#000" opacity=".35" />
        <rect x="96" y="196" width="18" height="14" style={f('--c3', .9)} />
      </>}
      {cena === 'vila' && <>
        <rect width="400" height="240" style={f('--c3', .3)} />
        <circle cx="120" cy="150" r="54" style={f('--c3', .6)} />
        <path d="M0 186c70-30 150-34 230-8 60 18 110 12 170-12v74H0z" style={f('--c2', .32)} />
        <path d="M0 214c110-22 210-20 400-6v32H0z" style={f('--c2', .6)} />
        <path d="M300 96h34v100h-34zM294 96l23-30 23 30z" style={f('--c2', .85)} />
        <rect x="311" y="116" width="12" height="16" style={f('--c3', .95)} />
        <rect x="311" y="150" width="12" height="16" style={f('--c3', .7)} />
      </>}
      {cena === 'biblioteca' && <>
        <rect width="400" height="240" style={f('--c2', .18)} />
        <ellipse cx="260" cy="40" rx="260" ry="150" style={f('--c3', .1)} />
        <ellipse cx="60" cy="230" rx="200" ry="90" fill="#000" opacity=".35" />
        {[[8, 150, 22, 90, '--c2', .9], [32, 164, 20, 76, '--c3', .55], [54, 140, 26, 100, '--c2', .65], [82, 172, 18, 68, '--c3', .4]].map(([x, y, w, h, c, o], i) => <g key={i}><rect x={x as number} y={y as number} width={w as number} height={h as number} rx="2" style={f(c as string, o as number)} /><rect x={x as number} y={(y as number) + 12} width={w as number} height="3" style={f('--c3', .9)} /><rect x={x as number} y={(y as number) + 22} width={w as number} height="1.5" style={f('--c3', .7)} /></g>)}
        <path d="M0 226h130l-10 14H0z" style={f('--c3', .35)} />
        {[[330, 30], [360, 70], [300, 90], [380, 130], [340, 170], [230, 30], [200, 70]].map(([x, y], i) => <circle key={i} cx={x} cy={y} r="1.3" style={f('--c3', .5)} />)}
      </>}
    </svg>
  )
}

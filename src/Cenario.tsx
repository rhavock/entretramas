// Cenários ilustrados das skins: desenhos vetoriais feitos no próprio site, tingidos com as cores de cada paleta.
import type React from 'react'

export type Cena = 'colinas' | 'mar' | 'noite' | 'vila' | 'biblioteca' | 'aurora' | 'deserto' | 'cosmos' | 'cidade' | 'alvorada'
/** cenários pintados: têm cores próprias (degradês e camadas), em vez de serem tingidos pela paleta */
export const PINTADAS = new Set<Cena>(['aurora', 'deserto', 'cosmos', 'cidade', 'alvorada'])
/** pontos espalhados sempre do mesmo jeito (estrelas, janelas), sem sorteio a cada desenho */
const pontos = (n: number, semente: number, w = 400, h = 240) => Array.from({ length: n }, (_, i) => { const a = Math.sin((i + 1) * 12.9898 * semente) * 43758.5453, b = Math.sin((i + 1) * 78.233 * semente) * 12543.123; return [(a - Math.floor(a)) * w, (b - Math.floor(b)) * h, i] as const })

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
      {cena === 'aurora' && <>
        <defs>
          <linearGradient id="au-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#040b1a" /><stop offset=".6" stopColor="#0b2a3c" /><stop offset="1" stopColor="#134a52" /></linearGradient>
          <linearGradient id="au-faixa" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#7dffc8" stopOpacity="0" /><stop offset=".45" stopColor="#5ff0b8" stopOpacity=".75" /><stop offset="1" stopColor="#3aa0e0" stopOpacity="0" /></linearGradient>
          <linearGradient id="au-faixa2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c08cff" stopOpacity="0" /><stop offset=".5" stopColor="#a070f0" stopOpacity=".5" /><stop offset="1" stopColor="#5ff0b8" stopOpacity="0" /></linearGradient>
          <filter id="au-nevoa" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="7" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#au-ceu)" />
        {pontos(70, 1.7, 400, 150).map(([x, y, i]) => <circle key={i} cx={x} cy={y} r={i % 5 ? .7 : 1.2} fill="#fff" opacity={.35 + (i % 4) * .15} />)}
        <g filter="url(#au-nevoa)">
          <path d="M-20 60C60 10 120 90 200 46s150-10 240 30v60C340 96 280 150 200 110S60 150-20 120z" fill="url(#au-faixa)" />
          <path d="M-20 30C80 70 150 0 240 40s120 20 200-10v50c-90 40-130-10-210 20S70 110-20 80z" fill="url(#au-faixa2)" />
        </g>
        <path d="M0 176l46-40 30 22 44-52 40 44 34-26 52 46 40-30 54 44 60-36v92H0z" fill="#0a2030" />
        <path d="M0 196l70-30 50 20 70-34 60 36 60-22 90 34v40H0z" fill="#071722" />
        <rect y="210" width="400" height="30" fill="#0d3a44" opacity=".55" />
        <path d="M60 220h70M170 226h110M300 218h60" stroke="#7dffc8" strokeWidth="1.2" opacity=".35" strokeLinecap="round" />
        {[30, 52, 340, 362, 380].map((x, i) => <path key={i} d={`M${x} 212l-7 0 7-${16 + (i % 3) * 5} 7 ${16 + (i % 3) * 5}z`} fill="#04111a" />)}
      </>}
      {cena === 'deserto' && <>
        <defs>
          <linearGradient id="de-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#241238" /><stop offset=".42" stopColor="#8a3355" /><stop offset=".7" stopColor="#e8794a" /><stop offset="1" stopColor="#f7c06a" /></linearGradient>
          <radialGradient id="de-sol" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fff3c4" /><stop offset=".35" stopColor="#ffd27a" /><stop offset="1" stopColor="#ff9a4a" stopOpacity="0" /></radialGradient>
          <linearGradient id="de-duna" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#c0583a" /><stop offset="1" stopColor="#4a1f33" /></linearGradient>
          <linearGradient id="de-duna2" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#7a2f38" /><stop offset="1" stopColor="#24101f" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#de-ceu)" />
        {pontos(30, 2.3, 400, 70).map(([x, y, i]) => <circle key={i} cx={x} cy={y} r=".8" fill="#fff" opacity={.25 + (i % 3) * .15} />)}
        <circle cx="270" cy="150" r="70" fill="url(#de-sol)" />
        <circle cx="270" cy="150" r="20" fill="#fff6d6" />
        <path d="M0 150c40-10 70-4 100 6s60 4 90-8 70-10 110 2 60 6 100-4v94H0z" fill="#b5523f" opacity=".7" />
        <path d="M0 176c70-34 130-30 190 0 50 24 120 20 210-16v80H0z" fill="url(#de-duna)" />
        <path d="M0 212c80-40 170-36 250-6 60 20 100 14 150-4v38H0z" fill="url(#de-duna2)" />
        <path d="M0 176c70-34 130-30 190 0" fill="none" stroke="#ffc98a" strokeWidth="1" opacity=".5" />
        <path d="M96 196v-26m0 10c-8 0-9-4-9-10m9 16c8 0 9-5 9-12" fill="none" stroke="#1c0c18" strokeWidth="3.4" strokeLinecap="round" />
      </>}
      {cena === 'cosmos' && <>
        <defs>
          <radialGradient id="co-ceu" cx=".7" cy=".3" r="1"><stop offset="0" stopColor="#1d2a6a" /><stop offset=".5" stopColor="#0a1030" /><stop offset="1" stopColor="#04050f" /></radialGradient>
          <radialGradient id="co-planeta" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#f6d79a" /><stop offset=".5" stopColor="#d08a4a" /><stop offset="1" stopColor="#4a2030" /></radialGradient>
          <radialGradient id="co-nuvem" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#5a78e0" stopOpacity=".55" /><stop offset="1" stopColor="#5a78e0" stopOpacity="0" /></radialGradient>
          <radialGradient id="co-nuvem2" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#e0a060" stopOpacity=".35" /><stop offset="1" stopColor="#e0a060" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="400" height="240" fill="url(#co-ceu)" />
        <ellipse cx="120" cy="90" rx="170" ry="70" fill="url(#co-nuvem)" transform="rotate(-18 120 90)" />
        <ellipse cx="250" cy="170" rx="150" ry="50" fill="url(#co-nuvem2)" transform="rotate(-18 250 170)" />
        {pontos(140, 3.1).map(([x, y, i]) => <circle key={i} cx={x} cy={y} r={i % 9 ? .6 : 1.4} fill={i % 7 ? '#fff' : '#ffe2a8'} opacity={.3 + (i % 5) * .14} />)}
        <ellipse cx="306" cy="76" rx="74" ry="13" fill="none" stroke="#f1d9a8" strokeWidth="3" opacity=".55" transform="rotate(-20 306 76)" />
        <circle cx="306" cy="76" r="38" fill="url(#co-planeta)" />
        <path d="M239 100a74 13 -20 0 0 134-48" fill="none" stroke="#f6e3bd" strokeWidth="3" opacity=".85" />
        <circle cx="78" cy="178" r="9" fill="#9aa8d8" opacity=".8" /><circle cx="75" cy="175" r="9" fill="#0a1030" opacity=".5" />
      </>}
      {cena === 'cidade' && <>
        <defs>
          <linearGradient id="ci-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0d0a1e" /><stop offset=".55" stopColor="#3a1f5a" /><stop offset=".85" stopColor="#a04a78" /><stop offset="1" stopColor="#f0a060" /></linearGradient>
          <linearGradient id="ci-rio" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5a2f6a" /><stop offset="1" stopColor="#120c22" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#ci-ceu)" />
        {pontos(40, 4.7, 400, 90).map(([x, y, i]) => <circle key={i} cx={x} cy={y} r=".7" fill="#fff" opacity={.3 + (i % 3) * .2} />)}
        <circle cx="86" cy="54" r="16" fill="#fbe9c0" opacity=".9" />
        {[[0, 120, 34], [30, 98, 26], [60, 132, 30], [96, 86, 22], [122, 110, 36], [164, 76, 24], [192, 124, 30], [226, 94, 28], [258, 114, 34], [296, 70, 22], [322, 104, 32], [358, 126, 42]].map(([x, y, w], i) => <rect key={i} x={x} y={y} width={w} height={200 - y} fill="#2a1a44" opacity=".75" />)}
        {[[10, 150, 40], [48, 128, 30], [84, 160, 36], [126, 136, 28], [158, 152, 44], [208, 122, 30], [244, 146, 38], [288, 132, 26], [318, 156, 40], [362, 140, 38]].map(([x, y, w], i) => <g key={i}><rect x={x} y={y} width={w} height={200 - y} fill="#120c22" />{pontos(Math.floor(w / 4), 5.3 + i, w - 8, 190 - y).map(([a, b, k]) => <rect key={k} x={x + 4 + Math.floor(a / 5) * 5} y={y + 5 + Math.floor(b / 7) * 7} width="2.4" height="3.4" fill={k % 3 ? '#ffd27a' : '#ffb0d0'} opacity=".9" />)}</g>)}
        <path d="M296 70v-16M170 76v-12" stroke="#2a1a44" strokeWidth="2" />
        <rect y="200" width="400" height="40" fill="url(#ci-rio)" />
        <path d="M20 210h60M110 218h90M230 208h70M320 222h60M60 230h120" stroke="#ffc98a" strokeWidth="1.2" opacity=".4" strokeLinecap="round" />
      </>}
      {cena === 'alvorada' && <>
        <defs>
          <linearGradient id="al-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#9db8dc" /><stop offset=".5" stopColor="#f3cdbc" /><stop offset="1" stopColor="#fbe6c8" /></linearGradient>
          <radialGradient id="al-sol" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#fffbe6" /><stop offset=".4" stopColor="#ffe0a8" stopOpacity=".8" /><stop offset="1" stopColor="#ffd09a" stopOpacity="0" /></radialGradient>
          <linearGradient id="al-serra" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8fa3c8" /><stop offset="1" stopColor="#d9c3c8" /></linearGradient>
          <linearGradient id="al-serra2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#5a7098" /><stop offset="1" stopColor="#b59aa8" /></linearGradient>
          <filter id="al-nevoa" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="5" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#al-ceu)" />
        <circle cx="140" cy="128" r="80" fill="url(#al-sol)" />
        <path d="M250 50c10-8 26-8 34 0 10-4 20 0 22 8h-64c0-4 2-8 8-8zM40 76c8-6 20-6 26 0 8-3 16 0 18 6H34c0-3 2-6 6-6z" fill="#fff" opacity=".75" />
        <path d="M0 160l60-54 34 26 50-66 46 52 40-30 60 60 50-34 60 46v80H0z" fill="url(#al-serra)" />
        <path d="M144 66l-14 18 10-4 6 8 6-10 8 4z" fill="#fff" opacity=".85" />
        <ellipse cx="200" cy="172" rx="230" ry="12" fill="#fff" opacity=".7" filter="url(#al-nevoa)" />
        <path d="M0 196l70-40 60 30 70-46 80 50 50-24 70 34v40H0z" fill="url(#al-serra2)" />
        <path d="M0 222c100-24 220-24 400-8v26H0z" fill="#3d5574" />
        {[24, 44, 60, 330, 350, 372].map((x, i) => <path key={i} d={`M${x} 224l-6 0 6-${14 + (i % 3) * 5} 6 ${14 + (i % 3) * 5}z`} fill="#2c3f5a" />)}
      </>}
    </svg>
  )
}

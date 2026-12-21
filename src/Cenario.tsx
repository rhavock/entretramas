// Cenários ilustrados das skins: desenhos vetoriais feitos no próprio site, tingidos com as cores de cada paleta.
import type React from 'react'

export type Cena = 'colinas' | 'mar' | 'noite' | 'vila' | 'biblioteca' | 'aurora' | 'deserto' | 'cosmos' | 'cidade' | 'alvorada' | 'chuva' | 'floresta' | 'reino' | 'cafe' | 'oriente' | 'mansao' | 'refugio' | 'florestalunar' | 'mestres' | 'santuario'
/** cenários pintados: têm cores próprias (degradês e camadas), em vez de serem tingidos pela paleta */
export const PINTADAS = new Set<Cena>(['aurora', 'deserto', 'cosmos', 'cidade', 'alvorada', 'chuva', 'floresta', 'reino', 'cafe', 'oriente', 'mansao', 'refugio', 'florestalunar', 'mestres', 'santuario'])
/** pontos espalhados sempre do mesmo jeito (estrelas, janelas), sem sorteio a cada desenho */
const pontos = (n: number, semente: number, w = 400, h = 240) => Array.from({ length: n }, (_, i) => { const a = Math.sin((i + 1) * 12.9898 * semente) * 43758.5453, b = Math.sin((i + 1) * 78.233 * semente) * 12543.123; return [(a - Math.floor(a)) * w, (b - Math.floor(b)) * h, i] as const })

/** Um cenário. As cores vêm de --c1 (fundo), --c2 (cor forte) e --c3 (detalhe), postas por quem o usa. */
/** As gotas da chuva, desenhadas duas vezes para que a queda emende sem costura quando o cenário anda (RF08). */
const Gotas = () => <>{pontos(150, 6.4).map(([x, y, i]) => <path key={i} d={`M${x} ${y}l-2 ${5 + (i % 4) * 3}`} stroke="#cfe6ff" strokeWidth=".55" opacity={.14 + (i % 4) * .09} strokeLinecap="round" />)}</>
const Garoa = () => <>{pontos(90, 11.2).map(([x, y, i]) => <path key={i} d={`M${x} ${y}l-1.2 ${3 + (i % 3) * 2}`} stroke="#dfeeff" strokeWidth=".4" opacity={.1 + (i % 3) * .06} strokeLinecap="round" />)}</>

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
          <path className="cen-aurora" d="M-20 60C60 10 120 90 200 46s150-10 240 30v60C340 96 280 150 200 110S60 150-20 120z" fill="url(#au-faixa)" />
          <path className="cen-aurora dois" d="M-20 30C80 70 150 0 240 40s120 20 200-10v50c-90 40-130-10-210 20S70 110-20 80z" fill="url(#au-faixa2)" />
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
      {cena === 'chuva' && <>
        <defs>
          <linearGradient id="ch-noite" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#070d18" /><stop offset=".5" stopColor="#0f1f30" /><stop offset="1" stopColor="#17303f" /></linearGradient>
          <radialGradient id="ch-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffcf8a" stopOpacity=".5" /><stop offset="1" stopColor="#ffcf8a" stopOpacity="0" /></radialGradient>
          <filter id="ch-longe" x="-10%" y="-10%" width="120%" height="120%"><feGaussianBlur stdDeviation="3.4" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#ch-noite)" />
        <g filter="url(#ch-longe)" opacity=".85">
          {[[0,132,30],[26,112,22],[52,142,26],[82,120,20],[108,138,28],[142,104,24],[172,134,22],[200,118,26],[232,140,30],[266,110,22],[294,136,26],[324,122,30],[360,140,34]].map(([x,y,w],i) => <g key={i}><rect x={x} y={y} width={w} height={210-(y as number)} fill="#0b1626" />{pontos(Math.max(4, Math.floor((w as number)/5)), 9.1+i, (w as number)-7, 196-(y as number)).map(([a,b,k]) => <rect key={k} x={(x as number)+4+Math.floor(a/5)*5} y={(y as number)+6+Math.floor(b/8)*8} width="2.2" height="3" fill={k%4 ? '#ffc87a' : '#9fd0ff'} opacity={k%3 ? .7 : .3} />)}</g>)}
          <ellipse cx="124" cy="206" rx="110" ry="22" fill="url(#ch-halo)" />
          <ellipse cx="320" cy="202" rx="90" ry="18" fill="url(#ch-halo)" />
        </g>
        <path d="M0 206c70-6 150-8 400-2v36H0z" fill="#060b12" />
        <path d="M30 220h90M170 228h130M320 216h70" stroke="#ffc87a" strokeWidth="1.1" opacity=".25" strokeLinecap="round" />
        <g className="cen-chuva"><Gotas /><g transform="translate(0,-240)"><Gotas /></g></g>
        <g className="cen-chuva lenta"><Garoa /><g transform="translate(0,-240)"><Garoa /></g></g>
      </>}
      {cena === 'floresta' && <>
        <defs>
          <linearGradient id="fl-ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#0b1a14" /><stop offset=".5" stopColor="#13291f" /><stop offset="1" stopColor="#1b3426" /></linearGradient>
          <radialGradient id="fl-lua" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#e8f6e2" stopOpacity=".9" /><stop offset=".3" stopColor="#bcd9c0" stopOpacity=".35" /><stop offset="1" stopColor="#8fb89c" stopOpacity="0" /></radialGradient>
          <filter id="fl-nevoa" x="-20%" y="-50%" width="140%" height="200%"><feGaussianBlur stdDeviation="9" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#fl-ar)" />
        <circle cx="206" cy="62" r="90" fill="url(#fl-lua)" />
        <circle cx="206" cy="62" r="17" fill="#eef7ea" opacity=".85" />
        {[[26,13],[58,9],[96,16],[132,8],[168,11],[214,10],[252,15],[292,9],[330,14],[372,11]].map(([x,w],i) => <g key={i} opacity={.55+(i%3)*.2}><path d={`M${x} 240V${40+(i%4)*22}c0-6 ${(i%2?-1:1)*5} -14 ${(i%2?-1:1)*2} -20`} stroke="#07130e" strokeWidth={w as number} fill="none" strokeLinecap="round" /><path d={`M${x} ${90+(i%3)*18}l${(i%2?-1:1)*22} -18M${x} ${130+(i%3)*14}l${(i%2?1:-1)*18} -14`} stroke="#07130e" strokeWidth={Math.max(2,(w as number)/3)} strokeLinecap="round" /></g>)}
        <ellipse className="cen-nevoa" cx="200" cy="186" rx="250" ry="26" fill="#9dc4ae" opacity=".22" filter="url(#fl-nevoa)" />
        <ellipse className="cen-nevoa volta" cx="120" cy="214" rx="210" ry="20" fill="#bcd9c0" opacity=".16" filter="url(#fl-nevoa)" />
        <path d="M0 220c90-14 200-16 400-4v24H0z" fill="#05100b" />
        {pontos(16, 7.7, 400, 200).map(([x,y,i]) => <circle key={i} cx={x} cy={y} r={i%4 ? 1 : 1.8} fill="#cfe8a8" opacity={.3+(i%3)*.25} />)}
      </>}
      {cena === 'reino' && <>
        <defs>
          <linearGradient id="re-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a3a6a" /><stop offset=".45" stopColor="#7a6a9c" /><stop offset=".8" stopColor="#d8a8a0" /><stop offset="1" stopColor="#f0d2ae" /></linearGradient>
          <linearGradient id="re-rocha" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a4466" /><stop offset="1" stopColor="#1e1a30" /></linearGradient>
          <filter id="re-nevoa" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="8" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#re-ceu)" />
        {pontos(34, 2.9, 400, 90).map(([x,y,i]) => <circle key={i} cx={x} cy={y} r=".8" fill="#fff" opacity={.2+(i%3)*.2} />)}
        <circle cx="318" cy="72" r="20" fill="#f6ecd2" opacity=".55" />
        <path d="M0 150l70-24 60 18 80-30 70 26 60-18 60 22v96H0z" fill="#6a6490" opacity=".45" />
        <g fill="#2a2546">
          <path d="M150 196V98h100v98z" />
          <path d="M138 110h20v86h-20zM242 110h20v86h-20zM192 76h16v120h-16z" />
          <path d="M132 110l16-26 16 26zM236 110l16-26 16 26zM186 76l14-24 14 24z" />
          <path d="M126 196h148v10H126z" />
        </g>
        <g fill="#f3c678" opacity=".9">
          <rect x="144" y="130" width="8" height="12" rx="4" /><rect x="248" y="130" width="8" height="12" rx="4" />
          <rect x="172" y="146" width="9" height="14" rx="4.5" /><rect x="219" y="146" width="9" height="14" rx="4.5" />
          <rect x="196" y="100" width="8" height="12" rx="4" />
        </g>
        <path d="M100 206l40-14 62 10 60-12 44 16 94-10v44H0v-30z" fill="url(#re-rocha)" />
        <ellipse cx="200" cy="202" rx="230" ry="18" fill="#e4d2e8" opacity=".5" filter="url(#re-nevoa)" />
        <path d="M208 52v24M208 52l18 6-18 6" stroke="#f3c678" strokeWidth="2.4" fill="none" strokeLinecap="round" />
      </>}
      {cena === 'cafe' && <>
        <defs>
          <linearGradient id="ca-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2e3a5c" /><stop offset=".5" stopColor="#8a6a78" /><stop offset="1" stopColor="#e0a878" /></linearGradient>
          <radialGradient id="ca-lampiao" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffd9a0" stopOpacity=".75" /><stop offset="1" stopColor="#ffd9a0" stopOpacity="0" /></radialGradient>
        </defs>
        <rect width="400" height="240" fill="url(#ca-ceu)" />
        <path d="M0 26h400v180H0z" fill="#4a3346" opacity=".92" />
        {[[14,44],[14,96],[62,44],[62,96],[300,40],[300,92],[350,40],[350,92]].map(([x,y],i) => <g key={i}><rect x={x} y={y} width="30" height="38" rx="2" fill="#f6cf8e" opacity={i%3 ? .82 : .4} /><rect x={(x as number)+14} y={y} width="2" height="38" fill="#4a3346" opacity=".6" /></g>)}
        <rect x="120" y="150" width="160" height="56" fill="#2e1f2e" />
        <rect x="134" y="158" width="46" height="48" rx="3" fill="#f3c88a" opacity=".9" />
        <rect x="220" y="158" width="46" height="48" rx="3" fill="#f3c88a" opacity=".75" />
        <rect x="186" y="162" width="28" height="44" rx="2" fill="#6a3b3b" />
        <path d="M110 150h180l-8-34H118z" fill="#8f4a46" />
        {[0,1,2,3,4,5,6,7].map(i => <path key={i} d={`M${120+i*21} 116h11l-8 34h-11z`} fill="#f3e3cf" opacity=".9" />)}
        <path d="M110 150h180v6H110z" fill="#6a2f33" />
        <text x="200" y="140" textAnchor="middle" fill="#f6e4c8" opacity=".85" style={{ font: 'italic 600 13px Georgia, serif' }}>Café</text>
        <path d="M0 206h400v34H0z" fill="#2a2030" />
        <ellipse cx="76" cy="214" rx="76" ry="16" fill="url(#ca-lampiao)" />
        <g fill="#140f1c">
          <rect x="44" y="200" width="46" height="4" rx="2" /><rect x="65" y="202" width="5" height="26" /><rect x="52" y="226" width="30" height="4" rx="2" />
          <rect x="30" y="192" width="4" height="34" /><path d="M24 192h16l-3-10H27z" />
          <rect x="100" y="192" width="4" height="34" /><path d="M94 192h16l-3-10H97z" />
          <rect x="316" y="202" width="40" height="4" rx="2" /><rect x="334" y="204" width="4" height="24" /><rect x="322" y="226" width="28" height="3.6" rx="1.8" />
          <rect x="302" y="196" width="3.6" height="30" /><path d="M297 196h14l-3-9h-8z" />
        </g>
        <circle cx="67" cy="196" r="4" fill="#f6e4c8" opacity=".9" />
        <path d="M74 110v96" stroke="#140f1c" strokeWidth="4" />
        <path d="M66 110h16l-2 8h-12z" fill="#140f1c" />
        <circle cx="74" cy="100" r="10" fill="#ffe3b0" />
        <circle cx="74" cy="100" r="22" fill="url(#ca-lampiao)" />
        <path d="M20 214h50M150 222h120M300 212h80" stroke="#f6d8b8" strokeWidth="1.1" opacity=".25" strokeLinecap="round" />
      </>}
      {cena === 'oriente' && <>
        <defs>
          <linearGradient id="or-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d2b3a" /><stop offset=".45" stopColor="#5a5a76" /><stop offset=".78" stopColor="#c58a7a" /><stop offset="1" stopColor="#efc9a0" /></linearGradient>
          <linearGradient id="or-agua" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#c08a78" /><stop offset="1" stopColor="#2a2c42" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#or-ceu)" />
        <circle cx="300" cy="74" r="30" fill="#f8e6cf" opacity=".85" />
        <path d="M0 150c60-18 110-10 160 6 50 16 110 10 240-16v24H0z" fill="#3a3c58" opacity=".6" />
        <g fill="#2a1c28">
          <rect x="88" y="150" width="8" height="46" /><rect x="152" y="150" width="8" height="46" />
          <path d="M76 148h96l-10-12H86z" /><path d="M70 136h108l-12-14H82z" />
          <rect x="100" y="158" width="48" height="38" /><rect x="84" y="118" width="80" height="6" rx="3" />
        </g>
        <rect x="108" y="164" width="32" height="26" fill="#f6b78a" opacity=".85" />
        {[[200,96],[230,84],[262,100]].map(([x,y],i) => <g key={i}><path d={`M${x} ${y}v-18`} stroke="#2a1c28" strokeWidth="1.4" /><ellipse cx={x} cy={y} rx="8" ry="11" fill="#e2644a" opacity=".92" /><ellipse cx={x} cy={(y as number)-1} rx="4" ry="6" fill="#ffcf9a" opacity=".8" /></g>)}
        <g stroke="#6a2f33" strokeWidth="3.2" fill="none" strokeLinecap="round">
          <path d="M344 196V120" /><path d="M344 150c-14-10-22-24-24-40M344 134c12-8 20-20 22-34" />
        </g>
        {pontos(34, 5.9, 90, 80).map(([x,y,i]) => <circle key={i} cx={304+x*.7} cy={86+y*.7} r={2+(i%3)} fill={i%2 ? '#e2644a' : '#f0996a'} opacity=".75" />)}
        <rect y="196" width="400" height="44" fill="url(#or-agua)" />
        <path d="M20 208h80M140 216h120M290 206h90M60 228h150" stroke="#f6d8b8" strokeWidth="1.2" opacity=".35" strokeLinecap="round" />
        <ellipse cx="124" cy="206" rx="34" ry="5" fill="#1a1422" opacity=".5" />
      </>}
      {cena === 'mansao' && <>
        <defs>
          <linearGradient id="ma-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#101320" /><stop offset=".6" stopColor="#242a38" /><stop offset="1" stopColor="#3b3b42" /></linearGradient>
          <radialGradient id="ma-lua" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#dfe6ea" stopOpacity=".8" /><stop offset="1" stopColor="#dfe6ea" stopOpacity="0" /></radialGradient>
          <filter id="ma-nevoa" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="8" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#ma-ceu)" />
        <circle cx="96" cy="56" r="58" fill="url(#ma-lua)" />
        <circle cx="96" cy="56" r="21" fill="#e8eef0" opacity=".92" />
        {pontos(40, 4.1, 400, 110).map(([x,y,i]) => <circle key={i} cx={x} cy={y} r=".7" fill="#fff" opacity={.2+(i%3)*.18} />)}
        {[[40,22],[70,30],[104,18]].map(([x,w],i) => <path key={i} d={`M${x} 60q${w} 10 ${(w as number)*2} 0`} stroke="#0c0f18" strokeWidth="7" fill="none" opacity=".8" />)}
        <g fill="#161a26">
          <path d="M160 206V110h120v96z" />
          <path d="M150 110l70-46 70 46z" />
          <path d="M196 158h48v48h-48z" />
          <path d="M282 134h26v72h-26zM276 134l13-16 13 16z" />
        </g>
        <g fill="#f0b45a" opacity=".55">
          <rect x="176" y="126" width="16" height="20" /><rect x="248" y="126" width="16" height="20" />
          <path d="M214 82h12v16h-12z" />
        </g>
        <path d="M176 126h16v20h-16zM248 126h16v20h-16z" fill="none" stroke="#0a0c14" strokeWidth="3" />
        <path d="M184 126v20M256 126v20M176 136h16M248 136h16" stroke="#0a0c14" strokeWidth="2" />
        <g stroke="#0b0d16" strokeWidth="4" fill="none" strokeLinecap="round">
          <path d="M66 206V128" /><path d="M66 164c-16-10-24-26-22-44M66 146c16-8 26-22 26-40M66 176c14-6 24-16 28-28" />
        </g>
        <path d="M0 206c90-10 200-12 400-2v36H0z" fill="#0c0e16" />
        <ellipse className="cen-nevoa" cx="200" cy="202" rx="240" ry="20" fill="#9aa6b0" opacity=".3" filter="url(#ma-nevoa)" />
        <ellipse className="cen-nevoa volta" cx="110" cy="222" rx="190" ry="14" fill="#9aa6b0" opacity=".22" filter="url(#ma-nevoa)" />
        {[120,140,300,322].map((x,i) => <path key={i} d={`M${x} 208l-5 0 5-${12+(i%3)*4} 5 ${12+(i%3)*4}z`} fill="#0a0c14" />)}
      </>}

      {/* Os quatro cenários de recompensa (RF10). Cada um é um degrau: o canto de quem começa, a mata de quem persiste,
          a biblioteca de quem domina e o santuário de quem fez carreira. Todos pintados, com cores próprias. */}
      {cena === 'refugio' && <>
        <defs>
          <linearGradient id="rf-par" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#2a1c12" /><stop offset="1" stopColor="#190f09" /></linearGradient>
          <radialGradient id="rf-luz" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffd9a0" stopOpacity=".85" /><stop offset=".45" stopColor="#e8a95c" stopOpacity=".3" /><stop offset="1" stopColor="#c07c38" stopOpacity="0" /></radialGradient>
          <linearGradient id="rf-noite" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#101a2e" /><stop offset="1" stopColor="#24324a" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#rf-par)" />
        <rect x="232" y="34" width="132" height="116" rx="5" fill="url(#rf-noite)" />
        {pontos(18, 4.1, 120, 100).map(([x,y,i]) => <circle key={i} cx={240 + x} cy={40 + y} r={i%4 ? .9 : 1.5} fill="#e8eeff" opacity={.3+(i%3)*.25} />)}
        <circle cx="330" cy="68" r="13" fill="#f2eede" opacity=".75" />
        <g stroke="#4a3620" strokeWidth="5" fill="none"><rect x="232" y="34" width="132" height="116" rx="5" /><path d="M298 34v116M232 92h132" /></g>
        <ellipse className="cen-chama" cx="150" cy="104" rx="118" ry="96" fill="url(#rf-luz)" />
        <path d="M0 150h400v90H0z" fill="#20150d" />
        <rect x="42" y="142" width="196" height="12" rx="3" fill="#6b4a28" />
        <rect x="56" y="154" width="12" height="60" fill="#4a3219" /><rect x="212" y="154" width="12" height="60" fill="#4a3219" />
        <g fill="#f3e4c6"><rect x="96" y="120" width="70" height="22" rx="2" transform="rotate(-4 131 131)" /><rect x="104" y="112" width="58" height="16" rx="2" transform="rotate(3 133 120)" opacity=".8" /></g>
        <path d="M150 112l3-26" stroke="#8a6a3c" strokeWidth="2.6" strokeLinecap="round" />
        <g fill="#c58a3c"><rect x="60" y="104" width="10" height="38" rx="3" /><ellipse cx="65" cy="100" rx="17" ry="11" /></g>
        <circle className="cen-chama rapida" cx="65" cy="100" r="7" fill="#ffe2a8" opacity=".9" />
        <g fill="#7a5530">{[[182,112],[194,108],[205,114]].map(([x,h],i) => <rect key={i} x={x} y={142-h+28} width="9" height={h-86} rx="1.5" />)}</g>
      </>}

      {cena === 'florestalunar' && <>
        <defs>
          <linearGradient id="fu-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060e1c" /><stop offset=".55" stopColor="#102236" /><stop offset="1" stopColor="#1b3344" /></linearGradient>
          <radialGradient id="fu-lua" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#ffffff" stopOpacity=".95" /><stop offset=".22" stopColor="#d6e8f6" stopOpacity=".5" /><stop offset="1" stopColor="#8fb6d4" stopOpacity="0" /></radialGradient>
          <filter id="fu-nev" x="-20%" y="-60%" width="140%" height="220%"><feGaussianBlur stdDeviation="10" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#fu-ceu)" />
        {pontos(42, 5.3, 400, 140).map(([x,y,i]) => <circle key={i} cx={x} cy={y} r={i%5 ? .9 : 1.6} fill="#eaf4ff" opacity={.25+(i%4)*.2} />)}
        <circle cx="200" cy="74" r="86" fill="url(#fu-lua)" />
        <circle cx="200" cy="74" r="25" fill="#f4fbff" opacity=".92" />
        <circle cx="208" cy="68" r="5" fill="#d8e8f4" opacity=".5" /><circle cx="192" cy="82" r="3.4" fill="#d8e8f4" opacity=".45" />
        <path d="M0 196c70-10 140-12 200-6 64 6 130 4 200-6v56H0z" fill="#0a1824" />
        {[[18,11],[52,8],[88,14],[128,9],[160,7],[244,8],[276,13],[314,9],[352,12],[386,8]].map(([x,w],i) => (
          <g key={i} opacity={.6+(i%3)*.15}>
            <path d={`M${x} 214V${56+(i%4)*26}`} stroke="#061018" strokeWidth={w as number} strokeLinecap="round" />
            <path d={`M${x} ${100+(i%3)*20}l${(i%2?-1:1)*24} -20M${x} ${142+(i%3)*16}l${(i%2?1:-1)*19} -16`} stroke="#061018" strokeWidth={Math.max(2,(w as number)/3)} strokeLinecap="round" />
            <path d={`M${x} ${100+(i%3)*20}l${(i%2?-1:1)*24} -20`} stroke="#9fd0e8" strokeWidth="1" opacity=".5" />
          </g>
        ))}
        <ellipse className="cen-nevoa" cx="200" cy="190" rx="250" ry="24" fill="#bcd9ea" opacity=".2" filter="url(#fu-nev)" />
        <ellipse className="cen-nevoa volta" cx="140" cy="216" rx="200" ry="18" fill="#d6ecf6" opacity=".14" filter="url(#fu-nev)" />
        {pontos(14, 9.1, 360, 90).map(([x,y,i]) => <circle key={i} cx={20+x} cy={120+y} r={i%3 ? 1.2 : 2} fill="#cfeaff" opacity={.35+(i%3)*.2} />)}
      </>}

      {cena === 'mestres' && <>
        <defs>
          <linearGradient id="me-ar" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1c1206" /><stop offset=".6" stopColor="#2b1d0c" /><stop offset="1" stopColor="#140d05" /></linearGradient>
          <radialGradient id="me-domo" cx=".5" cy="0" r="1"><stop offset="0" stopColor="#ffdf9e" stopOpacity=".55" /><stop offset=".5" stopColor="#c99a44" stopOpacity=".16" /><stop offset="1" stopColor="#8a6a28" stopOpacity="0" /></radialGradient>
          <linearGradient id="me-chao" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#4a3317" /><stop offset="1" stopColor="#1d1308" /></linearGradient>
        </defs>
        <rect width="400" height="240" fill="url(#me-ar)" />
        <path d="M60 240V86a140 140 0 01280 0v154z" fill="url(#me-domo)" />
        <path d="M118 240V92a82 82 0 01164 0v148z" fill="#0f0a04" opacity=".55" />
        <g fill="#2a1c0a">
          <rect x="4" y="44" width="92" height="178" rx="3" /><rect x="304" y="44" width="92" height="178" rx="3" />
          <rect x="106" y="70" width="52" height="152" rx="3" /><rect x="242" y="70" width="52" height="152" rx="3" />
        </g>
        {[[10,52],[10,92],[10,132],[10,172],[310,52],[310,92],[310,132],[310,172],[112,80],[112,124],[112,168],[248,80],[248,124],[248,168]].map(([x,y],i) => (
          <g key={i}>
            <rect x={x} y={y} width={x===10||x===310 ? 80 : 40} height="32" fill="#120c04" />
            {Array.from({ length: x===10||x===310 ? 11 : 5 }, (_, k) => <rect key={k} x={x + 3 + k * 7} y={y + 6 + (k % 3)} width="5" height={26 - (k % 3)} rx="1" fill={['#b8863c','#8a5e2a','#c9a24a','#6f4a22','#d8b05e'][(i + k) % 5]} opacity=".95" />)}
            <rect x={x} y={y + 32} width={x===10||x===310 ? 80 : 40} height="4" fill="#4a3317" />
          </g>
        ))}
        <path d="M172 240V150h56v90z" fill="#120c04" />
        <path d="M172 150a28 28 0 0156 0z" fill="#e8c57a" opacity=".3" />
        <path d="M0 222h400v18H0z" fill="url(#me-chao)" />
        <ellipse cx="200" cy="232" rx="120" ry="12" fill="#f0cf8a" opacity=".16" />
        <g fill="#f2d99a" opacity=".85"><circle cx="200" cy="54" r="7" /><path d="M200 61v16" stroke="#8a6a28" strokeWidth="2" /></g>
      </>}

      {cena === 'santuario' && <>
        <defs>
          <linearGradient id="sa-ceu" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#060818" /><stop offset=".5" stopColor="#101c3a" /><stop offset="1" stopColor="#1d3350" /></linearGradient>
          <radialGradient id="sa-halo" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#dff4ff" stopOpacity=".9" /><stop offset=".35" stopColor="#8fd4f0" stopOpacity=".3" /><stop offset="1" stopColor="#5aa8d0" stopOpacity="0" /></radialGradient>
          <linearGradient id="sa-col" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#cfe6f4" /><stop offset=".5" stopColor="#8fb8d4" /><stop offset="1" stopColor="#5d87a8" /></linearGradient>
          <filter id="sa-bri" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="5" /></filter>
        </defs>
        <rect width="400" height="240" fill="url(#sa-ceu)" />
        {pontos(56, 3.3, 400, 180).map(([x,y,i]) => <circle key={i} cx={x} cy={y} r={i%6 ? .9 : 1.8} fill="#eaf6ff" opacity={.2+(i%4)*.2} />)}
        <circle cx="200" cy="96" r="78" fill="url(#sa-halo)" />
        <g opacity=".9">
          <path d="M200 48l22 44-22 44-22-44z" fill="#e6f6ff" opacity=".55" />
          <path d="M200 48l22 44-22 44-22-44z" fill="none" stroke="#dff4ff" strokeWidth="1.4" />
          <path d="M178 92h44" stroke="#bfe6f8" strokeWidth="1" opacity=".7" />
        </g>
        <ellipse cx="200" cy="92" rx="46" ry="46" fill="#9fe0f8" opacity=".18" filter="url(#sa-bri)" />
        {[36,84,316,364].map((x,i) => (
          <g key={i}>
            <rect x={x-11} y={64+(i%2)*10} width="22" height={150-(i%2)*10} fill="url(#sa-col)" opacity=".9" />
            <rect x={x-15} y={58+(i%2)*10} width="30" height="8" rx="2" fill="#dff0fa" />
            <rect x={x-15} y="212" width="30" height="8" rx="2" fill="#b9d6e8" />
          </g>
        ))}
        <path d="M0 212h400v28H0z" fill="#0c1628" />
        <path d="M110 240l90-44 90 44z" fill="#16304a" opacity=".8" />
        <ellipse cx="200" cy="214" rx="150" ry="14" fill="#9fe0f8" opacity=".16" filter="url(#sa-bri)" />
        {pontos(12, 6.6, 300, 60).map(([x,y,i]) => <circle key={i} cx={50+x} cy={140+y} r={i%3 ? 1 : 1.8} fill="#dff4ff" opacity={.4+(i%3)*.2} />)}
      </>}
    </svg>
  )
}

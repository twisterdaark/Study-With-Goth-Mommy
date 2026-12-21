import { useId } from 'react'
import library from '../assets/art/library.webp'
import './scene.css'
import type { SceneId } from '../lib/settings'

// Study areas: hand-drawn vector scenes (1600 x 1000) with their own small motions: candle flames, rain, fog,
// moonbeams, fireflies. Animations are CSS classes in index.css; `.scene.still` freezes them.

export const SCENES: { id: SceneId; name: string; note: string; line: string }[] = [
  { id: 'library', name: 'The Old Library', note: 'Shelves, candles and a ticking clock', line: 'Back to the old library. Mm, I love the smell of old books.' },
  { id: 'cathedral', name: 'Moonlit Cathedral', note: 'Stained glass and quiet moonbeams', line: 'The cathedral. Quiet, holy, and all ours tonight.' },
  { id: 'attic', name: 'Rainy Attic', note: 'Rain on the window, a warm lamp', line: 'Rain on the window and tea on the desk. Cosy, isn’t it?' },
  { id: 'graveyard', name: 'Graveyard Garden', note: 'Full moon, fog and fireflies', line: 'Under the full moon with the fireflies. Don’t be scared, darling, I’m right here.' },
  { id: 'parlour', name: 'Velvet Parlour', note: 'A crackling fire, velvet drapes', line: 'By the fire, in the velvet chairs. Come, sit close.' },
]

const flame = 'M0,0C-7,-6 -8,-18 -3,-28C-1,-33 0,-40 0,-44C2,-36 5,-30 7,-22C9,-13 7,-5 0,0Z'

function Candle({ x, y, s = 1, u, d = 0 }: { x: number; y: number; s?: number; u: string; d?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle className="glow" style={{ animationDelay: `${d}s` }} cx="0" cy="-60" r="70" fill={`url(#${u}-candleglow)`} />
      <rect x="-9" y="-40" width="18" height="70" rx="3" fill="#e9dcc4" />
      <path d="M-9,-38 Q-3,-30 -2,-20 Q0,-28 9,-38 L9,-40 L-9,-40Z" fill="#fff6e4" />
      <rect x="-9" y="-40" width="5" height="70" fill="#000" opacity="0.12" />
      <g transform="translate(0 -42)">
        <path className="flame" style={{ animationDelay: `${d}s` }} d={flame} fill={`url(#${u}-flame)`} />
      </g>
      <path d="M-15,30 h30 l-4,8 h-22z" fill="#2a1a12" />
    </g>
  )
}

function Defs({ u }: { u: string }) {
  return (
    <defs>
      <radialGradient id={`${u}-candleglow`}>
        <stop offset="0" stopColor="#ffcf7a" stopOpacity="0.55" />
        <stop offset="0.45" stopColor="#ff9a4a" stopOpacity="0.14" />
        <stop offset="1" stopColor="#ff7a2a" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${u}-flame`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#ff7b2e" />
        <stop offset="0.45" stopColor="#ffd27a" />
        <stop offset="1" stopColor="#fff8e0" />
      </linearGradient>
      <radialGradient id={`${u}-vignette`} cx="0.5" cy="0.45" r="0.75">
        <stop offset="0.55" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.75" />
      </radialGradient>
      <filter id={`${u}-blur`} x="-50%" y="-50%" width="200%" height="200%">
        <feGaussianBlur stdDeviation="18" />
      </filter>
      <filter id={`${u}-soft`} x="-20%" y="-20%" width="140%" height="140%">
        <feGaussianBlur stdDeviation="3" />
      </filter>
    </defs>
  )
}

function Dust({ n = 26, box = [300, 150, 1000, 700] as number[], color = '#f3e6ff' }) {
  return (
    <g>
      {Array.from({ length: n }, (_, i) => {
        const x = box[0] + ((i * 397) % box[2])
        const y = box[1] + ((i * 263) % box[3])
        return <circle key={i} className="mote" style={{ animationDelay: `${-(i * 1.7) % 14}s`, animationDuration: `${12 + (i % 7) * 2}s` }} cx={x} cy={y} r={1.2 + (i % 3) * 0.7} fill={color} />
      })}
    </g>
  )
}

function Library({ u }: { u: string }) {
  return (
    <>
      <image href={library} x="0" y="0" width="1600" height="1000" preserveAspectRatio="xMidYMid slice" />
      <rect width="1600" height="1000" fill="#12081a" opacity="0.25" />
      <g opacity="0.22">
        <circle className="glow" cx="1180" cy="560" r="420" fill={`url(#${u}-candleglow)`} />
      </g>
      <Dust n={30} box={[200, 120, 1200, 700]} color="#ffe9c4" />
      <Candle u={u} x={150} y={900} s={1.4} />
      <Candle u={u} x={225} y={930} s={1.05} d={0.4} />
      <Candle u={u} x={1460} y={910} s={1.3} d={0.8} />
    </>
  )
}

function Cathedral({ u }: { u: string }) {
  const lancet = (x: number, w: number, h: number, top: number) =>
    `M${x - w / 2},${top + h} V${top + w * 0.55} Q${x - w / 2},${top} ${x},${top - w * 0.25} Q${x + w / 2},${top} ${x + w / 2},${top + w * 0.55} V${top + h} Z`
  const windows = [
    { x: 520, w: 150, h: 430, top: 230 },
    { x: 800, w: 190, h: 520, top: 150 },
    { x: 1080, w: 150, h: 430, top: 230 },
  ]
  const glass = ['#24306e', '#5a1838', '#3b2470', '#1d4a6a', '#6a2a5c', '#2a2060']
  return (
    <>
      <defs>
        <linearGradient id={`${u}-cbg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0a0614" />
          <stop offset="0.6" stopColor="#170d24" />
          <stop offset="1" stopColor="#0b0710" />
        </linearGradient>
        <linearGradient id={`${u}-beam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c9c2ff" stopOpacity="0.38" />
          <stop offset="1" stopColor="#c9c2ff" stopOpacity="0" />
        </linearGradient>
        {windows.map((w, i) => (
          <clipPath key={i} id={`${u}-win${i}`}>
            <path d={lancet(w.x, w.w, w.h, w.top)} />
          </clipPath>
        ))}
      </defs>
      <rect width="1600" height="1000" fill={`url(#${u}-cbg)`} />
      {/* ribbed vault */}
      <g stroke="#2a1c3a" strokeWidth="10" fill="none" opacity="0.9">
        <path d="M0,120 Q400,-60 800,40 Q1200,-60 1600,120" />
        <path d="M120,1000 V260 Q300,40 800,40 Q1300,40 1480,260 V1000" />
        <path d="M300,1000 V300 Q420,130 800,90 Q1180,130 1300,300 V1000" opacity="0.6" />
      </g>
      {/* windows with stained glass */}
      {windows.map((w, i) => (
        <g key={i}>
          <path d={lancet(w.x, w.w + 34, w.h + 30, w.top - 22)} fill="#120a1b" />
          <g clipPath={`url(#${u}-win${i})`}>
            <rect x={w.x - w.w / 2} y={w.top - w.w} width={w.w} height={w.h + w.w} fill="#1a1440" />
            {Array.from({ length: 7 }, (_, r) =>
              Array.from({ length: 3 }, (_, c) => (
                <rect
                  key={`${r}-${c}`}
                  className="glass"
                  style={{ animationDelay: `${(r + c) * 0.7}s` }}
                  x={w.x - w.w / 2 + (c * w.w) / 3}
                  y={w.top + r * (w.h / 7) - 10}
                  width={w.w / 3}
                  height={w.h / 7}
                  fill={glass[(r * 3 + c + i) % glass.length]}
                />
              )),
            )}
            <circle cx={w.x} cy={w.top + w.w * 0.25} r={w.w * 0.28} fill="#c9a24a" opacity="0.55" />
            <circle cx={w.x} cy={w.top + w.w * 0.25} r={w.w * 0.16} fill="#5a1838" />
            <g stroke="#0e0816" strokeWidth="6">
              <line x1={w.x} y1={w.top - w.w} x2={w.x} y2={w.top + w.h} />
              <line x1={w.x - w.w / 6} y1={w.top - w.w} x2={w.x - w.w / 6} y2={w.top + w.h} strokeWidth="3" />
              <line x1={w.x + w.w / 6} y1={w.top - w.w} x2={w.x + w.w / 6} y2={w.top + w.h} strokeWidth="3" />
              {Array.from({ length: 6 }, (_, r) => (
                <line key={r} x1={w.x - w.w} x2={w.x + w.w} y1={w.top + (r + 1) * (w.h / 7) - 10} y2={w.top + (r + 1) * (w.h / 7) - 10} strokeWidth="3" />
              ))}
            </g>
          </g>
        </g>
      ))}
      {/* rose window */}
      <g transform="translate(800 70)">
        <circle r="62" fill="#120a1b" />
        {Array.from({ length: 12 }, (_, i) => (
          <ellipse key={i} rx="12" ry="26" cy="-28" fill={glass[i % glass.length]} transform={`rotate(${i * 30})`} />
        ))}
        <circle r="14" fill="#c9a24a" opacity="0.7" />
      </g>
      {/* moonbeams */}
      {windows.map((w, i) => (
        <path
          key={i}
          className="beam"
          style={{ animationDelay: `${i * 1.3}s` }}
          d={`M${w.x - w.w / 2},${w.top + w.h * 0.2} L${w.x + w.w / 2},${w.top + w.h * 0.2} L${w.x + w.w * 1.4 + 140},1000 L${w.x - w.w * 0.2 + 140},1000Z`}
          fill={`url(#${u}-beam)`}
        />
      ))}
      <Dust n={34} box={[420, 300, 900, 650]} color="#e6e0ff" />
      {/* pillars */}
      {[60, 250, 1350, 1540].map((x, i) => (
        <g key={i}>
          <rect x={x - 48} y="0" width="96" height="1000" fill="#0d0814" />
          <rect x={x - 48} y="0" width="16" height="1000" fill="#1f1530" />
          <rect x={x + 24} y="0" width="10" height="1000" fill="#07040b" />
        </g>
      ))}
      {/* floor and pews */}
      <path d="M0,820 L1600,820 L1600,1000 L0,1000Z" fill="#0a0610" />
      {[860, 920, 980].map((y, r) => (
        <g key={r} fill="#05030a">
          <rect x={160 - r * 40} y={y} width={480 + r * 40} height="26" rx="6" />
          <rect x={960} y={y} width={480 + r * 40} height="26" rx="6" />
          <rect x={160 - r * 40} y={y - 40} width="18" height="70" />
          <rect x={1422 + r * 40} y={y - 40} width="18" height="70" />
        </g>
      ))}
      {/* candelabra */}
      {[380, 1220].map((x, i) => (
        <g key={i}>
          <rect x={x - 5} y="700" width="10" height="130" fill="#2b2016" />
          <path d={`M${x - 70},700 Q${x},760 ${x + 70},700`} stroke="#2b2016" strokeWidth="8" fill="none" />
          <Candle u={u} x={x - 70} y={690} s={0.7} d={i * 0.3} />
          <Candle u={u} x={x} y={668} s={0.8} d={0.5 + i * 0.3} />
          <Candle u={u} x={x + 70} y={690} s={0.7} d={0.9 + i * 0.3} />
        </g>
      ))}
    </>
  )
}

function Attic({ u }: { u: string }) {
  const W = { cx: 1030, cy: 420, r: 300 }
  return (
    <>
      <defs>
        <linearGradient id={`${u}-abg`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#1b1015" />
          <stop offset="1" stopColor="#0c070a" />
        </linearGradient>
        <linearGradient id={`${u}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#0d1430" />
          <stop offset="0.7" stopColor="#2b2148" />
          <stop offset="1" stopColor="#3a2340" />
        </linearGradient>
        <radialGradient id={`${u}-lamp`} cx="0.25" cy="0.75" r="0.6">
          <stop offset="0" stopColor="#ffbf6a" stopOpacity="0.5" />
          <stop offset="0.5" stopColor="#ff9040" stopOpacity="0.12" />
          <stop offset="1" stopColor="#ff8030" stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${u}-glass`}>
          <circle cx={W.cx} cy={W.cy} r={W.r} />
        </clipPath>
      </defs>
      <rect width="1600" height="1000" fill={`url(#${u}-abg)`} />
      {/* wall planks */}
      {Array.from({ length: 16 }, (_, i) => (
        <rect key={i} x={i * 100} y="0" width="100" height="1000" fill={i % 2 ? '#1e1218' : '#1a0f14'} />
      ))}
      {/* round window */}
      <circle cx={W.cx} cy={W.cy} r={W.r + 34} fill="#120a0e" />
      <circle cx={W.cx} cy={W.cy} r={W.r + 18} fill="#3a2418" />
      <g clipPath={`url(#${u}-glass)`}>
        <rect x={W.cx - W.r} y={W.cy - W.r} width={W.r * 2} height={W.r * 2} fill={`url(#${u}-sky)`} />
        {/* city */}
        {Array.from({ length: 14 }, (_, i) => {
          const x = W.cx - W.r + i * 46
          const h = 80 + ((i * 73) % 150)
          return (
            <g key={i}>
              <rect x={x} y={W.cy + W.r - h} width="40" height={h} fill="#0b0a16" />
              {Array.from({ length: Math.floor(h / 26) }, (_, k) =>
                (i * 7 + k * 3) % 4 === 0 ? <rect key={k} className="citylight" style={{ animationDelay: `${(i + k) % 9}s` }} x={x + 8 + (k % 2) * 16} y={W.cy + W.r - h + 12 + k * 24} width="7" height="9" fill="#ffd27a" /> : null,
              )}
            </g>
          )
        })}
        {/* rain */}
        <g className="rain" stroke="#b9c4ff" strokeWidth="1.6" opacity="0.55">
          {Array.from({ length: 70 }, (_, i) => {
            const x = W.cx - W.r + ((i * 53) % (W.r * 2 + 120)) - 60
            const y = W.cy - W.r - 200 + ((i * 131) % (W.r * 2 + 200))
            return <line key={i} x1={x} y1={y} x2={x - 12} y2={y + 42} />
          })}
        </g>
        <g className="rain rain2" stroke="#b9c4ff" strokeWidth="1.2" opacity="0.35">
          {Array.from({ length: 60 }, (_, i) => {
            const x = W.cx - W.r + ((i * 71) % (W.r * 2 + 120)) - 60
            const y = W.cy - W.r - 200 + ((i * 97) % (W.r * 2 + 200))
            return <line key={i} x1={x} y1={y} x2={x - 9} y2={y + 30} />
          })}
        </g>
        {/* drops on the glass */}
        {Array.from({ length: 26 }, (_, i) => (
          <ellipse key={i} cx={W.cx - W.r + ((i * 113) % (W.r * 2))} cy={W.cy - W.r + ((i * 211) % (W.r * 2))} rx="3" ry="4.5" fill="#dfe4ff" opacity="0.4" />
        ))}
        <rect className="lightning" x={W.cx - W.r} y={W.cy - W.r} width={W.r * 2} height={W.r * 2} fill="#e8e6ff" />
      </g>
      <g stroke="#3a2418" strokeWidth="16">
        <line x1={W.cx - W.r} y1={W.cy} x2={W.cx + W.r} y2={W.cy} />
        <line x1={W.cx} y1={W.cy - W.r} x2={W.cx} y2={W.cy + W.r} />
      </g>
      {/* sloped beams */}
      <path d="M0,0 L700,0 L0,520Z" fill="#0f080b" />
      <path d="M0,520 L700,0" stroke="#2c1b14" strokeWidth="44" />
      <path d="M1600,0 L1480,0 L1600,90Z" fill="#0f080b" />
      <rect x="0" y="0" width="1600" height="40" fill="#24160f" />
      {/* desk, lamp, books, tea */}
      <rect x="0" y="790" width="1600" height="210" fill="#140c0a" />
      <rect x="0" y="780" width="1600" height="18" fill="#3a2418" />
      <circle cx="300" cy="700" r="520" fill={`url(#${u}-lamp)`} className="glow" />
      <g>
        <rect x="250" y="600" width="12" height="180" fill="#2a1d12" />
        <path d="M190,600 L322,600 L292,520 L220,520Z" fill="#5a1f2e" />
        <path d="M190,600 L322,600 L310,612 L202,612Z" fill="#ffd38a" opacity="0.9" />
        <rect x="215" y="770" width="85" height="14" rx="4" fill="#2a1d12" />
      </g>
      {[
        [400, 120, '#3a1626'],
        [410, 100, '#1e2a4a'],
        [395, 130, '#2a1a30'],
      ].map(([x, w, c], i) => (
        <rect key={i} x={x as number} y={760 - i * 26} width={w as number} height="24" rx="3" fill={c as string} />
      ))}
      <g transform="translate(1240 740)">
        <path d="M-40,0 h80 l-8,40 h-64z" fill="#d9cfc4" />
        <path d="M40,8 q22,4 6,22" stroke="#d9cfc4" strokeWidth="6" fill="none" />
        <path className="steam" d="M-10,-6 q-12,-26 4,-46 q14,-20 -2,-44" stroke="#f0e8ff" strokeWidth="5" fill="none" opacity="0.3" />
        <path className="steam" style={{ animationDelay: '1.4s' }} d="M12,-6 q12,-24 -2,-44 q-14,-18 2,-40" stroke="#f0e8ff" strokeWidth="4" fill="none" opacity="0.25" />
      </g>
    </>
  )
}

function Graveyard({ u }: { u: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${u}-gsky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#07071a" />
          <stop offset="0.55" stopColor="#1d1436" />
          <stop offset="1" stopColor="#30203e" />
        </linearGradient>
        <radialGradient id={`${u}-halo`}>
          <stop offset="0.25" stopColor="#f6edd8" stopOpacity="0.5" />
          <stop offset="1" stopColor="#c9b8ff" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={`${u}-moon`} cx="0.42" cy="0.4">
          <stop offset="0" stopColor="#fffaf0" />
          <stop offset="1" stopColor="#e6dcc6" />
        </radialGradient>
        <radialGradient id={`${u}-fly`}>
          <stop offset="0" stopColor="#f7ffb0" />
          <stop offset="1" stopColor="#c9ff6a" stopOpacity="0" />
        </radialGradient>
      </defs>
      <rect width="1600" height="1000" fill={`url(#${u}-gsky)`} />
      {Array.from({ length: 60 }, (_, i) => (
        <circle key={i} className="twinkle" style={{ animationDelay: `${(i % 9) * 0.6}s` }} cx={(i * 263) % 1600} cy={(i * 151) % 480} r={i % 5 === 0 ? 1.8 : 1.1} fill="#fff" />
      ))}
      <circle cx="1150" cy="250" r="260" fill={`url(#${u}-halo)`} />
      <circle cx="1150" cy="250" r="110" fill={`url(#${u}-moon)`} />
      <g fill="#d8ccb4" opacity="0.5">
        <circle cx="1110" cy="225" r="16" />
        <circle cx="1185" cy="285" r="22" />
        <circle cx="1165" cy="205" r="9" />
      </g>
      <g className="clouds" fill="#2b2140" opacity="0.85">
        <path d="M900,300 q40,-40 90,-10 q30,-40 90,-10 q60,-10 70,30 q40,10 10,40 h-260 q-40,-20 0,-50z" />
        <path d="M1260,190 q30,-30 70,-8 q30,-30 70,0 q50,0 40,30 h-200 q-20,-14 20,-22z" opacity="0.8" />
      </g>
      {/* hills and a far chapel */}
      <path d="M0,640 Q300,560 600,620 Q900,680 1200,600 Q1420,550 1600,600 V1000 H0Z" fill="#150e22" />
      <g fill="#120b1d">
        <rect x="300" y="470" width="90" height="150" />
        <path d="M290,470 L345,380 L400,470Z" />
        <rect x="335" y="300" width="20" height="90" />
        <path d="M330,300 L345,250 L360,300Z" />
      </g>
      <path d="M0,720 Q400,660 800,720 Q1200,780 1600,700 V1000 H0Z" fill="#0d0816" />
      {/* dead trees */}
      <g stroke="#06040a" strokeLinecap="round" fill="none">
        <path d="M150,1000 C160,820 120,720 170,600" strokeWidth="34" />
        <path d="M165,700 C120,640 70,630 30,560" strokeWidth="14" />
        <path d="M168,640 C210,580 260,560 300,500" strokeWidth="12" />
        <path d="M170,600 C160,540 190,480 180,420" strokeWidth="10" />
        <path d="M60,600 C40,580 30,550 10,540" strokeWidth="6" />
        <path d="M260,560 C290,540 310,520 340,520" strokeWidth="6" />
        <path d="M1500,1000 C1490,840 1530,740 1480,640" strokeWidth="28" />
        <path d="M1485,700 C1530,650 1560,640 1600,600" strokeWidth="12" />
        <path d="M1482,660 C1440,600 1400,590 1370,540" strokeWidth="10" />
      </g>
      {/* gravestones */}
      {[
        [430, 780, 70, 110],
        [610, 800, 60, 90],
        [960, 790, 80, 120],
        [1150, 810, 60, 85],
        [1300, 780, 50, 100],
      ].map(([x, y, w, h], i) => (
        <g key={i}>
          <path d={`M${x},${y + h} V${y + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w},${y + w / 2} V${y + h}Z`} fill="#241b30" />
          <path d={`M${x},${y + h} V${y + w / 2} A${w / 2},${w / 2} 0 0 1 ${x + w / 2},${y}`} stroke="#3a2e48" strokeWidth="4" fill="none" />
          <rect x={x + w / 2 - 3} y={y + 22} width="6" height="34" fill="#140e1c" />
          <rect x={x + w / 2 - 13} y={y + 32} width="26" height="6" fill="#140e1c" />
        </g>
      ))}
      <g fill="#140e1c">
        <rect x="790" y="700" width="16" height="150" />
        <rect x="750" y="740" width="96" height="16" />
      </g>
      {/* fog */}
      <g filter={`url(#${u}-blur)`} fill="#b9a8d8">
        <ellipse className="fog" cx="400" cy="880" rx="520" ry="60" opacity="0.28" />
        <ellipse className="fog fog2" cx="1200" cy="900" rx="560" ry="70" opacity="0.24" />
        <ellipse className="fog" style={{ animationDelay: '-9s' }} cx="800" cy="960" rx="700" ry="60" opacity="0.3" />
      </g>
      {/* fireflies */}
      {Array.from({ length: 14 }, (_, i) => (
        <circle key={i} className="firefly" style={{ animationDelay: `${-i * 1.3}s`, animationDuration: `${7 + (i % 5)}s` }} cx={200 + ((i * 331) % 1200)} cy={640 + ((i * 97) % 260)} r="9" fill={`url(#${u}-fly)`} />
      ))}
      {/* iron fence */}
      <g fill="#050308">
        <rect x="0" y="905" width="1600" height="10" />
        <rect x="0" y="960" width="1600" height="10" />
        {Array.from({ length: 40 }, (_, i) => (
          <g key={i}>
            <rect x={i * 42} y="880" width="7" height="120" />
            <path d={`M${i * 42 - 5},884 L${i * 42 + 3.5},862 L${i * 42 + 12},884Z`} />
          </g>
        ))}
      </g>
    </>
  )
}

function Parlour({ u }: { u: string }) {
  return (
    <>
      <defs>
        <pattern id={`${u}-damask`} width="120" height="160" patternUnits="userSpaceOnUse">
          <rect width="120" height="160" fill="#2a0b16" />
          <path
            d="M60,20 C80,40 92,60 60,80 C28,60 40,40 60,20Z M60,80 C76,96 80,120 60,140 C40,120 44,96 60,80Z M60,50 C72,50 82,42 90,30 M60,50 C48,50 38,42 30,30"
            fill="#3a1222"
            stroke="#3a1222"
            strokeWidth="3"
          />
        </pattern>
        <linearGradient id={`${u}-curtain`} x1="0" y1="0" x2="1" y2="0">
          {Array.from({ length: 9 }, (_, i) => (
            <stop key={i} offset={i / 8} stopColor={i % 2 ? '#3a0716' : '#5c0d24'} />
          ))}
        </linearGradient>
        <radialGradient id={`${u}-fire`} cx="0.5" cy="1">
          <stop offset="0" stopColor="#ffb347" stopOpacity="0.6" />
          <stop offset="0.5" stopColor="#ff6a2a" stopOpacity="0.15" />
          <stop offset="1" stopColor="#ff6a2a" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${u}-fl`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff5a1f" />
          <stop offset="0.5" stopColor="#ffa23a" />
          <stop offset="1" stopColor="#ffe9a8" />
        </linearGradient>
      </defs>
      <rect width="1600" height="1000" fill={`url(#${u}-damask)`} />
      <rect width="1600" height="1000" fill="#12040a" opacity="0.35" />
      <rect y="0" width="1600" height="60" fill="#1a0610" />
      <rect y="600" width="1600" height="16" fill="#3a2418" />
      <rect y="616" width="1600" height="384" fill="#1c0a10" />
      {/* fireplace */}
      <rect x="560" y="440" width="480" height="40" fill="#2e2430" />
      <rect x="590" y="480" width="420" height="380" fill="#241c28" />
      <path d="M650,860 V580 Q800,500 950,580 V860Z" fill="#0b0508" />
      <circle cx="800" cy="900" r="420" fill={`url(#${u}-fire)`} className="glow" />
      <g transform="translate(800 845)">
        {[
          [-70, 1.1, 0],
          [-25, 1.5, 0.3],
          [30, 1.3, 0.6],
          [75, 1, 0.15],
          [0, 1.9, 0.45],
        ].map(([x, s, d], i) => (
          <g key={i} transform={`translate(${x} 0) scale(${(s as number) * 1.6})`}>
            <path className="fire" style={{ animationDelay: `${d}s` }} d={flame} fill={`url(#${u}-fl)`} />
          </g>
        ))}
        <rect x="-110" y="0" width="220" height="16" rx="8" fill="#3a2016" />
      </g>
      <rect x="540" y="860" width="520" height="30" fill="#2e2430" />
      {/* painting over the mantle */}
      <rect x="680" y="170" width="240" height="230" fill="#7a5a24" />
      <rect x="696" y="186" width="208" height="198" fill="#140a1e" />
      <circle cx="800" cy="285" r="52" fill="#e9dcc0" />
      <circle cx="822" cy="270" r="48" fill="#140a1e" />
      {/* chandelier */}
      <g>
        <line x1="800" y1="0" x2="800" y2="80" stroke="#6a5226" strokeWidth="6" />
        <path d="M640,110 Q800,170 960,110" stroke="#6a5226" strokeWidth="8" fill="none" />
        <Candle u={u} x={640} y={100} s={0.55} />
        <Candle u={u} x={720} y={122} s={0.55} d={0.3} />
        <Candle u={u} x={800} y={130} s={0.6} d={0.6} />
        <Candle u={u} x={880} y={122} s={0.55} d={0.2} />
        <Candle u={u} x={960} y={100} s={0.55} d={0.5} />
      </g>
      {/* curtains */}
      <path d="M0,0 H330 Q300,400 360,620 Q240,700 280,1000 H0Z" fill={`url(#${u}-curtain)`} />
      <path d="M1600,0 H1270 Q1300,400 1240,620 Q1360,700 1320,1000 H1600Z" fill={`url(#${u}-curtain)`} />
      <path d="M330,0 Q300,400 360,620" stroke="#1a030a" strokeWidth="10" fill="none" />
      <path d="M1270,0 Q1300,400 1240,620" stroke="#1a030a" strokeWidth="10" fill="none" />
      <ellipse cx="350" cy="620" rx="30" ry="14" fill="#c9a24a" />
      <ellipse cx="1250" cy="620" rx="30" ry="14" fill="#c9a24a" />
      {/* armchairs */}
      <g fill="#0d0408">
        <path d="M200,1000 V820 Q200,720 300,720 H420 Q500,720 500,820 V1000Z" />
        <path d="M1100,1000 V820 Q1100,720 1200,720 H1320 Q1400,720 1400,820 V1000Z" />
      </g>
    </>
  )
}

/** A study area as a full-bleed picture. `still` stops its motion (for small previews). */
export function Scene({ id, still, className = '' }: { id: SceneId; still?: boolean; className?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg className={`scene scene-${id} ${still ? 'still' : ''} ${className}`} viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Defs u={u} />
      {id === 'cathedral' ? <Cathedral u={u} /> : id === 'attic' ? <Attic u={u} /> : id === 'graveyard' ? <Graveyard u={u} /> : id === 'parlour' ? <Parlour u={u} /> : <Library u={u} />}
      <rect width="1600" height="1000" fill={`url(#${u}-vignette)`} />
    </svg>
  )
}

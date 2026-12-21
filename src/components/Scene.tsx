import { useId, type ReactElement } from 'react'
import attic from '../assets/art/attic.webp'
import beach from '../assets/art/beach.webp'
import cathedral from '../assets/art/cathedral.webp'
import graveyard from '../assets/art/graveyard.webp'
import library from '../assets/art/library.webp'
import parlour from '../assets/art/parlour.webp'
import './scene.css'
import type { SceneId } from '../lib/settings'

// Study areas: painted rooms (1600 x 1000, made by art/rooms/*.py) with animated SVG on top: candle and fire
// flicker, rain on glass, fog, waves, moonbeams, fireflies. Motion is in scene.css; `.scene.still` freezes it,
// and `lite` drops the small particles so the picker's thumbnails stay cheap.

export const SCENES: { id: SceneId; name: string; note: string; line: string }[] = [
  { id: 'library', name: 'The Old Library', note: 'Shelves, candles and a ticking clock', line: 'Back to the old library. Mm, I love the smell of old books.' },
  { id: 'cathedral', name: 'Moonlit Cathedral', note: 'Stained glass and quiet moonbeams', line: 'The cathedral. Quiet, holy, and all ours tonight.' },
  { id: 'attic', name: 'Rainy Attic', note: 'Rain on the round window, a warm lantern', line: 'Rain on the window and tea on the desk. Cosy, isn’t it?' },
  { id: 'graveyard', name: 'Graveyard Garden', note: 'Full moon, fog and fireflies', line: 'Under the full moon with the fireflies. Don’t be scared, {you}, I’m right here.' },
  { id: 'parlour', name: 'Velvet Parlour', note: 'A crackling fire, velvet drapes', line: 'By the fire, in the velvet chairs. Come, sit close.' },
  { id: 'beach', name: 'Moonlit Beach', note: 'Waves, a lantern and the moon on the sea', line: 'Listen to the waves. A blanket, a lantern and the whole sea to ourselves.' },
]

const ART: Record<SceneId, string> = { library, cathedral, attic, graveyard, parlour, beach }

type U = { u: string; lite?: boolean }

// Stable pseudo-random numbers, so a scene looks the same every render.
const rnd = (i: number, k = 1) => {
  const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453
  return x - Math.floor(x)
}

const flamePath = 'M0,0C-5,-3 -6,-11 -2.4,-18C-1,-21 0,-25 0,-28C1.6,-22 4.2,-18 5.2,-12C6,-6 5,-2 0,0Z'
const corePath = 'M0,-1C-2.6,-2 -3,-6.4 -1,-10.5C0.2,-8.4 2.8,-6.2 2.6,-3.8C2.2,-1.8 1.2,-1 0,-1Z'
const tongue = 'M-15,0C-18,-12 -6,-20 -9,-33C-11,-43 -3,-50 1,-60C0,-48 10,-42 11,-28C12,-16 16,-8 13,0Z'

/** A small candle flame with its halo, base at (x, y). The wax is in the painting underneath. */
function Flame({ x, y, s = 1, d = 0, u, halo = 1 }: { x: number; y: number; s?: number; d?: number; u: string; halo?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      {halo > 0 && <circle className="glow" style={{ animationDelay: `${-d}s` }} cx="0" cy="-12" r={30 * halo} fill={`url(#${u}-candleglow)`} />}
      <path className="flame" style={{ animationDelay: `${-d}s` }} d={flamePath} fill={`url(#${u}-flame)`} />
      <path className="flame" style={{ animationDelay: `${-d - 0.3}s` }} d={corePath} fill="#fffbe8" />
    </g>
  )
}

/** The library's free-standing candles (the old library painting has none in the corners). */
function Candle({ x, y, s = 1, u, d = 0 }: { x: number; y: number; s?: number; u: string; d?: number }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`}>
      <circle className="glow" style={{ animationDelay: `${d}s` }} cx="0" cy="-60" r="70" fill={`url(#${u}-candleglow)`} />
      <rect x="-9" y="-40" width="18" height="70" rx="3" fill="#e9dcc4" />
      <path d="M-9,-38 Q-3,-30 -2,-20 Q0,-28 9,-38 L9,-40 L-9,-40Z" fill="#fff6e4" />
      <rect x="-9" y="-40" width="5" height="70" fill="#000" opacity="0.12" />
      <path className="drip" style={{ animationDelay: `${-d * 3}s` }} d="M5,-38 q2,8 0,14 q-2,-4 -2,-8z" fill="#fff6e4" />
      <g transform="translate(0 -42) scale(1.55)">
        <path className="flame" style={{ animationDelay: `${d}s` }} d={flamePath} fill={`url(#${u}-flame)`} />
        <path className="flame" style={{ animationDelay: `${d + 0.3}s` }} d={corePath} fill="#fffbe8" />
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
        <stop offset="0" stopColor="#ff6a2a" />
        <stop offset="0.4" stopColor="#ffb85a" />
        <stop offset="1" stopColor="#fff3c8" />
      </linearGradient>
      <radialGradient id={`${u}-warm`}>
        <stop offset="0" stopColor="#ffb060" stopOpacity="0.5" />
        <stop offset="0.5" stopColor="#ff7a3a" stopOpacity="0.12" />
        <stop offset="1" stopColor="#ff6a2a" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${u}-cool`}>
        <stop offset="0" stopColor="#d8d0ff" stopOpacity="0.5" />
        <stop offset="0.45" stopColor="#9a90e0" stopOpacity="0.14" />
        <stop offset="1" stopColor="#7a70d0" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${u}-mist`}>
        <stop offset="0" stopColor="#b8a8e0" stopOpacity="0.2" />
        <stop offset="0.55" stopColor="#9a88cc" stopOpacity="0.08" />
        <stop offset="1" stopColor="#9a88cc" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${u}-cloud`}>
        <stop offset="0" stopColor="#1e1838" stopOpacity="0.75" />
        <stop offset="0.6" stopColor="#241c44" stopOpacity="0.35" />
        <stop offset="1" stopColor="#241c44" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${u}-fly`}>
        <stop offset="0" stopColor="#f7ffc0" />
        <stop offset="0.35" stopColor="#d8ff7a" stopOpacity="0.7" />
        <stop offset="1" stopColor="#c9ff6a" stopOpacity="0" />
      </radialGradient>
      <radialGradient id={`${u}-ember`}>
        <stop offset="0" stopColor="#fff0b0" />
        <stop offset="0.4" stopColor="#ff9a3a" stopOpacity="0.8" />
        <stop offset="1" stopColor="#ff6a2a" stopOpacity="0" />
      </radialGradient>
      <linearGradient id={`${u}-beam`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#cfc8ff" stopOpacity="0.34" />
        <stop offset="0.7" stopColor="#b8b0ff" stopOpacity="0.1" />
        <stop offset="1" stopColor="#b8b0ff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${u}-shaft`} x1="0" y1="0" x2="0" y2="1">
        <stop offset="0" stopColor="#cfc8ff" stopOpacity="0" />
        <stop offset="0.18" stopColor="#cfc8ff" stopOpacity="0.26" />
        <stop offset="0.7" stopColor="#b8b0ff" stopOpacity="0.07" />
        <stop offset="1" stopColor="#b8b0ff" stopOpacity="0" />
      </linearGradient>
      <linearGradient id={`${u}-steam`} x1="0" y1="1" x2="0" y2="0">
        <stop offset="0" stopColor="#f4eeff" stopOpacity="0.5" />
        <stop offset="1" stopColor="#f4eeff" stopOpacity="0" />
      </linearGradient>
      <radialGradient id={`${u}-vignette`} cx="0.5" cy="0.45" r="0.75">
        <stop offset="0.55" stopColor="#000" stopOpacity="0" />
        <stop offset="1" stopColor="#000" stopOpacity="0.6" />
      </radialGradient>
    </defs>
  )
}

/** Dust motes or sparks drifting up through a box. */
function Dust({ n = 26, box = [300, 150, 1000, 700], color = '#f3e6ff', r = 1 }: { n?: number; box?: number[]; color?: string; r?: number }) {
  return (
    <g>
      {Array.from({ length: n }, (_, i) => (
        <circle
          key={i}
          className="mote"
          style={{ animationDelay: `${-(i * 1.7) % 14}s`, animationDuration: `${12 + (i % 7) * 2}s` }}
          cx={box[0] + rnd(i, 1) * box[2]}
          cy={box[1] + rnd(i, 2) * box[3]}
          r={(1.2 + (i % 3) * 0.7) * r}
          fill={color}
        />
      ))}
    </g>
  )
}

/** Twinkling stars in a sky box, skipping a circle around the moon. */
function Stars({ n, box, moon, seed = 1 }: { n: number; box: number[]; moon: number[]; seed?: number }) {
  const out = []
  for (let i = 0; out.length < n && i < n * 3; i++) {
    const x = box[0] + rnd(i, seed) * box[2]
    const y = box[1] + rnd(i, seed + 1) ** 1.3 * box[3]
    if (Math.hypot(x - moon[0], y - moon[1]) < moon[2]) continue
    out.push(<circle key={i} className="twinkle" style={{ animationDelay: `${-rnd(i, seed + 2) * 5}s`, animationDuration: `${2.6 + rnd(i, seed + 3) * 3}s` }} cx={x} cy={y} r={i % 6 === 0 ? 1.9 : 1.2} fill="#fffaf0" />)
  }
  return <g>{out}</g>
}

/** A rising wisp of steam over a cup or teapot. */
function Steam({ x, y, s = 1, u }: { x: number; y: number; s?: number; u: string }) {
  return (
    <g transform={`translate(${x} ${y}) scale(${s})`} fill="none" stroke={`url(#${u}-steam)`} strokeLinecap="round">
      <path className="steam" d="M-4,0 q-9,-14 2,-26 q10,-12 -1,-28" strokeWidth="4" />
      <path className="steam" style={{ animationDelay: '-1.5s' }} d="M5,-2 q9,-12 -1,-24 q-10,-12 2,-26" strokeWidth="3" />
    </g>
  )
}

function Library({ u, lite }: U) {
  // the painting is 1536 x 1024, so it sits a little zoomed: svg = 1.0417 * px, y - 33
  return (
    <>
      <image href={library} x="0" y="-33.3" width="1600" height="1066.7" preserveAspectRatio="none" />
      <rect width="1600" height="1000" fill="#12081a" opacity="0.25" />
      <circle className="moonglow" cx="1179" cy="198" r="90" fill={`url(#${u}-cool)`} />
      <g opacity="0.22">
        <circle className="glow" cx="1180" cy="560" r="420" fill={`url(#${u}-candleglow)`} />
      </g>
      {/* mist rolling over the floor on the dark side */}
      <g opacity="0.7">
        <ellipse className="fog" cx="380" cy="700" rx="380" ry="90" fill={`url(#${u}-mist)`} />
        <ellipse className="fog fog2" cx="760" cy="760" rx="330" ry="70" fill={`url(#${u}-mist)`} />
      </g>
      {/* the painted candles on the desk, given a living flame */}
      <Flame u={u} x={1540.4} y={478} s={1.2} d={0.2} halo={1.2} />
      <Flame u={u} x={1481} y={568} s={1.2} d={0.7} halo={1.2} />
      <Flame u={u} x={1427.1} y={626} s={1.1} d={1.1} halo={1.2} />
      <Flame u={u} x={1589.3} y={546.5} s={1.05} d={1.6} halo={1} />
      {!lite && <Dust n={30} box={[200, 120, 1200, 700]} color="#ffe9c4" />}
      <Candle u={u} x={150} y={900} s={1.4} />
      <Candle u={u} x={225} y={930} s={1.05} d={0.4} />
      <Candle u={u} x={1460} y={910} s={1.3} d={0.8} />
    </>
  )
}

const CATH_FLAMES = [
  [755.8, 515.3, 0.4], [844.2, 515.3, 0.4], [747.7, 540.4, 0.3], [852.3, 540.4, 0.3], [732, 540.1, 0.4], [868, 540.1, 0.4],
  [702.8, 539.5, 0.6], [897.2, 539.5, 0.6], [630, 538.1, 1], [970, 538.1, 1], [236.4, 459.8, 0.9], [1363.6, 459.8, 0.9],
]
const CATH_BEAMS = [
  [364.6, -691, 422.3, -527.7, 1004.3, 668.7, 841.5, 709.4],
  [501.4, -303.8, 529.7, -223.6, 949.8, 634.7, 828, 654.9],
  [572.8, -101.7, 589.6, -54.2, 918.3, 615, 821.2, 627.1],
]

function Cathedral({ u, lite }: U) {
  const lancet = 'M721,494 V262 Q721,178 800,146 Q879,178 879,262 V494 Z'
  return (
    <>
      <image href={cathedral} width="1600" height="1000" preserveAspectRatio="none" />
      <defs>
        <clipPath id={`${u}-lancet`}>
          <path d={lancet} />
        </clipPath>
        <linearGradient id={`${u}-sweep`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#f0e8ff" stopOpacity="0.32" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
      </defs>
      {/* stained glass breathing as clouds pass the moon, and a slow glint across it */}
      <ellipse className="glassglow" cx="800" cy="330" rx="190" ry="250" fill={`url(#${u}-cool)`} />
      <g clipPath={`url(#${u}-lancet)`}>
        <g transform="skewX(-18)">
          <rect className="sweep" x="640" y="120" width="90" height="420" fill={`url(#${u}-sweep)`} />
        </g>
      </g>
      {/* moonbeams from the clerestory */}
      {CATH_BEAMS.map((b, i) => (
        <polygon key={i} className="beam" style={{ animationDelay: `${-i * 2.3}s` }} points={b.join(' ')} fill={`url(#${u}-beam)`} />
      ))}
      {!lite && <Dust n={34} box={[480, 160, 480, 500]} color="#e6e0ff" />}
      {/* votive racks */}
      {[144, 1456].map((x, i) => (
        <ellipse key={i} className="glow" style={{ animationDelay: `${-i * 1.1}s` }} cx={x} cy="650" rx="190" ry="110" fill={`url(#${u}-warm)`} />
      ))}
      {CATH_FLAMES.map(([x, y, s], i) => (
        <Flame key={i} u={u} x={x} y={y} s={s * 0.62} d={i * 0.37} halo={1.3} />
      ))}
    </>
  )
}

function Attic({ u, lite }: U) {
  const W = { cx: 800, cy: 474, r: 133 }
  return (
    <>
      <image href={attic} width="1600" height="1000" preserveAspectRatio="none" />
      <defs>
        <clipPath id={`${u}-glass`}>
          <circle cx={W.cx} cy={W.cy} r={W.r} />
        </clipPath>
      </defs>
      <circle className="moonglow" cx="755" cy="426" r="70" fill={`url(#${u}-cool)`} />
      <g clipPath={`url(#${u}-glass)`}>
        {/* clouds drifting past the moon */}
        <g className="clouds">
          <ellipse cx="700" cy="440" rx="110" ry="18" fill={`url(#${u}-cloud)`} />
          <ellipse cx="860" cy="410" rx="90" ry="14" fill={`url(#${u}-cloud)`} />
        </g>
        {/* rain beyond the glass */}
        <g className="rain" stroke="#c4ccff" strokeWidth="1.3" opacity="0.42">
          {Array.from({ length: lite ? 20 : 44 }, (_, i) => {
            const x = W.cx - W.r - 40 + rnd(i, 3) * (W.r * 2 + 80)
            const y = W.cy - W.r - 120 + rnd(i, 4) * (W.r * 2 + 120)
            return <line key={i} x1={x} y1={y} x2={x - 8} y2={y + 30} />
          })}
        </g>
        <g className="rain rain2" stroke="#c4ccff" strokeWidth="1" opacity="0.28">
          {Array.from({ length: lite ? 14 : 34 }, (_, i) => {
            const x = W.cx - W.r - 40 + rnd(i, 5) * (W.r * 2 + 80)
            const y = W.cy - W.r - 120 + rnd(i, 6) * (W.r * 2 + 120)
            return <line key={i} x1={x} y1={y} x2={x - 6} y2={y + 22} />
          })}
        </g>
        {/* drops running down the glass */}
        {Array.from({ length: lite ? 3 : 7 }, (_, i) => (
          <g key={i} className="rundrop" style={{ animationDelay: `${-i * 1.9}s`, animationDuration: `${5 + (i % 3) * 1.6}s` }}>
            <line x1={W.cx - 100 + i * 32} y1={W.cy - 110 + (i % 3) * 30} x2={W.cx - 100 + i * 32} y2={W.cy - 80 + (i % 3) * 30} stroke="#dfe4ff" strokeWidth="1.2" opacity="0.35" />
            <ellipse cx={W.cx - 100 + i * 32} cy={W.cy - 78 + (i % 3) * 30} rx="2.4" ry="3.2" fill="#eef0ff" opacity="0.6" />
          </g>
        ))}
        <rect className="lightning" x={W.cx - W.r} y={W.cy - W.r} width={W.r * 2} height={W.r * 2} fill="#ece8ff" />
      </g>
      {/* the flash also lights the room a little */}
      <rect className="lightning room" width="1600" height="1000" fill="#c8c4ff" />
      {/* moonbeam from the window to the floor */}
      <polygon className="beam" points="700,420 900,420 1010,905 590,905" fill={`url(#${u}-shaft)`} />
      {!lite && <Dust n={26} box={[640, 480, 320, 400]} color="#e6e0ff" />}
      {/* the hanging lantern, the desk lamp and the tea */}
      <ellipse className="glow" cx="580" cy="470" rx="260" ry="220" fill={`url(#${u}-warm)`} />
      <ellipse className="glow" style={{ animationDelay: '-1.3s' }} cx="1121" cy="690" rx="200" ry="150" fill={`url(#${u}-warm)`} />
      <Flame u={u} x={579.7} y={470} s={0.75} d={0.4} halo={0.9} />
      <Flame u={u} x={1121.2} y={694} s={0.5} d={1.2} halo={1.2} />
      <Steam u={u} x={1296} y={704} s={0.8} />
    </>
  )
}

function Graveyard({ u, lite }: U) {
  return (
    <>
      <image href={graveyard} width="1600" height="1000" preserveAspectRatio="none" />
      <Stars n={lite ? 14 : 36} box={[0, 0, 1600, 500]} moon={[905, 235, 200]} seed={3} />
      <circle className="moonglow" cx="905" cy="235" r="250" fill={`url(#${u}-cool)`} />
      {/* thin clouds sliding across the moon */}
      <g className="clouds">
        <ellipse cx="820" cy="300" rx="260" ry="22" fill={`url(#${u}-cloud)`} />
        <ellipse cx="1060" cy="190" rx="200" ry="16" fill={`url(#${u}-cloud)`} />
      </g>
      {/* fog drifting between the stones */}
      <ellipse className="fog" cx="380" cy="700" rx="420" ry="80" fill={`url(#${u}-mist)`} />
      <ellipse className="fog fog2" cx="1180" cy="690" rx="460" ry="70" fill={`url(#${u}-mist)`} />
      <ellipse className="fog" style={{ animationDelay: '-9s' }} cx="760" cy="940" rx="560" ry="110" fill={`url(#${u}-mist)`} />
      <ellipse className="fog fog2" style={{ animationDelay: '-4s' }} cx="1300" cy="960" rx="420" ry="90" fill={`url(#${u}-mist)`} />
      {/* lantern on the bench and the chapel window */}
      <ellipse className="glow" cx="1055" cy="780" rx="230" ry="150" fill={`url(#${u}-warm)`} />
      <Flame u={u} x={1055} y={778} s={0.55} d={0.5} halo={1} />
      <circle className="glow" style={{ animationDelay: '-2s' }} cx="300" cy="520" r="26" fill={`url(#${u}-warm)`} />
      {/* fireflies */}
      {Array.from({ length: lite ? 6 : 16 }, (_, i) => (
        <circle
          key={i}
          className="firefly"
          style={{ animationDelay: `${-i * 1.3}s`, animationDuration: `${7 + (i % 5)}s` }}
          cx={120 + rnd(i, 7) * 1380}
          cy={600 + rnd(i, 8) * 320}
          r={7 + (i % 3) * 2}
          fill={`url(#${u}-fly)`}
        />
      ))}
    </>
  )
}

const PARLOUR_FLAMES = [
  [695.5, 489.8, 0.4], [904.5, 489.8, 0.4], [920, 195.2, 0.8], [880.3, 214.3, 0.8], [800, 221.6, 0.8],
  [719.7, 214.3, 0.8], [680, 195.2, 0.8], [710, 173.8, 0.8], [800, 164.1, 0.8], [890, 173.8, 0.8],
]

function Parlour({ u, lite }: U) {
  return (
    <>
      <image href={parlour} width="1600" height="1000" preserveAspectRatio="none" />
      <defs>
        <linearGradient id={`${u}-fire`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#ff5a1f" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="#ffa040" stopOpacity="0.9" />
          <stop offset="0.75" stopColor="#ffd890" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff0c0" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${u}-firebox`}>
          <path d="M728,724 V672 Q728,640 800,632 Q872,640 872,672 V724 Z" />
        </clipPath>
      </defs>
      {/* firelight dancing over the whole room */}
      <ellipse className="firelight" cx="800" cy="700" rx="760" ry="520" fill={`url(#${u}-warm)`} opacity="0.55" />
      <circle className="moonglow" cx="453" cy="420" r="60" fill={`url(#${u}-cool)`} />
      <g clipPath={`url(#${u}-firebox)`}>
        <ellipse className="glow" cx="800" cy="716" rx="70" ry="26" fill={`url(#${u}-ember)`} opacity="0.7" />
        {/* soft tongues of fire: tall ones behind, short bright ones in front; their tips fade out */}
        {[
          [-30, 1.15, 0, 0.7],
          [4, 1.45, 0.3, 0.75],
          [34, 1.05, 0.55, 0.7],
          [-50, 0.8, 0.15, 0.6],
          [54, 0.75, 0.7, 0.6],
          [-14, 0.85, 0.42, 1],
          [18, 0.95, 0.12, 1],
        ].map(([x, s, d, o], i) => (
          <g key={i} transform={`translate(${800 + x} 720) scale(${s})`} opacity={o}>
            <path className="fire" style={{ animationDelay: `${-d}s`, animationDuration: `${0.5 + (i % 3) * 0.13}s` }} d={tongue} fill={`url(#${u}-fire)`} />
          </g>
        ))}
      </g>
      {/* sparks rising from the logs */}
      {!lite &&
        Array.from({ length: 9 }, (_, i) => (
          <circle key={i} className="ember" style={{ animationDelay: `${-i * 0.7}s`, animationDuration: `${2.6 + (i % 4) * 0.5}s` }} cx={770 + rnd(i, 9) * 60} cy="700" r="3" fill={`url(#${u}-ember)`} />
        ))}
      {PARLOUR_FLAMES.map(([x, y, s], i) => (
        <Flame key={i} u={u} x={x} y={y + 1} s={s * 0.6} d={i * 0.41} halo={i < 2 ? 1.6 : 1} />
      ))}
      {/* crystal drops catching the light */}
      {!lite &&
        [
          [760, 248],
          [840, 248],
          [726, 232],
          [874, 232],
          [800, 262],
        ].map(([x, y], i) => <circle key={i} className="sparkle" style={{ animationDelay: `${-i * 0.9}s` }} cx={x} cy={y} r="2.2" fill="#fff" />)}
      <Steam u={u} x={872} y={688} s={0.8} />
      <Steam u={u} x={837} y={745} s={0.6} />
    </>
  )
}

function Palm({ x, y, h, lean, flip = 1, d = 0 }: { x: number; y: number; h: number; lean: number; flip?: number; d?: number }) {
  // a silhouette: curved trunk, and a crown of drooping, feathered fronds that sways from its top
  const tx = x + lean
  const ty = y - h
  const frond = (a: number, len: number) => {
    const r = (a * Math.PI) / 180
    const ex = Math.cos(r) * len
    const ey = Math.sin(r) * len + len * 0.42
    const cx = Math.cos(r) * len * 0.5
    const cy = Math.sin(r) * len * 0.5 - len * 0.12
    const at = (t: number) => [2 * (1 - t) * t * cx + t * t * ex, 2 * (1 - t) * t * cy + t * t * ey]
    let path = `M0,-3 Q${cx},${cy - 4} ${ex},${ey} Q${cx},${cy + 4} 0,3Z`
    // leaflets: long, thin and drooping, on both sides of the rib (stroked, so they stay fine)
    let leaves = ''
    for (let k = 1; k < 18; k++) {
      const t = k / 18
      const [px, py] = at(t)
      const [qx, qy] = at(Math.min(1, t + 0.02))
      const tl = Math.hypot(qx - px, qy - py) || 1
      const dx = (qx - px) / tl
      const dy = (qy - py) / tl
      for (const side of [-1, 1]) {
        // rotate the rib direction by about 50 degrees, then let gravity pull the leaflet down; a little
        // irregular, like real fronds that the wind has combed
        const j = rnd(k * 7 + side + 3, Math.round(a))
        const L = len * 0.3 * (1 - t * 0.65) * (0.75 + j * 0.5)
        const ang = 0.78 + j * 0.3
        const c = Math.cos(ang)
        const sn = Math.sin(ang) * side
        const lx = dx * c - dy * sn
        const ly = dx * sn + dy * c
        leaves += ` M${px.toFixed(1)},${py.toFixed(1)} q${(lx * L * 0.5).toFixed(1)},${(ly * L * 0.5).toFixed(1)} ${(lx * L * 0.8).toFixed(1)},${(ly * L * 0.8 + L * 0.45).toFixed(1)}`
      }
    }
    path = path + '|' + leaves
    return path
  }
  return (
    <g fill="#0a0612">
      <path d={`M${x - 13},${y} Q${x + lean * 0.15},${y - h * 0.55} ${tx - 5},${ty} L${tx + 5},${ty} Q${x + lean * 0.15 + 15},${y - h * 0.55} ${x + 13},${y} Z`} />
      <g transform={`translate(${tx} ${ty}) scale(${flip} 1)`}>
        <g className="sway" style={{ animationDelay: `${-d}s` }}>
          {[-175, -152, -128, -102, -76, -50, -24, 2, 24, 160].map((a, i) => {
            const [rib, leaves] = frond(a, 140 + ((i * 37) % 60)).split('|')
            return (
              <g key={i}>
                <path d={rib} />
                <path d={leaves} fill="none" stroke="#0a0612" strokeWidth="3.2" strokeLinecap="round" />
              </g>
            )
          })}
          <circle r="13" />
        </g>
      </g>
    </g>
  )
}

function Beach({ u, lite }: U) {
  return (
    <>
      <image href={beach} width="1600" height="1000" preserveAspectRatio="none" />
      <defs>
        <linearGradient id={`${u}-lhbeam`} x1="1" y1="0" x2="0" y2="0">
          <stop offset="0" stopColor="#ffe6b0" stopOpacity="0.55" />
          <stop offset="1" stopColor="#ffe6b0" stopOpacity="0" />
        </linearGradient>
        <linearGradient id={`${u}-foam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f2f0ff" stopOpacity="0.9" />
          <stop offset="0.35" stopColor="#d8d4ff" stopOpacity="0.35" />
          <stop offset="1" stopColor="#b8b0f0" stopOpacity="0" />
        </linearGradient>
      </defs>
      <Stars n={lite ? 14 : 40} box={[0, 0, 1600, 470]} moon={[790, 215, 170]} seed={9} />
      {!lite && <line className="shooting" x1="300" y1="80" x2="380" y2="110" stroke="#fffaf0" strokeWidth="2" strokeLinecap="round" />}
      <circle className="moonglow" cx="790" cy="215" r="220" fill={`url(#${u}-cool)`} />
      <g className="clouds">
        <ellipse cx="640" cy="282" rx="240" ry="18" fill={`url(#${u}-cloud)`} />
        <ellipse cx="1100" cy="160" rx="220" ry="14" fill={`url(#${u}-cloud)`} />
      </g>
      {/* the lighthouse turning: a beam that swings round and flashes when it faces us */}
      <g transform="translate(1420 363)">
        <polygon className="lhbeam" points="0,-4 -560,-34 -560,30 0,4" fill={`url(#${u}-lhbeam)`} />
        <circle className="lhflash" r="16" fill={`url(#${u}-warm)`} />
      </g>
      {/* moonlight glitter on the water */}
      {Array.from({ length: lite ? 12 : 34 }, (_, i) => {
        const t = rnd(i, 11) ** 1.5
        const y = 528 + t * 245
        const x = 790 + (rnd(i, 12) - 0.5) * (20 + t * 260)
        const w = 4 + t * 22
        return <ellipse key={i} className="glint" style={{ animationDelay: `${-rnd(i, 13) * 3}s`, animationDuration: `${1.6 + rnd(i, 14) * 2.2}s` }} cx={x} cy={y} rx={w} ry={0.8 + t * 1.6} fill="#f4f0ff" />
      })}
      {/* slow swells rolling in */}
      {[0, 1, 2].map((i) => (
        <path key={i} className="swell" style={{ animationDelay: `${-i * 3}s` }} d={`M0,${600 + i * 50} Q400,${590 + i * 50} 800,${604 + i * 50} T1600,${598 + i * 50}`} stroke="#b8b4f0" strokeWidth={1 + i * 0.5} strokeDasharray={`${90 + i * 40} ${60 + i * 30} ${30 + i * 20} ${120 + i * 30}`} fill="none" opacity="0.13" />
      ))}
      {/* waves washing up the sand and sliding back */}
      {[0, 1].map((i) => (
        <g key={i} className="wash" style={{ animationDelay: `${-i * 4}s` }}>
          <path d="M700,774 C800,768 880,772 960,770 C1080,766 1160,778 1260,768 C1400,760 1520,768 1620,764 L1620,794 C1400,802 1100,808 900,800 C800,796 740,790 700,774 Z" fill={`url(#${u}-foam)`} opacity="0.35" />
          <path d="M700,774 C800,768 880,772 960,770 C1080,766 1160,778 1260,768 C1400,760 1520,768 1620,764" fill="none" stroke="#f2f0ff" strokeWidth="2.2" strokeLinecap="round" strokeDasharray="70 12 140 18 40 9 110 22" opacity="0.6" />
        </g>
      ))}
      {/* blanket lantern and the tea */}
      <ellipse className="glow" cx="1075" cy="880" rx="260" ry="130" fill={`url(#${u}-warm)`} />
      <Flame u={u} x={1075} y={876} s={0.6} d={0.3} halo={1} />
      <Steam u={u} x={1195} y={902} s={0.75} />
      {/* palms on the right, swaying */}
      <Palm x={60} y={1010} h={700} lean={130} flip={-1} d={0} />
      <Palm x={-20} y={1010} h={500} lean={70} d={2.2} />
    </>
  )
}

const ROOMS: Record<SceneId, (p: U) => ReactElement> = { library: Library, cathedral: Cathedral, attic: Attic, graveyard: Graveyard, parlour: Parlour, beach: Beach }

/** A study area as a full-bleed picture. `still` stops its motion; `lite` thins the particles for small previews. */
export function Scene({ id, still, lite, className = '' }: { id: SceneId; still?: boolean; lite?: boolean; className?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '')
  const Room = ROOMS[id] ?? Library
  return (
    <svg className={`scene scene-${id} ${still ? 'still' : ''} ${className}`} viewBox="0 0 1600 1000" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <Defs u={u} />
      <Room u={u} lite={lite} />
      <rect width="1600" height="1000" fill={`url(#${u}-vignette)`} />
    </svg>
  )
}

/** The painted room behind a scene, for preloading. */
export const sceneArt = (id: SceneId) => ART[id] ?? library

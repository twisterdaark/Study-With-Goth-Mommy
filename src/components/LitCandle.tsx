import { useId } from 'react'
import './decor.css'

/** The Materials page candle, alive: the flame flickers and leans, its glow breathes, wax creeps down the side and
 *  now and then a thread of smoke curls up. Drawn inline so each part can move on its own. */
export function LitCandle({ className = '' }: { className?: string }) {
  const u = useId().replace(/[^a-zA-Z0-9]/g, '')
  return (
    <svg className={`lit-candle ${className}`} viewBox="0 0 48 92" width="48" height="92" aria-hidden>
      <defs>
        <radialGradient id={`${u}-halo`}>
          <stop offset="0" stopColor="#ffd58f" stopOpacity="0.55" />
          <stop offset="0.5" stopColor="#ff9a5a" stopOpacity="0.16" />
          <stop offset="1" stopColor="#c23b63" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${u}-wax`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#bfae98" />
          <stop offset="0.35" stopColor="#f3e8d6" />
          <stop offset="0.7" stopColor="#e6d7c0" />
          <stop offset="1" stopColor="#a8967e" />
        </linearGradient>
        <linearGradient id={`${u}-flame`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#e0506e" />
          <stop offset="0.35" stopColor="#ffb35c" />
          <stop offset="1" stopColor="#fff4c9" />
        </linearGradient>
        <linearGradient id={`${u}-smoke`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#d8cce8" stopOpacity="0.6" />
          <stop offset="1" stopColor="#d8cce8" stopOpacity="0" />
        </linearGradient>
      </defs>
      <circle className="lc-halo" cx="24" cy="30" r="22" fill={`url(#${u}-halo)`} />
      <path className="lc-smoke" d="M24,12 c-4,-4 4,-7 0,-11 c-3,-3 2,-6 1,-9" fill="none" stroke={`url(#${u}-smoke)`} strokeWidth="1.4" strokeLinecap="round" />
      {/* wax body, a melted pool on top and drips that creep down */}
      <path d="M15,46 C15,44 33,44 33,46 L33,82 L15,82 Z" fill={`url(#${u}-wax)`} />
      <ellipse cx="24" cy="46" rx="9" ry="2.6" fill="#fff6e6" />
      <ellipse cx="24" cy="46.3" rx="5" ry="1.3" fill="#f6e2b8" />
      <path className="lc-drip" d="M28.5,46.5 c1.2,0 1.6,1.2 1.6,3 l0,6 c0,1.6 -2,1.6 -2,0 l0,-7 z" fill="#f8eedc" />
      <path className="lc-drip lc-drip2" d="M17.5,46.8 c1,0 1.3,1 1.3,2.4 l0,3.6 c0,1.3 -1.7,1.3 -1.7,0 l0,-4.6 z" fill="#f2e6d0" />
      <circle className="lc-bead" cx="29.1" cy="56" r="1.3" fill="#fbf2e2" />
      {/* brass dish */}
      <path d="M8,82 C8,79 40,79 40,82 C40,86 33,88 24,88 C15,88 8,86 8,82 Z" fill="#8a6a2a" />
      <ellipse cx="24" cy="81.5" rx="15" ry="2.4" fill="#c9a24a" />
      <path d="M40,83 q5,0 5,3 q0,3 -5,2" fill="none" stroke="#8a6a2a" strokeWidth="1.8" />
      {/* wick and flame */}
      <path d="M24,46 q0.6,-3 -0.4,-5" stroke="#2a1a12" strokeWidth="1.3" fill="none" strokeLinecap="round" />
      <g className="lc-flame">
        <path d="M24,12 C24,12 30.5,23 31.4,28 C32.4,33 30.6,38 27.6,40.4 C26.3,41.4 25,42 24,42 C23,42 21.7,41.4 20.4,40.4 C17.4,38 15.6,33 16.6,28 C17.5,23 24,12 24,12 Z" fill={`url(#${u}-flame)`} />
        <path d="M24,24 C24,24 27.2,30 27.2,33.4 C27.2,36.6 25.5,39 24,39 C22.5,39 20.8,36.6 20.8,33.4 C20.8,30 24,24 24,24 Z" fill="#fffbe8" />
        <ellipse cx="24" cy="40" rx="2.4" ry="1.6" fill="#8ab4ff" opacity="0.55" />
      </g>
    </svg>
  )
}

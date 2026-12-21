import { useEffect, useRef, useState } from 'react'

// Small motion helpers: click ripples, count-ups and media queries.

export const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

/**
 * A soft ripple from the point you press on any button. It is drawn by CSS (`.rippling::after`) from two custom
 * properties, so no elements are added inside React's buttons.
 */
export function installRipples() {
  document.addEventListener(
    'pointerdown',
    (e) => {
      const el = (e.target as Element | null)?.closest?.('button, .btn, .choice') as HTMLElement | null
      if (!el || (el as HTMLButtonElement).disabled || reducedMotion()) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--rx', `${e.clientX - r.left}px`)
      el.style.setProperty('--ry', `${e.clientY - r.top}px`)
      el.style.setProperty('--rs', `${Math.max(r.width, r.height) * 2.4}px`)
      el.classList.remove('rippling')
      void el.offsetWidth // restart the animation
      el.classList.add('rippling')
      window.setTimeout(() => el.classList.remove('rippling'), 650)
    },
    { capture: true },
  )
}

/** Counts up from 0 to `target` with an ease-out, for scores. */
export function useCountUp(target: number | null | undefined, ms = 1100): number | null {
  const [v, setV] = useState<number | null>(target == null ? null : reducedMotion() ? target : 0)
  const from = useRef(0)
  useEffect(() => {
    if (target == null) {
      setV(null)
      return
    }
    if (reducedMotion()) {
      setV(target)
      return
    }
    const start = performance.now()
    const a = from.current
    let raf = 0
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / ms)
      const e = 1 - Math.pow(1 - k, 3)
      const now = a + (target - a) * e
      setV(now)
      from.current = now
      if (k < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, ms])
  return v
}

/** True while a CSS media query matches. */
export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => typeof matchMedia !== 'undefined' && matchMedia(query).matches)
  useEffect(() => {
    const mq = matchMedia(query)
    const on = () => setM(mq.matches)
    on()
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [query])
  return m
}

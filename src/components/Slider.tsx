import { useId, useRef, useState } from 'react'
import { sfx } from '../lib/sfx'

/** A styled range slider: a glowing filled track, a moon thumb, and a value bubble that rises while you drag. */
export function Slider({
  label,
  value,
  min,
  max,
  step,
  onChange,
  format = (v) => String(v),
  marks,
}: {
  label: string
  value: number
  min: number
  max: number
  step: number
  onChange: (v: number) => void
  format?: (v: number) => string
  /** Labels under the track, e.g. ["Slow", "Normal", "Fast"]. */
  marks?: string[]
}) {
  const id = useId()
  const [active, setActive] = useState(false)
  const last = useRef(0)
  // Held inside the track even if a saved value is outside the range.
  const p = Math.min(100, Math.max(0, ((value - min) / (max - min)) * 100))
  return (
    <div className={`slider ${active ? 'active' : ''}`} style={{ '--p': `${p}%` } as React.CSSProperties}>
      <div className="slider-head">
        <label htmlFor={id}>{label}</label>
        <output htmlFor={id} className="slider-value">
          {format(value)}
        </output>
      </div>
      <div className="slider-track">
        <span className="slider-fill" />
        <span className="slider-bubble" aria-hidden>
          {format(value)}
        </span>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={step}
          value={value}
          data-sfx-off
          onPointerDown={() => setActive(true)}
          onPointerUp={() => setActive(false)}
          onPointerCancel={() => setActive(false)}
          onBlur={() => setActive(false)}
          onChange={(e) => {
            const v = Number(e.target.value)
            const now = performance.now()
            if (now - last.current > 45) {
              last.current = now
              sfx.slide((v - min) / (max - min))
            }
            onChange(v)
          }}
        />
      </div>
      {marks && (
        <div className="slider-marks" aria-hidden>
          {marks.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </div>
      )}
    </div>
  )
}

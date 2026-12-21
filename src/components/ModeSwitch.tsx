import type { LessonMode } from '../lib/settings'
import './mode-switch.css'

/**
 * Full lesson or quick summary, with how long each takes: on the lesson itself (switches what she teaches) and on
 * the course page (sets what Start and Continue open). A pill slides to the one that's on.
 */
export function ModeSwitch({
  mode,
  onMode,
  full,
  quick,
  labels = { full: 'Full lesson', summary: 'Summary' },
  each = false,
  label = 'Full lesson or summary',
  className = '',
}: {
  mode: LessonMode
  onMode: (m: LessonMode) => void
  /** Minutes each takes. */
  full: number
  quick: number
  labels?: Record<LessonMode, string>
  /** "~10 min each" (for a whole course). */
  each?: boolean
  label?: string
  className?: string
}) {
  const opt = (m: LessonMode, min: number) => (
    <button
      type="button"
      role="radio"
      aria-checked={mode === m}
      className={`ms-opt ${mode === m ? 'on' : ''}`}
      onClick={() => mode !== m && onMode(m)}
      data-sfx="toggle"
    >
      <span className="ms-l">{labels[m]}</span>
      <span className="ms-t">
        ~{min} min{each ? ' each' : ''}
      </span>
    </button>
  )
  return (
    <div className={`mode-switch is-${mode} ${className}`} role="radiogroup" aria-label={label}>
      <span className="ms-ink" aria-hidden />
      {opt('full', full)}
      {opt('summary', quick)}
    </div>
  )
}

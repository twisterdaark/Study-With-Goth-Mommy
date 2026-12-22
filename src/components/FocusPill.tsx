// The focus session outside its own page: a small ring pill on every other page while a session runs (tap to go back),
// and a one-line "focused today · streak" link on the home page.
import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { clock, focusStreak, isBreak, minutesOn, minutesText, phaseFrac, remaining } from '../lib/focus'
import { useFocus } from '../lib/focusStore'
import { FOCUS_PATH, TimerIcon } from '../pages/Focus'
import './focuspill.css'

function useSecond(on: boolean) {
  const [, setN] = useState(0)
  useEffect(() => {
    if (!on) return
    const t = window.setInterval(() => setN((n) => n + 1), 1000)
    return () => window.clearInterval(t)
  }, [on])
  return Date.now()
}

export function FocusPill() {
  const f = useFocus()
  const loc = useLocation()
  const s = f.session
  const live = !!s && s.phase !== 'ready' && s.pausedAt == null
  const now = useSecond(live)
  if (!s || loc.pathname === FOCUS_PATH) return null
  const brk = isBreak(s.phase)
  const label = s.phase === 'ready' ? `Round ${s.round} ready` : s.pausedAt != null ? 'Paused' : brk ? 'Break' : 'Focus'
  return (
    <Link
      to={FOCUS_PATH}
      className={`focus-pill ph-${s.phase} ${s.pausedAt != null ? 'paused' : ''}`}
      style={{ ['--f' as string]: s.phase === 'ready' ? 0 : 1 - phaseFrac(s, now) }}
      title="Back to your focus session"
      data-sfx="page"
    >
      <span className="fp-ring" aria-hidden />
      <span className="fp-text">
        <span className="fp-k">{label}</span>
        {s.phase !== 'ready' && <span className="fp-t">{clock(remaining(s, now))}</span>}
      </span>
    </Link>
  )
}

/** Home: minutes focused today and the streak, or the running session's clock; a tap opens the focus page. */
export function FocusHomeLine() {
  const f = useFocus()
  const s = f.session
  const live = !!s && s.phase !== 'ready' && s.pausedAt == null
  const now = useSecond(live)
  const today = minutesOn(f.stats, now)
  const streak = focusStreak(f.stats, now)
  return (
    <Link to={FOCUS_PATH} className={`focus-line ${s ? 'running' : ''}`} data-sfx="page">
      <span className="fl-icon" aria-hidden>
        <TimerIcon size={17} />
      </span>
      <span className="fl-text">
        {s ? (
          <>
            <strong>{s.phase === 'ready' ? `Round ${s.round} ready` : isBreak(s.phase) ? 'On a break' : 'Focusing'}</strong>
            {s.phase !== 'ready' && <span> · {clock(remaining(s, now))} left</span>}
          </>
        ) : (
          <>
            <strong>Focus session</strong>
            <span>
              {' '}
              · {minutesText(today)} today{streak > 0 ? ` · 🔥 ${streak} ${streak === 1 ? 'day' : 'days'}` : ''}
            </span>
          </>
        )}
      </span>
      <span className="fl-go">
        {s ? 'Open' : 'Start'} <span aria-hidden>›</span>
      </span>
    </Link>
  )
}

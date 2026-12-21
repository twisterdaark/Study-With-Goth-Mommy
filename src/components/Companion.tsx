import { useState } from 'react'
import bust from '../assets/art/mommy-bust.webp'
import avatar from '../assets/art/mommy-avatar.webp'
import { useSettings } from '../lib/settings'
import { say, setMuted, stopSpeaking, useCompanion } from '../lib/voice'
import { Markdown } from './Markdown'

function SpeakerIcon({ muted }: { muted: boolean }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden>
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {muted ? (
        <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      )}
    </svg>
  )
}

export function MuteButton({ compact }: { compact?: boolean }) {
  const s = useSettings()
  const c = useCompanion()
  if (!c.voiceAvailable) return null
  return (
    <button
      className={`icon-btn ${s.muted ? '' : 'on'}`}
      onClick={() => setMuted(!s.muted)}
      title={s.muted ? 'Unmute Mommy' : 'Mute Mommy'}
      aria-pressed={!s.muted}
    >
      <SpeakerIcon muted={s.muted} />
      {!compact && <span>{s.muted ? 'Muted' : 'Voice on'}</span>}
    </button>
  )
}

/** Mommy at the side of every page: her portrait, what she last said, and the voice controls. */
export function Companion() {
  const c = useCompanion()
  const [open, setOpen] = useState(false)
  return (
    <>
      <aside className={`companion ${open ? 'open' : ''} mood-${c.mood} ${c.speaking ? 'speaking' : ''}`}>
        <div className="arch">
          <img src={bust} alt="Goth Mommy, your tutor" />
          <div className="arch-glow" />
        </div>
        <div className="bubble-say" aria-live="polite">
          {c.line ? <Markdown>{c.line.length > 900 ? c.line.slice(0, 900) + '…' : c.line}</Markdown> : <p className="muted">…</p>}
        </div>
        <div className="row center-x">
          <MuteButton />
          {c.voiceAvailable &&
            (c.speaking ? (
              <button className="icon-btn" onClick={stopSpeaking}>
                ■ Stop
              </button>
            ) : (
              c.line && (
                <button className="icon-btn" onClick={() => say(c.line, { force: true, mood: c.mood })}>
                  ▶ Say it again
                </button>
              )
            ))}
        </div>
        <button className="ghost close-companion" onClick={() => setOpen(false)} aria-label="Hide Mommy">
          ✕
        </button>
      </aside>
      <button className={`companion-fab ${c.speaking ? 'speaking' : ''}`} onClick={() => setOpen(!open)} aria-label="Show Mommy">
        <img src={avatar} alt="" />
      </button>
    </>
  )
}

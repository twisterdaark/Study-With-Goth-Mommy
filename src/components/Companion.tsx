import { useEffect, useState } from 'react'
import { nameOf, useSettings } from '../lib/settings'
import { sfx } from '../lib/sfx'
import { say, setMuted, stopSpeaking, useCompanion } from '../lib/voice'
import { AskBeside, AskIcon } from './AskHer'
import { Markdown } from './Markdown'
import { MommyRig } from './MommyRig'
import { HeartMeter } from './Rewards'
import { Scene } from './Scene'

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
      data-sfx-off
      onClick={() => {
        sfx.toggle(s.muted)
        setMuted(!s.muted)
      }}
      title={s.muted ? `Unmute ${nameOf(s)}` : `Mute ${nameOf(s)}`}
      aria-label={s.muted ? `Unmute ${nameOf(s)}` : `Mute ${nameOf(s)}`}
      aria-pressed={!s.muted}
    >
      <SpeakerIcon muted={s.muted} />
      {!compact && <span>{s.muted ? 'Muted' : 'Voice on'}</span>}
    </button>
  )
}

/** Mute, and Stop or Say it again. */
export function VoiceButtons({ compact }: { compact?: boolean }) {
  const c = useCompanion()
  if (!c.voiceAvailable) return null
  return (
    <div className="row center-x voice-buttons">
      <MuteButton compact={compact} />
      {c.speaking ? (
        <button className="icon-btn" onClick={stopSpeaking}>
          ■ Stop
        </button>
      ) : (
        c.line && (
          <button className="icon-btn" onClick={() => say(c.line, { force: true, mood: c.mood === 'idle' ? 'speaking' : c.mood })}>
            ▶ {compact ? 'Again' : 'Say it again'}
          </button>
        )
      )}
    </div>
  )
}

/** Her little reactions ("Mm~", "Hmm…") that pop up by her head for a moment. */
export function Emote({ className = '' }: { className?: string }) {
  const c = useCompanion()
  const [shown, setShown] = useState<{ text: string; at: number } | null>(null)
  useEffect(() => {
    if (!c.emote) return
    setShown(c.emote)
    const t = window.setTimeout(() => setShown(null), 2800)
    return () => window.clearTimeout(t)
  }, [c.emote])
  if (!shown) return null
  return (
    <div key={shown.at} className={`emote ${className}`} aria-hidden>
      {shown.text}
    </div>
  )
}

/** What she last said. A new line slides in; three dots pulse while she talks. */
export function SpeechBubble({ className = '', max = 900 }: { className?: string; max?: number }) {
  const c = useCompanion()
  const text = c.line.length > max ? c.line.slice(0, max) + '…' : c.line
  return (
    <div className={`say ${className} ${c.speaking ? 'speaking' : ''}`} aria-live="polite">
      <div key={c.line.slice(0, 120)} className="say-in">
        {c.line ? <Markdown>{text}</Markdown> : <p className="muted">…</p>}
      </div>
      {c.speaking && (
        <span className="say-wave" aria-hidden>
          <i />
          <i />
          <i />
        </span>
      )}
    </div>
  )
}

/** Her bust in a gothic arch window, standing in your study area. */
export function Arch({ className = '' }: { className?: string }) {
  const s = useSettings()
  const c = useCompanion()
  return (
    <div className={`arch ${className} mood-${c.mood} ${c.speaking ? 'speaking' : ''}`}>
      <Scene id={s.scene} still />
      <div className="arch-shade" />
      <MommyRig rig="bust" className="arch-rig" />
      <Emote />
      <div className="arch-frame" />
    </div>
  )
}

/** A real answer rather than a one-liner: she steps back a little so there is room to read it. */
const isLong = (line: string) => line.length > 180

/** Why she went quiet, when her voice failed. */
function VoiceNote() {
  const c = useCompanion()
  return c.voice === 'claude' && c.voiceNote ? <p className="muted small voice-note">🔇 {c.voiceNote}</p> : null
}

/** Wide screens: Mommy in a column at the side of every page. */
export function Companion() {
  const c = useCompanion()
  return (
    <aside className={`companion ${c.speaking ? 'speaking' : ''} ${isLong(c.line) ? 'long' : ''}`}>
      <Arch />
      <SpeechBubble max={Infinity} className="tail-up" />
      <AskBeside />
      <VoiceNote />
      <VoiceButtons />
      <HeartMeter />
    </aside>
  )
}

export const FACE = { x: 300, y: 235, w: 400, h: 400 }

/** Narrow screens: a dock along the bottom with her face and her last line; tap to open her panel. */
export function Dock() {
  const c = useCompanion()
  const s = useSettings()
  const me = nameOf(s)
  const [open, setOpen] = useState(false)
  const toggle = () => setOpen((o) => !o)
  return (
    <div className={`dock ${open ? 'open' : ''} ${c.speaking ? 'speaking' : ''}`}>
      {open && (
        <div className={`dock-sheet ${isLong(c.line) ? 'long' : ''}`}>
          <Arch className="small" />
          <SpeechBubble max={Infinity} className="tail-up" />
          <AskBeside />
          <VoiceNote />
        </div>
      )}
      <div className="dock-bar">
        <div className="dock-face">
          <MommyRig rig="bust" view={FACE} label={`${me} (tap her)`} />
          {!open && <Emote className="mini" />}
        </div>
        <button className="dock-line" onClick={toggle} aria-expanded={open} data-sfx="soft">
          <span className="dock-name">
            {me}
            {c.speaking ? ' is speaking…' : ''}
          </span>
          <span className="dock-text">{c.line ? c.line.replace(/[#*_`>]/g, '') : '…'}</span>
        </button>
        <HeartMeter variant="dock" />
        <VoiceButtons compact />
        <button className="icon-btn dock-toggle ask" onClick={toggle} aria-label={open ? `Hide ${me}` : `Ask ${me}`} title={open ? undefined : `Ask ${me}`} data-sfx="soft">
          {open ? (
            <span className="chev down" aria-hidden>
              ▴
            </span>
          ) : (
            <AskIcon size={20} />
          )}
        </button>
      </div>
    </div>
  )
}

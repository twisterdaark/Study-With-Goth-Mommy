// Her, big in the room on the home page: what she last said by her head, and a round phone button at her feet
// that rings her for a hands-free voice call.
import { useLiveQuery } from 'dexie-react-hooks'
import { useState } from 'react'
import { CallMode, type MicStart, PhoneIcon, placeCall } from '../components/CallMode'
import { Emote, SpeechBubble } from '../components/Companion'
import { MommyRig } from '../components/MommyRig'
import { hasFull } from '../lib/art'
import { type Course, db, uid } from '../lib/db'
import { useLook } from '../lib/looks'
import { nameOf, useSettings } from '../lib/settings'
import { say, stopSpeaking, useCompanion } from '../lib/voice'

// How much of her full-length picture to show: head to thighs in the room on wide screens, head to waist (so
// she is big) in the top of a narrow pane. home.css sizes the figure from these (1000 / 744 and 680 / 600).
const WIDE_VIEW = { x: 140, y: 0, w: 744, h: 1000 }
const NARROW_VIEW = { x: 170, y: 0, w: 680, h: 600 }
// The same shapes on the close-up picture, for a look that has no full-body picture yet.
const BUST_WIDE = { x: 60, y: 50, w: 904, h: 1215 }
const BUST_NARROW = { x: 100, y: 60, w: 824, h: 727 }

/** When there is no course yet, the call is just a chat about whatever you want to study. */
const ANYTHING: Course = {
  id: 'home-call',
  name: 'Anything I want to study',
  description: 'A general study call: help me with whatever subject or question I bring up.',
  overview: '',
  createdAt: 0,
  updatedAt: 0,
}

/** "Again" (or "Stop" while she talks), small, under her speech bubble. */
function Again() {
  const c = useCompanion()
  if (!c.voiceAvailable) return null
  if (c.speaking)
    return (
      <button type="button" className="hs-again" onClick={stopSpeaking}>
        <span aria-hidden>■</span> Stop
      </button>
    )
  if (!c.line) return null
  return (
    <button type="button" className="hs-again" onClick={() => say(c.line, { force: true, mood: c.mood === 'idle' ? 'speaking' : c.mood })}>
      <span aria-hidden>▶</span> Again
    </button>
  )
}

export function HerStage({ narrow, course }: { narrow: boolean; course: Course | null }) {
  const s = useSettings()
  const c = useCompanion()
  const me = nameOf(s)
  const full = hasFull(useLook().art)
  const about = course ?? ANYTHING
  // Loaded ahead, so the phone button can start the call (and the microphone) straight from the click.
  const materials = useLiveQuery(() => (course ? db.materials.where({ courseId: course.id }).sortBy('addedAt') : []), [course?.id])
  const [call, setCall] = useState<{ started: MicStart; course: Course } | null>(null)

  return (
    <aside className={`hs ${c.speaking ? 'speaking' : ''}`} aria-label={me}>
      <div className="hs-figure">
        <MommyRig
          key={narrow ? 'n' : 'w'}
          rig={full ? 'full' : 'bust'}
          view={full ? (narrow ? NARROW_VIEW : WIDE_VIEW) : narrow ? BUST_NARROW : BUST_WIDE}
          className={full ? 'hs-rig' : 'hs-rig hs-close'}
          label={`${me} (tap her)`}
        />
        <Emote className="full" />
        <button
          type="button"
          className="hs-call"
          onClick={() => setCall({ started: placeCall(), course: about })}
          disabled={!!call}
          title={course ? `Call ${me} about ${course.name}` : `Call ${me}`}
          aria-label={`Call ${me}`}
        >
          <PhoneIcon size={22} />
        </button>
      </div>
      <div className="hs-say">
        <SpeechBubble className="tail-right" max={360} />
        <Again />
      </div>
      {call && (
        <CallMode
          course={call.course}
          materials={call.course.id === about.id ? (materials ?? []) : []}
          started={call.started}
          topic={call.course === ANYTHING ? 'Just talking' : call.course.name}
          onTurn={(said, _sent, reply) => {
            if (call.course === ANYTHING) return
            // Saved like typed messages, so the call shows up in that course's tutor chat.
            const at = Date.now()
            void db.chats.bulkAdd([
              { id: uid(), courseId: call.course.id, role: 'user', text: said, createdAt: at },
              { id: uid(), courseId: call.course.id, role: 'assistant', text: reply, createdAt: at + 1 },
            ])
          }}
          onClose={() => setCall(null)}
        />
      )}
    </aside>
  )
}

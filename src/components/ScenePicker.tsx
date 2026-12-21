import { useEffect, useRef, useState } from 'react'
import { fill } from '../lib/lines'
import { saveSettings, useSettings, type SceneId } from '../lib/settings'
import { say } from '../lib/voice'
import { SCENES, Scene } from './Scene'

/** A live little window into a room: it only moves while it's on screen (six full scenes at once would be wasteful). */
function Thumb({ id, animate }: { id: SceneId; animate: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const [seen, setSeen] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(([e]) => setSeen(e.isIntersecting), { rootMargin: '60px' })
    io.observe(el)
    return () => io.disconnect()
  }, [])
  return (
    <span ref={ref} className="scene-thumb">
      <Scene id={id} still={!animate || !seen} lite />
    </span>
  )
}

/** Pick where you study: each card is the room, gently moving. */
export function ScenePicker() {
  const s = useSettings()
  return (
    <div className="scene-picker" role="radiogroup" aria-label="Study area">
      {SCENES.map((sc) => (
        <button
          key={sc.id}
          type="button"
          role="radio"
          aria-checked={s.scene === sc.id}
          className={`scene-card ${s.scene === sc.id ? 'on' : ''}`}
          data-sfx="whoosh"
          onClick={() => {
            if (s.scene === sc.id) return
            saveSettings({ scene: sc.id })
            void say(fill(sc.line), { mood: 'happy' })
          }}
        >
          <Thumb id={sc.id} animate={s.animateMommy} />
          <span className="scene-name">{sc.name}</span>
          <small>{sc.note}</small>
        </button>
      ))}
    </div>
  )
}

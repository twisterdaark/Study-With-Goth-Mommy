import { fill } from '../lib/lines'
import { saveSettings, useSettings } from '../lib/settings'
import { say } from '../lib/voice'
import { SCENES, Scene } from './Scene'

/** Pick where you study: each card is a still of the scene. */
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
          <span className="scene-thumb">
            <Scene id={sc.id} still />
          </span>
          <span className="scene-name">{sc.name}</span>
          <small>{sc.note}</small>
        </button>
      ))}
    </div>
  )
}

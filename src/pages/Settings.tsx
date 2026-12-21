import { useRef, useState } from 'react'
import { ScenePicker } from '../components/ScenePicker'
import { Slider } from '../components/Slider'
import { Toggle } from '../components/Toggle'
import { download, exportAll, importAll } from '../lib/backup'
import { inClaude } from '../lib/claude'
import { type Effort, MODELS, type Voice, saveSettings, useSettings } from '../lib/settings'
import { sfx, syncAmbience } from '../lib/sfx'
import { say, setDeviceVoice, setLiveRate, setMuted, stopSpeaking, useCompanion } from '../lib/voice'

const VOICES: { id: Voice; label: string; note: string }[] = [
  { id: 'buttery', label: 'Velvet', note: 'Low, warm and smooth. Her default.' },
  { id: 'rounded', label: 'Candlelight', note: 'Soft and round.' },
  { id: 'airy', label: 'Whisper', note: 'Light and breathy.' },
  { id: 'glassy', label: 'Crystal', note: 'Clear and bright.' },
]

const pct = (v: number) => `${Math.round(v * 100)}%`

/** A group of big tappable options, one of which is picked. */
function Picks<T extends string>({ value, options, onPick }: { value: T; options: { id: T; label: string; note: string }[]; onPick: (id: T) => void }) {
  return (
    <div className="picks" role="radiogroup">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={value === o.id}
          className={`pick-card ${value === o.id ? 'on' : ''}`}
          onClick={() => onPick(o.id)}
        >
          <strong>{o.label}</strong>
          <small>{o.note}</small>
        </button>
      ))}
    </div>
  )
}

function VoiceStatus() {
  const c = useCompanion()
  const s = useSettings()
  if (c.voice === 'loading') return <p className="status">Listening for her voice…</p>
  if (c.voice === 'claude') return <p className="status ok">Claude's voice is ready.</p>
  return (
    <div className="stack tight">
      <p className={`status ${c.voice === 'device' ? 'ok' : 'warn'}`}>
        {c.voice === 'device' ? "Using your device's own voice." : 'Her voice is off in this window.'}
      </p>
      <p className="muted small">{c.voiceNote}</p>
      {c.deviceVoiceAvailable && (
        <Toggle
          checked={s.deviceVoice}
          onChange={setDeviceVoice}
          label="Use my device's voice instead"
          note="Works anywhere. It sounds less natural than Claude's voice."
        />
      )}
    </div>
  )
}

export function SettingsPage() {
  const s = useSettings()
  const companion = useCompanion()
  const [key, setKey] = useState(s.apiKey)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="page narrow settings">
      <p className="eyebrow">The parlour</p>
      <h1>Settings</h1>

      <section className="card stack">
        <h2>Where you study</h2>
        <p className="muted small">The room fills the background and sits behind Mommy.</p>
        <ScenePicker />
        <Toggle
          checked={s.animateMommy}
          onChange={(on) => saveSettings({ animateMommy: on })}
          label="Living room and Mommy"
          note="Candles flicker, rain falls, she breathes, blinks and talks. Turn off to keep everything still."
        />
      </section>

      <section className="card stack">
        <h2>Her voice</h2>
        <VoiceStatus />
        <Toggle checked={!s.muted} onChange={(on) => setMuted(!on)} label="Let her speak out loud" disabled={!companion.voiceAvailable} />
        <Toggle
          checked={s.murmurs}
          onChange={(on) => saveSettings({ murmurs: on })}
          label="Her little sounds"
          note="Mm~, hmm… and small reactions while she thinks, reads and talks, and when you poke her."
        />
        {companion.voice === 'claude' && (
          <>
            <h3 className="sub">Which voice</h3>
            <Picks value={s.voice} options={VOICES} onPick={(v) => saveSettings({ voice: v })} />
          </>
        )}
        <Slider
          label="Pace"
          value={s.rate}
          min={0.7}
          max={1.3}
          step={0.05}
          format={(v) => `${v.toFixed(2)}×`}
          marks={['Slow', 'Normal', 'Fast']}
          onChange={(v) => {
            saveSettings({ rate: v })
            setLiveRate(v)
          }}
        />
        <div className="row">
          <button
            disabled={!companion.voiceAvailable}
            onClick={() =>
              say(`Hello${s.studentName ? `, ${s.studentName}` : ', darling'}. Sit with me a while, and we'll make this material yours.`, {
                force: true,
                mood: 'happy',
                murmur: 'greet',
              })
            }
          >
            ▶ Hear her
          </button>
          {companion.speaking && (
            <button className="ghost" onClick={stopSpeaking}>
              ■ Stop
            </button>
          )}
        </div>
      </section>

      <section className="card stack">
        <h2>Sounds</h2>
        <Toggle checked={s.uiSounds} onChange={(on) => saveSettings({ uiSounds: on })} label="Button and page sounds" note="Soft clicks, chimes and page turns." />
        {s.uiSounds && (
          <Slider
            label="Sound volume"
            value={s.sfxVolume}
            min={0}
            max={1}
            step={0.05}
            format={pct}
            onChange={(v) => saveSettings({ sfxVolume: v })}
          />
        )}
        <Toggle
          checked={s.ambience}
          onChange={(on) => {
            saveSettings({ ambience: on })
            syncAmbience()
          }}
          label="Room ambience"
          note="Rain, a crackling fire, wind, an organ… to match the room you picked."
        />
        {s.ambience && (
          <Slider
            label="Ambience volume"
            value={s.ambienceVolume}
            min={0}
            max={1}
            step={0.05}
            format={pct}
            onChange={(v) => saveSettings({ ambienceVolume: v })}
          />
        )}
      </section>

      <section className="card stack">
        <h2>Tutor</h2>
        <Picks
          value={s.persona}
          options={[
            { id: 'goth', label: 'Goth Mommy', note: 'Warm, dark, a little teasing.' },
            { id: 'plain', label: 'Plain tutor', note: 'Just the facts.' },
          ]}
          onPick={(p) => saveSettings({ persona: p })}
        />
        <label className="field">
          <span>What should she call you? (optional)</span>
          <input value={s.studentName} onChange={(e) => saveSettings({ studentName: e.target.value })} />
        </label>
      </section>

      {inClaude ? (
        <section className="card stack">
          <h2>Mommy's mind</h2>
          <p className="muted small">
            She runs on your own Claude plan, so there's no key and no extra bill. Studying uses your plan's usage like any
            other chat.
          </p>
          <Picks
            value={s.modelTier}
            options={[
              { id: 'default', label: 'Balanced', note: 'Quick and thorough enough for most study. Default.' },
              { id: 'complex', label: 'Deep thought', note: 'Slower, more careful exams and grading. Uses more of your plan.' },
            ]}
            onPick={(t) => saveSettings({ modelTier: t })}
          />
        </section>
      ) : (
        <>
          <section className="card stack">
            <h2>Anthropic API key</h2>
            <p className="muted small">
              This copy of the app runs outside Claude, so it needs an API key, billed separately from a Claude
              subscription. Open the Claude version to study on your own plan instead. The key is saved in this browser
              only.
            </p>
            <div className="row">
              <input
                type="password"
                placeholder="sk-ant-…"
                value={key}
                onChange={(e) => setKey(e.target.value)}
                aria-label="API key"
                autoComplete="off"
              />
              <button
                onClick={() => {
                  saveSettings({ apiKey: key.trim() })
                  sfx.success()
                  setMsg('Key saved.')
                }}
              >
                Save
              </button>
            </div>
            {s.apiKey && <p className="small muted">A key is saved (ends in …{s.apiKey.slice(-4)}).</p>}
          </section>

          <section className="card stack">
            <h2>Model</h2>
            <Picks value={s.model} options={MODELS.map((m) => ({ id: m.id, label: m.label, note: m.note }))} onPick={(m) => saveSettings({ model: m })} />
            <label className="field">
              <span>Effort (how hard it thinks)</span>
              <select value={s.effort} onChange={(e) => saveSettings({ effort: e.target.value as Effort })}>
                <option value="low">Low: fastest, cheapest</option>
                <option value="medium">Medium: good default</option>
                <option value="high">High: better questions and grading</option>
                <option value="xhigh">Extra high</option>
                <option value="max">Max: slowest, most thorough</option>
              </select>
            </label>
          </section>
        </>
      )}

      <section className="card stack">
        <h2>Backup</h2>
        <p className="muted small">
          {inClaude
            ? 'Your courses are saved to your private space in this app, so they follow you between devices. You can also keep a backup file.'
            : 'Everything lives in this browser. Export a backup to move it to another device or keep it safe.'}
        </p>
        <div className="row wrap">
          <button
            className="secondary"
            onClick={async () => {
              try {
                await download(await exportAll(), `study-backup-${new Date().toISOString().slice(0, 10)}.json`)
              } catch (e) {
                setMsg(e instanceof Error ? e.message : String(e))
              }
            }}
          >
            Export backup
          </button>
          <button className="secondary" onClick={() => fileRef.current?.click()}>
            Import backup
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0]
              if (!f) return
              try {
                const n = await importAll(f)
                setMsg(`Imported ${n} items.`)
              } catch (err) {
                setMsg(err instanceof Error ? err.message : String(err))
              }
              e.target.value = ''
            }}
          />
        </div>
      </section>
      {msg && <p className="notice">{msg}</p>}
    </div>
  )
}

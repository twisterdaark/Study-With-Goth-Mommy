import { useRef, useState } from 'react'
import { download, exportAll, importAll } from '../lib/backup'
import { inClaude } from '../lib/claude'
import { type Effort, MODELS, type Voice, saveSettings, useSettings } from '../lib/settings'
import { say, stopSpeaking, useCompanion } from '../lib/voice'

const VOICES: { id: Voice; label: string; note: string }[] = [
  { id: 'buttery', label: 'Velvet', note: 'low, warm and smooth (her default)' },
  { id: 'rounded', label: 'Candlelight', note: 'soft and round' },
  { id: 'airy', label: 'Whisper', note: 'light and breathy' },
  { id: 'glassy', label: 'Crystal', note: 'clear and bright' },
]

export function SettingsPage() {
  const s = useSettings()
  const companion = useCompanion()
  const [key, setKey] = useState(s.apiKey)
  const [msg, setMsg] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  return (
    <div className="page narrow">
      <p className="eyebrow">The parlour</p>
      <h1>Settings</h1>

      {inClaude ? (
        <section className="card stack">
          <h2>Mommy's mind</h2>
          <p className="muted small">
            She runs on your own Claude plan, so there's no key and no extra bill. Studying uses your plan's usage like any
            other chat.
          </p>
          <label className="radio">
            <input type="radio" name="tier" checked={s.modelTier === 'default'} onChange={() => saveSettings({ modelTier: 'default' })} />
            <span>
              <strong>Balanced</strong> <span className="muted small">quick and thorough enough for most study (default)</span>
            </span>
          </label>
          <label className="radio">
            <input type="radio" name="tier" checked={s.modelTier === 'complex'} onChange={() => saveSettings({ modelTier: 'complex' })} />
            <span>
              <strong>Deep thought</strong> <span className="muted small">slower, more careful exams and grading, uses more of your plan</span>
            </span>
          </label>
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
            {MODELS.map((m) => (
              <label key={m.id} className="radio">
                <input type="radio" name="model" checked={s.model === m.id} onChange={() => saveSettings({ model: m.id })} />
                <span>
                  <strong>{m.label}</strong> <span className="muted small">{m.note}</span>
                </span>
              </label>
            ))}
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
        <h2>Her voice</h2>
        {!companion.voiceAvailable && (
          <p className="muted small">Her voice works when the app is opened inside Claude.</p>
        )}
        <label className="check">
          <input type="checkbox" checked={!s.muted} onChange={(e) => saveSettings({ muted: !e.target.checked })} />
          <span>Let her speak out loud</span>
        </label>
        {VOICES.map((v) => (
          <label key={v.id} className="radio">
            <input type="radio" name="voice" checked={s.voice === v.id} onChange={() => saveSettings({ voice: v.id })} />
            <span>
              <strong>{v.label}</strong> <span className="muted small">{v.note}</span>
            </span>
          </label>
        ))}
        <label className="field">
          <span>Pace: {s.rate.toFixed(2)}×</span>
          <input
            type="range"
            min={0.7}
            max={1.3}
            step={0.05}
            value={s.rate}
            onChange={(e) => saveSettings({ rate: Number(e.target.value) })}
          />
        </label>
        <div className="row">
          <button
            className="secondary"
            disabled={!companion.voiceAvailable}
            onClick={() =>
              say(`Hello${s.studentName ? `, ${s.studentName}` : ', darling'}. Sit with me a while, and we'll make this material yours.`, {
                force: true,
                mood: 'speaking',
              })
            }
          >
            ▶ Hear her
          </button>
          {companion.speaking && (
            <button className="ghost" onClick={stopSpeaking}>
              Stop
            </button>
          )}
        </div>
      </section>

      <section className="card stack">
        <h2>Tutor</h2>
        <label className="radio">
          <input type="radio" name="persona" checked={s.persona === 'goth'} onChange={() => saveSettings({ persona: 'goth' })} />
          <span>
            <strong>Goth Mommy</strong> <span className="muted small">warm, dark, a little teasing</span>
          </span>
        </label>
        <label className="radio">
          <input type="radio" name="persona" checked={s.persona === 'plain'} onChange={() => saveSettings({ persona: 'plain' })} />
          <span>
            <strong>Plain tutor</strong> <span className="muted small">just the facts</span>
          </span>
        </label>
        <label className="field">
          <span>What should she call you? (optional)</span>
          <input value={s.studentName} onChange={(e) => saveSettings({ studentName: e.target.value })} />
        </label>
      </section>

      <section className="card stack">
        <h2>Backup</h2>
        <p className="muted small">
          {inClaude
            ? 'Your courses are saved to your private space in this app, so they follow you between devices. You can also keep a backup file.'
            : 'Everything lives in this browser. Export a backup to move it to another device or keep it safe.'}
        </p>
        <div className="row">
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

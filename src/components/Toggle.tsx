import { sfx } from '../lib/sfx'

/** An on/off switch with a sliding knob. */
export function Toggle({
  checked,
  onChange,
  label,
  note,
  disabled,
}: {
  checked: boolean
  onChange: (on: boolean) => void
  label: string
  note?: string
  disabled?: boolean
}) {
  return (
    <label className={`toggle ${checked ? 'on' : ''} ${disabled ? 'disabled' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        data-sfx-off
        onChange={(e) => {
          sfx.toggle(e.target.checked)
          onChange(e.target.checked)
        }}
      />
      <span className="toggle-track" aria-hidden>
        <span className="toggle-knob" />
      </span>
      <span className="toggle-text">
        <span>{label}</span>
        {note && <small>{note}</small>}
      </span>
    </label>
  )
}

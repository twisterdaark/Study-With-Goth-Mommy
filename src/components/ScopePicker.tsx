import type { QuestionType, Unit } from '../lib/db'
import { QUESTION_TYPE_LABELS } from '../lib/db'

export const ALL_TYPES: QuestionType[] = ['mcq', 'multi', 'truefalse', 'short', 'essay']

export function UnitPicker({ units, value, onChange }: { units: Unit[]; value: string[]; onChange: (v: string[]) => void }) {
  const all = value.length === units.length
  return (
    <fieldset className="pick">
      <legend>
        Units{' '}
        <button type="button" className="link small" onClick={() => onChange(all ? [] : units.map((u) => u.id))}>
          {all ? 'none' : 'all'}
        </button>
      </legend>
      {units.map((u, i) => (
        <label key={u.id} className="check">
          <input
            type="checkbox"
            checked={value.includes(u.id)}
            onChange={(e) => onChange(e.target.checked ? [...value, u.id] : value.filter((x) => x !== u.id))}
          />
          {i + 1}. {u.title}
        </label>
      ))}
    </fieldset>
  )
}

export function TypePicker({ value, onChange }: { value: QuestionType[]; onChange: (v: QuestionType[]) => void }) {
  return (
    <fieldset className="pick">
      <legend>Question types</legend>
      {ALL_TYPES.map((t) => (
        <label key={t} className="check">
          <input
            type="checkbox"
            checked={value.includes(t)}
            onChange={(e) => onChange(e.target.checked ? [...value, t] : value.filter((x) => x !== t))}
          />
          {QUESTION_TYPE_LABELS[t]}
        </label>
      ))}
    </fieldset>
  )
}

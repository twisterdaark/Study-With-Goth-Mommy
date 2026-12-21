import { type ReactNode, useState } from 'react'

/**
 * A button that asks "are you sure?" in place, since pages inside Claude can't open
 * the browser's confirm() dialog. First click shows the question with Yes and Cancel.
 */
export function ConfirmButton({
  ask,
  onConfirm,
  children,
  className = '',
  yes = 'Yes',
  disabled,
  skip,
  title,
  label,
}: {
  ask: string
  onConfirm: () => void | Promise<void>
  children: ReactNode
  className?: string
  yes?: string
  disabled?: boolean
  /** When true, act straight away without asking. */
  skip?: boolean
  /** Tooltip and accessible name, for a button that shows only an icon. */
  title?: string
  label?: string
}) {
  const [asking, setAsking] = useState(false)
  if (asking)
    return (
      <span className="confirm" role="group" aria-label={ask}>
        <span className="small">{ask}</span>
        <button
          className="small danger-solid"
          onClick={async () => {
            setAsking(false)
            await onConfirm()
          }}
        >
          {yes}
        </button>
        <button className="ghost small" onClick={() => setAsking(false)}>
          Cancel
        </button>
      </span>
    )
  return (
    <button className={className} disabled={disabled} title={title} aria-label={label} onClick={() => (skip ? onConfirm() : setAsking(true))}>
      {children}
    </button>
  )
}

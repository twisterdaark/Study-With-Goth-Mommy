// The board she writes on: the notes, formulas, diagrams, examples and questions of one part, appearing as she
// talks, plus your pencil, eraser and sticky notes on top.
import { type CSSProperties, Fragment, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Markdown } from '../Markdown'
import { choiceLetter, choiceText, dirOf, isArabic } from '../../lib/lang'
import type { MyNote } from '../../lib/db'
import { uid } from '../../lib/db'
import type { BoardItem } from '../../lib/schemas'
import type { Part } from '../../lib/board'
import { Diagram } from './Diagram'

export interface Shown {
  item: BoardItem
  step: number
  key: string
}

/** How long writing a piece of text takes on the board. */
const writeTime = (t: string) => Math.min(2.6, 0.35 + t.length * 0.028)

function Item({ x, fresh, answered, onAnswer, current }: { x: BoardItem; fresh: boolean; current: boolean; answered?: number; onAnswer?: (i: number) => void }) {
  const style = { '--dur': `${writeTime(x.text + x.items.join(''))}s` } as CSSProperties
  const cls = `bi bi-${x.kind} ${fresh ? 'write' : ''} ${current ? 'now' : ''}`
  const ar = isArabic(itemWords(x))
  switch (x.kind) {
    case 'heading':
      return (
        <h3 className={cls} style={style}>
          <Markdown inline>{x.text}</Markdown>
          <svg className="squiggle" viewBox="0 0 200 10" preserveAspectRatio="none" aria-hidden>
            <path d="M2,6 C30,2 50,9 80,5 S140,2 198,6" pathLength={1} />
          </svg>
        </h3>
      )
    case 'formula':
      return (
        <div className={cls} style={style}>
          <Markdown>{`$$${x.text.replace(/^\$+|\$+$/g, '')}$$`}</Markdown>
        </div>
      )
    case 'diagram':
      return (
        <figure className={cls}>
          <Diagram item={x} animate={fresh} />
          {x.text && <figcaption>{x.text}</figcaption>}
        </figure>
      )
    case 'table': {
      const rows = x.items.map((r) => r.split(/\s*\|\s*/).filter((c, i, a) => c || (i > 0 && i < a.length - 1)))
      const [head, ...body] = rows
      return (
        <figure className={cls} style={style}>
          <table dir={ar ? 'rtl' : undefined}>
            <thead>
              <tr>
                {head.map((c, i) => (
                  <th key={i}>
                    <Markdown inline>{c}</Markdown>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {body.map((r, i) => (
                <tr key={i}>
                  {r.map((c, k) => (
                    <td key={k}>
                      <Markdown inline>{c}</Markdown>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          {x.text && <figcaption>{x.text}</figcaption>}
        </figure>
      )
    }
    case 'example':
      return (
        <aside className={cls} style={style}>
          <span className="pin" aria-hidden />
          <b className="bt">{ar ? 'من الحياة' : 'In real life'}</b>
          <Markdown inline>{x.text}</Markdown>
        </aside>
      )
    case 'tip':
      return (
        <div className={cls} style={style}>
          <b className="bt">{ar ? 'نصيحة للامتحان' : 'Exam tip'}</b>
          <Markdown inline>{x.text}</Markdown>
        </div>
      )
    case 'question':
      return (
        <div className={cls} style={style}>
          <b className="bt">{ar ? 'دورك' : 'Your turn'}</b>
          <Markdown inline>{x.text}</Markdown>
          <div className="bq-choices">
            {x.items.map((c, i) => {
              const done = answered !== undefined
              const state = !done ? '' : i === x.answer ? 'right' : i === answered ? 'wrong' : 'off'
              return (
                <button key={i} className={`bq-choice ${state}`} disabled={done || !onAnswer} onClick={() => onAnswer?.(i)} data-sfx-off>
                  <span className="bq-letter">{choiceLetter(i, ar)}</span>
                  <Markdown inline>{choiceText(c, ar)}</Markdown>
                </button>
              )
            })}
          </div>
          {answered !== undefined && x.explain && <p className="bq-why" dir={dirOf(x.explain)}>{x.explain}</p>}
        </div>
      )
    default:
      return (
        <div className={cls} style={style}>
          <Markdown inline>{x.text}</Markdown>
        </div>
      )
  }
}

interface Stroke {
  pts: { x: number; y: number }[]
}

/** What your pointer does on the board. */
export type Tool = 'off' | 'pen' | 'eraser' | 'note'

export function BoardView({
  part,
  partNo,
  parts,
  upto,
  answers,
  onAnswer,
  tool,
  onTool,
  onCircle,
  notes,
  onNotes,
  clearKey,
  children,
  corner,
  subtitle,
}: {
  part: Part | undefined
  partNo: number
  parts: number
  /** The last step written so far (-1: nothing yet). */
  upto: number
  answers: Record<string, number>
  onAnswer: (step: number, choice: number) => void
  tool: Tool
  onTool: (t: Tool) => void
  /** Called with what you circled with the pencil (the words of those board items). */
  onCircle: (texts: string[]) => void
  /** Your sticky notes (all parts); the ones for this part show on the board. */
  notes: MyNote[]
  onNotes: (notes: MyNote[]) => void
  /** Changing it wipes your pencil marks. */
  clearKey: string
  /** Overlays: start, end of part, end of lesson. */
  children?: ReactNode
  corner?: ReactNode
  subtitle?: ReactNode
}) {
  const pencil = tool !== 'off'
  // The whole board is written from the right when this part is in Arabic.
  const arabic = isArabic([part?.title, ...(part?.steps.map((st) => st.say) ?? [])].join(' '))
  const scroller = useRef<HTMLDivElement>(null)
  const content = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<Stroke[]>([])
  const drawing = useRef<Stroke | null>(null)
  const written = useRef(new Map<string, number>())

  const shown: Shown[] = []
  part?.steps.forEach((st) => {
    if (st.step > upto) return
    st.items.forEach((item, i) => shown.push({ item, step: st.step, key: `${partNo}.${st.step}.${i}` }))
  })

  // Items are written out when they first appear (for a few seconds); ones already there stay put. An item taken
  // off the board (going back a step) is written out again when it comes back.
  const now = performance.now()
  const keys = new Set(shown.map((s) => s.key))
  for (const k of [...written.current.keys()]) if (!keys.has(k)) written.current.delete(k)
  for (const s of shown) if (!written.current.has(s.key)) written.current.set(s.key, now)
  const fresh = new Set(shown.filter((s) => now - (written.current.get(s.key) ?? 0) < 4500).map((s) => s.key))

  // Follow her writing down the board.
  const last = shown[shown.length - 1]?.key
  useEffect(() => {
    const box = scroller.current
    const el = last ? content.current?.querySelector<HTMLElement>(`[data-k="${last}"]`) : null
    if (!box) return
    if (!el) {
      box.scrollTo({ top: 0, behavior: 'smooth' })
      return
    }
    const pad = parseFloat(getComputedStyle(box).getPropertyValue('--follow-pad')) || 28
    // Keep her newest writing in view: scroll down to it, or back up when a new part starts on a clean board.
    const target = Math.max(0, Math.min(el.offsetTop - 8, el.offsetTop + el.offsetHeight + pad - box.clientHeight))
    if (Math.abs(target - box.scrollTop) > 2) box.scrollTo({ top: target, behavior: 'smooth' })
  }, [last])

  // ---- pencil ----
  const redraw = () => {
    const c = canvas.current
    const ct = content.current
    if (!c || !ct) return
    const dpr = window.devicePixelRatio || 1
    const w = ct.scrollWidth
    const h = ct.scrollHeight
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr)
      c.height = Math.round(h * dpr)
      c.style.width = `${w}px`
      c.style.height = `${h}px`
    }
    const g = c.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const ink = getComputedStyle(c).getPropertyValue('--pencil').trim() || '#ff7eb6'
    g.strokeStyle = ink
    g.lineWidth = 4
    g.lineCap = 'round'
    g.lineJoin = 'round'
    g.shadowColor = ink
    g.shadowBlur = 6
    for (const s of [...strokes.current, ...(drawing.current ? [drawing.current] : [])]) {
      g.beginPath()
      s.pts.forEach((p, i) => (i ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)))
      g.stroke()
    }
  }
  useLayoutEffect(() => {
    strokes.current = []
    redraw()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [clearKey])
  useEffect(() => {
    const ct = content.current
    if (!ct) return
    const ro = new ResizeObserver(() => redraw())
    ro.observe(ct)
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const at = (e: React.PointerEvent) => {
    const r = content.current!.getBoundingClientRect()
    return { x: e.clientX - r.left, y: e.clientY - r.top }
  }
  /** Which board items your marks touch: the ones overlapped most come first. */
  const report = () => {
    const ct = content.current
    if (!ct) return
    const base = ct.getBoundingClientRect()
    const hits: { text: string; score: number }[] = []
    ct.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
      const r = el.getBoundingClientRect()
      const box = { l: r.left - base.left, t: r.top - base.top, r: r.right - base.left, b: r.bottom - base.top }
      let score = 0
      for (const st of strokes.current) {
        const xs = st.pts.map((p) => p.x)
        const ys = st.pts.map((p) => p.y)
        const l = Math.max(box.l, Math.min(...xs))
        const rr = Math.min(box.r, Math.max(...xs))
        const t = Math.max(box.t, Math.min(...ys))
        const b = Math.min(box.b, Math.max(...ys))
        if (rr > l && b > t) score += (rr - l) * (b - t)
      }
      const text = el.dataset.text
      if (score > 0 && text) hits.push({ text, score })
    })
    hits.sort((a, b) => b.score - a.score)
    onCircle(hits.slice(0, 3).map((h) => h.text))
  }
  /** The eraser rubs out every mark it passes over. */
  const erasing = useRef(false)
  const rub = (p: { x: number; y: number }) => {
    const r = 18
    const before = strokes.current.length
    strokes.current = strokes.current.filter((st) => !st.pts.some((q, i) => {
      const a = st.pts[i - 1] ?? q
      // distance from p to the segment a-q
      const dx = q.x - a.x
      const dy = q.y - a.y
      const len = dx * dx + dy * dy
      const t = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len)) : 0
      return Math.hypot(a.x + t * dx - p.x, a.y + t * dy - p.y) < r
    }))
    if (strokes.current.length !== before) {
      redraw()
      report()
    }
  }
  const [rubAt, setRubAt] = useState<{ x: number; y: number } | null>(null)
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pencil) return
    const p = at(e)
    // A note goes down when you let go, so the click doesn't take the focus away from its text box.
    if (tool === 'note') return e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'eraser') {
      erasing.current = true
      setRubAt(p)
      return rub(p)
    }
    drawing.current = { pts: [p] }
  }
  const move = (e: React.PointerEvent) => {
    if (tool === 'eraser') {
      const p = at(e)
      setRubAt(e.pointerType === 'mouse' || erasing.current ? p : null)
      if (erasing.current) rub(p)
      return
    }
    if (!drawing.current) return
    drawing.current.pts.push(at(e))
    redraw()
  }
  const up = (e: React.PointerEvent) => {
    if (tool === 'note' && e.type === 'pointerup') return placeNote(at(e))
    if (erasing.current) {
      erasing.current = false
      return
    }
    const s = drawing.current
    drawing.current = null
    if (!s || s.pts.length < 2) return
    strokes.current.push(s)
    redraw()
    report()
  }
  const clearMarks = () => {
    strokes.current = []
    drawing.current = null
    redraw()
    onCircle([])
  }

  // ---- your sticky notes ----
  const [editing, setEditing] = useState<string | null>(null)
  const mine = notes.filter((n) => n.part === partNo && (n.text.trim() || n.id === editing))
  const anchors = new Set(part?.steps.flatMap((st) => st.items.map((_, i) => `${partNo}.${st.step}.${i}`)) ?? [])
  /** A note sticks under the board item you tapped (or at the top of the part). */
  const placeNote = (p: { x: number; y: number }) => {
    const ct = content.current!
    const base = ct.getBoundingClientRect()
    let key = `${partNo}.top`
    ct.querySelectorAll<HTMLElement>('[data-k]').forEach((el) => {
      if (el.getBoundingClientRect().top - base.top <= p.y) key = el.dataset.k!
    })
    const n: MyNote = { id: uid(), part: partNo, at: key, text: '', createdAt: Date.now() }
    onNotes([...notes, n])
    setEditing(n.id)
    onTool('off')
  }
  const saveNote = (id: string, text: string) => {
    const t = text.trim()
    onNotes(t ? notes.map((n) => (n.id === id ? { ...n, text: t } : n)) : notes.filter((n) => n.id !== id))
    setEditing(null)
  }
  const dropNote = (id: string) => {
    onNotes(notes.filter((n) => n.id !== id))
    setEditing(null)
  }
  const notesAt = (key: string) =>
    mine
      .filter((n) => n.at === key || (key === `${partNo}.top` && !anchors.has(n.at)))
      .map((n) => (
        <StickyNote
          key={n.id}
          note={n}
          editing={editing === n.id}
          onEdit={() => setEditing(n.id)}
          onSave={(t) => saveNote(n.id, t)}
          onDelete={() => dropNote(n.id)}
        />
      ))

  return (
    <div className={`board ${pencil ? `pencil-on tool-${tool}` : ''}`}>
      <div className="board-scroll" ref={scroller}>
        <div className="board-content" ref={content} dir={arabic ? 'rtl' : undefined}>
          {/* The part's title is written at the top of the board, and scrolls with her writing. */}
          <header key={partNo} className="board-top">
            <span className="board-part">
              {arabic ? `الجزء ${partNo + 1} من ${parts}` : `Part ${partNo + 1} of ${parts}`}
            </span>
            <span className="board-title">{part?.title}</span>
          </header>
          {notesAt(`${partNo}.top`)}
          {shown.length === 0 && <p className="board-empty">{part ? '…' : ''}</p>}
          {shown.map((s) => (
            <Fragment key={s.key}>
              <div data-k={s.key} data-text={itemWords(s.item)} className="bi-wrap">
                <Item
                  x={s.item}
                  fresh={fresh.has(s.key)}
                  current={s.step === upto}
                  answered={answers[`${partNo}.${s.step}`]}
                  onAnswer={s.item.kind === 'question' ? (i) => onAnswer(s.step, i) : undefined}
                />
              </div>
              {notesAt(s.key)}
            </Fragment>
          ))}
          <canvas
            ref={canvas}
            className="board-ink"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            onPointerLeave={() => setRubAt(null)}
            aria-hidden
          />
          {tool === 'eraser' && rubAt && <span className="rub" style={{ left: rubAt.x, top: rubAt.y }} aria-hidden />}
        </div>
      </div>
      {pencil && (
        <div className="board-tools" role="toolbar" aria-label="Your pen">
          <div className="bt-row">
            <ToolButton on={tool === 'pen'} onClick={() => onTool('pen')} label="Pen" d="M4 20l1-5L16 4l4 4L9 19zM14 6l4 4" />
            <ToolButton on={tool === 'eraser'} onClick={() => onTool('eraser')} label="Eraser" d="M8 20h12M5.5 14.5l8-8a2 2 0 0 1 2.8 0l2.2 2.2a2 2 0 0 1 0 2.8L12 18H8.5z M9 11l5 5" />
            <ToolButton on={tool === 'note'} onClick={() => onTool('note')} label="Note" d="M5 4h14v11l-5 5H5zM14 20v-5h5" />
            <ToolButton onClick={clearMarks} label="Clear" d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13" />
            <ToolButton onClick={() => onTool('off')} label="Done" d="M5 12l5 5 9-10" done />
          </div>
          <p className="bt-hint" aria-live="polite">
            {tool === 'pen'
              ? 'Circle anything, then ask me about it. I’ll keep talking.'
              : tool === 'eraser'
                ? 'Rub over your marks to take them off.'
                : 'Tap the board where your note should go.'}
          </p>
        </div>
      )}
      {subtitle}
      {corner}
      {children}
    </div>
  )
}

function itemWords(x: BoardItem) {
  if (x.kind === 'diagram' || x.kind === 'table') return `${x.text ? `${x.text}: ` : ''}${x.items.join(', ')}`
  if (x.kind === 'question') return `${x.text} (${x.items.join(' / ')})`
  return x.text
}

function ToolButton({ on, onClick, label, d, done }: { on?: boolean; onClick: () => void; label: string; d: string; done?: boolean }) {
  return (
    <button type="button" className={`bt ${on ? 'on' : ''} ${done ? 'done' : ''}`} onClick={onClick} aria-pressed={on} title={label}>
      <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={d} />
      </svg>
      <span>{label}</span>
    </button>
  )
}

/** One of your own sticky notes on her board: tap it to change it, × to take it off. */
function StickyNote({ note, editing, onEdit, onSave, onDelete }: { note: MyNote; editing: boolean; onEdit: () => void; onSave: (t: string) => void; onDelete: () => void }) {
  const [text, setText] = useState(note.text)
  const box = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (!editing) return
    setText(note.text)
    const t = box.current
    if (t) {
      t.focus({ preventScroll: true })
      t.setSelectionRange(t.value.length, t.value.length)
      t.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
    }
  }, [editing]) // eslint-disable-line react-hooks/exhaustive-deps
  const tilt = ((note.createdAt % 7) - 3) * 0.45
  return (
    <div className={`my-note ${editing ? 'editing' : ''}`} style={{ '--tilt': `${tilt}deg` } as CSSProperties}>
      <span className="my-note-pin" aria-hidden />
      {editing ? (
        <>
          <textarea
            ref={box}
            value={text}
            rows={3}
            maxLength={600}
            placeholder="Your note…"
            aria-label="Your note"
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) onSave(text)
              if (e.key === 'Escape') onSave(note.text || text)
            }}
          />
          <div className="my-note-acts">
            <button type="button" className="ghost small" onClick={onDelete}>
              Delete
            </button>
            <button type="button" className="small" onClick={() => onSave(text)}>
              Stick it
            </button>
          </div>
        </>
      ) : (
        <>
          <button type="button" className="my-note-text" onClick={onEdit} title="Change your note">
            {note.text}
          </button>
          <button type="button" className="my-note-x" onClick={onDelete} aria-label="Take this note off" title="Take this note off">
            ×
          </button>
        </>
      )}
    </div>
  )
}

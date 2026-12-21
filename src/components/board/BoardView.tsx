// The board she writes on: the notes, formulas, diagrams, examples and questions of one part, appearing as she
// talks, plus your pencil on top.
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef } from 'react'
import { Markdown } from '../Markdown'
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
          <table>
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
          <b className="bt">In real life</b>
          <Markdown inline>{x.text}</Markdown>
        </aside>
      )
    case 'tip':
      return (
        <div className={cls} style={style}>
          <b className="bt">Exam tip</b>
          <Markdown inline>{x.text}</Markdown>
        </div>
      )
    case 'question':
      return (
        <div className={cls} style={style}>
          <b className="bt">Your turn</b>
          <Markdown inline>{x.text}</Markdown>
          <div className="bq-choices">
            {x.items.map((c, i) => {
              const done = answered !== undefined
              const state = !done ? '' : i === x.answer ? 'right' : i === answered ? 'wrong' : 'off'
              return (
                <button key={i} className={`bq-choice ${state}`} disabled={done || !onAnswer} onClick={() => onAnswer?.(i)} data-sfx-off>
                  <span className="bq-letter">{'ABCDE'[i]}</span>
                  <Markdown inline>{c}</Markdown>
                </button>
              )
            })}
          </div>
          {answered !== undefined && x.explain && <p className="bq-why">{x.explain}</p>}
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

export function BoardView({
  part,
  partNo,
  parts,
  upto,
  answers,
  onAnswer,
  pencil,
  onCircle,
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
  pencil: boolean
  /** Called with what you circled with the pencil (the words of those board items). */
  onCircle: (texts: string[]) => void
  /** Changing it wipes your pencil marks. */
  clearKey: string
  /** Overlays: start, end of part, end of lesson. */
  children?: ReactNode
  corner?: ReactNode
  subtitle?: ReactNode
}) {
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
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pencil) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drawing.current = { pts: [at(e)] }
  }
  const move = (e: React.PointerEvent) => {
    if (!drawing.current) return
    drawing.current.pts.push(at(e))
    redraw()
  }
  const up = () => {
    const s = drawing.current
    drawing.current = null
    if (!s || s.pts.length < 2) return
    strokes.current.push(s)
    redraw()
    // Which board items did the marks touch? The ones overlapped most come first.
    const ct = content.current!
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

  return (
    <div className={`board ${pencil ? 'pencil-on' : ''}`}>
      <div className="board-scroll" ref={scroller}>
        <div className="board-content" ref={content}>
          {/* The part's title is written at the top of the board, and scrolls with her writing. */}
          <header key={partNo} className="board-top">
            <span className="board-part">
              Part {partNo + 1} of {parts}
            </span>
            <span className="board-title">{part?.title}</span>
          </header>
          {shown.length === 0 && <p className="board-empty">{part ? '…' : ''}</p>}
          {shown.map((s) => (
            <div key={s.key} data-k={s.key} data-text={itemWords(s.item)} className="bi-wrap">
              <Item
                x={s.item}
                fresh={fresh.has(s.key)}
                current={s.step === upto}
                answered={answers[`${partNo}.${s.step}`]}
                onAnswer={s.item.kind === 'question' ? (i) => onAnswer(s.step, i) : undefined}
              />
            </div>
          ))}
          <canvas
            ref={canvas}
            className="board-ink"
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            aria-hidden
          />
        </div>
      </div>
      {pencil && (
        <p className="pencil-chip" aria-live="polite">
          ✎ Circle anything on the board, then ask me about it
        </p>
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

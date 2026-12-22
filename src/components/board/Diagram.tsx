// Hand-drawn diagrams for the board: boxes and arrows drawn in chalk (or marker), stroke by stroke.
import { escapeMoney } from '../../lib/money'
import type { CSSProperties, ReactNode } from 'react'
import { isArabic } from '../../lib/lang'
import type { BoardItem } from '../../lib/schemas'

const W = 600
const FONT = 25
const LH = 28
const CHAR = FONT * 0.43
/** The Arabic hand is wider, and its vowel marks take no room. */
const AR_CHAR = FONT * 0.5
const size = (t: string) => t.replace(/[\u064b-\u0652\u0670]/g, '').length

/** Plain text for a node: Markdown and $ signs out. */
export function plain(t: string) {
  // formulas lose their $ signs, prices keep them
  return escapeMoney(t)
    .replace(/\\\$/g, '\uE000')
    .replace(/\*\*|__|`|\$/g, '')
    .replace(/\\(text|mathrm|mathbf)\{([^}]*)\}/g, '$2')
    .replace(/\\/g, '')
    .replace(/\uE000/g, '$')
    .trim()
}

function wrap(text: string, width: number, max = 4): string[] {
  const per = Math.max(6, Math.floor((width - 16) / (isArabic(text) ? AR_CHAR : CHAR)))
  const words = plain(text).split(/\s+/).filter(Boolean)
  const out: string[] = []
  let cur = ''
  for (const w of words) {
    if (!cur) cur = w
    else if (size(cur + ' ' + w) <= per) cur += ' ' + w
    else {
      out.push(cur)
      cur = w
    }
  }
  if (cur) out.push(cur)
  if (out.length > max) {
    const keep = out.slice(0, max)
    keep[max - 1] = keep[max - 1].replace(/.{0,2}$/, '…')
    return keep
  }
  return out
}

/** A stable little wobble, so lines look drawn by hand but don't jump between renders. */
function rng(seed: string) {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619)
  return () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507)
    h = Math.imul(h ^ (h >>> 13), 3266489909)
    return ((h ^= h >>> 16) >>> 0) / 4294967296
  }
}

function boxPath(x: number, y: number, w: number, h: number, r: () => number, round = 10) {
  const j = () => (r() - 0.5) * 3
  const k = Math.min(round, w / 4, h / 4)
  return `M${x + k + j()},${y + j()} L${x + w - k + j()},${y + j()} Q${x + w},${y} ${x + w + j()},${y + k + j()} L${x + w + j()},${y + h - k + j()} Q${x + w},${y + h} ${x + w - k + j()},${y + h + j()} L${x + k + j()},${y + h + j()} Q${x},${y + h} ${x + j()},${y + h - k + j()} L${x + j()},${y + k + j()} Q${x},${y} ${x + k + 2},${y + j()}`
}

function arrowHead(x2: number, y2: number, ang: number, size = 11) {
  const a1 = ang + Math.PI * 0.82
  const a2 = ang - Math.PI * 0.82
  return `M${x2 + Math.cos(a1) * size},${y2 + Math.sin(a1) * size} L${x2},${y2} L${x2 + Math.cos(a2) * size},${y2 + Math.sin(a2) * size}`
}

/** A slightly curved arrow from (x1,y1) to (x2,y2). */
function arrow(x1: number, y1: number, x2: number, y2: number, r: () => number, bend = 0.12) {
  const mx = (x1 + x2) / 2
  const my = (y1 + y2) / 2
  const dx = x2 - x1
  const dy = y2 - y1
  const b = (r() - 0.3) * bend
  const cx = mx - dy * b
  const cy = my + dx * b
  const ang = Math.atan2(y2 - cy, x2 - cx)
  return { line: `M${x1},${y1} Q${cx},${cy} ${x2},${y2}`, head: arrowHead(x2, y2, ang) }
}

interface Node {
  x: number
  y: number
  w: number
  h: number
  lines: string[]
  tone?: number
}

/** Everything one diagram draws, in order: strokes appear one after another, then the words. */
class Sketch {
  paths: { d: string; cls?: string }[] = []
  texts: { x: number; y: number; lines: string[]; anchor?: 'middle' | 'start' | 'end'; cls?: string }[] = []
  r: () => number
  constructor(seed: string) {
    this.r = rng(seed)
  }
  node(n: Node, cls = '') {
    this.paths.push({ d: boxPath(n.x, n.y, n.w, n.h, this.r), cls: `box ${cls} ${n.tone !== undefined ? `tone${n.tone % 3}` : ''}` })
    const top = n.y + n.h / 2 - ((n.lines.length - 1) * LH) / 2 + FONT * 0.34
    this.texts.push({ x: n.x + n.w / 2, y: top, lines: n.lines })
  }
  arrow(x1: number, y1: number, x2: number, y2: number, bend?: number) {
    const a = arrow(x1, y1, x2, y2, this.r, bend)
    this.paths.push({ d: a.line, cls: 'arrow' }, { d: a.head, cls: 'arrow' })
  }
  line(d: string, cls = 'rule') {
    this.paths.push({ d, cls })
  }
  label(x: number, y: number, lines: string[], anchor: 'middle' | 'start' | 'end' = 'middle', cls = '') {
    this.texts.push({ x, y, lines, anchor, cls })
  }
}

const nodeH = (lines: string[]) => 22 + lines.length * LH

function flow(items: string[], s: Sketch): number {
  const n = items.length
  const cols = n <= 4 ? n : n <= 6 ? 3 : 4
  const gap = 34
  const w = Math.min(200, (W - gap * (cols - 1)) / cols)
  const rows: Node[][] = []
  let y = 6
  for (let i = 0; i < n; i += cols) {
    const row = items.slice(i, i + cols).map((t) => wrap(t, w))
    const h = Math.max(...row.map(nodeH))
    const total = row.length * w + (row.length - 1) * gap
    const x0 = (W - total) / 2
    const rev = rows.length % 2 === 1
    rows.push(
      row.map((lines, k) => {
        const col = rev ? row.length - 1 - k : k
        return { x: x0 + col * (w + gap), y, w, h, lines, tone: i + k }
      }),
    )
    y += h + 46
  }
  const all = rows.flat()
  all.forEach((nd) => s.node(nd))
  for (let i = 0; i < all.length - 1; i++) {
    const a = all[i]
    const b = all[i + 1]
    if (Math.abs(a.y - b.y) < 1) {
      const dir = b.x > a.x ? 1 : -1
      s.arrow(dir > 0 ? a.x + a.w + 4 : a.x - 4, a.y + a.h / 2, dir > 0 ? b.x - 6 : b.x + b.w + 6, b.y + b.h / 2, 0.25)
    } else s.arrow(a.x + a.w / 2, a.y + a.h + 4, b.x + b.w / 2, b.y - 6, 0.2)
  }
  return y - 46 + 8
}

function cycle(items: string[], s: Sketch): number {
  const n = items.length
  const w = n <= 4 ? 170 : n <= 6 ? 150 : 130
  const R = n <= 3 ? 125 : n <= 5 ? 150 : 165
  const cx = W / 2
  const nodes = items.map((t, i) => {
    const lines = wrap(t, w, 3)
    const h = nodeH(lines)
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2
    return { a, n: { x: cx + Math.cos(a) * R * 1.25 - w / 2, y: 0 + Math.sin(a) * R - h / 2, w, h, lines, tone: i } }
  })
  const minY = Math.min(...nodes.map((x) => x.n.y))
  nodes.forEach((x) => (x.n.y += -minY + 8))
  const cy = nodes.length ? nodes[0].n.y + nodes[0].n.h / 2 + R : R
  nodes.forEach((x) => s.node(x.n))
  for (let i = 0; i < n; i++) {
    const a1 = nodes[i].a
    const a2 = nodes[(i + 1) % n].a + (i === n - 1 ? Math.PI * 2 : 0)
    const d = Math.min(0.42, (Math.PI / n) * 0.62)
    const from = a1 + d
    const to = a2 - d
    const pts: string[] = []
    const steps = 14
    for (let k = 0; k <= steps; k++) {
      const t = from + ((to - from) * k) / steps
      pts.push(`${k ? 'L' : 'M'}${cx + Math.cos(t) * R * 1.25},${cy + Math.sin(t) * R}`)
    }
    s.line(pts.join(' '), 'arrow')
    const ex = cx + Math.cos(to) * R * 1.25
    const ey = cy + Math.sin(to) * R
    const tx = -Math.sin(to) * R * 1.25
    const ty = Math.cos(to) * R
    s.line(arrowHead(ex, ey, Math.atan2(ty, tx)), 'arrow')
  }
  return Math.max(...nodes.map((x) => x.n.y + x.n.h)) + 10
}

function tree(items: string[], s: Sketch): number {
  // "parent > child" edges, or the first item as the root of all the others.
  const edges: [string, string][] = []
  const names: string[] = []
  const add = (x: string) => {
    if (!names.includes(x)) names.push(x)
  }
  for (const it of items) {
    const m = it.split(/\s*>\s*/)
    if (m.length >= 2) {
      for (let i = 0; i < m.length - 1; i++) {
        add(m[i])
        add(m[i + 1])
        edges.push([m[i], m[i + 1]])
      }
    } else add(it)
  }
  if (!edges.length && names.length > 1) names.slice(1).forEach((c) => edges.push([names[0], c]))
  const parent = new Map(edges.map(([p, c]) => [c, p]))
  const roots = names.filter((x) => !parent.has(x))
  const level = new Map<string, number>()
  const order: string[][] = []
  const visit = (x: string, d: number) => {
    if (level.has(x) || d > 4) return
    level.set(x, d)
    ;(order[d] ??= []).push(x)
    edges.filter(([p]) => p === x).forEach(([, c]) => visit(c, d + 1))
  }
  roots.forEach((r) => visit(r, 0))
  const pos = new Map<string, Node>()
  let y = 6
  for (const row of order) {
    const gap = 22
    const w = Math.min(190, (W - gap * (row.length - 1)) / row.length)
    const ls = row.map((t) => wrap(t, w, 3))
    const h = Math.max(...ls.map(nodeH))
    const total = row.length * w + (row.length - 1) * gap
    row.forEach((t, i) => pos.set(t, { x: (W - total) / 2 + i * (w + gap), y, w, h, lines: ls[i], tone: (level.get(t) ?? 0) + 0 }))
    y += h + 52
  }
  pos.forEach((nd) => s.node(nd, level.get(nd.lines.join(' ')) === 0 ? 'root' : ''))
  for (const [p, c] of edges) {
    const a = pos.get(p)
    const b = pos.get(c)
    if (a && b) s.arrow(a.x + a.w / 2, a.y + a.h + 4, b.x + b.w / 2, b.y - 6, 0.08)
  }
  return y - 52 + 8
}

function layers(items: string[], s: Sketch): number {
  let y = 6
  const n = items.length
  items.forEach((t, i) => {
    const inset = (i / Math.max(1, n - 1)) * 0
    const w = W - 40 - inset * 2
    const lines = wrap(t, w, 2)
    const h = nodeH(lines)
    s.node({ x: 20 + inset, y, w, h, lines, tone: i })
    y += h + 8
  })
  return y
}

function timeline(items: string[], s: Sketch): number {
  const n = items.length
  const per = (W - 40) / n
  const mid = 120
  s.line(`M10,${mid} L${W - 14},${mid + (s.r() - 0.5) * 3}`, 'arrow')
  s.line(arrowHead(W - 10, mid, 0), 'arrow')
  let maxY = mid
  items.forEach((t, i) => {
    const [when, ...rest] = t.split(/:\s*/)
    const what = rest.join(': ') || ''
    const x = 24 + per * i + per / 2
    const up = i % 2 === 0
    s.line(`M${x},${mid - 9} L${x},${mid + 9}`, 'arrow')
    const wl = wrap(what || when, Math.min(170, per * 1.9), 3)
    if (up) {
      s.label(x, mid - 22 - (wl.length - 1) * LH - (what ? LH : 0), what ? [plain(when)] : [], 'middle', 'em')
      s.label(x, mid - 22 - (wl.length - 1) * LH, what ? wl : wl)
    } else {
      s.label(x, mid + 34, what ? [plain(when)] : [], 'middle', 'em')
      s.label(x, mid + 34 + (what ? LH : 0), wl)
      maxY = Math.max(maxY, mid + 34 + (what ? LH : 0) + wl.length * LH)
    }
  })
  return maxY + 6
}

function compare(items: string[], s: Sketch): number {
  const rows = items.map((t) => t.split(/\s*\|\s*/))
  const [head, ...body] = rows
  const cx = W / 2
  const colW = W / 2 - 30
  let y = 28
  s.label(cx - colW / 2 - 10, y, wrap(head[0] ?? '', colW, 2), 'middle', 'em')
  s.label(cx + colW / 2 + 10, y, wrap(head[1] ?? '', colW, 2), 'middle', 'em')
  y += 18
  s.line(`M20,${y} L${W - 20},${y + (s.r() - 0.5) * 3}`)
  const top = y
  y += 14
  for (const r of body) {
    const a = wrap(r[0] ?? '', colW, 3)
    const b = wrap(r[1] ?? '', colW, 3)
    s.label(cx - colW / 2 - 10, y + FONT * 0.8, a)
    s.label(cx + colW / 2 + 10, y + FONT * 0.8, b)
    y += Math.max(a.length, b.length) * LH + 14
  }
  s.line(`M${cx},${top - 40} L${cx + (s.r() - 0.5) * 3},${y}`)
  return y + 4
}

const LAYOUTS: Record<string, (items: string[], s: Sketch) => number> = { flow, cycle, tree, layers, timeline, compare }

export function Diagram({ item, animate }: { item: BoardItem; animate: boolean }) {
  const s = new Sketch(item.items.join('|') + item.layout)
  const draw = LAYOUTS[item.layout] ?? flow
  const h = Math.ceil(draw(item.items, s))
  // Arabic diagrams run from right to left: the drawing is mirrored, and the words are put at the mirrored places.
  const rtl = isArabic(item.items.join(' '))
  const at = (x: number) => (rtl ? W - x : x)
  const per = Math.min(0.5, 2.6 / Math.max(1, s.paths.length))
  const textAt = s.paths.length * per * 0.6
  return (
    <svg className={`diagram ${animate ? 'drawing' : ''}`} viewBox={`-6 -6 ${W + 12} ${h + 12}`} role="img" aria-label={item.items.map(plain).join(', ')}>
      <g transform={rtl ? `translate(${W} 0) scale(-1 1)` : undefined}>{s.paths.map((p, i) => (
        <path key={i} d={p.d} pathLength={1} className={p.cls} style={{ '--d': `${i * per}s` } as CSSProperties} />
      ))}</g>
      {s.texts.map((t, i) => (
        <text key={i} x={at(t.x)} direction={rtl ? 'rtl' : undefined} y={t.y} textAnchor={t.anchor ?? 'middle'} className={t.cls} style={{ '--d': `${textAt + i * 0.12}s` } as CSSProperties}>
          {t.lines.map(
            (l, k): ReactNode => (
              <tspan key={k} x={at(t.x)} dy={k ? LH : 0}>
                {l}
              </tspan>
            ),
          )}
        </text>
      ))}
    </svg>
  )
}

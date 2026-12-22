// Draws a print document (lib/exportDoc.ts) onto real PDF pages in the browser: the blocks are rendered once off
// screen (KaTeX math and all) to measure them, flowed onto pages and columns, then each page is drawn to a canvas
// through an SVG <foreignObject> with its CSS and fonts inlined, and the pictures go into a PDF (lib/pdfWriter.ts).
// Loaded only when you export (import('./printPdf')), so the fonts it carries don't weigh on the app.
import katexCss from 'katex/dist/katex.min.css?raw'
import amsR from 'katex/dist/fonts/KaTeX_AMS-Regular.woff2?inline'
import calR from 'katex/dist/fonts/KaTeX_Caligraphic-Regular.woff2?inline'
import frakR from 'katex/dist/fonts/KaTeX_Fraktur-Regular.woff2?inline'
import mainB from 'katex/dist/fonts/KaTeX_Main-Bold.woff2?inline'
import mainBI from 'katex/dist/fonts/KaTeX_Main-BoldItalic.woff2?inline'
import mainI from 'katex/dist/fonts/KaTeX_Main-Italic.woff2?inline'
import mainR from 'katex/dist/fonts/KaTeX_Main-Regular.woff2?inline'
import mathBI from 'katex/dist/fonts/KaTeX_Math-BoldItalic.woff2?inline'
import mathI from 'katex/dist/fonts/KaTeX_Math-Italic.woff2?inline'
import sansR from 'katex/dist/fonts/KaTeX_SansSerif-Regular.woff2?inline'
import scriptR from 'katex/dist/fonts/KaTeX_Script-Regular.woff2?inline'
import size1 from 'katex/dist/fonts/KaTeX_Size1-Regular.woff2?inline'
import size2 from 'katex/dist/fonts/KaTeX_Size2-Regular.woff2?inline'
import size3 from 'katex/dist/fonts/KaTeX_Size3-Regular.woff2?inline'
import size4 from 'katex/dist/fonts/KaTeX_Size4-Regular.woff2?inline'
import ttR from 'katex/dist/fonts/KaTeX_Typewriter-Regular.woff2?inline'
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff2?inline'
import inter400i from '@fontsource/inter/files/inter-latin-400-italic.woff2?inline'
import inter700 from '@fontsource/inter/files/inter-latin-700-normal.woff2?inline'
import inter700i from '@fontsource/inter/files/inter-latin-700-italic.woff2?inline'
import arab400 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-500-normal.woff2?inline'
import arab700 from '@fontsource/noto-naskh-arabic/files/noto-naskh-arabic-arabic-700-normal.woff2?inline'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { Markdown } from '../components/Markdown'
import { paginate, type PrintDoc } from './exportDoc'
import { buildPdf, type PdfPage } from './pdfWriter'

export type PageFormat = 'a4' | 'phone'

interface Geometry {
  /** Page size in CSS pixels (96 per inch) and in points. */
  w: number
  h: number
  pt: { w: number; h: number }
  margin: number
  gap: number
  /** Pixels per CSS pixel in the picture. */
  scale: number
  /** Base font size for one column and for two. */
  font1: number
  font2: number
  head: number
  foot: number
}

const GEOMETRY: Record<PageFormat, Geometry> = {
  // A4 (210 x 297 mm)
  a4: { w: 794, h: 1123, pt: { w: 595.28, h: 841.89 }, margin: 44, gap: 24, scale: 2.4, font1: 13, font2: 10.8, head: 22, foot: 20 },
  // a phone screen (9:16), one column, bigger type
  phone: { w: 420, h: 746, pt: { w: 315, h: 559.5 }, margin: 18, gap: 0, scale: 3, font1: 14, font2: 14, head: 18, foot: 16 },
}

const FONT_FACES: [string, number, 'normal' | 'italic', string][] = [
  ['XPInter', 400, 'normal', inter400],
  ['XPInter', 400, 'italic', inter400i],
  ['XPInter', 700, 'normal', inter700],
  ['XPInter', 700, 'italic', inter700i],
  ['XPArabic', 400, 'normal', arab400],
  ['XPArabic', 700, 'normal', arab700],
  ['KaTeX_AMS', 400, 'normal', amsR],
  ['KaTeX_Caligraphic', 400, 'normal', calR],
  ['KaTeX_Fraktur', 400, 'normal', frakR],
  ['KaTeX_Main', 400, 'normal', mainR],
  ['KaTeX_Main', 700, 'normal', mainB],
  ['KaTeX_Main', 400, 'italic', mainI],
  ['KaTeX_Main', 700, 'italic', mainBI],
  ['KaTeX_Math', 400, 'italic', mathI],
  ['KaTeX_Math', 700, 'italic', mathBI],
  ['KaTeX_SansSerif', 400, 'normal', sansR],
  ['KaTeX_Script', 400, 'normal', scriptR],
  ['KaTeX_Size1', 400, 'normal', size1],
  ['KaTeX_Size2', 400, 'normal', size2],
  ['KaTeX_Size3', 400, 'normal', size3],
  ['KaTeX_Size4', 400, 'normal', size4],
  ['KaTeX_Typewriter', 400, 'normal', ttR],
]

const faceCss = (only?: string) =>
  FONT_FACES.filter(([f]) => !only || f === only)
    .map(([f, w, s, url]) => `@font-face{font-family:${f};font-weight:${w};font-style:${s};font-display:block;src:url(${url}) format("woff2")}`)
    .join('\n')

/** KaTeX's own rules without its @font-face lines (their font files are linked, which a picture can't load). */
const katexRules = katexCss.replace(/@font-face\{[^}]*\}/g, '')

/** The print style: dark on white, clean headings. Every block has its spacing inside it (padding, not margins), so
 *  the heights measured one by one add up to the column exactly. */
const PRINT_CSS = `
.xp-page,.xp-measure{font-family:XPInter,XPArabic,"Helvetica Neue",Arial,sans-serif;color:#1d1a22;line-height:1.36;-webkit-font-smoothing:antialiased;text-rendering:geometricPrecision;overflow-wrap:anywhere}
.xp-page{position:relative;background:#fff;box-sizing:border-box;overflow:hidden}
.xp-page *,.xp-measure *{box-sizing:border-box}
.xp-head{position:absolute;display:flex;justify-content:space-between;align-items:flex-end;gap:12px;border-bottom:1px solid #d8d2de;font-size:9.5px;letter-spacing:.06em;text-transform:uppercase;color:#6c6375;white-space:nowrap;overflow:hidden}
.xp-head b{color:#3b2150;font-weight:700;overflow:hidden;text-overflow:ellipsis}
.xp-head span{overflow:hidden;text-overflow:ellipsis}
.xp-foot{position:absolute;display:flex;justify-content:space-between;align-items:flex-end;font-size:9px;color:#8a8292;white-space:nowrap}
.xp-cols{position:absolute;display:flex;align-items:flex-start}
.xp-col{flex:none;overflow:hidden}
.xp-rule{position:absolute;top:0;bottom:0;border-left:1px solid #ebe6ef}
.xp-band{display:flow-root;padding-bottom:10px}
.xp-band h1{margin:0;font-size:2.05em;line-height:1.12;font-weight:700;color:#2a1640;letter-spacing:-.01em}
.xp-band .xp-course{margin:.2em 0 0;font-size:1.08em;font-weight:700;color:#7a3d8f}
.xp-band .xp-intro{margin:.15em 0 0;font-size:.86em;color:#6c6375}
.xp-band hr{margin:8px 0 0;border:0;border-top:2px solid #2a1640}
.xp-b{display:flow-root;padding-bottom:.42em}
.xp-b .md>:first-child{margin-top:0}.xp-b .md>:last-child{margin-bottom:0}
.xp-b p{margin:0 0 .3em}
.xp-b ul,.xp-b ol{margin:0 0 .3em;padding-left:1.15em}
.xp-b li{margin:0}
.xp-b li>p{margin:0}
.xp-b strong{font-weight:700;color:#2a1640}
.xp-b em{font-style:italic}
.xp-b code{font-family:"Courier New",monospace;font-size:.92em;background:#f3f0f5;padding:0 .2em;border-radius:2px}
.xp-b table{border-collapse:collapse;width:100%;table-layout:fixed;font-size:.92em;margin:.15em 0 .3em}
.xp-b th,.xp-b td{border:1px solid #cfc6d7;padding:.15em .35em;text-align:left;vertical-align:top}
.xp-b th{background:#f2edf6;font-weight:700}
.xp-b h2,.xp-b h3,.xp-b h4{margin:0;line-height:1.2}
.xp-b .katex{font-size:1.08em}
.xp-b .katex-display{margin:.2em 0 .25em;overflow:hidden}
.xp-unit{padding-top:.55em;padding-bottom:.3em}
.xp-unit h2{font-size:1.28em;font-weight:700;color:#2a1640;border-bottom:1.5px solid #2a1640;padding-bottom:.12em}
.xp-sub{padding-top:.3em;padding-bottom:.18em}
.xp-sub h3{font-size:.8em;font-weight:700;letter-spacing:.09em;text-transform:uppercase;color:#7a3d8f}
.xp-lesson{padding-top:.5em;padding-bottom:.2em}
.xp-lesson h3{font-size:1.1em;font-weight:700;color:#3b2150}
.xp-part{padding-top:.25em;padding-bottom:.15em}
.xp-part h4{font-size:.96em;font-weight:700;color:#7a3d8f}
.xp-point{padding-bottom:.16em}
.xp-point ul{margin:0}
.xp-term{padding-bottom:.24em}
.xp-lead{color:#4a4352;font-style:italic}
.xp-note{color:#8a8292}
.xp-text{color:#2f2a35}
.xp-formula{padding-bottom:.3em}
.xp-formula p{margin:0}
.xp-formula .katex-display{margin:.1em 0 .1em}
.xp-tip>.md,.xp-example>.md,.xp-check>.md{padding:.3em .55em;border-radius:3px}
.xp-tip>.md{background:#f7f1fa;border-left:3px solid #8a4fa3}
.xp-example>.md{background:#f6f6f3;border-left:3px solid #b8ab84}
.xp-check>.md{border:1px dashed #b9aec4}
.xp-figure>.md{padding:.1em 0 .1em .55em;border-left:2px solid #d8d2de}
.xp-fcard{padding-bottom:.55em}
.xp-fcard>.md{border:1px solid #ddd5e4;border-radius:4px;padding:.4em .6em}
.xp-fcard p{margin:0 0 .25em}
.xp-q{padding-bottom:.7em}
.xp-q p{margin:0 0 .22em}
.xp-q em{color:#8a8292;font-size:.86em}
.xp-ans{padding-bottom:.5em}
.xp-ans em{color:#4a4352}
.xp-b [dir=rtl],.xp-band[dir=rtl]{line-height:1.62;text-align:right}
[dir=rtl],[dir=rtl] *,.xp-ar *{letter-spacing:0!important}
[dir=rtl] em,.xp-lead [dir=rtl]{font-style:normal}
[dir=rtl] ul,[dir=rtl] ol{padding-left:0;padding-right:1.15em}
[dir=rtl] th,[dir=rtl] td{text-align:right}
.xp-tip>.md[dir=rtl]{border-left:0;border-right:3px solid #8a4fa3}
.xp-example>.md[dir=rtl]{border-left:0;border-right:3px solid #b8ab84}
.xp-figure>.md[dir=rtl]{padding:.1em .55em .1em 0;border-left:0;border-right:2px solid #d8d2de}
.xp-ar .md:not([dir=rtl])>*{unicode-bidi:plaintext}
.katex{direction:ltr;unicode-bidi:isolate}
.xp-head,.xp-foot,.xp-head b,.xp-head span,.xp-foot span{unicode-bidi:plaintext}
`

let docFonts: Promise<void> | null = null
/** Our body font, added to the page once (KaTeX's fonts are there already), and loaded before anything is measured. */
function ensureDocFonts(): Promise<void> {
  if (!docFonts) {
    const style = document.createElement('style')
    style.id = 'xp-fonts'
    style.textContent = faceCss('XPInter') + faceCss('XPArabic')
    document.head.appendChild(style)
    docFonts = Promise.all([
      ...['400', 'italic 400', '700', 'italic 700'].map((w) => document.fonts.load(`${w} 12px XPInter`)),
      ...['400', '700'].map((w) => document.fonts.load(`${w} 12px XPArabic`, 'عربي')),
    ])
      .then(() => undefined)
      .catch(() => undefined)
  }
  return docFonts
}

interface Laid {
  host: HTMLElement
  blocks: HTMLElement[]
  band: HTMLElement
  cleanup: () => void
}

function Blocks({ doc }: { doc: PrintDoc }) {
  return (
    <>
      {doc.blocks.map((b, i) => (
        <div key={i} className={`xp-b xp-${b.kind}`}>
          <Markdown>{b.md}</Markdown>
        </div>
      ))}
    </>
  )
}

/** Renders the blocks off screen at the column's width (in a shadow root, so the app's styles can't change them). */
async function layOut(doc: PrintDoc, colW: number, fullW: number, font: number): Promise<Laid> {
  await ensureDocFonts()
  const host = document.createElement('div')
  host.setAttribute('aria-hidden', 'true')
  host.style.cssText = 'position:fixed;left:-20000px;top:0;width:0;height:0;overflow:visible;pointer-events:none;contain:layout style'
  document.body.appendChild(host)
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = katexRules + PRINT_CSS
  shadow.appendChild(style)
  const band = document.createElement('div')
  band.className = 'xp-measure'
  band.style.cssText = `width:${fullW}px;font-size:${font}px;position:absolute;left:0;top:0`
  band.innerHTML = bandHtml(doc)
  shadow.appendChild(band)
  const col = document.createElement('div')
  col.className = 'xp-measure'
  col.style.cssText = `width:${colW}px;font-size:${font}px;position:absolute;left:0;top:0`
  shadow.appendChild(col)
  const root = createRoot(col)
  flushSync(() => root.render(<Blocks doc={doc} />))
  await document.fonts.ready
  await new Promise((r) => requestAnimationFrame(() => r(null)))
  const blocks = [...col.children] as HTMLElement[]
  // Wide display math is shrunk to fit the column rather than cut off.
  for (const el of shadow.querySelectorAll<HTMLElement>('.katex-display')) {
    const k = el.querySelector<HTMLElement>('.katex')
    if (!k) continue
    const over = k.scrollWidth / Math.max(1, el.clientWidth)
    if (over > 1.01) el.style.fontSize = `${Math.max(0.5, 1 / over).toFixed(3)}em`
  }
  return {
    host,
    blocks,
    band,
    cleanup: () => {
      root.unmount()
      host.remove()
    },
  }
}

const escHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

function bandHtml(doc: PrintDoc): string {
  return `<div class="xp-band"${doc.rtl ? ' dir="rtl"' : ''}><h1>${escHtml(doc.title)}</h1><p class="xp-course">${escHtml(doc.course)}</p>${
    doc.intro ? `<p class="xp-intro">${escHtml(doc.intro)}</p>` : ''
  }<hr></div>`
}

/** One page as XHTML: header, the title band on page one, its columns, and the page number. */
function pageNode(doc: PrintDoc, g: Geometry, font: number, cols: HTMLElement[][], n: number, total: number, colW: number, band: HTMLElement | null): HTMLElement {
  const page = document.createElement('div')
  page.className = doc.rtl ? 'xp-page xp-ar' : 'xp-page'
  page.style.cssText = `width:${g.w}px;height:${g.h}px;font-size:${font}px`
  const head = document.createElement('div')
  head.className = 'xp-head'
  head.style.cssText = `left:${g.margin}px;right:${g.margin}px;top:${g.margin * 0.55}px;height:${g.head}px;padding-bottom:4px`
  head.innerHTML = `<b>${escHtml(doc.course)}</b><span>${escHtml(doc.title)}</span>`
  page.appendChild(head)
  const top = g.margin * 0.55 + g.head + 10
  let bodyTop = top
  if (band) {
    const b = band.cloneNode(true) as HTMLElement
    b.style.cssText = `position:absolute;left:${g.margin}px;top:${top}px;width:${g.w - 2 * g.margin}px`
    page.appendChild(b)
    bodyTop += band.getBoundingClientRect().height
  }
  const body = document.createElement('div')
  body.className = 'xp-cols'
  if (doc.rtl) body.dir = 'rtl'
  body.style.cssText = `left:${g.margin}px;width:${g.w - 2 * g.margin}px;top:${bodyTop}px;gap:${g.gap}px`
  cols.forEach((blocks, i) => {
    const c = document.createElement('div')
    c.className = 'xp-col'
    c.style.width = `${colW}px`
    for (const b of blocks) c.appendChild(b.cloneNode(true))
    body.appendChild(c)
    if (i > 0) {
      const rule = document.createElement('div')
      rule.className = 'xp-rule'
      rule.style.left = `${g.margin + i * (colW + g.gap) - g.gap / 2}px`
      rule.style.top = `${bodyTop}px`
      rule.style.bottom = `${g.margin * 0.5 + g.foot}px`
      page.appendChild(rule)
    }
  })
  page.appendChild(body)
  const foot = document.createElement('div')
  foot.className = 'xp-foot'
  foot.style.cssText = `left:${g.margin}px;right:${g.margin}px;bottom:${g.margin * 0.45}px;height:${g.foot}px`
  foot.innerHTML = `<span>${escHtml(doc.title)} · ${escHtml(doc.course)}</span><span>${doc.rtl ? `صفحة ${n} من ${total}` : `Page ${n} of ${total}`}</span>`
  page.appendChild(foot)
  return page
}

const FONT_CSS = faceCss()

/** Draws one page node into a JPEG through an SVG picture of it. */
async function rasterize(page: HTMLElement, g: Geometry): Promise<PdfPage> {
  const xhtml = new XMLSerializer().serializeToString(page)
  const css = `<style>${(FONT_CSS + katexRules + PRINT_CSS).replace(/]]>/g, '')}</style>`
  const W = Math.round(g.w * g.scale)
  const H = Math.round(g.h * g.scale)
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${g.w} ${g.h}"><foreignObject x="0" y="0" width="${g.w}" height="${g.h}"><div xmlns="http://www.w3.org/1999/xhtml" style="width:${g.w}px;height:${g.h}px">${css}${xhtml}</div></foreignObject></svg>`
  const img = new Image()
  img.decoding = 'sync'
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
  await img.decode()
  // the picture's own fonts can land a moment after it decodes: give them that moment
  await new Promise((r) => setTimeout(r, 60))
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('This browser can’t draw the PDF pages.')
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, W, H)
  ctx.drawImage(img, 0, 0, W, H)
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.9))
  if (!blob) throw new Error('A page couldn’t be drawn.')
  return { jpeg: new Uint8Array(await blob.arrayBuffer()), px: { w: W, h: H }, pt: g.pt }
}

/** The document as a PDF file. `onPage(done, total)` reports progress. */
export async function renderPdf(doc: PrintDoc, format: PageFormat, onPage?: (done: number, total: number) => void): Promise<Blob> {
  const g = GEOMETRY[format]
  const cols = format === 'phone' ? 1 : doc.columns
  const font = cols === 2 ? g.font2 : g.font1
  const inner = g.w - 2 * g.margin
  const colW = (inner - (cols - 1) * g.gap) / cols
  const laid = await layOut(doc, colW, inner, font)
  try {
    const bandH = laid.band.getBoundingClientRect().height
    const top = g.margin * 0.55 + g.head + 10
    const colH = g.h - top - g.margin * 0.5 - g.foot - 6
    const heights = laid.blocks.map((b) => b.getBoundingClientRect().height)
    const pages = paginate({
      heights,
      keepNext: doc.blocks.map((b) => !!b.keepNext),
      breakBefore: doc.blocks.map((b) => !!b.breakBefore),
      colH,
      firstColH: colH - bandH,
      cols,
    })
    const out: PdfPage[] = []
    onPage?.(0, pages.length)
    for (let i = 0; i < pages.length; i++) {
      const node = pageNode(
        doc,
        g,
        font,
        pages[i].map((c) => c.map((k) => laid.blocks[k])),
        i + 1,
        pages.length,
        colW,
        i === 0 ? laid.band : null,
      )
      out.push(await rasterize(node, g))
      onPage?.(i + 1, pages.length)
    }
    const bytes = buildPdf(out, { title: `${doc.course}: ${doc.title}`, subject: doc.intro })
    return new Blob([bytes as BlobPart], { type: 'application/pdf' })
  } finally {
    laid.cleanup()
  }
}

// A dollar sign is either money ("costs $200,000") or the edge of a formula ("$x^2$"). Markdown math takes any two on
// the same line as a formula, so "costs $200,000 and is expected to earn $26,000" lost its spaces and turned italic.

/** What stands between two $ signs without its commands, so only plain words are left to judge by. */
function bare(tex: string): string {
  let t = tex.replace(/\\(?:text|textbf|textit|mathrm|mathbf|operatorname)\s*\{[^{}]*\}/g, ' 0 ')
  for (let prev = ''; prev !== t; ) {
    prev = t
    t = t.replace(/\{[^{}]*\}/g, ' 0 ')
  }
  return t.replace(/\\[a-zA-Z]+/g, ' 0 ')
}

const WORD = '[A-Za-z\\u00c0-\\u024f\\u0620-\\u064a]{2,}'
/** Two plain words in a row: a sentence, never a formula. */
const SENTENCE = new RegExp(`${WORD}[,;:]?\\s+(?:[A-Za-z]\\s+)?${WORD}`)
const ANY_WORD = new RegExp(WORD)
const AMOUNT = /^[-+–]?\s*[\d.,]*\d/

/** Is the text between two $ signs a formula? `before` and `after` are the characters around the pair. */
function isMath(tex: string, before: string, after: string): boolean {
  if (!tex.trim() || /\n\s*\n/.test(tex)) return false
  const plain = bare(tex)
  if (SENTENCE.test(plain)) return false
  const left = /^\s/.test(tex)
  // "$10 + $5": the second sign starts the next amount. A formula has room on both sides or on neither.
  if (left !== /\s$/.test(tex)) return false
  if (left && ANY_WORD.test(plain)) return false
  if (AMOUNT.test(tex)) {
    if (/\d/.test(after)) return false // "$5-$10"
    if (/[([/–-]$/.test(tex)) return false // "$200 ($x$ units)"
    if (/\d/.test(before) && /^[-+–]?\s*[\d.,]+$/.test(tex)) return false // "5$-10$"
  }
  return true
}

/** Puts a backslash before every $ that means money, so Markdown shows it as a dollar sign. Formulas, code and signs
 *  that already have one stay as they are. */
export function escapeMoney(md: string): string {
  if (!md.includes('$')) return md
  let out = ''
  let i = 0
  while (i < md.length) {
    const c = md[i]
    if (c === '\\') {
      out += md.slice(i, i + 2)
      i += 2
    } else if (c === '`') {
      const fence = /^`+/.exec(md.slice(i))![0]
      const end = md.indexOf(fence, i + fence.length)
      const to = end < 0 ? i + fence.length : end + fence.length
      out += md.slice(i, to)
      i = to
    } else if (c === '$' && md[i + 1] === '$') {
      const end = md.indexOf('$$', i + 2)
      const to = end < 0 ? i + 2 : end + 2
      out += md.slice(i, to)
      i = to
    } else if (c === '$') {
      let j = i + 1
      while (j < md.length && md[j] !== '$') j += md[j] === '\\' ? 2 : 1
      const tex = md.slice(i + 1, j)
      if (j < md.length && isMath(tex, md[i - 1] ?? '', md[j + 1] ?? '')) {
        // a dollar sign inside a formula would end it early
        out += `$${tex.replace(/\\\$/g, '\\text{\\textdollar}')}$`
        i = j + 1
      } else {
        out += '\\$'
        i++
      }
    } else {
      out += c
      i++
    }
  }
  return out
}

/** Escaped dollar signs back to plain ones, for text that isn't shown through Markdown. */
export const unescapeMoney = (t: string) => t.replace(/\\\$/g, '$')

/** One line without formula signs, for previews: "$x$ costs $5" reads "x costs $5". */
export const dropMathSigns = (t: string) => unescapeMoney(escapeMoney(t).replace(/(?<!\\)\$/g, ''))

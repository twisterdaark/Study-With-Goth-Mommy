import { describe, expect, it } from 'vitest'
import { caretOf, edited, finish, hear, settle, spokenBreaks, spotAt, textOf } from '../dictate'

describe('talking an answer', () => {
  it('shows the guess at once, then swaps in the settled words', () => {
    let s = hear(spotAt(''), 'cells make')
    expect(textOf(s)).toBe('cells make')
    s = hear(hear(s, 'cells make 80 p'), '')
    expect(textOf(s)).toBe('cells make 80 p')
    s = settle(s, 'Cells make ATP.')
    expect(textOf(s)).toBe('Cells make ATP.')
    expect(textOf(settle(s, ' In the matrix.'))).toBe('Cells make ATP. In the matrix.')
  })
  it('puts words where the caret is, spaced on both sides', () => {
    const s = hear(spotAt('First last.', 6), 'then this')
    expect(textOf(s)).toBe('First then this last.')
    const d = settle(s, 'and this')
    expect(textOf(d)).toBe('First and this last.')
    expect(caretOf(d)).toBe('First and this'.length)
    expect(textOf(settle(spotAt('one.', 3), 'two'))).toBe('one two.')
  })
  it('breaks paragraphs when asked, and only then', () => {
    expect(textOf(settle(spotAt('One.'), 'new paragraph'))).toBe('One.\n\n')
    expect(textOf(settle(spotAt('One.'), 'New paragraph. Two'))).toBe('One.\n\nTwo')
    expect(textOf(settle(spotAt('One.\n\n'), 'Two'))).toBe('One.\n\nTwo')
    expect(spokenBreaks('that is all new paragraph')).toBe('that is all\n\n')
    expect(spokenBreaks('this starts a new paragraph')).toBe('this starts a new paragraph')
    expect(spokenBreaks('they launched a new line of shoes')).toBe('they launched a new line of shoes')
    expect(spokenBreaks('فقرة جديدة')).toBe('\n\n')
    expect(spokenBreaks('سطر جديد')).toBe('\n')
  })
  it('keeps what you type while talking', () => {
    const s = hear(spotAt('Alpha'), 'beta gam')
    const e = edited(s, 'Alpha! beta gam', 6)
    expect(textOf(settle(e, 'beta gamma'))).toBe('Alpha! beta gamma')
    // editing the guess itself: the edit stands, the next phrase carries on
    let x = edited(s, 'Alpha beta G', 12)
    x = hear(x, 'beta gamma del')
    expect(textOf(x)).toBe('Alpha beta G')
    x = settle(x, 'beta gamma delta')
    expect(textOf(settle(x, 'next'))).toBe('Alpha beta G next')
  })
  it('keeps a guess that never settled, and Arabic', () => {
    expect(textOf(finish(hear(spotAt('a'), 'b c')))).toBe('a b c')
    expect(textOf(settle(settle(spotAt(''), 'الخلية وحدة الحياة'), '، وهي صغيرة'))).toBe('الخلية وحدة الحياة، وهي صغيرة')
  })
})

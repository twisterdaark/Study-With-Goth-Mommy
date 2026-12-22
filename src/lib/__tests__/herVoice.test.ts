import { afterEach, describe, expect, it } from 'vitest'
import { numberWords, sayNumbers } from '../arabicNumbers'
import { explained } from '../explain'
import { setStage } from '../lang'
import { herLines } from '../voice'

afterEach(() => setStage('en'))

describe('her voice', () => {
  it('stays the one that was picked, in English, Arabic and Egyptian', () => {
    for (const stage of ['en', 'ar', 'arz'] as const) {
      setStage(stage)
      const out = herLines([{ id: 'a', text: 'أهلًا يا قمر، نبدأ الدرس؟' }, { id: 'b', text: 'Hello there.' }], 'glassy', 1)
      // Any language but English is read in another voice, whatever voice is named.
      expect(out.map((l) => [l.voice, l.language])).toEqual([['glassy', 'en'], ['glassy', 'en']])
    }
  })
})

describe('numbers in Arabic', () => {
  it('writes them as words', () => {
    expect(numberWords(0)).toBe('صفر')
    expect(numberWords(45)).toBe('خمسة وأربعون')
    expect(numberWords(45, true)).toBe('خمسة وأربعين')
    expect(numberWords(112)).toBe('مئة واثنا عشر')
    expect(numberWords(2024)).toBe('ألفان وأربعة وعشرون')
    expect(numberWords(200000)).toBe('مئتا ألف')
    expect(numberWords(5000, true)).toBe('خمسة آلاف')
  })
  it('reads percents, decimals and Arabic digits, and leaves formulas alone', () => {
    expect(sayNumbers('حوالي 45% من ٣ مليون')).toBe('حوالي خمسة وأربعون بالمئة من ثلاثة مليون')
    expect(sayNumbers('الباي 3.14')).toBe('الباي ثلاثة فاصلة واحد أربعة')
    expect(sayNumbers('الماء H2O و 2x')).toBe('الماء H2O و 2x')
    expect(sayNumbers('ثمنه 26,000 جنيه.')).toBe('ثمنه ستة وعشرون ألف جنيه.')
  })
})

describe('after an answer', () => {
  it('reads the explanation, whatever she opens with', () => {
    const why = 'The matrix holds the enzymes.'
    expect(explained({ explanation: why }, false)).toContain(why)
    expect(explained({ explanation: why }, true)).toContain(why)
    expect(explained({ explanation: why }, false, 'Three in a row, please.')).toBe(`Three in a row, please.\n\n${why}`)
    expect(explained({ explanation: ' ' }, true).trim()).not.toBe('')
  })
})

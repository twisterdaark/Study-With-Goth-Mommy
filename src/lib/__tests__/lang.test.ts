import { afterEach, describe, expect, it } from 'vitest'
import { systemPrompt, toLastSentence, toQuestion } from '../ai'
import { choiceLetter, choiceText, courseLang, dirOf, isArabic, meansTrue, setStage } from '../lang'
import { line } from '../lines'
import { saveSettings } from '../settings'
import { lineMs, speakable, toLines } from '../voice'

afterEach(() => {
  setStage('en')
  saveSettings({ teachLang: 'auto', studentName: '', arabicYou: 'm' })
})

describe('telling Arabic text apart', () => {
  it('sees Arabic, also with vowel marks, English terms and math in it', () => {
    expect(isArabic('العِلْمُ نُورٌ')).toBe(true)
    expect(isArabic('Photosynthesis هي عملية تصنع بها النباتات غذاءها')).toBe(true)
    expect(isArabic('$E = mc^2$ علاقة')).toBe(true)
    expect(dirOf('الخبر')).toBe('rtl')
  })
  it('leaves English, numbers and empty text alone', () => {
    expect(isArabic('The word “kitab” (كتاب) means book in Arabic')).toBe(false)
    expect(dirOf('123')).toBeUndefined()
    expect(isArabic('')).toBe(false)
    expect(isArabic(null)).toBe(false)
  })
})

describe('the language of a course', () => {
  it('matches what the course is written in, unless one is picked', () => {
    expect(courseLang({ name: 'النحو' })).toBe('ar')
    expect(courseLang({ name: 'Biology' }, ['Cells'])).toBe('en')
    expect(courseLang({ name: 'Biology', lang: 'arz' })).toBe('arz')
    saveSettings({ teachLang: 'ar' })
    expect(courseLang({ name: 'Biology' })).toBe('ar')
    expect(courseLang({ name: 'Biology', lang: 'en' })).toBe('en')
  })
  it('tells Claude', () => {
    expect(systemPrompt(false, { lang: 'ar' })).toContain('teach in clear, simple Modern Standard Arabic')
    expect(systemPrompt(false, { lang: 'arz' })).toContain('Egyptian Arabic')
    expect(systemPrompt(false, { lang: 'en' })).not.toContain('When you write Arabic')
    saveSettings({ arabicYou: 'f' })
    expect(systemPrompt(true, { lang: 'ar' })).toContain('feminine')
  })
  it('her short lines follow the course on screen', () => {
    expect(isArabic(line('boardRight'))).toBe(false)
    setStage('ar')
    for (const k of ['boardRight', 'boardWrong', 'partDone', 'lessonDone'] as const) {
      const l = line(k)
      expect(isArabic(l)).toBe(true)
      expect(l).not.toContain('{')
    }
  })
})

describe('true / false in Arabic', () => {
  const g = (choices: string[], correct: number[]) =>
    toQuestion({ type: 'truefalse', difficulty: 'easy', prompt: 'المبتدأ مرفوع', choices, correct, explanation: '', modelAnswer: '', rubric: [], lessonTitle: '' }, 'c', [], null, 'bank')
  it('keeps the right answer whatever words it came back in', () => {
    expect(g(['صح', 'خطأ'], [0])!.correct).toEqual([0])
    expect(g(['صح', 'خطأ'], [1])!.correct).toEqual([1])
    expect(g(['خطأ', 'صحيح'], [1])!.correct).toEqual([0])
    expect(g(['صحيحة', 'غير صحيحة'], [1])!.correct).toEqual([1])
    expect(g(['True', 'False'], [0])!.correct).toEqual([0])
    expect(g(['True', 'False'], [1])!.correct).toEqual([1])
    expect(g(['صح', 'خطأ'], [0])!.choices).toEqual(['True', 'False'])
  })
  it('reads and shows the words', () => {
    expect(meansTrue('خَطَأ')).toBe(false)
    expect(meansTrue('maybe')).toBeNull()
    expect(choiceText('True', true)).toBe('صح')
    expect(choiceText('True', false)).toBe('True')
    expect(choiceLetter(1, true)).toBe('ب')
    expect(choiceLetter(1)).toBe('B')
  })
})

it('a cut-off Arabic reply ends at its last whole sentence', () => {
  expect(toLastSentence('ما معنى المبتدأ؟ هو اسم مرفوع. ثم نقول إن')).toBe('ما معنى المبتدأ؟ هو اسم مرفوع.')
})

describe('reading Arabic aloud', () => {
  it('cuts long text at Arabic full stops, question marks and commas, never inside a word', () => {
    const q = 'هل فهمت الفكرة الأولى؟ '
    const out = toLines(q.repeat(40), 100)
    expect(out.every((l) => l.length <= 100 && l.endsWith('؟'))).toBe(true)
    const words = 'كلمة طويلة، '.repeat(80)
    for (const l of toLines(words, 200)) expect(l).toMatch(/^كلمة.*(طويلة،|كلمة|طويلة)$/)
  })
  it('says where to look in Arabic, and gives Arabic letters more time', () => {
    expect(speakable('هذه هي المعادلة: $$x^2$$')).toContain('المعادلة مكتوبة على الشاشة')
    expect(lineMs('ا'.repeat(100), 1)).toBeGreaterThan(lineMs('a'.repeat(100), 1))
    // Vowel marks aren't said, so they don't make a line longer.
    expect(lineMs('كتب '.repeat(30), 1)).toBeCloseTo(lineMs('كَتَبَ '.repeat(30), 1), 0)
  })
})

import { describe, expect, it } from 'vitest'
import { ankiFile } from '../anki'
import type { Course, Question, Unit } from '../db'
import { bankDoc } from '../exportDoc'
import { decodeText, unreadablePdf } from '../files'
import { fixOldArabic, pageText, plainArabic } from '../pdfText'

const at = (str: string, x: number, width: number, y = 700) => ({ str, width, transform: [12, 0, 0, 12, x, y] })

describe('Arabic PDFs', () => {
  it('reads a line from the right, whatever order its pieces came in', () => {
    const r = pageText([at('بالضمة', 300, 40), at('الفاعل', 400, 40), at('مرفوع', 350, 40), at('السطر الثاني', 380, 60, 670)])
    expect(r).toEqual({ text: 'الفاعل مرفوع بالضمة\nالسطر الثاني', lost: 0 })
  })
  it('keeps English words inside an Arabic line left to right', () => {
    expect(pageText([at('البرمجة', 400, 40), at('machine', 300, 45), at('learning', 350, 45), at('الحديثة', 250, 40)]).text).toBe('البرمجة machine learning الحديثة')
  })
  it('says how much of the text the file cannot name', () => {
    expect(pageText([at('الفاعل مرفوع', 400, 80), at('\ufffd\ufffd\ufffd', 300, 40)]).lost).toBeGreaterThan(0.1)
  })
  it('drops vowel marks that sit on the wrong letters, and keeps right ones', () => {
    expect(pageText([at('درٌس الطالب العلوم في المدرسة', 300, 80)])).toEqual({ text: 'درس الطالب العلوم في المدرسة', lost: 0 })
    expect(pageText([at('العِلْمُ نُورٌ والجَهْلُ ظَلامٌ', 300, 80)]).text).toBe('العِلْمُ نُورٌ والجَهْلُ ظَلامٌ')
  })
  it('puts a percent sign back after its number', () => {
    expect(pageText([at('بنسبة', 400, 40), at('%45', 360, 30), at('من المنهج', 300, 50)]).text).toBe('بنسبة 45% من المنهج')
  })
  it('leaves an English page as it was', () => {
    expect(pageText([at('Cells', 50, 30), { ...at('divide', 90, 30), hasEOL: true }, at('Next', 50, 30)]).text).toBe('Cells divide\nNext')
  })
  it('turns joined letter shapes into plain letters', () => {
    expect(plainArabic('\ufe8d\ufedf\ufed4\ufe8e\ufecb\ufede')).toBe('الفاعل')
  })
  it('reads the pages as photos when letters are missing or there is no text', () => {
    expect(unreadablePdf({ text: 'x'.repeat(500), pages: 1, lost: 0.2 })).toBe(true)
    expect(unreadablePdf({ text: '--- Page 1 ---\n', pages: 1, lost: 0 })).toBe(true)
    expect(unreadablePdf({ text: 'x'.repeat(500), pages: 1, lost: 0 })).toBe(false)
  })
})

describe('older Arabic text files', () => {
  const old = Uint8Array.from([0xc7, 0xe1, 0xe1, 0xdb, 0xc9, 0x20, 0xc7, 0xe1, 0xda, 0xd1, 0xc8, 0xed, 0xc9])
  it('reads Windows-1256, UTF-8 and UTF-16', () => {
    expect(decodeText(old.buffer)).toBe('اللغة العربية')
    expect(decodeText(new TextEncoder().encode('اللغة é').buffer as ArrayBuffer)).toBe('اللغة é')
    expect(decodeText(Uint8Array.from([0xff, 0xfe, 0x27, 0x06]).buffer)).toBe('ا')
  })
  it('fixes the same text read as Western letters, and leaves French alone', () => {
    expect(fixOldArabic(String.fromCharCode(...old, ...old))).toContain('اللغة')
    expect(fixOldArabic('Les élèves étudient à l’école été après été, où ça mène où')).toContain('élèves')
  })
})

describe('Arabic exports', () => {
  const q = { id: 'q', courseId: 'c', unitId: 'u', lessonId: null, type: 'truefalse', difficulty: 'easy', prompt: 'الفاعل مرفوع دائمًا.', choices: ['True', 'False'], correct: [0], explanation: '', modelAnswer: '', rubric: [] } as unknown as Question
  const d = { course: { id: 'c', name: 'النحو' } as Course, units: [{ id: 'u', order: 0, title: 'الجملة الفعلية' } as Unit], lessons: [], questions: [q] }
  it('prints the question bank from the right with Arabic letters and answers', () => {
    const doc = bankDoc(d)!
    const md = doc.blocks.map((b) => b.md).join('\n')
    expect(doc.rtl).toBe(true)
    expect(doc.title).toBe('بنك الأسئلة')
    expect(md).toContain('أ. صح')
    expect(md).toContain('الإجابات')
    expect(md).not.toMatch(/True|Answer|easy/)
  })
  it('wraps only the Arabic side of an Anki card', () => {
    const f = ankiFile('x', [{ front: 'الفاعل', back: 'The doer', tags: [] }])
    expect(f).toContain('<div dir="rtl">الفاعل</div>\tThe doer')
  })
})

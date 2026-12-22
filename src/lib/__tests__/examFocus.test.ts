import { describe, expect, it } from 'vitest'
import { byFocus, coverOrder, focusOf, fromRanking, RankUnitsSchema } from '../examFocus'

const units = [
  { id: 'u2', order: 1 },
  { id: 'u1', order: 0 },
  { id: 'u3', order: 2 },
]

describe('exam focus', () => {
  it('maps Claude’s unit numbers to units, ignoring unknown and repeated ones', () => {
    const r = RankUnitsSchema.parse({
      units: [
        { number: 1, weight: 'high', why: 'Half the marks   every year' },
        { number: 1, weight: 'low', why: 'repeat' },
        { number: 3, weight: 'low', why: 'Only one lecture' },
        { number: 9, weight: 'high', why: 'no such unit' },
      ],
      tip: 'Spend most of your time on unit 1.',
    })
    const f = fromRanking(r, units, null, 5)!
    expect(f.units).toEqual({ u1: { level: 'high', why: 'Half the marks every year' }, u3: { level: 'low', why: 'Only one lecture' } })
    expect(f).toMatchObject({ tip: 'Spend most of your time on unit 1.', at: 5 })
    expect(focusOf({ examFocus: f }, 'u2')).toBe('medium')
  })

  it('a unit the real exam doesn’t cover is low, and nothing usable gives null', () => {
    const f = fromRanking({ units: [{ number: 2, weight: 'high', why: 'x' }], tip: '' }, units, { unitIds: ['u1', 'u3'] })!
    expect(f.units.u2).toEqual({ level: 'low', why: 'Not on your exam' })
    expect(fromRanking({ units: [{ number: 7, weight: 'high', why: 'x' }], tip: '' }, units)).toBeNull()
  })

  it('rejects a reply that isn’t a ranking', () => {
    expect(RankUnitsSchema.safeParse({ units: [{ number: 1, weight: 'huge', why: '' }], tip: '' }).success).toBe(false)
  })

  it('orders units: barely examined last when covering, high first when going deeper', () => {
    const course = { examFocus: { units: { u1: { level: 'low' as const, why: '' }, u3: { level: 'high' as const, why: '' } }, tip: '', at: 1 } }
    expect(coverOrder(course, units).map((u) => u.id)).toEqual(['u2', 'u3', 'u1'])
    expect(byFocus(course, units).map((u) => u.id)).toEqual(['u3', 'u2', 'u1'])
    expect(coverOrder({}, units).map((u) => u.id)).toEqual(['u1', 'u2', 'u3'])
  })
})

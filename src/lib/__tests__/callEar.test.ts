import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createEar } from '../callEar'

describe('the call ear', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })
  afterEach(() => {
    vi.useRealTimers()
  })

  it('sends a turn once you go quiet after a settled phrase', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t) })
    ear.open()
    ear.partialIn('What does')
    ear.partialIn('What does a ribosome')
    expect(ear.partial()).toBe('What does a ribosome')
    ear.finalIn(' What does a ribosome do?')
    expect(ear.heard()).toBe('What does a ribosome do?')
    vi.advanceTimersByTime(1100)
    expect(turns).toEqual([])
    vi.advanceTimersByTime(200)
    expect(turns).toEqual(['What does a ribosome do?'])
    expect(ear.heard()).toBe('')
  })

  it('waits while you keep talking, and joins the phrases', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t) })
    ear.open()
    ear.finalIn('So the nucleus')
    vi.advanceTimersByTime(800)
    ear.partialIn('holds')
    vi.advanceTimersByTime(800)
    ear.finalIn(' holds the DNA?')
    vi.advanceTimersByTime(1000)
    expect(turns).toEqual([])
    vi.advanceTimersByTime(300)
    expect(turns).toEqual(['So the nucleus holds the DNA?'])
  })

  it('drops what is heard while she talks, even when it settles after she stops', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t) })
    ear.partialIn('Of course a ribosome')
    ear.finalIn(' Of course, a ribosome is a factory.')
    ear.partialIn('Think of a chef')
    ear.open()
    ear.finalIn(' Think of a chef.')
    vi.advanceTimersByTime(3000)
    expect(turns).toEqual([])
    ear.partialIn('And the Golgi')
    ear.finalIn(' And the Golgi?')
    vi.advanceTimersByTime(1300)
    expect(turns).toEqual(['And the Golgi?'])
  })

  it('forgets a stale half-heard phrase when it opens again later', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t) })
    ear.partialIn('her last words')
    vi.advanceTimersByTime(2000)
    ear.open()
    ear.finalIn('My question')
    vi.advanceTimersByTime(1300)
    expect(turns).toEqual(['My question'])
  })

  it('takes a live guess as said when it never settles', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t), stallMs: 3000 })
    ear.open()
    ear.partialIn('Quiz me')
    vi.advanceTimersByTime(3100)
    expect(turns).toEqual(['Quiz me'])
  })

  it('closing drops the unsent turn, and flush sends early', () => {
    const turns: string[] = []
    const ear = createEar({ onTurn: (t) => turns.push(t) })
    ear.open()
    ear.finalIn('Never mind')
    ear.close()
    vi.advanceTimersByTime(2000)
    expect(turns).toEqual([])
    ear.open()
    expect(ear.flush()).toBe(false)
    ear.finalIn('Go on')
    expect(ear.flush()).toBe(true)
    expect(turns).toEqual(['Go on'])
  })
})

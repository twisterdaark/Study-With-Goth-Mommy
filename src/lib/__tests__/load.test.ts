import { afterEach, describe, expect, it, vi } from 'vitest'

// What the app reads from this device's storage when it starts.
function fakeStorage(items: Record<string, unknown>) {
  const m = new Map(Object.entries(items).map(([k, v]) => [k, JSON.stringify(v)]))
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) }
}
async function start(items: Record<string, unknown>) {
  vi.resetModules()
  vi.stubGlobal('localStorage', fakeStorage(items))
  vi.stubGlobal('window', globalThis)
  return { settings: await import('../settings'), rewards: await import('../rewards') }
}
afterEach(() => vi.unstubAllGlobals())

describe('starting up', () => {
  it('keeps the tutor and settings you saved (they used to fall back to the defaults on every reload)', async () => {
    const { settings } = await start({ 'swgm.settings': { girl: 'egirl', rate: 1.2, scene: 'beach' } })
    expect(settings.getSettings().girl).toBe('egirl')
    expect(settings.getSettings().rate).toBe(1.2)
    expect(settings.getSettings().scene).toBe('beach')
  })
  it('moves hearts saved the old way to the girl you study with', async () => {
    const { rewards } = await start({
      'swgm.settings': { girl: 'gyaru' },
      'swgm.rewards': { v: 1, hearts: 150, earned: 160, streak: 3, days: 2, lastDay: '2026-12-20', off: ['glasses'], log: [{ at: 1, text: 'Exam 92%', hearts: 12 }], paid: [], updatedAt: 50 },
    })
    expect(rewards.getRewards()).toMatchObject({ girl: 'gyaru', hearts: 150, streak: 3 })
    expect(rewards.wornAccessories()).toEqual(['hair-ribbon'])
    expect(rewards.isUnlocked('glasses')).toBe(true)
    expect(rewards.getRewards('goth').hearts).toBe(0)
    expect(rewards.studiedWith()).toEqual(['gyaru'])
  })
})

describe('settings picked while the cloud copy loads', () => {
  it('keeps them, takes the rest, and says they need sending up', async () => {
    vi.resetModules()
    const s = await import('../settings')
    s.saveSettings({ boardStyle: 'velvet' })
    expect(s.applyRemoteSettings({ boardStyle: 'chalk', hud: 'focus' })).toBe(true)
    expect(s.getSettings()).toMatchObject({ boardStyle: 'velvet', hud: 'focus' })
    s.saveSettings({ boardStyle: 'rose' })
    expect(s.applyRemoteSettings({ boardStyle: 'chalk' })).toBe(false)
    expect(s.getSettings().boardStyle).toBe('chalk')
  })
})

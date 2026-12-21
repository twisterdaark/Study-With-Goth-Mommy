// The tutors you can pick from. Each has her own default name, voice, way of talking and look.

export type GirlId = 'goth' | 'egirl' | 'gyaru'
/** Claude's female voices only (buttery and mellow are male). */
export type Voice = 'glassy' | 'airy' | 'rounded'

export const VOICES: { id: Voice; label: string; note: string }[] = [
  { id: 'glassy', label: 'Glassy', note: 'Clear and elegant, British.' },
  { id: 'airy', label: 'Airy', note: 'Bright and light.' },
  { id: 'rounded', label: 'Rounded', note: 'Soft and warm, a French lilt.' },
]
export const isVoice = (v: unknown): v is Voice => v === 'glassy' || v === 'airy' || v === 'rounded'

export interface Girl {
  id: GirlId
  /** What she's called until you rename her. */
  name: string
  /** The kind of girl she is, shown under her name. */
  kind: string
  blurb: string
  voice: Voice
  /** Pitch for the device's own voice (only used when Claude's voice isn't offered). */
  pitch: number
  /** Device voices she prefers, best first, when Claude's voice isn't offered. */
  deviceVoices: RegExp[]
}

export const GIRLS: Record<GirlId, Girl> = {
  goth: {
    id: 'goth',
    name: 'Mommy',
    kind: 'Goth Mommy',
    blurb: 'Warm, dark and a little teasing. Candlelight, velvet and black coffee.',
    voice: 'glassy',
    pitch: 0.92,
    deviceVoices: [/sonia/i, /libby/i, /hazel/i, /google uk english female/i, /serena/i, /kate/i, /aria/i, /jenny/i],
  },
  egirl: {
    id: 'egirl',
    name: 'Kiki',
    kind: 'E-Girl',
    blurb: 'Playful gamer girl with cat-ear headphones. Hypes you up, roasts you a little.',
    voice: 'airy',
    pitch: 1.15,
    deviceVoices: [/ana\b/i, /aria/i, /jenny/i, /ava/i, /google us english/i, /samantha/i, /zira/i],
  },
  gyaru: {
    id: 'gyaru',
    name: 'Rina',
    kind: 'Gyaru',
    blurb: 'Sparkly, sunny fashion queen. Loud praise, cheeky teasing, zero chill.',
    voice: 'rounded',
    pitch: 1.08,
    deviceVoices: [/michelle/i, /jenny/i, /emma/i, /samantha/i, /aria/i, /google us english/i, /zira/i],
  },
}
export const GIRL_IDS: GirlId[] = ['goth', 'egirl', 'gyaru']
export const isGirl = (g: unknown): g is GirlId => g === 'goth' || g === 'egirl' || g === 'gyaru'

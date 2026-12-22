// Study sounds: background noise to help you focus (rain, ocean, a fire, lo-fi…), made live with the Web Audio API.
import { audioOut, onAudioUnlocked } from './sfx'
import { getSettings, type NoiseId } from './settings'

export const NOISES: { id: NoiseId; label: string; icon: string }[] = [
  { id: 'off', label: 'Off', icon: '✕' },
  { id: 'rain', label: 'Rain', icon: '🌧' },
  { id: 'storm', label: 'Storm', icon: '⛈' },
  { id: 'ocean', label: 'Ocean waves', icon: '🌊' },
  { id: 'stream', label: 'Forest stream', icon: '💧' },
  { id: 'fire', label: 'Fireplace', icon: '🔥' },
  { id: 'forest', label: 'Night forest', icon: '🦉' },
  { id: 'wind', label: 'Wind', icon: '🍃' },
  { id: 'lofi', label: 'Lo-fi keys', icon: '🎹' },
  { id: 'brown', label: 'Brown noise', icon: '🟫' },
  { id: 'pink', label: 'Pink noise', icon: '🌸' },
  { id: 'white', label: 'White noise', icon: '⬜' },
  { id: 'fan', label: 'Fan hum', icon: '🌀' },
]

type Kind = 'white' | 'pink' | 'brown'
const bufs = new Map<Kind, AudioBuffer>()
/** A few seconds of stereo noise, looped. */
function buffer(ctx: AudioContext, kind: Kind): AudioBuffer {
  const have = bufs.get(kind)
  if (have) return have
  const len = ctx.sampleRate * 6
  const b = ctx.createBuffer(2, len, ctx.sampleRate)
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch)
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1
      if (kind === 'white') d[i] = w * 0.5
      else if (kind === 'pink') {
        // Paul Kellet's filter
        b0 = 0.99886 * b0 + w * 0.0555179
        b1 = 0.99332 * b1 + w * 0.0750759
        b2 = 0.969 * b2 + w * 0.153852
        b3 = 0.8665 * b3 + w * 0.3104856
        b4 = 0.55 * b4 + w * 0.5329522
        b5 = -0.7616 * b5 - w * 0.016898
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11
        b6 = w * 0.115926
      } else {
        last = (last + 0.02 * w) / 1.02
        d[i] = last * 3.5
      }
    }
    // fade the seam so the loop doesn't click
    const f = Math.floor(ctx.sampleRate * 0.05)
    for (let i = 0; i < f; i++) {
      const a = i / f
      d[i] = d[i] * a + d[len - f + i] * (1 - a)
    }
  }
  bufs.set(kind, b)
  return b
}

interface Graph {
  ctx: AudioContext
  out: GainNode
  timers: number[]
  stops: (() => void)[]
}

function loop(g: Graph, kind: Kind, filter: BiquadFilterType, freq: number, q: number, gain: number, dest: AudioNode = g.out) {
  const s = g.ctx.createBufferSource()
  s.buffer = buffer(g.ctx, kind)
  s.loop = true
  s.loopStart = 0
  const f = g.ctx.createBiquadFilter()
  f.type = filter
  f.frequency.value = freq
  f.Q.value = q
  const v = g.ctx.createGain()
  v.gain.value = gain
  s.connect(f).connect(v).connect(dest)
  s.start(0, Math.random() * 5)
  g.stops.push(() => s.stop())
  return { s, f, v }
}
function lfo(g: Graph, rate: number, depth: number, target: AudioParam, type: OscillatorType = 'sine') {
  const o = g.ctx.createOscillator()
  o.type = type
  o.frequency.value = rate
  const d = g.ctx.createGain()
  d.gain.value = depth
  o.connect(d).connect(target)
  o.start()
  g.stops.push(() => o.stop())
  return o
}
function every(g: Graph, ms: number, jitter: number, fn: () => void) {
  const go = () => {
    fn()
    g.timers.push(window.setTimeout(go, ms + Math.random() * jitter))
  }
  g.timers.push(window.setTimeout(go, Math.random() * ms))
}
function burst(g: Graph, at: number, peak: number, attack: number, decay: number, filter: BiquadFilterType, freq: number, q = 1, kind: Kind = 'white', pan = 0) {
  const { ctx } = g
  const s = ctx.createBufferSource()
  s.buffer = buffer(ctx, kind)
  const f = ctx.createBiquadFilter()
  f.type = filter
  f.frequency.value = freq
  f.Q.value = q
  const v = ctx.createGain()
  v.gain.setValueAtTime(0.0001, at)
  v.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), at + attack)
  v.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay)
  const p = ctx.createStereoPanner()
  p.pan.value = pan
  s.connect(f).connect(v).connect(p).connect(g.out)
  s.start(at, Math.random() * 5)
  s.stop(at + attack + decay + 0.1)
}
function note(g: Graph, at: number, freq: number, peak: number, decay: number, dest: AudioNode, type: OscillatorType = 'sine') {
  const { ctx } = g
  const o = ctx.createOscillator()
  o.type = type
  o.frequency.value = freq
  const v = ctx.createGain()
  v.gain.setValueAtTime(0.0001, at)
  v.gain.exponentialRampToValueAtTime(peak, at + 0.012)
  v.gain.exponentialRampToValueAtTime(0.0001, at + decay)
  o.connect(v).connect(dest)
  o.start(at)
  o.stop(at + decay + 0.05)
}

function build(g: Graph, id: NoiseId) {
  const { ctx } = g
  const now = () => ctx.currentTime
  switch (id) {
    case 'white':
      loop(g, 'white', 'lowpass', 9000, 0.5, 0.35)
      break
    case 'pink':
      loop(g, 'pink', 'lowpass', 12000, 0.5, 0.9)
      break
    case 'brown':
      loop(g, 'brown', 'lowpass', 1200, 0.5, 0.9)
      break
    case 'fan': {
      loop(g, 'pink', 'lowpass', 900, 0.7, 0.8)
      const hum = ctx.createOscillator()
      hum.frequency.value = 50
      const hv = ctx.createGain()
      hv.gain.value = 0.02
      hum.connect(hv).connect(g.out)
      hum.start()
      g.stops.push(() => hum.stop())
      const blade = loop(g, 'pink', 'bandpass', 420, 1.2, 0.25)
      lfo(g, 7.5, 0.08, blade.v.gain)
      break
    }
    case 'rain':
    case 'storm': {
      loop(g, 'pink', 'lowpass', 3200, 0.4, 0.75)
      loop(g, 'white', 'highpass', 5000, 0.5, 0.08)
      every(g, 35, 60, () => burst(g, now(), 0.06 + Math.random() * 0.1, 0.001, 0.03, 'bandpass', 2500 + Math.random() * 5000, 4, 'white', Math.random() * 2 - 1))
      if (id === 'storm') {
        loop(g, 'brown', 'lowpass', 220, 0.5, 0.5)
        every(g, 14000, 16000, () => {
          const t = now()
          const near = Math.random() < 0.35
          if (near) burst(g, t, 0.6, 0.005, 0.5, 'highpass', 900, 0.5)
          burst(g, t + (near ? 0.05 : 0.4), near ? 2.4 : 1.4, 0.12, near ? 4.5 : 5.5, 'lowpass', near ? 260 : 140, 0.7, 'brown')
        })
      }
      break
    }
    case 'ocean': {
      // waves: swells of filtered noise, each with its own crest and hiss as it breaks
      loop(g, 'brown', 'lowpass', 380, 0.5, 0.35)
      const wave = () => {
        const t = now()
        const len = 5 + Math.random() * 4
        const pan = Math.random() * 1.2 - 0.6
        for (const [kind, f, peak] of [['pink', 700, 0.9], ['white', 2800, 0.25]] as [Kind, number, number][]) {
          const s = ctx.createBufferSource()
          s.buffer = buffer(ctx, kind)
          const fl = ctx.createBiquadFilter()
          fl.type = 'lowpass'
          fl.frequency.setValueAtTime(f * 0.4, t)
          fl.frequency.linearRampToValueAtTime(f * 1.6, t + len * 0.45)
          fl.frequency.linearRampToValueAtTime(f * 0.5, t + len)
          const v = ctx.createGain()
          v.gain.setValueAtTime(0.0001, t)
          v.gain.linearRampToValueAtTime(peak, t + len * 0.45)
          v.gain.linearRampToValueAtTime(peak * 0.35, t + len * 0.6)
          v.gain.linearRampToValueAtTime(0.0001, t + len)
          const p = ctx.createStereoPanner()
          p.pan.value = pan
          s.connect(fl).connect(v).connect(p).connect(g.out)
          s.start(t, Math.random() * 5)
          s.stop(t + len + 0.1)
        }
      }
      // after each crest the water slides back over the shingle: a soft, scattered fizz
      const backwash = () => {
        const t = now() + 2.5 + Math.random() * 1.5
        for (let i = 0; i < 26; i++) burst(g, t + Math.random() * 2.6, 0.03 + Math.random() * 0.05, 0.002, 0.03 + Math.random() * 0.05, 'highpass', 2500 + Math.random() * 3500, 0.7, 'white', Math.random() * 1.4 - 0.7)
      }
      const set = () => {
        wave()
        backwash()
      }
      set()
      every(g, 6500, 3500, set)
      // a slow breath of wind off the water
      const w = loop(g, 'pink', 'bandpass', 380, 0.6, 0.12)
      lfo(g, 0.05, 160, w.f.frequency)
      break
    }
    case 'stream': {
      const a = loop(g, 'white', 'bandpass', 1800, 1.5, 0.35)
      const b = loop(g, 'pink', 'bandpass', 700, 1.2, 0.35)
      lfo(g, 3.1, 700, a.f.frequency, 'triangle')
      lfo(g, 1.7, 260, b.f.frequency, 'triangle')
      every(g, 120, 400, () => burst(g, now(), 0.06, 0.004, 0.06, 'bandpass', 1500 + Math.random() * 2500, 8, 'white', Math.random() * 1.6 - 0.8))
      break
    }
    case 'fire': {
      loop(g, 'brown', 'lowpass', 500, 0.6, 0.55)
      every(g, 90, 240, () => burst(g, now(), 0.15 + Math.random() * 0.4, 0.001, 0.02 + Math.random() * 0.05, 'highpass', 1500 + Math.random() * 3500, 0.7, 'white', Math.random() * 1.4 - 0.7))
      every(g, 2500, 4000, () => burst(g, now(), 0.5, 0.002, 0.12, 'bandpass', 900, 1.5))
      break
    }
    case 'wind': {
      const w = loop(g, 'pink', 'bandpass', 500, 0.8, 0.7)
      lfo(g, 0.07, 300, w.f.frequency)
      lfo(g, 0.11, 0.3, w.v.gain)
      const hi = loop(g, 'white', 'bandpass', 1600, 6, 0.06)
      lfo(g, 0.05, 500, hi.f.frequency)
      break
    }
    case 'forest': {
      const w = loop(g, 'pink', 'lowpass', 600, 0.6, 0.25)
      lfo(g, 0.06, 0.1, w.v.gain)
      every(g, 700, 900, () => {
        const t = now()
        const f = 4200 + Math.random() * 500
        const pan = Math.random() * 1.6 - 0.8
        const p = ctx.createStereoPanner()
        p.pan.value = pan
        p.connect(g.out)
        for (let i = 0; i < 3; i++) note(g, t + i * 0.055, f, 0.025, 0.04, p)
      })
      every(g, 16000, 18000, () => {
        // a distant owl
        const t = now()
        const p = ctx.createStereoPanner()
        p.pan.value = Math.random() * 1.4 - 0.7
        p.connect(g.out)
        for (const [d, f, len] of [[0, 410, 0.35], [0.55, 380, 0.25], [0.85, 390, 0.6]] as [number, number, number][]) {
          const o = ctx.createOscillator()
          o.frequency.setValueAtTime(f, t + d)
          o.frequency.linearRampToValueAtTime(f * 0.92, t + d + len)
          const v = ctx.createGain()
          v.gain.setValueAtTime(0.0001, t + d)
          v.gain.linearRampToValueAtTime(0.05, t + d + 0.06)
          v.gain.linearRampToValueAtTime(0.0001, t + d + len)
          o.connect(v).connect(p)
          o.start(t + d)
          o.stop(t + d + len + 0.05)
        }
      })
      break
    }
    case 'lofi': {
      // mellow electric-piano chords, a soft beat and vinyl crackle
      const bus = ctx.createBiquadFilter()
      bus.type = 'lowpass'
      bus.frequency.value = 2200
      bus.connect(g.out)
      const wob = ctx.createGain()
      wob.gain.value = 1
      lfo(g, 0.3, 0.04, wob.gain)
      wob.connect(bus)
      loop(g, 'white', 'highpass', 3000, 0.5, 0.015)
      every(g, 160, 500, () => burst(g, now(), 0.04 + Math.random() * 0.08, 0.001, 0.01, 'highpass', 2500, 0.5))
      const m = (n: number) => 440 * 2 ** ((n - 69) / 12)
      const chords = [
        [50, 57, 60, 64, 69], // Dm9
        [43, 55, 59, 62, 65], // G13-ish
        [48, 55, 59, 64, 67], // Cmaj7
        [45, 52, 57, 60, 67], // Am7
      ]
      const beat = 60 / 72
      let bar = 0
      const playBar = (t: number) => {
        const ch = chords[bar++ % chords.length]
        ch.forEach((n, i) => {
          const f = m(n)
          note(g, t + i * 0.02, f, i === 0 ? 0.05 : 0.035, beat * 3.6, wob, 'triangle')
          note(g, t + i * 0.02, f * 2.002, 0.008, beat * 2, wob, 'sine')
        })
        // a short melody note or two
        if (Math.random() < 0.8) note(g, t + beat * 2, m(ch[2 + Math.floor(Math.random() * 3)] + 12), 0.03, beat * 1.4, wob, 'sine')
        for (let b = 0; b < 4; b++) {
          const at = t + b * beat
          if (b % 2 === 0) {
            const o = ctx.createOscillator()
            o.frequency.setValueAtTime(110, at)
            o.frequency.exponentialRampToValueAtTime(45, at + 0.18)
            const v = ctx.createGain()
            v.gain.setValueAtTime(0.0001, at)
            v.gain.exponentialRampToValueAtTime(0.18, at + 0.005)
            v.gain.exponentialRampToValueAtTime(0.0001, at + 0.3)
            o.connect(v).connect(bus)
            o.start(at)
            o.stop(at + 0.35)
          } else burst(g, at, 0.12, 0.002, 0.14, 'bandpass', 1800, 0.8)
          burst(g, at + beat / 2, 0.03, 0.001, 0.04, 'highpass', 7000, 0.5)
        }
      }
      // schedule on the audio clock, a little ahead, so the beat never drifts
      let next = now() + 0.1
      const ahead = () => {
        while (next < now() + 0.8) {
          playBar(next)
          next += beat * 4
        }
        g.timers.push(window.setTimeout(ahead, 250))
      }
      ahead()
      break
    }
  }
}

let current: { id: NoiseId; g: Graph } | null = null
/** 1 plays at the volume set in Settings; less turns it down for a while (a focus session's break). */
let duck = 1
const level = () => getSettings().noiseVolume * duck

/** Turns the study sound down (a break) or back up to the Settings volume (1), with a slow fade. */
export function duckNoise(f: number) {
  duck = Math.max(0, Math.min(1, f))
  if (current) current.g.out.gain.setTargetAtTime(level(), current.g.ctx.currentTime, 0.8)
}

function start(id: NoiseId): Graph | null {
  const a = audioOut()
  if (!a) return null
  const out = a.ctx.createGain()
  out.gain.value = 0
  out.connect(a.master)
  const g: Graph = { ctx: a.ctx, out, timers: [], stops: [] }
  build(g, id)
  out.gain.linearRampToValueAtTime(level(), a.ctx.currentTime + 1.5)
  return g
}
function stop(g: Graph) {
  g.timers.forEach((t) => clearTimeout(t))
  const t = g.ctx.currentTime
  g.out.gain.cancelScheduledValues(t)
  g.out.gain.setValueAtTime(g.out.gain.value, t)
  g.out.gain.linearRampToValueAtTime(0, t + 0.8)
  window.setTimeout(() => {
    g.stops.forEach((s) => {
      try {
        s()
      } catch {
        /* already stopped */
      }
    })
    g.out.disconnect()
  }, 1000)
}

/** Start, switch or stop the study sound to match the settings. */
export function syncNoise() {
  const s = getSettings()
  const want = s.noise
  if (current && current.id === want) {
    current.g.out.gain.setTargetAtTime(level(), current.g.ctx.currentTime, 0.1)
    return
  }
  if (current) stop(current.g)
  current = null
  if (want === 'off') return
  const g = start(want)
  if (g) current = { id: want, g }
}
onAudioUnlocked(syncNoise)

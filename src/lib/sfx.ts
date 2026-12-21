// Interface sounds and study-area ambience, all made with the Web Audio API (no sound files).
import { getSettings, type SceneId } from './settings'

let ctx: AudioContext | null = null
let master: GainNode | null = null
let unlocked = false

function ac(): AudioContext | null {
  if (ctx) return ctx
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    ctx = new C()
    master = ctx.createGain()
    master.gain.value = getSettings().masterVolume
    master.connect(ctx.destination)
  } catch {
    ctx = null
  }
  return ctx
}

/** Audio may only start from a click: call on the first press anywhere. */
export function unlockAudio() {
  const c = ac()
  if (!c) return
  if (c.state === 'suspended') void c.resume().catch(() => {})
  if (!unlocked) {
    unlocked = true
    syncAmbience()
    unlockListeners.forEach((f) => f())
  }
}
const unlockListeners: (() => void)[] = []
/** For other sound makers (study sounds): the audio graph, once a click has unlocked it. */
export function audioOut(): { ctx: AudioContext; master: GainNode } | null {
  const c = ac()
  return c && master && unlocked ? { ctx: c, master } : null
}
export function onAudioUnlocked(f: () => void) {
  unlockListeners.push(f)
}
/** Follow the master volume slider. */
export function syncMasterVolume() {
  if (ctx && master) master.gain.setTargetAtTime(getSettings().masterVolume, ctx.currentTime, 0.08)
}

const vol = () => (getSettings().uiSounds ? getSettings().sfxVolume : 0)

function env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
}

function tone(freq: number, opts: { type?: OscillatorType; at?: number; peak?: number; attack?: number; decay?: number; to?: number; detune?: number } = {}) {
  const c = ac()
  const v = vol()
  if (!c || !master || !unlocked || v <= 0) return
  const t = c.currentTime + (opts.at ?? 0)
  const o = c.createOscillator()
  const g = c.createGain()
  o.type = opts.type ?? 'sine'
  o.frequency.setValueAtTime(freq, t)
  if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.attack ?? 0.005) + (opts.decay ?? 0.2))
  if (opts.detune) o.detune.value = opts.detune
  env(g, t, (opts.peak ?? 0.1) * v, opts.attack ?? 0.005, opts.decay ?? 0.2)
  o.connect(g).connect(master)
  o.start(t)
  o.stop(t + (opts.attack ?? 0.005) + (opts.decay ?? 0.2) + 0.05)
}

let noiseBuf: AudioBuffer | null = null
function noise(): AudioBuffer | null {
  const c = ac()
  if (!c) return null
  if (noiseBuf) return noiseBuf
  noiseBuf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
  const d = noiseBuf.getChannelData(0)
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  return noiseBuf
}

function hiss(opts: { at?: number; peak?: number; attack?: number; decay?: number; freq?: number; to?: number; q?: number; type?: BiquadFilterType }) {
  const c = ac()
  const v = vol()
  const b = noise()
  if (!c || !master || !b || !unlocked || v <= 0) return
  const t = c.currentTime + (opts.at ?? 0)
  const s = c.createBufferSource()
  s.buffer = b
  const f = c.createBiquadFilter()
  f.type = opts.type ?? 'bandpass'
  f.frequency.setValueAtTime(opts.freq ?? 1200, t)
  if (opts.to) f.frequency.exponentialRampToValueAtTime(opts.to, t + (opts.attack ?? 0.01) + (opts.decay ?? 0.15))
  f.Q.value = opts.q ?? 1
  const g = c.createGain()
  env(g, t, (opts.peak ?? 0.08) * v, opts.attack ?? 0.01, opts.decay ?? 0.15)
  s.connect(f).connect(g).connect(master)
  s.start(t, Math.random())
  s.stop(t + (opts.attack ?? 0.01) + (opts.decay ?? 0.15) + 0.05)
}

/** A soft bell: a sine with a quiet overtone, like a tiny glass chime. */
function bell(freq: number, at = 0, peak = 0.07, decay = 0.6) {
  tone(freq, { at, peak, attack: 0.004, decay })
  tone(freq * 2.01, { at, peak: peak * 0.25, attack: 0.004, decay: decay * 0.5 })
  tone(freq * 3.02, { at, peak: peak * 0.08, attack: 0.004, decay: decay * 0.3 })
}

let lastHover = 0
export const sfx = {
  hover() {
    const now = performance.now()
    if (now - lastHover < 70) return
    lastHover = now
    tone(1900, { type: 'sine', peak: 0.025, attack: 0.003, decay: 0.05, to: 1500 })
  },
  click() {
    tone(320, { type: 'triangle', peak: 0.12, attack: 0.002, decay: 0.09, to: 160 })
    hiss({ peak: 0.04, freq: 2400, decay: 0.04, q: 2 })
  },
  soft() {
    tone(660, { peak: 0.05, attack: 0.003, decay: 0.12, to: 520 })
  },
  toggle(on: boolean) {
    bell(on ? 784 : 587, 0, 0.05, 0.25)
    bell(on ? 1175 : 440, 0.07, 0.05, 0.3)
  },
  send() {
    hiss({ peak: 0.06, freq: 500, to: 3000, decay: 0.22, q: 0.8 })
    bell(988, 0.1, 0.04, 0.35)
  },
  receive() {
    bell(659, 0, 0.05, 0.5)
    bell(988, 0.09, 0.045, 0.6)
  },
  page() {
    hiss({ peak: 0.07, freq: 900, to: 4200, decay: 0.18, q: 0.6, type: 'highpass' })
  },
  success() {
    // A minor add9, rising: candlelit, not a casino
    ;[440, 523.25, 659.25, 987.77].forEach((f, i) => bell(f, i * 0.09, 0.06, 0.9))
  },
  right() {
    bell(880, 0, 0.06, 0.4)
    bell(1318.5, 0.08, 0.05, 0.55)
  },
  wrong() {
    tone(220, { type: 'triangle', peak: 0.07, attack: 0.01, decay: 0.25, to: 196 })
    tone(207.65, { type: 'triangle', peak: 0.05, at: 0.12, attack: 0.01, decay: 0.3, to: 185 })
  },
  sparkle() {
    ;[1568, 1976, 2349, 2637].forEach((f, i) => tone(f, { at: i * 0.045, peak: 0.025, attack: 0.002, decay: 0.25 }))
  },
  pop() {
    tone(500, { peak: 0.08, attack: 0.002, decay: 0.08, to: 900 })
  },
  whoosh() {
    hiss({ peak: 0.05, freq: 300, to: 1800, decay: 0.3, q: 0.7, type: 'lowpass' })
  },
  slide(v: number) {
    tone(400 + v * 900, { peak: 0.018, attack: 0.002, decay: 0.035 })
  },
  /** A call: a soft trilling ring (two bursts), the line connecting, and hanging up. */
  ring() {
    for (const at of [0, 0.75])
      for (let i = 0; i < 6; i++) tone(i % 2 ? 1318.5 : 1046.5, { at: at + i * 0.055, peak: 0.028, attack: 0.004, decay: 0.08 })
  },
  connect() {
    bell(587.33, 0, 0.045, 0.35)
    bell(880, 0.1, 0.05, 0.5)
  },
  hangup() {
    tone(659.25, { type: 'triangle', peak: 0.06, attack: 0.006, decay: 0.16 })
    tone(440, { type: 'triangle', peak: 0.06, at: 0.14, attack: 0.006, decay: 0.28 })
  },
}

/** Hover and click sounds for every button, link and choice in the app. */
export function installUiSounds() {
  const SEL = 'button, a, .choice, summary, [role="tab"], label.radio, label.check, .scene-card'
  document.addEventListener(
    'pointerdown',
    () => {
      unlockAudio()
    },
    { capture: true },
  )
  document.addEventListener(
    'pointerover',
    (e) => {
      if ((e as PointerEvent).pointerType !== 'mouse') return
      const el = (e.target as Element | null)?.closest?.(SEL)
      const from = (e.relatedTarget as Element | null)?.closest?.(SEL)
      if (el && el !== from && !(el as HTMLButtonElement).disabled) sfx.hover()
    },
    { capture: true },
  )
  document.addEventListener(
    'click',
    (e) => {
      const el = (e.target as Element | null)?.closest?.(SEL)
      if (!el || (el as HTMLButtonElement).disabled || el.hasAttribute('data-sfx-off')) return
      const kind = el.getAttribute('data-sfx')
      if (kind && kind in sfx) (sfx as Record<string, (v?: unknown) => void>)[kind]()
      else sfx.click()
    },
    { capture: true },
  )
}

// ---------- study-area ambience ----------

let amb: { id: SceneId; stop: () => void } | null = null

let ambOut: GainNode | null = null
function ambGain(): GainNode | null {
  const c = ac()
  if (!c || !master) return null
  const g = c.createGain()
  g.gain.value = 0
  g.connect(master)
  g.gain.linearRampToValueAtTime(getSettings().ambienceVolume * 0.5, c.currentTime + 2)
  ambOut = g
  return g
}

function loopNoise(out: AudioNode, type: BiquadFilterType, freq: number, q: number, gain: number) {
  const c = ac()!
  const s = c.createBufferSource()
  s.buffer = noise()
  s.loop = true
  const f = c.createBiquadFilter()
  f.type = type
  f.frequency.value = freq
  f.Q.value = q
  const g = c.createGain()
  g.gain.value = gain
  s.connect(f).connect(g).connect(out)
  s.start()
  return { s, f, g }
}

function startAmbience(id: SceneId): () => void {
  const c = ac()
  const out = ambGain()
  if (!c || !out) return () => {}
  const timers: number[] = []
  const stoppers: (() => void)[] = []
  const every = (ms: number, jitter: number, fn: () => void) => {
    const go = () => {
      fn()
      timers.push(window.setTimeout(go, ms + Math.random() * jitter))
    }
    timers.push(window.setTimeout(go, Math.random() * ms))
  }
  const crackle = (peak: number) => {
    const t = c.currentTime
    const s = c.createBufferSource()
    s.buffer = noise()
    const f = c.createBiquadFilter()
    f.type = 'highpass'
    f.frequency.value = 1500 + Math.random() * 3000
    const g = c.createGain()
    env(g, t, peak * (0.3 + Math.random()), 0.001, 0.02 + Math.random() * 0.04)
    s.connect(f).connect(g).connect(out)
    s.start(t, Math.random())
    s.stop(t + 0.1)
  }
  if (id === 'attic') {
    const rain = loopNoise(out, 'lowpass', 2600, 0.4, 0.5)
    const drops = loopNoise(out, 'bandpass', 5200, 3, 0.12)
    stoppers.push(() => (rain.s.stop(), drops.s.stop()))
    every(22000, 20000, () => {
      // distant thunder
      const t = c.currentTime
      const s = c.createBufferSource()
      s.buffer = noise()
      const f = c.createBiquadFilter()
      f.type = 'lowpass'
      f.frequency.value = 120
      const g = c.createGain()
      env(g, t, 1.4, 0.4, 3.5)
      s.connect(f).connect(g).connect(out)
      s.start(t)
      s.stop(t + 4.5)
    })
  } else if (id === 'parlour') {
    const roar = loopNoise(out, 'lowpass', 400, 0.7, 0.35)
    stoppers.push(() => roar.s.stop())
    every(140, 260, () => crackle(0.5))
  } else if (id === 'graveyard') {
    const wind = loopNoise(out, 'bandpass', 500, 0.6, 0.35)
    const lfo = c.createOscillator()
    const lg = c.createGain()
    lfo.frequency.value = 0.08
    lg.gain.value = 250
    lfo.connect(lg).connect(wind.f.frequency)
    lfo.start()
    stoppers.push(() => (wind.s.stop(), lfo.stop()))
    every(900, 1400, () => {
      // crickets
      const t = c.currentTime
      for (let i = 0; i < 3; i++) {
        const o = c.createOscillator()
        const g = c.createGain()
        o.frequency.value = 4300 + Math.random() * 200
        env(g, t + i * 0.06, 0.03, 0.005, 0.03)
        o.connect(g).connect(out)
        o.start(t + i * 0.06)
        o.stop(t + i * 0.06 + 0.06)
      }
    })
  } else if (id === 'cathedral') {
    const air = loopNoise(out, 'lowpass', 300, 0.5, 0.25)
    stoppers.push(() => air.s.stop())
    // a slow organ-like pad in A minor
    const chords = [
      [110, 164.81, 220, 261.63],
      [98, 146.83, 196, 246.94],
      [87.31, 130.81, 174.61, 220],
      [82.41, 123.47, 164.81, 207.65],
    ]
    let k = 0
    every(9000, 0, () => {
      const t = c.currentTime
      chords[k++ % chords.length].forEach((f) => {
        const o = c.createOscillator()
        const g = c.createGain()
        const lp = c.createBiquadFilter()
        o.type = 'sawtooth'
        o.frequency.value = f
        lp.type = 'lowpass'
        lp.frequency.value = 700
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(0.03, t + 3)
        g.gain.linearRampToValueAtTime(0.0001, t + 9.5)
        o.connect(lp).connect(g).connect(out)
        o.start(t)
        o.stop(t + 10)
      })
    })
  } else if (id === 'beach') {
    // the sea at night: each wave swells, breaks with a hiss, then drags back over the pebbles; a soft breeze under it
    const breeze = loopNoise(out, 'bandpass', 420, 0.5, 0.1)
    const gust = c.createOscillator()
    const gg = c.createGain()
    gust.frequency.value = 0.06
    gg.gain.value = 180
    gust.connect(gg).connect(breeze.f.frequency)
    gust.start()
    const deep = loopNoise(out, 'lowpass', 160, 0.5, 0.22)
    stoppers.push(() => (breeze.s.stop(), gust.stop(), deep.s.stop()))
    const wave = () => {
      const t = c.currentTime
      const len = 6 + Math.random() * 3.5
      const peak = len * 0.42
      const pan = c.createStereoPanner()
      pan.pan.value = Math.random() * 1.2 - 0.6
      pan.connect(out)
      for (const [type, lo, hi, amp] of [['lowpass', 220, 1500, 0.6], ['highpass', 1800, 3200, 0.12]] as [BiquadFilterType, number, number, number][]) {
        const s = c.createBufferSource()
        s.buffer = noise()
        s.loop = true
        const f = c.createBiquadFilter()
        f.type = type
        f.frequency.setValueAtTime(lo, t)
        f.frequency.linearRampToValueAtTime(hi, t + peak)
        f.frequency.linearRampToValueAtTime(lo * 1.4, t + len)
        const g = c.createGain()
        g.gain.setValueAtTime(0.0001, t)
        g.gain.linearRampToValueAtTime(amp, t + peak)
        g.gain.linearRampToValueAtTime(amp * 0.3, t + peak + 1)
        g.gain.linearRampToValueAtTime(0.0001, t + len)
        s.connect(f).connect(g).connect(pan)
        s.start(t, Math.random())
        s.stop(t + len + 0.1)
      }
      // the backwash: a fizz of little stones rolling as the water slides back
      for (let i = 0; i < 18; i++) {
        const at = t + peak + 0.8 + Math.random() * (len - peak - 1)
        timers.push(window.setTimeout(() => crackle(0.12 + Math.random() * 0.1), (at - t) * 1000))
      }
    }
    wave()
    every(7500, 3500, wave)
  } else {
    // library: quiet room, a clock and the odd candle crackle
    const room = loopNoise(out, 'lowpass', 220, 0.5, 0.18)
    stoppers.push(() => room.s.stop())
    let tick = 0
    every(1000, 0, () => {
      const t = c.currentTime
      const o = c.createOscillator()
      const g = c.createGain()
      o.type = 'triangle'
      o.frequency.value = tick++ % 2 ? 1800 : 1500
      env(g, t, 0.04, 0.001, 0.03)
      o.connect(g).connect(out)
      o.start(t)
      o.stop(t + 0.06)
    })
    every(1800, 3000, () => crackle(0.25))
  }
  return () => {
    timers.forEach((t) => clearTimeout(t))
    const t = c.currentTime
    out.gain.cancelScheduledValues(t)
    out.gain.setValueAtTime(out.gain.value, t)
    out.gain.linearRampToValueAtTime(0, t + 1)
    window.setTimeout(() => {
      stoppers.forEach((s) => {
        try {
          s()
        } catch {
          /* already stopped */
        }
      })
      out.disconnect()
    }, 1200)
  }
}

/** Start, switch or stop the ambience to match the settings. */
export function syncAmbience() {
  const s = getSettings()
  const want = s.ambience && unlocked ? s.scene : null
  if (amb && amb.id === want) {
    // same room: just follow the volume slider
    if (ctx && ambOut) ambOut.gain.setTargetAtTime(s.ambienceVolume * 0.5, ctx.currentTime, 0.15)
    return
  }
  amb?.stop()
  amb = null
  if (want) amb = { id: want, stop: startAmbience(want) }
}

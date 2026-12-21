// The call's ear: it gathers what you say into one turn for her. Words heard while she is talking are dropped (so
// she never answers her own voice), and a turn is sent once you have said something and then gone quiet a moment.

export interface Ear {
  /** Settled words of the turn so far, and the live guess for the phrase being spoken. */
  heard(): string
  partial(): string
  isOpen(): boolean
  /** Start taking words (she's listening). */
  open(): void
  /** Stop taking words (she's thinking or talking). Anything not yet sent is dropped. */
  close(): void
  /** Forget a phrase that was half-heard while closed (the mic was restarted, so it can't finish). */
  reset(): void
  /** Feed the dictation's events in. */
  partialIn(text: string): void
  finalIn(text: string): void
  /** Send what has been heard straight away (a "done talking" tap). Returns false if there was nothing. */
  flush(): boolean
  dispose(): void
}

export interface EarOptions {
  /** Quiet after a settled phrase before the turn is sent. */
  quietMs?: number
  /** A live guess that stops changing this long is taken as said (some phrases never settle). */
  stallMs?: number
  onChange?: () => void
  onTurn: (text: string) => void
}

export function createEar({ quietMs = 1200, stallMs = 3200, onChange, onTurn }: EarOptions): Ear {
  let open = false
  let heard = ''
  let partial = ''
  /** A phrase that began while she was talking: its words are hers (or talk over her), so they're dropped. */
  let tainted = false
  let lastPartialAt = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const changed = () => onChange?.()
  const clear = () => {
    if (timer !== undefined) clearTimeout(timer)
    timer = undefined
  }
  const send = () => {
    clear()
    const text = `${heard}${partial ? ` ${partial}` : ''}`.replace(/\s+/g, ' ').trim()
    heard = ''
    partial = ''
    changed()
    if (!text) return false
    onTurn(text)
    return true
  }
  const wait = (ms: number) => {
    clear()
    timer = setTimeout(send, ms)
  }
  return {
    heard: () => heard.trim(),
    partial: () => partial,
    isOpen: () => open,
    open() {
      if (open) return
      open = true
      // A half-heard phrase from before goes stale if nothing new came for a while.
      if (Date.now() - lastPartialAt > 1500) tainted = false
      changed()
    },
    close() {
      open = false
      clear()
      heard = ''
      if (partial) tainted = true
      partial = ''
      changed()
    },
    reset() {
      tainted = false
      partial = ''
    },
    partialIn(text) {
      lastPartialAt = Date.now()
      if (!open) {
        if (text.trim()) tainted = true
        return
      }
      if (tainted) return
      partial = text.trim()
      if (partial) wait(stallMs)
      else if (heard.trim()) wait(quietMs)
      changed()
    },
    finalIn(text) {
      if (!open || tainted) {
        tainted = false
        return
      }
      partial = ''
      // Settled pieces start with a space when they need one, so they join as they are.
      heard = heard ? heard + text : text.trimStart()
      if (heard.trim()) wait(quietMs)
      changed()
    },
    flush() {
      if (!open) return false
      return send()
    },
    dispose() {
      clear()
      open = false
    },
  }
}

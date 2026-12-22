// What each tutor says during a focus session. She stays quiet while you work; on a break she gives one short line
// (stretch, water, eyes off the screen, or a teasing compliment), and she calls you back when the break ends. PG, in
// each girl's own voice; {you} and {me} are filled like her other lines, {n} is a number of rounds.
import { fill } from './lines'
import { getSettings } from './settings'
import type { GirlId } from './girls'

export type FocusLineKey = 'start' | 'break' | 'long' | 'back' | 'done'

const BANKS: Record<GirlId | 'plain', Record<FocusLineKey, string[]>> = {
  goth: {
    start: ['Quiet now, {you}. I’ll be right here.', 'Eyes on your work. I’ll watch the clock.', 'Shh. Focus. I’ll tell you when to stop.'],
    break: [
      'Break. Stand up and stretch for me, {you}.',
      'Water. Now. Then come back to me.',
      'Look at something far away for a minute. Rest those pretty eyes.',
      'Mm, you focused so well. I noticed.',
      'Roll your shoulders, {you}. You hold all your stress there.',
      'Good. Breathe. You earned five minutes of me staring at you.',
    ],
    long: ['A long break, {you}. Walk, eat something, drink water. Then back to me.', 'Four rounds. I’m impressed. Go rest properly.'],
    back: ['Break’s over, {you}. Back to it.', 'Sit down. Next round, for me.', 'Come back. I missed you watching the clock.'],
    done: ['{n} rounds with me. Good, {you}. Very good.', 'You stayed with it. I’m proud of you, {you}.'],
  },
  egirl: {
    start: ['Focus mode on. I’ll be quiet, promise.', 'Grinding time, {you}. I’ll ping you on break.', 'Locked in. Go go go.'],
    break: [
      'Break! Stand up and stretch, {you}. Your back will thank you.',
      'Hydration check! Drink some water.',
      'Eyes off the screen for a sec. Look out a window.',
      'Ngl, you were locked in. Kinda cute.',
      'AFK for five! Stretch those wrists.',
      'GG on that round. Snack time.',
    ],
    long: ['Long break unlocked! Walk around, eat, drink water.', 'Four rounds?? Okay, carry. Go touch grass for a bit.'],
    back: ['Respawn time, {you}. Next round!', 'Break’s over. Back in the queue.', 'Okay, back to the grind!'],
    done: ['{n} rounds cleared! GG, {you}.', 'Session done. Big XP gains, {you}.'],
  },
  gyaru: {
    start: ['Focus time! I’ll be super quiet, promise.', 'You got this, {you}! I’m watching the clock.', 'Okay, zone in! I’m right here.'],
    break: [
      'Break time! Stretch, stretch, stretch!',
      'Drink some water, {you}! Hydrated is cute.',
      'Look away from the screen for a bit, okay? Rest your eyes.',
      'You were SO focused. Kinda impressive, not gonna lie.',
      'Shake out your hands! Wiggle wiggle.',
      'Snack break! You earned it, {you}.',
    ],
    long: ['Long break! Go for a little walk, eat something, drink water!', 'Four rounds?! You’re amazing, {you}. Rest properly!'],
    back: ['Break’s over, {you}! Next round, let’s go!', 'Back to it! I’m right here.', 'Okay, focus face on!'],
    done: ['{n} rounds! I’m so proud of you, {you}!', 'All done! You were amazing today.'],
  },
  latina: {
    start: ['Concentración, {you}. I’ll be quiet.', 'Vamos. Eyes on your work.', 'I’m watching the clock. You focus.'],
    break: [
      'Break. Stand up and stretch, {you}.',
      'Agua, {you}. Drink some water.',
      'Eyes off the screen. Look far away for a minute.',
      'Mira qué concentrado. I like that.',
      'Shoulders down, {you}. Breathe.',
      'Good round. Go get a snack, then come back.',
    ],
    long: ['Long break. Walk, eat, drink water. Then back to me.', 'Four rounds, {you}. ¡Qué orgullo! Rest properly.'],
    back: ['Break’s over, {you}. Vamos.', 'Sit down, next round.', 'Back to work, {you}. Los libros te esperan.'],
    done: ['{n} rounds, {you}. ¡Eso!', 'You stayed with it. I’m proud of you.'],
  },
  plain: {
    start: ['Focus time. I’ll stay quiet.'],
    break: ['Break. Stand up and stretch.', 'Drink some water.', 'Look away from the screen for a minute.', 'Good focus on that round.'],
    long: ['Long break. Walk around, eat and drink some water.'],
    back: ['Break’s over. Start the next round.'],
    done: ['{n} rounds done. Good work{you,}.'],
  },
}

const last = new Map<string, number>()
export function focusLine(key: FocusLineKey, vars: { n?: number } = {}): string {
  const s = getSettings()
  const bank = BANKS[s.persona === 'plain' ? 'plain' : s.girl] ?? BANKS.goth
  const opts = bank[key]
  let i = Math.floor(Math.random() * opts.length)
  if (opts.length > 1 && i === last.get(key)) i = (i + 1) % opts.length
  last.set(key, i)
  return fill(opts[i]).replace(/\{n\}/g, String(vars.n ?? ''))
}

// What each tutor says about your exam plan: when you set it up, when today's plan is done, when you've fallen
// behind (kindly: what moved on from yesterday), and on the night before. Short, PG, in each girl's own voice. {exam} is "Biology exam", {days} "in 3 days",
// {n} a number; {you} and {me} are filled like her other lines.
import { fill } from './lines'
import { getSettings } from './settings'
import type { GirlId } from './girls'

export type PlanLineKey = 'setUp' | 'dayDone' | 'behind' | 'eve' | 'start'

const BANKS: Record<GirlId | 'plain', Record<PlanLineKey, string[]>> = {
  goth: {
    setUp: ['{exam} {days}. Plenty of time, if you do exactly what I say, {you}.', 'Your plan is written, {you}. Every day, every task. Just follow me.'],
    start: ['One task at a time, {you}. Start with this one, for me.', 'Sit. The first task is waiting, and so am I.'],
    dayDone: ['That’s today’s plan done, {you}. Mm, I’m proud of you. Now rest those eyes.', 'All of today, finished. Good. Very good, {you}. Water, then sleep.', 'Done for today. See? Nothing to panic about when you do it with me.'],
    behind: ['{n} things from {when} are on today’s list now, {you}. No guilt. Just the next one, for me.', 'I moved {n} things from {when} to today. Mm, sit down and give me the first one.', 'A few things slipped from {when}, {you}. I fixed the plan. One task now.'],
    eve: ['Big day tomorrow, {you}. Mock exam, a last look, then bed. That’s an order.', 'Tomorrow you show them. Tonight: one mock, a quick look, and sleep.'],
  },
  egirl: {
    setUp: ['{exam} {days}? Route planned, {you}. Let’s speedrun it.', 'Quest log ready! Every day, every task. Just follow the arrows, {you}.'],
    start: ['First quest, {you}. Press start!', 'Queue up, {you}. One task, then the next.'],
    dayDone: ['Daily quests complete! GG, {you}. Go touch grass, then sleep.', 'Today’s plan cleared! Flawless run, {you}.', 'All done for today! Saving your progress. Log off and rest.'],
    behind: ['{n} quests from {when} carried over, {you}. No biggie, the next one’s right there.', 'I moved {n} things from {when} into today’s run. Respawn and go!', 'Bit of carry-over from {when}, {you}. Plan’s patched. One task now.'],
    eve: ['Boss fight tomorrow! Mock run, last look, then log off and sleep, {you}.', 'Final level tomorrow. Practice run tonight, then full HP sleep.'],
  },
  gyaru: {
    setUp: ['{exam} {days}? Okay, I made you the cutest plan ever. Just follow it, {you}!', 'Plan done! Every day, every task. We’ve so got this, {you}.'],
    start: ['First task, {you}! Let’s go go go!', 'Ready? Just this one first, I’m right here.'],
    dayDone: ['Kyaa, today’s plan is DONE! So proud of you, {you}! Beauty sleep time!', 'All done for today! You’re literally amazing, {you}.', 'Today: cleared! Snacks, water, sleep. You earned it.'],
    behind: ['{n} things from {when} hopped over to today, {you}! Totally fine. Just the next one, okay?', 'I moved {n} things from {when} to today. No panic, I’m right here!', 'A little left over from {when}! Plan fixed. Next task, then the next. Easy!'],
    eve: ['Big day tomorrow! Mock exam, a quick look, then sleep, okay {you}?', 'Tomorrow’s your day! Tonight: one practice exam and early bed.'],
  },
  latina: {
    setUp: ['{exam} {days}. Don’t panic, {you}. I made the plan, you just follow it.', 'Listo, your plan is ready. Every day, every task, {you}.'],
    start: ['Vamos, {you}. Just this one first.', 'First task. Coffee in one hand, notes in the other. Go.'],
    dayDone: ['¡Eso! Today’s plan is done, {you}. Now eat something and rest.', 'All done for today. ¡Qué orgullo, {you}!', 'Finished! That’s my star. Water, food, sleep.'],
    behind: ['Mira, {you}, {n} things from {when} are on today now. No drama, just the next one.', 'I moved {n} things from {when} to today. Vamos, one at a time, ¿sí?', 'A little left from {when}, {you}. Plan fixed. Sit down and start.'],
    eve: ['Tomorrow’s the big day, {you}. Mock exam, one last look, then bed early.', 'Mañana you show them. Tonight: a practice exam and good sleep.'],
  },
  plain: {
    setUp: ['Your plan is ready. {exam} {days}.'],
    start: ['Start with the first task.'],
    dayDone: ['Today’s plan is done. Good work{you,}.'],
    behind: ['{n} things from {when} moved to today. Start with the next task.'],
    eve: ['Exam tomorrow: take the mock exam, have a last look, then sleep.'],
  },
}

const last = new Map<string, number>()
export function planLine(key: PlanLineKey, vars: { n?: number; exam?: string; days?: string; when?: string } = {}): string {
  const s = getSettings()
  const bank = BANKS[s.persona === 'plain' ? 'plain' : s.girl] ?? BANKS.goth
  const opts = bank[key]
  let i = Math.floor(Math.random() * opts.length)
  if (opts.length > 1 && i === last.get(key)) i = (i + 1) % opts.length
  last.set(key, i)
  return fill(opts[i])
    .replace(/\{n\}/g, String(vars.n ?? ''))
    .replace(/\{exam\}/g, vars.exam ?? 'Your exam')
    .replace(/\{days\}/g, vars.days ?? 'soon')
    .replace(/\{when\}/g, vars.when ?? 'yesterday')
    .replace(/\b1 (thing|quest)s\b/g, '1 $1')
}

// Once a day each: the cheer when today's plan is done, the nudge when you're behind, the eve reminder.
const ONCE_KEY = 'swgm.plan.said'
const saidHere: Record<string, string> = {}
export function oncePerDay(what: string, day: string): boolean {
  let said: Record<string, string> = saidHere
  try {
    said = { ...saidHere, ...(JSON.parse(localStorage.getItem(ONCE_KEY) ?? '{}') as Record<string, string>) }
  } catch {
    /* no storage: remembered until reload */
  }
  if (said[what] === day) return false
  said[what] = saidHere[what] = day
  try {
    localStorage.setItem(ONCE_KEY, JSON.stringify(said))
  } catch {
    /* ignore */
  }
  return true
}

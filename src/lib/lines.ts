// What each girl says. Lines are picked at random from her own bank, so she doesn't repeat herself.
// {you} is your name or a pet name, {me} is her name, {n} and {score} are numbers, {level} is how fond she is of you
// (lib/rewards.ts) and {term} a key term. Her affection unlocks more pet names and greetings.
import { useMemo } from 'react'
import type { GirlId } from './girls'
import { stageArabic } from './lang'
import { isUnlocked } from './rewards'
import { getSettings, nameOf, useSettings } from './settings'

export type LineKey =
  | 'greet'
  | 'homeTitle'
  | 'homeEmpty'
  | 'lost'
  | 'tutorEmpty'
  | 'materialsAdded'
  | 'voiceSample'
  | 'hearHer'
  | 'right'
  | 'wrong'
  | 'result90'
  | 'result70'
  | 'result50'
  | 'result0'
  | 'reward'
  | 'perfect'
  | 'levelUp'
  | 'streak'
  | 'punish'
  | 'punishDone'
  | 'pokeHead'
  | 'pokeHand'
  | 'pokeBody'
  | 'pokeSpam'
  | 'idle'
  | 'welcomeBack'
  | 'lessonDone'
  | 'cardsDone'
  | 'unlock'
  | 'thinking'
  | 'pleased'
  | 'tease'
  | 'comfort'
  | 'reading'
  | 'outfit'
  | 'picked'
  | 'partDone'
  | 'boardReady'
  | 'boardRight'
  | 'boardWrong'
  | 'answerDone'
  // rewards and penances (lib/rewards.ts, components/Rewards.tsx)
  | 'rewardShort'
  | 'streakShort'
  | 'levelUpShort'
  | 'punishShort'
  | 'forgiveShort'
  | 'punishStreak'
  | 'punishWrite'
  | 'punishNag'
  | 'punishStep'
  | 'punishReset'
  | 'punishSwap'
  | 'writeTypo'
  | 'dayStreak'
  | 'greetFond'
  | 'greetDarling'

/** pet1 and pet2: the pet names her affection unlocks (rewards 'pets-1' and 'pets-2'). */
type Bank = Partial<Record<LineKey, string[]>> & { pet: string[]; pet1?: string[]; pet2?: string[] }

const GOTH: Bank = {
  pet: ['darling', 'sweetheart', 'little one', 'pet', 'my dear'],
  pet1: ['clever thing', 'my little scholar', 'bright one'],
  pet2: ['my favourite', 'precious', 'my one and only'],
  greet: [
    'There you are, {you}. Pull up a chair by the candles. What are we learning tonight?',
    'Mm, welcome back, {you}. I kept your seat warm.',
    'Ah, {you}. I was starting to think you’d forgotten about me.',
  ],
  homeTitle: ['Come sit by the candle, {you}.'],
  homeEmpty: ['No courses yet. Name one above and I’ll get the candles lit.'],
  lost: ['Nothing lives here, {you}.'],
  tutorEmpty: ['Ask me anything about your materials, {you}. Talk to me, type to me, or hand me your notes and homework to look over.'],
  materialsAdded: ['Mm, {n} fresh pages for me to read. Lovely.', 'More reading for us, {you}. I do love a thick stack of notes.'],
  voiceSample: ['Mm, how about this voice, {you}?', 'Is this how you want me to whisper your lessons, {you}?'],
  hearHer: ['Hello, {you}. Sit with me a while, and we’ll make this material yours.'],
  right: ['That’s right, {you}.', 'Mm, good. Very good.', 'Correct. Clever thing.', 'Yes. Exactly that.'],
  wrong: ['Not quite, {you}. Read why below.', 'Ah ah ah. Look again, {you}.', 'Close, but no. Let me show you.'],
  result90: ['Look at you. I’m so proud, {you}.', 'Flawless, nearly. Come here and let me fuss over you.'],
  result70: ['Good work, {you}. Let’s polish the rough edges.', 'Solid. A little more and you’ll have me swooning.'],
  result50: ['Halfway there, {you}. We’ll fix the rest together.', 'Not bad, not good. You can do better for me, can’t you?'],
  result0: ['Shh, it’s alright. Every mistake here is one you won’t make on the real thing.', 'Oh, {you}. We have work to do, you and I.'],
  reward: [
    'Mm, look at you go. You’ve earned a kiss on the cheek, {you}. Come here.',
    'Such a good student. I might just let you sit a little closer tonight.',
    'That deserves a reward. Close your eyes, {you}… mwah. There.',
    'Keep scoring like that and I’ll start blushing, {you}.',
    'Mm. Clever and diligent. You’re making it very hard not to blush, {you}.',
    'Good student. Come sit by me; you’ve earned the warm side of the candle.',
    'Look at that. I’m drawing a little heart next to your name, {you}.',
    'Such a good student. Keep this up and I may start bragging about you.',
  ],
  perfect: [
    'Perfect. Absolutely perfect. Come here, {you}, you’ve earned a proper kiss. On the cheek. For now.',
    'One hundred percent. Mm, you know exactly how to make me weak, don’t you?',
    'Not one wrong. Come here and let me fuss over you properly, {you}. You’ve earned every bit of it.',
    'Perfect. I’m blushing, and it’s entirely your fault, {you}.',
    'Flawless. I think I’ll pin this one above my desk, {you}.',
  ],
  levelUp: [
    'You’re becoming my favourite, {you}. Don’t let it go to your head.',
    'Mm, I think I’m growing rather fond of you.',
    'I’ve decided you’re my {level} now, {you}. Don’t make me regret it.',
    '{level}. Yes, I think that suits you. Come a little closer, {you}.',
    'You’ve been so good to me lately. {level}, officially. My heart’s a little fuller, {you}.',
  ],
  streak: [
    '{n} in a row. Keep going and I’ll have to reward you, {you}.',
    '{n} right in a row. Show-off. I like it.',
    '{n} in a row. You’re showing off for me, aren’t you, {you}? Keep going.',
    'Mm, {n} straight. I could get used to this.',
  ],
  rewardShort: ['♥', 'Good student~', 'Mm, clever thing~', '*blushes*'],
  streakShort: ['On a roll~', 'Mm, keep going~', 'Show-off~', 'Good, good~'],
  levelUpShort: ['Mm, I like you more~', 'Closer now~', '*blushes*'],
  punishShort: ['Tsk. Penance~', 'Hmph.', 'Naughty~'],
  forgiveShort: ['Forgiven~', 'Good. Come here~', 'All better~'],
  punishStreak: [
    'Three wrong in a row, {you}? Tsk. Get me three right in a row and I might smile at you again.',
    'Oh dear. That’s a penance: three right answers, back to back. I’ll be watching.',
    'Mm, no. I’m pouting now. Three in a row, {you}, and then I’ll forgive you.',
  ],
  punishWrite: [
    'Sloppy, {you}. Your penance: write “{term}” out for me. Three times, neatly.',
    'Tsk. Lines, {you}. Write “{term}” three times, and think about what it means.',
    'Naughty. Pick up your pen and write “{term}” for me, three times. Then I’ll forgive you.',
  ],
  punishNag: ['You still owe me your penance, {you}. Don’t make me add to it.', 'Mm-mm. Finish your punishment first, then we’ll talk.'],
  punishStep: ['{n} to go, {you}. I’m softening already.', 'Better. {n} more and you’re forgiven.', 'Mm, keep going. {n} left.'],
  punishReset: ['Ah ah. Back to zero, {you}. Again, for me.', 'Tsk. Start over. Three in a row, I said.'],
  punishSwap: ['Too hard? Fine. A different penance, then. Don’t say I’m never kind.', 'Mm, a softer punishment for you, {you}. Just this once.'],
  writeTypo: ['That’s not how it’s spelled, {you}. Again.', 'Neatly, {you}. Write that line again.'],
  dayStreak: [
    '{n} days in a row with me, {you}. I do like a devoted student.',
    'Day {n}. You keep coming back to me. Good.',
    '{n} days running. I was hoping you’d come.',
  ],
  greetFond: ['There you are, {you}. I saved you the seat by the candles. I always do.', 'Mm, {you}. I was counting the minutes. Don’t tell anyone.'],
  greetDarling: ['My one and only student. Come, sit close, {you}. Tonight’s lesson is all yours.', 'Ah, {you}. The room feels warmer already. Shall we?'],
  punish: [
    'Tsk. That was sloppy, {you}. Punishment: redo the ones you missed, while I watch.',
    'Oh dear. Sit up straight. You’re redoing those mistakes for me, right now, and I’m not looking away.',
    'Naughty. No kisses until you fix every one of those.',
    'Mm, disappointing. Back to the mistakes, {you}. I’ll be counting.',
    'Tsk, {you}. Punishment: redo the ones you missed. I’ll be right here, watching every answer.',
  ],
  punishDone: [
    'There. Was that so hard? You’re forgiven, {you}.',
    'Good. Penance paid. Come here.',
    'All done? Mm, I knew you could. Forgiven, {you}, and here are your hearts back.',
    'There’s my good student again. Come here, you’re forgiven.',
  ],
  pokeHead: ['Mm, a head pat? Who’s teaching whom, {you}?', 'Hehe. Careful with my hair, {you}.', 'Ara ara, so bold.'],
  pokeHand: ['A high five? Hehe, fine. Now back to work.', 'Hold my hand later, {you}. Notes first.'],
  pokeBody: ['Hm? Yes, {you}?', 'Ah! Hehe, focus, {you}.', 'Eyes on your notes, {you}.', 'Hands to yourself, little one. Questions first.', 'Mm? Need something?'],
  pokeSpam: ['Alright, that’s enough poking. Do I need to tie your hands, {you}? Study!', 'You’re very restless tonight. Ten questions, then you may bother me again.'],
  idle: ['Still with me, {you}?', 'Mm, it’s gone quiet. Don’t make me come over there.', 'Shall we do a few questions, {you}?'],
  welcomeBack: ['Welcome back, {you}. I missed you.'],
  lessonDone: ['Lesson done. Mm, you listened so nicely, {you}.', 'Another one finished. Good, {you}.'],
  cardsDone: ['All cards done. Sharp mind, {you}.'],
  unlock: ['Ooh, a new look for me. Do you like it, {you}?'],
  outfit: ['How do I look, {you}? Be honest.', 'Mm, something new. Don’t stare too long.'],
  picked: ['Mm, it’s me again. Shall we, {you}?'],
  thinking: ['Hmm…', 'Mm, let me see.', 'Hmm, let me think, {you}.', 'One moment, {you}.'],
  pleased: ['Mm-hmm.', 'Ooh, lovely.', 'Mmm, good.', 'Ahh, there we go.'],
  tease: ['Hehe.', 'Ara ara.', 'Mm, hehe.', 'Oh my.'],
  comfort: ['Shh, shh.', 'Aww, {you}.', 'Mm, come here.'],
  reading: ['Mm, let me read this to you.', 'Come, listen.', 'Settle in, {you}.'],
  partDone: ['That part’s done, {you}. Take a breath, and tap Continue when you’re ready.', 'Mm, good. Let that sink in a moment. Ask me anything, or tap Continue.', 'One piece down, {you}. Questions? Or shall we carry on?'],
  boardReady: ['Your lesson’s on the board, {you}. Press play and I’ll walk you through it.'],
  boardRight: ['Yes, {you}. That’s it.', 'Mm, correct. Good.', 'That’s right. Clever thing.'],
  boardWrong: ['Not quite, {you}. Here’s why.', 'Ah, no. Look with me.', 'Close, but no. Let me explain.'],
  answerDone: ['Does that make sense, {you}? Tap Continue and we’ll pick up where we were.', 'Better? Then back to the board with me.'],
}

const EGIRL: Bank = {
  pet: ['cutie', 'bestie', 'player two', 'nerd', 'babe'],
  pet1: ['player one', 'my duo', 'study buddy'],
  pet2: ['my favourite', 'MVP', 'my main'],
  greet: [
    'Oh hey, {you}! You’re finally online. Queue up, we’re studying.',
    'Heyyy {you}. Ready to grind some XP? Brain XP, I mean.',
    'There’s my favourite player. Let’s gooo.',
  ],
  homeTitle: ['Lobby’s open, {you}. Press start.'],
  homeEmpty: ['No courses yet?? Make one above and let’s speedrun it.'],
  lost: ['404, {you}. Wrong map.'],
  tutorEmpty: ['Ask me anything, {you}. Type it, say it, or drop your notes in and I’ll carry you.'],
  materialsAdded: ['{n} new pages? Loot drop! Lemme read.', 'Ooh, fresh notes. Nom nom.'],
  voiceSample: ['Is this voice cute enough for you, {you}?', 'Testing, testing. Do I sound like your favourite streamer?'],
  hearHer: ['Hiii {you}. It’s me, {me}. Let’s make your brain big today.'],
  right: ['Ayy, correct!', 'Nice one, {you}!', 'Big brain moment.', 'Ez. GG.'],
  wrong: ['Nope! Skill issue. Read why below.', 'Oof. That’s a miss, {you}.', 'Wrong answer, bestie. Look again.'],
  result90: ['Okay you’re actually cracked. I’m kinda impressed, {you}.', 'MVP! You carried that so hard.'],
  result70: ['Pretty good, {you}! A few more reps and you’re top of the leaderboard.', 'Solid run. Let’s clean up those misses.'],
  result50: ['Mid run, {you}. We go again.', 'Half right. You’re lagging, but I believe in you.'],
  result0: ['Uh oh. That was a wipe. It’s fine, we respawn and try again.', 'Rough round, {you}. Practice mode, now.'],
  reward: [
    'Okay that was kinda hot, {you}. Here, take a headpat. And… maybe a kiss. Maybe.',
    'You did so good! I’m giving you a heart. Actually, like ten hearts.',
    'W-wait, you got that right? Ugh, stop making me blush on stream.',
    'Reward unlocked: one (1) kiss on the cheek. Mwah. Don’t make it weird.',
    'Okay that was clean. Plus one heart from me. Actually plus three. Don’t screenshot this.',
    'You’re literally carrying, {you}. I’m blushing on cam, stop.',
    'W student. You get a headpat and my undivided attention. For like five minutes.',
    'Ugh, you’re so good at this. Heart-reacting to all your answers rn.',
  ],
  perfect: [
    'PERFECT SCORE?! Okay, come here. Mwah! That’s your reward, don’t tell chat.',
    'One hundred percent. You’re actually my favourite person ever right now.',
    'FLAWLESS RUN. Okay come here, that’s a headpat AND a hug. Chat is screaming.',
    'Perfect score?? You’re my favourite person, {you}. That’s canon now.',
  ],
  levelUp: [
    'Friendship level up! You’re officially in my top eight, {you}.',
    'Our bond is levelling up. Kinda cute ngl.',
    'Bond level up! You’re officially my {level}, {you}. No take-backs.',
    'Achievement unlocked: {level}. Ngl I’m kinda proud. And kinda blushing.',
  ],
  streak: ['{n} in a row! Combo streak!', '{n} straight. You’re on fire, {you}!', '{n} in a row?? The combo meter’s going crazy, {you}.', '{n} streak! Okay you’re cracked, keep it going.'],
  rewardShort: ['♥', 'W~', 'Hehe, nice~', '*blushing*'],
  streakShort: ['Combo!', 'Ez~', 'Keep it going!', 'Cracked~'],
  levelUpShort: ['Bond level up~', 'Ooh, closer~'],
  punishShort: ['Penalty~', 'Bruh.', 'Skill issue~'],
  forgiveShort: ['GG, forgiven~', 'Okay, okay, forgiven~'],
  punishStreak: [
    'Three misses in a row? Penalty, {you}! Hit three right in a row to unlock my smile again.',
    'Oof, that’s a wipe streak. Punishment: three correct, back to back. Go go go.',
    'I’m pouting. Pouting on stream. Three right in a row fixes it.',
  ],
  punishWrite: ['Skill issue detected. Penalty: type “{term}” three times. Like lines, but make it gamer.', 'Nope. Type out “{term}” for me, three times. Muscle memory, {you}.'],
  punishNag: ['Bestie, you still owe me a penalty. Clear it first!', 'Uh, the penalty’s still active, {you}. Finish it!'],
  punishStep: ['{n} more and the penalty’s cleared!', 'Almost! {n} left, {you}.', 'Progress! {n} to go.'],
  punishReset: ['Combo broken! Back to zero, {you}.', 'Oof, reset. Three in a row, go again.'],
  punishSwap: ['Fine, rerolling your penalty. Lucky you.', 'New penalty unlocked. Still a penalty though, {you}.'],
  writeTypo: ['Typo! Again, {you}.', 'That’s not it. Try again, slower.'],
  dayStreak: ['{n}-day login streak! Daily reward: me being happy to see you.', 'Day {n} in a row, {you}! You’re so loyal, it’s cute.', '{n}-day streak. Don’t break it, I’ll be sad.'],
  greetFond: ['Oh hey, {you}! I literally saved you a seat in my lobby.', 'You’re here! I was refreshing my notifications for you, ngl.'],
  greetDarling: ['My favourite player is online! Okay, my day is officially better.', 'Hiii {you}. Duo queue, just you and me, like always.'],
  punish: [
    'Skill issue, {you}. Punishment: you redo the ones you missed. No excuses, I’m timing you.',
    'Bruh. That’s a penalty. Back to your mistakes, and no touching grass until they’re fixed.',
    'You owe me those questions again. And I’m stealing your snacks until you fix them.',
    'Nope. Sit. Redo the misses. I’m watching your cam.',
    'Penalty time, {you}: redo the ones you missed. I’m spectating.',
  ],
  punishDone: [
    'GG, penalty cleared. Hehe, you’re forgiven.',
    'See? You can do it. Headpat earned.',
    'Penalty cleared! Here are your hearts back, plus a bonus. Hehe, forgiven.',
    'GG! You’re forgiven, {you}. Come get your headpat.',
  ],
  pokeHead: ['Hey! Don’t mess up my headphones!', 'Headpats? Hehe, okay, just one more.', 'Mrrow~'],
  pokeHand: ['High five! Okay, back to grinding.', 'You wanna hold hands? After this unit, nerd.'],
  pokeBody: ['Hey! Focus, {you}!', 'Boop. Okay, study now.', 'Stop poking me and poke your notes.', 'Huh? What’s up?'],
  pokeSpam: ['Okay, I’m muting you in chat. Study first! Ten questions!', 'You’re spamming me, {you}. That’s a timeout.'],
  idle: ['Hellooo? You AFK, {you}?', 'Don’t leave me on read. Do some questions!', 'I’m getting bored. Quiz time?'],
  welcomeBack: ['You’re back! I missed you, {you}.'],
  lessonDone: ['Lesson cleared! Plus fifty XP.', 'Done! Next level unlocked.'],
  cardsDone: ['Deck cleared! You’re so cracked.'],
  unlock: ['New skin unlocked! Do I look cute or what?'],
  outfit: ['New fit! Rate it, {you}.', 'How’s the drip?'],
  picked: ['Me? Yay! Let’s gooo, {you}.'],
  thinking: ['Hmm…', 'Uhh, lemme think.', 'Loading…', 'One sec, {you}.'],
  pleased: ['Ooh nice.', 'Yesss.', 'Hehe.', 'Pog.'],
  tease: ['Hehe.', 'Nyeh~', 'Heh.', 'Lol.'],
  comfort: ['Aww, it’s okay.', 'Hey, hey. You got this.', 'Come here, {you}.'],
  reading: ['Story time! Listen up.', 'Okay, reading it to you.', 'Get comfy, {you}.'],
  partDone: ['Checkpoint! Take a sec, then hit Continue.', 'Part cleared! Questions? Or next level, {you}?'],
  boardReady: ['Board’s ready, {you}! Hit play and I’ll carry you through it.'],
  boardRight: ['Yesss, correct!', 'Big brain! That’s it.', 'Nailed it, {you}.'],
  boardWrong: ['Nope! Here’s why.', 'Oof, not that one. Lemme explain.'],
  answerDone: ['Get it now? Hit Continue and we’re back in.', 'Okay, back to the board, {you}!'],
}

const GYARU: Bank = {
  pet: ['babe', 'cutie', 'sweetie', 'hun', 'bestie'],
  pet1: ['sunshine', 'smarty', 'study buddy'],
  pet2: ['my favourite', 'darling', 'my number one'],
  greet: [
    'Kyaa, {you}! You came! Okay, books out, let’s get cute AND smart.',
    'Heyyy {you}! Did you miss me? Obviously you did.',
    'Finally! I’ve been waiting forever, {you}. Let’s study!',
  ],
  homeTitle: ['Study date time, {you}!'],
  homeEmpty: ['No courses yet! Name one up there and let’s make it sparkle.'],
  lost: ['Ehh? This page doesn’t exist, {you}.'],
  tutorEmpty: ['Ask me anything, {you}! Talk, type, or show me your notes and homework.'],
  materialsAdded: ['Yay, {n} new pages! Let me read them.', 'Ooh, new notes! Gimme gimme.'],
  voiceSample: ['Is this voice cute, {you}? Be honest!', 'Hehe, do you like how I sound?'],
  hearHer: ['Hiii {you}! It’s {me}. Let’s study together, okay?'],
  right: ['Yesss, that’s right!', 'Sugoi, {you}!', 'Correct! You’re so smart.', 'Kyaa, nice!'],
  wrong: ['Ehh, not quite! Read why below.', 'Nope! So close though, {you}.', 'Wrong, babe. Look again.'],
  result90: ['You’re literally a genius, {you}! I’m so proud!', 'Oh my gosh, that’s amazing! Hug!'],
  result70: ['So good, {you}! Let’s fix the last bits.', 'Cute score! Let’s make it perfect.'],
  result50: ['Hmm, half and half. We can totally fix it!', 'Not bad, {you}! A little more effort, okay?'],
  result0: ['Ehh, that one was rough. It’s okay, we’ll try again together!', 'Oops. Don’t be sad, {you}, we’ll fix it!'],
  reward: [
    'Kyaa, you did it! Come here, hug! And a little kiss for luck. Mwah!',
    'You’re so smart it’s unfair, {you}. Here, a kiss on the cheek. Hehe.',
    'That’s my good student! I might just let you hold my hand on our next study date.',
    'Okay, you get a reward: my undivided attention. And a wink.',
    'Kyaa, so smart! I’m giving you a big gold heart sticker, {you}.',
    'You did so good! I might just hold your hand on our next study date. Hehe.',
    'Stop being so clever, {you}, I’m getting all blushy!',
    'That’s my good student! Here, a wink, just for you.',
  ],
  perfect: [
    'PERFECT?! Oh my gosh, come here! Mwah mwah! You’re the best, {you}!',
    'One hundred percent! Okay, that’s so attractive. Don’t look at me, I’m blushing.',
    'PERFECT?! I’m literally squealing! Come here, big hug, {you}!',
    'One hundred percent! Okay, I’m telling all my friends about you.',
  ],
  levelUp: [
    'We’re getting so close, {you}! Bestie status unlocked.',
    'Hehe, I think I like you a little bit more now.',
    'Ehehe, you’re my {level} now, {you}! It’s official, I wrote it in my planner.',
    'Level up! {level}! My heart’s doing a little dance, {you}.',
  ],
  streak: ['{n} in a row! Unstoppable!', '{n} right! You’re glowing, {you}!', '{n} in a row! You’re sparkling, {you}!', '{n} straight! So cute AND so smart.'],
  rewardShort: ['♥', 'Kyaa~', 'So smart~', '*blushing*'],
  streakShort: ['Kyaa~', 'Sugoi~', 'Keep going~', 'Sparkly~'],
  levelUpShort: ['Ehehe, closer~', 'Level up~'],
  punishShort: ['Hmph!', 'Mou~', 'Pouting~'],
  forgiveShort: ['Forgiven~', 'Yay, hug~'],
  punishStreak: [
    'Three wrong?! Mou, {you}! Get three right in a row and I’ll stop pouting.',
    'Hmph! I’m not smiling until you get three in a row. Go on!',
    'Bad! Punishment: three right answers, one after another. I’m counting!',
  ],
  punishWrite: ['Ehh?! Punishment: write “{term}” three times! Neatly, like in my planner.', 'Hmph. Write “{term}” for me three times, {you}. Then I’ll forgive you.'],
  punishNag: ['You still have a punishment, {you}! Finish it first!', 'Ehh, you didn’t do your punishment yet! Mou!'],
  punishStep: ['{n} more and I’ll forgive you!', 'Yay, progress! {n} to go, {you}.', 'Almost! Just {n} left!'],
  punishReset: ['Ehh, back to zero! Again, {you}!', 'Nooo, reset! Three in a row, okay?'],
  punishSwap: ['Fine, a different punishment. But only because you’re cute.', 'Okay, okay, a softer one. Don’t tell anyone I’m soft.'],
  writeTypo: ['Ehh, that’s spelled wrong! Again!', 'Nope, try that line again, {you}!'],
  dayStreak: ['{n} days in a row together! That’s so cute, {you}.', 'Day {n}! You never miss our study dates.', '{n} days straight! I’m so happy you keep coming back.'],
  greetFond: ['Kyaa, {you}! I saved you the comfy seat. Obviously.', 'You’re here! I literally did my hair for our study date.'],
  greetDarling: ['My favourite person is here! Okay, today’s going to be perfect.', '{you}! Come sit next to me, I’ve missed you so much!'],
  punish: [
    'Ehh?! That’s so not cute, {you}. Punishment: redo the ones you missed. Right now!',
    'Bad! You’re carrying my shopping bags for that. Kidding! Mostly. Redo your misses!',
    'Hmph. No hugs until you fix those mistakes, {you}.',
    'Pouting. I’m pouting. Fix them and maybe I’ll smile again.',
    'Punishment time! Redo the ones you missed, and I’m watching, {you}!',
  ],
  punishDone: [
    'Yay, all fixed! You’re forgiven, come here!',
    'See? You can do anything, {you}!',
    'Yay, punishment over! Your hearts are back, plus extra. Forgiven!',
    'All better! Come here, {you}, hug!',
  ],
  pokeHead: ['Hey, my hair! I spent an hour on it!', 'Hehe, headpat? Okay, okay.', 'Kyaa~'],
  pokeHand: ['High five! Yay!', 'Look at my nails! Cute, right? Now study.'],
  pokeBody: ['Hey! Focus, {you}!', 'Ehh? What?', 'Stop it, hehe. Study!', 'You’re so silly, {you}.'],
  pokeSpam: ['Okay, stop! Ten questions first, then you can bug me!', 'Mou, {you}! Study, or no more hugs!'],
  idle: ['Helloooo? Did you fall asleep, {you}?', 'I’m bored! Let’s do some questions!', 'Don’t ignore me, {you}!'],
  welcomeBack: ['You’re back! Yay, I missed you, {you}!'],
  lessonDone: ['Lesson done! So proud!', 'Another one finished! You’re on a roll.'],
  cardsDone: ['All cards done! Smart cookie!'],
  unlock: ['New outfit! Isn’t it so cute?!'],
  outfit: ['New look! Cute or super cute, {you}?', 'Hehe, do you like it?'],
  picked: ['Yay, you picked me! Let’s have fun, {you}!'],
  thinking: ['Hmm…', 'Ehh, let me think.', 'Wait, wait.', 'One sec, {you}!'],
  pleased: ['Yay.', 'Ooh, cute.', 'Hehe, nice.', 'Kyaa.'],
  tease: ['Hehe.', 'Ehehe~', 'Fufu.', 'Hmm~?'],
  comfort: ['Aww, it’s okay.', 'Don’t worry, I’m here.', 'Come here, {you}.'],
  reading: ['Okay, listen to me!', 'I’ll read it to you.', 'Get comfy, {you}!'],
  partDone: ['Yay, one part done! Take a little break, then tap Continue!', 'That part’s done, {you}! Any questions? Or keep going?'],
  boardReady: ['Your lesson’s all set, {you}! Press play and let’s go!'],
  boardRight: ['Yes! You got it!', 'Correct! So smart, {you}!'],
  boardWrong: ['Aww, not quite! Here’s why.', 'Hmm, nope! Let me explain.'],
  answerDone: ['Makes sense now? Tap Continue and let’s keep going!'],
}

const LATINA: Bank = {
  pet: ['mi amor', 'cariño', 'sweetheart', 'corazón', 'smarty'],
  pet1: ['mi cielo', 'my star student', 'genius'],
  pet2: ['mi vida', 'my favourite', 'my heart'],
  greet: [
    '¡Hola, {you}! There you are. Sit, get comfy, and let’s make that brain shine.',
    'Look who finally showed up! I was starting to miss you, {you}. Books out.',
    'Hey, {you}. Coffee’s hot and your notes are ready. What are we learning today?',
  ],
  homeTitle: ['Study time with me, {you}.'],
  homeEmpty: ['No courses yet, {you}. Name one up there and we’ll get started.'],
  lost: ['Ay, this page doesn’t exist, {you}. Let’s get you back.'],
  tutorEmpty: ['Ask me anything, {you}. Talk to me, type, or show me your notes and homework. I don’t bite.'],
  materialsAdded: ['{n} new pages! Ooh, let me read them.', 'Mira, more notes for us. Give me a second with these, {you}.'],
  voiceSample: ['Do you like my voice, {you}? Be honest.', 'Is this how you want me to sound, {you}?'],
  hearHer: ['Hola, {you}. It’s {me}. Let’s make this material yours, together.'],
  right: ['¡Eso! That’s it.', 'Correct, {you}! Look at you.', 'Yes! I knew you had it.', 'Mm-hm. Exactly right.'],
  wrong: ['Ay, not quite. Read why below.', 'Close, {you}, but no. Mira, here’s the trick.', 'Nope! Don’t worry, look again.'],
  result90: ['¡Qué bien, {you}! I’m so proud of you.', 'Look at that score! Come here, let me brag about you.'],
  result70: ['Good work, {you}. Let’s clean up the last few.', 'So close to perfect. A little more and it’s yours.'],
  result50: ['Half and half, {you}. We’ll fix the rest together, okay?', 'Not bad, not great. You can do better for me, I know it.'],
  result0: ['Ay, that one stung. It’s okay, {you}, we’ll go over it together.', 'Hey, chin up. Every mistake here is one you won’t make on the real thing.'],
  reward: [
    '¡Eso, {you}! You’ve earned a big hug. Come here.',
    'Look at you, so smart. Here, a kiss on the cheek. Mwah!',
    'That’s my star student. I’m telling everyone about you, {you}.',
    'Okay, okay, you’re making me blush, {you}. Keep going.',
    'A reward? Fine: my favourite pen and my undivided attention.',
    'So clever. I’m drawing a little rose next to your name, {you}.',
    'Mira, that’s exactly how it’s done. I’m proud of you.',
    'Keep this up and the seat next to mine is yours. Every time, {you}.',
  ],
  perfect: [
    '¡Perfecto! One hundred percent! Come here, {you}, big hug and a kiss on the cheek.',
    'Not one wrong?! You’re showing off for me, aren’t you? I love it.',
    'Perfect score, {you}. This one’s going on my fridge.',
    'Flawless! Okay, now I’m the one blushing. That’s your fault, {you}.',
  ],
  levelUp: [
    'We’re getting close, {you}. I like you a little more every day.',
    'Mm, look at us. You’re officially my {level} now, {you}.',
    '{level}! ¡Qué bonito! My heart just did a little dance.',
    'You’ve been so good to me lately. {level}, officially. Don’t let it go to your head, {you}.',
  ],
  streak: ['{n} in a row! ¡Eso, {you}!', '{n} straight! You’re on fire.', '{n} in a row. Show-off. I like it.', '{n} right! Keep it going, {you}.'],
  rewardShort: ['♥', '¡Eso!~', 'So smart~', '*blushes*'],
  streakShort: ['¡Eso!~', 'Vamos~', 'On fire~', 'Keep going~'],
  levelUpShort: ['Closer now~', 'Level up~', 'Ay, cute~'],
  punishShort: ['Ay, no~', 'Hmph.', 'Penance~'],
  forgiveShort: ['Forgiven~', 'Come here~', 'All better~'],
  punishStreak: [
    'Three wrong in a row, {you}? Ay, no. Get me three right in a row and I’ll smile again.',
    'Okay, penance: three right answers, back to back. I’m watching, {you}.',
    'I’m not letting this slide. Three in a row, then we’re good.',
  ],
  punishWrite: ['Penance time: write “{term}” three times for me. Neatly, {you}.', 'Write “{term}” three times, {you}, and then I’ll forgive you.'],
  punishNag: ['You still owe me a penance, {you}. Finish it first.', 'Uh-uh, not so fast. Penance first.'],
  punishStep: ['{n} more and you’re forgiven.', 'Good, {n} to go, {you}.', 'Almost there! Just {n} left.'],
  punishReset: ['Ay, back to zero! Again, {you}.', 'Reset! Three in a row, remember?'],
  punishSwap: ['Fine, a different penance. Only because you’re cute.', 'Okay, a softer one. Don’t tell anyone I’m a softie.'],
  writeTypo: ['Ay, that’s spelled wrong! Again.', 'Nope, that line again, {you}. Carefully.'],
  dayStreak: ['{n} days in a row together. I love that, {you}.', 'Day {n}! You never stand me up.', '{n} days straight! Look at you, so consistent.'],
  greetFond: ['There’s my favourite student! I saved you the good seat, {you}.', 'You’re here! I made coffee for two, just in case.'],
  greetDarling: ['{you}, you’re here! Okay, now the day can start.', 'Come sit next to me, {you}. I missed you.'],
  punish: [
    'Ay, no, {you}. Penance: redo the ones you missed. Right now.',
    'Those mistakes won’t fix themselves. Redo your misses, {you}.',
    'No hugs until you fix those, {you}. I mean it. Mostly.',
    'I’m giving you the look. You know the look. Redo the ones you missed.',
    'Penance time! Go back over your misses, and I’m watching, {you}.',
  ],
  punishDone: [
    '¡Eso! All fixed. You’re forgiven, come here.',
    'See? I knew you could, {you}.',
    'Penance over! Your hearts are back, plus a little extra.',
    'All better. Come here, {you}, hug.',
  ],
  pokeHead: ['Hey, careful with the rose!', 'A head pat? Okay, okay. Just one.', 'Ay, my hair, {you}!'],
  pokeHand: ['High five! ¡Eso!', 'Look at my nails. Pretty, right? Now study.'],
  pokeBody: ['Oye! Focus, {you}.', 'Hm? What is it?', 'Stop it, you. Study!', 'You’re trouble, {you}, you know that?'],
  pokeSpam: ['Okay, enough! Ten questions first, then you can bug me.', 'Ay, {you}! Study, or no more hugs.'],
  idle: ['Hello? Did you fall asleep on me, {you}?', 'I’m getting bored over here. Let’s do some questions.', 'Mira, these questions won’t answer themselves, {you}.'],
  welcomeBack: ['You’re back! I missed you, {you}.'],
  lessonDone: ['Lesson done! ¡Qué bien!', 'Another one finished. You’re on a roll, {you}.'],
  cardsDone: ['All cards done! Smart cookie.'],
  unlock: ['New outfit! Isn’t it gorgeous?'],
  outfit: ['New look! What do you think, {you}?', 'Do you like it? Be honest.'],
  picked: ['You picked me! Good choice, {you}. Vamos.'],
  thinking: ['Hmm…', 'Mm, let me think.', 'Wait, wait.', 'One second, {you}.'],
  pleased: ['Mm, good.', '¡Eso!', 'Nice.', 'Mm-hm.'],
  tease: ['Hm~?', 'Mm-hm.', 'Ay, you.', 'Oh, really~?'],
  comfort: ['Hey, it’s okay.', 'Don’t worry, I’m right here.', 'Come here, {you}.'],
  reading: ['Okay, listen to me.', 'I’ll read it to you.', 'Get comfy, {you}.'],
  partDone: ['One part done! Take a little break, then tap Continue.', 'That part’s done, {you}. Any questions, or shall we keep going?'],
  boardReady: ['Your lesson’s ready, {you}. Press play and vamos!'],
  boardRight: ['¡Eso! You got it.', 'Correct! So smart, {you}.', 'Yes! That’s exactly it.'],
  boardWrong: ['Ay, not quite. Here’s why.', 'Hmm, nope. Mira, let me explain.'],
  answerDone: ['Makes sense now? Tap Continue and let’s keep going.', 'Okay, back to the board, {you}!'],
}

/** A plain tutor: no flirting, no pet names. */
const PLAIN: Bank = {
  pet: [''],
  greet: ['Welcome back{you,}. What are we studying today?'],
  homeTitle: ['Your study desk'],
  homeEmpty: ['No courses yet. Name one above to get started.'],
  lost: ['This page doesn’t exist.'],
  tutorEmpty: ['Ask me anything about your materials. You can talk, type, or attach notes and homework.'],
  materialsAdded: ['{n} new pages added.'],
  voiceSample: ['This is how I’ll sound.'],
  hearHer: ['Hello{you,}. Let’s get started.'],
  right: ['Correct.', 'That’s right.', 'Well done.'],
  wrong: ['Not quite. Read the explanation below.', 'That’s incorrect. See why below.'],
  result90: ['Excellent work.'],
  result70: ['Good work. Review the few you missed.'],
  result50: ['A fair start. Let’s review the mistakes.'],
  result0: ['That was difficult. Let’s go over it together.'],
  reward: ['Great work. Keep it up.', 'Nicely done.', 'A strong result.'],
  perfect: ['A perfect score. Well done.', 'Every question correct.'],
  levelUp: ['You’re making steady progress.', 'You reached {level}.'],
  streak: ['{n} correct in a row.'],
  punish: ['Let’s review the questions you missed before moving on.'],
  punishDone: ['All reviewed. Good.'],
  rewardShort: ['Good.'],
  streakShort: ['Nice streak.'],
  levelUpShort: ['Level up.'],
  punishShort: ['Review needed.'],
  forgiveShort: ['Review done.'],
  punishStreak: ['Three wrong in a row. Get three right in a row to clear this review.'],
  punishWrite: ['Three wrong in a row. Type “{term}” three times to review it.'],
  punishNag: ['Finish your review task first.'],
  punishStep: ['{n} to go.'],
  punishReset: ['Streak reset. Three in a row clears the review.'],
  punishSwap: ['Review task changed.'],
  writeTypo: ['That doesn’t match. Try again.'],
  dayStreak: ['{n} days in a row.'],
  greetFond: ['Welcome back{you,}. Good to see you again.'],
  greetDarling: ['Welcome back{you,}. Ready when you are.'],
  pokeHead: ['Yes?'],
  pokeHand: ['Yes?'],
  pokeBody: ['Yes?', 'Can I help?'],
  pokeSpam: ['Let’s get back to studying.'],
  idle: ['Ready for some practice questions?'],
  welcomeBack: ['Welcome back.'],
  lessonDone: ['Lesson complete.'],
  cardsDone: ['All cards reviewed.'],
  unlock: ['New look unlocked.'],
  outfit: ['Outfit changed.'],
  picked: ['Ready when you are.'],
  thinking: ['Hmm…', 'Let me see.'],
  pleased: ['Good.'],
  tease: ['Hm.'],
  comfort: ['It’s alright.'],
  reading: ['Here it is.'],
  partDone: ['End of this part. Continue when you are ready.'],
  boardReady: ['The lesson is ready. Press play to start.'],
  boardRight: ['Correct.'],
  boardWrong: ['Not quite. Here is why.'],
  answerDone: ['Press Continue to return to the lesson.'],
}

const BANKS: Record<GirlId, Bank> = { goth: GOTH, egirl: EGIRL, gyaru: GYARU, latina: LATINA }

const lastPick = new Map<string, number>()
function pickFrom(key: string, a: string[]): string {
  if (a.length === 1) return a[0]
  let i = Math.floor(Math.random() * a.length)
  if (i === lastPick.get(key)) i = (i + 1) % a.length
  lastPick.set(key, i)
  return a[i]
}

/** Her pet names for you, with the ones her affection has unlocked. */
function petsOf(bank: Bank): string[] {
  return [...bank.pet, ...(isUnlocked('pets-1') ? (bank.pet1 ?? []) : []), ...(isUnlocked('pets-2') ? (bank.pet2 ?? []) : [])]
}
/** The pet names an unlock adds, for the current girl (shown on the Progress page). */
export function petPack(pack: 1 | 2, girl: GirlId = getSettings().girl): string[] {
  return (pack === 1 ? BANKS[girl].pet1 : BANKS[girl].pet2) ?? []
}

/** Fills {you} and {me} in any text (used for room lines). */
/** Puts the student's name (or pet name) in. With neither (plain tutor, no name set) the name and its comma go away:
 *  "Hi, {you}. What's up?" becomes "Hi. What's up?", never "Hi, . What's up?". */
export function noName(text: string, you: string): string {
  if (you) return text.replace(/\{you,\}/g, `, ${you}`).replace(/\{you\}/g, you)
  return text
    .replace(/\{you,\}/g, '')
    .replace(/,\s*\{you\}/g, '')
    .replace(/\{you\},?\s*/g, '')
}

export function fill(text: string): string {
  const s = getSettings()
  const bank = s.persona === 'plain' ? PLAIN : BANKS[s.girl]
  const pet = pickFrom(`${s.girl}-pet`, petsOf(bank))
  const you = s.studentName.trim() || pet
  return noName(text, you).replace(/\{me\}/g, nameOf(s))
}

/** Her short lines while an Arabic course is open. Written so they read the same whoever you are, and in words both
 *  standard and Egyptian Arabic use. */
const ARABIC: Partial<Record<LineKey, string[]>> = {
  tutorEmpty: ['أي سؤال عن المادة يا {you}؟ بالكلام أو بالكتابة، أو بصور الملاحظات والواجبات وأنا أراجعها.'],
  materialsAdded: ['{n} من الملفات الجديدة لأقرأها. جميل.', 'مزيد من القراءة لنا يا {you}.'],
  right: ['صحيح يا {you}.', 'ممتاز، هذا هو الجواب.', 'إجابة صحيحة. برافو.'],
  wrong: ['ليس تمامًا يا {you}. السبب مكتوب في الأسفل.', 'لا، لكن الفكرة قريبة. شرحها في الأسفل.'],
  result90: ['نتيجة رائعة يا {you}!', 'ممتاز! أنا فخورة جدًا.'],
  result70: ['نتيجة جيدة يا {you}. بقي القليل.', 'جيد جدًا. نراجع الأخطاء وتكتمل.'],
  result50: ['بداية معقولة يا {you}. نراجع الأخطاء معًا.', 'نصف الطريق انتهى. نكمل الباقي معًا.'],
  result0: ['لا بأس يا {you}. نعيد الشرح خطوة خطوة.', 'النتيجة ليست المهم الآن، المهم أن نفهم الأخطاء.'],
  thinking: ['لحظة...', 'دقيقة واحدة يا {you}.'],
  pleased: ['جميل.', 'رائع.'],
  reading: ['نبدأ يا {you}.'],
  lessonDone: ['انتهى الدرس. أحسنت يا {you}.', 'درس آخر انتهى. ممتاز يا {you}.'],
  cardsDone: ['انتهت كل البطاقات. ذاكرة قوية يا {you}.'],
  partDone: ['انتهى هذا الجزء يا {you}. نأخذ نفسًا، ثم زر Continue عندما يكون كل شيء واضحًا.', 'جزء آخر انتهى. أي سؤال؟ وإلا فإلى الجزء التالي.'],
  boardReady: ['الدرس جاهز على السبورة يا {you}. زر التشغيل ونبدأ.'],
  boardRight: ['صحيح يا {you}. هذا هو.', 'إجابة صحيحة. ممتاز.', 'بالضبط.'],
  boardWrong: ['ليس تمامًا يا {you}. والسبب:', 'لا، لننظر معًا.', 'قريبة، لكن لا. الشرح:'],
  answerDone: ['هل الفكرة واضحة يا {you}؟ زر Continue ونكمل من حيث توقفنا.'],
}
/** Endearments that are the same for everyone. */
const ARABIC_PETS = ['قمر', 'روحي', 'عيوني']

/** Puts your name (or an endearment) into one of her Arabic lines; with neither, the "يا" goes too. */
export function fillArabic(text: string): string {
  const s = getSettings()
  const name = s.studentName.trim() || (s.persona === 'plain' ? '' : pickFrom('ar-pet', ARABIC_PETS))
  return name ? text.replace(/\{you\}/g, name) : text.replace(/ يا \{you\}/g, '')
}

/** A line for the current girl (or the plain tutor), with {you}, {me}, {n} and {score} filled in. */
export function line(key: LineKey, vars: { n?: number | string; score?: string; level?: string; term?: string } = {}): string {
  const s = getSettings()
  const plain = s.persona === 'plain'
  const bank = plain ? PLAIN : BANKS[s.girl]
  const arabic = stageArabic() ? ARABIC[key] : undefined
  if (arabic) {
    return fillArabic(pickFrom(`ar-${key}`, arabic)).replace(/\{n\}/g, String(vars.n ?? ''))
  }
  let options = bank[key] ?? GOTH[key] ?? ['']
  // The greetings her affection unlocks join the usual ones.
  if (key === 'greet') {
    if (isUnlocked('greet-1')) options = [...options, ...(bank.greetFond ?? [])]
    if (isUnlocked('greet-2')) options = [...options, ...(bank.greetDarling ?? [])]
  }
  const student = s.studentName.trim()
  const pet = pickFrom(`${s.girl}-pet`, petsOf(bank))
  const you = student && (plain || Math.random() < 0.5) ? student : pet || student
  return noName(pickFrom(`${s.girl}-${plain}-${key}`, options), you)
    .replace(/\{me\}/g, nameOf(s))
    .replace(/\{n\}/g, String(vars.n ?? ''))
    .replace(/\{score\}/g, vars.score ?? '')
    .replace(/\{level\}/g, vars.level ?? '')
    .replace(/\{term\}/g, vars.term ?? '')
}

/** A line that stays the same between renders, and changes when she or your names change. */
export function useLine(key: LineKey, vars: { n?: number | string } = {}): string {
  const s = useSettings()
  // eslint-disable-next-line react-hooks/exhaustive-deps
  return useMemo(() => line(key, vars), [key, vars.n, s.girl, s.persona, s.studentName, s.names])
}

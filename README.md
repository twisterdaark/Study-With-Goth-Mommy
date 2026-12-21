# ☾ Study with Baddies

(Formerly "Study with Goth Mommy".) Pick your tutor: Goth Mommy, an E-Girl or a Gyaru, and name her whatever you like.

A personal study app. Give it your college materials (lecture slides, readings, notes, photos of the whiteboard) and it builds a course for you:

- **Units and lessons** split from your materials, each lesson written out with worked examples, exam traps, key terms and check-yourself questions.
- **A question bank** of multiple choice, select-all, true/false, short answer and essay questions, filterable by unit, type and difficulty, with starring and export to Markdown (questions plus answer key).
- **Practice** with instant feedback, picking unseen and weakest questions first.
- **Timed exams** (quiz, unit test, midterm, final, essay paper presets, or your own), graded at the end. Essays and short answers are marked against a rubric with written feedback.
- **Flashcards** from every lesson's key terms.
- **Ask her**: a tutor chat that has read all your materials.
- **Progress**: lessons studied, mastery per unit, exam history, and your weakest area.

The tutor has a warm goth persona by default; switch to a plain tutor in Settings.

## Two ways to run it

**Inside Claude (recommended).** The app also lives as a Claude artifact. There it runs on your own Claude plan's usage, with no API key and no extra bill, and your tutor gets her voice (she reads lessons, results and replies aloud, with a mute button), a microphone button for talking instead of typing, and file and photo attachments in chat. Your courses are saved to your private space in the app, so they follow you between devices.

**On GitHub Pages.** The same build works as a plain website with an Anthropic API key (billed separately from a Claude subscription). Voice and the microphone only work inside Claude.

## Art

Goth Mommy, the library backdrop and the ornaments are vector pen paths made with the Anime Eclipse UI studio toolkit. `art/` holds the scripts and the vector sources.

## She's alive

- **Mommy moves.** `src/components/MommyRig.tsx` lays her cut-out picture on a WebGL mesh that bends: breathing, swaying, a tilting head, lagging hair, a waving hand and springy chest physics. Her eyes and lips are redrawn on top for blinks, eight expressions and lip-sync while she talks. Tap or click her and she reacts. Face positions and spring settings live in `src/lib/rigs.ts`.
- **Study areas.** Five hand-drawn rooms with their own small motions (`src/components/Scene.tsx`): the Old Library, a Moonlit Cathedral, a Rainy Attic, a Graveyard Garden and a Velvet Parlour. Pick one on the home page or in Settings.
- **Sounds.** Button, hover, page and answer sounds plus optional room ambience, all made live with Web Audio (`src/lib/sfx.ts`), no sound files. She also murmurs little reactions while she thinks, reads and talks.
- **Her voice.** Claude's voice where the window offers it; otherwise Settings explains why and offers your device's own voice instead. If you turn reading aloud off in the app's permissions, she stays silent.
- Everything tweens (springy buttons with ripples, page and tab slides, a sliding tab pill, card entrances, growing bars, score count-ups) and holds still when your system asks for reduced motion.

## How the website copy works

It's a static web app. Everything runs in your browser:

- AI calls go straight from your browser to the Anthropic API with **your own API key** (Settings). You pay Anthropic per use; there's no subscription and no server in between.
- Courses, materials, questions and scores are stored in your browser (IndexedDB). Use **Settings → Export backup** to move them to another device.
- PDFs and images are sent to Claude as-is, so diagrams and charts are understood. PowerPoint and Word files are converted to text in the browser.
- Your materials are sent with each request and prompt-cached, so repeat requests on the same course cost much less.

Default model is Claude Opus 5.5; Sonnet 5.5 and Haiku 5.5 are cheaper options in Settings.

## Use it

The app is deployed to GitHub Pages from `main`:
`https://twisterdaark.github.io/Study-With-Goth-Mommy/`

Run it locally:

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # unit tests
npm run build    # production build in dist/
```

## Stack

Vite, React, TypeScript, Dexie (IndexedDB), the Anthropic TypeScript SDK with structured outputs, react-markdown with KaTeX for math, JSZip and Mammoth for PPTX/DOCX.

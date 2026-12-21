# ☾ Study with Goth Mommy

A personal study app. Give it your college materials (lecture slides, readings, notes, photos of the whiteboard) and it builds a course for you:

- **Units and lessons** split from your materials, each lesson written out with worked examples, exam traps, key terms and check-yourself questions.
- **A question bank** of multiple choice, select-all, true/false, short answer and essay questions, filterable by unit, type and difficulty, with starring and export to Markdown (questions plus answer key).
- **Practice** with instant feedback, picking unseen and weakest questions first.
- **Timed exams** (quiz, unit test, midterm, final, essay paper presets, or your own), graded at the end. Essays and short answers are marked against a rubric with written feedback.
- **Flashcards** from every lesson's key terms.
- **Ask Mommy**: a tutor chat that has read all your materials.
- **Progress**: lessons studied, mastery per unit, exam history, and your weakest area.

The tutor has a warm goth persona by default; switch to a plain tutor in Settings.

## How it works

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

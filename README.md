# Kevin Ongaro — portfolio

A one-page portfolio built around a Japanese himitsu-bako (puzzle box),
made entirely in code with three.js. Scrolling opens the box one panel at a
time, and each panel carries one project.

- **Next.js + three.js**, one fixed canvas behind ordinary HTML sections
- the box is built from signed-distance shapes, lathes and extrusions, with
  physical wood, lacquer and brushed-brass materials lit by a baked studio
- a scroll-driven camera script (`lib/engine/cues.ts`), staggered panel
  explode, labels with leader lines, hold-to-open with Web Audio, a
  blueprint view, and a film finish (HDR, bloom on glints, ACES, grain)
- adaptive quality: resolution, then bloom, then shadows step down if the
  frame rate drops
- the page reads fine without WebGL and respects reduced motion

## Run it

```bash
npm install
npm run dev
```

Content (projects, toolkit, links) lives in `lib/content.ts`.

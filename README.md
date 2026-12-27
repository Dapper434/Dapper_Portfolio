# 2am to sunrise

Kevin Ongaro's portfolio: one night in a forest, a box, and the city inside it.
Next.js, React, TypeScript, three.js and plain CSS. Everything in the scene is
made in code; there are no stock models or photos.

    npm install
    npm run dev            # while working
    npm run build && npm start
    npm run lint && npm run typecheck

## Where things are

| | |
|---|---|
| `lib/content.ts` | Every project, link and skill, and the note in the drawer |
| `app/page.tsx`, `app/globals.css` | The words and all the styles |
| `components/Stage.tsx` | Joins the scroll, the words and the 3D |
| `lib/night/path.ts` | The camera's script, pinned to page sections |
| `lib/night/hours.ts` | How the light changes from 2am to 6am |
| `lib/night/look.ts` | The city's brightness ceiling, how far it dips behind a project, the teal back-glow |
| `lib/night/screen.ts` | The project screens and the sharp pass they are drawn in |
| `lib/night/quality.ts` | High, medium and low quality, and when to switch |
| `scripts/` | Bakes the textures, outlines and posters in `public/` |

After changing how the first scene looks, retake the posters: build, serve on
port 3102, then `node scripts/shoot-posters.mjs`. When a project's site changes,
`node scripts/shoot-projects.mjs exodus` retakes its pictures (no name: all five).

The scene's colours are CSS variables at the top of `app/globals.css`:
`--city-base`, `--city-street`, `--city-accent`, `--frame-edge`, `--frame-rim`.

## The game layer

- Looking at a project for about a second clears its level. Progress is kept in
  the visitor's browser only (`night-levels`).
- Clearing all five opens a drawer in the front of the box at sunrise. The note is in
  `lib/content.ts`.
- The lock on the box is optional: 2, then 6. Holding or skipping always works.
- The machine code on the roads is a real Commodore 64 program. It prints
  HELLO, NAIROBI; `lib/night/city/code.ts` explains it.
- Secret: up, up, down, down, left, right, left, right, B, A. Try it inside the
  city.

To see the opening again, clear this site's storage or use a private window.

## Test builds

    NEXT_PUBLIC_TEST=1 npm run build

- `?stats` shows live frame rate, quality level and resolution. At the end of the
  page it adds up every scene, so one screenshot reports a whole visit.
- `?stats=light` also measures the luminance of the city against its ceiling and
  the pink frame edge. It slows a phone down, so leave it off when timing.
- `?leaves=on` puts the leaves back round the project screens.
- `?road=cars` brings the car lights back in place of the code.
- `?drawer` opens the drawer without clearing the levels: `/?drawer#contact`.

A normal build ignores all of these.

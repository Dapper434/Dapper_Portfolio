// The camera script. Each cue is pinned to a page section: `at` is how far
// through that section (0 top, 1 bottom) the cue sits when that point
// crosses the middle of the screen. The engine blends between neighbours
// and eases toward the result every frame.
//
// Shots frame by size, not distance: `frame` is how many millimetres fit
// across the short side of the screen, so one cue works on a phone and a
// monitor.

export type Shot = {
  frame: number; // mm on screen
  az: number; // degrees around the box
  el: number; // degrees above the horizon
  offsetX: number; // where the box sits, as a fraction of screen width (+ right)
  offsetY: number; // fraction of screen height (+ up)
  target: [number, number, number]; // mm
  explode: number; // 0 closed → 1 every panel out
  timeScale: number; // 1 normal, 1/12 slow motion
  callouts: number; // 0 hidden → 1 shown
};

export type Cue = { el: string; at: number; shot: Shot; phone?: Partial<Shot> };

const base: Shot = {
  frame: 215, az: 34, el: 24, offsetX: 0.21, offsetY: 0.0,
  target: [0, 32, 0], explode: 0, timeScale: 1, callouts: 0,
};

export const cues: Cue[] = [
  // hero: the whole box, three-quarter view, sitting to the right of the headline
  { el: "hero", at: 0.5, shot: { ...base }, phone: { offsetY: 0.24, frame: 230 } },
  // close-up: down onto the brass dial, in slow motion
  { el: "about", at: 0.3, shot: { ...base, frame: 190, az: 16, el: 56, offsetX: -0.23, target: [0, 60, 0], timeScale: 1 / 12 } },
  { el: "about", at: 0.85, shot: { ...base, frame: 165, az: 40, el: 64, offsetX: -0.23, target: [0, 60, 0], timeScale: 1 / 12 } },
  // apart: each project section slides out one panel
  { el: "work-steps", at: 0.0, shot: { ...base, frame: 240, az: 30, el: 26, offsetX: 0.22, target: [0, 34, 0], callouts: 1 }, phone: { offsetY: 0.28, frame: 300 } },
  { el: "work-steps", at: 1.0, shot: { ...base, frame: 365, az: 62, el: 30, offsetX: 0.25, target: [0, 40, 0], explode: 1, callouts: 1 }, phone: { offsetY: 0.3, frame: 470 } },
  // around: orbit the open box while the toolkit is on screen
  { el: "toolkit", at: 0.5, shot: { ...base, frame: 340, az: 190, el: 34, offsetX: 0.25, target: [0, 40, 0], explode: 0.9 } },
  // back together
  { el: "resume", at: 0.5, shot: { ...base, frame: 300, az: 300, el: 22, offsetX: 0, offsetY: 0.06, target: [0, 46, 0], explode: 0.35 } },
  { el: "contact", at: 0.45, shot: { ...base, az: 394, el: 20, offsetX: 0.22 } },
];

/**
 * A phone in portrait has no room beside the text, so the box moves into
 * the upper part of the screen (or the lower part in the hero) and gets a
 * little smaller.
 */
export function adaptShot(c: Cue, aspect: number): Shot {
  if (aspect >= 0.95) return c.shot;
  return { ...c.shot, offsetX: 0, offsetY: 0.22, frame: c.shot.frame * 1.15, ...c.phone };
}

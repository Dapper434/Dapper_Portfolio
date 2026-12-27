// The night's script. Each cue is pinned to a page section, exactly like the
// original engine: `at` is how far through the section (0 top, 1 bottom) the
// cue lands when that point crosses the middle of the screen.
//
// Units are millimetres. The box is 120 wide and its hollow runs from y=8 to
// y=56, so inside it the camera is only a few centimetres off the floor.

export type Shot = {
  px: number; py: number; pz: number; // camera
  lx: number; ly: number; lz: number; // what it looks at
  fov: number;
  ox: number; oy: number; // slide the frame, as a fraction of the screen
  fog: number; // ln(density)
  hour: number; // 0 is 2am, 1 is 6am
  neon: number; // the box's light, before the morning puts it out
  ring: number; // the projects
  lid: number; // 0 shut, 1 open
  veil: number; // how much the page darkens behind the text
};
export type Cue = { el: string; at: number; shot: Shot; phone?: Partial<Shot> };

const L = Math.log;
export const gate: Shot = {
  px: 0, py: 162, pz: 322, lx: 0, ly: 103, lz: 0, fov: 43, ox: 0.19, oy: 0,
  fog: L(0.00046), hour: 0, neon: 1, ring: 0, lid: 1, veil: 0,
};
const inside: Shot = { ...gate, ox: 0, fov: 50, fog: L(0.021), veil: 1 };

export const cues: Cue[] = [
  { el: "gate", at: 0.5, shot: gate, phone: { ox: 0, oy: 0.2, pz: 322, py: 172, ly: 104 } },
  // the dive: distances shrink by about the same ratio each step, so the
  // fall feels steady although the world gets forty times smaller
  { el: "enter", at: 0.42, shot: { ...gate, ox: 0, px: 0, py: 186, pz: 124, ly: 34, lz: -4, fov: 40, fog: L(0.0009) } },
  { el: "enter", at: 0.72, shot: { ...gate, ox: 0, px: -4, py: 98, pz: 46, ly: 18, lz: -6, fov: 44, fog: L(0.006) } },
  { el: "enter", at: 0.96, shot: { ...inside, px: -12, py: 54, pz: 25, lx: 5, ly: 17, lz: -9, veil: 0.2, fog: L(0.0125) } },
  // inside: above the roofs, then down between them
  { el: "inside", at: 0.5, shot: { ...inside, px: -19, py: 31, pz: 22, lx: 8, ly: 20, lz: -9, ox: 0.1 }, phone: { ox: 0, oy: 0.16 } },
  { el: "about", at: 0.5, shot: { ...inside, px: -32, py: 13.1, pz: 12.3, lx: 6, ly: 12.4, lz: 6.8, hour: 0.12, ox: 0.12 }, phone: { ox: 0, oy: 0.2 } },
  // the projects go round while the camera stands still over the city
  { el: "work", at: 0.05, shot: { ...inside, px: -4, py: 31, pz: 8, lx: 0, ly: 30, lz: -12, hour: 0.2, neon: 0, ring: 1, ox: 0.2 }, phone: { ox: 0, oy: 0.2, pz: 12 } },
  { el: "work", at: 0.95, shot: { ...inside, px: 3, py: 33, pz: 8, lx: 0, ly: 32, lz: -12, hour: 0.5, neon: 0, ring: 1, ox: 0.2 }, phone: { ox: 0, oy: 0.2, pz: 12 } },
  // up over the roofs as the sky pales
  { el: "toolkit", at: 0.5, shot: { ...inside, px: -20, py: 45, pz: 21, lx: 10, ly: 14, lz: -10, hour: 0.63, neon: 1, ox: 0.1, fog: L(0.0135) }, phone: { ox: 0, oy: 0.18 } },
  { el: "resume", at: 0.22, shot: { ...gate, ox: 0, px: 0, py: 150, pz: 150, ly: 52, lz: -30, fov: 42, fog: L(0.0005), hour: 0.84, neon: 1, veil: 0 } },
  // out in the open: the lid comes down and the sun comes up behind the city
  { el: "contact", at: 0.32, shot: { ...gate, px: -10, py: 132, pz: 372, lx: -10, ly: 112, lz: -300, fov: 36, ox: 0.17, oy: 0.07, fog: L(0.0004), hour: 1, neon: 1, lid: 0, veil: 1 }, phone: { ox: 0, oy: 0.3, px: 0, lx: 0, fov: 36 } },
];

const keys = Object.keys(gate) as (keyof Shot)[];

/** Smooth, never-overshooting curves (monotone cubic) through every cue. */
export class Path {
  private x: number[] = [];
  private y: Record<string, number[]> = {};
  private m: Record<string, number[]> = {};

  set(x: number[], shots: Shot[]) {
    this.x = x;
    const n = x.length;
    for (const k of keys) {
      const y = shots.map((s) => s[k]);
      const d = y.slice(1).map((v, i) => (v - y[i]) / (x[i + 1] - x[i]));
      const m = new Array<number>(n).fill(0);
      for (let i = 1; i < n - 1; i++) {
        if (d[i - 1] * d[i] <= 0) continue;
        const h0 = x[i] - x[i - 1];
        const h1 = x[i + 1] - x[i];
        const w1 = 2 * h1 + h0;
        const w2 = h1 + 2 * h0;
        m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
      }
      this.y[k] = y;
      this.m[k] = m;
    }
  }

  at(s: number, out: Shot) {
    const { x } = this;
    const n = x.length;
    if (!n) return out;
    let i = 0;
    while (i < n - 2 && s > x[i + 1]) i++;
    const h = x[i + 1] - x[i];
    const t = Math.min(1, Math.max(0, (s - x[i]) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    for (const k of keys) {
      const y = this.y[k];
      const m = this.m[k];
      out[k] = (2 * t3 - 3 * t2 + 1) * y[i] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * y[i + 1] + (t3 - t2) * h * m[i + 1];
    }
    return out;
  }
}
export const shotKeys = keys;

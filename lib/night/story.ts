import { cues, gate, Path, type Shot } from "./path";

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };

/** Where the visitor is in the night, worked out from the scroll alone, so the
 *  words, the clock and the projects work before (or without) the 3D. */
export class Story {
  private path = new Path();
  private top = 0;
  private span = 1;
  private shot: Shot = { ...gate };

  constructor(readonly count: number) {}

  measure = () => {
    // the height a section calls 100svh: it does not change as toolbars come and go
    const vh = document.getElementById("gate")?.offsetHeight || window.innerHeight;
    const tall = window.innerWidth / vh < 0.95;
    const lift = tall && vh < 700 ? 0.055 : 0; // little phones: the words need more of the screen
    const xs: number[] = [];
    const shots: Shot[] = [];
    for (const c of cues) {
      const el = document.getElementById(c.el);
      if (!el) continue;
      const r = el.getBoundingClientRect();
      const x = r.top + window.scrollY + c.at * r.height - vh / 2;
      xs.push(xs.length ? Math.max(x, xs[xs.length - 1] + 1) : x);
      const shot = tall ? { ...c.shot, ox: 0, ...c.phone } : c.shot;
      shots.push(lift && shot.veil ? { ...shot, oy: shot.oy + lift } : shot);
    }
    if (xs.length > 1) this.path.set(xs, shots);
    const work = document.getElementById("work");
    if (work) {
      this.top = work.getBoundingClientRect().top + window.scrollY;
      this.span = Math.max(1, work.offsetHeight - vh);
    }
  };

  /** the camera, light and hour for a scroll position */
  read(y: number, out: Shot = this.shot) { return this.path.at(y, out); }

  /** which project faces the visitor: rest on each, then swing to the next */
  project(y: number) {
    const run = clamp01((y - this.top) / this.span) * this.count - 0.5;
    const base = Math.floor(run);
    return Math.min(this.count - 1, Math.max(0, base + ss(0.24, 0.76, run - base)));
  }

  /** where to scroll so that project i faces the visitor */
  scrollFor(i: number) { return this.top + ((i + 0.5) / this.count) * this.span; }
}

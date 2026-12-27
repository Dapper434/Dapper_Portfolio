export type Tier = "high" | "medium" | "low";
export type Setting = { pixels: number; ratio: number; mirror: number; focus: boolean; bloom: boolean; leaves: number; rain: number; fog: number };

/** what each tier may spend. Reflections go first, then the film effects. */
export const TIERS: Record<Tier, Setting> = {
  high: { pixels: 2.6e6, ratio: 2, mirror: 2, focus: true, bloom: true, leaves: 3600, rain: 900, fog: 3 },
  medium: { pixels: 1.5e6, ratio: 1.5, mirror: 3, focus: true, bloom: true, leaves: 2600, rain: 700, fog: 3 },
  low: { pixels: 0.95e6, ratio: 1.5, mirror: 0, focus: false, bloom: false, leaves: 1400, rain: 350, fog: 1 },
};
/** A phone's chip pays for every pixel and every triangle, and slows as it warms.
 *  It starts where it can stay, instead of falling there in front of the visitor. */
const PHONE: Record<Tier, Setting> = {
  high: { pixels: 0.6e6, ratio: 1.3, mirror: 0, focus: true, bloom: true, leaves: 1400, rain: 350, fog: 2 },
  medium: { pixels: 0.45e6, ratio: 1.2, mirror: 0, focus: false, bloom: true, leaves: 1400, rain: 350, fog: 2 },
  low: { pixels: 0.35e6, ratio: 1, mirror: 0, focus: false, bloom: false, leaves: 900, rain: 220, fog: 1 },
};
export const isPhone = () => matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 600;
export const spending = (t: Tier, phone: boolean) => (phone ? PHONE : TIERS)[t];
const ORDER: Tier[] = ["low", "medium", "high"];

/** a first guess from the device; the frame times decide after that */
export function guess(gl: WebGLRenderingContext | WebGL2RenderingContext): { tier: Tier; top: Tier } {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  const nav = navigator as Navigator & { deviceMemory?: number };
  const phone = matchMedia("(pointer: coarse)").matches;
  if (/swiftshader|llvmpipe|software/i.test(gpu) || (nav.deviceMemory ?? 8) <= 3 || (navigator.hardwareConcurrency ?? 8) <= 3) return { tier: "low", top: "medium" };
  if (phone) return { tier: "medium", top: "medium" };
  if (/nvidia|geforce|rtx|radeon (rx|pro)|apple m\d|arc/i.test(gpu)) return { tier: "high", top: "high" };
  // shared-memory graphics can touch 60 on a quiet scene, then stumble on a busy one
  return { tier: "medium", top: /intel|uhd|iris|mali|adreno/i.test(gpu) ? "medium" : "high" };
}

/** Watches live frame times. Quick to step down, slow to step up, and it
 *  never goes back to a tier that has already failed. */
export class Governor {
  private frames: number[] = [];
  private bad = 0;
  private good = 0;
  private ceiling: number;
  tier: Tier;
  constructor(first: { tier: Tier; top: Tier }) {
    this.tier = first.tier;
    this.ceiling = ORDER.indexOf(first.top);
  }

  /** returns "down", "up", or nothing, every second or two */
  tick(dt: number): "down" | "up" | undefined {
    if (document.hidden || dt > 1) { this.frames.length = 0; return; }
    this.frames.push(dt);
    if (this.frames.reduce((a, b) => a + b, 0) < 1.5) return;
    // the average: a median would hide a screen that alternates 16 and 33 ms
    const mid = this.frames.reduce((a, b) => a + b, 0) / this.frames.length;
    const stall = Math.max(...this.frames) > 0.1; // a graphics chip that is behind delivers frames in bursts
    this.frames = [];
    this.bad = mid > 1 / 49 || (stall && mid > 1 / 57) ? this.bad + 1 : 0;
    this.good = mid < 1 / 57 ? this.good + 1 : 0;
    if (this.bad >= 2) { this.bad = 0; return "down"; }
    if (this.good >= 8) { this.good = 0; return "up"; }
  }
  step(by: 1 | -1) {
    const i = ORDER.indexOf(this.tier);
    if (by < 0) this.ceiling = Math.max(0, i - 1);
    const n = Math.min(this.ceiling, Math.max(0, i + by));
    if (n === i) return false;
    this.tier = ORDER[n];
    return true;
  }
}

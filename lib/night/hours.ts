import * as THREE from "three";

// The one place that decides how the light changes. Everything reads the same
// `hour` (0 is 2am, 1 is 6am) and the same light direction, so night turns to
// morning without anything swapping places: cool teal warms to pale gold, the
// mist stays, the shafts brighten, and the neon goes out.

export const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
export const ss = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

type Tones = Record<string, THREE.Color>;
const tones = (list: Record<string, string>[]) => list.map((s) => Object.fromEntries(Object.entries(s).map(([k, v]) => [k, new THREE.Color(v)]))) as Tones[];

// above the city: rain, the first grey-teal light, then pale gold
const SKY = tones([
  { low: "#1b2b27", high: "#090f0f" },
  { low: "#6d8a82", high: "#2b423d" },
  { low: "#d9d3ae", high: "#90aaa1" },
]);
/** 2am inside the box comes from --city-base: paler low down, near black above */
export function setNight(base: THREE.Color) {
  SKY[0].low.copy(base).multiplyScalar(1.72);
  SKY[0].high.copy(base).multiplyScalar(0.42);
}
// in the forest: moonlit mist, blue hour, then low light through pale mist
const WOOD = tones([
  { low: "#5c8280", high: "#14282a", sun: "#a9cfd0", glow: "#7fa9a8" },
  { low: "#7d9c99", high: "#2a3f3c", sun: "#cbd9cf", glow: "#b4c6ba" },
  { low: "#a3bbb0", high: "#5d7d75", sun: "#ffe4b8", glow: "#fbe6bf" },
]);

export function hours(h: number) {
  const first = ss(0.3, 0.72, h);
  const dawn = ss(0.68, 1, h);
  const mix = (set: Tones[], k: string, to: THREE.Color) => to.copy(set[0][k]).lerp(set[1][k], first).lerp(set[2][k], dawn);
  return {
    first, dawn,
    day: ss(0.5, 1, h),
    lamps: 1 - ss(0.55, 0.95, h),
    rain: 1 - ss(0.3, 0.62, h),
    neon: 1 - ss(0.5, 0.95, h),
    sky: (k: "low" | "high", to: THREE.Color) => mix(SKY, k, to),
    wood: (k: "low" | "high" | "sun" | "glow", to: THREE.Color) => mix(WOOD, k, to),
  };
}

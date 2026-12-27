import { rng } from "../rng";

// Where everything stands in the 100 x 56 mm city. One millimetre is about
// four metres, so a storey is 0.86 and a car a little over 1.

export const FLOOR = 8.1;
export const STOREY = 0.86;
export const AVENUE = 11.5; // z of the wide street the camera flies down
export const KICC = { x: 14.8, z: -10.1 };
export const COLS = Array.from({ length: 13 }, (_, i) => -46 + i * 7.6);
export const ROWS = Array.from({ length: 7 }, (_, i) => -24.5 + i * 7.2);

/** look: 0 punched windows, 1 ribbons, 2 glass, 3 balconies */
export type Block = { x: number; z: number; w: number; d: number; y: number; h: number; look: number; seed: number; lit: number; paint: string; roof: boolean };

const PAINT = [
  ["#8b8478", "#a3978a", "#77736a", "#b0a08c", "#94806f"], // plaster and concrete
  ["#7e7f7a", "#96918a", "#6c706d"],
  ["#4d5c5e", "#56666a", "#46524f"], // glass and steel
  ["#a79a8b", "#8f8577", "#9b8674"],
];

export function plan() {
  const r = rng(17);
  const blocks: Block[] = [];
  const add = (b: Partial<Block> & Pick<Block, "x" | "z" | "w" | "d" | "h">) => {
    const look = b.look ?? (r() < 0.42 ? 0 : r() < 0.5 ? 1 : r() < 0.55 ? 3 : 2);
    // whole storeys only, or the windows would be cut at the roof
    const h = Math.max(2, Math.round(b.h / STOREY)) * STOREY + 0.24;
    // one block in five is asleep; the rest keep a third to two thirds of their rooms lit
    const seed = r(), asleep = r(), awake = r();
    const o: Block = { y: 0, seed, lit: asleep < 0.2 ? 0.01 : 0.3 + awake * 0.42, paint: PAINT[look][(r() * PAINT[look].length) | 0], roof: true, ...b, look, h };
    blocks.push(o);
    return o;
  };
  for (const gx of COLS) for (const gz of ROWS) {
    if (Math.hypot(gx - KICC.x, gz - KICC.z) < 6.2 || Math.abs(gz - AVENUE) < 2.4) continue;
    const mid = Math.exp(-Math.pow((gx - 8) / 30, 2) - Math.pow((gz + 8) / 20, 2));
    let tall = 3 + r() * 5 + mid * Math.pow(r(), 1.4) * 17;
    // nothing tall between the visitor and the project signs
    if (Math.abs(gx) < 17 && gz > -23 && gz < 9) tall = Math.min(tall, 7 + r() * 3);
    if (tall > 10.5) {
      // a tower on a podium, stepping back near the top
      const w = 4.6 + r() * 0.7, d = 4.4 + r() * 0.5;
      const pod = add({ x: gx, z: gz, w, d, h: 1.7 + r() * 1.7, look: 1, lit: Math.abs(Math.round(gx * 3 + gz)) % 3 ? 0.5 : 0.02 });
      const t = add({ x: gx + (r() - 0.5) * 0.5, z: gz, w: w * (0.62 + r() * 0.16), d: d * (0.62 + r() * 0.16), h: tall - pod.h, y: pod.h, look: r() < 0.6 ? 2 : 1 });
      if (r() < 0.65) add({ x: t.x, z: t.z, w: t.w * 0.64, d: t.d * 0.64, h: 1.7 + r() * 2.6, y: t.y + t.h, look: t.look, paint: t.paint, lit: t.lit });
    } else if (r() < 0.45) {
      for (const k of [-0.5, 0.5]) add({ x: gx + k * 2.7, z: gz + (r() - 0.5) * 0.5, w: 2.45, d: 3.7 + r() * 1.3, h: tall * (0.75 + r() * 0.45) });
    } else if (r() < 0.4) {
      // an L: a slab and its lower wing
      const a = add({ x: gx - 0.9, z: gz, w: 2.7, d: 4.6, h: tall });
      add({ x: gx + 1.5, z: gz + 0.9, w: 2.1, d: 2.8, h: tall * 0.55, look: a.look, paint: a.paint });
    } else add({ x: gx + (r() - 0.5) * 0.4, z: gz, w: 4.3 + r() * 0.9, d: 3.7 + r() * 1.2, h: tall });
  }
  return blocks;
}

/** roof heights seen from above, so rain can stop where it should */
export function roofMap(blocks: Block[], W = 200, D = 112) {
  const map = new Uint8Array(W * D);
  const fill = (x: number, z: number, w: number, d: number, top: number) => {
    const x0 = Math.max(0, Math.floor((x - w / 2 + 50) * 2)), x1 = Math.min(W - 1, Math.ceil((x + w / 2 + 50) * 2));
    const z0 = Math.max(0, Math.floor((z - d / 2 + 28) * 2)), z1 = Math.min(D - 1, Math.ceil((z + d / 2 + 28) * 2));
    for (let j = z0; j <= z1; j++) for (let i = x0; i <= x1; i++) map[j * W + i] = Math.max(map[j * W + i], Math.min(255, top * 8));
  };
  for (const b of blocks) fill(b.x, b.z, b.w, b.d, b.y + b.h);
  fill(KICC.x + 0.6, KICC.z - 0.5, 6, 6, 20);
  return { map, W, D };
}

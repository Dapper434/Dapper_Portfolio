// Traces the dial and the corner fittings from distance fields.
// Run: node scripts/bake-outlines.mjs
import { writeFileSync } from "node:fs";
import { box, circle, rhombus, ring, smooth, subtract, traceLoops, union } from "./sdf.ts";

const petals = [0, 1, 2, 3].map((i) => rhombus(Math.cos((i * Math.PI) / 2) * 4.2, Math.sin((i * Math.PI) / 2) * 4.2, 3.4, 2.1, (i * Math.PI) / 2));
const flower = subtract(smooth(1.1, circle(0, 0, 2.2), ...petals), circle(0, 0, 0.9));
const crest = traceLoops(union(ring(0, 0, 11.2, 1.6), flower), [-13, -13, 13, 13], 0.1);
const t = 1.4, leg = 15;
const L = smooth(0.8, box(-leg / 2 + t / 2, -t / 2, leg / 2 + t / 2, t / 2, 0.4), box(t / 2, leg / 2 - t / 2, t / 2, leg / 2 + t / 2, 0.4));
const bracket = traceLoops(L, [-leg - 1, -t - 1, t + 1, leg + 1], 0.08);
const flat = (loops) => loops.map((l) => l.flatMap((p) => [+p.x.toFixed(3), +p.y.toFixed(3)]));
writeFileSync(new URL("../lib/night/outlines.json", import.meta.url), JSON.stringify({ crest: flat(crest), bracket: flat(bracket) }));

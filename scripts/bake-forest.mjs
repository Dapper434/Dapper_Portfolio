// Grows the forest's textures from noise and leaf shapes, once, offline.
//   node scripts/bake-forest.mjs   → public/forest/*.webp
import sharp from "sharp";
const OUT = new URL("../public/forest/", import.meta.url).pathname;

// ---------- small toolkit ----------
let seed = 7;
const R = () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const rr = (a, b) => a + (b - a) * R();
const cl = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
const mix = (a, b, t) => a + (b - a) * t;
const ss = (a, b, x) => { const t = cl((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255);
const PERM = new Uint8Array(65536).map(() => (R() * 256) | 0);
const hash = (x, y, s) => PERM[(x * 131 + y * 7919 + s * 1013) & 65535];
/** gradient noise that repeats every px, py cells */
function noise(x, y, px, py, s = 0) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const g = (ix, iy) => {
    const h = (hash(((ix % px) + px) % px, ((iy % py) + py) % py, s) / 256) * Math.PI * 2;
    return Math.cos(h) * (x - ix) + Math.sin(h) * (y - iy);
  };
  const u = xf * xf * xf * (xf * (xf * 6 - 15) + 10), v = yf * yf * yf * (yf * (yf * 6 - 15) + 10);
  return mix(mix(g(xi, yi), g(xi + 1, yi), u), mix(g(xi, yi + 1), g(xi + 1, yi + 1), u), v) * 1.5;
}
class Sheet {
  constructor(w, h, tile) { Object.assign(this, { w, h, tile, H: new Float32Array(w * h), C: new Float32Array(w * h * 3), A: new Float32Array(w * h) }); }
  /** paint an oriented shape. f(t, s, o): t 0..1 along, s -1..1 across; fills o = [height, r, g, b, alpha] or returns false */
  stamp(x, y, ang, len, wid, f) {
    const { w, h, tile } = this, c = Math.cos(ang), n = Math.sin(ang), rad = Math.hypot(len, wid) + 2, o = [0, 0, 0, 0, 1];
    for (let j = Math.floor(y - rad); j <= y + rad; j++) for (let i = Math.floor(x - rad); i <= x + rad; i++) {
      const dx = i - x, dy = j - y, t = (dx * c + dy * n) / len, s = (-dx * n + dy * c) / wid;
      if (t < 0 || t > 1 || s < -1 || s > 1) continue;
      let a = i, b = j;
      if (tile) { a = ((i % w) + w) % w; b = ((j % h) + h) % h; } else if (a < 0 || b < 0 || a >= w || b >= h) continue;
      o[4] = 1;
      if (!f(t, s, o)) continue;
      const k = b * w + a, al = o[4];
      this.H[k] = mix(this.H[k], tile ? this.H[k] * 0.55 + o[0] : o[0], al);
      for (let q = 0; q < 3; q++) this.C[k * 3 + q] = mix(this.C[k * 3 + q], o[1 + q], al);
      this.A[k] = Math.max(this.A[k], al);
    }
  }
  blur(src, r) {
    const { w, h } = this, tmp = new Float32Array(w * h), out = new Float32Array(w * h), n = 2 * r + 1;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = -r; x <= r; x++) s += src[y * w + ((x + w) % w)]; for (let x = 0; x < w; x++) { tmp[y * w + x] = s / n; s += src[y * w + ((x + r + 1) % w)] - src[y * w + ((x - r + w) % w)]; } }
    for (let x = 0; x < w; x++) { let s = 0; for (let y = -r; y <= r; y++) s += tmp[((y + h) % h) * w + x]; for (let y = 0; y < h; y++) { out[y * w + x] = s / n; s += tmp[((y + r + 1) % h) * w + x] - tmp[((y - r + h) % h) * w + x]; } }
    return out;
  }
  /** darken what sits lower than its surroundings */
  occlude(r, k, floor = 0.25) {
    const b = this.blur(this.H, r);
    for (let i = 0; i < this.H.length; i++) { const a = cl(1 - (b[i] - this.H[i]) * k, floor, 1.12); for (let q = 0; q < 3; q++) this.C[i * 3 + q] *= a; }
  }
  /** spread colour under transparent pixels so edges never show a halo */
  bleed(steps = 24) {
    const { w, h, C, A } = this; let on = Uint8Array.from(A, (a) => (a > 0.5 ? 1 : 0));
    for (let s = 0; s < steps; s++) { const nx = on.slice();
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x; if (on[k]) continue; let n = 0, r = 0, g = 0, b = 0;
        for (const d of [-1, 1, -w, w]) if (on[k + d]) { n++; r += C[(k + d) * 3]; g += C[(k + d) * 3 + 1]; b += C[(k + d) * 3 + 2]; }
        if (n) { C[k * 3] = r / n; C[k * 3 + 1] = g / n; C[k * 3 + 2] = b / n; nx[k] = 1; } }
      on = nx; }
    let m = [0, 0, 0], n = 0; for (let k = 0; k < A.length; k++) if (A[k] > 0.5) { n++; for (let q = 0; q < 3; q++) m[q] += C[k * 3 + q]; }
    for (let k = 0; k < A.length; k++) if (!on[k]) for (let q = 0; q < 3; q++) C[k * 3 + q] = m[q] / n;
  }
  async save(name, { size, strength = 2, quality = 80, alpha = false, normal = true }) {
    const { w, h, H, C, A } = this, ch = alpha ? 4 : 3, a = Buffer.alloc(w * h * ch), n = Buffer.alloc(w * h * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const k = y * w + x;
      for (let q = 0; q < 3; q++) a[k * ch + q] = cl(C[k * 3 + q]) * 255;
      if (alpha) a[k * 4 + 3] = cl(A[k]) * 255;
      const dx = (H[y * w + ((x + 1) % w)] - H[y * w + ((x - 1 + w) % w)]) * strength, dy = (H[((y + 1) % h) * w + x] - H[((y - 1 + h) % h) * w + x]) * strength;
      const l = 1 / Math.hypot(dx, dy, 1);
      n[k * 3] = (-dx * l * 0.5 + 0.5) * 255; n[k * 3 + 1] = (dy * l * 0.5 + 0.5) * 255; n[k * 3 + 2] = (l * 0.5 + 0.5) * 255;
    }
    const to = (b, c) => sharp(b, { raw: { width: w, height: h, channels: c } }).resize(size[0], size[1], { kernel: "lanczos3" });
    const s = [await to(a, ch).webp({ quality, alphaQuality: 90, effort: 6 }).toFile(OUT + name + ".webp")];
    if (normal) s.push(await to(n, 3).webp({ quality: quality - 4, effort: 6 }).toFile(OUT + name + "-n.webp"));
    console.log(name, s.map((i) => (i.size / 1024).toFixed(0) + " KB").join(" + "));
  }
}

// ---------- redwood bark: thick fibrous ridges that split, lean and rejoin ----------
{
  const N = 1536, S = new Sheet(N, N, true);
  const deep = hex("#1c100b"), mid = hex("#583423"), top = hex("#8f6248"), grey = hex("#8a7d70");
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const u = x / N, v = y / N, k = y * N + x;
    const wx = noise(u * 3, v * 4, 3, 4, 1) * 0.03 + noise(u * 12, v * 9, 12, 9, 2) * 0.011 + noise(u * 38, v * 26, 38, 26, 12) * 0.0042;
    const a = noise((u + wx) * 15, v * 2, 15, 2, 3), b = noise((u + wx * 1.4) * 31, v * 5, 31, 5, 4), c0 = noise((u + wx * 1.7) * 64, v * 11, 64, 11, 13);
    // plates: tall ridges, narrow ragged furrows between them
    const f1 = ss(0.0, 0.2, Math.abs(a) + c0 * 0.05), f2 = ss(0.0, 0.24, Math.abs(b) + c0 * 0.07), f3 = ss(0, 0.3, Math.abs(c0));
    const plate = f1 * mix(0.45, 1, f2) * mix(0.78, 1, f3);
    // fibres lie along the ridge and fray at its edges
    const fx = u + wx * 1.25;
    const strand = noise(fx * 120, v * 9, 120, 9, 6) * 0.42 + noise(fx * 260, v * 21, 260, 21, 7) * 0.36 + noise(fx * 480, v * 60, 480, 60, 8) * 0.3;
    const crack = ss(0.3, 0.55, noise((u + wx) * 70, v * 18, 70, 18, 9)) * plate;
    const grit = noise(u * 420, v * 420, 420, 420, 14);
    S.H[k] = plate * 17 + strand * 6.5 * (0.3 + plate) - crack * 5 + grit * 1.1;
    const tone = cl(0.4 + strand * 0.85 + noise(u * 7, v * 5, 7, 5, 10) * 0.4), worn = cl(noise(u * 6, v * 4, 6, 4, 11) * 1.5) * plate;
    for (let q = 0; q < 3; q++) S.C[k * 3 + q] = mix(mix(deep[q], mix(mid[q], top[q], tone), ss(0.08, 0.8, plate)), grey[q] * (0.5 + tone * 0.6), worn * 0.36) * (1 + grit * 0.16) * (1 - crack * 0.22);
  }
  S.occlude(12, 0.055, 0.3); S.occlude(3, 0.09, 0.55);
  await S.save("bark", { size: [1024, 1024], strength: 0.42, quality: 74 });
}

// a flat redwood spray: two rows of needles on a thin twig
const NEEDLE = ["#6b3f24", "#83502e", "#97653d", "#5a3823", "#7a5a3c", "#4a3021"].map(hex);
function sprig(S, x, y, ang, len, needle, col, lift, green) {
  const n = Math.max(8, (len / (needle * 0.3)) | 0), bend = rr(-0.5, 0.5);
  let px = x, py = y, a = ang;
  for (let i = 0; i < n; i++) {
    const t = i / n, l = needle * Math.sin(Math.PI * cl(0.14 + t * 0.86)) * rr(0.82, 1.1);
    a += bend / n; px += (Math.cos(a) * len) / n; py += (Math.sin(a) * len) / n;
    if (!green && R() < 0.16) continue; // dead sprays lose needles
    for (const sd of [-1, 1]) {
      const j = rr(0.8, 1.2), c = col.map((v) => cl(v * j));
      S.stamp(px, py, a + sd * rr(0.8, 1.1), l, needle * 0.115 + 0.7, (p, s, o) => {
        const wd = Math.pow(cl(1 - p), 0.32) * ss(0, 0.12, p + 0.04); if (Math.abs(s) > wd) return false;
        const e = Math.abs(s) / (wd + 1e-3), rib = 1 - ss(0, 0.28, Math.abs(s));
        o[0] = lift + (1 - e * e) * 1.5 - rib * 0.5 + p * 0.6; const sh = 0.74 + 0.3 * (1 - e) + rib * 0.16;
        o[1] = c[0] * sh; o[2] = c[1] * sh; o[3] = c[2] * sh; o[4] = 1 - ss(0.75, 1, e) * 0.5; return true;
      });
    }
  }
  S.stamp(x, y, ang + bend / 2, len * 0.98, 1.5, (p, s, o) => { o[0] = lift + 1.8 * (1 - s * s); o[1] = col[0] * 0.66; o[2] = col[1] * 0.56; o[3] = col[2] * 0.52; return true; });
}

// ---------- forest floor: soil, then layer on layer of what fell ----------
{
  const N = 1536, S = new Sheet(N, N, true), soil = hex("#2a1f18"), soil2 = hex("#43332a");
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, k = y * N + x, a = noise(u * 9, v * 9, 9, 9, 20) * 0.6 + noise(u * 60, v * 60, 60, 60, 21) * 0.4;
    S.H[k] = a * 5; for (let q = 0; q < 3; q++) S.C[k * 3 + q] = mix(soil[q], soil2[q], cl(a + 0.5)); }
  const layer = (n, dim, lift) => { for (let i = 0; i < n; i++) sprig(S, R() * N, R() * N, R() * 6.28, rr(46, 150), rr(13, 24), NEEDLE[(R() * 6) | 0].map((v) => v * dim), lift, false); };
  layer(520, 0.55, 1.5); S.occlude(8, 0.07, 0.45); layer(460, 0.78, 3);
  // loose needles, twigs, a few broad leaves and small cones
  for (let i = 0; i < 5200; i++) { const c = NEEDLE[(R() * 6) | 0], j = rr(0.7, 1.35); S.stamp(R() * N, R() * N, R() * 6.28, rr(12, 30), rr(1, 1.9), (p, s, o) => { o[0] = 2.2 * (1 - s * s) + 1; for (let q = 0; q < 3; q++) o[q + 1] = c[q] * j * (0.8 + 0.3 * (1 - s * s)); return true; }); }
  for (let i = 0; i < 46; i++) { const c = hex(["#4a3a30", "#6a5646", "#33271f"][i % 3]), w = rr(2.2, 5.5), b = rr(-3, 3); S.stamp(R() * N, R() * N, R() * 6.28, rr(110, 330), w * 2.2, (p, s, o) => { const q0 = (s * 2.2 - Math.sin(p * 5 + b) * 0.8); if (Math.abs(q0) > 1) return false; const r = Math.sqrt(1 - q0 * q0); o[0] = 2 + r * w * 1.5; const n = noise(p * 40, q0 * 3, 400, 40, 23) * 0.5 + 0.8; for (let q = 0; q < 3; q++) o[q + 1] = c[q] * (0.55 + r * 0.6) * n; return true; }); }
  for (let i = 0; i < 60; i++) { const c = hex(["#8a5a30", "#a37a45", "#6b4a2c", "#7d3f26"][i % 4]), L = rr(50, 92), cu = rr(-0.3, 0.3); S.stamp(R() * N, R() * N, R() * 6.28, L, L * 0.36, (p, s, o) => { const wd = Math.sin(Math.PI * Math.pow(p, 0.8)) * (0.92 + 0.08 * Math.sin(p * 60)); const s1 = s + cu * p; if (Math.abs(s1) > wd) return false; const vein = Math.abs(((p * 9 - Math.abs(s1) * 2.4) % 1) - 0.5); const mid = 1 - ss(0, 0.07, Math.abs(s1)); o[0] = 4 + s1 * s1 * 7 + ss(0.42, 0.5, vein) * 0.9 - mid * 1.4; const d = 0.75 + noise(p * 8, s1 * 5, 90, 90, 24 + (i % 5)) * 0.5 + mid * 0.3; for (let q = 0; q < 3; q++) o[q + 1] = c[q] * d; return true; }); }
  layer(190, 1.08, 4.5);
  S.occlude(5, 0.085, 0.4); S.occlude(26, 0.05, 0.6);
  // moss creeps in as soft patches
  const mA = hex("#20290f"), mB = hex("#66722f");
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, k = y * N + x, p = noise(u * 5, v * 5, 5, 5, 26) + noise(u * 14, v * 14, 14, 14, 27) * 0.4, f0 = noise(u * 46, v * 46, 46, 46, 30) * 0.5 + noise(u * 130, v * 130, 130, 130, 34) * 0.4, m = ss(0.3, 0.42, p + f0 * 0.34); if (m <= 0) continue;
    const f = noise(u * 210, v * 210, 210, 210, 28) * 0.6 + noise(u * 100, v * 100, 100, 100, 29) * 0.6; S.H[k] = mix(S.H[k], 7 + f * 6, m); for (let q = 0; q < 3; q++) S.C[k * 3 + q] = mix(S.C[k * 3 + q], mix(mA[q], mB[q], cl(f + 0.45)), m * 0.92); }
  await S.save("floor", { size: [1024, 1024], strength: 0.4, quality: 74 });
}

// ---------- sword fern: two fronds side by side, tip at the top ----------
{
  const W = 1024, Hh = 3072, S = new Sheet(W * 2, Hh, false);
  const G = ["#3f5f24", "#4c6e2b", "#36541f", "#587a35", "#466428"].map(hex);
  for (let f = 0; f < 2; f++) {
    const cx = W * (f + 0.5), n = f ? 66 : 74, lean = f ? 14 : -10;
    const mx = (y) => cx + Math.sin((y / Hh) * 3 + f) * lean;
    const order = []; for (let i = 0; i < n; i++) for (const sd of [-1, 1]) order.push([i, sd, R()]);
    order.sort((a, b) => b[0] - a[0] || a[2] - b[2]);
    for (const [i, sd] of order) {
      const t = (i + (sd > 0 ? 0.45 : 0)) / n; // pinnae alternate
      const y = Hh - 130 - Math.pow(t, 0.93) * (Hh - 190);
      const shape = Math.pow(Math.sin(Math.PI * cl(0.17 + t * 0.83)), 0.72) * (t > 0.8 ? mix(1, 0.4, (t - 0.8) / 0.2) : 1);
      const L = shape * W * 0.45 * rr(0.92, 1.04) + 10; if (R() < 0.018) continue;
      const wd = 17.5 * (0.55 + shape * 0.55) * rr(0.93, 1.07), ang = (sd > 0 ? 0 : Math.PI) - sd * (0.16 + t * 0.36 + rr(-0.05, 0.05)), bend = rr(0.08, 0.2) * sd;
      const c = G[(R() * 5) | 0], j = rr(0.86, 1.14), old = R() < 0.05, id = i * 2 + (sd > 0 ? 1 : 0), bite = R() < 0.05 ? rr(0.4, 0.8) : 9;
      S.stamp(mx(y), y, ang, L, wd * 2.4, (p, s0, o) => {
        let s = s0 * 2.4 + bend * p * p * 5.2 * -1; // sickle-shaped
        const up = s * sd * -1; // the side that faces the tip
        const tooth = 0.1 * Math.abs(((p * L) / 15) % 1) * (1 - p * 0.6);
        let w = Math.pow(1 - p, 0.42) * (0.86 + tooth) * ss(-0.01, 0.045, p);
        if (up > 0 && p < 0.13) w = Math.max(w, (1 - Math.abs(p - 0.06) / 0.07) * 1.75); // the little hilt that names it
        if (Math.hypot((p - bite) * L / wd, up - 0.9) < 0.55) return false;
        const as = Math.abs(s); if (as > w) return false;
        const e = as / w, rib = 1 - ss(0, 0.09, as), vein = Math.abs((((p * L) / 11 - as * 0.95) % 1 + 1) % 1 - 0.5);
        o[0] = 9 - e * e * 4.5 - rib * 3 + ss(0.36, 0.5, vein) * -1.3 * (1 - e * 0.5) + Math.sin(p * 14 + id) * 0.9 - p * 2;
        const blot = noise(p * 6 + id * 3, s * 2, 997, 97, 31), lt = (0.76 + (1 - e) * 0.2 + rib * 0.42 + ss(0.36, 0.5, vein) * 0.1 + blot * 0.34 + (up > 0 ? 0.07 : -0.05)) * j;
        const br = (old ? 0.75 : 0) + ss(0.86, 1, p) * 0.4 + ss(0.92, 1, e) * 0.18;
        o[1] = mix(c[0] * lt, 0.42 * lt, br * 0.8); o[2] = mix(c[1] * lt, 0.29 * lt, br * 0.7); o[3] = mix(c[2] * lt, 0.13 * lt, br * 0.6);
        o[4] = 1 - ss(0.94, 1, e) * 0.55; return true;
      });
    }
    // the midrib, scaly and brown toward the root
    for (let y = 40; y < Hh; y++) { const t = 1 - y / Hh, w = mix(9.5, 1.6, t); for (let d = -Math.ceil(w); d <= w; d++) { const x = Math.round(mx(y) + d), k = y * W * 2 + x, r = 1 - (d / w) ** 2; if (r <= 0) continue; const sc = noise(x * 0.3, y * 0.09, 999, 999, 33) * 0.35 + 0.85, b = ss(0.7, 0.05, t); S.H[k] = 9 + r * 7; S.A[k] = 1; S.C[k * 3] = mix(0.36, 0.33, b) * sc * (0.6 + r * 0.5); S.C[k * 3 + 1] = mix(0.44, 0.21, b) * sc * (0.6 + r * 0.5); S.C[k * 3 + 2] = mix(0.18, 0.12, b) * sc * (0.6 + r * 0.5); } }
  }
  S.occlude(9, 0.05, 0.5);
  // rain left on the fronds: a dark rim, a bright point, a soft lower glow
  for (let i = 0; i < 520; i++) { const x = R() * W * 2, y = R() * Hh, k = (y | 0) * W * 2 + (x | 0); if (S.A[k] < 0.9) continue; const r = rr(3.5, 9) * (R() < 0.12 ? 1.5 : 1);
    S.stamp(x - r, y, 0, r * 2, r, (p, s, o) => { const u = p * 2 - 1, d = Math.hypot(u, s); if (d > 1) return false; const q = ((y + s * r) | 0) * W * 2 + ((x + u * r) | 0); if (S.A[q] < 0.5) return false; const g = Math.exp(-((u + 0.35) ** 2 + (s + 0.4) ** 2) * 26) * 0.95 + ss(0.2, 0.9, s) * (1 - d) * 0.5; o[0] = 10 + Math.sqrt(1 - d * d) * r * 1.5; const dk = 0.72 + 0.35 * (1 - ss(0.7, 1, d)); o[1] = S.C[q * 3] * dk + g; o[2] = S.C[q * 3 + 1] * dk + g; o[3] = S.C[q * 3 + 2] * dk + g * 0.95; return true; }); }
  S.bleed(30);
  await S.save("fern", { size: [768, 1152], strength: 0.34, quality: 80, alpha: true });
}

// ---------- living redwood spray, for canopy, saplings and understorey ----------
{
  const N = 2048, S = new Sheet(N, N, false), G = ["#35502a", "#41602f", "#2c4524", "#4d6d38"].map(hex);
  let x = N / 2 - 40, y = N - 20, a = -Math.PI / 2 + 0.06; const steps = 23;
  for (let i = 0; i < steps; i++) { const t = i / steps, nx = x + Math.cos(a) * 82, ny = y + Math.sin(a) * 82;
    S.stamp(x, y, a, 86, 9 * (1 - t) + 3, (p, s, o) => { o[0] = 6 * (1 - s * s); const v = 0.6 + 0.5 * (1 - s * s); o[1] = 0.34 * v; o[2] = 0.23 * v; o[3] = 0.15 * v; return true; });
    for (const sd of [-1, 1]) { if (R() < 0.1) continue; const L = Math.sin(Math.PI * cl(0.2 + t * 0.76)) * 820 * rr(0.7, 1.05) + 60, b = a + sd * rr(0.75, 1.05) * (1 - t * 0.35);
      const base = G[(R() * 4) | 0].map((v) => v * rr(0.85, 1.2));
      sprig(S, x, y, b, L, 44, base, 3 + R() * 4, true);
      for (let q = 0.24; q < 0.85; q += rr(0.12, 0.2)) sprig(S, x + Math.cos(b) * L * q, y + Math.sin(b) * L * q, b + (R() < 0.5 ? -1 : 1) * rr(0.5, 0.9), L * rr(0.2, 0.4), 40, base.map((v) => v * rr(0.9, 1.2)), 5 + R() * 4, true); }
    x = nx; y = ny; a += rr(-0.07, 0.07); }
  S.occlude(7, 0.06, 0.45); S.bleed(20);
  await S.save("spray", { size: [768, 768], strength: 0.4, quality: 76, alpha: true, normal: false });
}

// ---------- redwood sorrel: three folded hearts, four plants to a sheet ----------
{
  const N = 1024, S = new Sheet(N, N, false), G = ["#4f7a33", "#5d8a3b", "#446c2e", "#6a8f45"].map(hex);
  for (let g = 0; g < 4; g++) { const cx = (g % 2 + 0.5) * 512, cy = ((g >> 1) + 0.5) * 512, a0 = R() * 6.28, sz = rr(196, 222);
    for (let l = 0; l < 3; l++) { const a = a0 + l * 2.094 + rr(-0.1, 0.1), c = G[(g + l) % 4], j = rr(0.9, 1.1);
      S.stamp(cx, cy, a, sz, sz * 0.66, (p, s, o) => { const w = Math.pow(Math.sin(Math.min(p / 0.72, 1) * Math.PI / 2), 0.9) * Math.sqrt(cl(1 - Math.pow(cl((p - 0.62) / 0.38), 2.4))), as = Math.abs(s), end = 1 - 0.2 * Math.pow(1 - cl(as / 0.42), 1.6); if (as > w * 0.96 || p > end) return false;
        const e = Math.max(as / (w * 0.96 + 1e-3), p / end), rib = 1 - ss(0, 0.035, as), ve = Math.abs((((p * 8 - as * 7) % 1) + 1) % 1 - 0.5); o[0] = 6 - as * 20 + 8 * (1 - as) - rib * 2; const n = noise(p * 9 + l * 7, s * 9, 97, 97, 40 + g) * 0.22; const v = (0.72 + p * 0.22 + (s > 0 ? 0.12 : -0.06) + rib * 0.3 + ss(0.4, 0.5, ve) * 0.09 + n + (p < 0.3 ? 0.12 : 0)) * j; o[1] = c[0] * v; o[2] = c[1] * v; o[3] = c[2] * v; o[4] = 1 - ss(0.95, 1, e) * 0.5; return true; }); } }
  S.occlude(8, 0.04, 0.6); S.bleed(16);
  await S.save("sorrel", { size: [512, 512], strength: 0.3, quality: 80, alpha: true, normal: false });
}

// ---------- moss: colour, with how tall each strand grows in alpha ----------
{
  const N = 768, S = new Sheet(N, N, true), a = hex("#26340f"), b = hex("#73893a"), c = hex("#a3a956");
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const u = x / N, v = y / N, k = y * N + x, n = noise(u * 70, v * 70, 70, 70, 50) * 0.55 + noise(u * 140, v * 140, 140, 140, 51) * 0.5, big = noise(u * 9, v * 9, 9, 9, 52) * 0.5 + 0.5; const h = cl(0.46 + n * 0.85) * mix(0.6, 1, big); S.A[k] = h; S.H[k] = h * 8; for (let q = 0; q < 3; q++) S.C[k * 3 + q] = mix(mix(a[q], b[q], cl(h * 1.15)), c[q], ss(0.7, 1, h) * 0.5) * (0.85 + big * 0.3); }
  await S.save("moss", { size: [512, 512], quality: 78, alpha: true, normal: false });
}

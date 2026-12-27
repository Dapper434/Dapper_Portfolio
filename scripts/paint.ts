import { palette } from "./palette";
import { rng } from "./rng";

// Every wood, leaf and shadow is painted in code. No three.js in here, so it
// can run in a worker while the page is already on screen.

type Ctx = OffscreenCanvasRenderingContext2D | CanvasRenderingContext2D;
type Sheet = OffscreenCanvas | HTMLCanvasElement;

function canvas(w: number, h: number) {
  let c: Sheet;
  if (typeof OffscreenCanvas !== "undefined") c = new OffscreenCanvas(w, h);
  else { c = document.createElement("canvas"); c.width = w; c.height = h; }
  return [c, c.getContext("2d") as Ctx] as const;
}

// the box's own random, so its grain never changes
function rngA(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** blend two colours in linear light */
function mix(a: string, b: string, t: number) {
  const lin = (h: string, i: number) => { const v = parseInt(h.slice(1 + i * 2, 3 + i * 2), 16) / 255; return v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  return "#" + [0, 1, 2].map((i) => {
    const v = lin(a, i) * (1 - t) + lin(b, i) * t;
    return Math.round(255 * (v < 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055)).toString(16).padStart(2, "0");
  }).join("");
}

/** fine wood grain laid over whatever is already on the canvas */
function grain(ctx: Ctx, w: number, h: number, seed: number, dark: string, light: string, alpha = 0.22) {
  const r = rngA(seed);
  for (let i = 0; i < h * 1.4; i++) {
    const y = r() * h;
    const amp = 1 + r() * 4;
    const freq = 0.004 + r() * 0.01;
    const phase = r() * 10;
    ctx.strokeStyle = r() < 0.6 ? dark : light;
    ctx.globalAlpha = alpha * (0.25 + r() * 0.75);
    ctx.lineWidth = 0.5 + r() * 1.4;
    ctx.beginPath();
    for (let x = -4; x <= w + 4; x += 8) {
      const yy = y + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 3.1 + phase) * amp * 0.3;
      if (x === -4) ctx.moveTo(x, yy);
      else ctx.lineTo(x, yy);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** plain lacquered wood for the frames and body: long, quiet grain */
function wood() {
  const base = mix(palette.ink2, palette.ink3, 0.18), dark = palette.ink, light = palette.ink3, seed = 7;
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, c.width, c.height);
  grain(ctx, c.width, c.height, seed, dark, light, 0.28);
  return c;
}

/**
 * Yosegi-zaiku: the Hakone marquetry that covers real himitsu-bako.
 * A tile of uroko (scale) triangles in three woods between bands of
 * thin stripes. The woods are mixes of the palette's inks and rules, with
 * single shu and ai veneers in the stripe bands.
 */
function yosegi() {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const r = rngA(31);
  const woods = [
    mix(palette.rule, palette.paper3, 0.4), // pale hinoki
    mix(palette.ink3, palette.rule, 0.35), // honey
    mix(palette.ink2, palette.ink3, 0.25), // walnut
  ];
  ctx.fillStyle = woods[0];
  ctx.fillRect(0, 0, S, S);

  // stripe band, top of every half tile
  const band = (y0: number) => {
    const rows = [palette.ink, woods[0], palette.shu, woods[0], palette.ink2, woods[1], palette.ink, woods[0], palette.ai, woods[0], palette.ink];
    const hh = [6, 5, 7, 5, 10, 14, 6, 5, 7, 5, 6];
    let y = y0;
    rows.forEach((col, i) => {
      ctx.fillStyle = col;
      ctx.fillRect(0, y, S, hh[i]);
      y += hh[i];
    });
    return y;
  };

  for (const half of [0, S / 2]) {
    const y = band(half);
    const rowsH = S / 2 - (y - half);
    // rows of uroko triangles, close to equilateral
    const n = 15; // 2n divisible by 3 keeps the wood order seamless across the wrap
    const tw = S / n;
    const ROWS = 6;
    const th = rowsH / ROWS;
    // up triangles on whole steps, down triangles on half steps: a seamless tessellation
    for (let row = 0; row < ROWS; row++) {
      const ty = y + row * th;
      for (let k = -1; k < n * 2 + 1; k++) {
        const up = (k + row) % 2 === 0;
        const x = (k * tw) / 2;
        const wood = woods[(((k + row * 2) % 3) + 3) % 3];
        ctx.save();
        ctx.beginPath();
        if (up) {
          ctx.moveTo(x, ty + th);
          ctx.lineTo(x + tw / 2, ty);
          ctx.lineTo(x + tw, ty + th);
        } else {
          ctx.moveTo(x, ty);
          ctx.lineTo(x + tw, ty);
          ctx.lineTo(x + tw / 2, ty + th);
        }
        ctx.closePath();
        ctx.fillStyle = wood;
        ctx.fill();
        ctx.save();
        ctx.clip();
        // grain inside the piece, each piece cut at its own angle
        ctx.translate(x + tw / 2, ty + th / 2);
        ctx.rotate((up ? 1 : -1) * 0.5 + (r() - 0.5) * 0.3);
        ctx.translate(-tw, -th);
        grain(ctx, tw * 2, th * 2, 100 + (k + 2) * 7 + row * 131, palette.ink, palette.paper2, 0.12);
        ctx.restore();
        // the thin glue line between pieces
        ctx.strokeStyle = palette.ink;
        ctx.globalAlpha = 0.35;
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.globalAlpha = 1;
        ctx.restore();
      }
    }
  }
  return c;
}

/**
 * Anisotropy direction maps. RG holds the brushing direction in tangent
 * space, B how strongly the highlight stretches. Circular for the crest,
 * striped for the corner fittings.
 */
function brushed(kind: "circular" | "striped") {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S);
  const r = rngA(kind === "circular" ? 5 : 9);
  const stripes = new Float32Array(S).map(() => 0.65 + r() * 0.35);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      let dx = 1, dy = 0, k = stripes[y];
      if (kind === "circular") {
        const px = x - S / 2 + 0.5, py = y - S / 2 + 0.5;
        const len = Math.hypot(px, py) || 1;
        dx = -py / len;
        dy = px / len;
        k = 0.7 + 0.3 * stripes[Math.min(S - 1, Math.floor(len * 2) % S)];
      }
      const i = (y * S + x) * 4;
      img.data[i] = (dx * 0.5 + 0.5) * 255;
      img.data[i + 1] = (dy * 0.5 + 0.5) * 255;
      img.data[i + 2] = k * 255;
      img.data[i + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}

/** soft round shadow under the box, drawn once */
function shadow() {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(30,26,22,0.55)");
  g.addColorStop(0.45, "rgba(30,26,22,0.22)");
  g.addColorStop(1, "rgba(30,26,22,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  return c;
}

/** one broad leaf with a midrib, light grey-green so instances can tint it */
function leaf() {
  const [c, g] = canvas(64, 64);
  g.fillStyle = "#b9c7a8";
  g.beginPath();
  g.moveTo(32, 63);
  g.bezierCurveTo(4, 46, 8, 16, 32, 1);
  g.bezierCurveTo(56, 16, 60, 46, 32, 63);
  g.fill();
  g.strokeStyle = "#e4ead2";
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(32, 62);
  g.lineTo(32, 6);
  g.stroke();
  g.lineWidth = 1;
  for (let y = 50; y > 14; y -= 9) {
    g.beginPath();
    g.moveTo(16, y - 9);
    g.lineTo(32, y);
    g.lineTo(48, y - 9);
    g.stroke();
  }
  return c;
}

/** a flat-topped acacia, solid enough to read as a silhouette */
function acacia(seed: number) {
  const [c, g] = canvas(512, 384);
  const r = rng(seed);
  const ink = "#8f9c80";
  g.strokeStyle = ink;
  g.fillStyle = ink;
  g.lineCap = "round";
  const tips: [number, number][] = [];
  const limb = (x: number, y: number, a: number, len: number, w: number, d: number) => {
    const nx = x + Math.cos(a) * len;
    const ny = y - Math.sin(a) * len;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo(x + Math.cos(a) * len * 0.4 + (r() - 0.5) * 14, y - Math.sin(a) * len * 0.6, nx, ny);
    g.stroke();
    if (d === 0) return void tips.push([nx, ny]);
    limb(nx, ny, a + 0.32 + r() * 0.24, len * 0.66, w * 0.62, d - 1);
    limb(nx, ny, a - 0.32 - r() * 0.24, len * 0.66, w * 0.62, d - 1);
  };
  limb(256, 383, Math.PI / 2 + (r() - 0.5) * 0.16, 122, 17, 3);
  for (const [x, y] of tips) {
    for (let i = 0; i < 120; i++) {
      // each tip carries a wide, thin cloud of leaves: flat below, ragged above
      const px = x + (r() + r() - 1) * 104;
      const py = Math.min(y + 8, y - 4 - r() * r() * 34 + Math.abs(px - x) * 0.09);
      g.beginPath();
      g.ellipse(px, py, 5 + r() * 9, 2.5 + r() * 3.5, 0, 0, 7);
      g.fill();
    }
  }
  return c;
}

/** Nairobi from the park: KICC, Times Tower, UAP and their neighbours */
function skyline() {
  const W = 2048;
  const H = 320;
  const [c, g] = canvas(W, H);
  const r = rng(11);
  g.fillStyle = "#5d6b60";
  const block = (x: number, w: number, h: number) => g.fillRect(x, H - h, w, h);
  for (let x = 120; x < W - 120; ) {
    const near = 1 - Math.abs(x - W / 2) / (W / 2);
    const w = 16 + r() * 38;
    block(x, w, 16 + near * (30 + r() * 88));
    if (r() < 0.3) block(x + w / 2, 2, 40 + near * 110);
    x += w + r() * 8;
  }
  // KICC: a round shaft, the saucer on top, and its mast
  block(905, 40, 196);
  g.beginPath();
  g.ellipse(925, H - 198, 34, 9, 0, 0, 7);
  g.fill();
  block(899, 52, 206);
  block(923, 4, 246);
  // Times Tower: slim, with a stepped crown
  block(1046, 34, 226);
  block(1053, 20, 244);
  block(1062, 3, 272);
  // UAP Old Mutual Tower: tallest here, with a slanted top
  g.beginPath();
  g.moveTo(1236, H);
  g.lineTo(1236, H - 262);
  g.lineTo(1276, H - 236);
  g.lineTo(1276, H);
  g.fill();
  block(1240, 3, 296);
  return c;
}


export const painters = {
  wood, yosegi, circular: () => brushed("circular"), striped: () => brushed("striped"), shadow,
  leaf, acacia: () => acacia(8), skyline,
} satisfies Record<string, () => Sheet>;
export type Painted = keyof typeof painters;

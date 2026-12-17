import * as THREE from "three";
import { palette } from "./palette";

// Every texture is painted in code at boot. No image files ship.

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return [c, c.getContext("2d")!] as const;
}

// small deterministic random so the box looks the same on every visit
function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mix(a: string, b: string, t: number) {
  return "#" + new THREE.Color(a).lerp(new THREE.Color(b), t).getHexString();
}

/** fine wood grain laid over whatever is already on the canvas */
function grain(ctx: CanvasRenderingContext2D, w: number, h: number, seed: number, dark: string, light: string, alpha = 0.22) {
  const r = rng(seed);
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

function finish(c: HTMLCanvasElement, srgb = true) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

/** plain lacquered wood for the frames and body: long, quiet grain */
export function woodTexture(base: string, dark: string, light: string, seed = 7) {
  const [c, ctx] = canvas(1024, 512);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, c.width, c.height);
  grain(ctx, c.width, c.height, seed, dark, light, 0.28);
  return finish(c);
}

/**
 * Yosegi-zaiku: the Hakone marquetry that covers real himitsu-bako.
 * A tile of uroko (scale) triangles in three woods between bands of
 * thin stripes. The woods are mixes of the palette's inks and rules, with
 * single shu and ai veneers in the stripe bands.
 */
export function yosegiTexture() {
  const S = 1024;
  const [c, ctx] = canvas(S, S);
  const r = rng(31);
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
  return finish(c);
}

/**
 * Anisotropy direction maps. RG holds the brushing direction in tangent
 * space, B how strongly the highlight stretches. Circular for the crest,
 * striped for the corner fittings.
 */
export function brushedTexture(kind: "circular" | "striped") {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const img = ctx.createImageData(S, S);
  const r = rng(kind === "circular" ? 5 : 9);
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
  const t = finish(c, false);
  t.wrapS = t.wrapT = kind === "circular" ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  return t;
}

/** soft round shadow under the box, drawn once */
export function contactShadowTexture() {
  const S = 256;
  const [c, ctx] = canvas(S, S);
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, "rgba(30,26,22,0.55)");
  g.addColorStop(0.45, "rgba(30,26,22,0.22)");
  g.addColorStop(1, "rgba(30,26,22,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

import * as THREE from "three";

// 2D signed-distance shapes, in millimetres. Negative is inside.
export type SDF = (x: number, y: number) => number;

export const circle = (cx: number, cy: number, r: number): SDF => (x, y) =>
  Math.hypot(x - cx, y - cy) - r;

export const ring = (cx: number, cy: number, r: number, w: number): SDF => (x, y) =>
  Math.abs(Math.hypot(x - cx, y - cy) - r) - w / 2;

/** a rhombus (hishi), half-diagonals a (x) and b (y), rotated by `rot` */
export const rhombus = (cx: number, cy: number, a: number, b: number, rot = 0): SDF => {
  const c = Math.cos(rot), s = Math.sin(rot);
  return (x, y) => {
    const px = (x - cx) * c + (y - cy) * s;
    const py = -(x - cx) * s + (y - cy) * c;
    // Inigo Quilez's rhombus distance
    const qx = Math.abs(px), qy = Math.abs(py);
    const h = Math.max(-1, Math.min(1, (a * (a - 2 * qx) - b * (b - 2 * qy)) / (a * a + b * b)));
    const dx = qx - 0.5 * a * (1 - h);
    const dy = qy - 0.5 * b * (1 + h);
    const d = Math.hypot(dx, dy);
    return d * Math.sign(qx * b + qy * a - a * b);
  };
};

/** smooth union with fillet radius k (mm) */
export const smooth = (k: number, ...shapes: SDF[]): SDF => (x, y) => {
  let d = shapes[0](x, y);
  for (let i = 1; i < shapes.length; i++) {
    const b = shapes[i](x, y);
    const h = Math.max(k - Math.abs(d - b), 0) / k;
    d = Math.min(d, b) - h * h * k * 0.25;
  }
  return d;
};

export const union = (...shapes: SDF[]): SDF => (x, y) => {
  let d = Infinity;
  for (const s of shapes) d = Math.min(d, s(x, y));
  return d;
};

export const subtract = (a: SDF, b: SDF): SDF => (x, y) => Math.max(a(x, y), -b(x, y));

/**
 * Trace the zero contour of an SDF with marching squares and return closed
 * loops of points. Bounds are [minX, minY, maxX, maxY] in mm; `step` is the
 * sampling grid size in mm.
 */
export function traceLoops(f: SDF, bounds: [number, number, number, number], step = 0.12): THREE.Vector2[][] {
  const [x0, y0, x1, y1] = bounds;
  const nx = Math.ceil((x1 - x0) / step) + 1;
  const ny = Math.ceil((y1 - y0) / step) + 1;
  const v = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++)
    for (let i = 0; i < nx; i++) {
      // tiny bias so no sample sits exactly on zero
      v[j * nx + i] = f(x0 + i * step, y0 + j * step) + 1e-7;
    }
  const at = (i: number, j: number) => v[j * nx + i];

  // a crossing point lives on a grid edge; key it by that edge
  const pts = new Map<string, THREE.Vector2>();
  const point = (key: string, ax: number, ay: number, va: number, bx: number, by: number, vb: number) => {
    let p = pts.get(key);
    if (!p) {
      const t = va / (va - vb);
      p = new THREE.Vector2(x0 + (ax + (bx - ax) * t) * step, y0 + (ay + (by - ay) * t) * step);
      pts.set(key, p);
    }
    return key;
  };
  const adj = new Map<string, string[]>();
  const link = (a: string, b: string) => {
    (adj.get(a) ?? adj.set(a, []).get(a)!).push(b);
    (adj.get(b) ?? adj.set(b, []).get(b)!).push(a);
  };

  for (let j = 0; j < ny - 1; j++)
    for (let i = 0; i < nx - 1; i++) {
      const a = at(i, j), b = at(i + 1, j), c = at(i + 1, j + 1), d = at(i, j + 1);
      const idx = (a < 0 ? 1 : 0) | (b < 0 ? 2 : 0) | (c < 0 ? 4 : 0) | (d < 0 ? 8 : 0);
      if (idx === 0 || idx === 15) continue;
      const B = () => point(`h${i},${j}`, i, j, a, i + 1, j, b); // bottom edge
      const R = () => point(`v${i + 1},${j}`, i + 1, j, b, i + 1, j + 1, c); // right
      const T = () => point(`h${i},${j + 1}`, i, j + 1, d, i + 1, j + 1, c); // top
      const L = () => point(`v${i},${j}`, i, j, a, i, j + 1, d); // left
      const centre = (a + b + c + d) / 4;
      switch (idx) {
        case 1: case 14: link(L(), B()); break;
        case 2: case 13: link(B(), R()); break;
        case 3: case 12: link(L(), R()); break;
        case 4: case 11: link(R(), T()); break;
        case 6: case 9: link(B(), T()); break;
        case 7: case 8: link(L(), T()); break;
        case 5:
          if (centre < 0) { link(L(), T()); link(B(), R()); } else { link(L(), B()); link(R(), T()); }
          break;
        case 10:
          if (centre < 0) { link(L(), B()); link(R(), T()); } else { link(L(), T()); link(B(), R()); }
          break;
      }
    }

  const seen = new Set<string>();
  const loops: THREE.Vector2[][] = [];
  for (const start of adj.keys()) {
    if (seen.has(start)) continue;
    const loop: THREE.Vector2[] = [];
    let prev = "";
    let cur = start;
    while (cur && !seen.has(cur)) {
      seen.add(cur);
      loop.push(pts.get(cur)!.clone());
      const next = (adj.get(cur) ?? []).find((k) => k !== prev && !seen.has(k));
      prev = cur;
      cur = next ?? "";
    }
    if (loop.length > 8) loops.push(simplify(loop, step * 0.35));
  }
  return loops;
}

/** drop points that sit almost on the line between their neighbours */
function simplify(loop: THREE.Vector2[], tol: number) {
  const out: THREE.Vector2[] = [];
  for (let i = 0; i < loop.length; i++) {
    const a = out.length ? out[out.length - 1] : loop[loop.length - 1];
    const b = loop[i];
    const c = loop[(i + 1) % loop.length];
    const area = Math.abs((b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y));
    const len = a.distanceTo(c) || 1;
    if (area / len > tol || out.length === 0) out.push(b);
  }
  return out;
}

function inside(p: THREE.Vector2, poly: THREE.Vector2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** turn traced loops into THREE.Shapes, nesting holes inside their outlines */
export function loopsToShapes(loops: THREE.Vector2[][]): THREE.Shape[] {
  const depth = loops.map((l, i) => loops.reduce((n, other, k) => (k !== i && inside(l[0], other) ? n + 1 : n), 0));
  const shapes: { shape: THREE.Shape; loop: THREE.Vector2[] }[] = [];
  loops.forEach((l, i) => {
    if (depth[i] % 2 === 0) {
      const pts = THREE.ShapeUtils.isClockWise(l) ? [...l].reverse() : l;
      shapes.push({ shape: new THREE.Shape(pts), loop: l });
    }
  });
  loops.forEach((l, i) => {
    if (depth[i] % 2 === 1) {
      // the smallest outline that contains this hole owns it
      const owner = shapes
        .filter((s) => inside(l[0], s.loop))
        .sort((a, b) => Math.abs(THREE.ShapeUtils.area(a.loop)) - Math.abs(THREE.ShapeUtils.area(b.loop)))[0];
      if (owner) {
        const pts = THREE.ShapeUtils.isClockWise(l) ? l : [...l].reverse();
        owner.shape.holes.push(new THREE.Path(pts));
      }
    }
  });
  return shapes.map((s) => s.shape);
}

/** a rounded rectangle centred on the origin, for slabs and panels */
export function roundedRect(w: number, h: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/** a rounded box, centre (cx, cy), half sizes (hx, hy), corner radius r */
export const box = (cx: number, cy: number, hx: number, hy: number, r = 0): SDF => (x, y) => {
  const qx = Math.abs(x - cx) - hx + r;
  const qy = Math.abs(y - cy) - hy + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
};

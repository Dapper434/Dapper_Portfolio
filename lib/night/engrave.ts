import * as THREE from "three";

// Shallow carving on the box: bands of triangles and diamonds, after the
// geometry of Kenyan beadwork and woven baskets. Each cut is a dark face with
// a thin lit lip, so it reads as depth without any extra texture.

type V = [number, number];

class Cuts {
  private pos: number[] = [];
  private col: number[] = [];
  constructor(private cut: THREE.Color, private lip: THREE.Color) {}

  /** a convex shape, cut into the surface at height z */
  add(pts: V[], z: number, lip = 0.2) {
    for (const [dx, dy, dz, c] of [[lip * 0.7, -lip, 0.02, this.lip], [0, 0, 0.05, this.cut]] as const) {
      for (let i = 1; i < pts.length - 1; i++) for (const p of [pts[0], pts[i], pts[i + 1]]) {
        this.pos.push(p[0] + dx, p[1] + dy, z + dz);
        this.col.push(c.r, c.g, c.b);
      }
    }
  }
  mesh(m: THREE.Material) {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(this.col, 3));
    g.computeVertexNormals();
    const o = new THREE.Mesh(g, m);
    o.receiveShadow = true;
    return o;
  }
}
const material = (metalness: number) => new THREE.MeshPhysicalMaterial({ name: "engraving", vertexColors: true, roughness: 0.72, metalness, side: THREE.DoubleSide });
const wood = material(0);
const brass = material(0.6);

/** a band round the frame of a panel, between its edge and the inlay */
export function engraveFrame(w: number, h: number, inset: number, z: number) {
  const cuts = new Cuts(new THREE.Color("#120b07"), new THREE.Color("#8b6b4c"));
  const c = (inset - 1.5) * 0.52, a = 1.25; // centre line and half height of the band
  const side = (len: number, put: (u: number, v: number) => V) => {
    const run = len - inset * 2 + 1.5, n = Math.round(run / 4.4), p = run / n;
    for (let i = 0; i < n; i++) {
      const u = -run / 2 + (i + 0.5) * p;
      if (i % 4 === 1) cuts.add([put(u - p * 0.34, 0), put(u, -a), put(u + p * 0.34, 0), put(u, a)], z);
      else {
        // two triangles, point to point
        cuts.add([put(u - p * 0.38, -a), put(u + p * 0.38, -a), put(u, -a * 0.14)], z);
        cuts.add([put(u + p * 0.38, a), put(u - p * 0.38, a), put(u, a * 0.14)], z);
      }
    }
  };
  side(w, (u, v) => [u, h / 2 - c + v]);
  side(w, (u, v) => [-u, -h / 2 + c - v]);
  side(h, (u, v) => [w / 2 - c + v, -u]);
  side(h, (u, v) => [-w / 2 + c - v, u]);
  return cuts.mesh(wood);
}

/** the ring round the dial: twelve hours, with triangles walking between them */
export function engraveRing(r0: number, r1: number, z: number) {
  const cuts = new Cuts(new THREE.Color("#2a1c0c"), new THREE.Color("#ffe9b0"));
  const mid = (r0 + r1) / 2, a = (r1 - r0) * 0.3;
  const at = (t: number, r: number): V => [Math.sin(t) * r, Math.cos(t) * r];
  for (let i = 0; i < 48; i++) {
    const t = (i / 48) * Math.PI * 2, d = (Math.PI / 48) * 0.72;
    if (i % 4 === 0) cuts.add([at(t - d, mid), at(t, mid + a * 1.25), at(t + d, mid), at(t, mid - a * 1.25)], z, 0.12);
    else if (i % 2) cuts.add([at(t - d, mid - a), at(t, mid + a), at(t + d, mid - a)], z, 0.12);
    else cuts.add([at(t - d, mid + a), at(t + d, mid + a), at(t, mid - a)], z, 0.12);
  }
  return cuts.mesh(brass);
}

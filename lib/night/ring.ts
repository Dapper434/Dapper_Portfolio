import * as THREE from "three";
import { H, plate, Screen, W, type Front, type ScreenSetup } from "./screen";

const R = 17;

/** The five projects as screens on a ring. The frames belong to the scene;
 *  the pictures and their light are in `front`, drawn sharp on top (screen.ts). */
export function buildRing(shots: string[], setup: ScreenSetup, share: Front) {
  const root = new THREE.Group();
  const STEP = (Math.PI * 2) / shots.length;
  const front = new THREE.Scene();

  const bend = (g: THREE.BufferGeometry, rad: number) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i) / R;
      const d = rad + p.getZ(i);
      p.setXYZ(i, Math.sin(a) * d, p.getY(i), -Math.cos(a) * d);
    }
    g.computeVertexNormals();
    return g;
  };
  const face = bend(plate(false), R), aura = bend(plate(true), R);
  const back = bend(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.35, 28, 1, 1), R + 0.24);
  const board = new THREE.MeshLambertMaterial({ color: "#2a332b" });

  const cards = shots.map((src, i) => {
    const g = new THREE.Group();
    const screen = new Screen(face, aura, src, setup, share);
    front.add(screen.light, screen.mesh);
    g.add(new THREE.Mesh(back, board));
    g.rotation.y = -i * STEP;
    root.add(g);
    return { g, screen };
  });

  const out = {
    root,
    front,
    /** 1 while a project is square in front, 0 between two of them */
    focus: 0,
    start: () => Promise.all(cards.map((c) => c.screen.start())),
    /** fetch the large pictures one after another, the nearest first */
    async sharpen(at: () => number) {
      for (;;) {
        const next = cards.map((c, i) => ({ c, d: Math.abs(i - at()) })).filter((x) => x.c.screen.waiting).sort((a, b) => a.d - b.d)[0];
        if (!next) return;
        await next.c.screen.sharpen();
        await new Promise((r) => setTimeout(r, 60)); // one upload at a time, with frames in between
      }
    },
    dispose() { cards.forEach((c) => c.screen.dispose()); },
    /** at: which project is in front, as a running number; k: 0 away → 1 in place */
    update(at: number, k: number, t: number, moving: boolean, dt: number) {
      root.visible = front.visible = k > 0.01;
      if (!root.visible) return;
      out.focus = k * Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(at - Math.round(at)) * 2.2), 2));
      root.rotation.y = at * STEP + (1 - k) * -1.5;
      cards.forEach((c, i) => {
        // fully lit through the slow part of the turn, dark by the time the next takes over
        const n = Math.min(1, Math.max(0, 1.25 - Math.abs(at - i) * 2)), near = n * n * (3 - 2 * n);
        c.g.position.y = (1 - k) * -26 + (moving ? Math.sin(t * 0.5 + i * 1.9) * 0.16 : 0) + (i % 2 ? 0.5 : -0.3) * (1 - near);
        c.screen.update(near, dt);
      });
      root.updateWorldMatrix(true, true);
      cards.forEach((c) => { for (const m of [c.screen.light, c.screen.mesh]) { m.matrix.copy(c.g.matrixWorld); m.matrixWorldNeedsUpdate = true; } });
    },
  };
  return out;
}

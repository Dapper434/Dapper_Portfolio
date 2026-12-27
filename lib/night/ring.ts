import * as THREE from "three";
import { sway } from "./forest";
import { rng } from "./rng";
import type { Tex } from "./tex";

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EU = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();

/** The five projects as signs on a ring, hung with leaves. */
export function buildRing(shots: string[], time: THREE.IUniform, tex: Tex) {
  const root = new THREE.Group();
  const R = 17;
  const W = 14.4;
  const H = 7.2;
  const STEP = (Math.PI * 2) / shots.length;
  const loader = new THREE.TextureLoader();
  const r = rng(41);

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
  const face = bend(new THREE.PlaneGeometry(W, H, 28, 1), R);
  const back = bend(new THREE.BoxGeometry(W + 0.7, H + 0.7, 0.35, 28, 1, 1), R + 0.24);
  const board = new THREE.MeshLambertMaterial({ color: "#2a332b" });

  const pts: THREE.Vector3[] = [];
  const hw = W / 2 + 0.42;
  const hh = H / 2 + 0.42;
  const edge = (x0: number, y0: number, x1: number, y1: number, n: number) => {
    for (let i = 0; i < n; i++) {
      const x = x0 + ((x1 - x0) * i) / n;
      pts.push(new THREE.Vector3(Math.sin(x / R) * (R - 0.12), y0 + ((y1 - y0) * i) / n, -Math.cos(x / R) * (R - 0.12)));
    }
  };
  edge(-hw, -hh, hw, -hh, 20); edge(hw, -hh, hw, hh, 9); edge(hw, hh, -hw, hh, 20); edge(-hw, hh, -hw, -hh, 9);
  const tube = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, "catmullrom", 0.1), 220, 0.075, 6, true);

  const leafM = new THREE.MeshLambertMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide });
  sway(leafM, time, 0.12, "position.y");
  const leafG = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const greens = ["#6f8a55", "#54704e", "#87a063", "#3f5b41"];

  const cards = shots.map((src, i) => {
    const g = new THREE.Group();
    const map = loader.load(src);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const pic = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, fog: false });
    const neon = new THREE.MeshBasicMaterial({ color: "#FF5277", fog: false });
    const leaves = new THREE.InstancedMesh(leafG, leafM, 90);
    for (let k = 0; k < 90; k++) {
      // garlands over the top corners, trailing down the sides
      const side = r() < 0.5 ? -1 : 1;
      const along = Math.pow(r(), 1.6);
      const top = r() < 0.62;
      const x = side * (top ? hw - along * W * 0.42 : hw + 0.1);
      const y = top ? hh + 0.1 : hh - along * H * 0.95;
      const s = 0.55 + r() * 0.6;
      M.compose(
        P.set(Math.sin(x / R) * (R - 0.2 - r() * 0.3), y, -Math.cos(x / R) * (R - 0.2 - r() * 0.3)),
        Q.setFromEuler(EU.set(2.6 + (r() - 0.5) * 1.6, -x / R + (r() - 0.5) * 1.4, (r() - 0.5) * 1.2, "YXZ")), S.set(s, s, s),
      );
      leaves.setMatrixAt(k, M);
      leaves.setColorAt(k, C.set(greens[(r() * 4) | 0]));
    }
    leaves.frustumCulled = false;
    g.add(new THREE.Mesh(back, board), new THREE.Mesh(face, pic), new THREE.Mesh(tube, neon), leaves);
    g.rotation.y = -i * STEP;
    root.add(g);
    return { g, pic, neon };
  });
  const pink = new THREE.Color("#FF5277");
  const off = new THREE.Color("#3a2a2e");

  return {
    root,
    /** at: which project is in front, as a running number; k: 0 away → 1 in place */
    update(at: number, k: number, t: number, flicker: boolean) {
      root.visible = k > 0.01;
      if (!root.visible) return;
      root.rotation.y = at * STEP + (1 - k) * -1.5;
      cards.forEach((c, i) => {
        const near = Math.max(0, 1 - Math.abs(at - i) * 1.6);
        c.g.position.y = (1 - k) * -26 + Math.sin(t * 0.5 + i * 1.9) * 0.16 + (i % 2 ? 0.5 : -0.3) * (1 - near);
        c.pic.color.setScalar(0.03 + 0.93 * near);
        // the sign in front is the only neon in the scene
        const buzz = flicker && near > 0.05 && near < 0.75 ? (Math.sin(t * 61) * Math.sin(t * 37) > 0.25 ? 0.35 : 1) : 1;
        c.neon.color.copy(off).lerp(pink, near).multiplyScalar(0.35 + near * 2.1 * buzz);
      });
    },
  };
}

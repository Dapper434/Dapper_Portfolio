import * as THREE from "three";
import { roundedRect, slab, type Materials } from "./box";
import { engraveFrame } from "./engrave";

const W = 58, H = 14, D = 34;

/** The drawer nobody mentions. Shut, it is inside the box and out of sight;
 *  open, it slides through the front inlay with a folded note in it. */
export function buildDrawer(m: Materials) {
  const root = new THREE.Group();
  const add = (g: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0) => {
    const o = new THREE.Mesh(g, mat);
    o.position.set(x, y, z);
    o.castShadow = o.receiveShadow = true;
    root.add(o);
    return o;
  };
  // front
  add(slab(roundedRect(W, H, 1), 2.4, 0.4), [m.walnut, m.inkLacquer], 0, 0, -2.4);
  root.add(engraveFrame(W, H, 5.2, 0));
  add(slab(roundedRect(W - 10.4, H - 10.4, 0.5), 0.8, 0.2, 2), [m.yosegi, m.endGrain], 0, 0, -0.2);
  const pull = add(new THREE.SphereGeometry(1.5, 20, 14), m.brassPolished, 0, 0, 1.5);
  pull.scale.z = 0.8;
  // tray
  const t = 1.6, h = H - 3;
  add(new THREE.BoxGeometry(W - 4, t, D), m.walnut, 0, -h / 2 + t / 2, -2.4 - D / 2);
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(t, h, D), m.walnut, s * (W / 2 - 2 - t / 2), 0, -2.4 - D / 2);
  add(new THREE.BoxGeometry(W - 4, h, t), m.walnut, 0, 0, -2.4 - D + t / 2);
  // the note, folded once
  const paper = new THREE.MeshLambertMaterial({ color: "#F9E8E3", side: THREE.DoubleSide });
  for (const s of [-1, 1]) {
    const leaf = add(new THREE.PlaneGeometry(15, 20).rotateX(-Math.PI / 2), paper, s * 7.3, 1.6, -2.4 - D * 0.48);
    leaf.rotation.set(0, 0.12, s * 0.2);
  }
  root.position.set(0, 42, 36.8);
  root.visible = false;
  return {
    root,
    /** k: 0 shut and hidden → 1 open */
    update(k: number) {
      root.visible = k > 0.004;
      root.position.z = 36.8 + k * 27;
    },
  };
}

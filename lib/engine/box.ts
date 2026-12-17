import * as THREE from "three";
import { palette } from "./palette";
import { brushedTexture, woodTexture, yosegiTexture } from "./textures";
import { box, circle, loopsToShapes, rhombus, ring, roundedRect, smooth, subtract, traceLoops, union } from "./sdf";

// The himitsu-bako, built in real millimetres.
//
//   base      120 x 76 x 8      walnut top, shu-lacquered edge
//   core      108 x 64 x 48     the hollow carcass, shu lacquer inside
//   lid       120 x 76 x 8      yosegi inlay, brass crest (the dial)
//   front     120 x 48 x 6      yosegi inlay
//   back      120 x 48 x 6      yosegi inlay
//   right      64 x 48 x 6      yosegi inlay
//   left       64 x 48 x 6      yosegi inlay
//   fittings  4 brass corner brackets on the base
//   hanko     brass seal, 33 tall, waiting inside
//
// Every part has two materials: its face and its edge.

export type PanelId = "lid" | "front" | "right" | "back" | "left";

export type Part = {
  id: PanelId;
  obj: THREE.Object3D;
  base: THREE.Vector3;
  lift: THREE.Vector3;
  baseRot: THREE.Euler;
  liftRot: THREE.Euler;
  /** 1 leaves first and comes back last */
  order: number;
  /** callout anchor in the part's own space */
  anchor: THREE.Vector3;
};

export const BOX = { w: 120, d: 76, h: 64 };

/** extruded slab: shape in XY, thickness along +Z from 0 to t, with a fine bevel */
function slab(shape: THREE.Shape | THREE.Shape[], t: number, bevel: number, segments = 3) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(t - bevel * 2, 0.01),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: segments,
    curveSegments: 10,
  });
  g.translate(0, 0, bevel);
  return g;
}

export type Materials = ReturnType<typeof makeMaterials>;

export function makeMaterials() {
  const wood = woodTexture(new THREE.Color(palette.ink2).lerp(new THREE.Color(palette.ink3), 0.18).getStyle(), palette.ink, palette.ink3, 7);
  wood.repeat.set(1 / 240, 1 / 120);
  const yosegi = yosegiTexture();
  yosegi.repeat.set(1 / 44, 1 / 44); // a fine mosaic that reads as texture, not as shapes
  const circular = brushedTexture("circular");
  const striped = brushedTexture("striped");
  striped.repeat.set(1 / 10, 1 / 10);

  const brassColor = new THREE.Color(palette.gold).lerp(new THREE.Color(palette.paper2), 0.22);

  const m = {
    walnut: new THREE.MeshPhysicalMaterial({ name: "walnut", map: wood, roughness: 0.5, clearcoat: 0.85, clearcoatRoughness: 0.16 }),
    inkLacquer: new THREE.MeshPhysicalMaterial({ name: "ink lacquer", color: palette.ink, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.07 }),
    yosegi: new THREE.MeshPhysicalMaterial({ name: "yosegi", map: yosegi, roughness: 0.55, clearcoat: 0.75, clearcoatRoughness: 0.2 }),
    endGrain: new THREE.MeshPhysicalMaterial({ name: "end grain", color: palette.rule, roughness: 0.6, clearcoat: 0.5, clearcoatRoughness: 0.3 }),
    shu: new THREE.MeshPhysicalMaterial({ name: "shu lacquer", color: palette.shu, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.08 }),
    brassSatin: new THREE.MeshPhysicalMaterial({
      name: "brass satin", color: brassColor, metalness: 1, roughness: 0.3,
      anisotropy: 0.8, anisotropyMap: circular,
    }),
    brassBrushed: new THREE.MeshPhysicalMaterial({
      name: "brass brushed", color: brassColor, metalness: 1, roughness: 0.34,
      anisotropy: 0.75, anisotropyMap: striped,
    }),
    brassPolished: new THREE.MeshPhysicalMaterial({ name: "brass polished", color: brassColor, metalness: 1, roughness: 0.1 }),
  };
  // the crest's anisotropy map covers the crest's own 26 mm
  circular.repeat.set(1 / 26, 1 / 26);
  circular.offset.set(0.5, 0.5);
  return m;
}

/** the mon on the lid: a ring around a four-petal hanabishi, traced from SDFs */
function crestShapes() {
  const petals = [0, 1, 2, 3].map((i) => rhombus(Math.cos((i * Math.PI) / 2) * 4.2, Math.sin((i * Math.PI) / 2) * 4.2, 3.4, 2.1, (i * Math.PI) / 2));
  const flower = subtract(smooth(1.1, circle(0, 0, 2.2), ...petals), circle(0, 0, 0.9));
  const mon = union(ring(0, 0, 11.2, 1.6), flower);
  return loopsToShapes(traceLoops(mon, [-13, -13, 13, 13], 0.1));
}

/** brass L bracket that wraps one base corner; corner at the origin */
function bracketShapes() {
  // shape y maps to world -z once the slab is stood up
  const t = 1.4, leg = 15;
  const L = smooth(0.8, box(-leg / 2 + t / 2, -t / 2, leg / 2 + t / 2, t / 2, 0.4), box(t / 2, leg / 2 - t / 2, t / 2, leg / 2 + t / 2, 0.4));
  return loopsToShapes(traceLoops(L, [-leg - 1, -t - 1, t + 1, leg + 1], 0.08));
}

export function buildBox(m: Materials) {
  const root = new THREE.Group();
  root.name = "himitsu-bako";
  const meshes: THREE.Mesh[] = [];
  const mesh = (g: THREE.BufferGeometry, mats: THREE.Material | THREE.Material[]) => {
    const me = new THREE.Mesh(g, mats);
    me.castShadow = true;
    me.receiveShadow = true;
    meshes.push(me);
    return me;
  };

  // base: walnut top, shu edge band all round
  const baseG = slab(roundedRect(BOX.w, BOX.d, 2.5), 8, 0.6);
  baseG.rotateX(-Math.PI / 2);
  root.add(mesh(baseG, [m.walnut, m.shu]));

  // core: hollow walls; the rim is walnut, every wall face is shu lacquer
  const coreShape = roundedRect(108, 64, 1.5);
  const hole = roundedRect(100, 56, 1);
  coreShape.holes.push(new THREE.Path(hole.getPoints(8).reverse()));
  const coreG = slab(coreShape, 48, 0.3, 2);
  coreG.rotateX(-Math.PI / 2);
  const core = mesh(coreG, [m.walnut, m.shu]);
  core.position.y = 8;
  root.add(core);

  // brass corner brackets
  const bracketG = slab(bracketShapes(), 8, 0.25, 2);
  bracketG.rotateX(-Math.PI / 2);
  const corners: [number, number, number][] = [
    [BOX.w / 2, BOX.d / 2, 0],
    [-BOX.w / 2, BOX.d / 2, -Math.PI / 2],
    [-BOX.w / 2, -BOX.d / 2, Math.PI],
    [BOX.w / 2, -BOX.d / 2, Math.PI / 2],
  ];
  for (const [x, z, ry] of corners) {
    const b = mesh(bracketG, [m.brassBrushed, m.brassPolished]);
    b.position.set(x, 0, z);
    b.rotation.y = ry;
    root.add(b);
  }

  // the hanko waiting inside. Lathe profile runs counter-clockwise so the
  // faces point out.
  const prof = [
    [0, 0], [7.6, 0], [8.2, 0.5], [8.2, 4.5], [7.2, 5.4], [6.4, 9], [6.2, 22],
    [7.4, 27], [7.2, 29.5], [5.6, 31.6], [3, 32.7], [0, 33],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const hankoG = new THREE.LatheGeometry(prof, 48);
  const hanko = mesh(hankoG, m.brassPolished);
  const inkPad = mesh(new THREE.CylinderGeometry(7.9, 7.9, 0.6, 48), m.shu);
  inkPad.position.y = 0.3;
  const hankoGroup = new THREE.Group();
  hankoGroup.add(hanko, inkPad);
  hankoGroup.position.set(0, 8, 0);
  root.add(hankoGroup);

  // panels
  const parts: Part[] = [];
  const panel = (
    id: PanelId, w: number, h: number, t: number, pos: THREE.Vector3, rot: THREE.Euler,
    lift: THREE.Vector3, liftRot: THREE.Euler, order: number,
  ) => {
    const g = new THREE.Group();
    g.name = id;
    const frame = mesh(slab(roundedRect(w, h, id === "lid" ? 2.5 : 1.6), t, 0.55), [m.walnut, m.inkLacquer]);
    g.add(frame);
    const inset = id === "lid" ? 8 : 7;
    const inlay = mesh(slab(roundedRect(w - inset * 2, h - inset * 2, 0.8), 1.4, 0.25, 2), [m.yosegi, m.endGrain]);
    inlay.position.z = t - 0.6; // stands 0.8 proud of the frame
    g.add(inlay);
    // a fine shu line framing the inlay
    const lineShape = roundedRect(w - inset * 2 + 3, h - inset * 2 + 3, 1.4);
    lineShape.holes.push(new THREE.Path(roundedRect(w - inset * 2 + 1, h - inset * 2 + 1, 1).getPoints(6).reverse()));
    const line = mesh(slab(lineShape, 0.5, 0.1, 1), [m.shu, m.shu]);
    line.position.z = t - 0.2;
    g.add(line);
    g.position.copy(pos);
    g.rotation.copy(rot);
    root.add(g);
    parts.push({
      id, obj: g, base: pos.clone(), lift, baseRot: rot.clone(), liftRot, order,
      anchor: new THREE.Vector3(0, 0, t + 2),
    });
    return g;
  };

  const lid = panel("lid", BOX.w, BOX.d, 8, new THREE.Vector3(0, 56, 0), new THREE.Euler(-Math.PI / 2, 0, 0),
    new THREE.Vector3(10, 74, -6), new THREE.Euler(0.16, 0, -0.08), 1.0);
  panel("front", BOX.w, 48, 6, new THREE.Vector3(0, 32, 32), new THREE.Euler(0, 0, 0),
    new THREE.Vector3(0, 4, 74), new THREE.Euler(0.12, 0, 0), 0.8);
  panel("right", 64, 48, 6, new THREE.Vector3(54, 32, 0), new THREE.Euler(0, Math.PI / 2, 0),
    new THREE.Vector3(74, 4, 0), new THREE.Euler(0, 0, -0.12), 0.6);
  panel("back", BOX.w, 48, 6, new THREE.Vector3(0, 32, -32), new THREE.Euler(0, Math.PI, 0),
    new THREE.Vector3(0, 4, -74), new THREE.Euler(-0.12, 0, 0), 0.4);
  panel("left", 64, 48, 6, new THREE.Vector3(-54, 32, 0), new THREE.Euler(0, -Math.PI / 2, 0),
    new THREE.Vector3(-74, 4, 0), new THREE.Euler(0, 0, 0.12), 0.2);

  // the crest sits on the lid's inlay and turns like a dial
  const crestG = slab(crestShapes(), 1.6, 0.18, 2);
  const crest = mesh(crestG, [m.brassSatin, m.brassPolished]);
  crest.position.z = 8 + 0.8;
  lid.add(crest);

  return { root, parts, meshes, crest, hanko: hankoGroup };
}

const ease = (t: number) => {
  t = Math.min(Math.max(t, 0), 1);
  return t * t * (3 - 2 * t);
};

const _q = new THREE.Quaternion();
const _qb = new THREE.Quaternion();
const _e = new THREE.Euler();

/**
 * Staggered explode. e runs 0 → 1; each part gets its own slice, top parts
 * first, so scrolling one project section slides out exactly one panel.
 * Returns each part's own progress.
 */
export function explode(parts: Part[], e: number, span = 0.26) {
  const out: Record<string, number> = {};
  for (const p of parts) {
    // orders run 1.0 → 0.2, so delays run 0 → (1 - span): the last part lands at e = 1
    const delay = ((1 - p.order) / 0.8) * (1 - span);
    const t = ease((e - delay) / span);
    out[p.id] = t;
    p.obj.position.copy(p.base).addScaledVector(p.lift, t);
    _qb.setFromEuler(p.baseRot);
    _e.set(p.liftRot.x * t, p.liftRot.y * t, p.liftRot.z * t);
    _q.setFromEuler(_e);
    p.obj.quaternion.copy(_q).multiply(_qb);
  }
  return out;
}

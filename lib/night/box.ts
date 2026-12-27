import * as THREE from "three";
import { engraveFrame, engraveRing } from "./engrave";
import { palette } from "./palette";
import outlines from "./outlines.json";
import type { Tex } from "./tex";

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
export function slab(shape: THREE.Shape | THREE.Shape[], t: number, bevel: number, segments = 3, curve = 10) {
  const g = new THREE.ExtrudeGeometry(shape, {
    depth: Math.max(t - bevel * 2, 0.01),
    bevelEnabled: true,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: segments,
    curveSegments: curve,
  });
  g.translate(0, 0, bevel);
  return g;
}

export type Materials = ReturnType<typeof makeMaterials>;

export function makeMaterials(tex: Tex) {
  const { wood, yosegi, circular, striped } = tex;
  wood.repeat.set(1 / 240, 1 / 120);
  yosegi.repeat.set(1 / 44, 1 / 44); // a fine mosaic that reads as texture, not as shapes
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

function inside(p: THREE.Vector2, poly: THREE.Vector2[]) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[i], b = poly[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) c = !c;
  }
  return c;
}

/** turn traced loops into THREE.Shapes, nesting holes inside their outlines */
function loopsToShapes(loops: THREE.Vector2[][]): THREE.Shape[] {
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

/** outlines traced ahead of time by scripts/bake-outlines.mjs */
const traced = (loops: number[][]) => loopsToShapes(loops.map((l) => Array.from({ length: l.length / 2 }, (_, i) => new THREE.Vector2(l[i * 2], l[i * 2 + 1]))));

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
  const bracketG = slab(traced(outlines.bracket), 8, 0.25, 2);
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
    g.add(engraveFrame(w, h, inset, t));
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
  const crestG = slab(traced(outlines.crest), 1.6, 0.18, 2);
  const crest = mesh(crestG, [m.brassSatin, m.brassPolished]);
  crest.position.z = 8 + 0.8;
  lid.add(crest);
  // a brass ring round it, cut with the twelve hours
  const plate = new THREE.Shape().absarc(0, 0, 19.2, 0, Math.PI * 2, false);
  plate.holes.push(new THREE.Path().absarc(0, 0, 14.6, 0, Math.PI * 2, true));
  const band = mesh(slab(plate, 0.7, 0.15, 1, 48), [m.brassBrushed, m.brassPolished]);
  band.position.z = 8.7;
  lid.add(band, engraveRing(14.6, 19.2, 9.4));

  return { root, parts, meshes, crest, hanko: hankoGroup };
}

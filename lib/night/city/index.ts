import * as THREE from "three";
import { sway } from "../forest";
import { rng } from "../rng";
import type { Colours } from "../look";
import type { Front } from "../screen";
import type { Tex } from "../tex";
import { buildCode } from "./code";
import { dull, facadeMaterial, FOG_NEEDS, STREET_FOG, type CityAir } from "./facade";
import { AVENUE, FLOOR, KICC, plan, roofMap, type Block } from "./plan";
import { buildStreet, buildTraffic, type Wet } from "./street";

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EU = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();

/** what the wet road mirrors is drawn on this layer */
export const MIRROR = 2;

/** Nairobi at night after rain, 100 mm by 56 mm, in the hollow of the box. */
export function buildCity(time: THREE.IUniform<number>, gg: THREE.IUniform<number>, tex: Tex, wet: Wet, plants: number, cars: boolean, front: Front, colours: Colours) {
  const root = new THREE.Group();
  const seen = new THREE.Group(); // reflected
  const rest = new THREE.Group();
  root.add(seen, rest);
  const r = rng(23);
  const air: CityAir = { lit: { value: 1 }, wet: { value: 1 }, t: time, gg, far: { value: 0 }, layers: { value: 3 }, plain: { value: 0 }, amber: { value: colours.street }, teal: { value: colours.accent }, mist: { value: new THREE.Color() }, sky: { value: new THREE.Color() } };
  const blocks = plan();
  // the KICC's own podium
  const pod: Block = { x: KICC.x, z: KICC.z, w: 5.9, d: 5.3, y: 0, h: 1.96, look: 1, seed: 0.37, lit: 0.42, paint: "#a08672", roof: true };
  blocks.push(pod);

  const place = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, sx: number, sy = sx, sz = sx, ry = 0, rx = 0) =>
    m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, 0, "YXZ")), S.set(sx, sy, sz)));
  const many = (g: THREE.BufferGeometry, m: THREE.Material, n: number, to: THREE.Object3D = rest) => {
    const o = new THREE.InstancedMesh(g, m, n);
    o.frustumCulled = false;
    to.add(o);
    return o;
  };
  const facades = (g: THREE.BufferGeometry, list: Block[], round: boolean) => {
    const look = new Float32Array(list.length * 4), size = new Float32Array(list.length * 3);
    list.forEach((b, i) => { look.set([b.look + Math.min(0.98, b.lit) * 0.5, b.seed, b.x, b.z], i * 4); size.set([b.w, b.h, b.d], i * 3); });
    g.setAttribute("aLook", new THREE.InstancedBufferAttribute(look, 4));
    g.setAttribute("aSize", new THREE.InstancedBufferAttribute(size, 3));
    const o = many(g, facadeMaterial(air, round), list.length, seen);
    list.forEach((b, i) => { place(o, i, b.x, FLOOR + b.y, b.z, b.w, b.h, b.d); o.setColorAt(i, C.set(b.paint)); });
    return o;
  };

  // ---- buildings, nearest the street first so hidden walls cost nothing ----
  blocks.sort((a, b) => b.z - a.z);
  facades(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), blocks, false);

  // ---- KICC: a finned round tower under its wide saucer, and the lily hall ----
  {
    const x = KICC.x + 0.9, z = KICC.z - 0.6, base = 1.96, H = 15.5;
    const shaft: Block = { x, z, w: 3.9, d: 3.9, y: base, h: H, look: 0, seed: 0.61, lit: 0.46, paint: "#7d6a60", roof: false };
    const deck: Block = { x, z, w: 6.1, d: 6.1, y: base + H + 0.95, h: 0.86, look: 2, seed: 0.2, lit: 0.9, paint: "#86736a", roof: false };
    const crown: Block = { x, z, w: 3.6, d: 3.6, y: base + H + 2.05, h: 0.9, look: 1, seed: 0.8, lit: 0.2, paint: "#7d6a60", roof: false };
    facades(new THREE.CylinderGeometry(0.5, 0.5, 1, 40).translate(0, 0.5, 0), [shaft, deck, crown], true);
    const clay = dull(air, { color: "#6b584e", side: THREE.DoubleSide });
    const lathe = (pts: number[][]) => new THREE.LatheGeometry(pts.map(([a, b]) => new THREE.Vector2(a, b)), 40);
    const flare = new THREE.Mesh(lathe([[1.95, 0], [2.1, 0.25], [2.9, 0.8], [3.1, 0.95], [3.05, 0.96]]), clay);
    flare.position.set(x, FLOOR + base + H, z);
    const lid = new THREE.Mesh(lathe([[3.05, 0], [3.3, 0.04], [3.3, 0.2], [1.8, 0.34], [0, 0.34]]), clay);
    lid.position.set(x, FLOOR + base + H + 1.8, z);
    const cap = new THREE.Mesh(lathe([[1.8, 0], [1.95, 0.05], [1.9, 0.18], [0, 0.22]]), clay);
    cap.position.set(x, FLOOR + base + H + 2.95, z);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.09, 3.4, 6), clay);
    mast.position.set(x, FLOOR + base + H + 4.8, z);
    const fins = many(new THREE.BoxGeometry(0.1, H, 0.3).translate(0, H / 2, 0), clay, 26, seen);
    for (let i = 0; i < 26; i++) { const a = (i / 26) * Math.PI * 2; place(fins, i, x + Math.sin(a) * 1.98, FLOOR + base, z + Math.cos(a) * 1.98, 1, 1, 1, a); }
    // the amphitheatre: twelve folded petals closing to a point
    const lily = lathe([[0.95, 0], [1.35, 0.5], [1.5, 1.05], [1.1, 1.9], [0.45, 2.9], [0, 3.5]]);
    const p = lily.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.09 * Math.abs(Math.sin(a * 6)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); }
    lily.computeVertexNormals();
    const hall = new THREE.Mesh(lily, clay);
    hall.position.set(KICC.x - 1.75, FLOOR + base, KICC.z + 1.3);
    seen.add(flare, lid, cap, mast, hall);
  }

  // ---- roofs: water tanks, plant, stair heads, masts ----
  const tops = blocks.filter((b) => b.roof && b !== pod && !blocks.some((o) => o !== b && Math.abs(o.y - b.y - b.h) < 0.01 && Math.abs(o.x - b.x) < 0.5 && Math.abs(o.z - b.z) < 0.5));
  const metal = dull(air, { color: "#ffffff" });
  const tanks = many(new THREE.CylinderGeometry(0.24, 0.24, 0.5, 12).translate(0, 0.25, 0), metal, 150);
  const units = many(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), metal, 210);
  const masts = many(new THREE.CylinderGeometry(0.02, 0.035, 1, 5).translate(0, 0.5, 0), metal, 46);
  const spot = () => { const b = tops[(r() * tops.length) | 0]; return { b, x: b.x + (r() - 0.5) * (b.w - 1), z: b.z + (r() - 0.5) * (b.d - 1), y: FLOOR + b.y + b.h }; };
  for (let i = 0; i < 150; i++) { const s = spot(), k = 0.8 + r() * 0.6; place(tanks, i, s.x, s.y, s.z, k); tanks.setColorAt(i, C.set(r() < 0.75 ? "#17191a" : "#6d7470")); }
  for (let i = 0; i < 210; i++) {
    const s = spot(), hut = i < 60;
    place(units, i, s.x, s.y, s.z, hut ? 0.9 + r() * 0.5 : 0.3 + r() * 0.35, hut ? 0.7 : 0.2 + r() * 0.15, hut ? 0.8 + r() * 0.4 : 0.3 + r() * 0.2);
    units.setColorAt(i, hut ? C.set(s.b.paint).multiplyScalar(0.8) : C.set("#6b6f6c"));
  }
  const high = [...tops].sort((a, b) => b.y + b.h - a.y - a.h).slice(0, 46);
  high.forEach((b, i) => { place(masts, i, b.x + (r() - 0.5) * b.w * 0.5, FLOOR + b.y + b.h, b.z + (r() - 0.5) * b.d * 0.5, 1, 0.8 + r() * 1.8, 1); masts.setColorAt(i, C.set("#5b605d")); });

  // ---- streets, lamps, traffic ----
  rest.add(buildStreet(air, wet));
  const bulb = new THREE.MeshBasicMaterial({ color: colours.street });
  const LAMPS = 44;
  const lamps = many(new THREE.SphereGeometry(0.085, 8, 6), bulb, LAMPS, seen);
  const poles = many(new THREE.CylinderGeometry(0.018, 0.03, 1.7, 5).translate(0, 0.85, 0), metal, LAMPS);
  for (let i = 0; i < LAMPS; i++) {
    const main = i < 22;
    const x = main ? -46 + Math.floor(i / 2) * 9 : -42.2 + ((i - 22) % 11) * 7.6 + 1.1;
    const z = main ? AVENUE + (i % 2 ? 1.75 : -1.75) : (i < 33 ? 0.7 : -13.7) + 1.05;
    place(lamps, i, x, FLOOR + 1.72, z, main ? 1 : 0.8);
    place(poles, i, x, FLOOR, z, 1);
    poles.setColorAt(i, C.set("#3a3f3d"));
  }
  if (cars) seen.add(buildTraffic(air, r));
  const code = cars ? undefined : buildCode(air, front, r);

  // ---- a handful of small shop signs, some asleep ----
  {
    const WORDS = ["CHEMIST", "DUKA", "HOTELI", "BOOKS", "TAILOR", "CHAI", "FRESHA", "PRINT"];
    const cv = document.createElement("canvas");
    cv.width = 256; cv.height = 512;
    const x = cv.getContext("2d")!;
    x.fillStyle = "#000"; x.fillRect(0, 0, 256, 512);
    x.textAlign = "center"; x.textBaseline = "middle"; x.fillStyle = "#fff";
    WORDS.forEach((w, i) => { x.font = "600 40px system-ui, sans-serif"; x.fillText(w, 128, 512 - i * 64 - 31, 236); });
    const words = new THREE.CanvasTexture(cv);
    words.anisotropy = 8;
    const SIGNS = 12, look = new Float32Array(SIGNS * 2);
    const sg = new THREE.BoxGeometry(1.7, 0.42, 0.07);
    const sm = new THREE.ShaderMaterial({
      fog: true, uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      vertexShader: "attribute vec2 aSign; varying vec2 vS, vU; varying vec3 vW, vN; void main(){ vS = aSign; vU = uv; vN = normal; vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }",
      fragmentShader: `uniform sampler2D uWords; uniform vec3 uMist, uTeal; uniform float fogDensity, uLit, uFar, uT; varying vec2 vS, vU; varying vec3 vW, vN;
        ${FOG_NEEDS}
        void main(){ float t = abs(vN.z) > 0.5 ? texture2D(uWords, vec2(vU.x, (vS.x + vU.y) / 8.0)).r : 0.0;
          vec3 c = vS.y > 0.5 ? uTeal : uAmber * 0.8;
          gl_FragColor = vec4(c * (vS.y < 0.25 ? 0.02 : mix(0.16, 1.25, t)) * uLit + 0.004, 1.0); ${STREET_FOG} }`,
    });
    Object.assign(sm.uniforms, { uWords: { value: words }, uMist: air.mist, uTeal: air.teal, uAmber: air.amber, uLit: air.lit, uFar: air.far, uT: air.t, uLayers: air.layers });
    const signs = many(sg, sm, SIGNS, seen);
    const front = blocks.filter((b) => b.y === 0 && b !== pod && Math.abs(Math.abs(b.z - AVENUE) - 7.2) < 1.2).sort((a, b) => a.x - b.x);
    for (let i = 0; i < SIGNS; i++) {
      const b = front[Math.floor(((i + 0.5) / SIGNS) * front.length)], s = b.z < AVENUE ? 1 : -1;
      place(signs, i, b.x + (((i * 37) % 10) / 10 - 0.5) * Math.max(0, b.w - 2), FLOOR + 1.28, b.z + s * (b.d / 2 + 0.05), 1, 1, 1, s > 0 ? 0 : Math.PI);
      look.set([i % 8, [0.4, 0.9, 0.1, 0.4, 0.7][i % 5]], i * 2);
    }
    sg.setAttribute("aSign", new THREE.InstancedBufferAttribute(look, 2));
  }

  // ---- a few acacias, where the pavement is widest ----
  const tree = dull(air, { map: tex.acacia, color: "#3d5136", alphaTest: 0.4, side: THREE.DoubleSide });
  const TREES = 15;
  const trees = many(new THREE.PlaneGeometry(1.33, 1).translate(0, 0.5, 0), tree, TREES * 3);
  for (let i = 0; i < TREES; i++) {
    const on = i < 9;
    const x = on ? -40 + i * 9.4 + r() * 2 : KICC.x + (i % 2 ? 3.1 : -3.1) + (r() - 0.5);
    const z = on ? AVENUE + (i % 2 ? 2.15 : -2.15) : KICC.z + (i - 11.5) * 1.5;
    const h = 2.4 + r() * 1.4, a = r() * 3;
    for (let k = 0; k < 3; k++) place(trees, i * 3 + k, x, FLOOR, z, h, h, h, a + (k * Math.PI) / 3);
  }

  // ---- roof gardens and a little ivy: the city stays green ----
  const leafM = new THREE.MeshLambertMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide }); // in the mist like the roofs it grows on, or it turns to black specks at dawn
  sway(leafM, time, 0.1, "position.y");
  const leaves = many(new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0), leafM, plants);
  const greens = ["#2f3f26", "#263825", "#39482a", "#1f3022"];
  const green = tops.filter((_, i) => i % 3 === 0);
  for (let i = 0; i < plants; i++) {
    const b = green[(r() * green.length) | 0], s = 0.22 + r() * r() * 0.4, side = r() < 0.5 ? -1 : 1, x = r() - 0.5;
    if (r() < 0.62) place(leaves, i, b.x + x * b.w * 0.94, FLOOR + b.y + b.h - 0.06, b.z + side * b.d * (0.36 + r() * 0.1), s, s, s, r() * 6.28, (r() - 0.5) * 1.6);
    else {
      const col = (Math.floor(r() * 2) - 0.5) * 0.6 + (r() - 0.5) * 0.14;
      place(leaves, i, b.x + col * b.w, FLOOR + b.y + b.h - Math.pow(r(), 1.7) * b.h * 0.6, b.z + side * (b.d / 2 + 0.04), s, s, s, side > 0 ? 0 : Math.PI, 2.6 + (r() - 0.5) * 0.6);
    }
    leaves.setColorAt(i, C.set(greens[(r() * 4) | 0]));
  }

  // ---- the walls of the box: mist, and the lights of a city that goes on ----
  const liner = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { mist: air.mist, amber: air.amber, lit: air.lit, far: air.far, lift: { value: 0 }, day: { value: 0 } },
    vertexShader: "varying vec3 p, n; void main(){ p = position; n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 mist, amber; uniform float day, lit, far, lift; varying vec3 p, n;
      float h1(float x){ return fract(sin(x * 91.7) * 4371.3); }
      void main(){
        float up = p.y + 23.8, y = up / 47.6;
        vec3 lac = mix(vec3(0.012, 0.018, 0.015), mist * 0.9, day);
        vec3 c = mix(mist, lac, smoothstep(0.42, 1.0, y) * 0.85);
        c += mist * 0.35 * exp(-up / 9.0); // a little paler low down, so far roofs have something to stand against
        c += amber * (0.012 * exp(-up / 3.0) + 0.2 * exp(-max(up - lift, 0.0) / 4.5) * far) * lit;
        float u = abs(n.x) > 0.5 ? p.z : p.x;
        for (int i = 0; i < 2; i++) {
          float k = float(i), w = 2.6 - k * 0.7, id = floor(u / w + k * 31.0), top = (3.0 + 9.0 * h1(id + k * 7.0) * h1(id * 1.7)) * (1.15 - k * 0.35);
          float in_ = step(up, top); vec2 q = vec2(u, up) / vec2(0.5, 0.62), a = fwidth(q); vec2 f = fract(q);
          float dot_ = step(0.8, h1(floor(q.x) + floor(q.y) * 57.0 + k * 13.0)) * smoothstep(0.25, 0.35, f.x) * smoothstep(0.75, 0.65, f.x) * smoothstep(0.3, 0.4, f.y) * smoothstep(0.8, 0.7, f.y) * (1.0 - smoothstep(0.4, 1.2, max(a.x, a.y)));
          c = mix(c, c * 0.6 + amber * dot_ * step(0.45, h1(id * 3.1)) * 0.4 * lit, in_ * (0.55 + k * 0.3));
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(99.1, 47.6, 55.1), liner);
  walls.position.y = 8 + 23.8;
  // no ceiling: that is where the visitor comes in
  const idx = Array.from(walls.geometry.index!.array);
  walls.geometry.setIndex([...idx.slice(0, 12), ...idx.slice(18)]);
  seen.traverse((o) => o.layers.enable(MIRROR));
  walls.layers.enable(MIRROR);

  return {
    root, walls, air, leaves, code, roofs: roofMap(blocks),
    update(light: number, day: number, mist: THREE.Color, rain: number, far: number) {
      air.far.value = far;
      liner.uniforms.lift.value = root.position.y;
      air.lit.value = light;
      air.wet.value = 0.55 + 0.45 * rain;
      air.mist.value.copy(mist);
      air.sky.value.copy(mist).multiplyScalar(0.55 + day * 0.5);
      bulb.color.copy(colours.street).multiplyScalar(0.1 + 1.9 * light);
      liner.uniforms.day.value = day;
    },
  };
}

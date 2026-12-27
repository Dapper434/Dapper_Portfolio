import * as THREE from "three";
import { rng } from "./rng";
import type { Tex } from "./tex";
import { sway } from "./forest";

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EU = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();
const FLOOR = 8.1;

/** Nairobi, 100 mm by 56 mm, growing over. Lives in the hollow of the box. */
export function buildCity(time: THREE.IUniform, tex: Tex) {
  const root = new THREE.Group();
  const r = rng(17);
  const lit = { value: 1 }; // the windows, 1 at 2am and 0 by sunrise

  // ---- buildings: plain blocks, with windows worked out in the shader ----
  type B = { x: number; z: number; w: number; d: number; h: number };
  const blocks: B[] = [];
  for (let gx = -46; gx <= 46; gx += 7.6) for (let gz = -24.5; gz <= 24.5; gz += 7.2) {
    const plaza = Math.hypot(gx - 13, gz + 9) < 6.2; // KICC stands here
    const avenue = Math.abs(gz - 11.5) < 2.4; // the street the camera flies down
    if (plaza || avenue) continue;
    const two = r() < 0.45;
    const mid = Math.exp(-Math.pow((gx - 8) / 30, 2) - Math.pow((gz + 8) / 20, 2));
    for (let k = 0; k < (two ? 2 : 1); k++) {
      const w = two ? 2.5 : 4.3 + r() * 1.1;
      blocks.push({
        x: gx + (two ? (k - 0.5) * 3 : 0) + (r() - 0.5) * 0.6, z: gz + (r() - 0.5) * 0.8,
        w, d: 3.6 + r() * 1.6, h: 3 + r() * 5 + mid * Math.pow(r(), 1.4) * 17,
      });
    }
  }
  // nothing tall between the visitor and the project signs
  for (const b of blocks) if (Math.abs(b.x) < 17 && b.z > -23 && b.z < 9) b.h = Math.min(b.h, 7 + r() * 3);
  // taller ones step back near the top; others carry a water tank
  for (const b of [...blocks]) {
    if (b.h > 10) blocks.push({ ...b, w: b.w * 0.66, d: b.d * 0.66, h: b.h + 1.6 + r() * 2.4 });
    else if (r() < 0.5) blocks.push({ x: b.x + (r() - 0.5) * b.w * 0.5, z: b.z + (r() - 0.5) * b.d * 0.5, w: 0.9, d: 0.9, h: b.h + 0.75 });
  }
  const wall = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  wall.onBeforeCompile = (s) => {
    s.uniforms.uLit = lit;
    s.vertexShader = "varying vec3 vB; varying vec3 vBN; varying float vSeed;\n" + s.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
       vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
       vB = position * sc; vBN = normal; vSeed = fract(instanceMatrix[3].x * 3.17 + instanceMatrix[3].z * 7.31);`,
    );
    s.fragmentShader = "uniform float uLit; varying vec3 vB; varying vec3 vBN; varying float vSeed;\nfloat h2(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }\n" + s.fragmentShader.replace(
      "#include <emissivemap_fragment>",
      `#include <emissivemap_fragment>
       if (abs(vBN.y) < 0.5) {
         vec2 q = vec2(abs(vBN.x) > 0.5 ? vB.z : vB.x, vB.y) / vec2(0.62, 0.86);
         vec2 id = floor(q); vec2 f = fract(q); vec2 aa = fwidth(q);
         float win = smoothstep(0.2 - aa.x, 0.2 + aa.x, f.x) * smoothstep(0.86 + aa.x, 0.86 - aa.x, f.x) * smoothstep(0.26 - aa.y, 0.26 + aa.y, f.y) * smoothstep(0.8 + aa.y, 0.8 - aa.y, f.y);
         win *= 1.0 - smoothstep(0.5, 1.2, max(aa.x, aa.y)) * 0.6;
         float k = h2(id + vSeed * 97.0);
         float on = step(0.74, k);
         diffuseColor.rgb *= 1.0 - win * 0.55;
         totalEmissiveRadiance += win * on * mix(vec3(1.0, 0.56, 0.2), vec3(1.0, 0.8, 0.5), fract(k * 53.0)) * (0.35 + fract(k * 17.0)) * 1.15 * uLit;
         // street light washing up from the ground
         totalEmissiveRadiance += vec3(0.42, 0.19, 0.06) * exp(-vB.y * 0.8) * 0.34 * uLit;
       }`,
    );
  };
  const cube = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const city = new THREE.InstancedMesh(cube, wall, blocks.length);
  const paint = ["#8d9086", "#a59a8c", "#74807a", "#b3a798", "#6b7570", "#9c8178"];
  blocks.forEach((b, i) => {
    M.compose(P.set(b.x, FLOOR, b.z), Q.identity(), S.set(b.w, b.h, b.d));
    city.setMatrixAt(i, M);
    city.setColorAt(i, C.set(paint[(r() * paint.length) | 0]));
  });
  city.frustumCulled = false;
  root.add(city);

  // ---- KICC: ribbed round tower, saucer, and the lily-shaped amphitheatre ----
  const kicc = new THREE.Group();
  const clay = new THREE.MeshLambertMaterial({ color: "#b58a72" });
  const pale = new THREE.MeshLambertMaterial({ color: "#cbb7a4" });
  const glow = new THREE.MeshBasicMaterial({ color: "#ffb45c" });
  const add = (g: THREE.BufferGeometry, m: THREE.Material, y: number, x = 0, z = 0) => {
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    kicc.add(o);
    return o;
  };
  add(new THREE.CylinderGeometry(1.9, 2, 17, 32), clay, 8.5);
  const rib = new THREE.InstancedMesh(new THREE.BoxGeometry(0.12, 17, 0.3), pale, 24);
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    M.compose(P.set(Math.sin(a) * 2, 8.5, Math.cos(a) * 2), Q.setFromEuler(EU.set(0, a, 0)), S.set(1, 1, 1));
    rib.setMatrixAt(i, M);
  }
  kicc.add(rib);
  for (let f = 1; f < 14; f += 1) if (f % 3) add(new THREE.CylinderGeometry(1.97, 1.97, 0.22, 32, 1, true), glow, f * 1.2);
  add(new THREE.CylinderGeometry(2.9, 2.1, 0.9, 32), pale, 17.4);
  add(new THREE.CylinderGeometry(2.92, 2.92, 0.34, 32, 1, true), glow, 18);
  add(new THREE.CylinderGeometry(2.5, 2.9, 0.5, 32), clay, 18.4);
  add(new THREE.CylinderGeometry(0.05, 0.12, 4.2, 6), pale, 20.7);
  add(new THREE.ConeGeometry(2.1, 3.4, 12), clay, 1.7, -4.3, 2.4);
  kicc.position.set(13, FLOOR, -9);
  root.add(kicc);

  // ---- streets ----
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(100, 56).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#3a4038", roughness: 0.35 }));
  floor.position.y = FLOOR - 0.02;
  root.add(floor);
  // the avenue is wet, and picks up its own street lamps
  const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.11, 6, 5), glow, 22);
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.04, 1.5, 5), new THREE.MeshLambertMaterial({ color: "#5a6058" }), 22);
  for (let i = 0; i < 22; i++) {
    const x = -46 + Math.floor(i / 2) * 9;
    const z = 11.5 + (i % 2 ? 1.75 : -1.75);
    lamps.setMatrixAt(i, M.makeTranslation(x, FLOOR + 1.55, z));
    posts.setMatrixAt(i, M.makeTranslation(x, FLOOR + 0.75, z));
  }
  lamps.frustumCulled = posts.frustumCulled = false;
  root.add(lamps, posts);

  // ---- matatus on the night shift ----
  const bus = new THREE.BoxGeometry(1.7, 0.72, 0.72).translate(0, 0.46, 0);
  const buses = new THREE.InstancedMesh(bus, new THREE.MeshLambertMaterial(), 5);
  const beams = new THREE.InstancedMesh(new THREE.BoxGeometry(1.5, 0.24, 0.75).translate(0.02, 0.62, 0), glow, 5);
  ["#e9c77b", "#c65a4a", "#6f8a55", "#e6d9cc", "#54858a"].forEach((c, i) => buses.setColorAt(i, C.set(c)));
  buses.frustumCulled = beams.frustumCulled = false;
  root.add(buses, beams);

  // ---- what grew over it: leaves on roofs and down the walls ----
  const leafG = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const leafM = new THREE.MeshLambertMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide });
  sway(leafM, time, 0.1, "position.y");
  const N = 9500;
  const leaves = new THREE.InstancedMesh(leafG, leafM, N);
  const greens = ["#8fae6b", "#6f9160", "#a9c07a", "#557a52", "#7c9f74"];
  for (let i = 0; i < N; i++) {
    const b = blocks[(r() * blocks.length) | 0];
    const s = 0.34 + r() * r() * 0.62;
    let x: number, y: number, z: number, rx: number, ry: number;
    if (r() < 0.45) {
      // roof gardens gather at the edges
      const e = r() < 0.7;
      x = b.x + (e ? Math.sign(r() - 0.5) * 0.46 : r() - 0.5) * b.w;
      z = b.z + (r() - 0.5) * b.d;
      y = FLOOR + b.h - 0.1;
      rx = (r() - 0.5) * 1.6;
      ry = r() * 6.28;
    } else {
      // vines: narrow columns that thin out as they fall
      const f = r() < 0.5;
      const col = (Math.floor(r() * 3) / 3 - 0.36) + (r() - 0.5) * 0.13;
      const sgn = r() < 0.5 ? 1 : -1;
      x = b.x + (f ? col * b.w : sgn * (b.w / 2 + 0.05));
      z = b.z + (f ? sgn * (b.d / 2 + 0.05) : col * b.d);
      y = FLOOR + b.h - Math.pow(r(), 1.5) * b.h * 0.8;
      rx = 2.5 + (r() - 0.5) * 0.7;
      ry = (f ? (sgn > 0 ? 0 : Math.PI) : (sgn * Math.PI) / 2) + (r() - 0.5) * 0.9;
    }
    M.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, 0, "YXZ")), S.set(s, s, s));
    leaves.setMatrixAt(i, M);
    leaves.setColorAt(i, C.set(greens[(r() * greens.length) | 0]));
  }
  leaves.frustumCulled = false;
  root.add(leaves);

  // ---- acacias along the avenue and in the gaps ----
  const tm = new THREE.MeshLambertMaterial({ map: tex.acacia, color: "#86a067", alphaTest: 0.4, side: THREE.DoubleSide });
  const tg = new THREE.PlaneGeometry(1.33, 1).translate(0, 0.5, 0);
  const trees = new THREE.InstancedMesh(tg, tm, 60);
  for (let i = 0; i < 30; i++) {
    const on = i < 18;
    const x = on ? -43 + i * 5 + r() : (r() - 0.5) * 92;
    const z = on ? 11.5 + (i % 2 ? 2.1 : -2.1) : -25 + Math.round(r() * 6) * 7.2 + 3.6;
    const h = 3 + r() * 2.2;
    const a = r() * 3;
    for (let k = 0; k < 2; k++) {
      M.compose(P.set(x, FLOOR, z), Q.setFromEuler(EU.set(0, a + (k * Math.PI) / 2, 0)), S.set(h, h, h));
      trees.setMatrixAt(i * 2 + k, M);
    }
  }
  trees.frustumCulled = false;
  root.add(trees);

  // ---- the walls: mist low down, lacquer catching the rim's light above ----
  const liner = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    uniforms: { mist: { value: new THREE.Color() }, neon: { value: 1 }, day: { value: 0 }, pink: { value: new THREE.Color("#FF5277") } },
    vertexShader: "varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: /* glsl */ `
      uniform vec3 mist, pink; uniform float neon, day; varying vec3 p;
      void main(){
        float y = (p.y + 23.8) / 47.6;
        vec3 lac = mix(vec3(0.035, 0.012, 0.016), vec3(0.42, 0.13, 0.12), day);
        vec3 c = mix(mist, lac, smoothstep(0.35, 1.0, y) * 0.85);
        c += pink * neon * (0.5 * pow(y, 7.0) + 0.05 * y * y);
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const walls = new THREE.Mesh(new THREE.BoxGeometry(99.1, 47.6, 55.1), liner);
  walls.position.y = 8 + 23.8;
  // no ceiling: that is where the visitor comes in
  const idx = Array.from(walls.geometry.index!.array);
  walls.geometry.setIndex([...idx.slice(0, 12), ...idx.slice(18)]);

  const amber = new THREE.Color("#ffb45c");
  return {
    root,
    walls,
    update(t: number, light: number, neon: number, day: number, mist: THREE.Color) {
      lit.value = light;
      glow.color.copy(amber).multiplyScalar(0.12 + 1.25 * light);
      liner.uniforms.mist.value.copy(mist);
      liner.uniforms.neon.value = neon;
      liner.uniforms.day.value = day;
      for (let i = 0; i < 5; i++) {
        const dir = i % 2 ? 1 : -1;
        const x = ((((t * (2.1 + i * 0.35) * dir + i * 23) % 98) + 98) % 98) - 49;
        M.makeRotationY(dir > 0 ? 0 : Math.PI).setPosition(x, FLOOR, 11.5 + dir * 0.75);
        buses.setMatrixAt(i, M);
        beams.setMatrixAt(i, M);
      }
      buses.instanceMatrix.needsUpdate = true;
      beams.instanceMatrix.needsUpdate = true;
    },
  };
}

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

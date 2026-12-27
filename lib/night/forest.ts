import * as THREE from "three";
import { rng } from "./rng";
import type { Sheets, Tex } from "./tex";

// An old redwood forest around the box: fluted trunks fading into mist, sword
// fern, a mossy log, sorrel, needle litter, and one low light from the upper
// right. Textures are baked by scripts/bake-forest.mjs. Units are millimetres.

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EU = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();

/** sway whatever grows, more toward its tip (also used by the city's plants) */
export function sway(m: THREE.Material, time: THREE.IUniform, amp: number, height: string) {
  m.onBeforeCompile = (s) => {
    s.uniforms.uT = time;
    s.vertexShader = "uniform float uT;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n${swayCode(amp, height)}`);
  };
}
const swayCode = (amp: number, height: string) => `
  { vec3 o = instanceMatrix[3].xyz; float h = ${height};
    transformed.x += ${amp.toFixed(3)} * h * h * (sin(uT * 1.1 + o.x * 0.013 + o.z * 0.009) + 0.4 * sin(uT * 2.7 + o.z * 0.05)); }`;

/** toward the sun: low, from the upper right, behind the box */
export const SUN = new THREE.Vector3(0.46, 0.44, -0.78).normalize();

export type Air = Record<"t" | "glowK" | "beam", THREE.IUniform<number>> & Record<"sun" | "sky" | "earth" | "neon" | "glow" | "haze", THREE.IUniform<THREE.Color>>;
export const makeAir = (t: THREE.IUniform<number>): Air => {
  const c = () => ({ value: new THREE.Color() });
  // sun, sky and earth light the plants; glow is the mist looking into the sun
  return { t, glowK: { value: 0 }, beam: { value: 0 }, sun: c(), sky: c(), earth: c(), neon: c(), glow: c(), haze: c() };
};

type Nature = { sway?: [number, string]; leaf?: number; moss?: [number, number]; shell?: boolean; ground?: boolean; wet?: number; far?: number };

// One light model for the whole forest, much cheaper than the standard one:
// sun with soft shadow, sky above and litter below, a little of the box's neon,
// and the sheen of wet leaves.
const LIGHT = (o: Nature) => /* glsl */ `
  { vec3 nW = inverseTransformDirection(normal, viewMatrix), V = normalize(cameraPosition - vW);
    float sh = 1.0;
    #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
      vec3 sc = vDirectionalShadowCoord[0].xyz / vDirectionalShadowCoord[0].w;
      if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z < 1.0) {
        float a = interleavedGradientNoise(gl_FragCoord.xy) * 6.283; vec2 r = vec2(cos(a), sin(a)) * 0.0016; sc.z -= 0.0008;
        sh = texture(directionalShadowMap[0], vec3(sc.xy + r * (0.4 + 0.6 * fract(a * 7.0)), sc.z));
      }
    #endif
    float nl = dot(nW, uSunD);
    vec3 lit = uSunC * sh * max(nl, 0.0);
    ${o.leaf ? `lit += uSunC * vec3(1.15, 1.2, 0.5) * (0.35 + 0.65 * sh) * pow(max(-nl * 0.65 + 0.35, 0.0), 2.0) * ${o.leaf.toFixed(2)};` : ""}
    lit += mix(uEarth, uSky, nW.y * 0.5 + 0.5) * gAo;
    vec3 nv = vec3(0.0, 66.0, 6.0) - vW; float nd = length(nv);
    lit += uNeon * max(dot(nW, nv / nd) * 0.7 + 0.3, 0.0) * exp(-nd / 62.0);
    reflectedLight.directDiffuse = diffuseColor.rgb * lit;
    vec3 H = normalize(uSunD + V);
    reflectedLight.indirectDiffuse = (uSunC * sh * pow(max(dot(nW, H), 0.0), 38.0) * 0.32 + uSky * pow(1.0 - abs(dot(nW, V)), 3.0) * 0.14 * gAo) * gWet; }`;

/** what every plant shares: mist that thickens low down and glows sunward,
 *  light passing through leaves, and moss on whatever faces up */
function natural<T extends THREE.MeshLambertMaterial>(m: T, air: Air, moss: THREE.Texture, o: Nature) {
  m.customProgramCacheKey = () => JSON.stringify(o);
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uT: air.t, uSunC: air.sun, uSky: air.sky, uEarth: air.earth, uNeon: air.neon, uGlow: air.glow, uGlowK: air.glowK, uSunD: { value: SUN }, uMoss: { value: moss } });
    s.vertexShader = `uniform float uT; varying vec3 vW; ${o.shell ? "attribute float aShell; attribute vec2 aM; varying float vS; varying float vUp; varying vec2 vM;" : ""}\n` + s.vertexShader
      .replace("#include <begin_vertex>", `#include <begin_vertex>
        ${o.sway ? swayCode(...o.sway) : ""}
        ${o.shell ? "vS = aShell; vUp = normalize(mat3(modelMatrix) * normal).y; transformed += normal * aShell * 7.5 + vec3(0.0, -aShell * aShell * 1.8, 0.0);" : ""}`)
      .replace("#include <fog_vertex>", `#include <fog_vertex>
        { vec4 w = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            w = instanceMatrix * w;
          #endif
          vW = (modelMatrix * w).xyz; ${o.shell ? "vM = aM;" : ""} }`);
    let f = `uniform vec3 uSunC, uSky, uEarth, uNeon, uGlow, uSunD; uniform float uGlowK; uniform sampler2D uMoss; varying vec3 vW; ${o.shell ? "varying float vS; varying float vUp; varying vec2 vM;" : ""}\n` + s.fragmentShader
      .replace("#include <map_fragment>", `float gAo = ${o.leaf && !o.far ? "0.3 + 0.8 * smoothstep(0.0, 0.7, vMapUv.y)" : "1.0"}, gWet = ${(o.wet ?? 0.25).toFixed(2)};\n#include <map_fragment>`)
      .replace("#include <lights_lambert_fragment>", "").replace("#include <lights_fragment_maps>", "").replace("#include <lights_fragment_end>", "")
      .replace("#include <lights_fragment_begin>", LIGHT(o))
      .replace("#include <fog_fragment>", `
        { vec3 rd = vW - cameraPosition; float d = length(rd); rd /= d; float k = d * fogDensity * ${(o.far ?? 1).toFixed(2)};
          float f = 1.0 - exp(-k * k);
          f = max(f, (1.0 - exp(-k * k * 3.2)) * exp(-max(vW.y, 0.0) / 230.0) * 0.8);
          float g = pow(max(dot(rd, uSunD), 0.0), 4.0) * uGlowK;
          gl_FragColor.rgb = mix(gl_FragColor.rgb, mix(fogColor, uGlow, g), f); }`);
    if (o.leaf) f = f.replace("#include <lights_fragment_end>", `#include <lights_fragment_end>
        { vec3 sv = normalize((viewMatrix * vec4(uSunD, 0.0)).xyz);
          float back = pow(clamp(dot(-normal, sv) * 0.65 + 0.35, 0.0, 1.0), 2.0);
          reflectedLight.directDiffuse += diffuseColor.rgb * vec3(1.15, 1.2, 0.5) * uSunC * back * ${o.leaf.toFixed(2)}; }`);
    if (o.moss) f = f.replace("#include <normal_fragment_maps>", `
        vec3 geoN = inverseTransformDirection(normal, viewMatrix);
        #include <normal_fragment_maps>
        { vec4 ms = texture2D(uMoss, vW.xz / 95.0 + vW.y / 160.0); float big = texture2D(uMoss, vW.xz / 900.0 + vW.y / 700.0).a;
          float m = smoothstep(${o.moss[0].toFixed(2)}, ${o.moss[1].toFixed(2)}, geoN.y + (big - 0.5) * 0.9 + (ms.a - 0.5) * 0.5 + 0.35 * exp(-max(vW.y, 0.0) / 130.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, ms.rgb * 0.8, m); gWet *= 1.0 - m; }`);
    if (o.shell) f = f.replace("#include <map_fragment>", `
        { vec4 ms = texture2D(uMoss, vM); float cover = smoothstep(-0.45, 0.2, vUp + (texture2D(uMoss, vM * 0.13).a - 0.5) * 1.5);
          if (ms.a * cover < 0.24 + vS * 0.62) discard;
          diffuseColor.rgb = ms.rgb * (0.6 + 1.5 * vS); gAo = 0.6 + 0.6 * vS; }`);
    if (o.ground) f = f.replace("#include <map_fragment>", `
        { vec2 p = vW.xz; float big = texture2D(uMoss, p / 1700.0).a, mid = texture2D(uMoss, p / 620.0 + 0.3).a;
          // the same litter at two angles, so the eye never finds the tile
          vec4 a = texture2D(map, vMapUv), b = texture2D(map, mat2(0.8, 0.6, -0.6, 0.8) * vMapUv * 0.83 + 0.37);
          vec3 c = mix(a.rgb, b.rgb, smoothstep(0.42, 0.62, mid));
          float tx = -40.0 + 120.0 * sin(p.y * 0.0011) - p.y * 0.09;
          float trail = (1.0 - smoothstep(26.0, 88.0 + 40.0 * mid, abs(p.x - tx))) * smoothstep(-90.0, -260.0, p.y);
          c = mix(c * (0.62 + 0.75 * big), vec3(0.115, 0.078, 0.052) * (0.7 + 0.6 * a.r * 3.0), trail * 0.72);
          diffuseColor.rgb *= c; }`);
    s.fragmentShader = f;
  };
  return m;
}

const trailX = (z: number) => -40 + 120 * Math.sin(z * 0.0011) - z * 0.09;
/** gentle ground: level under the box, rolling further out */
const lay = (x: number, z: number) => {
  const d = Math.hypot(x, z);
  const k = Math.min(1, Math.max(0, (d - 130) / 700));
  const path = Math.exp(-Math.pow((x - trailX(z)) / 90, 2)) * Math.min(1, Math.max(0, (-z - 80) / 300));
  return k * (26 * Math.sin(x * 0.0043 + 1.2) + 22 * Math.sin(z * 0.0037 + x * 0.0016) + 9 * Math.sin(x * 0.013 + z * 0.011)) * (1 - path * 0.8) - path * 7;
};

const breathe = () => new Promise((r) => setTimeout(r, 0));

/** the forest floor: the first thing outside the box that the visitor sees */
export async function buildGround(air: Air, sheets: Sheets) {
  const root = new THREE.Group();
  const [floor, floorN, moss] = await Promise.all([sheets.floor, sheets.floorN, sheets.moss]);
  const nat = (p: THREE.MeshLambertMaterialParameters, o: Nature) => natural(new THREE.MeshLambertMaterial(p), air, moss, o);
  // ---- ground: fine near the box, coarse far away ----
  {
    const A = 110, B = 74, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const d = 6500 * Math.pow(j / B, 2.3), a = (i / A) * Math.PI * 2, x = Math.cos(a) * d, z = Math.sin(a) * d;
      pos.push(x, lay(x, z), z);
      uv.push(x / 430, z / 430);
      if (j < B && i < A) { const k = j * (A + 1) + i; idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, nat({ map: floor, normalMap: floorN, normalScale: new THREE.Vector2(1.5, 1.5), side: THREE.DoubleSide }, { ground: true, wet: 0.35 }));
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.renderOrder = 3; // last: most of it is behind something
    root.add(m);
  }
  return root;
}

/** light: fewer triangles for a phone. The same trees in the same places. */
export async function buildForest(air: Air, sheets: Sheets, tex: Tex, light = false) {
  const root = new THREE.Group();
  const r = rng(29);
  const rr = (a: number, b: number) => a + (b - a) * r();
  const [bark, barkN, fern, fernN, spray, sorrel, moss] = await Promise.all([
    sheets.bark, sheets.barkN, sheets.fern, sheets.fernN, sheets.spray, sheets.sorrel, sheets.moss,
  ]);
  const nat = (p: THREE.MeshLambertMaterialParameters, o: Nature) => natural(new THREE.MeshLambertMaterial(p), air, moss, o);
  const inst = (g: THREE.BufferGeometry, m: THREE.Material, n: number, cast = true) => {
    const i = new THREE.InstancedMesh(g, m, n);
    i.frustumCulled = false;
    i.castShadow = cast;
    i.receiveShadow = true;
    root.add(i);
    return i;
  };
  const put = (m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, sx: number, sy = sx, sz = sx) =>
    m.setMatrixAt(i, M.compose(P.set(x, y, z), Q.setFromEuler(EU.set(rx, ry, rz, "YXZ")), S.set(sx, sy, sz)));

  // ---- trunks: buttressed at the root, no two alike ----
  const trunkGeo = (n: number) => {
    const A = light ? 18 : 30, B = light ? 14 : 26, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    const lobes = [0, 1, 2].map((k) => [3 + k * 2 + (n % 2), rr(0, 6.28), rr(0.5, 1)]);
    const lean = rr(-0.06, 0.06);
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const y = Math.pow(j / B, 2), a = (i / A) * Math.PI * 2;
      const foot = Math.exp(-y * 17), up = Math.exp(-y * 4);
      let w = (1 - y * 0.26) + foot * 0.42;
      for (const [f, ph, am] of lobes) w += Math.cos(a * f + ph + y * 1.6) * am * (0.035 * up + 0.13 * foot);
      pos.push(Math.cos(a) * w + lean * y * y * 9, y, Math.sin(a) * w);
      uv.push((i / A) * 3, y * 7.5 + n * 0.37);
      if (j < B && i < A) { const k = j * (A + 1) + i; idx.push(k, k + A + 1, k + 1, k + 1, k + A + 1, k + A + 2); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    // unit height: work the normals out at real proportions
    g.scale(1, 18, 1); g.computeVertexNormals(); g.scale(1, 1 / 18, 1);
    return g;
  };
  const stand: [number, number, number][] = [
    [452, -520, 138], // the near one, off centre
    [-640, -470, 118], [-820, -900, 215], [930, -980, 205], [-345, -800, 104], [-330, -1390, 150], [210, -1290, 92], [505, -1560, 172], [-1230, -1500, 250],
    [1380, -1640, 260], [-560, -1950, 165], [905, -2300, 210], [-1720, -2300, 300], [-120, -2350, 150], [1900, -2500, 310], [-700, 60, 150], [820, 20, 170],
  ];
  for (let i = 0; i < 74; i++) {
    const z = -1700 - Math.pow(r(), 0.8) * 4600;
    const x = (r() - 0.5) * (2600 - z * 1.5);
    const gap = 210 - z * 0.075; // the trail, and the city at the end of it
    if (Math.abs(x - trailX(z)) < gap || stand.some((s) => Math.hypot(s[0] - x, s[1] - z) < (s[2] + 130) * 1.7)) continue;
    stand.push([x, z, rr(85, 285)]);
  }
  const barkM = nat({ map: bark, normalMap: barkN, normalScale: new THREE.Vector2(2.2, 2.2) }, { moss: [0.62, 1.25] });
  const shades = ["#ffffff", "#e6d9cf", "#d8cfc6", "#f3dfd2", "#c9bfb5"];
  for (let v = 0; v < 4; v++) {
    const mine = stand.filter((_, i) => i % 4 === v).sort((a, b) => b[1] - a[1]);
    const t = inst(trunkGeo(v), barkM, mine.length);
    mine.forEach(([x, z, w], i) => {
      put(t, i, x, lay(x, z) - 14, z, rr(-0.025, 0.025), r() * 6.28, rr(-0.03, 0.03), w * rr(0.93, 1.07), rr(3500, 4600), w);
      t.setColorAt(i, C.set(shades[(r() * 5) | 0]));
    });
  }

  // ---- the fallen log, and cushions of moss: real depth, grown in layers ----
  const SHELLS = light ? 4 : 8;
  const furM = nat({}, { shell: true });
  const fur = (g: THREE.BufferGeometry, wrap?: [number, number]) => {
    const f = g.clone(), p = f.attributes.position, uv = f.attributes.uv;
    f.setAttribute("aM", new THREE.Float32BufferAttribute(Array.from({ length: p.count }, (_, i) => wrap ? [uv.getX(i) * wrap[0], uv.getY(i) * wrap[1]] : [p.getX(i) / 66, p.getZ(i) / 66]).flat(), 2));
    f.setAttribute("aShell", new THREE.InstancedBufferAttribute(Float32Array.from({ length: SHELLS }, (_, i) => (i + 1) / SHELLS), 1));
    const m = new THREE.InstancedMesh(f, furM, SHELLS);
    for (let i = 0; i < SHELLS; i++) m.setMatrixAt(i, M.identity());
    m.frustumCulled = false;
    m.receiveShadow = true;
    root.add(m);
  };
  {
    const A = light ? 26 : 40, B = light ? 30 : 46, L = 640, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) {
      const t = j / B, a = (i / A) * Math.PI * 2;
      const torn = Math.max(0, (t - 0.965) / 0.035); // the broken end
      const w = (47 - t * 11) * (1 + 0.06 * Math.sin(a * 3 + t * 5) + 0.04 * Math.sin(a * 7 + t * 21) + 0.03 * Math.sin(t * 34 + a * 2)) * (1 - torn * 0.72);
      pos.push(t * L + torn * (10 * Math.sin(a * 5) + 6 * Math.sin(a * 11)), Math.sin(a) * w + 7 * Math.sin(t * 3.4), Math.cos(a) * w + 15 * Math.sin(t * 2.2));
      uv.push((i / A) * 2, t * 2.6);
      if (j < B && i < A) { const k = j * (A + 1) + i; idx.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const at = new THREE.Matrix4().compose(new THREE.Vector3(-650, 24, -190), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -0.4, -0.03)), new THREE.Vector3(1, 1, 1));
    g.applyMatrix4(at);
    const log = new THREE.Mesh(g, nat({ map: bark, normalMap: barkN, normalScale: new THREE.Vector2(1.7, 1.7), side: THREE.DoubleSide }, { moss: [0.35, 0.9] }));
    log.castShadow = log.receiveShadow = true;
    log.frustumCulled = false;
    root.add(log);
    fur(g, [2, 3.4]);
  }
  for (const [x, z, w, h] of [[118, 62, 30, 11], [-128, 118, 36, 12], [168, -36, 42, 15], [-92, -104, 50, 20], [-215, 96, 64, 22], [262, 70, 46, 14], [70, -148, 62, 22], [-30, 128, 26, 9], [330, -150, 74, 24], [150, 148, 40, 12]]) {
    const g = new THREE.SphereGeometry(1, light ? 20 : 30, light ? 9 : 14, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 + 0.16 * Math.sin(a * 2 + x) + 0.1 * Math.sin(a * 5 + z);
      p.setXYZ(i, p.getX(i) * w * k, p.getY(i) * h * (1 + 0.14 * Math.sin(a * 3 + p.getY(i) * 4)) - 2, p.getZ(i) * w * k * 0.82);
    }
    g.computeVertexNormals();
    g.translate(x, lay(x, z), z);
    const base = new THREE.Mesh(g, nat({ color: "#2a3614" }, {}));
    base.receiveShadow = true;
    root.add(base);
    fur(g);
  }

  await breathe();
  // ---- sword fern ----
  const frond = (u0: number, stiff: number) => {
    const N = light ? 7 : 13, pos: number[] = [], uv: number[] = [], idx: number[] = [];
    let y = 0, z = 0;
    for (let i = 0; i <= N; i++) {
      const t = i / N, a = stiff - 1.75 * Math.pow(t, 1.35);
      if (i) { y += Math.sin(a) / N; z += Math.cos(a) / N; }
      // folded along the midrib, drooping at the edges
      for (let k = -2; k <= 2; k++) {
        const s = k / 2, w = s * 0.167;
        pos.push(w, y - Math.sin(a - 1.57) * 0 + Math.abs(s) * 0.022 - s * s * (0.035 + 0.03 * t), z);
        uv.push(u0 + 0.25 + s * 0.25, t);
        if (i < N && k < 2) { const q = i * 5 + k + 2; idx.push(q, q + 1, q + 5, q + 1, q + 6, q + 5); }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  };
  const ferns: [number, number, number][] = [
    [-222, 150, 178], [252, 116, 205], // foreground, either side
    [172, -96, 150], [-178, -92, 142], [318, -58, 205], [-330, -120, 190], [92, -262, 140], [-150, -300, 160], [400, -300, 215], [-440, -330, 230], [262, -470, 190],
    [610, -190, 260], [-620, -150, 260], [-250, -640, 200], [640, -700, 250], [230, -820, 210], [-720, -760, 260], [900, -560, 270],
  ];
  while (ferns.length < 58) {
    const z = -500 - Math.pow(r(), 1.2) * 2300, x = (r() - 0.5) * (1500 - z * 1.1);
    if (Math.abs(x - trailX(z)) < 150 || stand.some((s) => Math.hypot(s[0] - x, s[1] - z) < s[2] * 1.3)) continue;
    ferns.push([x, z, rr(170, 300)]);
  }
  const fernM = nat({ map: fern, normalMap: fernN, normalScale: new THREE.Vector2(0.9, 0.9), alphaTest: 0.42, alphaToCoverage: true, side: THREE.DoubleSide }, { sway: [0.018, "uv.y"], leaf: 0.85, wet: 1 });
  const tint = ["#ffffff", "#e9f0d8", "#d7e2c6", "#f4efcf", "#c8d6bd"];
  for (let v = 0; v < 2; v++) {
    const all: [number, number, number, number, number, number][] = [];
    for (const [x, z, s] of ferns) {
      const n = z > -700 ? 17 : 12, turn = r() * 6.28;
      for (let k = 0; k < n; k++) if (k % 2 === v) all.push([x, z, s * rr(0.68, 1.12), turn + (k / n) * 6.28 + rr(-0.24, 0.24), rr(-0.3, 0.2), rr(-0.16, 0.16)]);
    }
    all.sort((a, b) => b[1] - a[1]);
    const f = inst(frond(v * 0.5, v ? 1.32 : 1.12), fernM, all.length);
    all.forEach(([x, z, s, ry, rx, rz], i) => {
      put(f, i, x + Math.sin(ry) * 5, lay(x, z) - 3, z + Math.cos(ry) * 5, rx, ry, rz, s);
      f.setColorAt(i, C.set(tint[(r() * 5) | 0]).multiplyScalar(rr(0.8, 1.05)));
    });
  }

  await breathe();
  // ---- redwood sorrel, in drifts ----
  {
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i < 13; i++) {
      const a = i * 2.4, d = Math.sqrt(i / 13) * 44, s = rr(13, 21), y = rr(7, 21) * (1 - d / 90), v = i % 4, tw = r() * 6.28;
      EU.set(rr(-0.35, 0.35), tw, rr(-0.35, 0.35));
      const k = pos.length / 3;
      for (const [x, z] of [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        P.set(x * s, x ? -s * 0.2 : 0, z * s).applyEuler(EU);
        pos.push(P.x + Math.cos(a) * d, P.y + y, P.z + Math.sin(a) * d);
        uv.push(((v % 2) + 0.5 + x * 0.49) / 2, ((v >> 1) + 0.5 + z * 0.49) / 2);
      }
      idx.push(k, k + 2, k + 1, k, k + 3, k + 2, k, k + 4, k + 3, k, k + 1, k + 4);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = inst(g, nat({ map: sorrel, alphaTest: 0.45, alphaToCoverage: true, side: THREE.DoubleSide }, { leaf: 0.6, wet: 0.5 }), 360);
    const drifts = [[-150, 60], [165, 88], [205, -10], [-120, -150], [130, -190], [-290, 170], [310, 190], [-60, 178], [-400, -90], [420, -140], [240, -330], [-280, -480], [520, -480], [-560, -560]];
    for (let i = 0; i < 360; i++) {
      const [dx, dz] = drifts[i % drifts.length], a = r() * 6.28, d = Math.pow(r(), 0.7) * (70 + (i % drifts.length) * 14);
      let x = dx + Math.cos(a) * d; const z = dz + Math.sin(a) * d * 0.7;
      if (Math.abs(x) < 108 && Math.abs(z) < 84) x = Math.sign(x || 1) * rr(112, 170);
      const s = rr(0.36, 0.62);
      put(m, i, x, lay(x, z) - 2, z, 0, r() * 6.28, 0, s);
      m.setColorAt(i, C.set(tint[(r() * 5) | 0]).multiplyScalar(rr(0.75, 1.05)));
    }
  }

  await breathe();
  // ---- boughs overhead, young growth between the trunks ----
  {
    const g = new THREE.PlaneGeometry(1, 1, 4, 7).translate(0, 0.5, 0);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setXYZ(i, x, y - y * y * 0.12, y * y * 0.42 - x * x * 0.35); }
    g.computeVertexNormals();
    const m = nat({ map: spray, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide }, { sway: [0.02, "uv.y"], leaf: 0.7 });
    const list: number[][] = [];
    // hanging into the top of the frame, uneven left to right
    for (const [x, y, z, s, ry] of [[-470, 640, -330, 420, 2.4], [-330, 700, -420, 380, 3.3], [610, 640, -420, 460, 3.9], [360, 720, -560, 400, 2.9], [760, 560, -500, 420, 4.3], [-700, 560, -520, 460, 2.0], [-560, 480, -90, 330, 1.7]]) list.push([x, y, z, 2.2, ry, rr(-0.3, 0.3), s]);
    for (const [x, z, w] of stand) {
      if (z > -480) continue;
      const n = 3 + ((r() * 4) | 0);
      for (let k = 0; k < n; k++) { const a = r() * 6.28; list.push([x + Math.cos(a) * w * 0.8, rr(520, 1700), z + Math.sin(a) * w * 0.8, rr(1.7, 2.3), Math.PI / 2 - a, rr(-0.3, 0.3), rr(420, 860)]); }
    }
    for (let i = 0; i < 30; i++) {
      const z = -620 - r() * 2100, x = (r() - 0.5) * (1700 - z);
      if (Math.abs(x - trailX(z)) < 230) continue;
      const s = rr(230, 480), t = r() * 6.28;
      for (let k = 0; k < 6; k++) list.push([x, lay(x, z) + s * k * 0.13, z, rr(0.5, 0.95), t + k * 2.3, rr(-0.2, 0.2), s * (1 - k * 0.1)]);
    }
    list.sort((a, b) => b[2] - a[2]);
    const b = inst(g, m, list.length, false);
    b.renderOrder = 2;
    list.forEach(([x, y, z, rx, ry, rz, s], i) => { put(b, i, x, y, z, rx, ry, rz, s); b.setColorAt(i, C.set(tint[(r() * 5) | 0]).multiplyScalar(rr(0.7, 1))); });

    // a canopy nobody sees, only its dappled shade
    const holes = spray.clone();
    holes.needsUpdate = true;
    holes.repeat.set(4, 4);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(2200, 2200).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: holes, alphaTest: 0.5, colorWrite: false, depthWrite: false, side: THREE.DoubleSide }));
    roof.position.copy(SUN).multiplyScalar(1150);
    roof.castShadow = true;
    roof.frustumCulled = false;
    root.add(roof);
  }

  // ---- the city at the end of the trail, and the hills behind it ----
  {
    const sky = new THREE.Mesh(new THREE.PlaneGeometry(2500, 390), nat({ map: tex.skyline, color: "#6f7d78", alphaTest: 0.35 }, { far: 0.3 }));
    sky.position.set(300, 175, -5200);
    root.add(sky);
    const hill = new THREE.Shape();
    hill.moveTo(-6500, -200);
    for (let i = 0; i <= 130; i++) { const x = -6500 + i * 100; hill.lineTo(x, 150 + Math.pow(Math.abs(Math.sin((x / 900) * 1.57)), 1.4) * 220 * Math.exp(-Math.pow((x + 500) / 2500, 2)) + Math.sin(x * 0.0017) * 45); }
    hill.lineTo(6500, -200);
    const hills = new THREE.Mesh(new THREE.ShapeGeometry(hill), nat({ color: "#6d807b" }, { far: 0.36 }));
    hills.position.z = -6200;
    root.add(hills);
  }

  // ---- where the redwoods thin out, the highlands begin: a few acacias ----
  {
    const m = nat({ map: tex.acacia, color: "#33443d", alphaTest: 0.35, side: THREE.DoubleSide }, { far: 0.62 });
    const spots = [[-250, -2550, 620], [560, -2900, 760], [-20, -3500, 820], [940, -3700, 980], [-560, -3300, 700]];
    const a = inst(new THREE.PlaneGeometry(1.33, 1).translate(0, 0.5, 0), m, spots.length, false);
    spots.forEach(([x, z, s], i) => { put(a, i, x, lay(x, z) - 20, z, 0, i % 2 ? Math.PI : 0, 0, s); a.setColorAt(i, C.set("#ffffff")); });
  }

  // ---- mist lying between the rows of trees ----
  const veil = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: air.t, haze: air.haze, glow: air.glow, glowK: air.glowK, sun: { value: SUN } },
    vertexShader: "varying vec2 u; varying vec3 w; void main(){ u = uv; vec4 p = modelMatrix * vec4(position, 1.0); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }",
    fragmentShader: /* glsl */ `
      uniform float uT, glowK; uniform vec3 haze, glow, sun; varying vec2 u; varying vec3 w;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.99, 78.23))) * 43758.5); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h(i), h(i + vec2(1,0)), f.x), mix(h(i + vec2(0,1)), h(i + 1.0), f.x), f.y); }
      void main(){
        vec2 p = w.xy / vec2(620.0, 300.0) + vec2(uT * 0.012, w.z * 0.01);
        float d = n(p) * 0.6 + n(p * 2.3 + 7.0 - uT * 0.01) * 0.4;
        float a = smoothstep(0.22, 0.85, d) * smoothstep(1.0, 0.25, u.y) * smoothstep(0.0, 0.1, u.x) * smoothstep(1.0, 0.9, u.x) * 0.62;
        float g = pow(max(dot(normalize(w - cameraPosition), sun), 0.0), 4.0) * glowK;
        gl_FragColor = vec4(mix(haze, glow, g), a);
      }`,
  });
  for (const [z, w, h] of [[-640, 3000, 420], [-1150, 4600, 640], [-2100, 8000, 950]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), veil);
    m.position.set(0, h / 2 - 40, z);
    root.add(m);
  }

  // ---- shafts of light through the canopy ----
  {
    const N = 15, pos: number[] = [], at: number[] = [], wd: number[] = [], idx: number[] = [];
    for (let i = 0; i < N; i++) {
      const z = -120 - Math.pow(i / N, 1.2) * 1700, x = trailX(z) + rr(-260, 420) + i * 8, w = rr(16, 58) * (1 - z / 1500);
      for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) { pos.push(a, b, i * 1.7); at.push(x, -20, z); wd.push(w); }
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("at", new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute("wd", new THREE.Float32BufferAttribute(wd, 1));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { uT: air.t, k: air.beam, glow: air.glow, sun: { value: SUN } },
      vertexShader: /* glsl */ `
        attribute vec3 at; attribute float wd; uniform vec3 sun; varying vec2 u; varying float s, d;
        void main(){ vec3 c = at + sun * position.y * 2100.0; vec3 v = cameraPosition - c; d = length(v);
          vec3 side = normalize(cross(sun, v)); c += side * position.x * wd * (0.8 + position.y * 0.5);
          u = vec2(position.x, position.y); s = position.z; gl_Position = projectionMatrix * viewMatrix * vec4(c, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uT, k; uniform vec3 glow; varying vec2 u; varying float s, d;
        void main(){ float e = 1.0 - u.x * u.x; e *= e;
          float streak = 0.62 + 0.38 * sin(u.x * 7.0 + s * 9.0) * sin(u.x * 3.1 - s * 4.0);
          float drift = 0.7 + 0.3 * sin(uT * 0.17 + s * 3.0);
          float a = e * streak * drift * smoothstep(0.0, 0.07, u.y) * smoothstep(1.0, 0.3, u.y) * smoothstep(150.0, 420.0, d);
          gl_FragColor = vec4(glow * a * k, 1.0); }`,
    }));
    m.frustumCulled = false;
    m.renderOrder = 6;
    root.add(m);
  }

  return { root };
}

/** dust and fern spores hanging in the air: tiny, dull, and only bright in the light */
export function makeSpores(count: number, t: THREE.IUniform<number>) {
  const r = rng(77), pos = new Float32Array(count * 3), ph = new Float32Array(count);
  for (let i = 0; i < count; i++) { pos.set([(r() - 0.5) * 900, r() * 330 + 4, 260 - r() * 1000], i * 3); ph[i] = r() * 60; }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("ph", new THREE.BufferAttribute(ph, 1));
  const o = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { t, k: { value: 0 }, scale: { value: 450 }, color: { value: new THREE.Color("#efe3c4") } },
    vertexShader: /* glsl */ `
      attribute float ph; uniform float t, scale; varying float a;
      void main(){ vec3 p = position + vec3(sin(t * 0.11 + ph) * 16.0, sin(t * 0.07 + ph * 2.0) * 12.0, cos(t * 0.09 + ph) * 14.0);
        vec4 v = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * v; gl_PointSize = clamp((0.9 + fract(ph) * 1.3) * scale / -v.z, 1.2, 5.0);
        a = pow(0.5 + 0.5 * sin(p.x * 0.021 + p.y * 0.017 + ph * 0.1), 3.0) * smoothstep(60.0, 170.0, -v.z); }`,
    fragmentShader: "uniform vec3 color; uniform float k; varying float a; void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(color, a * k * smoothstep(1.0, 0.25, d)); }",
  }));
  o.frustumCulled = false;
  return o;
}

import * as THREE from "three";
import { FOG_NEEDS, STREET_FOG, type CityAir } from "./facade";
import { AVENUE, FLOOR, KICC } from "./plan";

export type Wet = { map: THREE.IUniform<THREE.Texture | null>; view: THREE.IUniform<THREE.Matrix4>; on: THREE.IUniform<number> };

/** Wet asphalt. The reflection is blurred by how rough the road is, so only
 *  the puddles are ever a mirror. */
export function buildStreet(air: CityAir, wet: Wet) {
  const g = new THREE.PlaneGeometry(100, 56).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    fog: true,
    uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
    vertexShader: /* glsl */ `
      uniform mat4 uView; varying vec3 vW; varying vec4 vR;
      void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; vR = uView * w; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 fogColor, uSky, uMist, uTeal; uniform float fogDensity, uLit, uWet, uT, uOn, uFar; uniform sampler2D uMap; varying vec3 vW; varying vec4 vR;
      ${FOG_NEEDS}
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.0), f.x), f.y); }
      float line(float d, float w, float aa){ return 1.0 - smoothstep(w, w + aa, abs(d)); }
      void main(){
        vec2 p = vW.xz; float aa = length(fwidth(p)) + 0.01;
        // the grid: how far from the nearest street, along each axis
        float cx = abs(mod(p.x + 46.0, 7.6) - 3.8), cz = abs(mod(p.y + 24.5, 7.2) - 3.6);
        float ave = abs(p.y - ${AVENUE.toFixed(1)});
        float road = max(max(1.0 - smoothstep(0.82, 0.82 + aa, cx), 1.0 - smoothstep(0.78, 0.78 + aa, cz)), 1.0 - smoothstep(1.42, 1.42 + aa, ave));
        float plaza = 1.0 - smoothstep(2.9, 2.9 + aa, length(p - vec2(${KICC.x.toFixed(1)}, ${KICC.z.toFixed(1)})));
        road *= 1.0 - plaza;
        float grain = n2(p * 26.0) * 0.5 + n2(p * 9.0) * 0.5;
        vec3 tar = vec3(0.022, 0.024, 0.026) * (0.65 + grain * 0.8);
        vec2 slab = abs(fract(p * 1.6) - 0.5);
        vec3 walk = vec3(0.1, 0.094, 0.085) * (0.7 + grain * 0.5) * (1.0 - 0.3 * smoothstep(0.46, 0.5, max(slab.x, slab.y)) * (1.0 - smoothstep(0.1, 0.4, aa)));
        vec3 c = mix(walk, tar, road);
        // paint: a broken centre line and edge lines on the avenue
        float paint = line(ave, 0.03, aa) * step(0.45, fract(p.x * 0.42)) + line(ave - 1.28, 0.022, aa) + line(ave - 0.68, 0.02, aa) * step(0.6, fract(p.x * 0.42));
        c = mix(c, vec3(0.34, 0.33, 0.3), clamp(paint, 0.0, 1.0) * step(ave, 1.42) * (0.12 + 0.2 * grain));
        // pools of light under the lamps
        vec2 lp = vec2(mod(p.x + 46.0 + 4.5, 9.0) - 4.5, ave - 1.75);
        float pool = exp(-dot(lp, lp) * 0.55) + exp(-ave * ave * 0.14) * 0.07 + 0.03;
        vec3 lit = uAmber * pool * (6.0 + 3.0 * uFar) * uLit + uSky * 0.45;
        vec3 V = normalize(cameraPosition - vW);
        // water: roughness from the grain, near zero in the puddles
        float puddle = smoothstep(0.56, 0.66, n2(p * 0.62 + 3.0) * 0.72 + n2(p * 2.3) * 0.28) * uWet;
        float rough = mix(mix(0.85, 0.42, road), 0.03, puddle);
        vec2 rip = vec2(n2(p * 7.0 + uT * 0.9) - 0.5, n2(p * 7.0 - uT * 0.8 + 9.0) - 0.5);
        vec2 cell = floor(p * 1.5), q = fract(p * 1.5) - 0.5; float age = fract(uT * 0.9 + h2(cell)); float d = length(q);
        rip += puddle * normalize(q + 1e-4) * sin((d - age * 0.5) * 60.0) * exp(-abs(d - age * 0.5) * 26.0) * (1.0 - age) * 1.6 * step(0.35, h2(cell + 7.0));
        float fr = 0.035 + 0.965 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
        vec3 seen = uSky * 1.3;
        if (uOn > 0.5) {
          vec2 uv = vR.xy / vR.w; float far = clamp(length(cameraPosition - vW) / 40.0, 0.0, 1.0);
          uv += rip * (0.006 + 0.022 * rough) * (1.0 - far * 0.6);
          float lod = rough * 5.0;
          // rough water drags reflections toward the viewer
          vec3 r0 = textureLod(uMap, uv, lod).rgb;
          vec3 r1 = textureLod(uMap, uv + vec2(0.0, 0.035 * rough), lod + 0.6).rgb;
          vec3 r2 = textureLod(uMap, uv - vec2(0.0, 0.03 * rough), lod + 0.6).rgb;
          seen = (r0 * 2.0 + r1 + r2) * 0.25;
          // wet tar gives back two colours only: the street's amber and the city's teal
          float bright = max(seen.r, max(seen.g, seen.b));
          seen = bright * mix(uTeal / max(uTeal.g, uTeal.b), uAmber / uAmber.r, smoothstep(-0.05, 0.25, (seen.r - seen.b) / max(bright, 1e-4)));
        }
        float shine = uWet * mix(mix(0.25, 0.95, road), 1.0, puddle);
        vec3 col = c * lit * (1.0 - 0.45 * uWet * road) + seen * clamp(fr * 2.7 + 0.075 * uWet, 0.0, 1.0) * shine;
        gl_FragColor = vec4(col, 1.0);
        ${STREET_FOG}
      }`,
  });
  Object.assign(m.uniforms, { uLit: air.lit, uWet: air.wet, uT: air.t, uSky: air.sky, uMap: wet.map, uView: wet.view, uOn: wet.on, uFar: air.far, uMist: air.mist, uLayers: air.layers, uAmber: air.amber, uTeal: air.teal });
  const o = new THREE.Mesh(g, m);
  o.position.y = FLOOR - 0.02;
  o.frustumCulled = false;
  return o;
}

/** Night traffic as light: soft white one way, soft red the other. */
export function buildTraffic(air: CityAir, r: () => number) {
  const lanes: { axis: 0 | 1; at: number; dir: number; speed: number; n: number }[] = [];
  for (const [o, s] of [[-1.0, 1], [-0.36, 1], [0.36, -1], [1.0, -1]] as const) lanes.push({ axis: 0, at: AVENUE + o, dir: s, speed: 5.5 + r() * 3, n: 9 });
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) if (Math.abs(-20.9 + i * 7.2 - AVENUE) > 3) lanes.push({ axis: 0, at: -20.9 + i * 7.2 + s * -0.34, dir: s, speed: 3 + r() * 2.5, n: 4 });
  for (let i = 0; i < 12; i += 2) for (const s of [-1, 1]) lanes.push({ axis: 1, at: -42.2 + i * 7.6 + s * 0.34, dir: s, speed: 2.6 + r() * 2, n: 2 });
  const lane: number[] = [], move: number[] = [];
  for (const l of lanes) for (let i = 0; i < l.n; i++) { lane.push(l.axis, l.at, l.dir, r()); move.push(l.speed, (i + r() * 0.6) / l.n); }
  const n = move.length / 2;
  const attrs = (g: THREE.InstancedBufferGeometry) => {
    g.setAttribute("aLane", new THREE.InstancedBufferAttribute(new Float32Array(lane), 4));
    g.setAttribute("aMove", new THREE.InstancedBufferAttribute(new Float32Array(move), 2));
    g.instanceCount = n;
    return g;
  };
  const GO = /* glsl */ `
    attribute vec4 aLane; attribute vec2 aMove; uniform float uT;
    vec3 place(vec3 p){ float L = aLane.x < 0.5 ? 100.0 : 56.0; float s = (fract(aMove.y + uT * aMove.x / L) - 0.5) * L * aLane.z;
      vec3 q = vec3(p.x * aLane.z, p.y, p.z * aLane.z); // the car points along +x
      return aLane.x < 0.5 ? vec3(s + q.x, ${FLOOR.toFixed(1)} + q.y, aLane.y + q.z) : vec3(aLane.y - q.z, ${FLOOR.toFixed(1)} + q.y, s + q.x); }`;
  const root = new THREE.Group();

  // a low dark car, just enough to block the light behind it
  const body = new THREE.InstancedBufferGeometry();
  {
    const a = new THREE.BoxGeometry(1.15, 0.2, 0.46).translate(0, 0.17, 0), b = new THREE.BoxGeometry(0.58, 0.17, 0.4).translate(-0.06, 0.35, 0);
    const pos: number[] = [], idx: number[] = [];
    for (const x of [a, b]) { const o = pos.length / 3; pos.push(...x.attributes.position.array); idx.push(...Array.from(x.index!.array, (i) => i + o)); }
    body.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    body.setIndex(idx);
  }
  const cars = new THREE.Mesh(attrs(body), new THREE.ShaderMaterial({
    uniforms: { uT: air.t, uSky: air.sky, uLit: air.lit },
    vertexShader: `${GO}\n varying float vY, vK; void main(){ vY = position.y; vK = aLane.w; gl_Position = projectionMatrix * modelViewMatrix * vec4(place(position), 1.0); }`,
    fragmentShader: "uniform vec3 uSky; uniform float uLit; varying float vY, vK; void main(){ vec3 c = mix(vec3(0.035, 0.036, 0.04), vec3(0.15, 0.145, 0.14), step(0.55, vK)); gl_FragColor = vec4(c * (vec3(1.0, 0.6, 0.3) * uLit + uSky) * (0.4 + vY * 1.6), 1.0); }",
  }));
  cars.frustumCulled = false;

  // lamps, and the long soft streak a camera leaves behind them
  const quad = new THREE.InstancedBufferGeometry();
  const pos: number[] = [], part: number[] = [], idx: number[] = [];
  const sheet = (x0: number, x1: number, z: number, y: number, kind: number, flat: boolean, w: number) => {
    const o = pos.length / 3;
    for (const [u, v] of [[0, -1], [1, -1], [0, 1], [1, 1]]) { pos.push(x0 + (x1 - x0) * u, y + (flat ? 0 : v * w), z + (flat ? v * w : 0)); part.push(u, v, kind); }
    idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  };
  for (const z of [-0.16, 0.16]) {
    sheet(0.52, 0.95, z, 0.2, 0, false, 0.12); sheet(0.5, 2.4, z, 0.16, 0, true, 0.1);
    sheet(-0.56, -0.95, z, 0.24, 1, false, 0.085); sheet(-0.54, -4.2, z, 0.2, 1, true, 0.07);
  }
  sheet(0.6, 4.6, 0, 0.03, 2, true, 0.62); // headlights on the wet road
  quad.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  quad.setAttribute("aPart", new THREE.Float32BufferAttribute(part, 3));
  quad.setIndex(idx);
  const lights = new THREE.Mesh(attrs(quad), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uT: air.t, uLit: air.lit },
    vertexShader: `${GO}\n attribute vec3 aPart; varying vec3 vP; varying float vD; void main(){ vP = aPart; vec4 v = modelViewMatrix * vec4(place(position), 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `
      uniform float uLit; varying vec3 vP; varying float vD;
      void main(){
        float across = 1.0 - vP.y * vP.y, along = 1.0 - vP.x; across *= across;
        vec3 c = vP.z < 0.5 ? vec3(1.0, 0.86, 0.66) * 2.6 * pow(along, 2.6) : vP.z < 1.5 ? vec3(1.0, 0.07, 0.03) * 2.4 * pow(along, 2.4) : vec3(1.0, 0.84, 0.62) * 0.3 * along * smoothstep(0.0, 0.15, vP.x);
        gl_FragColor = vec4(c * across * (0.25 + 0.75 * uLit) * exp(-vD * 0.022), 1.0);
      }`,
  }));
  lights.frustumCulled = false;
  lights.renderOrder = 5;
  root.add(cars, lights);
  return root;
}

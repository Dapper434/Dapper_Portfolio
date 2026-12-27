import * as THREE from "three";
import { IN_FRONT, type Front } from "../screen";
import type { CityAir } from "./facade";
import { AVENUE, FLOOR } from "./plan";

// Instead of traffic, the roads carry machine code, in the amber of an early
// terminal. The bytes are a real program for the Commodore 64 (6502), loaded
// at C000. It prints HELLO, NAIROBI.
//
//   C000  A2 00     LDX #$00
//   C002  BD 0E C0  LDA $C00E,X
//   C005  F0 06     BEQ $C00D
//   C007  20 D2 FF  JSR $FFD2     print one character
//   C00A  E8        INX
//   C00B  D0 F5     BNE $C002
//   C00D  60        RTS
//   C00E  "HELLO, NAIROBI", return, 0
export const PROGRAM = [
  0xa2, 0x00, 0xbd, 0x0e, 0xc0, 0xf0, 0x06, 0x20, 0xd2, 0xff, 0xe8, 0xd0, 0xf5, 0x60,
  ...Array.from("HELLO, NAIROBI", (c) => c.charCodeAt(0)), 0x0d, 0x00,
];

// a 5 x 7 dot-matrix face, one row of bits per line
const FACE = [
  "0E 11 13 15 19 11 0E", "04 0C 04 04 04 04 0E", "0E 11 01 02 04 08 1F", "1F 02 04 02 01 11 0E",
  "02 06 0A 12 1F 02 02", "1F 10 1E 01 01 11 0E", "06 08 10 1E 11 11 0E", "1F 01 02 04 08 08 08",
  "0E 11 11 0E 11 11 0E", "0E 11 11 0F 01 02 0C", "0E 11 11 1F 11 11 11", "1E 11 11 1E 11 11 1E",
  "0E 11 10 10 10 11 0E", "1C 12 11 11 11 12 1C", "1F 10 10 1E 10 10 1F", "1F 10 10 1E 10 10 10",
].map((g) => g.split(" ").map((h) => parseInt(h, 16)));

const texture = (data: Uint8Array, w: number, h: number) => {
  const t = new THREE.DataTexture(data, w, h, THREE.RedFormat);
  t.unpackAlignment = 1;
  t.needsUpdate = true;
  return t;
};

const ROW = 1.55; // from one digit to the next along the road: drawn long, like real road markings
const WIDE = 0.62; // one digit across

/** Drawn over the finished film at the canvas's own resolution, like the
 *  project screens, so focus and grain never soften it. Each dot is worked out
 *  as a shape, not read from a picture: it stays square however close you get. */
export function buildCode(air: CityAir, front: Front, r: () => number) {
  const lanes: number[] = [], speed: number[] = [];
  const lane = (axis: 0 | 1, at: number, dir: number, v: number, cols = 1) => { lanes.push(axis, at, dir, r()); speed.push(v, cols); };
  // a full listing, two digits to the byte, each way down the avenue; it comes first so a slow phone keeps it
  for (const s of [1, -1]) lane(0, AVENUE - s * 0.69, s, 1.9 + r() * 0.5, 2);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) if (Math.abs(-20.9 + i * 7.2 - AVENUE) > 3) lane(0, -20.9 + i * 7.2 + s * -0.37, s, 1.6 + r() * 1.2);
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) lane(1, -42.2 + i * 7.6 + s * 0.38, s, 1.5 + r() * 1.1);

  const glyphs = new Uint8Array(16 * 5 * 7);
  FACE.forEach((rows, g) => rows.forEach((bits, y) => { for (let x = 0; x < 5; x++) glyphs[y * 80 + g * 5 + x] = (bits >> (4 - x)) & 1 ? 255 : 0; }));

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute("aLane", new THREE.InstancedBufferAttribute(new Float32Array(lanes), 4));
  g.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(new Float32Array(speed), 2));
  g.instanceCount = speed.length / 2;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      ...front, uT: air.t, uAmber: air.amber, uFace: { value: texture(glyphs, 80, 7) }, uCode: { value: texture(Uint8Array.from(PROGRAM), PROGRAM.length, 1) },
      uK: { value: 0 }, uTop: { value: 0.1 }, uFog: { value: 0.02 }, uFine: { value: 1 },
    },
    vertexShader: /* glsl */ `
      attribute vec4 aLane; attribute vec2 aSpeed; varying vec2 vP; varying float vD, vZ, vAxis; flat varying vec4 vL;
      void main(){
        vAxis = aLane.x;
        float L = aLane.x < 0.5 ? 100.0 : 56.0;
        // digits stand upright for someone looking along the road
        vP = vec2(position.x * ${WIDE.toFixed(2)} * aSpeed.y, position.y * L); vL = vec4(aLane.z, aLane.w, aSpeed);
        vec3 p = aLane.x < 0.5 ? vec3(vP.y, ${(FLOOR + 0.03).toFixed(2)}, aLane.y + vP.x) : vec3(aLane.y + vP.x, ${(FLOOR + 0.035).toFixed(3)}, -vP.y);
        vec4 v = modelViewMatrix * vec4(p, 1.0); vD = length(v.xyz); vZ = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uK, uTop, uFog, uFine; uniform vec3 uAmber; uniform sampler2D uFace, uCode; varying vec2 vP; varying float vD, vAxis; flat varying vec4 vL;
      ${IN_FRONT}
      float h1(float x){ return fract(sin(x * 91.7 + vL.y * 57.0) * 4371.3); }
      vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
      // how much of the pixel at p, of size a, is covered by lit dots
      float ink(vec2 p, vec2 a, out float power){
        float s = p.y + vL.y * 900.0 + 4000.0, row = floor(s), up = s - row;
        // code travels in bursts, brightest at the front
        float burst = floor(row / 26.0), along = vL.x > 0.0 ? (burst + 1.0) * 26.0 - s : s - burst * 26.0, size = 15.0 + floor(h1(burst) * 9.0);
        power = 0.74 + 0.26 * exp(-along * 0.2);
        float on = smoothstep(0.0, 0.6, along) * smoothstep(size + 1.0, size - 5.0, along);
        // which byte, which digit: two abreast on the avenue, one after the other elsewhere
        float n = mod(-row, ${(PROGRAM.length * 2).toFixed(1)}), col = clamp(floor(p.x), 0.0, vL.w - 1.0);
        float at = vL.w > 1.5 ? mod(n, ${PROGRAM.length.toFixed(1)}) : floor(n / 2.0), low = vL.w > 1.5 ? col : mod(n, 2.0);
        float byte = floor(texelFetch(uCode, ivec2(int(at), 0), 0).r * 255.0 + 0.5), digit = low > 0.5 ? mod(byte, 16.0) : floor(byte / 16.0);
        vec2 q = vec2((p.x - col - 0.11) / 0.78 * 5.0, (up - 0.11) / 0.78 * 7.0);
        if (q.x <= 0.0 || q.x >= 5.0 || q.y <= 0.0 || q.y >= 7.0) return 0.0;
        float bit = texelFetch(uFace, ivec2(int(digit) * 5 + int(q.x), 6 - int(q.y)), 0).r;
        vec2 f = abs(fract(q) - 0.5), w = max(a * vec2(6.4, 9.0), 1e-4);
        // the dots join into strokes; a hair of dark shows between them only up close
        vec2 e = clamp((0.48 - f) / w + 0.5, 0.0, 1.0);
        return on * bit * mix(1.0, e.x * e.y, smoothstep(0.16, 0.05, max(w.x, w.y)));
      }
      void main(){
        // most of every lane is behind a building: stop there before doing any work
        float seen = inFront();
        // one street at a time through a junction
        float z = -vP.y;
        if (vAxis > 0.5) seen *= smoothstep(2.6, 4.6, abs(z - ${AVENUE.toFixed(1)})) * smoothstep(0.9, 1.7, abs(mod(z + 24.5, 7.2) - 3.6));
        if (seen < 0.01) discard;
        vec2 p = vec2(vP.x / ${WIDE.toFixed(2)} + vL.w * 0.5, (vP.y - vL.x * vL.z * uT) / ${ROW.toFixed(2)}), dx = dFdx(p), dy = dFdy(p), a = fwidth(p);
        float k, c = 0.0, power;
        if (uFine > 0.5) {
          // four reads inside the pixel, so small digits stay digits instead of turning to noise
          c = (ink(p + dx * 0.125 + dy * 0.375, a * 0.5, k) + ink(p - dx * 0.125 - dy * 0.375, a * 0.5, k)
             + ink(p + dx * 0.375 - dy * 0.125, a * 0.5, k) + ink(p - dx * 0.375 + dy * 0.125, a * 0.5, k)) * 0.25;
          ink(p, a, power);
        } else c = ink(p, a, power);
        // so far off that a digit is under three pixels tall: a faint thread of light
        c = mix(c, 0.3 * smoothstep(0.0, 0.2, fract(p.x)) * smoothstep(1.0, 0.8, fract(p.x)), smoothstep(0.3, 0.6, max(a.x, a.y)));
        float air = exp(-vD * vD * uFog * uFog);
        float cover = c * uK * air * seen;
        gl_FragColor = vec4(srgb(uAmber * uTop * power) * cover, cover);
      }`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.matrixAutoUpdate = false;
  return o;
}

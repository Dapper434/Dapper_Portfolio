import * as THREE from "three";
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

const ROW = 0.66; // one byte to a line, millimetres along the road
const WIDE = 0.62;

export function buildCode(air: CityAir, r: () => number) {
  const lanes: number[] = [], speed: number[] = [];
  const lane = (axis: 0 | 1, at: number, dir: number, v: number, size = 1) => { lanes.push(axis, at, dir, r()); speed.push(v / size, size); };
  // one wide listing each way down the avenue, large enough to read
  for (const s of [1, -1]) lane(0, AVENUE - s * 0.69, s, 3.2 + r(), 1.95);
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) if (Math.abs(-20.9 + i * 7.2 - AVENUE) > 3) lane(0, -20.9 + i * 7.2 + s * -0.36, s, 1.6 + r() * 1.4);
  for (let i = 0; i < 12; i++) for (const s of [-1, 1]) lane(1, -42.2 + i * 7.6 + s * 0.36, s, 1.5 + r() * 1.3);

  const glyphs = new Uint8Array(16 * 5 * 7);
  FACE.forEach((rows, g) => rows.forEach((bits, y) => { for (let x = 0; x < 5; x++) glyphs[y * 80 + g * 5 + x] = (bits >> (4 - x)) & 1 ? 255 : 0; }));

  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
  g.setIndex([0, 1, 2, 1, 3, 2]);
  g.setAttribute("aLane", new THREE.InstancedBufferAttribute(new Float32Array(lanes), 4));
  g.setAttribute("aSpeed", new THREE.InstancedBufferAttribute(new Float32Array(speed), 2));
  g.instanceCount = speed.length / 2;
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { uT: air.t, uLit: air.lit, uFar: air.far, uFace: { value: texture(glyphs, 80, 7) }, uCode: { value: texture(Uint8Array.from(PROGRAM), PROGRAM.length, 1) } },
    vertexShader: /* glsl */ `
      attribute vec4 aLane; attribute vec2 aSpeed; varying vec2 vP; varying float vD; flat varying vec3 vL;
      void main(){
        float L = aLane.x < 0.5 ? 100.0 : 56.0;
        // characters stand upright for someone looking along the road
        vec2 q = vec2(position.x * ${WIDE.toFixed(2)} * aSpeed.y, position.y * L); vP = q / aSpeed.y; vL = vec3(aLane.z, aLane.w, aSpeed.x);
        vec3 p = aLane.x < 0.5 ? vec3(q.y, ${(FLOOR + 0.03).toFixed(2)}, aLane.y + q.x) : vec3(aLane.y + q.x, ${(FLOOR + 0.035).toFixed(3)}, -q.y);
        vec4 v = modelViewMatrix * vec4(p, 1.0); vD = -v.z; gl_Position = projectionMatrix * v; }`,
    fragmentShader: /* glsl */ `
      uniform float uT, uLit, uFar; uniform sampler2D uFace, uCode; varying vec2 vP; varying float vD; flat varying vec3 vL;
      float h1(float x){ return fract(sin(x * 91.7 + vL.y * 57.0) * 4371.3); }
      void main(){
        float s = (vP.y - vL.x * vL.z * uT) / ${ROW.toFixed(2)} + vL.y * 900.0 + 4000.0;
        float row = floor(s), up = fract(s);
        // code travels in bursts, brightest at the front
        float burst = floor(row / 26.0), at = row - burst * 26.0; if (vL.x > 0.0) at = 25.0 - at;
        float size = 17.0 + floor(h1(burst) * 8.0);
        float along = burst * 26.0; along = vL.x > 0.0 ? along + 26.0 - s : s - along;
        float on = step(at, size) * smoothstep(0.0, 1.0, along) * smoothstep(size + 1.0, size - 4.0, along), front = exp(-along * 0.2);
        float power = on * (0.55 + 0.45 * front) * (1.0 - 0.3 * at / 26.0);
        // which byte, which digit, which dot
        float byte = floor(texelFetch(uCode, ivec2(int(mod(-row, ${PROGRAM.length.toFixed(1)})), 0), 0).r * 255.0 + 0.5);
        float x = vP.x / ${WIDE.toFixed(2)} + 0.5, side = step(0.5, x);
        float digit = side > 0.5 ? mod(byte, 16.0) : floor(byte / 16.0);
        vec2 q = vec2((fract(x * 2.0) - 0.12) / 0.76 * 5.0, (up - 0.1) / 0.8 * 7.0), aa = fwidth(vec2(x * 2.0 / 0.76 * 5.0, s / 0.8 * 7.0));
        float ink = 0.0;
        if (q.x > 0.0 && q.x < 5.0 && q.y > 0.0 && q.y < 7.0) {
          float bit = texelFetch(uFace, ivec2(int(digit) * 5 + int(q.x), 6 - int(q.y)), 0).r;
          vec2 f = abs(fract(q) - 0.5);
          float dots = 1.0 - smoothstep(0.36, 0.5, max(f.x, f.y)) * 0.7;
          ink = bit * mix(dots, 0.8, smoothstep(0.3, 0.8, max(aa.x, aa.y)));
        }
        // too small to read from here: a steady line of light instead of sparkle
        float col = abs(fract(x * 2.0) - 0.5) * 2.0, line = abs(up - 0.5) * 2.0;
        float thread = (1.0 - col * col) * mix(1.0 - line * line, 0.55, smoothstep(2.0, 5.0, aa.y)) * 0.36;
        ink = mix(ink, thread, smoothstep(0.8, 1.9, max(aa.x, aa.y)));
        float wash = (1.0 - 4.0 * (x - 0.5) * (x - 0.5)) * 0.055;
        vec3 amber = vL.x > 0.0 ? vec3(1.0, 0.44, 0.09) : vec3(1.0, 0.64, 0.27);
        gl_FragColor = vec4(amber * (ink * (1.35 + 1.5 * front) + wash) * power * (0.3 + 0.7 * uLit) * (1.0 + uFar) * exp(-vD * 0.014), 1.0);
      }`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 5;
  return o;
}

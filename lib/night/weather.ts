import * as THREE from "three";
import { rng } from "./rng";

/** falling rain in a box of `size` that travels with the camera */
export function makeRain(count: number, size: THREE.Vector3, fall: number, streak: number, seed: number) {
  const r = rng(seed);
  const pos = new Float32Array(count * 6);
  const end = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const p = [r(), r(), r()];
    pos.set([...p, ...p], i * 6);
    end[i * 2 + 1] = 0.6 + r() * 0.8;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("end", new THREE.BufferAttribute(end, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: {
      t: { value: 0 }, amount: { value: 1 }, size: { value: size }, center: { value: new THREE.Vector3() },
      fall: { value: fall }, streak: { value: streak }, color: { value: new THREE.Color("#c4d6cb") },
    },
    vertexShader: /* glsl */ `
      attribute float end; uniform float t, fall, streak; uniform vec3 size, center; varying float a;
      void main(){
        vec3 p = position * size; p.y -= t * fall * (0.85 + 0.3 * fract(position.x * 91.7));
        p = mod(p - center, size) - size * 0.5 + center;
        p += vec3(0.05, 1.0, 0.0) * end * streak;
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        float d = -v.z / size.z;
        a = smoothstep(0.02, 0.1, d) * (1.0 - smoothstep(0.3, 0.5, d)) * (end > 0.0 ? 0.0 : 1.0);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 color; uniform float amount; varying float a; void main(){ gl_FragColor = vec4(color * 0.6, a * amount * 0.6); }`,
  });
  const o = new THREE.LineSegments(g, m);
  o.frustumCulled = false;
  return o as THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

/** fireflies: they wander, and drift toward `lure` when `pull` rises */
export function makeFireflies(count: number, lo: THREE.Vector3, hi: THREE.Vector3, px: number, wander: number, seed: number) {
  const r = rng(seed);
  const pos = new Float32Array(count * 3);
  const ph = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    pos.set([lo.x + r() * (hi.x - lo.x), lo.y + r() * r() * (hi.y - lo.y), lo.z + r() * (hi.z - lo.z)], i * 3);
    ph[i] = r() * 40;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  g.setAttribute("ph", new THREE.BufferAttribute(ph, 1));
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    // add light but leave alpha alone: the film pass divides by it
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: {
      t: { value: 0 }, amount: { value: 1 }, px: { value: px }, scale: { value: 1 }, wander: { value: wander },
      lure: { value: new THREE.Vector3(0, 60, 0) }, pull: { value: 0 }, color: { value: new THREE.Color("#F5CF6B") },
    },
    vertexShader: /* glsl */ `
      attribute float ph; uniform float t, px, scale, wander, pull; uniform vec3 lure; varying float a;
      void main(){
        float s = t * 0.35 + ph;
        vec3 p = position + wander * vec3(sin(s) + sin(s * 0.37), 0.6 * sin(s * 0.73 + 1.0), cos(s * 0.81) + sin(s * 0.29));
        p = mix(p, lure + (p - lure) * 0.12, pull * (0.55 + 0.45 * sin(ph)));
        vec4 v = modelViewMatrix * vec4(p, 1.0);
        a = pow(0.5 + 0.5 * sin(t * 1.6 + ph * 3.0), 2.0);
        gl_PointSize = clamp(px * scale / -v.z, 1.5, 34.0);
        gl_Position = projectionMatrix * v;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color; uniform float amount; varying float a;
      void main(){ float d = length(gl_PointCoord - 0.5) * 2.0; float k = pow(max(0.0, 1.0 - d), 2.5) + smoothstep(0.3, 0.12, d) * 1.4; gl_FragColor = vec4(color * k * a * amount * 1.3, 1.0); }`,
  });
  const o = new THREE.Points(g, m);
  o.frustumCulled = false;
  return o as THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
}

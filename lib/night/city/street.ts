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

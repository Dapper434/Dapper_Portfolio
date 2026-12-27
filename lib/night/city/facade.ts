import * as THREE from "three";
import { AVENUE, FLOOR, STOREY } from "./plan";

export type CityAir = Record<"lit" | "wet" | "t" | "gg" | "far" | "layers" | "plain", THREE.IUniform<number>> & Record<"mist" | "sky" | "amber" | "teal", THREE.IUniform<THREE.Color>>;

/** what every surface in the city needs for the fog below */
export const FOG_NEEDS = /* glsl */ `
  uniform float uLayers; uniform vec3 uAmber;
  float fogH(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  float fogN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(fogH(i), fogH(i + vec2(1,0)), f.x), mix(fogH(i + vec2(0,1)), fogH(i + 1.0), f.x), f.y); }
`;

/** Fog in layers: a thin bed on the street, two drifting banks further back,
 *  then distance itself. It stops short of hiding the far towers, so they stay
 *  as dark shapes against slightly paler air. Slow phones keep the bed only. */
export const STREET_FOG = /* glsl */ `
  { vec3 D = vW - cameraPosition; float d = length(D), k = d * fogDensity, up = max(vW.y - ${FLOOR.toFixed(1)}, 0.0), near = 1.0 - uFar;
    float bed = (1.0 - exp(-k * k * 3.0)) * exp(-up / 1.9) * 0.4 * (1.0 - smoothstep(34.0, 70.0, d));
    float clear = (1.0 - bed) * exp(-k * k * 0.75);
    if (uLayers > 1.5) {
      vec2 g = vec2(dot(vW.xz, vec2(0.13, 0.09)), up * 0.16);
      clear *= 1.0 - 0.3 * near * smoothstep(12.0, 21.0, d) * smoothstep(8.0, 1.0, up - 4.0 * fogN(g + vec2(uT * 0.03, 0.0)));
      clear *= 1.0 - 0.42 * near * smoothstep(27.0, 42.0, d) * smoothstep(15.0, 4.0, up - 7.0 * fogN(g * 0.7 + vec2(-uT * 0.02, 5.0)));
    }
    vec3 haze = mix(uMist, uMist * 0.8 + uAmber * 0.022 * uLit, exp(-up / 2.4));
    gl_FragColor.rgb = mix(haze, gl_FragColor.rgb, max(clear, 0.16)); }`;

/**
 * Night facades worked out per pixel: storeys, window types, rooms with depth
 * behind the lit glass, stained plaster, balconies and shopfronts.
 */
export function facadeMaterial(air: CityAir, round: boolean) {
  const m = new THREE.MeshLambertMaterial({ color: "#ffffff" });
  m.customProgramCacheKey = () => "facade" + round;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLit: air.lit, uWet: air.wet, uSky: air.sky, uGG: air.gg, uT: air.t, uFar: air.far, uMist: air.mist, uLayers: air.layers, uAmber: air.amber, uTeal: air.teal, uPlain: air.plain });
    s.vertexShader = "attribute vec4 aLook; attribute vec3 aSize; varying vec3 vW, vN; varying vec2 vF; varying vec4 vLook; varying vec3 vSize;\n" + s.vertexShader.replace("#include <fog_vertex>", `#include <fog_vertex>
      vec4 w4 = modelMatrix * instanceMatrix * vec4(transformed, 1.0); vW = w4.xyz; vN = normal; vLook = aLook; vSize = aSize;
      vF = vec2(${round ? "uv.x * 6.2832 * aSize.x * 0.5" : "(abs(normal.x) > 0.5 ? position.z * aSize.z * -sign(normal.x) : position.x * aSize.x * sign(normal.z))"}, position.y * aSize.y);`);
    s.fragmentShader = /* glsl */ `
      uniform float uLit, uWet, uGG, uT, uFar, uPlain; uniform vec3 uSky, uMist, uTeal; varying vec3 vW, vN; varying vec2 vF; varying vec4 vLook; varying vec3 vSize;
      ${FOG_NEEDS}
      float h2(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(h2(i), h2(i + vec2(1,0)), f.x), mix(h2(i + vec2(0,1)), h2(i + 1.0), f.x), f.y); }
      float box(vec2 f, vec2 lo, vec2 hi, vec2 aa){ vec2 a = smoothstep(lo - aa, lo + aa, f) * (1.0 - smoothstep(hi - aa, hi + aa, f)); return a.x * a.y; }
    ` + s.fragmentShader
      .replace("#include <map_fragment>", /* glsl */ `
        vec3 glow = vec3(0.0); float sheen = 0.0;
        vec3 V = normalize(vW - cameraPosition);
        if (abs(vN.y) > 0.5) {
          // roofs: gravel and tar, a parapet, water lying after the rain
          vec2 e = vSize.xz * 0.5 - abs(vW.xz - vec2(vLook.z, vLook.w));
          float lip = 1.0 - smoothstep(0.12, 0.2, min(e.x, e.y));
          float grit = n2(vW.xz * 5.0) * 0.6 + n2(vW.xz * 17.0) * 0.4;
          diffuseColor.rgb = mix(vec3(0.075, 0.08, 0.08) * (0.6 + grit * 0.8), diffuseColor.rgb * 0.75, lip);
          float pool = smoothstep(0.52, 0.6, n2(vW.xz * 0.9 + vLook.y * 30.0)) * (1.0 - lip) * uWet;
          diffuseColor.rgb *= 1.0 - pool * 0.5; sheen = pool * 0.5 + 0.05;
        } else {
          vec3 N = normalize(vN), T = normalize(cross(vec3(0.0, 1.0, 0.0), N));
          float look = floor(vLook.x), seed = vLook.y, share = fract(vLook.x) * 2.0;
          float street = vW.y - vF.y - ${FLOOR.toFixed(1)}; // 0 where this block meets the ground
          bool shop = street < 0.1 && vF.y < ${(STOREY * 1.25).toFixed(3)};
          vec2 cell = look < 0.5 ? vec2(0.6, ${STOREY}) : look < 1.5 ? vec2(1.05, ${STOREY}) : look < 2.5 ? vec2(0.46, ${STOREY}) : vec2(1.15, ${STOREY});
          vec2 lo = look < 0.5 ? vec2(0.2, 0.26) : look < 1.5 ? vec2(0.03, 0.34) : look < 2.5 ? vec2(0.05, 0.07) : vec2(0.12, 0.08);
          vec2 hi = look < 0.5 ? vec2(0.8, 0.82) : look < 1.5 ? vec2(0.97, 0.88) : look < 2.5 ? vec2(0.95, 0.97) : vec2(0.88, 0.84);
          if (shop) { cell = vec2(1.5, ${(STOREY * 1.25).toFixed(3)}); lo = vec2(0.05, 0.04); hi = vec2(0.95, 0.66); }
          vec2 q = vF / cell; vec2 id = floor(q), f = fract(q), aa = max(fwidth(q) * 0.7, 0.001);
          float far = smoothstep(0.35, 1.1, max(aa.x, aa.y));
          float win = mix(box(f, lo, hi, aa), (hi.x - lo.x) * (hi.y - lo.y), far);
          win *= step(vF.y, vSize.y - 0.2);
          float k = h2(id + seed * 97.0 + floor(N.x * 3.0) * 7.0);
          // people keep hours together: a floor is mostly lit or mostly dark
          float on = shop ? step(1.0 - 0.75 * step(0.06, share), k) : step(1.0 - share * (0.25 + 1.5 * h2(vec2(id.y * 1.7, seed * 53.0))), k);
          // good game: every tower lights one G, so each corner says it twice
          if (uGG > 0.0 && !shop) {
            float col = id.x + 2.0, row = floor(vSize.y / ${STOREY} - 0.5) - 1.0 - id.y;
            float g = 0.0;
            if (col >= 0.0 && col < 4.0 && row >= 0.0 && row < 5.0) g = row < 0.5 || row > 3.5 ? 1.0 : col < 0.5 ? 1.0 : col > 2.5 ? step(1.5, row) : col > 1.5 ? step(1.5, row) * step(row, 2.5) : 0.0;
            on = mix(on, g, uGG);
            if (g > 0.5) k = 0.143 * 3.2;
          }
          // walls: slab lines, streaks under the sills, darker where rain runs
          float streak = n2(vec2(vF.x * 7.0, vF.y * 0.55) + seed * 40.0) * 0.55 + n2(vF * 3.1 + seed * 9.0) * 0.45;
          float slab = (1.0 - smoothstep(0.05, 0.05 + aa.y * 1.5, f.y)) * (1.0 - far);
          vec3 wall = diffuseColor.rgb * (0.5 + 0.62 * streak) * (1.0 + slab * 0.3) * (1.0 - 0.26 * uWet);
          wall *= mix(0.5, 1.0, smoothstep(0.0, 2.6, vF.y + street));
          if (look > 2.5 && !shop) wall *= 1.0 - 0.55 * box(f, vec2(0.05, 0.12), vec2(0.95, 0.9), aa) * (1.0 - far); // balconies sit back in shade
          vec3 pane = vec3(0.012, 0.016, 0.018) + uSky * 0.05;
          diffuseColor.rgb = mix(wall, pane, win);
          sheen = win * 0.7 + 0.03;
          // colour temperature room by room: sodium, tungsten, warm white, the odd office tube
          float kind = fract(k * 31.0), dist = length(vW - cameraPosition);
          vec3 tone = kind < 0.4 ? vec3(1.0, 0.46, 0.15) : kind < 0.72 ? vec3(1.0, 0.62, 0.3) : kind < 0.9 ? vec3(0.95, 0.76, 0.52) : vec3(0.62, 0.8, 0.8);
          // far towers go over to teal, a few rooms at a time
          if (fract(k * 53.0) < 0.03 + 0.24 * smoothstep(26.0, 52.0, dist) * (1.0 - uFar) * step(1.5, look) * step(look, 2.5)) tone = mix(uTeal, vec3(dot(uTeal, vec3(0.33))), 0.3) * 2.3;
          float dim = fract(k * 17.0), power = 0.4 + 2.6 * dim * dim * dim + 0.6 * dim; // most are dim, a few are not
          power *= 1.0 - 0.4 * smoothstep(32.0, 66.0, dist) * (1.0 - uFar);
          if (on > 0.5 && win > 0.01) {
            vec3 room = vec3(0.62);
            if (far < 0.9 && uPlain < 0.5) {
              // look through the glass into a lit box: back wall, ceiling, floor
              vec2 p = clamp((f - lo) / (hi - lo), 0.0, 1.0);
              vec3 rd = vec3(dot(V, T) / (cell.x * (hi.x - lo.x)), V.y / (cell.y * (hi.y - lo.y)), max(-dot(V, N), 0.05) / 0.75);
              vec3 th = vec3((step(0.0, rd.x) - p.x) / (abs(rd.x) < 1e-4 ? 1e-4 : rd.x), (step(0.0, rd.y) - p.y) / (abs(rd.y) < 1e-4 ? 1e-4 : rd.y), 1.0 / rd.z);
              float t = min(th.x, min(th.y, th.z)); vec3 hit = vec3(p, 0.0) + rd * t;
              float lamp = 0.45 + 0.75 * smoothstep(0.0, 1.0, hit.y);
              float side = t == th.y ? (rd.y > 0.0 ? 1.35 : 0.42) : t == th.x ? 0.62 : 0.92;
              float things = t == th.z ? 1.0 - 0.6 * step(hit.y, 0.16 + 0.36 * h2(vec2(floor(hit.x * 4.0), k * 50.0))) : 1.0;
              float blind = step(0.55, fract(k * 43.0)) * step(1.0 - 0.6 * fract(k * 71.0), p.y);
              float frame = shop || look > 0.5 && look < 1.5 ? smoothstep(0.0, 0.03, abs(fract(p.x * 3.0) - 0.5) - 0.02) : 1.0;
              room = mix(vec3(lamp * side * things), vec3(0.5 + 0.12 * sin(p.y * 90.0)), blind) * frame;
            }
            glow += win * tone * power * mix(room, vec3(0.62), far) * (shop ? 1.1 : 1.0);
          }
          // light from the street lamps, climbing the first storeys
          float along = 0.55 + 0.45 * cos((abs(N.x) > 0.5 ? vW.z : vW.x) * 0.698);
          float busy = exp(-abs(vW.z - ${AVENUE.toFixed(1)}) * 0.16) * 0.7 + 0.3;
          glow += diffuseColor.rgb * uAmber * exp(-(vF.y + street) * 1.05) * along * along * busy * 2.6;
          glow *= 1.0 + 0.5 * uFar;
        }`)
      .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += glow * uLit;")
      .replace("#include <opaque_fragment>", `
        { vec3 N = normalize(vN); float fr = 0.04 + 0.96 * pow(1.0 - clamp(dot(-V, N), 0.0, 1.0), 5.0);
          outgoingLight += uSky * fr * sheen * 1.6 * (1.0 - uFar); }
        #include <opaque_fragment>`)
      .replace("#include <fog_fragment>", STREET_FOG);
  };
  return m;
}

/** plain things in the same street air: tanks, poles, cars, trees */
export function dull(air: CityAir, p: THREE.MeshLambertMaterialParameters) {
  const m = new THREE.MeshLambertMaterial(p);
  m.customProgramCacheKey = () => "dull";
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uLit: air.lit, uMist: air.mist, uFar: air.far, uT: air.t, uLayers: air.layers, uAmber: air.amber });
    s.vertexShader = "varying vec3 vW;\n" + s.vertexShader.replace("#include <fog_vertex>", `#include <fog_vertex>
      { vec4 w = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          w = instanceMatrix * w;
        #endif
        vW = (modelMatrix * w).xyz; }`);
    s.fragmentShader = "uniform float uLit, uFar, uT; uniform vec3 uMist; varying vec3 vW;\n" + FOG_NEEDS + s.fragmentShader
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uAmber * exp(-max(vW.y - ${FLOOR.toFixed(1)}, 0.0) * 0.9) * uLit * 0.7;`)
      .replace("#include <fog_fragment>", STREET_FOG);
  };
  return m;
}

import * as THREE from "three";
import { LOOK } from "./look";
import { sheet } from "./tex";

// The project screens are drawn after the film pass, straight onto the canvas
// at its full resolution. Focus, grain, bloom and the filmic curve never touch
// them, so a white page is white and small words stay sharp.

export const W = 14.4;
export const H = 7.2;
const TIGHT = 0.8; // room round the picture for the pink line and its bloom
const WIDE = 5; // and for the teal light behind it

export type ScreenSetup = {
  /** a phone gets captures from a narrower window, with larger words */
  small: boolean;
  aniso: number;
  /** as the screen shows them, not linear */
  pink: THREE.Color;
  rim: THREE.Color;
  /** send a texture to the graphics chip now, not in the middle of a frame */
  upload: (t: THREE.Texture) => void;
};

/** what every screen shares: the film's depth, so buildings can still pass in front */
export type Front = { uDepth: { value: THREE.Texture | null }; uSize: { value: THREE.Vector2 }; uRange: { value: THREE.Vector2 } };
export const makeFront = (): Front => ({ uDepth: { value: null }, uSize: { value: new THREE.Vector2(1, 1) }, uRange: { value: new THREE.Vector2(1, 9000) } });

/** GLSL: 1 where this pixel is nearer than anything the film drew there. The
 *  allowance grows with the slope, or a road seen edge-on would flicker. */
export const IN_FRONT = /* glsl */ `
  uniform sampler2D uDepth; uniform vec2 uSize, uRange; varying float vZ;
  float inFront(){
    float z = texture2D(uDepth, gl_FragCoord.xy / uSize).r; z = uRange.x * uRange.y / (uRange.y - z * (uRange.y - uRange.x));
    float give = 0.3 + fwidth(vZ) * 2.0;
    return smoothstep(vZ - give * 1.8, vZ - give, z); }`;

/** the picture and its edge, or the light behind: two sheets, so the light costs next to nothing */
export const plate = (light: boolean) => { const p = light ? WIDE : TIGHT; return new THREE.PlaneGeometry(W + p * 2, H + p * 2, 36, 1); };

const vertexShader = (pad: number) => /* glsl */ `
  varying vec2 p; varying float vZ;
  void main(){
    p = (uv - 0.5) * vec2(${(W + pad * 2).toFixed(2)}, ${(H + pad * 2).toFixed(2)});
    vec4 v = modelViewMatrix * vec4(position, 1.0); vZ = -v.z; gl_Position = projectionMatrix * v; }`;
const fragmentShader = /* glsl */ `
  uniform sampler2D uFar, uNear; uniform float uSharp, uLight, uEdge; uniform vec3 uPink;
  varying vec2 p;
  ${IN_FRONT}
  // four slightly offset reads, each one step sharper than the default: crisp words, no shimmer
  vec3 read(sampler2D t, vec2 uv, vec2 dx, vec2 dy){
    return (texture2D(t, uv + dx * 0.125 + dy * 0.375, -1.0).rgb + texture2D(t, uv - dx * 0.125 - dy * 0.375, -1.0).rgb
          + texture2D(t, uv + dx * 0.375 - dy * 0.125, -1.0).rgb + texture2D(t, uv - dx * 0.375 + dy * 0.125, -1.0).rgb) * 0.25; }
  vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  void main(){
    vec2 size = vec2(${W.toFixed(1)}, ${H.toFixed(1)}), uv = clamp(p / size + 0.5, 0.0, 1.0);
    vec2 raw = p / size, dx = dFdx(raw), dy = dFdy(raw);
    float px = max(fwidth(p.x), fwidth(p.y));
    vec3 pic = read(uFar, uv, dx, dy);
    if (uSharp > 0.001) pic = mix(pic, read(uNear, uv, dx, dy), uSharp);
    vec2 a = abs(p) - size * 0.5, b = a - 0.25;
    float inside = clamp(0.5 - max(a.x, a.y) / px, 0.0, 1.0);
    float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
    float edge = clamp(0.5 + (max(0.036, px * 0.7) - abs(d)) / px, 0.0, 1.0);
    // the only bloom: a little pink outside the line, never over the picture
    float glow = step(0.0, d) * 0.1 * exp(-d * 9.0) * uEdge;
    vec3 pink = mix(vec3(0.17, 0.145, 0.15), uPink, uEdge);
    float clear = inFront();
    float cover = max(inside, edge);
    gl_FragColor = vec4(mix(srgb(pic * uLight) * inside, pink, edge) + uPink * glow * (1.0 - cover), cover) * clear;
  }`;

// the teal is behind the frame: it starts outside the pink line and never crosses it
const behind = /* glsl */ `
  uniform float uEdge; uniform vec3 uRim; varying vec2 p;
  ${IN_FRONT}
  void main(){
    vec2 b = abs(p) - vec2(${(W / 2 + 0.25).toFixed(3)}, ${(H / 2 + 0.25).toFixed(3)});
    float d = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0);
    if (d < 0.0) discard;
    float rim = (0.45 * exp(-d * 1.1) + 0.55 * exp(-d * 0.5)) * smoothstep(${(WIDE - 0.4).toFixed(1)}, 1.6, d) * uEdge * ${LOOK.rim.toFixed(3)};
    rim += (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) * 0.008 * step(0.004, rim); // hides banding
    gl_FragColor = vec4(uRim * max(rim, 0.0) * inFront(), 0.0);
  }`;

/** One project's picture. The small one is always there; the large one is
 *  fetched as the project comes round, and let go once it has passed. */
export class Screen {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private big?: THREE.Texture;
  private asked = 0;
  private dead = false;

  constructor(g: THREE.BufferGeometry, wide: THREE.BufferGeometry, private src: string, private set: ScreenSetup, front: Front) {
    const flat = {
      side: THREE.DoubleSide, transparent: true, depthTest: false, depthWrite: false,
      blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    } as const;
    this.light = new THREE.Mesh(wide, new THREE.ShaderMaterial({ ...flat, vertexShader: vertexShader(WIDE), fragmentShader: behind, uniforms: { uEdge: { value: 0 }, uRim: { value: set.rim }, ...front } }));
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      ...flat, vertexShader: vertexShader(TIGHT), fragmentShader,
      uniforms: { uFar: { value: null }, uNear: { value: null }, uSharp: { value: 0 }, uLight: { value: 0 }, uEdge: { value: 0 }, uPink: { value: set.pink }, ...front },
    }));
    for (const m of [this.light, this.mesh]) { m.matrixAutoUpdate = false; m.frustumCulled = false; }
    this.mesh.renderOrder = 1;
  }

  private async fetch(kind: "" | "-far") {
    const t = await sheet(this.src.replace(".webp", `${this.set.small ? "-phone" : ""}${kind}.webp`), {});
    t.colorSpace = THREE.SRGBColorSpace;
    t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.anisotropy = this.set.aniso;
    if (!this.dead) this.set.upload(t);
    (t.image as ImageBitmap).close(); // the graphics chip has its own copy now
    return t;
  }

  async start() {
    const u = this.mesh.material.uniforms;
    u.uFar.value = u.uNear.value = await this.fetch("-far");
  }

  /** away: how many projects from the front */
  update(away: number, near: number, dt: number) {
    const u = this.mesh.material.uniforms;
    if (away < 0.85 && !this.asked) {
      const turn = (this.asked = performance.now());
      this.fetch("").then((t) => {
        if (this.dead || this.asked !== turn) { t.dispose(); return; }
        this.big = u.uNear.value = t;
      }, () => { /* offline: the small one stays */ });
    } else if (away > 1.2 && this.asked) this.release();
    u.uSharp.value = this.big ? Math.min(1, u.uSharp.value + dt * 5) : 0;
    u.uLight.value = 0.92 * near;
    u.uEdge.value = near;
    this.light.material.uniforms.uEdge.value = near;
    // away from the front a frame is only a dark board: nothing to read, nothing to draw
    this.mesh.visible = near > 0.005 && !!u.uFar.value;
    this.light.visible = near > 0.005;
  }

  release() {
    this.asked = 0;
    const u = this.mesh.material.uniforms;
    u.uNear.value = u.uFar.value;
    u.uSharp.value = 0;
    this.big?.dispose();
    this.big = undefined;
  }

  dispose() {
    this.dead = true;
    this.release();
    (this.mesh.material.uniforms.uFar.value as THREE.Texture | null)?.dispose();
    for (const m of [this.light, this.mesh]) { m.material.dispose(); m.geometry.dispose(); }
  }
}

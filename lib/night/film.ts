import * as THREE from "three";
import type { Front } from "./screen";

// The camera: HDR render → shallow focus → soft glow on the brightest light →
// filmic curve → a little grain. The original engine keeps its own version.

const vert = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";
const down = /* glsl */ `uniform sampler2D tSrc; uniform vec2 px; varying vec2 vUv;
  void main(){ vec3 c = vec3(0.0); for (int i = 0; i < 4; i++) { vec2 o = vec2(i < 2 ? -1.0 : 1.0, (i == 0 || i == 2) ? -1.0 : 1.0); c += min(texture2D(tSrc, vUv + o * px).rgb, vec3(6.0)); } gl_FragColor = vec4(c * 0.25, 1.0); }`;
const bright = /* glsl */ `uniform sampler2D tSrc; varying vec2 vUv;
  void main(){ vec3 c = texture2D(tSrc, vUv).rgb; float l = max(c.r, max(c.g, c.b)); gl_FragColor = vec4(c * smoothstep(1.6, 2.56, l), 1.0); }`;
const blur = /* glsl */ `uniform sampler2D tSrc; uniform vec2 dir; varying vec2 vUv;
  void main(){ vec3 s = texture2D(tSrc, vUv).rgb * 0.2270; s += (texture2D(tSrc, vUv + dir * 1.3846).rgb + texture2D(tSrc, vUv - dir * 1.3846).rgb) * 0.3162; s += (texture2D(tSrc, vUv + dir * 3.2308).rgb + texture2D(tSrc, vUv - dir * 3.2308).rgb) * 0.0703; gl_FragColor = vec4(s, 1.0); }`;
const finish = /* glsl */ `
  uniform sampler2D tScene, tBloom, tSoft, tDepth; uniform float time, lens, dof, near, far, focus, bloomK; varying vec2 vUv;
  vec3 fit(vec3 v){ return (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081); }
  vec3 aces(vec3 c){
    const mat3 a = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
    const mat3 b = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
    return clamp(b * fit(a * (c / 0.6)), 0.0, 1.0); }
  vec3 srgb(vec3 c){ return mix(c * 12.92, 1.055 * pow(c, vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c)); }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }
  void main(){
    vec3 c = texture2D(tScene, vUv).rgb;
    if (dof > 0.01) {
      float z = texture2D(tDepth, vUv).r; z = near * far / (far - z * (far - near));
      float blurry = smoothstep(focus * 1.7, focus * 6.0, z) * 0.85 + smoothstep(focus * 0.5, focus * 0.2, z);
      c = mix(c, texture2D(tSoft, vUv).rgb, clamp(blurry, 0.0, 1.0) * dof);
    }
    c += texture2D(tBloom, vUv).rgb * 0.55 * bloomK;
    c = aces(c);
    // forest only: colour pulled back a touch, blacks lifted like a print
    float y = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(c, mix(vec3(y), c, 0.9) * 0.985 + vec3(0.0035, 0.006, 0.0055), lens);
    c = srgb(c);
    vec2 q = vUv - 0.5; c *= 1.0 - dot(q, q) * 0.34 * lens;
    c += (hash(vUv * 1000.0) - 0.5) * 0.034;
    gl_FragColor = vec4(c, 1.0);
  }`;

const copy = "uniform sampler2D tSrc; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tSrc, vUv).rgb, 1.0); }";

export class Film {
  /** finish at the scene's own size, then stretch: a full-resolution canvas costs one plain copy */
  stretch = false;
  private print: THREE.WebGLRenderTarget;
  bloom = true;
  focus = true;
  private scene: THREE.WebGLRenderTarget;
  private t: THREE.WebGLRenderTarget[];
  private quad: THREE.Mesh;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private stage = new THREE.Scene();
  private m: Record<"down" | "bright" | "blur" | "finish" | "copy", THREE.ShaderMaterial>;

  constructor(private r: THREE.WebGLRenderer, samples: number) {
    const depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    this.scene = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples, depthTexture });
    this.print = new THREE.WebGLRenderTarget(1, 1, { depthBuffer: false });
    this.t = [0, 1, 2, 3].map(() => new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }));
    const mk = (fragmentShader: string, names: string[]) => new THREE.ShaderMaterial({
      vertexShader: vert, fragmentShader, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
      uniforms: Object.fromEntries(names.map((n) => [n, { value: null as unknown }])),
    });
    this.m = {
      down: mk(down, ["tSrc", "px"]), bright: mk(bright, ["tSrc"]), blur: mk(blur, ["tSrc", "dir"]), copy: mk(copy, ["tSrc"]),
      finish: mk(finish, ["tScene", "tBloom", "tSoft", "tDepth", "time", "lens", "dof", "near", "far", "focus", "bloomK"]),
    };
    this.m.down.uniforms.px.value = new THREE.Vector2();
    this.m.blur.uniforms.dir.value = new THREE.Vector2();
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(g, this.m.down);
    this.quad.frustumCulled = false;
    this.stage.add(this.quad);
  }

  /** build shaders for `o` exactly as the film will draw them, without blocking */
  async prepare(o: THREE.Object3D, cam: THREE.Camera, scene: THREE.Scene) {
    // the output format is part of each shader, so the target must be set first
    this.r.setRenderTarget(this.scene);
    const ready = this.r.compileAsync(o, cam, scene);
    this.r.setRenderTarget(null);
    await ready;
  }
  async prepareSelf() {
    for (const m of [this.m.down, this.m.bright, this.m.blur, this.m.finish, this.m.copy]) {
      this.quad.material = m;
      this.r.setRenderTarget(m === this.m.finish || m === this.m.copy ? null : this.t[0]);
      const ready = this.r.compileAsync(this.stage, this.cam);
      this.r.setRenderTarget(null);
      await ready;
    }
  }

  setSize(w: number, h: number) {
    this.scene.setSize(w, h);
    this.print.setSize(w, h);
    const s = [3, 3, 5, 5];
    this.t.forEach((t, i) => t.setSize(Math.max(1, Math.floor(w / s[i])), Math.max(1, Math.floor(h / s[i]))));
  }

  private pass(m: THREE.ShaderMaterial, to: THREE.WebGLRenderTarget | null) {
    this.quad.material = m;
    this.r.setRenderTarget(to);
    this.r.render(this.stage, this.cam);
  }
  private smear(from: THREE.WebGLRenderTarget, a: THREE.WebGLRenderTarget, b: THREE.WebGLRenderTarget, wide: number) {
    const u = this.m.blur.uniforms;
    u.tSrc.value = from.texture; u.dir.value.set(wide / a.width, 0); this.pass(this.m.blur, a);
    u.tSrc.value = a.texture; u.dir.value.set(0, wide / a.height); this.pass(this.m.blur, b);
  }

  /** lens: 0 everything sharp (the city) → 1 shallow focus (the forest) */
  render(scene: THREE.Scene, cam: THREE.PerspectiveCamera, time: number, lens: number, focus: number) {
    const { r, m, t } = this;
    r.setRenderTarget(this.scene);
    r.clear();
    r.render(scene, cam);
    const soft = lens > 0.01 && this.focus;
    if (soft || this.bloom) {
      m.down.uniforms.tSrc.value = this.scene.texture;
      m.down.uniforms.px.value.set(0.8 / this.scene.width, 0.8 / this.scene.height);
      this.pass(m.down, t[0]);
    }
    if (this.bloom) {
      m.bright.uniforms.tSrc.value = t[0].texture;
      this.pass(m.bright, t[2]);
      this.smear(t[2], t[3], t[2], 1);
    }
    if (soft) { this.smear(t[0], t[1], t[0], 1.15); }
    const u = m.finish.uniforms;
    Object.assign(u.tScene, { value: this.scene.texture }); u.tBloom.value = t[2].texture; u.tSoft.value = t[0].texture; u.tDepth.value = this.scene.depthTexture;
    u.time.value = time % 100; u.lens.value = lens; u.dof.value = soft ? lens : 0; u.near.value = cam.near; u.far.value = cam.far; u.focus.value = focus; u.bloomK.value = this.bloom ? 1 : 0;
    this.pass(m.finish, this.stretch ? this.print : null);
    if (this.stretch) { m.copy.uniforms.tSrc.value = this.print.texture; this.pass(m.copy, null); }
  }

  /** the project screens: over the finished picture, at the canvas's own resolution */
  over(front: THREE.Scene, cam: THREE.PerspectiveCamera, share: Front) {
    share.uDepth.value = this.scene.depthTexture;
    share.uRange.value.set(cam.near, cam.far);
    this.r.getDrawingBufferSize(share.uSize.value);
    this.r.setRenderTarget(null);
    this.r.autoClear = false;
    this.r.render(front, cam);
    this.r.autoClear = true;
  }

  dispose() {
    this.scene.dispose();
    this.print.dispose();
    this.t.forEach((t) => t.dispose());
    Object.values(this.m).forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}

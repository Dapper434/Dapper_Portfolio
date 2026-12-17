import * as THREE from "three";

// Film finish: MSAA HDR render → bloom on glints only → ACES → grain.
// Written as a few small passes so the canvas can stay transparent and the
// paper-coloured page shows through around the box.

const vert = /* glsl */ `
  varying vec2 vUv;
  void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

const brightFrag = /* glsl */ `
  uniform sampler2D tScene; uniform float threshold;
  varying vec2 vUv;
  void main(){
    vec4 c = texture2D(tScene, vUv);
    float l = max(c.r, max(c.g, c.b));
    float k = smoothstep(threshold, threshold * 1.6, l);
    gl_FragColor = vec4(c.rgb * k, 1.0);
  }
`;

const blurFrag = /* glsl */ `
  uniform sampler2D tSrc; uniform vec2 dir;
  varying vec2 vUv;
  void main(){
    vec3 s = texture2D(tSrc, vUv).rgb * 0.2270;
    s += texture2D(tSrc, vUv + dir * 1.3846).rgb * 0.3162;
    s += texture2D(tSrc, vUv - dir * 1.3846).rgb * 0.3162;
    s += texture2D(tSrc, vUv + dir * 3.2308).rgb * 0.0703;
    s += texture2D(tSrc, vUv - dir * 3.2308).rgb * 0.0703;
    gl_FragColor = vec4(s, 1.0);
  }
`;

const compositeFrag = /* glsl */ `
  uniform sampler2D tScene; uniform sampler2D tBloom;
  uniform float bloomStrength; uniform float exposure; uniform float grain; uniform float time;
  varying vec2 vUv;

  // ACES filmic fit (the same one three.js uses)
  vec3 RRTAndODTFit(vec3 v){
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 aces(vec3 c){
    const mat3 inM = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
    const mat3 outM = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
    c *= exposure / 0.6;
    c = inM * c; c = RRTAndODTFit(c); c = outM * c;
    return clamp(c, 0.0, 1.0);
  }
  vec3 toSRGB(vec3 c){
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
  }
  float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time) * 43758.5453); }

  void main(){
    vec4 s = texture2D(tScene, vUv);            // premultiplied
    vec3 bloom = texture2D(tBloom, vUv).rgb * bloomStrength;
    float a = s.a;
    vec3 col = a > 0.0001 ? s.rgb / a : vec3(0.0);
    // glints bloom in linear light, before the tone curve
    col = aces(col + bloom);
    vec3 outc = toSRGB(col) * a;
    float outa = a;
    // film grain, only where there is picture
    outc += (hash(vUv * 1000.0) - 0.5) * grain * a;
    gl_FragColor = vec4(outc, outa);
  }
`;

const copyFrag = /* glsl */ `
  uniform sampler2D tScene; uniform float exposure;
  varying vec2 vUv;
  vec3 RRTAndODTFit(vec3 v){
    vec3 a = v * (v + 0.0245786) - 0.000090537;
    vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081;
    return a / b;
  }
  vec3 aces(vec3 c){
    const mat3 inM = mat3(vec3(0.59719,0.07600,0.02840), vec3(0.35458,0.90834,0.13383), vec3(0.04823,0.01566,0.83777));
    const mat3 outM = mat3(vec3(1.60475,-0.10208,-0.00327), vec3(-0.53108,1.10813,-0.07276), vec3(-0.07367,-0.00605,1.07602));
    c *= exposure / 0.6; c = inM * c; c = RRTAndODTFit(c); c = outM * c;
    return clamp(c, 0.0, 1.0);
  }
  vec3 toSRGB(vec3 c){
    return mix(c * 12.92, 1.055 * pow(c, vec3(1.0/2.4)) - 0.055, step(0.0031308, c));
  }
  void main(){
    vec4 s = texture2D(tScene, vUv);
    float a = s.a;
    vec3 col = a > 0.0001 ? s.rgb / a : vec3(0.0);
    gl_FragColor = vec4(toSRGB(aces(col)) * a, a);
  }
`;

export class Post {
  bloom = true;
  private scene: THREE.WebGLRenderTarget;
  private half: THREE.WebGLRenderTarget;
  private qa: THREE.WebGLRenderTarget;
  private qb: THREE.WebGLRenderTarget;
  private quad: THREE.Mesh;
  private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private fsScene = new THREE.Scene();
  private bright: THREE.ShaderMaterial;
  private blur: THREE.ShaderMaterial;
  private composite: THREE.ShaderMaterial;
  private copy: THREE.ShaderMaterial;

  constructor(private renderer: THREE.WebGLRenderer, msaa: number) {
    const opts = { type: THREE.HalfFloatType, depthBuffer: true, samples: msaa };
    this.scene = new THREE.WebGLRenderTarget(1, 1, opts);
    const small = { type: THREE.HalfFloatType, depthBuffer: false };
    this.half = new THREE.WebGLRenderTarget(1, 1, small);
    this.qa = new THREE.WebGLRenderTarget(1, 1, small);
    this.qb = new THREE.WebGLRenderTarget(1, 1, small);

    // one triangle that covers the screen
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    g.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    const mk = (frag: string, uniforms: Record<string, THREE.IUniform>) =>
      new THREE.ShaderMaterial({ vertexShader: vert, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, transparent: false, blending: THREE.NoBlending });
    this.bright = mk(brightFrag, { tScene: { value: null }, threshold: { value: 1.6 } });
    this.blur = mk(blurFrag, { tSrc: { value: null }, dir: { value: new THREE.Vector2() } });
    this.composite = mk(compositeFrag, {
      tScene: { value: null }, tBloom: { value: null }, bloomStrength: { value: 0.55 },
      exposure: { value: 1.0 }, grain: { value: 0.035 }, time: { value: 0 },
    });
    this.copy = mk(copyFrag, { tScene: { value: null }, exposure: { value: 1.0 } });
    this.quad = new THREE.Mesh(g, this.bright);
    this.quad.frustumCulled = false;
    this.fsScene.add(this.quad);
  }

  set exposure(v: number) {
    this.composite.uniforms.exposure.value = v;
    this.copy.uniforms.exposure.value = v;
  }

  setSize(w: number, h: number) {
    this.scene.setSize(w, h);
    this.half.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1));
    this.qa.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
    this.qb.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2));
  }

  private pass(mat: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) {
    this.quad.material = mat;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.fsScene, this.cam);
  }

  render(scene: THREE.Scene, camera: THREE.Camera, time: number) {
    const r = this.renderer;
    r.setRenderTarget(this.scene);
    r.setClearColor(0x000000, 0);
    r.clear();
    r.render(scene, camera);

    if (!this.bloom) {
      this.copy.uniforms.tScene.value = this.scene.texture;
      this.pass(this.copy, null);
      return;
    }
    this.bright.uniforms.tScene.value = this.scene.texture;
    this.pass(this.bright, this.half);
    // bright → quarter, then blur twice each way
    let src = this.half;
    for (let i = 0; i < 2; i++) {
      this.blur.uniforms.tSrc.value = src.texture;
      this.blur.uniforms.dir.value.set(1 / this.qa.width, 0);
      this.pass(this.blur, this.qa);
      this.blur.uniforms.tSrc.value = this.qa.texture;
      this.blur.uniforms.dir.value.set(0, 1 / this.qb.height);
      this.pass(this.blur, this.qb);
      src = this.qb;
    }
    this.composite.uniforms.tScene.value = this.scene.texture;
    this.composite.uniforms.tBloom.value = src.texture;
    this.composite.uniforms.time.value = time % 100;
    this.pass(this.composite, null);
  }

  dispose() {
    [this.scene, this.half, this.qa, this.qb].forEach((t) => t.dispose());
    [this.bright, this.blur, this.composite, this.copy].forEach((m) => m.dispose());
    this.quad.geometry.dispose();
  }
}

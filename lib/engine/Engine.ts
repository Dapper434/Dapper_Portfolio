import * as THREE from "three";
import { buildBox, explode, makeMaterials, type PanelId, type Part } from "./box";
import { adaptShot, cues, type Shot } from "./cues";
import { palette } from "./palette";
import { Post } from "./post";
import { addLights, bakeStudio } from "./studio";
import { contactShadowTexture } from "./textures";

export type Anchor = { id: PanelId; x: number; y: number; t: number };
export type FrameInfo = {
  anchors: Anchor[]; callouts: number; cx: number; cy: number;
  /** dark mode only: how strongly the box lights the page (0..1), and its size on screen */
  glow: number; r: number;
};

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const smoothstep = (t: number) => t * t * (3 - 2 * t);
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const DEG = Math.PI / 180;

function blendShots(a: Shot, b: Shot, t: number): Shot {
  return {
    frame: lerp(a.frame, b.frame, t),
    az: lerp(a.az, b.az, t),
    el: lerp(a.el, b.el, t),
    offsetX: lerp(a.offsetX, b.offsetX, t),
    offsetY: lerp(a.offsetY, b.offsetY, t),
    target: [lerp(a.target[0], b.target[0], t), lerp(a.target[1], b.target[1], t), lerp(a.target[2], b.target[2], t)],
    explode: lerp(a.explode, b.explode, t),
    // slow motion blends in log space so it eases in and out evenly
    timeScale: Math.exp(lerp(Math.log(a.timeScale), Math.log(b.timeScale), t)),
    callouts: lerp(a.callouts, b.callouts, t),
  };
}

export class Engine {
  onFrame: ((f: FrameInfo) => void) | null = null;
  onQuality: ((label: string) => void) | null = null;

  /** 0..1 while the visitor holds the button */
  hold = 0;

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(30, 1, 1, 5000);
  private post: Post;
  private parts: Part[] = [];
  private crest!: THREE.Object3D;
  private boxRoot!: THREE.Group;
  private meshes: THREE.Mesh[] = [];
  private shadows: THREE.Object3D[] = [];
  // night lighting: a rim light behind the box, a warm lamp inside it, and a
  // faint glow in the brass and vermilion, all eased in by themeK
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.HemisphereLight;
  private rim = new THREE.DirectionalLight(palette.paper2, 0);
  private lamp = new THREE.PointLight(new THREE.Color(palette.gold).lerp(new THREE.Color(palette.shu), 0.35), 0, 0, 2);
  private mats!: ReturnType<typeof makeMaterials>;
  private dark = false;
  private themeK = 0;
  /** the opening shot, fitted to the space beside the headline */
  private heroShot: Shot | null = null;

  private cuePos: number[] = [];
  private shot: Shot;
  private explodeNow = 0;
  private partT: Record<string, number> = {};
  private pointer = new THREE.Vector2();
  private pointerSmooth = new THREE.Vector2();
  private tilt = new THREE.Vector2();

  private clock = 0; // the one clock every moving part reads
  private lastBeat = -1;
  private crestAngle = 0;
  private crestTarget = 0;
  private last = 0;
  private raf = 0;
  private reduced: boolean;
  private dpr: number;
  private minDpr = 1;
  private frames = 0;
  private frameAcc = 0;
  private qualityStep = 0;
  private w = 1;
  private h = 1;
  private running = false;

  constructor(private canvas: HTMLCanvasElement) {
    this.reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const phone = window.matchMedia("(pointer: coarse)").matches;
    this.dpr = Math.min(window.devicePixelRatio || 1, phone ? 1.75 : 2);

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: true, premultipliedAlpha: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.NoToneMapping; // ACES happens in post

    const msaa = Math.min(4, this.renderer.capabilities.maxSamples || 0);
    this.post = new Post(this.renderer, msaa);
    this.post.exposure = 1.05;
    this.shot = this.currentShot(0);
  }

  async init() {
    const env = bakeStudio(this.renderer);
    this.scene.environment = env;
    this.scene.environmentIntensity = 1.0;
    const lights = addLights(this.scene);
    this.keyLight = lights.key;
    this.fillLight = lights.fill;
    // the rim rides with the camera, always behind and above the box
    this.camera.add(this.rim);
    this.rim.position.set(0, 60, -900);
    this.scene.add(this.camera);
    this.shadows.push(...this.scene.children.filter((c) => (c as THREE.DirectionalLight).isDirectionalLight));

    const mats = makeMaterials();
    this.mats = mats;
    mats.shu.emissive.set(palette.shu);
    mats.brassSatin.emissive.set(palette.gold);
    mats.brassPolished.emissive.set(palette.gold);
    const b = buildBox(mats);
    this.boxRoot = b.root;
    this.parts = b.parts;
    this.crest = b.crest;
    this.meshes = b.meshes;
    this.scene.add(b.root);
    // the lamp sits inside the box, so it only lights the inner faces and
    // spills out as the panels open
    this.lamp.position.set(0, 38, 0);
    b.root.add(this.lamp);
    this.dark = document.documentElement.dataset.theme === "dark";
    this.themeK = this.dark ? 1 : 0;
    window.addEventListener("themechange", this.onTheme);

    // soft contact shadow and a catcher for the panels' cast shadows
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(250, 190).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: contactShadowTexture(), transparent: true, depthWrite: false }),
    );
    contact.position.y = 0.05;
    contact.renderOrder = -1;
    this.scene.add(contact);
    const catcher = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.14, depthWrite: false }));
    catcher.receiveShadow = true;
    catcher.position.y = 0.02;
    this.scene.add(catcher);
    this.shadows.push(contact, catcher);

    this.measure();
    this.resize();
    window.addEventListener("resize", this.resize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    window.addEventListener("deviceorientation", this.onTilt);

    // compile every shader behind the loader so scrolling never hitches
    this.applyShot(this.shot);
    await this.renderer.compileAsync(this.scene, this.camera);
    this.last = performance.now();
    this.running = true;
    this.raf = requestAnimationFrame(this.tick);
  }

  /** section positions → scroll positions for each cue */
  measure = () => {
    const vh = window.innerHeight;
    this.cuePos = cues.map((c) => {
      const el = document.getElementById(c.el);
      if (!el) return 0;
      const r = el.getBoundingClientRect();
      const top = r.top + window.scrollY;
      return top + c.at * r.height - vh * 0.5;
    });
    this.fitHero();
    // keep the list monotonic even if a section is hidden
    for (let i = 1; i < this.cuePos.length; i++) this.cuePos[i] = Math.max(this.cuePos[i], this.cuePos[i - 1] + 1);
  };

  /**
   * The opening shot sits in whatever space is left beside the headline, so
   * the box never covers the words. On a narrow screen the hero copy is
   * pushed down by CSS and the box sits above it instead.
   */
  private fitHero() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    const copy = document.querySelector(".hero-copy");
    if (!copy || w <= 920) {
      this.heroShot = null;
      return;
    }
    const r = copy.getBoundingClientRect();
    const left = r.right + 32; // a clear gap after the longest line
    const right = w - 24;
    const free = Math.max(right - left, 160);
    // the closed box is about 160 mm across on screen at this angle, with
    // room for the pointer sway; fit it to 88% of the free width
    const short = Math.min(w, h);
    const frame = Math.min(Math.max(cues[0].shot.frame, (160 * short) / (free * 0.88)), 600);
    const centre = left + free / 2;
    this.heroShot = { ...cues[0].shot, frame, offsetX: centre / w - 0.5, offsetY: 0 };
  }

  private shotAt(i: number, aspect: number): Shot {
    if (i === 0) {
      if (this.heroShot) return this.heroShot;
      if (window.innerWidth <= 920) return adaptShot(cues[0], 0.5);
    }
    return adaptShot(cues[i], aspect);
  }

  private currentShot(y: number): Shot {
    const p = this.cuePos;
    const aspect = this.w / this.h;
    if (!p.length || y <= p[0]) return this.shotAt(0, aspect);
    for (let i = 0; i < p.length - 1; i++) {
      if (y <= p[i + 1]) {
        const lin = (y - p[i]) / (p[i + 1] - p[i]);
        const a = this.shotAt(i, aspect);
        const b = this.shotAt(i + 1, aspect);
        const shot = blendShots(a, b, smoothstep(lin));
        // the panels follow the scroll linearly, so each project section
        // lines up with its own panel sliding out
        shot.explode = lerp(a.explode, b.explode, lin);
        return shot;
      }
    }
    return adaptShot(cues[cues.length - 1], aspect);
  }

  private resize = () => {
    this.w = window.innerWidth;
    this.h = window.innerHeight;
    this.renderer.setPixelRatio(this.dpr);
    this.renderer.setSize(this.w, this.h, false);
    this.post.setSize(Math.floor(this.w * this.dpr), Math.floor(this.h * this.dpr));
    this.camera.aspect = this.w / this.h;
    this.measure();
  };

  private onTheme = () => {
    this.dark = document.documentElement.dataset.theme === "dark";
  };

  /** ease the night lighting in or out; light mode is exactly as before */
  private applyTheme(dt: number) {
    this.themeK = lerp(this.themeK, this.dark ? 1 : 0, damp(3.5, dt));
    const k = this.themeK;
    const open = this.explodeNow;
    // a slow breath, like a flame behind paper
    const breath = this.reduced ? 1 : 0.92 + 0.08 * Math.sin(this.clock * 1.3);
    this.keyLight.intensity = lerp(2.1, 1.6, k);
    this.fillLight.intensity = lerp(0.55, 0.32, k);
    this.scene.environmentIntensity = lerp(1.0, 0.8, k);
    this.rim.intensity = 1.3 * k;
    this.lamp.intensity = k * (1800 + 9000 * open) * breath;
    this.mats.shu.emissiveIntensity = k * (0.06 + 0.08 * open) * breath;
    const brass = k * (0.05 + 0.1 * open) * breath;
    this.mats.brassSatin.emissiveIntensity = brass;
    this.mats.brassPolished.emissiveIntensity = brass;
  }

  private onPointer = (e: PointerEvent) => {
    this.pointer.set((e.clientX / window.innerWidth) * 2 - 1, (e.clientY / window.innerHeight) * 2 - 1);
  };

  private onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    this.tilt.set(THREE.MathUtils.clamp(e.gamma / 35, -1, 1), THREE.MathUtils.clamp((e.beta - 45) / 35, -1, 1));
  };

  /** ask for phone tilt (iOS gates it behind a gesture) — call from the hold */
  async enableTilt() {
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (DOE && typeof DOE.requestPermission === "function") {
      try { await DOE.requestPermission(); } catch { /* visitor said no */ }
    }
  }

  /** frame by size: fit `frame` mm across the short side of the screen */
  private applyShot(s: Shot) {
    const cam = this.camera;
    const fov = cam.fov * DEG;
    const aspect = this.w / this.h;
    const half = Math.tan(fov / 2);
    const dist = (s.frame / 2) / (aspect >= 1 ? half : half * aspect);
    const pt = this.pointerSmooth;
    const az = (s.az + pt.x * 4 + this.tilt.x * 8) * DEG;
    const el = (s.el - pt.y * 3 + this.tilt.y * 6) * DEG;
    const [tx, ty, tz] = s.target;
    cam.position.set(tx + dist * Math.cos(el) * Math.sin(az), ty + dist * Math.sin(el), tz + dist * Math.cos(el) * Math.cos(az));
    cam.lookAt(tx, ty, tz);
    // slide the frame so the box sits off centre without moving the camera
    cam.setViewOffset(this.w, this.h, -s.offsetX * this.w, s.offsetY * this.h, this.w, this.h);
    cam.updateProjectionMatrix();
  }

  private tick = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min((now - this.last) / 1000, 0.1);
    this.last = now;

    // scroll → target shot → eased shot
    const target = this.currentShot(window.scrollY);
    const k = damp(this.reduced ? 12 : 4.5, dt);
    const s = this.shot;
    s.frame = lerp(s.frame, target.frame, k);
    s.az = lerp(s.az, target.az, k);
    s.el = lerp(s.el, target.el, k);
    s.offsetX = lerp(s.offsetX, target.offsetX, k);
    s.offsetY = lerp(s.offsetY, target.offsetY, k);
    s.target = [lerp(s.target[0], target.target[0], k), lerp(s.target[1], target.target[1], k), lerp(s.target[2], target.target[2], k)];
    s.timeScale = this.reduced ? 1 : lerp(s.timeScale, target.timeScale, k);
    s.callouts = lerp(s.callouts, target.callouts, damp(8, dt));
    s.explode = target.explode;
    this.pointerSmooth.lerp(this.pointer, damp(3, dt));

    // explode: scroll or hold, whichever is further open
    const want = Math.max(target.explode, this.hold);
    this.explodeNow = lerp(this.explodeNow, want, damp(this.hold > 0 ? 9 : 5.5, dt));
    this.partT = explode(this.parts, this.explodeNow);

    // one clock drives the pulse; slow motion is one multiply
    this.clock += dt * s.timeScale;
    if (!this.reduced) {
      this.boxRoot.position.y = Math.sin(this.clock * 0.9) * 1.1;
      this.boxRoot.rotation.y = Math.sin(this.clock * 0.33) * 0.035;
      const beat = Math.floor(this.clock / 2.6);
      if (beat !== this.lastBeat) {
        if (this.lastBeat >= 0) {
          this.crestTarget += Math.PI / 4; // the dial turns one notch
        }
        this.lastBeat = beat;
      }
    }
    this.applyTheme(dt);
    // the dial turns with a quick spring, in clock time so it slows too
    const ck = damp(14, dt * s.timeScale);
    this.crestAngle = lerp(this.crestAngle, this.crestTarget, ck);
    this.crest.rotation.z = this.crestAngle;

    // the studio turns with the cursor and the phone's tilt
    this.scene.environmentRotation.set(this.pointerSmooth.y * 0.45 + this.tilt.y * 0.3, -this.pointerSmooth.x * 0.8 - this.tilt.x * 0.6, 0);

    this.applyShot(s);
    this.post.render(this.scene, this.camera, this.clock);
    this.report(s);
    this.adapt(dt);
  };

  private _v = new THREE.Vector3();
  private report(s: Shot) {
    if (!this.onFrame) return;
    const anchors: Anchor[] = [];
    for (const p of this.parts) {
      this._v.copy(p.anchor);
      p.obj.localToWorld(this._v);
      this._v.project(this.camera);
      anchors.push({ id: p.id, x: (this._v.x * 0.5 + 0.5) * this.w, y: (-this._v.y * 0.5 + 0.5) * this.h, t: this.partT[p.id] ?? 0 });
    }
    this._v.set(s.target[0], s.target[1], s.target[2]).project(this.camera);
    const glow = this.themeK * (0.55 + 0.45 * this.explodeNow) * (this.reduced ? 1 : 0.94 + 0.06 * Math.sin(this.clock * 1.3));
    const r = (90 * Math.min(this.w, this.h)) / s.frame;
    this.onFrame({ anchors, callouts: s.callouts, cx: (this._v.x * 0.5 + 0.5) * this.w, cy: (-this._v.y * 0.5 + 0.5) * this.h, glow, r });
  }

  /** if the frame rate drops under 40, step resolution down, then bloom, then shadows */
  private adapt(dt: number) {
    this.frames++;
    this.frameAcc += dt;
    if (this.frameAcc < 2) return;
    const fps = this.frames / this.frameAcc;
    this.frames = 0;
    this.frameAcc = 0;
    if (fps >= 40 || document.hidden) return;
    if (this.dpr > this.minDpr + 0.01) {
      this.dpr = Math.max(this.minDpr, this.dpr - 0.25);
      this.resize();
      this.onQuality?.(`resolution ${this.dpr.toFixed(2)}`);
    } else if (this.post.bloom) {
      this.post.bloom = false;
      this.onQuality?.("bloom off");
    } else if (this.renderer.shadowMap.enabled && this.qualityStep === 0) {
      this.qualityStep = 1;
      this.renderer.shadowMap.enabled = false;
      this.onQuality?.("shadows off");
    }
  }

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    window.removeEventListener("pointermove", this.onPointer);
    window.removeEventListener("deviceorientation", this.onTilt);
    window.removeEventListener("themechange", this.onTheme);
    this.post.dispose();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
    });
    this.renderer.dispose();
  }
}

import * as THREE from "three";
import { buildBox, makeMaterials, type Part } from "./box";
import { buildCity, MIRROR } from "./city";
import { FLOOR } from "./city/plan";
import { Film } from "./film";
import { buildForest, buildGround, makeAir, makeSpores, SUN } from "./forest";
import { flags } from "../flags";
import { buildDrawer } from "./drawer";
import { clamp01, hours, lerp, setNight, ss } from "./hours";
import { gate, shotKeys, type Shot } from "./path";
import { Mirror } from "./mirror";
import { Governor, guess, isPhone, spending, TIERS } from "./quality";
import { buildRing } from "./ring";
import { cityColours, LOOK, luminance } from "./look";
import { makeFront } from "./screen";
import type { Story } from "./story";
import { bakeStudio } from "./studio";
import { forestSheets, paintAll } from "./tex";
import { makeCityRain, makeFireflies, makeRain } from "./weather";

export type NightFrame = { hour: number; veil: number; ring: number; at: number; intro: number; load: number };

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const inOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/** seconds: the dial turns, then the lid opens while the camera backs off */
export const INTRO = 3.6;

export class NightEngine {
  onFrame: ((f: NightFrame) => void) | null = null;
  hurry = false; // held button, or the visitor started scrolling
  paused = false; // the visitor is working the combination instead
  dialAt = 0; // where they have turned it, in radians
  drawer = false; // all five projects found

  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(34, 1, 1, 9000);
  private post: Film;
  private shot: Shot = { ...gate };
  private goal: Shot = { ...gate };
  private time = { value: 0 };

  private lid!: Part;
  private crest!: THREE.Object3D;
  private boxRoot!: THREE.Group;
  private rim!: THREE.MeshBasicMaterial;
  private forest = { root: new THREE.Group() };
  private whole = false; // forest and city are in; until then the dial keeps turning
  private load = 0;
  private wait = 0;
  private air = makeAir(this.time);
  private spores = makeSpores(260, this.time);
  private lens = 1;
  private shadeAt = -1;
  private city?: ReturnType<typeof buildCity>;
  private ring?: ReturnType<typeof buildRing>;
  private rain = [
    makeRain(1500, new THREE.Vector3(620, 460, 620), 900, 26, 1),
  ];
  private cityRain?: ReturnType<typeof makeCityRain>;
  private flies = [
    makeFireflies(60, new THREE.Vector3(-44, 12, -24), new THREE.Vector3(44, 48, 24), 0.62, 2.2, 4),
  ];
  private sky!: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private hemi = new THREE.HemisphereLight("#9db8a8", "#2a3329", 0.5);
  // the moon and the sun are the same light, from the same gap in the canopy
  private key = new THREE.DirectionalLight("#a9cfd0", 1);
  // pink at the dial while the box is shut, the city's own amber once it opens
  private neon = new THREE.PointLight("#FF5277", 0, 300, 1);
  private dial = new THREE.MeshBasicMaterial({ color: "#FF5277", fog: false });
  private mirror: Mirror;
  private gov: Governor;
  private low = new THREE.Color();
  private high = new THREE.Color();
  private cityLow = new THREE.Color();
  private tmp = new THREE.Color();

  private tray!: ReturnType<typeof buildDrawer>;
  private trayK = 0;
  private trayAt = 0;
  private eased = false;
  private gg = { value: 0 };
  private ggAt = -99;
  private at = 0;
  private y = NaN; // the scroll, with its corners rounded off
  private vy = 0;
  private follow = 12;
  private quick = { on: false, tried: false, n: 0, ms: 0 }; // 120 Hz for the projects
  private sharpening = false;
  private intro = 0;
  private introOn = true;
  private pointer = new THREE.Vector2();
  private ease = new THREE.Vector2();
  private last = 0;
  private raf = 0;
  private w = 1;
  private h = 1;
  private dpr = 1;
  private front = makeFront();
  private colours = cityColours();
  private ceiling = luminance(this.colours.edge) * LOOK.ceiling;
  private crisp = false; // something sharp to draw over the film: the canvas goes to full resolution
  private screens = false; // project screens in view
  private soft = 1; // the misty forest needs fewer pixels than the city's tiny windows
  private running = false;
  private phone = isPhone();
  private shell: THREE.Object3D[] = []; // the outside of the box, which nobody can see from in the city
  /** for ?stats: frames drawn, and the longest wait between two */
  readonly paced = { frames: 0, worst: 0 };
  private dead = false;

  constructor(canvas: HTMLCanvasElement, private reduced: boolean, private story: Story) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, powerPreference: "high-performance" });
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.post = new Film(this.renderer, Math.min(2, this.renderer.capabilities.maxSamples || 0), this.phone);
    // the light never moves, so its shadows are drawn once and kept
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    setNight(this.colours.base);
    this.mirror = new Mirror(this.renderer);
    this.gov = new Governor(guess(this.renderer.getContext()));
    this.spend();
  }

  /** Stage by stage: the box, then the forest, then the city. `onDial` fires
   *  when the box can be shown, the promise resolves when the night is whole. */
  async start(shots: string[], opening: boolean, onDial: () => void) {
    const breathe = () => new Promise((r) => setTimeout(r, 0));
    const scene = this.scene;
    this.introOn = opening && !this.reduced;
    if (!this.introOn) this.intro = INTRO;
    const small = matchMedia("(pointer: coarse)").matches || Math.min(window.innerWidth, window.innerHeight) < 600;
    const painted = paintAll(small);
    const sheets = forestSheets(small);
    this.resize();

    scene.environment = bakeStudio(this.renderer);
    scene.environmentIntensity = 0.5;
    scene.fog = new THREE.FogExp2("#1f342b", 0.0006);
    this.key.position.copy(SUN).multiplyScalar(1600);
    this.key.castShadow = true;
    this.key.shadow.mapSize.setScalar(this.phone ? 1024 : 2048);
    Object.assign(this.key.shadow.camera, { left: -760, right: 760, top: 620, bottom: -620, near: 100, far: 3200 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 1.2;
    this.neon.position.set(0, 92, 10);
    for (const l of [this.hemi, this.key, this.neon]) { l.layers.enable(MIRROR); scene.add(l); }
    this.load = 0.1;
    const tex = await painted;
    this.load = 0.2;

    // the box itself, unchanged: only the seal inside makes way for the city
    // softened lacquer, so the light spreads instead of leaving a white dot
    const mats = makeMaterials(tex);
    for (const m of Object.values(mats)) {
      m.clearcoatRoughness = Math.max(m.clearcoatRoughness, 0.5);
      m.roughness = Math.max(m.roughness, 0.42);
    }
    const b = buildBox(mats);
    b.hanko.visible = false;
    this.boxRoot = b.root;
    this.crest = b.crest;
    this.lid = b.parts.find((p) => p.id === "lid")!;
    this.tray = buildDrawer(mats);
    b.root.add(this.tray.root);
    this.shell = b.root.children.filter((o) => o.visible && o !== this.lid.obj);
    scene.add(b.root);
    const shade = new THREE.Mesh(
      new THREE.PlaneGeometry(260, 200).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: tex.shadow, transparent: true, depthWrite: false }),
    );
    shade.position.y = 0.6;
    this.shell.push(shade);
    scene.add(shade);

    // the one neon light: a tube in the seam under the lid
    const s = new THREE.Shape();
    const x = 53, z = 31, c = 2.4;
    s.moveTo(-x + c, -z); s.lineTo(x - c, -z); s.quadraticCurveTo(x, -z, x, -z + c);
    s.lineTo(x, z - c); s.quadraticCurveTo(x, z, x - c, z);
    s.lineTo(-x + c, z); s.quadraticCurveTo(-x, z, -x, z - c);
    s.lineTo(-x, -z + c); s.quadraticCurveTo(-x, -z, -x + c, -z);
    const loop = new THREE.CatmullRomCurve3(s.getSpacedPoints(140).slice(0, -1).map((p) => new THREE.Vector3(p.x, 0, p.y)), true, "catmullrom", 0.2);
    this.rim = new THREE.MeshBasicMaterial({ color: "#FF5277", fog: false });
    const tube = new THREE.Mesh(new THREE.TubeGeometry(loop, 420, 0.4, 6, true), this.rim);
    tube.position.y = 56.3;
    b.root.add(tube);
    // the bright one: a ring of light set into the lid round the dial
    const halo = new THREE.Mesh(new THREE.TorusGeometry(13.6, 0.42, 8, 96), this.dial);
    halo.position.z = 8.9;
    this.lid.obj.add(halo);
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(7600, 32, 20),
      new THREE.ShaderMaterial({
        side: THREE.BackSide, depthWrite: false,
        uniforms: { low: { value: this.low }, high: { value: this.high }, glowK: this.air.glowK, sunAt: { value: SUN }, glow: this.air.glow },
        vertexShader: "varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: /* glsl */ `
          uniform vec3 low, high, sunAt, glow; uniform float glowK; varying vec3 d;
          void main(){
            vec3 n = normalize(d);
            vec3 c = mix(low, high, smoothstep(0.0, 0.62, n.y));
            c = mix(c, glow, pow(max(dot(n, sunAt), 0.0), 4.0) * glowK);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    this.sky.renderOrder = 4; // after everything solid
    this.sky.frustumCulled = false;
    this.sky.layers.enable(MIRROR);
    scene.add(this.sky);

    window.addEventListener("resize", this.onResize);
    window.addEventListener("pointermove", this.onPointer, { passive: true });
    this.aim(this.shot, this.introOn ? 0 : 1, 0);
    const ground = await buildGround(this.air, sheets);
    this.forest.root.add(ground);
    scene.add(this.forest.root);
    this.load = 0.35;
    const dial = Promise.all([this.post.prepare(scene, this.camera, scene), this.post.prepareSelf()]).then(() => {
      if (this.dead) return;
      this.last = performance.now();
      this.running = true;
      this.raf = requestAnimationFrame(this.tick);
      if (this.introOn) onDial();
      this.load += 0.15;
    });

    // Everything else arrives behind the turning dial. The graphics driver
    // builds shaders side by side, so each part starts as soon as it exists.
    const add = async (o: THREE.Object3D, to: THREE.Object3D, load: number) => {
      const ready = this.post.prepare(o, this.camera, scene);
      const seen = new Set<THREE.Texture>();
      o.traverse((m) => {
        const mat = (m as THREE.Mesh).material as THREE.MeshLambertMaterial | undefined;
        for (const t of [mat?.map, mat?.normalMap]) if (t?.image) seen.add(t);
      });
      await dial;
      for (const t of seen) { this.renderer.initTexture(t); await breathe(); }
      await ready;
      if (this.dead) return;
      to.add(o);
      this.load += load;
    };
    const city = buildCity(this.time, this.gg, tex, this.mirror.wet, TIERS.high.leaves, flags().cars, this.front, this.colours);
    this.cityRain = makeCityRain(TIERS.high.rain, city.roofs, FLOOR, this.colours.street);
    const both = new THREE.Group().add(city.root, city.walls);
    const parts = [add(both, b.root, 0.15).then(() => { this.city = city; this.spend(); })];
    await breathe();
    for (const o of [...this.rain, this.cityRain, ...this.flies, this.spores]) parts.push(add(o, scene, 0));
    const trees = await buildForest(this.air, sheets, tex, this.phone);
    parts.push(add(trees.root, this.forest.root, 0.25).then(() => { this.renderer.shadowMap.needsUpdate = true; }));
    await breathe();
    const ring = buildRing(shots, this.air, tex, flags().leaves, {
      small: Math.min(window.innerWidth, window.innerHeight) < 600,
      aniso: this.renderer.capabilities.getMaxAnisotropy(),
      pink: this.colours.edge.clone().convertLinearToSRGB(),
      rim: this.colours.rim.clone().convertLinearToSRGB(),
      upload: (t) => { if (!this.dead) this.renderer.initTexture(t); },
    }, this.front);
    ring.root.position.y = 31;
    const pictures = Promise.all([ring.start(), this.renderer.compileAsync(ring.front, this.camera), city.code && this.renderer.compileAsync(city.code, this.camera)]);
    parts.push(add(ring.root, b.root, 0.1).then(async () => { await pictures; if (this.dead) ring.dispose(); else this.ring = ring; }));
    await Promise.all(parts);
    await dial;
    this.whole = true;
  }

  /** good game: the city's windows say so for a few seconds */
  cheer() { this.ggAt = performance.now() / 1000; }

  private seen = { at: 0, text: "" };
  gpu() {
    const gl = this.renderer.getContext(), x = gl.getExtension("WEBGL_debug_renderer_info");
    return String(gl.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  }
  /** for ?stats */
  info(light: boolean) {
    const now = performance.now();
    if (light && this.post.stretch && now - this.seen.at > 1900) {
      const p = this.post.peak(), edge = luminance(this.colours.edge);
      this.seen = { at: now, text: `\nluminance: city ${p.top.toFixed(3)} (ceiling ${Math.min(1, this.post.mood.cap).toFixed(3)}), street code ${this.ceiling.toFixed(3)}, frame edge ${edge.toFixed(3)}, teal ${(luminance(this.colours.rim) * LOOK.rim).toFixed(3)}\ndeep shadow ${(p.dark * 100).toFixed(0)}% of the picture, duck ${this.post.mood.duck.toFixed(2)}` };
    }
    return `${this.gov.tier}, scene ${this.dpr.toFixed(2)}, canvas ${this.renderer.domElement.width}x${this.renderer.domElement.height}${light && this.post.stretch ? this.seen.text : ""}`;
  }

  skip() { this.intro = INTRO; this.introOn = false; }

  private resize = () => {
    // the canvas is as tall as the largest viewport, so a phone hiding its
    // toolbar mid-scroll changes nothing here
    const el = this.renderer.domElement;
    this.w = el.clientWidth || window.innerWidth;
    this.h = el.clientHeight || window.innerHeight;
    // A phone keeps one canvas size all night: changing it mid-scroll is a visible hitch.
    const crisp = this.crisp || this.phone;
    this.post.stretch = crisp;
    this.renderer.setPixelRatio(crisp ? Math.max(this.dpr * this.soft, this.sharp()) : this.dpr * this.soft);
    this.renderer.setSize(this.w, this.h, false);
    this.mirror.setSize(this.w * this.dpr, this.h * this.dpr);
    this.post.setSize(Math.floor(this.w * this.dpr * this.soft), Math.floor(this.h * this.dpr * this.soft));
    this.camera.aspect = this.w / this.h;
  };
  /** What the project screens are drawn at, whatever the scene can afford.
   *  The scene behind them keeps its own, lower resolution. */
  private sharp() { return Math.min(window.devicePixelRatio || 1, 2, Math.sqrt((this.screens || this.phone ? 5.4e6 : 2.5e6) / (this.w * this.h))); } // small print needs more than street code does
  private onResize = () => {
    const el = this.renderer.domElement;
    if (el.clientWidth === this.w && el.clientHeight === this.h) return;
    this.spend(this.keep);
    this.resize();
  };

  private onPointer = (e: PointerEvent) => {
    if (e.pointerType !== "touch") this.pointer.set((e.clientX / this.w) * 2 - 1, (e.clientY / this.h) * 2 - 1);
  };

  private tick = (now: number) => {
    if (!this.running) return;
    this.raf = requestAnimationFrame(this.tick);
    // a 120 Hz phone would draw twice as often as the scene needs, and heat up for it
    if (this.phone && !this.quick.on && now - this.last < 10) return;
    if (this.quick.on) this.pace(now - this.last);
    const real = (now - this.last) / 1000; // the true gap: a clamped one would hide stalls
    this.paced.frames++;
    this.paced.worst = Math.max(this.paced.worst, now - this.last);
    const dt = Math.min(real, 0.1);
    this.last = now;
    if (!this.reduced) this.time.value += dt;
    const t = this.time.value;
    const s = this.shot;

    // scroll → shot, eased. Reduced motion keeps the camera still and only
    // lets the hour change.
    const y = this.reduced ? window.scrollY : this.glide(window.scrollY, dt);
    this.story.read(y, this.goal);
    if (this.reduced) {
      const { hour, veil } = this.goal;
      Object.assign(this.goal, gate, { hour, veil, fog: lerp(gate.fog, Math.log(0.0004), hour), neon: 1 });
    }
    const k = this.reduced ? 1 : damp(this.follow, dt);
    for (const key of shotKeys) s[key] = lerp(s[key], this.goal[key], k);

    this.at = lerp(this.at, this.story.project(y), damp(this.follow * 2, dt));

    // the opening
    if (window.scrollY > 40) { this.hurry = true; this.paused = false; }
    if (!this.whole && this.introOn && this.intro < INTRO) this.wait += dt;
    // the dial cannot give until there is a world behind the lid
    if (this.intro < INTRO) this.intro = Math.min(this.paused ? Math.max(0.45, this.intro) : this.whole ? INTRO : 0.45, this.intro + dt * (this.hurry ? 2.6 : 1));
    const open = ss(1.35, 3.3, this.intro);
    const back = inOut(clamp01((this.intro - 0.5) / 2.7));
let turn = this.introOn ? -(Math.PI / 2) * (Math.floor(this.wait / 1.4) + ss(0.5, 0.95, (this.wait / 1.4) % 1) + ss(0.5, 0.8, this.intro) + ss(0.9, 1.2, this.intro)) : 0;
    if (this.paused) this.eased = true;
    if (this.eased) {
      // follow the visitor's hand, then settle back; the dial looks the same every quarter turn
      const now = this.crest.rotation.z, step = this.paused ? Math.PI * 2 : Math.PI / 2;
      const d = (this.paused ? -this.dialAt : turn) - now;
      turn = now + (d - Math.round(d / step) * step) * damp(12, dt);
    }
    this.crest.rotation.z = turn;

    // the lid turns on its back edge
    const lid = open * s.lid;
    const a = lid * 1.95;
    const g = this.lid.obj;
    g.position.set(0, 56 + 1.4 * Math.min(1, lid * 8) + Math.sin(a) * 38, -38 + Math.cos(a) * 38);
    g.rotation.set(-Math.PI / 2 - a, 0, 0);

    this.light(s, t, open);
    this.aim(s, back, dt);
    const h = hours(s.hour);
    this.city?.update(h.lamps, h.day, this.cityLow, h.rain, ss(54, 104, this.camera.position.y) * (1 - ss(0.5, 0.8, s.hour)));
    const g0 = now / 1000 - this.ggAt;
    this.gg.value = this.reduced ? (g0 < 7 ? 1 : 0) : ss(0, 0.4, g0) * (1 - ss(6.4, 7, g0));
    // the drawer comes out once the lid is down and the morning is in
    const slide = this.drawer && lid < 0.02 && s.hour > 0.9 ? 1 : 0;
    this.trayK = this.reduced ? slide : lerp(this.trayK, slide, damp(2.6, dt));
    this.tray.update(this.trayK);
    if (Math.abs(this.trayK - this.trayAt) > 0.08) { this.trayAt = this.trayK; this.renderer.shadowMap.needsUpdate = true; }
    // from outside, the city stands higher in the box so its lights show over the rim
    if (this.city) this.city.root.position.y = 23 * ss(105, 185, this.camera.position.y) * open;
    this.ring?.update(this.at, ss(0, 1, s.ring), t, !this.reduced, dt);
    const screens = !!this.ring?.front.visible;
    if (this.ring && !this.sharpening && (this.lens < 0.5 || screens)) {
      this.sharpening = true;
      void this.ring.sharpen(() => this.at);
    }
    if (this.phone) this.hasten(screens && this.ring!.focus > 0 && this.lens === 0);
    const code = this.code(s, h.lamps, open), crisp = screens || code;
    if (screens !== this.screens || crisp !== this.crisp) { this.screens = screens; this.crisp = crisp; if (!this.phone) this.resize(); }

    // the city steps back while a project is in front, and returns between them
    const front = screens ? this.ring!.focus : 0, mood = this.post.mood;
    mood.duck = LOOK.duck * front;
    mood.shade = LOOK.shade * front;
    mood.at.set(0.5 + s.ox, 0.5 + s.oy);
    // the ceiling holds all night; it lifts for the morning, and outside the box
    mood.cap = lerp(this.ceiling, 4, Math.max(this.lens, ss(0.52, 0.7, s.hour)));
    // the shadows only change when the lid does
    if (this.lens > 0 && Math.abs(lid - this.shadeAt) > (this.phone ? 0.07 : 0.015)) {
      this.shadeAt = lid;
      this.renderer.shadowMap.needsUpdate = true;
    }
    // nothing is worth drawing behind the poster
    if (!this.whole && !this.introOn) return;
    // the wet streets only matter once the camera is down among them
    const plain = this.city?.air.plain;
    if (plain) plain.value = 1; // a blurred reflection needs no furniture in its rooms
    if (this.whole) this.mirror.update(this.scene, this.camera, this.lens < 0.9 ? spending(this.gov.tier, this.phone).mirror * (this.screens ? 3 : 1) : 0);
    if (plain) plain.value = 0;
    this.post.render(this.scene, this.camera, t, this.lens, this.subject());
    if (this.crisp) {
      const top: THREE.Object3D[] = [];
      if (code) top.push(this.city!.code!);
      if (screens) top.push(this.ring!.front);
      this.post.over(top, this.camera, this.front);
    }
    this.onFrame?.({ hour: s.hour, veil: s.veil, ring: s.ring, at: this.at, intro: this.intro / INTRO, load: this.load });
    if (this.whole) this.adapt(real);
  };

  /** A thumb moves in little jerks. This follows it like a weight on a spring
   *  that never overshoots, so speed always builds up and dies away. */
  private glide(to: number, dt: number) {
    const far = Math.abs(to - this.y);
    if (!(far < this.h * 1.5)) { // the first frame, or a jump: cross over gently instead of racing through every scene
      this.y = to; this.vy = 0; this.follow = 5;
      return to;
    }
    this.follow = lerp(this.follow, 12, damp(1.5, dt));
    const w = 18, x = this.y - to, c = (this.vy + w * x) * dt, e = Math.exp(-w * dt);
    this.vy = (this.vy - w * c) * e;
    return (this.y = to + (x + c) * e);
  }

  /** On a 120 Hz phone the projects may run at the screen's full rate: nothing
   *  else on the page moves while they turn. One try; if it cannot keep up, an
   *  even 60 looks better than an uneven 90. */
  private hasten(here: boolean) {
    const q = this.quick;
    if (!here) q.on = false;
    else if (!q.on && !q.tried && this.gov.tier !== "low") Object.assign(q, { on: true, n: 0, ms: 0 });
  }
  private pace(ms: number) {
    const q = this.quick;
    q.n++; q.ms += ms;
    if (q.n < 40) return;
    if (q.ms / q.n > 9.6) { q.on = false; q.tried = true; }
    q.n = q.ms = 0;
  }

  /** how far to what we are looking at: the box from outside, the frame in front when inside */
  private subject() {
    return this.screens && this.lens < 0.5 ? 17 : Math.max(20, this._c.set(0, 45, 0).distanceTo(this.camera.position));
  }
  private _c = new THREE.Vector3();

  /** the machine code on the streets; returns whether there is any to draw */
  private code(s: Shot, lamps: number, open: number) {
    const o = this.city?.code;
    if (!o) return false;
    const u = o.material.uniforms, away = this.camera.position.length();
    // from the clearing the streets are too small and too steep to see
    const k = lamps * open * (1 - ss(215, 250, away)) * (1 - ss(0.5, 0.64, s.hour)); // it goes out before the sky pales
    o.visible = k > 0.02;
    if (!o.visible) return false;
    u.uK.value = k;
    u.uFog.value = Math.exp(s.fog) * 0.8;
    // the code's own brightness: under the city's ceiling, like everything else in it
    u.uTop.value = this.ceiling / luminance(this.colours.street);
    u.uFine.value = this.gov.tier === "low" ? 0 : 1;
    this.city!.root.updateWorldMatrix(true, false);
    o.matrix.copy(this.city!.root.matrixWorld);
    o.matrixWorldNeedsUpdate = true;
    return true;
  }

  /** one light, one hour: see hours.ts for how the night changes */
  private light(s: Shot, t: number, open: number) {
    const h = hours(s.hour);
    const { first, dawn } = h;
    const inside = ss(66, 48, this.camera.position.y) * (this.insideBox(4) ? 1 : 0);
    const out = 1 - inside;
    this.lens = out;
    const soft = this.phone ? 1 : out > 0.02 ? 0.82 : this.screens ? 0.74 : 0.86; // a dark, wet city hides it, and what must be sharp is drawn over the top
    if (soft !== this.soft) {
      this.soft = soft;
      this.resize();
    }
    h.sky("low", this.low);
    h.sky("high", this.high);
    this.cityLow.copy(this.low);
    this.low.lerp(h.wood("low", this.tmp), out);
    this.high.lerp(h.wood("high", this.tmp), out);
    const air = this.air;
    air.haze.value.copy(this.low);
    h.wood("glow", air.glow.value);
    air.glowK.value = out * lerp(0.55, 1, dawn);
    // the shafts are there all night; morning only warms and lifts them
    air.beam.value = lerp(0.1, 0.12, first) + dawn * 0.26;
    const fog = this.scene.fog as THREE.FogExp2;
    fog.density = Math.exp(s.fog);
    fog.color.copy(this.low);
    this.hemi.intensity = lerp(1.05, 1.6, first) + dawn * 1.2 - inside * lerp(0.45, -0.5, first);
    this.hemi.color.set("#a9c4b4").lerp(this.tmp.set("#f6e9cf"), dawn);
    h.wood("sun", this.key.color);
    this.key.intensity = lerp(1.5, 1.9, first) * lerp(lerp(0.2, 0.55, first), 1, out) + dawn * 3;
    air.sun.value.copy(this.key.color).multiplyScalar(this.key.intensity * 0.42);
    const grey = (this.low.r + this.low.g + this.low.b) / 3;
    air.sky.value.copy(this.low).lerp(this.tmp.setRGB(grey, grey, grey), 0.55).multiplyScalar(lerp(2.7, 1.9, first) - dawn * 0.4);
    air.earth.value.set("#6b5138").multiplyScalar(lerp(0.6, 0.8, first) + dawn * 0.5);
    this.scene.environmentIntensity = lerp(0.72, 0.95, dawn);

    // the neon: a slow pulse while the box is shut, then steady, then out
    const pulse = this.reduced ? 1 : lerp(0.62 + 0.38 * Math.sin(t * 5), 0.97 + 0.03 * Math.sin(t * 9), open);
    const on = s.neon * pulse * h.neon;
    const unlit = this.tmp.set("#5b4643").multiplyScalar(0.35 + 0.5 * dawn);
    this.rim.color.set("#FF5277").multiplyScalar(0.7 * on).add(unlit.clone().multiplyScalar(1 - on));
    this.dial.color.set("#FF5277").multiplyScalar(3.5 * on).add(unlit.multiplyScalar(1 - on));
    this.neon.color.set("#FF5277").lerp(this.colours.street, open);
    this.neon.position.set(0, lerp(80, 74, open), lerp(6, -4, open));
    this.neon.intensity = lerp(170, 70, open) * on * (1 - inside);
    // leaves never turn pink: they only see the box once its light is amber
    air.neon.value.copy(this.neon.color).multiplyScalar(0.55 * on * open);

    const wet = this.reduced ? 0 : h.rain;
    const cam = this.camera.position;
    if (this.cityRain) {
      this.cityRain.visible = wet > 0.01 && inside > 0.5;
      const v = this.cityRain.material.uniforms;
      v.t.value = t;
      v.amount.value = wet;
      v.center.value.copy(cam);
    }
    this.rain.forEach((r) => {
      r.visible = wet > 0.01 && inside < 0.5;
      const v = r.material.uniforms;
      v.t.value = t;
      v.amount.value = wet * 0.4;
      v.center.value.copy(cam);
    });
    this.flies.forEach((f) => {
      f.visible = open > 0.05;
      const v = f.material.uniforms;
      v.t.value = t;
      v.scale.value = this.h * this.dpr * 0.5;
      v.amount.value = (1 - dawn) * open;
    });
    // nothing outside can be seen from in here except the sky
    this.forest.root.visible = this.spores.visible = inside < 0.98;
    for (const o of this.shell) o.visible = inside < 1;
    this.spores.material.uniforms.k.value = lerp(0.25, 0.42, dawn);
    this.spores.material.uniforms.scale.value = this.h * this.dpr * 1.4;
    if (this.city) this.city.walls.visible = this.city.root.visible = open > 0.01 && (s.lid > 0.02 || inside > 0);
  }

  private insideBox(pad: number) {
    const p = this.camera.position;
    return Math.abs(p.x) < 50 + pad && Math.abs(p.z) < 28 + pad;
  }

  private _a = new THREE.Vector3();
  private _b = new THREE.Vector3();
  private aim(s: Shot, back: number, dt: number) {
    const cam = this.camera;
    this.ease.lerp(this.pointer, damp(3, dt));
    // pointer drift scales with how far away things are
    const reach = Math.min(1, Math.max(0.02, s.py / 150)) * (this.reduced ? 0 : 1);
    this._a.set(s.px + this.ease.x * 16 * reach, s.py - this.ease.y * 9 * reach, s.pz);
    this._b.set(s.lx, s.ly, s.lz);
    if (!this.reduced && this.lens < 1) {
      // held, not mounted: a breath of movement, too slow to notice as movement
      const t = this.time.value, k = (1 - this.lens) * 0.07;
      this._a.x += (Math.sin(t * 0.53) + Math.sin(t * 0.31 + 2)) * k; this._a.y += (Math.sin(t * 0.47 + 1) + Math.sin(t * 0.79)) * k * 0.6;
      this._b.x += Math.sin(t * 0.37 + 4) * k * 1.6; this._b.y += Math.sin(t * 0.43 + 3) * k * 1.6;
    }
    let fov = s.fov;
    if (back < 1) {
      // the opening starts close over the dial
      this._a.lerp(new THREE.Vector3(26, 168, 74), 1 - back);
      this._b.lerp(new THREE.Vector3(0, 60, 0), 1 - back);
      fov = lerp(30, fov, back);
    }
    const aspect = this.w / this.h;
    // a phone sees a narrow slice, so open the lens until the sides fit
    if (aspect < 1.25) fov = (Math.atan(Math.tan((fov * Math.PI) / 360) * Math.min(1.62, 1.25 / aspect)) * 360) / Math.PI;
    cam.position.copy(this._a);
    cam.lookAt(this._b);
    cam.fov = fov;
    cam.near = this.insideBox(6) && this._a.y < 70 ? 0.25 : Math.min(6, Math.max(0.5, this._a.y / 30));
    cam.setViewOffset(this.w, this.h, -s.ox * back * this.w, s.oy * back * this.h, this.w, this.h);
    cam.updateProjectionMatrix();
    this.sky.position.copy(cam.position);
  }

  /** apply what this tier may spend */
  private spend(keep = 1) {
    const q = spending(this.gov.tier, this.phone);
    const touch = matchMedia("(pointer: coarse)").matches;
    // a budget of pixels, so a big screen costs no more than a laptop
    this.dpr = keep * Math.min(window.devicePixelRatio || 1, q.ratio, touch ? 1.5 : 2, Math.sqrt(q.pixels / (window.innerWidth * window.innerHeight)));
    this.post.bloom = q.bloom;
    this.post.focus = q.focus;
    if (this.city) { this.city.leaves.count = q.leaves; this.city.air.layers.value = q.fog; }
    if (this.cityRain) this.cityRain.geometry.instanceCount = q.rain;
  }

  private keep = 1;
  private adapt(dt: number) {
    const go = this.gov.tick(dt);
    if (!go) return;
    if (go === "down" && this.keep > 0.8) this.keep *= 0.86; // slightly fewer pixels, twice, before anything is switched off
    else if (this.gov.step(go === "down" ? -1 : 1)) {
      // stepping down must never hand the pixels back, or the step saves nothing
      const was = this.dpr;
      this.spend((this.keep = 1));
      if (go === "down" && this.dpr > was) this.keep = was / this.dpr;
    } else if (go === "down" && this.keep > (this.phone ? 0.85 : 0.62)) this.keep *= 0.86; // nothing left to switch off: fewer pixels
    else return;
    this.spend(this.keep);
    this.resize();
    console.info(`[night] ${this.gov.tier}, resolution ${this.dpr.toFixed(2)}`);
  }

  dispose() {
    this.dead = true;
    this.mirror.dispose();
    this.running = false;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.onResize);
    window.removeEventListener("pointermove", this.onPointer);
    this.ring?.dispose();
    this.post.dispose();
    this.scene.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.renderer.dispose();
  }
}

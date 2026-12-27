import * as THREE from "three";
import { sway, type Air } from "./forest";
import { rng } from "./rng";
import { H, plate, Screen, W, type Front, type ScreenSetup } from "./screen";
import type { Tex } from "./tex";

const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const EU = new THREE.Euler();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();

const R = 17;

/** The five projects as screens on a ring. The frames and their light belong to
 *  the scene; the pictures are in `front`, drawn sharp on top (see screen.ts).
 *  The leaves grow behind the frame and only catch the moon. */
export function buildRing(shots: string[], air: Air, tex: Tex, leafy: boolean, setup: ScreenSetup, share: Front) {
  const root = new THREE.Group();
  const STEP = (Math.PI * 2) / shots.length;
  const front = new THREE.Scene();
  const r = rng(41);

  const bend = (g: THREE.BufferGeometry, rad: number) => {
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = p.getX(i) / R;
      const d = rad + p.getZ(i);
      p.setXYZ(i, Math.sin(a) * d, p.getY(i), -Math.cos(a) * d);
    }
    g.computeVertexNormals();
    return g;
  };
  const face = bend(plate(), R);
  const back = bend(new THREE.BoxGeometry(W + 0.5, H + 0.5, 0.35, 28, 1, 1), R + 0.24);
  const board = new THREE.MeshLambertMaterial({ color: "#2a332b" });

  const hw = W / 2 + 0.25;
  const hh = H / 2 + 0.25;

  // the light a screen throws on the damp air round it
  const GW = W + 10, GH = H + 9;
  const halo = bend(new THREE.PlaneGeometry(GW, GH, 28, 1), R + 0.62);
  const glowM = () => new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    uniforms: { k: { value: 0 }, color: { value: new THREE.Color("#F9E8E3") } },
    vertexShader: "varying vec2 p; void main(){ p = (uv - 0.5) * vec2(" + GW.toFixed(1) + ", " + GH.toFixed(1) + "); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader: `uniform float k; uniform vec3 color; varying vec2 p;
      void main(){ float d = length(max(abs(p) - vec2(${(W / 2).toFixed(2)}, ${(H / 2).toFixed(2)}), 0.0));
        gl_FragColor = vec4(color * k * (0.085 * exp(-d * 2.2) + 0.03 * exp(-d * 0.45)) * smoothstep(4.4, 2.2, d), 1.0); }`,
  });

  const leafM = new THREE.MeshLambertMaterial({ map: tex.leaf, alphaTest: 0.45, side: THREE.DoubleSide });
  sway(leafM, air.t, 0.1, "position.y");
  const swaying = leafM.onBeforeCompile;
  leafM.onBeforeCompile = (s, gl) => {
    swaying.call(leafM, s, gl);
    s.uniforms.uMoon = air.sun;
    // moonlight coming through from behind
    s.fragmentShader = "uniform vec3 uMoon;\n" + s.fragmentShader.replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uMoon * 0.75;");
  };
  leafM.customProgramCacheKey = () => "ring leaf";
  const leafG = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
  const greens = ["#66795a", "#4f6550", "#74835f", "#3f5444"];
  const LEAVES = 150;

  const cards = shots.map((src, i) => {
    const g = new THREE.Group();
    const screen = new Screen(face, src, setup, share);
    front.add(screen.mesh);
    const glow = glowM();
    g.add(new THREE.Mesh(back, board));
    const light = new THREE.Mesh(halo, glow);
    light.renderOrder = 5;
    g.add(light);
    if (leafy) {
      const leaves = new THREE.InstancedMesh(leafG, leafM, LEAVES);
      for (let k = 0; k < LEAVES; k++) {
        // rooted behind the frame, growing outward: thick at the top corners
        const side = r() < 0.5 ? -1 : 1, along = Math.pow(r(), 1.7), top = r() < 0.6;
        const x = side * (top ? hw - along * W * 0.44 : hw - 0.1);
        const y = top ? hh - 0.15 : hh - along * H * 0.9;
        const out = top ? -side * 0.45 * (1 - along) + (r() - 0.5) * 1.3 : -side * (1.35 + (r() - 0.35) * 1.1);
        const s = 0.75 + r() * 0.75, deep = R + 0.8 + r() * 0.7;
        M.compose(P.set(Math.sin(x / R) * deep, y, -Math.cos(x / R) * deep), Q.setFromEuler(EU.set((r() - 0.5) * 0.9, -x / R + (r() - 0.5) * 0.9, out, "YXZ")), S.set(s, s, s));
        leaves.setMatrixAt(k, M);
        leaves.setColorAt(k, C.set(greens[(r() * 4) | 0]));
      }
      leaves.frustumCulled = false;
      g.add(leaves);
    }
    g.rotation.y = -i * STEP;
    root.add(g);
    return { g, screen, glow };
  });

  return {
    root,
    front,
    start: () => Promise.all(cards.map((c) => c.screen.start())),
    dispose() { cards.forEach((c) => c.screen.dispose()); },
    /** at: which project is in front, as a running number; k: 0 away → 1 in place */
    update(at: number, k: number, t: number, moving: boolean, dt: number) {
      if (root.visible && k <= 0.01) cards.forEach((c) => c.screen.release());
      root.visible = front.visible = k > 0.01;
      if (!root.visible) return;
      root.rotation.y = at * STEP + (1 - k) * -1.5;
      cards.forEach((c, i) => {
        const near = Math.max(0, 1 - Math.abs(at - i) * 1.6);
        c.g.position.y = (1 - k) * -26 + (moving ? Math.sin(t * 0.5 + i * 1.9) * 0.16 : 0) + (i % 2 ? 0.5 : -0.3) * (1 - near);
        c.glow.uniforms.k.value = near;
        c.screen.update(Math.abs(at - i), near, dt);
      });
      root.updateWorldMatrix(true, true);
      cards.forEach((c) => { c.screen.mesh.matrix.copy(c.g.matrixWorld); c.screen.mesh.matrixWorldNeedsUpdate = true; });
    },
  };
}

import * as THREE from "three";
import { FLOOR } from "./city/plan";
import { MIRROR } from "./city";

/** The city seen in its own wet streets: a second, half-size view from below
 *  the road, refreshed only every few frames. */
export class Mirror {
  readonly wet = { map: { value: null as THREE.Texture | null }, view: { value: new THREE.Matrix4() }, on: { value: 0 } };
  private rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
  private cam = new THREE.PerspectiveCamera();
  private flip = new THREE.Matrix4().makeScale(1, -1, 1).setPosition(0, 2 * FLOOR, 0);
  private bias = new THREE.Matrix4().set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
  private n = 0;

  constructor(private r: THREE.WebGLRenderer) {
    this.wet.map.value = this.rt.texture;
    this.cam.layers.set(MIRROR);
    this.cam.matrixAutoUpdate = this.cam.matrixWorldAutoUpdate = false;
  }
  setSize(w: number, h: number) { this.rt.setSize(Math.max(1, w >> 1), Math.max(1, h >> 1)); this.n = 0; }

  /** every: 0 turns the reflection off */
  update(scene: THREE.Scene, view: THREE.PerspectiveCamera, every: number) {
    this.wet.on.value = every ? 1 : 0;
    if (!every || this.n++ % every) return;
    // A mirrored view would turn every triangle inside out, so the picture is
    // flipped left to right as well, and flipped back when it is looked up.
    const c = this.cam;
    view.updateMatrixWorld();
    c.matrixWorld.multiplyMatrices(this.flip, view.matrixWorld).multiply(FLIPX);
    c.matrixWorldInverse.copy(c.matrixWorld).invert();
    c.projectionMatrix.multiplyMatrices(FLIPX, view.projectionMatrix).multiply(FLIPX);
    c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    this.wet.view.value.copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    const { r } = this, was = r.getRenderTarget();
    r.setRenderTarget(this.rt);
    r.clear();
    r.render(scene, c);
    r.setRenderTarget(was);
  }
  dispose() { this.rt.dispose(); }
}
const FLIPX = new THREE.Matrix4().makeScale(-1, 1, 1);

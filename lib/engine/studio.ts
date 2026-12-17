import * as THREE from "three";
import { palette } from "./palette";

// A tiny photo studio built inside a scene, then baked into the
// environment map. Metal and lacquer reflect this, nothing else.
// Dark room, one off-axis softbox, two strip lights, a warm floor bounce.
// All lights are tinted with the palette's paper whites.

function panel(scene: THREE.Scene, w: number, h: number, intensity: number, pos: [number, number, number], color: string = palette.paper2) {
  const mat = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(intensity), side: THREE.DoubleSide });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(...pos);
  m.lookAt(0, 0, 0);
  scene.add(m);
  return m;
}

export function bakeStudio(renderer: THREE.WebGLRenderer) {
  const studio = new THREE.Scene();
  const room = new THREE.Mesh(
    new THREE.BoxGeometry(100, 100, 100),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(palette.ink).multiplyScalar(0.55), side: THREE.BackSide }),
  );
  studio.add(room);

  panel(studio, 22, 14, 3.2, [-22, 20, 20]); // key softbox, off axis
  panel(studio, 2.4, 34, 7, [30, 4, 12]); // strip: edge line, right
  panel(studio, 2.4, 30, 5, [-26, 2, -16], palette.paper); // strip: edge line, back left
  const floor = panel(studio, 90, 90, 0.35, [0, -30, 0], palette.paper3); // warm bounce
  floor.lookAt(0, 1000, 0);

  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(studio, 0.02).texture;
  pmrem.dispose();
  studio.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) {
      m.geometry.dispose();
      (m.material as THREE.Material).dispose();
    }
  });
  return env;
}

/** direct light so the wood (which is not a mirror) has a key and a fill */
export function addLights(scene: THREE.Scene) {
  const key = new THREE.DirectionalLight(palette.paper2, 2.1);
  key.position.set(-220, 320, 240);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.camera.left = -200;
  key.shadow.camera.right = 200;
  key.shadow.camera.top = 200;
  key.shadow.camera.bottom = -200;
  key.shadow.camera.near = 50;
  key.shadow.camera.far = 900;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.6;
  key.shadow.radius = 4;
  scene.add(key);
  const fill = new THREE.HemisphereLight(palette.paper2, palette.ink2, 0.55);
  scene.add(fill);
  return { key, fill };
}

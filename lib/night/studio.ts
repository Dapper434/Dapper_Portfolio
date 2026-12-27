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

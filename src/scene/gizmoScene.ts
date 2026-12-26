/** Geometry of the orientation gizmo. */
import * as THREE from "three";

const AXES = [
  { dir: new THREE.Vector3(1, 0, 0), label: "X", colour: 0xff453a },
  { dir: new THREE.Vector3(-1, 0, 0), label: "", colour: 0xff453a },
  { dir: new THREE.Vector3(0, 1, 0), label: "Y", colour: 0x30d158 },
  { dir: new THREE.Vector3(0, -1, 0), label: "", colour: 0x30d158 },
  { dir: new THREE.Vector3(0, 0, 1), label: "Z", colour: 0x0a84ff },
  { dir: new THREE.Vector3(0, 0, -1), label: "", colour: 0x0a84ff },
];

function labelSprite(text: string, colour: number): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d")!;
  g.fillStyle = `#${colour.toString(16).padStart(6, "0")}`;
  g.beginPath(); g.arc(32, 32, 29, 0, Math.PI * 2); g.fill();
  if (text) {
    g.fillStyle = "#fff";
    g.font = "700 34px -apple-system, system-ui, sans-serif";
    g.textAlign = "center"; g.textBaseline = "middle";
    g.fillText(text, 32, 34);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = 4;
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  s.scale.setScalar(0.4);
  return s;
}

export type Gizmo = {
  scene: THREE.Scene;
  camera: THREE.OrthographicCamera;
  root: THREE.Group;
  handles: { sprite: THREE.Sprite; dir: THREE.Vector3 }[];
  dispose: () => void;
};

export function createGizmo(): Gizmo {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1.7, 1.7, 1.7, -1.7, 0.1, 20);
  camera.position.set(0, 0, 5);

  const root = new THREE.Group();
  scene.add(root);
  const handles: { sprite: THREE.Sprite; dir: THREE.Vector3 }[] = [];
  const bin: { dispose: () => void }[] = [];

  for (const a of AXES) {
    if (a.label) {
      const geo = new THREE.CylinderGeometry(0.05, 0.05, 1, 8);
      const mat = new THREE.MeshBasicMaterial({ color: a.colour });
      const stick = new THREE.Mesh(geo, mat);
      stick.position.copy(a.dir).multiplyScalar(0.5);
      stick.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), a.dir);
      root.add(stick);
      bin.push(geo, mat);
    }
    const s = labelSprite(a.label, a.colour);
    s.position.copy(a.dir);
    s.material.opacity = a.label ? 1 : 0.4;
    root.add(s);
    handles.push({ sprite: s, dir: a.dir.clone() });
    bin.push(s.material, s.material.map!);
  }

  return {
    scene, camera, root, handles,
    dispose: () => bin.forEach((b) => b.dispose()),
  };
}

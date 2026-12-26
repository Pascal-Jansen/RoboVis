/** Builds the generic service robot in `public/models/robot-generic.glb`.
 *
 *  Units are meters, z points up, and the front of the robot points along +y.
 *  Run: npm run make:robot */
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import * as THREE from "three";
import { GLTFExporter } from "three/examples/jsm/exporters/GLTFExporter.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

// GLTFExporter reads its buffers through FileReader, which Node does not have.
globalThis.FileReader ??= class {
  async readAsArrayBuffer(blob) {
    this.result = await blob.arrayBuffer();
    this.onloadend?.();
  }
};

const OUT = resolve(dirname(fileURLToPath(import.meta.url)), "../public/models/robot-generic.glb");

const paint = (color, roughness = 0.55, metalness = 0) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness });
const SHELL = paint(0xe9ecef), ACCENT = paint(0x0f8a8a), DARK = paint(0x2b2f36, 0.8);
const GLASS = paint(0x111418, 0.2, 0.2);
const LIGHT = new THREE.MeshStandardMaterial({ color: 0x7fd6ff, emissive: 0x3ab8ff, emissiveIntensity: 0.9 });

const robot = new THREE.Group();
robot.name = "GenericServiceRobot";

function add(geometry, material, [x, y, z], rotate = [0, 0, 0]) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(...rotate);
  robot.add(mesh);
}
const box = (w, l, h, r) => new RoundedBoxGeometry(w, l, h, 4, r);
const cylinder = (r, h) => new THREE.CylinderGeometry(r, r, h, 32);

add(box(0.80, 0.98, 0.16, 0.05), DARK, [0, 0, 0.13]);                       // brush deck
add(box(0.70, 0.88, 0.46, 0.10), SHELL, [0, 0, 0.43]);                      // body
add(box(0.72, 0.50, 0.08, 0.04), ACCENT, [0, -0.02, 0.50]);                 // side stripe
add(box(0.54, 0.40, 0.30, 0.09), SHELL, [0, -0.16, 0.78]);                  // rear column
add(box(0.44, 0.03, 0.18, 0.012), GLASS, [0, 0.045, 0.80], [-0.25, 0, 0]);  // display
add(box(0.46, 0.03, 0.035, 0.012), LIGHT, [0, 0.435, 0.56]);                // front light
add(cylinder(0.075, 0.07), DARK, [0, 0.34, 0.69], [Math.PI / 2, 0, 0]);     // lidar
add(cylinder(0.02, 0.05), LIGHT, [0, -0.26, 0.945], [Math.PI / 2, 0, 0]);   // status light
for (const side of [-1, 1]) {
  add(cylinder(0.11, 0.06), DARK, [side * 0.31, -0.18, 0.11], [0, 0, Math.PI / 2]);
  add(new THREE.SphereGeometry(0.022, 16, 12), GLASS, [side * 0.12, 0.44, 0.47]);
}

const glb = await new GLTFExporter().parseAsync(robot, { binary: true });
mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, Buffer.from(glb));
const size = new THREE.Box3().setFromObject(robot).getSize(new THREE.Vector3());
console.log(`${OUT}\n${size.toArray().map((v) => v.toFixed(2)).join(" x ")} m, ${(glb.byteLength / 1024).toFixed(0)} kB`);

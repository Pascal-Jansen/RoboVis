/** The robot: model, path, and the transparent copies that C6 uses. */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Route } from "@/data/route";
import { routePolyline } from "@/data/route";
import { ROBOTS, type RobotId } from "@/data/robots";

/** Color of the robot path and of the box that stands in until the model has loaded. */
export const ROBOT_COLOUR = 0x9fb3c8;
/** Smallest distance between two dots on the path. */
const DOT_SPACING_M = 1;

export type RobotGhost = {
  root: THREE.Object3D;
  place(p: { x: number; y: number; heading: number }): void;
  paint(colour: string, opacity: number): void;
  hide(): void;
  dispose(): void;
};

export class Robot {
  readonly group = new THREE.Group();
  readonly path = new THREE.Group();

  private marker: THREE.Mesh;
  private body: THREE.Object3D | null = null;
  private loading: RobotId | null = null;
  private epoch = 0;

  constructor(id: RobotId) {
    const [x, y, z] = ROBOTS[id].size;
    this.marker = new THREE.Mesh(
      new THREE.BoxGeometry(y, x, z),
      new THREE.MeshStandardMaterial({ color: ROBOT_COLOUR, roughness: 0.6, transparent: true, opacity: 0.55 }),
    );
    this.marker.position.z = z / 2;
    this.group.add(this.marker);
    this.group.visible = false;
    this.group.userData.pick = "robot";
  }

  async use(id: RobotId): Promise<boolean> {
    if (this.loading === id) return this.pending ?? Promise.resolve(Boolean(this.body));
    this.loading = id;
    this.pending = this.begin(id);
    return this.pending;
  }

  private pending: Promise<boolean> | null = null;

  private async begin(id: RobotId): Promise<boolean> {
    const mine = ++this.epoch;
    if (this.body) {
      this.group.remove(this.body);
      disposeTree(this.body);
      this.body = null;
      this.group.add(this.marker);
    }
    const ok = await this.load(ROBOTS[id].url, mine);
    if (ok && mine === this.epoch) {
      const [x, y, z] = ROBOTS[id].size;
      this.marker.geometry.dispose();
      this.marker.geometry = new THREE.BoxGeometry(y, x, z);
      this.marker.position.z = z / 2;
    }
    return ok;
  }

  async load(url: string, epoch = this.epoch): Promise<boolean> {
    try {
      const gltf = await new GLTFLoader().loadAsync(url);
      const body = gltf.scene;
      if (epoch !== this.epoch) { disposeTree(body); return false; }
      body.rotation.z = -Math.PI / 2;
      body.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.castShadow = true;
        m.receiveShadow = true;
        if (!m.geometry.getAttribute("normal")) m.geometry.computeVertexNormals();
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        for (const mat of mats) {
          mat.side = THREE.FrontSide;
          (mat as THREE.MeshStandardMaterial).flatShading = false;
          mat.needsUpdate = true;
        }
      });

      this.body = body;
      this.footprintLocal = groundHull(body);
      this.group.add(body);
      this.group.remove(this.marker);
      return true;
    } catch {
      return false;
    }
  }

  footprintLocal: [number, number][] = [];

  ghost(): RobotGhost | null {
    if (!this.body) return null;
    const at = new THREE.Group();
    const body = this.body.clone(true);
    const mat = new THREE.MeshStandardMaterial({
      roughness: 0.6, metalness: 0, transparent: true,
      depthWrite: true,
      side: THREE.FrontSide, envMapIntensity: 0,
    });
    body.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      m.material = mat;
      m.castShadow = false;
      m.receiveShadow = false;
    });
    at.add(body);
    at.visible = false;
    return {
      root: at,
      place(p) {
        at.visible = true;
        at.position.set(p.x, p.y, 0);
        at.rotation.z = p.heading;
      },
      paint(colour, opacity) {
        mat.color.set(colour);
        mat.opacity = opacity;
      },
      hide() { at.visible = false; },
      dispose() { at.removeFromParent(); mat.dispose(); },
    };
  }

  place(p: { x: number; y: number; heading: number } | null) {
    this.group.visible = p !== null;
    if (!p) return;
    this.group.position.set(p.x, p.y, 0);
    this.group.rotation.z = p.heading;
  }

  showPath(route: Route | null, visible: boolean) {
    for (const o of this.path.children) {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      (m.material as THREE.Material | undefined)?.dispose?.();
    }
    this.path.clear();
    this.path.visible = visible;
    if (!route || !visible) return;
    const pts = routePolyline(route).map((p) => new THREE.Vector3(p.x, p.y, 0.025));
    if (pts.length < 2) return;
    const line = new THREE.Line(
      new THREE.BufferGeometry().setFromPoints(pts),
      new THREE.LineDashedMaterial({
        color: ROBOT_COLOUR, dashSize: 0.55, gapSize: 0.3, transparent: true, opacity: 0.9,
      }),
    );
    line.computeLineDistances();
    this.path.add(line);

    let last: { x: number; y: number } | null = null;
    for (const w of route.waypoints) {
      if (last && Math.hypot(w.x - last.x, w.y - last.y) < DOT_SPACING_M) continue;
      last = w;
      const dot = new THREE.Mesh(
        new THREE.CircleGeometry(0.11, 24),
        new THREE.MeshBasicMaterial({ color: ROBOT_COLOUR, transparent: true, opacity: 0.75 }),
      );
      dot.position.set(w.x, w.y, 0.03);
      this.path.add(dot);
    }
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
    });
  }
}

function disposeTree(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry?.dispose();
    for (const mat of Array.isArray(m.material) ? m.material : [m.material]) mat?.dispose();
  });
}

const FOOT_H = 0.45;

function groundHull(root: THREE.Object3D): [number, number][] {
  const pts: [number, number][] = [];
  const v = new THREE.Vector3();
  root.updateWorldMatrix(true, true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    const pos = m.isMesh ? m.geometry.getAttribute("position") : null;
    if (!pos) return;
    for (let i = 0; i < pos.count; i++) {
      v.fromBufferAttribute(pos as THREE.BufferAttribute, i).applyMatrix4(m.matrixWorld);
      if (v.z <= FOOT_H) pts.push([v.x, v.y]);
    }
  });
  if (pts.length < 3) return [];
  pts.sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (input: [number, number][]) => {
    const out: [number, number][] = [];
    for (const p of input) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

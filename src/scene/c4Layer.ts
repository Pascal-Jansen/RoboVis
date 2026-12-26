/** Scene layer of C4: bands between the walked line and the reference line. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { type Ribbon } from "@/concepts/c4";

const Z_RIBBON = 0.028, Z_EDGE = 0.030, Z_PATH = 0.032;
const PERSON = "#0072B2";
const ROBOT = "#E69F00";
const USUAL = "#999999";
const PATH_W = 4, USUAL_W = 2.5;

const WOBBLE_MAX_M = 0.32, WOBBLE_PER_M = 0.030;

function wobble(base: [number, number][], seed: number): [number, number][] {
  if (base.length < 2) return base;
  const p1 = (seed % 17) * 0.37, p2 = (seed % 11) * 0.61;
  const out: [number, number][] = [];
  let along = 0;
  for (let i = 0; i < base.length; i++) {
    const a = base[Math.max(0, i - 1)], b = base[Math.min(base.length - 1, i + 1)];
    if (i > 0) along += Math.hypot(base[i][0] - base[i - 1][0], base[i][1] - base[i - 1][1]);
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len, ny = dx / len;
    const amp = Math.min(WOBBLE_MAX_M, WOBBLE_PER_M * along);
    const w = amp * (0.62 * Math.sin(along * 0.85 + p1) + 0.38 * Math.sin(along * 2.1 + p2));
    out.push([base[i][0] + nx * w, base[i][1] + ny * w]);
  }
  return out;
}

export type Band = {
  ribbon: Ribbon;
  upTo: number;
  robot?: boolean;
  confidence: number;
  reveal?: boolean;
  colour?: string;
  seed?: number;
};

export class C4Layer {
  readonly group = new THREE.Group();
  private bands = new THREE.Group();
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];

  constructor() {
    this.group.add(this.bands);
    this.group.renderOrder = 2;
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  update(bands: Band[]) {
    this.clear();
    for (const b of bands) this.band(b);
  }

  private band(b: Band) {
    const steps = b.ribbon.steps.filter((s) => s.t <= b.upTo);
    if (steps.length < 2) return;
    const colour = b.robot ? ROBOT : (b.colour ?? PERSON);

    const base = wobble(steps.map((s) => [s.ux, s.uy] as [number, number]), b.seed ?? 1);

    const pos: number[] = [];
    for (let i = 0; i < steps.length - 1; i++) {
      const a = steps[i], c = steps[i + 1];
      const ba = base[i], bc = base[i + 1];
      pos.push(ba[0], ba[1], Z_RIBBON, a.x, a.y, Z_RIBBON, c.x, c.y, Z_RIBBON);
      pos.push(ba[0], ba[1], Z_RIBBON, c.x, c.y, Z_RIBBON, bc[0], bc[1], Z_RIBBON);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    this.bands.add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour).getHex(),
      transparent: true,
      opacity: 0.30 * (0.25 + 0.75 * b.confidence),
      depthWrite: false, side: THREE.DoubleSide,
    })));

    this.bands.add(this.rail(steps.map((s) => [s.x, s.y]), colour,
                             0.25 + 0.75 * b.confidence, PATH_W, Z_EDGE, null));
    this.bands.add(this.rail(base, colour, (0.25 + 0.75 * b.confidence) * 0.85,
                             USUAL_W, Z_EDGE, [0.34, 0.22]));

    if (b.reveal) {
      this.bands.add(this.rail(base, USUAL, 0.9, USUAL_W + 1.5, Z_PATH, [0.3, 0.2]));
    }
  }

  private rail(pts: [number, number][], colour: string, alpha: number, width: number,
               z: number, dash: [number, number] | null) {
    const flat: number[] = [];
    for (const [x, y] of pts) flat.push(x, y, z);
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: width,
      transparent: true, opacity: alpha, depthWrite: false,
      ...(dash ? { dashed: true, dashSize: dash[0], gapSize: dash[1] } : {}),
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    const line = new Line2(new LineGeometry().setPositions(flat), m);
    line.computeLineDistances();
    return line;
  }

  private clear() {
    for (const holder of [this.bands]) {
      for (const child of [...holder.children]) {
        holder.remove(child);
        const m = child as THREE.Mesh;
        m.geometry?.dispose?.();
        (m.material as THREE.Material | undefined)?.dispose?.();
      }
    }
    this.materials.length = 0;
  }

  dispose() { this.clear(); }
}

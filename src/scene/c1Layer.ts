/** Scene layer of C1: perception shadow, sensor range, and awareness links. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { type Awareness, type Perception } from "@/concepts/c1";
import { SITE } from "@/data/site";

const SHADOW_GREY = 0x9d9da4;
const RING_GREY = 0x9a9aa2;
const SHADOW_Z = 0.02;
const SWEEP = 720;
const SOFT_EDGE_M = 0.05;
const AWARE = "#34c759";
const UNAWARE = "#ff3b30";
const REACTION = "#E69F00";
const TAU = Math.PI * 2;

export type Person = { track: number; x: number; y: number; height?: number };

export class C1Layer {
  readonly group = new THREE.Group();
  private shadow = new THREE.Group();
  private ghosts = new THREE.Group();
  private links = new THREE.Group();
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];

  constructor() {
    this.group.add(this.shadow, this.ghosts, this.links);
    this.group.renderOrder = 2;
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  update(
    people: Person[],
    robot: { x: number; y: number; heading: number } | null,
    rows: Awareness[],
    model: Perception,
    noticed: Map<number, number>,
    reacted: Map<number, number>,
    reacting: Map<number, number>,
    phase: number,
  ) {
    this.clear();
    if (!robot) return;
    const range = Math.max(...model.sensors.map((s) => s.range_m), 0);
    const origin = model.sensors.length
      ? model.sensors.reduce((a, s) => a + s.height_m, 0) / model.sensors.length : 0.15;

    const mesh = this.sweep(robot, model.occlusion_by_bodies ? people : [],
                            model.footprint_radius_m, range);
    if (mesh) this.shadow.add(mesh);
    this.shadow.add(this.rangeRing(robot, range));

    for (const p of people) {
      const row = rows.find((r) => r.track === p.track);
      if (!row) continue;
      if (row.range <= range) {
        const aware = row.perceivable || reacted.has(p.track);
        this.links.add(this.link(p, robot, noticed.has(p.track), aware,
                                 reacting.has(p.track), origin, phase));
      }
    }
  }

  private sweep(robot: { x: number; y: number }, people: Person[], r: number, range: number) {
    const lit = new Float64Array(SWEEP).fill(range);
    for (const p of people) {
      const dx = p.x - robot.x, dy = p.y - robot.y;
      const d = Math.hypot(dx, dy);
      if (d < 0.01 || d > range) continue;
      const half = Math.min(Math.asin(Math.min(r / d, 0.99)), Math.PI / 3);
      const bearing = Math.atan2(dy, dx);
      const i0 = Math.floor(((bearing - half) / TAU) * SWEEP);
      const i1 = Math.ceil(((bearing + half) / TAU) * SWEEP);
      for (let i = i0; i <= i1; i++) {
        const k = ((i % SWEEP) + SWEEP) % SWEEP;
        if (d < lit[k]) lit[k] = d;
      }
    }

    const edge = (a: number) => {
      const cx = Math.cos(a), cy = Math.sin(a);
      let t = SITE.length + SITE.width;
      if (Math.abs(cy) > 1e-9) {
        const wall = ((cy > 0 ? SITE.wallY : -SITE.wallY) - robot.y) / cy;
        if (wall > 0) t = Math.min(t, wall);
      }
      if (Math.abs(cx) > 1e-9) {
        const end = ((cx > 0 ? SITE.length : 0) - robot.x) / cx;
        if (end > 0) t = Math.min(t, end);
      }
      return Math.max(t, 0);
    };

    const pos: number[] = [], col: number[] = [];
    const sh = new THREE.Color(SHADOW_GREY), lite = new THREE.Color(0xffffff);
    const at = (a: number, d: number, c: THREE.Color) => {
      pos.push(robot.x + Math.cos(a) * d, robot.y + Math.sin(a) * d, SHADOW_Z);
      col.push(c.r, c.g, c.b);
    };
    const quad = (a0: number, a1: number, d0: number, d1: number,
                  c0: THREE.Color, c1: THREE.Color) => {
      at(a0, d0, c0); at(a1, d0, c0); at(a1, d1, c1);
      at(a0, d0, c0); at(a1, d1, c1); at(a0, d1, c1);
    };
    for (let k = 0; k < SWEEP; k++) {
      const a0 = (k / SWEEP) * TAU, a1 = ((k + 1) / SWEEP) * TAU;
      const inner = lit[k];
      const out = Math.min(edge(a0), edge(a1));
      if (out <= inner) continue;
      const soft = Math.min(inner + SOFT_EDGE_M, out);
      if (soft > inner) quad(a0, a1, inner, soft, lite, sh);
      if (out > soft) quad(a0, a1, soft, out, sh, sh);
    }
    if (!pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    return new THREE.Mesh(g, new THREE.MeshBasicMaterial({
      vertexColors: true, blending: THREE.MultiplyBlending, transparent: true,
      depthWrite: false, side: THREE.DoubleSide,
    }));
  }

  private rangeRing(robot: { x: number; y: number }, range: number) {
    const pts: number[] = [];
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * TAU;
      pts.push(robot.x + Math.cos(a) * range, robot.y + Math.sin(a) * range, SHADOW_Z);
    }
    const g = new LineGeometry();
    g.setPositions(pts);
    return new Line2(g, this.fat({ color: RING_GREY, linewidth: 2, opacity: 0.8 }));
  }

  private fat(o: { color: number | string; linewidth: number; opacity?: number;
                   dash?: [number, number]; dashOffset?: number }) {
    const m = new LineMaterial({
      color: new THREE.Color(o.color).getHex(),
      linewidth: o.linewidth,
      transparent: true,
      opacity: o.opacity ?? 1,
      dashed: Boolean(o.dash),
      dashSize: o.dash?.[0] ?? 1,
      gapSize: o.dash?.[1] ?? 1,
      dashOffset: o.dashOffset ?? 0,
      depthTest: true,
      depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    return m;
  }

  private link(
    p: Person, robot: { x: number; y: number },
    personAware: boolean, robotAware: boolean, reacting: boolean,
    originZ: number, phase: number,
  ) {
    const h = p.height && p.height > 0.6 ? p.height : 1.75;
    const from = new THREE.Vector3(p.x, p.y, h * 0.94);
    const to = new THREE.Vector3(robot.x, robot.y, originZ);
    const mid = from.clone().lerp(to, 0.5);
    const holder = new THREE.Group();

    const seg = (a: THREE.Vector3, b: THREE.Vector3) => [a.x, a.y, a.z, b.x, b.y, b.z];

    if (reacting) {
      const line = new Line2(new LineGeometry().setPositions([...seg(to, from)]), this.fat({
        color: REACTION, linewidth: 3, dash: [0.22, 0.14],
        dashOffset: -phase * 0.9,
      }));
      line.computeLineDistances();
      line.renderOrder = 1;
      holder.add(line);
      return holder;
    }

    const half = (a: THREE.Vector3, b: THREE.Vector3, aware: boolean) => {
      const l = new Line2(new LineGeometry().setPositions([...seg(a, b)]), this.fat({
        color: aware ? AWARE : UNAWARE, linewidth: 3,
      }));
      l.computeLineDistances();
      l.renderOrder = 1;
      return l;
    };
    holder.add(half(from, mid, personAware), half(mid, to, robotAware));
    return holder;
  }

  private clear() {
    for (const holder of [this.shadow, this.ghosts, this.links]) {
      for (const child of [...holder.children]) {
        holder.remove(child);
        child.traverse((o) => {
          const m = o as THREE.Mesh;
          m.geometry?.dispose?.();
          const mat = m.material as THREE.Material | THREE.Material[] | undefined;
          if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
        });
      }
    }
    this.materials.length = 0;
  }

  dispose() { this.clear(); }
}

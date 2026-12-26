/** Scene layer of C6: transparent ghosts of the robot and of the nearest person. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { ACTUAL_PERSON, ACTUAL_ROBOT, COLLISION, HYPOTHETICAL } from "@/concepts/c6";
import type { GhostBody } from "./avatars";
import type { RobotGhost } from "./robot";

const Z_FLOOR = 0.028;
const WOBBLE_M = 0.02;

const BODY_ALPHA_MIN = 0.18, BODY_ALPHA_SPAN = 0.40;
const ROBOT_ALPHA_MIN = 0.22, ROBOT_ALPHA_SPAN = 0.45;

const GHOST_FADE_M = 4.0, GHOST_FAR_ALPHA = 0.22, GHOST_MIN_ALPHA = 0.045;
const fade = (d: number) =>
  GHOST_FAR_ALPHA + (1 - GHOST_FAR_ALPHA) * Math.max(0, 1 - d / GHOST_FADE_M);

const BODY_SPACING_M = 0.55, ROBOT_SPACING_M = 0.85;

const GHOST_START_M = 0.35;

export type GhostPath = {
  points: [number, number][];
  stands?: { x: number; y: number; heading: number }[];
  height?: number;
  colour?: string;
  pose?: number[][][];
  posture?: string;
  heading?: number;
  stepS?: number;
  robot: boolean;
  hypothetical: boolean;
  weight: number;
  collisions: number[];
  from?: { x: number; y: number };
  selected: boolean;
};

export type GhostSource = {
  meshes: boolean;
  robotId: string;
  body: () => GhostBody | null;
  robot: () => RobotGhost | null;
};

export class C6Layer {
  readonly group = new THREE.Group();
  private marks = new THREE.Group();
  private bodies = new THREE.Group();
  private bodyPool: GhostBody[] = [];
  private robotPool: RobotGhost[] = [];
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];
  private seed = 1;
  private colour = new THREE.Color();

  constructor() {
    this.group.renderOrder = 3;
    this.group.add(this.marks, this.bodies);
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  update(paths: GhostPath[], make: GhostSource) {
    this.clear();
    if (make.robotId !== this.robotId) {
      for (const r of this.robotPool) r.dispose();
      this.robotPool.length = 0;
      this.robotId = make.robotId;
    }
    this.stood.length = 0;
    let bodies = 0, robots = 0;
    const order = [...paths].sort((a, b) => Number(b.selected) - Number(a.selected));
    for (const p of order) {
      this.ghost(p);
      bodies = this.bodiesOf(p, make, bodies);
      robots = this.robotOf(p, make, robots);
    }
    for (let i = bodies; i < this.bodyPool.length; i++) this.bodyPool[i].hide();
    for (let i = robots; i < this.robotPool.length; i++) this.robotPool[i].hide();
  }

  private stood: { x: number; y: number; heading: number }[] = [];
  private robotId = "";

  private ghost(g: GhostPath) {
    const alpha = 0.25 + 0.75 * g.weight;
    const colour = g.hypothetical ? HYPOTHETICAL : (g.robot ? ACTUAL_ROBOT : ACTUAL_PERSON);
    const width = (g.selected ? 3.5 : 2) * (g.robot ? 1.2 : 1);

    this.marks.add(this.line(g.points, colour, alpha, width, g.hypothetical, Z_FLOOR));

    for (const i of g.collisions) {
      const seg = g.points.slice(Math.max(0, i - 1), i + 2);
      if (seg.length >= 2) {
        this.marks.add(this.line(seg, COLLISION, Math.min(alpha + 0.25, 1),
                                 width + 1.5, g.hypothetical, Z_FLOOR + 0.002));
      }
    }

  }

  private bodiesOf(g: GhostPath, make: GhostSource, from: number): number {
    if (!g.height || !g.points.length) return from;
    let n = from;
    this.colour.set(g.colour ?? ACTUAL_PERSON);
    const base = BODY_ALPHA_MIN + BODY_ALPHA_SPAN * g.weight;
    let last: [number, number] | null = null;
    let walked = 0;
    for (let i = 0; i < g.points.length; i++) {
      const pt = g.points[i];
      const stride = i ? Math.hypot(pt[0] - g.points[i - 1][0], pt[1] - g.points[i - 1][1]) : 0;
      walked += stride;
      const speed = g.stepS ? stride / g.stepS : 0;
      const isLast = i === g.points.length - 1;
      if (!isLast && last && Math.hypot(pt[0] - last[0], pt[1] - last[1]) < BODY_SPACING_M) {
        continue;
      }
      const away = g.from ? Math.hypot(pt[0] - g.from.x, pt[1] - g.from.y) : Infinity;
      if (away < GHOST_START_M && !(isLast && n === from)) continue;
      const alpha = base * fade(away);
      if (alpha < GHOST_MIN_ALPHA) continue;
      last = pt;
      const body = make.meshes ? (this.bodyPool[n] ?? make.body()) : null;
      if (!body) { this.marks.add(this.capsule(pt, g.height, this.colour, alpha)); continue; }
      if (n >= this.bodyPool.length) { this.bodyPool.push(body); this.bodies.add(body.root); }
      n++;
      body.place({ x: pt[0], y: pt[1], height: g.height, pose: g.pose, posture: g.posture,
                   walked, speed,
                   heading: headingAt(g.points, i, g.heading ?? 0) });
      body.paint(this.colour, alpha);
    }
    return n;
  }

  private robotOf(g: GhostPath, make: GhostSource, from: number): number {
    if (!g.stands?.length) return from;
    let n = from;
    const colour = g.hypothetical ? HYPOTHETICAL : ACTUAL_ROBOT;
    const base = ROBOT_ALPHA_MIN + ROBOT_ALPHA_SPAN * g.weight + (g.selected ? 0.12 : 0);
    let last: { x: number; y: number } | null = null;
    for (let i = 0; i < g.stands.length; i++) {
      const at = g.stands[i];
      const isLast = i === g.stands.length - 1;
      if (!isLast && last && Math.hypot(at.x - last.x, at.y - last.y) < ROBOT_SPACING_M) continue;
      const alone = isLast && n === from;
      if (this.stood.some((q) => Math.hypot(q.x - at.x, q.y - at.y) < 0.2
                              && Math.abs(angleGap(q.heading, at.heading)) < 0.1)) continue;
      const away = g.from ? Math.hypot(at.x - g.from.x, at.y - g.from.y) : Infinity;
      if (away < GHOST_START_M && !alone) continue;
      const alpha = base * fade(away);
      if (alpha < GHOST_MIN_ALPHA) continue;
      const ghost = this.robotPool[n] ?? make.robot();
      if (!ghost) break;
      if (n >= this.robotPool.length) { this.robotPool.push(ghost); this.bodies.add(ghost.root); }
      n++;
      last = at;
      ghost.place(at);
      ghost.paint(colour, alpha);
      this.stood.push(at);
    }
    return n;
  }

  private line(pts: [number, number][], colour: string, alpha: number, width: number,
               sketchy: boolean, z: number) {
    const flat: number[] = [];
    for (const [x, y] of sketchy ? this.wobble(pts) : pts) flat.push(x, y, z);
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: width,
      transparent: true, opacity: alpha, depthWrite: false,
      dashed: !sketchy, dashSize: 0.22, gapSize: 0.14,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    const line = new Line2(new LineGeometry().setPositions(flat), m);
    line.computeLineDistances();
    return line;
  }

  private wobble(pts: [number, number][]): [number, number][] {
    if (pts.length < 2) return pts;
    const out: [number, number][] = [];
    let phase = (this.seed = (this.seed * 1103515245 + 12345) % 2147483648) / 2147483648 * 6.28;
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const nx = -dy / len, ny = dx / len;
      const steps = Math.max(2, Math.round(len / 0.15));
      for (let k = 0; k < steps; k++) {
        const u = k / steps;
        phase += 0.55;
        const off = (Math.sin(phase) + 0.5 * Math.sin(phase * 2.3)) * WOBBLE_M;
        out.push([a[0] + dx * u + nx * off, a[1] + dy * u + ny * off]);
      }
    }
    out.push(pts[pts.length - 1]);
    return out;
  }

  private capsule([x, y]: [number, number], height: number, colour: THREE.Color, alpha: number) {
    const geo = new THREE.CapsuleGeometry(0.18, Math.max(height - 0.36, 0.2), 4, 8);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
      color: colour.clone(), transparent: true, opacity: alpha * 0.5, depthWrite: false,
    }));
    mesh.rotation.x = Math.PI / 2;
    mesh.position.set(x, y, height / 2);
    return mesh;
  }

  private clear() {
    for (const child of [...this.marks.children]) {
      this.marks.remove(child);
      const m = child as THREE.Mesh;
      m.geometry?.dispose?.();
      (m.material as THREE.Material | undefined)?.dispose?.();
    }
    this.materials.length = 0;
  }

  dispose() {
    this.clear();
    for (const b of this.bodyPool) b.dispose();
    for (const r of this.robotPool) r.dispose();
    this.bodyPool.length = 0;
    this.robotPool.length = 0;
  }
}

function angleGap(a: number, b: number): number {
  return Math.atan2(Math.sin(a - b), Math.cos(a - b));
}

function headingAt(pts: [number, number][], i: number, fallback: number): number {
  const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
  const dx = b[0] - a[0], dy = b[1] - a[1];
  return Math.hypot(dx, dy) < 0.02 ? fallback : Math.atan2(dy, dx);
}

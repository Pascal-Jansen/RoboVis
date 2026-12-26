/** Scene layer of C3: personal zones, their overlaps, o-spaces, and formation lines. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { LineSegments2 } from "three/examples/jsm/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/examples/jsm/lines/LineSegmentsGeometry.js";
import { exposureColour, type FormationClass, type Poly } from "@/concepts/c3";
import { PROXEMIC_ZONES } from "./domain";

const RIM = 0.0015;
const Z_GROUP_RIM = 0.038;
const Z_PATH = 0.042;
const Z_ZONE = 0.022;
const FAINT = 0.05;
const ZONE_RIM_ALPHA = 0.62;

const BORDER: Record<ZoneKind, number[]> = {
  person: [0.55, 0.22],
  group: [0.55, 0.18, 0.05, 0.18, 0.05, 0.18],
  robot: [0.05, 0.22],
};
const PERSONAL = PROXEMIC_ZONES.find((z) => z.id === "personal")!;
const ZONE_INK = 0.11;
const AREA_LINE = "#9d9da8";
const AREA_DASH = [0.45, 0.30];

const FORMATION_LINE = "#c8c8d2";
const FOOT_R = 0.24;

export type ZoneKind = "person" | "group" | "robot";

export type Zone = {
  kind: ZoneKind;
  at: [number, number];
  offset: number;
  alpha: number;
};

export type Formation = {
  o: Poly;
  klass: FormationClass;
  members: Poly;
  memberColours?: string[];
  robotVertex: [number, number] | null;
  alpha: number;
};

type Circle = { x: number; y: number; r: number };

function insideSpans(a: Circle, others: Circle[]): [number, number][] {
  const out: [number, number][] = [];
  for (const b of others) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const d = Math.hypot(dx, dy);
    if (d >= a.r + b.r) continue;
    if (d + a.r <= b.r) return [[-Math.PI, Math.PI]];
    if (d + b.r <= a.r) continue;
    const half = Math.acos(Math.min(1, Math.max(-1,
      (d * d + a.r * a.r - b.r * b.r) / (2 * d * a.r))));
    const mid = Math.atan2(dy, dx);
    out.push([mid - half, mid + half]);
  }
  return out;
}

function inAny(t: number, spans: [number, number][]): boolean {
  for (const [a, b] of spans) {
    for (const k of [-2 * Math.PI, 0, 2 * Math.PI]) {
      if (t + k >= a && t + k <= b) return true;
    }
  }
  return false;
}

function dashSpans(r: number, pattern: number[]): [number, number][] {
  const period = pattern.reduce((x, y) => x + y, 0);
  const circumference = 2 * Math.PI * r;
  const reps = Math.max(4, Math.round(circumference / period));
  const scale = circumference / (reps * period);
  const out: [number, number][] = [];
  let along = 0;
  for (let k = 0; k < reps; k++) {
    for (let i = 0; i < pattern.length; i++) {
      const len = pattern[i] * scale;
      if (i % 2 === 0) {
        out.push([(along / circumference) * Math.PI * 2 - Math.PI,
                  ((along + len) / circumference) * Math.PI * 2 - Math.PI]);
      }
      along += len;
    }
  }
  return out;
}

function lens(a: Circle, b: Circle): Poly {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.hypot(dx, dy);
  if (d >= a.r + b.r) return [];
  const whole = (c: Circle): Poly => {
    const p: Poly = [];
    const n = Math.max(24, Math.round(c.r * 12));
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2;
      p.push([c.x + Math.cos(t) * c.r, c.y + Math.sin(t) * c.r]);
    }
    return p;
  };
  if (d + a.r <= b.r) return whole(a);
  if (d + b.r <= a.r) return whole(b);
  const arc = (c: Circle, mid: number, half: number, forward: boolean): Poly => {
    const steps = Math.max(6, Math.ceil((2 * half * c.r) / 0.08));
    const p: Poly = [];
    for (let i = 0; i <= steps; i++) {
      const t = forward ? mid - half + (2 * half * i) / steps
                        : mid + half - (2 * half * i) / steps;
      p.push([c.x + Math.cos(t) * c.r, c.y + Math.sin(t) * c.r]);
    }
    return p;
  };
  const clamp = (v: number) => Math.min(1, Math.max(-1, v));
  const halfA = Math.acos(clamp((d * d + a.r * a.r - b.r * b.r) / (2 * d * a.r)));
  const halfB = Math.acos(clamp((d * d + b.r * b.r - a.r * a.r) / (2 * d * b.r)));
  const midA = Math.atan2(dy, dx), midB = midA + Math.PI;
  return [...arc(a, midA, halfA, true), ...arc(b, midB, halfB, true)];
}

export class C3Layer {
  readonly group = new THREE.Group();
  private fills = new THREE.Group();
  private rims = new THREE.Group();
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];

  constructor() {
    this.group.add(this.fills, this.rims);
    this.group.renderOrder = 2;
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  paths(tracks: { points: Poly; heat: number }[]) {
    for (const t of tracks) {
      if (t.points.length < 2) continue;
      const pts: number[] = [];
      for (const [x, y] of t.points) pts.push(x, y, Z_PATH);
      const m = new LineMaterial({
        color: new THREE.Color(exposureColour(t.heat)).getHex(), linewidth: 2 + 4 * t.heat,
        transparent: true, opacity: 0.9, depthWrite: false,
      });
      m.resolution.copy(this.resolution);
      this.materials.push(m);
      this.rims.add(new Line2(new LineGeometry().setPositions(pts), m));
    }
  }

  update(formations: Formation[], zones: Zone[] = []) {
    this.clear();
    this.zones(zones);
    for (const f of formations) {
      if (f.members.length < 2) continue;
      if (f.o.length >= 3) {
        this.rims.add(this.dashed(f.o, AREA_LINE, f.alpha * 0.9, AREA_DASH, Z_GROUP_RIM));
      }
      const order = C3Layer.ringOrderOf(f.members);
      this.rims.add(this.curve(order.map((i) => f.members[i]), FORMATION_LINE, f.alpha,
                               f.members.length > 2));
      for (const i of order) {
        this.rims.add(this.footRing(f.members[i], f.memberColours?.[i] ?? FORMATION_LINE,
                                    f.alpha));
      }
      if (f.robotVertex) {
        this.fills.add(this.square(f.robotVertex, "#E69F00", f.alpha, Z_GROUP_RIM));
      }
    }
  }

  private zones(list: Zone[]) {
    const at = list.map((w) => ({ x: w.at[0], y: w.at[1], r: w.offset + PERSONAL.radius }));

    for (let i = 0; i < list.length; i++) {
      const w = list[i], c = at[i];
      const seg = Math.max(28, Math.round(c.r * 12));

      const mesh = new THREE.Mesh(
        new THREE.CircleGeometry(c.r, seg),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(PERSONAL.colour).getHex(),
          transparent: true, opacity: FAINT * w.alpha, depthWrite: false,
          blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
        }));
      mesh.position.set(w.at[0], w.at[1], Z_ZONE);
      this.fills.add(mesh);

      const spans = insideSpans(c, at.filter((_, j) => j !== i));
      const dashes = dashSpans(c.r, BORDER[w.kind]);
      const weak: [number, number][] = [], strong: [number, number][] = [];
      for (const d of dashes) {
        (inAny((d[0] + d[1]) / 2, spans) ? strong : weak).push(d);
      }
      this.rims.add(this.arcs(w.at, c.r, weak, PERSONAL.colour, FAINT * w.alpha));
      if (strong.length) {
        this.rims.add(this.arcs(w.at, c.r, strong, PERSONAL.colour, ZONE_RIM_ALPHA * w.alpha));
      }
    }

    for (let i = 0; i < at.length; i++) {
      for (let j = i + 1; j < at.length; j++) {
        const poly = lens(at[i], at[j]);
        if (poly.length < 3) continue;
        const alpha = ZONE_INK * Math.min(list[i].alpha, list[j].alpha);
        const m = this.fill(poly, PERSONAL.colour, alpha, Z_ZONE + RIM * 0.5);
        (m.material as THREE.MeshBasicMaterial).blending = THREE.AdditiveBlending;
        this.fills.add(m);
      }
    }
  }

  private arcs(at: [number, number], r: number, spans: [number, number][],
               colour: string, alpha: number) {
    const pts: number[] = [];
    for (const [a0, a1] of spans) {
      const steps = Math.max(2, Math.ceil(((a1 - a0) * r) / 0.06));
      for (let j = 0; j < steps; j++) {
        const b0 = a0 + ((a1 - a0) * j) / steps;
        const b1 = a0 + ((a1 - a0) * (j + 1)) / steps;
        pts.push(at[0] + Math.cos(b0) * r, at[1] + Math.sin(b0) * r, Z_ZONE + RIM,
                 at[0] + Math.cos(b1) * r, at[1] + Math.sin(b1) * r, Z_ZONE + RIM);
      }
    }
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: 2.4,
      transparent: true, opacity: alpha, depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    const g = new LineSegmentsGeometry();
    g.setPositions(pts.length ? pts : [0, 0, -99, 0, 0, -99]);
    return new LineSegments2(g, m);
  }

  private static ringOrderOf(pts: Poly): number[] {
    const cx = pts.reduce((a, p) => a + p[0], 0) / pts.length;
    const cy = pts.reduce((a, p) => a + p[1], 0) / pts.length;
    return pts.map((_, i) => i)
      .sort((a, b) => Math.atan2(pts[a][1] - cy, pts[a][0] - cx)
                    - Math.atan2(pts[b][1] - cy, pts[b][0] - cx));
  }

  private curve(pts: Poly, colour: string, alpha: number, closed: boolean) {
    const v = pts.map(([x, y]) => new THREE.Vector3(x, y, Z_GROUP_RIM));
    const line = new THREE.CatmullRomCurve3(v, closed && v.length > 2, "catmullrom", 0.4);
    const out: number[] = [];
    for (const p of line.getPoints(Math.max(24, pts.length * 16))) out.push(p.x, p.y, p.z);
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: 2,
      transparent: true, opacity: alpha * 0.85, depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    return new Line2(new LineGeometry().setPositions(out), m);
  }

  private footRing(at: [number, number], colour: string, alpha: number) {
    const pts: number[] = [];
    for (let i = 0; i <= 28; i++) {
      const a = (i / 28) * Math.PI * 2;
      pts.push(at[0] + Math.cos(a) * FOOT_R, at[1] + Math.sin(a) * FOOT_R, Z_GROUP_RIM + RIM);
    }
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: 2.5,
      transparent: true, opacity: alpha, depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    return new Line2(new LineGeometry().setPositions(pts), m);
  }

  private fill(poly: Poly, colour: string, alpha: number, z: number, holes?: Poly[]) {
    const shape = new THREE.Shape();
    shape.moveTo(poly[0][0], poly[0][1]);
    for (let i = 1; i < poly.length; i++) shape.lineTo(poly[i][0], poly[i][1]);
    shape.closePath();
    for (const h of holes ?? []) {
      if (h.length < 3) continue;
      const path = new THREE.Path();
      path.moveTo(h[0][0], h[0][1]);
      for (let i = 1; i < h.length; i++) path.lineTo(h[i][0], h[i][1]);
      path.closePath();
      shape.holes.push(path);
    }
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(shape), new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour).getHex(),
      transparent: true, opacity: alpha, depthWrite: false, side: THREE.DoubleSide,
    }));
    mesh.position.z = z;
    return mesh;
  }

  private dashed(poly: Poly, colour: string, alpha: number, pattern: number[], z: number) {
    const ring = [...poly, poly[0]];
    const total = ring.reduce((sum, p, i) =>
      i === 0 ? 0 : sum + Math.hypot(p[0] - ring[i - 1][0], p[1] - ring[i - 1][1]), 0);
    const period = pattern.reduce((a, b) => a + b, 0);
    const reps = Math.max(3, Math.round(total / period));
    const scale = total / (reps * period);
    const at = (d: number): [number, number] => {
      let walked = 0;
      for (let i = 1; i < ring.length; i++) {
        const seg = Math.hypot(ring[i][0] - ring[i - 1][0], ring[i][1] - ring[i - 1][1]);
        if (walked + seg >= d || i === ring.length - 1) {
          const u = seg <= 0 ? 0 : Math.min(1, (d - walked) / seg);
          return [ring[i - 1][0] + (ring[i][0] - ring[i - 1][0]) * u,
                  ring[i - 1][1] + (ring[i][1] - ring[i - 1][1]) * u];
        }
        walked += seg;
      }
      return ring[ring.length - 1];
    };
    const pts: number[] = [];
    let along = 0;
    for (let k = 0; k < reps; k++) {
      for (let i = 0; i < pattern.length; i++) {
        const len = pattern[i] * scale;
        if (i % 2 === 0) {
          const steps = Math.max(2, Math.ceil(len / 0.12));
          for (let q = 0; q < steps; q++) {
            const a = at(along + (len * q) / steps), b = at(along + (len * (q + 1)) / steps);
            pts.push(a[0], a[1], z, b[0], b[1], z);
          }
        }
        along += len;
      }
    }
    const m = new LineMaterial({
      color: new THREE.Color(colour).getHex(), linewidth: 2,
      transparent: true, opacity: alpha, depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    const g = new LineSegmentsGeometry();
    g.setPositions(pts.length ? pts : [0, 0, -99, 0, 0, -99]);
    return new LineSegments2(g, m);
  }

  private square([x, y]: [number, number], colour: string, alpha: number, z: number) {
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.16), new THREE.MeshBasicMaterial({
      color: new THREE.Color(colour).getHex(),
      transparent: true, opacity: alpha, depthWrite: false,
    }));
    mesh.position.set(x, y, z);
    return mesh;
  }

  private clear() {
    for (const holder of [this.fills, this.rims]) {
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

/** General layers that are independent of a concept: zones, attention lines, cones, and forecasts. */
import * as THREE from "three";
import {
  PROXEMIC_ZONES, CONE_RANGE_M,
  attends, conePoints, forecast, forecastReach, type Actor,
} from "./domain";

export type DomainPerson = Actor & { track: number; sigma: number };

export type DomainInput = {
  robot: Actor | null;
  people: DomainPerson[];
};

type Vec2 = [number, number];

function fill(points: Vec2[], z: number, colour: number, opacity: number): THREE.Mesh {
  const pos: number[] = [];
  for (let i = 1; i + 1 < points.length; i++) {
    pos.push(points[0][0], points[0][1], z);
    pos.push(points[i][0], points[i][1], z);
    pos.push(points[i + 1][0], points[i + 1][1], z);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: colour, transparent: true, opacity, side: THREE.DoubleSide,
    depthWrite: false, toneMapped: false,
  }));
}

function outline(points: Vec2[], z: number, colour: number, opacity: number): THREE.Line {
  const pts = [...points, points[0]].map(([x, y]) => new THREE.Vector3(x, y, z));
  return new THREE.Line(
    new THREE.BufferGeometry().setFromPoints(pts),
    new THREE.LineBasicMaterial({ color: colour, transparent: true, opacity, toneMapped: false }),
  );
}

function tube(a: THREE.Vector3, b: THREE.Vector3, radius: number,
              colour: number, opacity: number): THREE.Mesh {
  const dir = new THREE.Vector3().subVectors(b, a);
  const len = dir.length();
  const geo = new THREE.CylinderGeometry(radius, radius, len, 10, 1, true);
  const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
    color: colour, transparent: true, opacity, toneMapped: false, side: THREE.DoubleSide,
  }));
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  mesh.position.copy(a).addScaledVector(dir, 0.5);
  return mesh;
}

const cross = (o: Vec2, a: Vec2, b: Vec2) =>
  (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

function ccw(p: Vec2[]): Vec2[] {
  let area = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    area += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return area < 0 ? [...p].reverse() : p;
}

function clip(subject: Vec2[], clipPoly: Vec2[]): Vec2[] {
  let out = ccw(subject);
  const c = ccw(clipPoly);
  for (let i = 0; i < c.length && out.length; i++) {
    const a = c[i], b = c[(i + 1) % c.length];
    const input = out;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const cur = input[j], prev = input[(j + input.length - 1) % input.length];
      const curIn = cross(a, b, cur) >= 0, prevIn = cross(a, b, prev) >= 0;
      if (curIn !== prevIn) {
        const d1 = cross(a, b, prev), d2 = cross(a, b, cur);
        const t = d1 / (d1 - d2);
        out.push([prev[0] + (cur[0] - prev[0]) * t, prev[1] + (cur[1] - prev[1]) * t]);
      }
      if (curIn) out.push(cur);
    }
  }
  return out;
}

export class DomainLayers {
  readonly group = new THREE.Group();
  gazePoints: { x: number; y: number; weight: number }[] = [];

  private clear() {
    for (const child of [...this.group.children]) {
      this.group.remove(child);
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
      });
    }
  }

  update(input: DomainInput, on: Record<string, boolean>) {
    this.clear();
    this.gazePoints = [];
    const { robot, people } = input;

    if (on.proxemics && robot) this.proxemics(robot);
    if (on.attentionCone || on.coneIntersection) this.cones(people, on);
    if (on.attentionLine && robot) this.attentionLines(people, robot);
    if (on.collision && robot) this.collision(people, robot);
    if (on.gazeHeatmap) this.gaze(people);
  }

  private proxemics(robot: Actor) {
    for (let i = PROXEMIC_ZONES.length - 1; i >= 0; i--) {
      const z = PROXEMIC_ZONES[i];
      const inner = i === 0 ? 0 : PROXEMIC_ZONES[i - 1].radius;
      const colour = new THREE.Color(z.colour);
      const band = new THREE.Mesh(
        new THREE.RingGeometry(inner, z.radius, 64),
        new THREE.MeshBasicMaterial({
          color: colour, transparent: true, opacity: 0.07,
          side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
        }),
      );
      band.position.set(robot.x, robot.y, 0.015);
      this.group.add(band);

      const edge = new THREE.Mesh(
        new THREE.RingGeometry(z.radius - Math.max(0.05, z.radius * 0.018), z.radius, 64),
        new THREE.MeshBasicMaterial({
          color: colour, transparent: true, opacity: 0.95,
          side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
        }),
      );
      edge.position.set(robot.x, robot.y, 0.016);
      this.group.add(edge);
    }
  }

  private cones(people: DomainPerson[], on: Record<string, boolean>) {
    const tris = people.map((p) => conePoints(p) as Vec2[]);

    if (on.attentionCone) {
      for (const t of tris) {
        this.group.add(fill(t, 0.022, 0xf0c419, 0.16));
        this.group.add(outline(t, 0.023, 0xf0c419, 0.55));
      }
    }

    if (on.coneIntersection) {
      for (let i = 0; i < tris.length; i++) {
        for (let j = i + 1; j < tris.length; j++) {
          const poly = clip(tris[i], tris[j]);
          if (poly.length < 3) continue;
          this.group.add(fill(poly, 0.030, 0xff7a00, 0.45));
          this.group.add(outline(poly, 0.031, 0xff7a00, 0.95));
        }
      }
    }
  }

  private attentionLines(people: DomainPerson[], robot: Actor) {
    const HEAD = 1.65, ROBOT_TOP = 1.0;
    for (const p of people) {
      if (!attends(p, robot)) continue;
      const from = new THREE.Vector3(p.x, p.y, HEAD);
      const to = new THREE.Vector3(robot.x, robot.y, ROBOT_TOP);
      this.group.add(tube(from, to, 0.035, 0xe8443a, 0.95));
      for (const at of [from, to]) {
        const dot = new THREE.Mesh(
          new THREE.SphereGeometry(0.10, 14, 10),
          new THREE.MeshBasicMaterial({ color: 0xe8443a, toneMapped: false }),
        );
        dot.position.copy(at);
        this.group.add(dot);
      }
    }
  }

  private collision(people: DomainPerson[], robot: Actor) {
    const COLOUR = { clear: 0x3fbf6a, near: 0xf0a92e, contact: 0xe8443a } as const;

    let worst: "clear" | "near" | "contact" = "clear";
    for (const p of people) {
      const f = forecast(robot, p);
      if (f.verdict === "contact") worst = "contact";
      else if (f.verdict === "near" && worst === "clear") worst = "near";

      if ((p.speed ?? 0) > 0.05) {
        this.group.add(...this.wedge(p, p.sigma, COLOUR[f.verdict]));
      }
      if (f.verdict !== "clear") {
        const mx = robot.x + Math.cos(robot.heading) * (robot.speed ?? 0) * f.t;
        const my = robot.y + Math.sin(robot.heading) * (robot.speed ?? 0) * f.t;
        const mark = new THREE.Mesh(
          new THREE.RingGeometry(0.22, 0.30, 24),
          new THREE.MeshBasicMaterial({
            color: COLOUR[f.verdict], transparent: true, opacity: 0.95,
            side: THREE.DoubleSide, depthWrite: false, toneMapped: false,
          }),
        );
        mark.position.set(mx, my, 0.019);
        this.group.add(mark);
      }
    }

    if ((robot.speed ?? 0) > 0.05) {
      this.group.add(...this.wedge(robot, 0.10, COLOUR[worst]));
    }
  }

  private wedge(a: Actor, sigma: number, colour: number): THREE.Object3D[] {
    const { length, halfWidth } = forecastReach(a, sigma);
    if (length <= 0.01) return [];
    const c = Math.cos(a.heading), s = Math.sin(a.heading);
    const near = Math.max(0.18, sigma);
    const quad: Vec2[] = [
      [a.x - s * near, a.y + c * near],
      [a.x + c * length - s * halfWidth, a.y + s * length + c * halfWidth],
      [a.x + c * length + s * halfWidth, a.y + s * length - c * halfWidth],
      [a.x + s * near, a.y - c * near],
    ];
    return [fill(quad, 0.018, colour, 0.22), outline(quad, 0.019, colour, 0.8)];
  }

  private gaze(people: DomainPerson[]) {
    this.gazePoints = people.map((p) => ({
      x: p.x + Math.cos(p.heading) * CONE_RANGE_M,
      y: p.y + Math.sin(p.heading) * CONE_RANGE_M,
      weight: 1 / (1 + p.sigma * 2),
    }));
  }

  dispose() { this.clear(); }
}


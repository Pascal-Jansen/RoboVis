/** Scene layer of C2: attention lines, distance rings, and marks where a behavior began. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { STAGE_COLOUR, RINGS, laneById, type Interval } from "@/concepts/c2";
import type { Transition } from "@/concepts/c2transitions";

const MARK_Z = 0.024;
const MAP_Z = 0.018;
const MARK_R = 0.22;
const CASING = "#c8c8d2";

export type Placed = { row: Interval; x: number; y: number };

export type Attending = {
  track: number; x: number; y: number; height?: number;
  stage: number; confidence: number;
  running?: number;
};

export type Pose = { x: number; y: number; heading: number };

export class C2Layer {
  readonly group = new THREE.Group();
  private marks = new THREE.Group();
  private lines = new THREE.Group();
  private map = new THREE.Group();
  private labels = new THREE.Group();
  private ringLabels: THREE.Sprite[] = [];
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];

  constructor() {
    this.group.add(this.map, this.marks, this.lines, this.labels);
    this.labels.visible = false;
    this.group.renderOrder = 2;
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  update(
    placed: Placed[], people: Attending[], robot: Pose | null,
    dots: Transition[], minStage: number,
  ) {
    this.clear();
    for (const p of placed) {
      const lane = laneById(p.row.event_type);
      if (!lane) continue;
      const faint = lane.stage >= 0 && lane.stage < minStage;
      const alpha = (0.25 + 0.75 * (p.row.confidence ?? 1)) * (faint ? 0.35 : 1);
      const under = this.ring(p.x, p.y, MARK_R, CASING, alpha * 0.3, false, 6);
      const over = this.ring(p.x, p.y, MARK_R, STAGE_COLOUR[lane.stage], alpha, true, 3);
      under.renderOrder = 0; over.renderOrder = 1;
      this.marks.add(under, over);
    }
    this.labels.visible = false;
    if (!robot) return;
    for (const person of people) this.lines.add(this.line(person, robot));
    this.chart(robot, dots, minStage);
  }

  private line(p: Attending, robot: Pose) {
    const h = p.height && p.height > 0.6 ? p.height : 1.75;
    const from = new THREE.Vector3(p.x, p.y, h * 0.94);
    const to = new THREE.Vector3(robot.x, robot.y, 0.4);
    const away = p.stage < 0;
    const faint = p.stage === 0 && (p.running ?? 0) > 0;
    const shown = faint ? (p.running as number) : p.stage;
    const stage = Math.max(shown, 0);
    const alpha = (0.25 + 0.75 * p.confidence)
      * (faint ? 0.35 : p.stage === 0 ? 0.45 : 1);
    const end = away ? from.clone().lerp(to, 0.34) : to;
    const pts = [from.x, from.y, from.z, end.x, end.y, end.z];
    const width = away ? 2.5 : 2 + stage;
    const out = new THREE.Group();
    const under = new Line2(new LineGeometry().setPositions(pts),
      this.fat({ colour: CASING, width: width + 3, alpha: alpha * 0.28 }));
    const line = new Line2(new LineGeometry().setPositions(pts),
      this.fat({ colour: STAGE_COLOUR[shown], width, alpha }));
    under.renderOrder = 0;
    line.renderOrder = 1;
    out.add(under, line);
    return out;
  }

  private chart(robot: Pose, dots: Transition[], minStage: number) {
    for (const r of RINGS) {
      this.map.add(this.ring(robot.x, robot.y, r, "#9a9aa6", 0.6, true, 2, MAP_Z));
    }
    if (!this.ringLabels.length) {
      this.ringLabels = RINGS.map((r) => this.rangeLabel(`${r} m`));
      this.labels.add(...this.ringLabels);
    }
    RINGS.forEach((r, i) => this.ringLabels[i].position.set(robot.x + r, robot.y, MAP_Z + 0.35));
    this.labels.visible = true;
    if (!dots.length) return;
    const far = RINGS[RINGS.length - 1];
    for (const d of dots) {
      const faint = d.stage >= 0 && d.stage < minStage;
      const alpha = (0.25 + 0.75 * d.confidence) * (faint ? 0.35 : 1);
      const beyond = d.range > far;
      const r = beyond ? far : d.range;
      const a = d.world;
      const x = robot.x + Math.cos(a) * r, y = robot.y + Math.sin(a) * r;
      if (beyond) {
        this.map.add(this.ring(x, y, 0.17, STAGE_COLOUR[d.stage], alpha, false, 2.5,
                               MAP_Z + 0.002));
        this.map.add(this.ring(x, y, 0.17, CASING, alpha * 0.55, false, 4.5, MAP_Z + 0.001));
        continue;
      }
      const disc = new THREE.Mesh(
        new THREE.CircleGeometry(0.17, 20),
        new THREE.MeshBasicMaterial({
          color: new THREE.Color(STAGE_COLOUR[d.stage]).getHex(),
          transparent: true, opacity: alpha, depthWrite: false,
        }));
      disc.position.set(x, y, MAP_Z + 0.002);
      this.map.add(disc);
      this.map.add(this.ring(x, y, 0.17, CASING, alpha * 0.55, false, 1.5, MAP_Z + 0.001));
    }
  }

  private rangeLabel(text: string) {
    const dpr = 2, w = 72, h = 28;
    const c = document.createElement("canvas");
    c.width = w * dpr; c.height = h * dpr;
    const g = c.getContext("2d")!;
    g.scale(dpr, dpr);
    g.font = "600 15px system-ui, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.lineWidth = 3.5;
    g.strokeStyle = "rgba(24,24,28,0.85)";
    g.strokeText(text, w / 2, h / 2);
    g.fillStyle = CASING;
    g.fillText(text, w / 2, h / 2);
    const tex = new THREE.CanvasTexture(c);
    tex.anisotropy = 4;
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({
      map: tex, transparent: true, opacity: 0.75, depthTest: false, depthWrite: false,
    }));
    sp.scale.set(w / 60, h / 60, 1);
    sp.renderOrder = 3;
    return sp;
  }

  private ring(x: number, y: number, r: number, colour: string, alpha: number,
               dashed: boolean, width: number, z = MARK_Z) {
    const pts: number[] = [];
    const steps = Math.max(36, Math.round(r * 24));
    for (let i = 0; i <= steps; i++) {
      const a = (i / steps) * Math.PI * 2;
      pts.push(x + Math.cos(a) * r, y + Math.sin(a) * r, z);
    }
    const g = new LineGeometry();
    g.setPositions(pts);
    const line = new Line2(g, this.fat({
      colour, width, alpha, dash: dashed ? [0.075, 0.055] : undefined,
    }));
    line.computeLineDistances();
    return line;
  }

  private fat(o: { colour: string; width: number; alpha: number; dash?: [number, number] }) {
    const m = new LineMaterial({
      color: new THREE.Color(o.colour).getHex(),
      linewidth: o.width,
      transparent: true, opacity: o.alpha,
      dashed: Boolean(o.dash),
      dashSize: o.dash?.[0] ?? 1, gapSize: o.dash?.[1] ?? 1,
      depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    return m;
  }

  private clear() {
    for (const holder of [this.map, this.marks, this.lines]) {
      for (const child of [...holder.children]) {
        holder.remove(child);
        const m = child as THREE.Mesh;
        m.geometry?.dispose?.();
        (m.material as THREE.Material | undefined)?.dispose?.();
      }
    }
    this.materials.length = 0;
  }

  dispose() {
    this.clear();
    for (const sp of this.ringLabels) {
      (sp.material as THREE.SpriteMaterial).map?.dispose();
      sp.material.dispose();
    }
    this.labels.clear();
    this.ringLabels.length = 0;
  }
}

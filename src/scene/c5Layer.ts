/** Scene layer of C5: the path of each robot action and the onset glyphs of the people. */
import * as THREE from "three";
import { Line2 } from "three/examples/jsm/lines/Line2.js";
import { LineGeometry } from "three/examples/jsm/lines/LineGeometry.js";
import { LineMaterial } from "three/examples/jsm/lines/LineMaterial.js";
import { ACTION_COLOUR } from "@/concepts/c5";

const Z_PATH = 0.026, Z_GLYPH = 0.030;
const PERSON = "#0072B2";
const GLYPH_M = 0.25, GLYPH_GROW_M = 0.5;

export type Segment = { points: [number, number][]; confidence: number;
                        emphasis?: number };

export type Glyph = {
  x: number; y: number;
  dx: number; dy: number;
  size: number;
  filled: boolean;
  confidence: number;
  colour?: string;
  emphasis?: number;
};

export const DIM = 0.16;
export const emphasisAlpha = (e: number | undefined) => DIM + (1 - DIM) * (e ?? 1);

export class C5Layer {
  readonly group = new THREE.Group();
  private paths = new THREE.Group();
  private glyphs = new THREE.Group();
  private resolution = new THREE.Vector2(1, 1);
  private materials: LineMaterial[] = [];

  constructor() {
    this.group.add(this.paths, this.glyphs);
    this.group.renderOrder = 2;
  }

  setSize(w: number, h: number) {
    this.resolution.set(Math.max(w, 1), Math.max(h, 1));
    for (const m of this.materials) m.resolution.copy(this.resolution);
  }

  update(segments: Segment[], glyphs: Glyph[]) {
    this.clear();
    for (const s of segments) this.paths.add(this.segment(s));
    for (const g of glyphs) this.glyph(g);
  }

  private segment(s: Segment) {
    const flat: number[] = [];
    for (const [x, y] of s.points) flat.push(x, y, Z_PATH);
    const m = new LineMaterial({
      color: new THREE.Color(ACTION_COLOUR).getHex(), linewidth: 4,
      transparent: true, opacity: (0.25 + 0.75 * s.confidence) * emphasisAlpha(s.emphasis),
      depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    return new Line2(new LineGeometry().setPositions(flat), m);
  }

  private glyph(g: Glyph) {
    const edge = GLYPH_M + GLYPH_GROW_M * g.size;
    const len = Math.hypot(g.dx, g.dy) || 1;
    const ax = g.dx / len, ay = g.dy / len;
    const bx = -ay, by = ax;
    const h = edge * 0.87;
    const tip: [number, number] = [g.x + ax * h * 0.66, g.y + ay * h * 0.66];
    const l: [number, number] = [g.x - ax * h * 0.34 + bx * edge / 2,
                                 g.y - ay * h * 0.34 + by * edge / 2];
    const r: [number, number] = [g.x - ax * h * 0.34 - bx * edge / 2,
                                 g.y - ay * h * 0.34 - by * edge / 2];
    const alpha = (0.25 + 0.75 * g.confidence) * emphasisAlpha(g.emphasis);
    const ink = g.colour ?? PERSON;

    if (g.filled) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute("position", new THREE.Float32BufferAttribute(
        [tip[0], tip[1], Z_GLYPH, l[0], l[1], Z_GLYPH, r[0], r[1], Z_GLYPH], 3));
      this.glyphs.add(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({
        color: new THREE.Color(ink).getHex(),
        transparent: true, opacity: 0.70 * alpha, depthWrite: false, side: THREE.DoubleSide,
      })));
    }
    const flat: number[] = [];
    for (const [x, y] of [tip, l, r, tip]) flat.push(x, y, Z_GLYPH + 0.001);
    const m = new LineMaterial({
      color: new THREE.Color(ink).getHex(), linewidth: 2,
      transparent: true, opacity: alpha, depthWrite: false,
    });
    m.resolution.copy(this.resolution);
    this.materials.push(m);
    this.glyphs.add(new Line2(new LineGeometry().setPositions(flat), m));
  }

  private clear() {
    for (const holder of [this.paths, this.glyphs]) {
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

/** Capsule bodies, trajectories, and the color of each person. */
import * as THREE from "three";

const TRACK_COLOURS = [
  0x007aff, 0x34c759, 0xff9500, 0xaf52de, 0xff2d55,
  0x30b0c7, 0xffcc00, 0x5856d6, 0xff3b30, 0x64d2ff,
];
export type Single = string | null | ((id: number) => string | null);

export const trackColour = (id: number, single?: Single): number => {
  const one = typeof single === "function" ? single(id) : single;
  return one ? new THREE.Color(one).getHex()
             : TRACK_COLOURS[Math.abs(id) % TRACK_COLOURS.length];
};

export function bodyColour(id: number, single?: Single): THREE.Color {
  return new THREE.Color(trackColour(id, single)).multiplyScalar(0.66);
}

export class People {
  readonly group = new THREE.Group();
  private bodies = new Map<number, THREE.Group>();

  update(
    present: { track: number; x: number; y: number; facing: number; sigma: number;
               height?: number }[],
    opts: { showUncertainty: boolean; selected: number | null; single?: Single },
  ) {
    const seen = new Set<number>();
    for (const p of present) {
      seen.add(p.track);
      let b = this.bodies.get(p.track);
      if (!b) { b = this.makeBody(p.track); this.bodies.set(p.track, b); this.group.add(b); }
      b.visible = true;
      b.position.set(p.x, p.y, 0);
      b.rotation.z = p.facing;

      const figure = b.getObjectByName("figure");
      if (figure) {
        const stature = p.height && p.height > 0.6 && p.height < 2.4 ? p.height / 1.75 : 1;
        figure.scale.setScalar(stature);
      }
      const ring = b.getObjectByName("uncertainty") as THREE.Mesh | undefined;
      if (ring) {
        ring.visible = opts.showUncertainty;
        const s = Math.max(p.sigma, 0.05);
        ring.scale.set(s, s, 1);
      }
      const sel = b.getObjectByName("selection") as THREE.Mesh | undefined;
      if (sel) sel.visible = opts.selected === p.track;
      this.recolour(b, p.track, opts.single ?? null);
    }
    for (const [id, b] of this.bodies) if (!seen.has(id)) b.visible = false;
  }

  private recolour(g: THREE.Group, track: number, single: Single) {
    if (g.userData.single === single) return;
    g.userData.single = single;
    const skin = bodyColour(track, single);
    const ident = trackColour(track, single);
    for (const child of g.children) {
      const m = (child as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (!m || !("color" in m)) continue;
      if (child.name === "selection") continue;
      m.color.set(child.name === "uncertainty" ? ident : skin);
    }
  }

  private makeBody(track: number): THREE.Group {
    const g = new THREE.Group();
    const colour = trackColour(track);

    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.22, 1.25, 6, 14),
      new THREE.MeshStandardMaterial({ color: bodyColour(track), roughness: 0.72,
                                      metalness: 0.0, envMapIntensity: 0.18 }),
    );
    body.rotation.x = Math.PI / 2;
    body.position.z = 0.86;
    body.castShadow = true;
    const figure = new THREE.Group();
    figure.name = "figure";
    g.add(figure);
    figure.add(body);

    const nose = new THREE.Mesh(
      new THREE.ConeGeometry(0.08, 0.22, 12),
      new THREE.MeshStandardMaterial({ color: bodyColour(track), roughness: 0.68,
                                      envMapIntensity: 0.18 }),
    );
    nose.position.set(0.26, 0, 1.45);
    nose.rotation.z = -Math.PI / 2;
    figure.add(nose);

    const ring = new THREE.Mesh(
      new THREE.RingGeometry(0.92, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.32, side: THREE.DoubleSide }),
    );
    ring.name = "uncertainty";
    ring.position.z = 0.01;
    g.add(ring);

    const sel = new THREE.Mesh(
      new THREE.RingGeometry(0.34, 0.4, 40),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9, side: THREE.DoubleSide }),
    );
    sel.name = "selection";
    sel.position.z = 0.014;
    sel.visible = false;
    g.add(sel);

    g.userData.track = track;
    return g;
  }

  forget() {
    this.dispose();
    this.group.clear();
    this.bodies.clear();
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

export class Trajectories {
  readonly group = new THREE.Group();

  private drop() {
    for (const o of this.group.children) {
      const l = o as THREE.Line;
      l.geometry?.dispose?.();
      (l.material as THREE.Material | undefined)?.dispose?.();
    }
    this.group.clear();
  }

  dispose() { this.drop(); }

  set(tracks: { id: number; pts: { x: number; y: number }[] }[], upTo: number | null,
      single?: Single, dim = 1) {
    this.drop();
    for (const t of tracks) {
      const pts = t.pts;
      if (pts.length < 2) continue;
      const v = pts.map((p) => new THREE.Vector3(p.x, p.y, 0.02));
      const geo = new THREE.BufferGeometry().setFromPoints(v);
      const line = new THREE.Line(
        geo,
        new THREE.LineBasicMaterial({
          color: trackColour(t.id, single),
          transparent: true,
          opacity: (upTo === null || upTo === t.id ? 0.85 : 0.28) * dim,
        }),
      );
      this.group.add(line);
    }
  }
}

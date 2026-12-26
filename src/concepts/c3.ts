/** C3 Space Intrusion: polygon operations, personal zones, o-spaces, and F-formations.
 *
 *  Zones follow Hall (1969). Formations follow Kendon (1990) and Setti et al. (2015). */
import { loadAnnotations } from "@/data/scenes";

export type Pt = [number, number];
export type Poly = Pt[];

export function area(poly: Poly): number {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return Math.abs(a) / 2;
}

export function inside(p: Pt, poly: Poly): boolean {
  let hit = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > p[1]) !== (yj > p[1])
        && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi + 1e-12) + xi) hit = !hit;
  }
  return hit;
}

export function nearestOnEdge(p: Pt, poly: Poly): Pt {
  let best: Pt = poly[0], bestD = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const a = poly[j], b = poly[i];
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const len2 = dx * dx + dy * dy;
    const t = len2 < 1e-12 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / len2));
    const q: Pt = [a[0] + dx * t, a[1] + dy * t];
    const d = (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2;
    if (d < bestD) { bestD = d; best = q; }
  }
  return best;
}

export function hull(points: Poly): Poly {
  if (points.length < 3) return [...points];
  const pts = [...points].sort((a, b) => (a[0] - b[0]) || (a[1] - b[1]));
  const cross = (o: Pt, a: Pt, b: Pt) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (input: Poly) => {
    const out: Poly = [];
    for (const p of input) {
      while (out.length >= 2 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(pts), ...half([...pts].reverse())];
}

/** Grows a polygon by d with rounded corners. */
export function offset(poly: Poly, d: number, arcSteps = 4): Poly {
  if (d <= 0) return [...poly];
  if (poly.length < 3) {
    const ring: Poly = [];
    for (const [x, y] of poly) {
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        ring.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
      }
    }
    return ring.length >= 3 ? hull(ring) : ring;
  }
  const out: Poly = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const a = poly[i], b = poly[(i + 1) % n];
    const ex = b[0] - a[0], ey = b[1] - a[1];
    const len = Math.hypot(ex, ey) || 1;
    const nx = ey / len, ny = -ex / len;
    out.push([a[0] + nx * d, a[1] + ny * d], [b[0] + nx * d, b[1] + ny * d]);
    const c = poly[(i + 2) % n];
    const fx = c[0] - b[0], fy = c[1] - b[1];
    const flen = Math.hypot(fx, fy) || 1;
    const mx = fy / flen, my = -fx / flen;
    let a0 = Math.atan2(ny, nx), a1 = Math.atan2(my, mx);
    let sweep = a1 - a0;
    while (sweep > Math.PI) sweep -= 2 * Math.PI;
    while (sweep < -Math.PI) sweep += 2 * Math.PI;
    for (let k = 1; k < arcSteps; k++) {
      const t = a0 + (sweep * k) / arcSteps;
      out.push([b[0] + Math.cos(t) * d, b[1] + Math.sin(t) * d]);
    }
  }
  return hull(out);
}

export const disc = (cx: number, cy: number, r: number, steps = 48): Poly => {
  const out: Poly = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
};

export function ccw(poly: Poly): Poly {
  let a = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    a += poly[j][0] * poly[i][1] - poly[i][0] * poly[j][1];
  }
  return a < 0 ? [...poly].reverse() : poly;
}

/** Intersection of two convex polygons (Sutherland and Hodgman). */
export function clipConvex(subject: Poly, clip: Poly): Poly {
  if (subject.length < 3 || clip.length < 3) return [];
  let out = ccw(subject);
  const c = ccw(clip);
  for (let i = 0, j = c.length - 1; i < c.length; j = i++) {
    const a = c[j], b = c[i];
    const side = (p: Pt) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
    const input = out;
    out = [];
    for (let k = 0; k < input.length; k++) {
      const cur = input[k], prev = input[(k + input.length - 1) % input.length];
      const dc = side(cur), dp = side(prev);
      if (dc >= 0) {
        if (dp < 0) out.push(cross(prev, cur, a, b));
        out.push(cur);
      } else if (dp >= 0) {
        out.push(cross(prev, cur, a, b));
      }
    }
    if (!out.length) return [];
  }
  return out;
}

function cross(p: Pt, q: Pt, a: Pt, b: Pt): Pt {
  const r: Pt = [q[0] - p[0], q[1] - p[1]];
  const sVec: Pt = [b[0] - a[0], b[1] - a[1]];
  const den = r[0] * sVec[1] - r[1] * sVec[0];
  if (Math.abs(den) < 1e-12) return q;
  const t = ((a[0] - p[0]) * sVec[1] - (a[1] - p[1]) * sVec[0]) / den;
  return [p[0] + r[0] * t, p[1] + r[1] * t];
}

/** Area of `shape` that `intruder` covers. */
export const removedArea = (shape: Poly, intruder: Poly): number =>
  area(clipConvex(intruder, shape));

export const placePoly = (poly: Poly, x: number, y: number, heading: number): Poly => {
  const c = Math.cos(heading), s = Math.sin(heading);
  return poly.map(([px, py]) => [x + px * c - py * s, y + px * s + py * c] as Pt);
};

export type C3Params = {
  /** Time headway in seconds, added to the zone for the exposure ranking. */
  tauS: number;
  /** Opening angle within which the robot counts as in front of a group. */
  apertureDeg: number;
  /** Distance from a person to the center of their transactional segment. */
  strideM: number;
  /** Number of highlighted rows in the ranking. */
  rankK: number;
  /** Half the shoulder width. */
  bodyR: number;
};

export const C3_DEFAULTS: C3Params = {
  tauS: 1.0, apertureDeg: 160, strideM: 0.72, rankK: 10, bodyR: 0.225,
};

/** Zone radius for the exposure ranking. It grows with the closing speed and is at least 1.2 m. */
export function bubbleRadius(
  person: { x: number; y: number; vx: number; vy: number },
  robot: { x: number; y: number; vx: number; vy: number },
  tauS: number,
): { r: number; vrel: number } {
  const dx = robot.x - person.x, dy = robot.y - person.y;
  const d = Math.hypot(dx, dy) || 1e-9;
  const closing = -(((robot.vx - person.vx) * dx + (robot.vy - person.vy) * dy) / d);
  const vrel = Math.max(closing, 0);
  return { r: Math.max(1.2, 0.45 + tauS * vrel), vrel };
}

export type Group = {
  scene_id: string; group_id: string; person_ids: number[];
  t_start: number; t_end: number; confidence?: number;
};

/** Smaller o-spaces are replaced by a buffer around the segment centers. */
const MIN_O_SPACE_M2 = 0.35;

/** Distance at which the robot counts as part of a group: its half length plus a personal zone. */
const WITH_REACH_M = 0.43 + 1.20;

export type FormationClass = "with" | "toward" | "passing";

export const CLASS_LABEL: Record<FormationClass, string> = {
  with: "with the robot", toward: "turned toward the robot", passing: "passing",
};

/** The o-space of a group and how the group stands to the robot. */
export function formation(
  members: { x: number; y: number; facing: number }[],
  robot: { x: number; y: number; heading: number },
  p: C3Params,
) {
  const centres: Poly = members.map((m) =>
    [m.x + Math.cos(m.facing) * p.strideM, m.y + Math.sin(m.facing) * p.strideM]);
  const raw = centres.length >= 3 ? hull(centres) : centres;
  const o = raw.length >= 3 && area(raw) >= MIN_O_SPACE_M2 ? raw
    : offset(centres.length >= 3 ? hull(centres) : centres, p.strideM);
  const centroid: Pt = centres.reduce<Pt>((a, c) => [a[0] + c[0] / centres.length,
                                                     a[1] + c[1] / centres.length], [0, 0]);
  const robotPt: Pt = [robot.x, robot.y];

  const near = o.length >= 3
    ? (inside(robotPt, o) || Math.hypot(...(nearestOnEdge(robotPt, o).map((v, i) =>
        v - robotPt[i]) as [number, number])) <= WITH_REACH_M)
    : Math.hypot(centroid[0] - robot.x, centroid[1] - robot.y) <= WITH_REACH_M;
  if (inside(robotPt, o) || near) {
    return { klass: "with" as FormationClass, o: hull([...centres, robotPt]), centres, centroid };
  }

  let sx = 0, sy = 0;
  for (const m of members) { sx += Math.cos(m.facing); sy += Math.sin(m.facing); }
  const mean = Math.atan2(sy, sx);
  let bearing = Math.atan2(robot.y - centroid[1], robot.x - centroid[0]) - mean;
  bearing = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  if (Math.abs(bearing) <= ((p.apertureDeg / 2) * Math.PI) / 180) {
    return { klass: "toward" as FormationClass, o, centres, centroid };
  }
  return { klass: "passing" as FormationClass, o, centres, centroid };
}

export type Arrangement =
  | "vis-a-vis" | "l-shape" | "side-by-side" | "circular" | "semicircular" | "irregular";

export const ARRANGEMENT_LABEL: Record<Arrangement, string> = {
  "vis-a-vis": "face to face",
  "l-shape": "at an angle",
  "side-by-side": "side by side",
  "circular": "in a circle",
  "semicircular": "in a horseshoe",
  "irregular": "loosely grouped",
};

export const ARRANGEMENT_ICON: Record<string, { x: number; y: number; a: number }[]> = {
  "vis-a-vis": [{ x: 5, y: 12, a: 0 }, { x: 19, y: 12, a: 180 }],
  "l-shape": [{ x: 12, y: 20, a: -90 }, { x: 20, y: 12, a: 180 }],
  "side-by-side": [{ x: 8, y: 16, a: -90 }, { x: 16, y: 16, a: -90 }],
  "circular": [{ x: 12, y: 4, a: 90 }, { x: 20, y: 12, a: 180 },
               { x: 12, y: 20, a: -90 }, { x: 4, y: 12, a: 0 }],
  "semicircular": [{ x: 4, y: 13, a: 21 }, { x: 9, y: 6, a: 73 },
                   { x: 15, y: 6, a: 107 }, { x: 20, y: 13, a: 159 }],
  "irregular": [{ x: 6, y: 8, a: 30 }, { x: 17, y: 6, a: 140 }, { x: 11, y: 18, a: -70 }],
};

const wrapPi = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** The type of an F-formation from the positions and the facing of its members. */
export function arrangement(
  people: { x: number; y: number; facing: number }[],
  robot: { x: number; y: number; heading: number } | null,
  robotIsMember = false,
): { kind: Arrangement; plan: { x: number; y: number; facing: number; robot?: boolean }[];
     robotAt: number | null } {
  const members = robotIsMember && robot
    ? [...people, { x: robot.x, y: robot.y, facing: robot.heading }]
    : people;
  const n = members.length;
  const cx = members.reduce((a, m) => a + m.x, 0) / n;
  const cy = members.reduce((a, m) => a + m.y, 0) / n;
  let sx = 0, sy = 0;
  for (const m of members) { sx += Math.cos(m.facing); sy += Math.sin(m.facing); }
  const mean = Math.atan2(sy, sx);
  const spread = 1 - Math.hypot(sx, sy) / n;

  const inward = members.map((m) =>
    Math.abs(wrapPi(Math.atan2(cy - m.y, cx - m.x) - m.facing)));
  const meanInward = inward.reduce((a, v) => a + v, 0) / n;

  let kind: Arrangement;
  if (n === 2) {
    const d = Math.abs(wrapPi(members[0].facing - members[1].facing));
    kind = d > (135 * Math.PI) / 180 ? "vis-a-vis"
      : d > (45 * Math.PI) / 180 ? "l-shape" : "side-by-side";
  } else if (meanInward < (60 * Math.PI) / 180) {
    const bearings = members
      .map((m) => Math.atan2(m.y - cy, m.x - cx))
      .sort((a, b) => a - b);
    let gap = bearings[0] + 2 * Math.PI - bearings[bearings.length - 1];
    for (let i = 1; i < bearings.length; i++) gap = Math.max(gap, bearings[i] - bearings[i - 1]);
    kind = gap > (150 * Math.PI) / 180 ? "semicircular" : "circular";
  } else if (spread < 0.2) {
    kind = "side-by-side";
  } else {
    kind = "irregular";
  }

  const c = Math.cos(-mean + Math.PI / 2), s2 = Math.sin(-mean + Math.PI / 2);
  const turn = (x: number, y: number) => ({ x: x * c - y * s2, y: x * s2 + y * c });
  const local = members.map((m) => {
    const q = turn(m.x - cx, m.y - cy);
    return { ...q, facing: wrapPi(m.facing - mean + Math.PI / 2) };
  });
  const reach = Math.max(0.4, ...local.map((q) => Math.hypot(q.x, q.y)));
  const plan = local.map((q, i) => ({
    x: q.x / reach, y: q.y / reach, facing: q.facing,
    ...(robotIsMember && i === members.length - 1 ? { robot: true } : {}),
  }));
  const robotAt = robot && !robotIsMember
    ? wrapPi(Math.atan2(robot.y - cy, robot.x - cx) - mean + Math.PI / 2)
    : null;
  return { kind, plan, robotAt };
}

export function exposureColour(fraction: number): string {
  const t = Math.max(0, Math.min(fraction, 1));
  const from = [0x99, 0x99, 0x99], to = [0xd5, 0x5e, 0x00];
  const mix = from.map((v, i) => Math.round(v + (to[i] - v) * t));
  return `#${mix.map((v) => v.toString(16).padStart(2, "0")).join("")}`;
}

export async function loadGroups(): Promise<{ rows: Group[]; from: string }> {
  try {
    const raw = await loadAnnotations<{ groups?: Group[] }>("groups");
    return { rows: raw?.groups ?? [], from: "scenes/annotations/groups.json" };
  } catch {
    return { rows: [], from: "no group file" };
  }
}

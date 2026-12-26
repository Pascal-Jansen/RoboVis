/** Time series for C3: how much of each zone the robot covers, per frame and accumulated. */
import type { Dataset } from "@/data/detections";
import type { Route } from "@/data/route";
import { robotAt } from "@/data/route";
import {
  bubbleRadius, disc, formation, offset, placePoly, removedArea,
  type C3Params, type FormationClass, type Group, type Poly,
} from "./c3";

const MEASURE_STEPS = 28;

const RADIUS_SMOOTH_S = 0.5;

export type C3Series = {
  fps: number;
  frames: number;
  radius: Map<number, Float32Array>;
  depth: Map<number, Float32Array>;
  robotDepth: Float32Array;
  exposure: Map<number, Float32Array>;
  robotExposure: Float32Array;
  groupDepth: Map<string, Float32Array>;
  groupClass: Map<string, (FormationClass | null)[]>;
  max: number;
  ranking: { id: string; track: number | null; total: number; peakFrame: number }[];
};

function velocity(byFrame: Map<number, { x: number; y: number }>, f: number, fps: number) {
  const span = Math.max(1, Math.round(fps / 5));
  const a = byFrame.get(f - span) ?? byFrame.get(f);
  const b = byFrame.get(f + span) ?? byFrame.get(f);
  if (!a || !b) return { vx: 0, vy: 0 };
  const dt = (2 * span) / fps;
  return { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt };
}

/** Computes all series once per scene and parameter set. */
export function computeC3(
  dataset: Dataset, route: Route | null, footprintLocal: Poly,
  groups: Group[], params: C3Params,
): C3Series {
  const fps = dataset.fps;
  const frames = dataset.frameCount;
  const dt = 1 / fps;

  const byFrame = new Map<number, Map<number, { x: number; y: number }>>();
  for (const [id, track] of dataset.tracks) {
    const m = new Map<number, { x: number; y: number }>();
    for (const s of track.samples) m.set(s.frame, { x: s.x, y: s.y });
    byFrame.set(id, m);
  }
  const facingOf = new Map<number, Map<number, number>>();
  for (const [id, track] of dataset.tracks) {
    const m = new Map<number, number>();
    for (const s of track.samples) m.set(s.frame, s.facing);
    facingOf.set(id, m);
  }

  const depth = new Map<number, Float32Array>();
  const exposure = new Map<number, Float32Array>();
  for (const id of dataset.tracks.keys()) {
    depth.set(id, new Float32Array(frames));
    exposure.set(id, new Float32Array(frames));
  }

  const radius = new Map<number, Float32Array>();
  {
    const raw = new Float32Array(frames);
    const half = Math.max(1, Math.round(fps * RADIUS_SMOOTH_S));
    let prev: { x: number; y: number } | null = null;
    const poses: ({ x: number; y: number; vx: number; vy: number } | null)[] = [];
    for (let f = 0; f < frames; f++) {
      const pose = route ? robotAt(route, f / fps) : null;
      poses.push(pose
        ? { x: pose.x, y: pose.y,
            vx: prev ? (pose.x - prev.x) / dt : 0, vy: prev ? (pose.y - prev.y) / dt : 0 }
        : null);
      prev = pose ? { x: pose.x, y: pose.y } : null;
    }
    for (const [id, positions] of byFrame) {
      raw.fill(0);
      for (let f = 0; f < frames; f++) {
        const here = positions.get(f);
        const pose = poses[f];
        if (!here || !pose) continue;
        raw[f] = bubbleRadius({ ...here, ...velocity(positions, f, fps) }, pose, params.tauS).r;
      }
      const out = new Float32Array(frames);
      for (let f = 0; f < frames; f++) {
        if (raw[f] === 0) continue;
        let sum = 0, n = 0;
        for (let k = Math.max(0, f - half); k <= Math.min(frames - 1, f + half); k++) {
          if (raw[k] > 0) { sum += raw[k]; n++; }
        }
        out[f] = n ? Math.max(1.2, sum / n) : raw[f];
      }
      radius.set(id, out);
    }
  }
  const robotDepth = new Float32Array(frames);
  const robotExposure = new Float32Array(frames);
  const groupDepth = new Map<string, Float32Array>();
  const groupClass = new Map<string, (FormationClass | null)[]>();
  for (const g of groups) {
    groupDepth.set(g.group_id, new Float32Array(frames));
    groupClass.set(g.group_id, new Array(frames).fill(null));
  }

  let prevPose: { x: number; y: number } | null = null;
  for (let f = 0; f < frames; f++) {
    const t = f / fps;
    const pose = route ? robotAt(route, t) : null;
    if (!pose) { prevPose = null; continue; }
    const rv = prevPose
      ? { vx: (pose.x - prevPose.x) / dt, vy: (pose.y - prevPose.y) / dt }
      : { vx: 0, vy: 0 };
    prevPose = { x: pose.x, y: pose.y };
    const vRobot = Math.hypot(rv.vx, rv.vy);
    const foot = placePoly(footprintLocal, pose.x, pose.y, pose.heading);

    const clearance = offset(foot, Math.max(0.45, params.tauS * vRobot));
    let taken = 0;

    for (const [id, positions] of byFrame) {
      const here = positions.get(f);
      if (!here) continue;
      const r = radius.get(id)?.[f] ?? 1.2;
      depth.get(id)![f] = removedArea(disc(here.x, here.y, r, MEASURE_STEPS), foot);
      taken += removedArea(clearance, disc(here.x, here.y, params.bodyR, 16));
    }
    robotDepth[f] = taken;

    for (const g of groups) {
      if (t < g.t_start || t > g.t_end) continue;
      const members = g.person_ids
        .map((id) => {
          const p = byFrame.get(id)?.get(f);
          const facing = facingOf.get(id)?.get(f);
          return p && facing !== undefined ? { ...p, facing } : null;
        })
        .filter((m): m is { x: number; y: number; facing: number } => m !== null);
      if (members.length < 2) continue;
      const fm = formation(members, pose, params);
      groupClass.get(g.group_id)![f] = fm.klass;
      if (fm.klass === "with" || fm.o.length < 3) continue;
      groupDepth.get(g.group_id)![f] = removedArea(fm.o, foot);
    }
  }

  const memberOf = new Map<number, string[]>();
  for (const g of groups) {
    for (const id of g.person_ids) memberOf.set(id, [...(memberOf.get(id) ?? []), g.group_id]);
  }
  let max = 0;
  for (const [id, series] of depth) {
    const acc = exposure.get(id)!;
    let sum = 0;
    for (let f = 0; f < frames; f++) {
      sum += series[f] * dt;
      for (const gid of memberOf.get(id) ?? []) sum += (groupDepth.get(gid)?.[f] ?? 0) * dt;
      acc[f] = sum;
    }
    max = Math.max(max, sum);
  }
  {
    let sum = 0;
    for (let f = 0; f < frames; f++) { sum += robotDepth[f] * dt; robotExposure[f] = sum; }
    max = Math.max(max, sum);
  }

  const peakOf = (series: Float32Array) => {
    let best = 0, at = 0;
    for (let f = 0; f < series.length; f++) if (series[f] > best) { best = series[f]; at = f; }
    return at;
  };
  const ranking = [
    ...[...exposure].map(([id, acc]) => ({
      id: `Person ${id}`, track: id as number | null,
      total: acc[frames - 1] ?? 0, peakFrame: peakOf(depth.get(id)!),
    })),
    { id: "The robot", track: null, total: robotExposure[frames - 1] ?? 0,
      peakFrame: peakOf(robotDepth) },
  ].filter((r) => r.total > 0).sort((a, b) => b.total - a.total);

  return { fps, frames, radius, depth, robotDepth, exposure, robotExposure,
           groupDepth, groupClass, max: max || 1, ranking };
}

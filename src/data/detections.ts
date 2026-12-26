/** Tracks and camera geometry.
 *
 *  Defines the track data that the whole tool uses. `loadDetections` reads per-frame detections of
 *  one calibrated camera and projects them onto the floor. `markOutliers` flags jumps that are too
 *  fast for a person, and `smooth` filters positions by their uncertainty. */
import { SITE } from "./site";

export type Detection = {
  frame: number;
  track: number;
  x: number;
  y: number;
  sigma: number;
  jitter: number;
  facing: number;
  pose?: number[][][];
  root?: number[][];
  pt?: number;
  clipped: boolean;
  height?: number;
  posture?: string;
  attention?: AttentionSpan[];
  outlier?: boolean;
  vx?: number;
  vy?: number;
};

export type AttentionSpan = {
  from: number; to: number;
  what: "head" | "body" | "reach" | "phone" | "gesture";
  in?: number; out?: number;
  arm?: "left" | "right";
  torso?: number;
  pitch?: number;
  height?: number;
  at?: "surface" | "front";
};

export type Track = {
  id: number;
  samples: Detection[];
  height?: number;
  posture?: string;
  focus?: boolean;
  attention?: AttentionSpan[];
};

export type Dataset = {
  name: string;
  fps: number;
  frameCount: number;
  duration: number;
  tracks: Map<number, Track>;
};

type RawFrame = {
  tracked_bbox?: number[][];
  tracked_ids?: number[];
  smpl?: number[][][][];
  globalorient?: number[][][];
};

export const FRAME_W = 1920;
export const FRAME_H = 1080;

export function rotationOf(
  cal: { yaw_deg: number; pitch_deg: number; roll_deg: number },
): number[][] {
  const d2r = Math.PI / 180;
  const yaw = cal.yaw_deg * d2r, pitch = cal.pitch_deg * d2r, roll = cal.roll_deg * d2r;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);
  const Rz = [[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]];
  const Rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]];
  const Ry = [[cr, 0, sr], [0, 1, 0], [-sr, 0, cr]];
  const mul = (A: number[][], B: number[][]) =>
    A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  return mul(Ry, mul(Rx, Rz));
}

export function opticalAxis(
  cal: { yaw_deg: number; pitch_deg: number; roll_deg: number },
): { x: number; y: number; z: number } {
  const R = rotationOf(cal);
  const [x, y, z] = R[1];
  const n = Math.hypot(x, y, z) || 1;
  return { x: x / n, y: y / n, z: z / n };
}

export type Lens = {
  x: number; y: number; height_m: number;
  yaw_deg: number; pitch_deg: number; roll_deg: number;
  focal_px: number; lens: string; k1?: number; k2?: number;
};

export function makeRay(cal: Lens): (px: number, py: number) => [number, number, number] {
  const R = rotationOf(cal);
  const inCamera = makeCameraRay(cal);
  return (px, py) => {
    const d = inCamera(px, py);
    const w: [number, number, number] = [
      d[0] * R[0][0] + d[1] * R[1][0] + d[2] * R[2][0],
      d[0] * R[0][1] + d[1] * R[1][1] + d[2] * R[2][1],
      d[0] * R[0][2] + d[1] * R[1][2] + d[2] * R[2][2],
    ];
    const n = Math.hypot(w[0], w[1], w[2]) || 1;
    return [w[0] / n, w[1] / n, w[2] / n];
  };
}

export function makeCameraRay(cal: Lens): (px: number, py: number) => [number, number, number] {
  const fisheye = cal.lens.startsWith("fisheye");
  const k1 = cal.k1 ?? 0, k2 = cal.k2 ?? 0;

  const thetaOf = (rn: number) => {
    let th = Math.min(rn, Math.PI / 2 - 1e-3);
    for (let i = 0; i < 14; i++) {
      const f = th + k1 * th ** 3 + k2 * th ** 5;
      const d = 1 + 3 * k1 * th ** 2 + 5 * k2 * th ** 4;
      th -= (f - rn) / (Math.abs(d) < 0.05 ? 0.05 : d);
      th = Math.max(0, Math.min(th, Math.PI / 2 - 1e-3));
    }
    return th;
  };

  return (px, py) => {
    const dx = px - FRAME_W / 2, dy = py - FRAME_H / 2;
    let d: [number, number, number];
    if (fisheye) {
      const r = Math.hypot(dx, dy);
      const th = thetaOf(r / cal.focal_px);
      const s = r > 1e-9 ? Math.sin(th) / r : 1 / cal.focal_px;
      d = [dx * s, Math.cos(th), -dy * s];
    } else {
      let xu = dx / cal.focal_px, yu = dy / cal.focal_px;
      if (k1 || k2) {
        const xd = xu, yd = yu;
        for (let i = 0; i < 8; i++) {
          const r2 = xu * xu + yu * yu;
          let f = 1 + k1 * r2 + k2 * r2 * r2;
          if (Math.abs(f) < 0.2) f = 0.2;
          xu = xd / f; yu = yd / f;
        }
      }
      d = [xu, 1, -yu];
    }
    const n = Math.hypot(d[0], d[1], d[2]) || 1;
    return [d[0] / n, d[1] / n, d[2] / n];
  };
}

export function makeProjector(cal: Lens & { rms_m?: number }) {
  const ray = makeRay(cal);
  return (px: number, py: number): { x: number; y: number; range: number } | null => {
    const w = ray(px, py);
    if (w[2] > -1e-6) return null;
    const t = -cal.height_m / w[2];
    if (!(t > 0)) return null;
    const gx = cal.x + w[0] * t, gy = cal.y + w[1] * t;
    return { x: gx, y: gy, range: Math.hypot(gx - cal.x, gy - cal.y) };
  };
}

function statureFrom(ray: (px: number, py: number) => [number, number, number],
                     cal: Lens, topPx: number, topPy: number,
                     x: number, y: number): number | null {
  const w = ray(topPx, topPy);
  const flat = Math.hypot(w[0], w[1]);
  if (flat < 1e-9) return null;
  const reach = Math.hypot(x - cal.x, y - cal.y);
  const z = cal.height_m + w[2] * (reach / flat);
  return Number.isFinite(z) ? z : null;
}

const STATURE_MIN_M = 0.80, STATURE_MAX_M = 2.10;

export async function loadDetections(
  url: string,
  cal: Parameters<typeof makeProjector>[0],
  opts: { name: string; fps?: number; onProgress?: (f: number) => void } = { name: "" },
): Promise<Dataset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const json = (await res.json()) as { timestamp: RawFrame[]; fps?: number };
  const frames = json.timestamp ?? [];
  const project = makeProjector(cal);
  const cameraRay = makeCameraRay(cal);
  const tracks = new Map<number, Track>();
  const heights = new Map<number, { h: number; range: number }[]>();
  const rayOf = makeRay(cal);
  const fps = json.fps ?? opts.fps ?? 30;

  for (let f = 0; f < frames.length; f++) {
    const fr = frames[f];
    const boxes = fr.tracked_bbox ?? [];
    const ids = fr.tracked_ids ?? boxes.map((_, i) => i);
    for (let i = 0; i < boxes.length; i++) {
      const b = boxes[i];
      if (!b || b.length < 4) continue;
      const [bx, by, bw, bh] = b;
      const g = project(bx + bw / 2, by + bh);
      if (!g) continue;
      const id = ids[i] ?? i;
      let t = tracks.get(id);
      if (!t) { t = { id, samples: [] }; tracks.set(id, t); }
      if (bx > 2 && by > 2 && bx + bw < FRAME_W - 2 && by + bh < FRAME_H - 2) {
        const h = statureFrom(rayOf, cal, bx + bw / 2, by, g.x, g.y);
        if (h !== null && h >= STATURE_MIN_M && h <= STATURE_MAX_M) {
          (heights.get(id) ?? heights.set(id, []).get(id)!).push({ h, range: g.range });
        }
      }
      t.samples.push({
        frame: f, track: id, x: g.x, y: g.y,
        sigma: sigmaAt(g.range, cal),
        jitter: jitterAt(g.range, cal),
        facing: g.range <= FACING_REACH_M
          ? facingOf(fr.globalorient?.[i], cal, cameraRay, [bx + bw / 2, by + bh / 2])
          : NaN,
        pose: fr.smpl?.[i],
        root: rootOf(fr.globalorient?.[i], cal, cameraRay, [bx + bw / 2, by + bh / 2]),
        pt: f / fps,
        clipped: bx <= 6 || by <= 6 || bx + bw >= FRAME_W - 6 || by + bh >= FRAME_H - 6,
      });
    }
    if (opts.onProgress && f % 100 === 0) opts.onProgress(f / frames.length);
  }

  for (const t of tracks.values()) {
    const s = t.samples;
    const step = Math.max(1, Math.round(fps / 4));
    for (let i = 0; i < s.length; i++) {
      if (!Number.isNaN(s[i].facing)) continue;
      const a = s[Math.max(0, i - step)], b = s[Math.min(s.length - 1, i + step)];
      const dx = b.x - a.x, dy = b.y - a.y;
      s[i].facing = Math.hypot(dx, dy) >= 0.25 ? Math.atan2(dy, dx) : 0;
    }
  }

  for (const t of tracks.values()) markOutliers(t.samples, fps);

  for (const t of tracks.values()) {
    const seen = heights.get(t.id);
    if (!seen || seen.length < 5) continue;
    const pool: number[] = [];
    for (const { h, range } of seen) {
      pool.push(h, ...(range < 16 ? [h] : []), ...(range < 8 ? [h] : []));
    }
    pool.sort((a, b) => a - b);
    t.height = Math.round(pool[pool.length >> 1] * 1000) / 1000;
  }

  return {
    name: opts.name, fps, frameCount: frames.length,
    duration: frames.length / fps, tracks,
  };
}

function sigmaAt(range: number, cal: {
  focal_px: number; height_m: number; rms_m?: number; pos_frac_sigma?: number;
}) {
  return Math.hypot(jitterAt(range, cal), range * (cal.pos_frac_sigma ?? 0));
}

function jitterAt(range: number, cal: {
  focal_px: number; height_m: number; rms_m?: number;
}) {
  const perPixel = (range * range) / (cal.focal_px * cal.height_m);
  return Math.hypot(perPixel * SIGMA_PX, cal.rms_m ?? 0.2);
}

const SIGMA_PX = 4;

const FACING_REACH_M = 15;

const hmrToCamera = (v: number[]): [number, number, number] => [v[0], v[2], -v[1]];
const cameraToHmr = (v: number[]): [number, number, number] => [v[0], -v[2], v[1]];

function rotationBetween(a: number[], b: number[]): number[][] {
  const v = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const c = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const n = Math.hypot(v[0], v[1], v[2]);
  const I = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  if (n < 1e-12) return c > 0 ? I : [[-1, 0, 0], [0, -1, 0], [0, 0, -1]];
  const K = [[0, -v[2], v[1]], [v[2], 0, -v[0]], [-v[1], v[0], 0]];
  const k = 1 / (1 + c);
  const out: number[][] = [[0, 0, 0], [0, 0, 0], [0, 0, 0]];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      let kk = 0;
      for (let t = 0; t < 3; t++) kk += K[i][t] * K[t][j];
      out[i][j] = I[i][j] + K[i][j] + kk * k;
    }
  }
  return out;
}

function facingOf(
  orient: number[][] | number[][][] | undefined,
  cal: Lens,
  cameraRay: (px: number, py: number) => [number, number, number],
  centre: [number, number],
) {
  if (!orient) return 0;
  const m = (Array.isArray(orient[0]?.[0]) ? orient[0] : orient) as number[][];
  if (!m || m.length < 3) return 0;
  let fwd = [m[0][2], m[1][2], m[2][2]];
  const corr = rotationBetween([0, 0, 1], cameraToHmr(cameraRay(centre[0], centre[1])));
  fwd = [
    corr[0][0] * fwd[0] + corr[0][1] * fwd[1] + corr[0][2] * fwd[2],
    corr[1][0] * fwd[0] + corr[1][1] * fwd[1] + corr[1][2] * fwd[2],
    corr[2][0] * fwd[0] + corr[2][1] * fwd[1] + corr[2][2] * fwd[2],
  ];
  const d = hmrToCamera(fwd);
  const R = rotationOf(cal);
  const wx = d[0] * R[0][0] + d[1] * R[1][0] + d[2] * R[2][0];
  const wy = d[0] * R[0][1] + d[1] * R[1][1] + d[2] * R[2][1];
  return Math.atan2(wy, wx);
}

function rootOf(
  orient: number[][] | number[][][] | undefined,
  cal: Lens,
  cameraRay: (px: number, py: number) => [number, number, number],
  centre: [number, number],
) {
  if (!orient) return undefined;
  const m = (Array.isArray(orient[0]?.[0]) ? orient[0] : orient) as number[][];
  if (!m || m.length < 3) return undefined;
  const corr = rotationBetween([0, 0, 1], cameraToHmr(cameraRay(centre[0], centre[1])));
  const mul = (A: number[][], B: number[][]) =>
    A.map((row) => [0, 1, 2].map((j) => row[0] * B[0][j] + row[1] * B[1][j] + row[2] * B[2][j]));
  const corrected = mul(corr, m);
  const inCam = [0, 1, 2].map((i) => hmrToCamera(corrected.map((r) => r[i])));
  const R = rotationOf(cal);
  return [0, 1, 2].map((r) =>
    [0, 1, 2].map((c) => inCam[c][0] * R[0][r] + inCam[c][1] * R[1][r] + inCam[c][2] * R[2][r]));
}

export function smooth(samples: Detection[], fps = 30, windowS = 0.5): Detection[] {
  if (samples.length < 3) return samples;
  const s = [...samples].sort((a, b) => a.frame - b.frame);
  const half = Math.max(1, (windowS * fps) / 2);
  const out: Detection[] = [];
  for (let i = 0; i < s.length; i++) {
    let sx = 0, sy = 0, sw = 0;
    for (let j = i; j >= 0 && s[i].frame - s[j].frame <= half; j--) {
      const w = 1 / Math.max(s[j].sigma, 0.05) ** 2; sx += s[j].x * w; sy += s[j].y * w; sw += w;
    }
    for (let j = i + 1; j < s.length && s[j].frame - s[i].frame <= half; j++) {
      const w = 1 / Math.max(s[j].sigma, 0.05) ** 2; sx += s[j].x * w; sy += s[j].y * w; sw += w;
    }
    out.push({ ...s[i], x: sx / sw, y: sy / sw });
  }
  return out;
}

const MAX_SPEED_MS = 6;

const MIN_JUMP_M = 0.75;

const ALWAYS_REACHABLE_S = 10;

const inRoom = (d: Detection) =>
  Math.abs(d.y) <= SITE.wallY + 0.5 && d.x > -1 && d.x < SITE.length + 1;

export function markOutliers(samples: Detection[], fps: number): void {
  for (const d of samples) d.outlier = false;
  const s = samples
    .filter((d) => !d.clipped && inRoom(d))
    .sort((a, b) => a.frame - b.frame);
  if (s.length < 3) return;

  const far = (a: Detection, b: Detection) => {
    const dt = Math.abs(b.frame - a.frame) / fps;
    const noise = 2 * Math.hypot(Math.max(a.jitter, 0.05), Math.max(b.jitter, 0.05));
    const reach = Math.max(MIN_JUMP_M, MAX_SPEED_MS * dt + noise);
    return Math.hypot(a.x - b.x, a.y - b.y) > reach;
  };

  const runs: [number, number][] = [];
  let from = 0;
  for (let i = 1; i < s.length; i++) {
    if (far(s[i - 1], s[i])) { runs.push([from, i - 1]); from = i; }
  }
  runs.push([from, s.length - 1]);
  if (runs.length === 1) return;

  const size = (r: [number, number]) => r[1] - r[0] + 1;
  const chain = new Array<number>(runs.length);
  const pieces = new Array<number>(runs.length);
  const prev = new Array<number>(runs.length).fill(-1);
  const better = (a: number, b: number, ai: number, bi: number) =>
    a > b || (a === b && ai > bi);

  let older = -1, olderPieces = -1, olderAt = -1;
  let edge = 0;

  for (let i = 0; i < runs.length; i++) {
    const head = s[runs[i][0]];
    while (edge < i
           && (head.frame - s[runs[edge][1]].frame) / fps >= ALWAYS_REACHABLE_S) {
      if (better(chain[edge], older, pieces[edge], olderPieces)) {
        older = chain[edge]; olderPieces = pieces[edge]; olderAt = edge;
      }
      edge++;
    }
    let bestPrev = older, bestPieces = olderPieces, bestAt = olderAt;
    for (let j = edge; j < i; j++) {
      if (!better(chain[j], bestPrev, pieces[j], bestPieces)) continue;
      if (far(s[runs[j][1]], head)) continue;
      bestPrev = chain[j]; bestPieces = pieces[j]; bestAt = j;
    }
    const joined = bestAt >= 0 && bestPrev > 0;
    chain[i] = size(runs[i]) + (joined ? bestPrev : 0);
    pieces[i] = 1 + (joined ? bestPieces : 0);
    prev[i] = joined ? bestAt : -1;
  }

  let last = 0;
  for (let i = 1; i < runs.length; i++) {
    if (better(chain[i], chain[last], pieces[i], pieces[last])) last = i;
  }
  const keep = runs.map(() => false);
  for (let i = last; i >= 0; i = prev[i]) { keep[i] = true; if (prev[i] < 0) break; }

  for (let r = 0; r < runs.length; r++) {
    if (keep[r]) continue;
    for (let i = runs[r][0]; i <= runs[r][1]; i++) s[i].outlier = true;
  }
}

export const usable = (s: Detection[]) =>
  s.filter((d) => !d.clipped && !d.outlier && inRoom(d));

export function usableTracks(dataset: Dataset | null): number[] {
  if (!dataset) return [];
  return [...dataset.tracks.values()]
    .filter((t) => usable(t.samples).length > 8)
    .map((t) => t.id)
    .sort((a, b) => a - b);
}

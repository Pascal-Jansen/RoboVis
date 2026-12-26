/** C5 Adaptation Onset: when a person starts to react to an action of the robot.
 *
 *  Coded onsets take precedence. Without them, the onset is the first change of velocity near the
 *  robot that is larger than any change the same person showed far away from it. */
import type { Detection } from "@/data/detections";
import { loadAnnotations } from "@/data/scenes";

export type ActionType =
  | "turn_left" | "turn_right" | "stop" | "slow" | "replan" | "approach";

export type RobotAction = {
  run_id: string;
  action_type: ActionType;
  t_start: number;
  t_end: number;
  person_id: number | null;
  confidence?: number;
  how?: string;
};

export const ACTION_LABEL: Record<ActionType, string> = {
  turn_left: "turns left", turn_right: "turns right", stop: "stops",
  slow: "slows", replan: "re-plans", approach: "approaches",
};

export const ACTION_COLOUR = "#E69F00";

export type C5Params = {
  dNearM: number;
};
export type ReactionKind = "evade" | "turn" | "look";

export const KIND_LABEL: Record<ReactionKind, string> = {
  evade: "evading",
  turn: "turning to the robot",
  look: "looking at the robot",
};

export type CodedOnsets = {
  scenes?: Record<string, {
    only?: boolean;
    people?: { person: number; at: number; kind: ReactionKind }[];
  }>;
};

export async function loadCodedOnsets(): Promise<CodedOnsets> {
  try {
    return await loadAnnotations<CodedOnsets>("onsets");
  } catch {
    return {};
  }
}

export const C5_DEFAULTS: C5Params = { dNearM: 8 };

export async function loadActions(): Promise<{ rows: RobotAction[]; from: string }> {
  try {
    const raw = await loadAnnotations<{ actions?: RobotAction[] }>("robot-actions");
    return { rows: raw?.actions ?? [], from: "scenes/annotations/robot-actions.json" };
  } catch {
    return { rows: [], from: "no action file" };
  }
}

export type Onset = {
  track: number;
  at: { t: number; x: number; y: number; dx: number; dy: number; magnitude: number } | null;
  reference: number;
  ownReference: boolean;
  lag: number | null;
  action: RobotAction | null;
  closest: { t: number; x: number; y: number; dx: number; dy: number; range: number } | null;
  kind?: ReactionKind;
};

export const EMPHASIS_S = 1, EMPHASIS_FADE_S = 0.4;

/** Opacity of a mark: full within 1 s of the moment, then fading. */
export function emphasisAt(t: number, from: number, to: number): number {
  const d = t < from ? from - t : t > to ? t - to : 0;
  if (d <= EMPHASIS_S) return 1;
  return Math.max(0, 1 - (d - EMPHASIS_S) / EMPHASIS_FADE_S);
}

export function actionAt<T extends { t_start: number; t_end: number }>(
  t: number, actions: T[],
): T | null {
  let best: T | null = null, gap = Infinity;
  for (const a of actions) {
    const d = t < a.t_start ? a.t_start - t : t > a.t_end ? t - a.t_end : 0;
    if (d < gap) { gap = d; best = a; }
  }
  return best;
}

/** Onsets from the annotations. */
export function codedOnsets(
  rows: { person: number; at: number; kind: ReactionKind }[],
  tracks: Map<number, { samples: Detection[] }>,
  fps: number,
  pose: (t: number) => { x: number; y: number } | null,
  actions: RobotAction[],
): Onset[] {
  const out: Onset[] = [];
  for (const r of rows) {
    const s0 = tracks.get(r.person)?.samples;
    if (!s0 || !s0.length) continue;
    let here = s0[0], best = Infinity;
    for (const d of s0) {
      const gap = Math.abs(d.frame / fps - r.at);
      if (gap < best) { best = gap; here = d; }
    }
    if (best > 0.5) continue;
    const back = s0.find((d) => d.frame >= here.frame - Math.round(fps * 0.4)) ?? here;
    const p = pose(r.at);
    const dir = r.kind === "evade"
      ? { dx: here.x - back.x, dy: here.y - back.y }
      : { dx: (p?.x ?? here.x + 1) - here.x, dy: (p?.y ?? here.y) - here.y };
    const prior = actions.filter((a) => a.t_start <= r.at)
                         .sort((a, b) => b.t_start - a.t_start)[0] ?? null;
    out.push({
      track: r.person, kind: r.kind,
      at: { t: r.at, x: here.x, y: here.y, dx: dir.dx, dy: dir.dy,
            magnitude: r.kind === "evade" ? 1 : 0.35 },
      reference: 0, ownReference: false,
      lag: prior ? r.at - prior.t_start : null,
      action: prior,
      closest: null,
    });
  }
  return out.sort((a, b) => (a.at?.t ?? 0) - (b.at?.t ?? 0));
}

/** Change of velocity at each sample, over windows of 0.2 s. */
function changes(samples: Detection[], fps: number) {
  const out: { t: number; x: number; y: number; dv: number; dx: number; dy: number;
               ok: boolean }[] = [];
  const span = Math.max(1, Math.round(fps / 5));
  for (let i = 0; i < samples.length; i++) {
    const a = samples[Math.max(0, i - span)], b = samples[Math.min(samples.length - 1, i + span)];
    const c = samples[Math.max(0, i - 2 * span)];
    const dt = (b.frame - a.frame) / fps, dt0 = (a.frame - c.frame) / fps;
    const ok = dt > 0 && dt0 > 0 && i >= 2 * span && i < samples.length - span;
    if (!ok) { out.push({ t: samples[i].frame / fps, x: samples[i].x, y: samples[i].y,
                          dv: 0, dx: 0, dy: 0, ok: false }); continue; }
    const v1x = (b.x - a.x) / dt, v1y = (b.y - a.y) / dt;
    const v0x = (a.x - c.x) / dt0, v0y = (a.y - c.y) / dt0;
    const dx = v1x - v0x, dy = v1y - v0y;
    out.push({ t: samples[i].frame / fps, x: samples[i].x, y: samples[i].y,
               dv: Math.hypot(dx, dy), dx, dy, ok: true });
  }
  return out;
}

/** Time far from the robot that a person needs for an own reference. */
const MIN_REF_S = 1.0;

/** Largest change of velocity far from the robot, for every person with enough data. */
export function referenceTable(
  tracks: { samples: Detection[] }[], fps: number,
  robotAt: (t: number) => { x: number; y: number } | null, params: C5Params,
): { speed: number; reference: number }[] {
  const table: { speed: number; reference: number }[] = [];
  for (const track of tracks) {
    const rows = changes(track.samples, fps);
    const far = rows.filter((r) => {
      if (!r.ok) return false;
      const pose = robotAt(r.t);
      return !pose || Math.hypot(r.x - pose.x, r.y - pose.y) > params.dNearM;
    });
    if (far.length < MIN_REF_S * fps) continue;
    const s = track.samples;
    const span = (s[s.length - 1].frame - s[0].frame) / fps;
    if (span <= 0) continue;
    let walked = 0;
    for (let i = 1; i < s.length; i++) walked += Math.hypot(s[i].x - s[i - 1].x, s[i].y - s[i - 1].y);
    table.push({ speed: walked / span, reference: Math.max(...far.map((r) => r.dv)) });
  }
  return table.sort((a, b) => a.speed - b.speed);
}

/** Reference of the person with the most similar mean speed. */
export function referenceFor(
  table: { speed: number; reference: number }[], meanSpeed: number,
): number | undefined {
  if (!table.length) return undefined;
  let i = table.findIndex((r) => r.speed >= meanSpeed);
  if (i < 0) i = table.length - 1;
  return table[i].reference;
}

/** Computed onset of one person, and the robot action that preceded it. */
export function onsetOf(
  track: number, samples: Detection[], fps: number,
  robotAt: (t: number) => { x: number; y: number } | null,
  actions: RobotAction[], params: C5Params,
  fallback?: number,
): Onset {
  const rows = changes(samples, fps);
  const near = rows.map((r) => {
    const pose = robotAt(r.t);
    return pose ? Math.hypot(r.x - pose.x, r.y - pose.y) : Infinity;
  });

  const far = rows.filter((r, i) => r.ok && near[i] > params.dNearM);
  const enough = far.length >= MIN_REF_S * fps;
  const reference = enough
    ? Math.max(...far.map((r) => r.dv))
    : fallback ?? Math.max(0, ...far.map((r) => r.dv));

  let at: Onset["at"] = null;
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].ok) continue;
    if (near[i] > params.dNearM) continue;
    if (rows[i].dv <= reference) continue;
    at = { t: rows[i].t, x: rows[i].x, y: rows[i].y,
           dx: rows[i].dx, dy: rows[i].dy, magnitude: rows[i].dv };
    break;
  }

  let closest: Onset["closest"] = null;
  let best = Infinity;
  for (let i = 0; i < rows.length; i++) {
    if (!rows[i].ok || near[i] >= best) continue;
    best = near[i];
    closest = { t: rows[i].t, x: rows[i].x, y: rows[i].y,
                dx: rows[i].dx, dy: rows[i].dy, range: near[i] };
  }

  let action: RobotAction | null = null;
  if (at) {
    const started = actions.filter((a) => a.t_start <= at!.t);
    const live = started.filter((a) => a.t_end >= at!.t);
    action = (live.length ? live : started).reduce<RobotAction | null>(
      (best2, a) => (!best2 || a.t_start > best2.t_start ? a : best2), null);
  }
  return {
    track, at, reference, ownReference: enough,
    lag: at && action ? at.t - action.t_start : null,
    action,
    closest,
  };
}

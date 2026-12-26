/** C6 What-If Replay: alternative actions of the robot and alternative replies of a person.
 *
 *  The likelihoods come from `annotations/alternatives.json`. The ghost paths follow from the speed
 *  and turn limits of the robot and from simple motion rules for people. */
import type { Route } from "@/data/route";
import type { ActionType, RobotAction } from "./c5";
import { loadAnnotations } from "@/data/scenes";
import { PROXEMIC_ZONES } from "@/scene/domain";

export type C6Params = {
  ghostStepS: number;
  dNearM: number;
};
export const C6_DEFAULTS: C6Params = { ghostStepS: 0.5, dNearM: 8 };

export type Branch = ActionType | "continue";

export type Reaction =
  | "passing" | "evading_left" | "evading_right" | "stopping"
  | "turning_back" | "approaching" | "blocking" | "touching";

export const ALL_REACTIONS: Reaction[] = [
  "passing", "evading_left", "evading_right", "stopping",
  "turning_back", "approaching", "blocking", "touching",
];

export const REACTION_LABEL: Record<Reaction, string> = {
  passing: "keeps going", evading_left: "evades left", evading_right: "evades right",
  stopping: "stops", turning_back: "turns back", approaching: "comes closer",
  blocking: "blocks", touching: "touches",
};

export const ALL_BRANCHES: Branch[] = [
  "continue", "turn_left", "turn_right", "stop", "slow", "replan", "approach",
];

export const BRANCH_LABEL: Record<Branch, string> = {
  continue: "carries on", turn_left: "turns left", turn_right: "turns right",
  stop: "stops", slow: "slows", replan: "re-plans", approach: "approaches",
};

export const ACTUAL_ROBOT = "#E69F00";
export const ACTUAL_PERSON = "#0072B2";
export const HYPOTHETICAL = "#CC79A7";
export const COLLISION = "#D55E00";

export const C6_CROWD = "#4A6C8C";

export const REACTION_COLOUR: Record<Reaction, string> = {
  passing: "#9A9AA4", evading_left: "#56B4E9", evading_right: "#009E73",
  stopping: "#F0E442", turning_back: "#B07AE0", approaching: "#4FC3C7",
  blocking: "#E24DE2", touching: "#FF4D9D",
};

export type Kinematics = { maxSpeed: number; maxTurnRad: number; decel: number };

/** Speed and turn limits of a robot, read from its recorded routes. */
export function kinematicsFrom(routes: Route[]): Kinematics {
  let speed = 0, turn = 0;
  for (const r of routes) {
    const w = r.waypoints;
    for (let i = 0; i < w.length - 1; i++) {
      const dt = w[i + 1].time - w[i].time;
      if (dt <= 0) continue;
      speed = Math.max(speed, Math.hypot(w[i + 1].x - w[i].x, w[i + 1].y - w[i].y) / dt);
      let d = w[i + 1].heading - w[i].heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      turn = Math.max(turn, Math.abs(d) / dt);
    }
  }
  return {
    maxSpeed: speed || 0.6,
    maxTurnRad: turn || 0.6,
    decel: Math.max(speed, 0.3) / 1.0,
  };
}

/** Poses of the robot if it takes `branch` from now on, for `window` seconds. */
export function robotGhost(
  from: { x: number; y: number; heading: number }, speed: number,
  branch: Branch, window: number, k: Kinematics, stepS: number,
): { x: number; y: number; heading: number; t: number }[] {
  const out: { x: number; y: number; heading: number; t: number }[] = [];
  let x = from.x, y = from.y, h = from.heading, v = Math.min(speed, k.maxSpeed);
  const dt = 0.1;
  for (let t = 0; t <= window + 1e-6; t += dt) {
    if (Math.abs(t % stepS) < dt / 2 || t === 0) out.push({ x, y, heading: h, t });
    switch (branch) {
      case "stop": v = Math.max(0, v - k.decel * dt); break;
      case "slow": v = Math.max(v * 0.5, v - k.decel * 0.5 * dt); break;
      case "turn_left": h += k.maxTurnRad * dt; break;
      case "turn_right": h -= k.maxTurnRad * dt; break;
      default: break;
    }
    x += Math.cos(h) * v * dt;
    y += Math.sin(h) * v * dt;
  }
  out.push({ x, y, heading: h, t: window });
  return out;
}

/** Turn rate, distance, and pace of reactions that lead toward the robot. */
const TOWARD_DEG_S = 120;
const TOWARD: Partial<Record<Reaction, { standoff: number; pace: number }>> = {
  approaching: { standoff: 1.2, pace: 0.7 },
  blocking: { standoff: 0.4, pace: 1.0 },
  touching: { standoff: 0.6, pace: 0.9 },
};
const BLOCK_AHEAD_M = 1.6;

/** Path of a person who shows `reaction`, in their own frame: they start at the origin and walk
 *  along +y. */
export function reactionGhost(
  reaction: Reaction, speed: number, window: number, stepS: number,
  robot?: [number, number], robotHeading?: number,
): [number, number][] {
  const out: [number, number][] = [];
  const v = Math.max(speed, 0.4);
  let x = 0, y = 0, h = Math.PI / 2;
  let s = v;
  const dt = 0.1;
  const spec = TOWARD[reaction];
  const target: [number, number] | undefined = robot && reaction === "blocking"
    ? (robotHeading === undefined ? robot
       : [robot[0] + Math.cos(robotHeading) * BLOCK_AHEAD_M,
          robot[1] + Math.sin(robotHeading) * BLOCK_AHEAD_M])
    : robot;
  for (let t = 0; t <= window + 1e-6; t += dt) {
    if (t % stepS < dt / 2 || t === 0) out.push([x, y]);
    const turn = (deg: number) => { h += (deg * Math.PI / 180) * dt; };
    const toward = (fallbackDeg: number) => {
      s = v * (spec?.pace ?? 1);
      if (!target || !spec) { if (t < 1.0) turn(fallbackDeg); return; }
      const gap = Math.hypot(target[0] - x, target[1] - y);
      if (gap <= spec.standoff) { s = 0; return; }
      let d = Math.atan2(target[1] - y, target[0] - x) - h;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const max = (TOWARD_DEG_S * Math.PI / 180) * dt;
      h += Math.max(-max, Math.min(max, d));
    };
    switch (reaction) {
      case "evading_left": if (t < 1.2) turn(30); break;
      case "evading_right": if (t < 1.2) turn(-30); break;
      case "stopping": s = Math.max(0, s - v * dt / 0.8); break;
      case "turning_back": if (t < 1.5) turn(120); break;
      case "approaching": toward(-18); break;
      case "blocking": toward(-40); break;
      case "touching": toward(-25); break;
      default: break;
    }
    x += Math.cos(h) * s * dt;
    y += Math.sin(h) * s * dt;
  }
  out.push([x, y]);
  return out;
}

/** Likelihoods per scene. Values of a list should add up to 1. */
export type Alternatives = {
  robot: { action: Branch; p: number }[];
  people: Record<string, { reaction: Reaction; p: number }[]>;
  people_by_stage?: Record<string, { reaction: Reaction; p: number }[]>;
  person?: number;
};

export async function loadAlternatives(): Promise<Map<string, Alternatives>> {
  const out = new Map<string, Alternatives>();
  try {
    const raw = await loadAnnotations<{
      default?: Alternatives;
      scenes?: (Alternatives & { scene_id: string })[];
    }>("alternatives");
    if (raw?.default) out.set("*", raw.default);
    for (const s of raw?.scenes ?? []) {
      out.set(s.scene_id, s.people_by_stage
        ? s : { ...s, people_by_stage: raw?.default?.people_by_stage });
    }
  } catch {  }
  return out;
}

/** Limits for a plausible evasion: closest approach, gain in distance, current distance, and the time
 *  for which a decision is held. */
export const EVADE_CPA_M = PROXEMIC_ZONES[3].radius;
export const CONVERGE_M = 0.75;
export const EVADE_NEAR_M = PROXEMIC_ZONES[2].radius;
export const EVADE_HOLD_S = 0.75;

export function mayStepAside(
  person: { x: number; y: number; vx: number; vy: number },
  robot: { x: number; y: number; vx: number; vy: number },
  window: number,
): boolean {
  const { cpa, gain } = converging(person, robot, window);
  const range = Math.hypot(person.x - robot.x, person.y - robot.y);
  return cpa <= EVADE_CPA_M && (Math.min(range, cpa) <= EVADE_NEAR_M || gain >= CONVERGE_M);
}

/** Closest approach within `window` seconds at constant velocity. */
export function converging(
  person: { x: number; y: number; vx: number; vy: number },
  robot: { x: number; y: number; vx: number; vy: number },
  window: number,
): { cpa: number; gain: number } {
  const dx = person.x - robot.x, dy = person.y - robot.y;
  const wx = person.vx - robot.vx, wy = person.vy - robot.vy;
  const now = Math.hypot(dx, dy);
  const den = wx * wx + wy * wy;
  const t = den < 1e-9 ? 0 : Math.max(0, Math.min(window, -(dx * wx + dy * wy) / den));
  const cpa = Math.hypot(dx + wx * t, dy + wy * t);
  return { cpa, gain: now - cpa };
}

const GONE_BY_M = 0.5;

/** True once the person and the robot have passed each other. */
export function goneBy(
  poseAt: (t: number) => { x: number; y: number } | null,
  personAt: (t: number) => { x: number; y: number } | null,
  upTo: number, step = 0.2,
): boolean {
  let nearest = Infinity, at = (t: number) => {
    const r = poseAt(t), p = personAt(t);
    return r && p ? Math.hypot(p.x - r.x, p.y - r.y) : null;
  };
  for (let t = 0; t <= upTo - step; t += step) {
    const d = at(t);
    if (d !== null) nearest = Math.min(nearest, d);
  }
  const now = at(upTo);
  return now !== null && nearest < now - GONE_BY_M;
}

const EVADES: Reaction[] = ["evading_left", "evading_right"];
const INSTEAD: Reaction[] = ["passing", "stopping", "approaching"];

/** Replies of the person to `branch`. If an evasion is implausible, its likelihood moves to the other
 *  replies. */
export function repliesFor(
  alt: Alternatives, fallback: Alternatives | undefined, branch: Branch, stage: number | null,
  mayEvade?: boolean,
): { reaction: Reaction; p: number }[] {
  let rows: { reaction: Reaction; p: number }[] | undefined;
  if (stage !== null) {
    const byStage = alt.people_by_stage?.[String(stage)]
      ?? fallback?.people_by_stage?.[String(stage)];
    if (byStage?.length) rows = byStage;
  }
  rows ??= alt.people[branch] ?? fallback?.people[branch] ?? [];
  if (mayEvade !== false) return rows;

  const freed = rows.filter((r) => EVADES.includes(r.reaction))
                    .reduce((a, r) => a + r.p, 0);
  const kept = rows.filter((r) => !EVADES.includes(r.reaction));
  if (!freed || !kept.length) return kept.length ? kept : rows;
  const takers = kept.filter((r) => INSTEAD.includes(r.reaction));
  const share = (takers.length ? takers : kept);
  const base = share.reduce((a, r) => a + r.p, 0) || 1;
  return kept.map((r) => (share.includes(r)
    ? { reaction: r.reaction, p: r.p + freed * (r.p / base) }
    : r)).sort((a, b) => b.p - a.p);
}

/** The action the robot takes at time t, or starts within `window` seconds. */
export function branchAt(actions: RobotAction[], t: number, window: number): Branch {
  const live = actions.find((a) => a.t_start <= t && a.t_end >= t);
  if (live) return live.action_type;
  const soon = actions
    .filter((a) => a.t_start > t && a.t_start <= t + window)
    .sort((a, b) => a.t_start - b.t_start)[0];
  return soon ? soon.action_type : "continue";
}

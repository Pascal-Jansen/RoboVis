/** C2 Attention Transitions: coded behaviors toward the robot, ordered by stage. */
import { SITE } from "@/data/site";
import { loadAnnotations } from "@/data/scenes";
import { FALLBACK } from "./c1";

/** One coded behavior of one person, in seconds of the scene. */
export type Interval = {
  scene_id: string;
  person_id: number;
  event_type: LaneId;
  subtype?: "smartphone" | "headphones" | "talking";
  t_start: number;
  t_end: number;
  confidence?: number;
};

export type LaneId =
  | "noticing" | "observing" | "stopping_to_watch" | "pointing" | "taking_pictures"
  | "changing_course" | "blocking" | "touching" | "distracted";

export type Lane = {
  id: LaneId; name: string; code: string; stage: number; definition: string;
};

/** The behaviors, from the highest stage to the lowest. Field studies of robots in public report
 *  them (Babel et al. 2022, Weinberg et al. 2023). The order is ours. */
export const LANES: Lane[] = [
  { id: "touching", name: "Touching", code: "To", stage: 7,
    definition: "stopped and touched the robot deliberately" },
  { id: "blocking", name: "Blocking", code: "Bl", stage: 6,
    definition: "deliberately blocked the robot's path" },
  { id: "changing_course", name: "Changing course", code: "Ch", stage: 5,
    definition: "changed the walking path to approach the robot" },
  { id: "pointing", name: "Pointing", code: "Po", stage: 4,
    definition: "pointed at the robot" },
  { id: "taking_pictures", name: "Taking pictures", code: "Pi", stage: 4,
    definition: "filmed or photographed the robot" },
  { id: "stopping_to_watch", name: "Stopping to watch", code: "St", stage: 3,
    definition: "stopped to watch the robot" },
  { id: "observing", name: "Observing", code: "Ob", stage: 2,
    definition: "noticed and observed intensely, e.g. turning the head while passing" },
  { id: "noticing", name: "Noticing", code: "No", stage: 1,
    definition: "saw the robot while passing, did not stop" },
  { id: "distracted", name: "Distracted", code: "Di", stage: -1,
    definition: "attends to a phone, headphones or a companion; attention away from the robot" },
];

export const laneById = (id: string) => LANES.find((l) => l.id === id);

export const STAGE_COLOUR: Record<number, string> = {
  [-1]: "#a2968a",
  0: "#d5d5da",
  1: "#fde6a8",
  2: "#feb67f",
  3: "#f98565",
  4: "#e85862",
  5: "#c53d73",
  6: "#9a2d7f",
  7: "#711f81",
};

export const stageFill = (stage: number, alpha = 1): string => {
  const [r, g, b] = [1, 3, 5].map((i) =>
    parseInt((STAGE_COLOUR[stage] ?? STAGE_COLOUR[0]).slice(i, i + 2), 16));
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
};

export function stageInk(stage: number, alpha = 1, over = "#2c2c30"): string {
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [fr, fg, fb] = rgb(STAGE_COLOUR[stage] ?? STAGE_COLOUR[0]);
  const [br, bg, bb] = rgb(over);
  const mix = [fr, fg, fb].map((c, i) => c * alpha + [br, bg, bb][i] * (1 - alpha));
  const lin = (c: number) => (c / 255 <= 0.04045 ? c / 255 / 12.92
    : ((c / 255 + 0.055) / 1.055) ** 2.4);
  const L = 0.2126 * lin(mix[0]) + 0.7152 * lin(mix[1]) + 0.0722 * lin(mix[2]);
  return L > 0.19 ? "#10131a" : "#ffffff";
}

export const BODY_COLOUR = "#0072B2";

export const stageLabel = (s: number) => (s < 0 ? "S-1" : `S${s}`);

export type C2Params = { relevanceMinStage: number; labelDistanceM: number };
export const C2_DEFAULTS: C2Params = {
  relevanceMinStage: 3, labelDistanceM: 25,
};

export async function loadLanes(): Promise<{ rows: Interval[]; from: string }> {
  try {
    const raw = await loadAnnotations<{ intervals?: Interval[] }>("behaviors");
    const rows = raw?.intervals ?? [];
    return { rows: rows.filter((r) => laneById(r.event_type)), from: "scenes/annotations/behaviors.json" };
  } catch {
    return { rows: [], from: "no behavior file" };
  }
}

export function byPerson(rows: Interval[], scene: string) {
  const out = new Map<number, Interval[]>();
  for (const r of rows) {
    if (r.scene_id !== scene) continue;
    const list = out.get(r.person_id) ?? [];
    list.push(r);
    out.set(r.person_id, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.t_start - b.t_start);
  return out;
}

export const activeAt = (rows: Interval[], t: number) =>
  rows.filter((r) => t >= r.t_start && t <= r.t_end);

/** The highest running stage at time t. Distraction counts only if no attention is coded. */
export function attentionStageAt(rows: Interval[], t: number, minStage: number) {
  const live = activeAt(rows, t);
  let best: { stage: number; lane: Lane; confidence: number } | null = null;
  let distracted: Interval | null = null;
  let anyAttention = false;
  for (const r of live) {
    const lane = laneById(r.event_type);
    if (!lane) continue;
    if (lane.id === "distracted") { distracted = r; continue; }
    anyAttention = true;
    if (lane.stage < minStage) continue;
    if (!best || lane.stage > best.stage) {
      best = { stage: lane.stage, lane, confidence: r.confidence ?? 1 };
    }
  }
  if (best) return { ...best, live };
  if (distracted && !anyAttention) {
    return { stage: -1, lane: laneById("distracted")!, confidence: distracted.confidence ?? 1,
             live };
  }
  return { stage: 0, lane: null, confidence: 1, live };
}

export const startedBy = (rows: Interval[], t: number) => rows.filter((r) => r.t_start <= t);

/** Distance rings around the robot in meters. The outer ring is the sensor range. */
export const RINGS: readonly number[] = [2, 4, 6, FALLBACK.sensors[0].range_m];

export const SECTORS = ["ahead", "left", "behind", "right"] as const;

export function relativeTo(
  robot: { x: number; y: number; heading: number },
  p: { x: number; y: number },
) {
  const dx = p.x - robot.x, dy = p.y - robot.y;
  const range = Math.hypot(dx, dy);
  const world = Math.atan2(dy, dx);
  let bearing = world - robot.heading;
  bearing = Math.atan2(Math.sin(bearing), Math.cos(bearing));
  const deg = (bearing * 180) / Math.PI;
  const sector = Math.abs(deg) <= 45 ? "ahead"
    : deg > 45 && deg <= 135 ? "left"
    : Math.abs(deg) > 135 ? "behind" : "right";
  return { range, bearing, world, sector: sector as typeof SECTORS[number] };
}

export const labelReach = (m: number) => Math.min(Math.max(m, 1), SITE.length);

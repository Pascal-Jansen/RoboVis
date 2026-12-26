/** The place and distance relative to the robot at which each coded behavior began. */
import { loadPeople } from "@/data/people";
import { loadRoute, robotAt } from "@/data/route";
import type { Scene } from "@/data/scenes";
import { byPerson, laneById, relativeTo, type Interval } from "./c2";

export type Transition = {
  scene: string; track: number; lane: string; stage: number; confidence: number;
  t: number; range: number;
  bearing: number;
  world: number;
  sector: string;
};

export async function transitionsFor(
  scene: string, rows: Interval[], rec: Scene | undefined,
): Promise<Transition[]> {
  if (!rec?.people || !rec.route) return [];
  const out: Transition[] = [];
  try {
    const [dataset, route] = await Promise.all([
      loadPeople(rec.people, scene), loadRoute(rec.route),
    ]);
    for (const [track, list] of byPerson(rows, scene)) {
      const samples = dataset.tracks.get(track)?.samples;
      if (!samples?.length) continue;
      for (const row of list) {
        const lane = laneById(row.event_type);
        if (!lane) continue;
        const frame = Math.round(row.t_start * dataset.fps);
        const at = samples.reduce((best, s) =>
          Math.abs(s.frame - frame) < Math.abs(best.frame - frame) ? s : best);
        if (Math.abs(at.frame - frame) > dataset.fps * 0.5) continue;
        const pose = route ? robotAt(route, row.t_start) : null;
        if (!pose) continue;
        out.push({ scene, track, lane: lane.id, stage: lane.stage,
                   confidence: row.confidence ?? 1, t: row.t_start, ...relativeTo(pose, at) });
      }
    }
  } catch {  }
  return out;
}

export async function transitionsOverRun(
  rows: Interval[], recordings: Scene[],
): Promise<Transition[]> {
  const scenes = [...new Set(rows.map((r) => r.scene_id))];
  const per = await Promise.all(scenes.map((scene) =>
    transitionsFor(scene, rows, recordings.find((r) => r.id === scene))));
  return per.flat();
}

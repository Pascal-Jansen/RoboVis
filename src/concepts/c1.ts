/** C1 Awareness Asymmetry: which people the sensors of the robot could perceive.
 *
 *  The robot is modeled as a set of planar sensors with a field of view and a range. A person is
 *  perceivable when the ray to them stays inside one sensor, inside the site, and clear of the
 *  footprints of other people. Whether the person noticed the robot comes from the annotations. */
import type { Dataset, Detection } from "@/data/detections";
import { SITE } from "@/data/site";
import { loadAnnotations } from "@/data/scenes";

/** A sensor that scans a horizontal plane. `yaw_deg` is relative to the heading of the robot. */
export type Sensor = {
  id: string;
  type: "scanner2d" | "camera";
  height_m: number;
  fov_deg: number;
  yaw_deg: number;
  range_m: number;
};

export type Perception = {
  sensors: Sensor[];
  occlusion_by_bodies: boolean;
  occlusion_by_geometry: boolean;
  /** Radius of a person that blocks a ray. */
  footprint_radius_m: number;
};

/** Assumed model for a robot without a published sensor sheet: two 2D laser scanners. */
export const FALLBACK: Perception = {
  sensors: [
    { id: "front", type: "scanner2d", height_m: 0.15, fov_deg: 270, yaw_deg: 0, range_m: 8 },
    { id: "rear", type: "scanner2d", height_m: 0.15, fov_deg: 270, yaw_deg: 180, range_m: 8 },
  ],
  occlusion_by_bodies: true,
  occlusion_by_geometry: true,
  footprint_radius_m: 0.22,
};

export async function loadPerception(robot: string): Promise<{ model: Perception; from: string }> {
  try {
    const raw = await loadAnnotations<{
      robots?: Record<string, Partial<Perception> & { sensors?: Sensor[] }>;
      footprint_radius_m?: number;
    }>("perception");
    const block = raw?.robots?.[robot];
    if (!block?.sensors?.length) throw new Error(`no sensors for ${robot}`);
    return {
      model: {
        sensors: block.sensors as Sensor[],
        occlusion_by_bodies: block.occlusion_by_bodies !== false,
        occlusion_by_geometry: block.occlusion_by_geometry !== false,
        footprint_radius_m: Number(raw.footprint_radius_m) || FALLBACK.footprint_radius_m,
      },
      from: "scenes/annotations/perception.json",
    };
  } catch {
    return { model: FALLBACK, from: "built-in default, because the file could not be read" };
  }
}

const TAU = Math.PI * 2;
const wrap = (a: number) => a - Math.round(a / TAU) * TAU;

/** True if the circle at (px, py) with radius r lies on the segment from a to b. */
function blockedBy(ax: number, ay: number, bx: number, by: number,
                   px: number, py: number, r: number): boolean {
  const dx = bx - ax, dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-9) return false;
  let t = ((px - ax) * dx + (py - ay) * dy) / len2;
  if (t <= 0 || t >= 1) return false;
  const cx = ax + dx * t, cy = ay + dy * t;
  return Math.hypot(px - cx, py - cy) < r;
}

function leavesSite(ax: number, ay: number, bx: number, by: number): boolean {
  const half = SITE.width / 2;
  const outside = (x: number, y: number) =>
    x < 0 || x > SITE.length || y < -half || y > half;
  return outside(ax, ay) || outside(bx, by);
}

/** Result for one person. `why` is the reason shown in the tool. */
export type Awareness = {
  track: number;
  perceivable: boolean;
  why: string;
  range: number;
};

/** Tests every person against every sensor of the robot. */
export function perceivable(
  people: Detection[],
  robot: { x: number; y: number; heading: number } | null,
  model: Perception,
): Awareness[] {
  if (!robot) return people.map((p) => ({ track: p.track, perceivable: false, range: NaN,
                                          why: "this scene has no robot path" }));
  return people.map((person) => {
    const range = Math.hypot(person.x - robot.x, person.y - robot.y);
    let why = `beyond every sensor's range (${range.toFixed(1)} m)`;
    for (const sensor of model.sensors) {
      if (range > sensor.range_m) continue;
      const bearing = Math.atan2(person.y - robot.y, person.x - robot.x);
      const axis = robot.heading + (sensor.yaw_deg * Math.PI) / 180;
      if (Math.abs(wrap(bearing - axis)) > ((sensor.fov_deg / 2) * Math.PI) / 180) {
        why = `outside the field of view of every sensor`;
        continue;
      }
      if (model.occlusion_by_geometry
          && leavesSite(robot.x, robot.y, person.x, person.y)) {
        why = "the ray leaves the site";
        continue;
      }
      const blocker = model.occlusion_by_bodies
        ? people.find((other) => other.track !== person.track
            && blockedBy(robot.x, robot.y, person.x, person.y,
                         other.x, other.y, model.footprint_radius_m))
        : undefined;
      if (blocker) { why = `person ${blocker.track} stands in the way`; continue; }
      return { track: person.track, perceivable: true, range,
               why: `sensor ${sensor.id}, ${range.toFixed(1)} m` };
    }
    return { track: person.track, perceivable: false, range, why };
  });
}

export type Coded = {
  scene_id?: string; run_id?: string;
  person_id: number; t_start: number; t_end: number; confidence?: number;
  event_type?: string; action_type?: string;
};

export type { Dataset };

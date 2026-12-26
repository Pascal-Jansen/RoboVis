/** The scene list. `public/scenes/index.json` names the files of every scene. */
import { asset } from "./assets";
import type { RobotId } from "./robots";
import type { CameraId } from "./site";

export type Scene = {
  id: string;
  label: string;
  note?: string;
  /** People as positions on the floor, merged across cameras. See docs/DATA_FORMAT.md. */
  people?: string;
  /** Alternative to `people`: per-frame detections of the single camera named in `camera`. */
  detections?: string;
  camera: CameraId;
  calibration?: string;
  route?: string;
  /** Annotated events for the timeline. */
  events?: string;
  /** Video files of the static cameras. */
  cams?: Partial<Record<CameraId, string>>;
  robot: RobotId;
  /** Start position and target of the 3D view, in meters. */
  view?: { position: [number, number, number]; target: [number, number, number] };
};

const FILES = ["people", "detections", "calibration", "route", "events"] as const;
const inScenes = (path: string) => (/^https?:/.test(path) ? path : asset(`scenes/${path}`));

export async function loadScenes(): Promise<Scene[]> {
  const url = asset("scenes/index.json");
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const list = (await res.json()) as Scene[];
  return list.map((scene) => {
    const out: Scene = { ...scene };
    for (const key of FILES) if (out[key]) out[key] = inScenes(out[key]!);
    if (out.cams) {
      out.cams = Object.fromEntries(
        Object.entries(out.cams).map(([cam, path]) => [cam, inScenes(path)]));
    }
    return out;
  });
}

/** Reads one annotation file from `public/scenes/annotations/`. The rows in it carry a scene id. */
export async function loadAnnotations<T>(name: string): Promise<T> {
  const url = asset(`scenes/annotations/${name}.json`);
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return (await res.json()) as T;
}

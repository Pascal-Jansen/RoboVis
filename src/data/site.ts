/** The recorded place and its cameras.
 *
 *  Floor coordinates are in meters. x runs along the place from 0 to `length`, y runs across it from
 *  `-width / 2` to `width / 2`, and z points up. */
import { asset } from "./assets";

export type ReferenceLine = { id: string; label: string; axis: "x" | "y"; at: number };

/** Filled from `public/site.json` by `loadSite` before the first render. */
export const SITE = { length: 40, width: 12, wallY: 6, ceiling: 4 };

/** Lines on the floor that help to compare the reconstruction with the video. */
export const REFERENCE_LINES: ReferenceLine[] = [];

export async function loadSite(): Promise<void> {
  const res = await fetch(asset("site.json"));
  if (!res.ok) throw new Error(`site.json: ${res.status}`);
  const raw = (await res.json()) as {
    length: number; width: number; ceiling: number; reference_lines?: ReferenceLine[];
  };
  Object.assign(SITE, { length: raw.length, width: raw.width, wallY: raw.width / 2, ceiling: raw.ceiling });
  REFERENCE_LINES.splice(0, REFERENCE_LINES.length, ...(raw.reference_lines ?? []));
}

export type CameraId = "cam1" | "cam2" | "cam3" | "cam4";

export type CameraCalibration = {
  x: number; y: number; height_m: number; height_sigma_m: number;
  yaw_deg: number; pitch_deg: number; roll_deg: number;
  focal_px: number; lens: "pinhole" | "fisheye_poly";
  rms_m: number;
  k1?: number; k2?: number;
};

export const CAMERA_META: Record<CameraId, { label: string; colour: string; body: string }> = {
  cam1: { label: "Camera 1", colour: "#8e8e93", body: "Static camera" },
  cam2: { label: "Camera 2", colour: "#34c759", body: "Static camera" },
  cam3: { label: "Camera 3", colour: "#ff3b30", body: "Static camera" },
  cam4: { label: "Camera 4", colour: "#ffcc00", body: "Static camera" },
};

let cache: Record<CameraId, CameraCalibration> | null = null;

export async function loadCalibration(): Promise<Record<CameraId, CameraCalibration>> {
  if (cache) return cache;
  const res = await fetch(asset("cameras.json"));
  if (!res.ok) throw new Error(`cameras.json: ${res.status}`);
  cache = (await res.json()) as Record<CameraId, CameraCalibration>;
  return cache;
}

export async function loadCalibrationFile(url: string): Promise<Record<CameraId, CameraCalibration>> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return parseCalibration((await res.json()) as Record<CameraId, CameraCalibration>, url);
}

export function parseCalibration(
  cal: Record<CameraId, CameraCalibration>, where = "calibration",
): Record<CameraId, CameraCalibration> {
  for (const id of ["cam1", "cam2", "cam3", "cam4"] as CameraId[]) {
    const c = cal[id];
    if (!c || ![c.x, c.y, c.height_m, c.yaw_deg, c.pitch_deg, c.focal_px].every(Number.isFinite)) {
      throw new Error(`${where}: ${id} is not a camera calibration`);
    }
  }
  return cal;
}

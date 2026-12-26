/** Reads a people file: positions on the floor, merged across cameras. See docs/DATA_FORMAT.md. */
import { markOutliers, type Dataset, type Detection, type Track } from "./detections";

type RawSample = {
  frame: number;
  /** Position on the floor in meters. */
  x: number; y: number;
  /** Position uncertainty in meters. */
  sigma: number;
  /** Body orientation in degrees, counterclockwise from the x axis. */
  facing?: number;
  /** 23 SMPL joint rotations as 3x3 matrices, without the pelvis. */
  pose?: number[][][];
};

type RawPeople = {
  fps: number;
  frames: number;
  tracks: Record<string, {
    samples: RawSample[];
    height_m?: number;
    posture?: string;
    focus?: boolean;
    attention?: { from: number; to: number; what: string; in?: number; out?: number; arm?: string; torso?: number; pitch?: number; height?: number; at?: string }[];
  }>;
};

export async function loadPeople(url: string, name: string): Promise<Dataset> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return parsePeople((await res.json()) as RawPeople, name);
}

export function parsePeople(json: RawPeople, name: string): Dataset {
  const tracks = new Map<number, Track>();

  for (const [key, block] of Object.entries(json.tracks ?? {})) {
    const id = Number(key);
    if (!Number.isFinite(id)) continue;
    const samples: Detection[] = block.samples.map((p) => ({
      frame: p.frame,
      track: id,
      x: p.x,
      y: p.y,
      sigma: p.sigma,
      jitter: p.sigma,
      facing: p.facing === undefined ? 0 : (p.facing * Math.PI) / 180,
      pose: p.pose,
      pt: p.pose ? p.frame / (json.fps || 25) : undefined,
      clipped: false,
    }));
    if (!samples.length) continue;
    tracks.set(id, { id, samples,
                     height: Number.isFinite(block.height_m as number)
                       ? (block.height_m as number) : undefined,
                     posture: block.posture, focus: block.focus === true,
                     attention: Array.isArray(block.attention)
                       ? block.attention
                           .filter((a) => ["head", "body", "reach", "phone", "gesture"].includes(a.what) && a.to > a.from)
                           .map((a) => ({ from: +a.from, to: +a.to, what: a.what as "head" | "body" | "reach" | "phone" | "gesture",
                                          ...(a.in !== undefined ? { in: +a.in } : {}), ...(a.out !== undefined ? { out: +a.out } : {}),
                                          ...(a.arm === "left" || a.arm === "right" ? { arm: a.arm } : {}),
                                          ...(typeof a.torso === "number" ? { torso: a.torso } : {}),
                                          ...(typeof a.pitch === "number" ? { pitch: a.pitch } : {}),
                                          ...(typeof a.height === "number" ? { height: a.height } : {}),
                                          ...(a.at === "front" || a.at === "surface" ? { at: a.at } : {}) }))
                       : undefined });
  }

  const fps = json.fps || 25;
  for (const t of tracks.values()) markOutliers(t.samples, fps);

  return {
    name,
    fps,
    frameCount: json.frames ?? 0,
    duration: (json.frames ?? 0) / fps,
    tracks,
  };
}

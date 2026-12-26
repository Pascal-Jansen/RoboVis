/** C4 Flow Deviation: the distance between the walked line and a straight reference line. */
import { SITE } from "@/data/site";
import { loadAnnotations } from "@/data/scenes";

export type C4Params = {
  dNearM: number;
};

/** The robot counts as near within this distance, which starts a band. */
export const C4_DEFAULTS: C4Params = { dNearM: 3 };

/** A band ends when the person is farther from the robot than this. */
export const LEAVE_M = 8;

/** One point of a band: the walked position (x, y), its foot on the reference line (ux, uy), and the
 *  distance between them. */
export type Step = {
  t: number;
  x: number; y: number; ux: number; uy: number;
  deviation: number;
};

export type Ribbon = { steps: Step[]; peak: number; from: string };

export type Deviations = {
  scenes?: Record<string, {
    only?: boolean;
    baseline?: "heading" | "chord";
    robotBand?: boolean;
    people?: { person: number; from: number; why?: string }[];
  }>;
};

export async function loadDeviations(): Promise<Deviations> {
  try {
    return await loadAnnotations<Deviations>("deviations");
  } catch {
    return {};
  }
}

/** The reference direction is the mean walking direction over this time before the start. */
const INTENT_S = 1.5;

function velocityAt(samples: { frame: number; x: number; y: number }[], i: number, fps: number) {
  const a = samples[Math.max(0, i - Math.round(fps / 10))];
  const b = samples[Math.min(samples.length - 1, i + Math.round(fps / 10))];
  const dt = (b.frame - a.frame) / fps;
  return dt > 0 ? { vx: (b.x - a.x) / dt, vy: (b.y - a.y) / dt } : { vx: 0, vy: 0 };
}

function intent(samples: { frame: number; x: number; y: number }[], fps: number, start: number) {
  const t0 = samples[start].frame / fps;
  const first = samples.findIndex((q) => q.frame / fps >= t0 - INTENT_S);
  const a = first >= 0 && first < start ? first : Math.max(0, start - 1);
  const dt = (samples[start].frame - samples[a].frame) / fps;
  if (dt <= 0) return velocityAt(samples, start, fps);
  return { vx: (samples[start].x - samples[a].x) / dt, vy: (samples[start].y - samples[a].y) / dt };
}

/** The band of one track. `from` is the earliest start in seconds. With `chordBaseline`, the reference
 *  line runs to the last position of the track. */
export function ribbon(
  samples: { frame: number; x: number; y: number }[], fps: number,
  distance: (t: number, x: number, y: number) => number,
  enterM: number,
  from = 0,
  chordBaseline = false,
): Ribbon | null {
  let start = -1, end = -1;
  for (let i = 0; i < samples.length; i++) {
    const t = samples[i].frame / fps;
    if (t < from) continue;
    const d = distance(t, samples[i].x, samples[i].y);
    if (start < 0) { if (d <= enterM) { start = i; end = i; } continue; }
    if (d > LEAVE_M) break;
    end = i;
  }
  if (start < 0 || end <= start) return null;

  const steps: Step[] = [];
  const line = intent(samples, fps, start);
  const ox = samples[start].x, oy = samples[start].y;
  const speed = Math.hypot(line.vx, line.vy);
  if (speed < 0.15) return null;
  let ex = line.vx / speed, ey = line.vy / speed;
  if (chordBaseline) {
    const lastPt = samples[samples.length - 1];
    const chord = Math.hypot(lastPt.x - ox, lastPt.y - oy);
    if (chord < 0.5) return null;
    ex = (lastPt.x - ox) / chord; ey = (lastPt.y - oy) / chord;
  }
  let peak = 0;
  const last = chordBaseline ? samples.length - 1 : end;
  for (let i = start; i <= last; i++) {
    const t = samples[i].frame / fps;
    const rx = samples[i].x - ox, ry = samples[i].y - oy;
    const along = rx * ex + ry * ey;
    const ux = ox + ex * along, uy = oy + ey * along;
    const d = Math.abs(rx * -ey + ry * ex);
    steps.push({ t, x: samples[i].x, y: samples[i].y,
                 ux: Math.max(0, Math.min(SITE.length, ux)),
                 uy: Math.max(-SITE.wallY, Math.min(SITE.wallY, uy)),
                 deviation: d });
    if (i <= end && d > steps[peak].deviation) peak = steps.length - 1;
  }
  return { steps, peak, from: "the line each of them was already walking" };
}


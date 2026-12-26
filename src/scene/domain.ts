/** Measures shared by the concepts and the general layers: Hall's zones, the attention cone, and the
 *  closest approach of two moving agents. */
export type Actor = {
  x: number;
  y: number;
  heading: number;
  speed?: number;
};

export const PROXEMIC_ZONES = [
  { id: "intimate", label: "Intimate", radius: 0.45, colour: "#e8563f" },
  { id: "personal", label: "Personal", radius: 1.20, colour: "#f0a92e" },
  { id: "social", label: "Social", radius: 3.60, colour: "#9dc3e6" },
  { id: "public", label: "Public", radius: 7.60, colour: "#2f9fd0" },
] as const;

export const CONE_ANGLE_DEG = 30;
export const CONE_RANGE_M = 5;

export function attends(from: Actor, target: Actor,
                        angleDeg = CONE_ANGLE_DEG, rangeM = CONE_RANGE_M): boolean {
  const dx = target.x - from.x, dy = target.y - from.y;
  const range = Math.hypot(dx, dy);
  if (range > rangeM || range === 0) return false;
  let off = Math.atan2(dy, dx) - from.heading;
  off = Math.atan2(Math.sin(off), Math.cos(off));
  return Math.abs(off) <= (angleDeg / 2) * (Math.PI / 180);
}

export function conePoints(a: Actor, angleDeg = CONE_ANGLE_DEG, rangeM = CONE_RANGE_M):
    [[number, number], [number, number], [number, number]] {
  const half = (angleDeg / 2) * (Math.PI / 180);
  const at = (t: number): [number, number] =>
    [a.x + Math.cos(a.heading + t) * rangeM, a.y + Math.sin(a.heading + t) * rangeM];
  return [[a.x, a.y], at(+half), at(-half)];
}

export const FORECAST_HORIZON_S = 4;
export const FORECAST_NEAR_M = PROXEMIC_ZONES[1].radius;
export const FORECAST_HIT_M = PROXEMIC_ZONES[0].radius;

export type Forecast = {
  t: number;
  distance: number;
  verdict: "clear" | "near" | "contact";
};

export function forecast(a: Actor, b: Actor, horizonS = FORECAST_HORIZON_S): Forecast {
  const px = b.x - a.x, py = b.y - a.y;
  const vx = Math.cos(b.heading) * (b.speed ?? 0) - Math.cos(a.heading) * (a.speed ?? 0);
  const vy = Math.sin(b.heading) * (b.speed ?? 0) - Math.sin(a.heading) * (a.speed ?? 0);
  const vv = vx * vx + vy * vy;
  const t = vv === 0 ? 0 : Math.max(0, Math.min(horizonS, -(px * vx + py * vy) / vv));
  const distance = Math.hypot(px + vx * t, py + vy * t);
  return {
    t, distance,
    verdict: distance <= FORECAST_HIT_M ? "contact"
           : distance <= FORECAST_NEAR_M ? "near" : "clear",
  };
}

export function forecastReach(a: Actor, sigmaM: number,
                              horizonS = FORECAST_HORIZON_S): { length: number; halfWidth: number } {
  const length = (a.speed ?? 0) * horizonS;
  return { length, halfWidth: sigmaM + length * 0.15 };
}

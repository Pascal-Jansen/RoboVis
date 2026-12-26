/** The robot's path: waypoints with a time, a position on the floor, and a heading. */
export type Waypoint = { time: number; x: number; y: number; heading: number };

export type Route = { waypoints: Waypoint[] };

type RawRoute = { waypoints: { time: number; x: number; y: number; heading: number }[] };

/** Reads a route file. Headings are in degrees in the file and in radians in memory. */
export async function loadRoute(url: string): Promise<Route> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const raw = (await res.json()) as RawRoute;
  return {
    waypoints: raw.waypoints.map((w) => ({ ...w, heading: (w.heading * Math.PI) / 180 })),
  };
}

/** Pose of the robot at time `t`, interpolated between waypoints and held at both ends. */
export function robotAt(route: Route, t: number): { x: number; y: number; heading: number } | null {
  const w = route.waypoints;
  if (!w.length) return null;
  if (t <= w[0].time) return { ...w[0] };
  for (let i = 0; i < w.length - 1; i++) {
    if (t <= w[i + 1].time) {
      const span = w[i + 1].time - w[i].time;
      return lerp(w[i], w[i + 1], span > 0 ? (t - w[i].time) / span : 0);
    }
  }
  return { ...w[w.length - 1] };
}

function lerp(a: Waypoint, b: Waypoint, f: number) {
  let d = b.heading - a.heading;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return { x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f, heading: a.heading + d * f };
}

export function routePolyline(route: Route, samples = 240): { x: number; y: number }[] {
  const w = route.waypoints;
  if (!w.length) return [];
  const t0 = w[0].time, t1 = w[w.length - 1].time;
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= samples; i++) {
    const p = robotAt(route, t0 + ((t1 - t0) * i) / samples);
    if (p) out.push({ x: p.x, y: p.y });
  }
  return out;
}

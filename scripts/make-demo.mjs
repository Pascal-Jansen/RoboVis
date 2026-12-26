/** Writes the synthetic demo data to `public/`: site, cameras, two scenes, and all annotations.
 *
 *  Nothing in these scenes was recorded. People follow the key points below, and the robot follows
 *  a speed profile and a heading profile. The likelihoods for C6 are example values.
 *  Run: npm run make:demo */
import { deriveScene, robotAt } from "./lib/derive.mjs";
import { PUBLIC, write } from "./lib/files.mjs";

const FPS = 25;
const RAD = Math.PI / 180;
const round = (v, n = 3) => Number(v.toFixed(n));

/** Seeded random numbers, so that every run writes the same files. */
function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Value of a profile [[time, value], ...] at time t, eased between its points. */
function profile(points, t) {
  if (t <= points[0][0]) return points[0][1];
  for (let i = 0; i < points.length - 1; i++) {
    const [t0, v0] = points[i], [t1, v1] = points[i + 1];
    if (t <= t1) {
      const f = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * f * f * (3 - 2 * f);
    }
  }
  return points[points.length - 1][1];
}

/* ---------- site and cameras ------------------------------------------------------------ */

const SITE = {
  length: 40, width: 12, ceiling: 4,
  reference_lines: [
    { id: "center", label: "Center line", axis: "y", at: 0 },
    { id: "cross-1", label: "Cross line 1", axis: "x", at: 13 },
    { id: "cross-2", label: "Cross line 2", axis: "x", at: 27 },
  ],
};

/** `bearing` is counterclockwise from +x. The file format counts yaw clockwise from +y. */
const camera = (x, y, height_m, bearing, pitch_deg) => ({
  x, y, height_m, height_sigma_m: 0.02, yaw_deg: 90 - bearing, pitch_deg, roll_deg: 0,
  focal_px: 1000, lens: "pinhole", rms_m: 0.1,
});
const CAMERAS = {
  cam1: camera(4, 5.4, 2.6, -22, 9),
  cam2: camera(36, 5.4, 2.6, 202, 9),
  cam3: camera(36, -5.4, 2.6, 158, 9),
  cam4: camera(4, -5.4, 2.6, 22, 9),
};

/* ---------- robot ----------------------------------------------------------------------- */

/** Integrates a speed profile (m/s) and a heading profile (degrees) into waypoints. */
function drive({ from, speed, heading, duration }) {
  const waypoints = [], dt = 0.05;
  let [x, y] = from;
  for (let i = 0; i * dt <= duration + 1e-9; i++) {
    const t = i * dt, h = profile(heading, t);
    if (i % 4 === 0) {
      waypoints.push({ time: round(t, 2), x: round(x), y: round(y), heading: round(h, 2) });
    }
    const v = profile(speed, t);
    x += Math.cos(h * RAD) * v * dt;
    y += Math.sin(h * RAD) * v * dt;
  }
  return { waypoints };
}

/* ---------- people ---------------------------------------------------------------------- */

/** Position on a path of key points [time, x, y], with a cubic between them. */
function along(points, t) {
  let i = 0;
  while (i < points.length - 2 && t > points[i + 1][0]) i++;
  const [t0, x0, y0] = points[i], [t1, x1, y1] = points[i + 1];
  const slope = (k, axis) => {
    const a = points[Math.max(0, k - 1)], b = points[k], c = points[Math.min(points.length - 1, k + 1)];
    const before = b[0] > a[0] ? (b[axis] - a[axis]) / (b[0] - a[0]) : null;
    const after = c[0] > b[0] ? (c[axis] - b[axis]) / (c[0] - b[0]) : null;
    if (before === null) return after;
    if (after === null) return before;
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  const h = t1 - t0, f = Math.min(1, Math.max(0, (t - t0) / h)), f2 = f * f, f3 = f2 * f;
  const at = (p0, p1, m0, m1) =>
    (2 * f3 - 3 * f2 + 1) * p0 + (f3 - 2 * f2 + f) * h * m0 + (3 * f2 - 2 * f3) * p1 + (f3 - f2) * h * m1;
  return { x: at(x0, x1, slope(i, 1), slope(i + 1, 1)), y: at(y0, y1, slope(i, 2), slope(i + 1, 2)) };
}

/** Samples a person at the frame rate. `face` is the heading in degrees while they stand. */
function track(person, id, duration) {
  const next = random(1000 + id);
  const sway = Array.from({ length: 4 }, () => ({ a: 0.012 * next(), w: 0.5 + 1.6 * next(), p: 6.28 * next() }));
  const wobble = (t, k) => sway.slice(k, k + 2).reduce((s, q) => s + q.a * Math.sin(q.w * t + q.p), 0);
  const t0 = Math.max(0, person.path[0][0]), t1 = Math.min(duration, person.path[person.path.length - 1][0]);
  const samples = [];
  let facing = person.face ?? 0;
  for (let frame = Math.ceil(t0 * FPS); frame <= Math.floor(t1 * FPS) && frame < duration * FPS; frame++) {
    const t = frame / FPS, p = along(person.path, t), q = along(person.path, Math.min(t1, t + 0.04));
    const vx = (q.x - p.x) / 0.04, vy = (q.y - p.y) / 0.04;
    if (Math.hypot(vx, vy) > 0.25) facing = Math.atan2(vy, vx) / RAD;
    else if (person.face !== undefined) facing = person.face;
    const x = p.x + wobble(t, 0), y = p.y + wobble(t, 2);
    const range = Math.min(...Object.values(CAMERAS).map((c) => Math.hypot(c.x - x, c.y - y)));
    samples.push({ frame, x: round(x), y: round(y), sigma: round(0.06 + 0.008 * range), facing: round(facing, 1) });
  }
  return {
    height_m: person.height, ...(person.posture ? { posture: person.posture } : {}),
    focus: Boolean(person.focus), attention: person.attention ?? [], samples,
  };
}

/* ---------- the two scenes -------------------------------------------------------------- */

const look = (from, to) => ({ from, to, what: "head" });
const turn = (from, to) => ({ from, to, what: "body" });

const SCENES = [
  {
    id: "demo-hall", label: "Demo 1: robot in a hall",
    note: "Synthetic. A person evades, a group watches, a child touches the robot.",
    duration: 36, camera: "cam1",
    view: { position: [9.5, 10, 7], target: [17, -1, 0.6] },
    robot: {
      from: [5, -0.4], duration: 36,
      speed: [[0, 0.75], [23.2, 0.75], [24.4, 0], [30, 0], [31.2, 0.75], [36, 0.75]],
      heading: [[0, 0], [7, 0], [8.4, -20], [10.2, -20], [11.6, 0], [31.2, 0], [32.6, 24], [36, 24]],
    },
    people: {
      1: { height: 1.78, focus: true,
           path: [[0, 27, -0.5], [7.4, 17.8, -0.5], [9, 15.8, 0.1], [10.6, 13.8, 0.8], [12.4, 11.5, 0.9], [15.4, 7.8, 0.6], [22, -0.4, 0.4]],
           attention: [look(5.4, 10.4)] },
      2: { height: 1.71, path: [[0, 1, 2.0], [28, 40, 2.0]], attention: [look(8.0, 9.6)] },
      3: { height: 1.83, path: [[0, 0.8, 2.8], [28, 39.8, 2.8]] },
      4: { height: 1.74, focus: true, face: 62, path: [[0, 17.2, -2.7], [36, 17.2, -2.7]],
           attention: [turn(12.5, 22), look(12, 22.5)] },
      5: { height: 1.66, focus: true, face: 92, path: [[0, 18.2, -3.2], [36, 18.2, -3.2]],
           attention: [look(13, 22), { from: 16, to: 18.2, what: "reach", arm: "right", height: 0.9 }] },
      6: { height: 1.81, focus: true, face: 128, path: [[0, 19.2, -2.8], [36, 19.2, -2.8]],
           attention: [look(15.4, 16.8)] },
      7: { height: 1.69, focus: true,
           path: [[4, 40, -1.2], [16, 27.4, -1.0], [18.6, 24.6, -0.2], [20, 23.4, 0.3], [21.6, 22.6, 0.5], [31, 22.6, 0.5], [33, 20.6, 0.8], [36, 17, 0.8]], face: -120,
           attention: [look(17, 31), { from: 25.6, to: 29.6, what: "phone", arm: "right" }] },
      8: { height: 1.18, focus: true,
           path: [[4, 40, -1.9], [16, 27.6, -1.8], [19, 24.9, -1.9], [23.6, 22.4, -2.5], [25.2, 21.75, -2.0], [30.6, 21.75, -2.0], [33, 18.9, -1.6], [36, 15.6, -0.2]], face: 90,
           attention: [look(16.6, 31), turn(19.4, 25.2), turn(25.2, 30.4), { from: 26, to: 29, what: "reach", arm: "right", height: 0.75 }] },
      9: { height: 1.32, posture: "seated", path: [[0, 3, 4.2], [36, 38, 4.2]] },
      10: { height: 1.76, path: [[0, 38, 5.2], [28, 2, 5.2]] },
      11: { height: 1.70, path: [[10, 40, -4.9], [36, 6, -4.9]] },
    },
    // Behaviors that cannot be derived from the attention spans.
    coded: [[10, "distracted", 0, 28, "smartphone"], [3, "distracted", 0, 28, "headphones"]],
    groups: [["pair", [2, 3], 0, 28], ["trio", [4, 5, 6], 0, 36], ["family", [7, 8], 4, 36]],
    deviations: { people: [[1, 7.4], [8, 18.6]] },
    onsets: [[1, 8.2, "evade"], [4, 12.4, "turn"], [5, 13.1, "look"], [8, 24.9, "turn"]],
    alternatives: {
      person: 8,
      robot: { continue: 0.10, stop: 0.55, slow: 0.20, turn_left: 0.15 },
      people: {
        continue: { evading_right: 0.45, stopping: 0.35, passing: 0.20 },
        stop: { approaching: 0.50, stopping: 0.35, passing: 0.15 },
        slow: { stopping: 0.40, approaching: 0.35, evading_right: 0.25 },
        turn_left: { approaching: 0.40, stopping: 0.40, passing: 0.20 },
      },
    },
  },
  {
    id: "demo-blocked", label: "Demo 2: blocked robot",
    note: "Synthetic. A person blocks the robot, the robot stops and turns away.",
    duration: 24, camera: "cam3",
    view: { position: [15.5, -6.5, 4.6], target: [23, 0.5, 0.6] },
    robot: {
      from: [31, 0.9], duration: 24,
      speed: [[0, 0.7], [8.6, 0.7], [9.8, 0], [14, 0], [15.4, 0.7], [24, 0.7]],
      heading: [[0, 180], [13, 180], [15.4, 214], [18, 214], [20, 180], [24, 180]],
    },
    people: {
      1: { height: 1.80, focus: true, face: 0,
           path: [[0, 14, 2.6], [5, 19.8, 2.4], [7, 21.7, 1.5], [8, 22.4, 1.0], [17, 22.4, 1.0], [19, 20.6, 1.8], [24, 14.4, 2.4]],
           attention: [look(3.8, 17), turn(7.6, 17)] },
      2: { height: 1.67, focus: true, face: -40,
           path: [[0, 13.4, 3.4], [5, 19, 3.4], [7.4, 20.9, 3.0], [17.4, 20.9, 3.0], [19.4, 19.4, 2.9], [24, 13.6, 3.2]],
           attention: [look(5, 17.4), { from: 10, to: 13.4, what: "phone", arm: "right" }] },
      3: { height: 1.75, focus: true, path: [[2, 40, -1.6], [11, 28.4, -1.6], [13, 25.8, -2.4], [15.4, 22.7, -2.8], [24, 11.4, -2.8]],
           attention: [look(10.4, 14.6)] },
      4: { height: 1.72, path: [[0, 6, -4.6], [24, 36, -4.6]] },
      5: { height: 1.64, path: [[0, 5.6, -3.8], [24, 35.6, -3.8]], attention: [look(13, 14.4)] },
      6: { height: 1.85, path: [[0, 36, 4.9], [23, 6, 4.9]] },
    },
    coded: [[1, "blocking", 8, 16.6], [6, "distracted", 0, 23, "talking"]],
    groups: [["friends", [1, 2], 0, 24], ["pair", [4, 5], 0, 24]],
    deviations: { people: [[1, 5], [3, 10.6]] },
    onsets: [[2, 8.9, "look"], [3, 11.6, "evade"], [1, 17.2, "evade"]],
    alternatives: {
      person: 1,
      robot: { stop: 0.50, turn_left: 0.25, turn_right: 0.10, continue: 0.15 },
      people: {
        stop: { blocking: 0.55, stopping: 0.25, passing: 0.20 },
        turn_left: { passing: 0.45, blocking: 0.35, evading_right: 0.20 },
        turn_right: { passing: 0.50, blocking: 0.30, evading_left: 0.20 },
        continue: { evading_left: 0.50, stopping: 0.30, blocking: 0.20 },
      },
    },
  },
];

/* ---------- events for the timeline ------------------------------------------------------ */

/** Hall's zones in meters, measured here from the center of the robot. */
const ZONES = [["intimate", 0.45], ["personal", 1.2], ["social", 3.6]];

/** Zone entries, passings, and looks, computed from the tracks. */
function eventsOf(scene, people, route) {
  const events = [];
  const add = (category, subtype, who, start, end, note) => events.push({
    id: `${scene.id}-${events.length + 1}`, category, subtype, track: who,
    start: round(start, 2), end: round(end, 2), note, state: "accepted", cameras: [scene.camera],
  });
  for (const [key, person] of Object.entries(people.tracks)) {
    const id = Number(key);
    const range = person.samples.map((s) => {
      const r = robotAt(route, s.frame / FPS);
      return { t: s.frame / FPS, d: Math.hypot(s.x - r.x, s.y - r.y), s, r };
    });
    let zone = null, since = 0;
    for (const q of [...range, { t: scene.duration, d: Infinity }]) {
      const now = person.focus ? ZONES.find(([, radius]) => q.d <= radius)?.[0] ?? null : null;
      if (now === zone) continue;
      if (zone && q.t - since > 0.5) add("proxemics", zone, id, since, q.t, "");
      zone = now; since = q.t;
    }
    const nearest = range.reduce((a, b) => (b.d < a.d ? b : a));
    const first = person.samples[0], last = person.samples[person.samples.length - 1];
    if (nearest.d < 3.6 && Math.hypot(last.x - first.x, last.y - first.y) > 10) {
      const w = route.waypoints.reduce((a, b) => (Math.abs(b.time - nearest.t) < Math.abs(a.time - nearest.t) ? b : a));
      const side = Math.sin(Math.atan2(nearest.s.y - nearest.r.y, nearest.s.x - nearest.r.x) - w.heading * RAD);
      add("passing", side > 0 ? "left" : "right", id, nearest.t, nearest.t, `${nearest.d.toFixed(1)} m`);
    }
    for (const a of person.attention) if (a.what === "head") add("gaze", "at", id, a.from, a.to, "");
  }
  return events.sort((a, b) => a.start - b.start);
}

/* ---------- write everything -------------------------------------------------------------- */

write("site.json", SITE);
write("cameras.json", CAMERAS);

const rows = (record, key) => Object.entries(record).map(([name, p]) => ({ [key]: name, p }));
const index = [], attention = { noticed: [], reactions: [] }, behaviors = [], groups = [];
const deviations = {}, onsets = {}, actions = [], alternatives = [];

for (const scene of SCENES) {
  const route = drive(scene.robot);
  const people = {
    fps: FPS, frames: scene.duration * FPS,
    tracks: Object.fromEntries(Object.entries(scene.people)
      .map(([id, p]) => [id, track(p, Number(id), scene.duration)])),
  };
  write(`scenes/${scene.id}/people.json`, people);
  write(`scenes/${scene.id}/route.json`, route);
  write(`scenes/${scene.id}/events.json`, eventsOf(scene, people, route));
  index.push({
    id: scene.id, label: scene.label, note: scene.note, camera: scene.camera, robot: "generic", view: scene.view,
    people: `${scene.id}/people.json`, route: `${scene.id}/route.json`, events: `${scene.id}/events.json`,
    cams: Object.fromEntries(Object.keys(CAMERAS).map((c) => [c, `${scene.id}/${c}.mp4`])),
  });

  const derived = deriveScene(scene.id, people, route);
  attention.noticed.push(...derived.noticed);
  attention.reactions.push(...derived.reactions);
  actions.push(...derived.actions);
  behaviors.push(...derived.behaviors, ...scene.coded.map(
    ([person_id, event_type, t_start, t_end, subtype]) => ({
      scene_id: scene.id, person_id, event_type, ...(subtype ? { subtype } : {}),
      t_start, t_end, confidence: 1, source: "coded" })));
  for (const [group_id, person_ids, t_start, t_end] of scene.groups) {
    groups.push({ scene_id: scene.id, group_id, person_ids, t_start, t_end, confidence: 0.9 });
  }
  deviations[scene.id] = { only: true, people: scene.deviations.people.map(([person, from]) => ({ person, from })) };
  onsets[scene.id] = { only: true, people: scene.onsets.map(([person, at, kind]) => ({ person, at, kind })) };
  alternatives.push({
    scene_id: scene.id, person: scene.alternatives.person,
    robot: rows(scene.alternatives.robot, "action"),
    people: Object.fromEntries(Object.entries(scene.alternatives.people)
      .map(([action, replies]) => [action, rows(replies, "reaction")])),
  });
}

write("scenes/index.json", index);
write("scenes/annotations/perception.json", {
  footprint_radius_m: 0.22,
  robots: { generic: { sensors: [
    { id: "front", type: "scanner2d", height_m: 0.7, fov_deg: 270, yaw_deg: 0, range_m: 8 },
    { id: "rear", type: "scanner2d", height_m: 0.7, fov_deg: 270, yaw_deg: 180, range_m: 8 },
  ] } },
});
write("scenes/annotations/attention.json", attention);
write("scenes/annotations/behaviors.json", { intervals: behaviors });
write("scenes/annotations/groups.json", { groups });
write("scenes/annotations/deviations.json", { scenes: deviations });
write("scenes/annotations/onsets.json", { scenes: onsets });
write("scenes/annotations/robot-actions.json", { actions });
write("scenes/annotations/alternatives.json", {
  default: {
    robot: rows({ continue: 0.55, slow: 0.20, stop: 0.10, turn_left: 0.08, turn_right: 0.07 }, "action"),
    people: {
      continue: rows({ passing: 0.55, evading_left: 0.20, evading_right: 0.15, stopping: 0.10 }, "reaction"),
      slow: rows({ passing: 0.60, stopping: 0.20, approaching: 0.20 }, "reaction"),
      stop: rows({ passing: 0.55, approaching: 0.25, stopping: 0.20 }, "reaction"),
      turn_left: rows({ passing: 0.60, evading_right: 0.25, stopping: 0.15 }, "reaction"),
      turn_right: rows({ passing: 0.60, evading_left: 0.25, stopping: 0.15 }, "reaction"),
    },
  },
  scenes: alternatives,
});
console.log(`${SCENES.length} scenes written to ${PUBLIC}`);

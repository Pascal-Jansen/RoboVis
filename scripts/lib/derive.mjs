/** Derives annotations for C1, C2, C5, and C6 from attention spans, tracks, and the robot path.
 *
 *  The rules and thresholds are those of the paper (appendix, table of rules and thresholds).
 *  Blocking and distraction cannot be derived. Code them by hand in `behaviors.json`. */

/** Distances in meters, speeds in m/s, times in seconds. */
export const RULES = {
  touch: 1.3,            // a reach that comes this close to the center of the robot is a touch
  still: 0.3,            // a slower median speed counts as standing
  steady: 2.0,           // a look held this long is observing, a shorter one is noticing
  approachEnd: 1.5,      // a change of course ends this close to the robot
  approachGain: 1.0,     // and came at least this much closer
  reactionRange: 4.0,    // a robot action counts as a reaction to the nearest person within this range
  minPiece: 0.3,         // shorter remains of a span are dropped
  turnRate: 12,          // degrees per second
  turnMin: 0.5,
  stopSpeed: 0.06,
  slowFraction: 0.45,    // relative to the median speed of the robot while it moves
  stopMin: 0.8,
  bridge: 0.4,           // gaps shorter than this do not split an action
};

const STAGE = {
  noticing: 1, observing: 2, stopping_to_watch: 3, pointing: 4, taking_pictures: 4,
  changing_course: 5, blocking: 6, touching: 7,
};

const round = (v) => Math.round(v * 100) / 100;
const median = (values) => {
  const s = [...values].sort((a, b) => a - b);
  return s.length ? s[Math.floor(s.length / 2)] : 0;
};

/** Pose of the robot at time t, held at both ends of the route. Headings are in degrees. */
export function robotAt(route, t) {
  const w = route.waypoints;
  if (t <= w[0].time) return w[0];
  for (let i = 0; i < w.length - 1; i++) {
    if (t > w[i + 1].time) continue;
    const span = w[i + 1].time - w[i].time;
    const f = span > 0 ? (t - w[i].time) / span : 0;
    const turn = ((w[i + 1].heading - w[i].heading + 540) % 360) - 180;
    return {
      time: t, x: w[i].x + (w[i + 1].x - w[i].x) * f, y: w[i].y + (w[i + 1].y - w[i].y) * f,
      heading: w[i].heading + turn * f,
    };
  }
  return w[w.length - 1];
}

/* ---------- robot actions ----------------------------------------------------------------- */

function runs(flags, times, minimum) {
  const spans = [];
  let start = null;
  flags.forEach((on, i) => {
    if (on && start === null) start = i;
    if ((!on || i === flags.length - 1) && start !== null) {
      const span = [times[start], times[on ? i : i - 1]];
      const last = spans[spans.length - 1];
      if (last && span[0] - last[1] <= RULES.bridge) last[1] = span[1];
      else spans.push(span);
      start = null;
    }
  });
  return spans.filter(([a, b]) => b - a >= minimum);
}

/** Turns, stops, and slowdowns of the robot, read from its path at 10 Hz. */
export function robotActions(route) {
  const w = route.waypoints, t0 = w[0].time, t1 = w[w.length - 1].time;
  const times = Array.from({ length: Math.round((t1 - t0) * 10) + 1 }, (_, i) => t0 + i / 10);
  const poses = times.map((t) => robotAt(route, t));
  const speed = [], rate = [];
  times.forEach((_, i) => {
    const a = Math.max(0, i - 1), b = Math.min(times.length - 1, i + 1), dt = times[b] - times[a];
    speed.push(Math.hypot(poses[b].x - poses[a].x, poses[b].y - poses[a].y) / dt);
    rate.push((((poses[b].heading - poses[a].heading + 540) % 360) - 180) / dt);
  });
  const stopped = speed.map((v) => v < RULES.stopSpeed);
  const typical = median(speed.filter((_, i) => !stopped[i]));
  const slow = speed.map((v, i) => !stopped[i] && v < typical * RULES.slowFraction);
  const found = [
    ["turn_left", rate.map((r) => r > RULES.turnRate), RULES.turnMin],
    ["turn_right", rate.map((r) => r < -RULES.turnRate), RULES.turnMin],
    ["stop", stopped, RULES.stopMin],
    ["slow", slow, RULES.stopMin],
  ];
  return found
    .flatMap(([action_type, flags, minimum]) => runs(flags, times, minimum)
      .map(([a, b]) => ({ action_type, t_start: round(a), t_end: round(b) })))
    .sort((a, b) => a.t_start - b.t_start);
}

/* ---------- people ------------------------------------------------------------------------- */

/** The behavior that one attention span stands for. The first rule that fits decides. */
export function behaviorOf(span, { speed, ranges }) {
  const nearest = ranges.length ? Math.min(...ranges) : Infinity;
  if (span.what === "reach") {
    if (span.at === "front") return "observing";
    return nearest <= RULES.touch ? "touching" : "pointing";
  }
  if (span.what === "phone") return "taking_pictures";
  if (speed < RULES.still) return "stopping_to_watch";
  if (span.what === "body" && ranges.length > 2
      && ranges[ranges.length - 1] <= RULES.approachEnd && ranges[0] - nearest >= RULES.approachGain) {
    return "changing_course";
  }
  if (span.what === "gesture") return "observing";
  return span.to - span.from >= RULES.steady ? "observing" : "noticing";
}

function subtract(span, cuts) {
  let pieces = [span];
  for (const [c0, c1] of cuts) {
    pieces = pieces.flatMap(([a, b]) => (c1 <= a || c0 >= b ? [[a, b]] : [[a, c0], [c1, b]]));
  }
  return pieces.filter(([a, b]) => b - a >= RULES.minPiece);
}

function merge(spans) {
  const out = [];
  for (const [a, b] of [...spans].sort((p, q) => p[0] - q[0])) {
    const last = out[out.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

function samplesIn(track, fps, from, to) {
  return track.samples.filter((s) => s.frame / fps >= from && s.frame / fps <= to);
}

/** Behaviors of one person. A look is cut where a stronger behavior of the same person runs. */
export function behaviorsOf(track, fps, route) {
  const read = (track.attention ?? []).map((span) => {
    const s = samplesIn(track, fps, span.from, span.to);
    const speed = median(s.slice(1).map((p, i) =>
      (Math.hypot(p.x - s[i].x, p.y - s[i].y) * fps) / (p.frame - s[i].frame)));
    const ranges = s.map((p) => {
      const r = robotAt(route, p.frame / fps);
      return Math.hypot(p.x - r.x, p.y - r.y);
    });
    return { span, type: behaviorOf(span, { speed, ranges }) };
  });
  const byType = new Map();
  for (const { span, type } of read) {
    const stronger = read
      .filter((o) => span.what === "head" && o.span.what !== "head" && STAGE[o.type] > STAGE[type])
      .map((o) => [o.span.from, o.span.to]);
    byType.set(type, [...(byType.get(type) ?? []), ...subtract([span.from, span.to], stronger)]);
  }
  return [...byType].flatMap(([event_type, spans]) =>
    merge(spans).map(([a, b]) => ({ event_type, t_start: round(a), t_end: round(b) })));
}

/* ---------- one scene ------------------------------------------------------------------------ */

/** All derived rows of a scene. `people` and `route` are the parsed scene files. */
export function deriveScene(scene_id, people, route) {
  const noticed = [], behaviors = [], reactions = [];
  const tracks = Object.entries(people.tracks).map(([id, track]) => [Number(id), track]);
  for (const [person_id, track] of tracks) {
    for (const [a, b] of merge((track.attention ?? []).map((s) => [s.from, s.to]))) {
      noticed.push({ scene_id, person_id, t_start: round(a), t_end: round(b), confidence: 1 });
    }
    for (const row of behaviorsOf(track, people.fps, route)) {
      behaviors.push({ scene_id, person_id, ...row, confidence: 1, source: "derived" });
    }
  }
  const actions = robotActions(route).map((action) => {
    let nearest = null;
    for (const [person_id, track] of tracks) {
      for (const p of samplesIn(track, people.fps, action.t_start, action.t_end)) {
        const r = robotAt(route, p.frame / people.fps), d = Math.hypot(p.x - r.x, p.y - r.y);
        if (!nearest || d < nearest.d) nearest = { person_id, d };
      }
    }
    const person_id = nearest && nearest.d <= RULES.reactionRange ? nearest.person_id : null;
    if (person_id !== null) reactions.push({ scene_id, person_id, ...action, confidence: 0.6 });
    return { run_id: scene_id, ...action, person_id, confidence: 0.8 };
  });
  return { noticed, behaviors, reactions, actions };
}

/** Checks the scene files in `public/`: names, types, ranges, and references between files.
 *
 *  Exits with an error if a scene cannot be shown as described.
 *  Run: npm run validate */
import { exists, read } from "./lib/files.mjs";

const BEHAVIORS = ["noticing", "observing", "stopping_to_watch", "pointing", "taking_pictures",
                   "changing_course", "blocking", "touching", "distracted"];
const ACTIONS = ["turn_left", "turn_right", "stop", "slow", "replan", "approach"];
const REACTIONS = ["passing", "evading_left", "evading_right", "stopping", "turning_back",
                   "approaching", "blocking", "touching"];
const ATTENTION = ["head", "body", "reach", "phone", "gesture"];
const ONSETS = ["evade", "turn", "look"];

const errors = [], warnings = [];
const check = (ok, message) => { if (!ok) errors.push(message); return ok; };
const number = (...values) => values.every(Number.isFinite);

const site = read("site.json");
check(number(site.length, site.width, site.ceiling), "site.json: length, width, and ceiling must be numbers");
const cameras = read("cameras.json");
for (const id of ["cam1", "cam2", "cam3", "cam4"]) {
  const c = cameras[id];
  check(c && number(c.x, c.y, c.height_m, c.yaw_deg, c.pitch_deg, c.roll_deg, c.focal_px),
        `cameras.json: ${id} is missing or incomplete`);
}

const people = new Map(), duration = new Map();
const scenes = read("scenes/index.json");
check(new Set(scenes.map((s) => s.id)).size === scenes.length, "scenes/index.json: scene ids must be unique");
for (const scene of scenes) {
  const at = `scene ${scene.id}`;
  check(scene.id && scene.label && scene.camera && scene.robot, `${at}: id, label, camera, and robot are required`);
  for (const key of ["people", "detections", "route", "events", "calibration"]) {
    if (scene[key] && !/^https?:/.test(scene[key])) {
      check(exists(`scenes/${scene[key]}`), `${at}: ${scene[key]} does not exist`);
    }
  }
  for (const [cam, path] of Object.entries(scene.cams ?? {})) {
    if (!/^https?:/.test(path) && !exists(`scenes/${path}`)) warnings.push(`${at}: no video for ${cam}`);
  }
  if (scene.people && exists(`scenes/${scene.people}`)) {
    const file = read(`scenes/${scene.people}`);
    check(number(file.fps, file.frames), `${at}: people file needs fps and frames`);
    duration.set(scene.id, file.frames / file.fps);
    people.set(scene.id, new Set(Object.keys(file.tracks).map(Number)));
    for (const [id, track] of Object.entries(file.tracks)) {
      const who = `${at}, person ${id}`;
      check(Number.isInteger(Number(id)), `${who}: person ids must be integers`);
      let last = -1;
      for (const s of track.samples) {
        if (!check(number(s.frame, s.x, s.y, s.sigma), `${who}: a sample needs frame, x, y, and sigma`)) break;
        if (!check(s.frame > last, `${who}: frames must increase`)) break;
        last = s.frame;
      }
      const outside = track.samples.filter((s) =>
        s.x < -0.5 || s.x > site.length + 0.5 || Math.abs(s.y) > site.width / 2 + 0.5);
      if (outside.length) warnings.push(`${who}: ${outside.length} samples lie outside the site`);
      for (const a of track.attention ?? []) {
        check(ATTENTION.includes(a.what) && a.to > a.from, `${who}: invalid attention span`);
      }
    }
  }
  if (scene.route && exists(`scenes/${scene.route}`)) {
    const w = read(`scenes/${scene.route}`).waypoints;
    check(w.length > 1 && w.every((p) => number(p.time, p.x, p.y, p.heading)), `${at}: incomplete route`);
    check(w.every((p, i) => i === 0 || p.time > w[i - 1].time), `${at}: route times must increase`);
  }
}

const note = (name) => (exists(`scenes/annotations/${name}.json`) ? read(`scenes/annotations/${name}.json`) : {});
/** A row must name a scene of the index, a person in it, and a time span inside it. */
function row(file, scene, persons, from, to) {
  if (!check(scenes.some((s) => s.id === scene), `${file}: unknown scene ${scene}`)) return;
  for (const p of persons) {
    check(p === null || !people.has(scene) || people.get(scene).has(p), `${file}: scene ${scene} has no person ${p}`);
  }
  check(number(from, to) && to >= from && from <= (duration.get(scene) ?? Infinity),
        `${file}: invalid time span ${from} to ${to} in ${scene}`);
}

const { noticed = [], reactions = [] } = note("attention");
for (const r of [...noticed, ...reactions]) row("attention", r.scene_id, [r.person_id], r.t_start, r.t_end);
for (const r of note("behaviors").intervals ?? []) {
  row("behaviors", r.scene_id, [r.person_id], r.t_start, r.t_end);
  check(BEHAVIORS.includes(r.event_type), `behaviors: unknown type ${r.event_type}`);
}
for (const r of note("groups").groups ?? []) row("groups", r.scene_id, r.person_ids, r.t_start, r.t_end);
for (const r of note("robot-actions").actions ?? []) {
  row("robot-actions", r.run_id, [r.person_id], r.t_start, r.t_end);
  check(ACTIONS.includes(r.action_type), `robot-actions: unknown type ${r.action_type}`);
}
for (const [id, s] of Object.entries(note("deviations").scenes ?? {})) {
  for (const p of s.people ?? []) row("deviations", id, [p.person], p.from, p.from);
}
for (const [id, s] of Object.entries(note("onsets").scenes ?? {})) {
  for (const p of s.people ?? []) {
    row("onsets", id, [p.person], p.at, p.at);
    check(ONSETS.includes(p.kind), `onsets: unknown kind ${p.kind}`);
  }
}
const alternatives = note("alternatives");
for (const a of [alternatives.default, ...(alternatives.scenes ?? [])].filter(Boolean)) {
  const at = `alternatives, ${a.scene_id ?? "default"}`;
  const sum = (list) => Math.abs(list.reduce((t, r) => t + r.p, 0) - 1) < 0.01;
  check(sum(a.robot), `${at}: the likelihoods of the robot actions must add up to 1`);
  check(a.robot.every((r) => r.action === "continue" || ACTIONS.includes(r.action)), `${at}: unknown robot action`);
  for (const [action, list] of Object.entries(a.people)) {
    check(sum(list), `${at}: the likelihoods after ${action} must add up to 1`);
    check(list.every((r) => REACTIONS.includes(r.reaction)), `${at}: unknown reaction after ${action}`);
  }
}

for (const w of warnings) console.warn(`warning: ${w}`);
for (const e of errors) console.error(`error: ${e}`);
console.log(`${scenes.length} scenes, ${errors.length} errors, ${warnings.length} warnings`);
process.exit(errors.length ? 1 : 0);

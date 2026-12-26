import { describe, expect, test } from "vitest";
// @ts-expect-error The scripts are plain JavaScript.
import { behaviorOf, deriveScene, robotActions } from "../scripts/lib/derive.mjs";
// @ts-expect-error The scripts are plain JavaScript.
import { read } from "../scripts/lib/files.mjs";

const span = (what: string, from: number, to: number) => ({ what, from, to });

describe("behaviors toward the robot", () => {
  const walking = { speed: 1.2, ranges: [5, 4, 3] };

  test.each([
    ["reach within 1.3 m", span("reach", 0, 2), { speed: 0, ranges: [2, 1.2] }, "touching"],
    ["reach from a distance", span("reach", 0, 2), { speed: 0, ranges: [4, 3] }, "pointing"],
    ["phone", span("phone", 0, 2), walking, "taking_pictures"],
    ["look while standing", span("head", 0, 2), { speed: 0.1, ranges: [4, 4] }, "stopping_to_watch"],
    ["short look while walking", span("head", 0, 1.5), walking, "noticing"],
    ["long look while walking", span("head", 0, 2.5), walking, "observing"],
    ["turn that ends at the robot", span("body", 0, 3), { speed: 0.9, ranges: [4, 2.5, 1.4] }, "changing_course"],
  ])("%s", (_, s, motion, expected) => {
    expect(behaviorOf(s, motion)).toBe(expected);
  });
});

test("robot actions are read from the route", () => {
  const waypoints = [];
  let x = 0, y = 0;
  for (let i = 0; i <= 120; i++) {
    const t = i / 10, heading = Math.min(60, Math.max(0, (t - 3) * 20)), v = t > 9 ? 0 : 0.7;
    waypoints.push({ time: t, x, y, heading });
    x += Math.cos((heading * Math.PI) / 180) * v * 0.1;
    y += Math.sin((heading * Math.PI) / 180) * v * 0.1;
  }
  const actions = robotActions({ waypoints });
  expect(actions.map((a: { action_type: string }) => a.action_type)).toEqual(["turn_left", "stop"]);
  expect(actions[0].t_start).toBeCloseTo(3, 0);
  expect(actions[0].t_end).toBeCloseTo(6, 0);
});

test("the demo annotations match the rules", () => {
  for (const scene of read("scenes/index.json")) {
    const derived = deriveScene(scene.id, read(`scenes/${scene.people}`), read(`scenes/${scene.route}`));
    const stored = read("scenes/annotations/behaviors.json").intervals
      .filter((r: { scene_id: string; source: string }) => r.scene_id === scene.id && r.source === "derived");
    expect(stored).toEqual(derived.behaviors);
  }
});

import { describe, expect, test } from "vitest";
import { FALLBACK, perceivable } from "@/concepts/c1";
import { attentionStageAt, type Interval } from "@/concepts/c2";
import { area, arrangement, clipConvex, disc, offset } from "@/concepts/c3";
import { ribbon } from "@/concepts/c4";
import { repliesFor, robotGhost, type Alternatives } from "@/concepts/c6";
import type { Detection } from "@/data/detections";

const person = (track: number, x: number, y: number): Detection =>
  ({ frame: 0, track, x, y, sigma: 0.1, jitter: 0.1, facing: 0, clipped: false });

describe("C1 Awareness Asymmetry", () => {
  const robot = { x: 10, y: 0, heading: 0 };

  test("a person in range is perceivable, a person beyond the range is not", () => {
    const [near, far] = perceivable([person(1, 14, 0), person(2, 25, 1)], robot, FALLBACK);
    expect(near.perceivable).toBe(true);
    expect(far.perceivable).toBe(false);
  });

  test("a person behind another person is occluded", () => {
    const people = [person(1, 13, 0), person(2, 16, 0)];
    expect(perceivable(people, robot, FALLBACK)[1].perceivable).toBe(false);
    expect(perceivable(people, robot, { ...FALLBACK, occlusion_by_bodies: false })[1].perceivable).toBe(true);
  });
});

test("C2 takes the highest running stage", () => {
  const rows: Interval[] = [
    { scene_id: "s", person_id: 1, event_type: "observing", t_start: 0, t_end: 10 },
    { scene_id: "s", person_id: 1, event_type: "touching", t_start: 4, t_end: 6 },
  ];
  expect(attentionStageAt(rows, 2, 1).stage).toBe(2);
  expect(attentionStageAt(rows, 5, 1).stage).toBe(7);
  expect(attentionStageAt(rows, 11, 1).stage).toBe(0);
});

describe("C3 Space Intrusion", () => {
  test("the zone extends 1.2 m from the outline", () => {
    const square: [number, number][] = [[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5], [-0.5, 0.5]];
    const reach = Math.max(...offset(square, 1.2).map(([x]) => x));
    expect(reach).toBeCloseTo(1.7, 5);
  });

  test("two circles overlap in a lens", () => {
    const overlap = area(clipConvex(disc(0, 0, 1, 256), disc(1, 0, 1, 256)));
    expect(overlap).toBeCloseTo((2 * Math.PI) / 3 - Math.sqrt(3) / 2, 2);
  });

  test("two people who face each other stand vis-a-vis", () => {
    const pair = [{ x: 0, y: 0, facing: 0 }, { x: 1, y: 0, facing: Math.PI }];
    expect(arrangement(pair, null).kind).toBe("vis-a-vis");
    expect(arrangement([pair[0], { x: 0, y: 1, facing: 0 }], null).kind).toBe("side-by-side");
  });
});

test("C4 measures the distance to the straight reference line", () => {
  // Walks along x at 1 m/s and moves 1 m to the side between 3 s and 4 s.
  const samples = Array.from({ length: 200 }, (_, frame) => {
    const t = frame / 25;
    return { frame, x: t, y: Math.min(1, Math.max(0, t - 3)) };
  });
  const band = ribbon(samples, 25, () => 1, 3, 2)!;
  expect(band.steps[band.peak].deviation).toBeCloseTo(1, 2);
});

describe("C6 What-If Replay", () => {
  const limits = { maxSpeed: 0.8, maxTurnRad: 0.5, decel: 0.8 };

  test("a stopping robot covers less distance than one that carries on", () => {
    const end = (branch: "stop" | "continue") =>
      robotGhost({ x: 0, y: 0, heading: 0 }, 0.8, branch, 3, limits, 0.5).at(-1)!.x;
    expect(end("stop")).toBeLessThan(0.6);
    expect(end("continue")).toBeCloseTo(2.4, 0);
  });

  test("the likelihoods still add up to 1 when an evasion is implausible", () => {
    const alt: Alternatives = {
      robot: [{ action: "continue", p: 1 }],
      people: { continue: [{ reaction: "evading_left", p: 0.6 }, { reaction: "passing", p: 0.4 }] },
    };
    const replies = repliesFor(alt, undefined, "continue", null, false);
    expect(replies.map((r) => r.reaction)).toEqual(["passing"]);
    expect(replies.reduce((sum, r) => sum + r.p, 0)).toBeCloseTo(1, 6);
  });
});

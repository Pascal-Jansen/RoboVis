import { expect, test } from "vitest";
import { makeProjector, opticalAxis, FRAME_H, FRAME_W } from "@/data/detections";

const camera = {
  x: 0, y: 0, height_m: 2.5, yaw_deg: 90, pitch_deg: 20, roll_deg: 0,
  focal_px: 1000, lens: "pinhole" as const,
};

test("yaw counts clockwise from +y, and a positive pitch looks down", () => {
  const axis = opticalAxis(camera);
  expect(axis.x).toBeCloseTo(Math.cos((20 * Math.PI) / 180), 6);
  expect(axis.y).toBeCloseTo(0, 6);
  expect(axis.z).toBeLessThan(0);
});

test("the image center projects to the point where the optical axis meets the floor", () => {
  const p = makeProjector(camera)(FRAME_W / 2, FRAME_H / 2)!;
  expect(p.x).toBeCloseTo(2.5 / Math.tan((20 * Math.PI) / 180), 3);
  expect(p.y).toBeCloseTo(0, 6);
});

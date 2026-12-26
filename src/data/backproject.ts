/** Maps a point in the scene back to the image of a camera. */
import { FRAME_W } from "./detections";

const FRAME_H = 1080;

export type Cal = {
  x: number; y: number; height_m: number;
  yaw_deg: number; pitch_deg: number; roll_deg: number;
  focal_px: number; lens: string; k1?: number; k2?: number;
};

export type Pixel = { px: number; py: number; front: boolean };

export function makeBackProjector(cal: Cal) {
  const d2r = Math.PI / 180;
  const yaw = cal.yaw_deg * d2r, pitch = cal.pitch_deg * d2r, roll = cal.roll_deg * d2r;
  const cy = Math.cos(yaw), sy = Math.sin(yaw);
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const cr = Math.cos(roll), sr = Math.sin(roll);

  const Rz = [[cy, -sy, 0], [sy, cy, 0], [0, 0, 1]];
  const Rx = [[1, 0, 0], [0, cp, -sp], [0, sp, cp]];
  const Ry = [[cr, 0, sr], [0, 1, 0], [-sr, 0, cr]];
  const mul = (A: number[][], B: number[][]) =>
    A.map((r) => B[0].map((_, j) => r.reduce((s, v, k) => s + v * B[k][j], 0)));
  const R = mul(Ry, mul(Rx, Rz));

  const fisheye = cal.lens.startsWith("fisheye");
  const k1 = cal.k1 ?? 0, k2 = cal.k2 ?? 0;

  return (x: number, y: number, z = 0): Pixel => {
    const d: [number, number, number] = [x - cal.x, y - cal.y, z - cal.height_m];
    const c: [number, number, number] = [
      d[0] * R[0][0] + d[1] * R[0][1] + d[2] * R[0][2],
      d[0] * R[1][0] + d[1] * R[1][1] + d[2] * R[1][2],
      d[0] * R[2][0] + d[1] * R[2][1] + d[2] * R[2][2],
    ];
    const fwd = c[1];
    const front = fwd > 1e-6;
    let u: number, v: number;
    if (fisheye) {
      const n = Math.hypot(c[0], c[1], c[2]) || 1;
      const theta = Math.acos(Math.min(1, Math.max(-1, fwd / n)));
      const r = cal.focal_px * (theta + k1 * theta ** 3 + k2 * theta ** 5);
      const planar = Math.hypot(c[0], c[2]);
      const s = planar > 1e-12 ? r / planar : 0;
      u = c[0] * s; v = -c[2] * s;
    } else {
      const f = front ? fwd : 1;
      let xu = c[0] / f, yu = -c[2] / f;
      if (k1 || k2) {
        const r2 = xu * xu + yu * yu;
        const d = 1 + k1 * r2 + k2 * r2 * r2;
        xu *= d; yu *= d;
      }
      u = cal.focal_px * xu; v = cal.focal_px * yu;
    }
    return { px: u + FRAME_W / 2, py: v + FRAME_H / 2, front };
  };
}

/** Floor map of the camera with the lowest position error at each spot. */
import * as THREE from "three";
import { makeBackProjector } from "@/data/backproject";
import { SITE, CAMERA_META, type CameraId, type CameraCalibration } from "@/data/site";
import { FRAME_W } from "@/data/detections";

const FRAME_H = 1080;

const SIGMA_PX = 4;

const NX = 216, NY = 62;

const WORST_M = 2.5;

export type Coverage = {
  owner: Int8Array;
  best: Float32Array;
  seen: Uint8Array;
  nx: number; ny: number;
};

function sigmaAt(range: number, cal: CameraCalibration): number {
  const perPixel = (range * range) / (cal.focal_px * cal.height_m);
  return Math.hypot(perPixel * SIGMA_PX, cal.rms_m ?? 0.2,
                    range * ((cal as { pos_frac_sigma?: number }).pos_frac_sigma ?? 0));
}

export function computeCoverage(
  calibration: Record<CameraId, CameraCalibration>,
  cams: CameraId[],
): Coverage {
  const owner = new Int8Array(NX * NY).fill(-1);
  const best = new Float32Array(NX * NY).fill(Infinity);
  const seen = new Uint8Array(NX * NY);
  const back = cams.map((c) => ({ c, cal: calibration[c], f: makeBackProjector(calibration[c]) }));

  for (let iy = 0; iy < NY; iy++) {
    const y = -SITE.wallY + ((iy + 0.5) / NY) * 2 * SITE.wallY;
    for (let ix = 0; ix < NX; ix++) {
      const x = ((ix + 0.5) / NX) * SITE.length;
      const at = iy * NX + ix;
      for (let k = 0; k < back.length; k++) {
        const { cal, f } = back[k];
        const q = f(x, y, 0);
        if (!q.front || q.px < 0 || q.px >= FRAME_W || q.py < 0 || q.py >= FRAME_H) continue;
        seen[at]++;
        const s = sigmaAt(Math.hypot(x - cal.x, y - cal.y), cal);
        if (s < best[at]) { best[at] = s; owner[at] = k; }
      }
    }
  }
  return { owner, best, seen, nx: NX, ny: NY };
}

const hex = (s: string) => new THREE.Color(s);

export function buildCoverage(
  calibration: Record<CameraId, CameraCalibration>,
  cams: CameraId[],
): { mesh: THREE.Mesh; coverage: Coverage; dispose: () => void } {
  const coverage = computeCoverage(calibration, cams);
  const { owner, best, nx, ny } = coverage;

  const data = new Uint8Array(nx * ny * 4);
  const colours = cams.map((c) => hex(CAMERA_META[c].colour));
  for (let i = 0; i < nx * ny; i++) {
    const o = owner[i];
    if (o < 0) { data[i * 4 + 3] = 0; continue; }
    const col = colours[o];
    const q = Math.max(0, Math.min(1, 1 - best[i] / WORST_M));
    data[i * 4] = Math.round(col.r * 255);
    data[i * 4 + 1] = Math.round(col.g * 255);
    data[i * 4 + 2] = Math.round(col.b * 255);
    data[i * 4 + 3] = Math.round((0.12 + 0.62 * q * q) * 255);
  }

  const tex = new THREE.DataTexture(data, nx, ny, THREE.RGBAFormat);
  tex.needsUpdate = true;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  tex.colorSpace = THREE.SRGBColorSpace;

  const geo = new THREE.PlaneGeometry(SITE.length, 2 * SITE.wallY);
  const mat = new THREE.MeshBasicMaterial({
    map: tex, transparent: true, depthWrite: false, toneMapped: false,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(SITE.length / 2, 0, 0.012);
  mesh.renderOrder = 1;

  return {
    mesh, coverage,
    dispose: () => { geo.dispose(); mat.dispose(); tex.dispose(); },
  };
}


/** Geometry of the site (floor, walls, reference lines) and the markers of the cameras. */
import * as THREE from "three";
import { SITE, REFERENCE_LINES } from "@/data/site";
import { opticalAxis, makeRay, FRAME_W, FRAME_H, type Lens } from "@/data/detections";

const REF_WIDTH = 0.05;

export function buildSite(dark: boolean): THREE.Group {
  const g = new THREE.Group();
  const { length: L, width: W, wallY, ceiling } = SITE;

  const floor = new THREE.Mesh(
    new THREE.PlaneGeometry(L, W),
    new THREE.MeshStandardMaterial({
      color: dark ? 0x35353b : 0xcfcfd4,
      roughness: 0.92, metalness: 0.0,
    }),
  );
  floor.position.set(L / 2, 0, 0);
  floor.receiveShadow = true;
  floor.userData.floor = true;
  g.add(floor);

  const gridPts: THREE.Vector3[] = [];
  for (let x = 0; x <= L; x += 1) gridPts.push(new THREE.Vector3(x, -W / 2, 0.003), new THREE.Vector3(x, W / 2, 0.003));
  for (let y = -Math.floor(W / 2); y <= W / 2; y += 1) gridPts.push(new THREE.Vector3(0, y, 0.003), new THREE.Vector3(L, y, 0.003));
  const grid = new THREE.LineSegments(
    new THREE.BufferGeometry().setFromPoints(gridPts),
    new THREE.LineBasicMaterial({
      color: dark ? 0x6e6e78 : 0x9c9ca6, toneMapped: false,
      transparent: true, opacity: 0.45,
    }),
  );
  g.add(grid);

  const wallMat = new THREE.MeshStandardMaterial({
    color: dark ? 0x1f1f23 : 0xe6e6ea,
    roughness: 0.85, side: THREE.DoubleSide, transparent: true, opacity: 0.55,
  });
  for (const sign of [1, -1]) {
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(L, ceiling), wallMat);
    wall.rotation.x = Math.PI / 2;
    wall.position.set(L / 2, sign * wallY, ceiling / 2);
    g.add(wall);
  }

  const refColour = dark ? 0xe4e4ec : 0x2f2f38;
  for (const line of REFERENCE_LINES) {
    const mat = new THREE.MeshBasicMaterial({
      color: refColour, toneMapped: false,
      transparent: true, opacity: dark ? 0.85 : 0.7,
      depthWrite: false,
    });
    const span = line.axis === "y" ? L : 2 * wallY;
    const dash = 0.6, gap = 0.4;
    for (let d = 0; d < span; d += dash + gap) {
      const len = Math.min(dash, span - d);
      const strip = new THREE.Mesh(new THREE.PlaneGeometry(len, REF_WIDTH), mat);
      if (line.axis === "y") {
        strip.position.set(d + len / 2, line.at, 0.006);
      } else {
        strip.position.set(line.at, -wallY + d + len / 2, 0.006);
        strip.rotation.z = Math.PI / 2;
      }
      strip.userData.reference = true;
      g.add(strip);
    }
  }

  return g;
}

const SIGHT_M = 3.5;

const BORDER_STEPS = 15;

function imageBorder(steps: number): [number, number][] {
  const pts: [number, number][] = [];
  const corners: [number, number][] = [
    [0, 0], [FRAME_W, 0], [FRAME_W, FRAME_H], [0, FRAME_H],
  ];
  for (let e = 0; e < 4; e++) {
    const [ax, ay] = corners[e], [bx, by] = corners[(e + 1) % 4];
    for (let i = 0; i < steps; i++) {
      const f = i / steps;
      pts.push([ax + (bx - ax) * f, ay + (by - ay) * f]);
    }
  }
  return pts;
}

export function buildCameraMarkers(
  cams: Record<string, Lens>,
  meta: Record<string, { colour: string }>,
  single?: string | null,
): THREE.Group {
  const g = new THREE.Group();
  for (const [id, c] of Object.entries(cams)) {
    const colour = new THREE.Color(single ?? meta[id]?.colour ?? "#8e8e93");
    const ax = opticalAxis(c);

    const mount = new THREE.Group();
    mount.position.set(c.x, c.y, c.height_m);
    mount.userData.cameraId = id;

    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.012, c.height_m, 6),
      new THREE.MeshStandardMaterial({ color: 0x8e8e93, roughness: 0.6 }),
    );
    leg.rotation.x = Math.PI / 2;
    leg.position.z = -c.height_m / 2;
    mount.add(leg);

    const head = new THREE.Group();
    head.up.set(0, 0, 1);
    head.lookAt(ax.x, ax.y, ax.z);

    const bodyMat = new THREE.MeshStandardMaterial({
      color: colour, roughness: 0.4, metalness: 0.3,
    });
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.12, 0.15), bodyMat);
    head.add(body);

    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.045, 0.055, 0.10, 16), bodyMat);
    barrel.rotation.x = Math.PI / 2;
    barrel.position.z = 0.11;
    head.add(barrel);

    const tip = new THREE.Mesh(
      new THREE.ConeGeometry(0.055, 0.13, 16),
      new THREE.MeshStandardMaterial({
        color: colour, roughness: 0.5, transparent: true, opacity: 0.8,
      }),
    );
    tip.rotation.x = Math.PI / 2;
    tip.position.z = 0.22;
    head.add(tip);

    mount.add(head);

    const ray = makeRay(c);
    const apex = new THREE.Vector3(0, 0, 0);
    const far = imageBorder(BORDER_STEPS).map(([px, py]) => {
      const [dx, dy, dz] = ray(px, py);
      let t = SIGHT_M;
      if (dz < -1e-6) t = Math.min(t, c.height_m / -dz);
      return new THREE.Vector3(dx * t, dy * t, dz * t);
    });

    const skin = new THREE.BufferGeometry();
    const tri: number[] = [];
    for (let i = 0; i < far.length; i++) {
      const a = far[i], b = far[(i + 1) % far.length];
      tri.push(apex.x, apex.y, apex.z, a.x, a.y, a.z, b.x, b.y, b.z);
    }
    skin.setAttribute("position", new THREE.Float32BufferAttribute(tri, 3));
    skin.computeVertexNormals();
    const cone = new THREE.Mesh(skin, new THREE.MeshBasicMaterial({
      color: colour, toneMapped: false, transparent: true, opacity: 0.07,
      side: THREE.DoubleSide, depthWrite: false,
    }));
    mount.add(cone);

    const edgeMat = new THREE.LineBasicMaterial({
      color: colour, toneMapped: false, transparent: true, opacity: 0.55,
    });
    const rim: THREE.Vector3[] = [];
    for (let i = 0; i < far.length; i++) rim.push(far[i], far[(i + 1) % far.length]);
    mount.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(rim), edgeMat));

    const spokes: THREE.Vector3[] = [];
    for (let e = 0; e < 4; e++) spokes.push(apex.clone(), far[e * BORDER_STEPS]);
    mount.add(new THREE.LineSegments(
      new THREE.BufferGeometry().setFromPoints(spokes), edgeMat));
    g.add(mount);
  }
  return g;
}

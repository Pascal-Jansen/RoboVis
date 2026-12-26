/** A neutral body with the joint names and the rest pose of SMPL. It takes SMPL joint rotations,
 *  so poses from 4D-Humans drive it without the licensed SMPL mesh. */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

type Vec = [number, number, number];

/** Parent joint and rest position in meters, y up, facing z, for a body of 1.75 m. */
const JOINTS: Record<string, { parent: string | null; at: Vec }> = {
  Pelvis: { parent: null, at: [0, 0.95, 0] },
  L_Hip: { parent: "Pelvis", at: [0.09, 0.9, 0] },
  R_Hip: { parent: "Pelvis", at: [-0.09, 0.9, 0] },
  Spine1: { parent: "Pelvis", at: [0, 1.05, 0] },
  L_Knee: { parent: "L_Hip", at: [0.1, 0.49, 0] },
  R_Knee: { parent: "R_Hip", at: [-0.1, 0.49, 0] },
  Spine2: { parent: "Spine1", at: [0, 1.17, 0] },
  L_Ankle: { parent: "L_Knee", at: [0.1, 0.09, -0.02] },
  R_Ankle: { parent: "R_Knee", at: [-0.1, 0.09, -0.02] },
  Spine3: { parent: "Spine2", at: [0, 1.27, 0] },
  L_Foot: { parent: "L_Ankle", at: [0.1, 0.04, 0.1] },
  R_Foot: { parent: "R_Ankle", at: [-0.1, 0.04, 0.1] },
  Neck: { parent: "Spine3", at: [0, 1.47, 0] },
  L_Collar: { parent: "Spine3", at: [0.06, 1.41, 0] },
  R_Collar: { parent: "Spine3", at: [-0.06, 1.41, 0] },
  Head: { parent: "Neck", at: [0, 1.55, 0.01] },
  L_Shoulder: { parent: "L_Collar", at: [0.18, 1.41, 0] },
  R_Shoulder: { parent: "R_Collar", at: [-0.18, 1.41, 0] },
  L_Elbow: { parent: "L_Shoulder", at: [0.45, 1.41, 0] },
  R_Elbow: { parent: "R_Shoulder", at: [-0.45, 1.41, 0] },
  L_Wrist: { parent: "L_Elbow", at: [0.7, 1.41, 0] },
  R_Wrist: { parent: "R_Elbow", at: [-0.7, 1.41, 0] },
  L_Hand: { parent: "L_Wrist", at: [0.78, 1.41, 0] },
  R_Hand: { parent: "R_Wrist", at: [-0.78, 1.41, 0] },
};

/** Tapered limb between two points, closed by a sphere at each end. */
function limb(from: Vec, to: Vec, r0: number, r1: number): THREE.BufferGeometry {
  const a = new THREE.Vector3(...from), b = new THREE.Vector3(...to);
  const axis = b.clone().sub(a);
  const shaft = new THREE.CylinderGeometry(r1, r0, axis.length(), 14, 1, true);
  shaft.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(
    new THREE.Vector3(0, 1, 0), axis.clone().normalize()));
  shaft.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
  return mergeGeometries([shaft, ball(from, [r0, r0, r0]), ball(to, [r1, r1, r1])]);
}

function ball(at: Vec, radii: Vec): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(1, 16, 12);
  g.scale(...radii);
  g.translate(...at);
  return g;
}

const mirror = (v: Vec): Vec => [-v[0], v[1], v[2]];

function parts(): [string, THREE.BufferGeometry][] {
  const out: [string, THREE.BufferGeometry][] = [
    ["Pelvis", ball([0, 0.95, 0], [0.155, 0.12, 0.105])],
    ["Spine1", ball([0, 1.09, 0], [0.14, 0.12, 0.095])],
    ["Spine3", ball([0, 1.3, 0], [0.175, 0.17, 0.115])],
    ["Neck", limb([0, 1.44, 0], [0, 1.56, 0.01], 0.055, 0.05)],
    ["Head", ball([0, 1.645, 0.02], [0.078, 0.105, 0.095])],
  ];
  for (const side of ["L", "R"] as const) {
    const p = (v: Vec) => (side === "L" ? v : mirror(v));
    out.push(
      [`${side}_Collar`, limb(p([0.05, 1.41, 0]), p([0.17, 1.41, 0]), 0.055, 0.06)],
      [`${side}_Shoulder`, limb(p([0.18, 1.41, 0]), p([0.45, 1.41, 0]), 0.056, 0.042)],
      [`${side}_Elbow`, limb(p([0.45, 1.41, 0]), p([0.69, 1.41, 0]), 0.042, 0.03)],
      [`${side}_Wrist`, ball(p([0.76, 1.41, 0]), [0.075, 0.022, 0.04])],
      [`${side}_Hip`, limb(p([0.09, 0.9, 0]), p([0.1, 0.49, 0]), 0.086, 0.058)],
      [`${side}_Knee`, limb(p([0.1, 0.49, 0]), p([0.1, 0.09, -0.02]), 0.056, 0.038)],
      [`${side}_Ankle`, ball(p([0.1, 0.04, 0.05]), [0.045, 0.04, 0.12])],
    );
  }
  return out;
}

export function buildMannequin(): THREE.Group {
  const names = Object.keys(JOINTS);
  const bones = names.map((name) => {
    const bone = new THREE.Bone();
    bone.name = name;
    return bone;
  });
  names.forEach((name, i) => {
    const { parent, at } = JOINTS[name];
    const from: Vec = parent ? JOINTS[parent].at : [0, 0, 0];
    bones[i].position.set(at[0] - from[0], at[1] - from[1], at[2] - from[2]);
    if (parent) bones[names.indexOf(parent)].add(bones[i]);
  });

  const geometries = parts().map(([bone, geometry]) => {
    const n = geometry.getAttribute("position").count;
    const index = new Uint16Array(n * 4), weight = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) { index[i * 4] = names.indexOf(bone); weight[i * 4] = 1; }
    geometry.setAttribute("skinIndex", new THREE.Uint16BufferAttribute(index, 4));
    geometry.setAttribute("skinWeight", new THREE.Float32BufferAttribute(weight, 4));
    return geometry;
  });

  const mesh = new THREE.SkinnedMesh(mergeGeometries(geometries), new THREE.MeshStandardMaterial());
  mesh.name = "Mannequin";
  mesh.frustumCulled = false;
  mesh.add(bones[0]);
  mesh.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(bones));

  const group = new THREE.Group();
  group.add(mesh);
  return group;
}

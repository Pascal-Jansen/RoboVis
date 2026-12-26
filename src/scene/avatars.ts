/** Bodies of the people. A body takes SMPL joint rotations from the scene file, or a walking cycle
 *  driven by the walking speed. Attention spans turn the head and the body toward the robot. */
import * as THREE from "three";
import { FBXLoader } from "three/examples/jsm/loaders/FBXLoader.js";
import { clone as skeletonClone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { asset } from "@/data/assets";
import type { AttentionSpan } from "@/data/detections";
import { buildMannequin } from "./mannequin";
import { bodyColour, type Single } from "./people";

const DEFAULT_STATURE_M = 1.75;
/** Optional FBX body with SMPL joint names, relative to `public/`. */
const BODY_MODEL: string | undefined = import.meta.env.VITE_BODY_MODEL;

const SEAT_DROP_M = 0.20;

const SMPL_JOINTS = [
  "Pelvis",
  "L_Hip", "R_Hip", "Spine1", "L_Knee", "R_Knee", "Spine2",
  "L_Ankle", "R_Ankle", "Spine3", "L_Foot", "R_Foot", "Neck",
  "L_Collar", "R_Collar", "Head", "L_Shoulder", "R_Shoulder",
  "L_Elbow", "R_Elbow", "L_Wrist", "R_Wrist", "L_Hand", "R_Hand",
];

type Rig = { root: THREE.Object3D; bones: (THREE.Bone | null)[]; mesh: THREE.SkinnedMesh | null;
             posed: boolean;
             heading: number | null; phase: number; speed: number;
             lastX: number; lastY: number; lastTime: number;
             reach: "left" | "right" | null };

const STILL_MS = 0.2;
const BRISK_MS = 1.1;
const CYCLE_PER_HEIGHT = 0.72;
const TURN_PER_S = 5.0;
const ATTEND_RAMP_S = 0.5;
const HEAD_YAW_EASY = 0.7;
const HEAD_YAW_MAX = 1.05;
const TORSO_YAW_MAX = 0.8;
const HEAD_PITCH_MAX = 0.35;
const LOOK_HEIGHT_M = 1.1;
const PITCH_SHARE = 0.6;
const NECK_SHARE = 0.35;

const REACH_FRONT_M = 0.2;
const REACH_LEAN = 0.25;
const HEAD_PITCH_UP_MAX = 0.7;
const GESTURE_FOREARM_UP = 0.5;
const GESTURE_FOREARM_OUT = 0.5;
const PALM_NORMAL = new THREE.Vector3(0, -1, 0);
const REACH_HEIGHT_M = 1.0;
const PHONE_UPPER_ARM_DOWN = 1.3;
const PHONE_HAND_OUT_M = 0.25;
const PHONE_CHEST_DROP_M = 0.12;
const PHONE_HAND_SWEEP = 0.35;
const PHONE_HAND_INWARD = 0.2;
const TORSO_SHARE_FILMING = 1.0;

function attentionAt(spans: AttentionSpan[] | undefined, time: number): { head: number; body: number; reach: number; phone: number; gesture: number; torso: number; pitch: number | null } {
  const out: { head: number; body: number; reach: number; phone: number; gesture: number; torso: number; pitch: number | null } =
    { head: 0, body: 0, reach: 0, phone: 0, gesture: 0, torso: 0, pitch: null };
  if (!spans) return out;
  const ramp = (d: number, dur: number) => dur > 0 ? Math.max(0, d / dur) : (d >= 0 ? 1 : 0);
  for (const a of spans) {
    const w = Math.min(1, ramp(time - a.from, a.in ?? ATTEND_RAMP_S), ramp(a.to - time, a.out ?? ATTEND_RAMP_S));
    if (!(w > 0)) continue;
    if (a.what === "body") out.body = Math.max(out.body, w);
    else if (a.what === "reach") out.reach = Math.max(out.reach, w);
    else if (a.what === "phone") out.phone = Math.max(out.phone, w);
    else if (a.what === "gesture") out.gesture = Math.max(out.gesture, w);
    else {
      out.head = Math.max(out.head, w);
      if (a.torso) out.torso = Math.max(out.torso, a.torso * w);
      if (typeof a.pitch === "number") out.pitch = a.pitch * w;
    }
  }
  return out;
}

const wrapAngle = (d: number) => d - Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
const BODY_STALE_S = 0.3;

export type GhostBody = {
  root: THREE.Object3D;
  place(p: { x: number; y: number; heading: number; height: number;
             pose?: number[][][]; posture?: string;
             walked?: number; speed?: number }): void;
  paint(colour: THREE.Color, opacity: number): void;
  hide(): void;
  dispose(): void;
};

export class Avatars {
  readonly group = new THREE.Group();
  private template: THREE.Group | null = null;
  private rigs = new Map<number, Rig>();
  private lastTime = -1;
  meshesFor(tracks: Set<number>): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    for (const [track, rig] of this.rigs) {
      if (!rig.root.visible || !rig.mesh) continue;
      if (tracks.has(track)) out.push(rig.mesh);
    }
    return out;
  }

  showAsOutlineOnly(tracks: Set<number>) {
    for (const [track, rig] of this.rigs) {
      const mat = rig.mesh?.material as THREE.MeshStandardMaterial | undefined;
      if (!mat) continue;
      const hollow = tracks.has(track);
      if (rig.root.userData.hollow === hollow) continue;
      rig.root.userData.hollow = hollow;
      mat.transparent = hollow;
      mat.opacity = hollow ? 0 : 1;
      mat.depthWrite = !hollow;
      mat.needsUpdate = true;
    }
  }
  private perMetre = 1;

  async load(): Promise<void> {
    let body: THREE.Group | null = null;
    if (BODY_MODEL) {
      try {
        body = await new FBXLoader().loadAsync(asset(BODY_MODEL));
      } catch (e) {
        console.warn(`${BODY_MODEL} could not be loaded, the built-in body is used:`, e);
      }
    }
    body ??= buildMannequin();
    const box = new THREE.Box3().setFromObject(body);
    const h = box.max.y - box.min.y;
    this.perMetre = h > 0 ? 1 / h : 1;
    this.template = body;
  }

  get ready() { return this.template !== null; }

  update(
    present: { track: number; x: number; y: number; facing: number;
               vx?: number; vy?: number;
               pose?: number[][][];
               pt?: number;
               height?: number; posture?: string;
               attention?: AttentionSpan[] }[],
    selected: number | null,
    single?: Single,
    time = 0,
    motion: "gait" | "measured" = "measured",
    robotPose: { x: number; y: number; heading?: number; w?: number; l?: number } | null = null,
  ) {
    if (!this.template) return;

    const step = time - this.lastTime;
    if (this.lastTime >= 0 && (step < 0 || step > 0.5)) {
      for (const rig of this.rigs.values()) {
        rig.heading = null; rig.phase = 0; rig.speed = 0; rig.lastTime = -1; rig.reach = null;
      }
    }
    this.lastTime = time;

    const seen = new Set<number>();
    for (const p of present) {
      seen.add(p.track);
      let rig = this.rigs.get(p.track);
      if (!rig) { rig = this.spawn(p.track, p.height); this.rigs.set(p.track, rig); }
      if (rig.root.userData.single !== (single ?? null)) {
        rig.root.userData.single = single ?? null;
        const c = bodyColour(p.track, single);
        const m = rig.mesh?.material as THREE.MeshStandardMaterial | undefined;
        if (m?.color) m.color.copy(c);
      }
      rig.root.visible = true;
      rig.root.position.set(p.x, p.y, 0);

      const vx = p.vx ?? 0, vy = p.vy ?? 0;
      const speed = Math.hypot(vx, vy);
      const dt = rig.lastTime >= 0 ? Math.min(Math.max(time - rig.lastTime, 0), 0.1) : 0;
      let target = speed >= STILL_MS ? Math.atan2(vy, vx) : null;
      const look = attentionAt(p.attention, time);
      const toward = robotPose ? Math.atan2(robotPose.y - p.y, robotPose.x - p.x) : null;
      if (toward !== null && look.body > 0) {
        if (target === null) target = rig.heading === null ? toward : rig.heading + wrapAngle(toward - rig.heading) * look.body;
        else target += wrapAngle(toward - target) * look.body;
      }
      if (rig.heading === null) rig.heading = target ?? p.facing;
      else if (target !== null) {
        let d = target - rig.heading;
        d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
        rig.heading += d * Math.min(1, dt * TURN_PER_S);
      }
      rig.root.rotation.set(Math.PI / 2, 0, rig.heading + Math.PI / 2, "ZXY");

      const tall = statureOf(p.height);
      rig.root.scale.setScalar(this.perMetre * tall * (selected === p.track ? 1.02 : 1));

      const ds = Math.hypot(p.x - rig.lastX, p.y - rig.lastY);
      const cycleM = CYCLE_PER_HEIGHT * tall;
      if (rig.lastTime >= 0 && dt > 0 && ds < 1.0) rig.phase += (ds / cycleM) * 2 * Math.PI;
      rig.speed += (speed - rig.speed) * (dt > 0 ? Math.min(1, dt * 8) : 1);
      const effort = Math.min(1, Math.max(0, rig.speed / BRISK_MS));
      rig.lastX = p.x; rig.lastY = p.y; rig.lastTime = time;
      if (p.posture === "seated") {
        gaitBones(rig.bones, 0, 0);
        this.seat(rig);
      } else if (motion === "measured") {
        const stale = p.pt !== undefined && time - p.pt > BODY_STALE_S;
        if (p.pose && !stale) { poseBones(rig.bones, p.pose); rig.posed = true; }
        else gaitBones(rig.bones, rig.phase, effort);
        rig.root.position.z = 0;
      } else {
        gaitBones(rig.bones, rig.phase, effort, rig.root);
      }
      const busy = Math.max(look.reach, look.phone);
      const looking = look.head > 0 ? look.head : busy;
      if (toward !== null && looking > 0 && rig.heading !== null) {
        const dist = Math.hypot(robotPose!.x - p.x, robotPose!.y - p.y);
        const eye = (p.posture === "seated" ? 1.2 : 0.93 * tall);
        const yaw = wrapAngle(toward - rig.heading) * looking;
        const pitch = look.pitch !== null
          ? -Math.max(-HEAD_PITCH_MAX, Math.min(HEAD_PITCH_UP_MAX, look.pitch * Math.PI / 180))
          : Math.max(0, Math.min(HEAD_PITCH_MAX, PITCH_SHARE * Math.atan2(eye - LOOK_HEIGHT_M, Math.max(dist, 0.3)))) * looking;
        turnHead(rig.bones, yaw, pitch, busy > 0 ? TORSO_SHARE_FILMING : look.torso);
      }
      if (toward !== null && look.reach > 0 && rig.heading !== null) {
        const span = p.attention?.find((a) => a.what === "reach" && time >= a.from && time <= a.to);
        if (rig.reach === null) rig.reach = span?.arm ?? (wrapAngle(toward - rig.heading) > 0 ? "left" : "right");
        leanForward(rig.bones, REACH_LEAN * look.reach);
        reachArm(rig.bones, robotPose!, span?.height ?? REACH_HEIGHT_M, rig.reach === "left", look.reach, span?.at ?? "surface");
      } else if (toward !== null && look.phone > 0 && rig.heading !== null) {
        if (rig.reach === null) {
          const span = p.attention?.find((a) => a.what === "phone" && time >= a.from && time <= a.to);
          rig.reach = span?.arm ?? "right";
        }
        phoneArm(rig.bones, robotPose!.x, robotPose!.y, rig.reach === "left", look.phone);
      } else if (look.gesture > 0 && rig.heading !== null) {
        if (rig.reach === null) {
          const span = p.attention?.find((a) => a.what === "gesture" && time >= a.from && time <= a.to);
          rig.reach = span?.arm ?? "right";
        }
        gestureArm(rig.bones, rig.heading, rig.reach === "left", look.gesture);
      } else {
        rig.reach = null;
      }
    }
    for (const [id, r] of this.rigs) if (!seen.has(id)) r.root.visible = false;
  }

  private seat(rig: Rig) { seatBones(rig.bones, rig.root); }

  private spawn(track: number, height?: number): Rig {
    const rig = this.build(bodyColour(track));
    rig.root.userData.track = track;
    rig.root.scale.setScalar(this.perMetre * statureOf(height));
    this.group.add(rig.root);
    return rig;
  }

  private build(colour: THREE.Color): Rig {
    const root = skeletonClone(this.template!) as THREE.Group;
    const bones: (THREE.Bone | null)[] = SMPL_JOINTS.map((j) => findBone(root, j));
    let mesh: THREE.SkinnedMesh | null = null;
    root.traverse((o) => {
      const m = o as THREE.SkinnedMesh;
      if (!m.isSkinnedMesh) return;
      mesh = m;
      m.castShadow = true;
      m.material = new THREE.MeshStandardMaterial({
        color: colour, roughness: 0.78, metalness: 0.0,
        envMapIntensity: 0.18,
      });
    });
    return { root, bones, mesh, posed: false,
             heading: null, phase: 0, speed: 0, lastX: 0, lastY: 0, lastTime: -1, reach: null };
  }

  ghost(): GhostBody | null {
    if (!this.template) return null;
    const rig = this.build(new THREE.Color(0xffffff));
    const mat = rig.mesh?.material as THREE.MeshStandardMaterial | undefined;
    if (mat) {
      mat.transparent = true;
      mat.depthWrite = true;
      mat.envMapIntensity = 0;
    }
    if (rig.mesh) rig.mesh.castShadow = false;
    rig.root.visible = false;
    const perMetre = () => this.perMetre;
    return {
      root: rig.root,
      place(p) {
        rig.root.visible = true;
        rig.root.position.set(p.x, p.y, 0);
        rig.root.rotation.set(Math.PI / 2, 0, p.heading + Math.PI / 2, "ZXY");
        rig.root.scale.setScalar(perMetre() * statureOf(p.height));
        if (p.pose) poseBones(rig.bones, p.pose);
        else if (p.walked !== undefined) {
          const cycleM = CYCLE_PER_HEIGHT * statureOf(p.height);
          const phase = (p.walked / Math.max(cycleM, 0.1)) * 2 * Math.PI;
          const effort = Math.min(1, Math.max(0, (p.speed ?? 0) / BRISK_MS));
          gaitBones(rig.bones, phase, effort);
        } else gaitBones(rig.bones, 0, 0);
        if (p.posture === "seated") seatBones(rig.bones, rig.root);
        else rig.root.position.z = 0;
      },
      paint(colour, opacity) {
        if (!mat) return;
        mat.color.copy(colour);
        mat.opacity = opacity;
      },
      hide() { rig.root.visible = false; },
      dispose() {
        rig.root.removeFromParent();
        mat?.dispose();
      },
    };
  }

  forget() {
    for (const rig of this.rigs.values()) {
      rig.root.visible = false;
      rig.posed = false;
      rig.mesh?.skeleton?.dispose?.();
      (rig.mesh?.material as THREE.Material | undefined)?.dispose?.();
    }
    this.rigs.clear();
    this.group.clear();
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose?.();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose?.();
    });
    this.rigs.clear();
  }
}

function statureOf(height?: number): number {
  return height && height > 0.6 && height < 2.4 ? height : DEFAULT_STATURE_M;
}

const REST = { elbow: 0.35, hang: Math.PI / 2, abduct: 0.16, forwardLean: 0.04 };
function gaitBones(bones: (THREE.Bone | null)[], phase: number, effort: number, root?: THREE.Object3D) {
  const at = (name: string) => bones[SMPL_JOINTS.indexOf(name)];
  const set = (name: string, x: number, y: number, z: number, order: THREE.EulerOrder = "XYZ") => {
    const b = at(name);
    if (b) b.rotation.set(x, y, z, order);
  };
  const w = effort;
  const two = 2 * Math.PI;
  const wrap = (ph: number) => ((ph % two) + two) % two;
  const bump = (ph: number, centre: number, width: number) => {
    const d = Math.abs(((ph - centre + Math.PI) % two + two) % two - Math.PI);
    return d < width ? 0.5 * (1 + Math.cos(Math.PI * d / width)) : 0;
  };
  const leg = (ph: number) => {
    const t = wrap(ph);
    const hipFlex = 0.52 * Math.cos(t + 0.15) * 0.75 + 0.12;
    const knee = 0.26 * bump(t, 0.45, 0.9) + 1.13 * bump(t, 4.2, 1.35);
    const ankle = -0.35 * bump(t, 3.1, 0.7) + 0.15 * bump(t, 5.2, 1.2);
    return { hip: -w * hipFlex, knee: w * knee, ankle: w * ankle };
  };
  const L = leg(phase), R = leg(phase + Math.PI);
  set("L_Hip", L.hip, 0, 0.04 * w);
  set("R_Hip", R.hip, 0, -0.04 * w);
  set("L_Knee", L.knee, 0, 0);
  set("R_Knee", R.knee, 0, 0);
  set("L_Ankle", L.ankle, 0, 0);
  set("R_Ankle", R.ankle, 0, 0);
  set("L_Foot", 0, 0, 0);
  set("R_Foot", 0, 0, 0);

  const twist = Math.sin(phase);
  set("Pelvis", 0, 0.07 * w * twist, 0.03 * w * Math.sin(phase + Math.PI / 2));
  set("Spine1", REST.forwardLean * w, -0.04 * w * twist, -0.02 * w * Math.sin(phase + Math.PI / 2));
  set("Spine2", 0, -0.04 * w * twist, 0);
  set("Spine3", 0, -0.03 * w * twist, 0);
  set("Neck", -REST.forwardLean * w, 0.03 * w * twist, 0);
  set("Head", 0, 0.03 * w * twist, 0);

  const armL = -0.43 * w * Math.sin(phase);
  const armR = 0.43 * w * Math.sin(phase);
  const lead = (a: number) => Math.max(0, -a);
  set("L_Collar", 0, 0, 0);
  set("R_Collar", 0, 0, 0);
  set("L_Shoulder", armL, 0, -(REST.hang - REST.abduct), "XYZ");
  set("R_Shoulder", armR, 0, REST.hang - REST.abduct, "XYZ");
  set("L_Elbow", 0, -(REST.elbow + 0.45 * w * lead(armL)), 0);
  set("R_Elbow", 0, REST.elbow + 0.45 * w * lead(armR), 0);
  set("L_Wrist", 0, 0, 0);
  set("R_Wrist", 0, 0, 0);
  set("L_Hand", 0, 0, 0);
  set("R_Hand", 0, 0, 0);

  if (root) root.position.z = 0.025 * w * (0.5 - 0.5 * Math.cos(2 * phase));
}

function poseBones(bones: (THREE.Bone | null)[], pose: number[][][]) {
  const m = new THREE.Matrix4();
  for (let i = 0; i < pose.length && i + 1 < bones.length; i++) {
    const bone = bones[i + 1];
    const r = pose[i];
    if (!bone || !r || r.length < 3) continue;
    m.set(r[0][0], r[0][1], r[0][2], 0,
          r[1][0], r[1][1], r[1][2], 0,
          r[2][0], r[2][1], r[2][2], 0,
          0, 0, 0, 1);
    bone.quaternion.setFromRotationMatrix(m);
  }
}

function seatBones(bones: (THREE.Bone | null)[], root: THREE.Object3D) {
  const bend = (name: string, radians: number) => {
    const bone = bones[SMPL_JOINTS.indexOf(name)];
    if (bone) bone.rotation.x = radians;
  };
  bend("L_Hip", -Math.PI / 2);
  bend("R_Hip", -Math.PI / 2);
  bend("L_Knee", Math.PI / 2);
  bend("R_Knee", Math.PI / 2);
  root.position.z = -SEAT_DROP_M;
}

function turnHead(bones: (THREE.Bone | null)[], yaw: number, pitch: number, torsoShare = 0) {
  const neck = bones[SMPL_JOINTS.indexOf("Neck")];
  const head = bones[SMPL_JOINTS.indexOf("Head")];
  const a = Math.abs(yaw), sign = Math.sign(yaw);
  let headYaw: number, torsoYaw: number;
  if (torsoShare > 0) {
    torsoYaw = sign * Math.min(a * torsoShare, TORSO_YAW_MAX);
    headYaw = sign * Math.min(a - Math.abs(torsoYaw), HEAD_YAW_MAX);
  } else {
    const shared = Math.min(Math.max(a - HEAD_YAW_EASY, 0), 2 * (HEAD_YAW_MAX - HEAD_YAW_EASY));
    headYaw = sign * (Math.min(a, HEAD_YAW_EASY) + shared / 2);
    torsoYaw = sign * Math.min(shared / 2 + Math.max(a - HEAD_YAW_EASY - shared, 0), TORSO_YAW_MAX);
  }
  for (const j of ["Spine1", "Spine2", "Spine3"]) {
    const b = bones[SMPL_JOINTS.indexOf(j)];
    if (b) b.rotateY(torsoYaw / 3);
  }
  if (neck) { neck.rotateY(headYaw * NECK_SHARE); neck.rotateX(pitch * NECK_SHARE); }
  if (head) { head.rotateY(headYaw * (1 - NECK_SHARE)); head.rotateX(pitch * (1 - NECK_SHARE)); }
}

const V_ARM = new THREE.Vector3(), V_TO = new THREE.Vector3(), P_SH = new THREE.Vector3();
const Q_W = new THREE.Quaternion(), Q_D = new THREE.Quaternion(), Q_P = new THREE.Quaternion(), Q_L = new THREE.Quaternion();

function leanForward(bones: (THREE.Bone | null)[], lean: number) {
  for (const j of ["Spine1", "Spine2", "Spine3"]) {
    const b = bones[SMPL_JOINTS.indexOf(j)];
    if (b) b.rotateX(lean / 3);
  }
}

function reachArm(bones: (THREE.Bone | null)[], robotPose: { x: number; y: number; heading?: number; w?: number; l?: number },
                  tz: number, left: boolean, w: number, at: "surface" | "front" = "surface") {
  const shoulder = bones[SMPL_JOINTS.indexOf(left ? "L_Shoulder" : "R_Shoulder")];
  const elbow = bones[SMPL_JOINTS.indexOf(left ? "L_Elbow" : "R_Elbow")];
  const wrist = bones[SMPL_JOINTS.indexOf(left ? "L_Wrist" : "R_Wrist")];
  if (!shoulder || !elbow || !wrist) return;
  shoulder.updateWorldMatrix(true, false);
  shoulder.getWorldPosition(P_SH);
  elbow.getWorldPosition(P_EL);
  wrist.getWorldPosition(P_WR);
  const upper = P_SH.distanceTo(P_EL), fore = P_EL.distanceTo(P_WR);
  if (at === "front") {
    const h = robotPose.heading ?? 0, hl = (robotPose.l ?? 1.0) / 2, hw = (robotPose.w ?? 0.8) / 2;
    const c = Math.cos(h), sn = Math.sin(h);
    const dx = P_SH.x - robotPose.x, dy = P_SH.y - robotPose.y;
    const side = (-dx * sn + dy * c) >= 0 ? 1 : -1;
    const u = hl + REACH_FRONT_M, v = side * hw;
    V_TGT.set(robotPose.x + u * c - v * sn, robotPose.y + u * sn + v * c, 0);
  } else {
    nearestOnRobot(robotPose, P_SH, REACH_CLEARANCE_M, V_TGT);
  }
  V_TGT.z = tz;
  V_TO.copy(V_TGT).sub(P_SH);
  const d = V_TO.length();
  if (d < 1e-3) return;
  V_TO.divideScalar(d);
  if (d >= upper + fore - 0.01) {
    aimBone(shoulder, left ? 1 : -1, V_TO, w);
    elbow.quaternion.slerp(Q_ID, w);
    return;
  }
  const reach = Math.max(d, Math.abs(upper - fore) + 0.01);
  const alpha = Math.acos(Math.max(-1, Math.min(1, (upper * upper + reach * reach - fore * fore) / (2 * upper * reach))));
  V_AX.crossVectors(V_TO, V_UP2);
  if (V_AX.lengthSq() < 1e-6) V_AX.set(1, 0, 0); else V_AX.normalize();
  V_DIR.copy(V_TO).applyAxisAngle(V_AX, -alpha);
  aimBone(shoulder, left ? 1 : -1, V_DIR, w);
  elbow.updateWorldMatrix(true, false);
  elbow.getWorldPosition(P_EL);
  V_DIR.copy(V_TGT).sub(P_EL);
  if (V_DIR.lengthSq() < 1e-6) return;
  aimBone(elbow, left ? 1 : -1, V_DIR.normalize(), w);
}
const REACH_CLEARANCE_M = 0.05;
const P_EL = new THREE.Vector3(), P_WR = new THREE.Vector3(), V_TGT = new THREE.Vector3(), V_AX = new THREE.Vector3(), V_DIR = new THREE.Vector3();
const V_UP2 = new THREE.Vector3(0, 0, 1);

function nearestOnRobot(m: { x: number; y: number; heading?: number; w?: number; l?: number },
                          from: THREE.Vector3, clearance: number, out: THREE.Vector3) {
  const h = m.heading ?? 0, hl = (m.l ?? 1.0) / 2, hw = (m.w ?? 0.8) / 2;
  const c = Math.cos(h), s = Math.sin(h);
  const dx = from.x - m.x, dy = from.y - m.y;
  const u = dx * c + dy * s, v = -dx * s + dy * c;
  const cu = Math.max(-hl, Math.min(hl, u)), cv = Math.max(-hw, Math.min(hw, v));
  let px = m.x + cu * c - cv * s, py = m.y + cu * s + cv * c;
  let nx = from.x - px, ny = from.y - py;
  let n = Math.hypot(nx, ny);
  if (n < 1e-3) {
    nx = dx; ny = dy; n = Math.hypot(nx, ny) || 1; px = m.x; py = m.y;
  }
  out.set(px + nx / n * clearance, py + ny / n * clearance, 0);
}

function phoneArm(bones: (THREE.Bone | null)[], tx: number, ty: number, left: boolean, w: number) {
  const shoulder = bones[SMPL_JOINTS.indexOf(left ? "L_Shoulder" : "R_Shoulder")];
  const other = bones[SMPL_JOINTS.indexOf(left ? "R_Shoulder" : "L_Shoulder")];
  const elbow = bones[SMPL_JOINTS.indexOf(left ? "L_Elbow" : "R_Elbow")];
  if (!shoulder || !elbow || !other) return;
  shoulder.updateWorldMatrix(true, false);
  shoulder.getWorldPosition(P_SH);
  other.updateWorldMatrix(true, false);
  other.getWorldPosition(P_OT);
  P_HAND.copy(P_SH).lerp(P_OT, PHONE_HAND_INWARD);
  const dx = (left ? P_SH.x - P_OT.x : P_OT.x - P_SH.x), dy = (left ? P_SH.y - P_OT.y : P_OT.y - P_SH.y);
  const chestAz = Math.atan2(-dx, dy);
  const want = Math.atan2(ty - P_HAND.y, tx - P_HAND.x);
  const az = chestAz + Math.max(-PHONE_HAND_SWEEP, Math.min(PHONE_HAND_SWEEP, wrapAngle(want - chestAz)));
  P_HAND.x += Math.cos(az) * PHONE_HAND_OUT_M;
  P_HAND.y += Math.sin(az) * PHONE_HAND_OUT_M;
  P_HAND.z -= PHONE_CHEST_DROP_M;
  V_TO.set(Math.cos(az) * Math.cos(PHONE_UPPER_ARM_DOWN), Math.sin(az) * Math.cos(PHONE_UPPER_ARM_DOWN), -Math.sin(PHONE_UPPER_ARM_DOWN));
  aimBone(shoulder, left ? 1 : -1, V_TO, w);
  elbow.updateWorldMatrix(true, false);
  elbow.getWorldPosition(P_SH);
  V_TO.copy(P_HAND).sub(P_SH);
  if (V_TO.lengthSq() < 1e-6) return;
  aimBone(elbow, left ? 1 : -1, V_TO.normalize(), w);
}
const P_OT = new THREE.Vector3(), P_HAND = new THREE.Vector3();

function gestureArm(bones: (THREE.Bone | null)[], heading: number, left: boolean, w: number) {
  const shoulder = bones[SMPL_JOINTS.indexOf(left ? "L_Shoulder" : "R_Shoulder")];
  const elbow = bones[SMPL_JOINTS.indexOf(left ? "L_Elbow" : "R_Elbow")];
  if (!shoulder || !elbow) return;
  const side = heading + (left ? Math.PI / 2 : -Math.PI / 2);
  V_TO.set(Math.cos(side) * Math.cos(PHONE_UPPER_ARM_DOWN), Math.sin(side) * Math.cos(PHONE_UPPER_ARM_DOWN), -Math.sin(PHONE_UPPER_ARM_DOWN));
  aimBone(shoulder, left ? 1 : -1, V_TO, w);
  const az = heading + (left ? GESTURE_FOREARM_OUT : -GESTURE_FOREARM_OUT);
  V_TO.set(Math.cos(az) * Math.cos(GESTURE_FOREARM_UP), Math.sin(az) * Math.cos(GESTURE_FOREARM_UP), Math.sin(GESTURE_FOREARM_UP));
  aimBone(elbow, left ? 1 : -1, V_TO, w);
  const hand = bones[SMPL_JOINTS.indexOf(left ? "L_Hand" : "R_Hand")];
  if (hand) palmUp(elbow, hand, left, w);
}

function palmUp(elbow: THREE.Bone, hand: THREE.Bone, left: boolean, w: number) {
  elbow.updateWorldMatrix(true, false);
  elbow.getWorldQuaternion(Q_W);
  V_ARM.set(left ? 1 : -1, 0, 0).applyQuaternion(Q_W).normalize();
  hand.updateWorldMatrix(true, false);
  hand.getWorldQuaternion(Q_D);
  V_TO.copy(PALM_NORMAL).applyQuaternion(Q_D);
  V_TO.addScaledVector(V_ARM, -V_TO.dot(V_ARM)).normalize();
  V_UPP.set(0, 0, 1).addScaledVector(V_ARM, -V_ARM.z).normalize();
  const theta = Math.atan2(V_CROSS.crossVectors(V_TO, V_UPP).dot(V_ARM), V_TO.dot(V_UPP));
  elbow.rotateX((left ? 1 : -1) * theta * w);
}
const V_UPP = new THREE.Vector3(), V_CROSS = new THREE.Vector3();

function aimBone(bone: THREE.Bone, axisX: number, dir: THREE.Vector3, w: number) {
  if (!bone.parent) return;
  bone.updateWorldMatrix(true, false);
  bone.getWorldQuaternion(Q_W);
  V_ARM.set(axisX, 0, 0).applyQuaternion(Q_W);
  Q_D.setFromUnitVectors(V_ARM, dir).multiply(Q_W);
  bone.parent.getWorldQuaternion(Q_P);
  Q_L.copy(Q_P).invert().multiply(Q_D);
  bone.quaternion.slerp(Q_L, w);
}
const Q_ID = new THREE.Quaternion();

function findBone(root: THREE.Object3D, joint: string): THREE.Bone | null {
  let found: THREE.Bone | null = null;
  const want = joint.toLowerCase();
  root.traverse((o) => {
    if (found || !(o as THREE.Bone).isBone) return;
    const n = o.name.toLowerCase();
    if (n === want || n.endsWith(`_${want}`) || n.endsWith(want)) found = o as THREE.Bone;
  });
  return found;
}

/** The 3D view. Creates the three.js scene, draws the people, the robot, and the site, and updates
 *  the layer of the selected concept for the current time. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { buildSite, buildCameraMarkers } from "./site";
import { buildCoverage } from "./coverage";
import { DomainLayers } from "./domainLayers";
import { People, Trajectories, trackColour, type Single } from "./people";
import { Heatmap } from "./heatmap";
import { Robot } from "./robot";
import { Avatars } from "./avatars";
import { C1Layer } from "./c1Layer";
import { C2Layer, type Attending, type Placed } from "./c2Layer";
import { C3Layer, type Formation, type Zone } from "./c3Layer";
const WITH_HOLD_S = 1.0;

const GROUP_NEAR_M = 3.6;
const ROBOT_HALF_M = 0.43;
import {
  arrangement, clipConvex, disc, formation, loadGroups,
  hull, placePoly, type Group,
} from "@/concepts/c3";
import { computeC3 } from "@/concepts/c3series";
import { C4Layer, type Band } from "./c4Layer";
import { loadDeviations, ribbon, type Deviations, type Ribbon } from "@/concepts/c4";
import { C5Layer, DIM as C5_DIM, type Glyph, type Segment } from "./c5Layer";
import {
  loadActions, onsetOf, referenceFor, referenceTable, codedOnsets, loadCodedOnsets,
  ACTION_COLOUR, ACTION_LABEL, KIND_LABEL, emphasisAt, actionAt,
  type Onset, type CodedOnsets,
} from "@/concepts/c5";
import {
  loadLanes, byPerson, attentionStageAt, startedBy, labelReach, laneById, C2_DEFAULTS,
  BODY_COLOUR as C2_BODY,
} from "@/concepts/c2";
import { transitionsFor, transitionsOverRun, type Transition } from "@/concepts/c2transitions";
import { AttentionLabels, type LabelRow } from "@/ui/AttentionLabels";
import { FormationLabels, type FormationLabel } from "@/ui/FormationLabels";
import { OnsetLabels } from "@/ui/OnsetLabels";
import { GhostLabels } from "@/ui/GhostLabels";
import { C6Layer, type GhostPath } from "./c6Layer";
import {
  branchAt, kinematicsFrom, loadAlternatives, reactionGhost, robotGhost, repliesFor,
  BRANCH_LABEL, REACTION_COLOUR, REACTION_LABEL, ACTUAL_PERSON, C6_CROWD,
  ALL_REACTIONS, ALL_BRANCHES, goneBy, mayStepAside, EVADE_HOLD_S,
  type Alternatives, type Branch, type Reaction,
} from "@/concepts/c6";
import { perceivable, loadPerception, FALLBACK, type Coded, type Perception } from "@/concepts/c1";
import { loadRoute, robotAt, type Route } from "@/data/route";
import { SITE, CAMERA_META , type CameraId} from "@/data/site";
import { useStore, selectedTrackOf, calibrationInForce } from "@/state/store";
import { smooth, usable, opticalAxis, type Detection } from "@/data/detections";
import { ViewGizmo, GIZMO_SIZE } from "./ViewGizmo";
import { ConceptLegend } from "@/ui/ConceptLegend";
import { ConceptPanel } from "@/ui/ConceptPanel";
import { conceptById } from "@/concepts";
import { openPanel } from "@/ui/Workspace";
import { ROBOTS } from "@/data/robots";
import { singleOf } from "@/state/palette";
import { createGizmo, type Gizmo } from "./gizmoScene";
import { HeadBadges, activeBadges, type HeadAnchor } from "@/ui/HeadBadges";
import { FOV, makeOrthographic, syncPerspective, resizeCamera, type Projection } from "./camera";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { OutlinePass } from "three/examples/jsm/postprocessing/OutlinePass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { loadAnnotations } from "@/data/scenes";

const EYE_HEIGHT_M = 1.6;

const CAMS_ORDER: CameraId[] = ["cam1", "cam2", "cam3", "cam4"];

const SELECTED_COLOUR = 0xff9f0a;

type ViewportApi = {
  renderer: THREE.WebGLRenderer; scene: THREE.Scene;
  perspective: THREE.PerspectiveCamera;
  camera: THREE.Camera;
  controls: OrbitControls; people: People; traj: Trajectories; heat: Heatmap;
  robot: Robot; avatars: Avatars; gizmo: Gizmo; domain: DomainLayers;
  c1: C1Layer; c2: C2Layer; c3: C3Layer; c4: C4Layer; c5: C5Layer; c6: C6Layer;
  ghostOutline: OutlinePass;
  site: THREE.Group; markers: THREE.Group | null;
  composer: EffectComposer; render: RenderPass; outline: OutlinePass;
};

let live: ViewportApi | null = null;

export function captureViewport(): string | null {
  if (!live) return null;
  live.render.camera = live.camera;
  live.outline.renderCamera = live.camera;
  live.composer.render();
  return live.renderer.domElement.toDataURL("image/png");
}

function disposeMaterial(m: THREE.Material | undefined) {
  if (!m) return;
  for (const v of Object.values(m as unknown as Record<string, unknown>)) {
    if (v && (v as THREE.Texture).isTexture) (v as THREE.Texture).dispose();
  }
  m.dispose();
}

type Body = { pt: number; pose?: number[][][] };

function bodyAt(bodies: Body[], time: number, fallback: Detection) {
  if (!bodies.length) return { pose: fallback.pose, pt: fallback.pt };
  let lo = 0, hi = bodies.length - 1, found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (bodies[mid].pt <= time) { found = mid; lo = mid + 1; } else hi = mid - 1;
  }
  const b = bodies[found < 0 ? 0 : found];
  return { pose: b.pose, pt: b.pt };
}

const BAR_PX_W = 130, BAR_PX_H = 34;
const GROUP_PX_W = 38, GROUP_PX_H = 30;
const GROUP_SMOOTH = 0.55;
const GROUP_SNAP_PX = 140;
const GHOST_PX_W = 136, GHOST_PX_H = 24;
const STILL_MS = 0.1;
const TRAJ_UNDER_CONCEPT = 0.33;

export function Viewport() {
  const host = useRef<HTMLDivElement>(null);
  const [generation, setGeneration] = useState(0);
  const [avatarsTick, bumpAvatars] = useState(0);
  const anchors = useRef<HeadAnchor[]>([]);
  const badgeNodes = useRef<Map<number, HTMLElement>>(new Map());
  const barAnchors = useRef<HeadAnchor[]>([]);
  const groupAnchors = useRef<{ id: string; x: number; y: number; z: number }[]>([]);
  const withUntil = useRef(new Map<string, number>());
  const groupScreen = useRef(new Map<string, { x: number; y: number }>());
  const lastGroups = useRef<number[][]>([]);
  const lastC3Time = useRef(-1);
  const groupNodes = useRef<Map<string, HTMLElement>>(new Map());
  const [formationRows, setFormationRows] = useState<FormationLabel[]>([]);
  const onsetAnchors = useRef<{ id: string; x: number; y: number; z: number;
                               emphasis: number }[]>([]);
  const onsetNodes = useRef<Map<string, HTMLElement>>(new Map());
  const [onsetRows, setOnsetRows] = useState<
    { id: string; track: number; kind: string | null; colour: string }[]>([]);
  const ghostAnchors = useRef<{ id: string; x: number; y: number; z: number }[]>([]);
  const ghostSource = useRef({
    meshes: false,
    robotId: "",
    body: () => api.current?.avatars.ghost() ?? null,
    robot: () => api.current?.robot.ghost() ?? null,
  });
  const ghostNodes = useRef<Map<string, HTMLElement>>(new Map());
  const [ghostRows, setGhostRows] = useState<
    { id: string; robot: boolean; hypothetical: boolean; label: string; p: number }[]>([]);
  const [onScreen, setOnScreen] = useState<number[]>([]);
  const barNodes = useRef<Map<number, HTMLElement>>(new Map());
  const barReach = useRef(C2_DEFAULTS.labelDistanceM);
  const api = useRef<ViewportApi | null>(null);

  const dark = useStore((s) => s.dark);

  useEffect(() => {
    const el = host.current!;

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = dark ? 1.05 : 1.0;
    el.appendChild(renderer.domElement);
    renderer.domElement.style.display = "block";

    const scene = new THREE.Scene();
    scene.background = new THREE.Color(dark ? 0x101012 : 0xeef0f3);
    scene.fog = new THREE.Fog(scene.background, 70, 190);

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 400);
    camera.up.set(0, 0, 1);
    camera.position.set(-4, -26, 15);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI / 2 - 0.02;
    controls.target.set(24, 0, 1);
    controls.minDistance = 3;
    controls.maxDistance = 120;
    controls.screenSpacePanning = false;

    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(new RoomEnvironment(), 0.04);
    scene.environment = env.texture;
    scene.environmentIntensity = dark ? 0.8 : 0.95;
    pmrem.dispose();

    scene.add(new THREE.HemisphereLight(dark ? 0x5b6070 : 0xffffff, dark ? 0x16161c : 0x9a9aa2, dark ? 1.5 : 2.0));
    const key = new THREE.DirectionalLight(0xffffff, dark ? 1.25 : 1.7);
    key.position.set(20, -18, 26);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.camera.near = 1; key.shadow.camera.far = 90;
    const c = key.shadow.camera as THREE.OrthographicCamera;
    c.left = -34; c.right = 34; c.top = 26; c.bottom = -26; c.updateProjectionMatrix();
    scene.add(key);

    const fill = new THREE.DirectionalLight(0xdfe6f2, dark ? 0.55 : 0.7);
    fill.position.set(-16, 22, 14);
    scene.add(fill);

    const site = buildSite(dark);
    const people = new People();
    const traj = new Trajectories();
    const heat = new Heatmap(SITE.width, SITE.length);
    const gizmo = createGizmo();
    const robot = new Robot(useStore.getState().robot);
    void robot.use(useStore.getState().robot);
    const avatars = new Avatars();
    const domain = new DomainLayers();
    const c1 = new C1Layer();
    const c2 = new C2Layer();
    const c3 = new C3Layer();
    const c4 = new C4Layer();
    const c5 = new C5Layer();
    const c6 = new C6Layer();
    void avatars.load().then(() => bumpAvatars((n) => n + 1));
    scene.add(site, people.group, traj.group, heat.mesh, robot.group, robot.path,
              avatars.group, domain.group, c1.group, c2.group, c3.group, c4.group, c5.group, c6.group);

    const composer = new EffectComposer(renderer);
    const renderPass = new RenderPass(scene, camera);
    composer.addPass(renderPass);
    const outline = new OutlinePass(
      new THREE.Vector2(el.clientWidth || 1, el.clientHeight || 1), scene, camera);
    outline.visibleEdgeColor.setHex(SELECTED_COLOUR);
    outline.hiddenEdgeColor.setHex(SELECTED_COLOUR).multiplyScalar(0.35);
    outline.edgeStrength = 4.5;
    outline.edgeGlow = 0;
    outline.edgeThickness = 1.2;
    outline.pulsePeriod = 0;
    const ghostOutline = new OutlinePass(
      new THREE.Vector2(el.clientWidth || 1, el.clientHeight || 1), scene, camera);
    ghostOutline.visibleEdgeColor.setHex(0xd55e00);
    ghostOutline.hiddenEdgeColor.setHex(0xd55e00).multiplyScalar(0.45);
    ghostOutline.edgeStrength = 2.5;
    ghostOutline.edgeGlow = 0;
    ghostOutline.edgeThickness = 1.0;

    composer.addPass(outline);
    composer.addPass(ghostOutline);
    composer.addPass(new OutputPass());

    api.current = { renderer, scene, perspective: camera, camera, controls, people, traj, heat, robot, avatars, gizmo, site, markers: null, composer, render: renderPass, outline, domain, c1, c2, c3, c4, c5, c6, ghostOutline };
    live = api.current;
    setGeneration((g) => g + 1);

    const ray = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    let downAt: { x: number; y: number } | null = null;
    const onDown = (e: PointerEvent) => { downAt = { x: e.clientX, y: e.clientY }; };
    const onUp = (e: PointerEvent) => {
      const from = downAt;
      downAt = null;
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) > 4) return;
      const a = api.current;
      if (!a) return;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(((e.clientX - r.left) / r.width) * 2 - 1,
              -((e.clientY - r.top) / r.height) * 2 + 1);
      ray.setFromCamera(ndc, a.camera);
      const targets: THREE.Object3D[] = [a.people.group, a.avatars.group];
      if (a.robot.group.visible) targets.push(a.robot.group);
      if (a.markers?.visible) targets.push(a.markers);
      const shown = (o: THREE.Object3D | null) => {
        for (let n = o; n; n = n.parent) if (!n.visible) return false;
        return true;
      };
      for (const hit of ray.intersectObjects(targets, true)) {
        if (!shown(hit.object)) continue;
        for (let o: THREE.Object3D | null = hit.object; o; o = o.parent) {
          if (typeof o.userData.track === "number") {
            useStore.getState().select({ kind: "person", track: o.userData.track });
            return;
          }
          if (o.userData.pick === "robot") {
            useStore.getState().select({ kind: "robot" });
            return;
          }
          if (typeof o.userData.cameraId === "string") {
            useStore.getState().select({ kind: "camera", id: o.userData.cameraId });
            useStore.getState().revealCamera(o.userData.cameraId);
            openPanel("cameras");
            return;
          }
        }
      }
      useStore.getState().select(null);
    };
    renderer.domElement.addEventListener("pointerdown", onDown);
    renderer.domElement.addEventListener("pointerup", onUp);

    const resize = () => {
      const { clientWidth: w, clientHeight: h } = el;
      if (!w || !h) return;
      renderer.setSize(w, h);
      const a = api.current;
      a?.composer.setSize(w, h);
      a?.outline.setSize(w, h);
      a?.ghostOutline.setSize(w, h);
      a?.c1.setSize(w, h);
      a?.c2.setSize(w, h);
      a?.c3.setSize(w, h);
      a?.c4.setSize(w, h);
      a?.c5.setSize(w, h);
      a?.c6.setSize(w, h);
      resizeCamera(a?.camera ?? camera, w / h, (a?.controls ?? controls).target);
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(el);

    const onLost = (e: Event) => {
      e.preventDefault();
      console.warn("WebGL context lost. The view is black until it is restored.");
    };
    const onRestored = () => {
      console.warn("[viewport] WebGL context restored");
      setGeneration((g) => g + 1);
    };
    renderer.domElement.addEventListener("webglcontextlost", onLost);
    renderer.domElement.addEventListener("webglcontextrestored", onRestored);

    let raf = 0;
    const v = new THREE.Vector3();
    const loop = () => {
      const a = api.current;
      const cam = a?.camera ?? camera;
      if (!useStore.getState().pov) (a?.controls ?? controls).update();
      if (a) {
        a.render.camera = cam;
        a.outline.renderCamera = cam;
        a.composer.render();
      } else {
        renderer.render(scene, cam);
      }

      {
        const w = el.clientWidth, h = el.clientHeight;
        const pad = 12, size = GIZMO_SIZE;
        const a2 = api.current;
        if (a2) {
          a2.gizmo.root.quaternion.copy(cam.quaternion).invert();
          renderer.setScissorTest(true);
          renderer.setViewport(w - size - pad, h - size - pad, size, size);
          renderer.setScissor(w - size - pad, h - size - pad, size, size);
          renderer.render(a2.gizmo.scene, a2.gizmo.camera);
          renderer.setScissorTest(false);
          renderer.setViewport(0, 0, w, h);
        }
      }

      if (badgeNodes.current.size) {
        const w = el.clientWidth, h = el.clientHeight;
        for (const anchor of anchors.current) {
          const node = badgeNodes.current.get(anchor.track);
          if (!node) continue;
          v.set(anchor.x, anchor.y, anchor.z).project(cam);
          const behind = v.z > 1;
          node.style.opacity = behind ? "0" : "1";
          if (behind) continue;
          node.style.transform =
            `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
        }
      }
      if (barNodes.current.size) {
        const w = el.clientWidth, h = el.clientHeight;
        const reach = labelReach(barReach.current);
        const laid: { node: HTMLElement; track: number; x: number; y: number;
                      depth: number }[] = [];
        for (const anchor of barAnchors.current) {
          const node = barNodes.current.get(anchor.track);
          if (!node) continue;
          v.set(anchor.x, anchor.y, anchor.z);
          const depth = v.distanceTo(cam.position);
          v.project(cam);
          const on = v.z <= 1 && depth <= reach;
          node.style.opacity = on ? "1" : "0";
          if (!on) continue;
          const x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
          node.style.transform = `translate(${x}px, ${y}px) translate(-50%, -100%)`;
          laid.push({ node, track: anchor.track, x, y, depth });
        }
        laid.sort((p, q) => Math.round(p.depth * 2) - Math.round(q.depth * 2)
                         || p.track - q.track);
        const kept: typeof laid = [];
        for (const b of laid) {
          let guard = 0;
          while (guard++ < 8
                 && kept.some((k) => Math.abs(k.x - b.x) < BAR_PX_W
                                  && Math.abs(k.y - b.y) < BAR_PX_H)) {
            b.y -= BAR_PX_H;
          }
          b.node.style.transform = `translate(${b.x}px, ${b.y}px) translate(-50%, -100%)`;
          kept.push(b);
        }
      }
      if (groupNodes.current.size) {
        const w = el.clientWidth, h = el.clientHeight;
        const laid: { node: HTMLElement; id: string; x: number; y: number; depth: number }[] = [];
        const seen = new Set<string>();
        for (const anchor of groupAnchors.current) {
          const node = groupNodes.current.get(anchor.id);
          if (!node) continue;
          v.set(anchor.x, anchor.y, anchor.z);
          const depth = v.distanceTo(cam.position);
          v.project(cam);
          const behind = v.z > 1;
          node.style.visibility = behind ? "hidden" : "visible";
          if (behind) continue;
          let x = ((v.x + 1) / 2) * w, y = ((1 - v.y) / 2) * h;
          const was = groupScreen.current.get(anchor.id);
          if (was && Math.hypot(x - was.x, y - was.y) <= GROUP_SNAP_PX) {
            x = was.x + (x - was.x) * (1 - GROUP_SMOOTH);
            y = was.y + (y - was.y) * (1 - GROUP_SMOOTH);
          }
          groupScreen.current.set(anchor.id, { x, y });
          seen.add(anchor.id);
          laid.push({ node, id: anchor.id, x, y, depth });
        }
        for (const id of [...groupScreen.current.keys()]) {
          if (!seen.has(id)) groupScreen.current.delete(id);
        }
        laid.sort((p, q) => Math.round(p.depth * 2) - Math.round(q.depth * 2)
                         || (p.id < q.id ? -1 : 1));
        const kept: typeof laid = [];
        for (const b of laid) {
          let guard = 0;
          while (guard++ < 8
                 && kept.some((k) => Math.abs(k.x - b.x) < GROUP_PX_W
                                  && Math.abs(k.y - b.y) < GROUP_PX_H)) {
            b.y -= GROUP_PX_H;
          }
          b.node.style.transform =
            `translate(${b.x}px, ${b.y}px) translate(-50%, -100%)`;
          kept.push(b);
        }
      }
      if (ghostNodes.current.size) {
        const w = el.clientWidth, h = el.clientHeight;
        const laid: { node: HTMLElement; x: number; y: number }[] = [];
        for (const anchor of ghostAnchors.current) {
          const node = ghostNodes.current.get(anchor.id);
          if (!node) continue;
          v.set(anchor.x, anchor.y, anchor.z).project(cam);
          const behind = v.z > 1;
          node.style.visibility = behind ? "hidden" : "visible";
          if (behind) continue;
          laid.push({ node, x: ((v.x + 1) / 2) * w, y: ((1 - v.y) / 2) * h });
        }
        const kept: typeof laid = [];
        for (const b of laid) {
          let guard = 0;
          while (guard++ < 8
                 && kept.some((k) => Math.abs(k.x - b.x) < GHOST_PX_W
                                  && Math.abs(k.y - b.y) < GHOST_PX_H)) {
            b.y -= GHOST_PX_H;
          }
          b.node.style.transform = `translate(${b.x}px, ${b.y}px) translate(-50%, -50%)`;
          kept.push(b);
        }
      }
      if (onsetNodes.current.size) {
        const w = el.clientWidth, h = el.clientHeight;
        for (const anchor of onsetAnchors.current) {
          const node = onsetNodes.current.get(anchor.id);
          if (!node) continue;
          v.set(anchor.x, anchor.y, anchor.z).project(cam);
          const behind = v.z > 1;
          node.style.visibility = behind ? "hidden" : "visible";
          if (behind) continue;
          node.style.opacity = String(C5_DIM + (1 - C5_DIM) * anchor.emphasis);
          node.style.transform =
            `translate(${((v.x + 1) / 2) * w}px, ${((1 - v.y) / 2) * h}px) translate(-50%, -100%)`;
        }
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      renderer.render(scene, api.current?.camera ?? camera);
      cancelAnimationFrame(raf);
      loop();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      cancelAnimationFrame(raf); ro.disconnect(); controls.dispose();
      document.removeEventListener("visibilitychange", onVisible);
      renderer.domElement.removeEventListener("webglcontextlost", onLost);
      renderer.domElement.removeEventListener("webglcontextrestored", onRestored);
      renderer.domElement.removeEventListener("pointerdown", onDown);
      renderer.domElement.removeEventListener("pointerup", onUp);
      people.dispose(); traj.dispose(); heat.dispose(); robot.dispose(); avatars.dispose();
      gizmo.dispose();
      domain.dispose();
      c1.dispose(); c2.dispose(); c3.dispose(); c4.dispose(); c5.dispose(); c6.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      el.removeChild(renderer.domElement);
      api.current = null;
      live = null;
    };
  }, [dark]);

  const robotId = useStore((s) => s.robot);
  const palette = useStore((s) => s.palette);
  const [footprint, setFootprint] = useState<[number, number][]>([]);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    setFootprint([]);
    void a.robot.use(robotId).then(() => setFootprint(a.robot.footprintLocal));
  }, [robotId, generation]);

  const projection = useStore((s) => s.projection);
  useEffect(() => {
    const a = api.current;
    if (!a) return;
    const el = host.current;
    const aspect = el && el.clientHeight ? el.clientWidth / el.clientHeight : 1;
    const wanted: Projection = projection;
    const isOrtho = !(a.camera as THREE.PerspectiveCamera).isPerspectiveCamera;
    if ((wanted === "orthographic") === isOrtho) return;

    if (wanted === "orthographic") {
      a.camera = makeOrthographic(a.perspective, a.controls.target, aspect);
    } else {
      syncPerspective(a.perspective, a.camera as THREE.OrthographicCamera, a.controls.target);
      a.perspective.aspect = aspect;
      a.perspective.updateProjectionMatrix();
      a.camera = a.perspective;
    }
    const target = a.controls.target.clone();
    a.controls.dispose();
    const c = new OrbitControls(a.camera, a.renderer.domElement);
    c.enableDamping = true;
    c.dampingFactor = 0.08;
    c.maxPolarAngle = Math.PI / 2 - 0.02;
    c.screenSpacePanning = false;
    c.minDistance = 3;
    c.maxDistance = 120;
    const d0 = a.perspective.position.distanceTo(target) || 20;
    c.minZoom = d0 / 120;
    c.maxZoom = d0 / 3;
    c.target.copy(target);
    c.update();
    a.controls = c;
    a.renderer.render(a.scene, a.camera);
  }, [projection, generation]);

  const calibration = useStore(calibrationInForce);
  useEffect(() => {
    const a = api.current;
    if (!a || !calibration) return;
    if (a.markers) {
      a.scene.remove(a.markers);
      a.markers.traverse((o) => {
        const m = o as THREE.Mesh;
        m.geometry?.dispose?.();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        for (const x of Array.isArray(mat) ? mat : [mat]) disposeMaterial(x);
      });
    }
    a.markers = buildCameraMarkers(calibration, CAMERA_META, singleOf(palette.cameras));
    a.scene.add(a.markers);
  }, [calibration, generation, palette]);

  const viz = useStore((s) => s.viz);
  const coverageRef = useRef<ReturnType<typeof buildCoverage> | null>(null);

  useEffect(() => {
    const a = api.current;
    if (!a || !calibration) return;
    const old = a.scene.getObjectByName("coverage");
    if (old) { a.scene.remove(old); }
    coverageRef.current?.dispose();
    coverageRef.current = null;
    if (!viz.coverage) return;

    const built = buildCoverage(calibration, CAMS_ORDER);
    built.mesh.name = "coverage";
    a.scene.add(built.mesh);
    coverageRef.current = built;
    return () => {
      const m = a.scene.getObjectByName("coverage");
      if (m) a.scene.remove(m);
      built.dispose();
      if (coverageRef.current === built) coverageRef.current = null;
    };
  }, [calibration, generation, viz.coverage]);

  const dataset = useStore((s) => s.dataset);
  const peopleShown = useStore((s) => s.peopleShown);
  const bodyMotion = useStore((s) => s.bodyMotion);
  const hiddenBy = useStore((s) => s.hiddenBy);
  const recordingId = useStore((s) => s.recording.id);
  const shows = useMemo(() => {
    if (!dataset) return () => false;
    const marked = [...dataset.tracks.values()].some((t) => t.focus);
    if (peopleShown !== "focus" || !marked) return () => true;
    return (id: number) => Boolean(dataset.tracks.get(id)?.focus);
  }, [dataset, peopleShown]);
  const conceptId = useStore((s) => s.conceptId);
  const [c6Focus, setC6Focus] = useState<number | null>(null);
  const [c6Replies, setC6Replies] = useState<Set<Reaction>>(() => new Set(ALL_REACTIONS));
  const [c6Branches, setC6Branches] = useState<Set<Branch>>(() => new Set(ALL_BRANCHES));
  const peopleSingle = useMemo<Single>(() =>
    conceptId === "C2" ? C2_BODY
      : conceptId === "C6"
        ? (id: number) => (id === c6Focus ? null : C6_CROWD)
        : singleOf(palette.people),
    [conceptId, c6Focus, palette.people]);

  const [c1Model, setC1Model] = useState<Perception>(FALLBACK);
  const [c1Rows, setC1Rows] = useState<{ noticed: Coded[]; reactions: Coded[] }>(
    { noticed: [], reactions: [] });
  const sceneId = useStore((s) => s.recording.id);
  const robotId2 = useStore((s) => s.recording.robot);
  useEffect(() => {
    if (conceptId !== "C1") return;
    let dead = false;
    void loadPerception(robotId2).then(({ model }) => { if (!dead) setC1Model(model); });
    void loadAnnotations<{ noticed?: Coded[]; reactions?: Coded[] }>("attention").then((raw) => {
      if (dead || !raw) return;
      setC1Rows({ noticed: raw.noticed ?? [], reactions: raw.reactions ?? [] });
    }).catch(() => {  });
    return () => { dead = true; };
  }, [conceptId, robotId2]);
  const c2Rows = useStore((st) => st.behaviors);
  const c2Params = useStore((st) => st.c2Params);
  const setC2Params = useStore((st) => st.setC2Params);
  const setC2Rows = useStore((st) => st.setBehaviors);
  useEffect(() => {
    if ((conceptId !== "C2" && conceptId !== "C6") || c2Rows.length) return;
    let dead = false;
    void loadLanes().then(({ rows }) => { if (!dead) setC2Rows(rows); });
    return () => { dead = true; };
  }, [conceptId, c2Rows.length, setC2Rows]);
  const c2ByPerson = useMemo(() => byPerson(c2Rows, sceneId), [c2Rows, sceneId]);

  const activeConcept = conceptId ? conceptById(conceptId) : null;
  const codedAt = useStore((s) => s.time);
  const c1Coded = useMemo(() => {
    const held = (rows: Coded[], cumulative: boolean) => {
      const m = new Map<number, number>();
      for (const r of rows) {
        if ((r.scene_id ?? r.run_id) !== sceneId) continue;
        const t0 = Number(r.t_start), t1 = Number(r.t_end);
        if (!(codedAt >= t0 && (cumulative || codedAt <= t1))) continue;
        const id = Number(r.person_id);
        if (!Number.isFinite(id)) continue;
        m.set(id, Math.max(m.get(id) ?? 0, Number(r.confidence ?? 1)));
      }
      return m;
    };
    return { noticed: held(c1Rows.noticed, false), reacted: held(c1Rows.reactions, true),
             reacting: held(c1Rows.reactions, false) };
  }, [c1Rows, sceneId, codedAt]);
  const framed = useRef<string | null>(null);
  const view = useStore((s) => s.recording.view);
  const selected = useStore((s) => selectedTrackOf(s.selection));
  const selection = useStore((s) => s.selection);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    a.site.children.forEach((o) => { if (o.userData.reference) o.visible = viz.reference; });

    if (!dataset) {
      a.traj.set([], null);
      a.heat.set([]);
      if (framed.current !== "site") {
        framed.current = "site";
        const cx = SITE.length * 0.45;
        a.controls.target.set(cx, 0, 1.2);
        a.camera.position.set(-SITE.length * 0.16, -SITE.width * 1.15,
                              SITE.width * 0.62);
        a.controls.update();
      }
      return;
    }

    const paths = [...dataset.tracks.values()]
      .map((t) => ({ id: t.id, pts: smooth(usable(t.samples), dataset.fps) }))
      .filter((t) => t.pts.length > 8);

    if (view) {
      if (framed.current !== sceneId) {
        framed.current = sceneId;
        a.controls.target.set(...view.target);
        a.camera.position.set(...view.position);
        a.controls.update();
      }
    } else if (paths.length && framed.current !== "data") {
      framed.current = "data";
      const xs = paths.flatMap((p) => p.pts.map((q) => q.x));
      const ys = paths.flatMap((p) => p.pts.map((q) => q.y));
      const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
      const cy = (Math.min(...ys) + Math.max(...ys)) / 2;
      const span = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), 8);
      a.controls.target.set(cx, cy, 1);
      a.camera.position.set(cx - span * 0.55, cy - span * 1.15, span * 0.7 + 4);
      a.controls.update();
    }

    a.traj.set(viz.trajectories ? paths : [], selected, peopleSingle,
               conceptId ? TRAJ_UNDER_CONCEPT : 1);
    a.traj.group.visible = viz.trajectories;

    if (viz.heatmap) {
      const all = paths.flatMap((p) => p.pts);
      const step = Math.max(1, Math.ceil(all.length / 3500));
      const kept = all.filter((_, i) => i % step === 0);
      const intensity = Math.min(0.09, 22 / Math.max(kept.length, 1));
      a.heat.set(kept.map((d) => ({ x: d.x, y: d.y, radius: 1.1, intensity })));
    } else {
      a.heat.set([]);
    }
  }, [dataset, viz.trajectories, viz.heatmap, viz.reference, selected, generation, palette,
      conceptId, peopleSingle]);

  const route = useStore((s) => s.route);

  const c3Params = useStore((st) => st.c3Params);
  const setC3Params = useStore((st) => st.setC3Params);
  const c3Rows = useStore((st) => st.groups);
  const setC3Rows = useStore((st) => st.setGroups);
  useEffect(() => {
    if (conceptId !== "C3" || c3Rows.length) return;
    let dead = false;
    void loadGroups().then(({ rows }) => { if (!dead) setC3Rows(rows); });
    return () => { dead = true; };
  }, [conceptId, c3Rows.length, setC3Rows]);
  const c3 = useStore((st) => st.c3Series);
  const setC3 = useStore((st) => st.setC3Series);
  useEffect(() => {
    if (conceptId !== "C3" || !dataset || !footprint.length) { setC3(null); return; }
    const mine: Group[] = c3Rows.filter((g) => g.scene_id === sceneId);
    setC3(computeC3(dataset, route, footprint, mine, c3Params));
  }, [conceptId, dataset, route, footprint, c3Rows, sceneId, c3Params, setC3]);

  const actions = useStore((st) => st.robotActions);
  const [c4Coded, setC4Coded] = useState<Deviations>({});
  useEffect(() => {
    if (conceptId !== "C4") return;
    let dead = false;
    void loadDeviations().then((d) => { if (!dead) setC4Coded(d); });
    return () => { dead = true; };
  }, [conceptId]);
  const c4Params = useStore((st) => st.c4Params);
  const setC4Params = useStore((st) => st.setC4Params);
  const recordingNow = useStore((st) => st.recording);

  const c4Ribbons = useMemo(() => {
    if (conceptId !== "C4" || !dataset) {
      return { people: new Map<number, Ribbon>(), robot: null as Ribbon | null };
    }
    const distance = (t: number, x: number, y: number) => {
      const pose = route ? robotAt(route, t) : null;
      return pose ? Math.hypot(x - pose.x, y - pose.y) : Infinity;
    };
    const acted = Math.min(...actions
      .filter((a) => a.run_id === sceneId && a.t_start > 0)
      .map((a) => a.t_start), Infinity);
    const from = Number.isFinite(acted) ? acted : 0;
    const coded = c4Coded.scenes?.[sceneId] ?? null;
    const named = new Map((coded?.people ?? []).map((r) => [r.person, r.from]));
    const people = new Map<number, Ribbon>();
    for (const [id, track] of dataset.tracks) {
      if (!shows(id)) continue;
      const own = named.get(id);
      if (own === undefined && coded?.only) continue;
      const chordBaseline = coded?.baseline === "chord";
      const r = own === undefined
        ? ribbon(track.samples, dataset.fps, distance, c4Params.dNearM, from, chordBaseline)
        : ribbon(track.samples, dataset.fps, distance, Infinity, own, chordBaseline);
      if (r) people.set(id, r);
    }
    let robot: Ribbon | null = null;
    if (route) {
      const step = 1 / (dataset.fps || 25);
      const path: { frame: number; x: number; y: number }[] = [];
      for (let f = 0; f < dataset.frameCount; f++) {
        const pose = robotAt(route, f * step);
        if (pose) path.push({ frame: f, x: pose.x, y: pose.y });
      }
      const nearestPerson = (t: number, x: number, y: number) => {
        const f = Math.round(t * dataset.fps);
        let best = Infinity;
        for (const track of dataset.tracks.values()) {
          const q = track.samples.find((v) => v.frame === f);
          if (q) best = Math.min(best, Math.hypot(q.x - x, q.y - y));
        }
        return best;
      };
      if (coded?.robotBand !== false) {
        robot = ribbon(path, dataset.fps, nearestPerson, c4Params.dNearM, from);
      }
    }
    return { people, robot };
  }, [conceptId, dataset, route, c4Params.dNearM, shows, actions, sceneId, c4Coded]);

  const c5Params = useStore((st) => st.c5Params);
  const setC5Params = useStore((st) => st.setC5Params);
  const setActions = useStore((st) => st.setRobotActions);
  const setOnsets = useStore((st) => st.setOnsets);
  useEffect(() => {
    if (!["C4", "C5", "C6"].includes(conceptId ?? "") || actions.length) return;
    let dead = false;
    void loadActions().then(({ rows }) => { if (!dead) setActions(rows); });
    return () => { dead = true; };
  }, [conceptId, actions.length, setActions]);

  const [c5Coded, setC5Coded] = useState<CodedOnsets>({});
  useEffect(() => {
    if (conceptId !== "C5") return;
    let dead = false;
    void loadCodedOnsets().then((d) => { if (!dead) setC5Coded(d); });
    return () => { dead = true; };
  }, [conceptId]);

  const c5Onsets = useMemo<Onset[]>(() => {
    if (conceptId !== "C5" || !dataset || !route) return [];
    const mine = actions.filter((a) => a.run_id === sceneId);
    const pose = (t: number) => robotAt(route, t);
    const coded = c5Coded.scenes?.[sceneId];
    const codedRows = (coded?.people ?? []).filter((r) => shows(r.person));
    const fromCoding = codedRows.length
      ? codedOnsets(codedRows, dataset.tracks, dataset.fps, pose, mine) : [];
    const named0 = new Set(codedRows.map((r) => r.person));
    if (coded?.only) {
      const none = [...dataset.tracks.keys()].filter((id) => shows(id) && !named0.has(id))
        .map((id) => ({ track: id, at: null, reference: 0, ownReference: false,
                        lag: null, action: null, sector: null, closest: null } as Onset));
      return [...fromCoding, ...none];
    }

    const table = referenceTable([...dataset.tracks.values()], dataset.fps, pose, c5Params);
    const out: Onset[] = [...fromCoding];
    for (const [id, track] of dataset.tracks) {
      if (!shows(id) || named0.has(id)) continue;
      const s0 = track.samples;
      const span = (s0[s0.length - 1].frame - s0[0].frame) / dataset.fps;
      let walked = 0;
      for (let i = 1; i < s0.length; i++) {
        walked += Math.hypot(s0[i].x - s0[i - 1].x, s0[i].y - s0[i - 1].y);
      }
      out.push(onsetOf(id, s0, dataset.fps, pose, mine, c5Params,
                       referenceFor(table, span > 0 ? walked / span : 0)));
    }
    return out.sort((a, b) => (a.at ? a.at.t : Infinity) - (b.at ? b.at.t : Infinity));
  }, [conceptId, dataset, route, actions, sceneId, c5Params, shows, c5Coded]);
  useEffect(() => { setOnsets(conceptId === "C5" ? c5Onsets : []); },
            [conceptId, c5Onsets, setOnsets]);

  const allRecordings = useStore((st) => st.recordings);

  const setDeviation = useStore((st) => st.setDeviations);
  useEffect(() => {
    if (conceptId !== "C4") { setDeviation([]); return; }
    const rows = [...c4Ribbons.people]
      .map(([track, r]) => ({ id: `Person ${track}`, track: track as number | null, ribbon: r }))
      .sort((a, b) => (b.ribbon.steps[b.ribbon.peak]?.deviation ?? 0)
                    - (a.ribbon.steps[a.ribbon.peak]?.deviation ?? 0));
    if (c4Ribbons.robot) {
      rows.unshift({ id: "The robot", track: null, ribbon: c4Ribbons.robot });
    }
    setDeviation(rows);
  }, [conceptId, c4Ribbons, setDeviation]);

  useEffect(() => {
    api.current?.robot.showPath(route, viz.robotPath);
  }, [route, viz.robotPath, generation]);

  const pov = useStore((s) => s.pov);
  const povMode = useStore((s) => s.povMode);
  const look = useRef({ yaw: 0, pitch: -0.05, distance: 4.5 });
  const povAnchor = useRef<
    { x: number; y: number; h: number; z: number; pitch?: number } | null>(null);

  const applyPov = useCallback(() => {
    const a = api.current;
    const at = povAnchor.current;
    if (!a || !at) return;
    const { yaw: dy, pitch: dp, distance } = look.current;
    const yaw = at.h + dy;
    const pitch = (at.pitch ?? 0) + dp;
    const dir = new THREE.Vector3(
      Math.cos(pitch) * Math.cos(yaw),
      Math.cos(pitch) * Math.sin(yaw),
      Math.sin(pitch),
    );
    a.camera.up.set(0, 0, 1);
    if (useStore.getState().povMode === "first") {
      a.camera.position.set(at.x, at.y, at.z);
      a.camera.lookAt(at.x + dir.x, at.y + dir.y, at.z + dir.z);
    } else {
      a.camera.position.set(
        at.x - dir.x * distance,
        at.y - dir.y * distance,
        Math.max(0.35, at.z - dir.z * distance + distance * 0.22),
      );
      a.camera.lookAt(at.x, at.y, at.z);
    }
  }, []);
  const saved = useRef<{
    position: THREE.Vector3; quaternion: THREE.Quaternion;
    target: THREE.Vector3; up: THREE.Vector3;
  } | null>(null);

  useEffect(() => {
    const a = api.current;
    if (!a || !pov) return;
    const el = a.renderer.domElement;
    let from: { x: number; y: number } | null = null;

    const down = (e: PointerEvent) => { from = { x: e.clientX, y: e.clientY }; };
    const move = (e: PointerEvent) => {
      if (!from) return;
      const l = look.current;
      l.yaw -= ((e.clientX - from.x) / Math.max(el.clientWidth, 1)) * Math.PI;
      l.pitch -= ((e.clientY - from.y) / Math.max(el.clientHeight, 1)) * Math.PI * 0.6;
      l.pitch = Math.max(-1.45, Math.min(1.45, l.pitch));
      from = { x: e.clientX, y: e.clientY };
      applyPov();
    };
    const up = () => { from = null; };
    const wheel = (e: WheelEvent) => {
      if (povMode !== "third") return;
      e.preventDefault();
      const l = look.current;
      l.distance = Math.max(1.2, Math.min(14, l.distance * (e.deltaY > 0 ? 1.1 : 1 / 1.1)));
      applyPov();
    };

    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    return () => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
    };
  }, [pov, povMode, applyPov]);

  useEffect(() => { if (pov) applyPov(); }, [povMode, pov, applyPov]);

  useEffect(() => {
    const a = api.current;
    if (!a) return;
    if (pov) {
      if (!saved.current) look.current = { yaw: 0, pitch: -0.05, distance: 4.5 };
      if (!saved.current) {
        saved.current = {
          position: a.camera.position.clone(),
          quaternion: a.camera.quaternion.clone(),
          target: a.controls.target.clone(),
          up: a.camera.up.clone(),
        };
      }
      a.controls.enabled = false;
    } else if (saved.current) {
      const was = saved.current;
      saved.current = null;
      a.camera.position.copy(was.position);
      a.camera.quaternion.copy(was.quaternion);
      a.camera.up.copy(was.up);
      a.controls.target.copy(was.target);
      a.controls.enabled = true;
      a.controls.update();
    }
  }, [pov, generation]);

  const bodies3d = useMemo(() => {
    api.current?.avatars.forget();
    api.current?.people.forget();
    const byTrack = new Map<number, { byFrame: Map<number, Detection>; bodies: Body[] }>();
    if (!dataset) return byTrack;
    for (const t of dataset.tracks.values()) {
      const byFrame = new Map<number, Detection>();
      const bodies: Body[] = [];
      let lastPt: number | undefined;
      for (const d of smooth(usable(t.samples), dataset.fps)) {
        byFrame.set(d.frame, d);
        if (d.pt === undefined || !d.pose) continue;
        if (d.pt === lastPt) continue;
        bodies.push({ pt: d.pt, pose: d.pose });
        lastPt = d.pt;
      }
      bodies.sort((x, y) => x.pt - y.pt);
      byTrack.set(t.id, { byFrame, bodies });
    }
    return byTrack;
  }, [dataset]);

  const outlined = useRef<THREE.Object3D[]>([]);

  const time = useStore((s) => s.time);

  const c6Params = useStore((st) => st.c6Params);
  const setC6Params = useStore((st) => st.setC6Params);
  const branch = useStore((st) => st.branch);
  const setBranch = useStore((st) => st.setBranch);
  const [alternatives, setAlternatives] = useState<Map<string, Alternatives>>(new Map());
  useEffect(() => {
    if (conceptId !== "C6" || alternatives.size) return;
    let dead = false;
    void loadAlternatives().then((m) => { if (!dead) setAlternatives(m); });
    return () => { dead = true; };
  }, [conceptId, alternatives.size]);
  useEffect(() => {
    if (conceptId !== "C6" || actions.length) return;
    let dead = false;
    void loadActions().then(({ rows }) => { if (!dead) setActions(rows); });
    return () => { dead = true; };
  }, [conceptId, actions.length, setActions]);
  useEffect(() => { if (conceptId !== "C6") setBranch(null); }, [conceptId, setBranch]);

  const [limits, setLimits] = useState(() => kinematicsFrom([]));
  useEffect(() => {
    if (conceptId !== "C6") return;
    let dead = false;
    const mine = allRecordings.filter((r) => r.route && r.robot === recordingNow.robot);
    void Promise.all(mine.map((r) => loadRoute(r.route!)))
      .then((rs) => { if (!dead) setLimits(kinematicsFrom(rs.filter(Boolean) as Route[])); });
    return () => { dead = true; };
  }, [conceptId, allRecordings, recordingNow.robot]);

  const playingNow = useStore((st) => st.playing);
  const c6 = useMemo(() => {
    if (conceptId !== "C6" || playingNow || !dataset || !route) return null;
    const alt = alternatives.get(sceneId) ?? alternatives.get("*");
    if (!alt) return null;
    const fallback = alternatives.get("*");
    const pose = robotAt(route, time);
    if (!pose) return null;
    const mine = actions.filter((a) => a.run_id === sceneId);
    const live = mine.find((a) => a.t_start <= time && a.t_end >= time);
    const durations = actions.map((a) => a.t_end - a.t_start).sort((a, b) => a - b);
    const median = durations.length ? durations[Math.floor(durations.length / 2)] : 3;
    const actual: Branch = branchAt(mine, time, median);
    const window = Math.max(live ? live.t_end - live.t_start : median, 4);

    const marked = [...dataset.tracks.values()].some((t) => t.focus);
    const wanted = (alt.person ?? fallback?.person) ?? null;
    const near: { track: number; x: number; y: number; vx: number; vy: number;
                  height: number; range: number; pose?: number[][][]; facing: number;
                  posture?: string }[] = [];
    const frame = Math.round(time * dataset.fps);
    const back = Math.max(0, frame - Math.round(dataset.fps / 5));
    for (const [track, t] of dataset.tracks) {
      const named = track === wanted;
      if (!named && peopleShown === "focus" && marked && !t.focus) continue;
      const here = bodies3d.get(track)?.byFrame.get(frame);
      if (!here) continue;
      const range = Math.hypot(here.x - pose.x, here.y - pose.y);
      if (!named && range > c6Params.dNearM) continue;
      const before = bodies3d.get(track)?.byFrame.get(back);
      const dt = (frame - back) / dataset.fps || 1;
      near.push({ track, x: here.x, y: here.y,
                  vx: before ? (here.x - before.x) / dt : 0,
                  vy: before ? (here.y - before.y) / dt : 0,
                  height: t.height && t.height > 0.6 ? t.height : 1.75, range,
                  pose: here.pose, facing: here.facing, posture: t.posture });
    }
    near.sort((a, b) => a.range - b.range);
    if (wanted !== null) {
      const i = near.findIndex((p) => p.track === wanted);
      if (i > 0) near.unshift(...near.splice(i, 1));
    }
    if (!near.length) return null;

    const beforePose = robotAt(route, Math.max(time - 0.4, 0));
    const now = beforePose
      ? Math.hypot(pose.x - beforePose.x, pose.y - beforePose.y) / 0.4 : 0;
    let typical = now;
    if (now < 0.15) {
      const speeds: number[] = [];
      for (let t = 0; t + 0.4 <= dataset.frameCount / dataset.fps; t += 0.4) {
        const a = robotAt(route, t), b = robotAt(route, t + 0.4);
        if (a && b) speeds.push(Math.hypot(b.x - a.x, b.y - a.y) / 0.4);
      }
      speeds.sort((a, b) => a - b);
      typical = speeds.length ? speeds[Math.floor(speeds.length * 0.75)] : 0.4;
    }

    const shown: Branch = branch ?? actual;
    const whose = attentionStageAt(c2ByPerson.get(near[0].track) ?? [], time, 0);
    const whereWhen = (t: number) => {
      const r = robotAt(route, t);
      const f = Math.round(t * dataset.fps);
      const p = bodies3d.get(near[0].track)?.byFrame.get(f);
      const b = bodies3d.get(near[0].track)?.byFrame
        .get(Math.max(0, f - Math.round(dataset.fps / 5))) ?? p;
      const rb = robotAt(route, Math.max(0, t - 0.4));
      if (!r || !p || !b) return null;
      const v = rb ? Math.hypot(r.x - rb.x, r.y - rb.y) / 0.4 : 0;
      return {
        person: { x: p.x, y: p.y, vx: (p.x - b.x) * 5, vy: (p.y - b.y) * 5 },
        robot: { x: r.x, y: r.y, vx: Math.cos(r.heading) * v, vy: Math.sin(r.heading) * v },
      };
    };
    let open = false;
    for (let t = time; t >= Math.max(0, time - EVADE_HOLD_S) - 1e-6 && !open; t -= 0.25) {
      const w = whereWhen(t);
      if (w && mayStepAside(w.person, w.robot, window)) open = true;
    }
    const past = goneBy((t) => robotAt(route, t),
                        (t) => bodies3d.get(near[0].track)?.byFrame
                                 .get(Math.round(t * dataset.fps)) ?? null,
                        time);
    const mayEvade = !past && open;
    const replies = repliesFor(alt, fallback, shown, whose ? whose.stage : null, mayEvade);
    const branches = alt.robot.some((b) => b.action === actual)
      ? alt.robot
      : fallback?.robot.some((b) => b.action === actual) ? fallback.robot : alt.robot;
    return { pose, actual, shown, window, near, speed: Math.max(typical, 0.25),
             branches, replies };
  }, [conceptId, playingNow, dataset, route, time, actions, sceneId,
      bodies3d, c6Params, branch, alternatives, peopleShown, c2ByPerson]);
  const bodies = useStore((s) => s.bodies);
  const gazeOwnsHeat = useRef(false);
  useEffect(() => {
    const a = api.current;
    if (!a) return;

    const present: Detection[] = [];
    if (dataset) {
      const exact = time * dataset.fps;
      const f0 = Math.floor(exact);
      const w = exact - f0;
      const marked = [...dataset.tracks.values()].some((t) => t.focus);
      const struck = new Set(hiddenBy[recordingId] ?? []);
      for (const [id, { byFrame, bodies }] of bodies3d.entries()) {
        const track = dataset.tracks.get(id);
        if (peopleShown === "focus" && marked && !track?.focus) continue;
        if (struck.has(id)) continue;
        const who = { height: track?.height, posture: track?.posture, attention: track?.attention };
        const a = byFrame.get(f0);
        const b = byFrame.get(f0 + 1);
        const reach = Math.round(dataset.fps / 4);
        const p0 = byFrame.get(f0 - reach) ?? byFrame.get(f0 - 1) ?? a;
        const p1 = byFrame.get(f0 + reach) ?? byFrame.get(f0 + 1) ?? b ?? a;
        const dtv = p0 && p1 && p1.frame !== p0.frame ? (p1.frame - p0.frame) / dataset.fps : 0;
        const travel = dtv > 0 && p0 && p1
          ? { vx: (p1.x - p0.x) / dtv, vy: (p1.y - p0.y) / dtv } : { vx: 0, vy: 0 };
        if (a && b && w > 0) {
          let turn = b.facing - a.facing;
          turn -= Math.round(turn / (2 * Math.PI)) * 2 * Math.PI;
          present.push({ ...a, ...who, ...travel,
            x: a.x + (b.x - a.x) * w,
            y: a.y + (b.y - a.y) * w,
            facing: a.facing + turn * w,
            sigma: a.sigma + (b.sigma - a.sigma) * w,
            ...bodyAt(bodies, time, a),
          });
        } else if (a) present.push({ ...a, ...who, ...travel, ...bodyAt(bodies, time, a) });
        else {
          const d = byFrame.get(Math.round(exact));
          if (d) present.push({ ...d, ...who, ...travel, ...bodyAt(bodies, time, d) });
        }
      }
    }
    const avatars = bodies === "avatar" && a.avatars.ready;
    ghostSource.current.meshes = avatars;
    ghostSource.current.robotId = robotId;
    a.people.group.visible = !avatars;
    a.avatars.group.visible = avatars;
    const bodySingle = peopleSingle;
    const robotPose = route ? robotAt(route, time) : null;
    if (avatars) a.avatars.update(present, selected, bodySingle, time, bodyMotion,
                               robotPose ? { x: robotPose.x, y: robotPose.y, heading: robotPose.heading,
                                           w: ROBOTS[robotId].size[0], l: ROBOTS[robotId].size[1] } : null);
    a.people.update(present, { showUncertainty: viz.uncertainty, selected, single: bodySingle });
    a.robot.place(robotPose);

    if (conceptId === "C1") {
      const here = present.map((p) => ({ track: p.track, x: p.x, y: p.y, height: p.height }));
      const pose = robotPose
        ? { x: robotPose.x, y: robotPose.y, heading: robotPose.heading }
        : null;
      const rows = perceivable(present, pose, c1Model);
      a.c1.update(here, pose, rows, c1Model, c1Coded.noticed, c1Coded.reacted,
                  c1Coded.reacting, time);
      const unseen = new Set(rows.filter((r) => !r.perceivable).map((r) => r.track));
      a.ghostOutline.selectedObjects = a.avatars.meshesFor(unseen);
      a.avatars.showAsOutlineOnly(unseen);
    } else {
      a.c1.update([], null, [], c1Model, new Map(), new Map(), new Map(), 0);
      a.ghostOutline.selectedObjects = [];
      a.avatars.showAsOutlineOnly(new Set());
    }

    if (conceptId === "C2" && dataset) {
      const placed: Placed[] = [];
      for (const [track, rows] of c2ByPerson) {
        const body = bodies3d.get(track);
        if (!body) continue;
        for (const row of startedBy(rows, time)) {
          const at = body.byFrame.get(Math.round(row.t_start * dataset.fps));
          if (at) placed.push({ row, x: at.x, y: at.y });
        }
      }
      const attending: Attending[] = [];
      for (const p of present) {
        const rows = c2ByPerson.get(p.track);
        if (!rows?.length) continue;
        const st = attentionStageAt(rows, time, c2Params.relevanceMinStage);
        const top = st.live.reduce((best, r) => {
          const lane = laneById(r.event_type);
          return lane && lane.stage > best ? lane.stage : best;
        }, 0);
        attending.push({ track: p.track, x: p.x, y: p.y, height: p.height,
                         stage: st.stage, running: top, confidence: st.confidence });
      }
      const pose = robotPose ? { x: robotPose.x, y: robotPose.y, heading: robotPose.heading } : null;
      a.c2.update(placed, attending, pose, c2Dots, c2Params.relevanceMinStage);
    } else {
      a.c2.update([], [], null, [], 0);
    }

    if (conceptId === "C3" && c3 && dataset && robotPose) {
      const step = time - lastC3Time.current;
      if (step < 0 || step > 0.5) {
        withUntil.current.clear();
        lastGroups.current = [];
        groupScreen.current.clear();
      }
      lastC3Time.current = time;
      const pose = { x: robotPose.x, y: robotPose.y, heading: robotPose.heading };

      const zones: Zone[] = [];
      const clusters: { idx: number[]; id: string; coded: boolean; confidence: number }[] = [];
      {
        const near = (a: number, b: number) =>
          Math.hypot(present[a].x - present[b].x, present[a].y - present[b].y) <= GROUP_NEAR_M;
        const left = present.map((_, i) => i)
          .sort((a, b) => present[a].track - present[b].track);
        const taken = new Set<number>();
        for (const g of c3Rows) {
          if (g.scene_id !== sceneId || time < g.t_start || time > g.t_end) continue;
          const idx = g.person_ids
            .map((id) => present.findIndex((q) => q.track === id))
            .filter((i) => i >= 0 && !taken.has(i));
          if (idx.length < 2) continue;
          for (const i of idx) taken.add(i);
          clusters.push({ idx, id: g.group_id, coded: true, confidence: g.confidence ?? 1 });
        }
        const byTrack = new Map(present.map((p, i) => [p.track, i]));
        for (const tracks of lastGroups.current) {
          const idx = tracks.map((t) => byTrack.get(t))
            .filter((i): i is number => i !== undefined && !taken.has(i));
          if (idx.length !== tracks.length || idx.length < 2) continue;
          if (!idx.every((a) => idx.every((b) => a === b || near(a, b)))) continue;
          for (const i of idx) taken.add(i);
          clusters.push({
            idx,
            id: "near-" + tracks.join("-"),
            coded: false, confidence: 1,
          });
        }
        for (const seed of left) {
          if (taken.has(seed)) continue;
          const group = [seed];
          taken.add(seed);
          for (const j of left) {
            if (taken.has(j) || !group.every((k) => near(k, j))) continue;
            group.push(j);
            taken.add(j);
          }
          clusters.push({
            idx: group,
            id: "near-" + group.map((i) => present[i].track).sort((a, b) => a - b).join("-"),
            coded: false, confidence: 1,
          });
        }
        lastGroups.current = clusters
          .filter((c) => !c.coded && c.idx.length > 1)
          .map((c) => c.idx.map((i) => present[i].track).sort((a, b) => a - b));
      }
      const formations: Formation[] = [];
      const labelRows: FormationLabel[] = [];
      const labelAnchors: { id: string; x: number; y: number; z: number }[] = [];
      const formed = new Set<number>();
      for (const [ci, cluster] of clusters.entries()) {
        if (cluster.idx.length < 2) continue;
        formed.add(ci);
        const members = cluster.idx.map((i) => present[i]);
        const fm = formation(members, pose, c3Params);
        const heldTo = withUntil.current.get(cluster.id) ?? -1;
        const held = fm.klass !== "with" && time <= heldTo;
        const klass = held ? ("with" as const) : fm.klass;
        const o = held ? hull([...fm.centres, [pose.x, pose.y] as [number, number]]) : fm.o;
        if (fm.klass === "with") withUntil.current.set(cluster.id, time + WITH_HOLD_S);
        formations.push({
          o, klass,
          members: members.map((m) => [m.x, m.y] as [number, number]),
          memberColours: members.map((m) =>
            "#" + trackColour(m.track, peopleSingle).toString(16).padStart(6, "0")),
          robotVertex: klass === "with" ? [pose.x, pose.y] : null,
          alpha: 0.25 + 0.75 * cluster.confidence,
        });
        const shape = arrangement(members, pose, klass === "with");
        labelRows.push({
          id: cluster.id, klass, size: members.length,
          confidence: cluster.confidence, kind: shape.kind,
        });
        const mx = members.reduce((a, m) => a + m.x, 0) / members.length;
        const my = members.reduce((a, m) => a + m.y, 0) / members.length;
        labelAnchors.push({ id: cluster.id, x: mx, y: my, z: 0.25 });
      }

      for (const [ci, { idx: group }] of clusters.entries()) {
        if (group.length > 1 && formed.has(ci)) continue;
        const xs = group.map((i) => present[i].x), ys = group.map((i) => present[i].y);
        const cx = xs.reduce((a, b) => a + b, 0) / xs.length;
        const cy = ys.reduce((a, b) => a + b, 0) / ys.length;
        const spread = Math.max(...group.map((i) =>
          Math.hypot(present[i].x - cx, present[i].y - cy)));
        const sigma = Math.max(...group.map((i) => present[i].sigma));
        zones.push({
          kind: group.length > 1 ? "group" : "person",
          at: [cx, cy],
          offset: group.length > 1 ? spread + c3Params.bodyR : 0,
          alpha: 0.25 + 0.75 * Math.max(0, Math.min(1, 1 - sigma / 1.5)),
        });
      }
      zones.push({ kind: "robot", at: [pose.x, pose.y], offset: ROBOT_HALF_M, alpha: 1 });

      a.c3.update(formations, zones);
      groupAnchors.current = labelAnchors;
      setFormationRows((was) => {
        const same = was.length === labelRows.length
          && was.every((r, i) => r.id === labelRows[i].id && r.klass === labelRows[i].klass
                              && r.size === labelRows[i].size && r.kind === labelRows[i].kind);
        return same ? was : labelRows;
      });
    } else {
      a.c3.update([], []);
      groupAnchors.current = [];
      setFormationRows((was) => (was.length ? [] : was));
    }

    if (conceptId === "C4" && dataset) {
      const bands: Band[] = [];
      for (const [id, r] of c4Ribbons.people) {
        const track = dataset.tracks.get(id);
        bands.push({ ribbon: r, upTo: time, confidence: track?.focus ? 1 : 0.8,
                     reveal: selected === id,
                     colour: "#" + trackColour(id, peopleSingle).toString(16).padStart(6, "0"),
                     seed: id });
      }
      if (c4Ribbons.robot) {
        bands.push({ ribbon: c4Ribbons.robot, upTo: time, robot: true, confidence: 1,
                     reveal: selection?.kind === "robot", seed: 7 });
      }
      a.c4.update(bands);
    } else {
      a.c4.update([]);
    }

    if (conceptId === "C5" && dataset && route) {
      const mine = actions.filter((act) => act.run_id === sceneId);
      const step = 1 / (dataset.fps || 25);
      const segments: Segment[] = [];
      for (const act of mine) {
        const points: [number, number][] = [];
        for (let t = act.t_start; t <= act.t_end + 1e-6; t += 0.1) {
          const pose = robotAt(route, t);
          if (pose) points.push([pose.x, pose.y]);
        }
        if (points.length >= 2) {
          segments.push({ points, confidence: act.confidence ?? 1,
                          emphasis: emphasisAt(time, act.t_start, act.t_end) });
        }
      }
      void step;
      const biggest = Math.max(1e-6, ...c5Onsets.map((o) => o.at?.magnitude ?? 0));
      const glyphs: Glyph[] = [];
      for (const o of c5Onsets) {
        if (!o.at) continue;
        glyphs.push({ x: o.at.x, y: o.at.y, dx: o.at.dx, dy: o.at.dy,
                      size: Math.min(o.at.magnitude / biggest, 1), filled: true,
                      confidence: 0.9,
                      emphasis: emphasisAt(time, o.at.t, o.at.t),
                      colour: "#" + trackColour(o.track, peopleSingle)
                        .toString(16).padStart(6, "0") });
      }
      const act = actionAt(time, mine);
      const actPose = act ? robotAt(route, Math.min(Math.max(time, act.t_start), act.t_end))
                          : null;

      a.c5.update(segments, glyphs);
      onsetAnchors.current = [
        ...c5Onsets.flatMap((o) => (o.at && o.kind
          ? [{ id: String(o.track), x: o.at.x, y: o.at.y, z: 0.9,
               emphasis: emphasisAt(time, o.at.t, o.at.t) }] : [])),
        ...(act && actPose
          ? [{ id: "robot", x: actPose.x, y: actPose.y, z: 1.35,
               emphasis: emphasisAt(time, act.t_start, act.t_end) }] : []),
      ];
      const rows = [
        ...c5Onsets.flatMap((o) => (o.at && o.kind ? [{
          id: String(o.track), track: o.track, kind: KIND_LABEL[o.kind],
          colour: "#" + trackColour(o.track, peopleSingle).toString(16).padStart(6, "0"),
        }] : [])),
        ...(act && actPose
          ? [{ id: "robot", track: -1, kind: ACTION_LABEL[act.action_type],
               colour: ACTION_COLOUR }] : []),
      ];
      setOnsetRows((was) => {
        const same = was.length === rows.length
          && was.every((r, i) => r.id === rows[i].id && r.kind === rows[i].kind
                              && r.colour === rows[i].colour);
        return same ? was : rows;
      });
    } else {
      a.c5.update([], []);
      onsetAnchors.current = [];
      setOnsetRows((was) => (was.length ? [] : was));
    }

    if (conceptId === "C6" && c6 && footprint.length) {
      const paths: GhostPath[] = [];
      const person = c6.near[0];

      const ghosts = new Map<Branch, { x: number; y: number; heading: number }[]>();
      for (const b of c6.branches) {
        const pts = robotGhost(c6.pose, c6.speed, b.action, c6.window,
                               limits, c6Params.ghostStepS);
        ghosts.set(b.action, pts);
        if (!c6Branches.has(b.action)) continue;
        paths.push({
          points: pts.map((q) => [q.x, q.y] as [number, number]),
          stands: pts,
          from: { x: c6.pose.x, y: c6.pose.y },
          robot: true, hypothetical: b.action !== c6.actual,
          weight: b.p, collisions: [], selected: b.action === c6.shown,
        });
      }

      const along = ghosts.get(c6.shown) ?? [];
      const replyEnds: { key: Reaction; p: number; x: number; y: number }[] = [];
      const speed = Math.hypot(person.vx, person.vy);
      const heading = speed > STILL_MS ? Math.atan2(person.vy, person.vx) : person.facing;
      const c = Math.cos(heading - Math.PI / 2), sn = Math.sin(heading - Math.PI / 2);
      const dxr = c6.pose.x - person.x, dyr = c6.pose.y - person.y;
      const robotLocal: [number, number] = [dxr * c + dyr * sn, -dxr * sn + dyr * c];
      const robotHeadingLocal = c6.pose.heading - (heading - Math.PI / 2);
      for (const r of c6.replies) {
        if (!c6Replies.has(r.reaction as Reaction)) continue;
        const local = reactionGhost(r.reaction as Reaction, speed, c6.window,
                                    c6Params.ghostStepS, robotLocal, robotHeadingLocal);
        const world = local.map(([px, py]) =>
          [person.x + px * c - py * sn, person.y + px * sn + py * c] as [number, number]);
        const room = SITE.wallY - c3Params.bodyR;
        const stop = world.findIndex(([, wy]) => Math.abs(wy) > room);
        const pts = stop > 0 ? world.slice(0, stop) : stop === 0 ? world.slice(0, 1) : world;
        const collisions: number[] = [];
        for (let i = 0; i < pts.length; i++) {
          const at = along[Math.min(i, along.length - 1)];
          if (!at) continue;
          const foot = placePoly(footprint, at.x, at.y, at.heading);
          if (clipConvex(disc(pts[i][0], pts[i][1], c3Params.bodyR, 12), foot).length >= 3) {
            collisions.push(i);
          }
        }
        if (pts.length) {
          replyEnds.push({ key: r.reaction as Reaction, p: r.p,
                           x: pts[pts.length - 1][0], y: pts[pts.length - 1][1] });
        }
        paths.push({
          points: pts, height: person.height, robot: false,
          from: { x: person.x, y: person.y },
          colour: REACTION_COLOUR[r.reaction as Reaction] ?? ACTUAL_PERSON,
          pose: bodyMotion === "measured" ? person.pose : undefined,
          posture: person.posture, heading,
          stepS: c6Params.ghostStepS,
          hypothetical: c6.shown !== c6.actual,
          weight: r.p, collisions, selected: false,
        });
      }
      a.c6.update(paths, ghostSource.current);
      setC6Focus((was) => (was === person.track ? was : person.track));
      ghostAnchors.current = [
        ...[...ghosts].filter(([b]) => c6Branches.has(b)).map(([b, pts]) => ({
          id: `b:${b}`, x: pts[pts.length - 1].x, y: pts[pts.length - 1].y, z: 0.9 })),
        ...replyEnds.map(({ key, x, y }) => ({ id: `r:${key}`, x, y, z: 1.5 })),
      ];
      const rows = [
        ...c6.branches.filter((b) => c6Branches.has(b.action)).map((b) => ({
          id: `b:${b.action}`, robot: true, hypothetical: b.action !== c6.actual,
          label: BRANCH_LABEL[b.action], p: b.p })),
        ...replyEnds.map(({ key, p }) => ({
          id: `r:${key}`, robot: false, hypothetical: c6.shown !== c6.actual,
          label: REACTION_LABEL[key], p, colour: REACTION_COLOUR[key] })),
      ];
      setGhostRows((was) => {
        const same = was.length === rows.length
          && was.every((r, i) => r.id === rows[i].id && Math.abs(r.p - rows[i].p) < 0.005);
        return same ? was : rows;
      });
    } else {
      a.c6.update([], ghostSource.current);
      setC6Focus((was) => (was === null ? was : null));
      ghostAnchors.current = [];
      setGhostRows((was) => (was.length ? [] : was));
    }

    const actors = present.map((d) => ({
      track: d.track, x: d.x, y: d.y, heading: d.facing, sigma: d.sigma,
    }));
    const robotActor = robotPose ? { x: robotPose.x, y: robotPose.y, heading: robotPose.heading } : null;
    a.domain.update({ robot: robotActor, people: actors }, viz);

    if (viz.gazeHeatmap && !viz.heatmap) {
      a.heat.set(a.domain.gazePoints.map((g) => ({
        x: g.x, y: g.y, radius: 1.6, intensity: 0.09 * g.weight,
      })));
      gazeOwnsHeat.current = true;
    } else if (gazeOwnsHeat.current && !viz.heatmap) {
      a.heat.set([]);
      gazeOwnsHeat.current = false;
    }
    anchors.current = present.map((p) => ({ track: p.track, x: p.x, y: p.y, z: 1.8 }));
    barAnchors.current = conceptId === "C2"
      ? present.map((p) => ({ track: p.track, x: p.x, y: p.y,
                              z: (p.height && p.height > 0.6 ? p.height : 1.75) + 0.25 }))
      : [];
    {
      const here = barAnchors.current.map((b) => b.track).sort((x, y) => x - y);
      setOnScreen((was) => (was.length === here.length && was.every((t, i) => t === here[i])
        ? was : here));
    }

    if (pov) {
      povAnchor.current =
        pov.kind === "robot" ? (() => {
            const r = route ? robotAt(route, time) : null;
            return r ? { x: r.x, y: r.y, h: r.heading, z: ROBOTS[robotId].size[2] * 0.85 } : null;
          })()
        : pov.kind === "camera" ? (() => {
            const c = calibration?.[pov.id as CameraId];
            if (!c) return null;
            const ax = opticalAxis(c);
            return { x: c.x, y: c.y, z: c.height_m,
                     h: Math.atan2(ax.y, ax.x),
                     pitch: Math.asin(Math.max(-1, Math.min(1, ax.z))) };
          })()
        : (() => {
            const d = present.find((q) => q.track === pov.track);
            return d ? { x: d.x, y: d.y, h: d.facing, z: EYE_HEIGHT_M } : null;
          })();
      applyPov();
    } else {
      povAnchor.current = null;
    }

    if (pov?.kind === "robot" && povMode === "first") a.robot.group.visible = false;

    if (a.markers) {
      for (const mount of a.markers.children) {
        mount.visible = !conceptId
          && !(pov?.kind === "camera" && povMode === "first"
               && mount.userData.cameraId === pov.id);
      }
    }

    const target =
      selection?.kind === "robot" ? (a.robot.group.visible ? a.robot.group : null)
      : selection?.kind === "camera"
        ? a.markers?.children.find((m) => m.userData.cameraId === selection.id) ?? null
      : selection?.kind === "person"
        ? (avatars ? a.avatars.group : a.people.group).children
            .find((b) => b.userData.track === selection.track && b.visible) ?? null
      : null;
    outlined.current.length = 0;
    if (target) outlined.current.push(target);
    a.outline.selectedObjects = outlined.current;
  }, [time, dataset, viz, selected, generation, route, bodies, avatarsTick, pov, povMode, robotId, applyPov, palette, bodies3d, calibration, selection, peopleShown, hiddenBy, recordingId, bodyMotion, conceptId, peopleSingle, c1Model, c1Coded, c2ByPerson, c2Params, c3, c3Rows, c3Params, footprint, c4Ribbons, c4Params, c5Onsets, actions, c6, limits, c6Params, c6Replies, c6Branches, c3Params.bodyR, footprint]);

  const barGroups = useMemo<LabelRow[]>(() => {
    if (conceptId !== "C2") return [];
    return onScreen.flatMap((track) => {
      const rows = c2ByPerson.get(track);
      if (!rows?.length) return [];
      const st = attentionStageAt(rows, time, c2Params.relevanceMinStage);
      return [{ track, live: st.live, stage: st.stage, confidence: st.confidence }];
    });
  }, [conceptId, c2ByPerson, onScreen, time, c2Params.relevanceMinStage]);

  const [c2Dots, setC2Dots] = useState<Transition[]>([]);
  const c2Scope = useStore((st) => st.c2Scope);
  const recordingsAll = useStore((st) => st.recordings);
  useEffect(() => {
    if (conceptId !== "C2" || !c2Rows.length) { setC2Dots([]); return; }
    let dead = false;
    const rec = recordingsAll.find((r) => r.id === sceneId);
    const want = c2Scope === "run"
      ? transitionsOverRun(c2Rows, recordingsAll)
      : transitionsFor(sceneId, c2Rows, rec);
    void want.then((rows) => { if (!dead) setC2Dots(rows); });
    return () => { dead = true; };
  }, [conceptId, c2Rows, c2Scope, sceneId, recordingsAll]);
  useEffect(() => { barReach.current = c2Params.labelDistanceM; }, [c2Params.labelDistanceM]);

  const events = useStore((s) => s.events);
  const badgeGroups = useMemo(() => {
    const live = activeBadges(events, time);
    return anchors.current
      .filter((a) => live.has(a.track))
      .map((a) => ({ track: a.track, events: live.get(a.track)! }));
  }, [events, time]);

  return (
    <>
      <div ref={host} style={{ position: "absolute", inset: 0 }} />
      {viz.eventLine && (
        <HeadBadges
          groups={badgeGroups}
          register={(nodes) => { badgeNodes.current = nodes; }}
        />
      )}
      {conceptId === "C2" && (
        <AttentionLabels groups={barGroups} params={c2Params}
                         register={(nodes: Map<number, HTMLElement>) => {
                           barNodes.current = nodes;
                         }} />
      )}
      {conceptId === "C6" && (
        <GhostLabels rows={ghostRows} selected={c6 ? `b:${c6.shown}` : null}
                     onSelect={(id) => {
                       const b = id.slice(2) as Branch;
                       setBranch(c6 && b === c6.actual ? null : b);
                     }}
                     register={(nodes: Map<string, HTMLElement>) => {
                       ghostNodes.current = nodes;
                     }} />
      )}
      {conceptId === "C5" && (
        <OnsetLabels rows={onsetRows}
                     register={(nodes: Map<string, HTMLElement>) => {
                       onsetNodes.current = nodes;
                     }} />
      )}
      {conceptId === "C3" && (
        <FormationLabels groups={formationRows}
                         register={(nodes: Map<string, HTMLElement>) => {
                           groupNodes.current = nodes;
                         }} />
      )}
      <ConceptPanel />
      {activeConcept && (
        <ConceptLegend concept={activeConcept} model={c1Model} onModel={setC1Model}
                       params={c2Params} onParams={setC2Params}
                       c3Params={c3Params} onC3Params={setC3Params}
                       c4Params={c4Params} onC4Params={setC4Params} c5Params={c5Params} onC5Params={setC5Params}
                       c6Params={c6Params} onC6Params={setC6Params} onBranch={setBranch}
                       c6Replies={c6Replies} onC6Replies={setC6Replies}
                       c6Branches={c6Branches} onC6Branches={setC6Branches}
                       c6={conceptId === "C6" ? {
                         actual: c6?.actual ?? "continue",
                         shown: c6?.shown ?? "continue",
                         paused: Boolean(c6),
                         branches: (c6?.branches ?? []).map((b) => ({ key: b.action, p: b.p })),
                         reactions: (c6?.replies ?? [])
                           .map((r) => ({ key: r.reaction as Reaction, p: r.p })),
                       } : null} />
      )}
      <ViewGizmo
        onPick={(nx, ny) => {
          const a = api.current;
          if (!a) return;
          const ray = new THREE.Raycaster();
          ray.setFromCamera(new THREE.Vector2(nx, ny), a.gizmo.camera);
          const hit = ray.intersectObjects(a.gizmo.handles.map((h) => h.sprite), false)[0];
          const found = a.gizmo.handles.find((h) => h.sprite === hit?.object);
          if (!found) return;
          const t = a.controls.target.clone();
          const d = a.camera.position.distanceTo(t);
          const dir = found.dir.clone().multiplyScalar(d);
          a.camera.up.set(0, 0, 1);
          if (Math.abs(found.dir.z) > 0.99) dir.y -= Math.sign(found.dir.z) * d * 0.002;
          a.camera.position.copy(t).add(dir);
          a.camera.lookAt(t);
          a.controls.update();
        }}
        onSnap={(which) => {
          const a = api.current;
          if (!a) return;
          const t = a.controls.target.clone();
          const d = a.camera.position.distanceTo(t);
          a.camera.up.set(0, 0, 1);
          const p = which === "along" ? new THREE.Vector3(-d * 0.92, -d * 0.28, d * 0.26)
            : which === "across" ? new THREE.Vector3(0, -d * 0.94, d * 0.34)
            : new THREE.Vector3(0, -d * 0.002, d);
          a.camera.position.copy(t).add(p);
          a.camera.lookAt(t);
          a.controls.update();
        }}
      />
    </>
  );
}

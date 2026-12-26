/** The application state, shared by all panels. */
import { EMPTY_FILTER, type Filter } from "./filter";
import { loadPalette, savePalette, type Palette, type Channel, type ChannelSetting } from "./palette";
import { create } from "zustand";
import type { CameraCalibration, CameraId } from "@/data/site";
import type { Dataset } from "@/data/detections";
import { C2_DEFAULTS, type C2Params, type Interval } from "@/concepts/c2";
import { C3_DEFAULTS, type C3Params, type Group } from "@/concepts/c3";
import type { C3Series } from "@/concepts/c3series";
import { C4_DEFAULTS, type C4Params, type Ribbon } from "@/concepts/c4";
import { C5_DEFAULTS, type C5Params, type Onset, type RobotAction } from "@/concepts/c5";
import { C6_DEFAULTS, type Branch, type C6Params } from "@/concepts/c6";
import {
  newEvent, newCategory, setCustomCategories, allCategories,
  type AnnotationEvent, type EventCategory,
} from "./events";
import type { Projection } from "@/scene/camera";
import type { Route } from "@/data/route";
import type { Scene } from "@/data/scenes";
import { DEFAULT_ROBOT, type RobotId } from "@/data/robots";

export type VizKey =
  | "trajectories" | "heatmap" | "uncertainty" | "reference" | "robotPath" | "coverage"
  | "eventLine" | "proxemics" | "attentionLine" | "attentionCone"
  | "coneIntersection" | "collision" | "gazeHeatmap";

export type Selection =
  | { kind: "person"; track: number }
  | { kind: "robot" }
  | { kind: "camera"; id: string };

export const selectedTrackOf = (sel: Selection | null): number | null =>
  sel?.kind === "person" ? sel.track : null;

export const sameSubject = (a: Selection | null, b: Selection | null): boolean => {
  if (!a || !b || a.kind !== b.kind) return false;
  if (a.kind === "person") return a.track === (b as { track: number }).track;
  if (a.kind === "camera") return a.id === (b as { id: string }).id;
  return true;
};

const NOTHING_LOADED: Scene = {
  id: "none",
  label: "No scene loaded",
  camera: "cam1",
  robot: DEFAULT_ROBOT,
};

export type State = {
  calibration: Record<CameraId, CameraCalibration> | null;
  sceneCalibration: Record<CameraId, CameraCalibration> | null;
  dataset: Dataset | null;
  route: Route | null;
  recording: Scene;
  recordings: Scene[];
  robot: RobotId;
  loading: string | null;
  error: string | null;

  time: number;
  timeView: { start: number; end: number };

  mediaDuration: number;
  playing: boolean;
  rate: number;
  scrubbing: boolean;

  viz: Record<VizKey, boolean>;
  selection: Selection | null;
  events: AnnotationEvent[];
  past: EventSnapshot[];
  future: EventSnapshot[];
  selectedEvent: string | null;

  loop: boolean;
  setLoop: (loop: boolean) => void;

  conceptId: string | null;
  behaviors: Interval[];
  c2Params: C2Params;
  c2Scope: "encounter" | "run";
  groups: Group[];
  c3Params: C3Params;
  c3Series: C3Series | null;
  c4Params: C4Params;
  deviations: { id: string; track: number | null; ribbon: Ribbon }[];
  robotActions: RobotAction[];
  c5Params: C5Params;
  onsets: Onset[];
  branch: Branch | null;
  c6Params: C6Params;
  setConceptId: (id: string | null) => void;
  setBehaviors: (rows: Interval[]) => void;
  setC2Params: (p: C2Params) => void;
  setC2Scope: (v: "encounter" | "run") => void;
  setGroups: (rows: Group[]) => void;
  setC3Params: (p: C3Params) => void;
  setC3Series: (e: C3Series | null) => void;
  setC4Params: (p: C4Params) => void;
  setDeviations: (rows: { id: string; track: number | null; ribbon: Ribbon }[]) => void;
  setRobotActions: (rows: RobotAction[]) => void;
  setC5Params: (p: C5Params) => void;
  setOnsets: (rows: Onset[]) => void;
  setBranch: (b: Branch | null) => void;
  setC6Params: (p: C6Params) => void;

  eventTypes: EventCategory[];
  addEventType: (label: string) => string;
  removeEventType: (id: string) => void;
  bodies: "capsule" | "avatar";
  projection: Projection;
  showVideo: boolean;
  peopleShown: "all" | "focus";
  bodyMotion: "measured" | "gait";
  setBodyMotion: (v: "measured" | "gait") => void;
  theme: Theme;
  dark: boolean;
  loadedSources: Set<string>;
  sourceColumns: 1 | 2;
  lanesBy: "category" | "person";
  compactLanes: boolean;
  setCompactLanes: (v: boolean) => void;

  palette: Palette;
  setPalette: (channel: Channel, setting: ChannelSetting) => void;

  pov: Selection | null;
  povMode: "first" | "third";
  setPov: (p: Selection | null, mode?: "first" | "third") => void;
  filter: Filter;
  setFilter: (patch: Partial<Filter>) => void;

  revealSource: { id: string; n: number } | null;
  revealCamera: (id: string) => void;

  set: (p: Partial<State>) => void;

  hiddenBy: Record<string, number[]>;
  hidePerson: (track: number) => void;
  showPersonAgain: (track: number) => void;

  toggleViz: (k: VizKey) => void;
  toggleSource: (id: string) => void;
  select: (sel: Selection | null) => void;
  setSourceColumns: (n: 1 | 2) => void;
  setLanesBy: (v: "category" | "person") => void;
  setTheme: (v: Theme) => void;
  setPeopleShown: (v: "all" | "focus") => void;
  zoomView: (at: number, factor: number, duration: number) => void;
  fitView: (duration: number) => void;
  keepInView: (t: number, duration: number) => void;
  addEvent: (category: string, at: number, track: number | null, end?: number) => void;
  setEventState: (id: string, state: AnnotationEvent["state"]) => void;
  setEventSubtype: (id: string, subtype: string) => void;
  setEventNote: (id: string, note: string) => void;
  setEventTrack: (id: string, track: number | null) => void;
  setEventSubject: (id: string, subject: number | "robot" | null) => void;
  setEventSpan: (id: string, start: number, end: number) => void;
  toggleEventCamera: (id: string, cam: string) => void;
  removeEvent: (id: string) => void;
  replaceEvents: (events: AnnotationEvent[]) => void;
  undo: () => void;
  redo: () => void;
};

export type Theme = "system" | "light" | "dark";

const THEME_0: Theme = "dark";
const resolveTheme = (_want: Theme) => true;

const applyTheme = (dark: boolean) => {
  const root = document.documentElement;
  root.dataset.theme = dark ? "dark" : "light";
  root.style.colorScheme = dark ? "dark" : "light";
};

const SOURCE_COLUMNS_KEY = "robovis.sourceColumns";
const EVENT_TYPES_KEY = "robovis.eventTypes";

const TYPE_COLOURS = ["#d02b2b", "#7b3fbf", "#0f8a8a", "#b26a00", "#4a5568", "#a01f6d"];

function loadEventTypes(): EventCategory[] {
  try {
    const raw = JSON.parse(localStorage.getItem(EVENT_TYPES_KEY) ?? "null");
    if (!Array.isArray(raw)) return [];
    const ok = raw.filter((c): c is EventCategory =>
      c && typeof c.id === "string" && typeof c.label === "string" && Array.isArray(c.subtypes));
    setCustomCategories(ok);
    return ok;
  } catch {
    return [];
  }
}

function saveEventTypes(list: EventCategory[]) {
  try { localStorage.setItem(EVENT_TYPES_KEY, JSON.stringify(list)); } catch {  }
}
const LANES_BY_KEY = "robovis.lanesBy";
const COMPACT_LANES_KEY = "robovis.compactLanes";

const HISTORY = 60;

type EventSnapshot = { events: AnnotationEvent[]; eventTypes: EventCategory[] };

const edit = (s: State, events: AnnotationEvent[],
              eventTypes: EventCategory[] = s.eventTypes): Partial<State> => ({
  events,
  eventTypes,
  past: [...s.past.slice(-(HISTORY - 1)), { events: s.events, eventTypes: s.eventTypes }],
  future: [],
});

const restore = (snap: EventSnapshot) => {
  setCustomCategories(snap.eventTypes);
  saveEventTypes(snap.eventTypes);
  return { events: snap.events, eventTypes: snap.eventTypes };
};

export const calibrationInForce = (s: Pick<State, "calibration" | "sceneCalibration">) =>
  s.sceneCalibration ?? s.calibration;

export const useStore = create<State>((set) => ({
  calibration: null,
  sceneCalibration: null,
  dataset: null,
  route: null,
  recording: NOTHING_LOADED,
  recordings: [],
  robot: NOTHING_LOADED.robot,
  loading: null,
  error: null,

  time: 0,
  mediaDuration: 0,
  timeView: { start: 0, end: 0 },
  playing: false,
  rate: 1,
  scrubbing: false,

  viz: {
    trajectories: true, heatmap: false, uncertainty: false,
    reference: true, robotPath: true, coverage: false,
    eventLine: true, proxemics: false, attentionLine: false, attentionCone: false,
    coneIntersection: false, collision: false, gazeHeatmap: false,
  },
  selection: null,
  events: [],
  past: [],
  future: [],
  selectedEvent: null,
  loop: true,
  conceptId: null,
  behaviors: [],
  c2Params: C2_DEFAULTS,
  c2Scope: "encounter",
  groups: [],
  c3Params: C3_DEFAULTS,
  c3Series: null,
  c4Params: C4_DEFAULTS,
  deviations: [],
  robotActions: [],
  c5Params: C5_DEFAULTS,
  onsets: [],
  branch: null,
  c6Params: C6_DEFAULTS,
  eventTypes: loadEventTypes(),
  bodies: "avatar",
  projection: "perspective",
  showVideo: true,
  peopleShown: "all",
  bodyMotion: "measured",
  theme: THEME_0,
  dark: resolveTheme(THEME_0),
  loadedSources: new Set<string>(["cam1", "cam2"]),
  sourceColumns: (Number(localStorage.getItem(SOURCE_COLUMNS_KEY)) === 2 ? 2 : 1),
  lanesBy: (localStorage.getItem(LANES_BY_KEY) === "person" ? "person" : "category"),
  compactLanes: localStorage.getItem(COMPACT_LANES_KEY) === "1",
  filter: EMPTY_FILTER,
  revealSource: null,
  palette: loadPalette(),
  pov: null,
  povMode: "first",

  set: (p) => set(p),

  hiddenBy: {},
  hidePerson: (track) => set((s) => {
    const had = s.hiddenBy[s.recording.id] ?? [];
    return { hiddenBy: { ...s.hiddenBy, [s.recording.id]: [...new Set([...had, track])] } };
  }),
  showPersonAgain: (track) => set((s) => {
    const had = s.hiddenBy[s.recording.id] ?? [];
    return { hiddenBy: { ...s.hiddenBy, [s.recording.id]: had.filter((t) => t !== track) } };
  }),

  toggleViz: (k) => set((s) => ({ viz: { ...s.viz, [k]: !s.viz[k] } })),
  setLoop: (loop) => set({ loop }),

  setConceptId: (id) => set({ conceptId: id }),
  setBehaviors: (rows) => set({ behaviors: rows }),
  setC2Params: (p) => set({ c2Params: p }),
  setC2Scope: (v) => set({ c2Scope: v }),
  setGroups: (rows) => set({ groups: rows }),
  setC3Params: (p) => set({ c3Params: p }),
  setC3Series: (e) => set({ c3Series: e }),
  setC4Params: (p) => set({ c4Params: p }),
  setDeviations: (rows) => set({ deviations: rows }),
  setRobotActions: (rows) => set({ robotActions: rows }),
  setC5Params: (p) => set({ c5Params: p }),
  setOnsets: (rows) => set({ onsets: rows }),
  setBranch: (b) => set({ branch: b }),
  setC6Params: (p) => set({ c6Params: p }),

  addEventType: (label) => {
    const made = newCategory(label, TYPE_COLOURS[useStore.getState().eventTypes.length
                                                 % TYPE_COLOURS.length],
                             allCategories().map((c) => c.id));
    set((st) => {
      const next = [...st.eventTypes, made];
      setCustomCategories(next);
      saveEventTypes(next);
      return { eventTypes: next };
    });
    return made.id;
  },

  removeEventType: (id) =>
    set((st) => {
      const next = st.eventTypes.filter((c) => c.id !== id);
      setCustomCategories(next);
      saveEventTypes(next);
      return edit(st, st.events.filter((e) => e.category !== id), next);
    }),

  toggleSource: (id) =>
    set((s) => {
      const next = new Set(s.loadedSources);
      if (next.has(id)) next.delete(id); else next.add(id);
      return { loadedSources: next };
    }),
  select: (sel) =>
    set((s) => {
      const a = s.selection;
      const same = !!sel && !!a && sel.kind === a.kind
        && (sel.kind !== "person" || (a.kind === "person" && sel.track === a.track))
        && (sel.kind !== "camera" || (a.kind === "camera" && sel.id === a.id));
      return { selection: same ? null : sel };
    }),
  setSourceColumns: (n) => {
    try { localStorage.setItem(SOURCE_COLUMNS_KEY, String(n)); } catch {  }
    set({ sourceColumns: n });
  },
  setLanesBy: (v) => {
    try { localStorage.setItem(LANES_BY_KEY, v); } catch {  }
    set({ lanesBy: v });
  },

  setPeopleShown: (v) => set({ peopleShown: v }),
  setBodyMotion: (v) => set({ bodyMotion: v }),

  setTheme: (_v) => {
    applyTheme(true);
    set({ theme: "dark", dark: true });
  },

  setCompactLanes: (v) => {
    try { localStorage.setItem(COMPACT_LANES_KEY, v ? "1" : "0"); } catch {  }
    set({ compactLanes: v });
  },

  setPalette: (channel, setting) =>
    set((st) => {
      const next = { ...st.palette, [channel]: setting };
      savePalette(next);
      return { palette: next };
    }),

  setPov: (p, mode) =>
    set((st) => (p
      ? { pov: p, povMode: mode ?? st.povMode, projection: "perspective" }
      : { pov: null })),

  setFilter: (patch) => set((st) => ({ filter: { ...st.filter, ...patch } })),

  revealCamera: (id) =>
    set((st) => ({
      loadedSources: new Set(st.loadedSources).add(id),
      revealSource: { id, n: (st.revealSource?.n ?? 0) + 1 },
    })),

  zoomView: (at, factor, duration) =>
    set((s) => {
      if (duration <= 0) return {};
      const cur = s.timeView.end > s.timeView.start ? s.timeView : { start: 0, end: duration };
      const span = cur.end - cur.start;
      const next = Math.min(duration, Math.max(0.1, span * factor));
      const f = span > 0 ? (at - cur.start) / span : 0.5;
      let start = at - f * next;
      start = Math.max(0, Math.min(duration - next, start));
      return { timeView: { start, end: start + next } };
    }),

  keepInView: (t, duration) =>
    set((s) => {
      const cur = s.timeView;
      const span = cur.end - cur.start;
      if (span <= 0 || span >= duration) return {};
      if (t >= cur.start && t <= cur.end) return {};
      const start = Math.max(0, Math.min(duration - span, t - span * 0.1));
      if (Math.abs(start - cur.start) < 1e-6) return {};
      return { timeView: { start, end: start + span } };
    }),

    fitView: (duration) => set({ timeView: { start: 0, end: duration } }),
  addEvent: (category, at, track, end) =>
    set((s) => {
      const e = newEvent({ category, start: at, end: end ?? at, track });
      return { ...edit(s, [...s.events, e]), selectedEvent: e.id };
    }),
  setEventState: (id, state) =>
    set((s) => edit(s, s.events.map((e) => (e.id === id ? { ...e, state } : e)))),
  setEventSubtype: (id, subtype) =>
    set((s) => edit(s, s.events.map((e) => (e.id === id ? { ...e, subtype } : e)))),
  setEventNote: (id, note) =>
    set((s) => edit(s, s.events.map((e) => (e.id === id ? { ...e, note } : e)))),
  setEventTrack: (id, track) =>
    set((s) => edit(s, s.events.map((e) => (e.id === id ? { ...e, track, subject: undefined } : e)))),
  setEventSubject: (id, subject) =>
    set((s) => edit(s, s.events.map((e) => (e.id === id
      ? { ...e,
          track: typeof subject === "number" ? subject : null,
          subject: subject === "robot" ? "robot" as const : undefined }
      : e)))),
  setEventSpan: (id, start, end) =>
    set((s) => edit(s, s.events.map((e) =>
      e.id === id
        ? { ...e, start: Math.min(start, end), end: Math.max(start, end) }
        : e))),
  toggleEventCamera: (id, cam) =>
    set((s) => edit(s, s.events.map((e) => {
      if (e.id !== id) return e;
      const has = e.cameras.includes(cam);
      return { ...e, cameras: has ? e.cameras.filter((c) => c !== cam) : [...e.cameras, cam] };
    }))),
  replaceEvents: (events) =>
    set((s) => ({ ...edit(s, events), selectedEvent: null })),

  removeEvent: (id) =>
    set((s) => ({
      ...edit(s, s.events.filter((e) => e.id !== id)),
      selectedEvent: s.selectedEvent === id ? null : s.selectedEvent,
    })),

  undo: () =>
    set((s) => {
      const prev = s.past[s.past.length - 1];
      if (!prev) return {};
      return { ...restore(prev), past: s.past.slice(0, -1),
               future: [{ events: s.events, eventTypes: s.eventTypes }, ...s.future],
               selectedEvent: null };
    }),

  redo: () =>
    set((s) => {
      const next = s.future[0];
      if (!next) return {};
      return { ...restore(next),
               past: [...s.past, { events: s.events, eventTypes: s.eventTypes }],
               future: s.future.slice(1), selectedEvent: null };
    }),
}));

applyTheme(true);

if (import.meta.env.DEV) (window as unknown as { __rvStore?: unknown }).__rvStore = useStore;

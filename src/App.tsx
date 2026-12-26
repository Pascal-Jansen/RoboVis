/** The application shell: menus, panels, playback, and loading of the current scene. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Viewport } from "./scene/Viewport";
import { Badge, useHotkey } from "./ui";
import { useStore, selectedTrackOf } from "./state/store";
import { loadCalibration, loadCalibrationFile } from "./data/site";
import { loadDetections, usableTracks } from "./data/detections";
import { loadPeople } from "./data/people";
import { loadRoute } from "./data/route";
import { EventPane } from "./ui/EventPane";
import { FindBar } from "./ui/FindBar";
import { SourcePanel } from "./ui/SourcePanel";
import { Workspace, PANEL_TITLES, usePanelsOpen, togglePanel, resetLayout } from "./ui/Workspace";
import { LoadingVeil } from "./ui/LoadingVeil";
import { Inspector } from "./ui/Inspector";
import { SettingsPanel } from "./ui/SettingsPanel";
import { MenuBar, Menu, MenuItem, MenuSeparator, MenuSection,
         MenuBarSeparator } from "./ui/Menu";
import { Logo } from "./ui/Logo";
import { captureViewport } from "./scene/Viewport";
import { Transport } from "./ui/Transport";
import { EventEditor } from "./ui/EventEditor";
import { parseEvents, CATEGORIES } from "./state/events";
import { CONCEPTS, CONCEPT_VIZ } from "./concepts";
import { loadScenes } from "./data/scenes";
import { eventsToCsv, budgetToCsv } from "./state/stats";

function CamerasPanel() {
  const loaded = useStore((s) => s.loadedSources);
  const time = useStore((s) => s.time);
  const playing = useStore((s) => s.playing);
  const toggleSource = useStore((s) => s.toggleSource);
  return <SourcePanel loaded={loaded} time={time} playing={playing} onToggle={toggleSource} />;
}

function ScenePanel() {
  const loading = useStore((s) => s.loading);
  const error = useStore((s) => s.error);
  const dataset = useStore((s) => s.dataset);
  const recording = useStore((s) => s.recording);
  const set = useStore((s) => s.set);
  const empty = !loading && !error && !dataset && !recording.detections;
  return (
    <div className="viewport">
      <Viewport />
      {empty && (
        <div className="viewport__note">
          <b>No people in this scene yet</b>
          <span>
            Add a people file or a detections file to the scene in
            public/scenes/index.json. See docs/DATA_FORMAT.md.
          </span>
        </div>
      )}
      {error && (
        <div className="overlay">
          <div className="overlay__card">
            <div style={{ font: "var(--text-headline)", color: "var(--red)" }}>
              Could not load
            </div>
            <div style={{ font: "var(--text-subheadline)", color: "var(--label-2)" }}>
              {error}
            </div>
            <button className="btn btn--primary" onClick={() => set({ error: null })}>
              Dismiss
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

const REPLAY_HEIGHT_KEY = "robovis.replayHeight";
const REPLAY_MIN = 132, REPLAY_MAX_FRACTION = 0.7;

function ReplayGrip({ onResize }: { onResize: (h: number) => void }) {
  const from = useRef<{ y: number; h: number } | null>(null);
  return (
    <div
      className="replay__grip"
      role="separator"
      aria-orientation="horizontal"
      aria-label="Resize the replay"
      title="Drag to resize"
      onPointerDown={(e) => {
        const panel = e.currentTarget.parentElement as HTMLElement;
        from.current = { y: e.clientY, h: panel.getBoundingClientRect().height };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={(e) => {
        if (!from.current) return;
        const h = Math.max(
          REPLAY_MIN,
          Math.min(window.innerHeight * REPLAY_MAX_FRACTION,
                   from.current.h + (from.current.y - e.clientY)));
        onResize(h);
      }}
      onPointerUp={() => { from.current = null; }}
      onKeyDown={(e) => {
        const el = (e.currentTarget.parentElement as HTMLElement);
        const h = el.getBoundingClientRect().height;
        const d = e.key === "ArrowUp" ? 24 : e.key === "ArrowDown" ? -24 : 0;
        if (!d) return;
        e.preventDefault();
        onResize(Math.max(REPLAY_MIN,
                          Math.min(window.innerHeight * REPLAY_MAX_FRACTION, h + d)));
      }}
      tabIndex={0}
    />
  );
}

function Replay() {
  const s = useStore();
  const duration = s.dataset?.duration ?? s.mediaDuration;
  const [height, setHeightRaw] = useState(() => {
    const saved = Number(localStorage.getItem(REPLAY_HEIGHT_KEY));
    return Number.isFinite(saved) && saved >= REPLAY_MIN ? saved : 268;
  });
  const setHeight = useCallback((h: number) => {
    setHeightRaw(h);
    try { localStorage.setItem(REPLAY_HEIGHT_KEY, String(Math.round(h))); } catch {  }
  }, []);

  const selected = s.selectedEvent
    ? s.events.find((e) => e.id === s.selectedEvent) ?? null
    : null;
  useEffect(() => {
    if (s.selectedEvent && !selected) s.set({ selectedEvent: null });
  }, [s.selectedEvent, selected]);

  const marks = useMemo(
    () => [...new Set(s.events.map((e) => e.start))].sort((a, b) => a - b),
    [s.events]);

  return (
    <div className="replay" style={{ height }}>
      <ReplayGrip onResize={setHeight} />
      <Transport
        duration={duration} time={s.time} fps={s.dataset?.fps ?? 30}
        playing={s.playing} rate={s.rate}
        ready={duration > 0}
        onSeek={(t) => s.set({ time: t, playing: false })}
        onStep={(frames) => {
          const now = useStore.getState();
          const fps = now.dataset?.fps ?? 30;
          const end = now.dataset?.duration ?? now.mediaDuration;
          const t = (Math.round(now.time * fps) + frames) / fps;
          now.set({ time: Math.max(0, Math.min(end, t)), playing: false });
        }}
        onPlay={(p) => s.set({ playing: p })}
        onRate={(r) => s.set({ rate: r })}
        editor={selected ? <EventEditor event={selected} time={s.time} /> : undefined}
        view={s.timeView}
        onZoom={(at, factor) => s.zoomView(at, factor, duration)}
        onFit={() => s.fitView(duration)}
        loop={s.loop}
        onLoop={(v) => s.setLoop(v)}
        marks={marks}
        onJump={(t) => {
          const at = s.events.find((e) => e.start === t);
          s.set({ time: t, playing: false, ...(at ? { selectedEvent: at.id } : {}) });
        }}
        onAnnotate={s.conceptId !== "C2" && s.conceptId !== "C3" ? () => {
          const own = s.eventTypes[s.eventTypes.length - 1];
          s.addEvent(own ? own.id : CATEGORIES[0].id, s.time, selectedTrackOf(s.selection));
        } : undefined}
      />
      <FindBar />
      <EventPane
        duration={duration} time={s.time} events={s.events}
        selectedTrack={selectedTrackOf(s.selection)} selectedEvent={s.selectedEvent}
        onSeek={(t) => s.set({ time: t, playing: false })}
        onSelectEvent={(id) => s.set({ selectedEvent: id })}
        onAddEvent={(category, at, end) =>
          s.addEvent(category, at, selectedTrackOf(s.selection), end)}
        onSelectTrack={(track) => s.select({ kind: "person", track })}
        lanesBy={s.lanesBy}
        view={s.timeView}
        filter={s.filter}
        compact={s.compactLanes}
      />
    </div>
  );
}

const PANELS = {
  cameras: CamerasPanel,
  scene: ScenePanel,
  inspector: Inspector,
  settings: SettingsPanel,
};

function download(name: string, text: string, type = "application/json") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

function stamp(): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
}

export default function App() {
  const s = useStore();
  const raf = useRef<number>(0);
  const last = useRef<number>(0);
  const events = useRef<HTMLInputElement>(null);
  const panelsOpen = usePanelsOpen();

  useEffect(() => {
    let dropped = false;
    loadCalibration()
      .then((c) => { if (!dropped) s.set({ calibration: c }); })
      .catch((e) => { if (!dropped) s.set({ error: `Calibration: ${e.message}`, loading: null }); });
    return () => { dropped = true; };
  }, []);

  useEffect(() => {
    let dropped = false;
    loadScenes()
      .then((scenes) => {
        if (dropped || !scenes.length) return;
        const wanted = new URLSearchParams(location.search).get("scene");
        const first = scenes.find((r) => r.id === wanted) ?? scenes[0];
        s.set({ recordings: scenes, recording: first, robot: first.robot });
      })
      .catch((e) => { if (!dropped) s.set({ error: `Scenes: ${e.message}`, loading: null }); });
    return () => { dropped = true; };
  }, []);

  useEffect(() => {
    if (!s.calibration || s.recording.id === "none") return;
    const shared = s.calibration;
    const scene = s.recording;
    let dropped = false;
    s.set({ loading: `Loading ${scene.label}`, error: null, dataset: null, route: null,
            sceneCalibration: null, time: 0, playing: false, pov: null, robot: scene.robot });

    const load = async () => {
      const cameras = scene.calibration ? await loadCalibrationFile(scene.calibration) : null;
      const route = scene.route ? await loadRoute(scene.route) : null;
      const dataset = scene.people
        ? await loadPeople(scene.people, scene.label)
        : scene.detections
          ? await loadDetections(scene.detections, (cameras ?? shared)[scene.camera], { name: scene.label })
          : null;
      const events = scene.events
        ? parseEvents(await fetch(scene.events).then((r) => (r.ok ? r.json() : [])))
        : [];
      if (dropped) return;
      s.set({ sceneCalibration: cameras, route, dataset, events, selection: null, loading: null });
    };
    load().catch((e) => {
      if (!dropped) s.set({ error: `${scene.label}: ${e.message}`, loading: null });
    });
    return () => { dropped = true; };
  }, [s.calibration, s.recording.id]);

  const duration = s.dataset?.duration ?? s.mediaDuration;
  useEffect(() => {
    if (!s.playing || duration <= 0) return;
    last.current = performance.now();
    const tick = (now: number) => {
      const st = useStore.getState();
      const dt = ((now - last.current) / 1000) * st.rate;
      last.current = now;
      const next = st.time + dt;
      if (next >= duration) {
        if (st.loop) {
          st.set({ time: 0 });
          raf.current = requestAnimationFrame(tick);
          return;
        }
        st.set({ time: duration, playing: false });
        return;
      }
      st.set({ time: next });
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf.current);
  }, [s.playing, duration]);

  useEffect(() => {
    const probe = document.createElement("div");
    probe.style.cssText =
      "position:absolute;visibility:hidden;overflow:scroll;width:100px;height:100px";
    document.body.appendChild(probe);
    const w = probe.offsetWidth - probe.clientWidth;
    probe.remove();
    document.documentElement.style.setProperty("--scrollbar", `${w}px`);
  }, []);

  useEffect(() => {
    const v = s.timeView;
    if (v.end <= v.start || (s.time >= v.start && s.time <= v.end)) return;
    s.keepInView(s.time, duration);
  }, [s.time, duration]);

  useHotkey(" ", () => duration > 0 && s.set({ playing: !s.playing }), [s.playing, duration]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const el = document.activeElement;
      if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) return;
      e.preventDefault();
      if (e.shiftKey) s.redo(); else s.undo();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.undo, s.redo]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "f") return;
      e.preventDefault();
      s.setFilter({ open: true });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [s.setFilter]);

  const conceptWas = useRef<string | null>(null);
  useEffect(() => {
    const now = s.conceptId;
    if (now && now !== conceptWas.current) {
      const wanted = { eventLine: false, reference: false, ...CONCEPT_VIZ[now] };
      for (const key of Object.keys(wanted) as (keyof typeof s.viz)[]) {
        if (s.viz[key] !== wanted[key as keyof typeof wanted]) s.toggleViz(key);
      }
    }
    conceptWas.current = now;
  }, [s.conceptId, s.viz, s.toggleViz]);

  const trackCount = useMemo(() => usableTracks(s.dataset).length, [s.dataset]);

  return (
    <div className="app">
      <header className="titlebar">
        <Logo />

        <MenuBar>
          <Menu label="File">
            <MenuSection>Scenes</MenuSection>
            {s.recordings.map((r) => (
              <MenuItem key={r.id} checked={s.recording.id === r.id} title={r.note}
                        onSelect={() => s.set({ recording: r })}>
                {r.label}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem onSelect={() => events.current?.click()}>Import events…</MenuItem>
            <MenuItem disabled={!s.events.length}
                      hint={`${s.events.length}`}
                      onSelect={() => download(`events-${s.recording.id}-${stamp()}.json`,
                                               JSON.stringify(s.events, null, 2))}>
              Export events, as JSON…
            </MenuItem>
            <MenuItem disabled={!s.events.length}
                      onSelect={() => download(`events-${s.recording.id}-${stamp()}.csv`,
                                               eventsToCsv(s.events, s.recording.label),
                                               "text/csv")}>
              Export events, as CSV…
            </MenuItem>
            <MenuItem disabled={!s.events.length}
                      onSelect={() => download(`budget-${s.recording.id}-${stamp()}.csv`,
                                               budgetToCsv(s.events, s.recording.label),
                                               "text/csv")}>
              Export the time budget…
            </MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => {
              const png = captureViewport();
              if (!png) return;
              const a = document.createElement("a");
              a.href = png;
              a.download = `view-${s.recording.id}-${stamp()}.png`;
              a.click();
            }}>
              Save view as image…
            </MenuItem>
          </Menu>

          <Menu label="Edit">
            <MenuItem disabled={!s.past.length} hint={s.past.length ? `${s.past.length}` : undefined}
                      onSelect={() => s.undo()}>Undo</MenuItem>
            <MenuItem disabled={!s.future.length} onSelect={() => s.redo()}>Redo</MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={() => s.setFilter({ open: true })}>Find in annotations…</MenuItem>
            <MenuSeparator />
            <MenuItem disabled={!s.events.length}
                      onSelect={() => { if (s.events.length) s.replaceEvents([]); }}>
              Clear all events
            </MenuItem>
          </Menu>

          <Menu label="View">
            <MenuSection>Panels</MenuSection>
            {(Object.keys(PANEL_TITLES) as (keyof typeof PANEL_TITLES)[]).map((id) => (
              <MenuItem key={id} keepOpen checked={panelsOpen.has(id)}
                        onSelect={() => togglePanel(id)}>
                {PANEL_TITLES[id]}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuSection>Camera panes</MenuSection>
            <MenuItem keepOpen checked={s.sourceColumns === 1}
                      onSelect={() => s.setSourceColumns(1)}>One column</MenuItem>
            <MenuItem keepOpen checked={s.sourceColumns === 2}
                      onSelect={() => s.setSourceColumns(2)}>Two columns</MenuItem>
            <MenuSeparator />
            <MenuSection>Event lanes</MenuSection>
            <MenuItem keepOpen checked={s.lanesBy === "category"}
                      onSelect={() => s.setLanesBy("category")}>By what happened</MenuItem>
            <MenuItem keepOpen checked={s.lanesBy === "person"}
                      onSelect={() => s.setLanesBy("person")}>By who it happened to</MenuItem>
            <MenuSeparator />
            <MenuItem keepOpen checked={s.compactLanes}
                      onSelect={() => s.setCompactLanes(!s.compactLanes)}>
              Half-height lanes
            </MenuItem>
            <MenuSeparator />
            <MenuItem onSelect={resetLayout}>Reset layout</MenuItem>
          </Menu>

          <MenuBarSeparator />

          <Menu label="Concepts">
            {CONCEPTS.map((c) => (
              <MenuItem key={c.id} checked={s.conceptId === c.id} hint={c.need} title={c.shows}
                        onSelect={() => s.setConceptId(c.id)}>
                {c.id} · {c.name}
              </MenuItem>
            ))}
            <MenuSeparator />
            <MenuItem checked={s.conceptId === null} onSelect={() => s.setConceptId(null)}>
              No concept
            </MenuItem>
          </Menu>

        </MenuBar>

        <div className="spacer" />

        {s.dataset && <Badge>{trackCount} people</Badge>}

        <input
          ref={events} type="file" accept="application/json,.json" hidden
          onChange={async (e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (!file) return;
            try {
              s.replaceEvents(parseEvents(JSON.parse(await file.text())));
            } catch (err) {
              s.set({ error: `Could not read ${file.name}: ${(err as Error).message}` });
            }
          }}
        />
      </header>

      <div className="workspace-host">
        <Workspace panels={PANELS} />
      </div>

      <Replay />

      <LoadingVeil />
    </div>
  );
}

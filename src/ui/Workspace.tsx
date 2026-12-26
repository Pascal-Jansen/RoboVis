/** Dockable panels and their layout. */
import {
  useCallback, useEffect, useMemo, useSyncExternalStore, type ComponentType,
} from "react";
import {
  DockviewReact,
  type DockviewReadyEvent,
  type IDockviewPanelProps,
  type IDockviewHeaderActionsProps,
  type DockviewApi,
} from "dockview-react";
import { useStore } from "@/state/store";

const LAYOUT_KEY = "robovis.layout";

export type PanelId = "cameras" | "scene" | "inspector" | "settings";

export const PANEL_TITLES: Record<PanelId, string> = {
  cameras: "Cameras",
  scene: "Scene",
  inspector: "Inspector",
  settings: "Settings",
};

let dock: DockviewApi | null = null;

export function Workspace({ panels }: { panels: Record<PanelId, ComponentType> }) {
  const components = useMemo(
    () => Object.fromEntries(
      (Object.keys(panels) as PanelId[]).map((id) => {
        const C = panels[id];
        return [id, (_: IDockviewPanelProps) => <C />];
      }),
    ),
    [panels],
  );

  const onReady = useCallback((event: DockviewReadyEvent) => {
    dock = event.api;

    const saved = localStorage.getItem(LAYOUT_KEY);
    let restored = false;
    if (saved) {
      try {
        event.api.fromJSON(JSON.parse(saved));
        restored = event.api.panels.length > 0;
      } catch {
        localStorage.removeItem(LAYOUT_KEY);
      }
    }
    if (!restored) buildDefault(event.api);

    refreshOpen();
    event.api.onDidLayoutChange(() => {
      refreshOpen();
      try { localStorage.setItem(LAYOUT_KEY, JSON.stringify(event.api.toJSON())); }
      catch {  }
    });
  }, []);

  useEffect(() => () => { dock = null; refreshOpen(); }, []);

  return (
    <DockviewReact
      className="workspace"
      components={components}
      onReady={onReady}
      rightHeaderActionsComponent={HeaderActions}
      defaultRenderer="always"
    />
  );
}

function buildDefault(d: DockviewApi) {
  d.clear();
  const scene = d.addPanel({ id: "scene", component: "scene", title: PANEL_TITLES.scene });
  d.addPanel({ id: "cameras", component: "cameras", title: PANEL_TITLES.cameras,
               position: { referencePanel: scene, direction: "left" } });
  const inspector = d.addPanel({
    id: "inspector", component: "inspector", title: PANEL_TITLES.inspector,
    position: { referencePanel: scene, direction: "right" } });
  d.addPanel({ id: "settings", component: "settings", title: PANEL_TITLES.settings,
               position: { referenceGroup: inspector.group } });
  inspector.api.setActive();
  sizeDefault(d);
}

function sizeDefault(d: DockviewApi) {
  let tries = 0;
  const apply = () => {
    const w = d.width, h = d.height;
    if (w < 320 || h < 120) {
      if (tries++ < 30) requestAnimationFrame(apply);
      return;
    }
    d.getPanel("cameras")?.api.setSize({ width: Math.min(260, Math.round(w * 0.25)) });
    d.getPanel("inspector")?.api.setSize({ width: Math.min(320, Math.round(w * 0.25)) });
  };
  requestAnimationFrame(apply);
}

const listeners = new Set<() => void>();
let openIds = "";

function refreshOpen() {
  const next = dock ? dock.panels.map((p) => p.id).sort().join(",") : "";
  if (next === openIds) return;
  openIds = next;
  for (const l of listeners) l();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };

export function usePanelsOpen(): Set<PanelId> {
  const snapshot = useSyncExternalStore(subscribe, () => openIds, () => openIds);
  return useMemo(() => new Set(snapshot ? snapshot.split(",") as PanelId[] : []), [snapshot]);
}

export function togglePanel(id: PanelId): void {
  if (!dock) return;
  const existing = dock.getPanel(id);
  if (existing) existing.api.close();
  else open(id);
}

export function openPanel(id: PanelId): void {
  open(id);
}

export function resetLayout(): void {
  if (!dock) return;
  localStorage.removeItem(LAYOUT_KEY);
  buildDefault(dock);
}

function open(id: PanelId) {
  if (!dock) return;
  const existing = dock.getPanel(id);
  if (existing) { existing.api.setActive(); return; }
  const scene = dock.getPanel("scene");
  const where = id === "cameras" ? "left" : "right";
  dock.addPanel({
    id, component: id, title: PANEL_TITLES[id],
    ...(scene ? { position: { referencePanel: scene, direction: where } } : {}),
  });
}

function HeaderActions({ activePanel }: IDockviewHeaderActionsProps) {
  const columns = useStore((s) => s.sourceColumns);
  const setColumns = useStore((s) => s.setSourceColumns);
  if (activePanel?.id !== "cameras") return null;
  return (
    <div className="dv-actions">
      {([1, 2] as const).map((n) => (
        <button
          key={n}
          className="dv-actions__btn"
          aria-pressed={columns === n}
          aria-label={n === 1 ? "One column" : "Two columns"}
          title={n === 1 ? "One column" : "Two columns, for comparing angles side by side"}
          onClick={() => setColumns(n)}
        >
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden>
            {n === 1 ? (
              <rect x="2.5" y="3" width="11" height="10" rx="1.6"
                    fill="none" stroke="currentColor" strokeWidth="1.5" />
            ) : (
              <>
                <rect x="1.5" y="3" width="6" height="10" rx="1.4"
                      fill="none" stroke="currentColor" strokeWidth="1.5" />
                <rect x="8.5" y="3" width="6" height="10" rx="1.4"
                      fill="none" stroke="currentColor" strokeWidth="1.5" />
              </>
            )}
          </svg>
        </button>
      ))}
    </div>
  );
}

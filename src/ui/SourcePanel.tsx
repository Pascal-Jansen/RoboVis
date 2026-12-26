/** The Cameras panel with the videos, synchronized to the playback time. */
import { useCallback, useEffect, useRef, useState } from "react";
import { sourcesFor, type VideoSource } from "@/data/sources";
import { useStore } from "@/state/store";
import { singleOf } from "@/state/palette";
import { followClock } from "./followClock";
import { EntityIcon } from "./EntityIcon";

const OPEN_KEY = "robovis.cameraTree";

type Group = { id: string; label: string; note: string; sources: VideoSource[] };

const groupsFor = (cams: Parameters<typeof sourcesFor>[0]): Group[] => [
  { id: "static", label: "Static cameras", note: "Calibrated", sources: sourcesFor(cams) },
];

const ROOT = "scene";

export function SourcePanel({
  loaded, time, playing, onToggle,
}: {
  loaded: Set<string>;
  time: number;
  playing: boolean;
  onToggle: (id: string) => void;
}) {
  const [open, setOpen] = useState<Set<string>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(OPEN_KEY) ?? "null");
      if (Array.isArray(saved)) return new Set(saved as string[]);
    } catch {  }
    return new Set([ROOT, "static"]);
  });

  const toggleOpen = useCallback((id: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      try { localStorage.setItem(OPEN_KEY, JSON.stringify([...next])); } catch {  }
      return next;
    });
  }, []);

  const columns = useStore((s) => s.sourceColumns);
  const recording = useStore((s) => s.recording);
  const GROUPS = groupsFor(recording.cams);
  const tree = useRef<HTMLDivElement>(null);

  const onKeyDown = useCallback((e: React.KeyboardEvent) => {
    const rows = [...(tree.current?.querySelectorAll<HTMLElement>("[role='treeitem']") ?? [])];
    const i = rows.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    const row = rows[i];
    const id = row.dataset.node!;
    const expandable = row.getAttribute("aria-expanded") !== null;
    const isOpen = row.getAttribute("aria-expanded") === "true";
    const move = (to: number) => { rows[Math.max(0, Math.min(rows.length - 1, to))]?.focus(); };
    switch (e.key) {
      case "ArrowDown": move(i + 1); break;
      case "ArrowUp": move(i - 1); break;
      case "ArrowRight":
        if (expandable && !isOpen) row.click(); else move(i + 1);
        break;
      case "ArrowLeft": {
        if (expandable && isOpen) { row.click(); break; }
        const level = Number(row.getAttribute("aria-level"));
        let parent = -1;
        for (let k = i - 1; k >= 0; k--) {
          if (Number(rows[k].getAttribute("aria-level")) < level) { parent = k; break; }
        }
        if (parent >= 0) move(parent);
        break;
      }
      case "Home": move(0); break;
      case "End": move(rows.length - 1); break;
      default: return;
    }
    void id;
    e.preventDefault();
  }, []);

  const reveal = useStore((st) => st.revealSource);
  useEffect(() => {
    if (!reveal) return;
    const group = GROUPS.find((g) => g.sources.some((s) => s.id === reveal.id));
    setOpen((prev) => {
      const next = new Set(prev);
      next.add(ROOT);
      if (group) next.add(group.id);
      return next;
    });
    const t = setTimeout(() => {
      tree.current?.querySelector(`[data-node="${reveal.id}"]`)
        ?.scrollIntoView({ block: "nearest" });
    }, 0);
    return () => clearTimeout(t);
  }, [reveal]);

  const rootOpen = open.has(ROOT);
  const total = GROUPS.reduce((n, g) => n + g.sources.length, 0);

  return (
    <aside className="sources" aria-label="Camera sources">
      <div className="tree" role="tree" aria-label="Cameras" ref={tree} onKeyDown={onKeyDown}>
        <Row level={1} open={rootOpen}
             label={recording.label} note={recording.note}
             count={total} id={ROOT} onClick={() => toggleOpen(ROOT)} icon="scene" />

        {rootOpen && (
          <div role="group">
            {GROUPS.map((g) => {
              const groupOpen = open.has(g.id);
              return (
                <div key={g.id} role="none">
                  <Row level={2} open={groupOpen} label={g.label}
                       note={g.note}
                       count={g.sources.length} id={g.id}
                       onClick={() => toggleOpen(g.id)} icon="folder" />

                  {groupOpen && (
                    <div role="group"
                         className={`tree__children${columns === 2 ? " tree__children--split" : ""}`}>
                      {g.sources.map((s) => (
                        <Camera key={s.id} source={s} columns={columns}
                                open={s.src ? loaded.has(s.id) : open.has(s.id)}
                                time={time} playing={playing}
                                onClick={() => (s.src ? onToggle(s.id) : toggleOpen(s.id))} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </aside>
  );
}

function TreeIcon({ kind }: { kind: "scene" | "folder" }) {
  return (
    <svg className="tree__icon" viewBox="0 0 12 12" width="12" height="12" aria-hidden>
      {kind === "scene"
        ? <path d="M6 1 11.2 5.3V11H7.4V7.5H4.6V11H.8V5.3Z" fill="currentColor" />
        : <path d="M.9 3.1c0-.5.4-.9.9-.9h2.6l1.2 1.2h4.6c.5 0 .9.4.9.9v5.3c0 .5-.4.9-.9.9H1.8c-.5 0-.9-.4-.9-.9Z"
                fill="currentColor" />}
    </svg>
  );
}

function Twisty({ open }: { open: boolean }) {
  return (
    <svg className="tree__twisty" viewBox="0 0 12 12" width="12" height="12" aria-hidden
         style={{ transform: open ? "rotate(90deg)" : "none" }}>
      <path d="M4.5 2.5 8.5 6l-4 3.5z" fill="currentColor" />
    </svg>
  );
}

function Row({
  level, open, label, note, count, id, onClick, icon, dot, chip, indent,
}: {
  level: number; open: boolean; label: string; note?: string;
  count?: number; id: string; onClick: () => void;
  icon?: "scene" | "folder"; dot?: string; chip?: string;
  indent?: number;
}) {
  return (
    <button
      role="treeitem" data-node={id}
      aria-expanded={open} aria-level={level}
      className={`tree__row${open ? " tree__row--open" : ""}`}
      style={{ paddingInlineStart: indent ?? 6 + (level - 1) * 14 }}
      onClick={onClick}
      tabIndex={level === 1 ? 0 : -1}
    >
      <Twisty open={open} />
      {icon && <TreeIcon kind={icon} />}
      {dot && <EntityIcon kind="camera" colour={dot} size={16} title={label} />}
      <span className="tree__label">
        {label}
        {note && <span className="tree__note">{note}</span>}
      </span>
      {chip && <span className="tree__chip">{chip}</span>}
      {count != null && <span className="tree__count">{count}</span>}
    </button>
  );
}

const LEVEL = 3;

function Camera({
  source, open, time, playing, onClick, columns,
}: {
  source: VideoSource; open: boolean; time: number; playing: boolean;
  onClick: () => void; columns: 1 | 2;
}) {
  const video = useRef<HTMLVideoElement>(null);

  const src = source.src;
  const rate = useStore((st) => st.rate);
  const cameraSingle = singleOf(useStore((st) => st.palette).cameras);
  useEffect(() => {
    const v = video.current;
    if (!v || !open) return;
    followClock(v, time, playing, rate);
  }, [time, playing, open, rate]);

  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady((video.current?.readyState ?? 0) >= 2);
  }, [src]);

  const [span, setSpan] = useState(0);
  useEffect(() => { setSpan(0); }, [src]);
  const longest = useStore((st) => st.mediaDuration);
  const endsEarly = span > 0 && longest - span > 1;

  const available = Boolean(src);

  const split = columns === 2;
  return (
    <div role="none"
         className={`tree__cell${open ? " tree__cell--open" : ""}`}
         style={{ ["--cell-indent" as string]: `${split ? 6 : 6 + (LEVEL - 1) * 14}px` }}>
      <Row level={3} open={open} label={source.label}
           note={source.body}
           id={source.id} onClick={onClick} dot={cameraSingle ?? source.colour}
           chip={!available ? "No video"
                 : endsEarly ? `Ends at ${span.toFixed(1)} s` : undefined}
           indent={split ? 6 : undefined} />
      {open && (
        <div className="tree__preview" style={{ marginInlineStart: split ? 6 : 34 }}>
          {src ? (
            <>
            <video
              ref={video} src={src} muted playsInline preload="auto"
              onLoadedMetadata={(e) => {
                const d = e.currentTarget.duration;
                if (!Number.isFinite(d)) return;
                setSpan(d);
                const st = useStore.getState();
                if (d > st.mediaDuration) st.set({ mediaDuration: d });
              }}
              onLoadedData={() => setReady(true)}
              onError={() => setReady(true)}
            />
            {!ready && (
              <div className="source__loading">
                <span className="spinner" />
              </div>
            )}
            </>
          ) : (
            <div className="source__placeholder">
              <span>No video for this camera</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

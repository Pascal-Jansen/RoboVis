/** The timeline: one lane per event category or per person. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { allCategories, eventColour, categoryById, type AnnotationEvent } from "@/state/events";
import { EntityIcon } from "./EntityIcon";
import { clock as fmt } from "./clock";
import { readable, contrast, parseColour } from "./readable";
import { EventIcon } from "./EventIcon";
import { trackColour } from "@/scene/people";
import { useStore } from "@/state/store";
import { singleOf } from "@/state/palette";
import { filterActive, matches, type Filter } from "@/state/filter";
import { AttentionStrips } from "./AttentionStrips";
import { ExposureStrips } from "./ExposureStrips";
import { byPerson } from "@/concepts/c2";

const NOBODY = "#8e8e93";

const MAX_ROWS = 6;
const VISIBLE_ROWS = MAX_ROWS - 1;

type Packed = AnnotationEvent & { row: number };

function pack(list: Packed[], duration: number): Packed[] {
  const minSpan = Math.max(duration * 0.006, 0.05);
  const ends: number[] = [];
  return [...list]
    .sort((a, b) => a.start - b.start || a.end - b.end)
    .map((e) => {
      const span = Math.max(e.end - e.start, minSpan);
      let row = ends.findIndex((end) => end <= e.start);
      if (row === -1) { row = ends.length; ends.push(0); }
      ends[row] = e.start + span;
      return { ...e, row };
    });
}

function overflowBands(
  hidden: Packed[], duration: number,
): { start: number; end: number; n: number }[] {
  if (!hidden.length) return [];
  const minSpan = Math.max(duration * 0.006, 0.05);
  const out: { start: number; end: number; n: number }[] = [];
  for (const e of [...hidden].sort((a, b) => a.start - b.start)) {
    const end = Math.max(e.end, e.start + minSpan);
    const last = out[out.length - 1];
    if (last && e.start <= last.end) {
      last.end = Math.max(last.end, end);
      last.n += 1;
    } else {
      out.push({ start: e.start, end, n: 1 });
    }
  }
  return out;
}

const hexOf = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

const subtypeLabel = (e: AnnotationEvent) =>
  categoryById(e.category)?.subtypes.find((s) => s.id === e.subtype)?.label ?? null;

const inkOn = (fill: string): string => {
  const rgb = parseColour(fill);
  return contrast(rgb, [0, 0, 0]) >= contrast(rgb, [255, 255, 255]) ? "#000" : "#fff";
};

export function EventPane({
  duration, time, events, selectedTrack, onSeek, onSelectEvent, onAddEvent, onSelectTrack, selectedEvent,
  lanesBy, view, filter, compact,
}: {
  duration: number;
  time: number;
  events: AnnotationEvent[];
  selectedTrack: number | null;
  lanesBy: "category" | "person";
  onSeek: (t: number) => void;
  onSelectEvent: (id: string | null) => void;
  onAddEvent: (category: string, at: number, end?: number) => void;
  onSelectTrack: (track: number) => void;
  view: { start: number; end: number };
  selectedEvent: string | null;
  filter: Filter;
  compact: boolean;
}) {
  const lanes = useRef<HTMLDivElement>(null);
  const axis = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);

  const [laneBg, setLaneBg] = useState<number[]>([44, 44, 48]);
  const dark = useStore((s) => s.dark);
  const eventTypes = useStore((s) => s.eventTypes);
  const addEventType = useStore((s) => s.addEventType);
  const removeEventType = useStore((s) => s.removeEventType);
  const categories = useMemo(() => allCategories(), [eventTypes]);
  const [drawing, setDrawing] = useState<{ lane: string; from: number; to: number } | null>(null);
  const [sizing, setSizing] = useState<{ id: string; edge: "start" | "end" } | null>(null);
  const setEventSpan = useStore((s) => s.setEventSpan);

  const [naming, setNaming] = useState(false);
  const [draftName, setDraftName] = useState("");

  useEffect(() => {
    const measure = () => {
      const el = lanes.current?.querySelector(".lane__track");
      if (!el) return;
      const parse = (v: string) => (v.match(/[\d.]+/g) ?? []).map(Number);
      let base = [0, 0, 0];
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor);
        if (c.length >= 3 && (c.length < 4 || c[3] === 1)) { base = c.slice(0, 3); break; }
      }
      const own = parse(getComputedStyle(el).backgroundColor);
      const a = own.length > 3 ? own[3] : 1;
      setLaneBg(own.slice(0, 3).map((v, i) => a * v + (1 - a) * base[i]));
    };
    measure();
  }, [lanesBy, dark]);

  const win = view.end > view.start ? view : { start: 0, end: duration };
  const span = Math.max(win.end - win.start, 1e-6);
  const pctOf = useCallback((t: number) => ((t - win.start) / span) * 100,
                            [win.start, span]);

  const narrowing = filterActive(filter);
  const conceptId = useStore((st) => st.conceptId);
  // C2 and C3 replace the event lanes by their own rows.
  const showLanes = conceptId !== "C2" && conceptId !== "C3";
  const behaviors = useStore((st) => st.behaviors);
  const c2Params = useStore((st) => st.c2Params);
  const c3Series = useStore((st) => st.c3Series);
  const c3Params = useStore((st) => st.c3Params);
  const sceneId = useStore((st) => st.recording.id);
  const c2ByPerson = useMemo(() => byPerson(behaviors, sceneId), [behaviors, sceneId]);
  const palette = useStore((st) => st.palette);
  const eventSingle = singleOf(palette.events);
  const personSingle = singleOf(palette.people);

  const [trackPx, setTrackPx] = useState(0);
  useEffect(() => {
    const el = axis.current;
    if (!el) return;
    setTrackPx(el.getBoundingClientRect().width);
    const ro = new ResizeObserver(([entry]) => setTrackPx(entry.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const timeAt = useCallback((clientX: number) => {
    const r = axis.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || duration <= 0) return 0;
    return Math.max(0, Math.min(duration, win.start + ((clientX - r.left) / r.width) * span));
  }, [duration, win.start, span]);

  const lanesList = useMemo(() => {
    if (lanesBy === "person") {
      const m = new Map<number | null, AnnotationEvent[]>();
      for (const e of events) {
        if (!m.has(e.track)) m.set(e.track, []);
        m.get(e.track)!.push(e);
      }
      return [...m.entries()]
        .sort((a, b) => (a[0] ?? Infinity) - (b[0] ?? Infinity))
        .map(([track, list]) => ({
          id: `p${track ?? "none"}`,
          kind: "person" as const,
          track,
          label: track === null ? "Nobody in particular" : `Person ${track}`,
          note: `${list.length} event${list.length === 1 ? "" : "s"}`,
          colour: track === null ? (personSingle ?? NOBODY)
                        : hexOf(trackColour(track, personSingle)),
          events: pack(list as Packed[], duration),
        }));
    }
    return categories.map((c) => ({
      id: c.id,
      kind: "category" as const,
      track: null as number | null,
      label: c.label,
      note: c.description,
      colour: eventSingle ?? c.colour,
      events: pack(events.filter((e) => e.category === c.id) as Packed[], duration),
    }));
  }, [events, duration, lanesBy, eventSingle, personSingle, categories]);

  return (
    <section className={`events${compact ? " events--compact" : ""}`} aria-label="Events">
      <div
        ref={lanes}
        className="events__lanes"
        onMouseMove={(e) => setHover(timeAt(e.clientX))}
        onMouseLeave={() => setHover(null)}
      >
        {conceptId === "C2" && (
          <AttentionStrips byPerson={c2ByPerson} duration={duration} pctOf={pctOf}
                           params={c2Params} onSeek={onSeek} onPick={onSelectTrack} />
        )}
        {conceptId === "C3" && c3Series && (
          <ExposureStrips series={c3Series} rankK={c3Params.rankK} pctOf={pctOf}
                          duration={duration} onSeek={onSeek} onPick={onSelectTrack} />
        )}
        {showLanes && lanesList.map((lane) => {
          const shown = lane.events.filter((e) => e.row < VISIBLE_ROWS);
          const hidden = lane.events.filter((e) => e.row >= VISIBLE_ROWS);
          const bands = overflowBands(
            narrowing ? hidden.filter((e) => matches(e, filter)) : hidden, duration);
          const rows = hidden.length
            ? MAX_ROWS
            : Math.max(1, ...lane.events.map((e) => e.row + 1), 1);
          return (
            <div key={lane.id} className="lane" style={{ ["--rows" as string]: rows }}>
              <button
                className="lane__head"
                title={lane.kind === "category"
                  ? `${lane.note}. Click the lane to add one here`
                  : lane.note}
                style={{ ["--lane" as string]: readable(lane.colour, laneBg, 2.6) }}
                onClick={lane.kind === "person" && lane.track !== null
                  ? () => onSelectTrack(lane.track as number)
                  : undefined}
              >
                <span className="lane__glyph" style={{ color: readable(lane.colour, laneBg, 2.6) }}>
                  {lane.kind === "category"
                    ? <EventIcon category={lane.id} size={26} title={lane.label} />
                    : <EntityIcon kind="person" colour={lane.colour} size={22} title={lane.label} />}
                </span>
                <span className="lane__name">{lane.label}</span>
                <span className="lane__count">
                    {lane.events.length || ""}
                    {hidden.length > 0 && <b title={`${hidden.length} do not fit`}>
                      +{hidden.length}</b>}
                  </span>
              </button>

              {lane.kind === "category" && categoryById(lane.id)?.custom && (
                <button
                  className="lane__remove"
                  aria-label={`Remove the ${lane.label} event type`}
                  title={lane.events.length
                    ? `Remove "${lane.label}" and its ${lane.events.length} event`
                      + `${lane.events.length === 1 ? "" : "s"}. Undo brings both back`
                    : `Remove the "${lane.label}" event type`}
                  onClick={(e) => { e.stopPropagation(); removeEventType(lane.id); }}
                >
                  <svg viewBox="0 0 12 12" width="11" height="11" aria-hidden fill="none"
                       stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
                    <path d="M3 3l6 6M9 3l-6 6" />
                  </svg>
                </button>
              )}

              <div
                className="lane__track"
                style={{ cursor: lane.kind === "category" ? "copy" : "default" }}
                onPointerDown={(e) => {
                  if (e.button !== 0) return;
                  if ((e.target as HTMLElement).closest(".mark")) return;
                  if (lane.kind !== "category") { onSeek(timeAt(e.clientX)); return; }
                  e.currentTarget.setPointerCapture(e.pointerId);
                  const t = timeAt(e.clientX);
                  setDrawing({ lane: lane.id, from: t, to: t });
                }}
                onPointerMove={(e) => {
                  if (drawing?.lane !== lane.id) return;
                  setDrawing({ ...drawing, to: timeAt(e.clientX) });
                }}
                onPointerUp={() => {
                  if (drawing?.lane !== lane.id) return;
                  const from = Math.min(drawing.from, drawing.to);
                  const to = Math.max(drawing.from, drawing.to);
                  setDrawing(null);
                  onAddEvent(lane.id, from, to - from > 1 / 25 ? to : undefined);
                }}
              >
                {drawing?.lane === lane.id
                  && Math.abs(drawing.to - drawing.from) > 1e-6 && (
                  <div
                    className="mark mark--drawing"
                    style={{
                      left: `${pctOf(Math.min(drawing.from, drawing.to))}%`,
                      width: `${Math.max(pctOf(Math.abs(drawing.to - drawing.from)), 0.2)}%`,
                      top: "2px", height: "calc(var(--row-h) - 3px)",
                    }}
                  />
                )}
                {shown.map((ev) => {
                  const left = pctOf(ev.start);
                  const width = Math.max(pctOf(ev.end - ev.start), 0.45);
                  const dim = (selectedTrack !== null && ev.track !== null
                    && ev.track !== selectedTrack)
                    || (narrowing && !matches(ev, filter));
                  const cat = categoryById(ev.category);
                  const who = ev.track !== null ? `Person ${ev.track}` : null;
                  const fill = ev.track !== null ? hexOf(trackColour(ev.track, personSingle))
                                                 : (personSingle ?? NOBODY);
                  const namePx = who ? who.length * 5.7 + 7 : 0;
                  const showName = who !== null && (width / 100) * trackPx >= namePx;
                  return (
                    <button
                      key={ev.id}
                      className={`mark mark--${ev.state}${selectedEvent === ev.id ? " mark--sel" : ""}`}
                      style={{
                        left: `${left}%`, width: `${width}%`,
                        top: `calc(${ev.row} * var(--row-h) + 2px)`,
                        height: "calc(var(--row-h) - 3px)",
                        background: readable(fill, laneBg),
                        opacity: dim ? 0.18 : undefined,
                        outlineColor: readable(
                          eventSingle ?? eventColour(ev.category, ev.subtype), laneBg),
                      }}
                      title={[
                        who ? `${cat?.label ?? "Event"} event for ${who}`
                            : `${cat?.label ?? "Event"} event`,
                        subtypeLabel(ev),
                        ev.end - ev.start > 0.005
                          ? `${fmt(ev.start)}–${fmt(ev.end)}`
                          : fmt(ev.start),
                        ev.cameras.length ? `seen in ${ev.cameras.join(", ")}` : null,
                        ev.note || null,
                      ].filter(Boolean).join(" · ")}
                      onClick={(e) => { e.stopPropagation(); onSelectEvent(ev.id); onSeek(ev.start); }}
                    >
                      {showName && (
                        <span className="mark__who" style={{ color: inkOn(readable(fill, laneBg)) }}>
                          {who}
                        </span>
                      )}
                      {(["start", "end"] as const).map((edge) => (
                        <span
                          key={edge}
                          className={`mark__grip mark__grip--${edge === "start" ? "l" : "r"}`}
                          onPointerDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            (e.target as HTMLElement).setPointerCapture(e.pointerId);
                            setSizing({ id: ev.id, edge });
                          }}
                          onPointerMove={(e) => {
                            if (sizing?.id !== ev.id || sizing.edge !== edge) return;
                            const t = timeAt(e.clientX);
                            const now = events.find((x) => x.id === ev.id);
                            if (!now) return;
                            const a = edge === "start" ? t : now.start;
                            const b = edge === "start" ? now.end : t;
                            setEventSpan(ev.id, Math.min(a, b), Math.max(a, b));
                          }}
                          onPointerUp={() => setSizing(null)}
                          onClick={(e) => e.stopPropagation()}
                        />
                      ))}
                    </button>
                  );
                })}

                {bands.map((b, i) => (
                  <div
                    key={`ov${i}`}
                    className="mark mark--overflow"
                    style={{
                      left: `${pctOf(b.start)}%`,
                      width: `${Math.max(pctOf(b.end - b.start), 0.45)}%`,
                      top: `calc(${VISIBLE_ROWS} * var(--row-h) + 2px)`,
                      height: "calc(var(--row-h) - 3px)",
                    }}
                    title={`${b.n} more ${narrowing ? "matching " : ""}here than fit. `
                      + `Switch the lanes to "by who it happened to" to see them apart.`}
                  >
                    +{b.n}
                  </div>
                ))}
              </div>
            </div>
          );
        })}

        {lanesBy === "category" && showLanes && (
          <div className="lane lane--add">
            {naming ? (
              <form
                className="lane__add"
                onSubmit={(e) => {
                  e.preventDefault();
                  const label = draftName.trim();
                  if (label) addEventType(label);
                  setDraftName("");
                  setNaming(false);
                }}
              >
                <input
                  autoFocus
                  value={draftName}
                  placeholder="What does it record?"
                  aria-label="Name for the new event type"
                  onChange={(e) => setDraftName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key !== "Escape") return;
                    e.stopPropagation();
                    setDraftName("");
                    setNaming(false);
                  }}
                  onBlur={() => { setDraftName(""); setNaming(false); }}
                />
              </form>
            ) : (
              <button className="lane__add" onClick={() => setNaming(true)}
                      title="Make a new kind of event, with a lane of its own">
                <span className="lane__glyph"><EventIcon category="__custom" size={20} /></span>
                <span className="lane__name">+ Add Event Type</span>
              </button>
            )}
          </div>
        )}

        <div ref={axis} className="events__axis">
          <div className="events__playhead" style={{ left: `${pctOf(time)}%` }} />
          {hover !== null && (
            <div className="events__hover" style={{ left: `${pctOf(hover)}%` }}>
              <span>{fmt(hover)}</span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/** Inspector for the selected person, robot, or camera. */
import { useMemo } from "react";
import { useStore, sameSubject, calibrationInForce, type Selection } from "@/state/store";
import { singleOf } from "@/state/palette";
import { smooth, usable, usableTracks, type Dataset } from "@/data/detections";
import { trackColour } from "@/scene/people";
import { opticalAxis } from "@/data/detections";
import { CAMERA_META, type CameraId } from "@/data/site";
import { sourcesFor } from "@/data/sources";
import { ROBOTS } from "@/data/robots";
import { robotAt, routePolyline, type Route } from "@/data/route";
import { SectionTitle, Group, Row, Badge, Button } from "./index";
import { EventIcon } from "./EventIcon";
import { EntityIcon } from "./EntityIcon";
import { categoryById, type AnnotationEvent } from "@/state/events";
import { byCategory, byPerson } from "@/state/stats";

const m = (v: number, digits = 2) => `${v.toFixed(digits)} m`;
const clock = (t: number) =>
  `${String(Math.floor(t / 60)).padStart(2, "0")}:${(t % 60).toFixed(2).padStart(5, "0")}`;
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

function personFacts(dataset: Dataset, track: number, time: number) {
  const t = dataset.tracks.get(track);
  if (!t) return null;
  const pts = smooth(usable(t.samples), dataset.fps);
  if (!pts.length) return null;

  const walked = pts.reduce(
    (a, p, i) => (i ? a + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);
  const first = pts[0].frame / dataset.fps;
  const last = pts[pts.length - 1].frame / dataset.fps;

  const frame = time * dataset.fps;
  let i = 0;
  for (let k = 1; k < pts.length; k++) {
    if (Math.abs(pts[k].frame - frame) < Math.abs(pts[i].frame - frame)) i = k;
  }
  const here = pts[i];
  const present = Math.abs(here.frame - frame) <= dataset.fps * 0.5;
  const win = Math.max(1, Math.round(dataset.fps * 0.25));
  const a = pts[Math.max(0, i - win)], b = pts[Math.min(pts.length - 1, i + win)];
  const dt = (b.frame - a.frame) / dataset.fps;
  const speed = dt > 0 ? Math.hypot(b.x - a.x, b.y - a.y) / dt : 0;

  return { here, present, speed, walked, first, last, samples: pts.length,
           raw: t.samples.length, clipped: t.samples.filter((s) => s.clipped).length };
}

function LookThrough({ at }: { at: Selection }) {
  const pov = useStore((s) => s.pov);
  const povMode = useStore((s) => s.povMode);
  const setPov = useStore((s) => s.setPov);
  const riding = sameSubject(pov, at);

  const eye = (
    <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden fill="none"
         stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
      <path d="M1.8 12S5.5 5.5 12 5.5 22.2 12 22.2 12 18.5 18.5 12 18.5 1.8 12 1.8 12Z" />
      <circle cx="12" cy="12" r="2.7" />
    </svg>
  );

  const btn = (mode: "first" | "third", label: string, title: string) => {
    const on = riding && povMode === mode;
    return (
      <button
        className={`lookthrough${on ? " lookthrough--on" : ""}`}
        aria-pressed={on}
        title={on ? "Leave this view" : title}
        onClick={() => setPov(on ? null : at, mode)}
      >
        {eye}{on ? "Leave" : label}
      </button>
    );
  };

  return (
    <div className="lookthrough__row">
      {btn("first", "First person", "Sit at their eyes and follow them")}
      {btn("third", "Third person", "Sit behind them and follow them")}
    </div>
  );
}

export function Inspector() {
  const personSingle = singleOf(useStore((st) => st.palette).people);
  const selection = useStore((s) => s.selection);
  const dataset = useStore((s) => s.dataset);
  const route = useStore((s) => s.route);
  const robotId = useStore((s) => s.robot);
  const time = useStore((s) => s.time);
  const events = useStore((s) => s.events);
  const select = useStore((s) => s.select);
  const calibration = useStore(calibrationInForce);
  const recording = useStore((s) => s.recording);
  const palette = useStore((s) => s.palette);
  const hidePerson = useStore((s) => s.hidePerson);
  const showPersonAgain = useStore((s) => s.showPersonAgain);
  const hiddenHere = useStore((s) => s.selection?.kind === "person"
    && (s.hiddenBy[s.recording.id] ?? []).includes(s.selection.track));

  const people = useMemo(() => usableTracks(dataset), [dataset]);

  if (!selection) {
    return (
      <div className="inspector inspector--empty">
        <p>
          Nothing selected. Click a person or the robot in the scene, or pick
          someone here.
        </p>
        <div className="chips">
          {people.map((id) => (
            <button key={id} className="chip"
                    onClick={() => select({ kind: "person", track: id })}>
              <EntityIcon kind="person" colour={hex(trackColour(id, personSingle))} size={14}
                          title={`Person ${id}`} />
              Person {id}
            </button>
          ))}
          {dataset && (
            <button className="chip" onClick={() => select({ kind: "robot" })}>
              <EntityIcon kind="robot" colour="#9fb3c8" size={14}
                          title={ROBOTS[robotId].label} />
              {ROBOTS[robotId].label}
            </button>
          )}
        </div>

        {events.length > 0 && <Budget events={events} />}
      </div>
    );
  }

  if (selection.kind === "robot") {
    const r = ROBOTS[robotId];
    const at = route ? robotAt(route, time) : null;
    return (
      <div className="inspector">
        <Header kind="robot" colour="#9fb3c8" title={r.label} sub="Robot"
              onClear={() => select(null)} />
        <LookThrough at={{ kind: "robot" }} />
        <Group>
          <Row label="Model" value={r.label} />
          <Row label="Footprint" value={`${r.size[0].toFixed(2)} × ${r.size[1].toFixed(2)} m`} />
          <Row label="Height" value={m(r.size[2])} />
        </Group>

        <SectionTitle>At this moment</SectionTitle>
        <Group plain>
          {at ? (
            <>
              <Row label="Position" value={`${at.x.toFixed(2)}, ${at.y.toFixed(2)} m`} />
              <Row label="Heading" value={`${((at.heading * 180) / Math.PI).toFixed(0)}°`} />
            </>
          ) : (
            <Row label="Position" value="No route loaded" />
          )}
        </Group>

        {route && (
          <>
            <SectionTitle>Route</SectionTitle>
            <Group plain>
              <Row label="Waypoints" value={String(route.waypoints.length)} />
              <Row label="Length" value={m(routeLength(route), 1)} />
            </Group>
          </>
        )}
      </div>
    );
  }

  if (selection.kind === "camera") {
    const c = calibration?.[selection.id as CameraId];
    const meta = CAMERA_META[selection.id as CameraId];
    const src = sourcesFor(recording.cams).find((v) => v.id === selection.id);
    const ax = c ? opticalAxis(c) : null;
    const deg = (r: number) => `${((r * 180) / Math.PI).toFixed(1)}°`;
    return (
      <div className="inspector">
        <Header kind="camera" colour={singleOf(palette.cameras) ?? src?.colour ?? "#8e8e93"}
                title={meta?.label ?? selection.id}
                sub={src?.body ?? "Static camera"}
                onClear={() => select(null)} />
        <LookThrough at={{ kind: "camera", id: selection.id }} />
        {!c ? (
          <div className="empty">This camera has no calibration.</div>
        ) : (
          <>
            <SectionTitle>Where it is</SectionTitle>
            <Group plain>
              <Row label="Position" value={`${c.x.toFixed(2)}, ${c.y.toFixed(2)} m`} />
              <Row label={<span>Height<span className="row__note">
                above the floor, ±{c.height_sigma_m.toFixed(2)} m</span></span>}
                   value={m(c.height_m)} />
              {ax && (
                <Row label={<span>Looks<span className="row__note">
                  bearing on the floor plan, and how far below level</span></span>}
                     value={`${deg(Math.atan2(ax.y, ax.x))}, ${deg(Math.asin(ax.z))}`} />
              )}
            </Group>

            <SectionTitle>What it is</SectionTitle>
            <Group plain>
              <Row label="Lens" value={c.lens === "fisheye_poly" ? "Fisheye" : "Pinhole"} />
              <Row label={<span>Focal length<span className="row__note">
                pixels, at 1920 across</span></span>} value={c.focal_px.toFixed(0)} />
              <Row label={<span>Fit residual<span className="row__note">
                mean error of the calibration on the floor</span></span>}
                   value={`${c.rms_m.toFixed(3)} m`} />
            </Group>
          </>
        )}
      </div>
    );
  }

  const facts = dataset ? personFacts(dataset, selection.track, time) : null;
  const track = dataset?.tracks.get(selection.track);
  const mine = events.filter((e) => e.track === selection.track);
  const colour = hex(trackColour(selection.track, personSingle));

  return (
    <div className="inspector">
      <Header kind="person" colour={colour} title={`Person ${selection.track}`}
              sub={facts?.present ? "In frame now" : "Not in frame at this moment"}
              onClear={() => select(null)} />
      <LookThrough at={{ kind: "person", track: selection.track }} />

      {!facts ? (
        <div className="empty">This track has no usable detections.</div>
      ) : (
        <>
          <SectionTitle>At this moment</SectionTitle>
          <Group plain>
            <Row label="Position"
                 value={`${facts.here.x.toFixed(2)}, ${facts.here.y.toFixed(2)} m`} />
            <Row label="Speed" value={`${facts.speed.toFixed(2)} m/s`} />
            <Row label={<span>Uncertainty<span className="row__note">
              calibration and pixel error, in quadrature</span></span>}
                 value={`±${facts.here.sigma.toFixed(2)} m`} />
            <Row label="Facing"
                 value={`${(((facts.here.facing * 180) / Math.PI + 360) % 360).toFixed(0)}°`} />
          </Group>

          <SectionTitle>Over the scene</SectionTitle>
          <Group plain>
            {track?.height ? (
              <Row label={<span>Height<span className="row__note">
                from the scene file</span></span>}
                   value={`${track.height.toFixed(2)} m`} />
            ) : null}
            {track?.focus ? (
              <Row label={<span>Part of the encounter<span className="row__note">
                marked as focus in the scene file</span></span>}
                   value="Yes" />
            ) : null}
            <Row label={<span>Visibility<span className="row__note">
              hides this person in the current session</span></span>}>
              {hiddenHere
                ? <Button onClick={() => showPersonAgain(selection.track)}>Show again</Button>
                : <Button onClick={() => hidePerson(selection.track)}>Hide this person</Button>}
            </Row>
            {track?.posture === "seated" ? (
              <Row label="Posture" value="Seated" />
            ) : null}
            <Row label="Walked" value={m(facts.walked, 1)} />
            <Row label="Seen" value={`${clock(facts.first)} – ${clock(facts.last)}`} />
            <Row label={<span>Detections<span className="row__note">
              usable of raw; the rest were dropped</span></span>}
                 value={`${facts.samples} / ${facts.raw}`} />
            {facts.clipped > 0 && (
              <Row label={<span>Cropped at the frame edge<span className="row__note">
                a foot point on the border is a lower bound, not a position</span></span>}
                   value={String(facts.clipped)} />
            )}
          </Group>
        </>
      )}

      <SectionTitle>Events</SectionTitle>
      {mine.length === 0 ? (
        <div className="empty">No events for this person yet.</div>
      ) : (
        <div className="evlist">
          {mine.map((e) => {
            const cat = categoryById(e.category);
            return (
              <button key={e.id} className="evlist__row"
                      onClick={() => useStore.getState().set({ selectedEvent: e.id, time: e.start })}>
                <span style={{ color: cat?.colour }}>
                  <EventIcon category={e.category} subtype={e.subtype} size={18} />
                </span>
                <span className="evlist__label">{cat?.label}</span>
                <Badge>{e.state}</Badge>
                <span className="evlist__t">{clock(e.start)}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function Header({
  kind, colour, title, sub, onClear,
}: {
  kind: "person" | "robot" | "camera"; colour: string; title: string; sub: string;
  onClear: () => void;
}) {
  return (
    <div className="inspector__head">
      <EntityIcon kind={kind} colour={colour} size={20} title={title} />
      <span className="inspector__name">
        {title}
        <span className="inspector__sub">{sub}</span>
      </span>
      <button className="inspector__clear" onClick={onClear} aria-label="Clear the selection"
              title="Clear the selection">✕</button>
    </div>
  );
}

function routeLength(route: Route): number {
  const pts = routePolyline(route);
  let d = 0;
  for (let i = 1; i < pts.length; i++) {
    d += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return d;
}

function Budget({ events }: { events: AnnotationEvent[] }) {
  const cats = byCategory(events);
  const people = byPerson(events).slice(0, 8);
  const row = (b: { key: string; label: string; count: number; totalSeconds: number }) => (
    <Row key={b.key}
         label={<span>{b.label}<span className="row__note">
           {b.totalSeconds > 0.005 ? `${b.totalSeconds.toFixed(1)} s in total` : "instants only"}
         </span></span>}
         value={String(b.count)} />
  );
  return (
    <>
      <SectionTitle>Event summary</SectionTitle>
      <div className="subhead">By kind</div>
      <Group plain>{cats.map(row)}</Group>
      {people.length > 1 && (
        <>
          <div className="subhead">By person</div>
          <Group plain>{people.map(row)}</Group>
        </>
      )}
      <p className="note">
        An event at a single instant is counted and has no
        duration.
      </p>
    </>
  );
}

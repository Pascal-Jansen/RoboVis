/** Editor for the selected event. */
import { useEffect, useRef, useState } from "react";
import { useStore } from "@/state/store";
import { singleOf } from "@/state/palette";
import { categoryById, type AnnotationEvent } from "@/state/events";
import { sourcesFor } from "@/data/sources";
import { usableTracks } from "@/data/detections";
import { trackColour } from "@/scene/people";
import { EventIcon } from "./EventIcon";
import { EntityIcon } from "./EntityIcon";
import { Button, Segmented } from "./index";
import { seconds as secs } from "./clock";

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

export function EventEditor({ event, time }: { event: AnnotationEvent; time: number }) {
  const palette = useStore((st) => st.palette);
  const s = useStore();
  const cat = categoryById(event.category);
  const [confirming, setConfirming] = useState(false);
  const [note, setNote] = useState(event.note);
  const noteRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (document.activeElement !== noteRef.current) setNote(event.note);
  }, [event.id, event.note]);

  useEffect(() => { setConfirming(false); }, [event.id]);

  const people = usableTracks(s.dataset);
  const duration = event.end - event.start;

  return (
    <div className="editor">
      <div className="editor__side editor__side--left">
        <span className="editor__what" style={{ color: cat?.colour }}
              title={cat?.description}>
          <EventIcon category={event.category} subtype={event.subtype} size={20} />
          <b>{cat?.label}</b>
        </span>

        {cat && cat.subtypes.length > 1 && (
          <Segmented
            ariaLabel={cat.subtypeLabel}
            value={event.subtype ?? cat.subtypes[0].id}
            onChange={(v) => s.setEventSubtype(event.id, v)}
            options={cat.subtypes.map((st) => ({
              value: st.id,
              label: <EventIcon category={event.category} subtype={st.id} size={15} title={st.label} />,
              title: `${cat.subtypeLabel}: ${st.label}`,
            }))} />
        )}

        <select
          className="editor__person"
          aria-label="What this is about"
          value={event.subject === "robot" ? "robot" : event.track ?? ""}
          onChange={(e) => s.setEventSubject(event.id,
            e.target.value === "" ? null
              : e.target.value === "robot" ? "robot"
              : Number(e.target.value))}
        >
          <option value="">Nothing in particular</option>
          <option value="robot">The robot</option>
          {people.map((id) => <option key={id} value={id}>Person {id}</option>)}
        </select>
        {event.subject === "robot"
          ? <EntityIcon kind="robot" size={15} title="The robot" />
          : event.track !== null && (
            <EntityIcon kind="person" colour={hex(trackColour(event.track, singleOf(palette.people)))} size={15}
                        title={`Person ${event.track}`} />
          )}

        <span className="editor__span" title="Start and end, in seconds">
          {secs(event.start)}
          {duration > 0.005 && <> – {secs(event.end)} <i>({secs(duration)})</i></>}
        </span>

        <input
          ref={noteRef}
          className="editor__note"
          placeholder="Describe it…"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          onBlur={(e) => s.setEventNote(event.id, e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              s.setEventNote(event.id, e.currentTarget.value);
              e.currentTarget.blur();
            }
            if (e.key === "Escape") { setNote(event.note); e.currentTarget.blur(); }
            e.stopPropagation();
          }}
        />
      </div>

      <div className="editor__side editor__side--right">
        <Button onClick={() => s.setEventSpan(event.id, time, Math.max(event.end, time))}
                title="Start this event at the playhead">In</Button>
        <Button onClick={() => s.setEventSpan(event.id, Math.min(event.start, time), time)}
                title="End this event at the playhead">Out</Button>

        <span className="editor__cams" role="group" aria-label="Cameras this is visible in">
          {sourcesFor(undefined).map((src) => {
            const on = event.cameras.includes(src.id);
            return (
              <button key={src.id} className="editor__cam" aria-pressed={on}
                      title={`${src.label}: ${on ? "shows this" : "does not show this"}`}
                      onClick={() => s.toggleEventCamera(event.id, src.id)}>
                <EntityIcon kind="camera" colour={on ? (singleOf(palette.cameras) ?? src.colour) : "var(--label-3)"}
                            size={15} title={src.label} />
              </button>
            );
          })}
        </span>

        <Segmented
          ariaLabel="Verdict" value={event.state}
          onChange={(v) => s.setEventState(event.id, v as AnnotationEvent["state"])}
          options={[
            { value: "accepted", label: "Keep" },
            { value: "proposed", label: "Open" },
            { value: "rejected", label: "Reject" },
          ]} />

        {confirming ? (
          <>
            <span className="editor__confirm">Delete?</span>
            <Button variant="destructive"
                    onClick={() => { s.removeEvent(event.id); setConfirming(false); }}>Yes</Button>
            <Button variant="plain" onClick={() => setConfirming(false)}>No</Button>
          </>
        ) : (
          <Button variant="plain" onClick={() => setConfirming(true)}>Delete</Button>
        )}
        <Button variant="plain" onClick={() => s.set({ selectedEvent: null })}>Done</Button>
      </div>
    </div>
  );
}

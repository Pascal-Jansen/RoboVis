/** Search bar for the event timeline. */
import { useEffect, useRef } from "react";
import { useStore } from "@/state/store";
import { filterActive, matches, nextMatch } from "@/state/filter";
import type { EventState } from "@/state/events";

const STATES: { id: EventState; label: string }[] = [
  { id: "proposed", label: "Proposed" },
  { id: "accepted", label: "Kept" },
  { id: "rejected", label: "Rejected" },
];

export function FindBar() {
  const filter = useStore((s) => s.filter);
  const setFilter = useStore((s) => s.setFilter);
  const events = useStore((s) => s.events);
  const field = useRef<HTMLInputElement>(null);

  useEffect(() => { if (filter.open) field.current?.focus(); }, [filter.open]);

  if (!filter.open) return null;

  const hits = filterActive(filter) ? events.filter((e) => matches(e, filter)).length
                                    : events.length;

  const go = () => {
    const st = useStore.getState();
    const hit = nextMatch(st.events, st.filter, st.time);
    if (hit) st.set({ time: hit.start, playing: false, selectedEvent: hit.id });
  };

  const close = () => setFilter({ open: false, text: "", states: [] });

  return (
    <div className="find" role="search">
      <svg className="find__icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden
           fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round">
        <circle cx="7" cy="7" r="4.4" /><path d="M10.4 10.4 14 14" />
      </svg>
      <input
        ref={field}
        className="find__field"
        type="search"
        placeholder="Find in annotations, for example a word from a note or a person…"
        aria-label="Find in annotations"
        value={filter.text}
        onChange={(e) => setFilter({ text: e.target.value })}
        onKeyDown={(e) => {
          if (e.key === "Enter") { e.preventDefault(); go(); }
          if (e.key === "Escape") { e.preventDefault(); close(); }
        }}
      />

      <div className="find__states" role="group" aria-label="Review state">
        {STATES.map((st) => {
          const on = filter.states.includes(st.id);
          return (
            <button
              key={st.id}
              className="find__state"
              aria-pressed={on}
              title={`Show only events that are ${st.label.toLowerCase()}`}
              onClick={() => setFilter({
                states: on ? filter.states.filter((x) => x !== st.id)
                           : [...filter.states, st.id],
              })}
            >{st.label}</button>
          );
        })}
      </div>

      <span className="find__count" aria-live="polite">
        {filterActive(filter)
          ? `${hits} of ${events.length}`
          : `${events.length} annotation${events.length === 1 ? "" : "s"}`}
      </span>

      <button className="find__go" onClick={go} disabled={hits === 0}
              title="Jump to the next one (Enter)">Next</button>
      <button className="find__close" onClick={close} title="Close (Esc)" aria-label="Close find">✕</button>
    </div>
  );
}

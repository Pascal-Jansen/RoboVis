/** Search and filter for the event timeline. */
import { categoryById, type AnnotationEvent, type EventState } from "./events";

export type Filter = {
  open: boolean;
  text: string;
  states: EventState[];
};

export const EMPTY_FILTER: Filter = { open: false, text: "", states: [] };

export const filterActive = (f: Filter) =>
  f.open && (f.text.trim().length > 0 || f.states.length > 0);

function haystack(e: AnnotationEvent): string {
  const c = categoryById(e.category);
  const sub = c?.subtypes.find((s) => s.id === e.subtype);
  return [
    c?.label, c?.id, sub?.label, sub?.id,
    e.note,
    e.track !== null ? `person ${e.track}` : "nobody",
    ...e.cameras,
    e.state,
  ].filter(Boolean).join(" ").toLowerCase();
}

export function matches(e: AnnotationEvent, f: Filter): boolean {
  if (f.states.length && !f.states.includes(e.state)) return false;
  const terms = f.text.toLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const hay = haystack(e);
  return terms.every((t) => hay.includes(t));
}

export function nextMatch(
  events: AnnotationEvent[], f: Filter, t: number,
): AnnotationEvent | null {
  const hits = events.filter((e) => matches(e, f)).sort((a, b) => a.start - b.start);
  if (!hits.length) return null;
  return hits.find((e) => e.start > t + 1e-4) ?? hits[0];
}

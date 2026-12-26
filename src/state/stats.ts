/** Event counts and durations, and their export as CSV. */
import { CATEGORIES, categoryById, type AnnotationEvent } from "./events";

export type Budget = {
  key: string;
  label: string;
  colour?: string;
  count: number;
  withSpan: number;
  totalSeconds: number;
  longestSeconds: number;
};

const spanOf = (e: AnnotationEvent) => Math.max(0, e.end - e.start);

function tally(
  events: AnnotationEvent[],
  keyOf: (e: AnnotationEvent) => string | null,
  label: (k: string) => string,
  colour?: (k: string) => string | undefined,
): Budget[] {
  const by = new Map<string, Budget>();
  for (const e of events) {
    const k = keyOf(e);
    if (k === null) continue;
    let b = by.get(k);
    if (!b) {
      b = { key: k, label: label(k), colour: colour?.(k), count: 0, withSpan: 0,
            totalSeconds: 0, longestSeconds: 0 };
      by.set(k, b);
    }
    const d = spanOf(e);
    b.count += 1;
    if (d > 0.005) { b.withSpan += 1; b.totalSeconds += d; }
    b.longestSeconds = Math.max(b.longestSeconds, d);
  }
  return [...by.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export const byCategory = (events: AnnotationEvent[]): Budget[] => {
  const found = tally(events, (e) => e.category,
                      (k) => categoryById(k)?.label ?? k,
                      (k) => categoryById(k)?.colour);
  const order = new Map(CATEGORIES.map((c, i) => [c.id, i]));
  return found.sort((a, b) => (order.get(a.key) ?? 99) - (order.get(b.key) ?? 99));
};

export const byPerson = (events: AnnotationEvent[]): Budget[] =>
  tally(events, (e) => (e.track === null ? "none" : String(e.track)),
        (k) => (k === "none" ? "Nobody in particular" : `Person ${k}`));

const cell = (v: unknown) => {
  const s = v === null || v === undefined ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function eventsToCsv(events: AnnotationEvent[], recording: string): string {
  const head = ["recording", "id", "category", "subtype", "person", "state",
                "start_s", "end_s", "duration_s", "cameras", "note"];
  const rows = [...events]
    .sort((a, b) => a.start - b.start)
    .map((e) => [
      recording, e.id, e.category, e.subtype ?? "",
      e.track === null ? "" : e.track, e.state,
      e.start.toFixed(3), e.end.toFixed(3), spanOf(e).toFixed(3),
      e.cameras.join(" "), e.note,
    ].map(cell).join(","));
  return [head.join(","), ...rows].join("\n") + "\n";
}

export function budgetToCsv(events: AnnotationEvent[], recording: string): string {
  const head = ["recording", "grouping", "key", "label", "count", "with_span",
                "total_s", "longest_s"];
  const rows: string[] = [];
  for (const [grouping, list] of [["category", byCategory(events)],
                                  ["person", byPerson(events)]] as const) {
    for (const b of list) {
      rows.push([recording, grouping, b.key, b.label, b.count, b.withSpan,
                 b.totalSeconds.toFixed(3), b.longestSeconds.toFixed(3)]
                  .map(cell).join(","));
    }
  }
  return [head.join(","), ...rows].join("\n") + "\n";
}

/** Annotated events: categories, creation, and reading from a file. */
export type EventState = "proposed" | "accepted" | "rejected";

export type Subtype = { id: string; label: string; colour?: string };

export type EventCategory = {
  id: string;
  label: string;
  colour: string;
  description: string;
  subtypes: Subtype[];
  subtypeLabel: string;
  custom?: boolean;
};

export const CATEGORIES: EventCategory[] = [
  {
    id: "gaze",
    label: "Gaze",
    colour: "#02a652",
    description: "Someone looked at the robot, or away from it",
    subtypeLabel: "Direction",
    subtypes: [
      { id: "at", label: "At robot" },
      { id: "away", label: "Away from robot" },
    ],
  },
  {
    id: "proxemics",
    label: "Proxemics",
    colour: "#07509c",
    description: "Someone entered one of the robot's social zones",
    subtypeLabel: "Zone",
    subtypes: [
      { id: "intimate", label: "Intimate", colour: "#e8563f" },
      { id: "personal", label: "Personal", colour: "#f0a92e" },
      { id: "social", label: "Social", colour: "#9dc3e6" },
      { id: "public", label: "Public", colour: "#2f9fd0" },
    ],
  },
  {
    id: "passing",
    label: "Passing",
    colour: "#3c3c43",
    description: "Someone passed the robot, on one side or the other",
    subtypeLabel: "Side",
    subtypes: [
      { id: "left", label: "Left" },
      { id: "right", label: "Right" },
    ],
  },
  {
    id: "collision",
    label: "Collision",
    colour: "#8e0000",
    description: "Contact, or a path that came close to one",
    subtypeLabel: "Where",
    subtypes: [
      { id: "front", label: "In front" },
      { id: "left", label: "Left side" },
      { id: "right", label: "Right side" },
      { id: "behind", label: "Behind" },
    ],
  },
];

let custom: EventCategory[] = [];

export const setCustomCategories = (list: EventCategory[]) => { custom = [...list]; };

export const allCategories = (): EventCategory[] => [...CATEGORIES, ...custom];

export const categoryById = (id: string) =>
  CATEGORIES.find((c) => c.id === id) ?? custom.find((c) => c.id === id);

export function newCategory(label: string, colour: string, taken: string[]): EventCategory {
  const base = label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")
    || "type";
  let id = base;
  for (let n = 2; taken.includes(id); n++) id = `${base}-${n}`;
  return {
    id,
    label: label.trim() || "Untitled",
    colour,
    description: "Added by hand",
    subtypeLabel: "Kind",
    subtypes: [{ id: "note", label: "Note" }],
    custom: true,
  };
}

export function eventColour(category: string, subtype: string | null): string {
  const c = categoryById(category);
  if (!c) return "#8e8e93";
  const s = c.subtypes.find((x) => x.id === subtype);
  return s?.colour ?? c.colour;
}

export type AnnotationEvent = {
  id: string;
  category: string;
  subtype: string | null;
  track: number | null;
  subject?: "robot";
  start: number;
  end: number;
  note: string;
  state: EventState;
  cameras: string[];
  values?: Record<string, number | string>;
};

let seq = 0;
export const newEvent = (
  p: Partial<AnnotationEvent> & { category: string; start: number },
): AnnotationEvent => ({
  id: `e${++seq}`,
  cameras: [],
  subtype: categoryById(p.category)?.subtypes[0]?.id ?? null,
  track: null,
  end: p.start,
  note: "",
  state: "accepted",
  ...p,
});

export function parseEvents(raw: unknown): AnnotationEvent[] {
  if (!Array.isArray(raw)) return [];
  const out: AnnotationEvent[] = [];
  for (const r of raw as Record<string, unknown>[]) {
    const category = String(r.category ?? r.eventType ?? "");
    if (!categoryById(category)) continue;
    const start = Number(r.start ?? r.startTime ?? 0);
    out.push({
      id: String(r.id ?? `e${++seq}`),
      category,
      subtype: r.subtype != null ? String(r.subtype) : null,
      track: r.subject === "robot" ? null : r.track != null ? Number(r.track) : null,
      ...(r.subject === "robot" ? { subject: "robot" as const } : {}),
      start,
      end: Number(r.end ?? r.endTime ?? start),
      note: String(r.note ?? r.description ?? ""),
      state: (["proposed", "accepted", "rejected"].includes(String(r.state))
        ? String(r.state)
        : "proposed") as EventState,
      cameras: Array.isArray(r.cameras)
        ? (r.cameras as unknown[]).map(String)
        : typeof r.cameras === "string"
          ? r.cameras.split(",").map((c) => c.trim()).filter(Boolean)
          : [],
      values: (r.values as Record<string, number | string>) ?? undefined,
    });
  }
  return out.sort((a, b) => a.start - b.start);
}

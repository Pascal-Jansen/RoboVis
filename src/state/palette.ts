/** Color settings for events, cameras, and people. */
export type Channel = "events" | "cameras" | "people";

export type ChannelSetting =
  | { mode: "multi" }
  | { mode: "single"; colour: string };

export type Palette = Record<Channel, ChannelSetting>;

export const CHANNELS: { key: Channel; label: string }[] = [
  { key: "events", label: "Event icons" },
  { key: "cameras", label: "Camera icons" },
  { key: "people", label: "People: icons, bodies and paths" },
];

export const DEFAULT_PALETTE: Palette = {
  events: { mode: "single", colour: "#9aa0a6" },
  cameras: { mode: "multi" },
  people: { mode: "multi" },
};

export const singleOf = (s: ChannelSetting | undefined): string | null =>
  s && s.mode === "single" ? s.colour : null;

export const pick = (s: ChannelSetting | undefined, own: string): string =>
  singleOf(s) ?? own;

const KEY = "robovis.palette";

export function loadPalette(): Palette {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (!raw || typeof raw !== "object") return DEFAULT_PALETTE;
    const out = { ...DEFAULT_PALETTE };
    for (const { key } of CHANNELS) {
      const v = raw[key];
      if (v?.mode === "multi") out[key] = { mode: "multi" };
      else if (v?.mode === "single" && typeof v.colour === "string") {
        out[key] = { mode: "single", colour: v.colour };
      }
    }
    return out;
  } catch { return DEFAULT_PALETTE; }
}

export function savePalette(p: Palette): void {
  try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {  }
}

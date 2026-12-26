/** Event badges above the people. */
import { useEffect, useRef } from "react";
import { EventIcon } from "./EventIcon";
import { categoryById, eventColour, type AnnotationEvent } from "@/state/events";
import { useStore } from "@/state/store";
import { singleOf } from "@/state/palette";

export type HeadAnchor = { track: number; x: number; y: number; z: number };

export type BadgeGroup = { track: number; events: AnnotationEvent[] };

export function activeBadges(
  events: AnnotationEvent[], time: number, hold = 0.4,
): Map<number, AnnotationEvent[]> {
  const out = new Map<number, AnnotationEvent[]>();
  for (const e of events) {
    if (e.state === "rejected" || e.track === null) continue;
    const from = e.start - hold * 0.25;
    const to = Math.max(e.end, e.start + hold);
    if (time < from || time > to) continue;
    const list = out.get(e.track) ?? [];
    list.push(e);
    out.set(e.track, list);
  }
  return out;
}

export function HeadBadges({
  groups, register,
}: {
  groups: BadgeGroup[];
  register: (nodes: Map<number, HTMLElement>) => void;
}) {
  const palette = useStore((st) => st.palette);
  const nodes = useRef(new Map<number, HTMLElement>());

  useEffect(() => {
    register(nodes.current);
    return () => register(new Map());
  }, [register, groups]);

  return (
    <div className="badges" aria-hidden="true">
      {groups.map((g) => (
        <div
          key={g.track}
          className="badges__stack"
          ref={(el) => {
            if (el) nodes.current.set(g.track, el);
            else nodes.current.delete(g.track);
          }}
        >
          {[...g.events].sort((a, b) => a.start - b.start).map((e) => {
            const cat = categoryById(e.category);
            return (
              <div
                key={e.id}
                className={`badge3d badge3d--${e.state}`}
                style={{ ["--badge" as string]: singleOf(palette.events) ?? eventColour(e.category, e.subtype) }}
                title={`${cat?.label ?? e.category}${e.note ? `: ${e.note}` : ""}`}
              >
                <EventIcon category={e.category} subtype={e.subtype} size={20} />
              </div>
            );
          })}
          <svg className="badges__leader" width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
            <path d="M15 1v7.5C15 13.5 8.5 14 8.5 19c0 4.4 5.5 5.4 12 5.4" />
            <path d="M17.6 21.2 21.2 24.4l-3.6 3.2" />
          </svg>
        </div>
      ))}
    </div>
  );
}

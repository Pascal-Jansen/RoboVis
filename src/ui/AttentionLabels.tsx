/** C2: label and stage meter above each person. */
import { useEffect, useRef } from "react";
import { STAGE_COLOUR, stageLabel, laneById, type C2Params, type Interval } from "@/concepts/c2";

export type LabelRow = {
  track: number;
  live: Interval[];
  stage: number;
  confidence: number;
};

const alphaOf = (c: number) => 0.25 + 0.75 * c;

const METER_UP_PX = 21;

export function AttentionLabels({ groups, params, register }: {
  groups: LabelRow[];
  params: C2Params;
  register: (nodes: Map<number, HTMLElement>) => void;
}) {
  const nodes = useRef(new Map<number, HTMLElement>());
  useEffect(() => {
    register(nodes.current);
    return () => register(new Map());
  }, [register, groups]);

  return (
    <div className="c2labels" aria-hidden="true">
      {groups.map((g) => {
        const ranked = [...g.live].sort(
          (a, b) => (laneById(b.event_type)?.stage ?? 0) - (laneById(a.event_type)?.stage ?? 0));
        const top = ranked[0] ? laneById(ranked[0].event_type) : null;
        const rest = ranked.slice(1);
        const below = g.stage === 0 && top && top.stage > 0 ? top.stage : 0;
        return (
          <div key={g.track} className="c2label"
               ref={(el) => { if (el) nodes.current.set(g.track, el); else nodes.current.delete(g.track); }}>
            <span className="c2label__row">
              <span className="c2label__name">{top ? top.name : "Nothing right now"}</span>
              <span className="c2label__meter"
                    title={g.stage < params.relevanceMinStage && g.stage > 0
                      ? `Below the relevance threshold (${stageLabel(params.relevanceMinStage)}),`
                        + " so it does not raise the stage"
                      : `Attention stage ${stageLabel(g.stage)}`}>
                <span className="c2label__zero" />
                {g.stage < 0 ? (
                  <span className="c2label__fill c2label__fill--away"
                        style={{ background: STAGE_COLOUR[-1],
                                 opacity: alphaOf(g.confidence) }}>
                    <span className="c2label__cap c2label__cap--away" />
                  </span>
                ) : g.stage > 0 ? (
                  <span className="c2label__fill"
                        style={{ height: `${(g.stage / 7) * METER_UP_PX}px`,
                                 background: STAGE_COLOUR[g.stage],
                                 opacity: alphaOf(g.confidence) }}>
                    <span className="c2label__cap" />
                  </span>
                ) : below ? (
                  <span className="c2label__fill"
                        style={{ height: `${(below / 7) * METER_UP_PX}px`,
                                 background: STAGE_COLOUR[below],
                                 opacity: alphaOf(g.confidence) * 0.35 }}>
                    <span className="c2label__cap" />
                  </span>
                ) : null}
              </span>
            </span>
            {rest.length > 0 && (
              <span className="c2label__also">
                {rest.map((r, i) => {
                  const lane = laneById(r.event_type);
                  if (!lane) return null;
                  return (
                    <span key={i} className="c2label__pip"
                          title={`${lane.name}${r.subtype ? ` (${r.subtype})` : ""} · `
                            + `${stageLabel(lane.stage)} · c ${(r.confidence ?? 1).toFixed(2)}`}
                          style={{ background: STAGE_COLOUR[lane.stage],
                                   opacity: alphaOf(r.confidence ?? 1) }} />
                  );
                })}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

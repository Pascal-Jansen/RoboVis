/** C2: one timeline row per person with the stage reached and the coded behaviors. */
import { STAGE_COLOUR, stageFill, stageInk, attentionStageAt, stageLabel, laneById,
         type C2Params, type Interval } from "@/concepts/c2";

const alphaOf = (c: number, faint: boolean) => (0.25 + 0.75 * c) * (faint ? 0.35 : 1);
const STEPS = 240;

export function AttentionStrips({ byPerson, duration, pctOf, params, onSeek, onPick }: {
  byPerson: Map<number, Interval[]>;
  duration: number;
  pctOf: (t: number) => number;
  params: C2Params;
  onSeek: (t: number) => void;
  onPick: (track: number) => void;
}) {
  const people = [...byPerson.keys()].sort((a, b) => a - b);
  if (!people.length || duration <= 0) return null;
  const pct = (t: number) => Math.max(0, Math.min(pctOf(t), 100));

  return (
    <div className="c2strips">
      {people.map((track) => {
        const rows = byPerson.get(track)!;
        const band: { from: number; to: number; stage: number; c: number }[] = [];
        for (let i = 0; i < STEPS; i++) {
          const t = (i / STEPS) * duration;
          const st = attentionStageAt(rows, t, params.relevanceMinStage);
          const last = band[band.length - 1];
          if (last && last.stage === st.stage) last.to = ((i + 1) / STEPS) * duration;
          else band.push({ from: t, to: ((i + 1) / STEPS) * duration,
                           stage: st.stage, c: st.confidence });
        }
        const top = rows.reduce((m, r) =>
          Math.max(m, laneById(r.event_type)?.stage ?? 0), 0);
        const topLanes = [...new Set(rows.flatMap((r) => {
          const l = laneById(r.event_type);
          return l && l.stage === top ? [l.name] : [];
        }))];
        return (
          <div key={track} className="c2strip">
            <button className="c2strip__head" onClick={() => onPick(track)}
                    title="Show this person in the inspector">
              <span>Person {track}</span>
              <span className="c2strip__peak">
                reached {stageLabel(top)} · {topLanes.join(" / ")}
              </span>
            </button>
            <div className="c2strip__body">
              <div className="c2strip__band" title="Attention stage over the encounter">
                {band.filter((b) => b.stage !== 0).map((b, i) => (
                  <span key={i} className="c2strip__seg"
                        style={{ left: `${pct(b.from)}%`,
                                 width: `${Math.max(pct(b.to) - pct(b.from), 0.2)}%`,
                                 background: STAGE_COLOUR[b.stage],
                                 opacity: alphaOf(b.c, false) }} />
                ))}
              </div>
              <div className="c2strip__marks">
                {rows.map((r, i) => {
                  const lane = laneById(r.event_type);
                  if (!lane) return null;
                  const faint = lane.stage >= 0 && lane.stage < params.relevanceMinStage;
                  const alpha = alphaOf(r.confidence ?? 1, faint);
                  const ink = stageInk(lane.stage, alpha);
                  return (
                    <button key={i} className="c2strip__mark"
                            onClick={() => onSeek(r.t_start)}
                            title={`${lane.name}${r.subtype ? ` (${r.subtype})` : ""} · `
                              + `${r.t_start.toFixed(1)}–${r.t_end.toFixed(1)} s · `
                              + `${stageLabel(lane.stage)} · c ${(r.confidence ?? 1).toFixed(2)}`
                              + ". Click to jump there"}
                            style={{ left: `${pct(r.t_start)}%`,
                                     width: `${Math.max(pct(r.t_end) - pct(r.t_start), 0.4)}%`,
                                     background: stageFill(lane.stage, alpha),
                                     color: ink, outlineColor: ink }}>
                      <span className="c2strip__marklabel">{lane.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

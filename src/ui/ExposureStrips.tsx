/** C3: one timeline row per person with the accumulated intrusion. */
import { exposureColour } from "@/concepts/c3";
import type { C3Series } from "@/concepts/c3series";

export function ExposureStrips({ series, rankK, pctOf, duration, onSeek, onPick }: {
  series: C3Series;
  rankK: number;
  pctOf: (t: number) => number;
  duration: number;
  onSeek: (t: number) => void;
  onPick: (track: number) => void;
}) {
  const rows = series.ranking.slice(0, rankK);
  if (!rows.length || duration <= 0) return null;
  const pct = (t: number) => Math.max(0, Math.min(pctOf(t), 100));

  return (
    <div className="c2strips">
      {rows.map((r) => {
        const acc = r.track === null ? series.robotExposure : series.exposure.get(r.track);
        if (!acc) return null;
        const step = Math.max(1, Math.floor(series.frames / 200));
        const d: string[] = [];
        for (let f = 0; f < series.frames; f += step) {
          const x = pct(f / series.fps);
          const y = 100 - (acc[f] / series.max) * 100;
          d.push(`${d.length ? "L" : "M"}${x.toFixed(2)},${y.toFixed(2)}`);
        }
        const peak = r.peakFrame / series.fps;
        return (
          <div key={r.id} className="c2strip">
            <button className="c2strip__head"
                    onClick={() => (r.track === null ? onSeek(peak) : onPick(r.track))}
                    title="Show this entity in the inspector">
              <span>{r.id}</span>
              <span className="c2strip__peak">
                {r.total.toFixed(2)} m²s · worst at {peak.toFixed(1)} s
              </span>
            </button>
            <div className="c2strip__body">
              <div className="c3spark">
                <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
                  <path d={d.join("")} vectorEffect="non-scaling-stroke"
                        stroke={exposureColour(r.total / series.max)} fill="none" />
                </svg>
                <button className="c3spark__peak" style={{ left: `${pct(peak)}%` }}
                        onClick={() => onSeek(peak)}
                        title={`Deepest intrusion at ${peak.toFixed(1)} s. Click to go there`} />
              </div>
            </div>
          </div>
        );
      })}
    </div>
  );
}

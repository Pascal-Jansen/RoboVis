/** C5: labels for robot actions and reactions. */
import { useEffect, useRef } from "react";

export type OnsetLabel = {
  id: string;
  track: number;
  kind: string | null;
  colour?: string;
};

export function OnsetLabels({ rows, register }: {
  rows: OnsetLabel[];
  register: (nodes: Map<string, HTMLElement>) => void;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    register(nodes.current);
    return () => register(new Map());
  }, [register, rows]);

  return (
    <div className="c5labels" aria-hidden="true">
      {rows.filter((r) => r.kind).map((r) => (
        <div key={r.id} className="c5label"
             ref={(el) => { if (el) nodes.current.set(r.id, el); else nodes.current.delete(r.id); }}>
          <span className="c5label__kind"
                style={r.colour ? { color: r.colour } : undefined}>{r.kind}</span>
        </div>
      ))}
    </div>
  );
}

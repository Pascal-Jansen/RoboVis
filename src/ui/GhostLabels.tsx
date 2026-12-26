/** C6: label with the likelihood of each ghost. */
import { useEffect, useRef } from "react";
import { ACTUAL_ROBOT, HYPOTHETICAL } from "@/concepts/c6";

export type GhostLabel = {
  id: string;
  robot: boolean;
  hypothetical: boolean;
  label: string;
  p: number;
  colour?: string;
};

export function GhostLabels({ rows, selected, onSelect, register }: {
  rows: GhostLabel[];
  selected: string | null;
  onSelect: (id: string) => void;
  register: (nodes: Map<string, HTMLElement>) => void;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    register(nodes.current);
    return () => register(new Map());
  }, [register, rows]);

  return (
    <div className="c6labels">
      {rows.map((r) => (
        <button key={r.id}
                className={"c6label" + (selected === r.id ? " c6label--on" : "")
                           + (r.robot ? "" : " c6label--reply")}
                onClick={r.robot ? () => onSelect(r.id) : undefined}
                disabled={!r.robot}
                ref={(el) => { if (el) nodes.current.set(r.id, el); else nodes.current.delete(r.id); }}
                style={{ borderColor: r.colour ?? (r.hypothetical ? HYPOTHETICAL : ACTUAL_ROBOT),
                         opacity: 0.45 + 0.55 * r.p }}>
          <span className="c6label__what">{r.label}</span>
          <b className="c6label__p">{r.p.toFixed(2)}</b>
        </button>
      ))}
    </div>
  );
}

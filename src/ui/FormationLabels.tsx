/** C3: label with the type of each formation. */
import { useEffect, useRef } from "react";
import {
  ARRANGEMENT_ICON, ARRANGEMENT_LABEL, CLASS_LABEL, type Arrangement, type FormationClass,
} from "@/concepts/c3";

export type FormationLabel = {
  id: string;
  klass: FormationClass;
  size: number;
  confidence: number;
  kind: Arrangement;
};

export function FormationLabels({ groups, register }: {
  groups: FormationLabel[];
  register: (nodes: Map<string, HTMLElement>) => void;
}) {
  const nodes = useRef(new Map<string, HTMLElement>());
  useEffect(() => {
    register(nodes.current);
    return () => register(new Map());
  }, [register, groups]);

  return (
    <div className="c3labels">
      {groups.map((g) => {
        return (
          <div key={g.id} className="c3label"
               ref={(el) => { if (el) nodes.current.set(g.id, el); else nodes.current.delete(g.id); }}
               style={{ opacity: 0.25 + 0.75 * g.confidence }}>
            <svg className="c3label__plan" viewBox="0 0 24 24" aria-hidden>
              {ARRANGEMENT_ICON[g.kind]?.map((d, i) => (
                <g key={i}>
                  <line x1={d.x} y1={d.y}
                        x2={d.x + Math.cos((d.a * Math.PI) / 180) * 6}
                        y2={d.y + Math.sin((d.a * Math.PI) / 180) * 6} />
                  <circle cx={d.x} cy={d.y} r={2.6} />
                </g>
              ))}
            </svg>
            <span className="c3label__text">
              <b>
                {g.klass === "with" ? `${g.size} and robot` : g.size}{" "}
                {ARRANGEMENT_LABEL[g.kind]}
              </b>{g.klass === "with" ? "" : `, ${CLASS_LABEL[g.klass]}`}
            </span>
          </div>
        );
      })}
    </div>
  );
}

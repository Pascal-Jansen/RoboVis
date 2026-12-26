/** Legend and parameters of the selected concept. */
import { useState } from "react";
import { type Perception } from "@/concepts/c1";
import { LANES, STAGE_COLOUR, stageLabel, C2_DEFAULTS, type C2Params } from "@/concepts/c2";
import { ARRANGEMENT_ICON, ARRANGEMENT_LABEL, type C3Params } from "@/concepts/c3";
import { PROXEMIC_ZONES } from "@/scene/domain";

const HALL_OUTER = PROXEMIC_ZONES[PROXEMIC_ZONES.length - 1].radius;
const ZONE_KEY = [
  { id: "person", label: "One person",
    css: "repeating-linear-gradient(90deg, currentColor 0 10px, transparent 10px 14px)",
    why: "The personal zone of a person, 1.2 m." },
  { id: "robot", label: "The robot",
    css: "repeating-linear-gradient(90deg, currentColor 0 2px, transparent 2px 7px)",
    why: "The personal zone of the robot, measured from the edge of its footprint." },
] as const;

const AREA_CSS =
  "repeating-linear-gradient(90deg, currentColor 0 9px, transparent 9px 15px)";

const metres = (m: number) => String(Math.round(m * 100) / 100);
import { C4_DEFAULTS, type C4Params } from "@/concepts/c4";
import { ACTION_COLOUR, C5_DEFAULTS, type C5Params }
  from "@/concepts/c5";
import {
  ACTUAL_ROBOT, BRANCH_LABEL, HYPOTHETICAL, REACTION_COLOUR, REACTION_LABEL, C6_DEFAULTS,
  type Branch, type C6Params, type Reaction,
} from "@/concepts/c6";
import type { Concept } from "@/concepts";

const bounded = (el: HTMLInputElement, fallback: number): number => {
  const v = Number(el.value);
  if (el.value.trim() === "" || !Number.isFinite(v)) return fallback;
  const lo = el.min === "" ? -Infinity : Number(el.min);
  const hi = el.max === "" ? Infinity : Number(el.max);
  return Math.min(Number.isFinite(hi) ? hi : v, Math.max(Number.isFinite(lo) ? lo : v, v));
};

const C1_FLOOR = {
  lit: { colour: "#35353b", label: "Perceived by the robot's sensors" },
  shade: { colour: "#212126", label: "Not perceived: occluded or out of range" },
};

const C1_HALVES = [
  { colour: "#34c759", label: "aware of the other" },
  { colour: "#ff3b30", label: "unaware" },
];

export function ConceptLegend({ concept, model, onModel, params, onParams,
                                c3Params, onC3Params,
                                c4Params, onC4Params,
                                c5Params, onC5Params,
                                c6, c6Params, onC6Params, onBranch,
                                c6Replies, onC6Replies,
                                c6Branches, onC6Branches }: {
  concept: Concept;
  model: Perception;
  onModel: (next: Perception) => void;
  params: C2Params;
  onParams: (next: C2Params) => void;
  c3Params: C3Params;
  onC3Params: (next: C3Params) => void;
  c4Params: C4Params;
  onC4Params: (next: C4Params) => void;
  c5Params: C5Params;
  onC5Params: (next: C5Params) => void;
  c6: {
    actual: Branch; shown: Branch; paused: boolean;
    branches: { key: Branch; p: number }[];
    reactions: { key: Reaction; p: number }[];
  } | null;
  c6Params: C6Params;
  onC6Params: (next: C6Params) => void;
  onBranch: (b: Branch | null) => void;
  c6Replies: Set<Reaction>;
  onC6Replies: (next: Set<Reaction>) => void;
  c6Branches: Set<Branch>;
  onC6Branches: (next: Set<Branch>) => void;
}) {
  const [open, setOpen] = useState(true);
  const sensor = model.sensors[0];
  return (
    <div className={"legend"}>
      <button className="legend__head" onClick={() => setOpen((v) => !v)}
              aria-expanded={open}>
        <span className="legend__id">{concept.id}</span>
        <span className="legend__name">{concept.name}</span>
        <span className="legend__chev">{open ? "▾" : "▸"}</span>
      </button>
      {open && (
        <div className="legend__body">
          <p className="legend__q">{concept.shows}</p>
          {concept.id === "C1" && (
            <>
              <div className="legend__linkhead">Awareness link:</div>
              <div className="legend__link2">
                <span className="legend__link2half"
                      style={{ background: C1_HALVES[0].colour }} />
                <span className="legend__link2half"
                      style={{ background: C1_HALVES[1].colour }} />
              </div>
              <ul className="legend__states legend__states--halves">
                {C1_HALVES.map((h) => (
                  <li key={h.label} title="The half at the person shows whether they noticed the robot. The half at the robot shows whether its sensors could perceive them.">
                    <span className="legend__label">That side is {h.label}</span>
                  </li>
                ))}
              </ul>
              <div className="legend__link2 legend__link2--dashed" />
              <ul className="legend__states legend__states--plain">
                <li title="Shown while a robot action concerns this person. The dashes move from the acting side to the other side.">
                  <span className="legend__label">Direct reaction between sides</span>
                </li>
              </ul>
              <div className="legend__ground" title={C1_FLOOR.shade.label}>
                <svg className="legend__groundbg" viewBox="0 0 100 100"
                     preserveAspectRatio="none" aria-hidden>
                  <path d="M0 0 H50 Q59 50 50 100 H0 Z" fill={C1_FLOOR.lit.colour} />
                  <path d="M50 0 Q59 50 50 100 H100 V0 Z" fill={C1_FLOOR.shade.colour} />
                  <path d="M50 0 Q59 50 50 100" fill="none" stroke="#c8c8d2" strokeWidth={3}
                        strokeLinecap="round" vectorEffect="non-scaling-stroke" />
                </svg>
                <span className="legend__groundhalf legend__groundhalf--lit">
                  {C1_FLOOR.lit.label}
                </span>
                <span className="legend__groundhalf legend__groundhalf--shade">
                  {C1_FLOOR.shade.label}
                </span>
              </div>
              {sensor && (
                <div className="legend__params legend__params--tuning">
                  <div className="legend__paramhead">Perception model</div>
                  <label>
                    <span>Range</span>
                    <input type="number" min={0.5} max={40} step={0.5} value={sensor.range_m}
                           onChange={(e) => onModel({ ...model, sensors: model.sensors.map(
                             (s) => ({ ...s, range_m: bounded(e.target, s.range_m) })) })} />
                    <span className="legend__unit">m</span>
                  </label>
                  <label>
                    <span>Scan height</span>
                    <input type="number" min={0} max={2} step={0.05} value={sensor.height_m}
                           onChange={(e) => onModel({ ...model, sensors: model.sensors.map(
                             (s) => ({ ...s, height_m: bounded(e.target, s.height_m) })) })} />
                    <span className="legend__unit">m</span>
                  </label>
                  <label>
                    <span>Field of view</span>
                    <input type="number" min={10} max={360} step={5} value={sensor.fov_deg}
                           onChange={(e) => onModel({ ...model, sensors: model.sensors.map(
                             (s) => ({ ...s, fov_deg: bounded(e.target, s.fov_deg) })) })} />
                    <span className="legend__unit">°</span>
                  </label>
                  <label className="legend__check">
                    <input type="checkbox" checked={model.occlusion_by_bodies}
                           onChange={(e) => onModel({ ...model,
                             occlusion_by_bodies: e.target.checked })} />
                    <span>Bodies block the scan</span>
                  </label>
                  <label className="legend__check">
                    <input type="checkbox" checked={model.occlusion_by_geometry}
                           onChange={(e) => onModel({ ...model,
                             occlusion_by_geometry: e.target.checked })} />
                    <span>Walls block the scan</span>
                  </label>
                  <div className="legend__sensors">
                    {model.sensors.length} sensor{model.sensors.length === 1 ? "" : "s"}
                    {" · "}{model.sensors.map((s) => s.id).join(", ")}
                  </div>
                </div>
              )}
            </>
          )}
          {concept.id === "C2" && (
            <>
              <ul className="legend__lanes">
                {LANES.filter((l) => l.stage >= 0).map((l) => (
                  <li key={l.id} title={`${l.name}: ${l.definition}`}>
                    <span className="legend__swatch legend__swatch--block"
                          style={{ background: STAGE_COLOUR[l.stage] }} />
                    <span className="legend__label">{l.name}</span>
                    <span className="legend__stage">{stageLabel(l.stage)}</span>
                  </li>
                ))}
                <li title="No behavior toward the robot is coded at this moment.">
                  <span className="legend__swatch legend__swatch--block"
                        style={{ background: STAGE_COLOUR[0] }} />
                  <span className="legend__label">Nothing right now</span>
                  <span className="legend__stage">{stageLabel(0)}</span>
                </li>
                {LANES.filter((l) => l.stage < 0).map((l) => (
                  <li key={l.id} title={`${l.name}: ${l.definition}`}>
                    <span className="legend__swatch legend__swatch--block"
                          style={{ background: STAGE_COLOUR[l.stage] }} />
                    <span className="legend__label">{l.name}</span>
                    <span className="legend__stage">{stageLabel(l.stage)}</span>
                  </li>
                ))}
              </ul>
              <div className="legend__params legend__params--tuning">
                <div className="legend__paramhead">Display</div>
                <label>
                  <span>Relevant from</span>
                  <select value={params.relevanceMinStage}
                          onChange={(e) => onParams({ ...params,
                            relevanceMinStage: Number(e.target.value) })}>
                    {[1, 2, 3, 4, 5, 6, 7].map((st) => (
                      <option key={st} value={st}>{stageLabel(st)}</option>
                    ))}
                  </select>
                </label>
                <label>
                  <span>Label reach</span>
                  <input type="number" min={2} max={54} step={1} value={params.labelDistanceM}
                         onChange={(e) => onParams({ ...params,
                           labelDistanceM: bounded(e.target, params.labelDistanceM) })} />
                  <span className="legend__unit">m</span>
                </label>
                <button className="legend__reset"
                        onClick={() => onParams({ ...C2_DEFAULTS })}>
                  Reset to defaults
                </button>
              </div>
            </>
          )}
          {concept.id === "C3" && (
            <>
              <div className="legend__paramhead">1 &middot; Proxemics (Hall)</div>
              <div className="legend__hall"
                   title="Hall's four zones around one person. The rings use a square-root scale so that all four stay visible.">
                <svg className="legend__halldisc" viewBox="0 0 100 100" role="img"
                     aria-label="Hall's four proxemic zones as rings around one person">
                  {[...PROXEMIC_ZONES].reverse().map((z) => (
                    <circle key={z.id} cx="50" cy="50"
                            r={46 * Math.sqrt(z.radius / HALL_OUTER)}
                            fill={z.colour} fillOpacity={z.id === "personal" ? 0.75 : 0.12}
                            stroke={z.colour} strokeWidth={z.id === "personal" ? 2.4 : 1} />
                  ))}
                  <circle cx="50" cy="50" r="3" className="legend__hallme" />
                </svg>
                <ul className="legend__halllist">
                  {PROXEMIC_ZONES.map((z, i) => (
                    <li key={z.id} title={`Hall's ${z.label.toLowerCase()} distance, `
                          + `${metres(i === 0 ? 0 : PROXEMIC_ZONES[i - 1].radius)} to `
                          + `${metres(z.radius)} m. `
                          + (z.id === "personal" ? "Drawn on the floor of the scene." : "Listed for comparison.")}>
                      <span className="legend__swatch legend__swatch--block"
                            style={{ background: z.colour,
                                     opacity: z.id === "personal" ? 1 : 0.35 }} />
                      <span className={"legend__label"
                        + (z.id === "personal" ? "" : " legend__label--off")}>{z.label}</span>
                      <span className="legend__stage">
                        {metres(i === 0 ? 0 : PROXEMIC_ZONES[i - 1].radius)}&ndash;{metres(z.radius)} m
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div className="legend__subhead">Whose zone it is</div>
              <ul className="legend__lanes">
                {ZONE_KEY.map((k) => (
                  <li key={k.id} title={k.why}>
                    <span className="legend__swatch legend__swatch--pattern"
                          style={{ backgroundImage: k.css }} />
                    <span className="legend__label">{k.label}</span>
                  </li>
                ))}
              </ul>
              <div className="legend__paramhead">2 &middot; Kendon areas</div>
              <ul className="legend__lanes">
                <li title="The o-space is the space that the members of a group face. It is inferred from their positions and orientations. If the robot stands in the formation, it is a corner of the outline.">
                  <span className="legend__swatch legend__swatch--pattern"
                        style={{ backgroundImage: AREA_CSS, color: "#9d9da8" }} />
                  <span className="legend__label">o-space, the space the group faces</span>
                </li>
              </ul>
              <div className="legend__paramhead">3 &middot; F-formation</div>
              <ul className="legend__lanes">
                {(Object.keys(ARRANGEMENT_LABEL) as (keyof typeof ARRANGEMENT_LABEL)[])
                  .map((k) => (
                    <li key={k} title={`${k} (Kendon 1990)`}>
                      <svg className="legend__arr" viewBox="0 0 24 24" aria-hidden>
                        {ARRANGEMENT_ICON[k]?.map((d, i) => (
                          <g key={i}>
                            <line x1={d.x} y1={d.y}
                                  x2={d.x + Math.cos((d.a * Math.PI) / 180) * 6}
                                  y2={d.y + Math.sin((d.a * Math.PI) / 180) * 6} />
                            <circle cx={d.x} cy={d.y} r={2.6} />
                          </g>
                        ))}
                      </svg>
                      <span className="legend__label">{ARRANGEMENT_LABEL[k]}</span>
                    </li>
                  ))}
              </ul>
              <div className="legend__params legend__params--tuning">
                <div className="legend__paramhead">Parameters</div>
                <label title="Seconds of closing speed added to the zone that the exposure ranking uses. The circle on the floor stays at 1.2 m.">
                  <span>Time headway</span>
                  <input type="number" min={0} max={5} step={0.1} value={c3Params.tauS}
                         onChange={(e) => onC3Params({ ...c3Params,
                           tauS: bounded(e.target, c3Params.tauS) })} />
                  <span className="legend__unit">s</span>
                </label>
                <label title="Full aperture of a group's transactional segment (Setti et al. 2015).">
                  <span>Aperture</span>
                  <input type="number" min={20} max={340} step={10} value={c3Params.apertureDeg}
                         onChange={(e) => onC3Params({ ...c3Params,
                           apertureDeg: bounded(e.target, c3Params.apertureDeg) })} />
                  <span className="legend__unit">°</span>
                </label>
                <label title="How far in front of a person their transactional-segment center sits.">
                  <span>Stride</span>
                  <input type="number" min={0.1} max={3} step={0.05} value={c3Params.strideM}
                         onChange={(e) => onC3Params({ ...c3Params,
                           strideM: bounded(e.target, c3Params.strideM) })} />
                  <span className="legend__unit">m</span>
                </label>
                <label title="Half the shoulder width, a constant for all people.">
                  <span>Body radius</span>
                  <input type="number" min={0.1} max={0.6} step={0.005} value={c3Params.bodyR}
                         onChange={(e) => onC3Params({ ...c3Params,
                           bodyR: bounded(e.target, c3Params.bodyR) })} />
                  <span className="legend__unit">m</span>
                </label>
                <label title="How many of the ranking are highlighted.">
                  <span>Rank shown</span>
                  <input type="number" min={1} max={40} step={1} value={c3Params.rankK}
                         onChange={(e) => onC3Params({ ...c3Params,
                           rankK: bounded(e.target, c3Params.rankK) })} />
                </label>
                <button className="legend__reset"
                        onClick={() => onC3Params({ tauS: 1.0, apertureDeg: 160, strideM: 0.72,
                                                    rankK: 10, bodyR: 0.225 })}>
                  Reset to defaults
                </button>
              </div>
            </>
          )}
          {concept.id === "C4" && (
            <>
              <ul className="legend__lanes">
                <li title="The walked line, measured from the tracks.">
                  <span className="legend__swatch legend__swatch--solidline" />
                  <span className="legend__label">Where they walked</span>
                </li>
                <li title="The reference line. It extends the walking direction of the person before the robot came near.">
                  <span className="legend__swatch legend__swatch--dash" />
                  <span className="legend__label">The line they were on</span>
                </li>
              </ul>
              <p className="legend__floor">
                The shaded area between the two is how far they departed.
              </p>
              <div className="legend__params legend__params--tuning">
                <div className="legend__paramhead">Parameters</div>
                <label title="Distance at which a band starts. The band ends when the person is 8 m away from the robot.">
                  <span>Robot is near</span>
                  <input type="number" min={1} max={30} step={0.5} value={c4Params.dNearM}
                         onChange={(e) => onC4Params({ ...c4Params,
                           dNearM: bounded(e.target, c4Params.dNearM) })} />
                  <span className="legend__unit">m</span>
                </label>
                <button className="legend__reset"
                        onClick={() => onC4Params({ ...C4_DEFAULTS })}>
                  Reset to defaults
                </button>
              </div>
            </>
          )}
          {concept.id === "C5" && (() => {
            return (
              <>
                <ul className="legend__lanes">
                  <li title="The part of the robot path that belongs to the action. It is bright during the action.">
                    <span className="legend__swatch legend__swatch--block"
                          style={{ background: ACTION_COLOUR }} />
                    <span className="legend__label">Where the robot&rsquo;s action began</span>
                  </li>
                  <li title="The place where the reaction of a person began. The triangle points in the direction of the reaction and has the color of the person.">
                    <svg className="legend__swatch legend__swatch--tri" viewBox="0 0 14 12"
                         aria-hidden>
                      <defs>
                        <linearGradient id="c5ident" x1="0" x2="1">
                          <stop offset="0%" stopColor="#007aff" />
                          <stop offset="25%" stopColor="#34c759" />
                          <stop offset="50%" stopColor="#ff9500" />
                          <stop offset="75%" stopColor="#af52de" />
                          <stop offset="100%" stopColor="#ff2d55" />
                        </linearGradient>
                      </defs>
                      <path d="M7 0.5 L13.2 11.5 L0.8 11.5 Z" fill="url(#c5ident)"
                            fillOpacity="0.7" stroke="url(#c5ident)" strokeWidth="1.4"
                            strokeLinejoin="round" />
                    </svg>
                    <span className="legend__label">Where a person&rsquo;s reaction began</span>
                  </li>
                </ul>
                <div className="legend__params legend__params--tuning">
                  <div className="legend__paramhead">Parameters</div>
                  <label title="Distance below which the robot counts as near.">
                    <span>Robot is near</span>
                    <input type="number" min={1} max={30} step={0.5} value={c5Params.dNearM}
                           onChange={(e) => onC5Params({ ...c5Params,
                             dNearM: bounded(e.target, c5Params.dNearM) })} />
                    <span className="legend__unit">m</span>
                  </label>
                <button className="legend__reset"
                        onClick={() => onC5Params({ ...C5_DEFAULTS })}>
                  Reset to defaults
                </button>
                </div>
              </>
            );
          })()}
          {concept.id === "C6" && (
            <>
              {!c6?.paused ? (
                <p className="legend__floor">
                  Pause the replay to see what else could have happened at that moment.
                </p>
              ) : (
                <>
                  <div className="legend__linkhead">What the robot could do next</div>
                  <ul className="legend__bars">
                    {c6.branches.map((b) => (
                      <li key={b.key} className="legend__bar--pick">
                        <input type="checkbox" className="legend__pick"
                               checked={c6Branches.has(b.key)}
                               aria-label={`Show ${BRANCH_LABEL[b.key]}`}
                               onChange={() => {
                                 const next = new Set(c6Branches);
                                 if (next.has(b.key)) next.delete(b.key); else next.add(b.key);
                                 onC6Branches(next);
                               }} />
                        <button onClick={() => onBranch(b.key === c6.actual ? null : b.key)}
                                className={b.key === c6.shown ? "legend__bar--on" : undefined}>
                          <span className="legend__barfill"
                                style={{ width: `${Math.round(b.p * 100)}%`,
                                         background: b.key === c6.actual
                                           ? ACTUAL_ROBOT : HYPOTHETICAL,
                                         opacity: c6Branches.has(b.key) ? 1 : 0.25 }} />
                          <span className="legend__barlabel">{BRANCH_LABEL[b.key]}</span>
                          <span className="legend__barp">{b.p.toFixed(2)}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  <div className="legend__linkhead">What a person could do next</div>
                  {c6.reactions.length === 0 ? (
                    <p className="legend__floor">Nothing to show for that branch.</p>
                  ) : (
                    <ul className="legend__bars">
                      {c6.reactions.map((r) => (
                        <li key={r.key} className="legend__bar--pick">
                          <input type="checkbox" className="legend__pick"
                                 checked={c6Replies.has(r.key)}
                                 aria-label={`Show ${REACTION_LABEL[r.key]}`}
                                 onChange={() => {
                                   const next = new Set(c6Replies);
                                   if (next.has(r.key)) next.delete(r.key); else next.add(r.key);
                                   onC6Replies(next);
                                 }} />
                          <span className="legend__barstatic">
                            <span className="legend__barfill"
                                  style={{ width: `${Math.round(r.p * 100)}%`,
                                           background: REACTION_COLOUR[r.key],
                                           opacity: c6Replies.has(r.key) ? 1 : 0.25 }} />
                            <span className="legend__barlabel">{REACTION_LABEL[r.key]}</span>
                            <span className="legend__barp">{r.p.toFixed(2)}</span>
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </>
              )}
              <div className="legend__params legend__params--tuning">
                <div className="legend__paramhead">Parameters</div>
                <label title="Time between two bodies along a ghost path.">
                  <span>Ghost step</span>
                  <input type="number" min={0.1} max={3} step={0.1} value={c6Params.ghostStepS}
                         onChange={(e) => onC6Params({ ...c6Params,
                           ghostStepS: bounded(e.target, c6Params.ghostStepS) })} />
                  <span className="legend__unit">s</span>
                </label>
                <label title="Distance below which the robot counts as near.">
                  <span>Robot is near</span>
                  <input type="number" min={1} max={30} step={0.5} value={c6Params.dNearM}
                         onChange={(e) => onC6Params({ ...c6Params,
                           dNearM: bounded(e.target, c6Params.dNearM) })} />
                  <span className="legend__unit">m</span>
                </label>
                <button className="legend__reset"
                        onClick={() => onC6Params({ ...C6_DEFAULTS })}>
                  Reset to defaults
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

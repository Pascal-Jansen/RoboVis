/** Orientation gizmo and view presets in the corner of the 3D view. */
import { useStore } from "@/state/store";

export const GIZMO_SIZE = 92;

export function ViewGizmo({
  onPick, onSnap,
}: {
  onPick: (nx: number, ny: number) => void;
  onSnap: (which: "along" | "across" | "top") => void;
}) {
  const projection = useStore((s) => s.projection);
  const set = useStore((s) => s.set);
  const pov = useStore((s) => s.pov);
  const setPov = useStore((s) => s.setPov);
  const robotPov = pov?.kind === "robot";
  const povMode = useStore((s) => s.povMode);

  return (
    <div className="gizmo">
      <div
        className="gizmo__canvas"
        style={{ width: GIZMO_SIZE, height: GIZMO_SIZE }}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          onPick(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
        }}
      />
      <div className="gizmo__views">
        {(["perspective", "orthographic"] as const).map((p) => (
          <button
            key={p}
            className="gizmo__view"
            aria-pressed={projection === p}
            title={p === "perspective"
              ? "Perspective: distant things look smaller"
              : "Orthographic: equal distances draw equal lengths"}
            onClick={() => set({ projection: p })}
          >
            {p === "perspective" ? "Persp" : "Ortho"}
          </button>
        ))}
      </div>

      <div className="gizmo__views">
        <button className="gizmo__view" onClick={() => onSnap("along")}>Along</button>
        <button className="gizmo__view" onClick={() => onSnap("across")}>Across</button>
        <button className="gizmo__view" onClick={() => onSnap("top")}>Top</button>
      </div>

      <div className="gizmo__views">
        {([
          ["first", "Robot View", "Sit on the robot and look out from it"],
          ["third", "Robot Follow", "Sit behind the robot and follow it"],
        ] as const).map(([mode, label, hint]) => {
          const on = robotPov && povMode === mode;
          return (
            <button
              key={mode}
              className="gizmo__view"
              aria-pressed={on}
              title={on ? "Give the camera back to you" : hint}
              onClick={() => setPov(on ? null : { kind: "robot" }, mode)}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

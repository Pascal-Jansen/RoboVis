/** Settings: layers, colors, robot, and facts about the site. */
import { useStore, type VizKey } from "@/state/store";
import { SITE, CAMERA_META, type CameraId } from "@/data/site";
import { CHANNELS } from "@/state/palette";
import { ROBOTS, ROBOT_IDS } from "@/data/robots";
import { SectionTitle, Group, Row, Switch, Segmented } from "./index";

export const SCENE_VIZ = [
  { key: "trajectories", label: "Paths walked" },
  { key: "heatmap", label: "Heatmap of time spent" },
  { key: "gazeHeatmap", label: "Heatmap of where people looked" },
  { key: "uncertainty", label: "Position error, to scale" },
  { key: "reference", label: "Reference lines on the floor" },
  { key: "robotPath", label: "Robot's path" },
  { key: "coverage", label: "Best camera at each spot, and how well" },
] as const;

export const DOMAIN_VIZ = [
  { key: "eventLine", label: "Event line above each person" },
  { key: "proxemics", label: "Proxemic zones around the robot" },
  { key: "attentionLine", label: "Attention lines to the robot" },
  { key: "attentionCone", label: "Attention cone, 30\u00b0 and 5 m" },
  { key: "coneIntersection", label: "Shared attention, where two cones overlap" },
  { key: "collision", label: "Whether paths are about to cross" },
] as const;

export function SettingsPanel() {
  const viz = useStore((s) => s.viz);
  const toggleViz = useStore((s) => s.toggleViz);
  const calibration = useStore((s) => s.calibration);
  const robot = useStore((s) => s.robot);
  const set = useStore((s) => s.set);

  const palette = useStore((s) => s.palette);
  const peopleShown = useStore((s) => s.peopleShown);
  const setPeopleShown = useStore((s) => s.setPeopleShown);
  const bodyMotion = useStore((s) => s.bodyMotion);
  const setBodyMotion = useStore((s) => s.setBodyMotion);
  const dataset = useStore((s) => s.dataset);
  const focusCount = dataset ? [...dataset.tracks.values()].filter((t) => t.focus).length : 0;
  const peopleCount = dataset ? dataset.tracks.size : 0;
  const setPalette = useStore((s) => s.setPalette);

  const bodies = useStore((st) => st.bodies);

  const vizRow = (v: { key: VizKey; label: string }) => (
    <Row key={v.key} label={v.label}>
      <Switch checked={viz[v.key]} onChange={() => toggleViz(v.key)} ariaLabel={v.label} />
    </Row>
  );

  return (
    <div className="sidebar">

      <div>
        <SectionTitle>People</SectionTitle>
        <Group>
          <Row label={
            <span>Bodies<span className="row__note">
              avatars show the body pose, capsules show the position only
            </span></span>
          }>
            <Segmented
              value={bodies}
              ariaLabel="Bodies"
              options={[
                { value: "avatar", label: "Avatars", title: "Posed bodies" },
                { value: "capsule", label: "Simple", title: "A capsule at each position" },
              ]}
              onChange={(v) => set({ bodies: v as "avatar" | "capsule" })}
            />
          </Row>
          <Row label={
            <span>Body motion<span className="row__note">
              where the joint angles of the avatars come from
            </span></span>
          }>
            <Segmented
              value={bodyMotion}
              ariaLabel="Body motion"
              options={[
                { value: "measured", label: "From the scene", title: "Joint angles from the scene file, with a walking cycle where it has none" },
                { value: "gait", label: "Walking cycle", title: "A generated walking cycle, driven by the speed along the path" },
              ]}
              onChange={(v) => setBodyMotion(v as "measured" | "gait")}
            />
          </Row>
          <Row label={
            <span>Who is drawn<span className="row__note">
              {focusCount
                ? `${focusCount} of ${peopleCount} people are part of the encounter`
                : "this scene names no person as part of the encounter"}
            </span></span>
          }>
            <Segmented
              value={peopleShown}
              ariaLabel="Who is drawn"
              options={[
                { value: "all", label: "Everybody", title: "Every person in the scene" },
                { value: "focus", label: "The encounter", disabled: !focusCount,
                  title: focusCount ? "Only the people of the encounter"
                                    : "This scene names nobody as part of the encounter" },
              ]}
              onChange={(v) => setPeopleShown(v as "all" | "focus")}
            />
          </Row>
        </Group>
      </div>

      <div>
        <SectionTitle>Color</SectionTitle>
        <Group>
          {CHANNELS.map((ch) => {
            const set = palette[ch.key];
            const single = set.mode === "single";
            return (
              <Row key={ch.key} label={
                <span>{ch.label}</span>
              }>
                <div className="palette__control">
                  {single ? (
                    <input
                      type="color"
                      className="palette__well"
                      aria-label={`${ch.label} color`}
                      value={set.colour}
                      onChange={(e) => setPalette(ch.key, { mode: "single", colour: e.target.value })}
                    />
                  ) : (
                    <span className="palette__well palette__well--multi" aria-hidden
                          title={`One color per identity: ${ch.label.toLowerCase()}`}>
                      <span className="palette__swatch" />
                    </span>
                  )}
                  <Segmented
                    value={set.mode}
                    ariaLabel={ch.label}
                    options={[
                      { value: "multi", label: "Multi", title: "One color per identity" },
                      { value: "single", label: "Single", title: "One color for all of them" },
                    ]}
                    onChange={(v) => setPalette(ch.key,
                      v === "multi" ? { mode: "multi" }
                                    : { mode: "single", colour: single ? set.colour : "#9aa0a6" })}
                  />
                </div>
              </Row>
            );
          })}
        </Group>
      </div>

      <div>
        <SectionTitle>The scene</SectionTitle>
        <Group>{SCENE_VIZ.map(vizRow)}</Group>
      </div>

      <div>
        <SectionTitle>Domain visualizations</SectionTitle>
        <Group>{DOMAIN_VIZ.map(vizRow)}</Group>
      </div>

      <div>
        <SectionTitle>Robot</SectionTitle>
        <Group>
          <Row label={
            <span>
              {ROBOTS[robot].label}
              <span className="row__note">{ROBOTS[robot].note}</span>
            </span>
          }>
            <Segmented
              ariaLabel="Robot" value={robot} onChange={(id) => set({ robot: id })}
              options={ROBOT_IDS.map((id) => ({
                value: id, label: ROBOTS[id].label,
                title: `${ROBOTS[id].note}, ${ROBOTS[id].size.map((n) => n.toFixed(2)).join(" × ")} m`,
              }))} />
          </Row>
        </Group>
      </div>

      <div>
        <SectionTitle>The site</SectionTitle>
        <Group plain>
          <Row label="Length" value={`${SITE.length.toFixed(1)} m`} />
          <Row label="Width" value={`${SITE.width.toFixed(2)} m`} />
          <Row label="Ceiling" value={`${SITE.ceiling.toFixed(2)} m`} />
        </Group>
      </div>

      <div>
        <SectionTitle>Calibration error per camera</SectionTitle>
        {!calibration ? (
          <div className="empty">Loading…</div>
        ) : (
          <Group plain>
            {(Object.keys(CAMERA_META) as CameraId[]).map((id) => (
              <Row key={id}
                   label={
                     <span>
                       {CAMERA_META[id].label}
                       <span className="row__note">{CAMERA_META[id].body}</span>
                     </span>
                   }
                   value={`±${calibration[id].rms_m.toFixed(2)} m`} />
            ))}
          </Group>
        )}
      </div>
    </div>
  );
}

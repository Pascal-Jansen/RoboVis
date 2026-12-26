/** Derives the annotations of all scenes in `public/scenes/index.json` that have people and a route.
 *
 *  Writes attention.json, behaviors.json, and robot-actions.json. Rows in behaviors.json without
 *  `"source": "derived"` were coded by hand and are kept.
 *  Run: npm run derive */
import { deriveScene } from "./lib/derive.mjs";
import { exists, read, write } from "./lib/files.mjs";

const noticed = [], reactions = [], actions = [];
const file = "scenes/annotations/behaviors.json";
const intervals = exists(file) ? read(file).intervals.filter((r) => r.source !== "derived") : [];

for (const scene of read("scenes/index.json")) {
  if (!scene.people || !scene.route) continue;
  const out = deriveScene(scene.id, read(`scenes/${scene.people}`), read(`scenes/${scene.route}`));
  noticed.push(...out.noticed);
  reactions.push(...out.reactions);
  actions.push(...out.actions);
  intervals.push(...out.behaviors);
  console.log(`${scene.id}: ${out.noticed.length} attention spans, ${out.behaviors.length} behaviors, `
            + `${out.actions.length} robot actions`);
}

write("scenes/annotations/attention.json", { noticed, reactions });
write("scenes/annotations/robot-actions.json", { actions });
write(file, { intervals });

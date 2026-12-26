/** Converts trajectories from a CSV file into a people file.
 *
 *  The CSV file has a header with the columns id, time, x, and y. The optional columns are facing
 *  (degrees), height (meters), and sigma (meters). `frame` can be used in place of `time`.
 *  Run: npm run import:csv -- tracks.csv public/scenes/my-scene/people.json --fps 25 */
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { parseArgs } from "node:util";

const { values, positionals: [input, output] } = parseArgs({
  allowPositionals: true,
  options: { fps: { type: "string", default: "25" }, sigma: { type: "string", default: "0.2" } },
});
if (!input || !output) {
  console.error("Usage: npm run import:csv -- <tracks.csv> <people.json> [--fps 25] [--sigma 0.2]");
  process.exit(1);
}

const fps = Number(values.fps);
const [head, ...lines] = readFileSync(input, "utf8").trim().split(/\r?\n/);
const columns = head.split(",").map((c) => c.trim().toLowerCase());
for (const name of ["id", "x", "y"]) {
  if (!columns.includes(name)) throw new Error(`${input}: the column ${name} is missing`);
}
if (!columns.includes("time") && !columns.includes("frame")) throw new Error(`${input}: a time or frame column is needed`);

const rows = lines.filter((l) => l.trim()).map((line) => {
  const cells = line.split(",");
  return Object.fromEntries(columns.map((c, i) => [c, cells[i]?.trim() ? Number(cells[i]) : undefined]));
});
const frameOf = (r) => (r.frame !== undefined ? r.frame : Math.round(r.time * fps));
const first = Math.min(...rows.map(frameOf));

const tracks = {};
for (const r of rows.sort((a, b) => frameOf(a) - frameOf(b))) {
  const track = (tracks[r.id] ??= { ...(r.height ? { height_m: r.height } : {}), samples: [] });
  const last = track.samples[track.samples.length - 1], frame = frameOf(r) - first;
  if (last?.frame === frame) continue;
  track.samples.push({ frame, x: r.x, y: r.y, sigma: r.sigma ?? Number(values.sigma), facing: r.facing });
}

/** Fills gaps of up to one second and adds the walking direction where no facing is given. */
for (const track of Object.values(tracks)) {
  const filled = [];
  track.samples.forEach((s, i) => {
    const p = track.samples[i - 1];
    if (p && s.frame - p.frame <= fps) {
      for (let f = p.frame + 1; f < s.frame; f++) {
        const u = (f - p.frame) / (s.frame - p.frame);
        filled.push({ frame: f, x: p.x + (s.x - p.x) * u, y: p.y + (s.y - p.y) * u, sigma: s.sigma, facing: s.facing });
      }
    }
    filled.push(s);
  });
  let facing = 0;
  track.samples = filled.map((s, i) => {
    const a = filled[Math.max(0, i - 3)], b = filled[Math.min(filled.length - 1, i + 3)];
    if (Math.hypot(b.x - a.x, b.y - a.y) > 0.05) facing = (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
    return { ...s, x: Number(s.x.toFixed(3)), y: Number(s.y.toFixed(3)), facing: Number((s.facing ?? facing).toFixed(1)) };
  });
}

const frames = Math.max(...Object.values(tracks).flatMap((t) => t.samples.map((s) => s.frame))) + 1;
mkdirSync(dirname(output), { recursive: true });
writeFileSync(output, `${JSON.stringify({ fps, frames, tracks })}\n`);
console.log(`${output}: ${Object.keys(tracks).length} people, ${(frames / fps).toFixed(1)} s`);

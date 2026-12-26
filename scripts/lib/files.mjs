/** File access for the scripts. All paths are relative to `public/`. */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PUBLIC = resolve(dirname(fileURLToPath(import.meta.url)), "../../public");
export const exists = (path) => existsSync(resolve(PUBLIC, path));
export const read = (path) => JSON.parse(readFileSync(resolve(PUBLIC, path), "utf8"));

/** Writes one row of every list per line, which keeps the files short and their diffs readable. */
export function write(path, data) {
  const file = resolve(PUBLIC, path);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${format(data, 0)}\n`);
}

function format(value, depth) {
  const pad = "  ".repeat(depth), inner = "  ".repeat(depth + 1);
  const flat = JSON.stringify(value);
  const nested = (v) => v !== null && typeof v === "object";
  if (!nested(value) || flat.length <= 100) return flat;
  if (Array.isArray(value)) {
    if (!value.some(nested)) return flat;
    const rows = value.map((v) => (v && !Object.values(v).some((x) => nested(x) && JSON.stringify(x).length > 60)
      ? JSON.stringify(v) : format(v, depth + 1)));
    return `[\n${rows.map((r) => inner + r).join(",\n")}\n${pad}]`;
  }
  return `{\n${Object.entries(value).map(([k, v]) => `${inner}${JSON.stringify(k)}: ${format(v, depth + 1)}`).join(",\n")}\n${pad}}`;
}

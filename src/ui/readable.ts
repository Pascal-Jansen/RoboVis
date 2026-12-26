/** Adjusts a color until it has enough contrast on its background. */
const srgb = (v: number) => {
  const c = v / 255;
  return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

const luminance = ([r, g, b]: number[]) =>
  0.2126 * srgb(r) + 0.7152 * srgb(g) + 0.0722 * srgb(b);

export const contrast = (a: number[], b: number[]) => {
  const l1 = luminance(a), l2 = luminance(b);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
};

export function parseColour(s: string): number[] {
  if (s.startsWith("#")) {
    const h = s.slice(1);
    const n = h.length === 3
      ? h.split("").map((c) => parseInt(c + c, 16))
      : [h.slice(0, 2), h.slice(2, 4), h.slice(4, 6)].map((p) => parseInt(p, 16));
    return n;
  }
  return (s.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map(Number);
}

function toHsl([r, g, b]: number[]): [number, number, number] {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0))
    : max === g ? (b - r) / d + 2
      : (r - g) / d + 4;
  return [h / 6, s, l];
}

function toRgb([h, s, l]: [number, number, number]): number[] {
  if (s === 0) return [l, l, l].map((v) => Math.round(v * 255));
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const f = (t: number) => {
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)].map((v) => Math.round(v * 255));
}

export function readable(colour: string, against: number[], min = 3): string {
  const rgb = parseColour(colour);
  if (contrast(rgb, against) >= min) return colour;
  const [h, s, l0] = toHsl(rgb);
  const up = luminance(against) < 0.18;
  for (let i = 1; i <= 20; i++) {
    const l = Math.min(0.95, Math.max(0.05, l0 + (up ? i : -i) * 0.04));
    const out = toRgb([h, s, l]);
    if (contrast(out, against) >= min) {
      return `rgb(${out[0]}, ${out[1]}, ${out[2]})`;
    }
    if (l === 0.95 || l === 0.05) break;
  }
  return colour;
}

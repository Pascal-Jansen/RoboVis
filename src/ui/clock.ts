/** Time formats. */
const pad = (n: number) => String(n).padStart(2, "0");

export function clock(t: number): string {
  const cs = Math.max(0, Math.round(t * 100));
  return `${pad(Math.floor(cs / 6000))}:${pad(Math.floor((cs % 6000) / 100))}.${pad(cs % 100)}`;
}

export function clockTick(t: number, step: number): string {
  const s = Math.max(0, t);
  const m = Math.floor(s / 60);
  if (step >= 1) return `${m}:${pad(Math.round(s % 60))}`;
  const dp = step >= 0.1 ? 1 : 2;
  const rest = (s % 60).toFixed(dp).padStart(dp === 1 ? 4 : 5, "0");
  return `${m}:${rest}`;
}

export const seconds = (t: number) => `${(Math.round(t * 100) / 100).toFixed(2)}s`;

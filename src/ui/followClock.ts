/** Keeps a video element in step with the playback time. */
const SEEK_ABOVE = 0.35;

const STILL_ABOVE = 0.02;

const DEADBAND = 0.015;

const GAIN = 1.0;

const MAX_BEND = 0.15;

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

export function followClock(
  v: HTMLVideoElement, time: number, playing: boolean, rate: number,
): void {
  if (!Number.isFinite(v.duration) || v.duration <= 0) return;

  const target = clamp(time, 0, v.duration);
  const drift = v.currentTime - target;

  if (!playing) {
    if (v.playbackRate !== rate) v.playbackRate = rate;
    if (Math.abs(drift) > STILL_ABOVE) v.currentTime = target;
    if (!v.paused) v.pause();
    return;
  }

  if (target >= v.duration - 0.02) {
    if (!v.paused) v.pause();
    return;
  }

  if (Math.abs(drift) > SEEK_ABOVE) {
    v.currentTime = target;
    if (v.playbackRate !== rate) v.playbackRate = rate;
  } else {
    const want = Math.abs(drift) < DEADBAND
      ? rate
      : clamp(rate - drift * GAIN, rate * (1 - MAX_BEND), rate * (1 + MAX_BEND));
    if (Math.abs(v.playbackRate - want) > 0.001) v.playbackRate = want;
  }

  if (v.paused) v.play().catch(() => {});
}

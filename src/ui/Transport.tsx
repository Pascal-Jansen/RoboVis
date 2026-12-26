/** Playback controls and the time scrubber. */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Button, Segmented } from "./index";
import { clock as fmt, clockTick } from "./clock";
import { useStore } from "@/state/store";

const Glyph = ({ d, size = 15 }: { d: string; size?: number }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor" aria-hidden>
    <path d={d} />
  </svg>
);
const PLAY = "M8 5.14v13.72a.6.6 0 0 0 .92.5l10.8-6.86a.6.6 0 0 0 0-1.01L8.92 4.63a.6.6 0 0 0-.92.5Z";
const PAUSE = "M7.5 4.5h3.2v15H7.5zM13.3 4.5h3.2v15h-3.2z";
const FRAME_BACK = "M4.4 5h2.2v14H4.4zM17.4 5.1 7.6 12l9.8 6.9z";
const FRAME_FWD = "M17.4 5h2.2v14h-2.2zM6.6 5.1 16.4 12 6.6 18.9z";
const ZOOM_IN = "M10.6 3.2a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8Zm0 2.2a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4Zm-1.1 2.3h2.2v1.9h1.9v2.2h-1.9v1.9H9.5v-1.9H7.6V9.6h1.9zM16.2 14.7l1.6-1.6 4.4 4.4a1.1 1.1 0 0 1-1.6 1.6z";
const ZOOM_OUT = "M10.6 3.2a7.4 7.4 0 1 1 0 14.8 7.4 7.4 0 0 1 0-14.8Zm0 2.2a5.2 5.2 0 1 0 0 10.4 5.2 5.2 0 0 0 0-10.4ZM7.6 9.6h6v2.2h-6zM16.2 14.7l1.6-1.6 4.4 4.4a1.1 1.1 0 0 1-1.6 1.6z";
const TO_START = "M3 5h2.2v14H3zM13.6 5.1 6.2 12l7.4 6.9zM21 5.1 13.6 12l7.4 6.9z";
const TO_END = "M18.8 5h2.2v14h-2.2zM10.4 5.1 17.8 12l-7.4 6.9zM3 5.1 10.4 12 3 18.9z";
const LOOP = "M12 5.2c3.75 0 6.8 3.05 6.8 6.8 0 1.36-.4 2.63-1.09 3.69l-1.62-1.18A4.8 4.8 0 0 0 12 7.2V5.2Zm0 13.6c-3.75 0-6.8-3.05-6.8-6.8 0-1.36.4-2.63 1.09-3.69l1.62 1.18A4.8 4.8 0 0 0 12 16.8v2ZM12 3l3.2 2.2L12 7.4V3Zm0 13.6 -3.2 2.2L12 21v-4.4Z";
const PENCIL = "M4 16.6 15.1 5.5l3.4 3.4L7.4 20H4zM16.3 4.3l1.6-1.6a1.1 1.1 0 0 1 1.6 0l1.8 1.8a1.1 1.1 0 0 1 0 1.6l-1.6 1.6z";
const PREV_MARK = "M4.2 5h2.1v14H4.2zM14.8 12l6-5.4v10.8zM8.6 12l3-3 3 3-3 3z";
const NEXT_MARK = "M17.7 5h2.1v14h-2.1zM9.2 12l-6-5.4v10.8zM15.4 12l-3 3-3-3 3-3z";

const LANE_HEIGHTS = [
  { compact: false, title: "Full-height lanes",
    d: "M2 4.5h12M2 11.5h12" },
  { compact: true, title: "Half-height lanes, to fit more of them on screen",
    d: "M2 3.5h12M2 8h12M2 12.5h12" },
] as const;

function LaneHeight() {
  const compact = useStore((s) => s.compactLanes);
  const setCompact = useStore((s) => s.setCompactLanes);
  const concept = useStore((s) => s.conceptId);
  if (concept) return null;
  return (
    <div className="laneheight">
      {LANE_HEIGHTS.map((h) => (
        <button
          key={h.title}
          className="laneheight__btn"
          aria-pressed={compact === h.compact}
          aria-label={h.compact ? "Half-height lanes" : "Full-height lanes"}
          title={h.title}
          onClick={() => setCompact(h.compact)}
        >
          <svg viewBox="0 0 16 16" width="13" height="13" aria-hidden fill="none"
               stroke="currentColor" strokeWidth="1.5" strokeLinecap="round">
            <path d={h.d} />
          </svg>
        </button>
      ))}
    </div>
  );
}

export function Transport({
  duration, time, fps, playing, rate, ready, onSeek, onStep, onPlay, onRate, editor,
  view, onZoom, onFit, loop, onLoop, marks, onJump, onAnnotate,
}: {
  duration: number;
  time: number;
  fps: number;
  playing: boolean;
  rate: number;
  ready: boolean;
  onSeek: (t: number) => void;
  onStep: (frames: number) => void;
  onPlay: (playing: boolean) => void;
  onRate: (rate: number) => void;
  editor?: React.ReactNode;
  view: { start: number; end: number };
  onZoom: (at: number, factor: number) => void;
  onFit: () => void;
  loop: boolean;
  onLoop: (loop: boolean) => void;
  marks: number[];
  onJump: (t: number) => void;
  onAnnotate?: () => void;
}) {
  const track = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = track.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    setWidth(el.getBoundingClientRect().width);
    return () => ro.disconnect();
  }, []);

  const clamp = useCallback((t: number) => Math.max(0, Math.min(duration, t)), [duration]);

  const slack = 0.5 / Math.max(fps, 1);
  const prevMark = useMemo(
    () => [...marks].reverse().find((t) => t < time - slack), [marks, time, slack]);
  const nextMark = useMemo(
    () => marks.find((t) => t > time + slack), [marks, time, slack]);

  const frame = Math.round(time * fps);
  const frameCount = Math.max(1, Math.round(duration * fps));
  const step = useCallback((frames: number) => {
    onPlay(false);
    onStep(frames);
  }, [onPlay, onStep]);

  const win = view.end > view.start ? view : { start: 0, end: duration };
  const span = Math.max(win.end - win.start, 1e-6);
  const pctOf = useCallback((t: number) => ((t - win.start) / span) * 100,
                            [win.start, span]);

  const timeAt = useCallback((clientX: number) => {
    const r = track.current?.getBoundingClientRect();
    if (!r || r.width <= 0 || duration <= 0) return 0;
    return clamp(win.start + ((clientX - r.left) / r.width) * span);
  }, [duration, clamp, win.start, span]);

  const drag = useCallback((e: React.PointerEvent) => {
    e.preventDefault();
    const el = e.currentTarget as HTMLElement;
    el.setPointerCapture(e.pointerId);
    el.focus();
    onSeek(timeAt(e.clientX));
  }, [onSeek, timeAt]);

  const key = useCallback((e: React.KeyboardEvent) => {
    if (e.key === "Home") { onSeek(0); e.preventDefault(); return; }
    if (e.key === "End") { onSeek(duration); e.preventDefault(); return; }
    const n = e.shiftKey ? Math.round(fps) : 1;
    const d = e.key === "ArrowLeft" || e.key === "ArrowDown" ? -n
      : e.key === "ArrowRight" || e.key === "ArrowUp" ? n : 0;
    if (d) { step(d); e.preventDefault(); }
  }, [duration, fps, onSeek, step]);

  const ticks = useMemo(() => {
    if (duration <= 0 || width <= 0) return { times: [] as number[], step: 1 };
    const most = Math.max(2, Math.floor(width / 76));
    const step = [0.04, 0.1, 0.25, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 900]
      .find((s) => span / s <= most) ?? 1800;
    const out: number[] = [];
    for (let t = Math.ceil(win.start / step) * step; t <= win.end + 1e-6; t += step) {
      out.push(+t.toFixed(6));
    }
    return { times: out, step };
  }, [duration, width, win.start, win.end, span]);

  const pct = pctOf(time);

  return (
    <div className="transport">
      <div className={`transport__row${editor ? " transport__row--editing" : ""}`}>
        {editor}
        <div className="transport__left">
        <span className="transport__time">
          <b>{fmt(time)}</b>
          <span> / {fmt(duration)}</span>
          {ready && <i>f {frame} / {frameCount}</i>}
        </span>

        {onAnnotate && (
          <Button className="transport__annotate" disabled={!ready}
                  title={`Add an annotation at ${fmt(time)}`}
                  onClick={() => onAnnotate()}>
            <Glyph d={PENCIL} size={13} /> Annotate
          </Button>
        )}
        </div>

        <div className="transport__controls">
          {onAnnotate && <div className="transport__group">
          <Button icon disabled={!ready || prevMark === undefined}
                    aria-label="Previous annotation"
                    title={prevMark === undefined
                      ? "No annotation before this point"
                      : `Back to the annotation at ${fmt(prevMark)}`}
                    onClick={() => prevMark !== undefined && onJump(prevMark)}>
              <Glyph d={PREV_MARK} />
            </Button>
            <Button icon disabled={!ready || nextMark === undefined}
                    aria-label="Next annotation"
                    title={nextMark === undefined
                      ? "No annotation after this point"
                      : `On to the annotation at ${fmt(nextMark)}`}
                    onClick={() => nextMark !== undefined && onJump(nextMark)}>
              <Glyph d={NEXT_MARK} />
            </Button>
          </div>}

          <div className="transport__group">
          <Button icon disabled={!ready} title="Back to the start"
                  aria-label="Back to the start"
                  onClick={() => { onPlay(false); onSeek(0); }}>
            <Glyph d={TO_START} />
          </Button>
          <Button icon disabled={!ready} aria-label="Previous frame"
                  title="Previous frame (left arrow; shift for a second)"
                  onClick={() => step(-1)}>
            <Glyph d={FRAME_BACK} />
          </Button>
          <Button icon variant="primary" size="large" disabled={!ready}
                  className="transport__play"
                  title={playing ? "Pause (space)" : "Play (space)"}
                  aria-label={playing ? "Pause" : "Play"}
                  onClick={() => onPlay(!playing)}>
            <Glyph d={playing ? PAUSE : PLAY} size={19} />
          </Button>
          <Button icon disabled={!ready} aria-label="Next frame"
                  title="Next frame (right arrow; shift for a second)"
                  onClick={() => step(1)}>
            <Glyph d={FRAME_FWD} />
          </Button>
          <Button icon disabled={!ready} title="To the end" aria-label="To the end"
                  onClick={() => { onPlay(false); onSeek(duration); }}>
            <Glyph d={TO_END} />
          </Button>
          </div>

          <div className="transport__group">
            <Button icon disabled={!ready} className="transport__loop"
                    aria-pressed={loop} aria-label="Loop"
                    title={loop
                      ? "The scene starts again at the end"
                      : "Loop the scene"}
                    onClick={() => onLoop(!loop)}>
              <Glyph d={LOOP} />
            </Button>
          </div>
        </div>

        <div className="transport__right">
        <div className="transport__zoom" role="group" aria-label="Timeline zoom">
          <Button icon disabled={!ready} title="Show less of the recording"
                  aria-label="Zoom in" onClick={() => onZoom(time, 1 / 1.6)}>
            <Glyph d={ZOOM_IN} />
          </Button>
          <Button icon disabled={!ready} title="Show more of the recording"
                  aria-label="Zoom out" onClick={() => onZoom(time, 1.6)}>
            <Glyph d={ZOOM_OUT} />
          </Button>
          <Button disabled={!ready || span >= duration - 1e-6}
                  title="Show the whole recording" onClick={onFit}>Fit</Button>
        </div>

        <Segmented ariaLabel="Speed" value={String(rate)}
                   onChange={(r) => onRate(Number(r))}
                   options={[
                     { value: "0.25", label: "¼×" },
                     { value: "0.5", label: "½×" },
                     { value: "1", label: "1×" },
                     { value: "2", label: "2×" },
                   ]} />
        </div>
      </div>

      <div className="scrubber">
        <LaneHeight />
        <div
          ref={track}
          className="scrubber__track"
          role="slider"
          tabIndex={ready ? 0 : -1}
          aria-label="Time"
          aria-valuemin={0}
          aria-valuemax={Math.max(duration, 0)}
          aria-valuenow={time}
          aria-valuetext={fmt(time)}
          onPointerDown={drag}
          onPointerMove={(e) => {
            setHover(timeAt(e.clientX));
            if (e.currentTarget.hasPointerCapture(e.pointerId)) onSeek(timeAt(e.clientX));
          }}
          onPointerLeave={() => setHover(null)}
          onKeyDown={key}
        >
          {ticks.times.map((t) => (
            <span key={t} className="scrubber__tick"
                  style={{ left: `${pctOf(t)}%` }}>
              <i /><em>{clockTick(t, ticks.step)}</em>
            </span>
          ))}
          <div className="scrubber__fill" style={{ width: `${pct}%` }} />
          <div className="scrubber__thumb" style={{ left: `${pct}%` }} />
          {hover !== null && (
            <div className="scrubber__hover"
                 style={{ left: `${pctOf(hover)}%` }}>
              <span>{fmt(hover)}</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

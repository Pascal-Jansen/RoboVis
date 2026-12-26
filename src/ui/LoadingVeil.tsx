/** Covers the application while a scene loads. */
import { useEffect, useLayoutEffect, useState } from "react";
import { useStore } from "@/state/store";

const EXPLAIN_AFTER_MS = 3500;

export function LoadingVeil() {
  const loading = useStore((s) => s.loading);
  const calibration = useStore((s) => s.calibration);
  const error = useStore((s) => s.error);

  const [started, setStarted] = useState(false);
  useEffect(() => { if (loading !== null) setStarted(true); }, [loading]);

  const message = loading
    ?? (started ? null : calibration ? "Getting the recording ready" : "Reading the camera calibration");
  const show = !error && message !== null;

  useLayoutEffect(() => {
    if (show || calibration || error) document.getElementById("boot")?.remove();
  }, [show, calibration, error]);

  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!show) { setSlow(false); return; }
    const t = setTimeout(() => setSlow(true), EXPLAIN_AFTER_MS);
    return () => clearTimeout(t);
  }, [show, message]);

  if (!show) return null;
  return (
    <div className="veil" role="status" aria-live="polite">
      <div className="veil__card">
        <div className="spinner" />
        <div className="veil__what">{message}</div>
        {slow && (
          <div className="veil__why">
            A converted recording is several megabytes of positions; the tool is
            unresponsive while it reads them.
          </div>
        )}
      </div>
    </div>
  );
}

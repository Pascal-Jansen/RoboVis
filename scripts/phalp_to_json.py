"""Converts the tracking results of 4D-Humans (a PHALP .pkl file) into a detections file.

Needs Python 3.10 or newer with joblib and numpy. A pickle file can run code when it is loaded,
so use only files from a source that you trust.

    pip install joblib numpy
    python scripts/phalp_to_json.py results.pkl public/scenes/my-scene/detections.json \
        --fps 25 --scale 1.0
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import joblib
import numpy as np

POSE_DECIMALS = 4


def convert(results: dict, scale: float) -> list[dict]:
    """One entry per frame, in the order of the frame names."""
    frames = []
    for _, frame in sorted(results.items(), key=lambda item: str(item[0])):
        people = frame.get("smpl") or []
        frames.append({
            "tracked_ids": [int(i) for i in frame.get("tracked_ids", [])],
            "tracked_bbox": [np.round(np.asarray(b, float) * scale, 1).tolist()
                             for b in frame.get("tracked_bbox", [])],
            "globalorient": [np.round(np.asarray(p["global_orient"], float).reshape(3, 3),
                                      POSE_DECIMALS).tolist() for p in people],
            "smpl": [np.round(np.asarray(p["body_pose"], float).reshape(23, 3, 3),
                              POSE_DECIMALS).tolist() for p in people],
        })
    return frames


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("source", type=Path, help="PHALP results (.pkl)")
    parser.add_argument("target", type=Path, help="detections file (.json)")
    parser.add_argument("--fps", type=float, default=25, help="frame rate of the video")
    parser.add_argument("--scale", type=float, default=1.0,
                        help="factor from the video width to 1920 px, for example 0.5 for 4K video")
    args = parser.parse_args()

    frames = convert(joblib.load(args.source), args.scale)
    args.target.parent.mkdir(parents=True, exist_ok=True)
    args.target.write_text(json.dumps({"fps": args.fps, "timestamp": frames}, separators=(",", ":")))
    print(f"{args.target}: {len(frames)} frames")


if __name__ == "__main__":
    main()

# Data format

RoboVis reads JSON files from `public/`. `npm run validate` checks all of them.

```
public/
  site.json                 geometry of the place
  cameras.json              calibration of the four static cameras
  models/                   robot models (GLB)
  scenes/
    index.json              list of scenes
    <scene>/                files of one scene
    annotations/            annotations of all scenes
```

**Coordinates.** Units are meters, seconds, and degrees. `x` runs along the place from 0 to `length`. `y` runs across it from `-width/2` to `width/2`. `z` points up. Headings and `facing` count counterclockwise from `+x`.

## site.json

```json
{
  "length": 40, "width": 12, "ceiling": 4,
  "reference_lines": [{ "id": "center", "label": "Center line", "axis": "y", "at": 0 }]
}
```

A reference line with `"axis": "x"` crosses the place at `x = at`. A line with `"axis": "y"` runs along it at `y = at`.

## cameras.json

One entry for each of `cam1` to `cam4`.

| Field | Meaning |
|---|---|
| `x`, `y`, `height_m` | Position |
| `height_sigma_m` | Uncertainty of the height |
| `yaw_deg` | Viewing direction, clockwise from `+y` |
| `pitch_deg` | Tilt, positive values look down |
| `roll_deg` | Rotation around the viewing direction |
| `focal_px` | Focal length in pixels for an image of 1920 x 1080 |
| `lens` | `pinhole` or `fisheye_poly` |
| `k1`, `k2` | Distortion coefficients, optional |
| `rms_m` | Mean error on the floor |

A scene can name its own calibration file in `calibration`.

## scenes/index.json

```json
[{
  "id": "demo-hall",
  "label": "Demo 1: robot in a hall",
  "camera": "cam1",
  "robot": "generic",
  "people": "demo-hall/people.json",
  "route": "demo-hall/route.json",
  "events": "demo-hall/events.json",
  "cams": { "cam1": "demo-hall/cam1.mp4" },
  "view": { "position": [9.5, 10, 7], "target": [17, -1, 0.6] }
}]
```

`id`, `label`, `camera`, and `robot` are required. Paths are relative to `public/scenes/`. Full URLs also work. `robot` names an entry in [`src/data/robots.ts`](../src/data/robots.ts). `?scene=<id>` in the address opens a scene.

## People

```json
{
  "fps": 25, "frames": 900,
  "tracks": {
    "1": {
      "height_m": 1.78,
      "focus": true,
      "attention": [{ "from": 5.4, "to": 10.4, "what": "head" }],
      "samples": [{ "frame": 0, "x": 27, "y": -0.5, "sigma": 0.13, "facing": 180 }]
    }
  }
}
```

| Field | Meaning |
|---|---|
| `height_m` | Body height, optional |
| `posture` | `seated` for wheelchair users, optional |
| `focus` | The person belongs to the encounter, optional |
| `attention` | Coded behavior toward the robot, optional |
| `samples[].sigma` | Uncertainty of the position in meters |
| `samples[].pose` | 23 SMPL joint rotations as 3 x 3 matrices, without the pelvis, optional |

`attention[].what` is one of `head`, `body`, `reach`, `phone`, and `gesture`. Optional fields are `arm` (`left`, `right`), `height` (target height of a reach), and `at` (`front` for a hand in front of the robot, `surface` for a hand on it).

Without `pose`, the body shows a walking cycle that follows the walking speed.

### Trajectories from a CSV file

```bash
npm run import:csv -- tracks.csv public/scenes/my-scene/people.json --fps 25
```

The file needs the columns `id`, `time` (or `frame`), `x`, and `y`. `facing`, `height`, and `sigma` are optional.

### Detections of one camera

Use `detections` in place of `people` to load per-frame detections. RoboVis projects the bottom center of each bounding box onto the floor with the calibration of the camera named in `camera`.

```json
{
  "fps": 25,
  "timestamp": [{
    "tracked_ids": [1],
    "tracked_bbox": [[812, 340, 96, 280]],
    "smpl": [[[[1, 0, 0], [0, 1, 0], [0, 0, 1]]]],
    "globalorient": [[[1, 0, 0], [0, 1, 0], [0, 0, 1]]]
  }]
}
```

Boxes are `[x, y, width, height]` in pixels of a 1920 x 1080 image. `smpl` holds the 23 joint rotations of each body and `globalorient` its orientation in the camera image. Both are optional. [`scripts/phalp_to_json.py`](../scripts/phalp_to_json.py) writes this file from the results of [4D-Humans](https://github.com/shubham-goel/4D-Humans).

RoboVis does not merge several cameras. For recordings with overlapping cameras, merge the tracks first and provide a people file.

## Route of the robot

```json
{ "waypoints": [{ "time": 0, "x": 5, "y": -0.4, "heading": 0 }] }
```

The pose is interpolated between waypoints.

## Events

A list of events for the timeline. The tool can also create, import, and export them (menu File).

```json
[{ "id": "e1", "category": "proxemics", "subtype": "personal", "track": 4,
   "start": 14.7, "end": 17.9, "note": "", "state": "accepted", "cameras": ["cam1"] }]
```

Categories and subtypes are listed in [`src/state/events.ts`](../src/state/events.ts). `"subject": "robot"` marks an event of the robot. `state` is `proposed`, `accepted`, or `rejected`.

## Annotations

All files are in `public/scenes/annotations/`. A row carries the id of its scene, the id of the person, and times in seconds. A missing file is allowed.

| File | Concept | Rows |
|---|---|---|
| `perception.json` | C1 | `robots.<id>.sensors[]` with `id`, `type`, `height_m`, `fov_deg`, `yaw_deg`, `range_m`, and `footprint_radius_m` |
| `attention.json` | C1 | `noticed[]` and `reactions[]` with `scene_id`, `person_id`, `t_start`, `t_end`, `confidence` |
| `behaviors.json` | C2, C6 | `intervals[]` with `scene_id`, `person_id`, `event_type`, `t_start`, `t_end`, `confidence`, `source` |
| `groups.json` | C3 | `groups[]` with `scene_id`, `group_id`, `person_ids`, `t_start`, `t_end`, `confidence` |
| `deviations.json` | C4 | `scenes.<id>.people[]` with `person` and `from` |
| `robot-actions.json` | C4, C5, C6 | `actions[]` with `run_id` (scene id), `action_type`, `t_start`, `t_end`, `person_id` |
| `onsets.json` | C5 | `scenes.<id>.people[]` with `person`, `at`, and `kind` (`evade`, `turn`, `look`) |
| `alternatives.json` | C6 | `default` and `scenes[]` with `robot[]` and `people.<action>[]`, each with a likelihood `p` |

With `"only": true` in `deviations.json` or `onsets.json`, only the listed people are shown. Without it, RoboVis also computes the other people. `"baseline": "chord"` in `deviations.json` uses a straight line to the last position of the person as the reference line.

`npm run derive` computes `attention.json`, `robot-actions.json`, and the derived rows of `behaviors.json` from the `attention` spans, the tracks, and the route. Rows without `"source": "derived"` are kept.

## Robot models

Add a GLB file to `public/models/` and an entry to [`src/data/robots.ts`](../src/data/robots.ts). Units are meters, `z` points up, and the front points along `+y`.

## Body model

The repository contains its own simple body with the joint names of SMPL. To use another body, place an FBX file with SMPL joint names in `public/` and set `VITE_BODY_MODEL=<file>` in `.env`. The SMPL model has its own licence at https://smpl.is.tue.mpg.de.

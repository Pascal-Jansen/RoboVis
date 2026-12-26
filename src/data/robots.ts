/** The robot models that a scene can name.
 *
 *  To use another robot, add an entry here and a GLB file in `public/models/`. The model is in
 *  meters, z points up, and the front of the robot points along +y. */
import { asset } from "./assets";

export type RobotId = "generic";

export type RobotModel = {
  id: RobotId;
  label: string;
  note: string;
  url: string;
  /** Width, length, and height in meters. */
  size: [number, number, number];
};

export const ROBOTS: Record<RobotId, RobotModel> = {
  generic: {
    id: "generic",
    label: "Generic service robot",
    note: "Generic model, made for this repository",
    url: asset("models/robot-generic.glb"),
    size: [0.8, 1.0, 1.0],
  },
};

export const DEFAULT_ROBOT: RobotId = "generic";
export const ROBOT_IDS = Object.keys(ROBOTS) as RobotId[];

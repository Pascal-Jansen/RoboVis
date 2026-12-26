/** The camera sources of a scene, as listed in the Cameras panel. */
import { CAMERA_META, type CameraId } from "./site";

export type VideoSource = {
  id: CameraId;
  label: string;
  body: string;
  colour: string;
  src?: string;
};

/** The static cameras of the site, each with the video file of the current scene. */
export function sourcesFor(cams: Partial<Record<CameraId, string>> | undefined): VideoSource[] {
  return (Object.keys(CAMERA_META) as CameraId[]).map((id) => ({
    id, ...CAMERA_META[id], src: cams?.[id],
  }));
}

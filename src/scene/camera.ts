/** Perspective and orthographic cameras for the 3D view. */
import * as THREE from "three";

export type Projection = "perspective" | "orthographic";

export const FOV = 50;

export function visibleHeightAt(distance: number, fovDeg = FOV) {
  return 2 * distance * Math.tan((fovDeg * Math.PI) / 360);
}

export function makeOrthographic(from: THREE.PerspectiveCamera, target: THREE.Vector3, aspect: number) {
  const h = visibleHeightAt(from.position.distanceTo(target), from.fov);
  const cam = new THREE.OrthographicCamera(
    (-h * aspect) / 2, (h * aspect) / 2, h / 2, -h / 2,
    -500, 1000,
  );
  cam.up.copy(from.up);
  cam.position.copy(from.position);
  cam.quaternion.copy(from.quaternion);
  cam.updateProjectionMatrix();
  return cam;
}

export function syncPerspective(
  persp: THREE.PerspectiveCamera, ortho: THREE.OrthographicCamera, target: THREE.Vector3,
) {
  const h = ortho.top - ortho.bottom;
  const d = h / (2 * Math.tan((persp.fov * Math.PI) / 360) * (1 / ortho.zoom));
  const dir = new THREE.Vector3().subVectors(ortho.position, target).normalize();
  persp.up.copy(ortho.up);
  persp.position.copy(target).addScaledVector(dir, d);
  persp.quaternion.copy(ortho.quaternion);
  persp.updateProjectionMatrix();
}

export function resizeCamera(cam: THREE.Camera, aspect: number, target: THREE.Vector3) {
  if ((cam as THREE.PerspectiveCamera).isPerspectiveCamera) {
    const c = cam as THREE.PerspectiveCamera;
    c.aspect = aspect;
    c.updateProjectionMatrix();
  } else {
    const c = cam as THREE.OrthographicCamera;
    const h = visibleHeightAt(c.position.distanceTo(target)) / 1;
    const keep = c.top - c.bottom || h;
    c.top = keep / 2; c.bottom = -keep / 2;
    c.left = (-keep * aspect) / 2; c.right = (keep * aspect) / 2;
    c.updateProjectionMatrix();
  }
}

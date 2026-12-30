/* Framing: the road fills most of the width beside the car on any screen, so
   a drag moves the car by about as much as the finger moved. Pure. */
import { ROAD_HALF } from './constants';

export const FOV = 55;
/** Share of the screen width the road covers beside the car. */
const ROAD_SHARE = 0.8;
/** The camera drifts this much of the car's way across. */
export const CAMERA_FOLLOW = 0.25;
export const LOOK = { y: 0.8, z: -10 } as const;

export type Framing = {
  y: number;
  z: number;
  /** Metres from the screen's centre to its side, beside the car. */
  halfWidth: number;
};

/** Narrow screens (tablets) need the camera further back for the same road. */
export function framingFor(aspect: number): Framing {
  const tan = Math.tan((FOV * Math.PI) / 360) * Math.max(0.5, aspect);
  const want = ROAD_HALF / ROAD_SHARE;
  let dist = 9;
  let halfWidth = want;
  for (let i = 0; i < 12; i++) {
    const y = dist * 0.5;
    const z = dist * 0.866;
    // Depth of the car along the view direction.
    const dy = LOOK.y - y;
    const dz = LOOK.z - z;
    const depth = (-y * dy - z * dz) / Math.hypot(dy, dz);
    halfWidth = depth * tan;
    dist *= want / halfWidth;
  }
  return { y: dist * 0.5, z: dist * 0.866, halfWidth };
}

/** The car moves a little less than the finger, so small wobbles stay small. */
export const DRAG_GAIN = 0.8;

/** Metres across the road for a drag of `du` screen widths. */
export function dragToMetres(du: number, framing: Framing): number {
  return (du * 2 * framing.halfWidth * DRAG_GAIN) / (1 - CAMERA_FOLLOW);
}

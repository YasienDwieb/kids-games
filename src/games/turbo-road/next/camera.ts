/* Framing: the road seen from the side and above. The car stays near the edge
   it started from and everything ahead of it keeps one size, so a letter is as
   easy to read when it appears as when it is reached. Pure. */

export const FOV = 28;
/** How steeply the camera looks down (radians). */
const TILT = 0.88;
/** Metres of road along the screen: phones get the longer view. */
const VIEW_PHONE = 46;
const VIEW_TABLET = 40;
/** Metres shown behind the middle of the car. */
const VIEW_BEHIND = 8;
/** Looks past the road's middle, so the road sits below the race bar. */
export const LOOK_UP = 1.5;

export type Framing = {
  /** Camera height, distance to the side of the road, and distance ahead of the car. */
  height: number;
  aside: number;
  ahead: number;
  /** Metres of ground from the top of the screen to the bottom. */
  metresTall: number;
};

export function framingFor(aspect: number): Framing {
  const wide = Math.max(0.5, aspect);
  const metres = wide >= 1.6 ? VIEW_PHONE : VIEW_TABLET;
  const dist = metres / (2 * Math.tan((FOV * Math.PI) / 360) * wide);
  return {
    height: dist * Math.sin(TILT),
    aside: dist * Math.cos(TILT),
    ahead: metres / 2 - VIEW_BEHIND,
    metresTall: metres / wide / Math.sin(TILT),
  };
}

/** Metres of road visible ahead of the car. */
export const viewAhead = (f: Framing) => f.ahead * 2 + VIEW_BEHIND;

/** The car moves a little less than the finger, so small wobbles stay small. */
export const DRAG_GAIN = 0.8;

/** Metres across the road for a vertical drag of `dv` screen heights. */
export function dragToMetres(dv: number, framing: Framing): number {
  return dv * framing.metresTall * DRAG_GAIN;
}

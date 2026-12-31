/** Paved width. Three cars side by side still leave gaps wider than a car. */
export const ROAD_W = 14;
export const ROAD_HALF = ROAD_W / 2;
/** How far the car's centre can go: a little onto the grass, never lost. */
export const X_LIMIT = ROAD_HALF + 0.8;
/** Beyond this the wheels are on the grass. */
export const GRASS_X = ROAD_HALF - 0.4;
export const GRASS_FACTOR = 0.75;

export const CAR_LEN = 3.2;
export const CAR_W = 1.65;
/** Obstacle radii, a touch smaller than drawn so a near miss is a miss. */
export const OBSTACLE_R = { cone: 0.36, barrel: 0.5 } as const;
export const PICKUP_REACH_X = 1.7;
export const PICKUP_REACH_S = 2;

/* Speed grows only slightly with the level; new situations bring difficulty. */
/* Kept low enough that a letter is on screen for about 3 seconds. */
export const BASE_SPEED = 11;
export const SPEED_PER_LEVEL = 0.15;
export const MAX_SPEED = 14;
/** Clean drive time. Grows once the road has bends and hills to fill it. */
export const DRIVE_SECONDS = 50;

export const BOOST_FACTOR = 1.3;
export const BOOST_MS = 1800;
/** Cones are light: they tip over. */
export const KNOCK_FACTOR = 0.9;
export const TRUCK_SPEED_FACTOR = 0.45;

/** Steering spring (rad/s) and its sideways speed limit: about two seconds from edge to edge. */
export const STEER_OMEGA = 8;
export const MAX_SIDE_SPEED = 7.5;
/** Lifting the finger lets the car drift at most this much further (m). */
export const RELEASE_DRIFT = 1.5;
/** How fast a truck or barrel slides the car around itself (m/s). */
export const PUSH_SPEED = 7;

/* Cars weigh the same: a touch bounces both a little and moves neither off its line. */
export const BOUNCE_SPEED = 2.2;
export const BOUNCE_TAU = 0.15;
/** While two cars lean on each other, the one behind eases off to this share of its pace. */
export const YIELD_FACTOR = 0.85;
export const YIELD_MS = 500;
/** Barrels are heavy: they stay put and the car loses this much speed. */
export const THUD_FACTOR = 0.5;

/** Share of the pace lost per unit of steepness, and gained going down. */
export const SLOPE_DRAG = 0.5;
/** Above this height a car passes over cones, barrels and other cars. */
export const CLEARS = 0.9;

export const TAU_ACCEL = 0.5;
export const TAU_BRAKE = 0.18;
export const SHAKE_TAU = 0.25;

/** Rivals behind the child speed up by this much at most; rivals ahead wait up by more. */
export const RUBBER = 0.08;
export const RUBBER_AHEAD = 0.24;
/* A rival beside the child doesn't linger there: it goes through if it is this
   much faster, otherwise it drops back. */
export const PASS_IF_FASTER = 1.04;
export const PASS_SPEEDUP = 0.05;
export const DROP_BACK = 0.14;
export const CLEAR_OFF_GAP = 6;
/** With an obstacle dead ahead of the child, it gets out of the way at once by this much. */
export const MAKE_WAY = 0.35;
export const RUBBER_WINDOW = 25;

export const COUNTDOWN_MS = 2400;
export const RESUME_MS = 800;
export const BUMP_COOLDOWN_MS = 700;

/** Every obstacle row leaves at least this much clear road, outside truck lines. */
export const CLEAR_GAP = 4.6;
/** A truck's line stays clear until a car at 60% pace would have passed it. */
export const TRUCK_LINE_REACH = 4;
/** Width kept free of obstacles along a truck's line. */
export const TRUCK_LINE_W = 2.8;

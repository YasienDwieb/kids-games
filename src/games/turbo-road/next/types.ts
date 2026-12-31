/* Turbo Road, wide-road version (behind EXPO_PUBLIC_TURBO_NEXT). Distances are
   metres, speeds metres per second, times milliseconds. `x` is across the road
   (0 = centre, + = right), `s` is along it. */
import type { ThemeId } from '../types';

export type ObstacleKind = 'cone' | 'barrel';
export type PickupKind = 'coin' | 'boost';

export type Obstacle = { id: number; kind: ObstacleKind; s: number; x: number };
/** `up`: height above the road, for coins only a jumping car reaches. */
export type Pickup = { id: number; kind: PickupKind; s: number; x: number; up?: number };

export type Hill = { s: number; length: number; height: number };
/** A ramp to one side of the road; driving over it is a choice. */
export type Ramp = { s: number; x: number };
/** A narrow stretch over water. */
export type Bridge = { s: number; length: number };
export type Shape = { hills: Hill[]; ramps: Ramp[]; bridges: Bridge[] };
/** A slow truck going the same way, holding its line near one edge. */
export type TruckPlan = { s: number; x: number; speed: number };
export type RivalPlan = { x: number; pace: number; weave: number };

export type Track = {
  level: number;
  theme: ThemeId;
  length: number;
  baseSpeed: number;
  shape: Shape;
  obstacles: Obstacle[];
  pickups: Pickup[];
  trucks: TruckPlan[];
  rivals: RivalPlan[];
};

export type DrivePhase = 'countdown' | 'racing' | 'paused' | 'finished';
export type DriveEvent = 'go' | 'coin' | 'boost' | 'knock' | 'thud' | 'jump' | 'land' | 'truck' | 'bump' | 'finish';

/** The way around a barrel just hit: hold `x` until past `until`. */
export type Detour = { x: number; until: number };

/** An obstacle on the road. Once hit, a cone tips away for good; a barrel rocks but stays. */
export type LiveObstacle = Obstacle & { hitAt: number | null; dir: -1 | 1 };
export type LivePickup = Pickup & { taken: boolean };
/** `lift`: height above the road. `flightFrom`: the ramp's lip it took off from. */
export type Airborne = { lift: number; flightFrom: number | null };
export type Rival = { s: number; x: number; speed: number; plan: RivalPlan; yieldUntil: number; bounce: number; detour: Detour | null } & Airborne;
/** `touched` while it is steering the car around itself. */
export type Truck = TruckPlan & { touched: boolean; line: number };

export type DriveWorld = Airborne & {
  phase: DrivePhase;
  elapsed: number;
  countdownUntil: number;
  s: number;
  speed: number;
  x: number;
  vx: number;
  /** Where the finger asks the car to be. */
  targetX: number;
  /** Easing off behind a car it leaned on. */
  yieldUntil: number;
  /** Sideways speed left over from a bounce. */
  bounce: number;
  detour: Detour | null;
  boostUntil: number;
  bumpUntil: number;
  /** Camera shake, 1 → 0. */
  shake: number;
  onGrass: boolean;
  /** Sorted by `s`; everything before `firstObstacle` is behind every car. */
  obstacles: LiveObstacle[];
  firstObstacle: number;
  /** Sorted by `s`; everything before `firstPickup` is behind the car. */
  pickups: LivePickup[];
  firstPickup: number;
  rivals: Rival[];
  trucks: Truck[];
  coins: number;
  /** Obstacles hit plus truck bumps. */
  hits: number;
  boosts: number;
  place: 1 | 2 | 3;
};

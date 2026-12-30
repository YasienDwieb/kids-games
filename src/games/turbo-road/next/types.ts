/* Turbo Road, wide-road version (behind EXPO_PUBLIC_TURBO_NEXT). Distances are
   metres, speeds metres per second, times milliseconds. `x` is across the road
   (0 = centre, + = right), `s` is along it. */
import type { ThemeId } from '../types';

export type ObstacleKind = 'cone' | 'barrel';
export type PickupKind = 'coin' | 'boost';

export type Obstacle = { id: number; kind: ObstacleKind; s: number; x: number };
export type Pickup = { id: number; kind: PickupKind; s: number; x: number };
/** A slow truck going the same way, holding its line near one edge. */
export type TruckPlan = { s: number; x: number; speed: number };
export type RivalPlan = { x: number; pace: number; weave: number };

export type Track = {
  level: number;
  theme: ThemeId;
  length: number;
  baseSpeed: number;
  obstacles: Obstacle[];
  pickups: Pickup[];
  trucks: TruckPlan[];
  rivals: RivalPlan[];
};

export type DrivePhase = 'countdown' | 'racing' | 'paused' | 'finished';
export type DriveEvent = 'go' | 'coin' | 'boost' | 'knock' | 'thud' | 'truck' | 'bump' | 'finish';

/** The way around a barrel just hit: hold `x` until past `until`. */
export type Detour = { x: number; until: number };

/** An obstacle on the road. Once hit, a cone tips away for good; a barrel rocks but stays. */
export type LiveObstacle = Obstacle & { hitAt: number | null; dir: -1 | 1 };
export type LivePickup = Pickup & { taken: boolean };
export type Rival = { s: number; x: number; speed: number; plan: RivalPlan; yieldUntil: number; bounce: number; detour: Detour | null };
/** `touched` while it is steering the car around itself. */
export type Truck = TruckPlan & { touched: boolean };

export type DriveWorld = {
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

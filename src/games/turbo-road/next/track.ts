/* Track generation. Pure and seeded: same level, same track.
   Promise (checked in tests): every obstacle row leaves a CLEAR_GAP that no
   truck can be standing in, so there is always a way through. */
import { THEME_ORDER } from '../constants';
import {
  BASE_SPEED,
  CLEAR_GAP,
  DRIVE_SECONDS,
  MAX_SPEED,
  OBSTACLE_R,
  ROAD_HALF,
  SPEED_PER_LEVEL,
  TRUCK_LINE_REACH,
  TRUCK_LINE_W,
  TRUCK_SPEED_FACTOR,
} from './constants';
import { FLIGHT, RAMP_LEN, TAPER, flightAt } from './shape';
import type { ThemeId } from '../types';
import type { Obstacle, Pickup, Shape, Track, TruckPlan } from './types';

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const START_CLEAR = 45;
const FINISH_CLEAR = 35;

/** Truck lines a car could meet at `s`, allowing for a slow, bumpy drive. */
export function truckLinesAt(trucks: readonly TruckPlan[], s: number): number[] {
  return trucks.filter((t) => s > t.s - 10 && s < t.s * TRUCK_LINE_REACH).map((t) => t.x);
}

/** Where a clean drive catches the truck. */
const caughtAt = (t: TruckPlan) => t.s / (1 - TRUCK_SPEED_FACTOR);

type Feature = 'hill' | 'dune' | 'jump' | 'bridge';
/** What each world's road does, in random order. Later tours add one more. */
const FEATURES: Record<ThemeId, { first: Feature[]; more: Feature }> = {
  meadow: { first: ['hill', 'jump', 'hill'], more: 'bridge' },
  beach: { first: ['bridge', 'jump', 'bridge'], more: 'hill' },
  desert: { first: ['dune', 'dune', 'jump'], more: 'dune' },
  snow: { first: ['hill', 'bridge', 'jump'], more: 'jump' },
};

/** One feature in each equal part of the road, so they never touch. */
function shapeRoad(theme: ThemeId, level: number, length: number, openSide: number, trucks: readonly TruckPlan[], rand: () => number): Shape {
  const shape: Shape = { hills: [], ramps: [], bridges: [] };
  const { first, more } = FEATURES[theme];
  const list = level > THEME_ORDER.length ? [...first, more] : [...first];
  for (let i = list.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1));
    [list[i], list[k]] = [list[k], list[i]];
  }
  const from = 75;
  const part = (length - 60 - from) / list.length;
  list.forEach((kind, i) => {
    const at = (size: number) => from + part * i + rand() * (part - size);
    if (kind === 'hill') {
      const size = 62 + rand() * 10;
      shape.hills.push({ s: at(size), length: size, height: 4 + rand() });
    } else if (kind === 'dune') {
      // Two short, close crests.
      const s = at(76);
      for (const k of [0, 1]) shape.hills.push({ s: s + k * 38, length: 38, height: 2.6 + rand() * 0.6 });
    } else if (kind === 'jump') {
      // Away from the trucks' side.
      shape.ramps.push({ s: at(50) + 14, x: openSide * (0.5 + rand() * 3) });
    } else {
      // Passing a truck needs the whole road, so none is caught up with on a bridge.
      let s = 0;
      for (let tries = 0; tries < 30; tries++) {
        s = at(28 + 2 * TAPER) + TAPER;
        if (!trucks.some((t) => caughtAt(t) > s - 45 && caughtAt(t) < s + 28 + 45)) break;
      }
      shape.bridges.push({ s, length: 28 });
    }
  });
  return shape;
}

/** Cones, barrels and boosts keep off bridges, ramps and landings. */
function keepClear({ ramps, bridges }: Shape, s: number): boolean {
  return (
    ramps.some((r) => s > r.s - 16 && s < r.s + RAMP_LEN + FLIGHT + 10) ||
    bridges.some((b) => s > b.s - TAPER - 4 && s < b.s + b.length + TAPER)
  );
}

export function generateTrack(level: number): Track {
  const rand = mulberry32(level * 7919);
  const baseSpeed = Math.min(BASE_SPEED + SPEED_PER_LEVEL * (level - 1), MAX_SPEED);
  const length = Math.round(baseSpeed * DRIVE_SECONDS);
  const end = length - FINISH_CLEAR;

  // Slow trucks from level 2, always on the same side so the other stays open.
  const truckSide = rand() < 0.5 ? -1 : 1;
  const trucks: TruckPlan[] = Array.from({ length: level < 2 ? 0 : level < 6 ? 1 : 2 }, (_, i) => ({
    s: length * (0.15 + i * 0.22),
    x: truckSide * (ROAD_HALF - 2),
    speed: baseSpeed * TRUCK_SPEED_FACTOR,
  }));

  const theme = THEME_ORDER[(level - 1) % THEME_ORDER.length];
  const shape = shapeRoad(theme, level, length, -truckSide, trucks, mulberry32(level * 104729));

  const obstacles: Obstacle[] = [];
  const pickups: Pickup[] = [];
  let id = 1;
  let gapX = 0;
  let rowsToBoost = 4;
  const maxPerRow = Math.min(2 + Math.floor(level / 3), 5);
  const rowEvery = Math.max(26, 32 - level * 0.4);

  for (let s = START_CLEAR; s < end; s += rowEvery + rand() * 6) {
    const lines = truckLinesAt(trucks, s);
    const nearLine = (x: number, room: number) => lines.some((l) => Math.abs(l - x) < TRUCK_LINE_W / 2 + room);
    // Pick the way through first, clear of any truck, then put obstacles around it.
    const options: number[] = [];
    for (let x = -ROAD_HALF + CLEAR_GAP / 2; x <= ROAD_HALF - CLEAR_GAP / 2; x += 0.6) {
      if (!nearLine(x, CLEAR_GAP / 2 - 0.4)) options.push(x);
    }
    const lastGap = gapX;
    gapX = options[Math.floor(rand() * options.length)];
    // Passing a truck is its own moment: no obstacles to squeeze past just before it.
    const passing = trucks.some((t) => s > caughtAt(t) - 45 && s < caughtAt(t) + 15);
    const clear = keepClear(shape, s);
    const want = passing || clear ? 0 : 1 + Math.floor(rand() * maxPerRow);
    const placed: number[] = [];
    for (let tries = 0; placed.length < want && tries < 24; tries++) {
      const x = -ROAD_HALF + 0.8 + rand() * (ROAD_HALF * 2 - 1.6);
      const kind = rand() < 0.6 ? 'cone' : 'barrel';
      if (Math.abs(x - gapX) < CLEAR_GAP / 2 + OBSTACLE_R[kind]) continue;
      if (nearLine(x, 0.4) || placed.some((p) => Math.abs(p - x) < 1.5)) continue;
      placed.push(x);
      obstacles.push({ id: id++, kind, s, x });
    }
    // Coins lead from the last way through to this one, so the line reads ahead.
    const coins = rand() < 0.7;
    if (s > START_CLEAR && coins && !clear && !keepClear(shape, s - rowEvery)) {
      for (let k = 1; k <= 4; k++) {
        const t = k / 5;
        pickups.push({ id: id++, kind: 'coin', s: s - rowEvery * (1 - t), x: lastGap + (gapX - lastGap) * t });
      }
    }
    // Boosts are how the child catches up, so they come at a steady beat.
    rowsToBoost -= 1;
    if (rowsToBoost <= 0 && s + 14 < end && !keepClear(shape, s + 10)) {
      pickups.push({ id: id++, kind: 'boost', s: s + 10, x: gapX });
      rowsToBoost = 5 + Math.floor(rand() * 3);
    }
  }

  for (const r of shape.ramps) {
    const lip = r.s + RAMP_LEN;
    for (const d of [0.2, 0.4, 0.6, 0.8]) {
      pickups.push({ id: id++, kind: 'coin', s: lip + FLIGHT * d, x: r.x, up: flightAt(FLIGHT * d) });
    }
    // Something funny to fly over.
    for (const side of [-1, 1]) obstacles.push({ id: id++, kind: 'cone', s: lip + FLIGHT / 2, x: r.x + side });
  }
  for (const b of shape.bridges) {
    for (let k = 0; k < 4; k++) pickups.push({ id: id++, kind: 'coin', s: b.s + 5 + k * 6, x: (k % 2 ? -1 : 1) * 1.2 });
  }

  return {
    level,
    theme,
    length,
    baseSpeed,
    shape,
    obstacles: obstacles.sort((a, b) => a.s - b.s),
    pickups: pickups.sort((a, b) => a.s - b.s),
    trucks,
    rivals: [
      { x: -3.5, pace: 0.96 + rand() * 0.02, weave: 0.6 },
      { x: 3.5, pace: 0.99 + rand() * 0.02, weave: 2 },
    ],
  };
}

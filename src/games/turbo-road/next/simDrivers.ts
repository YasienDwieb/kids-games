/* Simulated drivers for the wide road's tests. Not used by the app. */
import { CAR_LEN, CAR_W, COUNTDOWN_MS, OBSTACLE_R } from './constants';
import { createDrive, steerTo, stepDrive } from './engine';
import { generateTrack } from './track';
import type { DriveEvent, DriveWorld } from './types';

// Local copies: looking up the global every frame is slow, above all under jest.
const { abs, max, min, sin } = Math;

export const FRAME = 1000 / 60;
export const LEVELS = Array.from({ length: 100 }, (_, i) => i + 1);

/** Swings from side to side without looking. */
export const weaving = (w: DriveWorld) => sin(w.elapsed / 900) * 5;

/** Looks 1.6 s ahead and heads for the nearest clear spot, as the design doc's careful driver does. */
export function careful(w: DriveWorld): number {
  const speed = max(w.speed, 8);
  const row = w.obstacles.filter((o) => o.hitAt === null && o.s > w.s - 2.2 && o.s < w.s + speed * 1.6);
  const near = row.length ? min(...row.map((o) => o.s)) : 0;
  const blocks = [
    ...row.filter((o) => o.s < near + 5).map((o) => ({ x: o.x, r: CAR_W / 2 + OBSTACLE_R[o.kind] + 0.25 })),
    ...w.trucks.filter((t) => t.s > w.s - CAR_LEN - 1 && t.s < w.s + CAR_LEN + (speed - t.speed) * 1.6).map((t) => ({ x: t.x, r: CAR_W + 0.3 })),
  ];
  const beside = w.rivals.filter((r) => abs(r.s - w.s) < CAR_LEN);
  let best = w.x;
  let cost = Infinity;
  for (let x = -6; x <= 6; x += 0.25) {
    if (blocks.some((b) => abs(b.x - x) < b.r)) continue;
    // Cars are solid: don't steer into or through one alongside. Staying beside it is fine.
    if (beside.some((r) => (r.x - w.x) * (x - w.x) > 0 && abs(x - w.x) > abs(r.x - w.x) - CAR_W)) continue;
    // Never cut across something there is no time to clear (0.6 s away or less).
    if (row.some((o) => o.s < w.s + speed * 0.6 && (o.x - w.x) * (o.x - x) < 0)) continue;
    if (abs(x - w.x) < cost) {
      cost = abs(x - w.x);
      best = x;
    }
  }
  return best;
}

export function drive(level: number, driver: (w: DriveWorld) => number) {
  const track = generateTrack(level);
  const w = createDrive(track);
  const events: DriveEvent[] = [];
  let ms = 0;
  while (w.phase !== 'finished' && ms < 200_000) {
    steerTo(w, driver(w));
    events.push(...stepDrive(w, track, FRAME));
    ms += FRAME;
  }
  return { w, events, seconds: (ms - COUNTDOWN_MS) / 1000 };
}

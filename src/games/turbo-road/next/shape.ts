/* The road's shape: hills, jump ramps and bridges, as pure functions of `s`.
   Everything is measured in distance, not time, so the coins above a ramp sit
   exactly on the car's path whatever its speed. */
import { ROAD_HALF, X_LIMIT } from './constants';
import type { Shape, Track } from './types';

const { PI, abs, max, min, sin } = Math;

export const FLAT: Shape = { hills: [], ramps: [], bridges: [] };

export const RAMP_LEN = 5;
export const RAMP_HALF = 2.6;
export const RAMP_H = 1.2;
/** Distance flown from the ramp's lip to landing. */
export const FLIGHT = 17;
const JUMP_H = 2.2;

export const BRIDGE_HALF = 5;
/** The road narrows and widens over this distance, before and after the water. */
export const TAPER = 14;
/** Keeps the wheels inside the rails. */
const RAIL_ROOM = 0.95;

/** Height of the road's surface. */
export function heightAt(shape: Shape, s: number): number {
  let y = 0;
  for (let i = 0; i < shape.hills.length; i++) {
    const h = shape.hills[i];
    if (s <= h.s || s >= h.s + h.length) continue;
    const up = sin((PI * (s - h.s)) / h.length);
    y += h.height * up * up;
  }
  return y;
}

/** Steepness: positive going up. */
export function slopeAt(shape: Shape, s: number): number {
  let k = 0;
  for (let i = 0; i < shape.hills.length; i++) {
    const h = shape.hills[i];
    if (s > h.s && s < h.s + h.length) k += ((h.height * PI) / h.length) * sin((2 * PI * (s - h.s)) / h.length);
  }
  return k;
}

/** 0 on the open road, 1 on a bridge, in between where it narrows. */
export function narrowAt(shape: Shape, s: number): number {
  let k = 0;
  for (let i = 0; i < shape.bridges.length; i++) {
    const b = shape.bridges[i];
    const outside = max(b.s - s, s - (b.s + b.length), 0);
    k = max(k, 1 - min(1, outside / TAPER));
  }
  return k;
}

export const halfWidthAt = (shape: Shape, s: number) => ROAD_HALF - (ROAD_HALF - BRIDGE_HALF) * narrowAt(shape, s);

/** How far from the middle a car's centre can be. */
export const limitAt = (shape: Shape, s: number) => X_LIMIT - (X_LIMIT - (BRIDGE_HALF - RAIL_ROOM)) * narrowAt(shape, s);

/** Height above the road, `d` metres after leaving a ramp. */
export function flightAt(d: number): number {
  const t = d / FLIGHT;
  return t <= 0 || t >= 1 ? 0 : RAMP_H * (1 - t) + 4 * JUMP_H * t * (1 - t);
}

/** The ramp under a car, if any. */
export function rampUnder(track: Track, s: number, x: number) {
  for (let i = 0; i < track.shape.ramps.length; i++) {
    const r = track.shape.ramps[i];
    if (s >= r.s && s < r.s + RAMP_LEN && abs(x - r.x) < RAMP_HALF + 0.2) return r;
  }
  return null;
}

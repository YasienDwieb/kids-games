/* Hills, ramps and bridges. */
import { CAR_W, COUNTDOWN_MS, X_LIMIT } from '../constants';
import { createDrive, steerTo, stepDrive } from '../engine';
import { BRIDGE_HALF, FLAT, FLIGHT, RAMP_LEN, flightAt, halfWidthAt, heightAt } from '../shape';
import { careful, drive, FRAME, LEVELS } from '../simDrivers';
import { generateTrack } from '../track';
import type { DriveEvent, Shape, Track } from '../types';

const track = (shape: Partial<Shape>, over: Partial<Track> = {}): Track => ({
  level: 1, theme: 'meadow', length: 2000, baseSpeed: 11, obstacles: [], pickups: [], trucks: [], rivals: [],
  shape: { ...FLAT, ...shape }, ...over,
});

function run(t: Track, to: number, x = 0) {
  const w = createDrive(t);
  stepDrive(w, t, COUNTDOWN_MS + FRAME);
  w.x = x;
  steerTo(w, x);
  const events: DriveEvent[] = [];
  let highest = 0;
  let widest = 0;
  while (w.s < to) {
    events.push(...stepDrive(w, t, FRAME));
    highest = Math.max(highest, w.lift);
    if (w.s > 100 && w.s < 128) widest = Math.max(widest, Math.abs(w.x));
  }
  return { w, events, highest, widest };
}

it('a ramp throws the car over cones, through its coins, and back onto the road', () => {
  const lip = 60 + RAMP_LEN;
  const coins = [0.2, 0.4, 0.6, 0.8].map((d, id) => ({ id, kind: 'coin' as const, s: lip + FLIGHT * d, x: 0, up: flightAt(FLIGHT * d) }));
  // The same path at any speed, boosted or slow.
  for (const baseSpeed of [8, 11, 19]) {
    const t = track({ ramps: [{ s: 60, x: 0 }] }, { baseSpeed, pickups: coins, obstacles: [{ id: 9, kind: 'barrel', s: lip + FLIGHT / 2, x: 0 }] });
    const { w, events, highest } = run(t, 100);
    expect(events.filter((e) => e === 'jump' || e === 'land')).toEqual(['jump', 'land']);
    expect(highest).toBeGreaterThan(2);
    expect(w.hits).toBe(0);
    expect(w.coins).toBe(4);
    expect(w.lift).toBe(0);
  }
});

it('driving past a ramp stays on the ground', () => {
  const { events, highest } = run(track({ ramps: [{ s: 60, x: 3 }] }), 100, -3);
  expect(events).not.toContain('jump');
  expect(highest).toBe(0);
});

it('a bridge keeps the car between its rails without slowing it', () => {
  const t = track({ bridges: [{ s: 100, length: 28 }] });
  const { w, widest } = run(t, 128, X_LIMIT);
  expect(widest + CAR_W / 2).toBeLessThanOrEqual(BRIDGE_HALF);
  expect(w.speed).toBeGreaterThan(t.baseSpeed * 0.95);
});

it('hills slow the climb a little and give it back on the way down', () => {
  const t = track({ hills: [{ s: 60, length: 70, height: 4.5 }] });
  expect(run(t, 78).w.speed).toBeLessThan(t.baseSpeed * 0.95);
  expect(run(t, 78).w.speed).toBeGreaterThan(t.baseSpeed * 0.85);
  expect(run(t, 115).w.speed).toBeGreaterThan(t.baseSpeed * 1.03);
});

it('gives every level a jump, and keeps features and the finish apart', () => {
  for (const level of LEVELS) {
    const t = generateTrack(level);
    expect(t.shape.ramps.length).toBeGreaterThan(0);
    for (const r of t.shape.ramps) {
      expect(r.s + RAMP_LEN + FLIGHT).toBeLessThan(t.length - 30);
      expect(heightAt(t.shape, r.s) + heightAt(t.shape, r.s + RAMP_LEN + FLIGHT)).toBe(0);
      expect(halfWidthAt(t.shape, r.s + RAMP_LEN + FLIGHT)).toBe(7);
    }
    for (const o of t.obstacles) expect(halfWidthAt(t.shape, o.s)).toBe(7);
  }
});

it('a careful driver never leaves the bridge or gets stuck on one', () => {
  for (const level of [2, 4, 6, 8, 10]) expect(drive(level, careful).seconds).toBeLessThan(70);
});

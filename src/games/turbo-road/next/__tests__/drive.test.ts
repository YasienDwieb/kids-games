/* The wide road's track and contact rules. */
import { CAR_LEN, CAR_W, CLEAR_GAP, COUNTDOWN_MS, OBSTACLE_R, ROAD_HALF, TRUCK_LINE_W, X_LIMIT } from '../constants';
import { createDrive, pauseDrive, releaseWheel, resumeDrive, steerBy, steerTo, stepDrive } from '../engine';
import { FLAT } from '../shape';
import { generateTrack, truckLinesAt } from '../track';
import { FRAME, LEVELS } from '../simDrivers';
import type { DriveEvent, DriveWorld, Track } from '../types';


const emptyTrack = (over: Partial<Track> = {}): Track => ({
  level: 1, theme: 'meadow', length: 2000, baseSpeed: 14, obstacles: [], pickups: [], trucks: [], rivals: [], shape: FLAT, ...over,
});

function racing(track: Track): DriveWorld {
  const w = createDrive(track);
  stepDrive(w, track, COUNTDOWN_MS + FRAME);
  expect(w.phase).toBe('racing');
  return w;
}

describe('track', () => {
  it('always leaves a clear way through that no truck can fill', () => {
    for (const level of LEVELS) {
      const t = generateTrack(level);
      for (const s of new Set(t.obstacles.map((o) => o.s))) {
        const walls = t.obstacles.filter((o) => o.s === s).map((o) => [o.x - OBSTACLE_R[o.kind], o.x + OBSTACLE_R[o.kind]]);
        for (const x of truckLinesAt(t.trucks, s)) walls.push([x - CAR_W / 2, x + CAR_W / 2]);
        walls.sort((a, b) => a[0] - b[0]);
        let from = -ROAD_HALF;
        let widest = 0;
        for (const [a, b] of walls) {
          widest = Math.max(widest, a - from);
          from = Math.max(from, b);
        }
        widest = Math.max(widest, ROAD_HALF - from);
        expect(widest).toBeGreaterThanOrEqual(CLEAR_GAP - 0.5);
      }
    }
  });

  it('gives every level at least two boosts', () => {
    for (const level of LEVELS) {
      expect(generateTrack(level).pickups.filter((p) => p.kind === 'boost').length).toBeGreaterThanOrEqual(2);
    }
  });

  it('is the same every time for a level', () => {
    expect(generateTrack(7)).toEqual(generateTrack(7));
    expect(TRUCK_LINE_W).toBeGreaterThan(CAR_W);
  });
});

describe('contact', () => {
  const alongside = (rivalX: number, ahead: number) => {
    const track = emptyTrack({ rivals: [{ x: rivalX, pace: 1, weave: 0 }] });
    const w = racing(track);
    stepDrive(w, track, 2000);
    w.rivals[0].s = w.s + ahead;
    w.rivals[0].x = rivalX;
    w.x = rivalX - CAR_W - 0.5;
    w.vx = 0;
    return { track, w };
  };

  it('leaning on a rival does not shove it off its line', () => {
    const { track, w } = alongside(3, -0.5);
    steerTo(w, X_LIMIT);
    let furthest = 0;
    for (let t = 0; t < 1500; t += FRAME) {
      stepDrive(w, track, FRAME);
      if (Math.abs(w.s - w.rivals[0].s) < CAR_LEN) furthest = Math.max(furthest, w.rivals[0].x);
    }
    expect(furthest).toBeLessThan(3 + CAR_W / 2);
  });

  it('two cars side by side always come apart, so the way opens', () => {
    for (const ahead of [-2, -0.5, 0.5, 2]) {
      const { track, w } = alongside(3, ahead);
      steerTo(w, 3);
      stepDrive(w, track, 4000);
      expect(Math.abs(w.x - 3)).toBeLessThan(0.5);
    }
  });

  it('catching a rival eases to its speed and leaves the way out open', () => {
    const track = emptyTrack({ rivals: [{ x: 0, pace: 0.6, weave: 0 }] });
    const w = racing(track);
    w.s = 100;
    w.speed = 14;
    const r = w.rivals[0];
    r.s = 100 + CAR_LEN - 0.1;
    r.speed = 8;
    r.x = 0;
    w.x = 0;
    w.vx = 0;
    stepDrive(w, track, FRAME);
    expect(w.speed).toBeLessThanOrEqual(r.speed + 0.01);
    steerTo(w, 4);
    stepDrive(w, track, 700);
    expect(w.x).toBeGreaterThan(3.5);
  });

  it('a truck passes the car along in under a second, even with the finger held on it', () => {
    const track = emptyTrack({ trucks: [{ s: 60, x: 5, speed: 6.3 }] });
    const w = racing(track);
    let slow = 0;
    for (let t = 0; t < 15_000; t += FRAME) {
      if (w.trucks[0].s > w.s) steerTo(w, 5);
      const before = w.speed;
      stepDrive(w, track, FRAME);
      if (w.hits > 0 && before < track.baseSpeed * 0.75) slow += FRAME;
    }
    expect(w.hits).toBeGreaterThan(0);
    expect(slow).toBeLessThan(1000);
    expect(w.s).toBeGreaterThan(w.trucks[0].s);
  });

  it('a cone flies off once and costs about a tenth of the speed', () => {
    const track = emptyTrack({ obstacles: [{ id: 1, kind: 'cone', s: 60, x: 0 }] });
    const w = racing(track);
    let lowest = Infinity;
    const events: DriveEvent[] = [];
    while (w.s < 90) {
      events.push(...stepDrive(w, track, FRAME));
      if (w.hits) lowest = Math.min(lowest, w.speed);
    }
    expect(events.filter((e) => e === 'knock')).toHaveLength(1);
    expect(lowest).toBeGreaterThan(track.baseSpeed * 0.87);
  });

  it('a barrel stays put, slows the car once, and guides it around', () => {
    // Alone, and beside another barrel with no room between them.
    for (const xs of [[0], [0, 1.6], [-1.6, 0, 1.6], [6.2]]) {
      const track = emptyTrack({ obstacles: xs.map((x, id) => ({ id, kind: 'barrel' as const, s: 60, x })) });
      const w = racing(track);
      steerTo(w, xs[0]);
      let ms = 0;
      while (w.s < 70 && ms < 10_000) {
        stepDrive(w, track, FRAME);
        ms += FRAME;
        for (const o of w.obstacles) {
          const through = Math.abs(o.s - w.s) < CAR_LEN / 2 && Math.abs(o.x - w.x) < CAR_W / 2;
          expect(through).toBe(false);
        }
      }
      expect(w.hits).toBe(1);
      expect(ms).toBeLessThan(6500);
      expect(w.obstacles.map((o) => o.x)).toEqual(xs);
    }
  });

  it('grass slows the car but never stops it', () => {
    const track = emptyTrack();
    const w = racing(track);
    steerTo(w, 99);
    stepDrive(w, track, 3000);
    expect(w.x).toBeLessThanOrEqual(X_LIMIT);
    expect(w.speed).toBeGreaterThan(track.baseSpeed * 0.7);
    expect(w.speed).toBeLessThan(track.baseSpeed * 0.8);
  });
});

describe('steering', () => {
  it('takes about two seconds to cross the road, however fast the swipe', () => {
    const track = emptyTrack();
    const w = racing(track);
    w.x = -X_LIMIT;
    steerBy(w, 99);
    stepDrive(w, track, 1000);
    expect(w.x).toBeLessThan(0);
    stepDrive(w, track, 1600);
    expect(w.x).toBeGreaterThan(X_LIMIT - 0.5);
  });

  it('settles close by when the finger lifts', () => {
    const track = emptyTrack();
    const w = racing(track);
    steerBy(w, 6);
    stepDrive(w, track, 300);
    const { x } = w;
    releaseWheel(w);
    stepDrive(w, track, 2000);
    expect(w.x - x).toBeLessThan(2);
  });
});

it('pauses, and resumes through a short countdown', () => {
  const track = emptyTrack();
  const w = racing(track);
  pauseDrive(w);
  const { s } = w;
  stepDrive(w, track, 1000);
  expect(w.s).toBe(s);
  resumeDrive(w);
  expect(w.phase).toBe('countdown');
  expect(stepDrive(w, track, 1000)).toContain('go');
});

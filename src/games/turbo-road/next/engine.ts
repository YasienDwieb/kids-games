/* The drive, frame by frame. Pure: no React, no react-native.

   Contact rules: things have weight, but nothing traps the car. Cones tip
   over; barrels and trucks stay put and guide the car around; cars bounce off
   each other as equals, and the one behind eases off to open the way. */
import {
  BOOST_FACTOR,
  BOOST_MS,
  BOUNCE_SPEED,
  BOUNCE_TAU,
  BUMP_COOLDOWN_MS,
  CAR_LEN,
  CAR_W,
  CLEARS,
  CLEAR_OFF_GAP,
  COUNTDOWN_MS,
  DROP_BACK,
  GRASS_FACTOR,
  GRASS_X,
  KNOCK_FACTOR,
  MAKE_WAY,
  MAX_SIDE_SPEED,
  OBSTACLE_R,
  PASS_IF_FASTER,
  PASS_SPEEDUP,
  PICKUP_REACH_S,
  PICKUP_REACH_X,
  PUSH_SPEED,
  RELEASE_DRIFT,
  RESUME_MS,
  ROAD_HALF,
  RUBBER,
  RUBBER_AHEAD,
  RUBBER_WINDOW,
  SHAKE_TAU,
  SLOPE_DRAG,
  STEER_OMEGA,
  TAU_ACCEL,
  TAU_BRAKE,
  THUD_FACTOR,
  X_LIMIT,
  YIELD_FACTOR,
  YIELD_MS,
} from './constants';
import { RAMP_H, RAMP_LEN, flightAt, FLIGHT, limitAt, narrowAt, rampUnder, slopeAt } from './shape';
import type { Airborne, Detour, DriveEvent, DriveWorld, LiveObstacle, Rival, Track } from './types';

// Local copies: looking up the global every frame is slow, above all under jest.
const { abs, exp, max, min, sign, sin } = Math;

const clamp = (v: number, lo: number, hi: number) => min(hi, max(lo, v));
const ease = (dt: number, tau: number) => 1 - exp(-dt / tau);
/** Longest slice simulated at once, so nothing tunnels on a slow frame. */
const SLICE = 1 / 60;

export function createDrive(track: Track): DriveWorld {
  return {
    phase: 'countdown',
    elapsed: 0,
    countdownUntil: COUNTDOWN_MS,
    s: 0,
    speed: 0,
    x: 0,
    vx: 0,
    targetX: 0,
    yieldUntil: 0,
    bounce: 0,
    detour: null,
    lift: 0,
    flightFrom: null,
    boostUntil: 0,
    bumpUntil: 0,
    shake: 0,
    onGrass: false,
    firstObstacle: 0,
    firstPickup: 0,
    obstacles: track.obstacles.map((o) => ({ ...o, hitAt: null, dir: 1 })),
    pickups: track.pickups.map((p) => ({ ...p, taken: false })),
    rivals: track.rivals.map((plan) => ({ s: 0, x: plan.x, speed: 0, plan, yieldUntil: 0, bounce: 0, detour: null, lift: 0, flightFrom: null })),
    trucks: track.trucks.map((t) => ({ ...t, touched: false, line: t.x })),
    coins: 0,
    hits: 0,
    boosts: 0,
    place: 1,
  };
}

export function steerTo(w: DriveWorld, x: number): void {
  if (w.phase !== 'finished' && Number.isFinite(x)) w.targetX = clamp(x, -X_LIMIT, X_LIMIT);
}

/** The finger moved: shift where the car is heading by `dx` metres. */
export function steerBy(w: DriveWorld, dx: number): void {
  steerTo(w, w.targetX + dx);
}

/** The finger lifted: settle close by instead of finishing a long slide. */
export function releaseWheel(w: DriveWorld): void {
  steerTo(w, clamp(w.targetX, w.x - RELEASE_DRIFT, w.x + RELEASE_DRIFT));
}

export function pauseDrive(w: DriveWorld): void {
  if (w.phase === 'racing') w.phase = 'paused';
}

export function resumeDrive(w: DriveWorld): void {
  if (w.phase !== 'paused') return;
  w.phase = 'countdown';
  w.countdownUntil = w.elapsed + RESUME_MS;
}

export function stepDrive(w: DriveWorld, track: Track, dtMs: number): DriveEvent[] {
  const events: DriveEvent[] = [];
  let left = dtMs / 1000;
  while (left > 1e-6 && w.phase !== 'paused' && w.phase !== 'finished') {
    const dt = min(left, SLICE);
    left -= dt;
    slice(w, track, dt, events);
  }
  return events;
}

function slice(w: DriveWorld, track: Track, dt: number, events: DriveEvent[]): void {
  w.elapsed += dt * 1000;
  w.shake *= exp(-dt / SHAKE_TAU);
  steer(w, track, dt);

  if (w.phase === 'countdown') {
    if (w.elapsed >= w.countdownUntil) {
      w.phase = 'racing';
      events.push('go');
    }
    return;
  }

  w.onGrass = abs(w.x) > GRASS_X && w.lift < CLEARS && narrowAt(track.shape, w.s) === 0;
  const boosted = w.elapsed < w.boostUntil;
  const yielding = w.elapsed < w.yieldUntil;
  const target = track.baseSpeed * (yielding ? YIELD_FACTOR : 1) * (boosted ? BOOST_FACTOR : 1) * (w.onGrass ? GRASS_FACTOR : 1) * hillFactor(track, w.s);
  w.speed += (target - w.speed) * ease(dt, target < w.speed ? TAU_BRAKE : TAU_ACCEL);
  w.s += w.speed * dt;

  const flying = w.flightFrom !== null;
  ride(track, w, dt);
  if (!flying && w.flightFrom !== null) events.push('jump');
  if (flying && w.flightFrom === null) {
    w.shake = max(w.shake, 0.25);
    events.push('land');
  }

  for (const truck of w.trucks) {
    truck.s += truck.speed * dt;
    const limit = limitAt(track.shape, truck.s);
    truck.x = clamp(truck.line, -limit, limit);
  }
  for (const rival of w.rivals) driveRival(w, rival, track, dt);
  keepRivalsApart(w, dt);

  touchRivals(w, track, dt, events);
  touchTrucks(w, dt, events);
  touchObstacles(w, events);
  collect(w, events);

  w.place = min(3, 1 + w.rivals.filter((r) => r.s > w.s).length) as 1 | 2 | 3;
  if (w.s >= track.length) {
    w.s = track.length;
    w.phase = 'finished';
    events.push('finish');
  }
}

/** Furthest out a rival's line goes. */
const EDGE = ROAD_HALF - CAR_W / 2;
const edgeAt = (track: Track, s: number) => min(EDGE, limitAt(track.shape, s));

const hillFactor = (track: Track, s: number) => 1 - slopeAt(track.shape, s) * SLOPE_DRAG;

/** Up a ramp, through the air, and back down. */
function ride(track: Track, car: Airborne & { s: number; x: number }, dt: number): void {
  if (car.flightFrom !== null) {
    car.lift = flightAt(car.s - car.flightFrom);
    if (car.s - car.flightFrom >= FLIGHT) car.flightFrom = null;
    return;
  }
  const ramp = rampUnder(track, car.s, car.x);
  if (!ramp) {
    // Just over the lip: take off. Slipped off the side: settle down.
    const left = rampUnder(track, car.s - 1, car.x);
    if (left && car.lift > RAMP_H / 2) car.flightFrom = left.s + RAMP_LEN;
    else car.lift = max(0, car.lift - 8 * dt);
    return;
  }
  // Joining a ramp from its side climbs quickly instead of popping up.
  car.lift = min((RAMP_H * (car.s - ramp.s)) / RAMP_LEN, car.lift + 8 * dt);
}

/** One car well above the other: they pass without touching. */
const apart = (a: Airborne, b: Airborne) => abs(a.lift - b.lift) > CLEARS;

/** The side of a truck with more road. */
const openSide = (x: number) => (x > 0 ? -1 : 1);

/** Critically damped follow of the finger, with a limit on sideways speed. */
function steer(w: DriveWorld, track: Track, dt: number): void {
  // Drift in early, so a bridge's rail is never a surprise.
  const soon = limitAt(track.shape, w.s + 6);
  let want = clamp(w.targetX, -soon, soon);
  for (let i = 0; i < w.trucks.length; i++) {
    const t = w.trucks[i];
    if (!t.touched) continue;
    // Bumped a truck with the finger still resting on it: go around, then
    // hand the wheel straight back.
    if (t.s < w.s - CAR_LEN) t.touched = false;
    else if (abs(t.x - want) < CAR_W + 0.3) want = t.x + openSide(t.x) * (CAR_W + 0.3);
  }
  if (w.detour && w.s > w.detour.until) w.detour = null;
  if (w.detour) want = w.detour.x;
  w.vx += (STEER_OMEGA * STEER_OMEGA * (want - w.x) - 2 * STEER_OMEGA * w.vx) * dt;
  w.vx = clamp(w.vx, -MAX_SIDE_SPEED, MAX_SIDE_SPEED);
  w.bounce *= exp(-dt / BOUNCE_TAU);
  const limit = limitAt(track.shape, w.s);
  w.x = clamp(w.x + (w.vx + w.bounce) * dt, -limit, limit);
}

/** Rivals hold their own line, weave a little, and go around what's ahead. */
function driveRival(w: DriveWorld, r: Rival, track: Track, dt: number): void {
  const band = 1 - clamp((r.s - w.s) / RUBBER_WINDOW, -1, 1) * (r.s > w.s ? RUBBER_AHEAD : RUBBER);
  const yielding = w.elapsed < r.yieldUntil;
  const lead = r.s - w.s;
  const pace = track.baseSpeed * r.plan.pace * band;
  // Beside the child: go through if ahead or faster, otherwise drop back.
  const through = lead >= 0 || pace > w.speed * PASS_IF_FASTER;
  // Something is dead ahead of the child: leave them the space to dodge it.
  const makeWay = abs(lead) < CLEAR_OFF_GAP && obstacleAhead(w);
  let clearOff = 1;
  if (makeWay) clearOff = lead >= 0 ? 1 + MAKE_WAY : 1 - MAKE_WAY;
  else if (abs(lead) < CLEAR_OFF_GAP) clearOff = through ? 1 + PASS_SPEEDUP : 1 - DROP_BACK;
  const want = pace * clearOff * (yielding ? YIELD_FACTOR : 1) * hillFactor(track, r.s);
  r.speed += (want - r.speed) * ease(dt, want < r.speed ? TAU_BRAKE : TAU_ACCEL);
  r.s += r.speed * dt;
  ride(track, r, dt);

  const look = r.s + r.speed * 1.6;
  const blocks: { x: number; room: number }[] = [];
  for (let i = w.firstObstacle; i < w.obstacles.length && w.obstacles[i].s < look; i++) {
    const o = w.obstacles[i];
    if ((o.hitAt === null || o.kind === 'barrel') && o.s > r.s - 2) blocks.push({ x: o.x, room: CAR_W / 2 + OBSTACLE_R[o.kind] + 0.3 });
  }
  for (const t of w.trucks) if (t.s > r.s - CAR_LEN && t.s < look) blocks.push({ x: t.x, room: CAR_W + 0.4 });
  // Go around the child from behind, but hold its line once alongside.
  const gap = abs(lead);
  const alongside = gap < CAR_LEN;
  if (makeWay) blocks.push({ x: w.x, room: CAR_W + 1.8 });
  else if (gap < 9 && !alongside) blocks.push({ x: w.x, room: CAR_W + 0.7 });

  const line = r.plan.x + sin(r.s / 22 + r.plan.x) * r.plan.weave;
  if (r.detour && r.s > r.detour.until) r.detour = null;
  let goal = r.detour ? r.detour.x : freeSpot(line, r.x, blocks, edgeAt(track, look));
  // Near the child it never cuts in, unless it has a barrel to get around.
  const near = gap < CAR_LEN + 1.5;
  if (near && !r.detour && abs(goal - w.x) < CAR_W + 0.7 && abs(goal - w.x) < abs(r.x - w.x)) goal = r.x;
  r.bounce *= exp(-dt / BOUNCE_TAU);
  r.x = clamp(r.x + clamp(goal - r.x, -4.5 * dt, 4.5 * dt) + r.bounce * dt, -limitAt(track.shape, r.s), limitAt(track.shape, r.s));
}

function obstacleAhead(w: DriveWorld): boolean {
  const look = w.s + w.speed * 2;
  for (let i = w.firstObstacle; i < w.obstacles.length && w.obstacles[i].s < look; i++) {
    const o = w.obstacles[i];
    if (o.hitAt === null && o.s > w.s - 2 && abs(o.x - w.x) < CAR_W / 2 + OBSTACLE_R[o.kind] + 0.3) return true;
  }
  for (let i = 0; i < w.trucks.length; i++) {
    const t = w.trucks[i];
    const gap = t.s - w.s;
    if (gap > -CAR_LEN && gap < CAR_LEN + max(0, w.speed - t.speed) * 3 && abs(t.x - w.x) < CAR_W + 0.3) return true;
  }
  return false;
}

/** The clear place across the road closest to `line`, preferring a short move. */
function freeSpot(line: number, from: number, blocks: readonly { x: number; room: number }[], edge: number): number {
  let best = from;
  let bestCost = Infinity;
  for (let x = -edge; x <= edge + 1e-6; x += edge / 12) {
    if (hits(blocks, x)) continue;
    const cost = abs(x - line) + abs(x - from) * 0.8;
    if (cost < bestCost) {
      bestCost = cost;
      best = x;
    }
  }
  const wish = clamp(line, -edge, edge);
  return bestCost === Infinity ? from : hits(blocks, wish) ? best : wish;
}

function hits(blocks: readonly { x: number; room: number }[], x: number): boolean {
  for (let i = 0; i < blocks.length; i++) if (abs(blocks[i].x - x) < blocks[i].room) return true;
  return false;
}

function keepRivalsApart(w: DriveWorld, dt: number): void {
  for (let i = 0; i < w.rivals.length; i++) {
    for (let j = i + 1; j < w.rivals.length; j++) {
      const a = w.rivals[i];
      const b = w.rivals[j];
      if (abs(a.s - b.s) >= CAR_LEN || abs(a.x - b.x) >= CAR_W + 0.2) continue;
      const side = a.x <= b.x ? -1 : 1;
      a.x = clamp(a.x + side * PUSH_SPEED * 0.5 * dt, -X_LIMIT, X_LIMIT);
      b.x = clamp(b.x - side * PUSH_SPEED * 0.5 * dt, -X_LIMIT, X_LIMIT);
    }
  }
}

function touchRivals(w: DriveWorld, track: Track, dt: number, events: DriveEvent[]): void {
  for (const r of w.rivals) {
    const ds = r.s - w.s;
    const dx = r.x - w.x;
    const overS = CAR_LEN - abs(ds);
    const overX = CAR_W - abs(dx);
    if (overS <= 0 || overX <= 0 || apart(w, r)) continue;

    if (overS < 0.9 && overS < overX) {
      // Nose to tail: the car behind matches speed. Sideways stays free.
      if (ds > 0) {
        w.s = r.s - CAR_LEN;
        w.speed = min(w.speed, r.speed);
      } else {
        r.s = w.s - CAR_LEN;
        r.speed = min(r.speed, w.speed);
      }
    } else {
      // Side by side: whoever moved in bounces off; neither can shove the other along.
      const away = dx === 0 ? (w.x > 0 ? -1 : 1) : sign(dx);
      const childMovedIn = away * w.vx > 0.3;
      r.x = clamp(r.x + away * (childMovedIn ? min(overX / 2, 0.25 * dt) : overX), -edgeAt(track, r.s), edgeAt(track, r.s));
      w.x = r.x - away * CAR_W;
      if (childMovedIn) w.vx = 0;
      if (w.elapsed >= w.bumpUntil) {
        if (childMovedIn) w.bounce = -away * BOUNCE_SPEED;
        r.bounce = away * BOUNCE_SPEED * (childMovedIn ? 0.5 : 1);
      }
      // Whoever is behind eases off, so they are never stuck side by side.
      if (ds > 0) w.yieldUntil = w.elapsed + YIELD_MS;
      else r.yieldUntil = w.elapsed + YIELD_MS;
    }
    bump(w, events, 'bump', 0.25);
  }
}

function touchTrucks(w: DriveWorld, dt: number, events: DriveEvent[]): void {
  for (const t of w.trucks) {
    const overX = CAR_W - abs(t.x - w.x);
    const ds = t.s - w.s;
    if (overX <= 0 || abs(ds) >= CAR_LEN || w.lift > CLEARS) continue;
    // Usher the car toward the open side; it keeps rolling past.
    const open = openSide(t.x);
    t.touched = true;
    if (ds > 0 && CAR_LEN - ds < 0.9) {
      w.s = t.s - CAR_LEN;
      w.speed = max(t.speed, w.speed * exp(-dt / 0.1));
    }
    w.x += open * min(abs(t.x + open * CAR_W - w.x), PUSH_SPEED * dt);
    if (open * w.vx < 0) w.vx = 0;
    if (bump(w, events, 'truck', 0.5)) w.hits += 1;
  }
}

/** One sound and shake per contact, not one per frame. */
function bump(w: DriveWorld, events: DriveEvent[], event: 'bump' | 'thud' | 'truck', shake: number): boolean {
  if (w.elapsed < w.bumpUntil) return false;
  w.bumpUntil = w.elapsed + BUMP_COOLDOWN_MS;
  w.shake = max(w.shake, shake);
  events.push(event);
  return true;
}

function touchObstacles(w: DriveWorld, events: DriveEvent[]): void {
  let back = w.s;
  let front = w.s;
  for (let i = 0; i < w.rivals.length; i++) {
    back = min(back, w.rivals[i].s);
    front = max(front, w.rivals[i].s);
  }
  while (w.firstObstacle < w.obstacles.length && w.obstacles[w.firstObstacle].s < back - 4) w.firstObstacle++;
  for (let i = w.firstObstacle; i < w.obstacles.length && w.obstacles[i].s < front + 4; i++) {
    const o = w.obstacles[i];
    if (o.kind === 'barrel') {
      if (hitBarrel(w, o, w)) {
        w.hits += 1;
        bump(w, events, 'thud', 0.6);
      }
      for (const rival of w.rivals) hitBarrel(w, o, rival);
      continue;
    }
    if (o.hitAt !== null) continue;
    if (touches(o, w)) {
      tip(o, w, w.elapsed);
      w.hits += 1;
      w.shake = max(w.shake, 0.3);
      events.push('knock');
      continue;
    }
    for (const rival of w.rivals) {
      if (!touches(o, rival)) continue;
      tip(o, rival, w.elapsed);
      break;
    }
  }
}

type Body = Airborne & { s: number; x: number; speed: number; detour: Detour | null };

const touches = (o: LiveObstacle, car: Body) =>
  car.lift < CLEARS && abs(o.s - car.s) < CAR_LEN / 2 + OBSTACLE_R[o.kind] && abs(o.x - car.x) < CAR_W / 2 + OBSTACLE_R[o.kind];

function tip(o: LiveObstacle, car: Body, now: number): void {
  o.hitAt = now;
  o.dir = o.x >= car.x ? 1 : -1;
  car.speed *= KNOCK_FACTOR;
}

/** A barrel doesn't move. The car stops against it, is slowed once, and slides around. */
function hitBarrel(w: DriveWorld, o: LiveObstacle, car: Body): boolean {
  if (!touches(o, car)) return false;
  const first = car.detour === null || car.detour.until < o.s;
  if (first) {
    car.detour = wayAround(w, o, car.x);
    car.speed *= THUD_FACTOR;
    o.hitAt = w.elapsed;
    o.dir = o.x >= car.x ? 1 : -1;
  }
  // Nose against it: wait here while sliding clear. Beside it: just don't go through.
  const nose = o.s - CAR_LEN / 2 - OBSTACLE_R.barrel;
  if (car.s - nose < 0.9) car.s = nose;
  return first;
}

/** The nearest line past `o` that no barrel in its row is standing on. */
function wayAround(w: DriveWorld, o: LiveObstacle, from: number): Detour {
  const room = CAR_W / 2 + OBSTACLE_R.barrel + 0.15;
  const row = w.obstacles.filter((b) => b.kind === 'barrel' && abs(b.s - o.s) < CAR_LEN);
  let x = from;
  let best = Infinity;
  for (const b of row) {
    for (const spot of [b.x - room, b.x + room]) {
      if (abs(spot) > X_LIMIT || row.some((other) => abs(other.x - spot) < room - 0.01)) continue;
      if (abs(spot - from) < best) {
        best = abs(spot - from);
        x = spot;
      }
    }
  }
  return { x, until: o.s + CAR_LEN };
}

function collect(w: DriveWorld, events: DriveEvent[]): void {
  while (w.firstPickup < w.pickups.length && w.pickups[w.firstPickup].s < w.s - PICKUP_REACH_S - 1) w.firstPickup++;
  for (let i = w.firstPickup; i < w.pickups.length && w.pickups[i].s < w.s + PICKUP_REACH_S + 1; i++) {
    const p = w.pickups[i];
    if (p.taken || abs(p.s - w.s) > PICKUP_REACH_S || abs(p.x - w.x) > PICKUP_REACH_X || abs((p.up ?? 0) - w.lift) > 1.5) continue;
    p.taken = true;
    if (p.kind === 'coin') {
      w.coins += 1;
      events.push('coin');
    } else {
      w.boosts += 1;
      w.boostUntil = w.elapsed + BOOST_MS;
      events.push('boost');
    }
  }
}

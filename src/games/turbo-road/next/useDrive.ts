/* Runs a drive: steps the world every frame, plays its sounds, and publishes
   the few things the HUD shows. The 3D scene reads the world ref directly. */
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useSound } from '@/sdk';
import { COUNTDOWN_MS } from './constants';
import { createDrive, pauseDrive, releaseWheel, resumeDrive, steerBy, stepDrive } from './engine';
import type { DriveEvent, DrivePhase, DriveWorld, Track } from './types';

const SOUND: Record<DriveEvent, string> = {
  go: 'transition',
  coin: 'success',
  boost: 'turbo',
  knock: 'pop',
  thud: 'hit',
  jump: 'whoosh',
  land: 'pop',
  truck: 'hit',
  bump: 'hit',
  finish: 'win',
};

export type DriveUi = {
  phase: DrivePhase;
  /** The start light that is on: 1 red, 2 yellow, 3 green (the cars are off); null when hidden. */
  lights: 1 | 2 | 3 | null;
  place: 1 | 2 | 3;
  boosting: boolean;
  /** Progress along the drive, 0–100: the child first, then each rival. */
  progress: number[];
};

/** How long green stays up after the start. */
const GREEN_MS = 700;

export function startLight(w: Pick<DriveWorld, 'phase' | 'elapsed' | 'countdownUntil'>): DriveUi['lights'] {
  const left = w.countdownUntil - w.elapsed;
  if (w.phase === 'countdown') return left > COUNTDOWN_MS / 2 ? 1 : 2;
  return w.phase === 'racing' && left > -GREEN_MS ? 3 : null;
}

function uiOf(w: DriveWorld, track: Track): DriveUi {
  const percent = (s: number) => Math.min(100, Math.round((s / track.length) * 100));
  return {
    phase: w.phase,
    lights: startLight(w),
    place: w.place,
    boosting: w.phase === 'racing' && w.elapsed < w.boostUntil,
    progress: [percent(w.s), ...w.rivals.map((r) => percent(r.s))],
  };
}

const same = (a: DriveUi, b: DriveUi) =>
  a.phase === b.phase &&
  a.lights === b.lights &&
  a.place === b.place &&
  a.boosting === b.boosting &&
  a.progress.every((p, i) => p === b.progress[i]);

/** `ready`: the road is on screen. Nothing moves before that, so no race is lost to loading. */
export function useDrive(track: Track, ready: boolean, onFinish: (w: DriveWorld) => void): {
  world: RefObject<DriveWorld>;
  ui: DriveUi;
  steer: (dx: number) => void;
  release: () => void;
  pause: () => void;
  resume: () => void;
} {
  const { play, prewarm } = useSound();
  useEffect(() => {
    prewarm(Object.values(SOUND));
  }, [prewarm]);

  const first = useMemo(() => createDrive(track), [track]);
  const world = useRef(first);
  const [ui, setUi] = useState(() => uiOf(first, track));
  const latest = useRef({ play, onFinish });
  latest.current = { play, onFinish };

  useEffect(() => {
    world.current = first;
    let shown = uiOf(first, track);
    setUi(shown);
    if (!ready) return;
    let raf = 0;
    let last: number | undefined;
    const frame = (now: number) => {
      const w = world.current;
      // A frame after the app was away must not throw the car forward.
      const dt = last === undefined ? 16 : Math.min(now - last, 50);
      last = now;
      for (const event of stepDrive(w, track, dt)) {
        latest.current.play(SOUND[event]);
        if (event === 'finish') latest.current.onFinish(w);
      }
      const next = uiOf(w, track);
      if (!same(shown, next)) {
        shown = next;
        setUi(next);
      }
      if (w.phase !== 'finished') raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [first, track, ready]);

  const steer = useCallback((dx: number) => steerBy(world.current, dx), []);
  const release = useCallback(() => releaseWheel(world.current), []);
  const pause = useCallback(() => pauseDrive(world.current), []);
  const resume = useCallback(() => {
    resumeDrive(world.current);
    latest.current.play('pop', { haptic: false });
  }, []);
  return { world, ui, steer, release, pause, resume };
}

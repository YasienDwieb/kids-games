import { createStore, type Store } from '@/sdk/storage/createStore';
import type { FlowAdapter } from './adapter';
import { buildSequence, MOMENTS_ID, type SeqStep } from './sequence';

/**
 * Guided-journey checkpoint. Scoreless by design — we persist how far the
 * child has got plus the session `seed` so resumed content is identical to
 * what they left.
 *
 * `done` (units finished per game) is the source of truth: it survives the
 * journey's game list changing — a game added in an update, or a parent
 * toggling games in Settings — because each game's units are always played in
 * order. `step` (an index into one particular sequence) is kept for older
 * saves and for writers that only know "start over" (step 0, no `done`).
 */
export type FlowProgress = {
  step: number;
  seed: number;
  updatedAt: number;
  done?: Record<string, number>;
};

/** seed 0 + updatedAt 0 is the "never started" sentinel. */
export const DEFAULT_FLOW_PROGRESS: FlowProgress = { step: 0, seed: 0, updatedAt: 0 };

/** Single guided-journey checkpoint. Key becomes kg:flow:progress. */
export function createFlowProgressStore(): Store<FlowProgress> {
  return createStore<FlowProgress>('flow:progress', DEFAULT_FLOW_PROGRESS);
}

/**
 * The journey as it was before per-game `done` maps were saved. A step-only
 * save indexes THIS sequence, not the current one: later releases appended
 * games and letter-land grew to 28 units in Arabic. Never edit — it describes
 * data already on devices.
 */
export const LEGACY_JOURNEY: readonly { gameId: string; count?: number }[] = [
  { gameId: 'count-and-pop' },
  { gameId: 'shape-detective' },
  { gameId: 'match-up' },
  { gameId: 'letter-land', count: 26 },
  { gameId: 'numbers-land' },
  { gameId: 'animal-safari' },
];

/** The legacy sequence for the given (selected) adapters — what a step-only save indexes. */
export function legacySequence(adapters: readonly FlowAdapter[]): SeqStep[] {
  const byId = new Map(adapters.map((a) => [a.gameId, a]));
  return buildSequence(
    LEGACY_JOURNEY.flatMap(({ gameId, count }) => {
      const a = byId.get(gameId);
      return a ? [{ ...a, count: count ?? a.count }] : [];
    }),
  );
}

/**
 * Units finished per game. A step-only save (older app, or a "start over"
 * write) credits the first `step` units of `stepSequence` — pass
 * `legacySequence(adapters)` for real saves.
 */
export function doneCounts(stepSequence: readonly SeqStep[], saved: FlowProgress): Record<string, number> {
  if (saved.done) return saved.done;
  const done: Record<string, number> = {};
  for (const s of stepSequence.slice(0, Math.max(0, saved.step))) {
    done[s.gameId] = Math.max(done[s.gameId] ?? 0, s.localIndex + 1);
  }
  return done;
}

/**
 * First step of `sequence` whose unit isn't finished yet (= sequence.length when all are).
 *
 * Moments are slots between games, not units to catch up on: only the slot
 * right before the first open game step counts. Slots the child is already
 * past (moments turned on, or more of them added, mid-journey) are skipped,
 * so moments never come back to back.
 */
export function firstOpenStep(sequence: readonly SeqStep[], done: Record<string, number>): number {
  const open = (s: SeqStep) => s.localIndex >= (done[s.gameId] ?? 0);
  let game = sequence.findIndex((s) => s.gameId !== MOMENTS_ID && open(s));
  if (game < 0) game = sequence.length;
  const before = sequence[game - 1];
  return before && before.gameId === MOMENTS_ID && open(before) ? game - 1 : game;
}

/** Where a saved journey resumes in the current sequence. */
export function resumeStep(sequence: readonly SeqStep[], saved: FlowProgress): number {
  return firstOpenStep(sequence, doneCounts(sequence, saved));
}

/** Position within the journey: a step index, or finished. */
export type FlowPosition = { done: false; step: number } | { done: true };

/** A fresh, non-zero session seed for deterministic-but-varied content. */
export function newSeed(): number {
  return Math.floor(Math.random() * 0x7fffffff) + 1;
}

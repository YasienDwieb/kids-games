import { COUNTDOWN_MS } from '../constants';
import { createDrive, stepDrive } from '../engine';
import { FRAME } from '../simDrivers';
import { generateTrack } from '../track';
import { startLight } from '../useDrive';

it('goes red, yellow, green, and green only once the cars may move', () => {
  const track = generateTrack(1);
  const w = createDrive(track);
  const seen: (number | null)[] = [];
  while (w.elapsed < COUNTDOWN_MS + 2000) {
    const light = startLight(w);
    if (seen[seen.length - 1] !== light) seen.push(light);
    expect(light === 3 && w.phase !== 'racing').toBe(false);
    stepDrive(w, track, FRAME);
  }
  expect(seen).toEqual([1, 2, 3, null]);
});

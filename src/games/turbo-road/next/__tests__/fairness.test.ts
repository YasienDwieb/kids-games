/* A careful child is almost never made to crash. Cars are solid, so a rival can
   very rarely be in the only way through; never in the early levels. */
import { careful, drive, LEVELS } from '../simDrivers';

it('a careful driver has a clean drive in nearly all of 100 levels, and all of the first 50', () => {
  const crashed = LEVELS.filter((l) => drive(l, careful).w.hits > 0);
  expect(crashed.filter((l) => l <= 50)).toEqual([]);
  expect(crashed.length).toBeLessThanOrEqual(3);
});

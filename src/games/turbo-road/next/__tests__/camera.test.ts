import { dragToMetres, framingFor } from '../camera';
import { ROAD_HALF } from '../constants';

it.each([['phone', 19.5 / 9], ['old phone', 16 / 9], ['tablet', 4 / 3]])('fills about 80%% of a %s with road', (_, aspect) => {
  expect(ROAD_HALF / framingFor(aspect).halfWidth).toBeCloseTo(0.8, 2);
});

it('needs a real drag to cross the road, but one that fits the screen', () => {
  const across = (2 * ROAD_HALF) / dragToMetres(1, framingFor(19.5 / 9));
  expect(across).toBeGreaterThan(0.6);
  expect(across).toBeLessThan(0.85);
});

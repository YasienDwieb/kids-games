import { dragToMetres, framingFor, viewAhead } from '../camera';
import { AGE_SPEED_FACTOR, CARS } from '../../constants';
import { BASE_SPEED, MAX_SPEED, ROAD_HALF } from '../constants';

const SHAPES = [['phone', 19.5 / 9], ['old phone', 16 / 9], ['tablet', 4 / 3]] as const;

it.each(SHAPES)('shows a letter for about 3 seconds on a %s, and never much under 2', (_, aspect) => {
  const ahead = viewAhead(framingFor(aspect));
  expect(ahead / BASE_SPEED).toBeGreaterThan(2.7);
  const fastest = MAX_SPEED * Math.max(...Object.values(AGE_SPEED_FACTOR)) * Math.max(...CARS.map((c) => c.stats.speed));
  expect(ahead / fastest).toBeGreaterThan(1.8);
});

it.each(SHAPES)('crosses the road with a drag that fits a %s', (_, aspect) => {
  const across = (2 * ROAD_HALF) / dragToMetres(1, framingFor(aspect));
  expect(across).toBeGreaterThan(0.4);
  expect(across).toBeLessThan(0.85);
});

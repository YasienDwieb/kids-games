/**
 * The child's car (or a rival) as a picture of its 3D model, so the map, the
 * garage and the race bar show the car that is really driven. Drives in
 * reading direction. Pictures: scripts/3d/car_sprites.
 */
import { I18nManager, Image, StyleSheet } from 'react-native';
import type { CarId } from '../types';

const PICTURES: Record<CarId, number> = {
  turbo: require('../assets/cars/turbo.webp'),
  zippy: require('../assets/cars/zippy.webp'),
  buggy: require('../assets/cars/buggy.webp'),
  taxi: require('../assets/cars/taxi.webp'),
  patrol: require('../assets/cars/patrol.webp'),
  truck: require('../assets/cars/truck.webp'),
  tractor: require('../assets/cars/tractor.webp'),
  moto: require('../assets/cars/moto.webp'),
};

/** Height of every picture for its width. */
export const CAR_PICTURE_RATIO = 2 / 3;

/** Share of the picture's height each car fills; the rest is split above and below it. */
const ART_SHARE: Record<CarId, number> = {
  turbo: 0.59, zippy: 0.76, buggy: 0.93, taxi: 0.91, patrol: 0.74, truck: 0.79, tractor: 0.96, moto: 0.6,
};

/** Empty space under the wheels, for standing a car on something. */
export function underWheels(car: CarId, width: number): number {
  return (width * CAR_PICTURE_RATIO * (1 - ART_SHARE[car])) / 2;
}

export function CarPicture({ car, width }: { car: CarId; width: number }) {
  return (
    <Image
      source={PICTURES[car]}
      style={[{ width, height: width * CAR_PICTURE_RATIO }, I18nManager.isRTL ? styles.mirrored : null]}
      resizeMode="contain"
      accessible={false}
    />
  );
}

const styles = StyleSheet.create({
  mirrored: { transform: [{ scaleX: -1 }] },
});

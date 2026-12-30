/**
 * The road trip — the whole game's map, in pictures. Four stops a tour
 * (meadow → beach → desert → snow), the car parked at the one it's driving to
 * next and a trophy at the end. One big button drives; the car button picks a
 * car. The road runs in reading direction.
 */
import { Fragment, useEffect, useRef } from 'react';
import { Animated, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ACCENTS,
  COLORS,
  EmojiImage,
  Icon,
  OUTLINE,
  POP,
  PressableButton,
  SHADOWS,
  SPACING,
  Star,
  pulse,
  useLoop,
  useTranslation,
} from '@/sdk';
import { THEME_ORDER, THEMES } from '../constants';
import type { CarDef } from '../types';
import { CAR_PICTURE_RATIO, CarPicture, underWheels } from './CarPicture';

/** The gap between stops, as a share of a stop. */
const GAP = 0.5;
/** Five stops and four gaps, with the next stop a little bigger. */
const ROAD_STOPS = 5 + 4 * GAP + 0.15;

/** The biggest stop that leaves room for the car above it and the button below. */
export function stopSize(width: number, height: number): number {
  return Math.round(Math.max(40, Math.min((width - 2 * SPACING.xl) / ROAD_STOPS, height * 0.25, 130)));
}

type TripScreenProps = {
  /** The level about to be driven (1-based). */
  level: number;
  car: CarDef;
  onDrive: () => void;
  onCars: () => void;
};

export function TripScreen({ level, car, onDrive, onCars }: TripScreenProps) {
  const { t } = useTranslation();
  const beat = useLoop(900);
  const here = (level - 1) % THEME_ORDER.length;
  const tours = Math.floor((level - 1) / THEME_ORDER.length);

  // The car hops into its stop each time the map appears.
  const hop = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    hop.setValue(0);
    Animated.spring(hop, { toValue: 1, friction: 4, tension: 70, useNativeDriver: true }).start();
  }, [hop, here]);

  const window = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const stop = stopSize(window.width - insets.left - insets.right, window.height - insets.top - insets.bottom);
  const art = stop * 0.55;
  const circle = (scale = 1) => ({ width: stop * scale, height: stop * scale, borderRadius: (stop * scale) / 2 });
  const carWidth = stop * 1.05;
  const carHeight = carWidth * CAR_PICTURE_RATIO;

  const gap = (done: boolean) => (
    <View style={[styles.gap, { width: stop * GAP }]}>
      {[0, 1].map((k) => (
        <View key={k} style={[styles.dash, { width: stop * 0.14 }, done ? styles.dashDone : null]} />
      ))}
    </View>
  );

  return (
    <View style={styles.root}>
      <Pressable
        onPress={onCars}
        accessibilityRole="button"
        accessibilityLabel={t('turbo-road:a11y.cars')}
        hitSlop={8}
        style={({ pressed }) => [styles.carButton, pressed ? styles.pressed : SHADOWS.sm]}
      >
        <CarPicture car={car.id} width={72} />
      </Pressable>

      <View style={[styles.road, { marginTop: carHeight }]}>
        <View style={[styles.asphalt, { height: stop * 0.3, start: stop / 2, end: stop / 2 }]} />
        {THEME_ORDER.map((id, i) => {
          const theme = THEMES[id];
          const done = i < here;
          const next = i === here;
          return (
            <Fragment key={id}>
              {i > 0 ? gap(done || next) : null}
              <View
                accessible
                accessibilityLabel={t(`turbo-road:themes.${id}`)}
                style={[styles.stop, circle(next ? 1.15 : 1), { backgroundColor: theme.sky }, next ? styles.stopHere : null]}
              >
                <EmojiImage emoji={theme.chipEmoji} size={art} />
                {done ? (
                  <View style={styles.doneBadge}>
                    <Star size={stop * 0.3} />
                  </View>
                ) : null}
                {next ? (
                  <Animated.View
                    style={[
                      styles.car,
                      // Wheels on the rim of the stop.
                      {
                        width: carWidth,
                        top: underWheels(car.id, carWidth) - carHeight + stop * 0.02,
                        opacity: hop,
                        transform: [{ translateY: hop.interpolate({ inputRange: [0, 1], outputRange: [-30, 0] }) }],
                      },
                    ]}
                  >
                    <CarPicture car={car.id} width={carWidth} />
                  </Animated.View>
                ) : null}
              </View>
            </Fragment>
          );
        })}
        {gap(false)}
        <View style={[styles.stop, circle(), styles.finish]}>
          <EmojiImage emoji="🏆" size={art} />
          {tours > 0 ? (
            <View style={styles.trophies} accessible accessibilityLabel={`🏆 ${tours}`}>
              {Array.from({ length: Math.min(tours, 5) }, (_, i) => (
                <EmojiImage key={i} emoji="🏆" size={18} />
              ))}
            </View>
          ) : null}
        </View>
      </View>

      <Animated.View style={pulse(beat, 0.06)}>
        <PressableButton accessibilityLabel={t('turbo-road:a11y.drive')} color={ACCENTS.green.base} onPress={onDrive}>
          <View style={styles.drive}>
            <Icon name="play" size={40} />
          </View>
        </PressableButton>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'space-evenly', paddingVertical: SPACING.sm },
  // Level with the floating back button, on the other side.
  carButton: {
    position: 'absolute',
    top: SPACING.xs,
    end: SPACING.md,
    width: 96,
    height: 56,
    borderRadius: 28,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: OUTLINE.thin,
    borderColor: OUTLINE.color,
  },
  pressed: { transform: [{ translateX: 2 }, { translateY: 2 }] },
  road: { flexDirection: 'row', alignItems: 'center' },
  asphalt: {
    position: 'absolute',
    alignSelf: 'center',
    backgroundColor: COLORS.inkSoft,
    borderWidth: OUTLINE.thin,
    borderColor: OUTLINE.color,
  },
  gap: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-evenly' },
  dash: { height: 6, borderRadius: 3, backgroundColor: COLORS.inkFaint },
  dashDone: { backgroundColor: POP.zap },
  stop: {
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: OUTLINE.base,
    borderColor: OUTLINE.color,
  },
  stopHere: { borderWidth: OUTLINE.thick },
  finish: { backgroundColor: POP.zap },
  doneBadge: { position: 'absolute', top: -8, end: -6 },
  car: { position: 'absolute', alignSelf: 'center' },
  trophies: { position: 'absolute', bottom: -26, alignSelf: 'center', flexDirection: 'row' },
  drive: { paddingVertical: SPACING.sm, paddingHorizontal: SPACING.xl },
});

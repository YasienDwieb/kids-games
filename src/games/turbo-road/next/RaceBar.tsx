/** Top row of the drive: room for the back button, every car on its way to the flag, pause. */
import { StyleSheet, View } from 'react-native';
import { ACCENTS, COLORS, EmojiImage, Icon, IconButton, OUTLINE, POP, SPACING, SHADOWS, useTranslation } from '@/sdk';
import { CarPicture } from '../components/CarPicture';
import type { CarId } from '../types';
import type { DriveUi } from './useDrive';

/** The floating back button's size and height on screen: pause mirrors it. */
const BUTTON = 56;
const CAR = 46;
const RIVAL = 34;
/** The same cars as the rivals on the road. */
const RIVAL_CARS: readonly CarId[] = ['buggy', 'taxi'];

export function RaceBar({ ui, car, onPause }: { ui: DriveUi; car: CarId; onPause: () => void }) {
  const { t } = useTranslation();
  const [me, ...rivals] = ui.progress;
  return (
    <View style={styles.row} pointerEvents="box-none">
      <View style={styles.side} />
      <View style={styles.barBox} pointerEvents="none" accessible accessibilityLabel={t(`turbo-road:place.p${ui.place}`)}>
        <View style={[styles.bar, SHADOWS.sm]}>
          <View style={[styles.fill, { width: `${me}%` }]} />
        </View>
        <View style={styles.lane}>
          {rivals.map((p, i) => (
            <View key={i} style={[styles.car, styles.rival, { start: `${p}%`, transform: [{ translateY: i % 2 ? 11 : -11 }] }]}>
              <CarPicture car={RIVAL_CARS[i % RIVAL_CARS.length]} width={RIVAL} />
            </View>
          ))}
          <View style={[styles.car, { start: `${me}%` }]}>
            <CarPicture car={car} width={CAR} />
          </View>
        </View>
        <View style={styles.flag}>
          <EmojiImage emoji="🏁" size={26} />
        </View>
      </View>
      <View style={styles.side}>
        <IconButton size={BUTTON} onPress={onPause} accessibilityLabel={t('turbo-road:a11y.pause')}>
          <Icon name="pause" size={28} />
        </IconButton>
      </View>
    </View>
  );
}

/** Red, yellow, green: a traffic light, which children already know. Green means go. */
const LIGHTS = [ACCENTS.coral.deep, POP.zap, ACCENTS.green.base];

export function StartLights({ lit }: { lit: number }) {
  return (
    <View style={styles.lightsBox} pointerEvents="none">
      <View style={[styles.lights, SHADOWS.md]}>
        {LIGHTS.map((color, i) => (
          <View key={color} style={[styles.light, i + 1 === lit ? { backgroundColor: color } : null]} />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    height: BUTTON,
    marginTop: SPACING.xs,
    paddingHorizontal: SPACING.md,
    gap: SPACING.lg,
  },
  side: { width: BUTTON },
  barBox: { flex: 1, height: 48, justifyContent: 'center', marginHorizontal: SPACING.lg },
  bar: {
    height: 16,
    borderRadius: 8,
    borderWidth: OUTLINE.thin,
    borderColor: OUTLINE.color,
    backgroundColor: COLORS.surface,
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: ACCENTS.green.base },
  lane: { ...StyleSheet.absoluteFill, justifyContent: 'center' },
  car: { position: 'absolute', marginStart: -CAR / 2 },
  rival: { marginStart: -RIVAL / 2 },
  flag: { position: 'absolute', end: -30 },
  lightsBox: { ...StyleSheet.absoluteFill, alignItems: 'center', justifyContent: 'center', paddingBottom: '6%' },
  lights: {
    flexDirection: 'row',
    gap: SPACING.sm,
    padding: SPACING.sm,
    borderRadius: 40,
    borderWidth: OUTLINE.base,
    borderColor: OUTLINE.color,
    backgroundColor: COLORS.ink,
  },
  light: { width: 44, height: 44, borderRadius: 22, backgroundColor: COLORS.inkSoft },
});

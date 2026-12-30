/**
 * One drive on the wide road. Shown instead of the three-lane drive only when
 * the app is started with EXPO_PUBLIC_TURBO_NEXT=1.
 */
import { lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AppState, StyleSheet, useWindowDimensions, View } from 'react-native';
import { currentLanguage, DemoHand, SafeContainer, Stage3D, useGuide, useLoopSound, useSettings } from '@/sdk';
import { PauseOverlay } from '../components/PauseOverlay';
import { AGE_SPEED_FACTOR } from '../constants';
import type { RaceResult } from '../hooks/useRaceGame';
import { drivePhrase } from '../phrase';
import type { CarDef, RoadTheme } from '../types';
import { RaceBar, StartLights } from './RaceBar';
import { generateTrack } from './track';
import type { DriveWorld } from './types';
import { useDrive } from './useDrive';

const Road3D = lazy(() => import('./Road3D').then((m) => ({ default: m.Road3D })));

type Props = {
  levelNumber: number;
  theme: RoadTheme;
  car: CarDef;
  onFinish: (result: RaceResult) => void;
  onExit: () => void;
};

export function NextDrive({ levelNumber, theme, car, onFinish, onExit }: Props) {
  const { width, height } = useWindowDimensions();
  const { settings } = useSettings();
  const pace = ((settings.ageBand ? AGE_SPEED_FACTOR[settings.ageBand] : undefined) ?? 1) * car.stats.speed;
  const track = useMemo(() => {
    const t = generateTrack(levelNumber);
    // Trucks keep their share of the pace, so the clear line they were given still holds.
    return { ...t, baseSpeed: t.baseSpeed * pace, trucks: t.trucks.map((k) => ({ ...k, speed: k.speed * pace })) };
    // Settings changing mid-drive must not restart it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [levelNumber]);

  const finish = useCallback(
    (w: DriveWorld) => onFinish({ place: w.place, stars: 4 - w.place, coins: w.coins, hits: w.hits, boosts: w.boosts }),
    [onFinish],
  );
  const [ready, setReady] = useState(false);
  const handleReady = useCallback(() => setReady(true), []);
  const { world, ui, steer, release, pause, resume } = useDrive(track, ready, finish);

  useLoopSound('engine', { active: ui.phase === 'racing', volume: 0.3, rate: ui.boosting ? 1.3 : 1 });

  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state !== 'active') pause();
    });
    return () => sub.remove();
  }, [pause]);

  const guide = useGuide({
    id: 'turbo-road',
    phrase: drivePhrase(currentLanguage()),
    roundKey: levelNumber,
    active: ui.phase === 'racing',
  });

  return (
    <View style={styles.flex} onTouchStart={guide.poke} onTouchMove={guide.poke}>
      <Stage3D id="turbo-road-next" required fallback={<View style={[styles.flex, { backgroundColor: theme.sky }]} />}>
        <Road3D track={track} theme={theme} carId={car.id} world={world} onSteer={steer} onRelease={release} onReady={handleReady} />
      </Stage3D>
      {guide.showDemo ? <DemoHand mode="drag" points={[{ x: width / 2, y: height * 0.72 }, { x: width / 2, y: height * 0.38 }]} /> : null}
      <SafeContainer backgroundColor="transparent" style={styles.hud}>
        <RaceBar ui={ui} car={car.id} onPause={pause} />
      </SafeContainer>
      {ui.lights !== null ? <StartLights lit={ui.lights} /> : null}
      {ui.phase === 'paused' ? <PauseOverlay onResume={resume} onExit={onExit} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  hud: { ...StyleSheet.absoluteFill, padding: 0, pointerEvents: 'box-none' },
});

/** The wide road on screen: the three.js scene, and the finger that steers it. */
import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { I18nManager, LogBox, PanResponder, StyleSheet, View } from 'react-native';
import { useFrame, useThree } from '@react-three/fiber/native';
import type { PerspectiveCamera } from 'three';
import { currentLanguage } from '@/sdk';
import { Canvas3D } from '@/sdk/three/Canvas3D';
import type { CarId, RoadTheme } from '../types';
import { CAR_MODEL, SCENERY, cloneModel, type ModelName } from '../utils/models3d';
import { FOV, dragToMetres, framingFor } from './camera';
import { createRoadScene } from './scene';
import type { DriveWorld, Track } from './types';

// From react-three-fiber, not our code.
LogBox.ignoreLogs(['THREE.Clock']);

/** The side of the road the camera is on: the car drives in reading direction. */
const NEAR = I18nManager.isRTL ? -1 : 1;

/** Development builds only, until stage 4 brings the real symbols; Metro leaves the file out of releases. */
function testLetters(): readonly (readonly number[])[] {
  if (!__DEV__) return [];
  const { TEST_LETTERS, LETTER_TRIANGLES } = require('./testLetters') as typeof import('./testLetters');
  return TEST_LETTERS[currentLanguage() === 'ar' ? 'ar' : 'en'].map((c) => LETTER_TRIANGLES[c]);
}

type Props = {
  track: Track;
  theme: RoadTheme;
  carId: CarId;
  world: RefObject<DriveWorld>;
  /** The finger moved: steer by this many metres. */
  onSteer: (dx: number) => void;
  onRelease: () => void;
  /** The road has been drawn. */
  onReady: () => void;
};

function Scene({ track, theme, carId, world, onReady }: Omit<Props, 'onSteer' | 'onRelease'>) {
  const scene = useThree((s) => s.scene);
  const size = useThree((s) => s.size);
  const framing = useMemo(() => framingFor(size.width / Math.max(1, size.height)), [size.width, size.height]);
  const road = useMemo(
    () =>
      createRoadScene(
        track,
        theme,
        { car: CAR_MODEL[carId], rivals: ['suv', 'taxi'], truck: 'delivery', scenery: SCENERY[theme.id] },
        (name, length, fit) => cloneModel(name as ModelName, length, fit),
        NEAR,
        testLetters(),
      ),
    [track, theme, carId],
  );
  useEffect(() => {
    road.dress(scene);
    return road.dispose;
  }, [road, scene]);

  const frames = useRef(0);
  const fps = useRef({ frames: 0, time: 0 });
  useFrame(({ camera }, delta) => {
    road.update(world.current, Math.min(delta, 0.05), camera as PerspectiveCamera, framing);
    // By the second update the first frame is on screen.
    frames.current += 1;
    if (frames.current === 2) onReady();
    if (!__DEV__) return;
    fps.current.frames += 1;
    fps.current.time += delta;
    if (fps.current.time < 3) return;
    console.log(`[turbo-road next] ${(fps.current.frames / fps.current.time).toFixed(1)} fps`);
    fps.current = { frames: 0, time: 0 };
  });
  // The scene frees its own buffers; r3f must not touch the shared models.
  return <primitive object={road.root} dispose={null} />;
}

export function Road3D({ onSteer, onRelease, ...scene }: Props) {
  const box = useRef({ width: 1, height: 1 });
  const steer = useRef({ onSteer, onRelease });
  steer.current = { onSteer, onRelease };
  const pan = useRef(
    (() => {
      // Only movement steers, never where the finger lands, so the car can't leap.
      let seen = 0;
      const release = () => steer.current.onRelease();
      return PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          seen = 0;
        },
        onPanResponderMove: (_, { dy }) => {
          const { width, height } = box.current;
          // Down the screen is towards the camera.
          steer.current.onSteer(NEAR * dragToMetres((dy - seen) / height, framingFor(width / height)));
          seen = dy;
        },
        onPanResponderRelease: release,
        onPanResponderTerminate: release,
      });
    })(),
  ).current;

  return (
    <View
      style={styles.root}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        box.current = { width: Math.max(1, width), height: Math.max(1, height) };
      }}
      {...pan.panHandlers}
    >
      <Canvas3D flat camera={{ position: [0, 30, 0], fov: FOV, near: 1, far: 170 }}>
        <Scene {...scene} />
      </Canvas3D>
    </View>
  );
}

// Pinned LTR: the road is physical left to right in both languages.
const styles = StyleSheet.create({
  root: { ...StyleSheet.absoluteFill, direction: 'ltr' },
});

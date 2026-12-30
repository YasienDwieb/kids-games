/* The wide road's 3D scene, in plain three.js: build once, then `update` every
   frame straight from the DriveWorld. No React inside, so it never re-renders,
   and the same scene can be opened outside the app.

   The road surface, stripes and kerbs are one mesh; roadside props are a small
   pool where each row recycles past the edge on its own, so a prop never
   changes into another one while it is on screen.

   Forward is -z. Seen from the +x side that runs left to right, from the -x
   side right to left, so Arabic only moves the camera (`near`). */
import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  TorusGeometry,
  type Material,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
} from 'three';
import { ACCENTS, COLORS } from '@/sdk';
import type { RoadTheme } from '../types';
import { FOV, LOOK_UP, type Framing } from './camera';
import { CAR_LEN, ROAD_HALF } from './constants';
import type { DriveWorld, Track } from './types';

export type PropModel = { name: string; size: number; fit: 'length' | 'height' };
export type SceneModels = {
  /** The child's car. */
  car: string;
  rivals: readonly string[];
  truck: string;
  scenery: readonly PropModel[];
};
/** Resolves with a fresh, size-normalised copy standing on y = 0. */
export type LoadModel = (name: string, size: number, fit: 'length' | 'height') => Promise<Object3D>;

const AHEAD = 56;
const BEHIND = 18;
/** The painted surface repeats every this many metres. */
const PATTERN = 8;
const ROW_GAP = 13;
const ROWS = Math.ceil((AHEAD + BEHIND) / ROW_GAP);
const FLY_MS = 900;
const SPARKS = 10;
const SPARK_MS = 500;

const mix = (a: string, b: string, k: number) => new Color(a).lerp(new Color(b), k);

type Quad = { x0: number; x1: number; z0: number; z1: number; y: number; color: Color };

/** Flat coloured rectangles as a single mesh. */
function quads(list: readonly Quad[]): BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  for (const { x0, x1, z0, z1, y, color } of list) {
    pos.push(x0, y, z1, x1, y, z1, x1, y, z0, x0, y, z1, x1, y, z0, x0, y, z0);
    for (let i = 0; i < 6; i++) col.push(color.r, color.g, color.b);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new Float32BufferAttribute(col, 3));
  return g;
}

function surface(theme: RoadTheme): BufferGeometry {
  const list: Quad[] = [];
  const grass = mix(theme.ground, theme.groundPatch, 0.5);
  const grassAlt = mix(theme.ground, theme.groundPatch, 0.55);
  const road = mix(theme.road, '#FFFFFF', 0.12);
  // Only just different: strong stripes sliding past are tiring to look at.
  const roadAlt = mix(theme.road, '#FFFFFF', 0.135);
  const white = new Color(theme.dash);
  const red = new Color(ACCENTS.coral.base);
  const half = PATTERN / 2;
  for (let z = BEHIND + PATTERN; z > -AHEAD - PATTERN; z -= PATTERN) {
    for (const k of [0, 1]) {
      const z1 = z - k * half;
      const z0 = z1 - half;
      list.push({ x0: -120, x1: 120, z0, z1, y: -0.03, color: k ? grassAlt : grass });
      list.push({ x0: -ROAD_HALF, x1: ROAD_HALF, z0, z1, y: 0, color: k ? roadAlt : road });
      for (const side of [-1, 1]) {
        const edge = side * ROAD_HALF;
        const out = edge + side * 0.65;
        list.push({ x0: Math.min(edge, out), x1: Math.max(edge, out), z0, z1, y: 0.03, color: k ? white : red });
        const line = edge - side * 0.35;
        list.push({ x0: line - 0.09, x1: line + 0.09, z0, z1, y: 0.015, color: white });
      }
    }
  }
  return quads(list);
}

export type RoadScene = {
  root: Group;
  /** Attach the background colour to the renderer's scene. */
  dress: (scene: Scene) => void;
  update: (w: DriveWorld, dt: number, camera: PerspectiveCamera, framing: Framing) => void;
  dispose: () => void;
};

export function createRoadScene(track: Track, theme: RoadTheme, models: SceneModels, load: LoadModel, near: 1 | -1, letters: readonly (readonly number[])[] = []): RoadScene {
  const root = new Group();
  let alive = true;
  const lambert = (color: Color | string) => new MeshLambertMaterial({ color });

  root.add(new HemisphereLight(COLORS.surface, theme.groundPatch, 1.7));
  const sun = new DirectionalLight('#FFFFFF', 1.6);
  sun.position.set(6 * near, 12, 8);
  root.add(sun);
  const ground = new Mesh(surface(theme), new MeshBasicMaterial({ vertexColors: true }));
  root.add(ground);

  /** A holder that shows `stand-in` until the model arrives. */
  const model = (name: string, size: number, fit: 'length' | 'height', rotationY: number, standIn?: Object3D): Group => {
    const holder = new Group();
    if (standIn) holder.add(standIn);
    load(name, size, fit).then(
      (obj) => {
        if (!alive) return;
        const turned = new Group();
        turned.rotation.y = rotationY;
        turned.add(obj);
        holder.clear();
        holder.add(turned);
      },
      () => {}, // no model: the stand-in stays
    );
    return holder;
  };

  /* ---- cars ---- */
  const shadowGeo = new CircleGeometry(1, 20);
  const shadowMat = new MeshBasicMaterial({ color: COLORS.ink, transparent: true, opacity: 0.22, depthWrite: false });
  const bodyGeo = new BoxGeometry(1.5, 0.8, 3);
  const car = (name: string, color: string) => {
    const g = new Group();
    const shadow = new Mesh(shadowGeo, shadowMat);
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.05;
    shadow.scale.set(1.1, CAR_LEN * 0.6, 1);
    const box = new Mesh(bodyGeo, lambert(color));
    box.position.y = 0.6;
    const body = model(name, CAR_LEN, 'length', Math.PI, box);
    g.add(shadow, body);
    root.add(g);
    return { g, body };
  };
  const player = car(models.car, ACCENTS.coral.base);
  const flame = new Mesh(new ConeGeometry(0.35, 1.5, 10), new MeshBasicMaterial({ color: ACCENTS.orange.base }));
  flame.rotation.x = Math.PI / 2;
  flame.position.set(0, 0.5, CAR_LEN / 2 + 0.6);
  player.body.parent!.add(flame);
  const rivals = track.rivals.map((_, i) => car(models.rivals[i % models.rivals.length], ACCENTS.blue.base).g);
  const trucks = track.trucks.map(() => car(models.truck, ACCENTS.orange.base).g);

  /* ---- things on the road ---- */
  const barrelGeo = new CylinderGeometry(0.55, 0.55, 1.2, 16);
  const barrelMat = lambert(ACCENTS.blue.deep);
  const hoopGeo = new TorusGeometry(0.56, 0.06, 6, 20);
  const white = lambert(COLORS.surface);
  const obstacles = track.obstacles.map((o) => {
    const g = new Group();
    if (o.kind === 'cone') g.add(model('cone', 1, 'length', 0));
    else {
      const drum = new Mesh(barrelGeo, barrelMat);
      drum.position.y = 0.6;
      g.add(drum);
      for (const y of [0.3, 0.9]) {
        const hoop = new Mesh(hoopGeo, white);
        hoop.rotation.x = Math.PI / 2;
        hoop.position.y = y;
        g.add(hoop);
      }
    }
    root.add(g);
    return g;
  });
  const coinGeo = new CylinderGeometry(0.6, 0.6, 0.16, 20);
  const coinMat = new MeshLambertMaterial({ color: COLORS.gold, emissive: COLORS.gold, emissiveIntensity: 0.35 });
  const padMat = new MeshBasicMaterial({ color: ACCENTS.green.base });
  const padGeo = new BoxGeometry(2.8, 0.05, 3);
  const arrowGeo = quads([]);
  arrowGeo.setAttribute('position', new Float32BufferAttribute([-0.9, 0, 0.5, 0.9, 0, 0.5, 0, 0, -0.5], 3));
  const arrowMat = new MeshBasicMaterial({ color: COLORS.surface });
  // Development only: every fourth coin is a letter on a round sign, always facing the camera.
  const signs: Group[] = [];
  const signGeo = new CircleGeometry(1.6, 28);
  const signRimGeo = new CircleGeometry(1.78, 28);
  const inkFlat = new MeshBasicMaterial({ color: COLORS.ink });
  const letterGeos = letters.map((flat) => {
    const at: number[] = [];
    for (let i = 0; i < flat.length; i += 2) at.push(flat[i] * 2.1, flat[i + 1] * 2.1, 0);
    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(at, 3));
    return geo;
  });
  let coinCount = 0;
  const pickups = track.pickups.map((p) => {
    const g = new Group();
    if (p.kind === 'coin' && letters.length && ++coinCount % 4 === 0) {
      const sign = new Group();
      sign.position.y = 1.7;
      const face = new Mesh(signGeo, arrowMat);
      face.position.z = 0.03;
      const letter = new Mesh(letterGeos[(coinCount / 4 - 1) % letters.length], inkFlat);
      letter.position.z = 0.06;
      sign.add(new Mesh(signRimGeo, inkFlat), face, letter);
      g.add(sign);
      signs.push(sign);
    } else if (p.kind === 'coin') {
      const coin = new Mesh(coinGeo, coinMat);
      coin.rotation.x = Math.PI / 2;
      coin.position.y = 1;
      g.add(coin);
    } else {
      const pad = new Mesh(padGeo, padMat);
      pad.position.y = 0.03;
      g.add(pad);
      for (const z of [-0.7, 0.6]) {
        const arrow = new Mesh(arrowGeo, arrowMat);
        arrow.position.set(0, 0.08, z);
        g.add(arrow);
      }
    }
    root.add(g);
    return g;
  });
  // A chequered line: an arch would hide the cars from up here.
  const chequers: Quad[] = [];
  for (let row = 0; row < 3; row++) {
    for (let col = 0; col < ROAD_HALF * 2; col++) {
      const color = new Color((row + col) % 2 ? COLORS.ink : COLORS.surface);
      chequers.push({ x0: col - ROAD_HALF, x1: col + 1 - ROAD_HALF, z0: -row - 1, z1: -row, y: 0.02, color });
    }
  }
  const finish = new Mesh(quads(chequers), new MeshBasicMaterial({ vertexColors: true }));
  root.add(finish);

  /* ---- roadside ---- */
  const tentGeo = new ConeGeometry(1.7, 1.3, 4);
  const wallGeo = new BoxGeometry(2, 1.3, 2);
  const poleGeo = new CylinderGeometry(0.07, 0.07, 3.4, 6);
  const flagGeo = new BoxGeometry(1.1, 0.7, 0.06);
  const loud = [ACCENTS.coral.base, ACCENTS.blue.base, ACCENTS.orange.base, ACCENTS.purple.base].map(lambert);
  const tent = (i: number) => {
    const g = new Group();
    const roof = new Mesh(tentGeo, loud[i % loud.length]);
    roof.rotation.y = Math.PI / 4;
    roof.position.y = 1.95;
    const wall = new Mesh(wallGeo, white);
    wall.position.y = 0.65;
    g.add(wall, roof);
    return g;
  };
  const flag = (i: number) => {
    const g = new Group();
    const pole = new Mesh(poleGeo, white);
    pole.position.y = 1.7;
    const cloth = new Mesh(flagGeo, loud[(i + 1) % loud.length]);
    // Flies along the road, flat to the camera.
    cloth.rotation.y = Math.PI / 2;
    cloth.position.set(0, 3, 0.55);
    g.add(pole, cloth);
    return g;
  };
  const rows = Array.from({ length: ROWS }, (_, i) => {
    const g = new Group();
    // Only beyond the road: on the near side they would stand in front of it.
    const tree = models.scenery[i % models.scenery.length];
    const close = i % 3 === 1 ? tent(i) : i % 3 === 2 ? flag(i) : model(tree.name, tree.size, tree.fit, i);
    close.position.set(-near * (ROAD_HALF + 3 + (i % 2)), 0, 0);
    const back = models.scenery[(i + 1) % models.scenery.length];
    const behind = model(back.name, back.size * 1.1, back.fit, i * 2);
    behind.position.set(-near * (ROAD_HALF + 9 + (i % 3) * 2.5), 0, -ROW_GAP / 2);
    g.add(close, behind);
    root.add(g);
    return g;
  });

  /* ---- coin sparks ---- */
  const sparks = new Group();
  const sparkGeo = new BoxGeometry(0.2, 0.2, 0.2);
  for (let i = 0; i < SPARKS; i++) sparks.add(new Mesh(sparkGeo, coinMat));
  sparks.visible = false;
  root.add(sparks);
  let coins = 0;
  let sparkAt = -Infinity;

  let yaw = 0;
  let time = 0;
  let fov = FOV;
  const inView = (ds: number) => ds < AHEAD && ds > -BEHIND;

  const update: RoadScene['update'] = (w, dt, camera, framing) => {
    time += dt;
    ground.position.z = w.s % PATTERN;
    const span = ROWS * ROW_GAP;
    rows.forEach((row, i) => {
      row.position.z = BEHIND - ((((i * ROW_GAP - w.s) % span) + span) % span);
    });

    const boosting = w.phase === 'racing' && w.elapsed < w.boostUntil;
    const wobble = Math.sin(w.elapsed * 0.055) * w.shake;
    yaw += (Math.max(-0.4, Math.min(0.4, -w.vx * 0.045)) - yaw) * Math.min(1, dt * 12);
    player.g.position.set(w.x + wobble * 0.25, Math.abs(wobble) * 0.15, 0);
    player.body.rotation.y = yaw;
    player.body.rotation.z = Math.max(-0.14, Math.min(0.14, w.vx * -0.012));
    // Grass is bumpy.
    player.body.position.y = w.speed > 1 ? Math.sin(time * (w.onGrass ? 34 : 22)) * (w.onGrass ? 0.09 : 0.02) : 0;
    flame.visible = boosting;
    flame.scale.y = 1 + Math.sin(time * 40) * 0.25;

    const place = (g: Object3D, s: number, x: number) => {
      const z = w.s - s;
      g.position.set(x, 0, z);
      g.visible = inView(-z);
    };
    w.rivals.forEach((r, i) => place(rivals[i], r.s, r.x));
    w.trucks.forEach((t, i) => place(trucks[i], t.s, t.x));

    w.obstacles.forEach((o, i) => {
      const g = obstacles[i];
      const t = o.hitAt === null ? 0 : (w.elapsed - o.hitAt) / 1000;
      const barrel = o.kind === 'barrel';
      g.visible = inView(o.s - w.s) && (barrel || t * 1000 < FLY_MS);
      if (!g.visible) return;
      if (barrel) {
        // Heavy: it rocks and settles where it stood.
        g.position.set(o.x, 0, w.s - o.s);
        g.rotation.z = -o.dir * Math.sin(t * 16) * 0.22 * Math.exp(-t * 4);
        return;
      }
      // Light: a cone hops out of the way, tumbling.
      g.position.set(o.x + o.dir * 5 * t, Math.max(0, 4 * t - 9 * t * t), w.s - o.s - 10 * t);
      g.rotation.set(-t * 6, 0, -o.dir * t * 5);
    });
    w.pickups.forEach((p, i) => {
      const g = pickups[i];
      g.visible = !p.taken && inView(p.s - w.s);
      if (!g.visible) return;
      g.position.set(p.x, 0, w.s - p.s);
      if (p.kind === 'coin' && !(g.children[0] instanceof Group)) g.rotation.y = time * 3;
    });
    finish.position.z = w.s - track.length;
    finish.visible = inView(track.length - w.s);

    if (w.coins > coins) sparkAt = w.elapsed;
    coins = w.coins;
    const k = (w.elapsed - sparkAt) / SPARK_MS;
    sparks.visible = k < 1;
    if (sparks.visible) {
      sparks.position.set(w.x, 1.2, -0.5);
      sparks.children.forEach((c, i) => {
        const a = (i / SPARKS) * Math.PI * 2;
        c.position.set(Math.cos(a) * 2.2 * k, 2.4 * k - 2 * k * k, Math.sin(a) * 1.2 * k);
        c.scale.setScalar(1 - k);
      });
    }

    camera.position.set(near * (framing.aside - LOOK_UP), framing.height + Math.abs(wobble) * 0.2, -framing.ahead);
    camera.lookAt(-near * LOOK_UP, 0, -framing.ahead);
    signs.forEach((sign) => sign.quaternion.copy(camera.quaternion));
    fov += ((boosting ? FOV + 1.5 : FOV) - fov) * Math.min(1, dt * 4);
    if (Math.abs(camera.fov - fov) > 0.03) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
  };

  return {
    root,
    dress: (scene) => {
      scene.background = mix(theme.ground, theme.groundPatch, 0.5);
    },
    update,
    dispose: () => {
      alive = false;
      const shared = new Set<Material | BufferGeometry>();
      root.traverse((o) => {
        // Loaded models share their buffers with the cache; leave those alone.
        if (!(o instanceof Mesh) || o.userData.cached) return;
        shared.add(o.geometry);
        for (const m of Array.isArray(o.material) ? o.material : [o.material]) shared.add(m);
      });
      shared.forEach((r) => r.dispose());
    },
  };
}

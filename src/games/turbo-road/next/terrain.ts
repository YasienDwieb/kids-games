/* The ground of a whole drive: grass, road, kerbs, bridges and ramps. Built
   once in pieces, so the renderer skips what is off screen and nothing is
   rebuilt while driving. Coordinates: x across, y up, z = -s. */
import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshBasicMaterial } from 'three';
import { ACCENTS, COLORS } from '@/sdk';
import type { RoadTheme } from '../types';
import { ROAD_HALF } from './constants';
import { RAMP_H, RAMP_HALF, RAMP_LEN, halfWidthAt, heightAt, slopeAt } from './shape';
import type { Shape, Track } from './types';

export const mix = (a: string, b: string, k: number) => new Color(a).lerp(new Color(b), k);

const SLICE = 2;
const PIECE = 48;
/** The painted bands, in metres. */
const BAND = 4;
const BEFORE = 40;
const AFTER = 90;
const WATER_Y = -1.5;
const BANK = 4;

/** How far the ground drops below the road: only at a bridge's water. */
export function dipAt(shape: Shape, s: number): number {
  let k = 0;
  for (const b of shape.bridges) {
    const inside = Math.min(s - b.s, b.s + b.length - s);
    k = Math.max(k, Math.min(1, Math.max(0, inside / BANK)));
  }
  return k * 2.4;
}

type Point = readonly [x: number, y: number, s: number];

export function paint() {
  const pos: number[] = [];
  const col: number[] = [];
  /** Corners in order around the shape. */
  const quad = (a: Point, b: Point, c: Point, d: Point, color: Color) => {
    for (const [x, y, s] of [a, b, c, a, c, d]) {
      pos.push(x, y, -s);
      col.push(color.r, color.g, color.b);
    }
  };
  const done = () => {
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    return g;
  };
  return { quad, done };
}

export function createTerrain(track: Track, theme: RoadTheme): Group {
  const { shape } = track;
  const root = new Group();
  const flat = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide });
  const grass = [mix(theme.ground, theme.groundPatch, 0.5), mix(theme.ground, theme.groundPatch, 0.55)];
  // Only just different: strong stripes sliding past are tiring to look at.
  const road = [mix(theme.road, '#FFFFFF', 0.12), mix(theme.road, '#FFFFFF', 0.135)];
  const planks = [mix(ACCENTS.orange.tint, theme.road, 0.35), mix(ACCENTS.orange.tint, theme.road, 0.42)];
  const beam = mix(ACCENTS.orange.deep, theme.road, 0.5);
  const kerb = [new Color(ACCENTS.coral.base), new Color(theme.dash)];
  const line = new Color(theme.dash);
  const water = new Color(ACCENTS.blue.base);
  const foam = mix(ACCENTS.blue.base, COLORS.surface, 0.35);

  for (let from = -BEFORE; from < track.length + AFTER; from += PIECE) {
    const { quad, done } = paint();
    for (let s0 = from; s0 < from + PIECE; s0 += SLICE) {
      const s1 = s0 + SLICE;
      const band = Math.floor(s0 / BAND) & 1;
      const [y0, y1] = [heightAt(shape, s0), heightAt(shape, s1)];
      const [d0, d1] = [dipAt(shape, s0), dipAt(shape, s1)];
      const [h0, h1] = [halfWidthAt(shape, s0), halfWidthAt(shape, s1)];
      const bridge = d0 > 0 || d1 > 0;
      // The slope facing the light is brighter, so a hill reads as a hill.
      const light = 1 + slopeAt(shape, s0 + SLICE / 2) * 1.1;
      const lit = (c: Color) => (light === 1 ? c : c.clone().multiplyScalar(light));
      const across = (a0: number, b0: number, a1: number, b1: number, up: number, color: Color) =>
        quad([a0, y0 + up, s0], [b0, y0 + up, s0], [b1, y1 + up, s1], [a1, y1 + up, s1], lit(color));

      quad([-110, y0 - d0 - 0.04, s0], [110, y0 - d0 - 0.04, s0], [110, y1 - d1 - 0.04, s1], [-110, y1 - d1 - 0.04, s1], lit(grass[band]));
      across(-h0, h0, -h1, h1, 0, (bridge ? planks : road)[bridge ? (s0 / SLICE) & 1 : band]);
      if (bridge) {
        quad([-110, WATER_Y, s0], [110, WATER_Y, s0], [110, WATER_Y, s1], [-110, WATER_Y, s1], (s0 / SLICE) % 5 === 0 ? foam : water);
      }
      for (const side of [-1, 1]) {
        const out = side * 0.65;
        if (bridge) {
          // A rail with a side to it, and the deck's edge down to the water.
          quad([side * h0, 0.7, s0], [side * h0 + out / 2, 0.7, s0], [side * h1 + out / 2, 0.7, s1], [side * h1, 0.7, s1], kerb[band]);
          quad([side * h0, 0.45, s0], [side * h0, 0.7, s0], [side * h1, 0.7, s1], [side * h1, 0.45, s1], kerb[band]);
          quad([side * h0 + out / 2, 0.45, s0], [side * h0 + out / 2, 0.7, s0], [side * h1 + out / 2, 0.7, s1], [side * h1 + out / 2, 0.45, s1], kerb[band]);
          quad([side * h0, 0, s0], [side * h0, -d0, s0], [side * h1, -d1, s1], [side * h1, 0, s1], beam);
        } else {
          across(side * h0, side * h0 + out, side * h1, side * h1 + out, 0.03, kerb[band]);
          across(side * (h0 - 0.45), side * (h0 - 0.27), side * (h1 - 0.45), side * (h1 - 0.27), 0.015, line);
        }
      }
    }
    root.add(new Mesh(done(), flat));
  }

  const { quad, done } = paint();
  const top = new Color(ACCENTS.purple.base);
  const topAlt = mix(ACCENTS.purple.base, COLORS.surface, 0.18);
  const wall = new Color(ACCENTS.purple.deep);
  const white = new Color(COLORS.surface);
  for (const r of shape.ramps) {
    const y = heightAt(shape, r.s);
    const at = (d: number) => y + 0.03 + (RAMP_H * d) / RAMP_LEN;
    const [a, b] = [r.x - RAMP_HALF, r.x + RAMP_HALF];
    for (let d = 0; d < RAMP_LEN; d++) {
      quad([a, at(d), r.s + d], [b, at(d), r.s + d], [b, at(d + 1), r.s + d + 1], [a, at(d + 1), r.s + d + 1], d % 2 ? topAlt : top);
    }
    for (const x of [a, b]) quad([x, y, r.s], [x, y, r.s + RAMP_LEN], [x, at(RAMP_LEN), r.s + RAMP_LEN], [x, at(0), r.s], wall);
    quad([a, y, r.s + RAMP_LEN], [b, y, r.s + RAMP_LEN], [b, at(RAMP_LEN), r.s + RAMP_LEN], [a, at(RAMP_LEN), r.s + RAMP_LEN], wall);
    // Chevrons pointing the way.
    for (const d of [0.8, 2.6]) {
      for (const side of [-1, 1]) {
        const tip = d + 1.2;
        quad(
          [r.x, at(tip) + 0.02, r.s + tip], [r.x, at(tip + 0.7) + 0.02, r.s + tip + 0.7],
          [r.x + side * 1.5, at(d + 0.7) + 0.02, r.s + d + 0.7], [r.x + side * 1.5, at(d) + 0.02, r.s + d], white,
        );
      }
    }
  }
  // A chequered line: an arch would hide the cars from up here.
  const ink = new Color(COLORS.ink);
  for (let row = 0; row < 3; row++) {
    for (let c = -ROAD_HALF; c < ROAD_HALF; c++) {
      const s = track.length + row;
      quad([c, 0.02, s], [c + 1, 0.02, s], [c + 1, 0.02, s + 1], [c, 0.02, s + 1], (row + c + ROAD_HALF) % 2 ? ink : white);
    }
  }
  root.add(new Mesh(done(), flat));
  return root;
}

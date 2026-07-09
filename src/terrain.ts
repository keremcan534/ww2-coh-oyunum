import type { SeededTerrain } from './types';
import { ARENA_WIDTH, ARENA_HEIGHT } from './constants';

export const MAP_WIDTH = 2400;
export const MAP_HEIGHT = 1200;

export const PLAYABLE_OFFSET_X = 0;
export const PLAYABLE_OFFSET_Y = 0;

export function createRandom(seed: number) {
  let s = seed;
  return function () {
    let t = (s += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function isOnHill(playX: number, playY: number, hills: SeededTerrain['hills']): boolean {
  for (const hill of hills) {
    const dx = playX - hill.cx;
    const dy = playY - hill.cy;
    if (dx * dx + dy * dy <= hill.r * hill.r) return true;
  }
  return false;
}

export function isInsideHouse(x: number, y: number, houses: SeededTerrain['houses'], buffer = 0): boolean {
  for (const h of houses) {
    const hw = h.width / 2 + buffer;
    const hh = h.height / 2 + buffer;
    if (Math.abs(x - h.x) < hw && Math.abs(y - h.y) < hh) return true;
  }
  return false;
}

/** Seeded battlefield: flat ground, village clusters and forest pockets (hill mechanic removed). */
export function generateSeededTerrain(seed: number): SeededTerrain {
  const rand = createRandom(seed);
  const hills: SeededTerrain['hills'] = [];
  const houses: SeededTerrain['houses'] = [];
  const trees: { x: number; y: number }[] = [];

  // Three village clusters across the wider battlefield
  const villageCenters = [
    { vx: 680 + rand() * 320, vy: 280 + rand() * (ARENA_HEIGHT - 560) },
    { vx: ARENA_WIDTH * 0.48 + (rand() - 0.5) * 420, vy: 320 + rand() * (ARENA_HEIGHT - 640) },
    { vx: ARENA_WIDTH - 680 - rand() * 320, vy: 280 + rand() * (ARENA_HEIGHT - 560) },
  ];

  for (const village of villageCenters) {
    const numHouses = 4 + Math.floor(rand() * 4);
    for (let j = 0; j < numHouses; j++) {
      const hx = village.vx + (rand() - 0.5) * 220;
      const hy = village.vy + (rand() - 0.5) * 180;
      let overlap = false;
      for (const h of houses) {
        if (Math.hypot(hx - h.x, hy - h.y) < 70) {
          overlap = true;
          break;
        }
      }
      if (overlap) continue;
      houses.push({
        x: hx,
        y: hy,
        width: 44 + rand() * 28,
        height: 36 + rand() * 18,
        type: Math.floor(rand() * 3),
        angle: (rand() - 0.5) * 28,
      });
    }
  }

  // Forest pockets near maps edges / ridge flanks
  const pockets = 5 + Math.floor(rand() * 4);
  for (let p = 0; p < pockets; p++) {
    const px = 120 + rand() * (ARENA_WIDTH - 240);
    const py = rand() < 0.55
      ? 60 + rand() * 180
      : ARENA_HEIGHT - 60 - rand() * 180;
    const count = 6 + Math.floor(rand() * 10);
    for (let t = 0; t < count; t++) {
      const tx = px + (rand() - 0.5) * 160;
      const ty = py + (rand() - 0.5) * 120;
      if (tx < 20 || tx > ARENA_WIDTH - 20 || ty < 20 || ty > ARENA_HEIGHT - 20) continue;
      if (isInsideHouse(tx, ty, houses, 30)) continue;
      trees.push({ x: tx, y: ty });
    }
  }

  // Sparse fill trees
  const filler = 18 + Math.floor(rand() * 18);
  for (let i = 0; i < filler; i++) {
    const tx = 40 + rand() * (ARENA_WIDTH - 80);
    const ty = 40 + rand() * (ARENA_HEIGHT - 80);
    if (isInsideHouse(tx, ty, houses, 24)) continue;
    // Keep a clearer horizontal approach corridor in the mid band
    if (ty > ARENA_HEIGHT * 0.35 && ty < ARENA_HEIGHT * 0.65 && rand() < 0.55) continue;
    trees.push({ x: tx, y: ty });
  }

  // Scattered snow-capped rocks — the open ground between clusters read as
  // empty otherwise, especially once trees thin out for the approach lane.
  const rocks: { x: number; y: number; size: number }[] = [];
  const rockCount = 34 + Math.floor(rand() * 22);
  for (let i = 0; i < rockCount; i++) {
    const rx = 60 + rand() * (ARENA_WIDTH - 120);
    const ry = 40 + rand() * (ARENA_HEIGHT - 80);
    if (isInsideHouse(rx, ry, houses, 20)) continue;
    let tooCloseToTree = false;
    for (const t of trees) {
      if (Math.hypot(rx - t.x, ry - t.y) < 16) { tooCloseToTree = true; break; }
    }
    if (tooCloseToTree) continue;
    rocks.push({ x: rx, y: ry, size: 10 + rand() * 12 });
  }

  return { seed, hills, houses, trees, rocks };
}

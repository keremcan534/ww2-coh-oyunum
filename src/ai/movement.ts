import type { Unit, Squad } from '../types';
import {
  ARENA_HEIGHT,
  SECTOR_COUNT,
  defenseLineX,
  sectorRightEdge,
} from '../constants';

function findTentLocal(units: Unit[]): Unit | undefined {
  return units.find(u => u.team === 'player' && u.unitClass === 'medical_tent' && u.hp > 0);
}

export const FORMATION_OFFSETS = [
  { x: 0, y: 0 },
  { x: 16, y: -34 },
  { x: -16, y: 34 },
  { x: 18, y: 34 },
  { x: -18, y: -34 },
  { x: 0, y: 62 },
];

export const PRESSURE_YIELD_SPEED = 28;
export const SLOT_RECOVER_SPEED = 55;

/**
 * Deterministic per-squad spread so multiple squads sharing a line/lane don't
 * converge onto the exact same point. Every squad computes slotX from the
 * same defenseLineX(front) and slotY from only a handful of fixed bands, so
 * without this, member-index-0 of every squad lands on the identical pixel —
 * a permanent shove-and-jitter pileup that looks like units "stuck" on the line.
 */
export function squadLaneJitter(squadId: string): { x: number; y: number } {
  let h = 0;
  for (let i = 0; i < squadId.length; i++) h = (Math.imul(h, 31) + squadId.charCodeAt(i)) | 0;
  // Avalanche (Murmur3 fmix32) — a plain rolling hash barely changes between
  // sequential ids like "squad-41"/"squad-42", which produced near-identical
  // jitter for adjacent squads. This scrambles the bits so it doesn't.
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35);
  h ^= h >>> 16;
  const u = h >>> 0;
  return {
    x: (u % 161) - 80,
    y: ((u >>> 9) % 91) - 45,
  };
}

export function moveToward(unit: Unit, tx: number, ty: number, speed: number, delta: number): number {
  const dx = tx - unit.x;
  const dy = ty - unit.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return len;
  const step = Math.min(len, speed * delta);
  unit.x += (dx / len) * step;
  unit.y += (dy / len) * step;
  return len - step;
}

export function lerpAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

/** Short local pullback just behind the defense line. */
export function localRetreatPoint(squad: Squad, frontSector: number): { x: number; y: number } {
  return {
    x: Math.min(sectorRightEdge(frontSector) - 60, squad.slotX + 260),
    y: squad.slotY,
  };
}

/** Full withdrawal to medical tent (routing / near-wipe only). */
export function rearRallyPoint(squad: Squad, units: Unit[], frontSector: number): { x: number; y: number } {
  const tent = findTentLocal(units);
  if (tent) {
    return {
      x: tent.x - 55,
      y: Math.max(140, Math.min(ARENA_HEIGHT - 140, tent.y + (squad.slotY - ARENA_HEIGHT / 2) * 0.5)),
    };
  }
  const rearSector = Math.min(SECTOR_COUNT, frontSector + 1);
  return { x: sectorRightEdge(rearSector) - 120, y: squad.slotY };
}

/** Rally to the sector we will defend (used on sector fallback + manual retreat). */
export function defenseLineRally(squad: Squad, frontSector: number): { x: number; y: number } {
  const j = squadLaneJitter(squad.id);
  return {
    x: defenseLineX(frontSector) + j.x,
    y: squad.slotY + j.y,
  };
}

/** Yield east under pressure; recover west toward ideal line when calm. */
export function updateSlotX(
  squad: Squad,
  frontSector: number,
  pressure: number,
  yielding: boolean,
  delta: number,
): void {
  const ideal = defenseLineX(frontSector) + squadLaneJitter(squad.id).x;
  const maxEast = sectorRightEdge(frontSector) - 80;
  if (yielding) {
    squad.slotX = Math.min(maxEast, squad.slotX + PRESSURE_YIELD_SPEED * delta);
  } else if (pressure < 1.4 && squad.slotX > ideal + 8) {
    squad.slotX = Math.max(ideal, squad.slotX - SLOT_RECOVER_SPEED * delta);
  }
}

/** Controlled westward push while advancing (not parked forever on the blue line). */
export function advancingPostX(squad: Squad, memberIndex: number, foeX: number | null): number {
  const off = FORMATION_OFFSETS[memberIndex % FORMATION_OFFSETS.length];
  let postX = squad.slotX + off.x;
  if (foeX != null && foeX < squad.slotX - 40) {
    // Creep toward the enemy up to ~120px west of the line
    postX = Math.max(foeX + 80, squad.slotX - 120) + off.x;
  }
  return postX;
}

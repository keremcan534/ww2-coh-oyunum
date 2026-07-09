import type { Unit } from '../types';
import { pickClusterTarget } from '../engine';

export type AirRunKind = 'bomb' | 'strafe';

export interface AirRun {
  id: string;
  kind: AirRunKind;
  /** Plane X travels left→right or right→left across the map */
  x: number;
  y: number;
  vx: number;
  life: number;
  maxLife: number;
  dropTimer: number;
  dropsLeft: number;
  damage: number;
  radius: number;
  targetY: number;
  targetX: number;
}

export interface AirStrikeRequest {
  x: number;
  y: number;
  radius: number;
  damage: number;
  fuse: number;
  kind: 'arty' | 'shell';
  originX: number;
  originY: number;
}

let airId = 0;

export function createBombRun(target: { x: number; y: number }, level: number): AirRun {
  airId += 1;
  return {
    id: `air-bomb-${airId}`,
    kind: 'bomb',
    x: target.x - 420,
    y: Math.max(40, target.y - 180),
    vx: 380,
    life: 0,
    maxLife: 2.4,
    dropTimer: 0.55,
    dropsLeft: 1 + Math.min(2, level),
    damage: 110 + level * 25,
    radius: 95,
    targetY: target.y,
    targetX: target.x,
  };
}

export function createStrafeRun(target: { x: number; y: number }, level: number): AirRun {
  airId += 1;
  return {
    id: `air-strafe-${airId}`,
    kind: 'strafe',
    x: target.x - 380,
    y: Math.max(50, target.y - 90),
    vx: 520,
    life: 0,
    maxLife: 1.8,
    dropTimer: 0.2,
    dropsLeft: 5 + Math.min(3, level - 1),
    damage: 42 + (level - 1) * 8,
    radius: 40,
    targetY: target.y,
    targetX: target.x,
  };
}

export interface AirSupportState {
  runs: AirRun[];
  bombTimer: number;
  strafeTimer: number;
}

export function createAirSupportState(): AirSupportState {
  return { runs: [], bombTimer: 4, strafeTimer: 6 };
}

export function tickAirSupport(
  state: AirSupportState,
  delta: number,
  units: Unit[],
  frontSector: number,
  airStrikeLevel: number,
  strafingLevel: number,
): AirStrikeRequest[] {
  const requests: AirStrikeRequest[] = [];

  if (airStrikeLevel > 0) {
    state.bombTimer -= delta;
    if (state.bombTimer <= 0) {
      const target = pickClusterTarget(units, 'enemy', frontSector);
      if (target) {
        state.runs.push(createBombRun(target, airStrikeLevel));
        state.bombTimer = Math.max(8, 20 - (airStrikeLevel - 1) * 3);
      } else {
        state.bombTimer = 3;
      }
    }
  }

  if (strafingLevel > 0) {
    state.strafeTimer -= delta;
    if (state.strafeTimer <= 0) {
      const target = pickClusterTarget(units, 'enemy', frontSector);
      if (target) {
        state.runs.push(createStrafeRun(target, strafingLevel));
        state.strafeTimer = Math.max(9, 16 - (strafingLevel - 1) * 2);
      } else {
        state.strafeTimer = 3;
      }
    }
  }

  for (const run of state.runs) {
    run.life += delta;
    run.x += run.vx * delta;
    run.dropTimer -= delta;

    if (run.dropTimer <= 0 && run.dropsLeft > 0) {
      if (run.kind === 'bomb') {
        const ox = run.x;
        const oy = run.y;
        requests.push({
          x: run.targetX + (Math.random() - 0.5) * 30,
          y: run.targetY + (Math.random() - 0.5) * 24,
          radius: run.radius,
          damage: run.damage,
          fuse: 0.85,
          kind: 'arty',
          originX: ox,
          originY: oy,
        });
        run.dropsLeft -= 1;
        run.dropTimer = 0.35;
      } else {
        const k = 5 - run.dropsLeft;
        requests.push({
          x: run.targetX - 90 + k * 45,
          y: run.targetY + (Math.random() - 0.5) * 40,
          radius: run.radius,
          damage: run.damage,
          fuse: 0.35,
          kind: 'shell',
          originX: run.x,
          originY: run.y,
        });
        run.dropsLeft -= 1;
        run.dropTimer = 0.12;
      }
    }
  }

  state.runs = state.runs.filter(r => r.life < r.maxLife && r.x < 7000);
  return requests;
}

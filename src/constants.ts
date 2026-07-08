import type { Unit, Upgrade, UnitClass, SquadType } from './types';
import { createRandom } from './terrain';

export const ARENA_WIDTH = 2400;
export const ARENA_HEIGHT = 1200;
export const STARTING_GOLD = 200;
export const SECTOR_WIDTH = 800;
export const SECTOR_COUNT = 3;

export const TOTAL_WAVES = 8;
export const WAVE_INTERVAL = 32;      // seconds between waves
export const PASSIVE_INCOME = 4;      // gold per second during battle
export const KILL_BOUNTY = 8;         // gold per enemy kill

export const UNIT_COSTS: Record<UnitClass, number> = {
  swordsman: 15,
  archer: 20,
  cavalry: 30,
  engineer: 15,
  bunker: 150,
  barbed_wire: 15,
  tank_trap: 25,
  mine_2x2: 40,
  mine_single: 15,
  sandbag: 12,
  trench: 25,
  foxhole: 18,
};

export const BASE_STATS: Record<UnitClass, Omit<Unit, 'id' | 'team' | 'x' | 'y' | 'attackCooldown' | 'upgradeApplied'>> = {
  swordsman: { unitClass: 'swordsman', hp: 120, maxHp: 120, attack: 18, armor: 5, speed: 60, range: 250, maxCooldown: 1.0 },
  archer: { unitClass: 'archer', hp: 70, maxHp: 70, attack: 26, armor: 2, speed: 50, range: 300, maxCooldown: 1.2 },
  cavalry: { unitClass: 'cavalry', hp: 150, maxHp: 150, attack: 22, armor: 6, speed: 120, range: 150, maxCooldown: 0.8 },
  engineer: { unitClass: 'engineer', hp: 90, maxHp: 90, attack: 10, armor: 3, speed: 75, range: 200, maxCooldown: 1.1 },
  bunker: { unitClass: 'bunker', hp: 500, maxHp: 500, attack: 28, armor: 15, speed: 0, range: 250, maxCooldown: 0.2 },
  barbed_wire: { unitClass: 'barbed_wire', hp: 200, maxHp: 200, attack: 2, armor: 5, speed: 0, range: 40, maxCooldown: 0.5 },
  tank_trap: { unitClass: 'tank_trap', hp: 400, maxHp: 400, attack: 0, armor: 20, speed: 0, range: 0, maxCooldown: 999 },
  mine_2x2: { unitClass: 'mine_2x2', hp: 10, maxHp: 10, attack: 200, armor: 0, speed: 0, range: 60, maxCooldown: 999 },
  mine_single: { unitClass: 'mine_single', hp: 10, maxHp: 10, attack: 150, armor: 0, speed: 0, range: 40, maxCooldown: 999 },
  sandbag: { unitClass: 'sandbag', hp: 180, maxHp: 180, attack: 0, armor: 8, speed: 0, range: 0, maxCooldown: 999 },
  trench: { unitClass: 'trench', hp: 250, maxHp: 250, attack: 0, armor: 12, speed: 0, range: 0, maxCooldown: 999 },
  foxhole: { unitClass: 'foxhole', hp: 120, maxHp: 120, attack: 0, armor: 10, speed: 0, range: 0, maxCooldown: 999 },
};

export interface SquadDef {
  label: string;
  desc: string;
  cost: number;
  buildTime: number;
  size: number;
  memberClass: UnitClass;
}

export const SQUAD_DEFS: Record<SquadType, SquadDef> = {
  rifle: { label: 'RIFLE SQUAD', desc: '5 riflemen — line infantry', cost: 50, buildTime: 10, size: 5, memberClass: 'swordsman' },
  mg: { label: 'MG TEAM', desc: '3-man machine gun team', cost: 70, buildTime: 14, size: 3, memberClass: 'archer' },
  assault: { label: 'ASSAULT SQUAD', desc: '4 SMG shock troops', cost: 80, buildTime: 12, size: 4, memberClass: 'cavalry' },
  engineer: { label: 'ENGINEERS', desc: '3 sappers — auto-build sandbags', cost: 40, buildTime: 8, size: 3, memberClass: 'engineer' },
};

export const UPGRADES: Record<UnitClass, Upgrade[]> = {
  swordsman: [], archer: [], cavalry: [], engineer: [], bunker: [],
  barbed_wire: [], tank_trap: [], mine_2x2: [], mine_single: [],
  sandbag: [], trench: [], foxhole: [],
};

export const STRUCTURE_CLASSES = new Set<UnitClass>([
  'bunker', 'barbed_wire', 'tank_trap', 'mine_2x2', 'mine_single', 'sandbag', 'trench', 'foxhole',
]);

export const COVER_CLASSES = new Set<UnitClass>(['sandbag', 'trench', 'foxhole', 'bunker']);

export function getSector(x: number): 1 | 2 | 3 {
  return Math.min(3, Math.max(1, Math.floor(x / SECTOR_WIDTH) + 1)) as 1 | 2 | 3;
}

export function sectorCenterX(sector: number): number {
  return (sector - 0.5) * SECTOR_WIDTH;
}

export function sectorLeftEdge(sector: number): number {
  return (sector - 1) * SECTOR_WIDTH;
}

export function sectorRightEdge(sector: number): number {
  return sector * SECTOR_WIDTH;
}

/** Defense line the AI holds inside the given front sector */
export function defenseLineX(frontSector: number): number {
  return sectorLeftEdge(frontSector) + 320;
}

const ENEMY_CLASSES: UnitClass[] = ['swordsman', 'archer', 'cavalry'];

/** Enemy wave: spawns at the far LEFT edge and pushes east. */
export function generateEnemyWave(seed: number, wave: number, budget: number): Unit[] {
  const rand = createRandom(seed * 97 + wave * 131);
  const enemies: Unit[] = [];
  let spent = 0;
  let guard = 0;

  while (spent < budget && guard < 100) {
    guard += 1;
    const unitClass = ENEMY_CLASSES[Math.floor(rand() * ENEMY_CLASSES.length)];
    const cost = UNIT_COSTS[unitClass];
    if (spent + cost > budget) break;

    const stats = BASE_STATS[unitClass];
    const x = 30 + rand() * 130;
    const y = 90 + rand() * (ARENA_HEIGHT - 180);
    enemies.push({
      id: `enemy-w${wave}-${enemies.length}-${Math.floor(rand() * 1e6)}`,
      team: 'enemy',
      unitClass,
      x, y,
      hp: stats.hp,
      maxHp: stats.maxHp,
      attack: stats.attack,
      armor: stats.armor,
      speed: stats.speed,
      range: stats.range,
      maxCooldown: stats.maxCooldown,
      attackCooldown: rand() * 400,
      aiPersonality: 'aggressive',
      aiHomeX: x,
      aiHomeY: y,
    });
    spent += cost;
  }

  return enemies;
}

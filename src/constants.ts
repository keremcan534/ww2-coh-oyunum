import type { Unit, Upgrade, UnitClass, SquadType } from './types';
import { createRandom } from './terrain';

export const SECTOR_WIDTH = 1000;
export const SECTOR_COUNT = 6;
export const ARENA_WIDTH = SECTOR_WIDTH * SECTOR_COUNT;
export const ARENA_HEIGHT = 1200;
export const STARTING_GOLD = 200;

// Enemy HQ — inaccessible strip on the far left
export const ENEMY_HQ_WIDTH = 100;
export const ENEMY_SPAWN_MIN_X = ENEMY_HQ_WIDTH + 30;
export const ENEMY_SPAWN_MAX_X = 210;

/** X inside the inaccessible enemy HQ strip */
export function enemyHqSpawnX(roll: number): number {
  return 18 + roll * (ENEMY_HQ_WIDTH - 36);
}

export function playerSafeZoneMinX(): number {
  return sectorLeftEdge(SECTOR_COUNT) + SECTOR_WIDTH * 0.45;
}

export const ENEMY_MANPOWER = 1800;
export const FIELD_LIMIT_BASE = 18;
export const FIELD_LIMIT_PER_SECTOR = 10;
export const ENEMY_GROUP_INTERVAL = 5;
export const PASSIVE_INCOME = 4;
export const MG_SETUP_TIME = 1.5;
export const BATTLE_DEPLOY_BOOST_SEC = 1;
export const KILL_BOUNTY = 8;

export const UNIT_COSTS: Record<UnitClass, number> = {
  rifleman: 15,
  mg_gunner: 20,
  assault_trooper: 30,
  at_infantry: 22,
  engineer: 15,
  medic: 15,
  bunker: 150,
  field_gun: 120,
  medical_tent: 0,
  enemy_mortar: 0,
  enemy_artillery: 0,
  barbed_wire: 15,
  tank_trap: 25,
  mine_2x2: 40,
  mine_single: 15,
  sandbag: 12,
  trench: 25,
  foxhole: 18,
  light_tank: 130,
  mg_assistant: 12,
  deployed_mg: 0,
};

export const BASE_STATS: Record<UnitClass, Omit<Unit, 'id' | 'team' | 'x' | 'y' | 'attackCooldown' | 'upgradeApplied'>> = {
  rifleman: { unitClass: 'rifleman', hp: 120, maxHp: 120, attack: 18, armor: 5, speed: 60, range: 250, maxCooldown: 1.0 },
  mg_gunner: { unitClass: 'mg_gunner', hp: 70, maxHp: 70, attack: 26, armor: 2, speed: 50, range: 300, maxCooldown: 1.2 },
  assault_trooper: { unitClass: 'assault_trooper', hp: 150, maxHp: 150, attack: 22, armor: 6, speed: 120, range: 150, maxCooldown: 0.8 },
  at_infantry: { unitClass: 'at_infantry', hp: 100, maxHp: 100, attack: 32, armor: 4, speed: 55, range: 280, maxCooldown: 1.4 },
  engineer: { unitClass: 'engineer', hp: 90, maxHp: 90, attack: 10, armor: 3, speed: 75, range: 200, maxCooldown: 1.1 },
  medic: { unitClass: 'medic', hp: 80, maxHp: 80, attack: 0, armor: 2, speed: 80, range: 0, maxCooldown: 999 },
  bunker: { unitClass: 'bunker', hp: 500, maxHp: 500, attack: 28, armor: 15, speed: 0, range: 250, maxCooldown: 0.2 },
  field_gun: { unitClass: 'field_gun', hp: 220, maxHp: 220, attack: 55, armor: 6, speed: 0, range: 900, maxCooldown: 8 },
  medical_tent: { unitClass: 'medical_tent', hp: 800, maxHp: 800, attack: 0, armor: 10, speed: 0, range: 0, maxCooldown: 999 },
  enemy_mortar: { unitClass: 'enemy_mortar', hp: 180, maxHp: 180, attack: 38, armor: 4, speed: 0, range: 1100, maxCooldown: 8.5 },
  enemy_artillery: { unitClass: 'enemy_artillery', hp: 220, maxHp: 220, attack: 55, armor: 5, speed: 0, range: 1400, maxCooldown: 11 },
  barbed_wire: { unitClass: 'barbed_wire', hp: 200, maxHp: 200, attack: 2, armor: 5, speed: 0, range: 40, maxCooldown: 0.5 },
  tank_trap: { unitClass: 'tank_trap', hp: 400, maxHp: 400, attack: 0, armor: 20, speed: 0, range: 0, maxCooldown: 999 },
  mine_2x2: { unitClass: 'mine_2x2', hp: 10, maxHp: 10, attack: 200, armor: 0, speed: 0, range: 60, maxCooldown: 999 },
  mine_single: { unitClass: 'mine_single', hp: 10, maxHp: 10, attack: 150, armor: 0, speed: 0, range: 40, maxCooldown: 999 },
  sandbag: { unitClass: 'sandbag', hp: 180, maxHp: 180, attack: 0, armor: 8, speed: 0, range: 0, maxCooldown: 999 },
  trench: { unitClass: 'trench', hp: 250, maxHp: 250, attack: 0, armor: 12, speed: 0, range: 0, maxCooldown: 999 },
  foxhole: { unitClass: 'foxhole', hp: 120, maxHp: 120, attack: 0, armor: 10, speed: 0, range: 0, maxCooldown: 999 },
  light_tank: { unitClass: 'light_tank', hp: 380, maxHp: 380, attack: 38, armor: 14, speed: 48, range: 240, maxCooldown: 1.4 },
  mg_assistant: { unitClass: 'mg_assistant', hp: 90, maxHp: 90, attack: 14, armor: 4, speed: 58, range: 220, maxCooldown: 1.1 },
  deployed_mg: { unitClass: 'deployed_mg', hp: 120, maxHp: 120, attack: 26, armor: 3, speed: 0, range: 300, maxCooldown: 1.2 },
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
  rifle: { label: 'RIFLE SQUAD', desc: '5 riflemen — line infantry', cost: 50, buildTime: 6, size: 5, memberClass: 'rifleman' },
  mg: { label: 'MG TEAM', desc: '1 MG + 2 assistants — crew can recover gun', cost: 70, buildTime: 8, size: 3, memberClass: 'mg_assistant' },
  assault: { label: 'ASSAULT SQUAD', desc: '4 SMG shock troops', cost: 80, buildTime: 7, size: 4, memberClass: 'assault_trooper' },
  at: { label: 'AT TEAM', desc: '3 anti-tank riflemen — vs armor', cost: 65, buildTime: 7, size: 3, memberClass: 'at_infantry' },
  tank: { label: 'LIGHT TANK', desc: '1 armored tank — breaks enemy lines', cost: 130, buildTime: 8, size: 1, memberClass: 'light_tank' },
  engineer: { label: 'ENGINEERS', desc: '3 sappers — build cover in rear sector', cost: 40, buildTime: 5, size: 3, memberClass: 'engineer' },
  medic: { label: 'MEDICS', desc: '3 medics — boost tent healing', cost: 45, buildTime: 5, size: 3, memberClass: 'medic' },
};

export const UPGRADES: Record<UnitClass, Upgrade[]> = {
  rifleman: [], mg_gunner: [], mg_assistant: [], deployed_mg: [], assault_trooper: [], at_infantry: [], engineer: [], medic: [], light_tank: [],
  bunker: [], field_gun: [], medical_tent: [], enemy_mortar: [], enemy_artillery: [],
  barbed_wire: [], tank_trap: [], mine_2x2: [], mine_single: [],
  sandbag: [], trench: [], foxhole: [],
};

export const STRUCTURE_CLASSES = new Set<UnitClass>([
  'bunker', 'field_gun', 'medical_tent', 'enemy_mortar', 'enemy_artillery', 'deployed_mg', 'barbed_wire', 'tank_trap',
  'mine_2x2', 'mine_single', 'sandbag', 'trench', 'foxhole',
]);

export const COVER_CLASSES = new Set<UnitClass>(['sandbag', 'trench', 'foxhole', 'bunker']);

export const HIGH_VALUE_TARGETS = new Set<UnitClass>(['mg_gunner', 'deployed_mg', 'bunker', 'field_gun', 'at_infantry', 'light_tank']);

export function getSector(x: number): number {
  return Math.min(SECTOR_COUNT, Math.max(1, Math.floor(x / SECTOR_WIDTH) + 1));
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

export function defenseLineX(frontSector: number): number {
  return sectorLeftEdge(frontSector) + 400;
}

export function enemyHqCenterY(): number {
  return ARENA_HEIGHT / 2;
}

export interface PlayerArmySnapshot {
  tanks: number;
  mg: number;
  bunkers: number;
  fieldGuns: number;
  assault: number;
  at: number;
  riflemen: number;
  totalCombat: number;
}

export function scanPlayerArmy(units: Unit[]): PlayerArmySnapshot {
  const p = units.filter(u => u.team === 'player' && u.hp > 0);
  const combat = p.filter(u => !STRUCTURE_CLASSES.has(u.unitClass) || u.unitClass === 'deployed_mg');
  return {
    tanks: p.filter(u => u.unitClass === 'light_tank').length,
    mg: p.filter(u => u.unitClass === 'mg_gunner' || u.unitClass === 'deployed_mg').length,
    bunkers: p.filter(u => u.unitClass === 'bunker').length,
    fieldGuns: p.filter(u => u.unitClass === 'field_gun').length,
    assault: p.filter(u => u.unitClass === 'assault_trooper').length,
    at: p.filter(u => u.unitClass === 'at_infantry').length,
    riflemen: p.filter(u => u.unitClass === 'rifleman' || u.unitClass === 'mg_assistant').length,
    totalCombat: combat.length,
  };
}

type CounterTag = 'tank' | 'mg' | 'bunker' | 'horde';

interface EnemySquadTemplate {
  classes: UnitClass[];
  tag: CounterTag;
}

const ENEMY_SQUAD_TEMPLATES: EnemySquadTemplate[] = [
  { tag: 'horde', classes: ['rifleman', 'rifleman', 'rifleman', 'rifleman', 'rifleman'] },
  { tag: 'horde', classes: ['rifleman', 'rifleman', 'rifleman', 'mg_gunner', 'mg_gunner'] },
  { tag: 'mg', classes: ['assault_trooper', 'assault_trooper', 'assault_trooper', 'assault_trooper'] },
  { tag: 'mg', classes: ['assault_trooper', 'assault_trooper', 'mg_gunner', 'rifleman'] },
  { tag: 'tank', classes: ['at_infantry', 'at_infantry', 'at_infantry', 'rifleman'] },
  { tag: 'tank', classes: ['light_tank', 'rifleman', 'rifleman'] },
  { tag: 'tank', classes: ['light_tank'] },
  { tag: 'bunker', classes: ['at_infantry', 'at_infantry', 'assault_trooper', 'assault_trooper'] },
  { tag: 'bunker', classes: ['assault_trooper', 'assault_trooper', 'assault_trooper', 'mg_gunner'] },
];

function squadCost(classes: UnitClass[]): number {
  return classes.reduce((s, c) => s + UNIT_COSTS[c], 0);
}

function shouldUseCounter(poolRatio: number, rand: number): boolean {
  if (poolRatio <= 0.25) return true;
  if (poolRatio <= 0.50) return rand < 0.82;
  if (poolRatio <= 0.75) return rand < 0.45;
  return rand < 0.18;
}

function pickCounterTag(army: PlayerArmySnapshot): CounterTag {
  if (army.tanks >= 1) return 'tank';
  if (army.bunkers >= 1 || army.fieldGuns >= 1) return 'bunker';
  if (army.mg >= 2 || army.at >= 2) return 'mg';
  if (army.assault >= 3) return 'mg';
  return 'horde';
}

function pickSquadTemplate(
  rand: () => number,
  poolRatio: number,
  army: PlayerArmySnapshot,
): EnemySquadTemplate {
  const useCounter = shouldUseCounter(poolRatio, rand());
  const tag = useCounter ? pickCounterTag(army) : 'horde';
  const matches = ENEMY_SQUAD_TEMPLATES.filter(t => t.tag === tag);
  if (matches.length === 0) return ENEMY_SQUAD_TEMPLATES[0];
  return matches[Math.floor(rand() * matches.length)];
}

export interface EnemyGroupOptions {
  intensity?: number;
  frontSector?: number;
  poolRatio?: number;
  playerArmy?: PlayerArmySnapshot;
}

function makeEnemyUnit(
  unitClass: UnitClass,
  x: number,
  y: number,
  id: string,
  intensity: number,
  berserk: boolean,
): Unit {
  const stats = BASE_STATS[unitClass];
  const atkMul = berserk ? 1 + (intensity - 0.45) * 0.55 : 1;
  const spdMul = berserk ? 1 + (intensity - 0.45) * 0.45 : 1;
  return {
    id,
    team: 'enemy',
    unitClass,
    x, y,
    hp: stats.hp, maxHp: stats.maxHp,
    attack: Math.round(stats.attack * atkMul),
    armor: stats.armor,
    speed: Math.round(stats.speed * spdMul),
    range: stats.range,
    maxCooldown: berserk ? stats.maxCooldown * 0.82 : stats.maxCooldown,
    attackCooldown: Math.random() * 300,
    grenadeCooldown: 3 + Math.random() * 6,
    aiPersonality: intensity > 0.35 ? 'aggressive' : 'balanced',
    aiHomeX: x, aiHomeY: y,
    hullAngle: 0,
    treadPhase: 0,
  };
}

export function generateEnemyGroup(
  seed: number,
  groupIndex: number,
  budget: number,
  opts: EnemyGroupOptions = {},
): Unit[] {
  const rand = createRandom(seed * 97 + groupIndex * 131);
  const intensity = opts.intensity ?? 0;
  const poolRatio = opts.poolRatio ?? 1;
  const army = opts.playerArmy ?? { tanks: 0, mg: 0, bunkers: 0, fieldGuns: 0, assault: 0, at: 0, riflemen: 0, totalCombat: 0 };
  const berserk = intensity > 0.45;
  const enemies: Unit[] = [];
  let spent = 0;
  let guard = 0;

  const laneY = 140 + rand() * (ARENA_HEIGHT - 280);
  const clusterSpread = Math.max(35, 90 - intensity * 70);

  while (spent < budget - 10 && guard < 24) {
    guard += 1;
    const template = pickSquadTemplate(rand, poolRatio, army);
    const cost = squadCost(template.classes);
    if (spent + cost > budget) continue;

    const squadX = ENEMY_SPAWN_MIN_X + rand() * (ENEMY_SPAWN_MAX_X - ENEMY_SPAWN_MIN_X);
    const squadY = Math.max(80, Math.min(ARENA_HEIGHT - 80, laneY + (rand() - 0.5) * clusterSpread));

    template.classes.forEach((unitClass, i) => {
      const ox = (i % 3) * 22 - 22;
      const oy = Math.floor(i / 3) * 20 - 10;
      enemies.push(makeEnemyUnit(
        unitClass,
        squadX + ox + rand() * 8,
        squadY + oy + rand() * 8,
        `enemy-g${groupIndex}-${enemies.length}-${Math.floor(rand() * 1e6)}`,
        intensity,
        berserk,
      ));
    });
    spent += cost;
  }

  // Fill leftover budget with a small rifle pair if room
  while (spent + UNIT_COSTS.rifleman <= budget && enemies.length < 40) {
    const x = ENEMY_SPAWN_MIN_X + rand() * (ENEMY_SPAWN_MAX_X - ENEMY_SPAWN_MIN_X);
    const y = laneY + (rand() - 0.5) * clusterSpread;
    enemies.push(makeEnemyUnit('rifleman', x, y, `enemy-g${groupIndex}-fill-${enemies.length}`, intensity, berserk));
    spent += UNIT_COSTS.rifleman;
  }

  return enemies;
}

/** Mortars + artillery inside enemy HQ strip */
export function spawnEnemyHQDefenses(seed: number): Unit[] {
  const rand = createRandom(seed * 211);
  const units: Unit[] = [];
  const hqSlotsY = [220, 520, 820, 600];

  const mortarStats = BASE_STATS.enemy_mortar;
  for (let i = 0; i < 2; i++) {
    units.push({
      id: `hq-mortar-${i}-${Math.floor(rand() * 1e6)}`,
      team: 'enemy',
      unitClass: 'enemy_mortar',
      x: enemyHqSpawnX(rand()),
      y: hqSlotsY[i],
      hp: mortarStats.hp, maxHp: mortarStats.maxHp, attack: mortarStats.attack, armor: mortarStats.armor,
      speed: 0, range: mortarStats.range, maxCooldown: mortarStats.maxCooldown,
      attackCooldown: rand() * 2000,
      shellCooldown: 8 + rand() * 6,
    });
  }

  const artyStats = BASE_STATS.enemy_artillery;
  for (let i = 0; i < 2; i++) {
    units.push({
      id: `hq-arty-${i}-${Math.floor(rand() * 1e6)}`,
      team: 'enemy',
      unitClass: 'enemy_artillery',
      x: enemyHqSpawnX(rand()),
      y: hqSlotsY[i + 2],
      hp: artyStats.hp, maxHp: artyStats.maxHp, attack: artyStats.attack, armor: artyStats.armor,
      speed: 0, range: artyStats.range, maxCooldown: artyStats.maxCooldown,
      attackCooldown: rand() * 3000,
      shellCooldown: 12 + rand() * 8,
    });
  }

  return units;
}

export function groupCost(group: Unit[]): number {
  return group.reduce((s, u) => s + UNIT_COSTS[u.unitClass], 0);
}

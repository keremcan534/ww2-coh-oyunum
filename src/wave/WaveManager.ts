import type { Unit } from '../types';
import {
  ENEMY_MANPOWER,
  ENEMY_SPAWN_MAX_X,
  ENEMY_SPAWN_MIN_X,
  FIELD_LIMIT_BASE,
  FIELD_LIMIT_PER_SECTOR,
  STRUCTURE_CLASSES,
  UNIT_COSTS,
  BASE_STATS,
  scanPlayerArmy,
  type PlayerArmySnapshot,
} from '../constants';
import type { EnemyGroupOptions } from '../constants';
import { createRandom } from '../terrain';
import { ARENA_HEIGHT } from '../constants';

export const BATTLE_PREPARE_SEC = 22;
export const POOL_REGEN_PER_SEC = 18;
export const POOL_REGEN_BELOW = 0.35;

type CounterTag = 'tank' | 'mg' | 'bunker' | 'horde' | 'mixed';

interface EnemySquadTemplate {
  classes: Array<keyof typeof UNIT_COSTS>;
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
  { tag: 'mixed', classes: ['rifleman', 'rifleman', 'assault_trooper', 'mg_gunner'] },
  { tag: 'mixed', classes: ['at_infantry', 'rifleman', 'assault_trooper', 'assault_trooper'] },
  { tag: 'mixed', classes: ['light_tank', 'at_infantry', 'rifleman'] },
];

function squadCost(classes: EnemySquadTemplate['classes']): number {
  return classes.reduce((s, c) => s + UNIT_COSTS[c], 0);
}

/** Sector-weighted tag mix — later fronts get more AT/MG/tank. */
function sectorTagWeights(frontSector: number): Record<CounterTag, number> {
  const s = Math.max(1, frontSector);
  return {
    horde: Math.max(0.05, 0.28 - (s - 1) * 0.06),
    mixed: 0.28 + Math.min(0.12, (s - 1) * 0.03),
    mg: 0.22 + (s - 1) * 0.04,
    tank: 0.15 + (s - 1) * 0.05,
    bunker: 0.1 + (s - 1) * 0.03,
  };
}

/** When a squad doesn't fit the budget, prefer same-tag mid-cost picks —
 * sorting cheapest-first was locking every wave into pure rifle hordes. */
function pickAffordableTemplate(
  affordable: { t: EnemySquadTemplate; cost: number }[],
  tag: CounterTag,
  spent: number,
  budget: number,
  rand: () => number,
): { t: EnemySquadTemplate; cost: number } | undefined {
  const fits = affordable.filter(x => spent + x.cost <= budget);
  if (fits.length === 0) return undefined;
  const tagFits = fits.filter(x => x.t.tag === tag);
  const pool = tagFits.length > 0 ? tagFits : fits;
  const sorted = [...pool].sort((a, b) => a.cost - b.cost);
  const upper = sorted.slice(Math.max(0, Math.floor(sorted.length * 0.3)));
  return upper[Math.floor(rand() * upper.length)] ?? sorted[sorted.length - 1];
}

function pickWeightedTag(rand: () => number, weights: Record<CounterTag, number>): CounterTag {
  const entries = Object.entries(weights) as [CounterTag, number][];
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let roll = rand() * total;
  for (const [tag, w] of entries) {
    roll -= w;
    if (roll <= 0) return tag;
  }
  return 'mixed';
}

function pickCounterTag(army: PlayerArmySnapshot): CounterTag {
  if (army.tanks >= 1) return 'tank';
  if (army.bunkers >= 1 || army.fieldGuns >= 1) return 'bunker';
  if (army.mg >= 2 || army.at >= 2) return 'mg';
  if (army.assault >= 3) return 'mg';
  return 'mixed';
}

function shouldUseCounter(poolRatio: number, rand: number): boolean {
  if (poolRatio <= 0.25) return true;
  if (poolRatio <= 0.50) return rand < 0.85;
  if (poolRatio <= 0.75) return rand < 0.55;
  return rand < 0.35;
}

function pickSquadTemplate(
  rand: () => number,
  poolRatio: number,
  army: PlayerArmySnapshot,
  frontSector: number,
): EnemySquadTemplate {
  const useCounter = shouldUseCounter(poolRatio, rand());
  let tag: CounterTag = useCounter
    ? pickCounterTag(army)
    : pickWeightedTag(rand, sectorTagWeights(frontSector));

  if (poolRatio <= 0.4 && tag === 'horde') {
    tag = rand() < 0.5 ? 'mg' : 'tank';
  }

  const matches = ENEMY_SQUAD_TEMPLATES.filter(t => t.tag === tag);
  if (matches.length === 0) return ENEMY_SQUAD_TEMPLATES[0];
  return matches[Math.floor(rand() * matches.length)];
}

function makeEnemyUnit(
  unitClass: EnemySquadTemplate['classes'][number],
  x: number,
  y: number,
  id: string,
  intensity: number,
  berserk: boolean,
): Unit {
  const stats = BASE_STATS[unitClass];
  const atkMul = berserk ? 1 + (intensity - 0.3) * 0.7 : 1;
  // Speed is NOT scaled here — updateEnemyUnit already applies a live
  // intensity/desperation speed multiplier every frame. Baking a second one
  // in here compounded into units moving comically fast (e.g. a berserk
  // assault trooper could hit ~2.8x base speed from the two multipliers
  // stacking), and it froze at spawn-time intensity instead of tracking the
  // pool as it drains/regenerates.
  return {
    id,
    team: 'enemy',
    unitClass,
    x, y,
    hp: stats.hp, maxHp: stats.maxHp,
    attack: Math.round(stats.attack * atkMul),
    armor: stats.armor,
    speed: stats.speed,
    range: stats.range,
    maxCooldown: berserk ? stats.maxCooldown * 0.95 : stats.maxCooldown,
    attackCooldown: Math.random() * 300,
    grenadeCooldown: 3 + Math.random() * 6,
    aiPersonality: intensity > 0.35 ? 'aggressive' : 'balanced',
    aiHomeX: x, aiHomeY: y,
    hullAngle: 0,
    treadPhase: 0,
  };
}

/** Budget never drops below cheapest squad; scales with player strength (an
 * adaptive difficulty signal) but only barely with lostSectors — that number
 * only ever grows when the player has already been overrun, so leaning on it
 * would make every loss escalate the next fight instead of giving room to
 * recover. Variance is kept tame too — a wide random swing here is what reads
 * as "an abnormal number of enemies suddenly showed up". */
export function waveBudget(poolRatio: number, lostSectors: number, playerCombat: number): number {
  const floor = 90;
  const base = 78 + Math.min(lostSectors, 2) * 3 + Math.min(32, playerCombat * 1.0);
  const poolMul = 0.75 + poolRatio * 0.35;
  return Math.max(floor, base * poolMul + Math.random() * 18);
}

export function waveInterval(poolRatio: number, emptyRetry = false): number {
  if (emptyRetry) return 1.2;
  const intensity = 1 - poolRatio;
  return Math.max(3.2, (5.2 + Math.random() * 1.8) * (1 + intensity * 0.25));
}

/** `frontSector` only ever increases when the player's line is overrun (see
 * triggerSectorFallback) — there's no "capture" mechanic, so it purely means
 * "how many times we've already lost." Scaling the enemy UP for that is a
 * death spiral: losing a sector made the next one harder, which made you
 * lose it faster. Keep this flat/near-flat so a bad sector doesn't cascade. */
export function fieldLimitFor(frontSector: number): number {
  const lostSectors = Math.max(0, frontSector - 1);
  return FIELD_LIMIT_BASE + Math.min(lostSectors, 2) * FIELD_LIMIT_PER_SECTOR;
}

/** Red combat units only — excludes HQ guns, structures, purple allies, regrouping. */
export function countFieldCombat(units: Unit[]): number {
  return units.filter(u => {
    if (u.team !== 'enemy' || u.hp <= 0) return false;
    if (STRUCTURE_CLASSES.has(u.unitClass)) return false;
    if (u.unitClass === 'enemy_ally') return false;
    if (u.enemyRegrouping || u.retreatTargetX !== undefined) return false;
    return true;
  }).length;
}

export function countPurpleField(units: Unit[]): number {
  return units.filter(u =>
    u.unitClass === 'enemy_ally' && u.hp > 0 &&
    !u.enemyRegrouping && u.retreatTargetX === undefined,
  ).length;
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
  const frontSector = opts.frontSector ?? 1;
  const army = opts.playerArmy ?? {
    tanks: 0, mg: 0, bunkers: 0, fieldGuns: 0, assault: 0, at: 0, riflemen: 0, totalCombat: 0,
  };
  const berserk = intensity > 0.3;
  const enemies: Unit[] = [];
  let spent = 0;
  let guard = 0;

  // Each squad in the wave picks its OWN lane across most of the arena height
  // — a single shared laneY for the whole wave is what made every attack
  // arrive as one tight blob instead of a front-wide assault.
  const clusterSpread = 60; // tight — just keeps one squad's own members together
  const laneMargin = 110;
  const pickLaneY = () => laneMargin + rand() * (ARENA_HEIGHT - laneMargin * 2);

  const affordable = ENEMY_SQUAD_TEMPLATES
    .map(t => ({ t, cost: squadCost(t.classes) }))
    .filter(x => x.cost <= budget);

  while (spent < budget - 10 && guard < 28) {
    guard += 1;
    let template = pickSquadTemplate(rand, poolRatio, army, frontSector);
    // First squad in each wave: nudge away from pure hordes so early fights
    // aren't 100% riflemen even when counter logic says "mixed".
    if (guard === 1 && template.tag === 'horde' && rand() < 0.72) {
      const altTag = pickWeightedTag(rand, sectorTagWeights(frontSector));
      const alt = ENEMY_SQUAD_TEMPLATES.filter(t => t.tag === altTag);
      if (alt.length > 0) template = alt[Math.floor(rand() * alt.length)];
    }
    let cost = squadCost(template.classes);
    if (spent + cost > budget) {
      const fit = pickAffordableTemplate(affordable, template.tag, spent, budget, rand);
      if (!fit) break;
      template = fit.t;
      cost = fit.cost;
    }

    const squadX = ENEMY_SPAWN_MIN_X + rand() * (ENEMY_SPAWN_MAX_X - ENEMY_SPAWN_MIN_X);
    const squadY = Math.max(80, Math.min(ARENA_HEIGHT - 80, pickLaneY() + (rand() - 0.5) * clusterSpread));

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

  // Top up with at most a few riflemen — uncapped fill was drowning out
  // assault/MG/AT squads picked above.
  let rifleFill = 0;
  while (
    rifleFill < 3 &&
    spent + UNIT_COSTS.rifleman <= budget &&
    enemies.length < 36 &&
    spent < budget * 0.9
  ) {
    const x = ENEMY_SPAWN_MIN_X + rand() * (ENEMY_SPAWN_MAX_X - ENEMY_SPAWN_MIN_X);
    const y = pickLaneY();
    enemies.push(makeEnemyUnit('rifleman', x, y, `enemy-g${groupIndex}-fill-${enemies.length}`, intensity, berserk));
    spent += UNIT_COSTS.rifleman;
    rifleFill += 1;
  }

  // Guarantee at least one unit if budget allows
  if (enemies.length === 0 && budget >= UNIT_COSTS.rifleman) {
    enemies.push(makeEnemyUnit(
      'rifleman',
      ENEMY_SPAWN_MIN_X + 20,
      ARENA_HEIGHT / 2,
      `enemy-g${groupIndex}-emergency`,
      intensity,
      berserk,
    ));
  }

  return enemies;
}

const ALLY_UNIT_VALUE = 15;

export function generatePurpleAllyGroup(seed: number, groupIndex: number, budget: number, frontSector = 1): Unit[] {
  const rand = createRandom(seed * 401 + groupIndex * 173);
  const allies: Unit[] = [];
  // Full-height spread per unit — see generateEnemyGroup for why a single
  // shared lane makes an entire wave look like one blob.
  const pickLaneY = () => 110 + rand() * (ARENA_HEIGHT - 220);
  let spent = 0;

  // Mix purple allies with occasional assault-flavored packs via stats of enemy_ally
  // but also inject real red templates as purple-tinted when sector >= 3
  if (frontSector >= 3 && budget >= 80 && rand() < 0.45) {
    const group = generateEnemyGroup(seed, groupIndex + 9000, Math.min(budget, 120), {
      intensity: 0.4,
      frontSector,
      poolRatio: 0.5,
      playerArmy: scanPlayerArmy([]),
    });
    for (const u of group) {
      u.unitClass = 'enemy_ally';
      u.id = `pally-g${groupIndex}-${allies.length}-${Math.floor(rand() * 1e6)}`;
      const stats = BASE_STATS.enemy_ally;
      u.hp = stats.hp;
      u.maxHp = stats.maxHp;
      u.attack = stats.attack + (frontSector >= 4 ? 4 : 0);
      u.armor = stats.armor;
      u.speed = stats.speed;
      u.range = stats.range;
      allies.push(u);
      spent += ALLY_UNIT_VALUE;
      if (spent >= budget) break;
    }
  }

  const stats = BASE_STATS.enemy_ally;
  while (spent + ALLY_UNIT_VALUE <= budget && allies.length < 40) {
    const x = ENEMY_SPAWN_MIN_X + rand() * (ENEMY_SPAWN_MAX_X - ENEMY_SPAWN_MIN_X);
    const y = pickLaneY();
    allies.push({
      id: `pally-g${groupIndex}-${allies.length}-${Math.floor(rand() * 1e6)}`,
      team: 'enemy',
      unitClass: 'enemy_ally',
      x, y,
      hp: stats.hp, maxHp: stats.maxHp, attack: stats.attack, armor: stats.armor,
      speed: stats.speed, range: stats.range, maxCooldown: stats.maxCooldown,
      attackCooldown: rand() * 300,
      aiHomeX: x, aiHomeY: y,
    });
    spent += ALLY_UNIT_VALUE;
  }
  return allies;
}

export function purpleAllyGroupCost(group: Unit[]): number {
  return group.length * ALLY_UNIT_VALUE;
}

export function groupCost(group: Unit[]): number {
  return group.reduce((s, u) => s + (UNIT_COSTS[u.unitClass] || ALLY_UNIT_VALUE), 0);
}

export interface WaveManagerState {
  enemyPool: number;
  allyPool: number;
  groupTimer: number;
  allyTimer: number;
  groupCounter: number;
  allyCounter: number;
  prepareTimer: number;
  openFirePlayed: boolean;
}

export function createWaveManagerState(): WaveManagerState {
  return {
    enemyPool: ENEMY_MANPOWER,
    allyPool: ENEMY_MANPOWER,
    groupTimer: BATTLE_PREPARE_SEC,
    allyTimer: BATTLE_PREPARE_SEC + 1.5,
    groupCounter: 0,
    allyCounter: 0,
    prepareTimer: BATTLE_PREPARE_SEC,
    openFirePlayed: false,
  };
}

export interface WaveTickResult {
  spawned: Unit[];
  openFire: boolean;
}

/**
 * Tick spawn for red + purple streams. Regenerates pool when low so pressure
 * never hard-stops; skips field-capped ticks with a short retry instead of a
 * long ghost silence.
 */
export function tickWaves(
  state: WaveManagerState,
  units: Unit[],
  delta: number,
  mapSeed: number,
  frontSector: number,
): WaveTickResult {
  const spawned: Unit[] = [];
  let openFire = false;
  const captured = Math.max(0, frontSector - 1);
  const limit = fieldLimitFor(frontSector);
  const army = scanPlayerArmy(units);

  state.prepareTimer = Math.max(0, state.prepareTimer - delta);

  // Slow regen when pools are thin AND there are still combatants on the field
  // (so a cleared map can still end the battle).
  const anyCombat = units.some(u =>
    u.team === 'enemy' && u.hp > 0 && !STRUCTURE_CLASSES.has(u.unitClass),
  );
  if (anyCombat && state.enemyPool / ENEMY_MANPOWER < POOL_REGEN_BELOW) {
    state.enemyPool = Math.min(ENEMY_MANPOWER * 0.55, state.enemyPool + POOL_REGEN_PER_SEC * delta);
  }
  if (anyCombat && state.allyPool / ENEMY_MANPOWER < POOL_REGEN_BELOW) {
    state.allyPool = Math.min(ENEMY_MANPOWER * 0.55, state.allyPool + POOL_REGEN_PER_SEC * 0.85 * delta);
  }

  // During prepare window, do not spawn combat waves
  if (state.prepareTimer > 0) {
    state.groupTimer = state.prepareTimer;
    state.allyTimer = state.prepareTimer + 1.5;
    return { spawned, openFire };
  }

  state.groupTimer -= delta;
  if (state.groupTimer <= 0) {
    const poolRatio = state.enemyPool / ENEMY_MANPOWER;
    const field = countFieldCombat(units);
    let empty = false;
    if (state.enemyPool > 0 && field < limit) {
      const budget = Math.min(state.enemyPool, waveBudget(poolRatio, captured, army.totalCombat));
      state.groupCounter += 1;
      const group = generateEnemyGroup(mapSeed, state.groupCounter, budget, {
        intensity: 1 - poolRatio,
        frontSector,
        poolRatio,
        playerArmy: army,
      });
      if (group.length === 0) {
        empty = true;
      } else {
        const cost = groupCost(group);
        state.enemyPool = Math.max(0, state.enemyPool - cost);
        spawned.push(...group);
        if (!state.openFirePlayed) {
          state.openFirePlayed = true;
          openFire = true;
        }
      }
    } else if (field >= limit) {
      empty = true;
    }
    state.groupTimer = waveInterval(poolRatio, empty);
  }

  state.allyTimer -= delta;
  if (state.allyTimer <= 0) {
    const poolRatio = state.allyPool / ENEMY_MANPOWER;
    const field = countPurpleField(units);
    let empty = false;
    if (state.allyPool > 0 && field < limit) {
      const budget = Math.min(state.allyPool, waveBudget(poolRatio, captured, army.totalCombat) * 0.85);
      state.allyCounter += 1;
      const group = generatePurpleAllyGroup(mapSeed, state.allyCounter, budget, frontSector);
      if (group.length === 0) {
        empty = true;
      } else {
        state.allyPool = Math.max(0, state.allyPool - purpleAllyGroupCost(group));
        spawned.push(...group);
      }
    } else if (field >= limit) {
      empty = true;
    }
    state.allyTimer = waveInterval(poolRatio, empty);
  }

  return { spawned, openFire };
}

export { scanPlayerArmy, ENEMY_MANPOWER };

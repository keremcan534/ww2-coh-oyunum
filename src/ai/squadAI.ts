import type { Unit, Squad, Projectile } from '../types';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_STATS,
  COVER_CLASSES,
  HIGH_VALUE_TARGETS,
  MG_SETUP_TIME,
  SECTOR_COUNT,
  SQUAD_DEFS,
  STRUCTURE_CLASSES,
  TANK_CLASSES,
  getSector,
  sectorLeftEdge,
} from '../constants';
import {
  FORMATION_OFFSETS,
  PRESSURE_YIELD_SPEED,
  advancingPostX,
  defenseLineRally,
  localRetreatPoint,
  moveToward,
  rearRallyPoint,
  updateSlotX,
  lerpAngle,
} from './movement';

/** Local mirror of engine BattleContext — avoids circular imports. */
export interface SquadBattleContext {
  units: Unit[];
  squads: Squad[];
  projectiles: Projectile[];
  delta: number;
  strikes?: { x: number; y: number; radius: number; exploded: boolean }[];
  frontSector: number;
  deployBoostTimer?: number;
  enemyIntensity?: number;
  enemyDesperation?: number;
  engineerBuildMul?: number;
  throwGrenade?: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    fuse: number,
    meta?: { kind?: 'grenade' | 'mortar' | 'shell' | 'arty'; originX?: number; originY?: number },
  ) => void;
}

type IncomingStrike = { x: number; y: number; radius: number; exploded: boolean };

let squadAiId = 0;
function nextId(prefix: string): string {
  squadAiId += 1;
  return `${prefix}-${squadAiId}-${Date.now() % 1e6}`;
}

const GRENADE_CLASSES = new Set(['rifleman', 'assault_trooper', 'at_infantry', 'mg_gunner']);
const TENT_HEAL_RADIUS = 260;
const MEDIC_TENT_RADIUS = 140;

function isStructure(cls: Unit['unitClass']): boolean {
  return STRUCTURE_CLASSES.has(cls);
}

export function findNearestFoe(unit: Unit, units: Unit[]): { foe: Unit | null; dist: number } {
  let foe: Unit | null = null;
  let dist = Infinity;
  for (const other of units) {
    if (other.team !== unit.team && other.hp > 0) {
      const d = Math.hypot(unit.x - other.x, unit.y - other.y);
      if (d < dist) {
        dist = d;
        foe = other;
      }
    }
  }
  return { foe, dist };
}

export function findBestTarget(unit: Unit, units: Unit[], preferHighValue: boolean): { foe: Unit | null; dist: number } {
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const other of units) {
    if (other.team === unit.team || other.hp <= 0) continue;
    const d = Math.hypot(unit.x - other.x, unit.y - other.y);
    if (d > unit.range) continue;
    let score = d;
    if (preferHighValue && HIGH_VALUE_TARGETS.has(other.unitClass)) score *= 0.35;
    if (TANK_CLASSES.has(other.unitClass)) score *= 0.45;
    if (other.unitClass === 'bunker' || other.unitClass === 'field_gun') score *= 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  }
  if (best) return { foe: best, dist: Math.hypot(unit.x - best.x, unit.y - best.y) };
  return findNearestFoe(unit, units);
}

export function tryFire(unit: Unit, target: Unit, projectiles: Projectile[], hitBonus = 0): void {
  if (unit.attack <= 0 || unit.range <= 0) return;
  if (unit.attackCooldown > 0) return;
  if (unit.mgSetupTimer !== undefined && unit.mgSetupTimer > 0) return;
  const isMg = unit.unitClass === 'mg_gunner' || unit.unitClass === 'bunker';
  const isTank = TANK_CLASSES.has(unit.unitClass);
  let hitChance = 0.35 + hitBonus;

  if (isMg) {
    if (unit.burstCount === undefined) unit.burstCount = 5;
    hitChance = 0.18 + hitBonus;
    unit.burstCount -= 1;
    if (unit.burstCount <= 0) {
      unit.attackCooldown = 2600;
      unit.burstCount = 5;
    } else {
      unit.attackCooldown = 140;
    }
  } else if (isTank) {
    hitChance = 0.42 + hitBonus;
    unit.attackCooldown = unit.maxCooldown * 1000;
  } else {
    unit.attackCooldown = unit.maxCooldown * 1000;
  }

  projectiles.push({
    id: nextId('blt'),
    x: unit.x, y: unit.y, tx: target.x, ty: target.y,
    speed: 720, team: unit.team, targetId: target.id,
    damage: unit.attack, hitChance,
  });

  unit.isShooting = true;
  unit.shootTarget = { x: target.x, y: target.y };
  unit.lastShotTime = Date.now();
}

export function maybeThrowGrenade(unit: Unit, foe: Unit, dist: number, ctx: SquadBattleContext): void {
  if (!ctx.throwGrenade || !GRENADE_CLASSES.has(unit.unitClass)) return;
  if (unit.grenadeCooldown === undefined) unit.grenadeCooldown = 6 + Math.random() * 8;
  if (unit.grenadeCooldown > 0 || dist > 175) return;

  const throwChance = unit.team === 'enemy'
    ? (unit.unitClass === 'assault_trooper' ? 0.38 : unit.unitClass === 'rifleman' ? 0.24 : 0.14)
    : (unit.unitClass === 'assault_trooper' ? 0.42 : 0.28);
  if (Math.random() > throwChance) {
    unit.grenadeCooldown = 3 + Math.random() * 3;
    return;
  }

  ctx.throwGrenade(
    foe.x + (Math.random() - 0.5) * 24,
    foe.y + (Math.random() - 0.5) * 24,
    40, 48, 1.4,
  );
  unit.grenadeCooldown = 16 + Math.random() * 12;
  unit.isShooting = true;
  unit.shootTarget = { x: foe.x, y: foe.y };
}

function shouldDodgeStrike(unit: Unit): boolean {
  const seed = (unit.id.charCodeAt(unit.id.length - 1) + unit.id.charCodeAt(0)) % 100;
  let holdThreshold = 42;
  if (unit.unitClass === 'mg_gunner' || unit.unitClass === 'deployed_mg') holdThreshold = 82;
  else if (unit.unitClass === 'mg_assistant' && unit.manningDroppedMgId) holdThreshold = 88;
  else if (TANK_CLASSES.has(unit.unitClass)) holdThreshold = 72;
  else if (unit.unitClass === 'at_infantry') holdThreshold = 68;
  else if (unit.unitClass === 'bunker' || unit.unitClass === 'field_gun') return false;
  return seed < holdThreshold;
}

function dangerFromStrikes(unit: Unit, strikes?: IncomingStrike[]): IncomingStrike | null {
  if (!strikes) return null;
  let nearest: IncomingStrike | null = null;
  let nearestDist = Infinity;
  for (const s of strikes) {
    if (s.exploded) continue;
    const d = Math.hypot(unit.x - s.x, unit.y - s.y);
    if (d < s.radius * 1.6 && d < nearestDist) {
      nearest = s;
      nearestDist = d;
    }
  }
  return nearest;
}

function findTent(units: Unit[]): Unit | undefined {
  return units.find(u => u.team === 'player' && u.unitClass === 'medical_tent' && u.hp > 0);
}

function squadPressure(members: Unit[], units: Unit[], frontSector: number): number {
  if (members.length === 0) return 0;
  const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
  const cy = members.reduce((s, m) => s + m.y, 0) / members.length;
  let nearbyEnemies = 0;
  for (const u of units) {
    if (u.team !== 'enemy' || u.hp <= 0 || isStructure(u.unitClass)) continue;
    if (getSector(u.x) !== frontSector && Math.abs(u.x - cx) > 200) continue;
    if (Math.hypot(u.x - cx, u.y - cy) < 320) nearbyEnemies += 1;
  }
  return nearbyEnemies / Math.max(1, members.length);
}

/** Tank: chase foe, or walk to formation slot when no foe / rejoining. */
export function updateLightTank(unit: Unit, ctx: SquadBattleContext, postX?: number, postY?: number): void {
  const { units, delta, projectiles, enemyIntensity } = ctx;
  if (unit.treadPhase === undefined) unit.treadPhase = 0;
  if (unit.hullAngle === undefined) unit.hullAngle = unit.team === 'player' ? Math.PI : 0;

  const berserk = (enemyIntensity ?? 0) > 0.5 && unit.team === 'enemy';
  const speedMul = berserk ? 1 + ((enemyIntensity ?? 0) - 0.5) * 0.7 : 1;

  const { foe, dist } = findNearestFoe(unit, units);

  if (!foe) {
    if (postX != null && postY != null) {
      const rem = moveToward(unit, postX, postY, unit.speed * speedMul, delta);
      unit.hullAngle = lerpAngle(unit.hullAngle, Math.atan2(postY - unit.y, postX - unit.x), delta * 3);
      unit.treadPhase += rem > 4 ? delta * unit.speed * 0.14 : delta * 1.5;
      unit.moveTarget = rem > 4 ? { x: postX, y: postY } : undefined;
    }
    return;
  }

  const turretA = Math.atan2(foe.y - unit.y, foe.x - unit.x);
  unit.shootTarget = { x: foe.x, y: foe.y };

  const inRange = dist <= unit.range;
  if (!inRange) {
    const dx = foe.x - unit.x;
    const dy = foe.y - unit.y;
    const len = Math.hypot(dx, dy) || 1;
    const step = unit.speed * speedMul * delta;
    unit.x += (dx / len) * step;
    unit.y += (dy / len) * step;
    unit.hullAngle = lerpAngle(unit.hullAngle, Math.atan2(dy, dx), delta * 3.5);
    unit.treadPhase += delta * unit.speed * 0.14;
    unit.moveTarget = { x: foe.x, y: foe.y };
  } else {
    unit.hullAngle = lerpAngle(unit.hullAngle, turretA, delta * 2.5);
    unit.treadPhase += delta * 2;
    unit.moveTarget = undefined;
    tryFire(unit, foe, projectiles, berserk ? 0.08 : 0);
  }
}

function spawnDroppedMg(squad: Squad, x: number, y: number, units: Unit[]): Unit {
  if (squad.droppedMgId) {
    const existing = units.find(u => u.id === squad.droppedMgId && u.hp > 0);
    if (existing) return existing;
  }
  const stats = BASE_STATS.deployed_mg;
  const mg: Unit = {
    id: nextId('dmg'),
    team: 'player',
    unitClass: 'deployed_mg',
    x, y,
    hp: stats.hp, maxHp: stats.maxHp,
    attack: stats.attack, armor: stats.armor,
    speed: 0, range: stats.range, maxCooldown: stats.maxCooldown,
    attackCooldown: 0,
    squadId: squad.id,
  };
  units.push(mg);
  squad.droppedMgId = mg.id;
  return mg;
}

function assignMgClaimant(squad: Squad, units: Unit[]): void {
  if (!squad.droppedMgId) return;
  const dropped = units.find(u => u.id === squad.droppedMgId && u.hp > 0);
  if (!dropped) return;

  const hasClaimant = units.some(u =>
    u.hp > 0 && u.squadId === squad.id && u.manningDroppedMgId === squad.droppedMgId,
  );
  if (hasClaimant) return;

  let best: Unit | null = null;
  let bestDist = Infinity;
  for (const id of squad.memberIds) {
    const a = units.find(u => u.id === id);
    if (!a || a.hp <= 0 || a.unitClass !== 'mg_assistant') continue;
    const d = Math.hypot(a.x - dropped.x, a.y - dropped.y);
    if (d < bestDist) { bestDist = d; best = a; }
  }
  if (best) {
    best.manningDroppedMgId = squad.droppedMgId;
    best.mgSetupTimer = undefined;
  }
}

function promoteAssistantToGunner(assistant: Unit, squad: Squad, dropped: Unit): void {
  const stats = BASE_STATS.mg_gunner;
  assistant.unitClass = 'mg_gunner';
  assistant.mgCrewRole = 'gunner';
  assistant.maxHp = stats.maxHp;
  assistant.hp = Math.min(assistant.hp + stats.maxHp * 0.35, stats.maxHp);
  assistant.attack = stats.attack;
  assistant.armor = stats.armor;
  assistant.speed = stats.speed;
  assistant.range = stats.range;
  assistant.maxCooldown = stats.maxCooldown;
  assistant.burstCount = 5;
  assistant.x = dropped.x;
  assistant.y = dropped.y;
  assistant.manningDroppedMgId = undefined;
  assistant.mgSetupTimer = 0;
  squad.mgGunnerId = assistant.id;
  dropped.hp = 0;
  squad.droppedMgId = undefined;
}

export function processMgCasualties(units: Unit[], squads: Squad[]): void {
  for (const u of units) {
    if (u.hp > 0 || u.team !== 'player' || !u.squadId) continue;
    const squad = squads.find(s => s.id === u.squadId);
    if (!squad || squad.squadType !== 'mg') continue;

    if (u.unitClass === 'mg_gunner' && squad.mgGunnerId === u.id) {
      squad.mgGunnerId = undefined;
      spawnDroppedMg(squad, u.x, u.y, units);
      assignMgClaimant(squad, units);
    }

    if (u.unitClass === 'mg_assistant' && u.manningDroppedMgId) {
      u.manningDroppedMgId = undefined;
      u.mgSetupTimer = undefined;
      assignMgClaimant(squad, units);
    }
  }

  for (const squad of squads) {
    if (squad.squadType !== 'mg') continue;
    const alive = squad.memberIds.some(id => {
      const u = units.find(x => x.id === id);
      return u && u.hp > 0;
    });
    if (!alive) {
      let sx = squad.slotX;
      let sy = squad.slotY;
      for (const id of squad.memberIds) {
        const u = units.find(x => x.id === id);
        if (u) { sx = u.x; sy = u.y; break; }
      }
      if (!squad.droppedMgId || !units.some(u => u.id === squad.droppedMgId && u.hp > 0)) {
        spawnDroppedMg(squad, sx, sy, units);
      }
    }
  }
}

export function updatePlayerSquad(squad: Squad, ctx: SquadBattleContext): void {
  const { units, delta, projectiles, strikes, frontSector } = ctx;
  const unitById = new Map(units.map(u => [u.id, u] as const));
  const members = squad.memberIds
    .map(id => unitById.get(id))
    .filter((u): u is Unit => !!u && u.hp > 0);

  if (members.length === 0) return;

  const def = SQUAD_DEFS[squad.squadType];
  const totalHp = members.reduce((s, m) => s + m.hp, 0);
  const maxHp = members.reduce((s, m) => s + m.maxHp, 0);
  const hpRatio = totalHp / maxHp;
  const tent = findTent(units);
  const pressure = squadPressure(members, units, frontSector);

  if (squad.squadType === 'medic' && tent) {
    squad.slotX = tent.x + 55;
    squad.slotY = tent.y;
  }

  if (squad.squadType === 'engineer') {
    // Build one sector behind the front (reachable during prepare)
    const buildSector = Math.min(SECTOR_COUNT, frontSector + 1);
    squad.slotX = sectorLeftEdge(buildSector) + 280;
  }

  squad.recentDamage = Math.max(0, squad.recentDamage - maxHp * 0.3 * delta);

  if (
    squad.state !== 'suppressed' && squad.state !== 'resting' && squad.state !== 'routing' &&
    squad.recentDamage > maxHp * 0.32
  ) {
    squad.state = 'suppressed';
    squad.suppressTimer = 2.6;
  }

  const nearlyWiped = members.length / def.size <= 0.4 && members.length < def.size;
  const collapsing = hpRatio < 0.28 && pressure >= 1.6;
  if (
    squad.state !== 'routing' && squad.state !== 'resting' && squad.state !== 'suppressed' &&
    (nearlyWiped || collapsing)
  ) {
    squad.state = 'routing';
    const rear = rearRallyPoint(squad, units, frontSector);
    squad.rallyX = rear.x;
    squad.rallyY = rear.y;
  } else if (
    squad.state !== 'suppressed' && squad.state !== 'retreating' && squad.state !== 'routing' &&
    squad.state !== 'resting' && hpRatio < 0.3
  ) {
    squad.state = 'retreating';
    const fallback = localRetreatPoint(squad, frontSector);
    squad.rallyX = fallback.x;
    squad.rallyY = fallback.y;
  }

  const setReduction = (v: number) => members.forEach(m => { m.damageReduction = v; });

  switch (squad.state) {
    case 'suppressed': {
      setReduction(0);
      squad.suppressTimer -= delta;
      members.forEach(m => { m.isShooting = false; m.shootTarget = undefined; });
      if (squad.suppressTimer <= 0) {
        if (hpRatio < 0.35) {
          squad.state = 'retreating';
          const fallback = localRetreatPoint(squad, frontSector);
          squad.rallyX = fallback.x;
          squad.rallyY = fallback.y;
        } else {
          squad.state = 'defending';
        }
        squad.recentDamage = 0;
      }
      break;
    }

    case 'retreating':
    case 'routing': {
      const routing = squad.state === 'routing';
      setReduction(routing ? 0.25 : 0.5);
      let arrived = 0;
      members.forEach((m, i) => {
        const off = FORMATION_OFFSETS[i % FORMATION_OFFSETS.length];
        const speed = Math.max(m.speed, 85) * (routing ? 1.4 : 1.2);
        const tx = squad.rallyX + off.x;
        const ty = squad.rallyY + off.y;
        const rem = moveToward(m, tx, ty, speed, delta);
        if (rem < 14) arrived += 1;
        m.isShooting = false;
        m.shootTarget = undefined;
        // Tanks turn to face the direction they're actually driving — plain
        // moveToward leaves hullAngle frozen, so the hull used to slide
        // backward at its old facing instead of reversing properly.
        if (TANK_CLASSES.has(m.unitClass)) {
          if (m.hullAngle === undefined) m.hullAngle = m.team === 'player' ? Math.PI : 0;
          if (m.treadPhase === undefined) m.treadPhase = 0;
          if (rem > 4) {
            m.hullAngle = lerpAngle(m.hullAngle, Math.atan2(ty - m.y, tx - m.x), delta * 3.5);
            m.treadPhase += delta * m.speed * 0.14;
            m.moveTarget = { x: tx, y: ty };
          } else {
            m.moveTarget = undefined;
          }
        }
      });
      if (arrived >= members.length) {
        // Local pullback → resume defending; full routing → rest/heal
        if (routing) {
          squad.state = 'resting';
        } else {
          squad.state = 'defending';
          squad.slotX = Math.max(squad.slotX, squad.rallyX - 40);
        }
      }
      break;
    }

    case 'resting': {
      setReduction(0);
      let healRate = 12;
      let healCap = 0.9;
      const cx = members.reduce((s, m) => s + m.x, 0) / members.length;
      const cy = members.reduce((s, m) => s + m.y, 0) / members.length;
      if (tent && Math.hypot(cx - tent.x, cy - tent.y) < TENT_HEAL_RADIUS) {
        const medicsNear = units.filter(u =>
          u.team === 'player' && u.unitClass === 'medic' && u.hp > 0 &&
          Math.hypot(u.x - tent.x, u.y - tent.y) < MEDIC_TENT_RADIUS,
        ).length;
        healRate = 14 + Math.min(3, medicsNear) * 6;
        healCap = 1;
      }
      members.forEach(m => { m.hp = Math.min(m.maxHp * healCap, m.hp + healRate * delta); });
      // Fix: size-1 squads (tanks) must be able to rejoin
      const minMembers = Math.max(1, Math.ceil(def.size * 0.5));
      if (hpRatio >= 0.82 && members.length >= minMembers) {
        squad.state = 'advancing';
        const line = defenseLineRally(squad, frontSector);
        squad.slotX = line.x;
      }
      break;
    }

    case 'advancing':
    case 'defending': {
      setReduction(0);

      const yielding = pressure >= 2.2 && squad.state === 'defending';
      updateSlotX(squad, frontSector, pressure, yielding, delta);

      let arrived = 0;
      const deployMul = (ctx.deployBoostTimer ?? 0) > 0 ? 12 : 1;

      if (squad.squadType === 'mg') {
        const gunnerAlive = squad.mgGunnerId
          ? (unitById.get(squad.mgGunnerId)?.hp ?? 0) > 0
          : false;
        if (!gunnerAlive && squad.droppedMgId) assignMgClaimant(squad, units);
      }

      const nearestFoeX = (() => {
        let best: number | null = null;
        let bestD = Infinity;
        for (const u of units) {
          if (u.team !== 'enemy' || u.hp <= 0 || isStructure(u.unitClass)) continue;
          const d = Math.abs(u.x - squad.slotX);
          if (d < bestD) { bestD = d; best = u.x; }
        }
        return best;
      })();

      members.forEach((m, i) => {
        const off = FORMATION_OFFSETS[i % FORMATION_OFFSETS.length];
        let postX = squad.state === 'advancing'
          ? advancingPostX(squad, i, nearestFoeX)
          : squad.slotX + off.x;
        let postY = squad.slotY + off.y;

        if (TANK_CLASSES.has(m.unitClass)) {
          const danger = dangerFromStrikes(m, strikes);
          if (danger && shouldDodgeStrike(m)) {
            const dx = m.x - danger.x;
            const dy = m.y - danger.y;
            const len = Math.hypot(dx, dy) || 1;
            m.x += (dx / len) * Math.max(m.speed, 70) * 1.1 * delta;
            m.y += (dy / len) * Math.max(m.speed, 70) * 1.1 * delta;
            return;
          }
          updateLightTank(m, ctx, postX, postY);
          if (Math.hypot(m.x - postX, m.y - postY) < 40 || (findNearestFoe(m, units).foe && findNearestFoe(m, units).dist <= m.range)) {
            arrived += 1;
          }
          return;
        }

        const danger = dangerFromStrikes(m, strikes);
        if (danger && shouldDodgeStrike(m)) {
          const dx = m.x - danger.x;
          const dy = m.y - danger.y;
          const len = Math.hypot(dx, dy) || 1;
          const spd = Math.max(m.speed, 90) * 1.35;
          m.x += (dx / len) * spd * delta;
          m.y += (dy / len) * spd * delta;
          m.isShooting = false;
          return;
        }

        let bestCover: Unit | null = null;
        let bestD = 80;
        for (const c of units) {
          if (!COVER_CLASSES.has(c.unitClass) || c.hp <= 0) continue;
          const d = Math.hypot(postX - c.x, postY - c.y);
          if (d < bestD) { bestD = d; bestCover = c; }
        }
        if (bestCover) {
          postX = bestCover.x + (i % 2 === 0 ? 14 : -14);
          postY = bestCover.y + (i % 3 - 1) * 16;
        }

        if (squad.squadType === 'mg' && m.manningDroppedMgId) {
          const dropped = units.find(u => u.id === m.manningDroppedMgId && u.hp > 0);
          if (!dropped) {
            m.manningDroppedMgId = undefined;
            m.mgSetupTimer = undefined;
          } else {
            const rem = moveToward(m, dropped.x, dropped.y, m.speed * deployMul, delta);
            if (rem < 20) {
              if (m.mgSetupTimer === undefined) m.mgSetupTimer = MG_SETUP_TIME;
              m.mgSetupTimer -= delta;
              m.isShooting = false;
              if (m.mgSetupTimer <= 0) promoteAssistantToGunner(m, squad, dropped);
              arrived += 1;
            }
            return;
          }
        }

        const preferHV = m.unitClass === 'at_infantry';
        const { foe, dist } = preferHV
          ? findBestTarget(m, units, true)
          : findNearestFoe(m, units);
        const canFight = m.attack > 0 && m.range > 0;
        const mgSettingUp = m.unitClass === 'mg_gunner' && (m.mgSetupTimer ?? 0) > 0;
        const engaged = canFight && foe && dist <= m.range && !mgSettingUp;

        if (engaged && foe) {
          maybeThrowGrenade(m, foe, dist, ctx);
          const atBonus = m.unitClass === 'at_infantry' && HIGH_VALUE_TARGETS.has(foe.unitClass)
            ? (TANK_CLASSES.has(foe.unitClass) ? 0.28 : 0.18)
            : 0;
          tryFire(m, foe, projectiles, atBonus);
          arrived += 1;
        } else if (yielding && foe) {
          const faceDy = foe.y - m.y;
          const faceLen = Math.hypot(foe.x - m.x, faceDy) || 1;
          m.x = Math.min(postX + 40, m.x + PRESSURE_YIELD_SPEED * 0.6 * delta);
          m.y += (faceDy / faceLen) * m.speed * 0.15 * delta;
          m.shootTarget = { x: foe.x, y: foe.y };
          arrived += 1;
        } else {
          const rem = moveToward(m, postX, postY, m.speed * deployMul, delta);
          if (rem < 14) {
            if (squad.squadType === 'mg' && m.unitClass === 'mg_gunner' && m.mgSetupTimer === undefined) {
              m.mgSetupTimer = MG_SETUP_TIME;
            }
            if (squad.squadType === 'mg' && m.unitClass === 'mg_gunner' && (m.mgSetupTimer ?? 0) > 0) {
              m.mgSetupTimer = Math.max(0, (m.mgSetupTimer ?? 0) - delta);
              m.isShooting = false;
            }
            arrived += 1;
          }
        }
      });

      if (squad.state === 'advancing' && arrived >= Math.ceil(members.length * 0.7)) {
        squad.state = 'defending';
      }

      // Engineers can build during advancing near their zone OR defending
      const engNearZone = squad.squadType === 'engineer' && members.every(m =>
        Math.abs(m.x - squad.slotX) < 180,
      );
      if (
        squad.squadType === 'engineer' &&
        (squad.state === 'defending' || engNearZone) &&
        squad.builtCount < 6
      ) {
        squad.buildTimer -= delta;
        if (squad.buildTimer <= 0) {
          const buildSector = Math.min(SECTOR_COUNT, frontSector + 1);
          const buildOriginX = sectorLeftEdge(buildSector) + 200;
          const buildOriginY = squad.slotY;
          const bx = buildOriginX + (squad.builtCount % 4) * 58;
          const by = buildOriginY + Math.floor(squad.builtCount / 4) * 48 - 72;
          const tooClose = ctx.units.some(u =>
            COVER_CLASSES.has(u.unitClass) && u.hp > 0 && Math.hypot(u.x - bx, u.y - by) < 46,
          );
          if (!tooClose && bx < ARENA_WIDTH - 40 && by > 40 && by < ARENA_HEIGHT - 40) {
            const stats = BASE_STATS.sandbag;
            ctx.units.push({
              id: nextId('sbag'), team: 'player', unitClass: 'sandbag',
              x: bx, y: by,
              hp: stats.hp, maxHp: stats.maxHp,
              attack: 0, armor: stats.armor, speed: 0, range: 0,
              maxCooldown: 999, attackCooldown: 0,
            });
            squad.builtCount += 1;
          }
          squad.buildTimer = 5 / (ctx.engineerBuildMul ?? 1);
        }
      }
      break;
    }
  }
}

export { moveToward };

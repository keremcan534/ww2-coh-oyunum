import type { Unit, SeededTerrain, Squad, Projectile } from './types';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  BASE_STATS,
  COVER_CLASSES,
  ENEMY_HQ_WIDTH,
  HIGH_VALUE_TARGETS,
  MG_SETUP_TIME,
  SECTOR_COUNT,
  SQUAD_DEFS,
  STRUCTURE_CLASSES,
  sectorRightEdge,
  defenseLineX,
  getSector,
  sectorLeftEdge,
} from './constants';

let engineIdCounter = 0;
function nextId(prefix: string): string {
  engineIdCounter += 1;
  return `${prefix}-${engineIdCounter}-${Date.now() % 1e6}`;
}

export interface IncomingStrike {
  x: number;
  y: number;
  radius: number;
  exploded: boolean;
}

export interface BattleContext {
  units: Unit[];
  squads: Squad[];
  projectiles: Projectile[];
  delta: number;
  terrain?: SeededTerrain;
  strikes?: IncomingStrike[];
  frontSector: number;
  deployBoostTimer?: number;
  enemyIntensity?: number;
  throwGrenade?: (
    x: number,
    y: number,
    radius: number,
    damage: number,
    fuse: number,
    meta?: { kind?: 'grenade' | 'mortar' | 'shell' | 'arty'; originX?: number; originY?: number },
  ) => void;
}

const FORMATION_OFFSETS = [
  { x: 0, y: 0 },
  { x: 16, y: -34 },
  { x: -16, y: 34 },
  { x: 18, y: 34 },
  { x: -18, y: -34 },
  { x: 0, y: 62 },
];

const GRENADE_CLASSES = new Set(['rifleman', 'assault_trooper', 'at_infantry', 'mg_gunner']);
const TENT_HEAL_RADIUS = 260;
const MEDIC_TENT_RADIUS = 140;
const PRESSURE_YIELD_SPEED = 28;

function isStructure(cls: Unit['unitClass']): boolean {
  return STRUCTURE_CLASSES.has(cls);
}

function moveToward(unit: Unit, tx: number, ty: number, speed: number, delta: number): number {
  const dx = tx - unit.x;
  const dy = ty - unit.y;
  const len = Math.hypot(dx, dy);
  if (len < 2) return len;
  const step = Math.min(len, speed * delta);
  unit.x += (dx / len) * step;
  unit.y += (dy / len) * step;
  return len - step;
}

/** Push unit out of axis-aligned house bounds with extra margin — run twice to escape corners. */
export function pushOutOfHouse(unit: { x: number; y: number }, houses: SeededTerrain['houses']): void {
  for (let pass = 0; pass < 3; pass++) {
    for (const h of houses) {
      const margin = 14;
      const hw = h.width / 2 + margin;
      const hh = h.height / 2 + margin;
      const dx = unit.x - h.x;
      const dy = unit.y - h.y;
      if (Math.abs(dx) >= hw || Math.abs(dy) >= hh) continue;

      const overlapX = hw - Math.abs(dx);
      const overlapY = hh - Math.abs(dy);
      if (overlapX < overlapY) {
        unit.x += dx > 0 ? overlapX + 2 : -(overlapX + 2);
      } else {
        unit.y += dy > 0 ? overlapY + 2 : -(overlapY + 2);
      }
    }
  }
}

export function findTent(units: Unit[]): Unit | undefined {
  return units.find(u => u.team === 'player' && u.unitClass === 'medical_tent' && u.hp > 0);
}

function getCoverBonus(unit: Unit, units: Unit[]): number {
  if (isStructure(unit.unitClass)) return 0;
  let bonus = 0;
  for (const cover of units) {
    if (!COVER_CLASSES.has(cover.unitClass) || cover.hp <= 0) continue;
    const d = Math.hypot(unit.x - cover.x, unit.y - cover.y);
    const range = cover.unitClass === 'trench' ? 55 : cover.unitClass === 'bunker' ? 70 : 45;
    if (d <= range) {
      if (cover.unitClass === 'sandbag') bonus = Math.max(bonus, 4);
      else if (cover.unitClass === 'foxhole') bonus = Math.max(bonus, 6);
      else if (cover.unitClass === 'trench') bonus = Math.max(bonus, 8);
      else if (cover.unitClass === 'bunker') bonus = Math.max(bonus, 10);
    }
  }
  return bonus;
}

function applyDamageTo(target: Unit, raw: number, units: Unit[], squadsById: Map<string, Squad>, bonusVsStructure = 0): void {
  const cover = getCoverBonus(target, units);
  const reduction = target.damageReduction ?? 0;
  let dealt = Math.max(1, Math.max(1, raw - (target.armor + cover)) * (1 - reduction));
  if (bonusVsStructure > 0 && (isStructure(target.unitClass) || HIGH_VALUE_TARGETS.has(target.unitClass))) {
    dealt *= 1 + bonusVsStructure;
  }
  target.hp -= dealt;
  if (target.squadId) {
    const sq = squadsById.get(target.squadId);
    if (sq) sq.recentDamage += dealt;
  }
}

export function applyAreaDamage(units: Unit[], squads: Squad[], x: number, y: number, radius: number, dmg: number): void {
  const byId = new Map(squads.map(s => [s.id, s] as const));
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (Math.hypot(u.x - x, u.y - y) <= radius) {
      const reduction = u.damageReduction ?? 0;
      const falloff = 1 - (Math.hypot(u.x - x, u.y - y) / radius) * 0.35;
      const dealt = dmg * falloff * (1 - reduction);
      u.hp -= dealt;
      if (u.squadId) {
        const sq = byId.get(u.squadId);
        if (sq) sq.recentDamage += dealt;
      }
    }
  }
}

function tryFire(unit: Unit, target: Unit, projectiles: Projectile[], hitBonus = 0): void {
  if (unit.attack <= 0 || unit.range <= 0) return;
  if (unit.attackCooldown > 0) return;
  if (unit.mgSetupTimer !== undefined && unit.mgSetupTimer > 0) return;
  const isMg = unit.unitClass === 'mg_gunner' || unit.unitClass === 'bunker';
  const isTank = unit.unitClass === 'light_tank';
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

function maybeThrowGrenade(unit: Unit, foe: Unit, dist: number, ctx: BattleContext): void {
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

function findNearestFoe(unit: Unit, units: Unit[]): { foe: Unit | null; dist: number } {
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

/** Mortars / AT prefer MG teams, bunkers, field guns */
function findBestTarget(unit: Unit, units: Unit[], preferHighValue: boolean): { foe: Unit | null; dist: number } {
  let best: Unit | null = null;
  let bestScore = Infinity;
  for (const other of units) {
    if (other.team === unit.team || other.hp <= 0) continue;
    const d = Math.hypot(unit.x - other.x, unit.y - other.y);
    if (d > unit.range) continue;
    let score = d;
    if (preferHighValue && HIGH_VALUE_TARGETS.has(other.unitClass)) score *= 0.35;
    if (other.unitClass === 'light_tank') score *= 0.45;
    if (other.unitClass === 'bunker' || other.unitClass === 'field_gun') score *= 0.5;
    if (score < bestScore) {
      bestScore = score;
      best = other;
    }
  }
  if (best) return { foe: best, dist: Math.hypot(unit.x - best.x, unit.y - best.y) };
  return findNearestFoe(unit, units);
}

function lerpAngle(current: number, target: number, t: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, t);
}

function shouldDodgeStrike(unit: Unit, strike: IncomingStrike): boolean {
  const seed = (unit.id.charCodeAt(unit.id.length - 1) + unit.id.charCodeAt(0)) % 100;
  let holdThreshold = 42;
  if (unit.unitClass === 'mg_gunner' || unit.unitClass === 'deployed_mg') holdThreshold = 82;
  else if (unit.unitClass === 'mg_assistant' && unit.manningDroppedMgId) holdThreshold = 88;
  else if (unit.unitClass === 'light_tank') holdThreshold = 72;
  else if (unit.unitClass === 'at_infantry') holdThreshold = 68;
  else if (unit.unitClass === 'bunker' || unit.unitClass === 'field_gun') return false;
  return seed < holdThreshold;
}

function updateLightTank(unit: Unit, ctx: BattleContext): void {
  const { units, delta, projectiles, enemyIntensity } = ctx;
  if (unit.treadPhase === undefined) unit.treadPhase = 0;
  if (unit.hullAngle === undefined) unit.hullAngle = unit.team === 'player' ? Math.PI : 0;

  const berserk = (enemyIntensity ?? 0) > 0.5 && unit.team === 'enemy';
  const speedMul = berserk ? 1 + ((enemyIntensity ?? 0) - 0.5) * 0.7 : 1;

  const { foe, dist } = findNearestFoe(unit, units);
  if (!foe) return;

  const turretA = Math.atan2(foe.y - unit.y, foe.x - unit.x);
  unit.shootTarget = { x: foe.x, y: foe.y };

  const inRange = dist <= unit.range;
  const moveTarget = inRange ? null : { x: foe.x, y: foe.y };

  if (moveTarget) {
    const dx = moveTarget.x - unit.x;
    const dy = moveTarget.y - unit.y;
    const len = Math.hypot(dx, dy) || 1;
    const step = unit.speed * speedMul * delta;
    unit.x += (dx / len) * step;
    unit.y += (dy / len) * step;
    unit.hullAngle = lerpAngle(unit.hullAngle, Math.atan2(dy, dx), delta * 3.5);
    unit.treadPhase += delta * unit.speed * 0.14;
    unit.moveTarget = moveTarget;
  } else {
    unit.hullAngle = lerpAngle(unit.hullAngle, turretA, delta * 2.5);
    unit.treadPhase += delta * 2;
    unit.moveTarget = undefined;
    tryFire(unit, foe, projectiles, berserk ? 0.08 : 0);
  }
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

function updateProjectiles(ctx: BattleContext, squadsById: Map<string, Squad>): void {
  const { projectiles, units, delta } = ctx;
  const unitById = new Map(units.map(u => [u.id, u] as const));

  for (const p of projectiles) {
    const dx = p.tx - p.x;
    const dy = p.ty - p.y;
    const dist = Math.hypot(dx, dy);
    const step = p.speed * delta;
    if (dist <= step) {
      p.done = true;
      const target = unitById.get(p.targetId);
      if (target && target.hp > 0 && Math.hypot(target.x - p.tx, target.y - p.ty) < 60) {
        if (Math.random() < p.hitChance) {
          applyDamageTo(target, p.damage, units, squadsById);
        }
      }
    } else {
      p.x += (dx / dist) * step;
      p.y += (dy / dist) * step;
    }
  }

  const alive = projectiles.filter(p => !p.done);
  projectiles.length = 0;
  projectiles.push(...alive);
}

function fireShell(unit: Unit, target: Unit, ctx: BattleContext, radius: number, damage: number, fuse: number): void {
  if (!ctx.throwGrenade) return;
  if ((unit.shellCooldown ?? 0) > 0) return;
  const scatter = unit.unitClass === 'enemy_artillery' ? 28 : unit.unitClass === 'enemy_mortar' ? 22 : 14;
  const tx = target.x + (Math.random() - 0.5) * scatter * 2;
  const ty = target.y + (Math.random() - 0.5) * scatter * 2;
  const kind = unit.unitClass === 'enemy_artillery' ? 'arty' : unit.unitClass === 'enemy_mortar' ? 'mortar' : 'shell';
  ctx.throwGrenade(tx, ty, radius, damage, fuse, { kind, originX: unit.x, originY: unit.y });
  unit.shellCooldown = unit.maxCooldown;
  unit.isShooting = true;
  unit.shootTarget = { x: tx, y: ty };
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

/** Call before removing dead units — handles MG drops and crew reassignment */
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

function updatePlayerSquad(squad: Squad, ctx: BattleContext): void {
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
    const rearSector = Math.min(SECTOR_COUNT, frontSector + 2);
    squad.slotX = sectorLeftEdge(rearSector) + 300;
  }

  squad.recentDamage = Math.max(0, squad.recentDamage - maxHp * 0.3 * delta);

  if (
    squad.state !== 'suppressed' && squad.state !== 'resting' && squad.state !== 'routing' &&
    squad.recentDamage > maxHp * 0.32
  ) {
    squad.state = 'suppressed';
    squad.suppressTimer = 2.6;
  }

  if (
    squad.state !== 'routing' && squad.state !== 'resting' && squad.state !== 'suppressed' &&
    members.length / def.size <= 0.34 && members.length < def.size
  ) {
    squad.state = 'routing';
  }

  if (
    squad.state !== 'suppressed' && squad.state !== 'retreating' && squad.state !== 'routing' &&
    squad.state !== 'resting' && hpRatio < 0.3
  ) {
    squad.state = 'retreating';
  }

  const setReduction = (v: number) => members.forEach(m => { m.damageReduction = v; });

  switch (squad.state) {
    case 'suppressed': {
      setReduction(0);
      squad.suppressTimer -= delta;
      members.forEach(m => { m.isShooting = false; m.shootTarget = undefined; });
      if (squad.suppressTimer <= 0) {
        squad.state = hpRatio < 0.35 ? 'retreating' : 'defending';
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
        const rem = moveToward(m, squad.rallyX + off.x, squad.rallyY + off.y, speed, delta);
        if (rem < 14) arrived += 1;
        m.isShooting = false;
        m.shootTarget = undefined;
      });
      if (arrived >= members.length) squad.state = 'resting';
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
      if (hpRatio >= 0.82 && members.length >= Math.max(2, Math.ceil(def.size * 0.5))) {
        squad.state = 'advancing';
      }
      break;
    }

    case 'advancing':
    case 'defending': {
      setReduction(0);

      // Fighting withdrawal: heavy pressure → slowly yield ground east while firing
      const yielding = pressure >= 2.2 && squad.state === 'defending';
      if (yielding) {
        squad.slotX = Math.min(sectorRightEdge(frontSector) - 80, squad.slotX + PRESSURE_YIELD_SPEED * delta);
      }

      let arrived = 0;
      const deployMul = (ctx.deployBoostTimer ?? 0) > 0 ? 12 : 1;

      if (squad.squadType === 'mg') {
        const gunnerAlive = squad.mgGunnerId
          ? (unitById.get(squad.mgGunnerId)?.hp ?? 0) > 0
          : false;
        if (!gunnerAlive && squad.droppedMgId) assignMgClaimant(squad, units);
      }

      members.forEach((m, i) => {
        if (m.unitClass === 'light_tank') {
          const danger = dangerFromStrikes(m, strikes);
          if (danger && shouldDodgeStrike(m, danger)) {
            const dx = m.x - danger.x;
            const dy = m.y - danger.y;
            const len = Math.hypot(dx, dy) || 1;
            const spd = Math.max(m.speed, 70) * 1.1;
            m.x += (dx / len) * spd * delta;
            m.y += (dy / len) * spd * delta;
            m.isShooting = false;
            return;
          }
          updateLightTank(m, ctx);
          arrived += 1;
          return;
        }

        const danger = dangerFromStrikes(m, strikes);
        if (danger && shouldDodgeStrike(m, danger)) {
          const dx = m.x - danger.x;
          const dy = m.y - danger.y;
          const len = Math.hypot(dx, dy) || 1;
          const spd = Math.max(m.speed, 90) * 1.35;
          m.x += (dx / len) * spd * delta;
          m.y += (dy / len) * spd * delta;
          m.isShooting = false;
          return;
        }

        const off = FORMATION_OFFSETS[i % FORMATION_OFFSETS.length];
        let postX = squad.slotX + off.x;
        let postY = squad.slotY + off.y;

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

        // MG assistant recovering dropped gun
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
            ? (foe.unitClass === 'light_tank' ? 0.28 : 0.18)
            : 0;
          tryFire(m, foe, projectiles, atBonus);
          arrived += 1;
        } else if (yielding && foe) {
          // Step back while facing the nearest threat
          const faceDx = foe.x - m.x;
          const faceDy = foe.y - m.y;
          const faceLen = Math.hypot(faceDx, faceDy) || 1;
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

      if (squad.squadType === 'engineer' && squad.state === 'defending' && squad.builtCount < 6) {
        squad.buildTimer -= delta;
        if (squad.buildTimer <= 0) {
          const rearSector = Math.min(SECTOR_COUNT, frontSector + 2);
          const buildOriginX = sectorLeftEdge(rearSector) + 220;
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
          squad.buildTimer = 5;
        }
      }
      break;
    }
  }
}

function updateEnemyUnit(unit: Unit, ctx: BattleContext): void {
  const { units, delta, projectiles, enemyIntensity, strikes } = ctx;
  if (unit.unitClass === 'light_tank') {
    updateLightTank(unit, ctx);
    return;
  }

  const berserk = (enemyIntensity ?? 0) > 0.45;
  const speedMul = berserk ? 1 + ((enemyIntensity ?? 0) - 0.45) * 0.65 : 1;

  const danger = dangerFromStrikes(unit, strikes);
  if (danger && shouldDodgeStrike(unit, danger)) {
    const dx = unit.x - danger.x;
    const dy = unit.y - danger.y;
    const len = Math.hypot(dx, dy) || 1;
    const spd = Math.max(unit.speed, 85) * speedMul * 1.25;
    unit.x += (dx / len) * spd * delta;
    unit.y += (dy / len) * spd * delta;
    unit.isShooting = false;
    return;
  }

  if (unit.x < ENEMY_HQ_WIDTH + 8) {
    unit.x = ENEMY_HQ_WIDTH + 8;
  }

  const { foe, dist } = findNearestFoe(unit, units);
  const organicWander = Math.sin(Date.now() / 400 + unit.id.charCodeAt(unit.id.length - 1)) * 12;

  if (unit.enemyRegrouping) {
    unit.enemyRegroupTimer = (unit.enemyRegroupTimer ?? 0) - delta;
    if ((unit.enemyRegroupTimer ?? 0) <= 0) {
      unit.enemyRegrouping = false;
      unit.enemyRegroupTimer = undefined;
    } else {
      const homeX = unit.aiHomeX ?? unit.x;
      const homeY = unit.aiHomeY ?? unit.y;
      const t = Date.now() / 1000;
      const phase = unit.id.charCodeAt(unit.id.length - 1);
      moveToward(unit, homeX + Math.sin(t * 0.9 + phase) * 55, homeY + Math.cos(t * 0.7 + phase * 2) * 25, unit.speed * 0.45 * speedMul, delta);
      unit.isShooting = false;
      unit.shootTarget = undefined;
      return;
    }
  }

  if (unit.retreatTargetX !== undefined) {
    const dx = unit.retreatTargetX - unit.x;
    if (Math.abs(dx) > 6) {
      unit.x += Math.sign(dx) * unit.speed * 0.85 * speedMul * delta;
    } else {
      unit.retreatTargetX = undefined;
      unit.aiHomeX = unit.x;
      unit.aiHomeY = unit.y;
      unit.enemyRegrouping = true;
      unit.enemyRegroupTimer = 5 + Math.random() * 4;
    }
    unit.isShooting = false;
    return;
  }

  if (foe && dist <= unit.range) {
    maybeThrowGrenade(unit, foe, dist, ctx);
    tryFire(unit, foe, projectiles, berserk ? 0.06 : 0);
  } else {
    let targetX = unit.x + 140;
    let targetY = unit.y + organicWander;
    if (foe) {
      targetX = foe.x;
      targetY = foe.y;
    }
    const dx = targetX - unit.x;
    const dy = targetY - unit.y;
    const len = Math.hypot(dx, dy);
    if (len > 0) {
      unit.x += (dx / len) * unit.speed * speedMul * delta;
      unit.y += (dy / len) * unit.speed * speedMul * delta;
    }
  }
}

function updateStructure(unit: Unit, ctx: BattleContext, squadsById: Map<string, Squad>): void {
  const { units, projectiles, throwGrenade } = ctx;

  if (unit.unitClass === 'enemy_mortar') {
    if (unit.shellCooldown !== undefined && unit.shellCooldown > 0) {
      unit.shellCooldown -= ctx.delta;
    }
    const { foe } = findBestTarget(unit, units, true);
    if (foe && Math.hypot(unit.x - foe.x, unit.y - foe.y) <= unit.range) {
      fireShell(unit, foe, ctx, 52, unit.attack, 2.8);
    }
    return;
  }

  if (unit.unitClass === 'enemy_artillery') {
    if (unit.shellCooldown !== undefined && unit.shellCooldown > 0) {
      unit.shellCooldown -= ctx.delta;
    }
    const { foe } = findBestTarget(unit, units, true);
    if (foe && Math.hypot(unit.x - foe.x, unit.y - foe.y) <= unit.range) {
      fireShell(unit, foe, ctx, 58, unit.attack, 3.4);
    }
    return;
  }

  if (unit.unitClass === 'field_gun') {
    if (unit.shellCooldown !== undefined && unit.shellCooldown > 0) {
      unit.shellCooldown -= ctx.delta;
    }
    const { foe } = findNearestFoe(unit, units);
    if (foe && foe.team === 'enemy' && Math.hypot(unit.x - foe.x, unit.y - foe.y) <= unit.range) {
      fireShell(unit, foe, ctx, 48, unit.attack, 2.5);
    }
    return;
  }

  const { foe, dist } = findNearestFoe(unit, units);
  if (!foe) return;

  if ((unit.unitClass === 'mine_single' || unit.unitClass === 'mine_2x2') && dist <= unit.range) {
    applyAreaDamage(units, ctx.squads, unit.x, unit.y, unit.range + 20, unit.attack);
    unit.hp = 0;
    return;
  }

  if (unit.unitClass === 'bunker' && dist <= unit.range) {
    tryFire(unit, foe, projectiles);
  }

  if (unit.unitClass === 'barbed_wire' && dist <= unit.range && unit.attackCooldown <= 0) {
    applyDamageTo(foe, unit.attack + foe.armor, units, squadsById);
    unit.attackCooldown = unit.maxCooldown * 1000;
  }

  if (!throwGrenade) return;
}

export function updateBattle(ctx: BattleContext): void {
  const { units, squads, delta, terrain } = ctx;
  const squadsById = new Map(squads.map(s => [s.id, s] as const));

  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const u1 = units[i];
      const u2 = units[j];
      if (u1.hp <= 0 || u2.hp <= 0) continue;
      if (u1.team !== u2.team) continue;
      if (isStructure(u1.unitClass) || isStructure(u2.unitClass)) continue;

      const dx = u1.x - u2.x;
      const dy = u1.y - u2.y;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = (u1.unitClass === 'light_tank' || u2.unitClass === 'light_tank') ? 40 : 22;
      if (dist < minDist && dist > 0) {
        const push = ((minDist - dist) / dist) * 0.5;
        u1.x += dx * push;
        u1.y += dy * push;
        u2.x -= dx * push;
        u2.y -= dy * push;
      }
    }
  }

  if (terrain?.houses) {
    units.forEach(u => {
      if (!isStructure(u.unitClass) && u.hp > 0) pushOutOfHouse(u, terrain.houses);
    });
  }

  units.forEach(u => {
    if (u.hp <= 0) { u.isShooting = false; return; }
    const hqDefense = u.unitClass === 'enemy_mortar' || u.unitClass === 'enemy_artillery';
    const minX = hqDefense ? 10 : ENEMY_HQ_WIDTH + 8;
    const maxX = hqDefense ? ENEMY_HQ_WIDTH - 10 : ARENA_WIDTH - 12;
    u.x = Math.max(minX, Math.min(maxX, u.x));
    u.y = Math.max(12, Math.min(ARENA_HEIGHT - 12, u.y));
    if (u.attackCooldown > 0) u.attackCooldown -= delta * 1000;
    if (u.grenadeCooldown !== undefined && u.grenadeCooldown > 0) u.grenadeCooldown -= delta;
    if (u.isShooting && u.lastShotTime && Date.now() - u.lastShotTime > 150) {
      u.isShooting = false;
      u.shootTarget = undefined;
    }
  });

  units.forEach(u => {
    if (u.hp > 0 && isStructure(u.unitClass)) updateStructure(u, ctx, squadsById);
  });

  units.forEach(u => {
    if (u.hp > 0 && u.team === 'enemy' && !isStructure(u.unitClass)) updateEnemyUnit(u, ctx);
  });

  squads.forEach(squad => {
    if (squad.team === 'player') updatePlayerSquad(squad, ctx);
  });

  updateProjectiles(ctx, squadsById);

  if (terrain?.houses) {
    units.forEach(u => {
      if (!isStructure(u.unitClass) && u.hp > 0) pushOutOfHouse(u, terrain.houses);
    });
  }
}

export function triggerSectorFallback(units: Unit[], squads: Squad[], lostSector: number): void {
  const nextSector = Math.min(SECTOR_COUNT, lostSector + 1);
  const tent = findTent(units);
  const rallyX = tent ? tent.x - 50 : sectorRightEdge(nextSector) - 100;

  for (const squad of squads) {
    if (squad.team !== 'player') continue;
    squad.rallyX = rallyX;
    squad.rallyY = Math.max(140, Math.min(ARENA_HEIGHT - 140, tent ? tent.y + (squad.slotY - ARENA_HEIGHT / 2) * 0.5 : squad.slotY));
    squad.slotX = defenseLineX(nextSector);
    if (squad.state !== 'suppressed' && squad.state !== 'routing') {
      squad.state = 'retreating';
    }
  }

  for (const u of units) {
    if (u.hp <= 0 || u.team !== 'enemy' || isStructure(u.unitClass)) continue;
    if (getSector(u.x) <= lostSector) {
      const pullback = 120 + Math.random() * 80;
      u.retreatTargetX = Math.max(ENEMY_HQ_WIDTH + 20, Math.min(u.x - pullback, sectorRightEdge(lostSector) - 120));
      u.moveTarget = undefined;
      u.enemyRegrouping = false;
      u.isShooting = false;
      u.shootTarget = undefined;
    }
  }
}

export function countPlayerCombatInSector(units: Unit[], sector: number): number {
  return units.filter(u =>
    u.team === 'player' && u.hp > 0 && !isStructure(u.unitClass) &&
    getSector(u.x) === sector && u.damageReduction !== 0.5,
  ).length;
}

export function countActiveEnemiesInSector(units: Unit[], sector: number): number {
  return units.filter(u =>
    u.team === 'enemy' && u.hp > 0 && !u.enemyRegrouping &&
    u.retreatTargetX === undefined && getSector(u.x) === sector,
  ).length;
}

/** Pick best arty target: dense player clusters or high-value positions */
export function pickArtilleryTarget(units: Unit[], frontSector: number): { x: number; y: number } | null {
  const candidates = units.filter(u =>
    u.team === 'player' && u.hp > 0 && !isStructure(u.unitClass) &&
    getSector(u.x) <= frontSector + 1,
  );
  if (candidates.length === 0) {
    const structures = units.filter(u =>
      u.team === 'player' && u.hp > 0 &&
      (u.unitClass === 'bunker' || u.unitClass === 'field_gun' || u.unitClass === 'mg_gunner'),
    );
    if (structures.length === 0) return null;
    const pick = structures[Math.floor(Math.random() * structures.length)];
    return { x: pick.x, y: pick.y };
  }

  let bestX = 0;
  let bestY = 0;
  let bestScore = -1;
  for (const c of candidates) {
    let score = 0;
    for (const other of candidates) {
      if (Math.hypot(c.x - other.x, c.y - other.y) < 100) score += 1;
    }
    if (HIGH_VALUE_TARGETS.has(c.unitClass)) score += 3;
    if (score > bestScore) {
      bestScore = score;
      bestX = c.x;
      bestY = c.y;
    }
  }
  return { x: bestX, y: bestY };
}

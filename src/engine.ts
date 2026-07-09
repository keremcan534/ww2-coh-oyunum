import type { Unit, SeededTerrain, Squad, Projectile, Team } from './types';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  COVER_CLASSES,
  ENEMY_HQ_WIDTH,
  HIGH_VALUE_TARGETS,
  SECTOR_COUNT,
  STRUCTURE_CLASSES,
  TANK_CLASSES,
  sectorRightEdge,
  getSector,
  defenseLineX,
} from './constants';
import {
  updatePlayerSquad,
  processMgCasualties,
  updateLightTank,
  findNearestFoe,
  findBestTarget,
  tryFire,
  maybeThrowGrenade,
  moveToward,
} from './ai/squadAI';
import { defenseLineRally } from './ai/movement';

export { processMgCasualties, updatePlayerSquad };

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

function isStructure(cls: Unit['unitClass']): boolean {
  return STRUCTURE_CLASSES.has(cls);
}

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

function shouldDodgeStrike(unit: Unit): boolean {
  const seed = (unit.id.charCodeAt(unit.id.length - 1) + unit.id.charCodeAt(0)) % 100;
  let holdThreshold = 42;
  if (unit.unitClass === 'mg_gunner' || unit.unitClass === 'deployed_mg') holdThreshold = 82;
  else if (TANK_CLASSES.has(unit.unitClass)) holdThreshold = 72;
  else if (unit.unitClass === 'at_infantry') holdThreshold = 68;
  else if (unit.unitClass === 'bunker' || unit.unitClass === 'field_gun') return false;
  return seed < holdThreshold;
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

function updateEnemyUnit(unit: Unit, ctx: BattleContext): void {
  const { units, delta, projectiles, enemyIntensity, strikes } = ctx;
  if (TANK_CLASSES.has(unit.unitClass)) {
    updateLightTank(unit, ctx);
    return;
  }

  const intensity = enemyIntensity ?? 0;
  const desperation = ctx.enemyDesperation ?? 0;
  const berserk = intensity > 0.3;
  // Sole source of enemy speed/fire-rate scaling (see makeEnemyUnit) — capped
  // moderately so "the pool is thinning" reads as brisker, not comically fast.
  const speedMul = (berserk ? 1 + (intensity - 0.3) * 0.4 : 1) + desperation * 0.25;
  const hitBonus = (berserk ? 0.06 : 0) + desperation * 0.1;

  const danger = desperation > 0.55 ? null : dangerFromStrikes(unit, strikes);
  if (danger && shouldDodgeStrike(unit)) {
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
    tryFire(unit, foe, projectiles, hitBonus);
  } else {
    const laneY = unit.aiHomeY ?? unit.y;
    const frontLine = defenseLineX(ctx.frontSector);
    const idHash = unit.id.charCodeAt(0) + unit.id.charCodeAt(unit.id.length - 1);
    const lateral = (idHash % 9 - 4) * 28;

    let targetX: number;
    let targetY: number;

    if (foe && dist < 420) {
      // Close on the fight but spread laterally — stops one-pixel blob pileups.
      targetX = foe.x - 50 + (idHash % 5 - 2) * 18;
      targetY = foe.y + lateral;
    } else {
      // March on assigned lane toward the player's defense line.
      targetX = Math.max(unit.x + 90, frontLine - 180 + (idHash % 7) * 45);
      targetY = laneY + organicWander + lateral * 0.35;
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
  const { units, projectiles } = ctx;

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
      return;
    }
    // Indirect fire — rear-deployed guns shell enemy clusters by sector,
    // not by LOS range (900px from x≈5500 never reaches spawn at x≈200).
    const cluster = pickClusterTarget(units, 'enemy', ctx.frontSector);
    if (cluster) {
      fireShell(unit, { x: cluster.x, y: cluster.y } as Unit, ctx, 48, unit.attack, 2.5);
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
      if (Math.abs(dx) > 55 || Math.abs(dy) > 55) continue;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const minDist = (TANK_CLASSES.has(u1.unitClass) || TANK_CLASSES.has(u2.unitClass)) ? 40 : 22;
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

/** Sector loss: rally to the NEW defense line (not the tent). Tent stays rear hospital. */
export function triggerSectorFallback(units: Unit[], squads: Squad[], lostSector: number): void {
  const nextSector = Math.min(SECTOR_COUNT, lostSector + 1);

  for (const squad of squads) {
    if (squad.team !== 'player') continue;
    const line = defenseLineRally(squad, nextSector);
    squad.slotX = line.x;
    squad.rallyX = line.x;
    squad.rallyY = line.y;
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

export function pickClusterTarget(units: Unit[], team: Team, frontSector: number): { x: number; y: number } | null {
  const candidates = units.filter(u =>
    u.team === team && u.hp > 0 && !isStructure(u.unitClass) &&
    getSector(u.x) <= frontSector + 1,
  );
  if (candidates.length === 0) return null;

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

export function pickArtilleryTarget(units: Unit[], frontSector: number): { x: number; y: number } | null {
  const cluster = pickClusterTarget(units, 'player', frontSector);
  if (cluster) return cluster;
  const structures = units.filter(u =>
    u.team === 'player' && u.hp > 0 &&
    (u.unitClass === 'bunker' || u.unitClass === 'field_gun' || u.unitClass === 'mg_gunner'),
  );
  if (structures.length === 0) return null;
  const pick = structures[Math.floor(Math.random() * structures.length)];
  return { x: pick.x, y: pick.y };
}

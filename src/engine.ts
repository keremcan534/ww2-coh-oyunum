import type { Unit, SeededTerrain, Squad, Projectile } from './types';
import {
  ARENA_WIDTH,
  ARENA_HEIGHT,
  BASE_STATS,
  COVER_CLASSES,
  STRUCTURE_CLASSES,
  sectorRightEdge,
  defenseLineX,
  getSector,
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
}

const FORMATION_OFFSETS = [
  { x: 0, y: 0 },
  { x: 16, y: -34 },
  { x: -16, y: 34 },
  { x: 18, y: 34 },
  { x: -18, y: -34 },
  { x: 0, y: 62 },
];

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

export function pushOutOfHouse(unit: { x: number; y: number }, houses: SeededTerrain['houses']): void {
  for (const h of houses) {
    const hw = h.width / 2 + 8;
    const hh = h.height / 2 + 8;
    const dx = unit.x - h.x;
    const dy = unit.y - h.y;
    if (Math.abs(dx) < hw && Math.abs(dy) < hh) {
      if (Math.abs(dx) / hw > Math.abs(dy) / hh) {
        unit.x = dx > 0 ? h.x + hw : h.x - hw;
      } else {
        unit.y = dy > 0 ? h.y + hh : h.y - hh;
      }
    }
  }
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

function applyDamageTo(target: Unit, raw: number, units: Unit[], squadsById: Map<string, Squad>): void {
  const cover = getCoverBonus(target, units);
  const reduction = target.damageReduction ?? 0;
  const dealt = Math.max(1, Math.max(1, raw - (target.armor + cover)) * (1 - reduction));
  target.hp -= dealt;
  if (target.squadId) {
    const sq = squadsById.get(target.squadId);
    if (sq) sq.recentDamage += dealt;
  }
}

/** Area damage (artillery/mines): ignores armor, respects retreat reduction, feeds suppression. */
export function applyAreaDamage(units: Unit[], squads: Squad[], x: number, y: number, radius: number, dmg: number): void {
  const byId = new Map(squads.map(s => [s.id, s] as const));
  for (const u of units) {
    if (u.hp <= 0) continue;
    if (Math.hypot(u.x - x, u.y - y) <= radius) {
      const reduction = u.damageReduction ?? 0;
      const dealt = dmg * (1 - reduction);
      u.hp -= dealt;
      if (u.squadId) {
        const sq = byId.get(u.squadId);
        if (sq) sq.recentDamage += dealt;
      }
    }
  }
}

function tryFire(unit: Unit, target: Unit, projectiles: Projectile[]): void {
  if (unit.attackCooldown > 0) return;
  const isMg = unit.unitClass === 'archer' || unit.unitClass === 'bunker';
  let hitChance = 0.35;

  if (isMg) {
    if (unit.burstCount === undefined) unit.burstCount = 5;
    hitChance = 0.18;
    unit.burstCount -= 1;
    if (unit.burstCount <= 0) {
      unit.attackCooldown = 2600;
      unit.burstCount = 5;
    } else {
      unit.attackCooldown = 140;
    }
  } else {
    unit.attackCooldown = unit.maxCooldown * 1000;
  }

  projectiles.push({
    id: nextId('blt'),
    x: unit.x,
    y: unit.y,
    tx: target.x,
    ty: target.y,
    speed: 720,
    team: unit.team,
    targetId: target.id,
    damage: unit.attack,
    hitChance,
  });

  unit.isShooting = true;
  unit.shootTarget = { x: target.x, y: target.y };
  unit.lastShotTime = Date.now();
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

function updatePlayerSquad(squad: Squad, ctx: BattleContext): void {
  const { units, delta, projectiles, strikes } = ctx;
  const unitById = new Map(units.map(u => [u.id, u] as const));
  const members = squad.memberIds
    .map(id => unitById.get(id))
    .filter((u): u is Unit => !!u && u.hp > 0);

  if (members.length === 0) return; // squad wiped — cleaned up by caller

  const totalHp = members.reduce((s, m) => s + m.hp, 0);
  const maxHp = members.reduce((s, m) => s + m.maxHp, 0);
  const hpRatio = totalHp / maxHp;

  // Recent-damage decay
  squad.recentDamage = Math.max(0, squad.recentDamage - maxHp * 0.3 * delta);

  // Sudden heavy damage pins the squad: no retreat possible → wipe risk
  if (squad.state !== 'suppressed' && squad.state !== 'resting' && squad.recentDamage > maxHp * 0.32) {
    squad.state = 'suppressed';
    squad.suppressTimer = 2.6;
  }

  // Auto-retreat at low HP (only if not pinned)
  if (squad.state !== 'suppressed' && squad.state !== 'retreating' && squad.state !== 'resting' && hpRatio < 0.35) {
    squad.state = 'retreating';
  }

  const setReduction = (v: number) => members.forEach(m => { m.damageReduction = v; });

  switch (squad.state) {
    case 'suppressed': {
      setReduction(0);
      squad.suppressTimer -= delta;
      members.forEach(m => {
        m.isShooting = false;
        m.shootTarget = undefined;
      });
      if (squad.suppressTimer <= 0) {
        squad.state = hpRatio < 0.35 ? 'retreating' : 'defending';
        squad.recentDamage = 0;
      }
      break;
    }

    case 'retreating': {
      setReduction(0.5);
      let arrived = 0;
      members.forEach((m, i) => {
        const off = FORMATION_OFFSETS[i % FORMATION_OFFSETS.length];
        const rem = moveToward(m, squad.rallyX + off.x, squad.rallyY + off.y, Math.max(m.speed, 85) * 1.2, delta);
        if (rem < 14) arrived += 1;
        m.isShooting = false;
        m.shootTarget = undefined;
      });
      if (arrived >= members.length) {
        squad.state = 'resting';
      }
      break;
    }

    case 'resting': {
      setReduction(0);
      members.forEach(m => {
        m.hp = Math.min(m.maxHp * 0.9, m.hp + 10 * delta);
      });
      if (hpRatio >= 0.82) {
        squad.state = 'advancing';
      }
      break;
    }

    case 'advancing':
    case 'defending': {
      setReduction(0);
      let arrived = 0;

      members.forEach((m, i) => {
        // Dodge incoming artillery first
        const danger = dangerFromStrikes(m, strikes);
        if (danger) {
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

        // Auto-cover: snap post to nearby cover structure
        let bestCover: Unit | null = null;
        let bestD = 80;
        for (const c of units) {
          if (!COVER_CLASSES.has(c.unitClass) || c.hp <= 0) continue;
          const d = Math.hypot(postX - c.x, postY - c.y);
          if (d < bestD) {
            bestD = d;
            bestCover = c;
          }
        }
        if (bestCover) {
          postX = bestCover.x + (i % 2 === 0 ? 14 : -14);
          postY = bestCover.y + (i % 3 - 1) * 16;
        }

        const { foe, dist } = findNearestFoe(m, units);
        const engaged = foe && dist <= m.range;

        if (engaged) {
          // Hold and fight
          tryFire(m, foe, projectiles);
          arrived += 1;
        } else {
          const rem = moveToward(m, postX, postY, m.speed, delta);
          if (rem < 12) arrived += 1;
        }
      });

      if (squad.state === 'advancing' && arrived >= Math.ceil(members.length * 0.7)) {
        squad.state = 'defending';
      }

      // Engineers auto-build sandbags at their posts
      if (squad.squadType === 'engineer' && squad.state === 'defending' && squad.builtCount < 5) {
        squad.buildTimer -= delta;
        if (squad.buildTimer <= 0) {
          const builder = members[squad.builtCount % members.length];
          const bx = builder.x - 26; // sandbag slightly toward the enemy side (west)
          const by = builder.y;
          const tooClose = ctx.units.some(u =>
            COVER_CLASSES.has(u.unitClass) && u.hp > 0 && Math.hypot(u.x - bx, u.y - by) < 46,
          );
          if (!tooClose) {
            const stats = BASE_STATS.sandbag;
            ctx.units.push({
              id: nextId('sbag'),
              team: 'player',
              unitClass: 'sandbag',
              x: bx, y: by,
              hp: stats.hp, maxHp: stats.maxHp,
              attack: 0, armor: stats.armor, speed: 0, range: 0,
              maxCooldown: 999, attackCooldown: 0,
            });
            squad.builtCount += 1;
          }
          squad.buildTimer = 6;
        }
      }
      break;
    }
  }
}

function updateEnemyUnit(unit: Unit, ctx: BattleContext): void {
  const { units, delta, projectiles } = ctx;

  const { foe, dist } = findNearestFoe(unit, units);
  const organicWander = Math.sin(Date.now() / 400 + unit.id.charCodeAt(unit.id.length - 1)) * 12;

  // Guard duty after sector capture: pace around, hold fire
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
      moveToward(unit, homeX + Math.sin(t * 0.9 + phase) * 55, homeY + Math.cos(t * 0.7 + phase * 2) * 25, unit.speed * 0.45, delta);
      unit.isShooting = false;
      unit.shootTarget = undefined;
      return;
    }
  }

  // Pull back west after capturing a sector
  if (unit.retreatTargetX !== undefined) {
    const dx = unit.retreatTargetX - unit.x;
    if (Math.abs(dx) > 6) {
      unit.x += Math.sign(dx) * unit.speed * 0.85 * delta;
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
    tryFire(unit, foe, projectiles);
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
      unit.x += (dx / len) * unit.speed * delta;
      unit.y += (dy / len) * unit.speed * delta;
    }
  }
}

function updateStructure(unit: Unit, ctx: BattleContext, squadsById: Map<string, Squad>): void {
  const { units, projectiles } = ctx;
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
    applyDamageTo(foe, unit.attack + foe.armor, units, squadsById); // wire ignores armor
    unit.attackCooldown = unit.maxCooldown * 1000;
  }
}

export function updateBattle(ctx: BattleContext): void {
  const { units, squads, delta, terrain } = ctx;
  const squadsById = new Map(squads.map(s => [s.id, s] as const));

  // Same-team separation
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
      const minDist = 22;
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

  // Clamp + cooldowns + muzzle flash cleanup
  units.forEach(u => {
    if (u.hp <= 0) {
      u.isShooting = false;
      return;
    }
    u.x = Math.max(12, Math.min(ARENA_WIDTH - 12, u.x));
    u.y = Math.max(12, Math.min(ARENA_HEIGHT - 12, u.y));
    if (u.attackCooldown > 0) u.attackCooldown -= delta * 1000;
    if (u.isShooting && u.lastShotTime && Date.now() - u.lastShotTime > 150) {
      u.isShooting = false;
      u.shootTarget = undefined;
    }
  });

  // Structures (both teams)
  units.forEach(u => {
    if (u.hp > 0 && isStructure(u.unitClass)) updateStructure(u, ctx, squadsById);
  });

  // Enemy AI
  units.forEach(u => {
    if (u.hp > 0 && u.team === 'enemy' && !isStructure(u.unitClass)) updateEnemyUnit(u, ctx);
  });

  // Player squads
  squads.forEach(squad => {
    if (squad.team === 'player') updatePlayerSquad(squad, ctx);
  });

  updateProjectiles(ctx, squadsById);
}

/** Sector fell: player squads flee east; enemies cease fire, step back west and stand guard. */
export function triggerSectorFallback(units: Unit[], squads: Squad[], lostSector: number): void {
  const nextSector = Math.min(3, lostSector + 1);
  const rallyX = sectorRightEdge(nextSector) - 100;

  for (const squad of squads) {
    if (squad.team !== 'player') continue;
    squad.rallyX = rallyX;
    squad.rallyY = Math.max(140, Math.min(ARENA_HEIGHT - 140, squad.slotY));
    squad.slotX = defenseLineX(nextSector);
    // Pinned squads cannot flee — wipe risk
    if (squad.state !== 'suppressed') {
      squad.state = 'retreating';
    }
  }

  for (const u of units) {
    if (u.hp <= 0 || u.team !== 'enemy' || isStructure(u.unitClass)) continue;
    if (getSector(u.x) <= lostSector) {
      const pullback = 120 + Math.random() * 80;
      u.retreatTargetX = Math.max(30, Math.min(u.x - pullback, sectorRightEdge(lostSector) - 120));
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

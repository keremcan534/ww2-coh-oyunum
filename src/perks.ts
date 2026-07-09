import type { Unit, UnitClass } from './types';

/** Golden ratio — the scaling basis for reward power (veterancy steps, heavy
 * unit stat boosts, economy multipliers) so upgrades compound harmoniously. */
export const PHI = 1.618;
/** +~31% per veterancy level, derived from φ. */
export const VET_STEP = 1 + (PHI - 1) / 2;

/** Persistent, run-long modifiers granted by roguelite perk picks. */
export interface RunModifiers {
  riflemanVet: number;
  mgVet: number;
  assaultVet: number;
  engineerBuildMul: number;
  incomeMul: number;
  airStrikeLevel: number;
  strafingLevel: number;
  /** Drained by the game loop → spawns the reward unit. */
  pendingHeavyTanks: number;
  pendingHeavyArty: number;
}

export function createRunModifiers(): RunModifiers {
  return {
    riflemanVet: 0, mgVet: 0, assaultVet: 0,
    engineerBuildMul: 1, incomeMul: 1,
    airStrikeLevel: 0, strafingLevel: 0,
    pendingHeavyTanks: 0, pendingHeavyArty: 0,
  };
}

const MG_CLASSES: UnitClass[] = ['mg_gunner', 'mg_assistant', 'deployed_mg'];

/** Veterancy multiplier for a freshly-spawned player unit of this class. */
export function veterancyMul(mods: RunModifiers, unitClass: UnitClass): number {
  if (unitClass === 'rifleman') return Math.pow(VET_STEP, mods.riflemanVet);
  if (MG_CLASSES.includes(unitClass)) return Math.pow(VET_STEP, mods.mgVet);
  if (unitClass === 'assault_trooper') return Math.pow(VET_STEP, mods.assaultVet);
  return 1;
}

/** Bake current veterancy into a newly-created player unit. */
export function applyVeterancy(unit: Unit, mods: RunModifiers): void {
  const mul = veterancyMul(mods, unit.unitClass);
  if (mul === 1) return;
  unit.maxHp = Math.round(unit.maxHp * mul);
  unit.hp = Math.round(unit.hp * mul);
  unit.attack = Math.round(unit.attack * mul);
}

/** Buff units already on the field by one veterancy step. */
function buffExisting(units: Unit[], classes: UnitClass[]): void {
  for (const u of units) {
    if (u.team !== 'player' || u.hp <= 0 || !classes.includes(u.unitClass)) continue;
    u.maxHp = Math.round(u.maxHp * VET_STEP);
    u.hp = Math.round(u.hp * VET_STEP);
    u.attack = Math.round(u.attack * VET_STEP);
  }
}

export interface PerkContext {
  mods: RunModifiers;
  units: Unit[];
}

export interface Perk {
  id: string;
  icon: string;
  label: string;
  desc: string;
  apply: (ctx: PerkContext) => void;
}

export const PERKS: Perk[] = [
  {
    id: 'air_strike', icon: '✈️', label: 'AIR STRIKE',
    desc: 'Bombing run hits the densest enemy cluster ~every 20s (stacks: faster & harder)',
    apply: ({ mods }) => { mods.airStrikeLevel += 1; },
  },
  {
    id: 'strafing_run', icon: '🛩️', label: 'STRAFING RUN',
    desc: 'Fighter passes rake a line across the enemy front (stacks: faster)',
    apply: ({ mods }) => { mods.strafingLevel += 1; },
  },
  {
    id: 'super_heavy_tank', icon: '🛡️', label: 'SUPER-HEAVY TANK',
    desc: 'Deploy a devastating heavy tank at the front right now',
    apply: ({ mods }) => { mods.pendingHeavyTanks += 1; },
  },
  {
    id: 'heavy_artillery', icon: '💥', label: '250mm ARTILLERY',
    desc: 'Emplace a long-range 250mm gun in your rear',
    apply: ({ mods }) => { mods.pendingHeavyArty += 1; },
  },
  {
    id: 'rifle_vet', icon: '🎖️', label: 'RIFLE VETERANS',
    desc: 'All riflemen +31% HP & damage, now and for the rest of the run (stacks)',
    apply: ({ mods, units }) => { mods.riflemanVet += 1; buffExisting(units, ['rifleman']); },
  },
  {
    id: 'mg_vet', icon: '🎖️', label: 'MG VETERANS',
    desc: 'All MG crews +31% HP & damage, now and for the rest of the run (stacks)',
    apply: ({ mods, units }) => { mods.mgVet += 1; buffExisting(units, MG_CLASSES); },
  },
  {
    id: 'assault_vet', icon: '🎖️', label: 'ASSAULT VETERANS',
    desc: 'All assault troops +31% HP & damage (stacks)',
    apply: ({ mods, units }) => { mods.assaultVet += 1; buffExisting(units, ['assault_trooper']); },
  },
  {
    id: 'combat_engineers', icon: '🔧', label: 'COMBAT ENGINEERS',
    desc: 'Engineers build cover twice as fast',
    apply: ({ mods }) => { mods.engineerBuildMul *= 2; },
  },
  {
    id: 'war_economy', icon: '💰', label: 'WAR ECONOMY',
    desc: '+31% gold income for the rest of the run',
    apply: ({ mods }) => { mods.incomeMul *= VET_STEP; },
  },
];

/** Two distinct random perks for a sector-fall choice. */
export function pickTwoPerks(): Perk[] {
  const pool = [...PERKS];
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, 2);
}

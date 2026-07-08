export type Team = 'player' | 'enemy';
export type UnitClass =
  | 'swordsman'
  | 'archer'
  | 'cavalry'
  | 'engineer'
  | 'bunker'
  | 'barbed_wire'
  | 'tank_trap'
  | 'mine_2x2'
  | 'mine_single'
  | 'sandbag'
  | 'trench'
  | 'foxhole';

export type ShopCategory = 'units' | 'buildings' | 'defensive';

export type SquadType = 'rifle' | 'mg' | 'assault' | 'engineer';

export type SquadState =
  | 'advancing'   // moving to assigned defense slot
  | 'defending'   // in position: cover + fire
  | 'suppressed'  // pinned by heavy sudden damage; cannot retreat or fire
  | 'retreating'  // falling back to rally point, 50% damage reduction
  | 'resting';    // recovering at rally before re-advancing

export interface Squad {
  id: string;
  team: Team;
  squadType: SquadType;
  memberIds: string[];
  state: SquadState;
  slotX: number;
  slotY: number;
  rallyX: number;
  rallyY: number;
  /** damage absorbed recently — big spikes trigger suppression (wipe risk) */
  recentDamage: number;
  suppressTimer: number;
  buildTimer: number;
  builtCount: number;
}

export interface Projectile {
  id: string;
  x: number;
  y: number;
  tx: number;
  ty: number;
  speed: number;
  team: Team;
  targetId: string;
  damage: number;
  hitChance: number;
  done?: boolean;
}

export interface ProductionItem {
  squadType: SquadType;
  remaining: number;
  total: number;
}

export interface Unit {
  id: string;
  team: Team;
  unitClass: UnitClass;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  attack: number;
  armor: number;
  speed: number;
  range: number;
  maxCooldown: number;
  attackCooldown: number;
  squadId?: string;
  upgradeApplied?: string;
  aiPersonality?: 'ambusher' | 'aggressive' | 'balanced' | 'defensive';
  aiHomeX?: number;
  aiHomeY?: number;
  retreatTargetX?: number;
  retreatTargetY?: number;
  moveTarget?: { x: number; y: number };
  isShooting?: boolean;
  shootTarget?: { x: number; y: number };
  lastShotTime?: number;
  burstCount?: number;
  /** 0–1 damage multiplier reduction while retreating */
  damageReduction?: number;
  enemyRegrouping?: boolean;
  enemyRegroupTimer?: number;
}

export interface SeededTerrain {
  seed: number;
  trees?: { x: number; y: number }[];
  hills: { cx: number; cy: number; r: number }[];
  houses: { x: number; y: number; width: number; height: number; type: number; angle: number }[];
}

export interface Upgrade {
  id: string;
  label: string;
  description: string;
  apply: (unit: Unit) => void;
}

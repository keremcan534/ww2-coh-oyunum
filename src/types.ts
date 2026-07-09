export type Team = 'player' | 'enemy';
export type Phase = 'menu' | 'prepare' | 'battle' | 'ended';
export type UnitClass =
  | 'rifleman'
  | 'mg_gunner'
  | 'assault_trooper'
  | 'at_infantry'
  | 'engineer'
  | 'medic'
  | 'bunker'
  | 'field_gun'
  | 'medical_tent'
  | 'enemy_mortar'
  | 'enemy_artillery'
  | 'barbed_wire'
  | 'tank_trap'
  | 'mine_2x2'
  | 'mine_single'
  | 'sandbag'
  | 'trench'
  | 'foxhole'
  | 'light_tank'
  | 'medium_tank'
  | 'heavy_tank'
  | 'mg_assistant'
  | 'deployed_mg'
  | 'player_ally'
  | 'enemy_ally';

export type ShopCategory = 'units' | 'buildings' | 'defensive';

export type SquadType = 'rifle' | 'mg' | 'assault' | 'at' | 'tank' | 'medium_tank' | 'heavy_tank' | 'engineer' | 'medic';

export type SquadState =
  | 'advancing'
  | 'defending'
  | 'suppressed'
  | 'retreating'
  | 'routing'
  | 'resting';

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
  recentDamage: number;
  suppressTimer: number;
  buildTimer: number;
  builtCount: number;
  reinforceTimer: number;
  /** Green ally squad: AI-run, fights like a player squad but not selectable
   * and not reinforced from the player's gold. */
  autonomous?: boolean;
  /** MG squad: current gunner unit id */
  mgGunnerId?: string;
  /** MG squad: id of deployed_mg on ground when crew wiped / gunner killed */
  droppedMgId?: string;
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
  grenadeCooldown?: number;
  shellCooldown?: number;
  damageReduction?: number;
  enemyRegrouping?: boolean;
  enemyRegroupTimer?: number;
  /** Tank hull facing (radians) */
  hullAngle?: number;
  /** Tread animation phase */
  treadPhase?: number;
  /** MG crew: gunner or assistant */
  mgCrewRole?: 'gunner' | 'assistant';
  /** Seconds remaining before MG can fire (setup / takeover) */
  mgSetupTimer?: number;
  /** Assistant moving to man a dropped MG */
  manningDroppedMgId?: string;
}

export interface SeededTerrain {
  seed: number;
  trees?: { x: number; y: number }[];
  rocks?: { x: number; y: number; size: number }[];
  hills: { cx: number; cy: number; r: number }[];
  houses: { x: number; y: number; width: number; height: number; type: number; angle: number }[];
}

export interface Upgrade {
  id: string;
  label: string;
  description: string;
  apply: (unit: Unit) => void;
}

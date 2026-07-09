import { useCallback, useEffect, useRef, useState } from 'react';
import { playSfx, startAmbience, startMusic, stopAmbience, stopMusic } from './audio';
import { MainMenu } from './components/MainMenu';
import { TerrainLayer } from './components/TerrainLayer';
import { SnowLayer } from './components/SnowLayer';
import { PerkModal } from './components/PerkModal';
import { TopHud } from './components/TopHud';
import { ArtilleryLayer } from './components/ArtilleryLayer';
import { AirLayer } from './components/AirLayer';
import { UnitShape } from './components/UnitShape';
import { ShopPanel } from './components/ShopPanel';
import { UnitPanel } from './components/UnitPanel';
import { ProjectileLayer } from './components/ProjectileLayer';
import { generateSeededTerrain } from './terrain';
import {
  applyAreaDamage,
  countActiveEnemiesInSector,
  countPlayerCombatInSector,
  findTent,
  pickArtilleryTarget,
  processMgCasualties,
  triggerSectorFallback,
  updateBattle,
} from './engine';
import {
  applyVeterancy,
  createRunModifiers,
  PHI,
  pickTwoPerks,
  VET_STEP,
  type Perk,
} from './perks';
import {
  createWaveManagerState,
  tickWaves,
  fieldLimitFor,
  ENEMY_MANPOWER,
  type WaveManagerState,
} from './wave/WaveManager';
import {
  createAirSupportState,
  tickAirSupport,
  type AirSupportState,
} from './air/AirSupport';
import { defenseLineRally, rearRallyPoint, squadLaneJitter } from './ai/movement';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_STATS,
  BATTLE_DEPLOY_BOOST_SEC,
  ENEMY_HQ_WIDTH,
  ENEMY_SPAWN_MAX_X,
  FIELD_LIMIT_BASE,
  KILL_BOUNTY,
  PASSIVE_INCOME,
  PASSIVE_INCOME_LATE_BONUS,
  SECTOR_COUNT,
  SECTOR_WIDTH,
  SQUAD_DEFS,
  STARTING_GOLD,
  STRUCTURE_CLASSES,
  TANK_CLASSES,
  defenseLineX,
  playerSafeZoneMinX,
  sectorCenterX,
  sectorLeftEdge,
  sectorRightEdge,
  spawnEnemyHQDefenses,
  UNIT_COSTS,
} from './constants';
import type {
  Phase,
  ProductionItem,
  Projectile,
  SeededTerrain,
  ShopCategory,
  Squad,
  SquadState,
  SquadType,
  Unit,
  UnitClass,
} from './types';
import type { SfxCategory } from './audio';

const DEPLOY_SFX: Partial<Record<SquadType, SfxCategory>> = {
  rifle: 'rifle_deployed',
  mg: 'mg_deployed',
  assault: 'assault_deployed',
  at: 'at_deployed',
  tank: 'armor_deployed',
  medium_tank: 'medium_tank_deployed',
  heavy_tank: 'heavy_armor_deployed',
};

/** Squad types the autonomous green ally can "buy" with its mirrored gold income.
 * Infantry only — they spawn as green player_ally squads and behave exactly like
 * our own squads (hold the line, retreat when hurt, rejoin), so MG-crew and tank
 * variants (which need special handling / render blue) are excluded. */
const ALLY_COMBAT_SQUAD_TYPES: SquadType[] = ['rifle', 'assault', 'at'];

/** Salvage gold per surviving member when a squad falls back — scaled up per
 * captured sector in the retreat-detection loop below. */
const RETREAT_GOLD_PER_MEMBER = 6;

interface ArtilleryStrike {
  id: string;
  x: number;
  y: number;
  timer: number;
  duration: number;
  exploded: boolean;
  radius: number;
  damage?: number;
  kind?: 'arty' | 'grenade' | 'mortar' | 'shell';
  originX?: number;
  originY?: number;
}

interface Decal { id: string; x: number; y: number; size: number; intensity?: number }
interface Corpse { id: string; x: number; y: number; team: string }

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 14;
const HOLD_PAN_MS = 140;
// Manual structures can be built anywhere east of the enemy approach lane
const BUILD_MIN_X = 210;

const SLOT_YS = [180, 400, 600, 800, 1020];
const TENT_REINFORCE_RADIUS = 260;

function createUnit(unitClass: UnitClass, team: Unit['team'], x: number, y: number, id: string): Unit {
  const stats = BASE_STATS[unitClass];
  const u: Unit = {
    id, team, unitClass, x, y,
    hp: stats.hp, maxHp: stats.maxHp, attack: stats.attack, armor: stats.armor,
    speed: stats.speed, range: stats.range, maxCooldown: stats.maxCooldown, attackCooldown: 0,
  };
  if (TANK_CLASSES.has(unitClass)) {
    u.hullAngle = team === 'player' ? Math.PI : 0;
    u.treadPhase = 0;
  }
  return u;
}

export default function App() {
  const [phase, setPhase] = useState<Phase>('menu');
  const [menuOpen, setMenuOpen] = useState(true);
  const [mapSeed, setMapSeed] = useState(1542);
  const [startingGold, setStartingGold] = useState(STARTING_GOLD);
  const [gold, setGold] = useState(STARTING_GOLD);
  const [gameSpeed, setGameSpeed] = useState(1);
  const [weatherEffect, setWeatherEffect] = useState(false);
  const [showGrid, setShowGrid] = useState(false);
  const [openCategory, setOpenCategory] = useState<ShopCategory | null>(null);
  const [selectedShop, setSelectedShop] = useState<UnitClass | null>(null);
  const [selectedUnitIds, setSelectedUnitIds] = useState<Set<string>>(new Set());
  const [pendingPerks, setPendingPerks] = useState<Perk[] | null>(null);
  const [units, setUnits] = useState<Unit[]>([]);
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  const [queue, setQueue] = useState<ProductionItem[]>([]);
  const [enemyInfo, setEnemyInfo] = useState({ pool: 0, field: 0, limit: FIELD_LIMIT_BASE });
  const [terrain, setTerrain] = useState<SeededTerrain | null>(null);
  const [craters, setCraters] = useState<Decal[]>([]);
  const [corpses, setCorpses] = useState<Corpse[]>([]);
  const [strikes, setStrikes] = useState<ArtilleryStrike[]>([]);
  const [airRuns, setAirRuns] = useState<AirSupportState['runs']>([]);
  const [prepareLeft, setPrepareLeft] = useState(0);
  const [result, setResult] = useState<'win' | 'lose' | null>(null);
  const [playerFrontSector, setPlayerFrontSector] = useState(1);
  const [tick, setTick] = useState(0);

  const [cam, setCam] = useState({ x: sectorCenterX(1), y: ARENA_HEIGHT / 2, zoom: 1 });
  const [fitScale, setFitScale] = useState(0.4);
  const [viewportSize, setViewportSize] = useState({ w: 800, h: 600 });

  const unitsRef = useRef<Unit[]>([]);
  const squadsRef = useRef<Squad[]>([]);
  const projectilesRef = useRef<Projectile[]>([]);
  const queueRef = useRef<ProductionItem[]>([]);
  const goldRef = useRef(STARTING_GOLD);
  const goldFractionRef = useRef(0);
  const waveRef = useRef<WaveManagerState>(createWaveManagerState());
  const airRef = useRef<AirSupportState>(createAirSupportState());
  // Green ally (fights for us) — mirrors our own gold economy
  const allyGoldRef = useRef(STARTING_GOLD);
  const allySpendTimerRef = useRef(0);
  const fallbackGraceRef = useRef(0);
  const tentRebuildRef = useRef(25);
  const corpsesRef = useRef<Corpse[]>([]);
  const cratersRef = useRef<Decal[]>([]);
  const strikesRef = useRef<ArtilleryStrike[]>([]);
  const terrainRef = useRef<SeededTerrain | null>(null);
  const playerFrontSectorRef = useRef(1);
  const phaseRef = useRef<Phase>('menu');
  const gameSpeedRef = useRef(1);
  const artyCooldownRef = useRef(10);
  const deployBoostRef = useRef(0);
  const sectorEmptyTimerRef = useRef(0);
  const winClearTimerRef = useRef(0);
  const idCounter = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);
  const openFirePlayedRef = useRef(false);
  const riflemanLastShotRef = useRef<Map<string, number>>(new Map());
  const squadStateRef = useRef<Map<string, SquadState>>(new Map());
  // Roguelite perks (chosen on each sector fall)
  const modsRef = useRef(createRunModifiers());
  const perkPendingRef = useRef(false);
  const selectedUnitIdsRef = useRef<Set<string>>(new Set());
  const syncAccumRef = useRef(0);

  const MAX_CORPSES = 60;
  const MAX_CRATERS = 80;
  const SYNC_INTERVAL_SEC = 0.05;

  const pointerRef = useRef({
    mode: 'idle' as 'idle' | 'pan' | 'hold' | 'place' | 'pinch',
    startX: 0, startY: 0, lastX: 0, lastY: 0,
    moved: false, button: 0, downAt: 0,
  });
  const activePointersRef = useRef(new Map<number, { x: number; y: number }>());
  const pinchRef = useRef({ dist: 0, midX: 0, midY: 0 });

  const effectiveScale = fitScale * cam.zoom;

  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => {
      setFitScale(Math.min(el.clientWidth / ARENA_WIDTH, el.clientHeight / ARENA_HEIGHT));
      setViewportSize({ w: el.clientWidth, h: el.clientHeight });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [menuOpen]);

  useEffect(() => { terrainRef.current = terrain; }, [terrain]);
  useEffect(() => { phaseRef.current = phase; }, [phase]);
  useEffect(() => { gameSpeedRef.current = gameSpeed; }, [gameSpeed]);
  useEffect(() => { selectedUnitIdsRef.current = selectedUnitIds; }, [selectedUnitIds]);

  const syncState = useCallback(() => {
    setUnits(unitsRef.current.map(u => ({ ...u })));
    setProjectiles(projectilesRef.current.map(p => ({ ...p })));
    setCorpses([...corpsesRef.current]);
    setCraters([...cratersRef.current]);
    setStrikes(strikesRef.current.map(s => ({ ...s })));
    setQueue(queueRef.current.map(q => ({ ...q })));
    setGold(Math.floor(goldRef.current));
    const field = unitsRef.current.filter(u => u.team === 'enemy' && u.hp > 0).length;
    setEnemyInfo({
      pool: Math.max(0, Math.round(waveRef.current.enemyPool + waveRef.current.allyPool)),
      field,
      limit: fieldLimitFor(playerFrontSectorRef.current),
    });
    setPrepareLeft(Math.ceil(waveRef.current.prepareTimer));
    setAirRuns([...airRef.current.runs]);
    setTick(t => t + 1);
  }, []);

  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    const vp = viewportRef.current;
    if (!vp) return null;
    const rect = vp.getBoundingClientRect();
    const scale = fitScale * cam.zoom;
    const ox = rect.width / 2 - cam.x * scale;
    const oy = rect.height / 2 - cam.y * scale;
    return {
      x: (clientX - rect.left - ox) / scale,
      y: (clientY - rect.top - oy) / scale,
    };
  }, [cam.x, cam.y, cam.zoom, fitScale]);

  const placeTent = useCallback((front: number) => {
    const rear = Math.min(SECTOR_COUNT, front + 1);
    idCounter.current += 1;
    const tent = createUnit('medical_tent', 'player', sectorCenterX(rear), ARENA_HEIGHT / 2, `tent-${idCounter.current}`);
    unitsRef.current = [...unitsRef.current, tent];
  }, []);

  const resetBattleField = useCallback((seed: number, budget: number) => {
    const generated = generateSeededTerrain(seed);
    setTerrain(generated);
    terrainRef.current = generated;
    goldRef.current = budget;
    goldFractionRef.current = 0;
    setGold(budget);
    setPlayerFrontSector(1);
    playerFrontSectorRef.current = 1;
    sectorEmptyTimerRef.current = 0;
    fallbackGraceRef.current = 0;
    waveRef.current = createWaveManagerState();
    airRef.current = createAirSupportState();
    allyGoldRef.current = budget;
    allySpendTimerRef.current = 0;
    tentRebuildRef.current = 25;
    setEnemyInfo({ pool: ENEMY_MANPOWER * 2, field: 0, limit: FIELD_LIMIT_BASE });
    setPrepareLeft(0);
    setAirRuns([]);
    setSelectedUnitIds(new Set());
    setOpenCategory(null);
    setSelectedShop(null);
    setResult(null);
    setCraters([]);
    setCorpses([]);
    setStrikes([]);
    setProjectiles([]);
    setQueue([]);
    cratersRef.current = [];
    corpsesRef.current = [];
    strikesRef.current = [];
    projectilesRef.current = [];
    queueRef.current = [];
    unitsRef.current = [];
    squadsRef.current = [];
    setUnits([]);
    setCam({ x: sectorCenterX(1), y: ARENA_HEIGHT / 2, zoom: 1 });
    artyCooldownRef.current = 10;
    openFirePlayedRef.current = false;
    riflemanLastShotRef.current.clear();
    squadStateRef.current.clear();
    modsRef.current = createRunModifiers();
    perkPendingRef.current = false;
    setPendingPerks(null);
    placeTent(1);
  }, [placeTent]);

  const enterPrepare = useCallback(() => {
    resetBattleField(mapSeed, startingGold);
    setMenuOpen(false);
    setPhase('prepare');
    phaseRef.current = 'prepare';
    stopAmbience(); // in case a prior battle's ambience was still looping (redeploy from 'ended')
    startMusic();
  }, [mapSeed, startingGold, resetBattleField]);

  const returnToMenu = useCallback(() => {
    setPhase('menu');
    phaseRef.current = 'menu';
    setMenuOpen(true);
    setResult(null);
    stopMusic();
    stopAmbience();
  }, []);

  const choosePerk = useCallback((perk: Perk) => {
    perk.apply({ mods: modsRef.current, units: unitsRef.current });
    setUnits(unitsRef.current.map(u => ({ ...u })));
    setPendingPerks(null);
    perkPendingRef.current = false;
  }, []);

  const spawnSquad = useCallback((
    squadType: SquadType,
    opts?: { memberClass?: UnitClass; autonomous?: boolean; silent?: boolean; statMul?: number },
  ) => {
    const def = SQUAD_DEFS[squadType];
    const front = playerFrontSectorRef.current;
    const tent = findTent(unitsRef.current);
    const autonomous = opts?.autonomous ?? false;
    const memberClass = opts?.memberClass ?? def.memberClass;
    if (!opts?.silent) {
      const deploySfx = DEPLOY_SFX[squadType];
      if (deploySfx) playSfx(deploySfx);
    }

    // Bake in veterancy and any reward stat boost for each member
    const finishMember = (u: Unit) => {
      applyVeterancy(u, modsRef.current);
      if (opts?.statMul && opts.statMul !== 1) {
        u.maxHp = Math.round(u.maxHp * opts.statMul);
        u.hp = u.maxHp;
        u.attack = Math.round(u.attack * opts.statMul);
        u.armor = Math.round(u.armor * opts.statMul);
      }
    };

    idCounter.current += 1;
    const squadId = `squad-${idCounter.current}`;
    const memberIds: string[] = [];
    // Deterministic per-squad spread so squads sharing a line/lane don't
    // converge onto the exact same point (see squadLaneJitter for why).
    const jitter = squadLaneJitter(squadId);

    // Pick the least crowded defense slot
    const slotCounts = SLOT_YS.map(y =>
      squadsRef.current.filter(s => s.team === 'player' && Math.abs(s.slotY - y) < 40).length,
    );
    const slotY = SLOT_YS[slotCounts.indexOf(Math.min(...slotCounts))] + jitter.y;

    const rallyX = tent ? tent.x - 60 : sectorRightEdge(front) - 90;
    const rallyY = tent
      ? Math.max(140, Math.min(ARENA_HEIGHT - 140, tent.y + (slotY - ARENA_HEIGHT / 2) * 0.4))
      : 160 + Math.random() * (ARENA_HEIGHT - 320);

    const buildSector = Math.min(SECTOR_COUNT, front + 1);
    const slotX = squadType === 'engineer'
      ? sectorLeftEdge(buildSector) + 280
      : defenseLineX(front) + jitter.x;

    const baseSquad = {
      id: squadId,
      team: 'player' as const,
      squadType,
      memberIds,
      state: 'advancing' as const,
      slotX, slotY, rallyX, rallyY,
      recentDamage: 0,
      suppressTimer: 0,
      buildTimer: 4,
      builtCount: 0,
      reinforceTimer: 0,
      autonomous,
    };

    if (squadType === 'mg' && !opts?.memberClass) {
      idCounter.current += 1;
      const gunnerId = `pu-${idCounter.current}`;
      const gunner = createUnit('mg_gunner', 'player', rallyX, rallyY, gunnerId);
      gunner.squadId = squadId;
      gunner.mgCrewRole = 'gunner';
      finishMember(gunner);
      unitsRef.current.push(gunner);
      memberIds.push(gunnerId);

      for (let i = 0; i < 2; i++) {
        idCounter.current += 1;
        const aid = `pu-${idCounter.current}`;
        const assistant = createUnit('mg_assistant', 'player', rallyX + (i + 1) * 16, rallyY + 12, aid);
        assistant.squadId = squadId;
        assistant.mgCrewRole = 'assistant';
        finishMember(assistant);
        unitsRef.current.push(assistant);
        memberIds.push(aid);
      }

      squadsRef.current.push({ ...baseSquad, mgGunnerId: gunnerId });
      return;
    }

    for (let i = 0; i < def.size; i++) {
      idCounter.current += 1;
      const id = `pu-${idCounter.current}`;
      const unit = createUnit(memberClass, 'player', rallyX + (i % 3) * 18 - 18, rallyY + Math.floor(i / 3) * 20, id);
      unit.squadId = squadId;
      finishMember(unit);
      unitsRef.current.push(unit);
      memberIds.push(id);
    }

    squadsRef.current.push(baseSquad);
  }, []);

  const queueSquad = useCallback((squadType: SquadType) => {
    const def = SQUAD_DEFS[squadType];
    if (goldRef.current < def.cost) return;
    goldRef.current -= def.cost;
    queueRef.current.push({ squadType, remaining: def.buildTime, total: def.buildTime });
    setGold(Math.floor(goldRef.current));
    setQueue(queueRef.current.map(q => ({ ...q })));
  }, []);

  const startBattle = useCallback(() => {
    setPhase('battle');
    phaseRef.current = 'battle';
    setResult(null);
    artyCooldownRef.current = 22;
    deployBoostRef.current = BATTLE_DEPLOY_BOOST_SEC;
    sectorEmptyTimerRef.current = 0;
    fallbackGraceRef.current = 0;
    waveRef.current = createWaveManagerState();
    airRef.current = createAirSupportState();
    allyGoldRef.current = Math.max(allyGoldRef.current, goldRef.current);
    allySpendTimerRef.current = 0;
    openFirePlayedRef.current = false;
    playSfx('starting_speech');
    startAmbience();
    unitsRef.current = [...unitsRef.current, ...spawnEnemyHQDefenses(mapSeed)];
    setUnits(unitsRef.current.map(u => ({ ...u })));
    setPrepareLeft(Math.ceil(waveRef.current.prepareTimer));
  }, [mapSeed]);

  const handleCategoryClick = (cat: ShopCategory) => {
    if (openCategory === cat) {
      setOpenCategory(null);
      setSelectedShop(null);
    } else {
      setOpenCategory(cat);
      setSelectedShop(null);
    }
  };

  const placeFieldGunAuto = useCallback(() => {
    const cost = UNIT_COSTS.field_gun;
    if (goldRef.current < cost) return false;
    const minX = playerSafeZoneMinX();
    const tent = findTent(unitsRef.current);
    const existing = unitsRef.current.filter(u => u.unitClass === 'field_gun' && u.hp > 0).length;
    const x = minX + 90 + (existing % 3) * 75;
    const y = (tent?.y ?? ARENA_HEIGHT / 2) + (Math.floor(existing / 3) - 1) * 110;

    idCounter.current += 1;
    const unit = createUnit('field_gun', 'player', x, y, `structure-${idCounter.current}`);
    unit.shellCooldown = 0;
    unitsRef.current = [...unitsRef.current, unit];
    goldRef.current -= cost;
    setGold(Math.floor(goldRef.current));
    setUnits(unitsRef.current.map(u => ({ ...u })));
    return true;
  }, []);

  const handleItemClick = (type: UnitClass) => {
    if (type === 'field_gun') {
      if (goldRef.current < UNIT_COSTS.field_gun) return;
      placeFieldGunAuto();
      setSelectedShop(null);
      return;
    }
    if (selectedShop === type) {
      setSelectedShop(null);
    } else {
      setSelectedShop(type);
    }
  };

  const placeUnitAt = useCallback((x: number, y: number) => {
    const p = phaseRef.current;
    if ((p !== 'prepare' && p !== 'battle') || !selectedShop) return;
    if (!STRUCTURE_CLASSES.has(selectedShop)) return;
    const cost = UNIT_COSTS[selectedShop];
    if (goldRef.current < cost) return;
    if (x < BUILD_MIN_X || x > ARENA_WIDTH - 24 || y < 24 || y > ARENA_HEIGHT - 24) return;
    if (selectedShop === 'field_gun') return;

    idCounter.current += 1;
    const unit = createUnit(selectedShop, 'player', x, y, `structure-${idCounter.current}`);
    unitsRef.current = [...unitsRef.current, unit];
    goldRef.current -= cost;
    setGold(Math.floor(goldRef.current));
    setUnits(unitsRef.current.map(u => ({ ...u })));
  }, [selectedShop]);

  const expandToSquads = useCallback((ids: Set<string>) => {
    const expanded = new Set(ids);
    for (const squad of squadsRef.current) {
      if (squad.memberIds.some(id => ids.has(id))) {
        squad.memberIds.forEach(id => expanded.add(id));
      }
    }
    return expanded;
  }, []);

  const selectAtPoint = useCallback((clientX: number, clientY: number) => {
    const pos = screenToWorld(clientX, clientY);
    const hit = pos ? unitsRef.current.find(u =>
      u.team === 'player' && u.hp > 0 && !STRUCTURE_CLASSES.has(u.unitClass) &&
      u.unitClass !== 'player_ally' &&
      Math.hypot(u.x - pos.x, u.y - pos.y) < 24,
    ) : undefined;
    if (hit) {
      setSelectedUnitIds(expandToSquads(new Set([hit.id])));
    } else {
      setSelectedUnitIds(new Set());
    }
  }, [screenToWorld, expandToSquads]);

  const retreatSelectedToLine = useCallback(() => {
    const front = playerFrontSectorRef.current;
    for (const squad of squadsRef.current) {
      if (squad.team !== 'player') continue;
      if (!squad.memberIds.some(id => selectedUnitIdsRef.current.has(id))) continue;
      if (squad.state === 'suppressed') continue;
      const line = defenseLineRally(squad, front);
      squad.slotX = line.x;
      squad.rallyX = line.x;
      squad.rallyY = line.y;
      squad.state = 'retreating';
    }
    setSelectedUnitIds(new Set());
  }, []);

  const retreatSelectedToTent = useCallback(() => {
    const front = playerFrontSectorRef.current;
    for (const squad of squadsRef.current) {
      if (squad.team !== 'player') continue;
      if (!squad.memberIds.some(id => selectedUnitIdsRef.current.has(id))) continue;
      if (squad.state === 'suppressed') continue;
      const rear = rearRallyPoint(squad, unitsRef.current, front);
      squad.rallyX = rear.x;
      squad.rallyY = rear.y;
      squad.state = 'routing';
    }
    setSelectedUnitIds(new Set());
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) e.preventDefault();
    activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const ptr = pointerRef.current;

    if (activePointersRef.current.size === 2) {
      const [p1, p2] = [...activePointersRef.current.values()];
      pinchRef.current = {
        dist: Math.hypot(p1.x - p2.x, p1.y - p2.y),
        midX: (p1.x + p2.x) / 2,
        midY: (p1.y + p2.y) / 2,
      };
      ptr.mode = 'pinch';
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    ptr.startX = e.clientX;
    ptr.startY = e.clientY;
    ptr.lastX = e.clientX;
    ptr.lastY = e.clientY;
    ptr.moved = false;
    ptr.button = e.button;
    ptr.downAt = performance.now();

    if (e.button === 1 || e.button === 2 || (e.button === 0 && e.altKey)) {
      ptr.mode = 'pan';
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0 && selectedShop) {
      ptr.mode = 'place';
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      return;
    }

    if (e.button === 0) {
      ptr.mode = 'hold';
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const ptr = pointerRef.current;
    if (activePointersRef.current.has(e.pointerId)) {
      activePointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    if (ptr.mode === 'pinch') {
      if (activePointersRef.current.size < 2) return;
      const [p1, p2] = [...activePointersRef.current.values()];
      const newDist = Math.hypot(p1.x - p2.x, p1.y - p2.y);
      const newMidX = (p1.x + p2.x) / 2;
      const newMidY = (p1.y + p2.y) / 2;
      const prev = pinchRef.current;
      const factor = prev.dist > 0 ? newDist / prev.dist : 1;
      const anchor = screenToWorld(prev.midX, prev.midY);
      const vp = viewportRef.current;
      if (anchor && vp) {
        const rect = vp.getBoundingClientRect();
        setCam(c => {
          const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.zoom * factor));
          const scaleNew = fitScale * newZoom;
          return {
            zoom: newZoom,
            x: anchor.x - (newMidX - rect.left - rect.width / 2) / scaleNew,
            y: anchor.y - (newMidY - rect.top - rect.height / 2) / scaleNew,
          };
        });
      }
      pinchRef.current = { dist: newDist, midX: newMidX, midY: newMidY };
      return;
    }

    const dx = e.clientX - ptr.startX;
    const dy = e.clientY - ptr.startY;
    if (Math.hypot(dx, dy) > 5) ptr.moved = true;

    if (ptr.mode === 'hold') {
      const held = performance.now() - ptr.downAt;
      if (ptr.moved || held > HOLD_PAN_MS) {
        ptr.mode = 'pan';
      } else {
        return;
      }
    }

    if (ptr.mode === 'pan') {
      const scale = fitScale * cam.zoom;
      setCam(c => ({
        ...c,
        x: c.x - (e.clientX - ptr.lastX) / scale,
        y: c.y - (e.clientY - ptr.lastY) / scale,
      }));
      ptr.lastX = e.clientX;
      ptr.lastY = e.clientY;
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const ptr = pointerRef.current;
    activePointersRef.current.delete(e.pointerId);

    if (ptr.mode === 'pinch') {
      if (activePointersRef.current.size < 2) ptr.mode = 'idle';
      try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
      return;
    }

    if (ptr.mode === 'place' && !ptr.moved) {
      const pos = screenToWorld(e.clientX, e.clientY);
      if (pos) placeUnitAt(pos.x, pos.y);
    }

    if (ptr.mode === 'hold' && !ptr.moved) {
      selectAtPoint(e.clientX, e.clientY);
    }

    ptr.mode = 'idle';
    try { (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId); } catch { /* noop */ }
  };

  const handleWheel = useCallback((e: WheelEvent) => {
    e.preventDefault();
    const pos = screenToWorld(e.clientX, e.clientY);
    if (!pos) return;
    const factor = e.deltaY < 0 ? 1.1 : 0.9;
    setCam(c => {
      const newZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, c.zoom * factor));
      const scaleOld = fitScale * c.zoom;
      const scaleNew = fitScale * newZoom;
      const newX = pos.x - (pos.x - c.x) * (scaleOld / scaleNew);
      const newY = pos.y - (pos.y - c.y) * (scaleOld / scaleNew);
      return { x: newX, y: newY, zoom: newZoom };
    });
  }, [screenToWorld, fitScale]);

  // Native (non-passive) wheel listener so preventDefault actually blocks page/trackpad zoom.
  // Depends on menuOpen too since the viewport div only exists once the menu is closed.
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => el.removeEventListener('wheel', handleWheel);
  }, [handleWheel, menuOpen]);

  // Game loop
  useEffect(() => {
    let raf = 0;
    let last = performance.now();

    const throwGrenade = (
      x: number, y: number, radius: number, damage: number, fuse: number,
      meta?: { kind?: ArtilleryStrike['kind']; originX?: number; originY?: number },
    ) => {
      strikesRef.current.push({
        id: `strike-${Date.now()}-${Math.random()}`,
        x, y, radius, damage,
        timer: fuse, duration: fuse,
        exploded: false,
        kind: meta?.kind ?? 'grenade',
        originX: meta?.originX,
        originY: meta?.originY,
      });
    };

    const loop = (now: number) => {
      // Frozen while a roguelite perk choice is open
      if (perkPendingRef.current) {
        last = now;
        raf = requestAnimationFrame(loop);
        return;
      }
      const rawDelta = Math.min(0.05, (now - last) / 1000);
      last = now;
      const delta = rawDelta * gameSpeedRef.current;
      const p = phaseRef.current;

      if (p === 'prepare' || p === 'battle') {
        // Production line ticks in both phases, but builds fast while setting up
        // before the battle — full build times only apply once fighting starts.
        if (queueRef.current.length > 0) {
          const prodDelta = p === 'prepare' ? delta * 6 : delta;
          queueRef.current[0].remaining -= prodDelta;
          if (queueRef.current[0].remaining <= 0) {
            const done = queueRef.current.shift()!;
            spawnSquad(done.squadType);
          }
        }

        // Medical tent: rebuild if destroyed
        if (!findTent(unitsRef.current)) {
          tentRebuildRef.current -= delta;
          if (tentRebuildRef.current <= 0) {
            placeTent(playerFrontSectorRef.current);
            tentRebuildRef.current = 25;
          }
        } else {
          tentRebuildRef.current = 25;
        }

        const enemyPoolFrac = (waveRef.current.enemyPool + waveRef.current.allyPool) / (2 * ENEMY_MANPOWER);
        updateBattle({
          units: unitsRef.current,
          squads: squadsRef.current,
          projectiles: projectilesRef.current,
          delta,
          terrain: terrainRef.current ?? undefined,
          strikes: strikesRef.current,
          frontSector: playerFrontSectorRef.current,
          deployBoostTimer: deployBoostRef.current,
          enemyIntensity: 1 - waveRef.current.enemyPool / ENEMY_MANPOWER,
          enemyDesperation: enemyPoolFrac < 0.35 ? (0.35 - enemyPoolFrac) / 0.35 : 0,
          engineerBuildMul: modsRef.current.engineerBuildMul,
          throwGrenade,
        });

        if (phaseRef.current === 'battle' && deployBoostRef.current > 0) {
          deployBoostRef.current = Math.max(0, deployBoostRef.current - delta);
        }

        // Weapon fire sfx: detect riflemen who just fired this tick
        for (const u of unitsRef.current) {
          if (u.unitClass !== 'rifleman' || u.hp <= 0 || !u.lastShotTime) continue;
          if (riflemanLastShotRef.current.get(u.id) !== u.lastShotTime) {
            riflemanLastShotRef.current.set(u.id, u.lastShotTime);
            playSfx('rifleman_weapon_shot');
          }
        }

        // Retreat voice + salvage gold: detect our own squads newly falling
        // back (either a local pullback or a full rout — both count, since a
        // squad can jump straight to 'routing' without passing through
        // 'retreating' first). Reward scales with captured sectors so pulling
        // veterans out of a fight stays worthwhile deep into a run.
        for (const squad of squadsRef.current) {
          if (squad.team !== 'player' || squad.autonomous) continue;
          const prev = squadStateRef.current.get(squad.id);
          const wasFallingBack = prev === 'retreating' || prev === 'routing';
          const isFallingBack = squad.state === 'retreating' || squad.state === 'routing';
          if (!wasFallingBack && isFallingBack) {
            const isTankSquad = squad.squadType === 'tank' || squad.squadType === 'medium_tank' || squad.squadType === 'heavy_tank';
            playSfx(isTankSquad ? 'tank_retreat' : 'rifleman_retreat');
            const aliveMembers = squad.memberIds.filter(id =>
              unitsRef.current.some(u => u.id === id && u.hp > 0),
            ).length;
            const captured = playerFrontSectorRef.current - 1;
            goldRef.current += Math.round(aliveMembers * RETREAT_GOLD_PER_MEMBER * (1 + captured * 0.25));
          }
          squadStateRef.current.set(squad.id, squad.state);
        }

        // Reinforce resting squads at the medical tent (gold per missing member)
        const tent = findTent(unitsRef.current);
        if (tent) {
          for (const squad of squadsRef.current) {
            if (squad.team !== 'player' || squad.state !== 'resting' || squad.autonomous) continue;
            const def = SQUAD_DEFS[squad.squadType];
            const alive = unitsRef.current.filter(u => u.squadId === squad.id && u.hp > 0);
            if (alive.length === 0 || alive.length >= def.size) continue;
            const cx = alive.reduce((s, m) => s + m.x, 0) / alive.length;
            const cy = alive.reduce((s, m) => s + m.y, 0) / alive.length;
            if (Math.hypot(cx - tent.x, cy - tent.y) > TENT_REINFORCE_RADIUS) continue;
            squad.reinforceTimer -= delta;
            if (squad.reinforceTimer <= 0) {
              const perMember = Math.ceil(def.cost / def.size);
              if (goldRef.current >= perMember) {
                goldRef.current -= perMember;
                idCounter.current += 1;
                const id = `pu-${idCounter.current}`;
                const nu = createUnit(
                  def.memberClass, 'player',
                  tent.x + (Math.random() - 0.5) * 70,
                  tent.y + 45 + Math.random() * 30,
                  id,
                );
                nu.squadId = squad.id;
                applyVeterancy(nu, modsRef.current);
                unitsRef.current.push(nu);
                squad.memberIds.push(id);
              }
              squad.reinforceTimer = 2.5;
            }
          }
        }

        // Deaths: corpses + kill bounty (+ MG drop logic before culling)
        let enemyKills = 0;
        processMgCasualties(unitsRef.current, squadsRef.current);
        unitsRef.current.forEach(u => {
          if (u.hp <= 0) {
            corpsesRef.current.push({ x: u.x, y: u.y, id: u.id, team: u.team });
            if (u.team === 'enemy') enemyKills += 1;
          }
        });
        if (corpsesRef.current.length > MAX_CORPSES) {
          corpsesRef.current = corpsesRef.current.slice(-MAX_CORPSES);
        }
        if (enemyKills > 0) goldRef.current += enemyKills * KILL_BOUNTY;
        unitsRef.current = unitsRef.current.filter(u => u.hp > 0);

        // Cull wiped squads
        let playerSquadWiped = false;
        squadsRef.current = squadsRef.current.filter(squad => {
          const alive = squad.memberIds.some(id => unitsRef.current.some(u => u.id === id));
          if (!alive) {
            squadStateRef.current.delete(squad.id);
            if (squad.team === 'player' && !squad.autonomous) playerSquadWiped = true;
          }
          return alive;
        });
        if (playerSquadWiped) playSfx('rifleman_wiped');
      }

      if (p === 'battle') {
        const enemyDrain = 1 - (waveRef.current.enemyPool + waveRef.current.allyPool) / (2 * ENEMY_MANPOWER);
        const passiveIncome = PASSIVE_INCOME + enemyDrain * PASSIVE_INCOME_LATE_BONUS;

        goldFractionRef.current += passiveIncome * modsRef.current.incomeMul * delta;
        if (goldFractionRef.current >= 1) {
          const whole = Math.floor(goldFractionRef.current);
          goldRef.current += whole;
          goldFractionRef.current -= whole;
        }

        // WaveManager: prepare window, continuous pressure, no empty ghost waves
        const waveResult = tickWaves(
          waveRef.current,
          unitsRef.current,
          delta,
          mapSeed,
          playerFrontSectorRef.current,
        );
        if (waveResult.spawned.length > 0) {
          unitsRef.current = [...unitsRef.current, ...waveResult.spawned];
        }
        if (waveResult.openFire || (!openFirePlayedRef.current && waveResult.spawned.length > 0)) {
          openFirePlayedRef.current = true;
          playSfx('open_fire');
        }

        artyCooldownRef.current -= delta;
        if (artyCooldownRef.current <= 0) {
          const target = pickArtilleryTarget(unitsRef.current, playerFrontSectorRef.current);
          if (target) {
            throwGrenade(target.x, target.y, 72, 82, 1.9, {
              kind: 'arty', originX: ENEMY_HQ_WIDTH / 2, originY: target.y,
            });
          }
          const poolFrac = (waveRef.current.enemyPool + waveRef.current.allyPool) / (2 * ENEMY_MANPOWER);
          artyCooldownRef.current = 9 + Math.random() * 3 - (1 - poolFrac) * 3;
        }

        // Air support with visible plane runs
        const mods = modsRef.current;
        const airRequests = tickAirSupport(
          airRef.current,
          delta,
          unitsRef.current,
          playerFrontSectorRef.current,
          mods.airStrikeLevel,
          mods.strafingLevel,
        );
        for (const req of airRequests) {
          throwGrenade(req.x, req.y, req.radius, req.damage, req.fuse, {
            kind: req.kind,
            originX: req.originX,
            originY: req.originY,
          });
        }

        // ── Heavy reward units queued by perks ────────────────────────────
        while (mods.pendingHeavyTanks > 0) {
          mods.pendingHeavyTanks -= 1;
          // Reward instance is a genuine HEAVY TANK (not just a buffed light one),
          // with a small heroic bonus on top of its already-strong base stats.
          spawnSquad('heavy_tank', { silent: true, statMul: VET_STEP });
          playSfx('heavy_armor_deployed');
        }
        while (mods.pendingHeavyArty > 0) {
          mods.pendingHeavyArty -= 1;
          const minX = playerSafeZoneMinX();
          const tentU = findTent(unitsRef.current);
          const existing = unitsRef.current.filter(u => u.unitClass === 'field_gun' && u.hp > 0).length;
          idCounter.current += 1;
          const gun = createUnit(
            'field_gun', 'player',
            minX + 70,
            (tentU?.y ?? ARENA_HEIGHT / 2) + (existing % 3 - 1) * 120,
            `heavyarty-${idCounter.current}`,
          );
          gun.shellCooldown = 0;
          gun.maxHp = Math.round(gun.maxHp * PHI);
          gun.hp = gun.maxHp;
          gun.attack = Math.round(gun.attack * PHI);
          gun.range = Math.round(gun.range * 1.4);
          unitsRef.current.push(gun);
        }

        // Green ally gold (fights for us) — mirrors our own gold economy and
        // auto-buys infantry squads that behave exactly like our own squads
        allyGoldRef.current += passiveIncome * delta;
        allySpendTimerRef.current -= delta;
        if (allySpendTimerRef.current <= 0) {
          allySpendTimerRef.current = 1.5;
          let pick: SquadType | null = null;
          let bestCost = 0;
          for (const t of ALLY_COMBAT_SQUAD_TYPES) {
            const cost = SQUAD_DEFS[t].cost;
            if (cost <= allyGoldRef.current && cost > bestCost) { bestCost = cost; pick = t; }
          }
          if (pick) {
            allyGoldRef.current -= SQUAD_DEFS[pick].cost;
            spawnSquad(pick, { memberClass: 'player_ally', autonomous: true, silent: true });
          }
        }

        // Artillery + grenades detonation
        strikesRef.current.forEach(strike => {
          strike.timer -= delta;
          if (!strike.exploded && strike.timer <= 0) {
            strike.exploded = true;
            const k = strike.kind ?? 'grenade';
            strike.timer = k === 'grenade' ? 0.35 : k === 'mortar' ? 0.55 : 0.7;
            const intensity = k === 'arty' ? 1 : k === 'shell' ? 0.85 : k === 'mortar' ? 0.72 : 0.38;
            cratersRef.current.push({
              x: strike.x, y: strike.y, id: strike.id,
              size: strike.radius, intensity,
            });
            if (cratersRef.current.length > MAX_CRATERS) {
              cratersRef.current = cratersRef.current.slice(-MAX_CRATERS);
            }
            applyAreaDamage(unitsRef.current, squadsRef.current, strike.x, strike.y, strike.radius, strike.damage ?? 70);
          }
        });
        strikesRef.current = strikesRef.current.filter(s => !(s.exploded && s.timer <= 0));

        // Sector overrun check — with a grace window after each fallback so
        // retreating squads are not immediately overrun again mid-transit
        fallbackGraceRef.current = Math.max(0, fallbackGraceRef.current - delta);
        const front = playerFrontSectorRef.current;
        const playersInFront = countPlayerCombatInSector(unitsRef.current, front);
        const enemiesInFront = countActiveEnemiesInSector(unitsRef.current, front);
        const sectorOverrun = enemiesInFront > 0 && enemiesInFront >= Math.max(1, playersInFront) * 9;

        if (sectorOverrun && fallbackGraceRef.current <= 0) {
          sectorEmptyTimerRef.current += delta;
          if (sectorEmptyTimerRef.current > 2) {
            if (front < SECTOR_COUNT) {
              // Move the tent one sector deeper, then rally squads to it
              const tentUnit = findTent(unitsRef.current);
              const newRear = Math.min(SECTOR_COUNT, front + 2);
              if (tentUnit) {
                tentUnit.x = sectorCenterX(newRear);
                tentUnit.y = ARENA_HEIGHT / 2;
              }
              triggerSectorFallback(unitsRef.current, squadsRef.current, front);
              playerFrontSectorRef.current = front + 1;
              setPlayerFrontSector(front + 1);
              sectorEmptyTimerRef.current = 0;
              fallbackGraceRef.current = 23;
              playSfx('sector_overrun');
              // Roguelite reward: freeze and offer two perks
              perkPendingRef.current = true;
              setPendingPerks(pickTwoPerks());
            } else {
              setResult('lose');
              setPhase('ended');
              phaseRef.current = 'ended';
            }
          }
        } else {
          sectorEmptyTimerRef.current = 0;
        }

        // Win / lose
        const playersAlive = unitsRef.current.some(u =>
          u.team === 'player' && u.hp > 0 && !STRUCTURE_CLASSES.has(u.unitClass),
        );
        const enemiesAlive = unitsRef.current.some(u => u.team === 'enemy' && u.hp > 0);
        const cheapestSquad = Math.min(...Object.values(SQUAD_DEFS).map(d => d.cost));

        if (!playersAlive && queueRef.current.length === 0 && goldRef.current < cheapestSquad) {
          setResult('lose');
          setPhase('ended');
          phaseRef.current = 'ended';
        } else if (!enemiesAlive && waveRef.current.prepareTimer <= 0 && waveRef.current.openFirePlayed) {
          // Pool regen keeps late pressure — win by clearing the field for a stretch
          winClearTimerRef.current += delta;
          if (winClearTimerRef.current > 8) {
            setResult('win');
            setPhase('ended');
            phaseRef.current = 'ended';
          }
        } else {
          winClearTimerRef.current = 0;
        }
      }

      if (p === 'prepare' || p === 'battle') {
        syncAccumRef.current += delta;
        if (syncAccumRef.current >= SYNC_INTERVAL_SEC) {
          syncAccumRef.current = 0;
          syncState();
        }
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [syncState, spawnSquad, placeTent, mapSeed]);

  const offsetX = viewportSize.w / 2 - cam.x * effectiveScale;
  const offsetY = viewportSize.h / 2 - cam.y * effectiveScale;
  const playerCount = units.filter(u =>
    u.team === 'player' && !STRUCTURE_CLASSES.has(u.unitClass) && u.unitClass !== 'player_ally',
  ).length;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#141d26] text-zinc-100 select-none touch-manipulation">
      <MainMenu
        isOpen={menuOpen}
        mapSeed={mapSeed}
        onSeedChange={setMapSeed}
        startingGold={startingGold}
        onGoldChange={setStartingGold}
        onEnterValley={enterPrepare}
        gameSpeed={gameSpeed}
        onGameSpeedChange={setGameSpeed}
        weatherEffect={weatherEffect}
        onToggleWeather={setWeatherEffect}
        showGrid={showGrid}
        onToggleGrid={setShowGrid}
      />

      {!menuOpen && (
        <>
          <TopHud
            phase={phase}
            mapSeed={mapSeed}
            playerFrontSector={playerFrontSector}
            sectorCount={SECTOR_COUNT}
            prepareLeft={prepareLeft}
            enemyInfo={enemyInfo}
            enemyManpowerMax={ENEMY_MANPOWER * 2}
            gold={gold}
            playerCount={playerCount}
            zoomPercent={Math.round(cam.zoom * 100)}
            gameSpeed={gameSpeed}
            onGameSpeedChange={setGameSpeed}
            onMenu={returnToMenu}
          />

          <div className="absolute inset-0 flex items-center justify-center p-1 pt-12 pb-[9.5rem] sm:pb-32">
            <div
              ref={viewportRef}
              className="relative w-full h-full max-w-[1600px] overflow-hidden rounded-xl border border-sky-200/25 bg-[#cfd9de]"
              style={{ cursor: selectedShop ? 'crosshair' : 'grab', touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onContextMenu={e => e.preventDefault()}
            >
              <div
                className="absolute top-0 left-0"
                style={{
                  width: ARENA_WIDTH,
                  height: ARENA_HEIGHT,
                  transform: `translate(${offsetX}px, ${offsetY}px) scale(${effectiveScale})`,
                  transformOrigin: '0 0',
                  background: '#cfd9de',
                }}
                data-tick={tick}
              >
                {/* Subtle ground variation — snowdrifts and packed-down patches */}
                <div className="absolute inset-0 pointer-events-none"
                  style={{
                    backgroundImage: [
                      'radial-gradient(560px 340px at 18% 30%, rgba(255,255,255,0.5), transparent 70%)',
                      'radial-gradient(640px 420px at 55% 75%, rgba(150,175,190,0.18), transparent 70%)',
                      'radial-gradient(520px 300px at 80% 25%, rgba(255,255,255,0.4), transparent 70%)',
                      'radial-gradient(700px 380px at 38% 55%, rgba(140,165,182,0.16), transparent 70%)',
                      'radial-gradient(460px 260px at 8% 82%, rgba(255,255,255,0.35), transparent 68%)',
                    ].join(', '),
                  }}
                />

                {/* Enemy HQ — inaccessible rear arty zone */}
                <div className="absolute top-0 bottom-0 left-0 pointer-events-none bg-gradient-to-r from-rose-950/35 to-rose-900/10 border-r-2 border-rose-700/50"
                  style={{ width: ENEMY_HQ_WIDTH }}>
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 text-[9px] font-black font-mono text-rose-400/35 tracking-[0.35em] -rotate-90 whitespace-nowrap">
                    ENEMY HQ
                  </div>
                  <div className="absolute bottom-8 left-1/2 -translate-x-1/2 text-[14px] opacity-30">💥</div>
                </div>

                {/* Enemy approach lane */}
                <div className="absolute top-0 bottom-0 pointer-events-none bg-rose-500/8 border-r border-rose-400/30"
                  style={{ left: ENEMY_HQ_WIDTH, width: ENEMY_SPAWN_MAX_X - ENEMY_HQ_WIDTH }} />

                {/* Player arty safe zone */}
                {(phase === 'prepare' || phase === 'battle') && selectedShop === 'field_gun' && (
                  <div className="absolute top-0 bottom-0 pointer-events-none bg-emerald-400/8 border-l-2 border-dashed border-emerald-300/45"
                    style={{ left: playerSafeZoneMinX() }}>
                    <div className="absolute top-2 left-1 text-[10px] font-mono text-emerald-200/75 whitespace-nowrap">FIELD GUN ZONE</div>
                  </div>
                )}

                {/* Captured sectors tinted red */}
                {Array.from({ length: playerFrontSector - 1 }, (_, i) => i + 1).map(s => (
                  <div key={`cap-${s}`} className="absolute top-0 bottom-0 pointer-events-none bg-rose-900/15"
                    style={{ left: (s - 1) * SECTOR_WIDTH, width: SECTOR_WIDTH }}>
                    <div className="absolute top-3 left-1/2 -translate-x-1/2 text-[11px] font-black font-mono text-rose-300/60 tracking-[0.3em]">CAPTURED</div>
                  </div>
                ))}

                {/* AI defense line for the current front sector */}
                {(phase === 'prepare' || phase === 'battle') && (
                  <div className="absolute top-0 bottom-0 pointer-events-none border-l-2 border-dashed border-sky-300/50"
                    style={{ left: defenseLineX(playerFrontSector) }}>
                    <div className="absolute top-2 left-1 text-[10px] font-mono text-sky-200/70 whitespace-nowrap">DEFENSE LINE</div>
                  </div>
                )}

                {Array.from({ length: SECTOR_COUNT - 1 }, (_, i) => i + 1).map(s => (
                  <div key={s} className="absolute top-0 bottom-0 w-px bg-amber-200/30 pointer-events-none"
                    style={{ left: s * SECTOR_WIDTH }} />
                ))}

                {showGrid && (
                  <div className="absolute inset-0 pointer-events-none opacity-20"
                    style={{
                      backgroundImage: 'linear-gradient(to right, #a7f3d0 1px, transparent 1px), linear-gradient(to bottom, #a7f3d0 1px, transparent 1px)',
                      backgroundSize: `${SECTOR_WIDTH / 4}px ${SECTOR_WIDTH / 4}px`,
                    }} />
                )}

                <TerrainLayer terrain={terrain} craters={craters} corpses={corpses} />
                <ArtilleryLayer strikes={strikes} />
                <AirLayer runs={airRuns} />
                <ProjectileLayer projectiles={projectiles} />

                {units.map(unit => (
                  <UnitShape
                    key={unit.id}
                    unit={unit}
                    isSelected={selectedUnitIds.has(unit.id)}
                    onClick={() => {
                      if (unit.team === 'player' && !STRUCTURE_CLASSES.has(unit.unitClass) && unit.unitClass !== 'player_ally') {
                        setSelectedUnitIds(expandToSquads(new Set([unit.id])));
                        setSelectedShop(null);
                        setOpenCategory(null);
                      }
                    }}
                  />
                ))}

                {weatherEffect && <SnowLayer width={ARENA_WIDTH} height={ARENA_HEIGHT} seed={mapSeed} />}
              </div>

              {phase === 'prepare' && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/50 border border-sky-300/40 text-[9px] font-mono text-sky-100 z-20 text-center max-w-[95%]">
                  {selectedShop === 'field_gun'
                    ? 'Tap FIELD GUN card to auto-place in rear arty zone'
                    : selectedShop
                      ? 'Placement mode — tap/click east of the enemy lane'
                      : 'Queue squads below — hold & drag to pan the camera'}
                </div>
              )}
            </div>
          </div>

          <div className="absolute bottom-0 inset-x-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent">
            <div className="mx-auto max-w-[1100px] flex flex-col gap-2">
              {phase === 'battle' && (
                <div className="md:hidden flex items-center gap-2 justify-center">
                  <span className="text-[8px] font-mono text-rose-200 uppercase whitespace-nowrap">Enemy {enemyInfo.pool}</span>
                  <div className="w-28 h-1 bg-black/60 rounded-full overflow-hidden border border-white/10">
                    <div className="h-full bg-rose-500" style={{ width: `${Math.max(0, (enemyInfo.pool / (ENEMY_MANPOWER * 2)) * 100)}%` }} />
                  </div>
                  <span className="text-[8px] font-mono text-rose-200 whitespace-nowrap">FIELD {enemyInfo.field}/{enemyInfo.limit}</span>
                </div>
              )}

              {(phase === 'prepare' || phase === 'battle') && (
                <ShopPanel
                  openCategory={openCategory}
                  selectedShop={selectedShop}
                  gold={gold}
                  queue={queue}
                  onCategoryClick={handleCategoryClick}
                  onItemClick={handleItemClick}
                  onQueueSquad={queueSquad}
                />
              )}

              <div className="flex items-center gap-2 justify-end flex-wrap">
                {phase === 'prepare' && (
                  <button type="button" onClick={startBattle} disabled={playerCount === 0 && queue.length === 0}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-teal-600 text-white text-xs font-black uppercase disabled:opacity-40 shadow-lg">
                    Start Battle
                  </button>
                )}
                {phase === 'ended' && (
                  <>
                    <div className={`px-4 py-2 rounded-xl font-black text-sm ${result === 'win' ? 'text-emerald-200 bg-emerald-500/10 border border-emerald-500/40' : 'text-rose-200 bg-rose-500/10 border border-rose-500/40'}`}>
                      {result === 'win' ? 'VICTORY' : 'DEFEAT'}
                    </div>
                    <button type="button" onClick={enterPrepare} className="px-4 py-2 rounded-xl bg-white/10 border border-white/15 text-xs font-bold uppercase">Redeploy</button>
                    <button type="button" onClick={returnToMenu} className="px-4 py-2 rounded-xl bg-pink-500/20 border border-pink-400/30 text-pink-100 text-xs font-bold uppercase">Menu</button>
                  </>
                )}
              </div>
            </div>
          </div>

          <UnitPanel
            selectedCount={selectedUnitIds.size}
            phase={phase}
            onRetreatToLine={retreatSelectedToLine}
            onRetreatToTent={retreatSelectedToTent}
          />

          {pendingPerks && (
            <PerkModal perks={pendingPerks} lostSector={playerFrontSector - 1} onChoose={choosePerk} />
          )}
        </>
      )}
    </div>
  );
}

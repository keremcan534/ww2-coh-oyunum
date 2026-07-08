import { useCallback, useEffect, useRef, useState } from 'react';
import { MainMenu } from './components/MainMenu';
import { TerrainLayer } from './components/TerrainLayer';
import { ArtilleryLayer } from './components/ArtilleryLayer';
import { UnitShape } from './components/UnitShape';
import { ShopPanel } from './components/ShopPanel';
import { ProjectileLayer } from './components/ProjectileLayer';
import { generateSeededTerrain } from './terrain';
import {
  applyAreaDamage,
  countActiveEnemiesInSector,
  countPlayerCombatInSector,
  findTent,
  processMgCasualties,
  triggerSectorFallback,
  updateBattle,
} from './engine';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_STATS,
  BATTLE_DEPLOY_BOOST_SEC,
  ENEMY_GROUP_INTERVAL,
  ENEMY_HQ_WIDTH,
  ENEMY_MANPOWER,
  ENEMY_SPAWN_MAX_X,
  FIELD_LIMIT_BASE,
  FIELD_LIMIT_PER_SECTOR,
  KILL_BOUNTY,
  PASSIVE_INCOME,
  SECTOR_COUNT,
  SECTOR_WIDTH,
  SQUAD_DEFS,
  STARTING_GOLD,
  STRUCTURE_CLASSES,
  defenseLineX,
  generateEnemyGroup,
  groupCost,
  playerSafeZoneMinX,
  scanPlayerArmy,
  sectorCenterX,
  sectorLeftEdge,
  sectorRightEdge,
  spawnEnemyHQDefenses,
  UNIT_COSTS,
} from './constants';
import type {
  ProductionItem,
  Projectile,
  SeededTerrain,
  ShopCategory,
  Squad,
  SquadType,
  Unit,
  UnitClass,
} from './types';

type Phase = 'menu' | 'prepare' | 'battle' | 'ended';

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
  if (unitClass === 'light_tank') {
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
  const [units, setUnits] = useState<Unit[]>([]);
  const [projectiles, setProjectiles] = useState<Projectile[]>([]);
  const [queue, setQueue] = useState<ProductionItem[]>([]);
  const [enemyInfo, setEnemyInfo] = useState({ pool: 0, field: 0, limit: FIELD_LIMIT_BASE });
  const [terrain, setTerrain] = useState<SeededTerrain | null>(null);
  const [craters, setCraters] = useState<Decal[]>([]);
  const [corpses, setCorpses] = useState<Corpse[]>([]);
  const [strikes, setStrikes] = useState<ArtilleryStrike[]>([]);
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
  const enemyPoolRef = useRef(ENEMY_MANPOWER);
  const groupTimerRef = useRef(0);
  const groupCounterRef = useRef(0);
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
  const idCounter = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  const selectedUnitIdsRef = useRef<Set<string>>(new Set());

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
    const captured = playerFrontSectorRef.current - 1;
    setEnemyInfo({
      pool: Math.max(0, Math.round(enemyPoolRef.current)),
      field,
      limit: FIELD_LIMIT_BASE + captured * FIELD_LIMIT_PER_SECTOR,
    });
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
    enemyPoolRef.current = ENEMY_MANPOWER;
    groupTimerRef.current = 0;
    groupCounterRef.current = 0;
    tentRebuildRef.current = 25;
    setEnemyInfo({ pool: ENEMY_MANPOWER, field: 0, limit: FIELD_LIMIT_BASE });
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
    placeTent(1);
  }, [placeTent]);

  const enterPrepare = useCallback(() => {
    resetBattleField(mapSeed, startingGold);
    setMenuOpen(false);
    setPhase('prepare');
    phaseRef.current = 'prepare';
  }, [mapSeed, startingGold, resetBattleField]);

  const returnToMenu = useCallback(() => {
    setPhase('menu');
    phaseRef.current = 'menu';
    setMenuOpen(true);
    setResult(null);
  }, []);

  const spawnSquad = useCallback((squadType: SquadType) => {
    const def = SQUAD_DEFS[squadType];
    const front = playerFrontSectorRef.current;
    const tent = findTent(unitsRef.current);

    // Pick the least crowded defense slot
    const slotCounts = SLOT_YS.map(y =>
      squadsRef.current.filter(s => s.team === 'player' && Math.abs(s.slotY - y) < 40).length,
    );
    const slotY = SLOT_YS[slotCounts.indexOf(Math.min(...slotCounts))];

    const rallyX = tent ? tent.x - 60 : sectorRightEdge(front) - 90;
    const rallyY = tent
      ? Math.max(140, Math.min(ARENA_HEIGHT - 140, tent.y + (slotY - ARENA_HEIGHT / 2) * 0.4))
      : 160 + Math.random() * (ARENA_HEIGHT - 320);

    const rearSector = Math.min(SECTOR_COUNT, front + 2);
    const slotX = squadType === 'engineer'
      ? sectorLeftEdge(rearSector) + 300
      : defenseLineX(front);

    idCounter.current += 1;
    const squadId = `squad-${idCounter.current}`;
    const memberIds: string[] = [];

    if (squadType === 'mg') {
      idCounter.current += 1;
      const gunnerId = `pu-${idCounter.current}`;
      const gunner = createUnit('mg_gunner', 'player', rallyX, rallyY, gunnerId);
      gunner.squadId = squadId;
      gunner.mgCrewRole = 'gunner';
      unitsRef.current.push(gunner);
      memberIds.push(gunnerId);

      for (let i = 0; i < 2; i++) {
        idCounter.current += 1;
        const aid = `pu-${idCounter.current}`;
        const assistant = createUnit('mg_assistant', 'player', rallyX + (i + 1) * 16, rallyY + 12, aid);
        assistant.squadId = squadId;
        assistant.mgCrewRole = 'assistant';
        unitsRef.current.push(assistant);
        memberIds.push(aid);
      }

      squadsRef.current.push({
        id: squadId,
        team: 'player',
        squadType,
        memberIds,
        mgGunnerId: gunnerId,
        state: 'advancing',
        slotX,
        slotY,
        rallyX,
        rallyY,
        recentDamage: 0,
        suppressTimer: 0,
        buildTimer: 4,
        builtCount: 0,
        reinforceTimer: 0,
      });
      return;
    }

    for (let i = 0; i < def.size; i++) {
      idCounter.current += 1;
      const id = `pu-${idCounter.current}`;
      const unit = createUnit(def.memberClass, 'player', rallyX + (i % 3) * 18 - 18, rallyY + Math.floor(i / 3) * 20, id);
      unit.squadId = squadId;
      unitsRef.current.push(unit);
      memberIds.push(id);
    }

    squadsRef.current.push({
      id: squadId,
      team: 'player',
      squadType,
      memberIds,
      state: 'advancing',
      slotX,
      slotY,
      rallyX,
      rallyY,
      recentDamage: 0,
      suppressTimer: 0,
      buildTimer: 4,
      builtCount: 0,
      reinforceTimer: 0,
    });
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
    enemyPoolRef.current = ENEMY_MANPOWER;
    groupTimerRef.current = 5;
    groupCounterRef.current = 0;
    for (const item of queueRef.current) {
      item.remaining = Math.min(item.remaining, 1);
    }
    unitsRef.current = [...unitsRef.current, ...spawnEnemyHQDefenses(mapSeed)];
    setUnits(unitsRef.current.map(u => ({ ...u })));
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
      Math.hypot(u.x - pos.x, u.y - pos.y) < 24,
    ) : undefined;
    if (hit) {
      setSelectedUnitIds(expandToSquads(new Set([hit.id])));
    } else {
      setSelectedUnitIds(new Set());
    }
  }, [screenToWorld, expandToSquads]);

  const retreatSelected = useCallback(() => {
    const front = playerFrontSectorRef.current;
    const tent = findTent(unitsRef.current);
    const rallyX = tent ? tent.x - 50 : sectorRightEdge(front) - 90;
    for (const squad of squadsRef.current) {
      if (squad.team !== 'player') continue;
      if (!squad.memberIds.some(id => selectedUnitIdsRef.current.has(id))) continue;
      if (squad.state === 'suppressed') continue; // pinned squads cannot retreat
      squad.rallyX = rallyX;
      squad.rallyY = tent
        ? Math.max(140, Math.min(ARENA_HEIGHT - 140, tent.y + (squad.slotY - ARENA_HEIGHT / 2) * 0.5))
        : Math.max(140, Math.min(ARENA_HEIGHT - 140, squad.slotY));
      squad.state = 'retreating';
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

  const handleWheel = (e: React.WheelEvent) => {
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
  };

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
      const rawDelta = Math.min(0.05, (now - last) / 1000);
      last = now;
      const delta = rawDelta * gameSpeedRef.current;
      const p = phaseRef.current;

      if (p === 'prepare' || p === 'battle') {
        // Production line ticks in both phases
        if (queueRef.current.length > 0) {
          queueRef.current[0].remaining -= delta;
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

        updateBattle({
          units: unitsRef.current,
          squads: squadsRef.current,
          projectiles: projectilesRef.current,
          delta,
          terrain: terrainRef.current ?? undefined,
          strikes: strikesRef.current,
          frontSector: playerFrontSectorRef.current,
          deployBoostTimer: deployBoostRef.current,
          enemyIntensity: 1 - enemyPoolRef.current / ENEMY_MANPOWER,
          throwGrenade,
        });

        if (phaseRef.current === 'battle' && deployBoostRef.current > 0) {
          deployBoostRef.current = Math.max(0, deployBoostRef.current - delta);
        }

        // Reinforce resting squads at the medical tent (gold per missing member)
        const tent = findTent(unitsRef.current);
        if (tent) {
          for (const squad of squadsRef.current) {
            if (squad.team !== 'player' || squad.state !== 'resting') continue;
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
        if (enemyKills > 0) goldRef.current += enemyKills * KILL_BOUNTY;
        unitsRef.current = unitsRef.current.filter(u => u.hp > 0);

        // Cull wiped squads
        squadsRef.current = squadsRef.current.filter(squad =>
          squad.memberIds.some(id => unitsRef.current.some(u => u.id === id)),
        );
      }

      if (p === 'battle') {
        // Passive income
        goldFractionRef.current += PASSIVE_INCOME * delta;
        if (goldFractionRef.current >= 1) {
          const whole = Math.floor(goldFractionRef.current);
          goldRef.current += whole;
          goldFractionRef.current -= whole;
        }

        // Attacker manpower: continuous groups limited by field cap; captured
        // sectors raise the cap and speed up reinforcements (momentum)
        groupTimerRef.current -= delta;
        if (groupTimerRef.current <= 0) {
          const captured = playerFrontSectorRef.current - 1;
          const front = playerFrontSectorRef.current;
          const poolRatio = enemyPoolRef.current / ENEMY_MANPOWER;
          const intensity = 1 - poolRatio;
          const fieldLimit = FIELD_LIMIT_BASE + captured * FIELD_LIMIT_PER_SECTOR;
          const field = unitsRef.current.filter(u => u.team === 'enemy' && u.hp > 0).length;
          if (enemyPoolRef.current > 0 && field < fieldLimit) {
            let maxBudget = 42 + intensity * 95 + captured * 18;
            if (front === 1) maxBudget = 48 + intensity * 72;
            const budget = Math.min(
              enemyPoolRef.current,
              maxBudget + Math.random() * (18 + intensity * 42),
            );
            groupCounterRef.current += 1;
            const group = generateEnemyGroup(mapSeed, groupCounterRef.current, budget, {
              intensity,
              frontSector: front,
              poolRatio,
              playerArmy: scanPlayerArmy(unitsRef.current),
            });
            enemyPoolRef.current = Math.max(0, enemyPoolRef.current - groupCost(group));
            unitsRef.current = [...unitsRef.current, ...group];
          }
          let interval = (ENEMY_GROUP_INTERVAL + Math.random() * 2.5) * Math.pow(0.88, front - 1);
          interval *= 1.15 - intensity * 0.6;
          if (front === 1) interval *= 1.1;
          groupTimerRef.current = interval;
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
              fallbackGraceRef.current = 18;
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
        } else if (!enemiesAlive && enemyPoolRef.current <= 0) {
          setResult('win');
          setPhase('ended');
          phaseRef.current = 'ended';
        }
      }

      if (p === 'prepare' || p === 'battle') {
        syncState();
      }

      raf = requestAnimationFrame(loop);
    };

    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [syncState, spawnSquad, placeTent, mapSeed]);

  const offsetX = viewportSize.w / 2 - cam.x * effectiveScale;
  const offsetY = viewportSize.h / 2 - cam.y * effectiveScale;
  const playerCount = units.filter(u => u.team === 'player' && !STRUCTURE_CLASSES.has(u.unitClass)).length;

  return (
    <div className="relative w-screen h-[100dvh] overflow-hidden bg-[#1a2f22] text-zinc-100 select-none touch-manipulation">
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
          <div className="absolute top-0 inset-x-0 z-40 flex items-center justify-between gap-2 px-2 sm:px-4 py-2 bg-gradient-to-b from-black/55 to-transparent pointer-events-none">
            <div className="flex items-center gap-2 pointer-events-auto min-w-0">
              <button type="button" onClick={returnToMenu}
                className="px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-950/70 border border-white/10 text-[10px] font-black uppercase hover:bg-white/10">
                Menu
              </button>
              <div className="font-mono text-[9px] sm:text-[10px] text-emerald-200 truncate">
                #{mapSeed} · SECTOR {playerFrontSector}/{SECTOR_COUNT}
              </div>
            </div>

            {phase === 'battle' && (
              <div className="hidden md:flex flex-col items-center gap-0.5 pointer-events-none min-w-[180px]">
                <div className="text-[9px] font-mono text-rose-200 uppercase tracking-wider">
                  Enemy manpower {enemyInfo.pool} · field {enemyInfo.field}/{enemyInfo.limit}
                </div>
                <div className="w-44 h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/10">
                  <div className="h-full bg-rose-500 transition-all duration-300"
                    style={{ width: `${Math.max(0, (enemyInfo.pool / ENEMY_MANPOWER) * 100)}%` }} />
                </div>
              </div>
            )}

            <div className="flex items-center gap-2 font-mono text-[10px] pointer-events-auto shrink-0">
              <span className="text-amber-300 font-black">{gold}G</span>
              <span className="text-blue-300">{playerCount}</span>
              <span className="text-rose-300">{enemyInfo.field}</span>
              <span className="text-zinc-400 hidden sm:inline">ZOOM {Math.round(cam.zoom * 100)}%</span>
              <select value={gameSpeed} onChange={e => setGameSpeed(Number(e.target.value))}
                className="bg-slate-950/80 border border-white/10 rounded px-1.5 py-1 text-white text-[10px]">
                <option value={0.5}>0.5x</option>
                <option value={1}>1x</option>
                <option value={2}>2x</option>
                <option value={3}>3x</option>
              </select>
            </div>
          </div>

          <div className="absolute inset-0 flex items-center justify-center p-1 pt-12 pb-[9.5rem] sm:pb-32">
            <div
              ref={viewportRef}
              className="relative w-full h-full max-w-[1600px] overflow-hidden rounded-xl border border-emerald-700/35 bg-[#4a7d58]"
              style={{ cursor: selectedShop ? 'crosshair' : 'grab', touchAction: 'none' }}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onWheel={handleWheel}
              onContextMenu={e => e.preventDefault()}
            >
              <div
                className="absolute top-0 left-0"
                style={{
                  width: ARENA_WIDTH,
                  height: ARENA_HEIGHT,
                  transform: `translate(${offsetX}px, ${offsetY}px) scale(${effectiveScale})`,
                  transformOrigin: '0 0',
                  background: '#4a7d58',
                }}
                data-tick={tick}
              >
                {/* Subtle ground variation + grass texture */}
                <div className="absolute inset-0 pointer-events-none"
                  style={{
                    backgroundImage: [
                      'radial-gradient(560px 340px at 18% 30%, rgba(255,255,230,0.06), transparent 70%)',
                      'radial-gradient(640px 420px at 55% 75%, rgba(30,60,35,0.08), transparent 70%)',
                      'radial-gradient(520px 300px at 80% 25%, rgba(255,255,230,0.05), transparent 70%)',
                      'radial-gradient(700px 380px at 38% 55%, rgba(30,60,35,0.06), transparent 70%)',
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
                <ProjectileLayer projectiles={projectiles} />

                {units.map(unit => (
                  <UnitShape
                    key={unit.id}
                    unit={unit}
                    isSelected={selectedUnitIds.has(unit.id)}
                    onClick={() => {
                      if (unit.team === 'player' && !STRUCTURE_CLASSES.has(unit.unitClass)) {
                        setSelectedUnitIds(expandToSquads(new Set([unit.id])));
                        setSelectedShop(null);
                        setOpenCategory(null);
                      }
                    }}
                  />
                ))}

                {weatherEffect && <div className="absolute inset-0 pointer-events-none bg-white/5" />}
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
                    <div className="h-full bg-rose-500" style={{ width: `${Math.max(0, (enemyInfo.pool / ENEMY_MANPOWER) * 100)}%` }} />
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
                {phase === 'battle' && selectedUnitIds.size > 0 && (
                  <button type="button" onClick={retreatSelected}
                    className="px-4 py-2.5 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-black uppercase">
                    Retreat to tent ({selectedUnitIds.size})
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
        </>
      )}
    </div>
  );
}

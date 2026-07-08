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
  triggerSectorFallback,
  updateBattle,
} from './engine';
import {
  ARENA_HEIGHT,
  ARENA_WIDTH,
  BASE_STATS,
  generateEnemyWave,
  KILL_BOUNTY,
  PASSIVE_INCOME,
  SECTOR_WIDTH,
  SQUAD_DEFS,
  STARTING_GOLD,
  STRUCTURE_CLASSES,
  TOTAL_WAVES,
  WAVE_INTERVAL,
  defenseLineX,
  sectorCenterX,
  sectorRightEdge,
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
}

interface Decal { id: string; x: number; y: number; size: number }
interface Corpse { id: string; x: number; y: number; team: string }

interface BoxSelect { x1: number; y1: number; x2: number; y2: number }

const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.8;
// Manual structures can be built anywhere east of the enemy approach lane
const BUILD_MIN_X = 210;

const SLOT_YS = [180, 400, 600, 800, 1020];

function createUnit(unitClass: UnitClass, team: Unit['team'], x: number, y: number, id: string): Unit {
  const stats = BASE_STATS[unitClass];
  return {
    id, team, unitClass, x, y,
    hp: stats.hp, maxHp: stats.maxHp, attack: stats.attack, armor: stats.armor,
    speed: stats.speed, range: stats.range, maxCooldown: stats.maxCooldown, attackCooldown: 0,
  };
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
  const [waveInfo, setWaveInfo] = useState({ index: 0, next: 0 });
  const [terrain, setTerrain] = useState<SeededTerrain | null>(null);
  const [craters, setCraters] = useState<Decal[]>([]);
  const [corpses, setCorpses] = useState<Corpse[]>([]);
  const [strikes, setStrikes] = useState<ArtilleryStrike[]>([]);
  const [result, setResult] = useState<'win' | 'lose' | null>(null);
  const [playerFrontSector, setPlayerFrontSector] = useState(1);
  const [tick, setTick] = useState(0);
  const [boxSelect, setBoxSelect] = useState<BoxSelect | null>(null);

  const [cam, setCam] = useState({ x: sectorCenterX(1), y: ARENA_HEIGHT / 2, zoom: 1 });
  const [fitScale, setFitScale] = useState(0.4);
  const [viewportSize, setViewportSize] = useState({ w: 800, h: 600 });

  const unitsRef = useRef<Unit[]>([]);
  const squadsRef = useRef<Squad[]>([]);
  const projectilesRef = useRef<Projectile[]>([]);
  const queueRef = useRef<ProductionItem[]>([]);
  const goldRef = useRef(STARTING_GOLD);
  const goldFractionRef = useRef(0);
  const waveIndexRef = useRef(0);
  const waveTimerRef = useRef(0);
  const fallbackGraceRef = useRef(0);
  const corpsesRef = useRef<Corpse[]>([]);
  const cratersRef = useRef<Decal[]>([]);
  const strikesRef = useRef<ArtilleryStrike[]>([]);
  const terrainRef = useRef<SeededTerrain | null>(null);
  const playerFrontSectorRef = useRef(1);
  const phaseRef = useRef<Phase>('menu');
  const gameSpeedRef = useRef(1);
  const artyCooldownRef = useRef(10);
  const sectorEmptyTimerRef = useRef(0);
  const idCounter = useRef(0);
  const viewportRef = useRef<HTMLDivElement>(null);

  const selectedUnitIdsRef = useRef<Set<string>>(new Set());

  const pointerRef = useRef({
    mode: 'idle' as 'idle' | 'pan' | 'box' | 'place',
    startX: 0, startY: 0, lastX: 0, lastY: 0,
    moved: false, button: 0,
  });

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
    setWaveInfo({ index: waveIndexRef.current, next: Math.max(0, waveTimerRef.current) });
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

  const worldToScreen = useCallback((wx: number, wy: number) => {
    const scale = fitScale * cam.zoom;
    const ox = viewportSize.w / 2 - cam.x * scale;
    const oy = viewportSize.h / 2 - cam.y * scale;
    return { x: wx * scale + ox, y: wy * scale + oy };
  }, [cam.x, cam.y, cam.zoom, fitScale, viewportSize]);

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
    waveIndexRef.current = 0;
    waveTimerRef.current = 0;
    setWaveInfo({ index: 0, next: 0 });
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
  }, []);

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
    const rallyX = sectorRightEdge(front) - 90;
    const rallyY = 160 + Math.random() * (ARENA_HEIGHT - 320);

    // Pick the least crowded defense slot
    const slotCounts = SLOT_YS.map(y =>
      squadsRef.current.filter(s => s.team === 'player' && Math.abs(s.slotY - y) < 40).length,
    );
    const slotY = SLOT_YS[slotCounts.indexOf(Math.min(...slotCounts))];

    idCounter.current += 1;
    const squadId = `squad-${idCounter.current}`;
    const memberIds: string[] = [];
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
      slotX: defenseLineX(front),
      slotY,
      rallyX,
      rallyY,
      recentDamage: 0,
      suppressTimer: 0,
      buildTimer: 4,
      builtCount: 0,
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
    artyCooldownRef.current = 12;
    sectorEmptyTimerRef.current = 0;
    fallbackGraceRef.current = 0;
    waveIndexRef.current = 0;
    waveTimerRef.current = 3; // first wave rolls in shortly
  }, []);

  const handleCategoryClick = (cat: ShopCategory) => {
    if (openCategory === cat) {
      setOpenCategory(null);
      setSelectedShop(null);
    } else {
      setOpenCategory(cat);
      setSelectedShop(null);
    }
  };

  const handleItemClick = (type: UnitClass) => {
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

  const selectUnitsInBox = useCallback((box: BoxSelect) => {
    const minX = Math.min(box.x1, box.x2);
    const maxX = Math.max(box.x1, box.x2);
    const minY = Math.min(box.y1, box.y2);
    const maxY = Math.max(box.y1, box.y2);
    const ids = new Set<string>();
    for (const u of unitsRef.current) {
      if (u.team === 'player' && u.hp > 0 && !STRUCTURE_CLASSES.has(u.unitClass) &&
        u.x >= minX && u.x <= maxX && u.y >= minY && u.y <= maxY) {
        ids.add(u.id);
      }
    }
    setSelectedUnitIds(expandToSquads(ids));
  }, [expandToSquads]);

  const retreatSelected = useCallback(() => {
    const front = playerFrontSectorRef.current;
    const rallyX = sectorRightEdge(front) - 90;
    for (const squad of squadsRef.current) {
      if (squad.team !== 'player') continue;
      if (!squad.memberIds.some(id => selectedUnitIdsRef.current.has(id))) continue;
      if (squad.state === 'suppressed') continue; // pinned squads cannot retreat
      squad.rallyX = rallyX;
      squad.rallyY = Math.max(140, Math.min(ARENA_HEIGHT - 140, squad.slotY));
      squad.state = 'retreating';
    }
    setSelectedUnitIds(new Set());
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (e.button === 2) e.preventDefault();
    const ptr = pointerRef.current;
    ptr.startX = e.clientX;
    ptr.startY = e.clientY;
    ptr.lastX = e.clientX;
    ptr.lastY = e.clientY;
    ptr.moved = false;
    ptr.button = e.button;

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

    if (e.button === 0 && !selectedShop) {
      ptr.mode = 'box';
      const w = screenToWorld(e.clientX, e.clientY);
      if (w) setBoxSelect({ x1: w.x, y1: w.y, x2: w.x, y2: w.y });
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    }
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const ptr = pointerRef.current;
    const dx = e.clientX - ptr.startX;
    const dy = e.clientY - ptr.startY;
    if (Math.hypot(dx, dy) > 4) ptr.moved = true;

    if (ptr.mode === 'pan') {
      const scale = fitScale * cam.zoom;
      setCam(c => ({
        ...c,
        x: c.x - (e.clientX - ptr.lastX) / scale,
        y: c.y - (e.clientY - ptr.lastY) / scale,
      }));
      ptr.lastX = e.clientX;
      ptr.lastY = e.clientY;
      return;
    }

    if (ptr.mode === 'box' && boxSelect) {
      const w = screenToWorld(e.clientX, e.clientY);
      if (w) setBoxSelect(b => b ? { ...b, x2: w.x, y2: w.y } : null);
    }
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    const ptr = pointerRef.current;

    if (ptr.mode === 'place' && !ptr.moved) {
      const pos = screenToWorld(e.clientX, e.clientY);
      if (pos) placeUnitAt(pos.x, pos.y);
    }

    if (ptr.mode === 'box') {
      if (ptr.moved && boxSelect) {
        selectUnitsInBox(boxSelect);
      } else if (!ptr.moved) {
        const pos = screenToWorld(e.clientX, e.clientY);
        const hit = pos ? unitsRef.current.find(u =>
          u.team === 'player' && u.hp > 0 && !STRUCTURE_CLASSES.has(u.unitClass) &&
          Math.hypot(u.x - pos.x, u.y - pos.y) < 20,
        ) : undefined;
        if (hit) {
          setSelectedUnitIds(expandToSquads(new Set([hit.id])));
        } else {
          setSelectedUnitIds(new Set());
        }
      }
    }

    ptr.mode = 'idle';
    setBoxSelect(null);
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

        updateBattle({
          units: unitsRef.current,
          squads: squadsRef.current,
          projectiles: projectilesRef.current,
          delta,
          terrain: terrainRef.current ?? undefined,
          strikes: strikesRef.current,
          frontSector: playerFrontSectorRef.current,
        });

        // Deaths: corpses + kill bounty
        let enemyKills = 0;
        unitsRef.current.forEach(u => {
          if (u.hp <= 0) {
            corpsesRef.current.push({ x: u.x, y: u.y, id: u.id, team: u.team });
            if (u.team === 'enemy') enemyKills += 1;
          }
        });
        if (enemyKills > 0) goldRef.current += enemyKills * KILL_BOUNTY;
        unitsRef.current = unitsRef.current.filter(u => u.hp > 0);

        // Cull wiped squads and their dead member references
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

        // Continuous waves
        waveTimerRef.current -= delta;
        const enemiesAliveNow = unitsRef.current.some(u => u.team === 'enemy' && u.hp > 0);
        if (!enemiesAliveNow && waveIndexRef.current < TOTAL_WAVES) {
          waveTimerRef.current = Math.min(waveTimerRef.current, 4);
        }
        if (waveTimerRef.current <= 0 && waveIndexRef.current < TOTAL_WAVES) {
          waveIndexRef.current += 1;
          const budget = 70 + waveIndexRef.current * 30;
          const wave = generateEnemyWave(mapSeed, waveIndexRef.current, budget);
          unitsRef.current = [...unitsRef.current, ...wave];
          waveTimerRef.current = WAVE_INTERVAL;
        }

        // Artillery
        strikesRef.current.forEach(strike => {
          strike.timer -= delta;
          if (!strike.exploded && strike.timer <= 0) {
            strike.exploded = true;
            strike.timer = 0.45;
            cratersRef.current.push({ x: strike.x, y: strike.y, id: strike.id, size: strike.radius });
            applyAreaDamage(unitsRef.current, squadsRef.current, strike.x, strike.y, strike.radius, 70);
          }
        });
        strikesRef.current = strikesRef.current.filter(s => !(s.exploded && s.timer <= 0));

        artyCooldownRef.current = Math.max(0, artyCooldownRef.current - delta);
        const pending = strikesRef.current.filter(s => !s.exploded).length;
        if (artyCooldownRef.current <= 0 && pending < 2 && Math.random() < 0.01) {
          const players = unitsRef.current.filter(u => u.team === 'player' && !STRUCTURE_CLASSES.has(u.unitClass));
          if (players.length > 0) {
            const target = players[Math.floor(Math.random() * players.length)];
            const scatter = 140 + Math.random() * 200;
            const angle = Math.random() * Math.PI * 2;
            strikesRef.current.push({
              id: `arty-${now}-${Math.random()}`,
              x: Math.max(60, Math.min(ARENA_WIDTH - 60, target.x + Math.cos(angle) * scatter)),
              y: Math.max(60, Math.min(ARENA_HEIGHT - 60, target.y + Math.sin(angle) * scatter)),
              timer: 3.4, duration: 3.4, exploded: false,
              radius: 48 + Math.random() * 22,
            });
            artyCooldownRef.current = 10 + Math.random() * 8;
          }
        }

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
            if (front < 3) {
              triggerSectorFallback(unitsRef.current, squadsRef.current, front);
              playerFrontSectorRef.current = front + 1;
              setPlayerFrontSector(front + 1);
              sectorEmptyTimerRef.current = 0;
              fallbackGraceRef.current = 14;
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

        if (!playersAlive && queueRef.current.length === 0 && goldRef.current < SQUAD_DEFS.engineer.cost) {
          setResult('lose');
          setPhase('ended');
          phaseRef.current = 'ended';
        } else if (!enemiesAlive && waveIndexRef.current >= TOTAL_WAVES) {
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
  }, [syncState, spawnSquad, mapSeed]);

  const offsetX = viewportSize.w / 2 - cam.x * effectiveScale;
  const offsetY = viewportSize.h / 2 - cam.y * effectiveScale;
  const playerCount = units.filter(u => u.team === 'player' && !STRUCTURE_CLASSES.has(u.unitClass)).length;
  const enemyCount = units.filter(u => u.team === 'enemy').length;

  const boxScreen = boxSelect ? (() => {
    const a = worldToScreen(boxSelect.x1, boxSelect.y1);
    const b = worldToScreen(boxSelect.x2, boxSelect.y2);
    return {
      left: Math.min(a.x, b.x), top: Math.min(a.y, b.y),
      width: Math.abs(b.x - a.x), height: Math.abs(b.y - a.y),
    };
  })() : null;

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
                className="px-2.5 py-1.5 rounded-lg bg-slate-950/70 border border-white/10 text-[10px] font-black uppercase hover:bg-white/10">
                Menu
              </button>
              <div className="font-mono text-[9px] sm:text-[10px] text-emerald-200 truncate">
                #{mapSeed} · SECTOR {playerFrontSector}/3
                {phase === 'battle' && (
                  <span className="text-rose-300">
                    {' '}· WAVE {waveInfo.index}/{TOTAL_WAVES}
                    {waveInfo.index < TOTAL_WAVES && ` · NEXT ${Math.ceil(waveInfo.next)}s`}
                  </span>
                )}
              </div>
            </div>
            <div className="flex items-center gap-2 font-mono text-[10px] pointer-events-auto shrink-0">
              <span className="text-amber-300 font-black">{gold}G</span>
              <span className="text-blue-300">{playerCount}</span>
              <span className="text-rose-300">{enemyCount}</span>
              <span className="text-zinc-400 hidden sm:inline">ZOOM {Math.round(cam.zoom * 100)}%</span>
              <select value={gameSpeed} onChange={e => setGameSpeed(Number(e.target.value))}
                className="bg-slate-950/80 border border-white/10 rounded px-1 py-0.5 text-white text-[10px]">
                <option value={0.5}>0.5x</option>
                <option value={1}>1x</option>
                <option value={2}>2x</option>
                <option value={3}>3x</option>
              </select>
            </div>
          </div>

          <div className="absolute inset-0 flex items-center justify-center p-1 pt-12 pb-[8.5rem] sm:pb-32">
            <div
              ref={viewportRef}
              className="relative w-full h-full max-w-[1600px] overflow-hidden rounded-xl border border-emerald-700/35 bg-[#4a7d58]"
              style={{ cursor: selectedShop ? 'crosshair' : 'grab' }}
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
                <div className="absolute inset-0 pointer-events-none opacity-20"
                  style={{
                    backgroundImage: 'repeating-linear-gradient(0deg, transparent, transparent 48px, rgba(255,255,255,0.04) 49px), repeating-linear-gradient(90deg, transparent, transparent 48px, rgba(0,0,0,0.03) 49px)',
                  }}
                />

                {/* Enemy approach lane */}
                <div className="absolute top-0 bottom-0 left-0 pointer-events-none bg-rose-500/10 border-r border-rose-400/40"
                  style={{ width: 190 }} />

                {/* AI defense line for the current front sector */}
                {(phase === 'prepare' || phase === 'battle') && (
                  <div className="absolute top-0 bottom-0 pointer-events-none border-l-2 border-dashed border-sky-300/50"
                    style={{ left: defenseLineX(playerFrontSector) }}>
                    <div className="absolute top-2 left-1 text-[10px] font-mono text-sky-200/70 whitespace-nowrap">DEFENSE LINE</div>
                  </div>
                )}

                {[1, 2].map(s => (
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

              {boxScreen && boxScreen.width > 2 && boxScreen.height > 2 && (
                <div className="absolute border-2 border-sky-300/80 bg-sky-400/15 pointer-events-none z-30"
                  style={{ left: boxScreen.left, top: boxScreen.top, width: boxScreen.width, height: boxScreen.height }} />
              )}

              {phase === 'prepare' && (
                <div className="absolute top-2 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-black/50 border border-sky-300/40 text-[9px] font-mono text-sky-100 z-20 text-center max-w-[95%]">
                  {selectedShop
                    ? 'Placement mode — click anywhere east of the red strip'
                    : 'Queue squads below — they deploy to the defense line on their own'}
                </div>
              )}
            </div>
          </div>

          <div className="absolute bottom-0 inset-x-0 z-40 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2 bg-gradient-to-t from-black/90 via-black/60 to-transparent">
            <div className="mx-auto max-w-[1100px] flex flex-col gap-2">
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
                    className="px-4 py-2 rounded-xl bg-amber-500/15 border border-amber-500/40 text-amber-200 text-[10px] font-black uppercase">
                    Retreat ({selectedUnitIds.size})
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

import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Play, 
  Sliders, 
  Compass, 
  Coins, 
  Shuffle, 
  Award,
  Trophy,
} from 'lucide-react';
import { ARENA_HEIGHT, ARENA_WIDTH, BASE_STATS, UNIT_COSTS } from '../constants';
import type { UnitClass } from '../types';
import { generateSeededTerrain } from '../terrain';

const ARENA_PREVIEW_W = ARENA_WIDTH;
const ARENA_PREVIEW_H = ARENA_HEIGHT;

interface MainMenuProps {
  isOpen: boolean;
  mapSeed: number;
  onSeedChange: (seed: number) => void;
  startingGold: number;
  onGoldChange: (gold: number) => void;
  onEnterValley: () => void;
  gameSpeed: number;
  onGameSpeedChange: (speed: number) => void;
  weatherEffect: boolean;
  onToggleWeather: (enabled: boolean) => void;
  showGrid: boolean;
  onToggleGrid: (enabled: boolean) => void;
}

interface CampaignStage {
  id: number;
  name: string;
  seed: number;
  gold: number;
  description: string;
}

const CAMPAIGN_STAGES: CampaignStage[] = [
  { id: 1, name: "The River Crossing", seed: 1542, gold: 200, description: "Two bridges guard the river crossing. Establish a defense line." },
  { id: 2, name: "Lake Ambush", seed: 8841, gold: 300, description: "Enemies flank around the central lakes. Cavalry speeds are crucial." },
  { id: 3, name: "The Double Pass", seed: 4099, gold: 200, description: "Two columns of enemies strike simultaneously. Balance your budget." },
  { id: 4, name: "Mountain Fortress", seed: 9110, gold: 300, description: "A highly defensible stage with elevation choke points." },
  { id: 5, name: "The Great Stand", seed: 7777, gold: 500, description: "A high-budget final stand on open terrain with heavy waves." }
];

interface MapPreviewProps {
  seed: number;
}

export function MapPreview({ seed }: MapPreviewProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const terrain = generateSeededTerrain(seed);
    const width = canvas.width;
    const height = canvas.height;

    ctx.fillStyle = '#3a6a48';
    ctx.fillRect(0, 0, width, height);

    const scaleX = width / ARENA_PREVIEW_W;
    const scaleY = height / ARENA_PREVIEW_H;

    // Approach: enemies from far left -> player defends sector 1
    ctx.fillStyle = 'rgba(248, 113, 113, 0.35)';
    ctx.fillRect(0, 0, width * 0.09, height);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.28)';
    ctx.fillRect(width * 0.11, 0, width * 0.23, height);

    terrain.trees?.forEach(tree => {
      ctx.beginPath();
      ctx.arc(tree.x * scaleX, tree.y * scaleY, 2.2, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(22, 101, 52, 0.85)';
      ctx.fill();
    });

    terrain.houses?.forEach(house => {
      ctx.save();
      ctx.translate(house.x * scaleX, house.y * scaleY);
      ctx.rotate((house.angle * Math.PI) / 180);
      ctx.fillStyle = '#475569';
      ctx.fillRect((-house.width / 2) * scaleX, (-house.height / 2) * scaleY, house.width * scaleX, house.height * scaleY);
      ctx.restore();
    });
  }, [seed]);

  return (
    <div className="flex flex-col items-center justify-center p-2.5 bg-slate-950/70 rounded-xl border border-white/5 space-y-1">
      <span className="text-[7.5px] font-mono text-zinc-400 font-bold uppercase tracking-widest">TACTICAL MAP PREVIEW</span>
      <div className="relative w-full aspect-[2000/1333] max-w-[200px] rounded-lg overflow-hidden border border-emerald-950/65 shadow-inner">
        <canvas 
          ref={canvasRef} 
          width={300} 
          height={200} 
          className="w-full h-full object-cover filter brightness-[1.05] contrast-[1.05]"
        />
        <div className="absolute top-1.5 left-1.5 px-1 py-0.5 rounded bg-slate-950/75 border border-amber-500/35 text-[6.5px] font-mono text-amber-400 font-black tracking-widest uppercase">
          SEC_PLAN_#{seed}
        </div>
      </div>
    </div>
  );
}

export function MainMenu({
  isOpen,
  mapSeed,
  onSeedChange,
  startingGold,
  onGoldChange,
  onEnterValley,
  gameSpeed: _gameSpeed,
  onGameSpeedChange: _onGameSpeedChange,
  weatherEffect,
  onToggleWeather,
  showGrid,
  onToggleGrid
}: MainMenuProps) {
  // Tabs: 'settings' (match prep), 'campaign' (trophy), 'achievements' (award), 'codex' (compass/guide)
  const [activeTab, setActiveTab] = useState<'settings' | 'campaign' | 'achievements' | 'codex'>('settings');
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showSeedFlash, setShowSeedFlash] = useState(false);
  const [selectedCampaignId, setSelectedCampaignId] = useState<number>(1);

  // Magic neon particles & cosmic background
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let animationId: number;
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    interface Particle {
      x: number;
      y: number;
      size: number;
      speedX: number;
      speedY: number;
      alpha: number;
      decay: number;
      color: string;
      wobble: number;
      wobbleSpeed: number;
    }

    const particles: Particle[] = [];
    const maxParticles = window.innerWidth < 640 ? 20 : 45;

    const createParticle = (initBottom = false): Particle => {
      const colors = [
        'rgba(244, 114, 182, ',  // Neon Pink
        'rgba(167, 139, 250, ',  // Purple
        'rgba(56, 189, 248, ',   // Neon Blue
        'rgba(251, 191, 36, ',   // Amber
      ];
      return {
        x: Math.random() * width,
        y: initBottom ? height + 10 : Math.random() * height,
        size: Math.random() * 2.2 + 0.6,
        speedX: (Math.random() - 0.5) * 0.3 - 0.05,
        speedY: -Math.random() * 0.4 - 0.1,
        alpha: Math.random() * 0.5 + 0.1,
        decay: Math.random() * 0.001 + 0.0003,
        color: colors[Math.floor(Math.random() * colors.length)],
        wobble: Math.random() * Math.PI * 2,
        wobbleSpeed: Math.random() * 0.015 + 0.005,
      };
    };

    for (let i = 0; i < maxParticles; i++) {
      particles.push(createParticle(false));
    }

    const draw = () => {
      ctx.clearRect(0, 0, width, height);

      const gradient = ctx.createRadialGradient(
        width / 2, 
        height / 2, 
        50, 
        width / 2, 
        height / 2, 
        Math.max(width, height) * 0.75
      );
      gradient.addColorStop(0, 'rgba(11, 13, 23, 0.85)');
      gradient.addColorStop(1, 'rgba(4, 5, 10, 0.98)');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, width, height);

      particles.forEach((p, index) => {
        p.y += p.speedY;
        p.x += p.speedX + Math.sin(p.wobble) * 0.15;
        p.wobble += p.wobbleSpeed;
        p.alpha -= p.decay;

        if (p.alpha <= 0 || p.y < -10 || p.x < -10 || p.x > width + 10) {
          particles[index] = createParticle(true);
          return;
        }

        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fillStyle = p.color + p.alpha + ')';
        ctx.fill();

        if (p.size > 1.6) {
          ctx.beginPath();
          ctx.arc(p.x, p.y, p.size * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = p.color + (p.alpha * 0.12) + ')';
          ctx.fill();
        }
      });

      animationId = requestAnimationFrame(draw);
    };

    draw();

    const handleResize = () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    };

    window.addEventListener('resize', handleResize);
    return () => {
      cancelAnimationFrame(animationId);
      window.removeEventListener('resize', handleResize);
    };
  }, []);

  if (!isOpen) return null;

  const randomizeSeed = () => {
    setShowSeedFlash(true);
    onSeedChange(Math.floor(Math.random() * 8999) + 1000);
    setTimeout(() => setShowSeedFlash(false), 300);
  };

  const selectCampaignStage = (stage: CampaignStage) => {
    setSelectedCampaignId(stage.id);
    onSeedChange(stage.seed);
    onGoldChange(stage.gold);
    setShowSeedFlash(true);
    setTimeout(() => setShowSeedFlash(false), 300);
  };

  return (
    <AnimatePresence>
      <div id="main-menu-overlay" className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-slate-950/85 p-4 md:p-8 text-gray-100 font-sans select-none scrollbar-none">
        
        {/* Animated background canvas */}
        <canvas ref={canvasRef} className="absolute inset-0 z-0 w-full h-full pointer-events-none" />

        {/* Ambient colored glowing backing elements */}
        <div className="absolute top-1/4 left-1/4 w-72 h-72 rounded-full bg-pink-500/5 blur-[100px] pointer-events-none z-10" />
        <div className="absolute bottom-1/4 right-1/4 w-80 h-80 rounded-full bg-cyan-500/5 blur-[120px] pointer-events-none z-10" />

        {/* Central Master glassmorphic container card */}
        <div className="relative z-20 w-full max-w-lg bg-slate-900/40 backdrop-blur-3xl border border-white/10 rounded-[28px] p-5 md:p-7 space-y-5 shadow-[0_20px_50px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden max-h-[92vh] scrollbar-none">
          
          {/* HEADER HEADER */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="grid grid-cols-2 gap-1 w-9 h-9 rotate-12 shrink-0 p-1 bg-white/[0.03] rounded-xl border border-white/5 shadow-inner">
                <div className="w-3 h-3 rounded bg-pink-500 shadow-[0_0_6px_rgba(236,72,153,0.5)]" />
                <div className="w-3 h-3 rounded bg-cyan-400 shadow-[0_0_6px_rgba(34,211,238,0.5)]" />
                <div className="w-3 h-3 rounded bg-purple-500 shadow-[0_0_6px_rgba(168,85,247,0.5)]" />
                <div className="w-3 h-3 rounded bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.5)]" />
              </div>
              <div className="flex flex-col text-left">
                <h1 className="text-lg font-black tracking-wider text-white uppercase leading-none">
                  Eyes of Heroes
                </h1>
                <span className="text-[8px] font-mono tracking-widest text-pink-500 font-extrabold uppercase mt-1">
                  TACTICAL AUTO-BATTLE
                </span>
              </div>
            </div>

            {/* Starting Gold pill-badge */}
            <div className="bg-amber-500/10 border border-amber-500/30 px-3 py-1.2 rounded-full flex items-center gap-1.5 font-mono text-[10px] text-amber-400 font-black shadow-md hover:scale-105 transition-all">
              <Coins className="w-3 h-3 text-amber-400" />
              <span>{startingGold}G</span>
            </div>
          </div>

          {/* ACTIVE STATUS CONTAINER (Shows current setup info compactly instead of XP/level system) */}
          <div className={`p-3 bg-white/[0.02] backdrop-blur-md border border-white/5 rounded-xl text-left space-y-1 transition-all duration-300 ${showSeedFlash ? 'bg-cyan-500/10 border-cyan-400/30' : ''}`}>
            <span className="text-[7.5px] font-mono font-bold text-cyan-400 uppercase tracking-widest">CURRENT ENGAGEMENT PLAN</span>
            <div className="flex justify-between items-center">
              <span className="text-xs font-black text-white font-mono">MAP SEED: #{mapSeed}</span>
              <span className="text-[9px] font-mono text-zinc-400 uppercase">BUDGET LIMIT: <span className="text-amber-400 font-bold">{startingGold}G</span></span>
            </div>
          </div>

          {/* FOUR ICON PILL NAVIGATION BAR */}
          <div className="p-1 bg-slate-950/60 backdrop-blur-xl border border-white/5 rounded-xl flex items-center justify-between gap-1 shadow-inner">
            
            {/* Match Setup tab */}
            <button
              onClick={() => setActiveTab('settings')}
              className={`py-2 px-3 rounded-lg transition-all flex-1 flex items-center justify-center gap-1.5 text-xs font-bold ${
                activeTab === 'settings' 
                  ? 'bg-white/[0.06] border border-white/10 shadow text-pink-400' 
                  : 'text-zinc-500 hover:text-pink-400 hover:bg-white/[0.02]'
              }`}
              title="Match Setup"
            >
              <Sliders className="w-4 h-4" />
              <span className="hidden sm:inline text-[9px] uppercase tracking-wider">Setup</span>
            </button>

            {/* Campaign tab */}
            <button
              onClick={() => setActiveTab('campaign')}
              className={`py-2 px-3 rounded-lg transition-all flex-1 flex items-center justify-center gap-1.5 text-xs font-bold ${
                activeTab === 'campaign' 
                  ? 'bg-white/[0.06] border border-white/10 shadow text-purple-400' 
                  : 'text-zinc-500 hover:text-purple-400 hover:bg-white/[0.02]'
              }`}
              title="Campaign Mode"
            >
              <Trophy className="w-4 h-4" />
              <span className="hidden sm:inline text-[9px] uppercase tracking-wider">Campaign</span>
            </button>

            {/* Achievements tab */}
            <button
              onClick={() => setActiveTab('achievements')}
              className={`py-2 px-3 rounded-lg transition-all flex-1 flex items-center justify-center gap-1.5 text-xs font-bold ${
                activeTab === 'achievements' 
                  ? 'bg-white/[0.06] border border-white/10 shadow text-amber-400' 
                  : 'text-zinc-500 hover:text-amber-400 hover:bg-white/[0.02]'
              }`}
              title="Achievements"
            >
              <Award className="w-4 h-4" />
              <span className="hidden sm:inline text-[9px] uppercase tracking-wider">Trophy</span>
            </button>

            {/* Unit Codex / Guide tab */}
            <button
              onClick={() => setActiveTab('codex')}
              className={`py-2 px-3 rounded-lg transition-all flex-1 flex items-center justify-center gap-1.5 text-xs font-bold ${
                activeTab === 'codex' 
                  ? 'bg-white/[0.06] border border-white/10 shadow text-cyan-400' 
                  : 'text-zinc-500 hover:text-cyan-400 hover:bg-white/[0.02]'
              }`}
              title="Guide"
            >
              <Compass className="w-4 h-4" />
              <span className="hidden sm:inline text-[9px] uppercase tracking-wider">Guide</span>
            </button>
          </div>

          {/* ACTIVE CONTENT WORKSPACE - No scrollbar */}
          <div className="flex-1 overflow-y-auto pr-0 scrollbar-none min-h-[220px]">
            <AnimatePresence mode="wait">
              
              {/* TAB 1: MATCH PREPARATION / SETUP */}
              {activeTab === 'settings' && (
                <motion.div
                  key="settings"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.12 }}
                  className="space-y-4 text-left"
                >
                  <div className="p-3.5 rounded-xl bg-white/[0.02] border border-white/5 space-y-4 shadow-xl">
                    
                    {/* Seed input controls */}
                    <div className="grid grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <span className="text-[8px] font-mono uppercase text-zinc-500 font-bold">Battlefield Seed</span>
                        <input 
                          type="number"
                          value={mapSeed}
                          onChange={(e) => onSeedChange(Math.max(1, parseInt(e.target.value) || 1))}
                          className="w-full bg-slate-950/60 border border-white/10 rounded-lg px-2.5 py-1.5 text-xs font-mono font-bold text-white focus:outline-none focus:border-pink-500/50"
                        />
                      </div>
                      <div className="flex items-end">
                        <button
                          onClick={randomizeSeed}
                          className="w-full py-1.5 bg-white/[0.04] hover:bg-white/[0.08] active:scale-95 text-white font-bold rounded-lg text-xs border border-white/10 flex items-center justify-center gap-1.5 transition-all"
                        >
                          <Shuffle className="w-3.5 h-3.5 text-zinc-400" />
                          <span>Shuffle</span>
                        </button>
                      </div>
                    </div>

                    {/* Integrated Map Preview */}
                    <MapPreview seed={mapSeed} />

                    {/* Gold recruit allowance selection */}
                    <div className="space-y-1.5 pt-1 border-t border-white/5">
                      <div className="flex justify-between items-center text-[8px] font-mono text-zinc-400">
                        <span>RECRUIT ALLOTMENT FEE</span>
                        <span className="text-amber-400 font-bold">{startingGold} GOLD</span>
                      </div>
                      <div className="flex gap-1.5">
                        {[100, 200, 300, 500].map((goldOption) => (
                          <button
                            key={`gold-${goldOption}`}
                            onClick={() => onGoldChange(goldOption)}
                            className={`flex-1 py-1.5 rounded-lg text-[10px] font-mono font-black border transition-all ${
                              startingGold === goldOption
                                ? 'bg-amber-400/10 border-amber-400/50 text-amber-300 shadow'
                                : 'bg-slate-950/40 border-white/5 text-zinc-500 hover:text-zinc-300 hover:bg-white/[0.02]'
                            }`}
                          >
                            {goldOption}G
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Empty block for spacing */}
                    <div className="space-y-1.5 pt-2 border-t border-white/5">
                    </div>

                    {/* Quick weather & grid overlays */}
                    <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-white/5 text-[9px] font-mono text-zinc-300">
                      <label className="flex items-center justify-between p-2 bg-slate-950/40 border border-white/5 rounded-lg cursor-pointer hover:bg-white/[0.02]">
                        <span>Mist Weather</span>
                        <input 
                          type="checkbox" 
                          checked={weatherEffect} 
                          onChange={(e) => onToggleWeather(e.target.checked)}
                          className="accent-pink-500 rounded"
                        />
                      </label>
                      <label className="flex items-center justify-between p-2 bg-slate-950/40 border border-white/5 rounded-lg cursor-pointer hover:bg-white/[0.02]">
                        <span>Visual Grid</span>
                        <input 
                          type="checkbox" 
                          checked={showGrid} 
                          onChange={(e) => onToggleGrid(e.target.checked)}
                          className="accent-purple-500 rounded"
                        />
                      </label>
                    </div>

                  </div>

                  {/* Deploy Action */}
                  <button
                    onClick={onEnterValley}
                    className="w-full py-3.5 rounded-xl bg-gradient-to-r from-pink-500 via-purple-600 to-indigo-600 hover:from-pink-400 hover:to-indigo-500 text-white font-black text-xs tracking-widest uppercase cursor-pointer flex items-center justify-center gap-2 transition-all active:scale-[0.98] shadow-lg shadow-purple-500/15 border border-white/15"
                  >
                    <Play className="w-3.5 h-3.5 fill-current text-white" />
                    <span>ENTER TO PREPARE BATTLE</span>
                  </button>
                </motion.div>
              )}

              {/* TAB 2: CAMPAIGN MODE (TROPHY TAB) */}
              {activeTab === 'campaign' && (() => {
                const selectedStage = CAMPAIGN_STAGES.find(s => s.id === selectedCampaignId) || CAMPAIGN_STAGES[0];
                return (
                  <motion.div
                    key="campaign"
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -8 }}
                    transition={{ duration: 0.12 }}
                    className="space-y-3 text-left"
                  >
                    <div className="space-y-2 max-h-[180px] overflow-y-auto pr-1 scrollbar-none">
                      {CAMPAIGN_STAGES.map((stage) => (
                        <button
                          key={stage.id}
                          onClick={() => selectCampaignStage(stage)}
                          className={`w-full p-3 rounded-xl border text-left transition-all flex justify-between items-center ${
                            selectedCampaignId === stage.id 
                              ? 'bg-purple-950/20 border-purple-500/50 shadow shadow-purple-500/10' 
                              : 'bg-white/[0.01] border-white/5 hover:bg-white/[0.03]'
                          }`}
                        >
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="text-[8px] px-1.5 py-0.5 bg-purple-500/10 text-purple-400 font-bold rounded-md font-mono border border-purple-500/20">STAGE {stage.id}</span>
                              <h4 className="text-xs font-black text-white">{stage.name}</h4>
                            </div>
                            <p className="text-[9px] text-zinc-400 leading-normal max-w-sm">{stage.description}</p>
                          </div>
                          <div className="text-right shrink-0 pl-2 font-mono text-[9px] space-y-0.5">
                            <div className="text-amber-400 font-black">{stage.gold}G</div>
                            <div className="text-zinc-500 text-[8px]">Seed {stage.seed}</div>
                          </div>
                        </button>
                      ))}
                    </div>

                    {/* Integrated Map Preview for Selected Stage */}
                    <MapPreview seed={selectedStage.seed} />

                    <button
                      onClick={onEnterValley}
                      className="w-full py-3.5 rounded-xl bg-gradient-to-r from-purple-600 via-indigo-600 to-blue-600 hover:from-purple-500 hover:to-blue-500 text-white font-black text-xs tracking-widest uppercase cursor-pointer flex items-center justify-center gap-2 transition-all active:scale-[0.98] border border-white/10"
                    >
                      <Trophy className="w-3.5 h-3.5 text-white" />
                      <span>LAUNCH SELECTED CAMPAIGN</span>
                    </button>
                  </motion.div>
                );
              })()}

              {/* TAB 3: TRIUMPH / ACHIEVEMENTS */}
              {activeTab === 'achievements' && (
                <motion.div
                  key="achievements"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.12 }}
                  className="space-y-2.5 text-left font-mono text-[9px]"
                >
                  <div className="flex items-center justify-between border-b border-white/5 pb-1 text-zinc-400">
                    <span>OP BATTLE HONORS</span>
                    <span className="text-amber-400 font-bold">100% SECURE</span>
                  </div>
                  <div className="space-y-2 max-h-[220px] overflow-y-auto pr-1 scrollbar-none">
                    <div className="flex justify-between items-start bg-slate-950/40 p-2.5 rounded-lg border border-white/5 gap-2">
                      <div>
                        <span className="font-bold text-white block">🏆 FIRST BLOOD</span>
                        <span className="text-zinc-500 text-[8px] leading-normal block mt-0.5">Successfully command a battle and destroy the enemy vanguard.</span>
                      </div>
                      <span className="text-amber-400 shrink-0 font-bold">COMPLETED</span>
                    </div>
                    <div className="flex justify-between items-start bg-slate-950/40 p-2.5 rounded-lg border border-white/5 gap-2">
                      <div>
                        <span className="font-bold text-white block">🛡️ IMMORTAL DIVISION</span>
                        <span className="text-zinc-500 text-[8px] leading-normal block mt-0.5">Deploy an army configuration and win without losing any rifle squads.</span>
                      </div>
                      <span className="text-purple-400 shrink-0 font-bold">LOCKED</span>
                    </div>
                    <div className="flex justify-between items-start bg-slate-950/40 p-2.5 rounded-lg border border-white/5 gap-2">
                      <div>
                        <span className="font-bold text-white block">🏹 LONG SHOT WIN</span>
                        <span className="text-zinc-500 text-[8px] leading-normal block mt-0.5">Defeat an assault wave using MG teams dug in securely behind the river bank.</span>
                      </div>
                      <span className="text-zinc-500 shrink-0">0 / 1</span>
                    </div>
                  </div>
                </motion.div>
              )}

              {/* TAB 4: STRATEGIST GUIDE / UNIT CODEX */}
              {activeTab === 'codex' && (
                <motion.div
                  key="codex"
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -8 }}
                  transition={{ duration: 0.12 }}
                  className="space-y-3.5 text-left"
                >
                  {/* Combat dynamic rule summary */}
                  <div className="p-3 bg-cyan-950/10 border border-cyan-500/20 rounded-xl text-[9.5px] text-zinc-300 leading-normal">
                    💡 <span className="font-extrabold text-cyan-300 font-mono">BATTLE LOOP:</span> 
                    <p className="mt-1">
                      <strong className="text-blue-400">Riflemen</strong> hold the line and absorb fire. 
                      <strong className="text-cyan-400"> MG teams</strong> shred advancing waves in bursts. 
                      <strong className="text-pink-400"> Assault troopers</strong> rush and clear MG nests up close.
                    </p>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { name: 'RIFLEMAN', class: 'rifleman', clr: 'bg-blue-500', stats: BASE_STATS.rifleman },
                      { name: 'ASSAULT', class: 'assault_trooper', clr: 'bg-pink-500', stats: BASE_STATS.assault_trooper },
                      { name: 'MG GUNNER', class: 'mg_gunner', clr: 'bg-cyan-400', stats: BASE_STATS.mg_gunner }
                    ].map((unit) => (
                      <div key={unit.class} className="p-2.5 bg-white/[0.02] border border-white/5 rounded-lg space-y-1.5">
                        <div className="flex items-center gap-1.5">
                          <div className={`w-2.5 h-2.5 rounded-full ${unit.clr}`} />
                          <span className="text-[9px] font-black text-white">{unit.name}</span>
                        </div>
                        <div className="text-[8px] font-mono text-zinc-400 space-y-0.5">
                          <div className="flex justify-between"><span>Fee:</span><span className="text-amber-400 font-bold">{UNIT_COSTS[unit.class as UnitClass]}G</span></div>
                          <div className="flex justify-between"><span>HP:</span><span className="text-white font-bold">{unit.stats.hp}</span></div>
                          <div className="flex justify-between"><span>ATK:</span><span className="text-rose-400 font-bold">{unit.stats.attack}</span></div>
                          <div className="flex justify-between"><span>ARM:</span><span className="text-cyan-400 font-bold">{unit.stats.armor}</span></div>
                        </div>
                      </div>
                    ))}
                  </div>
                </motion.div>
              )}

            </AnimatePresence>
          </div>

          {/* LOWER WATERMARK BRAND FOOTER */}
          <div className="pt-2 border-t border-white/5 flex items-center justify-between text-[8px] font-mono text-zinc-500 shrink-0">
            <span>Eyes of Heroes // v2.1.0</span>
            <span>SECURE BATTLE ENGAGEMENT SYSTEM</span>
          </div>

        </div>
      </div>
    </AnimatePresence>
  );
}

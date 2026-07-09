import React from 'react';
import type { Phase } from '../types';

interface EnemyInfo {
  pool: number;
  field: number;
  limit: number;
}

interface TopHudProps {
  phase: Phase;
  mapSeed: number;
  playerFrontSector: number;
  sectorCount: number;
  prepareLeft: number;
  enemyInfo: EnemyInfo;
  enemyManpowerMax: number;
  gold: number;
  playerCount: number;
  zoomPercent: number;
  gameSpeed: number;
  onGameSpeedChange: (speed: number) => void;
  onMenu: () => void;
}

/** Top status bar — menu button, sector/prepare-timer readout, enemy manpower
 * bar (battle only), and the gold/unit-count/zoom/speed cluster. */
export const TopHud: React.FC<TopHudProps> = ({
  phase, mapSeed, playerFrontSector, sectorCount, prepareLeft, enemyInfo, enemyManpowerMax,
  gold, playerCount, zoomPercent, gameSpeed, onGameSpeedChange, onMenu,
}) => {
  return (
    <div className="absolute top-0 inset-x-0 z-40 flex items-center justify-between gap-2 px-2 sm:px-4 py-2 bg-gradient-to-b from-black/55 to-transparent pointer-events-none">
      <div className="flex items-center gap-2 pointer-events-auto min-w-0">
        <button type="button" onClick={onMenu}
          className="px-3 py-2 sm:px-2.5 sm:py-1.5 rounded-lg bg-slate-950/70 border border-white/10 text-[10px] font-black uppercase hover:bg-white/10">
          Menu
        </button>
        <div className="font-mono text-[9px] sm:text-[10px] text-emerald-200 truncate">
          #{mapSeed} · SECTOR {playerFrontSector}/{sectorCount}
        </div>
      </div>

      {phase === 'battle' && (
        <div className="hidden md:flex flex-col items-center gap-0.5 pointer-events-none min-w-[180px]">
          <div className="text-[9px] font-mono text-rose-200 uppercase tracking-wider">
            {prepareLeft > 0
              ? `Prepare ${prepareLeft}s — fortify now`
              : `Enemy manpower ${enemyInfo.pool} · field ${enemyInfo.field}/${enemyInfo.limit}`}
          </div>
          <div className="w-44 h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/10">
            <div className="h-full bg-rose-500 transition-all duration-300"
              style={{ width: `${Math.max(0, (enemyInfo.pool / enemyManpowerMax) * 100)}%` }} />
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 font-mono text-[10px] pointer-events-auto shrink-0">
        <span className="text-amber-300 font-black">{gold}G</span>
        <span className="text-blue-300">{playerCount}</span>
        <span className="text-rose-300">{enemyInfo.field}</span>
        <span className="text-zinc-400 hidden sm:inline">ZOOM {zoomPercent}%</span>
        <select value={gameSpeed} onChange={e => onGameSpeedChange(Number(e.target.value))}
          className="bg-slate-950/80 border border-white/10 rounded px-1.5 py-1 text-white text-[10px]">
          <option value={0.5}>0.5x</option>
          <option value={1}>1x</option>
          <option value={2}>2x</option>
          <option value={3}>3x</option>
        </select>
      </div>
    </div>
  );
};

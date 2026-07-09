import type { SquadType } from '../types';

interface SquadCardProps {
  type: SquadType;
  label: string;
  cost: number;
  buildTime: number;
  affordable: boolean;
  onClick: () => void;
}

const TANK_ICON = (fill: string, size: number) => (
  <div className="relative flex items-center justify-center" style={{ width: size, height: size * 0.6 }}>
    <div className="absolute inset-x-0 top-0 h-1/3 rounded-sm" style={{ background: fill, opacity: 0.5 }} />
    <div className="absolute inset-x-0 bottom-0 h-1/3 rounded-sm" style={{ background: fill, opacity: 0.5 }} />
    <div className="rounded-sm" style={{ width: size * 0.7, height: size * 0.42, background: fill }} />
    <div
      className="absolute rounded-full border"
      style={{ width: size * 0.4, height: size * 0.4, background: fill, borderColor: 'rgba(0,0,0,0.3)' }}
    />
    <div className="absolute h-0.5" style={{ width: size * 0.55, right: '8%', background: fill }} />
  </div>
);

function SquadIcon({ type }: { type: SquadType }) {
  switch (type) {
    case 'rifle':
      return <div className="w-5 h-5 bg-blue-500 rounded-full border border-blue-400" />;
    case 'mg':
      return <div className="w-6 h-4 bg-blue-500 rounded-sm border border-blue-400" />;
    case 'assault':
      return <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-b-[16px] border-l-transparent border-r-transparent border-b-blue-500" />;
    case 'at':
      return (
        <div className="flex items-center gap-0.5">
          <div className="w-2 h-2 rounded-full bg-blue-500" />
          <div className="w-4 h-1 bg-blue-400 rounded-sm" />
        </div>
      );
    case 'tank':
      return TANK_ICON('#3b82f6', 26);
    case 'medium_tank':
      return TANK_ICON('#2563eb', 30);
    case 'heavy_tank':
      return TANK_ICON('#1d4ed8', 34);
    case 'engineer':
      return (
        <div className="w-5 h-5 bg-blue-500 rounded-full border border-blue-400 flex items-center justify-center">
          <div className="w-2 h-2 bg-amber-400" />
        </div>
      );
    case 'medic':
      return (
        <div className="w-5 h-5 bg-slate-100 rounded-full border border-slate-300 flex items-center justify-center">
          <div className="text-[10px] font-black text-red-600 leading-none">+</div>
        </div>
      );
  }
}

/** Compact icon card for the Units shop row — replaces the old wide text
 * buttons so a 9-entry roster (light/medium/heavy tank included) fits a
 * clean, horizontally scrollable strip instead of a wall of text. */
export function SquadCard({ type, label, cost, buildTime, affordable, onClick }: SquadCardProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!affordable}
      className={`flex flex-col items-center gap-0.5 shrink-0 cursor-pointer select-none transition-transform duration-150 ${
        affordable ? 'hover:scale-105 active:scale-95' : 'opacity-40 cursor-not-allowed'
      }`}
    >
      <div
        className={`w-11 h-11 sm:w-12 sm:h-12 flex items-center justify-center transition-all duration-200 rounded-lg relative border ${
          affordable
            ? 'bg-[#15241b] border-emerald-950/40 hover:border-emerald-600/50'
            : 'bg-slate-950/40 border-white/5'
        }`}
      >
        <SquadIcon type={type} />
        <span className="absolute -bottom-1 bg-amber-950 border border-amber-600/40 text-[8px] font-black font-mono text-amber-400 px-0.5 rounded shadow leading-none whitespace-nowrap">
          {cost}G · {buildTime}s
        </span>
      </div>
      <div className="text-[7px] font-black tracking-tight text-zinc-400 whitespace-nowrap">
        {label}
      </div>
    </button>
  );
}

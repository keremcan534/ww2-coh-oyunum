import type { UnitClass } from '../types';

interface ShopCardProps {
  type: UnitClass;
  cost: number;
  selected: boolean;
  onClick: () => void;
}

export function ShopCard({ type, cost, selected, onClick }: ShopCardProps) {
  const getLabel = () => {
    switch (type) {
      case 'rifleman': return 'RIFLEMAN';
      case 'assault_trooper': return 'ASSAULT';
      case 'mg_gunner': return 'MG GUNNER';
      case 'engineer': return 'ENGINEER';
      case 'medic': return 'MEDIC';
      case 'medical_tent': return 'MED TENT';
      case 'bunker': return 'BUNKER';
      case 'field_gun': return 'FIELD GUN';
      case 'barbed_wire': return 'WIRE';
      case 'tank_trap': return 'TRAP';
      case 'mine_2x2': return 'MINE 2x2';
      case 'mine_single': return 'MINE';
      case 'sandbag': return 'SANDBAG';
      case 'trench': return 'TRENCH';
      case 'foxhole': return 'FOXHOLE';
    }
  };

  const renderIcon = () => {
    switch (type) {
      case 'rifleman': return <div className="w-5 h-5 bg-blue-500 rounded-full border border-blue-400" />;
      case 'assault_trooper': return <div className="w-0 h-0 border-l-[8px] border-r-[8px] border-b-[16px] border-l-transparent border-r-transparent border-b-blue-500" />;
      case 'mg_gunner': return <div className="w-5 h-5 bg-blue-500 rounded-sm border border-blue-400" />;
      case 'engineer': return <div className="w-5 h-5 bg-blue-500 rounded-full border border-blue-400 flex items-center justify-center"><div className="w-2 h-2 bg-amber-400" /></div>;
      case 'medic': return <div className="w-5 h-5 bg-slate-100 rounded-full border border-slate-300 flex items-center justify-center"><div className="text-[10px] font-black text-red-600 leading-none">+</div></div>;
      case 'medical_tent': return <div className="w-6 h-5 bg-stone-400 border border-stone-600 flex items-center justify-center" style={{ clipPath: 'polygon(50% 0, 100% 100%, 0 100%)' }}><div className="text-[8px] font-black text-red-600 leading-none mt-1.5">+</div></div>;
      case 'bunker': return <div className="w-6 h-6 bg-gradient-to-br from-slate-600 to-slate-800 rounded-sm border border-slate-500" />;
      case 'field_gun': return (
        <div className="flex items-center gap-0.5">
          <div className="w-3 h-3 rounded-full bg-slate-600 border border-slate-500" />
          <div className="w-5 h-1.5 bg-slate-700 rounded-sm" />
        </div>
      );
      case 'barbed_wire': return <div className="w-6 h-1.5 bg-slate-500" />;
      case 'tank_trap': return <div className="text-[16px] text-slate-400">X</div>;
      case 'mine_2x2': return <div className="w-6 h-6 border border-red-500 border-dashed rounded-sm flex items-center justify-center"><div className="w-4 h-4 bg-red-600 rounded-full" /></div>;
      case 'mine_single': return <div className="w-4 h-4 bg-red-600 rounded-full" />;
      case 'sandbag': return <div className="w-6 h-4 bg-amber-700 rounded-sm border border-amber-900" />;
      case 'trench': return <div className="w-7 h-3 bg-stone-700 rounded-full border border-stone-900" />;
      case 'foxhole': return <div className="w-5 h-5 rounded-full border-2 border-dashed border-stone-500 bg-stone-800/80" />;
    }
  };

  return (
    <div
      className={`flex flex-col items-center gap-0.5 cursor-pointer select-none transition-transform duration-150 ${selected ? 'scale-110' : 'hover:scale-105'}`}
      onClick={onClick}
    >
      <div
        className={`w-10 h-10 sm:w-12 sm:h-12 flex items-center justify-center transition-all duration-200 rounded-lg relative ${
          selected
            ? 'bg-emerald-500/30 border-2 border-emerald-300 shadow-[0_0_12px_rgba(52,211,153,0.45)]'
            : 'bg-[#15241b] border border-emerald-950/40 hover:border-emerald-600/50'
        }`}
      >
        {renderIcon()}
        <span className="absolute -bottom-1 bg-amber-950 border border-amber-600/40 text-[8px] font-black font-mono text-amber-400 px-0.5 rounded shadow leading-none">
          {cost}G
        </span>
      </div>
      <div className={`text-[7px] font-black tracking-tight ${selected ? 'text-emerald-300' : 'text-zinc-500'}`}>
        {getLabel()}
      </div>
    </div>
  );
}

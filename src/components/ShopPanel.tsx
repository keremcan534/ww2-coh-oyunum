import type { ShopCategory, UnitClass, SquadType, ProductionItem } from '../types';
import { UNIT_COSTS, SQUAD_DEFS } from '../constants';
import { ShopCard } from './ShopCard';
import { SquadCard } from './SquadCard';

export const SHOP_CATALOG: Record<Exclude<ShopCategory, 'units'>, UnitClass[]> = {
  buildings: ['bunker', 'field_gun'],
  defensive: ['sandbag', 'trench', 'foxhole', 'barbed_wire', 'tank_trap', 'mine_single', 'mine_2x2'],
};

const CATEGORY_LABELS: Record<ShopCategory, string> = {
  units: 'Units',
  buildings: 'Buildings',
  defensive: 'Defensive',
};

const SQUAD_ORDER: SquadType[] = ['rifle', 'mg', 'assault', 'at', 'tank', 'medium_tank', 'heavy_tank', 'engineer', 'medic'];

const SQUAD_SHORT_LABEL: Record<SquadType, string> = {
  rifle: 'RIFLE',
  mg: 'MG',
  assault: 'ASSAULT',
  at: 'AT',
  tank: 'LIGHT TK',
  medium_tank: 'MED TK',
  heavy_tank: 'HVY TK',
  engineer: 'ENGINEER',
  medic: 'MEDIC',
};

interface ShopPanelProps {
  openCategory: ShopCategory | null;
  selectedShop: UnitClass | null;
  gold: number;
  queue: ProductionItem[];
  onCategoryClick: (cat: ShopCategory) => void;
  onItemClick: (type: UnitClass) => void;
  onQueueSquad: (type: SquadType) => void;
}

export function ShopPanel({ openCategory, selectedShop, gold, queue, onCategoryClick, onItemClick, onQueueSquad }: ShopPanelProps) {
  const building = queue[0];

  return (
    <div className="flex flex-col gap-2 w-full">
      {queue.length > 0 && building && (
        <div className="flex items-center gap-2 justify-center">
          <div className="flex items-center gap-2 bg-slate-950/70 border border-emerald-800/50 rounded-lg px-3 py-1.5 min-w-[220px]">
            <span className="text-[9px] font-black text-emerald-300 uppercase tracking-wider whitespace-nowrap">
              {SQUAD_DEFS[building.squadType].label}
            </span>
            <div className="flex-1 h-1.5 bg-black/60 rounded-full overflow-hidden border border-white/10">
              <div
                className="h-full bg-emerald-400 transition-all duration-200"
                style={{ width: `${Math.max(2, (1 - building.remaining / building.total) * 100)}%` }}
              />
            </div>
            <span className="text-[9px] font-mono text-zinc-400">{Math.ceil(building.remaining)}s</span>
          </div>
          {queue.slice(1).map((item, i) => (
            <div key={i} className="text-[8px] font-black text-zinc-500 bg-slate-950/60 border border-white/10 rounded px-1.5 py-1 uppercase">
              {SQUAD_DEFS[item.squadType].label.split(' ')[0]}
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2 justify-center">
        {(Object.keys(CATEGORY_LABELS) as ShopCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => onCategoryClick(cat)}
            className={`px-3 sm:px-4 py-2 rounded-xl text-[10px] sm:text-xs font-black uppercase tracking-wider transition-all ${
              openCategory === cat
                ? 'bg-emerald-500/25 border border-emerald-400 text-emerald-200 shadow-[0_0_12px_rgba(52,211,153,0.2)]'
                : 'bg-slate-950/60 border border-white/10 text-zinc-400 hover:text-white hover:border-white/20'
            }`}
          >
            {CATEGORY_LABELS[cat]}
          </button>
        ))}
      </div>

      {openCategory === 'units' && (
        <div className="flex items-center gap-2.5 overflow-x-auto pb-1 px-1 scrollbar-none snap-x snap-mandatory justify-start sm:justify-center animate-in fade-in duration-150">
          {SQUAD_ORDER.map((type) => {
            const def = SQUAD_DEFS[type];
            return (
              <div key={type} className="snap-start">
                <SquadCard
                  type={type}
                  label={SQUAD_SHORT_LABEL[type]}
                  cost={def.cost}
                  buildTime={def.buildTime}
                  affordable={gold >= def.cost}
                  onClick={() => onQueueSquad(type)}
                />
              </div>
            );
          })}
        </div>
      )}

      {(openCategory === 'buildings' || openCategory === 'defensive') && (
        <div className="flex items-center gap-2 overflow-x-auto pb-1 scrollbar-none justify-start sm:justify-center animate-in fade-in duration-150">
          {SHOP_CATALOG[openCategory].map((type) => (
            <ShopCard
              key={type}
              type={type}
              cost={UNIT_COSTS[type]}
              selected={selectedShop === type}
              onClick={() => onItemClick(type)}
            />
          ))}
        </div>
      )}

      {!openCategory && (
        <div className="text-center text-[9px] font-mono text-zinc-500 uppercase tracking-widest py-1">
          Hold & drag to pan · pinch/scroll to zoom · tap to select squad
        </div>
      )}
    </div>
  );
}

import React from 'react';
import type { Perk } from '../perks';

interface PerkModalProps {
  perks: Perk[];
  lostSector: number;
  onChoose: (perk: Perk) => void;
}

/** Roguelite reward screen shown after a sector falls — freezes the battle
 * behind it (see perkPendingRef in App.tsx) until the player picks one. */
export const PerkModal: React.FC<PerkModalProps> = ({ perks, lostSector, onChoose }) => {
  return (
    <div className="absolute inset-0 z-[60] flex items-center justify-center bg-black/75 backdrop-blur-sm p-4">
      <div className="w-full max-w-xl rounded-2xl border border-amber-400/30 bg-slate-950/90 p-5 shadow-2xl">
        <div className="text-center mb-1 text-[11px] font-mono uppercase tracking-[0.3em] text-rose-300">
          Sector {lostSector} lost
        </div>
        <div className="text-center mb-4 text-lg font-black uppercase text-amber-200">
          Call in reinforcements
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {perks.map(perk => (
            <button
              key={perk.id}
              type="button"
              onClick={() => onChoose(perk)}
              className="flex flex-col items-center gap-2 rounded-xl border border-white/10 bg-white/5 p-4 text-center hover:border-amber-400/60 hover:bg-amber-400/10 transition-colors"
            >
              <div className="text-4xl">{perk.icon}</div>
              <div className="text-sm font-black uppercase text-white">{perk.label}</div>
              <div className="text-[11px] leading-snug text-zinc-300">{perk.desc}</div>
            </button>
          ))}
        </div>
        <div className="mt-3 text-center text-[10px] font-mono text-zinc-500">
          Pick one — the battle is paused
        </div>
      </div>
    </div>
  );
};

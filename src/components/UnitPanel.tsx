import React from 'react';

interface UnitPanelProps {
  selectedCount: number;
  phase: string;
  onRetreatToLine: () => void;
  onRetreatToTent: () => void;
}

/** Selection actions — retreat to the defend line (default) or full tent withdrawal. */
export const UnitPanel: React.FC<UnitPanelProps> = ({
  selectedCount,
  phase,
  onRetreatToLine,
  onRetreatToTent,
}) => {
  if (phase !== 'battle' || selectedCount <= 0) return null;

  return (
    <div className="absolute bottom-28 left-1/2 -translate-x-1/2 z-50 flex gap-2 pointer-events-auto">
      <button
        type="button"
        onClick={onRetreatToLine}
        className="px-3 py-2 rounded-md bg-sky-800/90 border border-sky-400/50 text-sky-50 text-xs font-semibold tracking-wide shadow-lg hover:bg-sky-700"
      >
        Fall back to line ({selectedCount})
      </button>
      <button
        type="button"
        onClick={onRetreatToTent}
        className="px-3 py-2 rounded-md bg-amber-900/90 border border-amber-500/40 text-amber-50 text-xs font-semibold tracking-wide shadow-lg hover:bg-amber-800"
      >
        Withdraw to tent
      </button>
    </div>
  );
};

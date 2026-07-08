import React from 'react';
import type { Unit } from '../types';

interface Props {
  unit: Unit;
  isSelected?: boolean;
  onClick?: () => void;
}

export const UnitShape: React.FC<Props> = ({ unit, isSelected, onClick }) => {
  const isPlayer = unit.team === 'player';
  const fillColor = isPlayer ? '#3b82f6' : '#ef4444';
  const strokeColor = isSelected ? '#ffffff' : isPlayer ? '#1d4ed8' : '#b91c1c';
  const strokeWidth = isSelected ? 3 : 2;

  // Enemies arrive from the west: players face left (180), enemies face east (0).
  let faceAngle = isPlayer ? 180 : 0;
  if (unit.isShooting && unit.shootTarget) {
    faceAngle = (Math.atan2(unit.shootTarget.y - unit.y, unit.shootTarget.x - unit.x) * 180) / Math.PI;
  } else if (unit.moveTarget) {
    faceAngle = (Math.atan2(unit.moveTarget.y - unit.y, unit.moveTarget.x - unit.x) * 180) / Math.PI;
  }

  const renderShape = () => {
    switch (unit.unitClass) {
      case 'swordsman':
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            <circle cx="12" cy="12" r="7" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} />
            <line x1="12" y1="12" x2="23" y2="12" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="15" cy="12" r="1.8" fill="#0f172a" />
          </g>
        );
      case 'archer':
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            <rect x="5" y="5" width="14" height="14" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} rx="3" />
            <line x1="12" y1="12" x2="28" y2="12" stroke="#0f172a" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="24" y1="10" x2="24" y2="14" stroke="#334155" strokeWidth="2" />
          </g>
        );
      case 'cavalry':
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            <polygon points="20,12 5,4 5,20" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
            <line x1="12" y1="12" x2="22" y2="12" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
          </g>
        );
      case 'engineer':
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            <circle cx="12" cy="12" r="7" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} />
            <rect x="8.5" y="8.5" width="7" height="7" rx="1" fill="#fbbf24" stroke="#92400e" strokeWidth="1" />
            <line x1="12" y1="12" x2="21" y2="12" stroke="#334155" strokeWidth="2" strokeLinecap="round" />
          </g>
        );
      case 'bunker':
        return (
          <g>
            <rect x="-4" y="-4" width="32" height="32" fill="#334155" stroke={strokeColor} strokeWidth={strokeWidth} rx="4" />
            <g transform={`rotate(${faceAngle} 12 12)`}>
              <line x1="12" y1="12" x2="32" y2="12" stroke="#020617" strokeWidth="4" strokeLinecap="round" />
              <circle cx="12" cy="12" r="8" fill="#0f172a" />
            </g>
          </g>
        );
      case 'barbed_wire':
        return (
          <g>
            <path d="M 2 12 Q 8 2 12 12 T 22 12" fill="none" stroke="#64748b" strokeWidth="2" />
            <path d="M 2 16 Q 8 6 12 16 T 22 16" fill="none" stroke="#94a3b8" strokeWidth="1.5" />
            <circle cx="6" cy="12" r="1.5" fill="#334155" />
            <circle cx="18" cy="12" r="1.5" fill="#334155" />
          </g>
        );
      case 'tank_trap':
        return (
          <g>
            <line x1="4" y1="4" x2="20" y2="20" stroke="#94a3b8" strokeWidth="4" />
            <line x1="20" y1="4" x2="4" y2="20" stroke="#94a3b8" strokeWidth="4" />
            <line x1="12" y1="0" x2="12" y2="24" stroke="#64748b" strokeWidth="4" />
          </g>
        );
      case 'mine_2x2':
        return (
          <g>
            <rect x="2" y="2" width="20" height="20" fill="transparent" stroke="#ef4444" strokeWidth="1" strokeDasharray="2 2" />
            <circle cx="7" cy="7" r="3" fill="#b91c1c" />
            <circle cx="17" cy="7" r="3" fill="#b91c1c" />
            <circle cx="7" cy="17" r="3" fill="#b91c1c" />
            <circle cx="17" cy="17" r="3" fill="#b91c1c" />
          </g>
        );
      case 'mine_single':
        return (
          <g>
            <circle cx="12" cy="12" r="5" fill="#b91c1c" stroke="#7f1d1d" strokeWidth="2" />
            <circle cx="12" cy="12" r="2" fill="#ef4444" />
          </g>
        );
      case 'sandbag':
        return (
          <g>
            <rect x="2" y="8" width="20" height="10" rx="2" fill="#92400e" stroke="#78350f" strokeWidth="1.5" />
            <rect x="4" y="6" width="16" height="4" rx="1" fill="#b45309" />
          </g>
        );
      case 'trench':
        return (
          <g>
            <ellipse cx="12" cy="14" rx="11" ry="5" fill="#44403c" stroke="#292524" strokeWidth="1.5" />
            <ellipse cx="12" cy="12" rx="8" ry="3" fill="#1c1917" />
          </g>
        );
      case 'foxhole':
        return (
          <g>
            <circle cx="12" cy="13" r="9" fill="#292524" stroke="#57534e" strokeWidth="1.5" strokeDasharray="3 2" />
            <circle cx="12" cy="13" r="5" fill="#1c1917" />
          </g>
        );
      default:
        return <circle cx="12" cy="12" r="9" fill={fillColor} />;
    }
  };

  return (
    <div
      onClick={(e) => {
        if (onClick) {
          e.stopPropagation();
          onClick();
        }
      }}
      className={`absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer pointer-events-auto transition-transform duration-150 ${isSelected ? 'scale-[1.18] z-20' : 'hover:scale-110 z-10'}`}
      style={{ left: unit.x, top: unit.y }}
    >
      <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 w-8 h-1 bg-black/50 rounded-full overflow-hidden border border-white/15">
        <div
          className={`h-full transition-all duration-100 ${isPlayer ? 'bg-blue-400' : 'bg-red-400'}`}
          style={{ width: `${Math.max(0, (unit.hp / unit.maxHp) * 100)}%` }}
        />
      </div>

      <svg width="24" height="24" viewBox="0 0 24 24" className="overflow-visible drop-shadow-md">
        {renderShape()}
      </svg>

      {unit.isShooting && (
        <div
          className="absolute w-6 h-6 z-30 pointer-events-none"
          style={{
            left: '12px',
            top: '12px',
            transform: `translate(-50%, -50%) rotate(${faceAngle}deg) translateX(${unit.unitClass === 'bunker' ? 22 : 16}px)`,
          }}
        >
          <div className="w-3 h-3 bg-yellow-300 rounded-full animate-ping opacity-80 drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]" />
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-white rounded-full" />
        </div>
      )}

    </div>
  );
};

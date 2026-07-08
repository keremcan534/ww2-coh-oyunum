cat << 'INNER_EOF' > src/components/UnitShape.tsx
import React from 'react';
import { Unit } from '../types';

interface Props {
  unit: Unit;
  isSelected?: boolean;
  onClick?: () => void;
}

export const UnitShape: React.FC<Props> = ({ unit, isSelected, onClick }) => {
  const isPlayer = unit.team === 'player';
  const fillColor = isPlayer ? '#3b82f6' : '#ef4444'; // blue-500, red-500
  const strokeColor = isSelected ? '#ffffff' : (isPlayer ? '#1d4ed8' : '#b91c1c');
  const strokeWidth = isSelected ? 3 : 2;

  // Calculate gun angle if shooting
  let faceAngle = isPlayer ? 180 : 0; // Default facing
  if (unit.isShooting && unit.shootTarget) {
    faceAngle = Math.atan2(unit.shootTarget.y - unit.y, unit.shootTarget.x - unit.x) * (180 / Math.PI);
  } else if (!isPlayer) {
    faceAngle = 0; // Enemies naturally face right (0) in this map if marching
  }

  // Render shapes based on class
  const renderShape = () => {
    switch (unit.unitClass) {
      case 'swordsman':
        // Circle (Soldier) with a rifle
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            {/* Body */}
            <circle cx="12" cy="12" r="7" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} />
            {/* Rifle */}
            <line x1="12" y1="17" x2="24" y2="17" stroke="#334155" strokeWidth="2.5" strokeLinecap="round" />
            <circle cx="15" cy="17" r="2" fill="#0f172a" />
          </g>
        );
      case 'archer':
        // Square (Machine Gunner)
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            {/* Body */}
            <rect x="5" y="5" width="14" height="14" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} rx="3" />
            {/* Heavy Machine Gun */}
            <line x1="12" y1="16" x2="28" y2="16" stroke="#0f172a" strokeWidth="3.5" strokeLinecap="round" />
            <line x1="24" y1="15" x2="24" y2="17" stroke="#334155" strokeWidth="2" />
          </g>
        );
      case 'cavalry':
        // Triangle (Assault/Shock troops)
        return (
          <g transform={`rotate(${faceAngle} 12 12)`}>
            {/* Body */}
            <polygon points="16,12 6,4 6,20" fill={fillColor} stroke={strokeColor} strokeWidth={strokeWidth} strokeLinejoin="round" />
            {/* SMG */}
            <line x1="10" y1="16" x2="20" y2="16" stroke="#1e293b" strokeWidth="2.5" strokeLinecap="round" />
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
      className={`absolute transform -translate-x-1/2 -translate-y-1/2 cursor-pointer pointer-events-auto transition-transform ${isSelected ? 'scale-110 z-20' : 'hover:scale-110 z-10'}`}
      style={{ left: unit.x, top: unit.y }}
    >
      {/* HP Bar */}
      <div className="absolute -top-4 left-1/2 transform -translate-x-1/2 w-8 h-1 bg-black/60 rounded-full overflow-hidden border border-white/10">
        <div 
          className={`h-full transition-all duration-100 ${isPlayer ? 'bg-blue-400' : 'bg-red-400'}`}
          style={{ width: `${Math.max(0, (unit.hp / unit.maxHp) * 100)}%` }} 
        />
      </div>
      
      {/* Geometric Shape */}
      <svg width="24" height="24" viewBox="0 0 24 24" className="overflow-visible drop-shadow-md">
        {renderShape()}
      </svg>

      {/* Shoot effect (Muzzle Flash) */}
      {unit.isShooting && (
        <div 
          className="absolute w-6 h-6 z-30 pointer-events-none" 
          style={{
            left: '12px', top: '12px',
            transform: `translate(-50%, -50%) rotate(${faceAngle}deg) translateX(18px) translateY(${unit.unitClass === 'bunker' ? '0' : '4px'})`
          }}
        >
          <div className="w-4 h-4 bg-yellow-400 rounded-full animate-ping opacity-70 drop-shadow-[0_0_8px_rgba(250,204,21,0.8)]" />
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-2 h-2 bg-white rounded-full shadow-[0_0_10px_white]" />
        </div>
      )}

      {/* Shooting Tracer Line */}
      {unit.isShooting && unit.shootTarget && (
        <svg className="absolute top-1/2 left-1/2 overflow-visible pointer-events-none" style={{ zIndex: -1 }}>
           <line 
              x1="0" y1="0" 
              x2={unit.shootTarget.x - unit.x} 
              y2={unit.shootTarget.y - unit.y} 
              stroke="#fef08a" strokeWidth="1" strokeDasharray="4 4" className="opacity-40"
            />
        </svg>
      )}
    </div>
  );
}
INNER_EOF

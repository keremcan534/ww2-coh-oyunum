import React from 'react';
import type { Unit } from '../types';

interface Props {
  unit: Unit;
  isSelected?: boolean;
  onClick?: () => void;
}

function teamPalette(isPlayer: boolean) {
  return isPlayer
    ? {
        uni: '#2563eb',
        uniDark: '#1d4ed8',
        uniLight: '#60a5fa',
        helmet: '#475569',
        helmetRim: '#334155',
        skin: '#d4a574',
        gear: '#1e293b',
        gearMid: '#334155',
        boot: '#292524',
      }
    : {
        uni: '#dc2626',
        uniDark: '#991b1b',
        uniLight: '#f87171',
        helmet: '#57534e',
        helmetRim: '#44403c',
        skin: '#c9956a',
        gear: '#1c1917',
        gearMid: '#292524',
        boot: '#1c1917',
      };
}

/** Shared top-down infantryman base — drawn facing +X, rotated at (14,14) */
function infantryShadow() {
  return <ellipse cx="14" cy="15.5" rx="6.5" ry="4" fill="rgba(0,0,0,0.22)" />;
}

function infantryBody(p: ReturnType<typeof teamPalette>, stroke: string, sw: number) {
  return (
    <>
      {infantryShadow()}
      <ellipse cx="13" cy="14.5" rx="5.2" ry="4.2" fill={p.uniDark} stroke={stroke} strokeWidth={sw * 0.6} />
      <ellipse cx="13.5" cy="14" rx="4.4" ry="3.4" fill={p.uni} />
      <circle cx="9.5" cy="13.5" r="3.2" fill={p.helmet} stroke={p.helmetRim} strokeWidth="0.8" />
      <ellipse cx="9.5" cy="12.2" rx="2.8" ry="1.6" fill={p.helmetRim} opacity="0.55" />
      <circle cx="8.8" cy="13.8" r="0.9" fill={p.skin} opacity="0.85" />
    </>
  );
}

export const UnitShape: React.FC<Props> = ({ unit, isSelected, onClick }) => {
  const isPlayer = unit.team === 'player';
  const p = teamPalette(isPlayer);
  const strokeColor = isSelected ? '#ffffff' : isPlayer ? '#93c5fd' : '#fca5a5';
  const strokeWidth = isSelected ? 2.2 : 1.2;

  const isTank = unit.unitClass === 'light_tank';
  const isInfantry = ['rifleman', 'mg_gunner', 'mg_assistant', 'assault_trooper', 'at_infantry', 'engineer', 'medic'].includes(unit.unitClass);
  const isGroundMg = unit.unitClass === 'deployed_mg';

  let faceAngle = isPlayer ? 180 : 0;
  let turretAngle = faceAngle;
  if (isTank) {
    const hullRad = unit.hullAngle ?? (isPlayer ? Math.PI : 0);
    faceAngle = (hullRad * 180) / Math.PI;
    if (unit.shootTarget) {
      turretAngle = (Math.atan2(unit.shootTarget.y - unit.y, unit.shootTarget.x - unit.x) * 180) / Math.PI;
    } else if (unit.moveTarget) {
      turretAngle = (Math.atan2(unit.moveTarget.y - unit.y, unit.moveTarget.x - unit.x) * 180) / Math.PI;
    } else {
      turretAngle = faceAngle;
    }
  } else if (unit.isShooting && unit.shootTarget) {
    faceAngle = (Math.atan2(unit.shootTarget.y - unit.y, unit.shootTarget.x - unit.x) * 180) / Math.PI;
  } else if (unit.moveTarget) {
    faceAngle = (Math.atan2(unit.moveTarget.y - unit.y, unit.moveTarget.x - unit.x) * 180) / Math.PI;
  }
  const svgSize = isTank ? 52 : isGroundMg ? 28 : isInfantry ? 30 : 24;
  const viewBox = isTank ? '0 0 52 52' : isGroundMg ? '0 0 28 28' : isInfantry ? '0 0 28 28' : '0 0 24 24';
  const pivot = isTank ? 26 : isInfantry || isGroundMg ? 14 : 12;
  const muzzleOffset = unit.unitClass === 'bunker' ? 22 : unit.unitClass === 'light_tank' ? 34 : unit.unitClass === 'mg_gunner' ? 19 : unit.unitClass === 'at_infantry' ? 20 : 17;

  const rot = (children: React.ReactNode) => (
    <g transform={`rotate(${faceAngle} ${pivot} ${pivot})`}>{children}</g>
  );

  const renderShape = () => {
    switch (unit.unitClass) {
      case 'rifleman':
        return rot(
          <>
            {infantryBody(p, strokeColor, strokeWidth)}
            <rect x="11.5" y="13.2" width="9.5" height="2.2" rx="0.6" fill={p.gearMid} />
            <line x1="11" y1="14.3" x2="22.5" y2="13.5" stroke={p.gear} strokeWidth="2.2" strokeLinecap="round" />
            <line x1="20.5" y1="13.5" x2="23" y2="13.3" stroke={p.gearMid} strokeWidth="1.4" strokeLinecap="round" />
            <rect x="10.8" y="13.8" width="2.2" height="1.2" rx="0.3" fill={p.gear} />
          </>,
        );

      case 'mg_gunner':
        return rot(
          <>
            <ellipse cx="14" cy="16" rx="7" ry="4.5" fill="rgba(0,0,0,0.2)" />
            <ellipse cx="13" cy="15" rx="5.5" ry="3.8" fill={p.uniDark} stroke={strokeColor} strokeWidth={strokeWidth * 0.6} />
            <ellipse cx="13.5" cy="14.5" rx="4.5" ry="3" fill={p.uni} />
            <circle cx="10" cy="14" r="3" fill={p.helmet} stroke={p.helmetRim} strokeWidth="0.8" />
            <rect x="12" y="13.5" width="12" height="3.5" rx="0.8" fill={p.gear} stroke={p.gearMid} strokeWidth="0.6" />
            <rect x="21" y="12.8" width="2.5" height="5" rx="0.5" fill={p.gearMid} />
            <line x1="14" y1="17.5" x2="15.5" y2="20" stroke={p.gearMid} strokeWidth="1.5" strokeLinecap="round" />
            <line x1="19" y1="17.5" x2="20.5" y2="20" stroke={p.gearMid} strokeWidth="1.5" strokeLinecap="round" />
            <rect x="13.5" y="19.5" width="6" height="1.2" rx="0.4" fill={p.gear} />
            {(unit.mgSetupTimer ?? 0) > 0 && (
              <circle cx="14" cy="14" r="9" fill="none" stroke="#fbbf24" strokeWidth="1.2" strokeDasharray="3 2" opacity="0.85" />
            )}
          </>,
        );

      case 'mg_assistant':
        return rot(
          <>
            {infantryBody(p, strokeColor, strokeWidth)}
            <rect x="11.5" y="13.2" width="8" height="2" rx="0.5" fill={p.gearMid} />
            <line x1="11" y1="14.3" x2="21" y2="13.8" stroke={p.gear} strokeWidth="2" strokeLinecap="round" />
            <rect x="12.5" y="15.5" width="3" height="2.5" rx="0.4" fill="#78716c" stroke="#57534e" strokeWidth="0.5" />
            {unit.manningDroppedMgId && (
              <circle cx="14" cy="14" r="8" fill="none" stroke="#fbbf24" strokeWidth="1" strokeDasharray="2 2" opacity="0.7" />
            )}
          </>,
        );

      case 'deployed_mg':
        return (
          <g>
            <ellipse cx="14" cy="16" rx="8" ry="4" fill="rgba(0,0,0,0.25)" />
            <rect x="8" y="14" width="12" height="4" rx="0.8" fill={p.gear} stroke="#57534e" strokeWidth="0.8" />
            <rect x="10" y="11.5" width="8" height="3" rx="0.6" fill={p.gearMid} />
            <line x1="14" y1="13" x2="14" y2="8" stroke="#44403c" strokeWidth="2.2" strokeLinecap="round" />
            <line x1="11" y1="18" x2="12.5" y2="21" stroke="#57534e" strokeWidth="1.6" strokeLinecap="round" />
            <line x1="17" y1="18" x2="15.5" y2="21" stroke="#57534e" strokeWidth="1.6" strokeLinecap="round" />
            <rect x="10" y="20.5" width="8" height="1.2" rx="0.3" fill={p.gear} />
            <circle cx="14" cy="14" r="6.5" fill="none" stroke="#fbbf24" strokeWidth="0.8" strokeDasharray="2 3" opacity="0.55" />
          </g>
        );

      case 'assault_trooper':
        return rot(
          <>
            {infantryShadow()}
            <ellipse cx="13" cy="14.8" rx="5.8" ry="4.5" fill={p.uniDark} stroke={strokeColor} strokeWidth={strokeWidth * 0.6} />
            <ellipse cx="13.5" cy="14.2" rx="4.8" ry="3.6" fill={p.uni} />
            <circle cx="9.2" cy="13.8" r="3.3" fill={p.helmet} stroke={p.helmetRim} strokeWidth="0.8" />
            <path d="M 7 12.5 Q 9.2 10.8 11.5 12.2" fill="none" stroke={p.uniLight} strokeWidth="1.2" opacity="0.7" />
            <rect x="11" y="13.5" width="7" height="2.8" rx="0.8" fill={p.gear} />
            <rect x="16.5" y="12.8" width="5.5" height="3.8" rx="0.6" fill={p.gearMid} stroke={p.gear} strokeWidth="0.5" />
            <line x1="11.5" y1="14.8" x2="15" y2="14.8" stroke={p.gear} strokeWidth="1.8" strokeLinecap="round" />
            <ellipse cx="14.5" cy="17.2" rx="2.2" ry="1.2" fill={p.boot} opacity="0.8" />
          </>,
        );

      case 'at_infantry':
        return rot(
          <>
            <ellipse cx="14" cy="16.5" rx="7.5" ry="5" fill="rgba(0,0,0,0.22)" />
            <ellipse cx="13.5" cy="16" rx="6" ry="4.2" fill={p.uniDark} stroke={strokeColor} strokeWidth={strokeWidth * 0.6} />
            <ellipse cx="14" cy="15.5" rx="5" ry="3.4" fill={p.uni} />
            <rect x="6.5" y="12.5" width="4" height="7.5" rx="0.6" fill="#64748b" stroke="#475569" strokeWidth="0.7" />
            <rect x="7" y="13" width="2.8" height="6" rx="0.4" fill="#94a3b8" opacity="0.5" />
            <circle cx="10.5" cy="13.5" r="3" fill={p.helmet} stroke={p.helmetRim} strokeWidth="0.8" />
            <line x1="10" y1="15" x2="24" y2="12.5" stroke={p.gear} strokeWidth="3.2" strokeLinecap="round" />
            <line x1="10" y1="15.8" x2="24" y2="13.3" stroke={p.gearMid} strokeWidth="1.2" strokeLinecap="round" />
            <rect x="22.5" y="11.2" width="3.5" height="3.2" rx="0.5" fill="#ea580c" stroke="#9a3412" strokeWidth="0.6" />
            <line x1="13.5" y1="16.5" x2="14.8" y2="19.5" stroke="#57534e" strokeWidth="1.4" strokeLinecap="round" />
            <line x1="19.5" y1="14.5" x2="20.2" y2="17.5" stroke="#57534e" strokeWidth="1.4" strokeLinecap="round" />
          </>,
        );

      case 'engineer':
        return rot(
          <>
            {infantryBody(p, strokeColor, strokeWidth)}
            <rect x="11.5" y="12.5" width="4.5" height="5" rx="0.8" fill="#b45309" stroke="#92400e" strokeWidth="0.6" />
            <rect x="12.2" y="13.2" width="3" height="1.2" rx="0.2" fill="#fbbf24" />
            <line x1="11" y1="14.5" x2="20" y2="14" stroke={p.gear} strokeWidth="2" strokeLinecap="round" />
            <path d="M 18.5 13.2 L 20.5 14 L 18.5 14.8 Z" fill={p.gearMid} />
          </>,
        );

      case 'medic':
        return rot(
          <>
            {infantryShadow()}
            <ellipse cx="13" cy="14.5" rx="5.2" ry="4.2" fill="#e2e8f0" stroke={strokeColor} strokeWidth={strokeWidth * 0.6} />
            <circle cx="9.5" cy="13.5" r="3.2" fill="#f8fafc" stroke="#94a3b8" strokeWidth="0.8" />
            <rect x="8.5" y="12.2" width="2" height="4.5" fill="#dc2626" rx="0.3" />
            <rect x="7.2" y="13.5" width="4.5" height="2" fill="#dc2626" rx="0.3" />
            <rect x="11.5" y="13.8" width="5" height="3.5" rx="0.6" fill="#cbd5e1" stroke="#94a3b8" strokeWidth="0.5" />
            <rect x="12.5" y="14.5" width="1.2" height="2" fill="#dc2626" />
            <rect x="11.8" y="15" width="2.5" height="1.2" fill="#dc2626" />
          </>,
        );

      case 'light_tank': {
        const treadShift = Math.sin((unit.treadPhase ?? 0) * 2.2) * 1.2;
        const wheelXs = [10, 16, 22, 28, 34, 40, 46];
        return (
          <g>
            <g transform={`rotate(${faceAngle} ${pivot} ${pivot})`}>
              <ellipse cx="26" cy="28" rx="18" ry="9" fill="rgba(0,0,0,0.28)" />
              <rect x="5" y="10" width="42" height="7.5" rx="2.5" fill="#292524" stroke="#1c1917" strokeWidth="1" />
              <rect x="5" y="34.5" width="42" height="7.5" rx="2.5" fill="#292524" stroke="#1c1917" strokeWidth="1" />
              {wheelXs.map(x => (
                <circle key={`tw-${x}`} cx={x + treadShift} cy="13.5" r="1.8" fill="#44403c" stroke="#57534e" strokeWidth="0.5" />
              ))}
              {wheelXs.map(x => (
                <circle key={`bw-${x}`} cx={x - treadShift} cy="38.5" r="1.8" fill="#44403c" stroke="#57534e" strokeWidth="0.5" />
              ))}
              <path
                d="M 10 17.5 L 40 17.5 Q 44 17.5 44 20.5 L 44 28.5 Q 44 31.5 40 31.5 L 10 31.5 Q 7 31.5 7 28.5 L 7 20.5 Q 7 17.5 10 17.5 Z"
                fill={p.uniDark}
                stroke={strokeColor}
                strokeWidth={strokeWidth}
              />
              <path
                d="M 11 18.5 L 39 18.5 Q 42 18.5 42 21 L 42 28 Q 42 30.5 39 30.5 L 11 30.5 Q 9 30.5 9 28 L 9 21 Q 9 18.5 11 18.5 Z"
                fill={p.uni}
              />
              <rect x="12" y="21" width="18" height="6.5" rx="1" fill={p.uniLight} opacity="0.22" />
            </g>
            <g transform={`rotate(${turretAngle} ${pivot} ${pivot})`}>
              <circle cx="26" cy="24.5" r="7" fill={p.uniDark} stroke={strokeColor} strokeWidth={strokeWidth * 0.85} />
              <circle cx="26" cy="24.5" r="5.5" fill={isPlayer ? '#1d4ed8' : '#b91c1c'} />
              <circle cx="26" cy="24.5" r="2.2" fill={p.gearMid} opacity="0.65" />
              <rect x="26" y="22.8" width="19" height="3.4" rx="0.6" fill={p.gear} />
              <rect x="43" y="22.2" width="4" height="4.2" rx="0.7" fill={p.gearMid} stroke={p.gear} strokeWidth="0.5" />
              <circle cx="47.5" cy="24.3" r="1.3" fill="#0f172a" />
            </g>
          </g>
        );
      }

      case 'medical_tent':
        return (
          <g>
            <polygon points="-6,26 12,-6 30,26" fill="#a8a29e" stroke="#57534e" strokeWidth="2" strokeLinejoin="round" />
            <polygon points="4,26 12,10 20,26" fill="#44403c" />
            <rect x="8.5" y="-2" width="7" height="7" rx="1" fill="#f8fafc" stroke="#57534e" strokeWidth="0.5" />
            <rect x="11" y="-1" width="2" height="5" fill="#dc2626" />
            <rect x="9.5" y="0.5" width="5" height="2" fill="#dc2626" />
          </g>
        );

      case 'bunker':
        return (
          <g>
            <rect x="-4" y="-4" width="32" height="32" fill="#334155" stroke={strokeColor} strokeWidth={strokeWidth} rx="4" />
            {rot(
              <>
                <circle cx="12" cy="12" r="7" fill="#1e293b" stroke="#0f172a" strokeWidth="1" />
                <rect x="11" y="11" width="14" height="3" rx="0.5" fill="#0f172a" />
                <rect x="22" y="10" width="4" height="5" rx="0.5" fill="#475569" />
              </>,
            )}
          </g>
        );

      case 'field_gun':
        return rot(
          <>
            <ellipse cx="12" cy="16" rx="8" ry="4" fill="rgba(0,0,0,0.2)" />
            <circle cx="7" cy="15" r="4" fill="#334155" stroke="#475569" strokeWidth="0.8" />
            <rect x="5" y="14" width="16" height="4" rx="1" fill="#475569" stroke={strokeColor} strokeWidth={strokeWidth * 0.6} />
            <line x1="9" y1="16" x2="26" y2="15" stroke="#1e293b" strokeWidth="3.5" strokeLinecap="round" />
            <rect x="23" y="13.5" width="4" height="3.5" rx="0.5" fill="#64748b" />
            <line x1="6" y1="18.5" x2="10" y2="21" stroke="#57534e" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="14" y1="18.5" x2="18" y2="21" stroke="#57534e" strokeWidth="1.8" strokeLinecap="round" />
          </>,
        );

      case 'enemy_mortar':
        return (
          <g>
            <ellipse cx="12" cy="17" rx="7" ry="3.5" fill="rgba(0,0,0,0.22)" />
            <rect x="5" y="14.5" width="14" height="4.5" rx="1" fill="#57534e" stroke="#44403c" strokeWidth="0.8" />
            <line x1="12" y1="15" x2="12" y2="5" stroke="#44403c" strokeWidth="2.8" strokeLinecap="round" />
            <ellipse cx="12" cy="5.5" rx="4.5" ry="2.8" fill="#7f1d1d" stroke="#450a0a" strokeWidth="0.8" />
            <rect x="9" y="15.5" width="6" height="2" rx="0.4" fill="#292524" />
          </g>
        );

      case 'enemy_artillery':
        return (
          <g>
            <ellipse cx="12" cy="18" rx="9" ry="4.5" fill="rgba(0,0,0,0.25)" />
            <rect x="2" y="15" width="20" height="5" rx="1" fill="#44403c" stroke="#292524" strokeWidth="0.8" />
            <circle cx="7" cy="16.5" r="4" fill="#334155" stroke="#1e293b" strokeWidth="0.8" />
            <line x1="10" y1="16" x2="24" y2="14.5" stroke="#1e293b" strokeWidth="4" strokeLinecap="round" />
            <rect x="20" y="12" width="5" height="5" rx="0.6" fill="#57534e" />
            <line x1="5" y1="20" x2="7" y2="23" stroke="#57534e" strokeWidth="1.8" strokeLinecap="round" />
            <line x1="17" y1="20" x2="15" y2="23" stroke="#57534e" strokeWidth="1.8" strokeLinecap="round" />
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
        return <circle cx="12" cy="12" r="9" fill={p.uni} />;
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
      <div className={`absolute -top-4 left-1/2 transform -translate-x-1/2 h-1 bg-black/50 rounded-full overflow-hidden border border-white/15 ${isTank ? 'w-12' : 'w-8'}`}>
        <div
          className={`h-full transition-all duration-100 ${isPlayer ? 'bg-blue-400' : 'bg-red-400'}`}
          style={{ width: `${Math.max(0, (unit.hp / unit.maxHp) * 100)}%` }}
        />
      </div>

      <svg width={svgSize} height={svgSize} viewBox={viewBox} className="overflow-visible drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]">
        {renderShape()}
      </svg>

      {unit.isShooting && (
        <div
          className="absolute w-6 h-6 z-30 pointer-events-none"
          style={{
            left: `${svgSize / 2}px`,
            top: `${svgSize / 2}px`,
            transform: `translate(-50%, -50%) rotate(${faceAngle}deg) translateX(${muzzleOffset}px)`,
          }}
        >
          <div className="w-3 h-3 bg-yellow-300 rounded-full animate-ping opacity-80 drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]" />
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-white rounded-full" />
        </div>
      )}
    </div>
  );
};

import React from 'react';
import type { Unit } from '../types';
import { TANK_CLASSES } from '../constants';

interface Props {
  unit: Unit;
  isSelected?: boolean;
  onClick?: () => void;
}

function teamPalette(unit: Unit) {
  if (unit.unitClass === 'player_ally') {
    return {
      uni: '#16a34a',
      uniDark: '#15803d',
      uniLight: '#4ade80',
      helmet: '#3f6212',
      helmetRim: '#365314',
      skin: '#d4a574',
      gear: '#1e293b',
      gearMid: '#334155',
      boot: '#292524',
    };
  }
  if (unit.unitClass === 'enemy_ally') {
    return {
      uni: '#9333ea',
      uniDark: '#6b21a8',
      uniLight: '#c084fc',
      helmet: '#581c87',
      helmetRim: '#4c1d95',
      skin: '#c9956a',
      gear: '#1c1917',
      gearMid: '#292524',
      boot: '#1c1917',
    };
  }
  return unit.team === 'player'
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
  const isPlayerAlly = unit.unitClass === 'player_ally';
  const isEnemyAlly = unit.unitClass === 'enemy_ally';
  const p = teamPalette(unit);
  const strokeColor = isSelected
    ? '#ffffff'
    : isPlayerAlly ? '#86efac' : isEnemyAlly ? '#d8b4fe' : isPlayer ? '#93c5fd' : '#fca5a5';
  const strokeWidth = isSelected ? 2.2 : 1.2;

  const isTank = TANK_CLASSES.has(unit.unitClass);
  const tankScale = unit.unitClass === 'heavy_tank' ? 1.25 : unit.unitClass === 'medium_tank' ? 1.12 : 1;
  const isInfantry = ['rifleman', 'mg_gunner', 'mg_assistant', 'assault_trooper', 'at_infantry', 'engineer', 'medic', 'player_ally', 'enemy_ally'].includes(unit.unitClass);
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
  const svgSize = isGroundMg ? 28 : isInfantry ? 30 : 24;
  const viewBox = isTank ? '0 0 300 150' : isGroundMg ? '0 0 28 28' : isInfantry ? '0 0 28 28' : '0 0 24 24';
  const pivot = isInfantry || isGroundMg ? 14 : 12;
  // Tank art (src/gfx/gemini-svgbody.svg + gemini-svgturret.svg) lives in its
  // own 300x150 (2:1) coordinate space with the turret ring at (130,75) —
  // displayed non-square, unlike every other unit's square icon.
  const svgWidth = isTank ? 80 * tankScale : svgSize;
  const svgHeight = isTank ? 40 * tankScale : svgSize;
  const pivotX = isTank ? 130 : pivot;
  const pivotY = isTank ? 75 : pivot;
  const muzzleOffset = unit.unitClass === 'bunker' ? 22 : isTank ? 41 * tankScale : unit.unitClass === 'mg_gunner' ? 19 : unit.unitClass === 'at_infantry' ? 20 : 17;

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

      case 'player_ally':
      case 'enemy_ally':
        return rot(
          <>
            {infantryBody(p, strokeColor, strokeWidth)}
            <rect x="11.5" y="13.2" width="9.5" height="2.2" rx="0.6" fill={p.gearMid} />
            <line x1="11" y1="14.3" x2="22.5" y2="13.5" stroke={p.gear} strokeWidth="2.2" strokeLinecap="round" />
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

      case 'light_tank':
      case 'medium_tank':
      case 'heavy_tank': {
        // Adapted from src/gfx/gemini-svgbody.svg + gemini-svgturret.svg —
        // same coordinates, recolored onto the team palette (armor plates
        // use p.uni/p.uniDark, hardware stays neutral gunmetal like every
        // other unit's gear/gearMid).
        const treadShift = Math.sin((unit.treadPhase ?? 0) * 2.2) * 7;
        const wheelXs = [45, 75, 105, 135, 165, 195, 225];
        const sw = strokeWidth * 3.85; // strokeWidth is tuned for the old 52px icon; this canvas is ~3.85x that
        return (
          <g>
            <g transform={`rotate(${faceAngle} ${pivotX} ${pivotY})`}>
              <ellipse cx="130" cy="98" rx="128" ry="46" fill="rgba(0,0,0,0.32)" />

              {/* Tracks */}
              <rect x="20" y="15" width="220" height="25" rx="4" fill="#292524" stroke="#0c0a09" strokeWidth="2" />
              <rect x="20" y="110" width="220" height="25" rx="4" fill="#292524" stroke="#0c0a09" strokeWidth="2" />
              {wheelXs.map(x => (
                <circle key={`tw-${x}`} cx={x + treadShift} cy="27.5" r="10" fill="#3f3a35" stroke="#0c0a09" strokeWidth="2" />
              ))}
              {wheelXs.map(x => (
                <circle key={`tw2-${x}`} cx={x + treadShift} cy="27.5" r="3.8" fill="#5c554d" />
              ))}
              {wheelXs.map(x => (
                <circle key={`bw-${x}`} cx={x - treadShift} cy="122.5" r="10" fill="#3f3a35" stroke="#0c0a09" strokeWidth="2" />
              ))}
              {wheelXs.map(x => (
                <circle key={`bw2-${x}`} cx={x - treadShift} cy="122.5" r="3.8" fill="#5c554d" />
              ))}

              {/* Hull main armor */}
              <path
                d="M 30 25 L 230 25 L 245 40 L 245 110 L 230 125 L 30 125 Z"
                fill={p.uniDark}
                stroke={strokeColor}
                strokeWidth={sw}
              />
              <path
                d="M 36 31 L 226 31 L 237 42 L 237 108 L 226 119 L 36 119 Z"
                fill={p.uni}
              />

              {/* Engine grille (rear deck) */}
              <rect x="40" y="45" width="40" height="60" fill="#1c1917" />
              {[55, 65, 75, 85].map(y => (
                <line key={y} x1="40" y1={y} x2="80" y2={y} stroke={p.uniLight} strokeWidth="2.5" opacity="0.5" />
              ))}

              {/* Fuel drum racks */}
              <rect x="25" y="10" width="55" height="14" rx="5" fill="#57534e" stroke="#0c0a09" strokeWidth="1.5" />
              <rect x="85" y="10" width="55" height="14" rx="5" fill="#57534e" stroke="#0c0a09" strokeWidth="1.5" />
              <rect x="25" y="126" width="55" height="14" rx="5" fill="#57534e" stroke="#0c0a09" strokeWidth="1.5" />
              <rect x="85" y="126" width="55" height="14" rx="5" fill="#57534e" stroke="#0c0a09" strokeWidth="1.5" />

              {/* Turret ring (fixed to hull; the turret itself rotates independently) */}
              <circle cx="130" cy="75" r="42" fill={p.uniDark} stroke={strokeColor} strokeWidth={sw * 0.6} />
              <circle cx="222" cy="35" r="4" fill="#fde68a" opacity="0.9" />
            </g>

            <g transform={`rotate(${turretAngle} ${pivotX} ${pivotY})`}>
              <path
                d="M 80 45 L 160 50 L 180 75 L 160 100 L 80 105 L 60 75 Z"
                fill={p.uniDark}
                stroke={strokeColor}
                strokeWidth={sw * 0.85}
              />
              <path
                d="M 85 50 L 155 55 L 170 75 L 155 95 L 85 100 L 70 75 Z"
                fill={p.uni}
              />
              {/* Commander cupola + loader hatch */}
              <circle cx="100" cy="58" r="14" fill={p.gearMid} stroke={p.gear} strokeWidth="2" />
              <circle cx="100" cy="58" r="6" fill={p.gear} opacity="0.6" />
              <line x1="86" y1="58" x2="114" y2="58" stroke={p.gear} strokeWidth="2" />
              <circle cx="105" cy="92" r="11" fill={p.gearMid} stroke={p.gear} strokeWidth="2" />
              {/* Mantlet + long barrel + muzzle brake */}
              <rect x="175" y="66" width="15" height="18" rx="4" fill={p.gear} stroke={p.gearMid} strokeWidth="1.5" />
              <rect x="185" y="71" width="100" height="8" fill={p.gear} />
              <rect x="278" y="68" width="14" height="14" rx="2" fill={p.gearMid} stroke={p.gear} strokeWidth="2" />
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
          className={`h-full transition-all duration-100 ${isPlayerAlly ? 'bg-green-400' : isEnemyAlly ? 'bg-purple-400' : isPlayer ? 'bg-blue-400' : 'bg-red-400'}`}
          style={{ width: `${Math.max(0, (unit.hp / unit.maxHp) * 100)}%` }}
        />
      </div>

      <svg width={svgWidth} height={svgHeight} viewBox={viewBox} className="overflow-visible drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]">
        {renderShape()}
      </svg>

      {unit.isShooting && (
        <div
          className="absolute w-6 h-6 z-30 pointer-events-none"
          style={{
            left: `${svgWidth / 2}px`,
            top: `${svgHeight / 2}px`,
            transform: `translate(-50%, -50%) rotate(${isTank ? turretAngle : faceAngle}deg) translateX(${muzzleOffset}px)`,
          }}
        >
          <div className="w-3 h-3 bg-yellow-300 rounded-full animate-ping opacity-80 drop-shadow-[0_0_8px_rgba(250,204,21,0.85)]" />
          <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 w-1.5 h-1.5 bg-white rounded-full" />
        </div>
      )}
    </div>
  );
};

import React from 'react';
import type { AirRun } from '../air/AirSupport';

interface Props {
  runs: AirRun[];
}

export const AirLayer: React.FC<Props> = ({ runs }) => {
  return (
    <>
      {runs.map(run => {
        const bank = run.kind === 'strafe' ? -8 : -4;
        return (
          <div
            key={run.id}
            className="absolute pointer-events-none z-40"
            style={{
              left: run.x,
              top: run.y,
              transform: `translate(-50%, -50%) rotate(${bank}deg)`,
            }}
          >
            <svg width={run.kind === 'strafe' ? 56 : 72} height="28" viewBox="0 0 72 28">
              <ellipse cx="36" cy="16" rx="28" ry="5" fill="rgba(0,0,0,0.25)" />
              <path
                d={run.kind === 'strafe'
                  ? 'M 8 14 L 48 12 L 62 14 L 48 16 Z'
                  : 'M 6 14 L 52 11 L 66 14 L 52 17 Z'}
                fill={run.kind === 'strafe' ? '#64748b' : '#475569'}
                stroke="#1e293b"
                strokeWidth="1"
              />
              <path d="M 28 14 L 36 6 L 40 14" fill="#334155" stroke="#1e293b" strokeWidth="0.8" />
              <path d="M 28 14 L 36 22 L 40 14" fill="#334155" stroke="#1e293b" strokeWidth="0.8" />
              <circle cx="18" cy="14" r="2" fill="#94a3b8" />
              {run.kind === 'bomb' && (
                <text x="36" y="10" textAnchor="middle" fontSize="6" fill="#fca5a5" opacity="0.85">BOMBER</text>
              )}
              {run.kind === 'strafe' && (
                <text x="36" y="10" textAnchor="middle" fontSize="6" fill="#93c5fd" opacity="0.85">FIGHTER</text>
              )}
            </svg>
            {/* Prop wash / trail */}
            <div
              className="absolute top-1/2 -left-8 -translate-y-1/2 h-0.5 rounded-full"
              style={{
                width: 36,
                background: 'linear-gradient(90deg, transparent, rgba(148,163,184,0.45))',
              }}
            />
          </div>
        );
      })}
    </>
  );
};

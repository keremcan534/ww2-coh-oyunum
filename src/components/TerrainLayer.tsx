import React from 'react';
import type { SeededTerrain } from '../types';

interface Crater {
  x: number;
  y: number;
  id: string;
  size: number;
  intensity?: number;
}

interface TerrainLayerProps {
  terrain: SeededTerrain | null;
  craters: Crater[];
  corpses: { x: number; y: number; id: string; team: string }[];
}

export const TerrainLayer: React.FC<TerrainLayerProps> = ({ terrain, craters, corpses }) => {
  if (!terrain) return null;

  return (
    <>
      {/* Subtle grass variation — low contrast, mobile-friendly */}
      <div
        className="absolute inset-0 pointer-events-none opacity-[0.22]"
        style={{
          backgroundImage: [
            'radial-gradient(ellipse 90px 42px at 12% 18%, rgba(72,120,78,0.35), transparent 70%)',
            'radial-gradient(ellipse 110px 50px at 34% 62%, rgba(58,98,64,0.28), transparent 72%)',
            'radial-gradient(ellipse 80px 38px at 58% 28%, rgba(88,130,82,0.22), transparent 68%)',
            'radial-gradient(ellipse 100px 46px at 76% 74%, rgba(52,90,58,0.25), transparent 70%)',
            'radial-gradient(ellipse 70px 34px at 88% 40%, rgba(78,118,74,0.2), transparent 65%)',
          ].join(', '),
        }}
      />

      {/* CRATERS */}
      <div className="absolute inset-0 pointer-events-none z-0">
        {craters.map(crater => {
          const i = crater.intensity ?? 0.5;
          const w = crater.size * (1.35 + i * 0.3);
          const h = crater.size * (1.05 + i * 0.22);
          return (
            <div
              key={crater.id}
              className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-[45%]"
              style={{
                left: crater.x,
                top: crater.y,
                width: w,
                height: h,
                background: `radial-gradient(ellipse at 42% 38%, rgba(110,86,62,${0.28 + i * 0.12}) 0%, rgba(82,64,48,${0.38 + i * 0.1}) 42%, rgba(58,48,38,${0.48 + i * 0.12}) 100%)`,
                boxShadow: `inset 0 ${3 + i * 4}px ${8 + i * 5}px rgba(40,32,24,${0.35 + i * 0.15}), 0 1px 4px rgba(0,0,0,0.15)`,
                border: `1px solid rgba(72,58,44,${0.25 + i * 0.15})`,
              }}
            >
              <div
                className="absolute rounded-full blur-[1px]"
                style={{
                  left: '20%', top: '14%', width: '32%', height: '20%',
                  background: 'rgba(255,255,240,0.08)',
                }}
              />
            </div>
          );
        })}
      </div>

      {/* CORPSES */}
      <div className="absolute inset-0 pointer-events-none z-0">
        {corpses.map(corpse => (
          <div
            key={corpse.id}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60"
            style={{
              left: corpse.x,
              top: corpse.y,
              width: 14,
              height: 14,
              backgroundColor: corpse.team === 'player' ? '#1e3a8a' : '#7f1d1d',
            }}
          >
            <div className="absolute inset-0 w-full h-full bg-black/30 rounded-full" />
          </div>
        ))}
      </div>

      {/* TREES — snow-dusted pines */}
      <div className="absolute inset-0 pointer-events-none">
        {terrain.trees?.map((tree, idx) => (
          <div
            key={`tree-${idx}`}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-emerald-800 to-emerald-950 border border-emerald-950/70 shadow-[0_3px_8px_rgba(0,0,0,0.3)]"
            style={{ left: tree.x, top: tree.y, width: 22, height: 22 }}
          >
            <div className="absolute inset-1 rounded-full bg-emerald-700/60 blur-[1px]" />
            <div
              className="absolute rounded-full bg-white/90"
              style={{ left: '18%', top: '10%', width: '55%', height: '38%' }}
            />
          </div>
        ))}
      </div>

      {/* ROCKS / SNOW DRIFTS — fills otherwise-empty ground between clusters */}
      <div className="absolute inset-0 pointer-events-none">
        {terrain.rocks?.map((rock, idx) => (
          <div
            key={`rock-${idx}`}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-[40%] bg-gradient-to-br from-slate-400 to-slate-600 border border-slate-700/50 shadow-[0_2px_5px_rgba(0,0,0,0.25)]"
            style={{ left: rock.x, top: rock.y, width: rock.size, height: rock.size * 0.72 }}
          >
            <div
              className="absolute rounded-[40%] bg-white/85"
              style={{ left: '10%', top: '-15%', width: '75%', height: '45%' }}
            />
          </div>
        ))}
      </div>

      {/* HOUSES — snow-capped roofs */}
      <div className="absolute inset-0 pointer-events-none">
        {terrain.houses?.map((house, idx) => (
          <div
            key={`house-${idx}`}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded shadow-[0_4px_10px_rgba(0,0,0,0.28)] border-2 border-slate-500/80 bg-gradient-to-br from-slate-400 to-slate-600"
            style={{
              left: house.x,
              top: house.y,
              width: house.width,
              height: house.height,
              transform: `translate(-50%, -50%) rotate(${house.angle}deg)`,
            }}
          >
            <div className="absolute inset-1 border border-slate-900/30 bg-slate-600 rounded-sm" />
            <div className="absolute top-1/2 left-0 right-0 h-1 bg-slate-900/50 -translate-y-1/2" />
            <div className="absolute top-0 left-0 right-0 h-[38%] bg-white/85 rounded-t-sm" />
          </div>
        ))}
      </div>
    </>
  );
};

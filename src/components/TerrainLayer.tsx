import React from 'react';
import type { SeededTerrain } from '../types';

interface TerrainLayerProps {
  terrain: SeededTerrain | null;
  craters: {x: number, y: number, id: string, size: number}[];
  corpses: {x: number, y: number, id: string, team: string}[];
}

export const TerrainLayer: React.FC<TerrainLayerProps> = ({ terrain, craters, corpses }) => {
  if (!terrain) return null;

  return (
    <>
              {/* CRATERS */}
              <div className="absolute inset-0 pointer-events-none z-0">
                {craters.map(crater => (
                  <div 
                    key={crater.id}
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 border border-black/50"
                    style={{ left: crater.x, top: crater.y, width: crater.size * 1.5, height: crater.size * 1.2, boxShadow: "inset 0 4px 8px rgba(0,0,0,0.8)" }}
                  />
                ))}
              </div>
              {/* CORPSES */}
              <div className="absolute inset-0 pointer-events-none z-0">
                {corpses.map(corpse => (
                  <div 
                    key={corpse.id}
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60"
                    style={{ left: corpse.x, top: corpse.y, width: 14, height: 14, backgroundColor: corpse.team === "player" ? "#1e3a8a" : "#7f1d1d" }}
                  >
                     <div className="absolute inset-0 w-full h-full bg-black/30 rounded-full" />
                  </div>
                ))}
              </div>
              {/* TREES */}
              <div className="absolute inset-0 pointer-events-none">
                {terrain.trees?.map((tree, idx) => (
                  <div 
                    key={`tree-${idx}`}
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full bg-gradient-to-br from-emerald-500 to-emerald-700 border border-emerald-800/70 shadow-[0_3px_8px_rgba(0,0,0,0.28)]"
                    style={{ left: tree.x, top: tree.y, width: 22, height: 22 }}
                  >
                    <div className="absolute inset-1 rounded-full bg-emerald-400/70 blur-[1px]"></div>
                  </div>
                ))}
              </div>
              {/* HIGHLAND HOUSES / VILLAGE */}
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
                      transform: `translate(-50%, -50%) rotate(${house.angle}deg)`
                    }}
                  >
                    <div className="absolute inset-1 border border-slate-900/30 bg-slate-600 rounded-sm"></div>
                    {/* Roof lines */}
                    <div className="absolute top-1/2 left-0 right-0 h-1 bg-slate-900/50 -translate-y-1/2"></div>
                  </div>
                ))}
              </div>
    </>
  );
};

import React from 'react';

interface ArtilleryLayerProps {
  strikes: any[]; // Or {id: string, x: number, y: number, timer: number, duration: number, exploded: boolean, radius: number}[]
}

export const ArtilleryLayer: React.FC<ArtilleryLayerProps> = ({ strikes }) => {
  return (
    <>
      {strikes.map(strike => {
        const ratio = Math.max(0, strike.timer / strike.duration);
        if (!strike.exploded) {
          // Warning phase: red warning ring shrinking to center
          return (
            <div 
              key={strike.id}
              className="absolute transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-30"
              style={{ left: strike.x, top: strike.y }}
            >
              {/* Outer red dotted indicator ring */}
              <div 
                className="border-2 border-dashed border-rose-500 rounded-full animate-spin"
                style={{ 
                  width: strike.radius * 2, 
                  height: strike.radius * 2,
                  animationDuration: '6s'
                }}
              />
              {/* Inner solid shrinking ring */}
              <div 
                className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 bg-rose-500/10 border border-rose-500 rounded-full"
                style={{ 
                  width: strike.radius * 2 * ratio, 
                  height: strike.radius * 2 * ratio 
                }}
              />
              {/* Warning indicator text/icon */}
              <div className="absolute top-1/2 left-1/2 transform -translate-x-1/2 -translate-y-1/2 text-rose-500 font-mono text-[9px] font-black animate-pulse flex flex-col items-center">
                <span className="text-[12px] leading-none">⚠️</span>
                <span className="bg-rose-950/80 px-1 rounded border border-rose-500/30 text-[6px] tracking-wider mt-0.5 whitespace-nowrap">ARTILLERY</span>
              </div>
            </div>
          );
        } else {
          // Detonation phase: explosion animation
          const explosionProgress = -strike.timer / 0.5; // 0 to 1
          const scale = 1 + explosionProgress * 1.5;
          const opacity = 1 - explosionProgress;
          return (
            <div 
              key={strike.id}
              className="absolute transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-40"
              style={{ 
                left: strike.x, 
                top: strike.y,
                width: strike.radius * 2,
                height: strike.radius * 2,
              }}
            >
              {/* Golden explosion flash ring */}
              <div 
                className="absolute inset-0 bg-gradient-to-radial from-amber-400 via-orange-600 to-transparent rounded-full shadow-[0_0_50px_rgba(245,158,11,0.8)]"
                style={{ 
                  transform: `scale(${scale})`,
                  opacity: opacity
                }}
              />
              {/* Inner white hot core */}
              <div 
                className="absolute inset-4 bg-white rounded-full filter blur-sm"
                style={{ 
                  transform: `scale(${1 + explosionProgress * 0.5})`,
                  opacity: opacity
                }}
              />
              {/* Shockwave border ring */}
              <div 
                className="absolute inset-0 border border-orange-500 rounded-full"
                style={{ 
                  transform: `scale(${scale * 1.2})`,
                  opacity: opacity * 0.8
                }}
              />
            </div>
          );
        }
      })}
    </>
  );
};

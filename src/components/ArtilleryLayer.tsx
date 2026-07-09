import React from 'react';

interface Strike {
  id: string;
  x: number;
  y: number;
  timer: number;
  duration: number;
  exploded: boolean;
  radius: number;
  kind?: 'arty' | 'grenade' | 'mortar' | 'shell';
  originX?: number;
  originY?: number;
}

interface ArtilleryLayerProps {
  strikes: Strike[];
}

function strikeLabel(kind?: Strike['kind']): string {
  switch (kind) {
    case 'arty': return 'INCOMING';
    case 'mortar': return 'MORTAR';
    case 'shell': return 'SHELL';
    default: return 'GRENADE';
  }
}

function burstDuration(kind?: Strike['kind']): number {
  switch (kind) {
    case 'arty': return 0.7;
    case 'shell': return 0.65;
    case 'mortar': return 0.55;
    default: return 0.35;
  }
}

export const ArtilleryLayer: React.FC<ArtilleryLayerProps> = ({ strikes }) => {
  return (
    <>
      {strikes.map(strike => {
        const kind = strike.kind ?? 'grenade';
        const isHeavy = kind === 'arty' || kind === 'shell';
        const isMortar = kind === 'mortar';

        if (!strike.exploded) {
          const ratio = Math.max(0, strike.timer / strike.duration);
          const showTrail = (kind === 'arty' || isMortar || kind === 'shell') && strike.originX != null && strike.originY != null;

          return (
            <React.Fragment key={strike.id}>
              {showTrail && (
                <svg
                  className="absolute inset-0 pointer-events-none z-20 overflow-visible"
                  width="100%"
                  height="100%"
                  style={{ left: 0, top: 0 }}
                >
                  <line
                    x1={strike.originX}
                    y1={strike.originY}
                    x2={strike.x}
                    y2={strike.y}
                    stroke={kind === 'arty' ? 'rgba(251,113,133,0.35)' : 'rgba(251,191,36,0.28)'}
                    strokeWidth={kind === 'arty' ? 2 : 1.5}
                    strokeDasharray="6 8"
                    opacity={0.35 + (1 - ratio) * 0.45}
                  />
                </svg>
              )}

              <div
                className="absolute transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-30"
                style={{ left: strike.x, top: strike.y }}
              >
                {isHeavy && (
                  <div
                    className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-rose-400/40 animate-ping"
                    style={{ width: strike.radius * 2.4, height: strike.radius * 2.4, animationDuration: '1.8s' }}
                  />
                )}

                <div
                  className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-dashed ${
                    isHeavy ? 'border-rose-500' : isMortar ? 'border-amber-500' : 'border-orange-400'
                  }`}
                  style={{
                    width: strike.radius * 2,
                    height: strike.radius * 2,
                    opacity: 0.55 + (1 - ratio) * 0.35,
                    transform: `translate(-50%, -50%) rotate(${ratio * 180}deg)`,
                  }}
                />

                <div
                  className={`absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full ${
                    isHeavy ? 'bg-rose-500/15 border border-rose-500/60' : 'bg-orange-500/12 border border-orange-400/50'
                  }`}
                  style={{ width: strike.radius * 2 * ratio, height: strike.radius * 2 * ratio }}
                />

                {kind !== 'grenade' && (
                  <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 font-mono text-[7px] font-black animate-pulse flex flex-col items-center">
                    <span className="text-[11px] leading-none">{isHeavy ? '☄' : '⚠'}</span>
                    <span className={`px-1 rounded border mt-0.5 whitespace-nowrap tracking-wider ${
                      isHeavy ? 'bg-rose-950/85 border-rose-500/40 text-rose-300' : 'bg-amber-950/85 border-amber-500/40 text-amber-200'
                    }`}>
                      {strikeLabel(kind)}
                    </span>
                  </div>
                )}
              </div>
            </React.Fragment>
          );
        }

        const dur = burstDuration(kind);
        const progress = Math.min(1, 1 - strike.timer / dur);
        const scale = 0.4 + progress * (isHeavy ? 2.2 : isMortar ? 1.6 : 1.1);
        const opacity = 1 - progress;

        return (
          <div
            key={strike.id}
            className="absolute transform -translate-x-1/2 -translate-y-1/2 pointer-events-none z-40"
            style={{ left: strike.x, top: strike.y, width: strike.radius * 2.6, height: strike.radius * 2.6 }}
          >
            {/* Shockwave ring */}
            <div
              className="absolute inset-0 rounded-full border-2 border-orange-300/70"
              style={{ transform: `scale(${scale * 1.15})`, opacity: opacity * 0.85 }}
            />

            {/* Fireball */}
            <div
              className="absolute inset-0 rounded-full"
              style={{
                transform: `scale(${scale})`,
                opacity,
                background: isHeavy
                  ? 'radial-gradient(circle, rgba(255,250,230,0.95) 0%, rgba(251,146,60,0.85) 22%, rgba(185,28,28,0.55) 48%, transparent 72%)'
                  : 'radial-gradient(circle, rgba(255,248,220,0.9) 0%, rgba(251,191,36,0.75) 30%, rgba(180,83,9,0.4) 55%, transparent 75%)',
                boxShadow: isHeavy
                  ? '0 0 60px rgba(245,158,11,0.75), 0 0 120px rgba(220,38,38,0.35)'
                  : '0 0 35px rgba(251,191,36,0.55)',
              }}
            />

            {/* Hot core */}
            <div
              className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white blur-[2px]"
              style={{
                width: strike.radius * (isHeavy ? 0.55 : 0.35),
                height: strike.radius * (isHeavy ? 0.55 : 0.35),
                opacity: opacity * 0.95,
                transform: `translate(-50%, -50%) scale(${0.6 + progress * 0.5})`,
              }}
            />

            {/* Dust / smoke puff */}
            {(isHeavy || isMortar) && progress > 0.15 && (
              <div
                className="absolute inset-0 rounded-full bg-stone-700/35 blur-md"
                style={{
                  transform: `scale(${1 + progress * 1.8})`,
                  opacity: (1 - progress) * 0.55,
                }}
              />
            )}

            {/* Debris sparks */}
            {isHeavy && [0, 45, 90, 135, 180, 225, 270, 315].map(deg => (
              <div
                key={deg}
                className="absolute top-1/2 left-1/2 w-1 h-1 rounded-full bg-amber-200"
                style={{
                  opacity: opacity * 0.8,
                  transform: `translate(-50%, -50%) rotate(${deg}deg) translateX(${strike.radius * scale * 0.9}px)`,
                }}
              />
            ))}
          </div>
        );
      })}
    </>
  );
};

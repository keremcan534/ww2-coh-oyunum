import React, { useMemo } from 'react';
import { createRandom } from '../terrain';

interface SnowLayerProps {
  width: number;
  height: number;
  seed: number;
  density?: number;
}

interface Flake {
  x: number;
  y: number;
  size: number;
  duration: number;
  delay: number;
  drift: number;
  fallDist: number;
  opacity: number;
}

/** Lightweight, CSS-only falling snow — positions/timings are seeded once so
 * it doesn't recompute (or restart) every frame; only the animation loops. */
export const SnowLayer: React.FC<SnowLayerProps> = ({ width, height, seed, density = 220 }) => {
  const flakes = useMemo<Flake[]>(() => {
    const rand = createRandom(seed * 733 + 17);
    return Array.from({ length: density }, () => ({
      x: rand() * width,
      y: rand() * height,
      size: 1.5 + rand() * 3,
      duration: 6 + rand() * 9,
      delay: -rand() * 15,
      drift: (rand() - 0.5) * 40,
      fallDist: height + 40,
      opacity: 0.35 + rand() * 0.5,
    }));
  }, [width, height, seed, density]);

  return (
    <div className="absolute inset-0 pointer-events-none" style={{ overflow: 'hidden' }}>
      {flakes.map((f, i) => (
        <div
          key={i}
          className="snowflake absolute rounded-full bg-white"
          style={{
            left: f.x,
            top: f.y,
            width: f.size,
            height: f.size,
            filter: 'blur(0.3px)',
            animationDuration: `${f.duration}s`,
            animationDelay: `${f.delay}s`,
            ['--drift' as string]: `${f.drift}px`,
            ['--fall-dist' as string]: `${f.fallDist}px`,
            ['--flake-opacity' as string]: f.opacity,
          } as React.CSSProperties}
        />
      ))}
    </div>
  );
};

import type { Projectile } from '../types';

export function ProjectileLayer({ projectiles }: { projectiles: Projectile[] }) {
  return (
    <>
      {projectiles.map(p => {
        const angle = (Math.atan2(p.ty - p.y, p.tx - p.x) * 180) / Math.PI;
        return (
          <div
            key={p.id}
            className="absolute pointer-events-none z-20"
            style={{
              left: p.x,
              top: p.y,
              transform: `translate(-50%, -50%) rotate(${angle}deg)`,
            }}
          >
            <div className="w-3 h-[2.5px] rounded-full bg-yellow-200 shadow-[0_0_5px_rgba(254,240,138,0.95)]" />
            <div className="absolute top-1/2 right-full -translate-y-1/2 w-4 h-[1.5px] bg-gradient-to-l from-yellow-200/60 to-transparent" />
          </div>
        );
      })}
    </>
  );
}

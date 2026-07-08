sed -i -e '/const isHit = Math.random() < 0.25;/,/             (nearestEnemy as Unit).hp -= damage;/c\
             const isHit = Math.random() < 0.25;\
             if (isHit) {\
               const damage = Math.max(1, unit.attack - (nearestEnemy as Unit).armor);\
               (nearestEnemy as Unit).hp -= damage;\
             }' src/engine.ts

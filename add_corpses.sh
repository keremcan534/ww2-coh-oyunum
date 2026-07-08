sed -i -e '/unitsRef.current = unitsRef.current.filter(u => u.hp > 0);/i \
        unitsRef.current.forEach(u => {\
          if (u.hp <= 0) {\
            corpsesRef.current.push({ x: u.x, y: u.y, id: u.id, team: u.team });\
          }\
        });' src/App.tsx

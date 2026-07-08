sed -i -e '/strike.exploded = true;/a \            cratersRef.current.push({ x: strike.x, y: strike.y, id: strike.id, size: strike.radius });' src/App.tsx

sed -i -e 's/x: 0, \/\/ En soldan/x: Math.max(0, (activeSectorRef.current - 1) * SECTOR_WIDTH), \/\/ En soldan/g' src/App.tsx

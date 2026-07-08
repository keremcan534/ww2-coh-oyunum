sed -i -e '/{\/\* GORGEOUS TOPOGRAPHIC DESIGN HILLS/i \
              {/* CRATERS */}\
              <div className="absolute inset-0 pointer-events-none z-0">\
                {cratersRef.current.map(crater => (\
                  <div \
                    key={crater.id}\
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full bg-black/40 border border-black/50"\
                    style={{ left: crater.x, top: crater.y, width: crater.size * 1.5, height: crater.size * 1.2, boxShadow: "inset 0 4px 8px rgba(0,0,0,0.8)" }}\
                  />\
                ))}\
              </div>\
              {/* CORPSES */}\
              <div className="absolute inset-0 pointer-events-none z-0">\
                {corpsesRef.current.map(corpse => (\
                  <div \
                    key={corpse.id}\
                    className="absolute transform -translate-x-1/2 -translate-y-1/2 rounded-full opacity-60"\
                    style={{ left: corpse.x, top: corpse.y, width: 14, height: 14, backgroundColor: corpse.team === "player" ? "#1e3a8a" : "#7f1d1d" }}\
                  >\
                     <div className="absolute inset-0 w-full h-full bg-black/30 rounded-full" />\
                  </div>\
                ))}\
              </div>\
' src/App.tsx

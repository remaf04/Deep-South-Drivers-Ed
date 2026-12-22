# Deep South Driver's Ed Simulator

Milestone 5: log trucks, deer, rainstorms and flagger-controlled work zones, with AI traffic and an exam scorecard, on a connected route through Mississippi, Alabama, Tennessee and Georgia, with a menu to drive all of it or one state. See `SPEC.md` for the full plan.

```
npm install
npm run dev      # play at the printed URL
npm test         # drives every scenario on the real physics and checks the grading
npm run build
```

| Module | Role |
| --- | --- |
| `src/physics.js` | cannon-es car, pedals, steering, turn-signal stalk |
| `src/network.js` | Route data, hills, lane lookup, traffic-light timing (no rendering) |
| `src/route.js` | Exam scenarios, trip progress, driving instructions |
| `src/traffic.js` | AI drivers: following, 4-way turns, lights, merging (no rendering) |
| `src/hazards.js` | When and where trucks, deer, storms and flaggers appear (no rendering) |
| `src/effects.js` | Draws rain, deer, flaggers and cones |
| `src/vehicles.js` | AI car and log truck models and lamps |
| `src/world.js` | Terrain, pavement, signs, lights, trees and buildings |
| `src/rules.js` | Exam scoring (pure logic) |
| `src/ui.js` | HUD, examiner feedback, scenario menu, scorecard |
| `src/main.js` | Input, fixed 60 Hz loop, cameras, mirror |
| `src/car.js`, `src/audio.js` | Car model and lamps; procedural sound |

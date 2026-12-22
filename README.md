# Deep South Driver's Ed Simulator

Milestone 6: a downtown test with crosswalks, pedestrians, one-way streets, a school zone, delivery vans and parallel parking, plus on-screen controls for phones: a steering wheel you turn and a throttle lever you slide, laid out for holding the phone sideways or upright. It joins the four-state route through Mississippi, Alabama, Tennessee and Georgia, with its log trucks, deer, rainstorms and work zones. See `SPEC.md` for the full plan.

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
| `src/city.js` | Downtown street grid, pedestrians, WALK signals, vans and the parking test (no rendering) |
| `src/downtown.js` | Draws downtown and its pedestrians and vans |
| `src/effects.js` | Draws rain, deer, flaggers and cones |
| `src/vehicles.js` | AI car and log truck models and lamps |
| `src/world.js` | Terrain, pavement, signs, lights, trees and buildings |
| `src/rules.js` | Exam scoring (pure logic) |
| `src/ui.js` | HUD, examiner feedback, scenario menu, scorecard, touch controls |
| `src/main.js` | Input, fixed 60 Hz loop, cameras, mirror |
| `src/car.js`, `src/audio.js` | Car model and lamps; procedural sound |

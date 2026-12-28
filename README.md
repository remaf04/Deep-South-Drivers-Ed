# Deep South Driver's Ed Simulator

Milestone 30: a drive through Mississippi, Alabama, Tennessee and Georgia with AI traffic, log trucks, deer, rainstorms and work zones, plus a downtown test with pedestrians and parallel parking. It now has a railroad crossing, flashing yellow arrows, 4-way stop right-of-way, blind-spot checks and curve advisory signs. Phones get a steering wheel, a throttle lever and a D/R gear button, and swiping the road view looks over your shoulder. Practice Mode gives coaching tips before it takes points; Exam Mode does not. A parking lot course teaches the basics in four guided drills. The DMV road test starts with the examiner's safety check, then a short street route, a 50-foot reverse, a three-point turn, a pull-over and a parallel park. Story Mode links it all in six graded chapters, saves your progress and ends with a driver's license. Tap a deduction on the scorecard to see the moment from above, read what to do instead and practice just that skill, which never counts. The examiner speaks directions, warnings and coaching tips with the device's own voice, and Settings has the volumes, steering feel and text size. A Day / Night switch puts every road test in the dark, with low and high beams (`H` and `N`), oncoming headlights to dim for and deer whose eyes shine back. The dashboard screen becomes a reverse camera with guide lines in R. Free play lets you choose one of ten everyday American vehicles, each with its own size, seat height, turning circle and brakes, and the traffic is made of the same ten. The dashboard radio (`T`) has four stations of original music that the game makes up as it plays, and you hear the tires, the wind, rain on the roof and, stopped at night, crickets. The newest version has a new look: weathered asphalt and dry grass, a sky that shows in paint and glass, fuller trees, guardrails and billboards, wet roads and tire spray in storms only, and a finer cockpit with two dials. Free Cruise opens the whole four-state map without a score or a route: pull off at welcome centers, gas stations and a rest area to switch vehicles or change the time of day. The four states now have their landmarks: a steel river bridge, cotton fields and a neon juke joint in Mississippi, red-clay cuts, a covered bridge and a distant moon rocket in Alabama, a lit tunnel, a painted barn and a mountain overlook in Tennessee, and a courthouse square, a Peach water tower and the Atlanta skyline in Georgia. Cars have curved bodies, shops have real windows and awnings, and the cockpit frame is slimmer. The menu has five tabs. On `Drive` you pick a car, a road and a place to start from in three steps, then the weather, the time of day and one of six cameras (`C` switches them). See `SPEC.md` for the full plan.

```
npm install
npm run dev      # play at the printed URL
npm test         # drives every scenario on the real physics and checks the grading
VEHICLE=ford-f150 node --import ./test/as.js --test   # the same, in another vehicle
npm run build
```

## Install it as an app

Every push to `main` is tested, built and put online by GitHub Pages (`.github/workflows/pages.yml`), once **Settings > Pages > Source** is set to **GitHub Actions**. Open the page on a phone or computer and:

- **iPhone or iPad:** tap Share, then Add to Home Screen.
- **Android, Chrome or Edge:** use "Install as an app" in the game's menu.

It then runs full screen and without a connection. New versions download by themselves and take over while the app is in the background, never during a test.

| Module | Role |
| --- | --- |
| `src/vehicles.config.js` | Every vehicle: its size, its model and how it drives, with presets for sedans, SUVs and pickups |
| `src/garage.js` | Makes the entries of `vehicles.config.js` ready for the game; the student's vehicle, and who drives what in each state |
| `src/looks.js` | What the driver sees of each vehicle from the seat, its wheels, and its outlines at its real size |
| `src/outlines.js` | The outlines of the ten vehicles from the side, front, back and above, as plain numbers in metres |
| `src/coachwork.js` | Builds the bodies from those outlines: skin, glass, grilles, bumpers, mirrors and lamps |
| `src/sculpted.js`, `src/sculpted.camry.js` | The Toyota Camry's body, made by `tools/camry` |
| `src/joinery.js` | Tools for solid parts: cuts openings into a body, sinks panels in, and runs bars along it |
| `src/hardware.js` | What the ten vehicles have in and on them: lamp parts, grille bars, fog lamps and exhausts, as plain numbers |
| `src/lamps.js`, `src/wheels.js` | Headlights and taillights with their covers; tires, rims, spokes and brakes |
| `src/physics.js` | cannon-es car, pedals, steering, turn-signal stalk |
| `src/network.js` | Route data, hills, lane lookup, traffic-light timing (no rendering) |
| `src/route.js` | Exam scenarios, trip progress, driving instructions |
| `src/traffic.js` | AI drivers: following, 4-way turns, lights, merging (no rendering) |
| `src/hazards.js` | When and where trucks, deer, storms, flaggers and the train appear (no rendering) |
| `src/city.js` | Downtown street grid, pedestrians, WALK signals, vans and the parking test (no rendering) |
| `src/stops.js` | The pull-offs: where they are, their level ground, parking spaces and what is solid in them (pure logic) |
| `src/stopsview.js` | Draws the pull-offs: shops, canopies and pumps, signs, parked cars and lamps |
| `src/cruise.js` | Free Cruise: what lies ahead, when the car is parked at a stop, and the way back to a lane (pure logic) |
| `src/quickdrive.js` | Quick Drive: the roads and places to start from, and the weather chosen for a cruise (pure logic) |
| `src/daylight.js` | The four times of day: where the sun stands and its colors (pure data) |
| `src/views.js` | The six camera views, what turns Orbit, and how the view widens at speed (pure logic) |
| `src/menu.js` | The menu's tabs, the three steps of Quick Drive and their map |
| `src/portraits.js` | Takes the menu's pictures of the ten cars |
| `src/storefronts.js` | Shop fronts: recessed windows, displays, signs and awnings, and downtown's trim sheet |
| `src/downtown.js` | Draws downtown and its pedestrians and vans |
| `src/effects.js` | Draws rain, tire spray, dust, deer, flaggers and cones |
| `src/railroad.js` | Draws the railroad crossing, its gates and the train |
| `src/bodies.js` | Painted and beveled parts for vehicles, and the hood and trunk seen from the driver's seat |
| `src/vehicles.js` | Whole vehicles put together at three levels of detail, the log truck, and traffic drawn by model |
| `src/glb.js`, `src/modelshape.js`, `src/nodenames.js` | Turn any `.glb` car into a body for the game: size, direction, wheels, calipers, lights and glass, by the names of its parts |
| `src/modellamps.js`, `src/traffickit.js`, `src/modelfile.js` | Light a model's lamps, make a light version of it for traffic, and read who made it |
| `src/pictures.js` | Textures drawn on canvases: hands them to the graphics chip and frees their memory |
| `src/surfaces.js` | Textures and materials: asphalt, ground, walls, car paint, dashboard grain, and the soft dark where things meet the ground |
| `src/sky.js` | Sky dome, clouds, haze, sun and moon, the sky's reflection in shiny things, and the color grade |
| `src/trees.js` | Trees and bushes, for near and far |
| `src/landmarks.js` | Where the landmarks are, and the ground dug out or raised for them: rivers, cuts, the tunnel, fields (pure logic) |
| `src/scenery.js` | Puts all landmarks into the country map, with kudzu, valley woods and their light at night |
| `src/landmarksview.js` | Draws what is built into the roads: bridges, tunnel, water, cuts, cotton, overhead signs |
| `src/sights.js` | Draws what stands beside the roads: juke joint, diners, courthouse, barn, guitar, monuments |
| `src/horizon.js` | The rocket and the Atlanta skyline, seen from far away |
| `src/kit.js` | Shapes, lettering and night glow shared by the landmarks |
| `src/roadside.js` | Guardrails, overhead interstate signs, mile markers and billboards |
| `src/atlas.js` | Packs many small pictures onto a few big ones, such as all road signs |
| `src/batching.js` | Draws much standing scenery in few goes |
| `src/impostors.js` | Flat pictures that stand in for distant trees and the rocket |
| `src/pool.js` | Dust and spray that use the same memory over and over |
| `src/world.js` | Terrain, pavement, signs, lights, trees, utility poles and buildings |
| `src/rules.js` | Exam scoring (pure logic) |
| `src/coach.js` | Practice Mode: coaching tips and their countdown (pure logic) |
| `src/cabin.js` | The inside of the car: dashboard, gauges, seats, doors and steering wheel |
| `src/cockpits.js` | What sets each car's interior apart: colors, dashboard, screen, console, gear selector, wheel and seats |
| `src/dashboards.js` | Draws the interiors that `src/cockpits.js` describes |
| `src/mirrors.js` | Rearview and side mirrors: cameras that look back |
| `src/lot.js` | The parking lot course: its map, people, cars and the four drills |
| `src/lotview.js` | Draws the parking lot |
| `src/replay.js` | The last seconds of the drive and a copy of the scene at each deduction (pure logic) |
| `src/feedback.js` | What happened and what to do next time, for every deduction (text only) |
| `src/practice.js` | Practicing one mistake: where to start, what to bring back, when it is over (pure logic) |
| `src/picture.js` | Draws the scorecard's pictures from above |
| `src/rearview.js` | The reverse camera, its guide lines and the dashboard screen's size |
| `src/night.js` | How far the beams reach and which cars they would dazzle (no rendering) |
| `src/nightview.js` | Night's stars, glows, halos, headlight beams, reflective paint and pools of light |
| `src/voice.js` | What the examiner says and when, and the device's voice that says it |
| `src/settings.js` | Everything the player has chosen, from volumes to the last Quick Drive, kept on the device (pure logic) |
| `src/story.js` | Story Mode: chapters, saved progress, the single sitting and the license |
| `src/predrive.js` | The examiner's safety check before the drive |
| `src/dmv.js` | The DMV road test: its streets, people, cars and maneuvers |
| `src/dmvview.js` | Draws the DMV's streets |
| `src/ui.js` | HUD, examiner feedback, story and tests on the menu, scorecard, touch controls |
| `src/swipe.js` | Lets menus and cards scroll wherever a finger starts |
| `src/shadows.js` | The sun's shadows: where they are drawn, how finely, and when not |
| `src/puddles.js` | What shows in the puddles of a wet road |
| `src/interiors.js` | The rooms behind the windows downtown |
| `src/post.js` | Motion blur and light bloom, if switched on |
| `src/screen.js` | Fills the strip an iPhone can leave below a game opened from the Home Screen |
| `src/install.js`, `src/sw.js` | Install button, offline copy, automatic updates |
| `src/main.js` | Input, fixed 60 Hz loop, cameras, mirror |
| `src/car.js`, `src/audio.js` | Car model and lamps; procedural sound |
| `src/songs.js` | The four radio stations: songs made up from a seed, note by note (pure logic) |
| `src/radio.js` | The radio's instruments, made with Web Audio |
| `src/screens.js` | How the dashboard screen looks in each car |
| `src/tuner.js` | The dashboard screen's pages, tabs and station buttons |
| `src/ambience.js` | How loud tires, wind, rain and crickets are; the sound of rain and crickets (pure logic) |

## Vehicle models

The game has a body of its own for all ten vehicles. When you drive any of them but the Toyota Camry and the Ram 1500, it uses a finer model by another artist instead:

| Vehicle | Model | Artist | License |
| --- | --- | --- | --- |
| Honda Accord | [2018 Honda Accord](https://sketchfab.com/3d-models/2018-honda-accord-54c227442c4b42dfbaa25e474ad9d736) | [roflowhale](https://sketchfab.com/roflowhale) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Honda Civic | [Honda Civic Sedan](https://sketchfab.com/3d-models/honda-civic-sedan-984ce5b8b71b4290be22b9f5cba78c1c) | [Nieve5677](https://sketchfab.com/niev) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Honda CR-V | [2025 Honda CR-V 1.5 VTEC Turbo CVT](https://sketchfab.com/3d-models/2025-honda-cr-v-15-vtec-turbo-cvt-91c6673859444597bf006a0ef8570005) | [Palma123 JAAT](https://sketchfab.com/palma123.jaat) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Toyota Corolla | [Toyota Corolla 2020](https://sketchfab.com/3d-models/toyota-corolla-2020-6d7d34ee42734d1ab28a6b1f1c5fc4fc) | [ItsDiyor](https://sketchfab.com/ItsDiyor) | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Toyota RAV4 | [2021 Toyota RAV4 Prime Hybrid E-Four](https://sketchfab.com/3d-models/2021-toyota-rav4-prime-hybrid-e-four-411da54827634c5abd462ab4e9e0eb34) | [Ddiaz Design](https://sketchfab.com/ddiaz-design) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| Chevrolet Equinox | [2018 Chevrolet Equinox Premier](https://sketchfab.com/3d-models/2018-chevrolet-equinox-premier-ffb97bdc35e44ce6a03cebc1eef7d025) | [Ddiaz Design](https://sketchfab.com/ddiaz-design) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| Ford F-150 | [2015 Ford F-150 Lariat Super Cab](https://sketchfab.com/3d-models/2015-ford-f-150-lariat-super-cab-a684f94fa7c747dba8f79e8569054578) | [Ddiaz Design](https://sketchfab.com/ddiaz-design) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |
| Chevrolet Silverado 1500 | [2015 Chevrolet Silverado High Country 2500HD](https://sketchfab.com/3d-models/2015-chevrolet-silverado-high-country-2500hd-34a84ae7c5d9473c86e519959850cf6a) | [Ddiaz Design](https://sketchfab.com/ddiaz-design) | [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/) |

All were simplified, repainted and fitted to the game, and the maker's emblems and lettering were removed. Traffic and parked cars keep the drawn bodies, because a downtown street shows dozens at once.

**The four CC BY-NC-SA models are for non-commercial use only.** The game may use them while it is free, shows no ads and promotes no business. If that changes, delete those four files from `public/models` first; the game then draws those cars itself. The changed files in this repository keep the same license, CC BY-NC-SA 4.0, and so must anything made from them.

### The Toyota Camry

The Camry, the school's own car, is the same whether you or others drive it. It was made for this game: `tools/camry` works its shape out from the measured outlines in `src/outlines.js` and writes `src/sculpted.camry.js`. [How to run it](tools/camry/README.md).

### Add a vehicle

1. Put its `.glb` into `public/models`, for example `public/models/nissan-altima.glb`.
2. Add one entry to `VEHICLES` in `src/vehicles.config.js`:

```js
{ id: 'nissan-altima', name: 'Nissan Altima', class: 'sedan' },
```

3. Start or build the game again. The vehicle is in the menu, on the roads, and fetched the first time someone chooses it. From then on it is also there without a connection.

Whatever the entry leaves out comes from its class: `sedan`, `suv` or `pickup`. The top of `vehicles.config.js` explains every number. These are the ones you will want most:

| Setting | What it does |
|---|---|
| `length`, `width`, `height`, `wheelbase` | The real size in metres. Grading, parking spaces and collisions go by it |
| `mass`, `maxEngineForce`, `enginePower`, `maxBrakeForce` | How heavy it feels, how it pulls away and how long it takes to stop |
| `maxSpeedMph` | Where the engine stops pulling |
| `suspensionStiffness`, `suspensionRestLength`, `frictionSlip`, `maxSteerAngle` | Springs, grip and turning circle |
| `targetLength`, `wheelRadius`, `trackWidth`, `turn` | Put a model right that comes out too long, with the wrong wheels, or facing backward |
| `glass` | `'clear'` or, for a model with nothing inside, `'dark'` |
| `isTraffic` | `true`: other drivers use this model too, if it has 32,000 triangles at most. They get it without calipers, interior and pictures |
| `castShadow`, `receiveShadow` | `false` to leave the model out of the shadows |

**What the game does with the file.** It finds out which way is up and which end is the front, and scales the model to its real length. It finds wheels, calipers, lights and glass by their names, such as `WheelFL_tires`, `front_left`, `bone_caliper_BR`, `lights_brakes_glows` or `windiws`. Wheels turn and steer; front calipers only steer. If something is missing, the browser's console says so. Without separate wheels, the car drives as one solid piece. Without lights, the game puts its own small ones on the body. If the file can't be read at all, the game draws the vehicle itself.

**What the file needs**

- `asset.extras` with `author` and `license`, as files from Sketchfab have. The Credits page is filled in from them, and the build stops without them. `changes` says what you changed.
- A material with `paint` or `body` in its name takes the car's color.
- Optional, in `asset.extras`: `lamps` says where the lamps are if the model has no lights with names (see `src/modellamps.js`), and `picture` is the picture for the menu, as a `data:` address.
- Draco compression is fine.

**Before you make it public**, use only models that anyone may share, from the person who made them (part names from another game are a bad sign), without manufacturer logos or badges. `npm test` checks the license (CC BY 4.0, CC0 or CC BY-NC-SA 4.0), the size and the number of triangles. Most files straight from Sketchfab fail it, because they are too heavy for a phone.

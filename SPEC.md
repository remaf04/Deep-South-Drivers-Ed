# Project: Deep South Driver's Ed Simulator

## Tech Stack
- Vite + Vanilla JavaScript (ES Modules)
- Three.js for 3D rendering
- cannon-es for realistic vehicle physics (weight transfer, braking distance, steering)
- Web Audio API for procedural engine hum and turn-signal relay clicks

## Core Driving & Grading Mechanics
- **Starting Score:** 100 points. Failing threshold: below 70 points.
- **Controls:**
  - `W` / `Up Arrow`: Accelerate
  - `S` / `Down Arrow`: Brake / Reverse
  - `A` / `D` or `Left` / `Right Arrow`: Steer
  - `Q` / `E`: Left / Right turn signals (auto-cancels after turn completes)
  - `C`: Toggle camera (Cockpit/Hood view with virtual rearview mirror vs. Chase view)
  - `R`: Reset vehicle onto nearest lane
- **Rule Enforcement & Point Deductions:**
  - **Speeding (> 5 mph over posted limit):** -2 pts per second while speeding.
  - **Rolling Stop / Running Stop Sign:** -15 pts if speed does not reach 0 mph before the white stop line.
  - **Running Red Light:** -25 pts (instant fail warning).
  - **Missing Turn Signal:** -5 pts when changing lanes or turning at an intersection without an active blinker.
  - **Lane Departure / Double Yellow:** -5 pts for crossing solid double-yellow lines or drifting off the paved shoulder.
  - **Collision:** -50 pts (instant exam failure).

## HUD & UI
- Clean, minimal driver's-ed overlay:
  - Digital speedometer (MPH) + current posted speed limit sign icon.
  - Live Exam Score (e.g., `Score: 95/100`) and active blinker indicators.
  - **Examiner Feedback Log:** Toast notifications explaining deductions in real time (e.g., `"-5 pts: Failed to signal lane change"`).
  - **Scenario Selector Menu:** Choose between a full 4-state road trip or individual state driving tests.

## Deep South Regional Zones (Connected Loop)
1. **Mississippi (Delta & Pine Corridor):**
   - Flat terrain, tall loblolly pine trees, rural two-lane highway with double-yellow centerlines, narrow shoulders, 55 mph limit, and rural 4-way stop intersections.
2. **Alabama (Red Clay & County Roads):**
   - Rolling hills with red-clay embankments, speed-limit transition zones (55 mph dropping to 35 mph entering small towns), and county road intersections.
3. **Tennessee (Foothills & Interstate Merge):**
   - Green rolling hills, highway on-ramp acceleration lane requiring safe merging into 65 mph traffic, and curving multi-lane parkways.
4. **Georgia (Suburban Multi-Lane Corridor):**
   - Wide 4-lane divided highway with dedicated center turn lanes, multi-phase traffic lights (including protected green left-turn arrows), and heavier AI traffic.

## Build Rules
- Keep 3D geometry lightweight and procedural (clean low-poly primitives, crisp canvas-generated road signs and lane markings) so the game runs smoothly at 60 FPS in any browser.
- Structure code cleanly into modules (`src/physics.js`, `src/world.js`, `src/rules.js`, `src/ui.js`, `src/main.js`).

## Milestone 1 (playable prototype)
1. A flat test loop with proper U.S. right-hand lanes, double-yellow centerlines, white shoulder lines, and a 4-way stop intersection.
2. Realistic cannon-es car physics with smooth steering, realistic braking distance, working brake lights, and Q/E turn signals with Web Audio clicking sounds.
3. The HUD showing MPH, posted speed limit (45 MPH), live score (100/100), camera toggle (C), and live Examiner Feedback alerts that deduct points for speeding, rolling through the stop sign, or turning without a blinker.
- All geometry procedural (Three.js) with canvas textures for road markings and signs; zero external assets. `npm run dev` runs with no console errors.

## Milestone 2 (four-state route)
- Replace the test loop with one connected loop: Mississippi, Alabama, Tennessee, Georgia, with the road types listed under Regional Zones.
- State welcome signs, regional terrain colors, hills and trees, and signed speed limit transitions.
- Working multi-phase traffic lights and the red-light, lane-change and speed-zone rules those roads need.
- Scenario selector: the full road trip or one state at a time.

## Milestone 3 (traffic and scorecard)
- AI cars that follow lanes, keep their distance, obey stop signs and the multi-phase lights, and yield at the Tennessee merge.
- Hitting another vehicle costs 50 points and ends the exam.
- Final scorecard: result, trip figures, each skill tested and every deduction.

## Milestone 4 (solid obstacles and lane departure)
- Trees, signs, traffic light poles, barricades and buildings are solid; hitting one costs 50 points and ends the exam. Bushes are not solid.
- Crossing a double yellow or median line, or leaving the paved shoulder, costs 5 points, and 5 more for every 4 seconds spent there.

## Milestone 5 (regional road hazards and weather)
- **Controls & HUD:** Add `H` key (and an on-screen HUD button) to toggle headlights and windshield wipers together.
- **Mississippi & Alabama — Logging Trucks:**
  - Slow-moving timber trucks (35–40 mph) travel on 55 mph two-lane highways.
  - Following closer than a 3-second gap deducts 10 points (`Tailgating commercial vehicle`).
  - Passing is only legal in dashed-yellow passing zones using turn signals; passing on a double-yellow costs 15 points, and passing without signaling costs 5 points.
- **Mississippi & Tennessee — Deer Crossings:**
  - Yellow diamond `DEER CROSSING` signs warn of active wildlife zones in wooded corridors.
  - Deer cross the road when the player enters the trigger zone; hitting a deer costs 50 points and ends the exam, while swerving over the centerline triggers the standard lane-departure penalty.
- **Alabama & Georgia — Sudden Southern Rainstorms:**
  - Dynamic weather shifts from clear skies to dark clouds, rain particles, and wet road glare.
  - Tire grip drops by 35% during rain; failing to turn on headlights/wipers within 5 seconds of rain starting costs 10 points (`Wipers on, headlights off`), and driving faster than 10 mph below the posted limit costs 10 points (`Driving too fast for wet conditions`).
- **All States — Construction & Flagger Zones:**
  - Orange diamond work-zone signs, tapered traffic cones, and single-lane closures with a rotating `STOP / SLOW` flagger.
  - Speeding in an active work zone doubles the standard speeding penalty (`-4 pts/sec`), and failing to come to a complete stop on a `STOP` paddle costs 25 points.

### Milestone 5 decisions
- Passing on a double yellow costs 15 in total, with no lane-departure charge on top. Crossing the line without passing a truck costs the usual 5.
- The oncoming lane is free to use in a dashed passing zone, or when a flagger sends you around a closed lane.
- Tailgating allows 3 seconds to open the gap again, and does not apply below 20 mph or while signaling left to pass in a passing zone. The time doesn't count while the student is slowing down for a truck that is slowing or stopped.
- Tailgating and rain charges apply once, and again only after the mistake is corrected and repeated.
- Rain speed means at least 10 mph under the posted limit (5 where it is 25 or lower), with 4 seconds to slow down.
- `H` controls lights and wipers together, so the message reads "Rain: headlights and wipers not on". The wipers themselves sweep only while it rains and for 4 seconds after, and during the safety check.
- Hitting a cone costs 5 points; a run of cones counts once.
- Each work zone always shows the student a STOP paddle first. Limits inside are 35 mph.
- Tennessee's closure is on the interstate, so its right lane merges left instead of sharing the oncoming lane.

## Milestone 6 (downtown city driving)
- **Urban Downtown Zone:** Add a dense city grid section (with buildings, sidewalks, one-way streets, and 25–30 mph speed limits) selectable in the Scenario Menu.
- **Crosswalks & Pedestrians:** Animated low-poly pedestrians crossing at signaled crosswalks; failing to yield costs 20 points, blocking the crosswalk at a red light costs 10 points, and hitting a pedestrian ends the exam.
- **Right Turn on Red & One-Way Rules:** Allow right turns on red after a full 0 mph stop unless a `NO TURN ON RED` sign is posted (`-20 pts`); turning onto a `ONE WAY` street in the wrong direction costs 25 points.
- **School Zones & Double-Parked Delivery Vans:** Flashing school-zone signs enforce a 20 mph limit with doubled speeding penalties; parked delivery trucks with hazard lights require a signaled pass.
- **Room to Park:** No other car follows the student onto the last block. One that is already turning in waits at least 18 meters behind the parking space.
- **Parallel Parking Test:** Include a marked curbside parking spot between two parked cars to complete the city exam without hitting the curb or adjacent bumpers.

### Milestone 6 decisions
- Downtown is its own test in a made-up Georgia city (0.8 miles, 14 blocks). It is not part of the four-state drive.
- Rolling right on red costs 15. Turning at a `NO TURN ON RED` sign costs 20 whether or not the car stopped first. Going straight or left on red is still 25.
- The crosswalk counts as blocked when the car waits on it at a red light. Edging forward to make a legal, signaled right on red is allowed.
- Failing to yield means driving onto a crosswalk while someone is in, or about to step into, the car's path.
- The wrong way on a one-way street costs 25 once each time; the exam goes on and the examiner says to turn around.
- The school zone is always flashing. Speeding there costs 4 points per second.
- Passing a van without a signal costs the usual 5.
- Parking passes after one second at rest with the whole car inside the marked box. A curb touch or a bumper tap under 5 mph costs 10; a harder hit is a collision and ends the exam. Leaving the box uses up a try, and failing three tries costs 20 and ends the test.
- Nobody follows the student onto the parking block, so there is room to back up.
- Touch controls appear on touch screens only. `Back to lane` and `Menu` have buttons too, since a phone has no `R` or `Esc` key.

## Milestone 7 (analog touch controls: throttle slider & steering wheel)
- **Vertical Slide Throttle:** Replace the binary touch Gas button with a vertical spring-loaded throttle slider on the right side of the touch HUD. Dragging upward sets proportional throttle (0.0 to 1.0) so the player can hold steady target speeds; releasing the thumb snaps the slider back to 0.0 (coasting/engine braking), paired with a dedicated Brake/Reverse hold button nearby.
- **Interactive Steering Wheel:** Replace the binary Left/Right arrow buttons with a touch-rotatable steering wheel graphic on the bottom-left of the touch HUD. Dragging around the wheel rotates it proportionally (up to 360 degrees each direction) for fine steering angle control, and releasing smoothly auto-centers the wheel back to 0 degrees.
- **Multi-Touch Support:** Track active pointer IDs independently (`pointerId`) so the player can steer with their left thumb while simultaneously adjusting the throttle slider or tapping blinkers with their right thumb.

### Milestone 7 decisions
- The lever sets how hard the engine pulls, and part throttle fades out as the car speeds up, so each position settles at its own speed: just under a third for 25 mph, just under two thirds for 55. Keyboard gas is unchanged.
- The lever starts at zero wherever the thumb lands and follows the thumb from there, so touching it never makes the car lurch.
- One full turn of the wheel is full steering lock, in proportion. Letting go returns it to center in under a second.
- Each finger keeps the control it landed on until it lifts, even if it slides off. A second finger on the same control is ignored.
- The brake wins when it is held together with the lever.
- Blinkers sit above the brake, for the right thumb, and cancel after a turn once the wheel is nearly centered.

## Milestone 8 (horizontal / landscape touchscreen layout)
- **Viewport & Safe Areas:** Configure `viewport-fit=cover` in `index.html` and use CSS `env(safe-area-inset-*)` padding so phone notches, Dynamic Islands, and bottom gesture bars never cover touch controls or HUD indicators.
- **Landscape Control Positioning:** Under `@media (orientation: landscape)`, anchor the draggable steering wheel in the bottom-left corner, anchor the vertical throttle slider and brake button in the bottom-right corner, and place left/right blinker buttons within easy thumb reach near the steering wheel.
- **Slim Top HUD Bar:** In landscape mode, arrange the speedometer, posted speed limit sign, live exam score, headlights/wipers button, camera toggle, `Back to lane`, and `Menu` buttons along a compact, low-profile top strip so the center windshield remains wide open.
- **Live Orientation Resize:** Listen for `resize` and `orientationchange` events to immediately update the Three.js camera aspect ratio, renderer dimensions, and steering wheel center coordinates when rotating the phone mid-drive.
- **Portrait Hint:** Show a subtle, dismissible "Rotate phone horizontally for wider road view" banner when playing in portrait mode on a touch device, without blocking portrait play.

### Milestone 8 decisions
- The strip also shows the next turn, since the route can't be followed without it. The smallest phones show only the arrow and distance.
- Warnings drop down at the left under the strip and deductions at the right, at most two at a time, so the road stays in view.
- Blinkers sit above the wheel in landscape and above the brake in portrait.
- Turning the phone does not let go of anything: the wheel and lever keep their position, and each finger carries on from where it now is. If the phone itself cancels the touch, that control is released.
- In the driver's-seat view the mirror moves down to stay clear of the strip.
- Tablets and touch laptops get the landscape layout when used by touch. Keyboard play keeps the desktop layout.
- The portrait hint shows for 8 seconds at the start of a drive on phones. Closing it hides it for good on that device.

## Milestone 9 (Deep South realism, blind spots & mobile reverse)
- **Touch Reverse Gear (`D / R` Toggle):** Add a Drive/Reverse gear toggle button next to the throttle slider on touchscreens so the player can use the proportional slider to creep smoothly in reverse during parallel parking.
- **Blind-Spot Shoulder Checks:** Add `Z` / `X` keys (and left/right glance icons near the virtual mirror) to check blind spots; merging onto the Tennessee Interstate or changing lanes without a blind-spot check deducts 5 points.
- **4-Way Stop Right-of-Way:** Enforce U.S. 4-way stop priority (first to stop goes first; simultaneous arrival yields to the right). Cutting off an AI vehicle with right-of-way deducts 10 points.
- **Regional Road Details:**
  - **Mississippi:** Add an active railroad crossing with flashing red lights and lowering gate arms (`-25 pts` for failing to stop; `-50 pts` train collision).
  - **Alabama & Georgia:** Add flashing yellow left-turn arrows at suburban intersections requiring the player to yield to oncoming traffic (`-15 pts: Failed to yield on flashing yellow arrow`).
  - **Tennessee:** Add yellow curve advisory signs (`35 MPH`) on foothill bends (`-5 pts: Unsafe curve speed`).
- **Passing Grace Window:** Allow up to +10 mph over the limit for 5 seconds while legally passing a slow logging truck in a dashed-yellow zone.
- **Mobile Performance:** Use `THREE.InstancedMesh` for trees, cones, and poles, and cull scenery beyond 400m so mobile browsers hold a steady 60 FPS.

### Milestone 9 decisions
- **D / R** is for touch only. It changes over only when the car has stopped, and goes back to D with Back to lane and at the start of a test. In R the lever backs up at up to 11 mph, and the brake button no longer selects reverse. The keyboard is unchanged.
- **Blind spots** are graded wherever a lane-change signal is: lane changes, turn bays, the interstate merge, downtown vans and pulling out to pass. A look counts for 3 seconds after the view swings back. Forgetting both the signal and the look costs 10.
- **4-way stops:** cars that stop within half a second of each other arrived together. The 10 points are lost only when the other car has to give way.
- **Railroad:** it crosses the Delta highway north of the first stop, and a train always comes, once per drive. Crossing the white line while the lights flash costs 25 even after a stop. The gate arms are not solid.
- **Flashing arrows:** Alabama had no traffic lights, so the town's 4-way stop became a signal. The arrow flashes while oncoming traffic has its green, and in Georgia a protected green arrow follows if someone is still waiting. Two oncoming cars always set out as the student arrives. Turning in front of them on the steady yellow costs the same 15.
- **Curves:** the three foothill bends of the interstate have a 35 mph advisory. More than 5 mph over it costs 5, once per bend.
- **Passing grace:** 5 seconds for each truck, counted only while over the usual 5 mph tolerance. The left blinker now stays on during a pass. Above +10 mph, speeding points start at once.
- **Performance:** there were no utility poles, so a power line now follows the two-lane roads. Trees, poles, signs, cones and buildings beyond 400 m are not drawn; trees and poles grow in over the last 80 m so they do not pop. Road, hills and cars stay visible. A phone below 52 FPS lowers its resolution in steps. `F` or the menu checkbox shows the frame rate.

## Milestone 10 (fluid swipe shoulder look & rebalanced grading)
- **Continuous Drag Shoulder Look:** Replace the tap-to-glance buttons on touchscreens with direct horizontal touch-dragging anywhere on the open windshield/sky area. Dragging horizontally rotates the camera yaw fluidly in real time with the finger (up to ±75 degrees), holds that viewing angle while the finger remains pressed, and smoothly springs back to center (0 degrees) when released.
- **Shoulder Check Registration:** Reaching at least 35 degrees of yaw in either direction registers a valid blind-spot shoulder check for that side (remaining valid for 3 seconds after the view springs back to center). Keep `Z` and `X` keys on desktop as smooth-holding equivalents.
- **Rebalanced Point Deductions:** Scale down non-collision point deductions across all milestones so single mistakes are forgiving while still tracked on the live log and final scorecard (passing threshold remains 70/100):
  - **Minor Violations (`-2 pts`):** Missing turn signal, missing blind-spot check (or `-4 pts` if both are missed together), lane departure / double-yellow drift (plus `-2 pts` every 4 seconds), hitting a traffic cone, or unsafe curve speed.
  - **Moderate Violations (`-5 pts`):** Rolling stop at a stop sign, rolling right on red, blocking a crosswalk, tailgating a logging truck, rain headlights/wipers violation, rain speed violation, or failing to yield at a 4-way stop.
  - **Major Violations (`-8 pts` to `-10 pts`):** Passing on a double-yellow (`-8 pts`), turning at `NO TURN ON RED` (`-8 pts`), failing to yield on a flashing yellow arrow (`-8 pts`), failing to yield to a crosswalk pedestrian (`-8 pts`), running a red light (`-10 pts`), wrong way on a one-way street (`-10 pts`), failing to stop for a work-zone flagger or active railroad crossing (`-10 pts`), or failing parallel parking after 3 tries (`-10 pts`).
  - **Speeding Rate:** Reduce continuous speeding penalty to `-1 pt` per second (`-2 pts/sec` in school zones and active work zones).
  - **Collisions (`-50 pts`):** Keep vehicle, pedestrian, deer, train, and solid-object collisions at `-50 pts` (instant exam failure).

### Milestone 10 decisions
- Any touch starting on the open canvas outside the steering wheel, throttle slider, brake, and top HUD buttons controls the free-look camera yaw and ignores a second finger while active.
- Swiping right pans the camera right (checking the right blind spot); swiping left pans the camera left (checking the left blind spot).
- Desktop `Z` / `X` keys now hold the 45-degree glance angle for as long as the key is pressed and spring back on key release, matching the touch behavior.
- All point deductions continue to be itemized individually on the final scorecard so the player sees every mistake even when passing with a high score.
- Dragging a third of the screen's width reaches the full 75 degrees. A look counts from 35 degrees until 3 seconds after the view is centered again.
- A quick tap of `Z` or `X` still completes one look. The on-screen eye buttons remain for mouse users only, and are held like the keys.
- Points the table did not list: ignoring a stop sign without slowing costs 8. Hitting the curb or gently bumping a parked car while parking costs 5.
- Missing both the signal and the look is logged as two separate lines of 2 points.
- Deductions of 8 or more show in red as major violations. Only collisions fail the test on their own.
- These values replace the point values given in earlier milestones.

## Installable web app
- The game installs from the browser to the home screen or desktop, opens full screen and works offline.
- GitHub Pages hosts it. Each push to `main` runs the tests first, and a failing test stops the update.
- New versions change over only while the app is in the background and no test is under way.
- The app icon is drawn in `public/icons/icon.svg`; the PNG sizes are made from it.

## Milestone 11 (proactive examiner coaching tips before deductions)
- **Pre-Deduction Coaching Prompts:** Instead of immediately deducting points on preventable or approaching violations, display a short, high-contrast amber/blue **Coach Tip** banner (`"Coach: Turn on headlights & wipers (H)"`, `"Coach: Signal & check blind spot before merging"`) giving the player a brief correction window before applying the deduction.
- **Situational Trigger Windows:**
  - **Upcoming Intersections & Merges (within 45m):** Prompt to signal and check blind spots before lane changes, turn bays, work-zone merges, or the Tennessee Interstate merge if not already active.
  - **Speed Limit Drops & Advisory Curves (within 50m):** Prompt `"Coach: Slow down to [X] MPH"` when approaching a lower speed zone, school zone, work zone, or 35 mph foothill curve while over the target speed.
  - **Rainstorms & Tailgating:** Show a 4-second coaching prompt (`"Coach: Turn on lights & wipers"` / `"Coach: Increase following distance"`) before charging points.
  - **Lane Drift & Exceeding Speed Limit:** Give a 2-second grace prompt (`"Coach: Center in lane"` / `"Coach: Ease off throttle — limit [X] MPH"`) when first crossing a line or exceeding the 5 mph speeding tolerance before points start deducting.
- **Immediate Violations Unchanged:** Hard safety failures—running a red light, blowing past a stop sign/flagger/active railroad crossing, wrong-way one-way entry, failing to yield to a crossing pedestrian, or any collision—still deduct immediately without a grace delay.

### Milestone 11 decisions
- Coach tips appear in the left warning slot under the top HUD strip (at most one active tip at a time) with a subtle chime and a shrinking progress bar showing the remaining seconds to comply.
- Completing the required action before the bar runs out dismisses the tip cleanly with zero points lost and logs a positive `"Followed coach tip"` counter on the final scorecard.
- Each specific zone or hazard triggers its coaching tip once so a player cannot repeatedly farm or reset the grace window by weaving in and out.
- A `"Coach Tips"` toggle in the Scenario Menu lets the player choose between **Practice Mode (Tips On)** and **Exam Mode (Tips Off — immediate deductions)**.
- The distances are minimums: tips for slower zones, curves, turns and lane changes come 4 seconds ahead at higher speeds.
- Tips for approaching speeds appear only when the car is fast enough to lose points there, more than 5 mph over.
- Exam Mode keeps the few seconds that rain, tailgating and speeding always allowed. In Practice Mode the countdown replaces them.
- Only signals and lane changes the route calls for can be foreseen. A lane change of the driver's own choice is charged at once.
- One tip per speed zone, road, curve, truck and storm. If two problems come together, the second waits its turn and is not charged meanwhile.
- Urgent warnings (trains, STOP paddles, pedestrians, deer, another car's turn) take the tip's place and stop its countdown.
- A signal tip whose bar runs out counts as missed only if the turn or lane change is then made without it.
- Mistakes that were not on the list, such as cones and passing on a double yellow line, are still charged at once.

## Milestone 12 (continuous distance readout)
- **Frame-by-Frame Distance Updates:** Update the next-turn / waypoint distance indicator continuously on every render frame (`requestAnimationFrame`) based on exact vehicle position rather than stepped intervals.
- **Smooth Unit Scaling:** Display miles to two decimal places when far away (e.g., `0.42 mi`), and switch below 1,000 feet to a continuous real-time countdown in feet (e.g., `998 ft`, `997 ft`... down to `0 ft`) using `tabular-nums` CSS so the HUD numbers never jitter horizontally as digits change.

### Milestone 12 decisions
- At a turn, 0 ft is the front bumper at the stop line. For a merge, the parking space and the finish it is the middle of the car, which is what the test checks.
- The distance follows the car as it is drawn, between physics steps too, so it stays smooth on fast screens.
- It holds at 0 ft through the intersection, and goes up again when the car backs up.
- The number is right-aligned in a fixed width, so the unit never moves.

## Milestone 13 (progressive brake slider & smooth braking curve)
- **Vertical Brake Slider (Touch):** Replace the binary touch Brake button with a vertical spring-loaded brake slider next to the throttle slider. Dragging sets proportional brake force (`0.0` to `1.0`) so the player can feather the brakes smoothly into stop lines and curves, snapping back to `0.0` on release.
- **Progressive Brake Pedal Curve:** Apply a non-linear response curve (`brakeForce = Math.pow(input, 1.6)`) so the first half of slider travel gives fine, gentle deceleration while full travel provides maximum emergency stopping power.
- **Smooth Keyboard Brake Ramp:** When holding `S` or `Down Arrow` on desktop, ramp brake pressure smoothly from `0.25` to `1.0` over `0.45 seconds` instead of instant full lockup, allowing short taps to shed speed gently.

### Milestone 13 decisions
- Like the throttle lever, the brake lever starts at zero wherever the thumb lands and follows the thumb's vertical drag so touching it never causes a sudden jolt.
- Dragging downward from the touch point increases brake pressure (mimicking pushing a brake pedal down); dragging upward does nothing.
- Brake still overrides throttle when both levers are held simultaneously, and `D / R` gear switching still requires the car to be stopped (`0 mph`).
- Full braking takes about 80 px of thumb travel, and less when the thumb lands near the bottom of the screen, so the full brake can always be reached.
- The gas keeps pulling until the brake lever is actually pushed down. A thumb resting on it at zero changes nothing.
- The curve applies to the keyboard too, so a key press starts at about 11% of full braking.
- Brake and gas levers are the same height, side by side. The D / R button stands beside them, and in portrait the blinkers sit above the wheel.

## Milestone 14 (direct-position tap & slide for gas and brake levers)
- **Absolute Track Mapping:** Update both the vertical throttle slider and vertical brake slider so touching anywhere along a slider's track immediately jumps the handle and input value (`0.0` at the bottom edge to `1.0` at the top edge) to that exact tap point, superseding the Milestone 7 and Milestone 13 "start at zero wherever the thumb lands" rule.
- **Continuous Slide Adjustment:** Dragging up or down while holding continuously adjusts the throttle or brake percentage to follow the thumb's vertical position along the track; lifting the finger snaps the lever back to `0.0`.
- **Visual Reference Ticks:** Add subtle horizontal tick marks at `25%`, `50%`, and `75%` along both slider tracks so the player can consistently tap target cruising speeds or gentle braking pressures by muscle memory.

### Milestone 14 decisions
- Both levers map `0.0` at the bottom of the track and `1.0` at the top of the track (dragging upward increases pressure on both gas and brake).
- Brake still overrides throttle when both levers are held simultaneously, and `D / R` gear switching still requires the car to be stopped (`0 mph`).
- Independent `pointerId` multi-touch tracking and the Milestone 13 progressive brake curve (`Math.pow(brakeInput, 1.6)`) remain unchanged.
- The handle is slim and centered on the thumb. The last 8 px at each end of a track count as exactly 0% and 100%.
- After a `D / R` change, a thumb still on the gas must move before it pulls again. If the phone is turned, a held lever keeps its value and goes on from there.

## Milestone 15 (responsive thumb steering wheel ratio)
- **Tighter Steering Ratio:** Change the touch steering wheel's full-lock rotation from `360°` to `135°` in each direction (superseding the Milestone 7 "one full turn of the wheel is full steering lock" rule) so normal street turns and parallel parking require comfortable thumb movement instead of excessive rotation.
- **Smooth Center-to-Lock Curve:** Apply a gentle progressive steering curve (`Math.sign(norm) * Math.pow(Math.abs(norm), 1.25)`) so small movements near `0°` stay steady for highway lane-keeping while turning toward `±135°` reaches full front-wheel lock smoothly.
- **Visual Lock Indicator:** Add subtle tick marks or rim highlights at `±135°` on the steering wheel graphic so the player can feel and see when full steering lock is reached, and auto-cancel blinkers once the wheel returns within `15°` of center after a turn.

### Milestone 15 decisions
- Rotating the on-screen wheel `135°` left or right outputs `100%` steering angle to the physics engine; dragging past `135°` clamps the visual wheel cleanly at `±135°` without wrapping around or losing touch tracking.
- Release auto-centering speed remains fast (under `0.5 seconds` back to `0°`), and desktop keyboard steering remains unchanged.
- The wheel turns from wherever the thumb takes hold, so touching it never makes it jump. Past the lock, turning back answers at once.
- At the lock, that side's mark and the rim's edge turn amber. "After a turn" means the car's heading has changed by about 60°.
- The 15° rule is for the touch wheel. Keyboard steering and its blinker rule are unchanged.

## Milestone 16 (realistic U.S. driver's-seat first-person view)
- **True Rear-Facing Virtual Mirror:** Point the rearview mirror's secondary camera 180° backward (`rearCam` facing out the back window, mirrored horizontally like a real mirror) and tuck it cleanly into the top windshield header right beneath the top HUD strip so it doesn't float in the middle of the glass.
- **Align 3D Cockpit Wheel to Driver's Seat (or Hide on Touch):** Move the 3D cockpit steering wheel and instrument binnacle to the left driver's side (`x = -0.38m`) directly in front of the driver camera—and hide the 3D wheel when touch controls are active so it never duplicates the on-screen touch steering wheel.
- **Proper Hood & Lane Alignment:** Narrow and lower the visible front hood so it aligns with the left and right edges of the right-hand driving lane (`x = -0.38m` camera offset), making it intuitive to keep the left hood edge inside the double-yellow centerline and the right edge inside the white shoulder line.
- **Slim, Translucent A-Pillars & Windshield Header:** Make the left and right A-pillars thin and semi-transparent (`opacity: 0.45`) with a slim dark windshield header at the top, keeping the left lane and blind-spot sightlines clear.
- **Wide FOV & Head Stabilization:** Set first-person FOV to `68°` and add light spring smoothing to chassis pitch/roll so hills and bumps don't jitter the horizon, while keeping swipe-to-look yaw immediate.

### Milestone 16 decisions
- The rearview mirror camera renders a true rear-facing view (horizontally flipped so left-side traffic appears on the left of the mirror) and hides when swiping to check blind spots so it doesn't clutter the side view.
- On touchscreen devices, the 3D cockpit steering wheel is hidden in first-person view to prevent visual overlap with the semi-transparent touch steering wheel; desktop keyboard players still see the turning 3D wheel aligned in front of the left driver's seat.
- Keep the `28 FPS` / FPS counter tucked neatly into a corner above the iOS home bar so it never overlaps the bottom gesture indicator.
- The mirror picture is framed by the car's own back window and headrests, so it cannot be mistaken for the road ahead.
- Held upright, the phone keeps its wider view (up to 82°) and the mirror hangs right of the examiner's cards. Messages move below it.
- The hood is as wide as the real car. Its nose is lowered so that in the middle of a lane both lane lines run just outside its front corners.
- Turning the car and looking around are immediate. Only pitch and roll are smoothed.
- Phones draw a smaller mirror picture, on every other frame, to keep the frame rate up.

## Milestone 17 (complete enclosed 3D car interior & working side mirrors)
- **Full Enclosed 3D Cabin:** Build a complete low-poly sedan interior around the left-seat driver camera (`x = -0.38m`, `y = 1.18m`), replacing the disconnected floating dash/pillars from Milestone 16 with a solid roof/headliner, left and right doors with window frames, solid B-pillars, a full wrap-around molded dashboard with illuminated gauges and center screen, a center console with gear shifter, and a sculpted passenger seat with headrest visible when looking right.
- **3D Cockpit Steering Wheel (Always Visible):** Render a detailed 3D steering wheel with spokes and steering column directly in front of the left driver's seat, rotating smoothly with the front wheels (kept visible on touchscreens too, with the semi-transparent touch wheel positioned cleanly in the bottom-left corner).
- **Realistic Windshield-Mounted Rearview Mirror:** Mount the rearview mirror on a physical stalk attached to the top-center of the windshield header (`x = 0.0m`, `y = 1.44m`) angled slightly toward the driver, displaying a true rear-facing view (`yaw + 180°`, horizontally flipped) out the back window.
- **Working Left & Right Side-View Mirrors:** Mount 3D side-mirror housings on the exterior of the left and right doors, each fitted with a live rear-quarter render target (`45°` outward-rearward view) so checking mirrors before lane changes works naturally.
- **Seamless Hood & Wipers:** Connect the front hood cleanly to the base of the windshield with animated wipers and proper `68°` FOV head stabilization.

### Milestone 17 decisions
- To keep mobile frame rates smooth, render the center rearview mirror at `256×128` and the left/right side mirrors at `160×128` (updating side mirrors every second frame).
- Keep the rearview mirror, side mirrors, and full cabin geometry visible when swiping left or right to check blind spots so panning naturally reveals the door frame, side mirror, passenger seat, and B-pillar.
- The rearview mirror hangs at the center of the windshield header at about `1.32 m`. At `1.44 m` it would sit in the roof, behind the HUD strip.
- The side mirrors look back along the car, turned 18° outward with a view 45° wide, so they show the next lane. A sliver of the car's own side shows along the inner edge.
- Phones draw at most one mirror per frame, and mirrors that are off the screen are not drawn.
- Held upright, the phone is too narrow for the real mirrors, so the center picture also hangs below the speed sign until the driver looks aside.
- The windshield pillars are solid and slim. The speedometer, rev counter, blinker and headlight lamps, shifter and center screen are live.
- Looking in a mirror does not count as a blind-spot check.

## Blind-spot timing (after the first real drives)
- A look over the shoulder counts for **6 seconds** instead of 3, longer than a coaching tip runs, so a driver who follows the tip has time to change lanes.
- **Practice Mode:** a lane change without a look brings up "Check your left blind spot now" with a 4-second countdown. Points are lost only if the driver still does not look, or already ignored a tip for that lane change.
- **Exam Mode** still charges a missing look at once. A missing blinker is charged at once in both modes, because signaling afterwards warns nobody.

## Milestone 18 (parking lot fundamentals & low-speed drills)
- **Parking Lot Training Course (Scenario Menu Option):** Add a dedicated suburban shopping-center parking lot scenario with painted yellow parking stalls, driving aisles, light poles, shopping cart corrals, cone courses, and slow-moving lot pedestrians/carts.
- **Smoothness & Low-Speed Etiquette Grading:**
  - Enforce a `15 MPH` parking lot speed limit (`-2 pts` for exceeding `20 MPH`).
  - Track **Pedal Smoothness** (jerky full-throttle launches or abrupt emergency stops without a hazard deduct `2 pts: Jerky pedal control`).
  - Require yielding to walking pedestrians and backing AI cars (`-8 pts: Failed to yield in parking lot`) and penalize diagonal cutting across empty painted stalls (`-5 pts: Cut across parking stalls`).
- **Guided Parking Lot Drills (Sequential Checkpoints):**
  1. **Straight-Line Tracking & Bumper Stop:** Drive straight down a painted line and stop with the front bumper within `2 feet` of a stop bar without crossing it.
  2. **Serpentine & Four-Corners Loop:** Weave smoothly through a cone slalom without clipping cones (`-2 pts/cone`), then complete a 4-corner aisle loop with early turn signals and full stops at aisle ends.
  3. **Forward & Reverse Stall Parking:** Pull forward into a marked 90-degree stall, back out safely (checking blind spots), and reverse straight into an opposite stall using mirrors and rear shoulder checks.
  4. **Cone Parallel Parking Setup:** Practice parallel parking between two cone bays with visual alignment markers before facing live street traffic.

### Milestone 18 decisions
- Touching a parking lot curb or cone under 5 mph deducts 2 points and lets the student continue; hitting a light pole, cart corral, parked car, or pedestrian ends the drill (`-50 pts`).
- Reversing in any drill or test requires a blind-spot scan (swiping/looking over the shoulder) before moving backward; failing to look deducts 2 points.
- The four drills run in order as one test. `R` goes back to the start of the current step (or to a missed bumper stop, until the first cone); lost points stay lost.
- The parking bay between the cones is 28 ft (8.6 m) long. With 25 ft, a well-steered car still brushed a front cone.
- A cone always costs 2 points. A curb costs 2 under 5 mph and 5 above. Going round a slalom cone on the wrong side costs 2, and so does leaving the drill 1 line by more than a meter.
- Speeding on the lot costs 2 after a second over 12 mph, and again every 3 seconds. A jerk is a gas pedal pressed over 92% for 0.6 seconds from below 7 mph, or a brake over 90% for 0.35 seconds above 5 mph (eased on December 29, 2026). It is charged at most once every 6 seconds, and never within 1.5 seconds of someone being in the way.
- The blinker must be on 5 m (16 ft) before the bar at each aisle end.
- A key has no half way, so on the lot a held `W` or `S` presses its pedal gently for the first 1.8 seconds. With someone in the way the brake key is at full strength.
- **Looking before reversing** counts either shoulder, lasts 6 seconds like any look, and applies in every test. In Practice Mode a tip gives 4 seconds to make up for it.
- In reverse, the driver's view turns up to 150 degrees, enough to look out of the rear window.

## Milestone 19 (pre-drive safety check & DMV road test maneuvers)
- **Phase 1 — Interactive Pre-Drive Safety Check:** Before moving at the start of the DMV Exam (or standalone Practice Drill), run a guided 4-step cabin checklist with clickable/key prompts:
  1. **Cabin Prep:** Fasten seatbelt, adjust seat height, and confirm mirrors (`B` key / HUD button).
  2. **Lights & Signals:** Test left blinker, right blinker, brake pedal, headlights/wipers (`H`), and hazard lights (`X` / HUD button).
  3. **Vehicle Controls:** Test horn (`G` / HUD button), defroster toggle, and release parking/emergency brake (`P` / HUD button).
  4. **Hand Signals:** Quick-select arm signals (Left Turn, Right Turn, Stop) via a compact popup selector when prompted by the examiner.
- **Phase 2 & 3 — DMV Road Test Maneuver Gauntlet:** Connect a short residential/commercial test loop (with limit-line stops, pedestrian crosswalks, and right-of-way yields) directly into three graded DMV maneuvers:
  1. **50-Foot Straight Reverse:** Back up `50 feet` along a curb without hitting it (`-5 pts` curb touch) while maintaining a rearward shoulder look.
  2. **Three-Point Turn (K-Turn):** Turn around completely on a narrow two-way residential street using forward and reverse gears in 3 legs without mounting either curb (`-5 pts` curb touch, `-2 pts` missing turn signals).
  3. **Curbside Pull-Over & Parallel Park:** Signal, pull over within `12 inches` of the curb, set the parking brake, and complete a final parallel park.

### Milestone 19 decisions
- Completing the Pre-Drive Safety Check without mistakes awards a `+5 pt` readiness bonus (capped at `100/100`) and unlocks the engine to shift into Drive; skipping steps deducts `2 pts` per missed item.
- Mobile touch HUD adds compact icon buttons for **Horn**, **Hazards**, and **Parking Brake** inside an expandable "Controls" drawer so the main driving screen stays uncluttered.
- Skipping costs 2 points per step, not per item, following the implementation request. At most 8 points are lost this way.
- The score never goes above 100, so the `+5` bonus is a cushion: it covers the first 5 points lost on the drive. A wrong arm signal can be tried again, but the bonus is gone.
- `X` means the hazard lights only during the check. While driving it still looks right, and `J` switches the hazards. `V` is the defroster. `B` does the seatbelt, seat and mirrors in turn. `1`, `2` and `3` pick an arm signal.
- The horn, hazards, defroster and parking brake work in every test. The car does not move with the parking brake on, and a message says why. The Controls drawer opens by itself for the check and closes again once the car drives.
- The check runs before the DMV road test and as a separate practice drill. The other tests start as before.
- **Route:** Commerce St to an all-way stop, where another car goes first; Oak St to a second one, at Maple St, with another car to let go; Maple St for the reverse and the three-point turn; back through the same stop and along Oak St; then Commerce St for the pull-over and the parallel park. Speed limit 25 mph, two pedestrians to let across.
- **50-foot reverse:** a look over the shoulder counts for 6 seconds, so a slow reverse needs a second look (`-2`). Drifting more than 1.7 m from the curb costs 2.
- **Three-point turn:** the left signal is due at the start (`-2`), and more than 3 moves costs 2.
- **Pull-over:** setting the parking brake asks for the examiner's measurement. More than 12 inches from the curb is a miss (`-2`).
- A curb always costs 5 here, at any speed.
- There is no Story Mode yet. Each finished test sends an `examfinished` event with its id, result and score, which a Story Mode can use to start the next one.

## Milestone 20 (Story Mode progression & cumulative grading)
- **Career / Story Mode (Scenario Menu Option):** Add a `"Start Story Mode (Student to Licensed)"` option to the Scenario Menu alongside the existing free-play individual route/state selector so players can either play sequentially or jump into any standalone route anytime.
- **6-Chapter Progressive Curriculum:**
  1. **Chapter 1 — Parking Lot Fundamentals:** Basic vehicle control, bumper placement, serpentine cones, and stall parking (Milestone 18).
  2. **Chapter 2 — Pre-Drive Check & DMV Maneuvers:** Cabin safety check, 50-ft straight reverse, 3-point turn, and curbside pull-over (Milestone 19).
  3. **Chapter 3 — Mississippi Delta & Pine Corridor:** Rural two-lane highways, 4-way stop right-of-way, railroad crossing, logging truck passing, and deer crossings.
  4. **Chapter 4 — Alabama Red Clay & Small Towns:** Rolling hills, sudden speed-limit drops, flashing yellow left-turn arrows, and sudden rainstorms.
  5. **Chapter 5 — Tennessee Foothills & Interstate Merge:** Advisory speed curves, on-ramp acceleration, blind-spot Interstate merging, and lane-closure work zones.
  6. **Chapter 6 — Georgia Suburban & Downtown Final Exam:** Heavy multi-lane corridors followed by the dense downtown city grid (pedestrian crosswalks, one-way streets, school zones, and final parallel park).
- **End-of-Chapter Grading & Progression:**
  - Completing each chapter pauses the drive and shows an **Examiner Chapter Report** with that chapter's score (`0–100`), itemized deductions, and a `"Continue to Chapter [X+1]"` button (or `"Retry Chapter"` if below `70/100`).
  - Save chapter completion status and best scores in `localStorage` so players can resume their Story Mode progress later.
- **Full-Sitting Average Grade (Final Graduation Certificate):**
  - Track whether all 6 chapters were completed in one continuous sitting (`sessionRun`).
  - Upon completing Chapter 6, calculate the **cumulative average score** across all chapters (`sum of chapter scores / 6`), display a **Deep South Driver's License / Graduation Summary** with letter/numerical grade, total violations, and a `"Single-Sitting Run"` badge if finished in one go.

### Milestone 20 decisions
- Failing a chapter (`< 70/100` or a `-50 pt` collision) in Story Mode lets the player retry that specific chapter immediately without resetting earlier chapters, though retrying resets the `"Single-Sitting Run"` badge for that session.
- Free-play mode (selecting individual states, Parking Lot, DMV Test, or Downtown directly from the Scenario Menu) remains completely unlocked at all times.
- **Single sitting:** Chapters 1 to 6 in order without a failed chapter, a retry, a trip to the menu or closing the game. Following the implementation request, exiting to the menu ends it. Starting over at Chapter 1 begins a new one.
- During a chapter the menu button pauses and asks first, because leaving restarts the chapter next time and ends a single sitting.
- **Chapter 6** is the Georgia route and then downtown, with a pause in between. Both share one score and one report, and a retry starts at the Georgia route.
- **Chapter 2** is the whole DMV road test, including the parallel park at the end.
- **The average** uses the scores of the run itself in a single sitting, and otherwise the best passing score of each chapter. It is shown to one decimal. A is 90 and up, B 80, C 70. Passing every chapter needs 70, so no license is below a C.
- **Total violations** counts the attempts behind those scores. A stretch of speeding is one violation.
- Practice Mode is allowed, and the license says which mode was used.
- A chapter that was passed can be retried from its report. A better score replaces the saved one; a worse one or a failure changes nothing.
- "Start over" asks once more, goes back to Chapter 1 and keeps the best scores and the license. A license with the badge is not replaced by one without it.
- Free play does not count for the story. Progress is saved on the device only.

## Milestone 21 (Chapter 2 signage/curb & cabin detail polish)
- **Chapter 2 Stop Sign Placement:** Ensure every stop-controlled turn in Chapter 2 (DMV Road Test) displays a visible red octagonal `STOP` sign mounted on the right-hand side of the lane next to the white limit bar, removing any orphaned bare poles.
- **Visible 3D Curbs & Sidewalks:** Render raised 3D concrete curbs (`0.15m` height with a beveled edge) and adjacent sidewalks along the Chapter 2 residential and commercial streets—including the blue curbside pull-over zone and parallel parking bay—so the `12-inch` pull-over distance is clearly visible.
- **Driver-Canted Infotainment Screen:** Angle the center dashboard infotainment display `15°–20°` toward the left driver's seat (`x = -0.38m`) so the navigation arrow and prompt text face the driver cleanly.
- **Contained Windshield Wipers:** Shorten the wiper blades and constrain their sweep arc so they stay strictly within the front windshield glass below the hood cowl without extending across the A-pillars or exterior side-view mirrors.

### Milestone 21 decisions
- Keep the raised Chapter 2 curb solid (`-5 pts` curb touch penalty per Milestone 19) and contrast its light concrete color against the dark asphalt road and green grass verge so distance to the curb can be judged reliably from the driver's seat and right side mirror.
- The stop signs in Chapter 2 stand 1.86 m high at the center, lower than on a real street, so the rearview mirror doesn't cover them on the way to the bar. Three of them would be seen edge-on from the other street, as a bare pole, so they stand only while the student is on their own street.
- The curb is 24 cm wide with a 3.5 cm bevel. Its foot is where it was, so distances and the curb penalty are unchanged, and the car can still climb it.
- The center screen turns 18° toward the driver. It used to be turned 10° the other way.
- The wipers are 0.6 m long, and `src/wipers.js` works out how far they may swing before a tip would leave the glass.
- The screen and wipers are part of the car, so they change in every chapter.

## Milestone 22 (Mistake replays & targeted practice)
- **Mistake Pictures:** Tapping a deduction on the scorecard opens a small top-down picture of that moment, drawn from above with the student's car always pointing up. It shows:
  - Road edges, lane lines, stop bars and signs or signals near the car.
  - The student's car, with the path it took over the last 5 seconds.
  - Nearby cars and pedestrians, with arrows for the ones that were moving.
  - The spot where the points were lost, marked in red.
- **What To Do Instead:** Under each picture, two short lines say what happened and what to do next time (e.g., `"You rolled through at 6 mph."` / `"Stop fully until you read 0, then go."`). Every type of deduction gets its own advice.
- **"Practice This" Button:** Each mistake that can be repeated has a button that starts the player shortly before that spot, on the same map.
  - In the parking lot and DMV test, it starts the drill where the mistake happened.
  - On the road and downtown, it starts about 10 seconds of driving before the mistake.
  - Practice ends after that one skill, then offers **Try Again** or **Back to Scorecard**.
- **Practice Never Counts:** Practice doesn't change the score, best scores, story progress, license or single-sitting badge. Coaching tips are always on, and a `PRACTICE` label stays on screen.
- **Second Stop Sign:** Add a STOP sign on the far side of the first Chapter 2 intersection, so one is in view while the driver waits at the bar.

### Milestone 22 decisions
- Repeated per-second deductions, such as speeding, share one picture, taken when the first point was lost.
- Traffic in practice is new each time, not an exact copy of the original moment.
- For rain, deer, trains and yielding mistakes, practice brings back the same kind of situation. If the game can't do that reliably, the button is hidden for that mistake.
- Skipped safety-check steps have no picture. Their button opens the safety check practice.
- Pictures last until the next test starts and aren't saved on the device.
- Recording must not lower the frame rate.
- The button is hidden for a pedestrian mistake where the route goes straight on (nobody has to cross in front of the student there), and for a log-truck mistake with too little road left to meet the truck again.
- At 55 to 70 mph, 5 seconds of path is longer than the picture, so it shows the last part of it.
- Practice for a red-light mistake holds the light red until the student is close, then lets it change as usual. Rolling a right turn on red or stopping on the crosswalk is not a pass there either.
- If the situation never came up, the card says so instead of calling it right.
- The menu button and Esc during practice go back to the scorecard. Practicing from a chapter report does not end a single-sitting run.
- The far-side STOP sign comes and goes out of the student's view, like the other two, so it is never a bare pole seen from Oak St.

## Milestone 23 (Examiner's voice & settings)
- **Examiner's Voice:** The device's built-in voice reads the examiner's directions aloud, with no audio files.
  - Each turn is spoken twice: once early with the distance (`"In 500 feet, turn left at the stop sign"`), and once close (`"Turn left at the stop sign"`).
  - In the parking lot and DMV test, each step is spoken once when it starts, including the safety check.
  - Urgent warnings (deer, train, flagger, pedestrian) are spoken at once and interrupt anything else.
  - Coaching tips are spoken in Practice Mode only.
  - Deductions are not spoken. The chime and the message on screen stay as they are.
- **Settings Screen:** A **Settings** button on the main menu, and one on the pause card. It has:
  - **Voice:** on or off, with a **Test voice** button.
  - **Volume:** separate sliders for game sounds and voice.
  - **Steering:** Gentle, Normal or Quick, for both the on-screen wheel and the keyboard. Normal is exactly today's feel.
  - **Text Size:** Normal or Large, for the signs, messages, menus and scorecard.
  - **Show Frame Rate:** moved here from the main menu.
  - **Reset Settings:** back to the defaults, without touching story progress.
- **Pause:** In every mode, Esc or the menu button pauses the drive with **Keep Driving**, **Settings** and **Leave**. Today only Story Mode asks first.

### Milestone 23 decisions
- The voice starts turned on. `M` mutes the voice as well as the game sounds.
- Game sounds get quieter while the voice is speaking.
- The voice uses plain words: no key names, and "miles per hour" instead of "mph".
- A direction that is out of date is dropped, never spoken late.
- If the device has no English voice, the voice setting is turned off and says why. Everything spoken is also on screen, so nothing is lost.
- Settings are saved on the device and apply right away, even in the middle of a drive.
- Steering and text size don't change the scoring or what counts toward the license.
- Large text must not cover the road, mirror or controls on a phone. Where it can't fit, that one item stays at its normal size.
- Coaching Tips stays on the main menu, because it changes how a test is graded.
- During practice from the scorecard, **Leave** goes back to the scorecard.
- The early call comes at 500 feet in town and 1,000 feet at 45 mph and up. The close one comes about 4.5 seconds before the line, and at least 150 feet from it. Where streets are too short for both, only the close one is spoken.
- Directions that aren't turns, such as merging or driving to the finish, are spoken once.
- Every warning that asks the driver to stop now is spoken, such as "The other car goes first". Milder advice, such as a school zone, stays on screen only.
- A sentence cut off by a warning is spoken again afterward, if it still holds.
- Steering changes how fast the wheels turn for keys, and how the on-screen wheel answers near its middle. Full lock is the same for all three.
- Esc on the pause card keeps driving, and Esc closes the settings.
- On a phone held sideways, the speed, score and speed limit in the top strip stay at their normal size.

## Milestone 24 (Night driving)

- **Day / Night Switch:** A switch above the free-play tests on the main menu. Night works on every road route: the four-state road trip, Mississippi, Alabama, Tennessee, Georgia and Downtown Georgia. The choice is remembered on the device.
- **How Night Looks:** A dark blue sky with stars and a moon, lit house and store windows, and just enough moonlight to see the shape of the land.
  - The road ahead is lit by the student's headlights. Lane lines, signs, cones and the crossbuck are reflective: they shine back in the beams and stay dim outside them.
  - Other cars have headlights and taillights, so they show up as lights before the car itself can be seen.
  - Traffic lights, the railroad crossing lights and the turn signals glow. Flaggers wear reflective vests and hold a lit paddle.
  - Downtown has streetlights and lit storefronts. Crosswalks are always under a light, so people waiting to cross can be seen.
- **Night Rain:** The storms in Alabama and Georgia still come. Clouds hide the moon and stars, rain shows in the beams, and wet roads reflect lights softly.
- **Low & High Beams:** `H` turns the lights on and off as it does now, and `N` switches between low and high beams. On a phone, a high-beam button appears beside the lights button at night.
  - Low beams light about 200 feet of road. High beams light about 400 feet.
  - The usual blue high-beam symbol shows on the dashboard, and beside the speed on the screen.
- **New Rules (Night Only):**
  - **Headlights Off (-5 pts):** driving more than 5 seconds without headlights.
  - **Failed to Dim (-3 pts):** high beams still on within 500 feet of an oncoming car, or within 300 feet behind a car ahead. Counted once for each car.
  - **High Beams in Town (-3 pts):** high beams on for more than 5 seconds downtown, where the streets are lit. Counted once for each test.
  - High beams are never required, but the scorecard gets a **Beam use** line.
- **Oncoming Glare:** Oncoming cars dim their lights for the student. If the student doesn't dim first, they flash theirs once as a reminder before points are lost.
- **Deer at Night:** Deer are hard to see outside the beams. Their eyes shine back first, farther away with high beams than with low.
- **Coaching & Voice:** Practice Mode gives tips such as `"Dim your high beams"` and `"Empty road. Use your high beams"`, and the examiner's voice reads them aloud.

### Milestone 24 decisions
- Night is free play only. Story Mode, the license and saved progress don't change, and Story Mode is always in the daytime.
- The parking lot training, the DMV road test and the safety check stay in the daytime, whatever the switch says. Their menu entries say so.
- The new rules never apply in daytime. Using high beams then costs nothing.
- The student starts with the headlights off, because turning them on is part of the test.
- In night rain, one mistake is charged once: driving without headlights doesn't cost points under both the night rule and the rain rule. High beams in rain bring a coaching tip, because they reflect off the drops.
- On the interstate, oncoming cars across the wide median don't count for the dimming rule. Cars ahead in the same direction do.
- Cars stopped at a cross street or parked at the curb don't count for the dimming rule.
- Driving faster than the headlights can show brings a coaching tip, not a deduction, because the posted limit doesn't change at night.
- Every hazard is fair: at the speed limit with low beams, a driver who is watching can always stop in time for deer, people, flaggers, vans and the train.
- Dimming for a car hidden by a hill or a bend isn't judged until that car can be seen.
- Mistake pictures, advice and **Practice This** cover the new rules, and practice stays at night. The pictures are drawn in daytime colors so they are easy to read.
- Only the student's headlights really light the road. Other cars, streetlights, windows and signs use glow effects that cost very little.
- The daytime tests must run exactly as fast as before. If night can't hold a smooth frame rate on a device, it lowers its own detail (mirrors, stars and glow first), never the road or the hazards.
- The dark parts must stay readable on a phone in a bright room, so night is never fully black.
- It is built in this order, with tests at each step: Mississippi and Tennessee, then Alabama and Georgia with rain, then downtown. It goes live when all of them are done.
- Downtown uses only the High Beams in Town rule. The dimming rule doesn't apply there, so one mistake is never charged twice.
- Points for not dimming come after about 2 seconds of high beams in the other driver's eyes. An oncoming car flashes well before that.
- The headlight rule starts over once the lights are turned on, so turning them off again later counts as a new mistake.
- The lot, DMV and safety check entries say "(daytime only)" while the switch is on Night.
- Practice from the scorecard starts with the low beams on, except when practicing the headlight rule itself.
- When night can't hold a smooth frame rate, the mirrors refresh less often first, then the stars and beam haze go, then the reflections on wet roads, and only then the picture gets softer.

## Milestone 25 (Bigger dashboard screen & reverse camera)

- **Bigger Dashboard Screen:** The center screen grows from 22 x 11 cm to about 26 x 15 cm: a little wider and clearly taller, the shape of a modern car's screen.
  - It should look like part of the car: a thin, even dark frame with rounded corners, set into the dashboard instead of floating above it. The air vents and center console around it are resized to fit.
  - It grows downward and toward the passenger side. Its top edge stays no higher than now, so it never covers the road, and it doesn't touch the steering wheel or gauges.
  - It keeps its 18-degree turn toward the driver (until the fixes after Milestone 31, when it began to face straight back). Directions get a bigger arrow and larger words in the new space.
- **Reverse Camera:** Shifting to `R` in the driver's seat view switches the screen from directions to a wide view from the back of the car. Shifting to `D` brings the directions back.
  - The picture is mirrored, as in a real car, so things on the car's left show on the left of the screen.
  - The rear bumper shows along the bottom edge, so the driver can judge the last few feet.
- **Guide Lines:** Lines on the picture show where the car will go, as wide as the car.
  - Red reaches 1.5 feet behind the bumper, yellow 3 feet and green 10 feet.
  - The lines bend as the steering wheel turns, using the same turning circle as the car itself.
- **Bigger Picture on Phones:** On a phone, the dashboard screen is partly behind the gear button and pedals. While in `R`, a larger copy of the picture shows near the top of the screen: beside the messages when held sideways, and under the cards when held upright.
- **Night & Rain:** The reverse lights come on in `R` and light the area behind the car, so the picture is readable at night. In rain, a few drops show on the lens.
- **Scoring:** The camera never counts as looking. The shoulder checks when backing up are still required, and a tip says so the first time: `"The camera helps, but look over your shoulder too"`.

### Milestone 25 decisions
- It works in every mode, day and night: the parking lot, the DMV road test, Story Mode, free play and practice.
- The outside view stays as it is now when reversing. The camera is only for the driver's seat view.
- The guide lines show the car's path only. They don't mark the parking space or steer for the student.
- There are no beeps or automatic braking, because the student is learning to judge distance.
- Looking over the shoulder hides the larger picture on a phone, so it never covers the view behind.
- A short message that matters more, such as "Pedestrian crossing", always shows above the picture.
- The camera draws only while the car is in `R` and in the driver's seat view, so driving forward costs nothing extra. Meanwhile the mirrors refresh less often. If a phone still can't keep up, the camera picture gets softer first.
- The bigger screen must be checked in screenshots before it goes live: day, night and rain, on a computer and on every phone size, sideways and upright, with Large text on.
- The row of signs at the bottom of a computer screen moves left in the driver's seat view, so it doesn't cover the dashboard screen.
- The guide lines are tested against the real car: after backing up 8 feet at any steering angle, the bumper is within 10 inches of them.
- The camera tip replaces the usual shoulder-check tip the first time the student backs up without looking. It appears in Practice Mode only, like every tip.

## Milestone 26 (10-vehicle U.S. garage, realistic traffic fleet & `.glb` support)
- **Selectable 10-Vehicle U.S. Garage:** Add a Vehicle Selector on the main menu letting players choose any of these 10 everyday American road vehicles, grouped by class with authentic dimensions, ride height, hood silhouette, interior trim, and `cannon-es` physics tuning:
  - **Full-Size Pickup Trucks (tall ride height, wide sculpted hood, `5.8m` overall length on a wheelbase of about `3.7m`, heavier mass & braking inertia):**
    1. **Ford F-150**
    2. **Chevrolet Silverado 1500**
    3. **Ram 1500**
  - **Sedans (balanced Driver's Ed handling, low hood sightlines):**
    4. **Toyota Camry** (default Driver's Ed car)
    5. **Honda Civic** (`4.6m` compact footprint, nimble turning radius for parallel parking and 3-point turns)
    6. **Honda Accord** (midsize wheelbase, smooth highway stability)
    7. **Toyota Corolla** (compact, light steering)
  - **Compact SUVs / Crossovers (elevated seating position, smooth suspension):**
    8. **Toyota RAV4**
    9. **Honda CR-V**
    10. **Chevrolet Equinox**
- **Recognizable AI Traffic Fleet:** Populate rural, highway, and downtown AI traffic with recognizable low-poly silhouettes matching these 10 models (weighting pickups in Mississippi/Alabama and sedans/SUVs in Tennessee/Georgia) in realistic factory paint colors (silver, white, black, charcoal, deep blue, red).
- **`.glb` Asset Pipeline + Procedural Fallback:** Configure `GLTFLoader` with `DRACOLoader` support (`public/models/<slug>.glb`, e.g., `ford-f150.glb`, `toyota-camry.glb`, `toyota-rav4.glb`) so external 3D models load automatically when dropped into `public/models/`, while rendering distinct procedural silhouettes, grille/headlight signatures, and vehicle-specific hood/cabin profiles by default.

### Milestone 26 decisions
- The menu shows the real vehicle names as plain text. No manufacturer logos, emblems or badge lettering appear anywhere, on the cars or in the menu, and the main menu says: `"Not affiliated with or endorsed by any vehicle manufacturer"`. Body proportions, grille and headlight shapes, and physics make each model distinct from the driver's seat and exterior view.
- Vehicle length, wheelbase, and turning radius dynamically scale the parallel parking box tolerance (`+0.8m` bay length for full-size pickups), the Milestone 25 backup camera trajectory lines, and Mistake Picture car outlines so grading stays fair across all 10 vehicles.
- Story Mode defaults to the **Toyota Camry**, while Free Play allows any of the 10 vehicles (remembered on the device). Switching vehicles at gas stations comes with Free Cruise Mode in Milestone 28.
- Whichever vehicle it is, the student's car is the driving school's: white, with the green stripe and the `STUDENT DRIVER` sign. The factory colors are for the traffic.
- Practice from the scorecard uses the vehicle that made the mistake, whatever is chosen since.
- The parallel parking spaces downtown, in the parking lot and on the DMV road test all grow by `0.8m` for a pickup. A pickup is also wider than an ordinary car, so it may stand that much further over the street side of the space.
- The three-point turn stays at three moves for every vehicle, pickups included.
- Every course is driven by the test robot in all ten vehicles, and a careful driver must finish each with 100 points: `VEHICLE=ford-f150 node --import ./test/as.js --test`.
- Someone on foot who is stopped by the student's own car lets it go first after `1.5s`. Before, a long pickup backing out of a stall and a person with a cart could wait for each other for ever.
- From the driver's seat the hood is drawn slightly lower than it really is, as before, so the lane lines stay in sight. A higher seat shows more of it.
- A `.glb` file changes only how a vehicle looks. Its size, physics and grading always come from the garage. The files are found when the game is built, so nothing is requested that isn't there, and without any the loader is left out.

## Milestone 27 (Dashboard radio & driving sounds)
- **Interactive Dashboard Radio:** Add a radio tuner mode/tab on the larger Milestone 25 infotainment screen (plus a compact HUD radio toggle) with regional presets (`Delta Blues FM`, `Southern Rock 104`, `Nashville Country`, `Atlanta Hits`, and `Off`), auto-switching back to the backup camera whenever shifted into `R`. Each station plays its own style of original music, made in the browser with Web Audio.
- **Layered Ambient Soundscape:** Add speed-mapped tire-on-asphalt hum, wind rush at highway speeds, rain-on-roof sound effects, and night cricket ambience when stopped at night (ducking smoothly whenever the Milestone 23 Examiner's Voice speaks).

### Milestone 27 decisions
- The radio plays built-in music only: no internet streams, no recordings and no existing songs. It works offline, a station can never go down, and the game keeps its "zero external assets" rule.
- There is no news station, because built-in music can't stand in for one.
- Radio audio automatically lowers its volume alongside game sounds whenever the Examiner's Voice speaks, and respects the global `M` mute toggle and Settings volume slider.
- Shifting into `R` always overrides the infotainment screen with the Milestone 25 reverse camera while keeping the radio audio playing in the background.
- The radio is off until the student turns it on. The station is remembered on the device.
- One button goes through the four stations and `Off`: `T` or the button in the corner on a computer, and a button in the Controls drawer on a phone. From the driver's seat, the tabs and station buttons on the dashboard screen can also be clicked or tapped.
- A new station shows itself on the dashboard screen for 5 seconds, then the directions come back. If the student picks the Radio tab, it stays until they pick Directions or start another drive.
- Songs are made up from a seed as they play: key, tempo, chords, tunes and drums differ from song to song, so a station doesn't loop. Songs have no titles or words.
- The music waits while the drive is paused and goes on from the same note. It can play during the DMV safety check, but the examiner never asks for it.
- The volume slider in Settings is now called "Game sounds and radio". There is no separate radio volume.
- Tire hum rises in pitch and loudness with speed. Wind starts at about 30 mph. Crickets are heard only at night, stopped and in dry weather, and fade in slowly.
- All sound stops while the page is hidden.

## Graphics upgrade (before Milestone 28)
Same driving, physics, right-hand U.S. lane rules, phone controls and Milestones 1–27; a new look, after a reference video.
- **Dry Deep South daylight by default:** Sun-bleached asphalt with grain, tire wear, tar cracks and weathered lines; dry grass, dirt and gravel shoulders with red-clay streaks in Alabama; W-beam guardrails with bolted posts.
- **Reflections and soft shadows:** The sky shows in car paint, glass and chrome. ACES tone mapping. A soft shadow under every car.
- **Sky and trees:** A blue-to-warm-haze sky dome with cumulus clouds and matching haze; trees made of many clumps of leaves on dark bark.
- **Rain only in storms:** Wet, reflecting asphalt, tire spray, an overcast sky, raindrops on the windshield and "Wipers · Auto" belong to active rainstorms, and fade back to dry when the storm clears.
- **U.S. left-hand-drive cockpit:** Grained dash and doors, bright trim, a stitched steering wheel, and a dual-dial cluster (MPH and tachometer) with red needles and a digital speed and gear display in the middle. Navigation, the reverse camera and the radio stay on the Milestone 25 screen; the mirrors keep working; there is no phone on the dash.
- **U.S. roadside:** Overhead green interstate exit signs, white-on-black mile markers and Deep South billboards, next to the yellow diamond warning signs that were already there.

### Graphics upgrade decisions
- Everything is still drawn by the game: textures on canvases when it starts, the clouds once by the graphics chip. No image or model files.
- Three pictures of the sky are kept for reflections (clear day, storm, night). They change places halfway through a storm's arrival, when both are equally bright, so nothing jumps.
- Guardrails run along the interstate (both sides and the median) and on the outside of bends on the country roads. They are solid. There are gaps at the ramp's merge, in work zones, at the railroad and where deer cross.
- Billboards stand on one steel post, 15 m from the pavement, facing drivers on the route. Hitting the post counts as a collision. Every business on them is made up.
- Mile markers stand every fifth of a mile on the interstate and US-82, white on black as asked for. (Real U.S. ones are green.)
- From the driver's seat on a computer, the speed, limit and lights move from the bottom to a slim strip at the top, so that the new cluster can be seen. Phones keep their layout.
- Trees are drawn in full only near the car; farther off, a version with a quarter of the corners takes over.
- The Milestone 29 landmarks are not part of this. Its mile markers and overhead interstate signs are now done.

## Visual polish pass (before Milestone 28)
Same driving, rules, phone controls and Milestones 1–27; cars, shops, trees and cockpit lose their blocky look.
- **Cars:** Curved hoods, roofs, trunks and bumpers for all ten vehicles, whether driven, in traffic or parked. Dark recessed wheel wells, rounded 3D mirrors, inset tinted glass, chrome or black grilles and sculpted taillights. The log truck has softened edges. A darker, tighter contact shadow sits under every car.
- **Downtown and strip stores:** Recessed glass with displays behind it and the sky on it, awnings over the sidewalk downtown, and warmer, brighter brick and stone.
- **Roadside:** Thicker, tapered trunks; fuller, overlapping crowns with loose leaves; low scrub and pine straw where the woods begin; muted olive and Bermuda grass with dry patches. Alabama keeps its red clay.
- **Cockpit:** Slim rounded pillars, mirror arms and mirror frames; grained, matte dash, doors and cowl; a curved, painted-looking hood.
- **Reflections:** The sky picture for reflections now has a horizon, a line of trees and pale pavement below, so paint and glass have something to catch.

### Visual polish decisions
- Collision sizes, physics and the size of the mirror glass are unchanged. The front edge of the hood stays where it was, because drivers judge their lane position by it.
- Car bodies are shaped from cross-sections, with beveled pieces for bumpers, grilles, mirrors and lamps. Boxes with beveled edges alone would still look like boxes.
- Each car has two versions: a full one up close, and one with about a sixth of the corners farther off. Parked cars beyond 260 m are not drawn.
- The new scrub gives way like the bushes already there; it is not solid, and keeps clear of the road and the railroad.
- Trees stand exactly where they did, so sight lines and collisions are the same.
- Still no image or model files. A `.glb` in `public/models` replaces a car as before.

## Milestone 28 (Free-Roam Cruise Mode)
- **Free-Roam Cruise Mode & Pull-Off Stops:** Add **Free Cruise Mode** to the main menu (no exam failure or point deductions, optional coaching tips, Day/Night toggle supported) with pull-off **Welcome Centers**, **Gas Stations**, and **Interstate Rest Areas** where players can park to switch vehicles or toggle Day/Night.

### Milestone 28 decisions
- Free Cruise allows any of the 10 Milestone 26 vehicles, and the choice is remembered on the device. So is the time of day.
- The whole four-state map is open, with no set route and no "wrong turn" messages. Downtown, the parking lot and the DMV course are separate maps and stay tests only.
- A crash doesn't end the cruise, and nobody moves the car. A message says what was hit, the car slides to rest, and a button offers the way back (see "World edges and crash recovery as numbers").
- Deer, trains, storms, log trucks and work zones all stay, but nothing costs points. What happens once per test, such as a train, can happen again after the driver has been on another road.
- Coaching tips follow the same checkbox as the tests. Without them the cruise is silent about mistakes.
- **Eight stops:** a Welcome Center in each state (US-82 in Mississippi, before the town in Alabama, the interstate in Tennessee, the mall road in Georgia), gas stations on US-82, on County 12 and in Georgia, and a rest area on the westbound interstate. All businesses are made up.
- A cruise starts parked at the Mississippi Welcome Center.
- Parked means at rest for a little over half a second on the stop's pavement. A panel then offers "Switch vehicle" (`1`) and Day/Night (`2`), and goes away as soon as the car moves.
- The green sign shows the next stop from 1,000 m on, but only stops the driver can turn into: not those across a median. Otherwise it names the state.
- Blue signs stand before each stop: `NEXT RIGHT`, or `ON THE LEFT` for the other direction where there is no median.
- The limit at a stop is 15 mph. The gas pumps are scenery: there is no fuel to run out of.
- The roads off the route still end at barricades, and the driver is told to turn around. The westbound interstate has a paved gap in the median for that.
- To make room, one billboard moved in Alabama and one in Tennessee, and the "Foothills Parkway" sign moved 53 m. The stops are there in the tests too, but nobody has to use them.

## Milestone 29 (Deep South landmarks)
- **Shared Deep South Roadside Sights:** Add kudzu-draped trees/embankments, yellow-block roadside diners (`WAFFLE DINER`), gas station canopies, highway mile markers, and overhead green Interstate gantries (`I-55`, `I-20`, `I-65`, `I-75`, `I-85`).
- **State-Specific Landmarks (Night-Glow Lit & Culled Beyond 400m):**
  - **Mississippi:** Steel truss Mississippi River bridge crossing, Delta cotton fields with grain silos, a wooden juke joint with glowing neon blues signage, and a `"Welcome to Mississippi: The Magnolia State"` highway monument.
  - **Alabama:** Steep red-clay highway cuts, a distant Saturn V rocket silhouette near the northern corridor, a covered wooden country bridge, a roadside boiled-peanuts stand, and a `"Welcome to Alabama: Sweet Home Alabama"` sign.
  - **Tennessee:** Cumberland/Smoky foothill rock cuts and a lit highway tunnel, a `"SEE ROCK CITY"` painted barn roof, a Nashville-inspired neon guitar billboard, a scenic mountain pull-off overlook, and a `"Welcome to Tennessee: The Volunteer State"` sign.
  - **Georgia:** A giant roadside Peach water tower, a historic brick courthouse town square with a glowing clocktower, an Atlanta skyline silhouette (with lit spire) on the urban approach, and a `"Welcome to Georgia: The Peach State"` sign.

### Milestone 29 decisions
- All landmarks use lightweight procedural geometry, instancing where repeated, and glow materials at night (no extra dynamic point lights) so mobile frame rates stay smooth.
- The bridges and the tunnel are part of the road you drive, not scenery: US-82 crosses the river on a steel truss, Red Clay Road crosses a creek through the covered bridge, and the interstate runs through `Smoky Gap Tunnel` with a tube for each direction. The ground is really dug out for the water and the cuts, and raised over the tunnel. No rain falls inside the tunnel or the covered bridge.
- No route, lane, sign lesson or point deduction changed. Where a speed or curve sign would have stood on a bridge or in the tunnel, it stands just before it.
- The scenic overlook is a ninth pull-off stop (`Foothills Overlook`), so you can park there in Free Cruise, switch vehicles and change day to night.
- Every landmark is hidden beyond 400 m except the two meant to be seen from afar: the rocket and the Atlanta skyline, which fade into the haze instead.
- Each state border has one monument for each direction. They replace the older small welcome signs.
- The courthouse square has a Main Street round it (see "Building zones as numbers"; before, four small shops). The older plain barn on the interstate is now the `SEE ROCK CITY` barn, and two billboards moved to make room.
- Lamps, neon and lit windows are glow materials and soft light spots painted on the ground. No light source was added to the scene.

## Milestone 30 (Quick Drive menu, weather and views)
- **Tabbed menu:** `Drive`, `Story`, `Tests`, `Settings` and `Credits`, replacing today's one long page. Story progress and all tests stay.
- **Quick Drive in three steps:**
  - **Car:** the ten vehicles with a picture, name and type.
  - **Road:** US-82, Red Clay Road, County Road 12, the interstate, and the other main roads, in either direction.
  - **Start:** a searchable list of the nine stops and the landmarks, with distances. A bar at the bottom sums up your choices beside `Start driving`.
- **Weather:** `Sunny`, `Cloudy`, `After rain`, `Light rain`, `Heavy rain`, `Thunderstorm`, plus `Changing`, which varies as you drive.
- **Time of day:** `Morning`, `Noon`, `Evening` and `Night`, with a low sun and warm light in the morning and evening.
- **Camera views:** `Chase` and `Cockpit` as now, plus `Wide`, `Hood`, `Bumper` and `Orbit`, which you turn by dragging. `C` or the camera button switches views.
- **Credits page:** the software the game uses and its licenses, with room for car model artists.

### Milestone 30 decisions
- Weather, morning and evening are for Free Cruise only. Graded tests keep their own weather and the Day / Night switch, so scores stay fair.
- `Orbit` is Free Cruise only too, because dragging the view is how you check blind spots in a test. If it was the last view chosen, a test starts in `Chase`.
- Your choices are remembered on your device. Whoever had `Night` on before finds `Night` chosen for Free Cruise.
- Until something else is chosen, a drive starts where it did before: at the Mississippi Welcome Center, at noon, in the Toyota Camry, now with changing weather.
- A stop starts you parked in it. A landmark starts you about 110 m (360 ft) before it, so that it comes into view. The start moves clear of road work, the railroad and closed road ends.
- Search looks through all roads at once. Choosing a place on another road changes the road and direction with it.
- The pictures of the cars are taken with the game's own models when the `Car` step is first shown, one per frame, so no picture files are needed.
- `Changing` starts sunny and only takes natural steps: clouds before rain, a wet road after it. Each kind of weather lasts between 40 seconds and two and a half minutes.
- A thunderstorm lights up the clouds and the ground, and the thunder follows after half a second to three and a half seconds. Rain still makes the road slippery and never falls in the tunnel or the covered bridge.
- The advice about a wet road goes away after 12 seconds, since chosen rain never stops.
- With a low sun, other cars have their lights on. Street lamps and neon stay for the night.
- Looking over your shoulder from `Hood` or `Bumper` moves the view out to that side, clear of the car. In `Orbit`, the mouse wheel or two fingers bring the view closer.
- Parked at a stop, key `2` now goes from one time of day to the next.
- The keyboard controls moved to `Settings`, which also opens from the pause card.

## Car models by other artists (after Milestone 30)
- When you drive any of the ten vehicles but the Ram 1500, the game uses a detailed model by another artist, in all views and in the menu.
- These nine files are the only exception to the "zero external assets" rule. Everything else, including the Ram 1500, is still drawn by the game.
- Only models that a free game may share (CC BY 4.0, CC0 or CC BY-NC-SA 4.0) are allowed, with the maker's emblems and lettering removed. The Credits page names each model, artist and license, and what was changed. A test refuses any other license.
- The Camry, RAV4, Equinox, F-150 and Silverado are CC BY-NC-SA 4.0: the game must stay free, without ads and without promoting a business. If that changes, those five files come out first. (Since then the Camry has a body of its own and its file is gone; see the end. Four are left.)
- Traffic and parked cars keep the drawn bodies, so that busy streets stay smooth.
- A model is fetched the first time its car is chosen. Until it arrives, or if it can't be loaded, the drawn car is used. Once driven, it also works offline; the rest of the game works offline from the first visit.
- Size, handling, physics and grading don't change.

## Vehicle loader and registry (after Milestone 30)
Adding a vehicle takes a `.glb` in `public/models` and one entry in `src/vehicles.config.js`.
1. **Registry:** Each entry has an id, a class, and any numbers that differ from the class: size, mass, engine, brakes, top speed, springs, grip and steering. The physics reads them from there.
2. **Size and direction:** A model is turned upright and nose forward, scaled to its real length and put on the ground, whatever program it comes from.
3. **Parts by name:** Wheels, brake calipers, lights and windows are found by the usual ways of naming them. Wheels spin and steer, front calipers only steer, and the model's own lights light up.
4. **Glass:** Windows are plain see-through material, without the extra drawing pass that transmission costs.
5. **Traffic:** A model marked `isTraffic` is also used by other drivers, without calipers, interior and pictures.
6. **Fallbacks:** Whatever a model lacks is said in the browser's console, and the rest of it still drives.

### Vehicle loader decisions
- The ten vehicles drive as before: their old handling numbers became forces, rounded to 10 N. New are a top speed (sedans 120 mph, SUVs 115, pickups 105) and a little less tire grip for SUVs and pickups than for sedans.
- The engine fades out over the last 3 mph below the top speed. Rolling downhill, a vehicle can still go faster.
- The nine models in the game keep dark windows, because nothing is left inside them. New models get clear ones unless the entry says otherwise.
- None of the nine is marked `isTraffic`. Each has 30,000 to 70,000 triangles, against at most 14,000 for a drawn body up close and 2,600 further off, and only those up to 32,000 are allowed in traffic.
- A traffic model is one shape in one draw, however many cars use it. Beyond 80 m it is the drawn body, which casts no shadow.
- Wheels that are all in one mesh are cut apart by where they are. If one of the four can't be found, all four stay still.
- The front is told by the names of wheels, lights, hood or tailgate. A file without any such names is taken to face +z, as glTF asks; `turn` corrects it.

## Realism pass (after Milestone 30)
Same driving, physics, scoring, phone controls and Milestones 1–30; seven steps toward a more lifelike look.
1. **Relief:** Asphalt grain, tar cracks, gravel, soil and grass catch the light as if they stood out. Downtown streets have wheel tracks.
2. **Surface contrast:** Matte dry asphalt, grass, tires and dash; semi-gloss lane lines and signs; glossy car paint, glass, chrome and brushed-steel guardrails. Roads turn glossy only in rain.
3. **Grounded depth:** Soft dark patches under cars, guardrails, curbs and trees, below the lip of the dash and around the center screen.
4. **Sky reflections:** One picture of the sky for each time of day, one for storms, and one for downtown at night with its lit windows.
5. **Leaves:** A low sun shines through pine and oak crowns.
6. **Light in the air:** Headlight beams 200 ft long, 400 ft with high beams; halos around downtown streetlights and railroad signals; puffs of dust when a tire drops onto the gravel.
7. **Color and speed:** ACES tone mapping with a warm grade and olive greens. The view widens by up to 3° between 45 and 70 mph.

### Realism pass decisions
- No extra full-screen passes. The grade is part of the tone mapping, relief comes from textures that were already read, and the dark patches are a few triangles.
- Golden hour is Free Cruise's `Morning` and `Evening`, as before. Graded tests keep the Day / Night switch.
- The light in the headlight beams has a limit, so that lane lines stay readable when you look along them. The beams show at night and in storms. A slow phone leaves them out, as in Milestone 24.
- Beams thicken in rain, and so do halos. Halos show at night only.
- Dust rises only from dry shoulders of the four-state roads, in red where the clay is. It changes nothing about grip or scoring.
- The view widens by 2° in `Cockpit`, where the lane is judged, and not at all in `Orbit`. The mirror that hangs over the view on an upright phone stays the same size.
- The shade under trees is drawn within 80 m of the car.
- Lane lines are semi-gloss by day only: at night the moon's reflection would make yellow lines look white.
- Guardrails, trees, signs and lamps stand exactly where they did.

## Mobile performance pass (after Milestone 30)
Same look, physics, controls and Milestones 1–30; less work for the phone's graphics chip.
1. **Trim sheet for downtown:** Shop signs, window displays, doors and both styles of upstairs windows share one picture, with a second one for the light in them at night. Everything on a street of shops but its glass is one material.
2. **Batching:** Road signs, guardrails, utility poles, wires and the parts of the railroad crossing are drawn in a few goes instead of one or more for each.
3. **Level of detail and billboards:** Vehicles lose their small parts beyond 80 m. Trees beyond 130 m and the rocket beyond 360 m are flat pictures of themselves that turn to the viewer.
4. **Pooling:** Raindrops, tire spray and dust are all made before the drive begins and used over and over.

| Per frame, shadows included | Draw calls before | after | Triangles before | after |
|---|---|---|---|---|
| Downtown, noon | 337 | 118 | 761,000 | 465,000 |
| Mississippi highway, noon | 242 | 156 | 311,000 | 232,000 |
| Mississippi highway, night | 197 | 129 | 232,000 | 152,000 |
| Downtown, night | 283 | 88 | 472,000 | 318,000 |

### Mobile performance pass decisions
- Measured in chase view, 640 × 360, standing still, with the same random numbers before and after. Traffic still differs a little from run to run.
- Brick, stucco and awnings were never pictures: a shader draws them from their place on the wall. They keep that look and moved into the one shared material instead.
- Curbs were already one mesh for each level, so nothing changed there.
- Traffic is grouped by model: every Camry at the same distance is one draw, whatever its color and whichever lamps are lit.
- Downtown's shops and parked cars are cut into squares, so that streets out of view cost nothing.
- The pictures of trees are taken when the game starts, from four sides, with the direction of every surface. That way they take the light like the real ones at any time of day.
- The Atlanta skyline stays a real shape, because it is seen from too many sides for one picture. It is four draws of instanced towers, trees and tops (see "Freight trains, deer and Atlanta as numbers").
- Rain was already one fixed set of drops. Spray and dust used to make small objects while driving, and no longer do.
- The road lookups of the physics still use a little short-lived memory. They were left alone so that driving stays exactly the same.

### Second pass, December 29, 2026
A recording from an iPhone 13 Pro showed 31 to 45 frames a second in the cockpit view, no more of them when the picture got softer: what kept it waiting was work that does not depend on the number of pixels. Same picture, less of that work:
- **Only what is near is in the scene.** 15,200 of its 15,800 objects were out of reach and hidden, but the renderer still went through all of them, up to three times a frame, and worked out anew where each one stands. `Standing` in `src/batching.js` takes them out of the scene and brings them back every 3 m of driving. The scene itself no longer counts as something that moves.
- **Triangles share their corners** (`src/corners.js`). Trees, vehicles, buildings and the cockpit listed three corners of their own for each triangle. Corners that are alike in everything are now kept once.
- **Shadows:** of the traffic, only vehicles that can throw one into the square of shadows round the student are drawn for it.
- **Mirrors** on a phone are drawn again after 45 ms, one a frame, however many frames there are. At 60 frames a second that is 20 times a second for each. With two of them in view, a third of the frames draw none.
- **Sharpness** (`src/load.js`): each softer step is a trial of 3 seconds. Where it does not bring at least 8 % more frames, the picture is sharp again. After a smooth stretch it gets sharper again too.

| Cockpit view, phone mode | JavaScript to draw a frame, before | after | Corners a frame, before | after |
|---|---|---|---|---|
| Mall Boulevard, 290 m | 27 ms | 12 ms | 2,180,000 | 990,000 |
| Road to Atlanta, 700 m | 25 ms | 8 ms | 1,180,000 | 620,000 |
| US-82, 70 m | 27 ms | 10 ms | 1,530,000 | 810,000 |

Measured on a computer without a graphics chip, not on a phone. Traffic differs a little from run to run. Five views, one of them at night, were drawn by both versions without traffic: at most 0.04 % of the pixels differ by more than 8 of 255.

### Third pass, December 29, 2026
After the second pass the same phone showed 47 to 55 frames a second on open roads, and 41 to 51 in Atlanta. Again the same picture with less work, and a way to see what takes the time on a real phone:
- **Lighter mirrors.** Mirrors of 256 pixels leave out grass tufts and cracks in the road, and draw nearby trees in the simple shapes that were already there for those farther off. `src/layers.js` lists which camera sees what. This is the one change that alters pixels on purpose, in the mirrors only.
- **Shadows that stay.** What stands throws the same shadow in every frame. It is now drawn into a larger map of its own, which lasts until the student has driven about 10 m, the sun has moved or something near has changed. Each frame starts with the piece of it that is in sight, moved by whole pixels, and only the car, traffic and people are drawn on top. What only gets finer as the student comes nearer waits up to 0.4 s.
- **The cockpit in fewer pieces.** `src/rig.js` draws parts of one material at once, though the wheel, the needles, the lamps and the gear lever still move and vanish by themselves. The student's car takes 18 draws in the cockpit view, not 42. Its road wheels, which nobody sees from the seat, only throw their shadow.
- **Bigger pieces of land:** about half as many draws for the ground.
- **Ready before the first drive.** The sculpted bodies are fetched while the map is drawn and put together behind the loading screen (`src/bodyshop.js`). Before, a simpler body was made first and thrown away again, up to half a second for each vehicle. A few pictures from the seat are drawn behind the loading screen too, and `src/warm.js` has the graphics chip's programs made while the menu is open. Of 33 programs that used to be made at the moment a drive began, 3 are left. With a slow connection it waits at most 4 seconds, then the old way takes over.
- **Performance Check**, a button in Settings under `Picture`. For about 20 seconds it draws the same view as fast as it can and leaves out the mirrors, the shadows, half the pixels and the other cars, one after the other (and Light Bloom, if it is on). Then it shows how many milliseconds a picture takes, and how many of them each costs. From the menu it looks at a street in Atlanta, from a paused drive at the spot where the car stands. Afterwards everything is as it was.

| Cockpit view, phone mode, with traffic | Draws a frame, before | after | Corners a frame, before | after |
|---|---|---|---|---|
| Peachtree Street, 30 m | 262 | 201 | 944,000 | 740,000 |
| Road to Atlanta, 700 m | 295 | 206 | 617,000 | 535,000 |

Measured on a computer without a graphics chip, not on a phone. Eight views by day, in the evening and at night were drawn by both versions without traffic: outside the mirrors at most 0.4 % of the pixels differ by more than 8 of 255.

## Tighter corners (after the mobile performance pass)
How far the front wheels turn at full lock depends on the speed, so that the car never slides or tips. That limit was cautious, and corners at 15 to 30 mph ran wide.
- **Up to 30 mph:** full lock asks the tires for 7.0 to 7.4 m/s² sideways (`cornerLateral` in `src/vehicles.config.js`), close to what a real car holds. A pickup turns 90° within 82 ft at 30 mph, where it needed 121 ft.
- **From 55 mph:** as before (`maxLateral`), so that small movements of the wheel stay small on a highway. In between, one fades into the other.
- Rain lowers both by the same share as the grip. Faster is never tighter, and nothing changes when parking.

## Fixes of December 27, 2026 (after the vehicle loader)
- **Mirrors and hood:** The rear-view mirror, both side mirrors and the hood seen from the driver's seat are back. They still read the driver's height by the name it had before the vehicle loader. A test now checks that every value the game reads from a vehicle exists.
- **Scrolling:** The list of vehicles at a stop scrolls with a finger; it used to stay locked as it is while driving. Every menu and card also scrolls wherever a swipe starts: on the tabs, on the bar below a list or in the margin beside it. A swipe across a button does not press it.
- **Wheels of other drivers:** The wheels of cars and log trucks in traffic turn as far as the vehicle travels, and stand when it stands. Between 9 and 31 mph their spokes run together into a blur, and they never turn so far in one frame that they seem to stand still or run backwards.
- **Strip below the game on iPhones:** Opened from the Home Screen and held upright, an iPhone can report a height that is short by the status bar. The picture then reaches down over that strip, and the page behind the game is dark, so that a strip that can't be drawn on is not pale.

### Decisions
- Buttons, pedals and menus stay within the height the iPhone reports, where a touch is sure to arrive.
- The front wheels of other drivers turn as they roll, but do not steer into a corner.
- Vehicles beyond 80 m keep plain wheels without spokes, as before.
- The strip and the scrolling were tested in a simulated phone browser, not on an iPhone.

## Visual polish pass 2 (after the fixes of December 27)
Same physics, scoring, cockpit and controls. Items 1 to 4 are always on; 5 and 6 are switches in Settings under `Picture`, and off until the player turns them on.
1. **Shadows:** The sun's shadow map covers 45 m each way round the student's car, with 2048 × 2048 px on a computer and 1024 × 1024 on a phone. It moves by whole pixels so that edges don't crawl, and shadows fade out towards its rim. At night it is frozen and no surface looks it up.
2. **Puddle reflections:** On a wet road, in rain and `After rain`, puddles show the sky, clouds, trees, cars and lights that stand over them. The scene is drawn once more, mirrored in the road's level, at 50% of the screen's width and height (40% and every second frame on phones). Drops make rings in them. A dry road costs nothing. A phone that can't keep up drops the reflections first, for the rest of the visit, and puddles go back to a plain picture of the sky.
3. **Clear coat paint:** The game's own cars wear `MeshPhysicalMaterial` with `clearcoat` 1 and `clearcoatRoughness` 0.06. Nearby traffic does too on computers; phones keep the lighter paint there. Loaded `.glb` models keep the materials they came with, unless a vehicle says `lacquer: true` in `src/vehicles.config.js`.
4. **Rooms behind windows (downtown Georgia):** Shop windows and windows upstairs show a room with floor, ceiling, side walls, and shelves, pictures or blinds, that shifts as the car drives past. By day they are dim; at night the lit ones shine.
5. **Motion Blur:** None up to 30 mph, then gently more up to 70, towards the edges of the picture only. The middle 60% is never touched, and neither are the dashboard, the mirrors and everything else inside the car.
6. **Light Bloom:** Lamps, signals, brake lights and lit signs glow. It starts from the lamps alone, so sky and lane lines never glow, however bright they are.

### Visual polish pass 2 decisions
- `PCFSoftShadowMap` no longer exists in this version of three.js: asking for it gives a warning and `PCFShadowMap`, which is now the soft one. The game asks for that by name.
- The reflections go into the puddles that the road's shader already draws, not onto extra planes. They fade where a road bends away from the level of the water, so hills and dips show less of them.
- Land that doesn't rise above the water, road surfaces, rain and the shadow map are left out of the mirrored drawing.
- The rooms are worked out inside the two materials that downtown's streets and glass already had, so there are no more draw calls. Shop doors, and shops outside downtown Georgia, keep their flat pictures.
- Blur and bloom work on a copy of the finished frame. While both are off nothing is copied and nothing changes. The soft halos round lamps stay in both cases.
- Lamps mark themselves in the frame's alpha, which nothing else uses, so bloom doesn't need the scene drawn again.

## Milestone 31 (A cockpit for each car)
In the driver's seat view, each of the ten vehicles gets its own interior, modeled on photos of the real car. Physics, scoring, controls and the driver's eye position don't change.

**What differs from car to car**
- **Dashboard:** its outline, two-tone colors, trim strips, vents and glove box.
- **Center screen:** its frame, its knobs or buttons, and whether it stands up from the dash or sits in it.
- **Climate controls and center console:** knobs, cup holders, armrest or fold-down middle seat.
- **Gear selector:** a console lever, a column lever or a rotary knob. Each moves when you shift between `D` and `R`.
- **Steering wheel:** the shape and color of its spokes and center.
- **Seats and doors:** colors, stitching and door panels.

| Vehicle | Dash and vents | Screen | Gear selector | Colors |
|---|---|---|---|---|
| Honda Accord | Wide wood-look strip, light lower dash | Standing, a knob on each side | Console lever | Light gray seats, black upper dash |
| Honda Civic | Honeycomb strip across the dash that hides the vents | Standing, two knobs | Console lever | Black, gray stripes on the seats |
| Honda CR-V | Honeycomb strip, small vents at the corners | Standing, one knob | Lever on a high console | Black with red stitching |
| Toyota RAV4 | Light padded dash with a bright line, vents below the screen | Tall and standing, buttons on both sides | Lever on a wide, silver-edged console | Two-tone gray |
| Toyota Camry | Light panel sweeping from the dash into the console | Wide and floating, buttons on both sides | Console lever | Light gray and black |
| Toyota Corolla | Plain, low dash with a thin bright line | Standing above a slim climate panel | Console lever | All black |
| Chevrolet Equinox | Curved dash, tall silver-edged vents beside the screen | Set into the dash | Console lever | Black, patterned seats |
| Ford F-150 | Square center stack, upright silver-framed vents | Set in, rows of buttons and knobs below | Column lever | Tan and black, wood-look strip |
| Chevrolet Silverado 1500 | Boxy center stack, two glove boxes | Set in, a row of knobs below | Column lever | Black cloth, silver trim |
| Ram 1500 | Rounded center stack with a bright frame | Set in, three knobs below | Rotary knob beside the wheel | Gray and black |

**What stays the same**
- **Working parts:** the gauges, navigation, radio, reverse camera, warning lights and all three mirrors.
- **Screen size:** the picture stays 26 x 15 cm in every car, so directions are equally easy to read.
- **View of the road:** nothing rises higher into the driver's view than today's dash, screen and wheel, so no car is harder to grade in.

**Performance**
- Each interior is drawn by the game's own code, with no downloads or image files.
- Only the interior of the car you're driving is built.
- Draw calls stay within two of today's cockpit, and the 60 FPS target stays.

### Milestone 31 decisions
- No brand names, logos or model badges, as with the car bodies. The steering wheel keeps the game's own emblem.
- The photos are only a guide. None of them, or any part of them, goes into the game.
- These are recognizable likenesses in the game's style, not exact copies. Small buttons are shapes without lettering.
- Every car keeps the same two dials and digital speed display, even where the real car has a digital screen, so gauges are read the same way in all of them.
- The Accord photos don't clearly show its gear selector, so it gets a lever.
- The Ram's gear knob sits on the lower corner of its center stack, a little further right than in the real truck, so that the steering wheel doesn't hide it.
- The center screens and stacks first turned toward the driver. Since the fixes below they face straight back, as in the photos.
- Each layout is a short entry in its own file. A vehicle without one gets today's interior for its class.
- Tests check that all ten have a layout, that nothing blocks the road, mirrors or gauges, and that the gear selector follows `D` and `R`.

## Fixes after Milestone 31
From a screen recording on an iPhone.

- **Missing crossings:** the pavement in the middle of the four-way stops was gone, with grass in its place. It shows again.
- **Black fields:** the cotton fields were solid black. They are white cotton again.
- **Center screens:** they face straight back, as in the ten photos, instead of turning toward the driver. In the pickups the whole center stack does.
- **A screen for each car:** each has its own colors, and its directions page shows what the photo showed: app tiles (Accord, CR-V), a map (RAV4, Camry), a menu (Corolla, F-150), a radio disc (Civic), a radio mast (Equinox, Silverado) or a dial (Ram). The Accord has its button columns, with the knobs at the lower corners.
- **Directions on a phone:** the gear buttons covered the end of the words. The words now stay on the left two thirds of the screen, and get as large as that room allows.
- **Puddles** far down the road are less white in the rain.

### Decisions
- Both ground faults had one cause: an iPhone may wipe pictures that wait in memory for too long before they are first shown. Each picture now goes to the graphics chip as soon as it is drawn, and its canvas is freed. That took the memory held by canvases from about 281 MB to 9 MB.
- If a phone throws its graphics away while another app is in front, every picture is drawn again.
- What fills the right side of the directions page is decoration. The map is not of the student's route.
- Tests check that pictures are sent once, freed and drawn again when lost, that all ten screens face straight back, and that directions fit beside the gear buttons.

## Car bodies from drawings (after the fixes of Milestone 31)
From ten sheets of measured drawings, one for each vehicle, each from the side, front, back and above.

- **New bodies:** every vehicle that the game draws itself is built anew from the outlines on its sheet: the roofline, hood, windows, doors, lamps, grille, bumpers and the way its corners curve in. These are all the other drivers, the parked cars, the Ram 1500 in the public game, and any car while its downloaded model is missing.
- **Real sizes:** length, width, height and distance between the axles of all ten are those of the real vehicles. The downloaded models are scaled to them too, so the F-150 is 9 cm longer than before and the Civic 7 cm.
- **Wheels** have the number of spokes of each vehicle.
- **Lamps:** the glow at night sits on each vehicle's own lamps. Turn signals that are off look clear at the front and dark red at the back.
- **Vehicle menu:** the small side views show the same outlines.

### Decisions
- The drawings were only measured. No part of them is in the game, and the bodies carry no logos or badges.
- Where a sheet gives no numbers (RAV4, Corolla, Silverado), the published size is used with the proportions of the drawing.
- Every vehicle reaches equally far ahead of its front axle as behind its rear axle, as before, because driving and parking are built on that. In real ones the two differ by a few inches.
- The downloaded models keep their own shapes. The F-150 is an older one with a shorter rear cab, and the Silverado is a heavy-duty one, so they differ from the drawings.
- A body has at most 14,000 triangles up close, 2,800 from 45 m and 1,400 from 80 m.
- Tests hold every body to its outline within 4 cm along the roof and hood, and check that lamps lie on the bodies in all three levels of detail.

## Realism pass on the drawn bodies
On top of the bodies from the drawings: the same outlines and sizes, with the detail that a real car has.

- **Lamps:** dark housings behind clear plastic, with projector lenses, white strips of light and a sliver of amber at the outer corner. Each vehicle has its own: stacked lamps on the Silverado, slim swept ones on the Civic and Accord, brackets on the F-150 and Ram. When lit, the lenses and strips shine and the housing stays dark.
- **Grilles and bumpers:** chrome bars, slats, mesh or honeycomb as on each vehicle, with sunken intakes, fog lamps, and skid plates on the pickups and SUVs.
- **Body:** lines for the hood, the trunk or tailgate, the bumper and the fuel door on the left; hollows behind the door handles; glossy black pillars, rubber round the windows and a trim line under them; slightly flared wheel arches.
- **Glass** has a blue-green tint, and behind it are seats, headrests, a steering wheel and the light from the windows on the far side, which move as one drives by.
- **Wheels:** ten sets of spokes over a dark barrel, with brake disc and caliper behind them and tread on the tires. The caliper does not turn.
- **Rear and below:** exhausts, a tow hitch on the pickups, frames round blank plates, a fin on the roof, dark sills on the SUVs.
- **Mirrors** are a little larger, with a dark foot and an amber sliver. Other drivers' cars have wipers at rest.

### Decisions
- Replaced since (see the next section): lamps, grilles, bumpers and distant wheels were on one shared picture. They are now solid parts.
- What shows behind the glass is worked out in the shader. It adds no triangles and no draws.
- The limits stayed at 14,000 triangles up close, 2,800 from 45 m and 1,400 from 80 m. The next section raises the first.
- On phones, other drivers' cars keep the simpler paint without clear coat, as before.
- A turn signal at rest now shines along with the lamp it is part of.
- The downloaded models are unchanged.
- Tests check that all ten have different wheels.

## Solid details on the drawn bodies (after the realism pass)
Every drawn detail on the ten bodies is now a solid part. No picture is left on any of them, and the painted panels are plain and smooth.

- **Headlights** are hollows cut into the body, 4.5 cm deep, with a dark lining. In them are chrome bowls and blocks, white strips of light and an amber block at the outer corner. A clear cover lies in front.
- **Taillights** are sunk in with a dark edge round them. They have red glass, brighter red bars standing out of it and a clear pane for the reverse light.
- **Grilles and intakes** are openings with a dark plate at the back and bars in front: chrome or steel on the pickups and the Equinox, dark on the others. Fog lamps sit in framed pockets, and there is a lip or skid plate under the chin.
- **Wheels** have a tire with rounded shoulders, a deep dark barrel, five or six spokes that dish toward the hub, a cap, a brake disc and a caliper that does not turn. All ten differ. The arches are lined in black.
- **Trim:** glossy black pillars, a chrome or black strip under the windows, bars for door handles, mirrors on stalks, a fin on the roof, wipers and exhausts. The pickups have a tow hitch and steps let into the back bumper.
- **Panels** have no drawn seams. Their shading is evened out, and the band of trees reflected in the paint is now level, as its uneven top showed as spikes.

### Decisions
- The parts of a vehicle are built one by one and then joined, so that each model still takes one draw. Close by, the clear headlight covers take one more.
- Hood, door and tailgate seams are gone, as asked. Only parts that stand out or lie deeper mark the body.
- Up close a body may now have 24,000 triangles, up from 14,000. From 45 m it is 2,850, up from 2,800, and from 80 m 1,400 as before. In a test with traffic, a frame took about 2% longer to draw than before.
- From 45 m the details are flat shapes on the body, and still no pictures.
- On phones, other drivers' cars keep the simpler paint without clear coat, as before.
- Outlines, sizes, physics and the downloaded models are unchanged.
- Tests check that no vehicle material has a picture, that lamps are at least 3.5 cm deep behind their covers, that grille bars stand before their plates, and that one can look between the spokes at the brake and barrel.

## The Toyota Camry, made from scratch
The Camry, the default car, has a new body made for this game. It replaces both the downloaded model that the student drove and the drawn body of other drivers' Camrys.

- **One smooth body** instead of panels: shaped from the measured outlines, with creases in the doors, hood and trunk, thin gaps round doors, hood and trunk lid, and shade in the corners.
- **Front:** a slim upper grille whose slats run through the middle, honeycomb mesh below, headlights behind clear covers and a silver lip.
- **Rear:** sunken tail lamps, a spoiler, a diffuser with dark panels and a fin in its middle, and bright twin tail pipes in a black opening on each side.
- **Roof** in black that ends in one line at the corner of the back glass, with a shark fin.
- **Wheels** with ten thin spokes in five pairs, brake discs and calipers.
- **The student's car** steers and rolls its wheels, sweeps its wipers, and has working headlights, tail, brake and reverse lights and turn signals.

### Decisions
- No badges, letters or logos anywhere.
- The downloaded Camry's file is deleted. The shape comes from our own outlines; that model was only looked at for comparison.
- Length, width, wheelbase and wheels are exactly those in `vehicles.config.js` at every distance. The height is exact up close and up to 3 cm less from 80 m. A test holds them to it.
- It has 24,514 triangles up close, 2,332 from 45 m and 1,068 from 80 m, against about 63,550 at any distance for the downloaded one.
- It wears the sign on its roof but no green stripe, like the downloaded cars.
- Seen from outside, wipers of all the game's own bodies now lie on the glass; before, they were partly sunk into it.
- The scripts that make the body are in `tools/cars`.
- Physics, grading and the view from the seat are unchanged.

## All ten vehicles, made from scratch
The other nine vehicles now have bodies made the same way as the Camry's: Honda Civic and Accord, Toyota Corolla and RAV4, Honda CR-V, Chevrolet Equinox and Silverado 1500, Ford F-150 and Ram 1500. They replace the eight downloaded models that the student drove and the drawn bodies of other drivers' and parked cars.

- **Each car's own face and tail:** its grille, lamps, bumpers, folds in the hood and doors, trim, tail pipes and wheels.
- **SUVs** have dark plastic round the wheels and along the lower edge, and a spoiler over the back glass. The RAV4 has a black roof.
- **Pickups** have an open bed with a dark lining, a tailgate, a tow hitch and steps along the sides, and chrome bumpers.
- **The student's car** steers and rolls its wheels, sweeps its wipers, and has working headlights, tail, brake and reverse lights and turn signals, whichever it is.

### Decisions
- No badges, letters or logos anywhere.
- The eight downloaded files are deleted, so the game has no models by other artists and no longer carries a non-commercial license. A `.glb` in `public/models` still replaces a vehicle, for whoever adds one.
- The shapes come from our own measured outlines; the downloaded models were only looked at for comparison.
- Length, width, wheelbase and wheels are those in `vehicles.config.js`. A test holds all ten to them at every distance.
- 21,908 to 24,514 triangles up close, 2,178 to 2,332 from 45 m and 1,006 to 1,168 from 80 m. The downloaded models had 30,408 to 68,618 at any distance.
- Each body is a file of its own, about 250 KB, or 125 KB as sent. The chosen car comes first, then the others. Until one arrives, and if it can't be fetched, the simpler drawn body stands in.
- Physics, grading and the view from the seat are unchanged.

## Accord and CR-V rebuilt closer to the drawings
Only these two bodies changed. The other eight files are the same, byte for byte.

**Honda Accord (2018)**
- **Front:** a flatter, wider nose and hood. A broad dark wing runs from headlight to headlight over the lower intake.
- **Headlights:** taller and deeper, with a dark housing, six square lenses, a clear cover, and a white strip of light that runs on into the wing.
- **Lower bumper:** larger, deeper pockets at the corners, each with a light and a chrome blade.
- **Rear:** C-shaped red lamps with a raised band of light and a clear reverse lamp, two exhaust openings with chrome rims, and a dark lower edge.
- **Side:** a crisper trunk edge, black pillars between the doors, a stronger chrome line under the windows, and bright split spokes.

**Honda CR-V Sport Touring (2022)**
- **Front:** a larger, higher six-sided grille with a dark and chrome bar above it that meets the headlights. A second net, two side openings and a silver skid plate fill the lower bumper.
- **Headlights and corners:** deeper lamps with a bright strip along the top, and tall slots at the corners that turn in along the plastic.
- **Wheels:** bright spokes over a dark rim with visible brake discs, in place of black ones.
- **Rear:** thicker lamps that rise along the back glass against black trim, and a dark lower bumper with reflectors and two chrome-rimmed exhausts.
- **Cladding and roof:** wider charcoal plastic, black roof rails and a small black fin.

### Decisions
- No badges on either car.
- `vehicles.config.js`, physics and wheel positions are unchanged. The wheels stay centered, so the nose is a little longer and the tail a little shorter than on the drawings.
- 23,396 triangles (Accord) and 24,306 (CR-V) up close, within the Camry's 24,514.
- The drawings and downloaded models were used for measuring and comparing only. Neither is in the game.

## The other eight vehicles, brought up to the Accord and CR-V
The Accord and CR-V files did not change by a byte. The other eight got the same depth and sharpness.

- **Ford F-150:** deeper grille openings with two chrome bars that stand out, a strip of light round the headlights, square fog light pockets and tow hooks, C-shaped tail lamps, and a stepped chrome rear bumper with exhaust tips and a hitch.
- **Chevrolet Silverado 1500:** dark, deep space behind the stacked chrome bars and both pairs of headlights, framed tail lamps, and steps in the corners of the rear bumper.
- **Ram 1500:** one bold six-sided chrome frame round a deep dark net, slim headlights with bars of light, upright tail lamps with a red band all round, and one large exhaust tip on each side.
- **Toyota Camry:** crisper exhaust tips with a rolled lip, one clean strip in each fog light, and brighter bands in the lamps. The grille and trunk were already free of badges, and the fin was already there.
- **Honda Civic:** a darker, deeper upper grille, headlights with two strips of light, larger fog light pockets, and a dark rim round the tail lamps.
- **Toyota Corolla:** a deeper, wider grille in a black frame, brighter strips in the swept headlights, and a taller lower rear with a recess, fins and exhaust tips.
- **Toyota RAV4:** squared charcoal plastic over the wheels, silver skid plates in front and behind, chrome-rimmed exhausts, and a spoiler that is black all round.
- **Chevrolet Equinox:** a net behind the chrome bars of both grille openings, chrome-rimmed fog lights, stronger strips in the headlights, wider charcoal plastic, black roof rails, and chrome-rimmed exhausts.
- **All eight:** bright spokes over dark rims with visible brake discs.
- **The seven besides the Camry:** highlights that run straight along the doors and wheel openings, and solid black pillars where the pillars are black.

### Decisions
- No badges, letters or logos.
- Sizes, physics and wheel positions are unchanged.
- 23,396 to 24,682 triangles up close; the limit is 25,000.
- The two trucks with a single exhaust in real life have one on each side here, because the bodies are mirrored.
- The drawings and downloaded models were used for measuring and comparing only. Neither is in the game.

## Every vehicle sounds like itself
Each vehicle has an `audio` block in `vehicles.config.js`; whatever it leaves out comes from its class.

- **Pickups:** V8s that idle at 640 to 650 rpm, with the uneven burble of two banks, a deep exhaust and clear shifts. The F-150 has ten gears, the Silverado 1500 and Ram 1500 eight. A turbo V6 for the F-150 is a change of four numbers, noted beside it.
- **Sedans:** smooth four-cylinders that idle at 720 to 780 rpm. The Camry (eight gears) and Accord (ten, with a faint turbo) shift in steps; the Civic and Corolla hold one drone, as their belt-driven gearboxes do.
- **SUVs:** softer and a little deeper. The RAV4 has eight gears, the Equinox six and a turbo, the CR-V a belt and a turbo.
- **Horns:** two notes each, all ten different; the pickups' are the lowest.
- **Real recordings:** `idle.mp3`, `accel.mp3`, `engine_mid.mp3` and `horn.mp3` in `public/audio/<vehicle>/` take over from the game's own sounds, file by file. Only those of the chosen vehicle are fetched.
- **No restarts:** idle, pulling and coasting are three loops that always run. They fade into each other, so a shift changes only pitch and loudness.
- **Inside and outside:** from the driver's seat, everything outside the car is muffled above 850 to 1,000 Hz and slightly softer.
- **Road:** tires from about 25 mph, wind a little later.
- **Traffic:** the three nearest cars (two on phones) within 65 m, with their own engines, tires, direction and the drop in pitch as they pass.
- **Controls:** a sound button in the HUD and `M` go through full, quiet and off. The volume in Settings stays as it was.

### Decisions
- Gears change only what is heard. Physics, grading and top speeds are the same.
- Gear ratios are those of the real vehicles, rounded; idle and redline speeds, horn notes and exhaust tones are chosen by ear and measurement to fit each kind of engine, not recorded from the real cars.
- Files that are not there are never asked for: the build looks which ones exist.
- Sound starts with the first tap or key, which phones require.

## Skills, tips and Traffic Frenzy
Four videos about "reference points" (lining up parts of the car with the road) were the start of this.

- **What was taken over:** stop where you still see the tires of the car ahead; stop as the line slips under the hood; judge the curb and both sides by a spot on the windshield; back out until the windshield is past the next car; start a corner in reverse a little before the rear wheels reach it.
- **What was not:** creeping up on people on foot to judge the distance, changing lanes on the mirror alone, and a mirror that shows a quarter of the car's own side. The game stops before the stop line, and a lane change needs mirror, signal and shoulder check.
- **Skills page:** ten situations on an old airstrip: stop behind a car, stop at a crosswalk, get around a stalled car, fit through a narrow gap, pull over to the curb, leave a parallel space, change lanes by mirror, back out of a stall, back up to a wall, back around a corner. A card tells the situation and the tip; a second one says what happened. No points. What has been done right is marked.
- **Marks on the windshield:** thin yellow lines in the cockpit view that, from the driver's eye, lie on the right spot of the road. They are worked out for each vehicle: the hood hides about 7 ft of road in a sedan and 16 to 19 ft in a pickup.
- **Tips before a maneuver:** in every drive but Exam Mode, just before a stop, a lane change, a work zone, parking or backing up. At most three times each in a drive, at least 14 seconds apart, never over a warning, never points. `Settings > Driving tips` switches them off.
- **Traffic Frenzy:** next to `Start driving`, on the same road. Up to 50 cars (36 on phones), closer together. Some drivers cut in, brake hard for nothing, tailgate or weave, 11 to 24 seconds apart, with a warning. The sign counts the miles without a crash.
- **Mirrors:** each vehicle has its own center and side mirrors, by the photos of its cockpit and stills of filmed test drives. Pickups hold theirs on a thick, level arm, the others on a short, broad foot.
- **Parking lot and fundamentals:** the limit is 15 mph, and points come off only above 20.

### Decisions
- A simulated student who follows each tip to the letter gets every situation right in seven of the vehicles; tests keep it so.
- Traffic Frenzy is unpleasant but fair: a driver who leaves 2 seconds and reacts in 0.6 is never hit in the tests.

## Loading screen
The menu used to stand there half drawn, for as long as it took to build the four states.

- A sign with a bar and the part being built, over a car on a road, is in `index.html` itself, so that it is the first thing to be drawn. The menu shows once the first picture behind it is there.
- The world is built in parts, with a pause between them for the bar to move.
- Asphalt is speckled on one tile instead of half a million times over.
- iPhones show a picture of the same screen (`public/launch/`) instead of black while they open the installed app, held upright. They may take it only when the app is added to the home screen.
- If the game cannot start, the sign says so and offers to try again.

## Roofs, pillars and wipers
- **Pillars and roofs:** each vehicle has the trim colors and the parts of its photo. All have broad, rounded windshield pillars that turn into the roof line, sun visors, a console with lamps, belts on the middle pillars and handles over the doors. The pickups have handles to climb up by on the windshield pillars, the CR-V a dark glass roof, the RAV4 and Corolla a small fixed window in the corner. `src/lining.js` builds them, `roof` in `src/cockpits.js` says which has what.
- **Side mirrors:** a black panel, or the bar of the small window, fills the corner between the pillar and the door, and the mirror's mount meets it.
- **Wipers on their own:** `K`, the button beside the headlights, or the one in the phone's Controls drawer. They sweep until switched off, rain or not, headlights or not. `H` works as before: with the headlights on, the wipers start by themselves in rain.

### Decisions
- Wipers alone do not pass in rain: the coach and the examiner still ask for headlights, as Alabama, Georgia and Tennessee do whenever wipers are needed. The deduction then reads "Rain: headlights not on".
- The windshield view is as wide as before. The pillars grow towards the side windows, and tests keep the lines of sight free.
- Colors are matched by eye to one photo of each vehicle; other trims of the same car look different.

## Back rows and model years
- **Back rows:** three shaped seats instead of a bench: bolsters, a soft middle with each vehicle's own pattern and stitching, headrests, belts with buckles, an armrest that is folded up or down with cup holders. Around them are the shelf with its loudspeakers (sedans), the levers to fold the seats (SUVs) and the sliding back window (pickups). `src/backrow.js` builds them, `rear` in `src/cockpits.js` says which has what.
- **Model years:** the car lists show the year that a car is drawn after, in brackets. `year` in `vehicles.config.js`.

| Vehicle | Year | From |
|---|---|---|
| Ford F-150 | 2018 | date on the drawing |
| Chevrolet Silverado 1500 | 2015 | undated drawing: two stacked headlights are the 2014-15 front |
| Ram 1500 | 2019 | date on the drawing |
| Toyota Camry | 2021 | date on the drawing |
| Honda Civic | 2022 | date on the drawing |
| Honda Accord | 2018 | date on the drawing |
| Toyota Corolla | 2020 | undated drawing: this body came out as a 2020 |
| Toyota RAV4 | 2020 | undated drawing: a body sold from 2019 on |
| Honda CR-V | 2023 | the drawing says 2022, when this body was shown; in the US it is the 2023 model |
| Chevrolet Equinox | 2018 | date on the drawing |

### Decisions
- The Accord's back row follows a photo of the real one; the Camry's, F-150's, Ram's and Silverado's follow stills, the last of a newer Silverado. The Civic's headrests, pillars and light gray roof follow a video of a 2022 one. The other four have the front seats' pattern on a typical back row of their class.

## Outside details after videos of the real cars
Stills of twenty videos, two for each vehicle, were laid beside the game's cars from the same angle.

- **Wheels:** each has its own. Five broad spokes (Silverado), pairs of spokes (F-150, Ram, Equinox, RAV4), forked ones (Civic, Accord, Corolla, CR-V). Black on the RAV4 and CR-V.
- **Tail lamps** are red glass, not black with red lines. The F-150 has its white reverse lamp low on the inside, the Silverado a smoked one in the middle. What blinks there is red until it does, then amber.
- **Silverado:** honeycomb grille in chrome, one round lens and a bright tile with an amber end in each headlight.
- **F-150:** bright headlight housings, mirrors in the car's color.
- **CR-V:** silver brackets in the front bumper, black mirrors. **Accord:** the bar over the grille is chrome. **RAV4:** broader silver plates under the bumpers.

### Decisions
- Shapes, sizes and logos stay as they were: the drawings are more exact than a photo, and there are no badges on any car.
- Not used: in the first videos the Equinox has the face of 2022, the Corolla is the one sold in Europe, and one of the two CR-V videos shows the body before this one.
- Three later videos replace them. **Corolla** (2020 LE): seats in light gray with dark, quilted middles, light doors and lower dashboard. **Equinox** (2018 LT): dark bars in the chrome grille frame, broader silver frames round the fog lights. The **CR-V** (2024 EX-L) has the same dashboard as the game's; the seats stay black, because the drawing and the photo are of a Sport Touring.

## Ground beside the roads
Hills came from a few sine waves on an 8 m grid, next to nothing in Mississippi, and the roadside was a plain slope.

- **Hills:** three octaves of Simplex noise (190, 84 and 41 m) on top of the broad waves that the roads follow. The same land every time.
- **Beside a two-lane road,** from the centerline: pavement and shoulder level to 6 m, a round ditch down to -0.8 m at 8 m, up again at 10 m, then a smoothstep into the hills by about 47 m.
- **Two layers:** the hills in chunks of 256 m, and over them a strip with a row of points every 4 m along both sides of each road, dense where the ditch bends. A grid fine enough for the ditch would have over ten times as many points.
- **One height:** `net.getTerrainHeight(x, z)` gives whatever is on top. Tires, trees, signs, poles, buildings, crops, deer and cones all stand on it.
- **Colors** by height and slope: red-brown clay in the ditches and on steep banks, with grass growing through; straw on the rises, greener grass in the hollows. Alabama stays the reddest.

### Decisions
- Wider roads reach past 6 m, so there the ditch starts 1.2 m from the pavement's edge, as it does on the two-lane roads.
- The ditch ends before intersections, ramps, bridges, the tunnel, the railroad and the rest stops. Before shops and houses it is less than half as deep, and the ground under buildings, parking lots and fields is nearly even.
- The roads keep their heights, so nothing about driving on them, grading or fuel changes. Whoever leaves the pavement now drops into the ditch; tests drive all ten vehicles out of it again.

## Along the country roads
Twelve drives filmed in the four states (Richton, Forest, Petal and Vicksburg to Clinton in Mississippi; US 331 and Bibb County in Alabama; Columbia, US 64 and Lebanon in Tennessee; Canton, US 301 at Nahunta and the northern mountains in Georgia) showed what the game's roads lacked.

- **Woods close to the road** hide what lies behind them, along 20 stretches and down the side roads. They stay 45 m clear of intersections and 46 m of the railroad, so that drivers see who comes.
- **Rumble strips** are milled into the shoulder of the interstate and of country roads from 55 mph. They hum under a tire, faster with speed.
- **Fences** (four dark boards in Georgia, wire on posts in Tennessee), round hay bales, gravel driveways with mailboxes, porches on the houses, and two power lines on steel towers with a treeless lane under them. All of it is solid.
- **Shadows of trees** come from their simple shapes instead of from every loose leaf, which pays for much of the new woods.

## Biomes: the four states as numbers
All of this is `BIOME_CONFIG` in `src/biomes.js`; change it there and terrain, colors, plants, props, poles and haze follow. Over 120 m on each side of a border every number and color blends into the next state's.

**Where the numbers come from.** Four still pictures of each of the twelve videos, not the moving films. Colors were read from the pictures. Distances are estimates by eye, against a 3.7 m lane, cars and poles; nobody surveyed these roads.

### What makes each state look its own
- **Mississippi:** nearly flat land; the widest ditch, 5 m across; tan chip seal under tall loblollies with a thicket below.
- **Alabama:** bare red clay on banks up to 6.5 m high; rolling hills; planted rows of young pines and broom sedge.
- **Tennessee:** the greenest and steepest, with hollows 7 m deep between pastures; hardwoods, red maples and gray limestone; red-brown pavement.
- **Georgia:** red-orange dirt right beside dark blacktop; corridors of pines shoulder to shoulder; board fences.

### Cross-section of a two-lane road
Distances from the centerline. The lane is 3.7 m wide, with 1.1 m of paved shoulder outside the white line, so the pavement ends at 4.8 m.

|  | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Gravel or dirt verge | 4.8 to 6.0 m | 4.8 to 6.0 m | 4.8 to 6.0 m | 4.8 to 6.4 m |
| Ditch | 6.0 to 11.0 m | 6.0 to 10.0 m | 6.0 to 9.6 m | 6.4 to 9.4 m |
| Its depth | 0.8 m | 0.8 m | 0.65 m | 0.5 m |
| Its steepest side | 44% | 55% | 48% | 42% |
| Embankment, where a ridge was cut | none | up to 6.5 m, from 18 to 29 m | up to 2.5 m, from 18 to 31 m | up to 1.8 m, from 18 to 28 m |
| Hills the road follows | 0.6 m | 8 m | 12 m | 2.5 m |
| More away from it | 0 m | 6 m | 22 m | 1 m |
| Simplex swells, up and down | 3 m | 5 m | 6.5 m | 4.2 m |
| Hollows | none | none | 7 m | none |
| Land 50 to 140 m out, against the road | -2.2 to +1.3 m | -2.6 to +6.3 m | -3.6 to +9.9 m | -2.0 to +2.6 m |
| Its slope: half of it is below, 95% is below | 3%, 8% | 8%, 22% | 13%, 34% | 5%, 11% |

The last two rows were measured on the finished map; the first of them leaves out the lowest and highest 5%.

### Ground and soil
Colors as given to the material, in sRGB. The film-like color grade and the noon sun make them a little warmer and lighter on the screen.

|  | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Asphalt | `#7a7268` | `#716d67` | `#74675c` | `#5d5d60` |
| Verge | `#a3937c` | `#a68472` | `#96918a` | `#b0704c` |
| Bare soil | `#a08761` | `#a35a3a` | `#83745a` | `#b0623d` |
| Clay in ditches and on banks | `#96664a` | `#9c4f31` | `#8a6a4c` | `#b05a34` |
| Bare share of a ditch, of a steep bank | 34%, 70% | 44%, 100% | 18%, 35% | 50%, 85% |
| Roadside grass | `#87905a` | `#7c8851` | `#74864d` | `#7b8a4e` |
| Dry fields | `#b09d68` | `#a1965a` | `#94955a` | `#a19a60` |
| Straw on rises | `#b8a066` | `#b59a5f` | `#b39c63` | `#b69b61` |
| Lush grass in hollows | `#6f7f49` | `#6d7d45` | `#61783f` | `#6a7c43` |
| Pine straw and leaves under trees | `#8b5f41` | `#8a5a3e` | `#7a6547` | `#94603f` |

Read from the video pictures (middle value of a patch, with the camera's own exposure and haze in it):

|  | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Asphalt | `#918078`, I-20 `#765e59` | `#86756d` | `#8c8073`, US 64 `#583e2c` | `#56535a`, US 301 `#8c9c99` |
| Roadside grass | `#63782f` | `#597216` | hay `#d3a56d` | `#6c700b` |
| Line of trees | `#3c5618` | `#485928` | `#424c1f`, maples `#9c3936` | `#243f44` |
| Sky at the horizon | `#bccfe0` | `#989ca6` (overcast) | `#79d7f6` | `#a9c5d6` |
| Sky higher up | `#6ebbea` | | `#0c6dc7` | `#4f84b9` |

### Plants
Distances from here on are from the edge of the pavement.

| Foreground | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Grass tufts | 22 per 10 m, 1.5 to 10 m out, 0.18 to 0.4 m high, `#8d9455` | 18 per 10 m, 1.5 to 10 m out, 0.16 to 0.36 m high, `#83904e` | 26 per 10 m, 1.5 to 12 m out, 0.2 to 0.45 m high, `#7f924c` | 20 per 10 m, 1.8 to 10 m out, 0.16 to 0.36 m high, `#849150` |
| Tall weeds | 6 per 10 m, 2.4 to 11.5 m out, 0.6 to 1.25 m high, `#76813f` | 2.5 per 10 m, 2.4 to 9 m out, 0.5 to 0.9 m high, `#738041` | 4 per 10 m, 2.6 to 10 m out, 0.5 to 1 m high, `#78873f` | 2.5 per 10 m, 3 to 10 m out, 0.5 to 0.9 m high, `#76833f` |
| Broom sedge | 5 per 10 m, 7 to 13 m out, 0.55 to 0.95 m high, `#bfa06a` | 9 per 10 m, 5 to 13 m out, 0.55 to 1 m high, `#c49a62` | 3 per 10 m, 6 to 13 m out, 0.5 to 0.85 m high, `#c2a871` | 6 per 10 m, 4.8 to 12 m out, 0.55 to 0.95 m high, `#c39c66` |

| Midground and background | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Usual wall of woods | `piney` | `rows` | `hardwood` | `corridor` |
| First single trees | 12 m | 11 m | 14 m | 10.5 m |
| 8 m squares with a tree, up to 45 m | 42% | 24% | 28% | 24% |
| Of which kinds | pine 86%, oak 8%, bush 6% | pine 50%, oak 22%, cedar 13%, bush 15% | hickory 42%, oak 26%, maple 14%, cedar 11%, bush 7% | pine 62%, oak 14%, myrtle 14%, bush 10% |
| The same from 45 to 150 m | 13% | 13% | 17% | 14% |
| Blue ridges on the horizon | none | 25% | 100% | 25% |

The walls of woods, row by row (kind, meters between two, meters from the pavement):
- `piney`: thicket every 7.4 m at 13 to 15.4 m; loblolly pine every 8 m at 14 to 18 m; loblolly pine every 9 m at 20 to 26 m; thicket every 11 m at 21 to 26 m.
- `rows`: young pine every 3.9 m at 11.2 to 11.5 m; young pine every 3.9 m at 14.6 to 14.9 m; young pine every 5.6 m at 18 to 18.4 m.
- `hardwood`: thicket every 6.4 m at 12.4 to 14 m; hickory every 11 m at 15.5 to 18.5 m; oak every 22 m at 18 to 22 m; thicket every 11 m at 21 to 25 m.
- `corridor`: bush every 6 m at 10.2 to 11.8 m; loblolly pine every 5.4 m at 11.4 to 13.4 m; loblolly pine every 6.6 m at 16 to 19 m; thicket every 9 m at 18.5 to 21.5 m.

Full-grown pines are 14 to 23 m tall, thickets 5 to 13 m, planted pines 6 to 10 m. Kudzu keeps its own banks from the landmarks section. Trees are drawn up to 400 m away, as flat pictures from 55 to 130 m on.

### Built things and clutter

|  | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Utility poles | every 45 m, 7.5 m out, `#6b5644` | every 48 m, 7.5 m out, `#705c4a` | every 52 m, 7.5 m out, `#8a7f72` | every 42 m, 7.5 m out, `#665241` |
| Sheds | 0.8 per km, 34 to 60 m out | 0.8 per km, 34 to 60 m out | 1.2 per km, 36 to 70 m out | 0.5 per km, 34 to 60 m out |
| Stumps | 5 per km, 12 to 34 m out | 3 per km, 12 to 34 m out | none | 3 per km, 12 to 30 m out |
| Limestone | none | none | 26 per km, 10 to 60 m out | none |
| Fences | wire at one hay field | wire at one pasture | wire, posts every 4.2 m, 1.25 m high | four boards, posts every 2.6 m, 1.35 m high |

Props are counted for one side of the road. Poles are wood, 9.2 m high, with one crossarm and three wires. The rest is the same in all four states: a mailbox 1.25 m from the pavement and 3 m before each driveway; guardrails at bridges, water and steep drops; the ditch fades out at driveways, as over a pipe, but no pipe shows. Welcome signs, state route shields, billboards and landmarks stay as described above.

### Air, sky and sun
The time of day sets haze and light; each state changes the haze a little.

| | Morning | Noon | Evening | Night |
|---|---|---|---|---|
| Haze | `#e4d3c0` | `#d9dccf` | `#e6b083` | `#0c1526` |
| Begins, closes | 110, 860 m | 170, 910 m | 120, 880 m | 60, 700 m |
| Sun above the horizon | 18° | 49° | 15° | |
| Sunlight against skylight | 2.7 to 1.2 | 3.1 to 1.45 | 2.9 to 1.12 | 0.75 to 0.42 |

|  | Mississippi | Alabama | Tennessee | Georgia |
|---|---|---|---|---|
| Haze is tinted by | `#fffdf6` | `#fffaf2` | `#eef6ff` | `#f7fbff` |
| It begins at, closes at | 90%, 95% | 100%, 98% | 112%, 103% | 95%, 97% |

### How it is built
- **Terrain height:** `net.getTerrainHeight(x, z)` blends the presets by `stateWeights(x, z)`. The roads keep their heights, so driving, grading and fuel do not change.
- **Vertex colors:** `groundColor()` in `src/groundview.js` mixes the state's colors by height, slope, distance from the road and depth in the ditch.
- **Scatter:** `src/verge.js` decides where every plant and prop is, the same on every load; `src/vergeview.js` draws them. All plants near the driver are one `THREE.InstancedMesh` of up to 2,800, filled again every 8 m from stretches of 40 m that are worked out when first reached. They shrink to nothing at 75 m. Sheds, stumps and rocks are one instanced mesh each.
- Sheds, stumps and rocks are solid. Cars drive through plants.

### Decisions
- This replaces the single ditch of 6 to 10 m and -0.8 m from the section above; Alabama still has exactly that one.
- A state is what stands there on the map, so a drive along US 82 changes from Georgia to Mississippi without a stop.
- The suburban parkways stay mown: no weeds, sedge or sheds.
- Not taken from the videos: two-story main streets with angled parking, and Spanish moss.

## Freight trains, deer and Atlanta as numbers

Ten videos of freight trains in Mississippi, white-tailed deer and Atlanta's skyline were the reference. Only their still pictures could be looked at. No deer shows in any of those stills, so the deer's sizes and colors come from general knowledge of the southeastern animal.

### Freight trains: `createTrainSystem(scene, net)`

| | |
|---|---|
| Speed, warning | 54 mph; lights flash 18 s before the nose is on the road |
| Train | 2 engines and 9 cars; every kind of car turns up at least once; a new mix each time |
| Engine | 22.4 m long, 4.85 m high, 3.1 m wide, six axles |
| Boxcar, covered hopper, tank car | 17.2, 17.9 and 18.2 m long; 4.6 to 4.75 m high; 28%, 28% and 18% of the cars |
| Double-stack well car | 21.6 m long, 6.15 m high; two containers of 40 or 53 ft; 26% |
| Black livery | body `#26282c`, stripes `#eceae4`, sill `#d9d7d0`, steps `#e0a51c` |
| Red livery | cab `#d5311f`, slanted band `#ece8dc`, hood `#26282e`, sill `#e0a51c` |
| Lights | headlight `#fff1cf`; two ditch lights `#ffe9b8` that take turns at 1.1 Hz while the horn sounds |
| Horn | two long, one short, one long: 15.5 to 12.6, 11.4 to 8.5, 7.4 to 6.5 s before the road, then from 5.3 s until the nose is on it; 311, 370, 415, 494 and 622 Hz |

The colors are those of the two railroads in the videos. Their names, horse head and noodle emblem are trademarks and stay out of a public game: these engines say DEEP SOUTH.

### Railroad track: `createRailroadTrack(scene, curve, options)`

| | |
|---|---|
| Ballast | 3.8 m wide on top, 5.4 m at the foot, 0.4 m high; stone `#6f6a63`, rust `#8a5a3e` along the middle; it darkens down the slopes and thins out over 0.75 m of grass |
| Ties | 2.6 x 0.22 x 0.15 m, one every 0.55 m, `#3b322b` to `#2b241f`, each turned a little |
| Rails | gauge 1.435 m; web `#5a3b2a`, matte; top `#9ea4ab`, metalness 0.85, roughness 0.25 |
| Crossing | dark rubber panels of 2.44 m, level with the road; R X R and a stop bar 15 m before the track; black and white crossbucks, flashing lights, striped arms |
| Beside it | yellow mileposts, a silver and a rusty relay box, weeds along the gravel |
| Distance | ties and plates within 180 m of the driver, clips within 45 m, weeds within 90 m; farther off one textured strip |

Hills are cut and hollows filled to 0.55 m below the crossing's height, so that the bed always lies on the ground.

### Deer: `createDeerHazard(scene, net, trees, month)`

| | |
|---|---|
| Height at the shoulder | buck 0.9 m, doe 0.8 m, yearling 0.68 m |
| Summer coat (April to September) | back `#8f4f2b`, side `#a8623a` |
| Winter coat | back `#6a5847`, side `#8c7560` |
| Belly, throat, rump, underside of the tail | `#f0e9dc` |
| Where | 15 to 27 m from the pavement, within 30 m of at least five trees; none in towns or between the malls |
| When | 35% of the herds at noon, all at dawn and dusk, 75% at night |
| Behavior | they graze; heads come up at 85 m; they run for the trees at 42 m from a moving car, 20 m from a slow one, at 11.5 m/s with the tail up |

These herds always run away from the road. The deer that jump in front of the car are the same three places as before, now with a third animal at dawn, dusk and night.

### Atlanta: `createAtlantaSkyline(scene, net, solids)`

| | |
|---|---|
| Towers | 12 drawn after the real shapes (gold lattice pyramid 238 m, round glass hotel 212 m, stepped crown, twin temples, staircase slab) and 58 lower ones in two humps, Midtown and Downtown |
| At their feet | 64 brick buildings of 9 to 24 m, a stadium with a petal roof, a big wheel, 170 tree crowns |
| Windows | 3 x 3.5 m each; 40% lit at night in four tones, some floors all lit, some dark |
| Seen from | 1,750 m; it fades into the haze |
| The way in, interstate 2,186 to 2,408 m | concrete barrier 1.06 m high, lights of 11.5 m with two arms every 44 m, an overpass with 6.9 m to its surface, a sound wall, a message board |

---

## World edges and crash recovery as numbers

### Edges (`src/edges.js`, `src/mud.js`, `src/edgesview.js`)

| What | Where | Numbers |
|---|---|---|
| Pine belt | both sides of country roads, in blocks of 118 m | 18-35 m from the centerline, five staggered rows, 7-9.5 m between trees; instanced with all other trees |
| Pasture fence | about a third of the blocks on two-lane roads, instead of the near rows | 9.8 m from the pavement, posts every 3 m, three rails, 300 m in view |
| Guardrail | also wherever the land falls more than 1.7 m behind the ditch, for more than 24 m | the W-beam of the bridges |
| Road ends | every road that stops short | concrete barriers over the whole width, four drums with flashing lights, `ROAD CLOSED` boards, three rows of trees |
| Soft ground | from 45 m to 62 m from the centerline | drag of 0.95 to 2.3 per second of the speed. The car can always crawl back. Message: `Thick mud and brush. Turn back to the road` |

- The belt leaves out fields, lots, houses, sights, power lines, the railroad, views and 46 m around intersections.

### Crashes (`src/recovery.js`, `src/physics.js`)

- cannon-es works out the whole crash. The body of the car rubs on the ground at its corners, so it slides on its side or roof and comes to rest. Nothing sets it upright by itself.
- A car that is hit becomes a body of its own (1,650 kg, trucks 16,000 kg), is knocked away, and slides to rest at 6 m/s².
- States: `isOffRoad`, `isFlipped` (roof points up less than 0.35), `postCrashStopped` (hit something at 3.2 m/s or more, then stood 0.5 s).
- The gas does nothing for 0.9 s after a hard hit.
- `Reset to Road (R)` fades in after a crash once the car stands, after 0.5 s flipped, or after 2.2 s off the road without getting anywhere. It never blocks driving, and goes away once the car drives again.
- A reset puts the car at rest and upright in the right lane at the nearest point of the road, and clears the wreck. Other cars pass through it for 1.5 s.
- Graded drives still end with a collision, but the scorecard waits until the car has come to rest (at most 4.6 s).

---

## People as numbers

### `createHumanCharacter(options)` (`src/human.js`, drawn by `Crowd` in `src/humanview.js`)

- 1.72 m ± 8%, seven and a half heads tall, 0.94-1.11 times as broad, seven figures from broad shoulders to broad hips.
- One body with smooth normals, about 800 triangles, and up to 300 more for what somebody wears. Everyone is drawn in one instanced draw, plus one for the soft dark under their feet.
- Joints: hips, spine, neck, shoulders, elbows, knees, ankles. The angles are worked out on the processor, and the bending happens in the shader.
- **Walking:** three sines per joint, taken from measured human gait. The pace follows the foot on the ground, which slides less than 0.12 m/s. About 120 steps a minute at 1.4 m/s. The hips rise and fall 2-5 cm, because the lower foot always stands on the ground.
- **Standing:** breathing, shifting weight from leg to leg, looking around.
- **At a curb:** they wait for WALK, look left and right for 1.1 s, and stay on the curb while a car moves within 15 m. They watch the student's car within 32 m.
- Beyond 60 m they get a new pose 15 times a second instead of every frame.

| Role | What they wear and do |
|---|---|
| `pedestrian` | jeans, khakis or shorts, t-shirt or button-down, sneakers or boots; some with a cap, backpack, briefcase or phone in hand |
| `country` | the same without bags, more caps |
| `worker` | orange or yellow vest with reflecting bands, white hard hat; flaggers hold the paddle, a crew of three works behind the cones |
| `driver` | sits; whose arms hold the wheel, see [the driver's arms](#the-drivers-arms-as-numbers) |

- **Drivers:** from the student's own seat, trunk and legs are this body, and the arms are their own (below). Seen from outside, in the student's car as in every other, the driver is worked out behind the glass by the window shader (head, hair, shoulders, and both arms bent at the elbow, hands at a quarter to three), so they cost no triangles. Parked cars are empty.

## The driver's arms as numbers

What the student sees of themselves at the wheel. `src/arms.js` works it out (pure maths), `src/armsview.js` draws it.

- **Grip:** each hand has a point on the rim, 75° to its side from the top (a quarter to three), and turns by exactly the angle of the drawn wheel. No hand goes nearer to the top than 61°, so no number on the dials is ever covered.
- **Bones:** shoulder to elbow 0.29 m, elbow to wrist 0.25 m, wrist to grip 0.09 m, solved with the law of cosines for every frame. No bone changes its length, and every grip is within reach of a shoulder that stays on the seat. The elbow is bent towards a pole that points down and out, and further out while the hand is before the belly.
- **Hands on the rim:** a hand turns about the rim to where its forearm comes from, and may hold it askew by 10°. The wrist bends by 39° at most. The forearm turns between elbow and wrist, as a real one does.
- **Large angles:** as learners are taught to steer, hand to hand. The pulling hand holds on for 93°, then goes back up along the rim for the next pull, while the other one holds. At every angle one hand holds the rim. A hand that slides opens its fingers, so that the spokes pass. The arms never cross. The wheel is drawn turning up to 241° each way.
- **Shape:** palm, four fingers in five parts that close round the rim, a thumb along it with its nail, a tapered forearm, a rolled-up sleeve with a cuff in two folds, and a plain wristwatch on the left. Smooth normals, 1,696 triangles in one draw. For that, the student's body is drawn with 456 triangles instead of 1,580: its head, hair, bags and old arms were never seen.
- **Seat:** in a sedan the student leans back 0.17 rad, in a pickup 0.07. The eyes stay where they were in every car, with the shoulders 0.2 m below them.
- **Settings:** `Show driver arms`, on at first.

### Going back to a mistake in Story Mode

Added on December 29, 2026. In Story Mode a mistake can be made right, and its points come back.

- **The score opens it.** Once points are lost, `Why?` shows beside the score. Tapping the score (or `L`) stops the drive and lists every deduction, the latest one open with its picture, what happened and what to do instead.
- **Go back and fix it** starts shortly before the spot, planned like practice (Milestone 22), with `MAKE IT RIGHT` in place of the score. Other mistakes on the way cost nothing. A mistake whose situation cannot be brought back asks for the same stretch of road without it.
- **Done right:** the points return, what the readiness bonus had covered returns to the bonus, and the drive goes on from where it was, at rest in the lane or at the start of the drill step under way. Done wrong: `Try Again`, or on without the points.
- **After a failed chapter** the report has the same button. At 70 or more again, and with no crash left, the chapter goes on from where it ended. A failed chapter still ends a single-sitting run.
- **After a passed chapter** it raises the score, which is saved if it is the best.
- The report marks such mistakes `Fixed`, and the license counts them apart from the violations. Outside Story Mode the button is still `Practice this`, which never counts.
- In code: `Exam.makeRight()`, `keep()`, `restore()` and `mend()` on the hazards of each place, `goBack()`, `endFix()` and `comeBack()` in `src/main.js`.

### The light in the cabin

The student's car has a soft, even light of its own, which costs nothing to work out. Since December 29, 2026 it goes with the time of day (`cabin` in `src/daylight.js`, `cabinLight()` in `src/sky.js`): 1 at noon, two thirds and golden in the morning, less than half and amber in the evening, a tenth and bluish at night. Clouds take it towards the same gray at every hour of the day, half as bright as noon. Dials and screens keep their own light.

## Drivable Atlanta as numbers

Atlanta is part of the same seamless country map, not a level of its own: `src/cityplan.js` holds the plan (pure data and
maths), `src/cityview.js` draws it with the pieces of
`src/streetkit.js` (shared with the downtown test), `src/walkers.js` moves the people. The graded four-state route is unchanged.

### Route layout

Compressed road-trip scale: 9.9 km from the start in Mississippi to downtown, 7.5 minutes at the posted limits (6 at a steady 60 mph).

| Segment | Road | Length | Lanes | Limit |
| --- | --- | --- | --- | --- |
| Mississippi and Alabama | US-82, Delta Highway, Pine Road, Red Clay Road, County Road 12 | as before | 2 | 25 to 55 |
| Tennessee foothills | on-ramp and interstate, as before | 2.4 km | 4 | 65, 35 in the bends |
| `HIGHWAY_TO_ATLANTA` | `atl-connector`, from the east arm of the parkway lights | 2.5 km | 6, divided by a jersey barrier | 45, 65, 55, 45, 35 |
| Exit | `atl-exit`, leaves the right lane by a lane of its own | 0.55 km | 1 | 55, 45, 30 |
| `ATLANTA_CITY` | five avenues by five streets, 110 m apart: 4 by 4 blocks | 440 m square | 4 | 30 |

* The freeway climbs northeast, then bends southeast into a straight of 300 m that points at the towers: they come up over
  the trees about 1.2 km ahead. The exit lane opens on that straight, and the freeway curves away to the left. It ends at the
  east side of the grid, which is also the way out of town.
* Overhead signs: I-20 East and Atlanta, I-75/I-85, the exit half a mile and a quarter mile before it, and the exit itself. The cruise card
  says "Exit Right → Downtown Atlanta" from 900 m before the ramp.
* The biome runs from Georgia pines and red banks into suburbs: apartment and office blocks between the trees, tall lights
  on the barrier, then the city.

### `ATLANTA_CITY`

* Streets: four lanes, no parking lane, curbs of 0.15 m, sidewalks of 4.2 m, crosswalks and WALK signs at all 25 lights.
* Every block is flat at 4 m. The country's ground is lowered under it, so nothing floats and nothing pokes through.
* Each block has four parcels, each flush with the sidewalk on two sides: a glass tower on a podium of shops, a brick
  building with shops below, or a parking deck. One block is a park with a ring fountain.
* All around the grid stand more buildings. Side streets end after 45 m at concrete barriers with a building across the way behind them, and the outer avenues
  make a loop, so there is no way to fall out of town.
* People wait at crosswalks, stroll round the blocks and stand outside the shops. Drivers must yield as downtown.
* Up to 24 cars, 88% of them put on the city's own streets while the student is there.

### Streaming

* Physics: only solids within 12 m of the car have a body (as everywhere), so the whole city costs nothing at rest.
* Streets, shops, lamps, signals and trees are drawn within 420 m of the city, people within 135 m (simpler ones beyond 38 m), walkers move within 230 m.
* Merged scenery of the country is switched off in town where it is more than 460 m away, and comes back on the way out. It is not
  taken out of memory, so there is no pause at the city limits.
* Towers, blocks round the grid, lamps, signals and trees are `InstancedMesh`.

### Start in Atlanta

The Start list has "Start in Atlanta" at the top for every road: it puts the car on Peachtree Street in the grid.

## Building zones as numbers

Every stretch of country road is in a zone, and the shops of Red Clay Road, County Road 12, US-82 and the three Georgia mall roads stand on parcels. `src/zones.js` holds the
`ZoneManager` (pure data and maths, `net.zones`), `src/zoneview.js` draws it, `src/pads.js` has the graded ground that parcels
share with the pull-offs.

### Zones

| Zone | Where | Limit | Setback | What stands there |
| --- | --- | --- | --- | --- |
| `RURAL` | wherever nothing else is planned | 55 | 25 to 45 m | ranch houses and barns with gravel driveways and mailboxes, fenced pastures |
| `HIGHWAY_NODE` | County Road 12 at the interstate | 55 | 20 to 30 m | diner, gas station with a canopy, tall pole signs, paved aprons |
| `STRIP_CORRIDOR` | Red Clay Road before the town; Peach Parkway, Mall Boulevard and Dogwood Drive in Georgia | 45, 35 | 26.7 m | strip malls of 4 to 6 bays, straight or L-shaped, behind a striped lot |
| `MAIN_STREET` | Red Clay Road before the town lights, County Road 12 behind them, US-82 round the courthouse | 25 | 0 | two-story brick shops flush with the sidewalk, parallel parking, awnings, street lamps |

The corridor that shows all of it is Red Clay Road: covered bridge, 45 mph, strip mall, 35, Main Street at 25, the lights.
Its last 190 m were graded to an even 3.4 %, since shops need a street that climbs evenly.

Georgia has nine strip malls on parcels of the same kind, on four-lane roads with a raised median, so each is reached from its own
side. US-82 starts in a courthouse town: Main Street on both sides for 180 m, with the courthouse's lawn as one of its lots. All of
this is Georgia; the state line to Mississippi is at 818 m. The limits on US-82 go 25, 35 at 195 m, 45 at 260 m, 35 at the work
zone, then 55.

### `createBuildingParcel(net, spec)`

* A parcel has its own axes: a, m along the road, and o, m out from the pavement. `strip` parcels are a plane that follows
  the road at half its slope; `row` parcels follow the sidewalk.
* The ground under a parcel **is** its plane: `getTerrainHeight` takes it as it takes a road, blends it to the road's edge over
  the first 6.5 m and into the hills behind over 20 m. A building stands on a footing that reaches below the lowest corner.
* `anchor` makes the first shop of a mall twice as wide and taller; `wing` makes the mall an L; `{ lawn: m }` leaves a green in a row.
* No road sign stands in an apron: `ZoneManager.ways()` moves it.
* Every strip parcel has two aprons to the road, a lane to the back, stalls with parking stops, light poles, a pole sign
  by the road, shrub beds, dumpsters behind, machines on the roof and parked cars.
* Main Street: parking lane of 2.5 m, curb of 0.15 m, sidewalk of 4.2 m, shops up to the sidewalk. People stroll and stand about;
  nobody steps into the road there, so the graded route stays as it was.

### Cues for the driver

Limits step down 55, 45, 35, 25 on the way in and back up on the way out. In a zone, utility poles stand closer (0.72 of the usual
gap in a corridor, 0.6 on Main Street) and street lights appear; sidewalks only on Main Street.

### Cost

Parking stops, light poles, dumpsters, shrubs, roof machines, benches, planters and street lamps are one `InstancedMesh` each for the
whole country and only what is near is drawn. Parked cars share the traffic's instanced fleet. Beyond 80 m they are one mesh for every 45 m
of lot, and beyond 170 m they are not drawn. Measured in a software renderer against the version before the malls: Georgia's roads
take 14 to 26 % more time a frame (at worst 612,000 triangles, 426,000 before), US-82 in the town 6 to 20 %. Not measured on a phone.

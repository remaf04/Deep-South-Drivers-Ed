// What to say about each deduction: what happened, and what to do next time. Pure text.

/** [message, what happened, what to do]; $1 and $2 are the numbers or names in the message. */
const LINES = [
  // Stops, lights and turns
  [/^Rolling stop, slowest speed (\d+) mph/, 'You rolled through at $1 mph.', 'Stop fully until you read 0, then go.'],
  [/^Ran the stop sign/, 'You drove past the stop sign without slowing enough.', 'Brake early, and stop fully before the white line.'],
  [/^Rolled through a stop bar/, 'You slowed down, but the car never stopped.', 'Stop fully until you read 0, then go.'],
  [/^Drove through a stop bar/, 'You drove over the stop bar without stopping.', 'Brake early, and stop with your bumper just before the bar.'],
  [/^Ran a red light/, 'You went into the intersection on a red light.', 'Stop before the white line and wait for green.'],
  [/^Turned left on a red arrow/, 'You turned left while the arrow was red.', 'Wait for the green arrow, or a flashing yellow one with nobody coming.'],
  [/^Turned right at a NO TURN ON RED/, 'You turned right on red where a sign forbids it.', 'Look for the sign at the light, and wait for green when it is there.'],
  [/^Rolled a right turn on red/, 'You turned right on red without stopping first.', 'Stop fully before the line, check that it is clear, then turn.'],
  [/^Blocked the crosswalk/, 'You stopped past the line, on the crosswalk.', 'Stop with your bumper before the white line.'],
  [/^Failed to yield on flashing yellow arrow/, 'You turned left in front of oncoming cars.', 'On a flashing yellow arrow, let them all pass before you turn.'],
  [/^Failed to yield right-of-way at 4-way stop/, 'You went when it was another car\'s turn.', 'Let the car that stopped first go first. Go when the way is clear.'],
  [/^Failed to yield right-of-way$/, 'You pulled out in front of a car that goes first.', 'Wait at the bar until that car has passed, then go.'],
  [/^Failed to yield to a pedestrian/, 'You drove onto the crosswalk with somebody on it.', 'Stop before the crosswalk and wait until your side is clear.'],
  [/^Failed to yield in parking lot/, 'You did not wait for somebody in your way.', 'Stop for people on foot and for cars that are backing out.'],
  [/^Ran the flagger/, 'You drove past the flagger\'s STOP sign.', 'Stop at the line, and go only when the sign says SLOW.'],
  [/^Failed to stop at the railroad/, 'You crossed the white line with the red lights flashing.', 'Stop before the line, and wait until the lights go off.'],
  [/^Wrong way on a ONE WAY/, 'You drove against the traffic on a one-way street.', 'Read the ONE WAY signs before you turn. Turn around when it is safe.'],
  // Signals and looks
  [/^Turned (left|right) without signaling/, 'You turned $1 with your blinker off.', 'Signal $1 about 100 feet before the turn.'],
  [/^Signaled too late/, 'Your blinker came on in the last few feet.', 'Signal as soon as you know your turn, well before the bar.'],
  [/^Started the three-point turn without/, 'You swung out with your blinker off.', 'Stop at the right curb and signal left before you turn.'],
  [/^Pulled over without signaling/, 'You moved to the curb with your blinker off.', 'Signal right before you leave your lane.'],
  [/^Passed without signaling/, 'You pulled out to pass with your blinker off.', 'Signal left and look over your left shoulder before you pull out.'],
  [/^Failed to signal lane change/, 'You changed lanes with your blinker off.', 'Signal first, look over your shoulder, then move over.'],
  [/^Failed to check blind spot/, 'You changed lanes without looking over your shoulder.', 'Look at the blind spot on that side just before you move.'],
  [/^Backed up without looking/, 'You backed up without looking behind you.', 'Look over your shoulder before you move, and keep looking.'],
  // Speed
  [/^Speeding in a school zone, (\d+) in a (\d+)/, 'You were doing $1 mph in the $2 mph school zone.', 'Slow to $2 before the zone starts, and hold it to the end.'],
  [/^Speeding in a work zone, (\d+) in a (\d+)/, 'You were doing $1 mph in the $2 mph work zone.', 'Ease off early. Speeding costs double around road work.'],
  [/^Speeding in the parking lot, (\d+) in a (\d+)/, 'You were doing $1 mph in the lot.', 'Keep to $2 mph. People step out between parked cars.'],
  [/^Speeding, (\d+) in a (\d+)/, 'You were doing $1 mph where the limit is $2.', 'Lift off the gas before the new sign, and check your speed there.'],
  [/^Unsafe curve speed, (\d+) on a (\d+)/, 'You took the bend at $1 mph. The yellow sign says $2.', 'Brake before the bend, not in it.'],
  [/^Driving too fast for wet conditions, (\d+) in a (\d+)/, 'You were doing $1 mph on a wet road.', 'In rain, stay at least 10 mph under the $2 limit.'],
  [/^Rain: headlights and wipers/, 'It was raining, and your headlights and wipers were off.', 'Turn them on as soon as the first drops fall.'],
  [/^Rain: headlights not on/, 'It was raining. Your wipers were on, but your headlights were off.', 'Whenever you need the wipers, turn on the headlights too.'],
  [/^Drove at night without headlights/, 'You drove in the dark with your headlights off.', 'Turn your headlights on before you pull away.'],
  [/^Failed to dim high beams for an oncoming/, 'Your high beams were in an oncoming driver\'s eyes.', 'Switch to low beams when you see headlights coming, at least 500 feet away.'],
  [/^Failed to dim high beams behind/, 'Your high beams were in the mirrors of the car ahead.', 'Use low beams within 300 feet of the car ahead.'],
  [/^High beams on lit city streets/, 'You drove downtown with your high beams on.', 'Use low beams where there are streetlights.'],
  [/^Tailgating commercial vehicle/, 'You were too close behind the log truck.', 'Stay 3 seconds back, so its driver can see you.'],
  [/^Passed on a double yellow/, 'You passed the truck across a double yellow line.', 'Wait for a broken yellow line with nobody coming.'],
  [/^Jerky pedal control/, 'You pressed a pedal too hard.', 'Squeeze the gas and the brake gently.'],
  // Position
  [/^Crossed the double yellow/, 'Your left wheels crossed the double yellow line.', 'Look far ahead, and keep the car in the middle of your lane.'],
  [/^Crossed the median/, 'You drove onto the middle of the road.', 'Keep right of the yellow line until your turn lane opens.'],
  [/^Drifted off the paved shoulder/, 'Your wheels went past the edge of the pavement.', 'Look far ahead, and steer in small movements.'],
  [/^Drove off the pavement/, 'You left the road.', 'Slow down before you turn, and look where you want to go.'],
  [/^Drove over the curb/, 'You drove over the curb.', 'Turn more slowly, and start the turn a little later.'],
  [/^Touched a curb/, 'A wheel touched the curb.', 'Go slowly near the curb, and watch it in your mirror.'],
  [/^Hit a (traffic )?cone/, 'You hit a cone.', 'Slow down, and steer around it with room to spare.'],
  [/^Missed a turn in the cone slalom/, 'You passed a cone on the wrong side.', 'Go left of one cone and right of the next. Turn before you reach each one.'],
  [/^Wandered off the painted line/, 'You moved more than 3 feet off the line.', 'Look at the far end of the line, not at the hood.'],
  [/^Crossed the stop bar/, 'Your bumper went over the bar.', 'Slow to a crawl, and stop within 2 feet of it.'],
  [/^Cut across parking stalls/, 'You drove across the painted stalls.', 'Drive along the aisles, even when the stalls are empty.'],
  // Maneuvers
  [/^Drifted away from the curb while backing/, 'You drifted away from the curb while backing up.', 'Back slowly, and make small corrections early.'],
  [/^Needed (\d+) moves/, 'You needed $1 moves to turn around.', 'Turn the wheel all the way, and use the full width of the street.'],
  [/^Pulled over (.+) from the curb/, 'You stopped $1 from the curb.', 'Ease closer and straighten up. Stop within 12 inches.'],
  [/^Not parked straight along the curb/, 'The car was at an angle to the curb.', 'Straighten the wheels, and creep forward until you are parallel.'],
  [/^Hit the curb while parking/, 'A wheel hit the curb.', 'Back in slowly, and straighten as the front clears the car ahead.'],
  [/^Bumped a parked car/, 'You touched a parked car\'s bumper.', 'Stop before you reach it, and shift to the other gear.'],
  [/^Not parked after three tries/, 'You were not in the space after three tries.', 'Start right beside the front car, then back in slowly.'],
  [/^Skipped the safety check: (.+)/, 'You skipped part of the safety check: $1.', 'Show the examiner every item before you drive.'],
  // Collisions
  [/^Collision with a deer/, 'You hit a deer.', 'Brake hard in your lane as soon as you see one. Do not swerve.'],
  [/^Collision with a train/, 'You were on the track when the train came.', 'Never cross the line while the red lights flash.'],
  [/^Collision with a pedestrian/, 'You hit somebody on foot.', 'Slow down near people, and stop until they are out of your way.'],
  [/^Collision with another vehicle/, 'You hit another car.', 'Look well ahead, leave more room, and brake sooner.'],
  [/^Collision with (.+)/, 'You hit $1.', 'Slow down, and look where you want the car to go.'],
];

/** { what, todo, known } for a deduction's message. */
export function feedback(message) {
  for (const [pattern, what, todo] of LINES) {
    const found = pattern.exec(message);
    if (!found) continue;
    const fill = (text) => text.replace(/\$(\d)/g, (_, i) => found[i]);
    return { what: fill(what), todo: fill(todo), known: true };
  }
  return { what: `${message}.`, todo: 'Slow down and give yourself more time.', known: false };
}

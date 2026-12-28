// Every vehicle of the game, as data. To add one: put its .glb into public/models and one entry into VEHICLES.
//
//   { id: 'nissan-altima', name: 'Nissan Altima', class: 'sedan' }
//
// is enough. Whatever an entry leaves out comes from its class in CLASSES; any number there can be set for one vehicle
// alone. The ten below need no file: src/sculpted has their bodies. Any other whose file is missing or can't be read is
// drawn by the game itself, at its own size.
//
// Who it is
//   id            the vehicle's name in files, settings and addresses: small letters, digits and hyphens
//   name, blurb   for the menu
//   class         'sedan', 'suv' or 'pickup'
//   filePath      the model, in public/; models/<id>.glb if left out
//   isTraffic     true: other drivers and parked cars use this model as well as the student. Only for a light one,
//                 see TRAFFIC_TRIANGLES in traffickit.js
//
// How big it is, in m. Grading, parking spaces and collisions go by these, not by the model.
//   length, width, height, wheelbase, trackWidth (between the middles of the tires), wheelRadius
//   targetLength  how long the model is made, if not length: say, when a tow bar sticks out of it
//
// How the model is read; leave these out unless a model comes out wrong
//   turn          degrees to turn it to the left, if it faces the wrong way
//   glass         'clear' (see-through, the default) or 'dark', for a model with nothing inside
//   castShadow, receiveShadow   both true. Traffic farther off than 80 m never casts any
//
// How it drives
//   mass                  kg
//   maxEngineForce        N, away from a stop
//   enginePower           W: at speed the engine pulls with enginePower / speed
//   maxSpeedMph           where the engine stops pulling
//   maxBrakeForce         N, with the pedal on the floor on dry asphalt
//   frictionSlip          grip of the tires; what they can hold is about this times the weight on them
//   suspensionStiffness, suspensionDamping, suspensionRestLength (m), rollInfluence
//   maxSteerAngle         rad at the front wheels, when parking
//   cornerLateral         m/s² that full lock may ask for up to 30 mph
//   maxLateral            the same from 55 mph on: less, so that small movements of the wheel stay small there
//   steeringRate          how fast a held key turns the wheel, 1 for the usual
//   seatHeight            m that the driver sits higher than in a sedan
// How it looks
//   lacquer               true: a loaded model gets the game's own clear-coat paint in place of its own (false: kept as made)

export const CLASSES = {
  sedan: {
    length: 4.8, width: 1.84, height: 1.44, wheelbase: 2.8, wheelRadius: 0.33, mass: 1500,
    maxEngineForce: 5180, enginePower: 97500, maxSpeedMph: 120, maxBrakeForce: 11040, frictionSlip: 1.25,
    suspensionStiffness: 30, suspensionDamping: 3, suspensionRestLength: 0.35, rollInfluence: 0.35,
    maxSteerAngle: 0.54, cornerLateral: 7.4, maxLateral: 5.5, steeringRate: 1, seatHeight: 0,
  },
  suv: {
    length: 4.65, width: 1.87, height: 1.69, wheelbase: 2.7, wheelRadius: 0.36, mass: 1640,
    maxEngineForce: 5410, enginePower: 101700, maxSpeedMph: 115, maxBrakeForce: 11740, frictionSlip: 1.22,
    suspensionStiffness: 25, suspensionDamping: 3.3, suspensionRestLength: 0.35, rollInfluence: 0.3,
    maxSteerAngle: 0.54, cornerLateral: 7.1, maxLateral: 5.2, steeringRate: 0.95, seatHeight: 0.23,
  },
  pickup: {
    length: 5.82, width: 2.05, height: 1.95, wheelbase: 3.7, wheelRadius: 0.41, mass: 2220,
    maxEngineForce: 6880, enginePower: 133200, maxSpeedMph: 105, maxBrakeForce: 14810, frictionSlip: 1.2,
    suspensionStiffness: 27, suspensionDamping: 2.9, suspensionRestLength: 0.35, rollInfluence: 0.24,
    maxSteerAngle: 0.63, cornerLateral: 7, maxLateral: 4.8, steeringRate: 0.85, seatHeight: 0.45,
  },
};

export const VEHICLES = [
  {
    id: 'ford-f150', name: 'Ford F-150', class: 'pickup', glass: 'dark',
    blurb: 'Tall and wide, with a long bed to mind in tight turns',
    length: 5.89, width: 2.03, height: 1.96, wheelbase: 3.683, wheelRadius: 0.42, mass: 2150,
    maxEngineForce: 6660, enginePower: 129000, maxBrakeForce: 14340, maxSteerAngle: 0.63,
  },
  {
    id: 'chevrolet-silverado-1500', name: 'Chevrolet Silverado 1500', class: 'pickup', glass: 'dark',
    blurb: 'The heaviest hood, a broad grille and a long way to stop',
    length: 5.84, width: 2.06, height: 1.92, wheelbase: 3.65, mass: 2200,
    maxEngineForce: 6820, enginePower: 132000, maxBrakeForce: 14680, maxSteerAngle: 0.64,
  },
  {
    id: 'ram-1500', name: 'Ram 1500', class: 'pickup', glass: 'dark',
    blurb: 'A raised hood you look over, and the most weight to stop',
    length: 5.816, width: 2.08, height: 1.95, wheelbase: 3.673, mass: 2300,
    maxEngineForce: 7130, enginePower: 138000, maxBrakeForce: 15340, maxSteerAngle: 0.62,
  },
  {
    id: 'toyota-camry', name: 'Toyota Camry', class: 'sedan', glass: 'dark',
    blurb: 'The driving school\'s own car: steady and easy to see out of',
    length: 4.894, width: 1.838, height: 1.45, wheelbase: 2.824, wheelRadius: 0.335, mass: 1580,
    maxEngineForce: 5450, enginePower: 102700, maxBrakeForce: 11620, maxSteerAngle: 0.53,
  },
  {
    id: 'honda-civic', name: 'Honda Civic', class: 'sedan', glass: 'dark',
    blurb: 'Small and nimble: the easiest to park and turn around',
    length: 4.674, width: 1.801, height: 1.41, wheelbase: 2.736, wheelRadius: 0.325, mass: 1330,
    maxEngineForce: 4660, enginePower: 86450, maxBrakeForce: 10050, maxSteerAngle: 0.57, steeringRate: 1.12,
  },
  {
    id: 'honda-accord', name: 'Honda Accord', class: 'sedan', glass: 'dark',
    blurb: 'Long and settled at highway speed',
    length: 4.852, width: 1.86, height: 1.45, wheelbase: 2.83, mass: 1530,
    maxEngineForce: 5280, enginePower: 99450, maxBrakeForce: 11260, maxSteerAngle: 0.53, suspensionStiffness: 28, suspensionDamping: 3.3,
  },
  {
    id: 'toyota-corolla', name: 'Toyota Corolla', class: 'sedan', glass: 'dark',
    blurb: 'Compact, with light steering',
    length: 4.63, width: 1.78, height: 1.435, wheelbase: 2.7, wheelRadius: 0.32, mass: 1360,
    maxEngineForce: 4420, enginePower: 78880, maxBrakeForce: 10010, maxSteerAngle: 0.55, steeringRate: 1.2,
  },
  {
    id: 'toyota-rav4', name: 'Toyota RAV4', class: 'suv', glass: 'dark',
    blurb: 'A higher seat and square corners you can judge',
    length: 4.6, width: 1.855, height: 1.69, wheelbase: 2.69, mass: 1650,
    maxEngineForce: 5440, enginePower: 102300, maxBrakeForce: 11820, maxSteerAngle: 0.54,
  },
  {
    id: 'honda-cr-v', name: 'Honda CR-V', class: 'suv', glass: 'dark',
    blurb: 'A smooth ride with a long view ahead',
    length: 4.625, width: 1.855, height: 1.679, wheelbase: 2.7, mass: 1620,
    maxEngineForce: 5350, enginePower: 100440, maxBrakeForce: 11600, maxSteerAngle: 0.54, suspensionStiffness: 24,
  },
  {
    id: 'chevrolet-equinox', name: 'Chevrolet Equinox', class: 'suv', glass: 'dark',
    blurb: 'Wide and rounded, with a smooth ride',
    length: 4.652, width: 1.843, height: 1.661, wheelbase: 2.725, wheelRadius: 0.365, mass: 1640,
    maxEngineForce: 5410, enginePower: 101680, maxBrakeForce: 11740, maxSteerAngle: 0.53,
  },
];

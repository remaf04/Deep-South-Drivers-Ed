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
//   year          the model year that its body and cockpit are drawn after, shown in brackets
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
// How it sounds: audio, a block of its own. Any number left out comes from the class. src/audio reads it
//   cylinders, layout     8 and 'v', or 4 and 'inline'
//   idle, redline         rpm
//   gears, finalDrive     what a turn of the wheels makes of the engine: from first to top gear, and the axle
//   cvt                   [lowest, highest] ratio of a belt, in place of gears: the engine then rises and falls without steps
//   calmShift             rpm where it changes up with a light foot; with the pedal down it waits until near the redline
//   shiftTime, shiftDip   s that a shift takes, and how much of the pull is gone meanwhile, 0..1
//   uneven, rough, rasp   0..1: burble of two unlike banks, how much one firing differs from the next, rushing gas
//   turbo                 0..1: how much of its whistle is heard
//   boom, boomGain        Hz and dB of the note that the exhaust itself adds
//   muffler               Hz above which it swallows the sound, at rest; more gets out with gas and revs
//   level                 loudness, 1 for the usual
//   cabin                 Hz above which the closed car swallows what is outside, for the view from the seat
//   horn                  the two notes, Hz
//   recorded              rpm at which real recordings were made: { idle, accel, engine_mid }. See README.md
//
// How it looks
//   lacquer               true: a loaded model gets the game's own clear-coat paint in place of its own (false: kept as made)

export const CLASSES = {
  sedan: {
    length: 4.8, width: 1.84, height: 1.44, wheelbase: 2.8, wheelRadius: 0.33, mass: 1500,
    maxEngineForce: 5180, enginePower: 97500, maxSpeedMph: 120, maxBrakeForce: 11040, frictionSlip: 1.25,
    suspensionStiffness: 30, suspensionDamping: 3, suspensionRestLength: 0.35, rollInfluence: 0.35,
    maxSteerAngle: 0.54, cornerLateral: 7.4, maxLateral: 5.5, steeringRate: 1, seatHeight: 0,
    audio: {
      cylinders: 4, layout: 'inline', idle: 760, redline: 6600, gears: [5.25, 3.03, 1.95, 1.46, 1.22, 1, 0.81, 0.67], finalDrive: 2.8,
      calmShift: 2050, shiftTime: 0.28, shiftDip: 0.45, uneven: 0, rough: 0.06, rasp: 0.2, turbo: 0, boom: 135, boomGain: 4, muffler: 620, level: 0.8,
      cabin: 1000, horn: [420, 500], recorded: { accel: 3000, engine_mid: 2200 },
    },
  },
  suv: {
    length: 4.65, width: 1.87, height: 1.69, wheelbase: 2.7, wheelRadius: 0.36, mass: 1640,
    maxEngineForce: 5410, enginePower: 101700, maxSpeedMph: 115, maxBrakeForce: 11740, frictionSlip: 1.22,
    suspensionStiffness: 25, suspensionDamping: 3.3, suspensionRestLength: 0.35, rollInfluence: 0.3,
    maxSteerAngle: 0.54, cornerLateral: 7.1, maxLateral: 5.2, steeringRate: 0.95, seatHeight: 0.23,
    audio: {
      cylinders: 4, layout: 'inline', idle: 730, redline: 6400, gears: [5.25, 3.03, 1.95, 1.46, 1.22, 1, 0.81, 0.67], finalDrive: 3.18,
      calmShift: 1950, shiftTime: 0.32, shiftDip: 0.4, uneven: 0, rough: 0.05, rasp: 0.15, turbo: 0, boom: 105, boomGain: 5, muffler: 470, level: 0.8,
      cabin: 850, horn: [400, 480], recorded: { accel: 3000, engine_mid: 2200 },
    },
  },
  pickup: {
    length: 5.82, width: 2.05, height: 1.95, wheelbase: 3.7, wheelRadius: 0.41, mass: 2220,
    maxEngineForce: 6880, enginePower: 133200, maxSpeedMph: 105, maxBrakeForce: 14810, frictionSlip: 1.2,
    suspensionStiffness: 27, suspensionDamping: 2.9, suspensionRestLength: 0.35, rollInfluence: 0.24,
    maxSteerAngle: 0.63, cornerLateral: 7, maxLateral: 4.8, steeringRate: 0.85, seatHeight: 0.45,
    audio: {
      cylinders: 8, layout: 'v', idle: 650, redline: 5800, gears: [4.56, 2.97, 2.08, 1.69, 1.27, 1, 0.85, 0.65], finalDrive: 3.23,
      calmShift: 1750, shiftTime: 0.4, shiftDip: 0.65, uneven: 0.6, rough: 0.12, rasp: 0.3, turbo: 0, boom: 70, boomGain: 8, muffler: 430, level: 1.1,
      cabin: 900, horn: [294, 370], recorded: { accel: 2500, engine_mid: 1800 },
    },
  },
};

export const VEHICLES = [
  {
    id: 'ford-f150', name: 'Ford F-150', year: 2018, class: 'pickup', glass: 'dark',
    blurb: 'Tall and wide, with a long bed to mind in tight turns',
    length: 5.89, width: 2.03, height: 1.96, wheelbase: 3.683, wheelRadius: 0.42, mass: 2150,
    maxEngineForce: 6660, enginePower: 129000, maxBrakeForce: 14340, maxSteerAngle: 0.63,
    audio: { idle: 650, redline: 6500, gears: [4.7, 2.99, 2.15, 1.77, 1.52, 1.28, 1, 0.85, 0.69, 0.64], finalDrive: 3.55, calmShift: 1850, shiftTime: 0.32, uneven: 0.5, boom: 78, muffler: 470, horn: [311, 392] }, // 5.0 V8 and ten gears. For the turbo V6: cylinders: 6, uneven: 0.35, turbo: 0.5, boom: 85
  },
  {
    id: 'chevrolet-silverado-1500', name: 'Chevrolet Silverado 1500', year: 2015, class: 'pickup', glass: 'dark',
    blurb: 'The heaviest hood, a broad grille and a long way to stop',
    length: 5.84, width: 2.06, height: 1.92, wheelbase: 3.65, mass: 2200,
    maxEngineForce: 6820, enginePower: 132000, maxBrakeForce: 14680, maxSteerAngle: 0.64,
    audio: { redline: 6000, uneven: 0.65, boom: 68, boomGain: 9, muffler: 400, horn: [294, 370] }, // 5.3 V8
  },
  {
    id: 'ram-1500', name: 'Ram 1500', year: 2019, class: 'pickup', glass: 'dark',
    blurb: 'A raised hood you look over, and the most weight to stop',
    length: 5.816, width: 2.08, height: 1.95, wheelbase: 3.673, mass: 2300,
    maxEngineForce: 7130, enginePower: 138000, maxBrakeForce: 15340, maxSteerAngle: 0.62,
    audio: { idle: 640, gears: [4.71, 3.14, 2.1, 1.67, 1.29, 1, 0.84, 0.67], finalDrive: 3.21, shiftDip: 0.7, uneven: 0.8, rough: 0.17, rasp: 0.36, boom: 61, boomGain: 9, muffler: 450, level: 1.2, horn: [262, 330] }, // 5.7 V8, the loudest and the lumpiest at idle
  },
  {
    id: 'toyota-camry', name: 'Toyota Camry', year: 2021, class: 'sedan', glass: 'dark',
    blurb: 'The driving school\'s own car: steady and easy to see out of',
    length: 4.894, width: 1.838, height: 1.45, wheelbase: 2.824, wheelRadius: 0.335, mass: 1580,
    maxEngineForce: 5450, enginePower: 102700, maxBrakeForce: 11620, maxSteerAngle: 0.53,
    audio: { redline: 6800, horn: [420, 500] }, // 2.5 with eight gears
  },
  {
    id: 'honda-civic', name: 'Honda Civic', year: 2022, class: 'sedan', glass: 'dark',
    blurb: 'Small and nimble: the easiest to park and turn around',
    length: 4.674, width: 1.801, height: 1.41, wheelbase: 2.736, wheelRadius: 0.325, mass: 1330,
    maxEngineForce: 4660, enginePower: 86450, maxBrakeForce: 10050, maxSteerAngle: 0.57, steeringRate: 1.12,
    audio: { idle: 720, redline: 6700, cvt: [2.65, 0.41], finalDrive: 4.81, rasp: 0.24, boom: 165, muffler: 720, level: 0.76, horn: [466, 554] }, // 2.0 with a belt: one smooth drone
  },
  {
    id: 'honda-accord', name: 'Honda Accord', year: 2018, class: 'sedan', glass: 'dark',
    blurb: 'Long and settled at highway speed',
    length: 4.852, width: 1.86, height: 1.45, wheelbase: 2.83, mass: 1530,
    maxEngineForce: 5280, enginePower: 99450, maxBrakeForce: 11260, maxSteerAngle: 0.53, suspensionStiffness: 28, suspensionDamping: 3.3,
    audio: { idle: 750, redline: 6800, gears: [5.25, 3.27, 2.19, 1.6, 1.3, 1, 0.78, 0.65, 0.58, 0.52], finalDrive: 3.55, shiftTime: 0.22, turbo: 0.22, boom: 122, boomGain: 5, muffler: 580, horn: [415, 523] }, // 2.0 turbo with ten gears
  },
  {
    id: 'toyota-corolla', name: 'Toyota Corolla', year: 2020, class: 'sedan', glass: 'dark',
    blurb: 'Compact, with light steering',
    length: 4.63, width: 1.78, height: 1.435, wheelbase: 2.7, wheelRadius: 0.32, mass: 1360,
    maxEngineForce: 4420, enginePower: 78880, maxBrakeForce: 10010, maxSteerAngle: 0.55, steeringRate: 1.2,
    audio: { idle: 780, redline: 6800, cvt: [3.38, 0.45], finalDrive: 4.21, rough: 0.075, boom: 150, boomGain: 3, muffler: 680, level: 0.74, horn: [440, 530] }, // 2.0 with a belt behind a first gear
  },
  {
    id: 'toyota-rav4', name: 'Toyota RAV4', year: 2020, class: 'suv', glass: 'dark',
    blurb: 'A higher seat and square corners you can judge',
    length: 4.6, width: 1.855, height: 1.69, wheelbase: 2.69, mass: 1650,
    maxEngineForce: 5440, enginePower: 102300, maxBrakeForce: 11820, maxSteerAngle: 0.54,
    audio: { rough: 0.065, boom: 112, muffler: 500, horn: [392, 466] }, // 2.5 with eight gears
  },
  {
    id: 'honda-cr-v', name: 'Honda CR-V', year: 2023, class: 'suv', glass: 'dark',
    blurb: 'A smooth ride with a long view ahead',
    length: 4.625, width: 1.855, height: 1.679, wheelbase: 2.7, mass: 1620,
    maxEngineForce: 5350, enginePower: 100440, maxBrakeForce: 11600, maxSteerAngle: 0.54, suspensionStiffness: 24,
    audio: { idle: 720, redline: 6500, cvt: [2.65, 0.41], finalDrive: 5.64, turbo: 0.25, boom: 118, boomGain: 4, muffler: 450, level: 0.74, horn: [415, 494] }, // 1.5 turbo with a belt
  },
  {
    id: 'chevrolet-equinox', name: 'Chevrolet Equinox', year: 2018, class: 'suv', glass: 'dark',
    blurb: 'Wide and rounded, with a smooth ride',
    length: 4.652, width: 1.843, height: 1.661, wheelbase: 2.725, wheelRadius: 0.365, mass: 1640,
    maxEngineForce: 5410, enginePower: 101680, maxBrakeForce: 11740, maxSteerAngle: 0.53,
    audio: { idle: 740, redline: 6300, gears: [4.58, 2.96, 1.91, 1.45, 1, 0.75], finalDrive: 3.5, shiftTime: 0.38, shiftDip: 0.5, turbo: 0.3, boom: 98, boomGain: 6, muffler: 440, horn: [370, 466] }, // 1.5 turbo with six gears
  },
];

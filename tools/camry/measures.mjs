// The Camry's measures and outlines from the game, for the Python scripts: made/measures.json.
import { mkdirSync, writeFileSync } from 'node:fs';
import { vehicleOf } from '../../src/garage.js';
import { outlineOf } from '../../src/looks.js';

const v = vehicleOf('toyota-camry');
const { length, width, height, wheelbase, wheelRadius, track, axle, front, half, id } = v;
mkdirSync(new URL('made/', import.meta.url), { recursive: true });
writeFileSync(new URL('made/measures.json', import.meta.url), JSON.stringify({ v: { length, width, height, wheelbase, wheelRadius, track, axle, front, half, id }, o: outlineOf(v) }));
